import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  FileSpreadsheet,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  computeImportedSummary,
  createEmptyTabImportState,
  filterImportedRows,
  formatCurrencyBRL,
  formatSpreadsheetDateBR,
  getColumnsForTab,
  getTabDisplayName,
  mergeAndDeduplicateRows,
  parseSpreadsheetFile,
  type LocalImportTabKey,
  type TabImportState,
} from '../../utils/localSpreadsheetImport';
import {
  clearTabImportState,
  loadTabImportState,
  saveTabImportState,
} from '../../utils/localSpreadsheetStore';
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
  onStateChange?: (
    next: TabImportState,
    meta: {
      action: 'import' | 'clear';
      addedCount?: number;
      duplicateCount?: number;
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
  onStateChange,
}: LocalExcelImportSectionProps) {
  const columns = useMemo(() => getColumnsForTab(tabKey), [tabKey]);
  const tabName = useMemo(() => getTabDisplayName(tabKey), [tabKey]);

  const isControlled = externalState !== undefined;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [internalState, setInternalState] = useState<TabImportState>(() =>
    createEmptyTabImportState(tabKey)
  );
  const [internalHydrated, setInternalHydrated] = useState(false);
  const [importing, setImporting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [tableExpanded, setTableExpanded] = useState(defaultTableExpanded);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const state = isControlled ? externalState : internalState;
  const hydrated = isControlled ? (externalHydrated ?? true) : internalHydrated;

  useEffect(() => {
    if (isControlled) return;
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
  }, [isControlled, tabKey]);

  const filteredRows = useMemo(
    () => filterImportedRows(state.rows, searchQuery, tabKey),
    [state.rows, searchQuery, tabKey]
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

  const handleSelectFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      setImporting(true);
      setFeedback(null);

      try {
        const parsed = await parseSpreadsheetFile(file, tabKey);
        if (!parsed.ok) {
          setFeedback({
            kind: 'error',
            message: parsed.error,
          });
          return;
        }

        const merged = mergeAndDeduplicateRows(state.rows, parsed.rows, tabKey);
        const totalDuplicates = parsed.internalDuplicates + merged.duplicateCount;
        const nowIso = new Date().toISOString();
        const nextState: TabImportState = {
          tabKey,
          rows: merged.mergedRows,
          lastImportedAt: nowIso,
          lastFileName: parsed.fileName,
          updatedAt: nowIso,
          importedByUid: currentUser?.uid || null,
          importedByName:
            currentUser?.name || currentUser?.email || (isFirebaseAuthConnected() ? 'Você' : 'Funcionário'),
          importedByEmail: currentUser?.email || null,
          cloudSyncStatus: isFirebaseAuthConnected() ? 'synced' : 'local_only',
        };

        const saveRes = await saveSharedTabImportState(tabKey, nextState, currentUser, parsed.fileName);
        nextState.cloudSyncStatus = saveRes.cloudSync;
        if (saveRes.error) {
          nextState.cloudSyncError = saveRes.error;
        }

        if (!isControlled) {
          setInternalState(nextState);
        }
        onStateChange?.(nextState, {
          action: 'import',
          addedCount: merged.addedCount,
          duplicateCount: totalDuplicates,
          fileName: parsed.fileName,
        });
        setFeedback({
          kind: 'success',
          message:
            totalDuplicates > 0
              ? `${merged.addedCount} linha(s) importada(s) · ${totalDuplicates} duplicada(s) ignorada(s) (${parsed.fileName})${saveRes.cloudSync === 'synced' ? ' — compartilhado no Firebase!' : '.'}`
              : `${merged.addedCount} linha(s) importada(s) com sucesso (${parsed.fileName})${saveRes.cloudSync === 'synced' ? ' — compartilhado no Firebase!' : '.'}`,
        });
      } finally {
        setImporting(false);
      }
    },
    [currentUser, isControlled, onStateChange, state.rows, tabKey]
  );

  const handleConfirmClear = useCallback(async () => {
    await clearSharedTabImportState(tabKey, currentUser);
    const emptyState: TabImportState = {
      ...createEmptyTabImportState(tabKey),
      cloudSyncStatus: isFirebaseAuthConnected() ? 'synced' : 'local_only',
    };
    if (!isControlled) {
      setInternalState(emptyState);
    }
    onStateChange?.(emptyState, { action: 'clear', addedCount: 0, duplicateCount: 0, fileName: null });
    setSearchQuery('');
    setPage(1);
    setConfirmClearOpen(false);
    setFeedback({
      kind: 'success',
      message: `Dados da aba ${tabName} foram limpos para todos os funcionários no Firebase.`,
    });
  }, [currentUser, isControlled, onStateChange, tabKey, tabName]);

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

  return (
    <section
      aria-label={`Importação local Excel/CSV — ${tabName}`}
      className={containerClass}
    >
      {/* Barra superior: título + privacidade + botões obrigatórios */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <FileSpreadsheet className="h-4.5 w-4.5 shrink-0 text-[#C8102E]" />
            <h2
              className={`text-sm font-bold tracking-tight sm:text-base ${valueTextClass}`}
            >
              Planilha Local MicroWork — {tabName}
            </h2>
            {isFirebaseAuthConnected() ? (
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  variant === 'glass'
                    ? 'border-emerald-300/70 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                <Cloud className="h-3.5 w-3.5 text-emerald-600" />
                Compartilhado no Firebase
              </span>
            ) : (
              <span
                title="Operando no modo local. Conecte com o Google no login para sincronizar dados no Firebase entre funcionários."
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  variant === 'glass'
                    ? 'border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'border-amber-200 bg-amber-50 text-amber-700'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
                Salvo Localmente (Sem Nuvem)
              </span>
            )}
          </div>
          <p className={`mt-0.5 text-xs ${labelTextClass}`}>
            Importe arquivos <span className="font-mono">.xlsx</span>,{' '}
            <span className="font-mono">.xls</span> ou <span className="font-mono">.csv</span> ({columns.length}{' '}
            colunas). Acesso restrito a funcionários autenticados (Firestore / local).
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
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#C8102E] px-3.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#A50D25] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Upload className="h-3.5 w-3.5" />
            {importing ? 'Lendo arquivo...' : 'Importar Excel/CSV'}
          </button>

          <button
            type="button"
            disabled={state.rows.length === 0 && !state.lastImportedAt}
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

      {/* Confirmação inline antes de apagar dados da aba */}
      {confirmClearOpen && (
        <div
          role="alertdialog"
          aria-labelledby={`confirm-clear-${tabKey}`}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <div className="max-w-xl">
            <p id={`confirm-clear-${tabKey}`} className="font-bold">
              Atenção: Limpar os dados importados da aba {tabName} removerá os registros do Firebase compartilhado para TODOS os funcionários.
            </p>
            <p className="mt-0.5 text-[11px] text-red-800">
              Esta ação apagará {state.rows.length} linha(s) em nuvem e no cache local. Tem certeza de que deseja continuar?
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="cursor-pointer rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmClear()}
              className="cursor-pointer rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 shadow-sm"
            >
              Confirmar limpeza para todos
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
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.kind === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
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

      {/* Cards de resumo recalculados conforme filtro */}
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
            <span className="truncate">{state.importedByName || state.importedByEmail || (state.lastImportedAt ? 'Funcionário' : '—')}</span>
          </span>
        </div>
      </div>

      {/* Estado vazio ou busca + tabela */}
      {!hydrated ? (
        <div
          className={`rounded-lg border border-dashed px-4 py-8 text-center text-xs ${labelTextClass} ${
            variant === 'glass' ? 'border-border' : 'border-slate-200'
          }`}
        >
          Carregando dados salvos localmente...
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
            Nenhuma planilha importada na aba {tabName} ainda.
          </p>
          <p className={`mt-1 text-[11px] ${labelTextClass}`}>
            Clique em <strong>&ldquo;Importar Excel/CSV&rdquo;</strong> para carregar o relatório do
            MicroWork ({columns.length} colunas). Os dados ficam salvos apenas neste navegador.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Busca em todas as colunas + alternador da tabela bruta */}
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
                Dados alimentando todos os cards, filtros, busca e tabela principal da aba {tabName}.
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
                  : `Ver planilha bruta (${state.rows.length})`}
              </button>
            </div>
          </div>

          {tableExpanded && (
            <>
          {/* Tabela com rolagem horizontal */}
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

          {/* Paginação leve para planilhas grandes */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className={`tabular-nums ${labelTextClass}`}>
                Página {safePage} de {totalPages} · exibindo {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredRows.length)} de {filteredRows.length} linha(s)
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
