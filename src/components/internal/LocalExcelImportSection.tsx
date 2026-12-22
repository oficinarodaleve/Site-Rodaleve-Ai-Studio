import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  Loader2,
  LogIn,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../../lib/firebase';
import { isGestorOrAdminRole, resolveCurrentFirebaseStaffProfile } from '../../lib/staffProfiles';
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
  clearSharedTabImportState,
  isFirebaseAuthConnected,
  loadSharedTabImportState,
  saveSharedTabImportState,
  type SharedImportUserContext,
} from '../../utils/sharedSpreadsheetStore';

interface LocalExcelImportSectionProps {
  tabKey: LocalImportTabKey;
  variant?: 'slate' | 'glass';
  externalState?: TabImportState;
  externalHydrated?: boolean;
  defaultTableExpanded?: boolean;
  currentUser?: SharedImportUserContext | null;
  canManageImport?: boolean;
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
  variant = 'slate',
  externalState,
  externalHydrated,
  defaultTableExpanded = true,
  currentUser,
  canManageImport,
  firebaseAuthenticated,
  onRequireGoogleLogin,
  onGoogleLoginSuccess,
  onStateChange,
}: LocalExcelImportSectionProps) {
  // RBAC: Consultor NÃO pode ver o painel de importação nem nenhum metadado dele
  const resolvedCanManage =
    canManageImport !== undefined
      ? canManageImport
      : currentUser?.role
        ? isGestorOrAdminRole(currentUser.role)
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
  const [tableExpanded, setTableExpanded] = useState(defaultTableExpanded);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [lastReport, setLastReport] = useState<ImportReportStats | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  const isFbConnected = firebaseAuthenticated ?? isFirebaseAuthConnected();
  const state = isControlled ? externalState : internalState;
  const hydrated = isControlled ? (externalHydrated ?? true) : internalHydrated;

  useEffect(() => {
    if (!resolvedCanManage || isControlled) return;
    let active = true;
    setInternalHydrated(false);
    void loadSharedTabImportState(tabKey).then((loaded) => {
      if (!active) return;
      setInternalState(loaded);
      setInternalHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [isControlled, isFbConnected, resolvedCanManage, tabKey]);

  const filteredRows = useMemo(
    () => (resolvedCanManage ? filterImportedRows(state.rows, searchQuery, tabKey) : []),
    [resolvedCanManage, state.rows, searchQuery, tabKey]
  );

  const summary = useMemo(
    () => computeImportedSummary(filteredRows, state.rows.length, tabKey),
    [filteredRows, state.rows.length, tabKey]
  );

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
      await signInWithPopup(auth, googleAuthProvider);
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
      if (!isGestorOrAdminRole(profile.role)) {
        setFeedback({
          kind: 'warning',
          message: `Conectado como ${profile.name} (Consultor). Apenas Gestores e Administradores podem importar planilhas.`,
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
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setFeedback({
          kind: 'warning',
          message: 'Login Google cancelado. Conecte-se para importar na nuvem.',
        });
      } else {
        setFeedback({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Erro ao conectar com o Google.',
        });
      }
    } finally {
      setSigningInGoogle(false);
    }
  }, [onGoogleLoginSuccess, onRequireGoogleLogin]);

  const handleSelectFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      if (!resolvedCanManage) {
        setFeedback({
          kind: 'error',
          message: 'Apenas Gestores e Administradores podem importar planilhas.',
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
      setProgress({
        phase: 'reading',
        percent: 5,
        processed: 0,
        total: 1,
        message: `Iniciando leitura de ${file.name}...`,
      });

      try {
        const parsed = await parseSpreadsheetFileWithProgress(file, tabKey, (p) => {
          setProgress({
            ...p,
            percent: Math.min(50, Math.round(p.percent * 0.5)),
          });
        });
        if (!parsed.ok) {
          setFeedback({
            kind: 'error',
            message: parsed.error,
          });
          return;
        }

        setProgress({
          phase: 'merging',
          percent: 55,
          processed: 0,
          total: parsed.rows.length,
          message: `Mesclando ${parsed.rows.length.toLocaleString('pt-BR')} linha(s) com o histórico (${state.rows.length.toLocaleString('pt-BR')})...`,
        });

        await new Promise((r) => setTimeout(r, 0));

        // Atualiza sempre contra a base mais recente carregada (sem substituir histórico fora do período)
        const merged = upsertRowsWithReport(state.rows, parsed.rows, tabKey);
        const totalDuplicates = parsed.internalDuplicates + merged.duplicateCount;
        const report: ImportReportStats = {
          addedCount: merged.addedCount,
          updatedCount: merged.updatedCount,
          duplicateCount: totalDuplicates,
          errorCount: parsed.errorCount,
        };

        const candidateState: TabImportState = {
          tabKey,
          rows: merged.mergedRows,
          lastImportedAt: state.lastImportedAt,
          lastFileName: parsed.fileName,
          updatedAt: state.updatedAt,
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
        };

        const saveRes = await saveSharedTabImportState(
          tabKey,
          candidateState,
          currentUser,
          parsed.fileName,
          {
            changedIndexes: merged.changedIndexes,
            lastReport: report,
            onProgress: (p) => {
              setProgress({
                ...p,
                percent: 60 + Math.round(p.percent * 0.4),
              });
            },
          }
        );

        if (!saveRes.ok) {
          setFeedback({
            kind: saveRes.cloudSync === 'pending' ? 'warning' : 'error',
            message:
              saveRes.error ||
              'Falha ao salvar no Firebase. Nenhum dado foi marcado como sincronizado.',
          });
          return;
        }

        const confirmedState: TabImportState = {
          ...candidateState,
          lastImportedAt: saveRes.lastImportedAt || new Date().toISOString(),
          updatedAt: saveRes.updatedAt || new Date().toISOString(),
          cloudSyncStatus: 'synced',
          cloudSyncError: null,
          lastReport: report,
        };

        setLastReport(report);
        if (!isControlled) {
          setInternalState(confirmedState);
        }
        onStateChange?.(confirmedState, {
          action: 'import',
          addedCount: report.addedCount,
          updatedCount: report.updatedCount,
          duplicateCount: report.duplicateCount,
          errorCount: report.errorCount,
          fileName: parsed.fileName,
        });

        const groupInfo =
          parsed.skippedGroupHeaders && parsed.skippedGroupHeaders > 0
            ? ` (${parsed.skippedGroupHeaders} cabeçalho(s) de agrupamento ignorado(s))`
            : '';

        setFeedback({
          kind: 'success',
          message: `Salvo no Firebase (Nuvem) — ${parsed.fileName}${groupInfo}. Importadas: ${report.addedCount} · Atualizadas: ${report.updatedCount} · Duplicadas ignoradas: ${report.duplicateCount} · Erros: ${report.errorCount}.`,
        });
      } finally {
        setImporting(false);
        setProgress(null);
      }
    },
    [currentUser, isControlled, onStateChange, resolvedCanManage, state.lastImportedAt, state.rows, state.updatedAt, tabKey]
  );

  const handleConfirmClear = useCallback(async () => {
    if (!resolvedCanManage) return;
    if (!isFirebaseAuthConnected()) {
      setConfirmClearOpen(false);
      setFeedback({
        kind: 'error',
        message: 'Conecte com o Google para limpar os dados compartilhados no Firebase.',
      });
      return;
    }

    setClearing(true);
    try {
      const clearRes = await clearSharedTabImportState(tabKey, currentUser);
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
      : 'bg-white border border-slate-200 rounded-lg p-5 space-y-4';

  const cardClass =
    variant === 'glass'
      ? 'rounded-xl border border-border/70 bg-surface/65 px-3.5 py-2.5'
      : 'rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2.5';

  const labelTextClass = variant === 'glass' ? 'text-ink-muted' : 'text-slate-500';
  const valueTextClass = variant === 'glass' ? 'text-ink' : 'text-slate-900';

  const totalLabel = tabKey === 'seguradoras' ? 'Total Serviço' : 'Total de Serviço';
  const mercadoriaLabel =
    tabKey === 'seguradoras' ? 'Total Mercadoria' : 'Total de Mercadoria';

  const displayReport = lastReport || state.lastReport || null;

  // Selo honesto de sincronização na nuvem (nunca exibe "Salvo Localmente" como sucesso)
  const renderCloudBadge = () => {
    if (!isFbConnected || state.cloudSyncStatus === 'not_authenticated') {
      return (
        <span
          title="Login Google/Firebase Auth obrigatório para salvar e ler a base compartilhada."
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
            variant === 'glass'
              ? 'border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          <CloudOff className="h-3.5 w-3.5 text-amber-600" />
          Login Google necessário
        </span>
      );
    }

    if (state.cloudSyncStatus === 'pending') {
      return (
        <span
          title={state.cloudSyncError || 'Aguardando confirmação de rede com o Firebase.'}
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

    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
          variant === 'glass'
            ? 'border-emerald-300/70 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
            : 'border-emerald-200 bg-emerald-50 text-emerald-700'
        }`}
      >
        <Cloud className="h-3.5 w-3.5 text-emerald-600" />
        Salvo no Firebase (Nuvem)
      </span>
    );
  };

  return (
    <section
      aria-label={`Importação compartilhada Excel/CSV — ${tabName}`}
      className={containerClass}
    >
      {/* Barra superior */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <FileSpreadsheet className="h-4.5 w-4.5 shrink-0 text-[#C8102E]" />
            <h2 className={`text-sm font-bold tracking-tight sm:text-base ${valueTextClass}`}>
              Importação Compartilhada MicroWork — {tabName}
            </h2>
            {renderCloudBadge()}
          </div>
          <p className={`mt-0.5 text-xs ${labelTextClass}`}>
            Importe arquivos <span className="font-mono">.xlsx</span>,{' '}
            <span className="font-mono">.xls</span> ou <span className="font-mono">.csv</span>. Mesclagem automática por chave estável (não apaga histórico fora do período).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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

          <button
            type="button"
            disabled={importing || clearing || !isFbConnected || (state.rows.length === 0 && !state.lastImportedAt)}
            onClick={() => setConfirmClearOpen(true)}
            className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              variant === 'glass'
                ? 'border-border bg-card text-ink hover:border-red-300 hover:bg-red-50 hover:text-red-700'
                : 'border-slate-200 bg-white text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-red-700'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Limpar
          </button>
        </div>
      </div>

      {/* Aviso bloqueante quando sessão não tem Firebase Auth (Google) */}
      {!isFbConnected && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2.5 max-w-2xl">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">
                Importação bloqueada nesta sessão (sem login Google / Firebase Auth)
              </p>
              <p className="mt-0.5 text-[11px] text-amber-900">
                Para garantir que todos os funcionários vejam exatamente os mesmos dados em qualquer computador, as planilhas só são gravadas no Firebase compartilhado. Entre com sua conta Google autorizada para importar e sincronizar.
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

      {/* Barra de progresso para arquivos grandes */}
      {progress && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800">
            <span className="flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C8102E]" />
              {progress.message}
            </span>
            <span className="font-mono tabular-nums text-[11px]">{progress.percent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-[#C8102E] transition-all duration-200"
              style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
            />
          </div>
        </div>
      )}

      {/* Relatório da última importação */}
      {displayReport && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-[11px] font-semibold text-slate-700 tabular-nums">
          <span className="text-slate-500 uppercase tracking-wide text-[10px]">
            Último relatório:
          </span>
          <span className="text-emerald-700">
            Importadas: <strong>{displayReport.addedCount}</strong>
          </span>
          <span className="text-sky-700">
            Atualizadas: <strong>{displayReport.updatedCount}</strong>
          </span>
          <span className="text-slate-600">
            Duplicadas ignoradas: <strong>{displayReport.duplicateCount}</strong>
          </span>
          <span className={displayReport.errorCount > 0 ? 'text-red-700' : 'text-slate-500'}>
            Erros: <strong>{displayReport.errorCount}</strong>
          </span>
        </div>
      )}

      {/* Confirmação forte antes de limpar a nuvem */}
      {confirmClearOpen && (
        <div
          role="alertdialog"
          aria-labelledby={`confirm-clear-${tabKey}`}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <div className="max-w-xl">
            <p id={`confirm-clear-${tabKey}`} className="font-bold">
              Atenção: esta ação APAGA permanentemente {state.rows.length.toLocaleString('pt-BR')} linha(s) da aba {tabName} no Firebase para TODOS os funcionários.
            </p>
            <p className="mt-0.5 text-[11px] text-red-800">
              Para atualizar um dia ou mês, você não precisa limpar — basta importar o novo arquivo que o sistema mescla automaticamente. Deseja mesmo apagar toda a base?
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={clearing}
              onClick={() => setConfirmClearOpen(false)}
              className="cursor-pointer rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={clearing}
              onClick={() => void handleConfirmClear()}
              className="cursor-pointer rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 shadow-sm disabled:opacity-60"
            >
              {clearing ? 'Limpando nuvem...' : 'Sim, apagar toda a nuvem'}
            </button>
          </div>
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
            {summary.displayedRows} / {summary.totalRows}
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
            Última Importação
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
            variant === 'glass' ? 'border-border' : 'border-slate-200'
          }`}
        >
          Sincronizando dados compartilhados do Firebase...
        </div>
      ) : state.rows.length === 0 ? (
        <div
          className={`rounded-lg border border-dashed px-4 py-8 text-center ${
            variant === 'glass'
              ? 'border-border bg-surface/40'
              : 'border-slate-200 bg-slate-50/50'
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
                      : 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:border-[#C8102E]'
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
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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
                  variant === 'glass' ? 'border-border bg-card/85' : 'border-slate-200 bg-white'
                }`}
              >
                <table className="w-full border-collapse text-left text-xs">
                  <thead
                    className={
                      variant === 'glass'
                        ? 'border-b border-border bg-surface/80 text-ink-muted'
                        : 'border-b border-slate-200 bg-slate-50 text-slate-600'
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
                        : 'divide-y divide-slate-100'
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
                              : 'transition-colors hover:bg-slate-50/80'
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
                          : 'border-slate-200 bg-white text-slate-700'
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
                          : 'border-slate-200 bg-white text-slate-700'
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
    </section>
  );
}
