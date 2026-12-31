import type { ImportedSpreadsheetRow, LocalImportTabKey } from './localSpreadsheetImport.ts';
import { extractVendaIsoDate, getVendaReferenciaRaw } from './vendaDate.ts';

export type ImportCoverageDateBasis = 'emissao' | 'conclusao';

export interface ImportCoverageRange {
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
}

export interface ImportHistoryEntry {
  id: string;
  tabKey: LocalImportTabKey;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  importedAt: string; // ISO datetime
  fileName: string;
  rowCount: number;
  distinctOsCount: number;
  totalRowsAfterMerge?: number;
  importedByName: string;
  importedByEmail?: string;
  dateBasis: ImportCoverageDateBasis;
}

export interface ImportCoverageSummary {
  tabKey: LocalImportTabKey;
  dateBasis: ImportCoverageDateBasis;
  dateBasisLabel: string;
  todayIso: string;
  baselineCoveredThrough: string | null;
  lastCoveredDate: string | null;
  effectiveRanges: ImportCoverageRange[];
  missingBusinessDays: string[];
  missingRanges: ImportCoverageRange[];
  isUpToDate: boolean;
  hasAnyCoverage: boolean;
}

/**
 * Base histórica já importada antes da criação do controle de cobertura:
 * considerada coberta até 21/12/2026 nas três abas.
 */
export const DEFAULT_BASELINE_COVERED_THROUGH = '2026-12-21';
export const IMPORT_COVERAGE_TIMEZONE = 'America/Sao_Paulo';
export const MAX_IMPORT_HISTORY_ENTRIES = 30;
export const MAX_STORED_COVERED_RANGES = 120;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getImportCoverageDateBasis(tabKey: LocalImportTabKey): ImportCoverageDateBasis {
  return tabKey === 'relatorio' ? 'conclusao' : 'emissao';
}

export function getImportCoverageDateBasisLabel(tabKey: LocalImportTabKey): string {
  return tabKey === 'relatorio' ? 'Por conclusão' : 'Por emissão';
}

export function getTodayIsoSaoPaulo(referenceDate: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IMPORT_COVERAGE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(referenceDate);
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '12';
  const day = parts.find((p) => p.type === 'day')?.value || '23';
  return `${year}-${month}-${day}`;
}

function isoToUtcDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function utcDateToIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addCalendarDaysIso(iso: string, deltaDays: number): string {
  const dt = isoToUtcDate(iso);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return utcDateToIso(dt);
}

/**
 * Escala 5x2: apenas segunda a sexta são dias úteis.
 * Não inventa feriados (não há calendário de feriados cadastrado no sistema).
 */
export function isBusinessDay5x2(iso: string): boolean {
  if (!isValidIsoDate(iso)) return false;
  const day = isoToUtcDate(iso).getUTCDay();
  return day !== 0 && day !== 6;
}

export function extractIsoDateFromCellValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw).trim();
  if (!str) return '';

  const isoPrefix = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoPrefix) {
    const candidate = `${isoPrefix[1]}-${isoPrefix[2]}-${isoPrefix[3]}`;
    return isValidIsoDate(candidate) ? candidate : '';
  }

  const brMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (brMatch) {
    const dd = brMatch[1].padStart(2, '0');
    const mm = brMatch[2].padStart(2, '0');
    let yyyy = brMatch[3];
    if (yyyy.length === 2) {
      const n = Number(yyyy);
      yyyy = n >= 70 ? `19${yyyy}` : `20${yyyy}`;
    }
    const candidate = `${yyyy}-${mm}-${dd}`;
    return isValidIsoDate(candidate) ? candidate : '';
  }

  return '';
}

