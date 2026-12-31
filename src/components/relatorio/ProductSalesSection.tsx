import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Copy,
  FileSpreadsheet,
  History,
  Loader2,
  Package,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ProductImportCoverageRange,
  ProductImportPreview,
  ProductSaleCategoryKey,
  ProductSalesCategoryState,
} from '../../types/relatorio';
import { formatCurrencyBRL } from '../../utils/relatorioSync';
import {
  computeProductCategoryCoverage,
  filterProductSaleRecords,
  formatProductCoverageRangeBR,
  formatProductIsoDateBR,
  formatProductSellerDisplay,
  getProductCategoryLabel,
  parseProductSalesMatrix,
  PRODUCT_CATEGORY_META,
  PRODUCT_SALE_CATEGORY_KEYS,
  readSpreadsheetFileToMatrix,
  suggestProductCategoryFromFileName,
} from '../../utils/relatorioProductSales';
import {
  clearProductCategoryBase,
  confirmAndSaveProductImport,
  type ProductImportUserContext,
} from '../../utils/relatorioProductSalesStore';
import type { ConsultantScopeState } from '../../utils/consultantScope';
import {
  filterProductMatrixByTargetUnit,
  getUnitLabel,
  normalizeUnitId,
  type UnitId,
} from '../../utils/units';
import { StaffAvatar } from '../internal/StaffAvatar';

interface ProductSalesSectionProps {
  allStates: Record<ProductSaleCategoryKey, ProductSalesCategoryState>;
  hydrated: boolean;
  unit?: UnitId;
  canImport?: boolean;
  canClearBase: boolean;
  firebaseSignedIn: boolean;
  currentUser?: ProductImportUserContext | null;
  consultantScope?: ConsultantScopeState;
  onCategoryStateChange: (
    category: ProductSaleCategoryKey,
    next: ProductSalesCategoryState
  ) => void;
  onOpenCategoryDetail?: (category: ProductSaleCategoryKey) => void;
}

const BAHIA_TIMEZONE = 'America/Bahia';

function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return 'Nunca importado';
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

function renderCloudStatusBadge(state: ProductSalesCategoryState, firebaseSignedIn: boolean) {
  if (state.isStaleCache && state.records.length > 0) {
    return (
      <span
        title={state.staleCacheReason || state.cloudSyncError || 'Exibindo cache local'}
        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
      >
        <AlertTriangle className="h-3 w-3" />
        Cache local
      </span>
    );
  }
  if (state.cloudSyncStatus === 'pending') {
    return (
      <span
        title={state.cloudSyncError || 'Pendente de sincronização na nuvem'}
        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
      >
        <AlertTriangle className="h-3 w-3" />
        Pendente nuvem
      </span>
    );
  }
  if (state.cloudSyncStatus === 'error') {
    return (
      <span
        title={state.cloudSyncError || 'Erro ao sincronizar'}
        className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700"
      >
        <AlertCircle className="h-3 w-3" />
        Erro nuvem
      </span>
    );
  }
  if (state.cloudSyncStatus === 'synced' && (state.records.length > 0 || state.lastImportedAt)) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
        <Cloud className="h-3 w-3" />
        Nuvem
      </span>
    );
  }
  if (state.records.length > 0 && !firebaseSignedIn) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
        <CloudOff className="h-3 w-3" />
        Cache local
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
      Sem dados
    </span>
  );
}

