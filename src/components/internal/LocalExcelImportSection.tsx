import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { signInWithPopup, signOut } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  CloudOff,
  Copy,
  FileSpreadsheet,
  History,
  Loader2,
  LogIn,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  auth,
  browserPopupRedirectResolver,
  ensureAuthLocalPersistence,
  googleAuthProvider,
} from '../../lib/firebase';
import {
  formatFirebaseAuthErrorPtBr,
  isAuthorizedStaffRole,
  isGestorOrAdminRole,
  resolveCurrentFirebaseStaffProfile,
} from '../../lib/staffProfiles';
import {
  computeImportedSummary,
  createEmptyTabImportState,
  filterImportedRows,
  formatCurrencyBRL,
  formatSpreadsheetDateBR,
  getColumnsForTab,
  getTabDisplayName,
  parseSpreadsheetFileWithProgress,
  upsertRowsWithReport,
  type ImportReportStats,
  type LocalImportTabKey,
  type SpreadsheetParseProgress,
  type TabImportState,
} from '../../utils/localSpreadsheetImport';
import {
  clearPendingUploadQueue,
  loadPendingUploadQueue,
} from '../../utils/localSpreadsheetStore';
import {
  clearSharedTabImportState,
  isFirebaseAuthConnected,
  loadSharedTabImportState,
  saveSharedTabImportState,
  type ImportCoverageMetaInput,
  type SharedImportUserContext,
} from '../../utils/sharedSpreadsheetStore';
import {
  computeImportCoverageSummary,
  detectCoverageRangeFromRows,
  formatCoverageRangeBR,
  formatIsoDateBR,
  getImportCoverageDateBasisLabel,
  getTodayIsoSaoPaulo,
  isValidIsoDate,
  type ImportCoverageRange,
} from '../../utils/importCoverage';
import {
  getUnitLabel,
  normalizeUnitId,
  partitionRowsByTargetUnit,
  type UnitId,
} from '../../utils/units';
import { getVendaReferenciaDate } from '../../utils/vendaDate';

interface LocalExcelImportSectionProps {
  children?: React.ReactNode;
  tabKey: LocalImportTabKey;
  unit?: UnitId;
  titleSuffix?: string;
  variant?: 'slate' | 'glass';
  externalState?: TabImportState;
  externalHydrated?: boolean;
  defaultExpanded?: boolean;
  defaultTableExpanded?: boolean;
  currentUser?: SharedImportUserContext | null;
  canImport?: boolean;
  canManageImport?: boolean;
  canClearBase?: boolean;
  firebaseAuthenticated?: boolean;
  onRequireGoogleLogin?: () => void;
  onGoogleLoginSuccess?: () => void;
  onStateChange?: (
    next: TabImportState,
    meta: {
      action: 'import' | 'clear';
      addedCount?: number;
      updatedCount?: number;
      duplicateCount?: number;
      errorCount?: number;
      fileName?: string | null;
    }
  ) => void;
}

const PAGE_SIZE = 100;
const BAHIA_TIMEZONE = 'America/Bahia';

function formatLastImportDateTime(iso: string | null): string {
  if (!iso) return 'Nenhuma importação';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: BAHIA_TIMEZONE,
  });
}