export function formatIsoDateBR(iso: string | null | undefined): string {
  if (!iso || !isValidIsoDate(iso)) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatCoverageRangeBR(range: ImportCoverageRange): string {
  if (range.start === range.end) {
    return formatIsoDateBR(range.start);
  }
  return `${formatIsoDateBR(range.start)} a ${formatIsoDateBR(range.end)}`;
}

export function sanitizeCoverageRange(
  raw: { start?: unknown; end?: unknown } | null | undefined
): ImportCoverageRange | null {
  if (!raw || typeof raw !== 'object') return null;
  const startRaw = typeof raw.start === 'string' ? raw.start.trim() : '';
  const endRaw = typeof raw.end === 'string' ? raw.end.trim() : '';
  if (!isValidIsoDate(startRaw) || !isValidIsoDate(endRaw)) return null;
  return startRaw <= endRaw
    ? { start: startRaw, end: endRaw }
    : { start: endRaw, end: startRaw };
}

export function sanitizeCoveredRangesList(raw: unknown): ImportCoverageRange[] {
  if (!Array.isArray(raw)) return [];
  const valid: ImportCoverageRange[] = [];
  for (const item of raw) {
    const clean = sanitizeCoverageRange(item as { start?: unknown; end?: unknown });
    if (clean) valid.push(clean);
  }
  return mergeCoverageRanges(valid);
}

/**
 * Normaliza e mescla intervalos sobrepostos ou adjacentes (dias corridos).
 */
export function mergeCoverageRanges(ranges: ImportCoverageRange[]): ImportCoverageRange[] {
  const valid = ranges
    .map((r) => sanitizeCoverageRange(r))
    .filter((r): r is ImportCoverageRange => Boolean(r))
    .sort((a, b) => (a.start !== b.start ? a.start.localeCompare(b.start) : a.end.localeCompare(b.end)));

  if (valid.length === 0) return [];

  const merged: ImportCoverageRange[] = [{ ...valid[0] }];
  for (let i = 1; i < valid.length; i += 1) {
    const curr = valid[i];
    const prev = merged[merged.length - 1];
    const nextAfterPrev = addCalendarDaysIso(prev.end, 1);
    if (curr.start <= nextAfterPrev) {
      if (curr.end > prev.end) {
        prev.end = curr.end;
      }
    } else {
      merged.push({ ...curr });
    }
  }

  return merged.slice(-MAX_STORED_COVERED_RANGES);
}

export function sanitizeImportHistoryList(raw: unknown): ImportHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const clean: ImportHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const tabKey =
      obj.tabKey === 'box' || obj.tabKey === 'relatorio' || obj.tabKey === 'seguradoras'
        ? obj.tabKey
        : null;
    const periodStart = typeof obj.periodStart === 'string' ? obj.periodStart.trim() : '';
    const periodEnd = typeof obj.periodEnd === 'string' ? obj.periodEnd.trim() : '';
    const importedAt = typeof obj.importedAt === 'string' ? obj.importedAt.trim() : '';
    if (!tabKey || !isValidIsoDate(periodStart) || !isValidIsoDate(periodEnd) || !importedAt) {
      continue;
    }
    const range = sanitizeCoverageRange({ start: periodStart, end: periodEnd });
    if (!range) continue;

    clean.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 80)
          : `${tabKey}-${range.start}-${range.end}-${importedAt.slice(0, 19)}`,
      tabKey,
      periodStart: range.start,
      periodEnd: range.end,
      importedAt: importedAt.slice(0, 40),
      fileName:
        typeof obj.fileName === 'string' && obj.fileName.trim()
          ? obj.fileName.trim().slice(0, 255)
          : 'planilha.xlsx',
      rowCount: Math.max(0, Math.round(Number(obj.rowCount || 0))),
      distinctOsCount: Math.max(0, Math.round(Number(obj.distinctOsCount || 0))),
      ...(typeof obj.totalRowsAfterMerge === 'number' && Number.isFinite(obj.totalRowsAfterMerge)
        ? { totalRowsAfterMerge: Math.max(0, Math.round(obj.totalRowsAfterMerge)) }
        : {}),
      importedByName:
        typeof obj.importedByName === 'string' && obj.importedByName.trim()
          ? obj.importedByName.trim().slice(0, 120)
          : 'Gestor/Admin',
      ...(typeof obj.importedByEmail === 'string' && obj.importedByEmail.trim()
        ? { importedByEmail: obj.importedByEmail.trim().toLowerCase().slice(0, 180) }
        : {}),
      dateBasis:
        obj.dateBasis === 'conclusao' || obj.dateBasis === 'emissao'
          ? obj.dateBasis
          : getImportCoverageDateBasis(tabKey),
    });
  }

  return clean
    .sort((a, b) => b.importedAt.localeCompare(a.importedAt))
    .slice(0, MAX_IMPORT_HISTORY_ENTRIES);
}

/**
 * Detecta automaticamente o período coberto a partir das linhas do arquivo importado:
 * - Box e Seguradoras: por emissão (`cells.emissao`)
 * - Relatórios/Vendas Consultores: por conclusão (`cells.dataEntrega`)
 * Fallback seguro para a outra coluna apenas se a principal não possuir nenhuma data válida.
 */
