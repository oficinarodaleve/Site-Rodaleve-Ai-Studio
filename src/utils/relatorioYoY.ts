import type { ImportCoverageRange } from './importCoverage.ts';
import { parseBrazilianNumber, normalizeSearchText } from './localSpreadsheetImport.ts';
import { splitUniqueTecnicoNames } from './boxNormalize.ts';
import { getVendaReferenciaDate, getVendaReferenciaMonth } from './vendaDate.ts';

export type YoYCoverageState = 'missing' | 'partial' | 'complete';

export interface YoYMonthCoverage {
  month: string; // YYYY-MM
  label: string; // e.g. Dezembro/2025
  status: YoYCoverageState;
  statusLabel: string; // Sem dado | Cobertura parcial | Cobertura completa
  detail: string;
  rowCount: number;
  distinctOsCount: number;
  minDate: string;
  maxDate: string;
  coveredDaysCount: number;
  expectedBusinessDays: number;
  missingBusinessDays: number;
}

export interface YoYMetricsTotals {
  total: number;
  passagens: number;
  ticketMedio: number;
  pecas: number;
  maoObra: number;
}

export interface YoYMetricDelta {
  current: number;
  previous: number | null; // null quando status === 'missing'
  diffAbs: number | null;
  diffPct: number | null; // null quando missing ou previous === 0
}

export interface YoYConsultorRow {
  key: string;
  nome: string;
  current: YoYMetricsTotals;
  previous: YoYMetricsTotals | null; // null quando mês anterior sem dado
  diffTotal: number | null;
  diffTotalPct: number | null;
  diffPassagens: number | null;
  diffPassagensPct: number | null;
  rankCurrent: number | null;
  rankPrevious: number | null;
}

export interface YoYComparisonResult {
  currentMonth: string;
  previousMonth: string;
  currentLabel: string;
  previousLabel: string;
  currentCoverage: YoYMonthCoverage;
  previousCoverage: YoYMonthCoverage;
  totals: {
    current: YoYMetricsTotals;
    previous: YoYMetricsTotals | null;
    total: YoYMetricDelta;
    passagens: YoYMetricDelta;
    ticketMedio: YoYMetricDelta;
    pecas: YoYMetricDelta;
    maoObra: YoYMetricDelta;
  };
  consultores: YoYConsultorRow[];
  hasAnyPreviousData: boolean;
  isDecemberComparison: boolean;
}