export function LocalExcelImportSection({
  tabKey,
  unit,
  titleSuffix,
  children,
  variant = 'slate',
  externalState,
  externalHydrated,
  defaultExpanded = false,
  defaultTableExpanded = true,
  currentUser,
  canImport,
  canManageImport,
  canClearBase,
  firebaseAuthenticated,
  onRequireGoogleLogin,
  onGoogleLoginSuccess,
  onStateChange,
}: LocalExcelImportSectionProps) {
  const resolvedUnit = normalizeUnitId(unit);
  const unitLabel = getUnitLabel(resolvedUnit);
  // RBAC: Consultor PODE importar e ver cobertura, mas NÃO pode limpar base nem gerenciar usuários/logos
  const resolvedCanClear =
    canClearBase !== undefined
      ? canClearBase
      : canManageImport !== undefined
        ? canManageImport
        : currentUser?.role
          ? isGestorOrAdminRole(currentUser.role)
          : false;

  const resolvedCanManage =
    canImport !== undefined
      ? canImport
      : canManageImport !== undefined
        ? canManageImport
        : currentUser?.role
          ? isAuthorizedStaffRole(currentUser.role)
          : false;

  const columns = useMemo(() => getColumnsForTab(tabKey), [tabKey]);
  const tabName = useMemo(() => getTabDisplayName(tabKey), [tabKey]);

  const isControlled = externalState !== undefined;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [internalState, setInternalState] = useState<TabImportState>(() =>
    createEmptyTabImportState(tabKey)
  );
  const [internalHydrated, setInternalHydrated] = useState(false);
  const [importing, setImporting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [progress, setProgress] = useState<SpreadsheetParseProgress | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [panelExpanded, setPanelExpanded] = useState(defaultExpanded);
  const [tableExpanded, setTableExpanded] = useState(defaultTableExpanded);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Mantém o estado recolhido como padrão ao abrir ou trocar de aba
  useEffect(() => {
    setPanelExpanded(defaultExpanded);
  }, [defaultExpanded, tabKey]);
  const [lastReport, setLastReport] = useState<ImportReportStats | null>(null);
  const [pendingResume, setPendingResume] = useState<{
    candidateState: TabImportState;
    changedIndexes: number[];
    confirmedChunkIndexes: number[];
    chunkHashes?: string[];
    fileName: string;
    report: ImportReportStats;
    chunksTotal: number;
    skippedGroupHeaders?: number;
    attemptCount?: number;
    nextRetryAt?: string | null;
    lastError?: string | null;
    lastErrorCode?: string | null;
    lastHttpStatus?: number;
    coverageMeta?: ImportCoverageMetaInput;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    candidateState: TabImportState;
    changedIndexes: number[];
    fileName: string;
    report: ImportReportStats;
    skippedGroupHeaders?: number;
    fileRowCount: number;
    fileDistinctOsCount: number;
    fileTotalValue: number;
    hasCompletionDateColumn?: boolean;
    detectedStart: string;
    detectedEnd: string;
    detectedFromRows: boolean;
    usedFallbackColumn: boolean;
    skippedOtherUnit?: number;
    skippedOtherUnitLabel?: string | null;
  } | null>(null);
  const [confirmStartDate, setConfirmStartDate] = useState('');
  const [confirmEndDate, setConfirmEndDate] = useState('');
  const [copiedRangeKey, setCopiedRangeKey] = useState<string | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [retryingRead, setRetryingRead] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  const isFbConnected = firebaseAuthenticated ?? isFirebaseAuthConnected();
  const state = isControlled ? externalState : internalState;
  const hydrated = isControlled ? (externalHydrated ?? true) : internalHydrated;

  // Hidrata fila persistente em IndexedDB após recarregar a página ou trocar de unidade
  useEffect(() => {
    setPendingResume(null);
    setPendingConfirm(null);
    setFeedback(null);
    if (!resolvedCanManage) {
      return;
    }
    let active = true;
    void loadPendingUploadQueue(tabKey, resolvedUnit).then((queued) => {
      if (!active || !queued) return;
      setPendingResume((prev) => {
        if (prev) return prev;
        return {
          candidateState: queued.candidateState,
          changedIndexes: queued.changedIndexes,
          confirmedChunkIndexes: queued.confirmedChunkIndexes,
          chunkHashes: queued.chunkHashes,
          fileName: queued.fileName,
          report: queued.lastReport || {
            addedCount: queued.candidateState.rows.length,
            updatedCount: 0,
            duplicateCount: 0,
            errorCount: 0,
          },
          chunksTotal: queued.chunksTotal,
          skippedGroupHeaders: queued.skippedGroupHeaders,
          attemptCount: queued.attemptCount,
          nextRetryAt: queued.nextRetryAt,
          lastError: queued.lastError,
          lastErrorCode: queued.lastErrorCode,
          lastHttpStatus: queued.lastHttpStatus,
          coverageMeta: queued.coverageMeta,
        };
      });
    });
    return () => {
      active = false;
    };
  }, [resolvedCanManage, resolvedUnit, tabKey]);

  useEffect(() => {
    if (!resolvedCanManage || isControlled) return;
    let active = true;
    setInternalHydrated(false);
    void loadSharedTabImportState(tabKey, { unit: resolvedUnit }).then((loaded) => {
      if (!active) return;
      setInternalState(loaded);
      setInternalHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [isControlled, isFbConnected, resolvedCanManage, resolvedUnit, tabKey]);

  const filteredRows = useMemo(
    () => (resolvedCanManage ? filterImportedRows(state.rows, searchQuery, tabKey) : []),
    [resolvedCanManage, state.rows, searchQuery, tabKey]
  );

  const summary = useMemo(() => {
    if (state.rows.length === 0 && state.cloudMetaStats && state.cloudMetaStats.totalRows > 0) {
      return {
        totalServico: state.cloudMetaStats.totalServico,
        totalMercadoria: state.cloudMetaStats.totalMercadoria,
        valorTotal: state.cloudMetaStats.valorTotal,
        displayedRows: 0,
        totalRows: state.cloudMetaStats.totalRows,
        distinctOsCount: state.cloudMetaStats.distinctOsCount,
      };
    }
    return computeImportedSummary(filteredRows, state.rows.length, tabKey);
  }, [filteredRows, state.cloudMetaStats, state.rows.length, tabKey]);

  const coverageSummary = useMemo(
    () =>
      computeImportCoverageSummary({
        tabKey,
        coveredRanges: state.coveredRanges,
        baselineCoveredThrough: state.baselineCoveredThrough,
      }),
    [state.baselineCoveredThrough, state.coveredRanges, tabKey]
  );

  const importHistory = useMemo(
    () => (Array.isArray(state.importHistory) ? state.importHistory : []),
    [state.importHistory]
  );

  // Resumo completo do período armazenado nesta unidade (linhas reais + intervalos confirmados + histórico)
  const compactCoverageSummary = useMemo(() => {
    const ranges = Array.isArray(state.coveredRanges)
      ? state.coveredRanges.filter((r) => isValidIsoDate(r.start) && isValidIsoDate(r.end))
      : [];
    let firstStart: string | null = null;
    let lastEnd: string | null = coverageSummary.lastCoveredDate || null;
    for (const r of ranges) {
      if (!firstStart || r.start < firstStart) firstStart = r.start;
      if (!lastEnd || r.end > lastEnd) lastEnd = r.end;
    }
    for (const h of importHistory) {
      if (isValidIsoDate(h.periodStart) && (!firstStart || h.periodStart < firstStart)) {
        firstStart = h.periodStart;
      }
      if (isValidIsoDate(h.periodEnd) && (!lastEnd || h.periodEnd > lastEnd)) {
        lastEnd = h.periodEnd;
      }
    }
    if (tabKey === 'relatorio' && state.rows.length > 0) {
      for (const row of state.rows) {
        const d = getVendaReferenciaDate(row);
        if (!d || !isValidIsoDate(d)) continue;
        if (!firstStart || d < firstStart) firstStart = d;
        if (!lastEnd || d > lastEnd) lastEnd = d;
      }
    }
    if (firstStart && lastEnd) {
      return firstStart === lastEnd
        ? formatIsoDateBR(lastEnd)
        : `${formatIsoDateBR(firstStart)} a ${formatIsoDateBR(lastEnd)}`;
    }
    if (lastEnd) {
      return `Até ${formatIsoDateBR(lastEnd)}`;
    }
    return null;
  }, [coverageSummary.lastCoveredDate, importHistory, state.coveredRanges, state.rows, tabKey]);

  const handleCopyCoverageRange = useCallback(async (range: ImportCoverageRange) => {
    const text = formatCoverageRangeBR(range);
    const key = `${range.start}_${range.end}`;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedRangeKey(key);
      window.setTimeout(() => {
        setCopiedRangeKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      setFeedback({
        kind: 'warning',
        message: `Não foi possível copiar automaticamente. Período faltante: ${text}`,
      });
    }
  }, []);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, state.rows.length]);

  const pageRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, safePage]);

  const handleInlineGoogleLogin = useCallback(async () => {
    if (onRequireGoogleLogin) {
      onRequireGoogleLogin();
      return;
    }
    setSigningInGoogle(true);
    setFeedback(null);
    try {
      if (!auth || !googleAuthProvider) {
        throw new Error('auth/argument-error');
      }
      await ensureAuthLocalPersistence();
      await signInWithPopup(auth, googleAuthProvider, browserPopupRedirectResolver);
      const profile = await resolveCurrentFirebaseStaffProfile();
      if (!profile) {
        await signOut(auth).catch(() => {});
        setFeedback({
          kind: 'error',
          message:
            'Esta conta Google não está cadastrada como Gestor/Administrador autorizado no sistema.',
        });
        return;
      }
      if (!isAuthorizedStaffRole(profile.role)) {
        setFeedback({
          kind: 'warning',
          message: `Conectado como ${profile.name}. Perfil sem autorização para importação.`,
        });
        onGoogleLoginSuccess?.();
        return;
      }
      setFeedback({
        kind: 'success',
        message: `Google conectado (${profile.email}). Agora suas importações serão salvas diretamente no Firebase.`,
      });
      onGoogleLoginSuccess?.();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '').toLowerCase()
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setFeedback({
          kind: 'warning',
          message: 'Login Google cancelado. Conecte-se para importar na nuvem.',
        });
      } else {
        setFeedback({
          kind: 'error',
          message: formatFirebaseAuthErrorPtBr(err, 'Erro ao conectar com o Google.'),
        });
      }
    } finally {
      setSigningInGoogle(false);
    }
  }, [onGoogleLoginSuccess, onRequireGoogleLogin]);

  const handleRetryReadCloud = useCallback(async () => {
    if (!isFirebaseAuthConnected()) return;
    setRetryingRead(true);
    setFeedback(null);
    try {
      const reloaded = await loadSharedTabImportState(tabKey, {
        skipLocalCache: true,
        unit: resolvedUnit,
        onProgress: (p) => setProgress(p),
      });
      if (!isControlled) {
        setInternalState(reloaded);
        setInternalHydrated(true);
      } else {
        onStateChange?.(reloaded, { action: 'import' });
      }
      if (reloaded.cloudSyncStatus === 'error' || reloaded.cloudSyncStatus === 'pending') {
        setFeedback({
          kind: reloaded.cloudSyncStatus === 'pending' ? 'warning' : 'error',
          message: reloaded.cloudSyncError || 'Falha ao consultar dados no Firebase.',
        });
      } else {
        setFeedback({
          kind: 'success',
          message: `Leitura confirmada no Firebase (${reloaded.rows.length.toLocaleString('pt-BR')} linha(s)).`,
        });
      }
    } finally {
      setRetryingRead(false);
      setProgress(null);
    }
  }, [isControlled, onStateChange, resolvedUnit, tabKey]);

  const executeUploadWithResume = useCallback(
    async (payload: {
      candidateState: TabImportState;
      changedIndexes: number[];
      confirmedChunkIndexes: number[];
      chunkHashes?: string[];
      fileName: string;
      report: ImportReportStats;
      skippedGroupHeaders?: number;
      attemptCount?: number;
      coverageMeta?: ImportCoverageMetaInput;
    }) => {
      setImporting(true);
      setFeedback(null);
      const trackedConfirmed = new Set<number>(payload.confirmedChunkIndexes);
      const nextAttempt = (payload.attemptCount || 0) + 1;

      try {
        const saveRes = await saveSharedTabImportState(
          tabKey,
          payload.candidateState,
          currentUser,
          payload.fileName,
          {
            changedIndexes: payload.changedIndexes,
            alreadyConfirmedChunkIndexes: Array.from(trackedConfirmed),
            alreadyConfirmedChunkHashes: payload.chunkHashes,
            lastReport: payload.report,
            attemptCount: nextAttempt,
            skippedGroupHeaders: payload.skippedGroupHeaders,
            coverageMeta: payload.coverageMeta,
            unit: resolvedUnit,
            onChunkBatchConfirmed: (confirmedList) => {
              for (const ci of confirmedList) trackedConfirmed.add(ci);
            },
            onProgress: (p) => {
              setProgress({
                ...p,
                percent: Math.min(99, p.percent),
              });
            },
          }
        );

        if (!saveRes.ok) {
          const updatedConfirmed = saveRes.confirmedChunkIndexes || Array.from(trackedConfirmed);
          setPendingResume({
            candidateState: payload.candidateState,
            changedIndexes: payload.changedIndexes,
            confirmedChunkIndexes: updatedConfirmed,
            chunkHashes: saveRes.chunkHashes || payload.chunkHashes,
            fileName: payload.fileName,
            report: payload.report,
            chunksTotal: saveRes.chunksTotal || 0,
            skippedGroupHeaders: payload.skippedGroupHeaders,
            attemptCount: nextAttempt,
            lastError: saveRes.error || null,
            lastErrorCode: saveRes.errorCode || null,
            lastHttpStatus: saveRes.httpStatus,
            coverageMeta: payload.coverageMeta,
          });
          setFeedback({
            kind: saveRes.cloudSync === 'pending' ? 'warning' : 'error',
            message:
              saveRes.error ||
              'Falha ao salvar no Firebase. Os chunks já confirmados permaneceram salvos na fila pendente.',
          });
          return;
        }

        setPendingResume(null);
        const confirmedState: TabImportState = {
          ...payload.candidateState,
          lastImportedAt: saveRes.lastImportedAt || new Date().toISOString(),
          updatedAt: saveRes.updatedAt || new Date().toISOString(),
          cloudSyncStatus: 'synced',
          cloudSyncError: null,
          lastReport: payload.report,
          baselineCoveredThrough:
            saveRes.baselineCoveredThrough !== undefined
              ? saveRes.baselineCoveredThrough
              : payload.candidateState.baselineCoveredThrough,
          coveredRanges: saveRes.coveredRanges ?? payload.candidateState.coveredRanges,
          importHistory: saveRes.importHistory ?? payload.candidateState.importHistory,
        };

        setLastReport(payload.report);
        if (!isControlled) {
          setInternalState(confirmedState);
        }
        onStateChange?.(confirmedState, {
          action: 'import',
          addedCount: payload.report.addedCount,
          updatedCount: payload.report.updatedCount,
          duplicateCount: payload.report.duplicateCount,
          errorCount: payload.report.errorCount,
          fileName: payload.fileName,
        });

        const groupInfo =
          payload.skippedGroupHeaders && payload.skippedGroupHeaders > 0
            ? ` (${payload.skippedGroupHeaders} cabeçalho(s) de agrupamento ignorado(s))`
            : '';

        const coverageText = payload.coverageMeta
          ? ` Período coberto registrado: ${formatCoverageRangeBR({
              start: payload.coverageMeta.periodStart,
              end: payload.coverageMeta.periodEnd,
            })}.`
          : '';

        const reconciliationBits: string[] = [];
        if (typeof payload.report.rowsRead === 'number') {
          reconciliationBits.push(`Lidas: ${payload.report.rowsRead.toLocaleString('pt-BR')}`);
        }
        if (typeof payload.report.rowsKept === 'number') {
          reconciliationBits.push(`Mantidas: ${payload.report.rowsKept.toLocaleString('pt-BR')}`);
        }
        if (typeof payload.report.distinctOsCount === 'number') {
          reconciliationBits.push(`O.S. distintas: ${payload.report.distinctOsCount.toLocaleString('pt-BR')}`);
        }
        if (typeof payload.report.totalValue === 'number') {
          reconciliationBits.push(`Total: ${formatCurrencyBRL(payload.report.totalValue)}`);
        }
        const reconciliationText = reconciliationBits.length > 0 ? ` ${reconciliationBits.join(' · ')} ·` : '';

        if (saveRes.skippedNoChanges) {
          setFeedback({
            kind: 'success',
            message: `Base na nuvem já está atualizada — ${payload.fileName}${groupInfo}.${coverageText}${reconciliationText} Nenhuma regravação de lote foi necessária (Duplicadas ignoradas: ${payload.report.duplicateCount} · Erros: ${payload.report.errorCount}).`,
          });
        } else {
          setFeedback({
            kind: 'success',
            message: `Salvo no Firebase (Nuvem) — ${payload.fileName}${groupInfo}.${coverageText}${reconciliationText} Importadas: ${payload.report.addedCount} · Atualizadas: ${payload.report.updatedCount} · Duplicadas ignoradas: ${payload.report.duplicateCount} · Erros: ${payload.report.errorCount} · Chunks gravados: ${saveRes.chunksWritten ?? 0}.`,
          });
        }
      } finally {
        setImporting(false);
        setProgress(null);
      }
    },
    [currentUser, isControlled, onStateChange, tabKey]
  );

  const handleSelectFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      if (!resolvedCanManage) {
        setFeedback({
          kind: 'error',
          message: 'Você não possui permissão para importar planilhas nesta sessão.',
        });
        return;
      }

      if (!isFirebaseAuthConnected()) {
        setFeedback({
          kind: 'error',
          message:
            'Importação bloqueada: conecte sua conta Google (Firebase Auth) para salvar os dados na nuvem compartilhada. Nenhum arquivo foi salvo apenas localmente.',
        });
        return;
      }

      setImporting(true);
      setFeedback(null);
      setLastReport(null);
      setPendingResume(null);
      setProgress({
        phase: 'reading',
        percent: 5,
        processed: 0,
        total: 1,
        message: `Iniciando leitura de ${file.name}...`,
      });

      try {
        // Garante que estamos mesclando contra a BASE COMPLETA (desde 2023) do Firebase antes de subir arquivo parcial
        let baseState = state;
        if (
          !hydrated ||
          state.loadedWindowOnly ||
          state.isStaleCache ||
          state.cloudSyncStatus === 'error' ||
          state.cloudSyncStatus === 'pending'
        ) {
          setProgress({
            phase: 'reading',
            percent: 8,
            processed: 0,
            total: 1,
            message: 'Sincronizando histórico completo da nuvem antes de mesclar...',
          });
          const latestRemote = await loadSharedTabImportState(tabKey, {
            skipLocalCache: false,
            fullHistory: true,
            unit: resolvedUnit,
          });
          if (
            latestRemote.cloudSyncStatus === 'error' ||
            latestRemote.cloudSyncStatus === 'pending' ||
            latestRemote.isStaleCache
          ) {
            setFeedback({
              kind: latestRemote.cloudSyncStatus === 'pending' ? 'warning' : 'error',
              message: `Não foi possível confirmar o histórico completo do Firebase antes da mesclagem (${latestRemote.cloudSyncError || 'cota/rede'}). Nenhum dado salvo foi alterado — tente novamente quando a cota liberar.`,
            });
            setImporting(false);
            setProgress(null);
            return;
          }
          baseState = latestRemote;
        }

        const parsed = await parseSpreadsheetFileWithProgress(file, tabKey, (p) => {
          setProgress({
            ...p,
            percent: Math.min(45, Math.max(10, Math.round(p.percent * 0.45))),
          });
        });
        if (!parsed.ok) {
          setFeedback({
            kind: 'error',
            message: parsed.error,
          });
          setImporting(false);
          setProgress(null);
          return;
        }

        const partitioned = partitionRowsByTargetUnit(parsed.rows, resolvedUnit);
        if (partitioned.accepted.length === 0) {
          setFeedback({
            kind: 'warning',
            message: `Nenhum registro destinado a ${unitLabel}: todas as ${parsed.rows.length.toLocaleString('pt-BR')} linha(s) identificam explicitamente ${partitioned.skippedOtherUnitLabel || 'a outra unidade'}. Nada foi gravado.`,
          });
          setImporting(false);
          setProgress(null);
          return;
        }

        setProgress({
          phase: 'merging',
          percent: 50,
          processed: 0,
          total: partitioned.accepted.length,
          message: `Mesclando ${partitioned.accepted.length.toLocaleString('pt-BR')} linha(s) em ${unitLabel} com o histórico (${baseState.rows.length.toLocaleString('pt-BR')})...`,
        });

        await new Promise((r) => setTimeout(r, 0));

        const merged = upsertRowsWithReport(baseState.rows, partitioned.accepted, tabKey);
        const fileSummary = computeImportedSummary(
          partitioned.accepted,
          partitioned.accepted.length,
          tabKey
        );
        const totalDuplicates = parsed.internalDuplicates + merged.duplicateCount;
        const report: ImportReportStats = {
          addedCount: merged.addedCount,
          updatedCount: merged.updatedCount,
          duplicateCount: totalDuplicates,
          errorCount: parsed.errorCount,
          rowsRead: parsed.totalParsed,
          rowsKept: partitioned.accepted.length,
          distinctOsCount: fileSummary.distinctOsCount,
          totalValue: fileSummary.valorTotal,
          skippedGroupHeaders: parsed.skippedGroupHeaders,
          skippedSummaryRows: parsed.skippedSummaryRows,
        };

        const candidateState: TabImportState = {
          tabKey,
          rows: merged.mergedRows,
          lastImportedAt: baseState.lastImportedAt,
          lastFileName: parsed.fileName,
          updatedAt: baseState.updatedAt,
          importedByUid: auth.currentUser?.uid || currentUser?.uid || null,
          importedByName:
            currentUser?.name ||
            auth.currentUser?.displayName ||
            auth.currentUser?.email ||
            'Gestor/Admin',
          importedByEmail: auth.currentUser?.email || currentUser?.email || null,
          cloudSyncStatus: 'syncing',
          cloudSyncError: null,
          lastReport: report,
          baselineCoveredThrough: baseState.baselineCoveredThrough,
          coveredRanges: baseState.coveredRanges,
          importHistory: baseState.importHistory,
          loadedWindowOnly: false,
          loadedWindowMinDate: null,
        };

        const detectedRange = detectCoverageRangeFromRows(
          partitioned.accepted,
          tabKey,
          getTodayIsoSaoPaulo()
        );

        setPendingConfirm({
          candidateState,
          changedIndexes: merged.changedIndexes,
          fileName: parsed.fileName,
          report,
          skippedGroupHeaders: parsed.skippedGroupHeaders,
          fileRowCount: partitioned.accepted.length,
          fileDistinctOsCount: fileSummary.distinctOsCount,
          fileTotalValue: fileSummary.valorTotal,
          hasCompletionDateColumn: parsed.hasCompletionDateColumn,
          detectedStart: detectedRange.start,
          detectedEnd: detectedRange.end,
          detectedFromRows: detectedRange.detectedFromRows,
          usedFallbackColumn: detectedRange.usedFallbackColumn,
          skippedOtherUnit: partitioned.skippedOtherUnit,
          skippedOtherUnitLabel: partitioned.skippedOtherUnitLabel,
        });
        setConfirmStartDate(detectedRange.start);
        setConfirmEndDate(detectedRange.end);
        setImporting(false);
        setProgress(null);
      } catch (err) {
        setFeedback({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Erro inesperado durante a importação.',
        });
        setImporting(false);
        setProgress(null);
      }
    },
    [currentUser, hydrated, resolvedCanManage, resolvedUnit, state, tabKey, unitLabel]
  );

  const handleConfirmPendingImport = useCallback(() => {
    if (!pendingConfirm || importing) return;
    if (!isValidIsoDate(confirmStartDate) || !isValidIsoDate(confirmEndDate)) {
      setFeedback({
        kind: 'error',
        message: 'Informe datas válidas para o período coberto (início e fim).',
      });
      return;
    }
    if (confirmStartDate > confirmEndDate) {
      setFeedback({
        kind: 'error',
        message: 'A data inicial do período coberto não pode ser posterior à data final.',
      });
      return;
    }

    const payload = pendingConfirm;
    setPendingConfirm(null);

    // Proteção de cota: se não houve linhas novas nem atualizadas e o período já está coberto na nuvem, não regrava chunks
    const isCoveredAlready = (() => {
      const baseline = payload.candidateState.baselineCoveredThrough;
      if (baseline && confirmEndDate <= baseline) return true;
      const ranges = payload.candidateState.coveredRanges || [];
      return ranges.some((r) => r.start <= confirmStartDate && r.end >= confirmEndDate);
    })();

    if (
      payload.report.addedCount === 0 &&
      payload.report.updatedCount === 0 &&
      isCoveredAlready &&
      payload.candidateState.rows.length > 0
    ) {
      const syncedCopy: TabImportState = {
        ...payload.candidateState,
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
        lastReport: payload.report,
      };
      if (!isControlled) {
        setInternalState(syncedCopy);
      }
      onStateChange?.(syncedCopy, {
        action: 'import',
        addedCount: 0,
        updatedCount: 0,
        duplicateCount: payload.report.duplicateCount,
        errorCount: payload.report.errorCount,
        fileName: payload.fileName,
      });
      setFeedback({
        kind: 'success',
        message: `Este período (${formatCoverageRangeBR({ start: confirmStartDate, end: confirmEndDate })}) já está importado e igual na nuvem. Nenhum envio extra foi feito para economizar cota.`,
      });
      return;
    }

    void executeUploadWithResume({
      candidateState: payload.candidateState,
      changedIndexes: payload.changedIndexes,
      confirmedChunkIndexes: [],
      fileName: payload.fileName,
      report: payload.report,
      skippedGroupHeaders: payload.skippedGroupHeaders,
      coverageMeta: {
        periodStart: confirmStartDate,
        periodEnd: confirmEndDate,
        fileRowCount: payload.fileRowCount,
        fileDistinctOsCount: payload.fileDistinctOsCount,
      },
    });
  }, [confirmEndDate, confirmStartDate, executeUploadWithResume, importing, isControlled, onStateChange, pendingConfirm]);

  const handleResumeUpload = useCallback(() => {
    if (!pendingResume || importing || !isFbConnected) return;
    void executeUploadWithResume({
      candidateState: pendingResume.candidateState,
      changedIndexes: pendingResume.changedIndexes,
      confirmedChunkIndexes: pendingResume.confirmedChunkIndexes,
      chunkHashes: pendingResume.chunkHashes,
      fileName: pendingResume.fileName,
      report: pendingResume.report,
      skippedGroupHeaders: pendingResume.skippedGroupHeaders,
      attemptCount: pendingResume.attemptCount,
      coverageMeta: pendingResume.coverageMeta,
    });
  }, [executeUploadWithResume, importing, isFbConnected, pendingResume]);

  // Retomada automática segura quando a conexão volta (apenas para falhas transitórias de rede/timeout)
  useEffect(() => {
    if (!pendingResume || importing || !isFbConnected || !resolvedCanManage) return;
    const errCode = String(pendingResume.lastErrorCode || '').toLowerCase();
    const isTransient =
      errCode === 'unavailable' || errCode === 'deadline-exceeded' || errCode === 'aborted';
    if (!isTransient || (pendingResume.attemptCount || 1) >= 3) return;

    const handleOnline = () => {
      handleResumeUpload();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [handleResumeUpload, importing, isFbConnected, pendingResume, resolvedCanManage]);

  const handleConfirmClear = useCallback(async () => {
    if (!resolvedCanClear) return;
    if (!isFirebaseAuthConnected()) {
      setConfirmClearOpen(false);
      setFeedback({
        kind: 'error',
        message: 'Conecte-se com Google ou E-mail/Senha para limpar os dados compartilhados no Firebase.',
      });
      return;
    }

    setClearing(true);
    try {
      const clearRes = await clearSharedTabImportState(tabKey, currentUser, resolvedUnit);
      if (!clearRes.ok) {
        setFeedback({
          kind: clearRes.cloudSync === 'pending' ? 'warning' : 'error',
          message: clearRes.error || 'Falha ao limpar dados no Firebase.',
        });
        return;
      }

      const emptyState: TabImportState = {
        ...createEmptyTabImportState(tabKey),
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
        baselineCoveredThrough: '',
        coveredRanges: [],
        importHistory: [],
      };
      if (!isControlled) {
        setInternalState(emptyState);
      }
      onStateChange?.(emptyState, {
        action: 'clear',
        addedCount: 0,
        updatedCount: 0,
        duplicateCount: 0,
        errorCount: 0,
        fileName: null,
      });
      setLastReport(null);
      setSearchQuery('');
      setPage(1);
      setConfirmClearOpen(false);
      setFeedback({
        kind: 'success',
        message: `Dados da aba ${tabName} limpos com sucesso no Firebase para todos os funcionários.`,
      });
    } finally {
      setClearing(false);
    }
  }, [currentUser, isControlled, onStateChange, resolvedCanManage, tabKey, tabName]);

  // Consultores não enxergam NENHUM elemento do painel de importação
  if (!resolvedCanManage) {
    return null;
  }

  const containerClass =
    variant === 'glass'
      ? 'glass-card rounded-2xl border p-5 space-y-4'
      : 'bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-4';

  const cardClass =
    variant === 'glass'
      ? 'rounded-xl border border-border/70 bg-surface/65 px-3.5 py-2.5'
      : 'rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-zinc-800/60 px-3.5 py-2.5';

  const labelTextClass = variant === 'glass' ? 'text-ink-muted' : 'text-slate-500 dark:text-zinc-400';
  const valueTextClass = variant === 'glass' ? 'text-ink' : 'text-slate-900 dark:text-white';

  const totalLabel = tabKey === 'seguradoras' ? 'Total Serviço' : 'Total de Serviço';
  const mercadoriaLabel =
    tabKey === 'seguradoras' ? 'Total Mercadoria' : 'Total de Mercadoria';

  const displayReport = lastReport || state.lastReport || null;

  // Selo honesto de sincronização na nuvem: só exibe verde após confirmação real de gravação/leitura
  const renderCloudBadge = () => {
    if (!isFbConnected || state.cloudSyncStatus === 'not_authenticated') {
      return (
        <span
          title="Login Firebase Auth (Google ou E-mail/Senha) obrigatório para salvar e ler a base compartilhada."
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
            variant === 'glass'
              ? 'border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
          }`}
        >
          <CloudOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
          Login Firebase necessário
        </span>
      );
    }

    if (importing || clearing || state.cloudSyncStatus === 'syncing') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600 dark:text-sky-400" />
          {clearing ? 'Limpando Firebase...' : 'Enviando para o Firebase...'}
        </span>
      );
    }

    if (!hydrated || retryingRead) {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500 dark:text-zinc-400" />
          Sincronizando...
        </span>
      );
    }

    if (state.isStaleCache && state.rows.length > 0) {
      return (
        <span
          title={state.staleCacheReason || state.cloudSyncError || 'Exibindo última cópia em cache local.'}
          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
        >
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
          Cópia em cache local
        </span>
      );
    }

    if (pendingResume || state.cloudSyncStatus === 'pending') {
      return (
        <span
          title={state.cloudSyncError || 'Aguardando confirmação dos lotes pendentes no Firebase.'}
          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
        >
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
          Pendente de sincronização
        </span>
      );
    }

    if (state.cloudSyncStatus === 'error') {
      return (
        <span
          title={state.cloudSyncError || 'Erro ao sincronizar com o Firebase.'}
          className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800"
        >
          <AlertCircle className="h-3.5 w-3.5 text-red-600" />
          Erro ao sincronizar
        </span>
      );
    }

    if (state.cloudSyncStatus === 'synced' && (state.rows.length > 0 || state.lastImportedAt)) {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
            variant === 'glass'
              ? 'border-emerald-300/70 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
          }`}
        >
          <Cloud className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Salvo no Firebase (Nuvem)
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-300">
        <Cloud className="h-3.5 w-3.5 text-slate-400 dark:text-zinc-500" />
        Aguardando importação
      </span>
    );
  };

  const panelContentId = `shared-import-panel-${tabKey}`;

  return (
    <section
      aria-label={`Importação compartilhada Excel/CSV — ${tabName}`}
      className={panelExpanded ? containerClass : `${containerClass.replace('p-5 space-y-4', 'px-4 py-3 sm:px-5')}`}
    >
      {/* Barra superior compacta (visível tanto recolhida quanto expandida) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <FileSpreadsheet className="h-4.5 w-4.5 shrink-0 text-[#C8102E]" />
            <h2 className={`text-sm font-bold tracking-tight sm:text-base ${valueTextClass}`}>
              Importação Compartilhada MicroWork — {tabName}{titleSuffix ? ` ${titleSuffix}` : ''}
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                resolvedUnit === 'guanambi'
                  ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200'
                  : 'border-slate-300 bg-slate-100 text-slate-800 dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200'
              }`}
            >
              Importando para: {unitLabel}
            </span>
            {renderCloudBadge()}
            {!panelExpanded && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                  coverageSummary.missingRanges.length > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200'
                    : coverageSummary.isUpToDate
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : variant === 'glass'
                        ? 'border-border bg-surface/70 text-ink-muted'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-300'
                }`}
              >
                <CalendarDays className="h-3 w-3 shrink-0" />
                <span>
                  {compactCoverageSummary
                    ? `Cobertura: ${compactCoverageSummary}`
                    : 'Sem período importado'}
                </span>
                {coverageSummary.missingRanges.length > 0 && (
                  <span className="font-bold">
                    · {coverageSummary.missingBusinessDays.length} dia(s) útil(eis) pendente(s)
                  </span>
                )}
                {coverageSummary.missingRanges.length === 0 && coverageSummary.isUpToDate && (
                  <span className="font-semibold">· Em dia</span>
                )}
              </span>
            )}
            {!panelExpanded && pendingResume && (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200">
                <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                Envio pendente
              </span>
            )}
          </div>
          {panelExpanded && (
            <p className={`mt-0.5 text-xs ${labelTextClass}`}>
              Importe arquivos <span className="font-mono">.xlsx</span>,{' '}
              <span className="font-mono">.xls</span> ou <span className="font-mono">.csv</span>. Mesclagem automática por chave estável (não apaga histórico fora do período).
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {panelExpanded && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="hidden"
                onChange={(e) => void handleSelectFile(e)}
              />
              <button
                type="button"
                disabled={importing || clearing || !isFbConnected}
                title={
                  !isFbConnected
                    ? 'Conecte sua conta Google para habilitar a importação na nuvem'
                    : 'Importar e mesclar planilha Excel/CSV diretamente no Firebase'
                }
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#C8102E] px-3.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#A50D25] disabled:cursor-not-allowed disabled:opacity-55"
              >
                {importing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {importing ? 'Importando...' : 'Importar Excel/CSV'}
              </button>

              {resolvedCanClear && (
                <button
                  type="button"
                  disabled={importing || clearing || !isFbConnected || (state.rows.length === 0 && !state.lastImportedAt)}
                  onClick={() => setConfirmClearOpen(true)}
                  className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                    variant === 'glass'
                      ? 'border-border bg-card text-ink hover:border-red-300 hover:bg-red-50 hover:text-red-700'
                      : 'border-slate-200 dark:border-white/15 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:border-red-300 hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-700 dark:hover:text-red-300'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Limpar
                </button>
              )}
            </>
          )}

          <button
            type="button"
            aria-expanded={panelExpanded}
            aria-controls={panelContentId}
            onClick={() => setPanelExpanded((prev) => !prev)}
            className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
              variant === 'glass'
                ? 'border-border bg-card text-ink hover:bg-surface'
                : 'border-slate-300 dark:border-white/15 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700'
            }`}
          >
            {panelExpanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                Recolher
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                Expandir
              </>
            )}
          </button>
        </div>
      </div>

      {panelExpanded && (
        <div id={panelContentId} className="space-y-4">
      {/* Aviso bloqueante quando sessão não tem Firebase Auth (Google ou E-mail/Senha) */}
      {!isFbConnected && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2.5 max-w-2xl">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">
                Importação bloqueada nesta sessão (sem login Firebase Auth — Google ou E-mail/Senha)
              </p>
              <p className="mt-0.5 text-[11px] text-amber-900">
                Para garantir que todos os funcionários vejam exatamente os mesmos dados em qualquer computador, as planilhas só são gravadas no Firebase compartilhado. Entre com Google ou com E-mail e Senha no card acima para importar e sincronizar.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={signingInGoogle}
            onClick={() => void handleInlineGoogleLogin()}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-amber-700 px-3 text-xs font-bold text-white transition-colors hover:bg-amber-800 disabled:opacity-60"
          >
            <LogIn className="h-3.5 w-3.5" />
            {signingInGoogle ? 'Conectando...' : 'Entrar com Google'}
          </button>
        </div>
      )}

      {/* Controle de cobertura de importação (dias úteis 5x2, sem feriados inventados) */}
      <div
        className={`rounded-xl border px-4 py-3 space-y-2.5 ${
          coverageSummary.missingRanges.length > 0
            ? 'border-amber-300 bg-amber-50/75 text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100'
            : coverageSummary.isUpToDate
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100'
              : variant === 'glass'
                ? 'border-border bg-surface/65 text-ink'
                : 'border-slate-200 bg-slate-50/75 text-slate-800 dark:border-white/10 dark:bg-zinc-800/60 dark:text-zinc-100'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <CalendarDays
              className={`h-4 w-4 shrink-0 ${
                coverageSummary.missingRanges.length > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : coverageSummary.isUpToDate
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-zinc-400'
              }`}
            />
            <span className="font-bold">Cobertura de Importação ({tabName})</span>
            <span className="rounded border border-black/10 dark:border-white/15 bg-white/80 dark:bg-zinc-900/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-700 dark:text-zinc-200">
              {getImportCoverageDateBasisLabel(tabKey)}
            </span>
            <span className="text-[11px] font-medium">
              {compactCoverageSummary ? (
                <>
                  Período armazenado:{' '}
                  <strong className="tabular-nums">{compactCoverageSummary}</strong>
                </>
              ) : (
                <>
                  Última data coberta:{' '}
                  <strong className="tabular-nums">
                    {formatIsoDateBR(coverageSummary.lastCoveredDate)}
                  </strong>
                </>
              )}
            </span>
            {coverageSummary.isUpToDate && (
              <span className="inline-flex items-center gap-1 rounded border border-emerald-300 dark:border-emerald-500/35 bg-emerald-100/90 dark:bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                Cobertura em dia (escala 5x2)
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setHistoryExpanded((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-black/10 dark:border-white/15 bg-white/85 dark:bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-zinc-200 transition-colors hover:bg-white dark:hover:bg-zinc-700"
          >
            <History className="h-3 w-3" />
            Histórico ({importHistory.length})
            {historyExpanded ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
        </div>

        {coverageSummary.missingRanges.length > 0 ? (
          <div className="space-y-1.5">
            {coverageSummary.missingRanges.map((range) => {
              const label = formatCoverageRangeBR(range);
              const key = `${range.start}_${range.end}`;
              const isCopied = copiedRangeKey === key;
              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/90 dark:border-amber-500/30 bg-white/90 dark:bg-zinc-900/70 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2 text-amber-950 dark:text-amber-100">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>
                      <strong>Faltam importar:</strong>{' '}
                      <span className="font-mono font-bold tabular-nums">{label}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCoverageRange(range)}
                    title={`Copiar "${label}" para usar no filtro do Microwork`}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-amber-300 bg-amber-100/80 px-2.5 text-[11px] font-bold text-amber-900 transition-colors hover:bg-amber-200/80"
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-700" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copiar período
                      </>
                    )}
                  </button>
                </div>
              );
            })}
            <p className="text-[11px] text-amber-900/90">
              {coverageSummary.missingBusinessDays.length} dia(s) útil(eis) pendente(s) até hoje ({formatIsoDateBR(coverageSummary.todayIso)}). Fins de semana ficam fora pela escala 5x2.
            </p>
          </div>
        ) : !coverageSummary.hasAnyCoverage ? (
          <p className="text-[11px] text-slate-600">
            Base limpa. Ao importar uma planilha, confirme o período coberto para retomar o controle de dias úteis (5x2).
          </p>
        ) : (
          <p className="text-[11px] text-emerald-900/90 dark:text-emerald-200/90">
            Nenhum dia útil (seg–sex) sem importação até hoje ({formatIsoDateBR(coverageSummary.todayIso)}).
          </p>
        )}

        {historyExpanded && (
          <div className="mt-2 overflow-x-auto rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900">
            {importHistory.length === 0 ? (
              <div className="px-3.5 py-3 text-[11px] text-slate-500 dark:text-zinc-400">
                {coverageSummary.baselineCoveredThrough
                  ? `Base histórica considerada coberta até ${formatIsoDateBR(coverageSummary.baselineCoveredThrough)}. As próximas importações aparecerão aqui com arquivo, período, linhas e O.S. distintas.`
                  : 'Nenhum registro de importação salvo ainda.'}
              </div>
            ) : (
              <table className="w-full min-w-[680px] text-left text-[11px] text-slate-700 dark:text-zinc-200">
                <thead className="border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-800/70 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                  <tr>
                    <th className="px-3 py-2">Período coberto</th>
                    <th className="px-3 py-2">Importado em</th>
                    <th className="px-3 py-2">Arquivo</th>
                    <th className="px-3 py-2 text-right">Linhas</th>
                    <th className="px-3 py-2 text-right">O.S. distintas</th>
                    <th className="px-3 py-2">Por</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {importHistory.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40">
                      <td className="px-3 py-2 font-mono font-semibold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                        {formatCoverageRangeBR({
                          start: entry.periodStart,
                          end: entry.periodEnd,
                        })}
                      </td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                        {formatLastImportDateTime(entry.importedAt)}
                      </td>
                      <td className="px-3 py-2 max-w-[220px] truncate" title={entry.fileName}>
                        {entry.fileName}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {entry.rowCount.toLocaleString('pt-BR')}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {entry.distinctOsCount.toLocaleString('pt-BR')}
                      </td>
                      <td className="px-3 py-2 max-w-[140px] truncate">
                        {entry.importedByName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Modal de confirmação/ajuste do período coberto antes de enviar para o Firebase */}
      {pendingConfirm &&
        !importing &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`confirm-period-${tabKey}`}
            className="fixed inset-0 z-[9995] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
          >
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/15 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden text-xs text-slate-900 dark:text-zinc-100">
              <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-white/10 flex items-start justify-between gap-3 bg-white dark:bg-zinc-900">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-[#C8102E] shrink-0" />
                    <h3 id={`confirm-period-${tabKey}`} className="text-sm font-bold text-slate-900 dark:text-white">
                      Confirmar período coberto antes de enviar ({pendingConfirm.fileName})
                    </h3>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
                    Detectado automaticamente <strong>{getImportCoverageDateBasisLabel(tabKey)}</strong>. Ajuste se algum dia útil do filtro do Microwork não teve movimento, para que ele não apareça como pendente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  aria-label="Cancelar confirmação de período"
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
                {pendingConfirm.usedFallbackColumn && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                    Coluna principal sem datas válidas neste arquivo — período preenchido pela coluna alternativa; revise antes de confirmar.
                  </div>
                )}
                {!pendingConfirm.detectedFromRows && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                    Nenhuma data válida encontrada no arquivo — informe manualmente o período tirado no Microwork.
                  </div>
                )}
                {tabKey === 'relatorio' && pendingConfirm.hasCompletionDateColumn === false && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                    Atenção: este arquivo não trouxe coluna de conclusão/fechamento/faturamento. O sistema usará Data de Entrega (e Emissão como último recurso).
                  </div>
                )}
                {(pendingConfirm.skippedOtherUnit ?? 0) > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                    Separação automática: {pendingConfirm.skippedOtherUnit?.toLocaleString('pt-BR')} linha(s) identificada(s) como {pendingConfirm.skippedOtherUnitLabel} foram ignoradas para não misturar em {unitLabel}.
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-zinc-200 tabular-nums">
                  {typeof pendingConfirm.report.rowsRead === 'number' && (
                    <span className="rounded border border-sky-200 dark:border-sky-500/30 bg-sky-50/70 dark:bg-sky-500/10 px-2 py-0.5">
                      Lidas: {pendingConfirm.report.rowsRead.toLocaleString('pt-BR')}
                    </span>
                  )}
                  <span className="rounded border border-sky-200 dark:border-sky-500/30 bg-sky-50/70 dark:bg-sky-500/10 px-2 py-0.5">
                    Mantidas: {pendingConfirm.fileRowCount.toLocaleString('pt-BR')}
                  </span>
                  <span className="rounded border border-sky-200 dark:border-sky-500/30 bg-sky-50/70 dark:bg-sky-500/10 px-2 py-0.5">
                    Dup. ignoradas: {pendingConfirm.report.duplicateCount.toLocaleString('pt-BR')}
                  </span>
                  <span className="rounded border border-sky-200 dark:border-sky-500/30 bg-sky-50/70 dark:bg-sky-500/10 px-2 py-0.5">
                    {pendingConfirm.fileDistinctOsCount.toLocaleString('pt-BR')} O.S. distinta(s)
                  </span>
                  <span className="rounded border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 px-2 py-0.5 text-emerald-800 dark:text-emerald-300">
                    Valor total: {formatCurrencyBRL(pendingConfirm.fileTotalValue)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-800/50 p-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor={`coverage-start-${tabKey}`}
                      className="text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-zinc-400"
                    >
                      Período início
                    </label>
                    <input
                      id={`coverage-start-${tabKey}`}
                      type="date"
                      value={confirmStartDate}
                      onChange={(e) => setConfirmStartDate(e.target.value)}
                      className="h-9 rounded-lg border border-sky-300 dark:border-white/15 bg-white dark:bg-zinc-900 px-2.5 text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor={`coverage-end-${tabKey}`}
                      className="text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-zinc-400"
                    >
                      Período fim
                    </label>
                    <input
                      id={`coverage-end-${tabKey}`}
                      type="date"
                      value={confirmEndDate}
                      onChange={(e) => setConfirmEndDate(e.target.value)}
                      className="h-9 rounded-lg border border-sky-300 dark:border-white/15 bg-white dark:bg-zinc-900 px-2.5 text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-zinc-300 tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400">+{pendingConfirm.report.addedCount} nova(s)</span>
                  <span className="text-sky-700 dark:text-sky-400">~{pendingConfirm.report.updatedCount} atualizada(s)</span>
                  <span>={pendingConfirm.report.duplicateCount} dup.</span>
                  {pendingConfirm.report.errorCount > 0 && (
                    <span className="text-red-700 dark:text-red-400">{pendingConfirm.report.errorCount} erro(s)</span>
                  )}
                </div>

                {feedback?.kind === 'error' && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-800">
                    {feedback.message}
                  </div>
                )}
              </div>

              <div className="shrink-0 sticky bottom-0 z-10 px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-900 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Mesclagem segura: nenhum registro de outros períodos será apagado.
                </span>
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPendingConfirm(null)}
                    className="h-10 sm:h-9 cursor-pointer rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-zinc-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center justify-center"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmPendingImport}
                    className="inline-flex h-10 sm:h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#C8102E] px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#A50D25]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Confirmar e enviar
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {progress && (<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[{ id: 'exportando', label: '1. Exportando do Microwork', fases: ['reading', 'parsing'] }, { id: 'importando', label: '2. Importando o arquivo', fases: ['parsing', 'uploading'] }, { id: 'mesclando', label: '3. Mesclando os dados', fases: ['merging', 'uploading'] }, { id: 'salvo', label: '4. Salvo no Firebase', fases: ['done'] }].map((etapa) => { const ordem = ['reading', 'parsing', 'merging', 'uploading', 'done']; const atual = ordem.indexOf(progress.phase); const minha = Math.max(...etapa.fases.map((f) => ordem.indexOf(f))); const feita = progress.phase === 'done' || atual > minha; const ativa = !feita && etapa.fases.includes(progress.phase); return (<div key={etapa.id} className={feita ? 'rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800' : ativa ? 'rounded-xl border border-[#C8102E]/40 bg-red-50 px-3 py-2 text-xs font-bold text-[#C8102E] shadow-sm' : 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-400'}><span className="mr-1">{feita ? '✓' : ativa ? '●' : '○'}</span>{etapa.label}{ativa ? <span className="block pt-0.5 font-mono text-[11px]">{progress.percent}%</span> : null}</div>); })}</div>)}
      {/* Barra de progresso para arquivos grandes com chunks confirmados e erro/HTTP em tempo real */}
      {progress && (
        <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-800/60 px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-zinc-100">
            <span className="flex items-center gap-1.5 min-w-0">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C8102E] shrink-0" />
              <span className="break-words">{progress.message}</span>
            </span>
            <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[11px]">
              {typeof progress.totalChunks === 'number' && progress.totalChunks > 0 && (
                <span className="rounded border border-slate-300 dark:border-white/15 bg-white dark:bg-zinc-900 px-2 py-0.5 font-bold text-slate-800 dark:text-zinc-100">
                  {progress.confirmedChunks ?? 0}/{progress.totalChunks} chunks confirmados
                </span>
              )}
              <span>{progress.percent}%</span>
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-700">
            <div
              className="h-full rounded-full bg-[#C8102E] transition-all duration-200"
              style={{ width: `${Math.max(2, Math.min(100, progress.percent))}%` }}
            />
          </div>
          {progress.lastError && (
            <div
              role="status"
              className="rounded-md border border-amber-300 bg-amber-50 dark:border-amber-500/35 dark:bg-amber-500/15 px-3 py-2 text-[11px] text-amber-950 dark:text-amber-100 space-y-0.5"
            >
              <div className="font-bold flex flex-wrap items-center gap-2">
                <span>
                  Tentativa {progress.retryAttempt || 1}/{progress.maxRetryAttempts || 5}
                </span>
                {progress.lastErrorCode && (
                  <span className="rounded bg-amber-200/80 dark:bg-amber-500/30 px-1.5 py-0.5 font-mono text-[10px]">
                    {progress.lastErrorCode}
                    {progress.lastHttpStatus ? ` · HTTP ${progress.lastHttpStatus}` : ''}
                  </span>
                )}
              </div>
              <p className="break-words">{progress.lastError}</p>
            </div>
          )}
        </div>
      )}

      {/* Relatório da última importação */}
      {displayReport && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-zinc-800/60 px-3.5 py-2 text-[11px] font-semibold text-slate-700 dark:text-zinc-200 tabular-nums">
          <span className="text-slate-500 dark:text-zinc-400 uppercase tracking-wide text-[10px]">
            Último relatório:
          </span>
          {typeof displayReport.rowsRead === 'number' && (
            <span className="text-slate-700 dark:text-zinc-200">
              Lidas: <strong>{displayReport.rowsRead.toLocaleString('pt-BR')}</strong>
            </span>
          )}
          {typeof displayReport.rowsKept === 'number' && (
            <span className="text-slate-700 dark:text-zinc-200">
              Mantidas: <strong>{displayReport.rowsKept.toLocaleString('pt-BR')}</strong>
            </span>
          )}
          <span className="text-emerald-700 dark:text-emerald-400">
            Importadas: <strong>{displayReport.addedCount}</strong>
          </span>
          <span className="text-sky-700 dark:text-sky-400">
            Atualizadas: <strong>{displayReport.updatedCount}</strong>
          </span>
          <span className="text-slate-600 dark:text-zinc-300">
            Duplicadas ignoradas: <strong>{displayReport.duplicateCount}</strong>
          </span>
          {typeof displayReport.distinctOsCount === 'number' && (
            <span className="text-slate-700 dark:text-zinc-200">
              O.S. distintas: <strong>{displayReport.distinctOsCount.toLocaleString('pt-BR')}</strong>
            </span>
          )}
          {typeof displayReport.totalValue === 'number' && (
            <span className="text-emerald-800 dark:text-emerald-300">
              Valor total: <strong>{formatCurrencyBRL(displayReport.totalValue)}</strong>
            </span>
          )}
          <span className={displayReport.errorCount > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-500 dark:text-zinc-400'}>
            Erros: <strong>{displayReport.errorCount}</strong>
          </span>
        </div>
      )}

      {/* Confirmação forte antes de limpar a nuvem */}
      {confirmClearOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={`confirm-clear-${tabKey}`}
            className="fixed inset-0 z-[9995] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
          >
            <div className="bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-500/30 rounded-xl shadow-2xl w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden text-xs text-red-950 dark:text-zinc-100">
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-2">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p id={`confirm-clear-${tabKey}`} className="text-sm font-bold text-red-900 dark:text-red-200">
                      Atenção: esta ação APAGA permanentemente {state.rows.length.toLocaleString('pt-BR')} linha(s) da aba {tabName} no Firebase para TODOS os funcionários.
                    </p>
                    <p className="mt-1.5 text-xs text-red-800 dark:text-zinc-300">
                      Para atualizar um dia ou mês, você não precisa limpar — basta importar o novo arquivo que o sistema mescla automaticamente. Deseja mesmo apagar toda a base?
                    </p>
                  </div>
                </div>
              </div>
              <div className="shrink-0 sticky bottom-0 z-10 px-4 sm:px-5 py-3 border-t border-red-200/70 dark:border-white/10 bg-red-50/70 dark:bg-zinc-900 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => setConfirmClearOpen(false)}
                  className="h-10 sm:h-9 cursor-pointer rounded-md border border-red-200 dark:border-white/15 bg-white dark:bg-zinc-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700 inline-flex items-center justify-center"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleConfirmClear()}
                  className="h-10 sm:h-9 cursor-pointer rounded-md bg-red-600 px-3.5 text-xs font-bold text-white hover:bg-red-700 shadow-sm disabled:opacity-60 inline-flex items-center justify-center"
                >
                  {clearing ? 'Limpando nuvem...' : 'Sim, apagar toda a nuvem'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Botão de retomada segura quando um envio é interrompido no meio (persistido em IndexedDB) */}
      {pendingResume && !importing && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div className="max-w-2xl space-y-1">
            <p className="font-bold">
              Envio pendente ({pendingResume.fileName}): {pendingResume.confirmedChunkIndexes.length} de {pendingResume.chunksTotal || '?'} chunk(s) já confirmados no Firebase.
              {pendingResume.lastErrorCode ? (
                <span className="ml-2 rounded bg-amber-200/80 px-1.5 py-0.5 font-mono text-[10px]">
                  {pendingResume.lastErrorCode}
                  {pendingResume.lastHttpStatus ? ` · HTTP ${pendingResume.lastHttpStatus}` : ''}
                </span>
              ) : null}
            </p>
            <p className="text-[11px] text-amber-900">
              {pendingResume.lastError
                ? `${pendingResume.lastError} Os chunks já confirmados continuam salvos; retome sem regravar o que já subiu.`
                : 'Clique em retomar para enviar apenas os chunks pendentes sem regravar o que já foi confirmado.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPendingResume(null);
                void clearPendingUploadQueue(tabKey, resolvedUnit);
              }}
              className="cursor-pointer rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Descartar retomada
            </button>
            <button
              type="button"
              disabled={!isFbConnected}
              onClick={handleResumeUpload}
              className="cursor-pointer rounded-md bg-amber-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              Retomar envio pendente
            </button>
          </div>
        </div>
      )}

      {/* Aviso de cópia em cache local (ex.: cota 429 / rede) sem limpar dados já exibidos */}
      {hydrated &&
        !importing &&
        (state.isStaleCache ||
          ((state.cloudSyncStatus === 'error' || state.cloudSyncStatus === 'pending') &&
            (state.rows.length > 0 || (state.cloudMetaStats?.totalRows ?? 0) > 0))) && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
          >
            <div className="flex items-start gap-2 max-w-2xl">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">
                  {state.rows.length > 0
                    ? 'Exibindo a última cópia sincronizada localmente (sem apagar os dados da tela).'
                    : `Base na nuvem existe (${(state.cloudMetaStats?.totalRows ?? 0).toLocaleString('pt-BR')} linha(s)), mas a leitura foi limitada temporariamente.`}
                </p>
                <p className="mt-0.5 text-[11px] text-amber-900">
                  {state.staleCacheReason || state.cloudSyncError || 'Sincronização temporariamente indisponível.'}
                  {(state.lastSuccessfulSyncAt || state.updatedAt || state.lastImportedAt) && (
                    <>
                      {' '}
                      Última sincronização:{' '}
                      <strong>
                        {formatLastImportDateTime(
                          state.lastSuccessfulSyncAt || state.updatedAt || state.lastImportedAt
                        )}
                      </strong>
                      .
                    </>
                  )}{' '}
                  Sem novas tentativas automáticas para poupar a cota.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={retryingRead || !isFbConnected}
              onClick={() => void handleRetryReadCloud()}
              className="cursor-pointer rounded-md bg-amber-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              {retryingRead ? 'Sincronizando...' : 'Tentar sincronizar agora'}
            </button>
          </div>
        )}

      {/* Erro de leitura inicial da nuvem quando não há dados nem metadados em cache */}
      {hydrated &&
        !importing &&
        !state.isStaleCache &&
        state.rows.length === 0 &&
        !(state.cloudMetaStats && state.cloudMetaStats.totalRows > 0) &&
        (state.cloudSyncStatus === 'error' || state.cloudSyncStatus === 'pending') &&
        state.cloudSyncError &&
        !feedback && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{state.cloudSyncError}</span>
            </div>
            <button
              type="button"
              disabled={retryingRead}
              onClick={() => void handleRetryReadCloud()}
              className="cursor-pointer rounded-md bg-red-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
            >
              {retryingRead ? 'Tentando...' : 'Tentar novamente'}
            </button>
          </div>
        )}

      {/* Feedback de importação / erro */}
      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            feedback.kind === 'error'
              ? 'border-red-300 bg-red-50 text-red-900'
              : feedback.kind === 'warning'
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.kind === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            ) : feedback.kind === 'warning' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar aviso"
            className="cursor-pointer rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Cards de resumo */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
        <div className={cardClass}>
          <span className={`block text-[10px] font-bold uppercase tracking-wider ${labelTextClass}`}>
            {totalLabel}
          </span>
          <span className={`mt-1 block text-sm font-extrabold tabular-nums ${valueTextClass}`}>
            {formatCurrencyBRL(summary.totalServico)}
          </span>
        </div>
        <div className={cardClass}>
          <span className={`block text-[10px] font-bold uppercase tracking-wider ${labelTextClass}`}>
            {mercadoriaLabel}
          </span>
          <span className={`mt-1 block text-sm font-extrabold tabular-nums ${valueTextClass}`}>
            {formatCurrencyBRL(summary.totalMercadoria)}
          </span>
        </div>
        <div className={cardClass}>
          <span className={`block text-[10px] font-bold uppercase tracking-wider ${labelTextClass}`}>
            Valor Total
          </span>
          <span className="mt-1 block text-sm font-extrabold tabular-nums text-[#C8102E]">
            {formatCurrencyBRL(summary.valorTotal)}
          </span>
        </div>
        <div className={cardClass}>
          <span className={`block text-[10px] font-bold uppercase tracking-wider ${labelTextClass}`}>
            Linhas (Exib. / Total)
          </span>
          <span className={`mt-1 block text-sm font-extrabold tabular-nums ${valueTextClass}`}>
            {state.rows.length === 0 && state.cloudMetaStats && state.cloudMetaStats.totalRows > 0
              ? `${summary.totalRows} (nuvem)`
              : `${summary.displayedRows} / ${summary.totalRows}`}
          </span>
        </div>
        <div className={cardClass}>
          <span className={`block text-[10px] font-bold uppercase tracking-wider ${labelTextClass}`}>
            O.S. Distintas
          </span>
          <span className={`mt-1 block text-sm font-extrabold tabular-nums ${valueTextClass}`}>
            {summary.distinctOsCount}
          </span>
        </div>
        <div className={cardClass}>
          <span className={`block text-[10px] font-bold uppercase tracking-wider ${labelTextClass}`}>
            Última atualização na nuvem
          </span>
          <span className={`mt-1 block truncate text-xs font-bold tabular-nums ${valueTextClass}`}>
            {formatLastImportDateTime(state.lastImportedAt)}
          </span>
        </div>
        <div className={cardClass}>
          <span className={`block text-[10px] font-bold uppercase tracking-wider ${labelTextClass}`}>
            Importado por
          </span>
          <span className={`mt-1 flex items-center gap-1 truncate text-xs font-bold ${valueTextClass}`}>
            <User className="h-3 w-3 shrink-0 text-brand-text" />
            <span className="truncate">
              {state.importedByName || state.importedByEmail || (state.lastImportedAt ? 'Gestor/Admin' : '—')}
            </span>
          </span>
        </div>
      </div>

      {/* Estado vazio ou tabela bruta paginada */}
      {!hydrated ? (
        <div
          className={`rounded-lg border border-dashed px-4 py-8 text-center text-xs ${labelTextClass} ${
            variant === 'glass' ? 'border-border' : 'border-slate-200 dark:border-white/10'
          }`}
        >
          Sincronizando dados compartilhados do Firebase...
        </div>
      ) : state.rows.length === 0 ? (
        state.cloudMetaStats && state.cloudMetaStats.totalRows > 0 ? (
          <div
            className={`rounded-lg border border-dashed px-4 py-8 text-center ${
              variant === 'glass'
                ? 'border-amber-300/70 bg-amber-50/40'
                : 'border-amber-300 bg-amber-50/50 dark:border-amber-500/35 dark:bg-amber-500/10'
            }`}
          >
            <AlertTriangle className="mx-auto h-8 w-8 text-amber-600 dark:text-amber-400" />
            <p className={`mt-2 text-xs font-semibold ${valueTextClass}`}>
              A aba {tabName} possui{' '}
              {state.cloudMetaStats.totalRows.toLocaleString('pt-BR')} linha(s) salvas na nuvem, mas ainda não foi possível baixar a lista neste navegador.
            </p>
            <p className={`mt-1 text-[11px] ${labelTextClass}`}>
              {state.staleCacheReason || state.cloudSyncError || 'Aguarde alguns instantes e clique em "Tentar sincronizar agora".'}
            </p>
          </div>
        ) : (
          <div
            className={`rounded-lg border border-dashed px-4 py-8 text-center ${
              variant === 'glass'
                ? 'border-border bg-surface/40'
                : 'border-slate-200 bg-slate-50/50 dark:border-white/10 dark:bg-zinc-800/40'
            }`}
          >
            <FileSpreadsheet className={`mx-auto h-8 w-8 opacity-40 ${labelTextClass}`} />
            <p className={`mt-2 text-xs font-semibold ${valueTextClass}`}>
              {isFbConnected
                ? `Nenhuma planilha importada na aba ${tabName} ainda.`
                : 'Conecte com o Google para carregar e importar dados compartilhados.'}
            </p>
            <p className={`mt-1 text-[11px] ${labelTextClass}`}>
              {isFbConnected
                ? 'Clique em "Importar Excel/CSV" para enviar o histórico ao Firebase e compartilhar com toda a equipe.'
                : 'Sessões somente por senha não acessam nem gravam na nuvem compartilhada.'}
            </p>
          </div>
        )
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {tableExpanded ? (
              <div className="relative w-full max-w-md">
                <Search
                  className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${labelTextClass}`}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar em qualquer coluna (O.S., placa, pessoa, modelo, técnico...)"
                  aria-label={`Buscar registros importados na aba ${tabName}`}
                  className={`h-9 w-full rounded-lg border pl-8 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-[#C8102E]/25 ${
                    variant === 'glass'
                      ? 'border-border bg-card text-ink placeholder:text-ink-muted focus:border-brand'
                      : 'border-slate-200 dark:border-white/15 bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:border-[#C8102E]'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpar busca"
                    className={`absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 ${labelTextClass} hover:opacity-100`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <span className={`text-[11px] ${labelTextClass}`}>
                Dados compartilhados alimentando todos os cards, filtros, busca e tabela da aba {tabName}.
              </span>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {state.lastFileName && (
                <span className={`truncate text-[11px] ${labelTextClass}`}>
                  Último arquivo: <strong className={valueTextClass}>{state.lastFileName}</strong>
                </span>
              )}
              <button
                type="button"
                onClick={() => setTableExpanded((prev) => !prev)}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  variant === 'glass'
                    ? 'border-border bg-card text-ink hover:bg-surface'
                    : 'border-slate-200 dark:border-white/15 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700'
                }`}
              >
                {tableExpanded
                  ? 'Ocultar planilha bruta'
                  : `Ver planilha bruta (${state.rows.length.toLocaleString('pt-BR')})`}
              </button>
            </div>
          </div>

          {tableExpanded && (
            <>
              <div
                className={`overflow-x-auto rounded-lg border ${
                  variant === 'glass' ? 'border-border bg-card/85' : 'border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900'
                }`}
              >
                <table className="w-full border-collapse text-left text-xs">
                  <thead
                    className={
                      variant === 'glass'
                        ? 'border-b border-border bg-surface/80 text-ink-muted'
                        : 'border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-800/70 text-slate-600 dark:text-zinc-400'
                    }
                  >
                    <tr>
                      {columns.map((col) => (
                        <th
                          key={col.key}
                          className={`whitespace-nowrap px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide ${
                            col.alignRight ? 'text-right' : 'text-left'
                          } ${col.minWidthClass || ''}`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody
                    className={
                      variant === 'glass'
                        ? 'divide-y divide-border/60'
                        : 'divide-y divide-slate-100 dark:divide-white/5'
                    }
                  >
                    {pageRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={columns.length}
                          className={`px-4 py-8 text-center text-xs ${labelTextClass}`}
                        >
                          Nenhuma linha corresponde ao filtro &ldquo;{searchQuery}&rdquo;.
                        </td>
                      </tr>
                    ) : (
                      pageRows.map((row) => (
                        <tr
                          key={row.id}
                          className={
                            variant === 'glass'
                              ? 'transition-colors hover:bg-surface/40'
                              : 'transition-colors hover:bg-slate-50/80 dark:hover:bg-zinc-800/40'
                          }
                        >
                          {columns.map((col) => {
                            const raw = row.cells[col.key];
                            let display = '';
                            if (col.type === 'currency') {
                              display = formatCurrencyBRL(raw);
                            } else if (col.type === 'date') {
                              display = formatSpreadsheetDateBR(raw);
                            } else {
                              display = String(raw ?? '').trim() || '—';
                            }
                            return (
                              <td
                                key={col.key}
                                className={`whitespace-nowrap px-3 py-2 ${
                                  col.alignRight
                                    ? 'text-right font-mono tabular-nums font-semibold'
                                    : col.key === 'numeroOs' || col.key === 'placa' || col.key === 'chassi'
                                      ? 'font-mono tabular-nums'
                                      : ''
                                } ${valueTextClass} ${
                                  col.key === 'solicitacaoCliente'
                                    ? 'max-w-[300px] truncate'
                                    : ''
                                }`}
                                title={
                                  col.key === 'solicitacaoCliente' && display !== '—'
                                    ? display
                                    : undefined
                                }
                              >
                                {display}
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className={`tabular-nums ${labelTextClass}`}>
                    Página {safePage} de {totalPages} · exibindo {(safePage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safePage * PAGE_SIZE, filteredRows.length)} de{' '}
                    {filteredRows.length.toLocaleString('pt-BR')} linha(s)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 ${
                        variant === 'glass'
                          ? 'border-border bg-card text-ink'
                          : 'border-slate-200 dark:border-white/15 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200'
                      }`}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Anterior
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 ${
                        variant === 'glass'
                          ? 'border-border bg-card text-ink'
                          : 'border-slate-200 dark:border-white/15 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200'
                      }`}
                    >
                      Próxima
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
{children}
        </div>
      )}
    </section>
  );
}