function PersonAvatar({ name, roleLabel }: { name: string; roleLabel?: string }) { return <StaffAvatar name={name} roleLabel={roleLabel} size="md" />; } function rankPeople(records: any[], pick: (r: any) => string) { const map = new Map<string, { name: string; qty: number; value: number }>(); records.forEach((r) => { const name = String(pick(r) || '').trim(); if (!name || name === '-' || name.toLowerCase() === 'null') return; const cur = map.get(name) || { name, qty: 0, value: 0 }; cur.qty += Number(r.quantity ?? r.qty ?? 0) || 0; cur.value += Number(r.totalValue ?? r.value ?? r.total ?? 0) || 0; map.set(name, cur); }); return [...map.values()].sort((a, b) => b.qty - a.qty || b.value - a.value); } function CategoryPeoplePanel({ allStates, selectedCategory }: any) { const raw: any[] = allStates?.[selectedCategory]?.records || []; const seen = new Set<string>(); const records = raw.filter((r) => { const id = String(r.id || `${r.date || ''}|${r.code || ''}|${r.description || ''}|${r.consultant || r.seller || ''}|${r.quantity || ''}|${r.totalValue || ''}`); if (seen.has(id)) return false; seen.add(id); return true; }); if (!records.length) return null; const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); const consultants = rankPeople(records, (r) => r.consultant || r.seller || r.consultor || r.vendedor); const technicians = rankPeople(records, (r) => r.technician || r.mechanic || r.mechanicName || r.tecnico || r.mecanico); const items = rankPeople(records, (r) => r.description || r.code || r.item); const list = (title: string, rows: any[], roleLabel: string, limit = 3) => <div className="min-w-0 flex-1"><h4 className="text-sm font-black">{title}</h4>{rows.length ? rows.slice(0, limit).map((p, i) => <div key={p.name} className="mt-2 flex items-center gap-2 text-sm"><span className="font-black">{i + 1}º</span><PersonAvatar name={p.name} roleLabel={roleLabel} /><span className="min-w-0 flex-1 truncate font-bold">{p.name}</span><span>{p.qty} un · {money(p.value)}</span></div>) : <p className="mt-2 text-sm text-slate-500">Sem vínculo na fonte importada.</p>}</div>; return <div className="rounded-2xl border border-slate-200 bg-white p-4"><h3 className="font-black">Desempenho da categoria selecionada — Top 3</h3><p className="text-xs text-slate-500">Mesmos registros/filtros da categoria, sem duplicar por id. Consultor vê só os próprios dados; Gestor/Admin vê todos.</p><div className="mt-3 flex flex-wrap gap-6">{list('Top 3 consultores', consultants, 'Consultor')}{list('Top 3 técnicos', technicians, 'Técnico')}</div><div className="mt-4 space-y-2">{items.slice(0, 12).map((item) => { const itemRecords = records.filter((r) => String(r.description || r.code || r.item) === item.name); const byConsultant = rankPeople(itemRecords, (r) => r.consultant || r.seller || r.consultor || r.vendedor); return <details key={item.name} className="rounded-xl bg-slate-50 p-3"><summary className="cursor-pointer text-sm font-bold">{item.name} — {item.qty} un · {money(item.value)} (quem vendeu)</summary><div className="mt-2 space-y-1">{byConsultant.map((p, i) => <div key={p.name} className="flex items-center gap-2 text-sm"><span className="font-black">{i + 1}º</span><PersonAvatar name={p.name} roleLabel="Consultor" /><span className="min-w-0 flex-1 truncate">{p.name}</span><span>{p.qty} un · {money(p.value)}</span></div>)}</div></details>; })}</div></div>; } export function ProductSalesSection({
  allStates,
  hydrated,
  unit,
  canImport = true,
  canClearBase,
  firebaseSignedIn,
  currentUser,
  consultantScope,
  onCategoryStateChange,
  onOpenCategoryDetail,
}: ProductSalesSectionProps) {
  const resolvedUnit = normalizeUnitId(unit);
  const unitLabel = getUnitLabel(resolvedUnit);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<ProductSaleCategoryKey>('staff');
  const [readingFile, setReadingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [clearingCategory, setClearingCategory] = useState<ProductSaleCategoryKey | null>(null);
  const [confirmClearCategory, setConfirmClearCategory] =
    useState<ProductSaleCategoryKey | null>(null);
  const [pendingPreview, setPendingPreview] = useState<{
    preview: ProductImportPreview;
    matrix: unknown[][];
    fileName: string;
    categoryAutoSuggested: boolean;
    skippedOtherUnit?: number;
    skippedOtherUnitLabel?: string | null;
  } | null>(null);
  const [coverageExpanded, setCoverageExpanded] = useState(false);
  const [historyCategory, setHistoryCategory] = useState<ProductSaleCategoryKey | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  const isConsultantRestricted = Boolean(consultantScope?.isRestricted);
  const currentUserEmailLower = (currentUser?.email || '').trim().toLowerCase();

  useEffect(() => {
    setPendingPreview(null);
    setConfirmClearCategory(null);
    setFeedback(null);
  }, [resolvedUnit]);

  const scopedStates = useMemo(() => {
    if (!consultantScope?.isRestricted) return allStates;
    const next = {} as Record<ProductSaleCategoryKey, ProductSalesCategoryState>;
    for (const key of PRODUCT_SALE_CATEGORY_KEYS) {
      const original = allStates[key];
      const scopedRecords = filterProductSaleRecords(original.records || [], {
        consultantScope,
      });
      const scopedHistory = (original.importHistory || []).filter((entry) => {
        if (!currentUserEmailLower) return false;
        return (entry.importedByEmail || '').trim().toLowerCase() === currentUserEmailLower;
      });
      next[key] = {
        ...original,
        records: scopedRecords,
        importHistory: scopedHistory,
        lastFileName: scopedHistory[0]?.fileName ?? null,
      };
    }
    return next;
  }, [allStates, consultantScope, currentUserEmailLower]);

  const coverageList = useMemo(
    () =>
      PRODUCT_SALE_CATEGORY_KEYS.map((key) =>
        computeProductCategoryCoverage(scopedStates[key])
      ),
    [scopedStates]
  );

  const totalImportedAcrossCategories = useMemo(
    () => coverageList.reduce((acc, c) => acc + c.rowCount, 0),
    [coverageList]
  );

  const handleCopyRange = useCallback(async (category: ProductSaleCategoryKey, range: ProductImportCoverageRange) => {
    const label = formatProductCoverageRangeBR(range);
    const key = `${category}_${range.start}_${range.end}`;
    try {
      await navigator.clipboard.writeText(label);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      setFeedback({
        kind: 'warning',
        message: `Não foi possível copiar automaticamente. Período faltante: ${label}`,
      });
    }
  }, []);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!canImport) {
        e.target.value = '';
        return;
      }
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      setFeedback(null);
      setReadingFile(true);
      try {
        const rawMatrix = await readSpreadsheetFileToMatrix(file);
        const unitFiltered = filterProductMatrixByTargetUnit(rawMatrix, resolvedUnit);
        const matrix = unitFiltered.matrix;
        const suggested = suggestProductCategoryFromFileName(file.name);
        const effectiveCategory = selectedCategory;
        const preview = parseProductSalesMatrix({
          matrix,
          category: effectiveCategory,
          fileName: file.name,
          existingRecords: allStates[effectiveCategory]?.records || [],
        });

        if (preview.validCount === 0 && unitFiltered.skippedOtherUnit > 0) {
          setFeedback({
            kind: 'warning',
            message: `Nenhum registro destinado a ${unitLabel}: ${unitFiltered.skippedOtherUnit} linha(s) identificam explicitamente ${unitFiltered.skippedOtherUnitLabel || 'a outra unidade'}. Nada foi gravado.`,
          });
          return;
        }

        setPendingPreview({
          preview,
          matrix,
          fileName: file.name,
          categoryAutoSuggested: Boolean(suggested && suggested !== effectiveCategory),
          skippedOtherUnit: unitFiltered.skippedOtherUnit,
          skippedOtherUnitLabel: unitFiltered.skippedOtherUnitLabel,
        });
      } catch (err) {
        setFeedback({
          kind: 'error',
          message:
            err instanceof Error
              ? `Falha ao ler arquivo: ${err.message}`
              : 'Não foi possível ler a planilha selecionada.',
        });
      } finally {
        setReadingFile(false);
      }
    },
    [allStates, canImport, resolvedUnit, selectedCategory, unitLabel]
  );

  // Permite trocar a categoria diretamente dentro do modal de prévia recalculando duplicatas e totais
  const handlePreviewCategorySwitch = useCallback(
    (nextCat: ProductSaleCategoryKey) => {
      if (!pendingPreview) return;
      const recalculated = parseProductSalesMatrix({
        matrix: pendingPreview.matrix,
        category: nextCat,
        fileName: pendingPreview.fileName,
        existingRecords: allStates[nextCat]?.records || [],
      });
      setSelectedCategory(nextCat);
      setPendingPreview({
        ...pendingPreview,
        preview: recalculated,
        categoryAutoSuggested: false,
      });
    },
    [allStates, pendingPreview]
  );

  const handleCancelPreview = useCallback(() => {
    if (saving) return;
    setPendingPreview(null);
  }, [saving]);

  const handleConfirmPreview = useCallback(async () => {
    if (!pendingPreview || saving) return;
    const { preview } = pendingPreview;
    if (preview.validCount === 0) {
      setFeedback({
        kind: 'error',
        message: 'Nenhum registro válido encontrado na prévia. Importação cancelada.',
      });
      setPendingPreview(null);
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const result = await confirmAndSaveProductImport(
        preview,
        allStates[preview.category],
        currentUser,
        resolvedUnit
      );
      onCategoryStateChange(preview.category, result.state);
      setPendingPreview(null);

      const catLabel = getProductCategoryLabel(preview.category);
      if (result.ok) {
        if (result.addedCount === 0) {
          setFeedback({
            kind: 'success',
            message: `${catLabel}: reimportação idempotente concluída — 0 novos registros gravados (${result.duplicateCount} duplicado(s) já existente(s) ignorado(s)).`,
          });
        } else {
          setFeedback({
            kind: 'success',
            message: `${catLabel}: ${result.addedCount} novo(s) registro(s) importado(s) · ${result.duplicateCount} duplicado(s) ignorado(s)${
              result.cloudSync === 'synced'
                ? ' · Salvo no Firebase e cache local.'
                : ' · Salvo no cache local.'
            }`,
          });
        }
      } else {
        setFeedback({
          kind: result.cloudSync === 'pending' ? 'warning' : 'error',
          message:
            result.error ||
            `${catLabel}: salvo no cache local, mas pendente de sincronização com a nuvem.`,
        });
      }
    } finally {
      setSaving(false);
    }
  }, [allStates, currentUser, onCategoryStateChange, pendingPreview, resolvedUnit, saving]);

  const handleConfirmClear = useCallback(async () => {
    if (!canClearBase || !confirmClearCategory || clearingCategory) return;
    const target = confirmClearCategory;
    setClearingCategory(target);
    setFeedback(null);
    try {
      const res = await clearProductCategoryBase(target, currentUser, resolvedUnit);
      if (res.ok && res.state) {
        onCategoryStateChange(target, res.state);
        setFeedback({
          kind: 'success',
          message: `Base da categoria ${getProductCategoryLabel(target)} limpa com sucesso (sem afetar O.S. nem outras categorias).`,
        });
      } else {
        setFeedback({
          kind: 'error',
          message: res.error || 'Falha ao limpar a categoria selecionada.',
        });
      }
    } finally {
      setClearingCategory(null);
      setConfirmClearCategory(null);
    }
  }, [canClearBase, clearingCategory, confirmClearCategory, currentUser, onCategoryStateChange, resolvedUnit]);

  const suggestedInPreview = pendingPreview
    ? suggestProductCategoryFromFileName(pendingPreview.fileName)
    : null;

  return (
    <section
      aria-label="Importação de Vendas de Produtos sem O.S."
      className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
    >
      {/* Cabeçalho e controles de importação */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Package className="h-4 w-4 shrink-0 text-[#C8102E]" />
            <h2 className="text-sm font-bold text-slate-900">
              Vendas de Produtos (sem O.S.) — Importação por Categoria
            </h2>
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                resolvedUnit === 'guanambi'
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-slate-300 bg-slate-100 text-slate-800'
              }`}
            >
              Importando para: {unitLabel}
            </span>
            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              Base separada das O.S.
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Importe planilhas <span className="font-mono">.xlsx</span>,{' '}
            <span className="font-mono">.xls</span> ou <span className="font-mono">.csv</span> de{' '}
            <strong>Staff</strong>, <strong>Pneus</strong>, <strong>Pro Honda</strong> e{' '}
            <strong>Acessórios/Honda Store</strong>. Não exige Nº O.S., Situação, Placa, Técnico nem
            TMO. Não entra como passagem nem duplica faturamento de O.S.
          </p>
        </div>

        {(canImport || canClearBase) && (
        <div className="flex flex-wrap items-end gap-2 shrink-0">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="product-import-category"
              className="text-[10px] font-semibold uppercase tracking-wide text-slate-500"
            >
              Categoria da planilha
            </label>
            <select
              id="product-import-category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as ProductSaleCategoryKey)}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-400"
            >
              {PRODUCT_SALE_CATEGORY_KEYS.map((key) => (
                <option key={key} value={key}>
                  {PRODUCT_CATEGORY_META[key].label}
                </option>
              ))}
            </select>
          </div>

          {canImport && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="hidden"
                onChange={(e) => void handleFileChange(e)}
              />
              <button
                type="button"
                disabled={readingFile || saving}
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3.5 rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-55 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                {readingFile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {readingFile ? 'Lendo planilha...' : 'Importar Produtos'}
              </button>
            </>
          )}

          {canClearBase && (
            <button
              type="button"
              disabled={
                readingFile ||
                saving ||
                Boolean(clearingCategory) ||
                (allStates[selectedCategory]?.records?.length || 0) === 0
              }
              onClick={() => setConfirmClearCategory(selectedCategory)}
              title={`Limpar apenas a base de ${getProductCategoryLabel(selectedCategory)}`}
              className="h-9 px-3 rounded-md border border-slate-200 bg-white hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-45 disabled:cursor-not-allowed text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar {PRODUCT_CATEGORY_META[selectedCategory].shortLabel}
            </button>
          )}
        </div>
        )}
      </div>

      {/* Feedback de operação */}
      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-md border px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 ${
            feedback.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : feedback.kind === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Cobertura independente por categoria (4 cards compactos) */}
      <div className="space-y-2.5"><CategoryPeoplePanel allStates={allStates} selectedCategory={selectedCategory} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <CalendarDays className="h-3.5 w-3.5 text-slate-500" />
            <span>Cobertura independente por categoria</span>
            {!hydrated && (
              <span className="inline-flex items-center gap-1 text-[11px] font-normal text-slate-400">
                <Loader2 className="h-3 w-3 animate-spin" />
                Carregando cache/nuvem...
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCoverageExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 cursor-pointer"
          >
            {coverageExpanded ? (
              <>
                Recolher detalhes <ChevronUp className="h-3 w-3" />
              </>
            ) : (
              <>
                Ver períodos e histórico ({totalImportedAcrossCategories.toLocaleString('pt-BR')} itens){' '}
                <ChevronDown className="h-3 w-3" />
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {coverageList.map((cov) => {
            const st = allStates[cov.category];
            const isSelected = selectedCategory === cov.category;
            return (
              <div
                key={cov.category}
                onClick={() => setSelectedCategory(cov.category)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedCategory(cov.category);
                  }
                }}
                className={`rounded-md border p-3 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-slate-900 bg-slate-50/80'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{cov.label}</span>
                  {renderCloudStatusBadge(st, firebaseSignedIn)}
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
                  <span>{cov.rowCount.toLocaleString('pt-BR')} registro(s)</span>
                  <span className="font-semibold text-slate-800">
                    {formatCurrencyBRL(cov.totalValue)}
                  </span>
                </div>
                <div className="mt-1 text-[10px] text-slate-400 tabular-nums">
                  {cov.firstCoveredDate && cov.lastCoveredDate
                    ? `Período: ${formatProductIsoDateBR(cov.firstCoveredDate)} a ${formatProductIsoDateBR(cov.lastCoveredDate)}`
                    : 'Nenhum período importado'}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <div>
                    {cov.missingRanges.length > 0 && (
                      <span className="text-[10px] font-semibold text-amber-700">
                        {cov.missingBusinessDays.length} dia(s) útil(eis) sem cobertura
                      </span>
                    )}
                    {cov.isUpToDate && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Cobertura 5x2 em dia
                      </span>
                    )}
                  </div>
                  {onOpenCategoryDetail && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenCategoryDetail(cov.category);
                      }}
                      className="text-[10px] font-semibold text-[#C8102E] hover:underline cursor-pointer shrink-0"
                    >
                      Ver itens
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {coverageExpanded && (
          <div className="rounded-md border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
            {coverageList.map((cov) => {
              const st = scopedStates[cov.category];
              const isHistOpen = historyCategory === cov.category;
              return (
                <div
                  key={cov.category}
                  className="bg-white border border-slate-200 rounded-md p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900">
                      {cov.label}{' '}
                      <span className="font-normal text-slate-500">
                        · Última importação: {formatDateTimeBR(cov.lastImportedAt)}
                        {!isConsultantRestricted && cov.lastFileName ? ` (${cov.lastFileName})` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setHistoryCategory((prev) =>
                          prev === cov.category ? null : cov.category
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600 cursor-pointer"
                    >
                      <History className="h-3 w-3" />
                      Histórico ({cov.historyCount})
                    </button>
                  </div>

                  {cov.missingRanges.length > 0 && (
                    <div className="space-y-1">
                      {cov.missingRanges.map((range) => {
                        const rKey = `${cov.category}_${range.start}_${range.end}`;
                        const rLabel = formatProductCoverageRangeBR(range);
                        return (
                          <div
                            key={rKey}
                            className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-950"
                          >
                            <span>
                              <strong>Falta importar:</strong>{' '}
                              <span className="font-mono font-semibold tabular-nums">
                                {rLabel}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyRange(cov.category, range)}
                              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                            >
                              {copiedKey === rKey ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-700" />
                                  Copiado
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
                    </div>
                  )}

                  {isHistOpen && (
                    <div className="overflow-x-auto border border-slate-200 rounded">
                      {(st.importHistory || []).length === 0 ? (
                        <div className="px-3 py-2 text-[11px] text-slate-400">
                          {isConsultantRestricted
                            ? 'Nenhuma importação realizada por você nesta categoria ainda.'
                            : 'Nenhuma importação registrada nesta categoria ainda.'}
                        </div>
                      ) : (
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                            <tr>
                              <th className="px-2.5 py-1.5">Período</th>
                              <th className="px-2.5 py-1.5">Arquivo</th>
                              <th className="px-2.5 py-1.5 text-right">Novos</th>
                              <th className="px-2.5 py-1.5 text-right">Duplicados</th>
                              <th className="px-2.5 py-1.5 text-right">Total R$</th>
                              <th className="px-2.5 py-1.5">Por</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(st.importHistory || []).map((entry) => (
                              <tr key={entry.id}>
                                <td className="px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                                  {formatProductCoverageRangeBR({
                                    start: entry.periodStart,
                                    end: entry.periodEnd,
                                  })}
                                </td>
                                <td className="px-2.5 py-1.5 max-w-[220px] truncate">
                                  {entry.fileName}
                                </td>
                                <td className="px-2.5 py-1.5 text-right tabular-nums text-emerald-700 font-semibold">
                                  {entry.addedCount}
                                </td>
                                <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-500">
                                  {entry.duplicateCount}
                                </td>
                                <td className="px-2.5 py-1.5 text-right tabular-nums font-semibold">
                                  {formatCurrencyBRL(entry.totalValue)}
                                </td>
                                <td className="px-2.5 py-1.5 whitespace-nowrap">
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
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de Prévia Obrigatória antes de confirmar */}
      {pendingPreview &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-preview-title"
          >
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/15 rounded-xl shadow-2xl w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden">
              <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-white/10 flex items-start justify-between gap-3 bg-white dark:bg-zinc-900">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-[#C8102E] shrink-0" />
                    <h3 id="product-preview-title" className="text-sm font-bold text-slate-900 dark:text-white">
                      Prévia da Importação de Produtos (confirmação obrigatória)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 truncate max-w-full sm:max-w-xl">
                    Arquivo: <strong className="text-slate-700 dark:text-zinc-200">{pendingPreview.fileName}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleCancelPreview}
                  aria-label="Cancelar importação"
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4 text-xs">
              {/* Categoria e detecção */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="preview-category-select"
                    className="text-[10px] font-bold uppercase tracking-wide text-slate-500"
                  >
                    Categoria de destino
                  </label>
                  <select
                    id="preview-category-select"
                    value={pendingPreview.preview.category}
                    onChange={(e) =>
                      handlePreviewCategorySwitch(e.target.value as ProductSaleCategoryKey)
                    }
                    className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900"
                  >
                    {PRODUCT_SALE_CATEGORY_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {PRODUCT_CATEGORY_META[key].label}
                      </option>
                    ))}
                  </select>
                  {suggestedInPreview && suggestedInPreview !== pendingPreview.preview.category && (
                    <button
                      type="button"
                      onClick={() => handlePreviewCategorySwitch(suggestedInPreview)}
                      className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 text-left cursor-pointer hover:bg-amber-100"
                    >
                      Pelo nome do arquivo parece ser{' '}
                      <strong>{getProductCategoryLabel(suggestedInPreview)}</strong> — clique para
                      trocar
                    </button>
                  )}
                </div>

                <div className="flex flex-col justify-center gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Tipo detectado automaticamente
                  </span>
                  <div className="font-semibold text-slate-800">
                    {pendingPreview.preview.detectedKind === 'produtos'
                      ? 'Vendas de Produtos (sem O.S.)'
                      : pendingPreview.preview.detectedKind === 'os'
                        ? 'Atenção: parece layout de O.S.'
                        : 'Layout não identificado automaticamente'}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    {pendingPreview.preview.detectedKindReason}
                  </p>
                </div>
              </div>

              {/* Cards de resumo da prévia */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">Período</div>
                  <div className="text-xs font-bold text-slate-900 tabular-nums mt-1">
                    {pendingPreview.preview.periodStart && pendingPreview.preview.periodEnd
                      ? `${formatProductIsoDateBR(pendingPreview.preview.periodStart)} a ${formatProductIsoDateBR(pendingPreview.preview.periodEnd)}`
                      : 'Sem datas'}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Linhas válidas
                  </div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {pendingPreview.preview.validCount.toLocaleString('pt-BR')}
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    {pendingPreview.preview.totalUnits.toLocaleString('pt-BR')} un.
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Total em R$
                  </div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatCurrencyBRL(pendingPreview.preview.totalValue)}
                  </div>
                  <div className="text-[10px] text-emerald-700 font-semibold tabular-nums">
                    Novos: {formatCurrencyBRL(pendingPreview.preview.newTotalValue)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Mesclagem idempotente
                  </div>
                  <div className="text-xs font-bold text-emerald-700 tabular-nums mt-1">
                    +{pendingPreview.preview.newCount.toLocaleString('pt-BR')} novo(s)
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 tabular-nums">
                    {pendingPreview.preview.duplicateCount.toLocaleString('pt-BR')} duplicado(s)
                  </div>
                </div>
              </div>

              {/* Metadados de leitura */}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                <span>
                  Colunas lidas:{' '}
                  <strong>
                    {pendingPreview.preview.detectedColumns.join(', ') || 'nenhuma'}
                  </strong>
                </span>
                <span>
                  Registros sem vendedor:{' '}
                  <strong
                    className={
                      pendingPreview.preview.missingSellerCount > 0
                        ? 'text-amber-800'
                        : 'text-slate-800'
                    }
                  >
                    {pendingPreview.preview.missingSellerCount.toLocaleString('pt-BR')}
                  </strong>
                </span>
                {pendingPreview.preview.skippedGroupRows > 0 && (
                  <span>
                    Cabeçalhos de vendedor agrupado:{' '}
                    <strong>{pendingPreview.preview.skippedGroupRows}</strong>
                  </span>
                )}
                {pendingPreview.preview.skippedSummaryRows > 0 && (
                  <span>
                    Subtotais/títulos ignorados:{' '}
                    <strong>{pendingPreview.preview.skippedSummaryRows}</strong>
                  </span>
                )}
              </div>

              {pendingPreview.preview.missingSellerCount > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/75 px-3 py-2 text-[11px] text-amber-950">
                  <strong>{pendingPreview.preview.missingSellerCount.toLocaleString('pt-BR')}</strong>{' '}
                  registro(s) sem vendedor identificado (vazio, &ldquo;null&rdquo; ou &ldquo;-&rdquo;)
                  serão gravados como ausência de vendedor, exibidos como{' '}
                  <strong>Sem vendedor</strong> e visíveis apenas para Gestor/Administrador.
                </div>
              )}

              {/* Rentabilidade na prévia (sem estimar custo/lucro) */}
              <div
                className={`rounded-lg border px-3 py-2 text-[11px] flex flex-wrap gap-x-4 gap-y-1 ${
                  pendingPreview.preview.hasProfitColumn || pendingPreview.preview.hasCostColumn
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                <strong className="text-slate-800">Rentabilidade no arquivo:</strong>
                {pendingPreview.preview.hasProfitColumn || pendingPreview.preview.hasCostColumn ? (
                  <>
                    {pendingPreview.preview.totalCost !== null &&
                      pendingPreview.preview.totalCost !== undefined && (
                        <span>
                          Custo/CMV: <strong>{formatCurrencyBRL(pendingPreview.preview.totalCost)}</strong>
                        </span>
                      )}
                    {pendingPreview.preview.totalProfit !== null &&
                      pendingPreview.preview.totalProfit !== undefined && (
                        <span>
                          Lucro: <strong>{formatCurrencyBRL(pendingPreview.preview.totalProfit)}</strong>
                        </span>
                      )}
                    {pendingPreview.preview.totalDiscount !== null &&
                      pendingPreview.preview.totalDiscount !== undefined && (
                        <span>
                          Desconto: <strong>{formatCurrencyBRL(pendingPreview.preview.totalDiscount)}</strong>
                        </span>
                      )}
                    {pendingPreview.preview.totalTax !== null &&
                      pendingPreview.preview.totalTax !== undefined && (
                        <span>
                          Impostos: <strong>{formatCurrencyBRL(pendingPreview.preview.totalTax)}</strong>
                        </span>
                      )}
                  </>
                ) : (
                  <span>
                    Sem coluna de custo/CMV ou lucro — esta categoria ficará marcada como{' '}
                    <strong>Indisponível</strong> (sem estimativas).
                    {pendingPreview.preview.totalDiscount !== null &&
                    pendingPreview.preview.totalDiscount !== undefined
                      ? ` Desconto detectado: ${formatCurrencyBRL(pendingPreview.preview.totalDiscount)}.`
                      : ''}
                    {pendingPreview.preview.totalTax !== null &&
                    pendingPreview.preview.totalTax !== undefined
                      ? ` Impostos detectados: ${formatCurrencyBRL(pendingPreview.preview.totalTax)}.`
                      : ''}
                  </span>
                )}
              </div>

              {/* Avisos e erros por linha */}
              {pendingPreview.preview.issues.length > 0 && (
                <div className="border border-amber-200 bg-amber-50/70 rounded-lg p-3 space-y-1.5">
                  <div className="text-[11px] font-bold text-amber-950">
                    Avisos e erros ({pendingPreview.preview.errorCount} erro(s) ·{' '}
                    {pendingPreview.preview.warningCount} aviso(s))
                  </div>
                  <ul className="max-h-36 overflow-y-auto space-y-1 text-[11px]">
                    {pendingPreview.preview.issues.map((issue, idx) => (
                      <li
                        key={`${issue.rowNumber}-${idx}`}
                        className={
                          issue.severity === 'error' ? 'text-red-700 font-medium' : 'text-amber-900'
                        }
                      >
                        <span className="font-mono font-bold">L{issue.rowNumber}:</span>{' '}
                        {issue.message}
                        {issue.rawSnippet ? (
                          <span className="text-slate-500"> ({issue.rawSnippet})</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(pendingPreview.skippedOtherUnit ?? 0) > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                  Separação automática: {pendingPreview.skippedOtherUnit} linha(s) identificada(s) como {pendingPreview.skippedOtherUnitLabel} foram ignoradas para não misturar em {unitLabel}.
                </div>
              )}

              {/* Amostra de registros */}
              {pendingPreview.preview.sampleRecords.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700">
                    Amostra dos primeiros {pendingPreview.preview.sampleRecords.length} registro(s)
                  </div>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-2.5 py-1.5">Data</th>
                          <th className="px-2.5 py-1.5">Consultor/Vendedor</th>
                          <th className="px-2.5 py-1.5">Produto</th>
                          <th className="px-2.5 py-1.5 text-right">Qtd</th>
                          <th className="px-2.5 py-1.5 text-right">Total R$</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pendingPreview.preview.sampleRecords.map((rec) => (
                          <tr key={rec.id}>
                            <td className="px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                              {formatProductIsoDateBR(rec.dateIso)}
                            </td>
                            <td className="px-2.5 py-1.5 whitespace-nowrap">
                              {rec.consultant ? (
                                formatProductSellerDisplay(rec.consultant)
                              ) : (
                                <span className="text-amber-700 font-medium">Sem vendedor</span>
                              )}
                            </td>
                            <td className="px-2.5 py-1.5 max-w-[260px] truncate">
                              {rec.productCode ? `${rec.productCode} — ` : ''}
                              {rec.description}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums">
                              {rec.quantity.toLocaleString('pt-BR')}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums font-semibold">
                              {formatCurrencyBRL(rec.totalValue)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              </div>

              <div className="shrink-0 sticky bottom-0 z-10 px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-900 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Nada será gravado até você confirmar. Ao cancelar, a base existente permanece intacta.
                </span>
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleCancelPreview}
                    className="h-10 sm:h-9 px-3.5 rounded-md border border-slate-300 dark:border-white/15 bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-200 cursor-pointer inline-flex items-center justify-center"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={saving || pendingPreview.preview.validCount === 0}
                    onClick={() => void handleConfirmPreview()}
                    className="h-10 sm:h-9 px-4 rounded-md bg-[#C8102E] hover:bg-[#A50D25] disabled:opacity-55 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Gravando...
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Confirmar Importação ({pendingPreview.preview.newCount} novo(s))
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal de confirmação de limpeza (somente Gestor/Admin) */}
      {canClearBase &&
        confirmClearCategory &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/15 rounded-xl shadow-2xl w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden">
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Limpar categoria {getProductCategoryLabel(confirmClearCategory)}?
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-zinc-300 mt-1">
                      Todos os registros e a cobertura de{' '}
                      <strong>{getProductCategoryLabel(confirmClearCategory)}</strong> serão removidos
                      da nuvem e do cache local. As outras categorias e o histórico de O.S. não serão
                      afetados.
                    </p>
                  </div>
                </div>
              </div>
              <div className="shrink-0 sticky bottom-0 z-10 px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-900 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(clearingCategory)}
                  onClick={() => setConfirmClearCategory(null)}
                  className="h-10 sm:h-9 px-3 rounded-md border border-slate-300 dark:border-white/15 bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-200 cursor-pointer inline-flex items-center justify-center"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={Boolean(clearingCategory)}
                  onClick={() => void handleConfirmClear()}
                  className="h-10 sm:h-9 px-3.5 rounded-md bg-red-600 hover:bg-red-700 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {clearingCategory ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Limpando...
                    </>
                  ) : (
                    'Confirmar limpeza'
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
