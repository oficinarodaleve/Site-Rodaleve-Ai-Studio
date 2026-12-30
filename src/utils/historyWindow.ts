import type { ImportedSpreadsheetRow, LocalImportTabKey } from './localSpreadsheetImport.ts';
import {
  extractIsoDateFromCellValue,
  getTodayIsoSaoPaulo,
  isValidIsoDate,
} from './importCoverage.ts';

export const HISTORY_WINDOW_MONTHS = 6;
export const HISTORY_ACCESS_DEFAULT_HOURS = 24;

export type HistoryAccessRequestStatus = 'pending' | 'approved' | 'denied';

export interface HistoryAccessRequestDoc {
  requestId: string;
  tabKey: LocalImportTabKey;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  requesterUid: string;
  requesterName: string;
  requesterEmail: string;
  requesterRole: 'superadmin' | 'admin' | 'gestor' | 'consultant' | 'mecanico';
  reason?: string;
  status: HistoryAccessRequestStatus;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  expiresAt?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ChunkDateBounds {
  min: string; // YYYY-MM-DD or ''
  max: string; // YYYY-MM-DD or ''
}

function subtractMonthsClampedIso(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const totalMonths = year * 12 + (month - 1) - months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12; // 0..11
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonthIndex + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonthIndex + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Janela móvel dos últimos 6 meses corridos no fuso America/Sao_Paulo.
 * Ex.: em 23/12/2026 => { minDate: '2026-06-23', maxDate: '2026-12-23' }.
 */
export function getRollingSixMonthWindowSaoPaulo(referenceDate: Date = new Date()): {
  minDate: string;
  maxDate: string;
} {
  const maxDate = getTodayIsoSaoPaulo(referenceDate);
  const minDate = subtractMonthsClampedIso(maxDate, HISTORY_WINDOW_MONTHS);
  return { minDate, maxDate };
}

/**
 * Data de referência oficial de cada aba:
 * - Box e Seguradoras: por emissão (`emissao`)
 * - Relatórios / Vendas Consultores: por conclusão (`dataEntrega`, fallback `emissao` se vazia)
 */
export function getRowDateForTab(
  row: Pick<ImportedSpreadsheetRow, 'cells'>,
  tabKey: LocalImportTabKey
): string {
  if (tabKey === 'relatorio') {
    return (
      extractIsoDateFromCellValue(row.cells.dataEntrega) ||
      extractIsoDateFromCellValue(row.cells.emissao)
    );
  }
  return extractIsoDateFromCellValue(row.cells.emissao);
}

/**
 * Calcula os limites de data (min/max) de um conjunto de linhas segundo a semântica da aba.
 * Permite selecionar apenas os chunks relevantes no Firestore para a janela de 6 meses.
 */
export function computeChunkDateBounds(
  rows: ImportedSpreadsheetRow[],
  tabKey: LocalImportTabKey
): ChunkDateBounds {
  let min = '';
  let max = '';
  for (const row of rows) {
    const iso = getRowDateForTab(row, tabKey);
    if (!iso) continue;
    if (!min || iso < min) min = iso;
    if (!max || iso > max) max = iso;
  }
  return { min, max };
}

export function doesChunkOverlapDateRange(
  bounds: ChunkDateBounds | null | undefined,
  rangeStart: string,
  rangeEnd?: string | null
): boolean {
  // Sem índice de datas no chunk => inclui por segurança para não ocultar registros recentes
  if (!bounds || (!bounds.min && !bounds.max)) return true;
  const min = bounds.min || bounds.max;
  const max = bounds.max || bounds.min;
  if (rangeStart && max < rangeStart) return false;
  if (rangeEnd && min > rangeEnd) return false;
  return true;
}

export function isDateBeforeHistoryWindow(
  dateIso: string | null | undefined,
  minDate: string
): boolean {
  if (!dateIso || !isValidIsoDate(dateIso) || !isValidIsoDate(minDate)) return false;
  return dateIso < minDate;
}

export function isRangeBeforeHistoryWindow(
  startIso: string | null | undefined,
  endIso: string | null | undefined,
  minDate: string
): boolean {
  if (startIso && isDateBeforeHistoryWindow(startIso, minDate)) return true;
  if (endIso && isDateBeforeHistoryWindow(endIso, minDate)) return true;
  return false;
}

/**
 * Filtra linhas para respeitar a janela móvel de 6 meses (sem expor histórico antigo
 * antes de aprovação temporária do Gestor/Administrador).
 */
export function filterRowsByHistoryWindow(
  rows: ImportedSpreadsheetRow[],
  tabKey: LocalImportTabKey,
  options: {
    minDate: string;
    allowHistorical?: boolean;
    approvedStart?: string | null;
    approvedEnd?: string | null;
  }
): {
  visibleRows: ImportedSpreadsheetRow[];
  hiddenOlderCount: number;
} {
  if (options.allowHistorical) {
    return { visibleRows: rows, hiddenOlderCount: 0 };
  }

  const hasApprovedRange = Boolean(
    options.approvedStart &&
      options.approvedEnd &&
      isValidIsoDate(options.approvedStart) &&
      isValidIsoDate(options.approvedEnd)
  );

  const visibleRows: ImportedSpreadsheetRow[] = [];
  let hiddenOlderCount = 0;

  for (const row of rows) {
    const iso = getRowDateForTab(row, tabKey);
    if (!iso) {
      visibleRows.push(row);
      continue;
    }
    if (iso >= options.minDate) {
      visibleRows.push(row);
      continue;
    }
    if (
      hasApprovedRange &&
      iso >= options.approvedStart! &&
      iso <= options.approvedEnd!
    ) {
      visibleRows.push(row);
      continue;
    }
    hiddenOlderCount += 1;
  }

  return { visibleRows, hiddenOlderCount };
}

export function isHistoryRequestCurrentlyApproved(
  req: HistoryAccessRequestDoc,
  nowIso: string = new Date().toISOString()
): boolean {
  if (req.status !== 'approved') return false;
  if (!req.expiresAt) return true;
  return req.expiresAt > nowIso;
}

export function findCoveringApprovedHistoryRequest(
  requests: HistoryAccessRequestDoc[],
  tabKey: LocalImportTabKey,
  requestedStart: string,
  requestedEnd: string,
  requesterUid?: string | null,
  isGestorOrAdmin?: boolean,
  nowIso: string = new Date().toISOString()
): HistoryAccessRequestDoc | null {
  if (!isValidIsoDate(requestedStart) || !isValidIsoDate(requestedEnd)) return null;
  const start = requestedStart <= requestedEnd ? requestedStart : requestedEnd;
  const end = requestedStart <= requestedEnd ? requestedEnd : requestedStart;

  for (const req of requests) {
    if (req.tabKey !== tabKey) continue;
    if (!isHistoryRequestCurrentlyApproved(req, nowIso)) continue;
    if (!isGestorOrAdmin && requesterUid && req.requesterUid !== requesterUid) continue;
    if (req.periodStart <= start && req.periodEnd >= end) {
      return req;
    }
  }
  return null;
}

export function findPendingHistoryRequestForRange(
  requests: HistoryAccessRequestDoc[],
  tabKey: LocalImportTabKey,
  requestedStart: string,
  requestedEnd: string,
  requesterUid?: string | null
): HistoryAccessRequestDoc | null {
  if (!isValidIsoDate(requestedStart) || !isValidIsoDate(requestedEnd)) return null;
  const start = requestedStart <= requestedEnd ? requestedStart : requestedEnd;
  const end = requestedStart <= requestedEnd ? requestedEnd : requestedStart;

  for (const req of requests) {
    if (req.tabKey !== tabKey) continue;
    if (req.status !== 'pending') continue;
    if (requesterUid && req.requesterUid !== requesterUid) continue;
    if (req.periodStart <= start && req.periodEnd >= end) {
      return req;
    }
  }
  return null;
}

export function getOldestAllowedApprovedStart(
  requests: HistoryAccessRequestDoc[],
  tabKey: LocalImportTabKey,
  defaultMinDate: string,
  requesterUid?: string | null,
  isGestorOrAdmin?: boolean,
  nowIso: string = new Date().toISOString()
): string {
  let oldest = defaultMinDate;
  for (const req of requests) {
    if (req.tabKey !== tabKey) continue;
    if (!isHistoryRequestCurrentlyApproved(req, nowIso)) continue;
    if (!isGestorOrAdmin && requesterUid && req.requesterUid !== requesterUid) continue;
    if (isValidIsoDate(req.periodStart) && req.periodStart < oldest) {
      oldest = req.periodStart;
    }
  }
  return oldest;
}