export function detectCoverageRangeFromRows(
  rows: ImportedSpreadsheetRow[],
  tabKey: LocalImportTabKey,
  fallbackIso?: string
): {
  start: string;
  end: string;
  detectedFromRows: boolean;
  dateBasis: ImportCoverageDateBasis;
  usedFallbackColumn: boolean;
  rowsWithDateCount: number;
} {
  const dateBasis = getImportCoverageDateBasis(tabKey);
  const todayIso = fallbackIso && isValidIsoDate(fallbackIso) ? fallbackIso : getTodayIsoSaoPaulo();

  const scanColumn = (key: 'emissao' | 'dataEntrega') => {
    let min = '';
    let max = '';
    let count = 0;
    for (const row of rows) {
      const iso = extractIsoDateFromCellValue(row.cells[key]);
      if (!iso) continue;
      count += 1;
      if (!min || iso < min) min = iso;
      if (!max || iso > max) max = iso;
    }
    return { min, max, count };
  };

  if (tabKey === 'seguradoras') {
    const primary = scanColumn('emissao');
    if (primary.count > 0) {
      return {
        start: primary.min,
        end: primary.max,
        detectedFromRows: true,
        dateBasis,
        usedFallbackColumn: false,
        rowsWithDateCount: primary.count,
      };
    }
    return {
      start: todayIso,
      end: todayIso,
      detectedFromRows: false,
      dateBasis,
      usedFallbackColumn: false,
      rowsWithDateCount: 0,
    };
  }

  if (tabKey === 'relatorio') {
    const bucket = {
      conclusao: { min: '', max: '', count: 0 },
      entrega: { min: '', max: '', count: 0 },
      emissao: { min: '', max: '', count: 0 },
    };
    for (const row of rows) {
      const ref = getVendaReferenciaRaw(row);
      if (!ref.raw || ref.source === 'none') continue;
      const iso = extractVendaIsoDate(ref.raw);
      if (!iso) continue;
      const target = bucket[ref.source];
      target.count += 1;
      if (!target.min || iso < target.min) target.min = iso;
      if (!target.max || iso > target.max) target.max = iso;
    }
    if (bucket.conclusao.count > 0) {
      return {
        start: bucket.conclusao.min,
        end: bucket.conclusao.max,
        detectedFromRows: true,
        dateBasis,
        usedFallbackColumn: false,
        rowsWithDateCount: bucket.conclusao.count,
      };
    }
    if (bucket.entrega.count > 0) {
      return {
        start: bucket.entrega.min,
        end: bucket.entrega.max,
        detectedFromRows: true,
        dateBasis,
        usedFallbackColumn: false,
        rowsWithDateCount: bucket.entrega.count,
      };
    }
    if (bucket.emissao.count > 0) {
      return {
        start: bucket.emissao.min,
        end: bucket.emissao.max,
        detectedFromRows: true,
        dateBasis,
        usedFallbackColumn: true,
        rowsWithDateCount: bucket.emissao.count,
      };
    }
    return {
      start: todayIso,
      end: todayIso,
      detectedFromRows: false,
      dateBasis,
      usedFallbackColumn: false,
      rowsWithDateCount: 0,
    };
  }

  const primaryKey: 'emissao' | 'dataEntrega' = 'emissao';
  const secondaryKey: 'emissao' | 'dataEntrega' = 'dataEntrega';

  const primary = scanColumn(primaryKey);
  if (primary.count > 0) {
    return {
      start: primary.min,
      end: primary.max,
      detectedFromRows: true,
      dateBasis,
      usedFallbackColumn: false,
      rowsWithDateCount: primary.count,
    };
  }

  const secondary = scanColumn(secondaryKey);
  if (secondary.count > 0) {
    return {
      start: secondary.min,
      end: secondary.max,
      detectedFromRows: true,
      dateBasis,
      usedFallbackColumn: true,
      rowsWithDateCount: secondary.count,
    };
  }

  return {
    start: todayIso,
    end: todayIso,
    detectedFromRows: false,
    dateBasis,
    usedFallbackColumn: false,
    rowsWithDateCount: 0,
  };
}

export function isDateCoveredByRanges(iso: string, ranges: ImportCoverageRange[]): boolean {
  for (const r of ranges) {
    if (iso >= r.start && iso <= r.end) return true;
  }
  return false;
}

/**
 * Agrupa uma lista ordenada de dias úteis faltantes em intervalos contínuos na escala 5x2
 * (ex.: sexta 18/12 + segunda 21/12 agrupam como "18/12/2026 a 21/12/2026").
 */