export interface YoYComparisonOptions {
  currentMonth: string;
  previousMonth?: string;
  coveredRanges?: ImportCoverageRange[] | null;
  filters?: {
    consultor?: string;
    tecnico?: string;
    tipoOs?: string;
  };
  /** Restringe a comparação a um conjunto específico de consultores (ex.: os 4 padrão da Reunião). */
  consultantAllowMatcher?: (consultantName: string) => { key: string; label: string } | null;
  /** 'valorTotal' soma cells.valorTotal (Relatórios); 'pecasPlusMo' soma peças + M.O. (Reunião). */
  totalMode?: 'valorTotal' | 'pecasPlusMo';
}

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function extractQtdePassagem(row: Record<string, any>): number {
  const raw = readCell(row, 'qtdePassagem', [
    'Qtde_aaa_Passagem',
    'QtdePassagem',
    'qtdPassagem',
    'qtde_passagem',
    'quantidadePassagem',
  ]);
  const parsed = parseBrazilianNumber(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function isValidMonthKey(mes: string | undefined | null): mes is string {
  return Boolean(mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes));
}

export function getPreviousYearMonth(mes: string): string {
  if (!isValidMonthKey(mes)) return '';
  const year = Number(mes.slice(0, 4)); const monthNum = Number(mes.slice(5, 7));
  const prev = new Date(Date.UTC(year, monthNum - 2, 1)); const month = String(prev.getUTCMonth() + 1).padStart(2, '0');
  return `${prev.getUTCFullYear()}-${month}`;
}

export function formatMonthLabelPtBR(mes: string): string {
  if (!isValidMonthKey(mes)) return mes || '—';
  const year = mes.slice(0, 4);
  const monthIdx = Number(mes.slice(5, 7)) - 1;
  return `${MONTH_NAMES_PT[monthIdx]}/${year}`;
}

function formatDateBR(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function getMonthBounds(mes: string): { start: string; end: string; daysInMonth: number } {
  const year = Number(mes.slice(0, 4)); const monthNum = Number(mes.slice(5, 7));
  const month = Number(mes.slice(5, 7));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${mes}-01`,
    end: `${mes}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
  };
}

function isBusinessDayUtc(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow >= 1 && dow <= 5;
}

function getMonthBusinessDays(mes: string): string[] {
  const { daysInMonth } = getMonthBounds(mes);
  const result: string[] = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${mes}-${String(day).padStart(2, '0')}`;
    if (isBusinessDayUtc(iso)) result.push(iso);
  }
  return result;
}

function isDateCoveredByRanges(iso: string, ranges?: ImportCoverageRange[] | null): boolean {
  if (!ranges || ranges.length === 0) return false;
  return ranges.some((r) => r.start <= iso && r.end >= iso);
}

/**
 * Seleciona o par de meses (atual vs mesmo mês do mês anterior) a partir dos filtros ativos.
 * Quando o período é um dezembro (ex.: 2026-12), compara automaticamente com dezembro do mês anterior (2025-12).
 * Quando filters.mes === 'ALL', escolhe o dezembro mais recente com dados (ou mês mais recente com dados).
 */
export function deriveYoYComparisonMonths(
  filters: { mes?: string; dataInicial?: string; dataFinal?: string },
  availableMonths?: string[]
): { currentMonth: string; previousMonth: string } | null {
  if (isValidMonthKey(filters.mes)) {
    return {
      currentMonth: filters.mes,
      previousMonth: getPreviousYearMonth(filters.mes),
    };
  }
  if (filters.dataInicial && filters.dataFinal) {
    const startM = filters.dataInicial.slice(0, 7);
    const endM = filters.dataFinal.slice(0, 7);
    if (isValidMonthKey(startM) && startM === endM) {
      return {
        currentMonth: startM,
        previousMonth: getPreviousYearMonth(startM),
      };
    }
  }
  if (availableMonths && availableMonths.length > 0) {
    const validSorted = Array.from(new Set(availableMonths.filter(isValidMonthKey))).sort();
    const decembers: string[] = [];
    const chosen = decembers[decembers.length - 1] || validSorted[validSorted.length - 1];
    if (chosen) {
      return {
        currentMonth: chosen,
        previousMonth: getPreviousYearMonth(chosen),
      };
    }
  }
  return null;
}

function readCell(row: Record<string, any>, key: string, fallbacks: string[] = []): unknown {
  if (row.cells && typeof row.cells === 'object' && key in row.cells) {
    const val = row.cells[key];
    if (val !== undefined && val !== null && val !== '') return val;
  }
  if (key in row) {
    const val = row[key];
    if (val !== undefined && val !== null && val !== '') return val;
  }
  for (const fb of fallbacks) {
    if (row.cells && typeof row.cells === 'object' && fb in row.cells) {
      const val = row.cells[fb];
      if (val !== undefined && val !== null && val !== '') return val;
    }
    if (fb in row) {
      const val = row[fb];
      if (val !== undefined && val !== null && val !== '') return val;
    }
  }
  return '';
}

function extractOsKey(row: Record<string, any>, fallbackIdx: number): string {
  const raw = String(readCell(row, 'numeroOs', ['NumeroOS', 'os', 'OS']) || '').trim().toUpperCase();
  return raw || `__YOY_ROW_${fallbackIdx}`;
}

function extractConsultorName(row: Record<string, any>): string {
  const raw = String(readCell(row, 'consultor', ['Consultor', 'vendedor', 'Vendedor']) || '').trim();
  return raw || 'Sem consultor';
}

function extractTecnicoRaw(row: Record<string, any>): string {
  return String(readCell(row, 'tecnico', ['Tecnico', 'technician']) || '').trim();
}

function extractTipoOs(row: Record<string, any>): string {
  return String(readCell(row, 'tipoOs', ['TipoOS', 'serviceType', 'tipo']) || '').trim();
}

function extractMoneyParts(
  row: Record<string, any>,
  totalMode: 'valorTotal' | 'pecasPlusMo'
): { pecas: number; maoObra: number; total: number } {
  const pecas = parseBrazilianNumber(
    readCell(row, 'valorMercadoria', ['totalMercadoria', 'TotalMercadoria', 'valorPecas', 'mercadoria'])
  );
  const maoObra = parseBrazilianNumber(
    readCell(row, 'valorServico', ['totalServico', 'TotalServico', 'valorServicos', 'servico'])) + parseBrazilianNumber(readCell(row, 'totalRevisao', ['TotalRevisao', 'valorRevisao', 'revisao'])
  );
  if (totalMode === 'pecasPlusMo') {
    return { pecas, maoObra, total: pecas + maoObra };
  }
  const totalRaw = readCell(row, 'valorTotal', ['ValorTotal', 'total']);
  const total = totalRaw !== '' ? parseBrazilianNumber(totalRaw) : pecas + maoObra;
  return { pecas, maoObra, total };
}

/**
 * Avalia se um mês possui nenhum dado (`missing`), cobertura parcial (`partial`)
 * ou cobertura completa (`complete`) usando sempre a data de conclusão/fechamento/faturamento.
 */
export function computeMonthCoverageStatus(
  rows: Array<Record<string, any>>,
  month: string,
  coveredRanges?: ImportCoverageRange[] | null
): YoYMonthCoverage {
  const label = formatMonthLabelPtBR(month);
  if (!isValidMonthKey(month)) {
    return {
      month,
      label,
      status: 'missing',
      statusLabel: 'Sem dado',
      detail: 'Mês inválido.',
      rowCount: 0,
      distinctOsCount: 0,
      minDate: '',
      maxDate: '',
      coveredDaysCount: 0,
      expectedBusinessDays: 0,
      missingBusinessDays: 0,
    };
  }

  const bounds = getMonthBounds(month);
  const businessDays = getMonthBusinessDays(month);
  const dateSet = new Set<string>();
  const osSet = new Set<string>();
  let rowCount = 0;
  let minDate = '';
  let maxDate = '';

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const dateIso = getVendaReferenciaDate(row);
    if (!dateIso || !dateIso.startsWith(`${month}-`)) continue;
    rowCount += 1;
    dateSet.add(dateIso);
    osSet.add(extractOsKey(row, i));
    if (!minDate || dateIso < minDate) minDate = dateIso;
    if (!maxDate || dateIso > maxDate) maxDate = dateIso;
  }

  let coveredDaysCount = dateSet.size;
  let missingBusinessDays = 0;
  for (const bd of businessDays) {
    if (!dateSet.has(bd) && !isDateCoveredByRanges(bd, coveredRanges)) {
      missingBusinessDays += 1;
    } else if (!dateSet.has(bd) && isDateCoveredByRanges(bd, coveredRanges)) {
      coveredDaysCount += 1;
    }
  }

  if (rowCount === 0) {
    return {
      month,
      label,
      status: 'missing',
      statusLabel: 'Sem dado',
      detail: `Nenhum registro concluído/faturado em ${label}. Importe o mês para habilitar a comparação real.`,
      rowCount: 0,
      distinctOsCount: 0,
      minDate: '',
      maxDate: '',
      coveredDaysCount: 0,
      expectedBusinessDays: businessDays.length,
      missingBusinessDays: businessDays.length,
    };
  }

  const rangeFullyCovered = Boolean(
    coveredRanges &&
      coveredRanges.some((r) => r.start <= bounds.start && r.end >= bounds.end)
  );
  const firstBd = businessDays[0] || bounds.start;
  const lastBd = businessDays[businessDays.length - 1] || bounds.end;
  const spansWholeMonth =
    minDate <= addDaysClamp(firstBd, 2, bounds.end) &&
    maxDate >= subtractDaysClamp(lastBd, 2, bounds.start) &&
    missingBusinessDays <= Math.max(4, Math.floor(businessDays.length * 0.25));

  const status: YoYCoverageState =
    rangeFullyCovered || spansWholeMonth ? 'complete' : 'partial';

  const rangeText =
    minDate === maxDate
      ? formatDateBR(minDate)
      : `${formatDateBR(minDate)} a ${formatDateBR(maxDate)}`;

  const statusLabel = status === 'complete' ? 'Cobertura completa' : 'Cobertura parcial';
  const detail =
    status === 'complete'
      ? `Período coberto: ${rangeText} (${osSet.size.toLocaleString('pt-BR')} O.S. distintas).`
      : `Cobertura parcial: registros de ${rangeText} (${osSet.size.toLocaleString('pt-BR')} O.S. distintas · ${missingBusinessDays} dia(s) útil(eis) sem cobertura confirmada).`;

  return {
    month,
    label,
    status,
    statusLabel,
    detail,
    rowCount,
    distinctOsCount: osSet.size,
    minDate,
    maxDate,
    coveredDaysCount,
    expectedBusinessDays: businessDays.length,
    missingBusinessDays,
  };
}

function addDaysClamp(iso: string, days: number, maxIso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const out = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  return out > maxIso ? maxIso : out;
}

function subtractDaysClamp(iso: string, days: number, minIso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - days));
  const out = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  return out < minIso ? minIso : out;
}

function buildDelta(
  current: number,
  previous: number,
  hasPreviousData: boolean
): YoYMetricDelta {
  if (!hasPreviousData) {
    return { current: round2(current), previous: null, diffAbs: null, diffPct: null };
  }
  const c = round2(current);
  const p = round2(previous);
  const diffAbs = round2(c - p);
  const diffPct = p > 0 ? round2(((c - p) / p) * 100) : null;
  return { current: c, previous: p, diffAbs, diffPct };
}

interface MonthBucket {
  total: number;
  pecas: number;
  maoObra: number;
  osSet: Set<string>;
  passagens: number; assignedConsultorByOs: Map<string, string>;
  consultores: Map<
    string,
    { label: string; total: number; pecas: number; maoObra: number; passagens: number; osSet: Set<string> }
  >;
}

function createMonthBucket(): MonthBucket {
  return {
    total: 0,
    pecas: 0,
    maoObra: 0,
    osSet: new Set<string>(),
    passagens: 0, assignedConsultorByOs: new Map<string, string>(),
    consultores: new Map(),
  };
}

function finalizeBucketTotals(bucket: MonthBucket): YoYMetricsTotals {
  const passagens = bucket.passagens > 0 ? round2(bucket.passagens) : bucket.osSet.size;
  const total = round2(bucket.total);
  return {
    total,
    passagens,
    ticketMedio: passagens > 0 ? round2(total / passagens) : 0,
    pecas: round2(bucket.pecas),
    maoObra: round2(bucket.maoObra),
  };
}

/**
 * Compara o mês selecionado vs o mesmo mês do mês anterior (ex.: Dezembro/2026 x Dezembro/2025),
 * usando SEMPRE a data de conclusão/fechamento/faturamento (getVendaReferenciaDate).
 * Passagens contam O.S. distintas uma única vez por mês/consultor; valores somam cada linha uma vez.
 */
export const getPreviousMonth = getPreviousYearMonth; export function computeYoYComparison(
  rows: Array<Record<string, any>>,
  options: YoYComparisonOptions
): YoYComparisonResult {
  const currentMonth = options.currentMonth;
  const previousMonth = options.previousMonth || getPreviousYearMonth(currentMonth);
  const totalMode = options.totalMode || 'valorTotal';

  const filterConsultorNorm = normalizeSearchText(options.filters?.consultor || '');
  const filterTecnicoNorm = normalizeSearchText(options.filters?.tecnico || '');
  const filterTipoNorm = normalizeSearchText(options.filters?.tipoOs || '');

  const hasConsultorFilter = Boolean(filterConsultorNorm && filterConsultorNorm !== 'todos');
  const hasTecnicoFilter = Boolean(filterTecnicoNorm && filterTecnicoNorm !== 'todos');
  const hasTipoFilter = Boolean(filterTipoNorm && filterTipoNorm !== 'todos');

  const eligibleRows: Array<Record<string, any>> = [];
  const currentBucket = createMonthBucket();
  const previousBucket = createMonthBucket();

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const rowMonth = getVendaReferenciaMonth(row);
    if (!rowMonth) continue;

    const rawConsultor = extractConsultorName(row);
    let consKey = normalizeSearchText(rawConsultor) || 'sem consultor';
    let consLabel = rawConsultor;

    if (options.consultantAllowMatcher) {
      const matched = options.consultantAllowMatcher(rawConsultor);
      if (!matched) continue;
      consKey = matched.key;
      consLabel = matched.label;
    }

    if (hasConsultorFilter && normalizeSearchText(rawConsultor) !== filterConsultorNorm) {
      continue;
    }
    if (hasTecnicoFilter) {
      const names = splitUniqueTecnicoNames(extractTecnicoRaw(row));
      if (!names.some((n) => normalizeSearchText(n) === filterTecnicoNorm)) continue;
    }
    if (hasTipoFilter && normalizeSearchText(extractTipoOs(row)) !== filterTipoNorm) {
      continue;
    }

    if (rowMonth === currentMonth || rowMonth === previousMonth) {
      eligibleRows.push(row);
    }

    const bucket =
      rowMonth === currentMonth
        ? currentBucket
        : rowMonth === previousMonth
          ? previousBucket
          : null;
    if (!bucket) continue;

    const osKey = extractOsKey(row, i);
    const money = extractMoneyParts(row, totalMode);
    const rowPassagens = extractQtdePassagem(row);

    bucket.total += money.total;
    bucket.passagens += rowPassagens;
    bucket.pecas += money.pecas;
    bucket.maoObra += money.maoObra;
    bucket.osSet.add(osKey);

    let cEntry = bucket.consultores.get(consKey);
    if (!cEntry) {
      cEntry = { label: consLabel, total: 0, pecas: 0, maoObra: 0, passagens: 0, osSet: new Set<string>() };
      bucket.consultores.set(consKey, cEntry);
    }
    cEntry.total += money.total;
    cEntry.passagens += rowPassagens;
    cEntry.pecas += money.pecas;
    cEntry.maoObra += money.maoObra;
    if (!bucket.assignedConsultorByOs.has(osKey)) {
      bucket.assignedConsultorByOs.set(osKey, consKey);
      cEntry.osSet.add(osKey);
    }
  }

  const currentCoverage = computeMonthCoverageStatus(eligibleRows, currentMonth, options.coveredRanges);
  const previousCoverage = computeMonthCoverageStatus(eligibleRows, previousMonth, options.coveredRanges);
  const hasAnyPreviousData = previousCoverage.status !== 'missing';

  const currentTotals = finalizeBucketTotals(currentBucket);
  const previousTotals = hasAnyPreviousData ? finalizeBucketTotals(previousBucket) : null;

  const allKeys = Array.from(
    new Set([...currentBucket.consultores.keys(), ...previousBucket.consultores.keys()])
  );

  const curRankList = Array.from(currentBucket.consultores.entries())
    .sort((a, b) => b[1].total - a[1].total || a[1].label.localeCompare(b[1].label, 'pt-BR'))
    .map(([k]) => k);
  const prevRankList = hasAnyPreviousData
    ? Array.from(previousBucket.consultores.entries())
        .sort((a, b) => b[1].total - a[1].total || a[1].label.localeCompare(b[1].label, 'pt-BR'))
        .map(([k]) => k)
    : [];

  const consultores: YoYConsultorRow[] = allKeys
    .map((key) => {
      const cEntry = currentBucket.consultores.get(key);
      const pEntry = previousBucket.consultores.get(key);
      const curPass = cEntry ? (cEntry.passagens > 0 ? round2(cEntry.passagens) : cEntry.osSet.size) : 0;
      const curTot = cEntry ? round2(cEntry.total) : 0;
      const current: YoYMetricsTotals = {
        total: curTot,
        passagens: curPass,
        ticketMedio: curPass > 0 ? round2(curTot / curPass) : 0,
        pecas: cEntry ? round2(cEntry.pecas) : 0,
        maoObra: cEntry ? round2(cEntry.maoObra) : 0,
      };
      const prevPass = pEntry ? (pEntry.passagens > 0 ? round2(pEntry.passagens) : pEntry.osSet.size) : 0;
      const prevTot = pEntry ? round2(pEntry.total) : 0;
      const previous: YoYMetricsTotals | null = hasAnyPreviousData
        ? {
            total: prevTot,
            passagens: prevPass,
            ticketMedio: prevPass > 0 ? round2(prevTot / prevPass) : 0,
            pecas: pEntry ? round2(pEntry.pecas) : 0,
            maoObra: pEntry ? round2(pEntry.maoObra) : 0,
          }
        : null;
      const diffTotal = previous !== null ? round2(current.total - previous.total) : null;
      const diffTotalPct =
        previous !== null && previous.total > 0
          ? round2(((current.total - previous.total) / previous.total) * 100)
          : null;
      const diffPassagens = previous !== null ? round2(current.passagens - previous.passagens) : null;
      const diffPassagensPct =
        previous !== null && previous.passagens > 0
          ? round2(((current.passagens - previous.passagens) / previous.passagens) * 100)
          : null;

      return {
        key,
        nome: cEntry?.label || pEntry?.label || key,
        current,
        previous,
        diffTotal,
        diffTotalPct,
        diffPassagens,
        diffPassagensPct,
        rankCurrent: curRankList.includes(key) ? curRankList.indexOf(key) + 1 : null,
        rankPrevious: prevRankList.includes(key) ? prevRankList.indexOf(key) + 1 : null,
      };
    })
    .sort(
      (a, b) =>
        b.current.total - a.current.total ||
        (b.previous?.total ?? 0) - (a.previous?.total ?? 0) ||
        a.nome.localeCompare(b.nome, 'pt-BR')
    );

  return {
    currentMonth,
    previousMonth,
    currentLabel: formatMonthLabelPtBR(currentMonth),
    previousLabel: formatMonthLabelPtBR(previousMonth),
    currentCoverage,
    previousCoverage,
    totals: {
      current: currentTotals,
      previous: previousTotals,
      total: buildDelta(currentTotals.total, previousTotals?.total ?? 0, hasAnyPreviousData),
      passagens: buildDelta(currentTotals.passagens, previousTotals?.passagens ?? 0, hasAnyPreviousData),
      ticketMedio: buildDelta(
        currentTotals.ticketMedio,
        previousTotals?.ticketMedio ?? 0,
        hasAnyPreviousData
      ),
      pecas: buildDelta(currentTotals.pecas, previousTotals?.pecas ?? 0, hasAnyPreviousData),
      maoObra: buildDelta(currentTotals.maoObra, previousTotals?.maoObra ?? 0, hasAnyPreviousData),
    },
    consultores,
    hasAnyPreviousData,
    isDecemberComparison: currentMonth.endsWith('-12') && previousMonth.endsWith('-12'),
  };
}

export interface TecnicoMoMComparisonOptions {
  currentMonth: string;
  previousMonth?: string;
  coveredRanges?: ImportCoverageRange[] | null;
  filters?: {
    consultor?: string;
    tecnico?: string;
    tipoOs?: string;
  };
  /** Oculta técnicos da exibição (ex.: Ruan, Emerson, Natã e Oscar) sem apagar dados. */
  excludeMatcher?: (tecnicoName: string) => boolean;
  /** 'valorTotal' soma cells.valorTotal (Relatórios); 'pecasPlusMo' soma peças + M.O. */
  totalMode?: 'valorTotal' | 'pecasPlusMo';
}

interface TecnicoMonthBucket {
  total: number;
  pecas: number;
  maoObra: number;
  passagens: number;
  osShareFallback: number;
  seenOsByTec: Map<string, Set<string>>;
  tecnicos: Map<
    string,
    { label: string; total: number; pecas: number; maoObra: number; passagens: number; osShareFallback: number }
  >;
}

function createTecnicoMonthBucket(): TecnicoMonthBucket {
  return {
    total: 0,
    pecas: 0,
    maoObra: 0,
    passagens: 0,
    osShareFallback: 0,
    seenOsByTec: new Map(),
    tecnicos: new Map(),
  };
}

function finalizeTecnicoTotals(bucket: TecnicoMonthBucket): YoYMetricsTotals {
  const passagens = bucket.passagens > 0 ? round2(bucket.passagens) : round2(bucket.osShareFallback);
  const total = round2(bucket.total);
  return {
    total,
    passagens,
    ticketMedio: passagens > 0 ? round2(total / passagens) : 0,
    pecas: round2(bucket.pecas),
    maoObra: round2(bucket.maoObra),
  };
}

/**
 * Comparativo mês anterior dos técnicos usando a data de conclusão/fechamento/faturamento.
 * Divide valores e Qtde Passagem igualmente entre múltiplos técnicos na mesma O.S.,
 * MO = Serviço + Revisão e exclui técnicos filtrados por excludeMatcher apenas da exibição.
 */
export function computeTecnicoMoMComparison(
  rows: Array<Record<string, any>>,
  options: TecnicoMoMComparisonOptions
): YoYComparisonResult {
  const currentMonth = options.currentMonth;
  const previousMonth = options.previousMonth || getPreviousYearMonth(currentMonth);
  const totalMode = options.totalMode || 'valorTotal';

  const filterConsultorNorm = normalizeSearchText(options.filters?.consultor || '');
  const filterTecnicoNorm = normalizeSearchText(options.filters?.tecnico || '');
  const filterTipoNorm = normalizeSearchText(options.filters?.tipoOs || '');

  const hasConsultorFilter = Boolean(filterConsultorNorm && filterConsultorNorm !== 'todos');
  const hasTecnicoFilter = Boolean(filterTecnicoNorm && filterTecnicoNorm !== 'todos');
  const hasTipoFilter = Boolean(filterTipoNorm && filterTipoNorm !== 'todos');

  const eligibleRows: Array<Record<string, any>> = [];
  const currentBucket = createTecnicoMonthBucket();
  const previousBucket = createTecnicoMonthBucket();

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const rowMonth = getVendaReferenciaMonth(row);
    if (!rowMonth) continue;

    if (hasConsultorFilter && normalizeSearchText(extractConsultorName(row)) !== filterConsultorNorm) {
      continue;
    }
    if (hasTipoFilter && normalizeSearchText(extractTipoOs(row)) !== filterTipoNorm) {
      continue;
    }

    const names = splitUniqueTecnicoNames(extractTecnicoRaw(row));
    if (names.length === 0) continue;

    if (hasTecnicoFilter && !names.some((n) => normalizeSearchText(n) === filterTecnicoNorm)) {
      continue;
    }

    const share = names.length;
    const osKey = extractOsKey(row, i);
    const money = extractMoneyParts(row, totalMode);
    const rowPassagens = extractQtdePassagem(row);

    const visibleNames = names.filter((nome) => {
      const norm = normalizeSearchText(nome);
      if (!norm || norm.includes('sem tecnico')) return false;
      if (options.excludeMatcher && options.excludeMatcher(nome)) return false;
      if (hasTecnicoFilter && norm !== filterTecnicoNorm) return false;
      return true;
    });

    if (visibleNames.length === 0) continue;

    if (rowMonth === currentMonth || rowMonth === previousMonth) {
      eligibleRows.push(row);
    }

    const bucket =
      rowMonth === currentMonth
        ? currentBucket
        : rowMonth === previousMonth
          ? previousBucket
          : null;
    if (!bucket) continue;

    for (const nome of visibleNames) {
      const tecKey = normalizeSearchText(nome);
      let tEntry = bucket.tecnicos.get(tecKey);
      if (!tEntry) {
        tEntry = { label: nome, total: 0, pecas: 0, maoObra: 0, passagens: 0, osShareFallback: 0 };
        bucket.tecnicos.set(tecKey, tEntry);
      }
      const shareTotal = money.total / share;
      const sharePecas = money.pecas / share;
      const shareMo = money.maoObra / share;
      const sharePass = rowPassagens / share;

      bucket.total += shareTotal;
      bucket.pecas += sharePecas;
      bucket.maoObra += shareMo;
      bucket.passagens += sharePass;

      tEntry.total += shareTotal;
      tEntry.pecas += sharePecas;
      tEntry.maoObra += shareMo;
      tEntry.passagens += sharePass;

      let seen = bucket.seenOsByTec.get(tecKey);
      if (!seen) {
        seen = new Set<string>();
        bucket.seenOsByTec.set(tecKey, seen);
      }
      if (!seen.has(osKey)) {
        seen.add(osKey);
        const osShare = 1 / share;
        tEntry.osShareFallback += osShare;
        bucket.osShareFallback += osShare;
      }
    }
  }

  const currentCoverage = computeMonthCoverageStatus(eligibleRows, currentMonth, options.coveredRanges);
  const previousCoverage = computeMonthCoverageStatus(eligibleRows, previousMonth, options.coveredRanges);
  const hasAnyPreviousData = previousCoverage.status !== 'missing';

  const currentTotals = finalizeTecnicoTotals(currentBucket);
  const previousTotals = hasAnyPreviousData ? finalizeTecnicoTotals(previousBucket) : null;

  const allKeys = Array.from(
    new Set([...currentBucket.tecnicos.keys(), ...previousBucket.tecnicos.keys()])
  );

  const curRankList = Array.from(currentBucket.tecnicos.entries())
    .sort((a, b) => b[1].total - a[1].total || a[1].label.localeCompare(b[1].label, 'pt-BR'))
    .map(([k]) => k);
  const prevRankList = hasAnyPreviousData
    ? Array.from(previousBucket.tecnicos.entries())
        .sort((a, b) => b[1].total - a[1].total || a[1].label.localeCompare(b[1].label, 'pt-BR'))
        .map(([k]) => k)
    : [];

  const tecnicos: YoYConsultorRow[] = allKeys
    .map((key) => {
      const cEntry = currentBucket.tecnicos.get(key);
      const pEntry = previousBucket.tecnicos.get(key);
      const curPass = cEntry
        ? cEntry.passagens > 0
          ? round2(cEntry.passagens)
          : round2(cEntry.osShareFallback)
        : 0;
      const curTot = cEntry ? round2(cEntry.total) : 0;
      const current: YoYMetricsTotals = {
        total: curTot,
        passagens: curPass,
        ticketMedio: curPass > 0 ? round2(curTot / curPass) : 0,
        pecas: cEntry ? round2(cEntry.pecas) : 0,
        maoObra: cEntry ? round2(cEntry.maoObra) : 0,
      };
      const prevPass = pEntry
        ? pEntry.passagens > 0
          ? round2(pEntry.passagens)
          : round2(pEntry.osShareFallback)
        : 0;
      const prevTot = pEntry ? round2(pEntry.total) : 0;
      const previous: YoYMetricsTotals | null = hasAnyPreviousData
        ? {
            total: prevTot,
            passagens: prevPass,
            ticketMedio: prevPass > 0 ? round2(prevTot / prevPass) : 0,
            pecas: pEntry ? round2(pEntry.pecas) : 0,
            maoObra: pEntry ? round2(pEntry.maoObra) : 0,
          }
        : null;
      const diffTotal = previous !== null ? round2(current.total - previous.total) : null;
      const diffTotalPct =
        previous !== null && previous.total > 0
          ? round2(((current.total - previous.total) / previous.total) * 100)
          : null;
      const diffPassagens = previous !== null ? round2(current.passagens - previous.passagens) : null;
      const diffPassagensPct =
        previous !== null && previous.passagens > 0
          ? round2(((current.passagens - previous.passagens) / previous.passagens) * 100)
          : null;

      return {
        key,
        nome: cEntry?.label || pEntry?.label || key,
        current,
        previous,
        diffTotal,
        diffTotalPct,
        diffPassagens,
        diffPassagensPct,
        rankCurrent: curRankList.includes(key) ? curRankList.indexOf(key) + 1 : null,
        rankPrevious: prevRankList.includes(key) ? prevRankList.indexOf(key) + 1 : null,
      };
    })
    .sort(
      (a, b) =>
        b.current.total - a.current.total ||
        (b.previous?.total ?? 0) - (a.previous?.total ?? 0) ||
        a.nome.localeCompare(b.nome, 'pt-BR')
    );

  return {
    currentMonth,
    previousMonth,
    currentLabel: formatMonthLabelPtBR(currentMonth),
    previousLabel: formatMonthLabelPtBR(previousMonth),
    currentCoverage,
    previousCoverage,
    totals: {
      current: currentTotals,
      previous: previousTotals,
      total: buildDelta(currentTotals.total, previousTotals?.total ?? 0, hasAnyPreviousData),
      passagens: buildDelta(currentTotals.passagens, previousTotals?.passagens ?? 0, hasAnyPreviousData),
      ticketMedio: buildDelta(
        currentTotals.ticketMedio,
        previousTotals?.ticketMedio ?? 0,
        hasAnyPreviousData
      ),
      pecas: buildDelta(currentTotals.pecas, previousTotals?.pecas ?? 0, hasAnyPreviousData),
      maoObra: buildDelta(currentTotals.maoObra, previousTotals?.maoObra ?? 0, hasAnyPreviousData),
    },
    consultores: tecnicos,
    hasAnyPreviousData,
    isDecemberComparison: currentMonth.endsWith('-12') && previousMonth.endsWith('-12'),
  };
}