export function groupMissingBusinessDaysIntoRanges(missingDays: string[]): ImportCoverageRange[] {
  const uniqueSorted = Array.from(new Set(missingDays.filter(isValidIsoDate))).sort();
  if (uniqueSorted.length === 0) return [];

  const hasBusinessDayBetween = (prevIso: string, nextIso: string): boolean => {
    let cursor = addCalendarDaysIso(prevIso, 1);
    while (cursor < nextIso) {
      if (isBusinessDay5x2(cursor)) return true;
      cursor = addCalendarDaysIso(cursor, 1);
    }
    return false;
  };

  const groups: ImportCoverageRange[] = [{ start: uniqueSorted[0], end: uniqueSorted[0] }];
  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const curr = uniqueSorted[i];
    const last = groups[groups.length - 1];
    if (!hasBusinessDayBetween(last.end, curr)) {
      last.end = curr;
    } else {
      groups.push({ start: curr, end: curr });
    }
  }
  return groups;
}

/**
 * Resolve o baseline efetivo:
 * - `undefined` (documentos legados antes deste recurso): usa `2026-12-21` (base histórica).
 * - `''` ou `null` (limpeza explícita via botão Limpar): sem baseline.
 * - `'YYYY-MM-DD'`: usa a data informada.
 */
export function resolveEffectiveBaselineDate(
  rawBaseline: string | null | undefined
): string | null {
  if (rawBaseline === undefined) return DEFAULT_BASELINE_COVERED_THROUGH;
  if (rawBaseline === null || rawBaseline === '') return null;
  return isValidIsoDate(rawBaseline) ? rawBaseline : DEFAULT_BASELINE_COVERED_THROUGH;
}

export function isRangeFullyCovered(
  range: ImportCoverageRange,
  coveredRanges: ImportCoverageRange[]
): boolean {
  const clean = sanitizeCoverageRange(range);
  if (!clean) return false;
  const merged = mergeCoverageRanges(coveredRanges);
  return merged.some((r) => r.start <= clean.start && r.end >= clean.end);
}

/**
 * Calcula o resumo de cobertura de dias úteis (5x2, sem feriados inventados)
 * desde a data após o baseline (ou primeiro dia coberto) até hoje (America/Sao_Paulo).
 */
export function computeImportCoverageSummary(params: {
  tabKey: LocalImportTabKey;
  coveredRanges?: ImportCoverageRange[] | null;
  baselineCoveredThrough?: string | null;
  todayIso?: string;
}): ImportCoverageSummary {
  const { tabKey } = params;
  const dateBasis = getImportCoverageDateBasis(tabKey);
  const dateBasisLabel = getImportCoverageDateBasisLabel(tabKey);
  const todayIso =
    params.todayIso && isValidIsoDate(params.todayIso) ? params.todayIso : getTodayIsoSaoPaulo();
  const baseline = resolveEffectiveBaselineDate(params.baselineCoveredThrough);

  const rawRanges = sanitizeCoveredRangesList(params.coveredRanges || []);
  const combinedInput: ImportCoverageRange[] = [...rawRanges];
  if (baseline) {
    combinedInput.push({ start: baseline, end: baseline });
  }
  const effectiveRanges = mergeCoverageRanges(combinedInput);

  // Calcula a última data efetivamente coberta
  let lastCoveredDate: string | null = baseline;
  for (const r of effectiveRanges) {
    if (!lastCoveredDate || r.end > lastCoveredDate) {
      lastCoveredDate = r.end;
    }
  }

  const missingBusinessDays: string[] = [];

  if (baseline) {
    // Verifica todos os dias úteis desde o dia seguinte ao baseline até hoje
    let cursor = addCalendarDaysIso(baseline, 1);
    while (cursor <= todayIso) {
      if (isBusinessDay5x2(cursor) && !isDateCoveredByRanges(cursor, effectiveRanges)) {
        missingBusinessDays.push(cursor);
      }
      cursor = addCalendarDaysIso(cursor, 1);
    }
  } else if (effectiveRanges.length > 0) {
    // Base foi limpa e recomeçada: verifica desde o primeiro dia coberto até hoje
    let cursor = effectiveRanges[0].start;
    while (cursor <= todayIso) {
      if (isBusinessDay5x2(cursor) && !isDateCoveredByRanges(cursor, effectiveRanges)) {
        missingBusinessDays.push(cursor);
      }
      cursor = addCalendarDaysIso(cursor, 1);
    }
  }

  const missingRanges = groupMissingBusinessDaysIntoRanges(missingBusinessDays);
  const hasAnyCoverage = effectiveRanges.length > 0;

  return {
    tabKey,
    dateBasis,
    dateBasisLabel,
    todayIso,
    baselineCoveredThrough: baseline,
    lastCoveredDate,
    effectiveRanges,
    missingBusinessDays,
    missingRanges,
    isUpToDate: hasAnyCoverage && missingBusinessDays.length === 0,
    hasAnyCoverage,
  };
}
