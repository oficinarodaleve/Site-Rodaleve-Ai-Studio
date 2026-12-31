import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import {
  auth,
  connectedFirebaseSummary,
  firestore,
  mapFirestoreErrorCodeToHttpStatus,
} from '../lib/firebase.ts';
import { hasFirebaseStaffSession, isGestorOrAdminRole } from '../lib/staffProfiles.ts';
import {
  buildRowDeduplicationKey,
  buildStableRowKey,
  computeImportedSummary,
  createEmptyTabImportState,
  getColumnsForTab,
  normalizeSearchText,
  upsertRowsWithReport,
  type CloudSyncState,
  type ImportedSpreadsheetRow,
  type ImportReportStats,
  type LocalImportTabKey,
  type SpreadsheetColumnDef,
  type SpreadsheetParseProgress,
  type TabImportState,
} from './localSpreadsheetImport.ts';
import {
  clearPendingUploadQueue,
  clearTabImportState,
  loadPendingUploadQueue,
  loadTabImportState,
  savePendingUploadQueue,
  saveTabImportState,
  type PendingUploadQueueEntry,
} from './localSpreadsheetStore.ts';
import {
  DEFAULT_BASELINE_COVERED_THROUGH,
  MAX_IMPORT_HISTORY_ENTRIES,
  getImportCoverageDateBasis,
  mergeCoverageRanges,
  resolveEffectiveBaselineDate,
  sanitizeCoverageRange,
  sanitizeCoveredRangesList,
  sanitizeImportHistoryList,
  type ImportCoverageRange,
  type ImportHistoryEntry,
} from './importCoverage.ts';
import {
  computeChunkDateBounds,
  doesChunkOverlapDateRange,
  getRollingSixMonthWindowSaoPaulo,
  type ChunkDateBounds,
} from './historyWindow.ts';
import { sanitizePlateAndChassi } from './seguradoras.ts';
import {
  normalizeUnitId,
  resolveEffectiveUnit,
  resolveImportDocId,
  type UnitId,
} from './units.ts';

/**
 * Formato compacto v2 ajustado para evitar deadline-exceeded / travamento no Firestore:
 * - Chunks pequenos (<= 30 KB UTF-8 e <= 100 linhas) para commit rápido e previsível
 * - Se qualquer chunk existente/dirty exceder ~40 KB (ou maxChunkRows), ignora fronteiras antigas e reempacota tudo
 * - Gravação individual via setDoc/deleteDoc (1 documento por operação, timeout 15s) com retry exponencial
 * - Diff por hash de conteúdo (`contentHash`): nunca reescreve chunks idênticos aos já salvos na nuvem
 * - `chunkDateBounds` por chunk: carrega apenas a janela de 6 meses sem baixar todo o histórico desde 2023
 */
export const CHUNK_FORMAT_VERSION = 2;
export const MAX_CHUNK_ROWS = 100;
export const MAX_CHUNK_BYTES = 30_000;
export const REPACK_OVERSIZED_CHUNK_BYTES = 40_000;
export const MAX_BATCH_OPS = 1;
export const MAX_BATCH_BYTES = 280_000;
export const MAX_DOC_SAFE_BYTES = 850_000;
export const BATCH_TIMEOUT_MS = 15_000;
export const READ_TIMEOUT_MS = 20_000;
export const MAX_BATCH_RETRIES = 4;
export const INTER_BATCH_PACING_MS = 400;
export const QUOTA_COOLDOWN_MS = 10 * 60_000;

function sanitizeChunkDateBounds(raw: unknown): ChunkDateBounds[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: ChunkDateBounds[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      out.push({ min: '', max: '' });
      continue;
    }
    const obj = item as Record<string, unknown>;
    out.push({
      min: typeof obj.min === 'string' ? obj.min.trim().slice(0, 10) : '',
      max: typeof obj.max === 'string' ? obj.max.trim().slice(0, 10) : '',
    });
  }
  return out;
}

export interface SharedImportUserContext {
  uid?: string | null;
  name?: string | null;
  email?: string | null;
  role?: string | null;
  unidade?: UnitId | null;
  unidades?: UnitId[] | null;
}

export interface SharedImportMeta {
  tabKey: LocalImportTabKey;
  lastImportedAt: string | null;
  importedByUid: string;
  importedByName: string;
  importedByEmail?: string;
  fileName: string;
  totalRows: number;
  distinctOsCount: number;
  totalServico: number;
  totalMercadoria: number;
  valorTotal: number;
  chunkCount: number;
  chunkRowCounts?: number[];
  chunkHashes?: string[];
  chunkDateBounds?: ChunkDateBounds[];
  statusCounts?: Record<string, number>;
  lastReport?: ImportReportStats | null;
  baselineCoveredThrough?: string | null;
  coveredRanges?: ImportCoverageRange[];
  importHistory?: ImportHistoryEntry[];
  updatedAt: string;
}

export interface ImportCoverageMetaInput {
  periodStart: string;
  periodEnd: string;
  fileRowCount: number;
  fileDistinctOsCount: number;
}

export interface SaveSharedImportResult {
  ok: boolean;
  cloudSync: CloudSyncState | 'forbidden';
  blockedReason?: 'auth_required' | 'forbidden';
  error?: string;
  errorCode?: string;
  httpStatus?: number;
  updatedAt?: string;
  lastImportedAt?: string;
  chunksWritten?: number;
  chunksTotal?: number;
  confirmedChunkIndexes?: number[];
  chunkHashes?: string[];
  failedBatchNumber?: number;
  totalBatches?: number;
  skippedNoChanges?: boolean;
  baselineCoveredThrough?: string | null;
  coveredRanges?: ImportCoverageRange[];
  importHistory?: ImportHistoryEntry[];
  chunkDateBounds?: ChunkDateBounds[];
}

export interface MigrationReport {
  tabKey: LocalImportTabKey;
  migrated: boolean;
  addedCount: number;
  updatedCount: number;
  duplicateCount: number;
  error?: string;
}

export interface PlannedFirestoreOp {
  type: 'set' | 'delete';
  ref: DocumentReference;
  data?: Record<string, unknown>;
  chunkIndex?: number;
  estimatedBytes: number;
}

export interface PlannedFirestoreBatch {
  batchIndex: number;
  ops: PlannedFirestoreOp[];
  estimatedBytes: number;
  chunkIndexes: number[];
}

// Evita re-download desnecessário na mesma aba que acabou de gravar com sucesso
const lastSelfConfirmedUpdatedByTab = new Map<string, string>();

export function isFirebaseAuthConnected(): boolean {
  return hasFirebaseStaffSession(auth.currentUser);
}

export function canUserManageImport(role?: string | null): boolean {
  return isGestorOrAdminRole(role);
}

export function getActiveFirestoreTargetInfo(): { projectId: string; databaseId: string } {
  return {
    projectId: connectedFirebaseSummary.project_id || '',
    databaseId: connectedFirebaseSummary.firestore_database_id || '(default)',
  };
}

export function getChunkDocId(chunkIdx: number): string {
  return `chunk_${String(chunkIdx).padStart(5, '0')}`;
}

export interface CompactPackedChunk {
  chunkIndex: number;
  v: number;
  cols: string[];
  rows: string[];
  rowCount: number;
  startRowIndex: number;
  endRowIndex: number;
  estimatedBytes: number;
  contentHash: string;
}

/**
 * Gera hash determinístico de 64 bits (FNV-1a dupla semente) para um chunk compacto.
 * Permite pular reescritas no Firestore quando o conteúdo do chunk é idêntico ao da nuvem.
 */
export function computeChunkHash(
  chunk: Pick<CompactPackedChunk, 'v' | 'cols' | 'rows'>
): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const feed = (str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      const ch = str.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= ch + (i & 0xff);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
  };
  feed(`v=${chunk.v}|c=${chunk.cols.join(',')}|n=${chunk.rows.length}`);
  for (let i = 0; i < chunk.rows.length; i += 1) {
    feed('\n');
    feed(chunk.rows[i]);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function filterDirtyChunksByHash(
  chunks: CompactPackedChunk[],
  dirtyIndexes: number[],
  prevChunkHashes?: string[] | null,
  forceRewriteAll?: boolean
): number[] {
  if (forceRewriteAll || !Array.isArray(prevChunkHashes) || prevChunkHashes.length === 0) {
    return dirtyIndexes;
  }
  return dirtyIndexes.filter((idx) => {
    const ch = chunks[idx];
    if (!ch) return false;
    return prevChunkHashes[idx] !== ch.contentHash;
  });
}

/**
 * Estima tamanho serializado aproximado em bytes UTF-8 de um payload JSON.
 */
export function estimateJsonBytes(value: unknown): number {
  try {
    const str = typeof value === 'string' ? value : JSON.stringify(value);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    return str.length * 2;
  } catch {
    return MAX_BATCH_BYTES;
  }
}

function utf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length * 2;
}

/**
 * Compacta uma linha para formato posicional v2 em string JSON (evita chaves repetidas e
 * arrays aninhados proibidos no Firestore).
 */
export function encodeCompactRowTuple(
  row: ImportedSpreadsheetRow,
  colKeys: string[]
): string {
  const tuple: Array<string | number> = [row.id];
  for (let i = 0; i < colKeys.length; i += 1) {
    const val = row.cells[colKeys[i]];
    tuple.push(val === undefined || val === null ? '' : val);
  }
  while (tuple.length > 1) {
    const last = tuple[tuple.length - 1];
    if (last === '' || last === 0) {
      tuple.pop();
    } else {
      break;
    }
  }
  return JSON.stringify(tuple);
}

/**
 * Reconstrói objeto `ImportedSpreadsheetRow` a partir de uma tupla compacta v2.
 */
export function decodeCompactRowTuple(
  rawItem: string | Array<string | number>,
  colKeys: string[],
  tabKey: LocalImportTabKey,
  columns: SpreadsheetColumnDef[],
  fallbackIdx: number
): ImportedSpreadsheetRow {
  let parsed: unknown[] = [];
  if (typeof rawItem === 'string') {
    try {
      const dec = JSON.parse(rawItem);
      if (Array.isArray(dec)) parsed = dec;
    } catch {
      parsed = [];
    }
  } else if (Array.isArray(rawItem)) {
    parsed = rawItem;
  }

  const colTypeByKey = new Map<string, SpreadsheetColumnDef['type']>();
  for (const col of columns) {
    colTypeByKey.set(col.key, col.type);
  }

  const id =
    typeof parsed[0] === 'string' && parsed[0]
      ? parsed[0]
      : `row-${tabKey}-${fallbackIdx}`;
  const cells: Record<string, string | number> = {};
  for (let i = 0; i < colKeys.length; i += 1) {
    const rawKey = colKeys[i];
    const keyLower = rawKey.trim().toLowerCase();
    const canonicalKey =
      keyLower === 'placa' ||
      keyLower === 'placaveiculo' ||
      keyLower === 'placa_veiculo' ||
      keyLower === 'placas' ||
      keyLower === 'plate'
        ? 'placa'
        : keyLower === 'chassi' || keyLower === 'chassis' || keyLower === 'vin'
          ? 'chassi'
          : rawKey;
    const val = parsed[i + 1];
    const colType = colTypeByKey.get(canonicalKey);
    if (colType === 'currency') {
      cells[canonicalKey] = typeof val === 'number' && Number.isFinite(val) ? val : 0;
    } else {
      const nextText = val === undefined || val === null ? '' : String(val);
      if (!cells[canonicalKey] || nextText) {
        cells[canonicalKey] = nextText;
      }
    }
  }

  if (tabKey === 'seguradoras' || 'chassi' in cells || 'placa' in cells) {
    const sanitized = sanitizePlateAndChassi(cells.placa, cells.chassi);
    if ('placa' in cells || sanitized.plate) {
      cells.placa = sanitized.plate;
    }
    if ('chassi' in cells || sanitized.chassi) {
      cells.chassi = sanitized.chassi;
    }
  }

  return {
    id,
    stableKey: buildStableRowKey(cells, tabKey),
    dedupKey: buildRowDeduplicationKey(cells, columns),
    cells,
  };
}

/**
 * Empacota linhas em chunks v2 por orçamento de bytes (~30 KB) e máximo de linhas (100).
 * Se `existingChunkRowCounts` for informado (atualização parcial incremental), preserva as fronteiras
 * dos chunks existentes SOMENTE se todos os chunks existentes/dirty permanecerem <= ~40 KB e <= maxChunkRows;
 * caso contrário, ignora `existingChunkRowCounts` e reempacota tudo em chunks pequenos.
 */
export function packRowsIntoCompactChunks(
  rows: ImportedSpreadsheetRow[],
  columns: SpreadsheetColumnDef[],
  options?: {
    maxChunkRows?: number;
    maxChunkBytes?: number;
    maxPreservedChunkBytes?: number;
    maxDocSafeBytes?: number;
    existingChunkRowCounts?: number[] | null;
    changedIndexes?: number[];
  }
): {
  chunks: CompactPackedChunk[];
  chunkRowCounts: number[];
  chunkHashes: string[];
  dirtyChunkIndexes: number[];
} {
  const maxChunkRows = options?.maxChunkRows ?? MAX_CHUNK_ROWS;
  const maxChunkBytes = options?.maxChunkBytes ?? MAX_CHUNK_BYTES;
  const maxPreservedChunkBytes =
    options?.maxPreservedChunkBytes ?? Math.max(REPACK_OVERSIZED_CHUNK_BYTES, maxChunkBytes);
  const maxDocSafeBytes = options?.maxDocSafeBytes ?? MAX_DOC_SAFE_BYTES;
  const colKeys = columns.map((c) => c.key);
  const colsOverheadBytes = utf8ByteLength(JSON.stringify(colKeys)) + 220;

  if (rows.length === 0) {
    return { chunks: [], chunkRowCounts: [], chunkHashes: [], dirtyChunkIndexes: [] };
  }

  const prevCounts = Array.isArray(options?.existingChunkRowCounts)
    ? options!.existingChunkRowCounts.filter((n) => Number.isInteger(n) && n > 0)
    : null;

  // Verifica se podemos aproveitar fronteiras incrementais (atualizações parciais sem regravar histórico)
  const changedList = options?.changedIndexes;
  if (prevCounts && prevCounts.length > 0 && changedList !== undefined) {
    const prevTotal = prevCounts.reduce((acc, n) => acc + n, 0);
    if (rows.length >= prevTotal) {
      const dirtySet = new Set<number>();
      const chunkRanges: Array<{ start: number; end: number }> = [];
      let cursor = 0;
      for (const count of prevCounts) {
        chunkRanges.push({ start: cursor, end: cursor + count });
        cursor += count;
      }

      // Marca chunks tocados por changedIndexes
      for (const rowIdx of changedList) {
        if (rowIdx >= prevTotal) continue;
        for (let ci = 0; ci < chunkRanges.length; ci += 1) {
          if (rowIdx >= chunkRanges[ci].start && rowIdx < chunkRanges[ci].end) {
            dirtySet.add(ci);
            break;
          }
        }
      }

      const chunks: CompactPackedChunk[] = [];
      let incrementalValid = true;

      for (let ci = 0; ci < chunkRanges.length; ci += 1) {
        const range = chunkRanges[ci];
        const isLastExisting = ci === chunkRanges.length - 1;
        const encodedRows: string[] = [];
        let bytes = colsOverheadBytes;

        for (let r = range.start; r < range.end; r += 1) {
          const enc = encodeCompactRowTuple(rows[r], colKeys);
          bytes += utf8ByteLength(enc) + 3;
          encodedRows.push(enc);
        }

        // Anexa novas linhas ao último chunk se ainda couberem dentro do orçamento pequeno
        let effectiveEnd = range.end;
        if (isLastExisting && cursor < rows.length) {
          while (cursor < rows.length) {
            const nextEnc = encodeCompactRowTuple(rows[cursor], colKeys);
            const nextBytes = utf8ByteLength(nextEnc) + 3;
            if (encodedRows.length >= maxChunkRows || bytes + nextBytes > maxChunkBytes) {
              break;
            }
            encodedRows.push(nextEnc);
            bytes += nextBytes;
            cursor += 1;
            effectiveEnd = cursor;
            dirtySet.add(ci);
          }
        }

        // Qualquer chunk existente/dirty grande (> ~40 KB ou > maxChunkRows) invalida fronteiras antigas e força reempacotamento completo
        if (
          bytes > maxPreservedChunkBytes ||
          encodedRows.length > maxChunkRows ||
          bytes > maxDocSafeBytes ||
          encodedRows.length > 3000
        ) {
          incrementalValid = false;
          break;
        }

        chunks.push({
          chunkIndex: ci,
          v: CHUNK_FORMAT_VERSION,
          cols: colKeys,
          rows: encodedRows,
          rowCount: encodedRows.length,
          startRowIndex: range.start,
          endRowIndex: effectiveEnd,
          estimatedBytes: bytes,
          contentHash: computeChunkHash({
            v: CHUNK_FORMAT_VERSION,
            cols: colKeys,
            rows: encodedRows,
          }),
        });
      }

      if (incrementalValid) {
        // Empacota linhas novas excedentes após o último chunk existente
        while (cursor < rows.length) {
          const start = cursor;
          const encodedRows: string[] = [];
          let bytes = colsOverheadBytes;
          while (cursor < rows.length) {
            const enc = encodeCompactRowTuple(rows[cursor], colKeys);
            const encBytes = utf8ByteLength(enc) + 3;
            if (encodedRows.length > 0 && (encodedRows.length >= maxChunkRows || bytes + encBytes > maxChunkBytes)) {
              break;
            }
            encodedRows.push(enc);
            bytes += encBytes;
            cursor += 1;
          }
          const ci = chunks.length;
          dirtySet.add(ci);
          chunks.push({
            chunkIndex: ci,
            v: CHUNK_FORMAT_VERSION,
            cols: colKeys,
            rows: encodedRows,
            rowCount: encodedRows.length,
            startRowIndex: start,
            endRowIndex: cursor,
            estimatedBytes: bytes,
            contentHash: computeChunkHash({
              v: CHUNK_FORMAT_VERSION,
              cols: colKeys,
              rows: encodedRows,
            }),
          });
        }

        return {
          chunks,
          chunkRowCounts: chunks.map((c) => c.rowCount),
          chunkHashes: chunks.map((c) => c.contentHash),
          dirtyChunkIndexes: Array.from(dirtySet).sort((a, b) => a - b),
        };
      }
    }
  }

  // Empacotamento completo por orçamento de bytes (~180 KB / até 1.200 linhas)
  const chunks: CompactPackedChunk[] = [];
  let cursor = 0;
  while (cursor < rows.length) {
    const start = cursor;
    const encodedRows: string[] = [];
    let bytes = colsOverheadBytes;

    while (cursor < rows.length) {
      const enc = encodeCompactRowTuple(rows[cursor], colKeys);
      const encBytes = utf8ByteLength(enc) + 3;
      if (
        encodedRows.length > 0 &&
        (encodedRows.length >= maxChunkRows || bytes + encBytes > maxChunkBytes)
      ) {
        break;
      }
      encodedRows.push(enc);
      bytes += encBytes;
      cursor += 1;
    }

    chunks.push({
      chunkIndex: chunks.length,
      v: CHUNK_FORMAT_VERSION,
      cols: colKeys,
      rows: encodedRows,
      rowCount: encodedRows.length,
      startRowIndex: start,
      endRowIndex: cursor,
      estimatedBytes: bytes,
      contentHash: computeChunkHash({
        v: CHUNK_FORMAT_VERSION,
        cols: colKeys,
        rows: encodedRows,
      }),
    });
  }

  return {
    chunks,
    chunkRowCounts: chunks.map((c) => c.rowCount),
    chunkHashes: chunks.map((c) => c.contentHash),
    dirtyChunkIndexes: chunks.map((c) => c.chunkIndex),
  };
}

/**
 * Compacta uma linha para gravação no Firestore removendo strings duplicadas
 * (mantida para compatibilidade de testes e leitura v1).
 */
export function compactRowForFirestore(row: ImportedSpreadsheetRow): {
  id: string;
  cells: Record<string, string | number>;
} {
  return {
    id: row.id,
    cells: row.cells,
  };
}

/**
 * Reconstrói stableKey e dedupKey ao ler linhas compactadas (v1 objetos ou v2 tuplas).
 */
export function hydrateRowFromFirestore(
  raw: { id?: string; dedupKey?: string; stableKey?: string; cells?: Record<string, string | number> },
  tabKey: LocalImportTabKey,
  columns: SpreadsheetColumnDef[],
  fallbackIdx: number
): ImportedSpreadsheetRow {
  const rawCells = raw.cells && typeof raw.cells === 'object' ? { ...raw.cells } : {};
  const rawRec = rawCells as Record<string, unknown>;
  const placaAlias =
    rawRec.placa ??
    rawRec.Placa ??
    rawRec.PLACA ??
    rawRec.placaVeiculo ??
    rawRec.PlacaVeiculo ??
    rawRec.placa_veiculo ??
    rawRec.placas ??
    rawRec.plate;
  const chassiAlias =
    rawRec.chassi ?? rawRec.Chassi ?? rawRec.CHASSI ?? rawRec.chassis ?? rawRec.vin;
  if (placaAlias !== undefined || chassiAlias !== undefined) {
    const sanitized = sanitizePlateAndChassi(placaAlias, chassiAlias);
    rawCells.placa = sanitized.plate;
    if (chassiAlias !== undefined || sanitized.chassi) {
      rawCells.chassi = sanitized.chassi;
    }
  }
  const cells = rawCells;
  const stableKey =
    typeof raw.stableKey === 'string' && raw.stableKey
      ? raw.stableKey
      : buildStableRowKey(cells, tabKey);
  const dedupKey =
    typeof raw.dedupKey === 'string' && raw.dedupKey
      ? raw.dedupKey
      : buildRowDeduplicationKey(cells, columns);
  const id =
    typeof raw.id === 'string' && raw.id
      ? raw.id
      : `row-${tabKey}-${fallbackIdx}`;
  return { id, stableKey, dedupKey, cells };
}

/**
 * Hidrata um documento de chunk vindo do Firestore suportando tanto v2 (tuplas em `string[]`)
 * quanto legado v1 (`{ id, cells }[]`).
 */
export function hydrateChunkFromFirestore(
  chunkData: Record<string, unknown>,
  tabKey: LocalImportTabKey,
  columns: SpreadsheetColumnDef[],
  startFallbackIdx: number
): ImportedSpreadsheetRow[] {
  const rowFieldKeys = ['rows', 'rows2', 'rows3', 'rows4', 'rows5', 'rows6', 'rows7', 'rows8'] as const;
  const rawRows: unknown[] = [];
  for (const key of rowFieldKeys) {
    const part = chunkData[key];
    if (Array.isArray(part) && part.length > 0) {
      rawRows.push(...part);
    }
  }
  if (rawRows.length === 0) return [];

  if (Number(chunkData.v) === 2 && Array.isArray(chunkData.cols)) {
    const colKeys = chunkData.cols.map((c) => String(c));
    return rawRows.map((item, i) =>
      decodeCompactRowTuple(
        item as string | Array<string | number>,
        colKeys,
        tabKey,
        columns,
        startFallbackIdx + i
      )
    );
  }

  return rawRows.map((rawRow, i) => {
    if (typeof rawRow === 'string') {
      const colKeys = columns.map((c) => c.key);
      return decodeCompactRowTuple(rawRow, colKeys, tabKey, columns, startFallbackIdx + i);
    }
    return hydrateRowFromFirestore(
      (rawRow || {}) as {
        id?: string;
        dedupKey?: string;
        stableKey?: string;
        cells?: Record<string, string | number>;
      },
      tabKey,
      columns,
      startFallbackIdx + i
    );
  });
}

export function computeStatusCounts(
  rows: ImportedSpreadsheetRow[],
  tabKey: LocalImportTabKey
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const raw =
      tabKey === 'seguradoras'
        ? row.cells.situacao || row.cells.situacaoApontamento || row.cells.status || 'Em Aberto'
        : row.cells.situacaoApontamento || 'Não informada';
    const key = String(raw || 'Não informada').trim().toUpperCase() || 'NAO_INFORMADA';
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function resolveActorContext(user?: SharedImportUserContext | null): {
  uid: string;
  name: string;
  email?: string;
  role?: string | null;
} {
  const fb = auth.currentUser;
  const uid = fb?.uid || user?.uid || '';
  const name = String(
    user?.name || fb?.displayName || user?.email || fb?.email || 'Funcionário Rodaleve'
  )
    .trim()
    .slice(0, 120);
  const email = (fb?.email || user?.email || undefined)?.trim().toLowerCase();
  return { uid, name, email, role: user?.role };
}

function toIsoTimestamp(value: unknown, fallback: string | null = null): string | null {
  if (typeof value === 'string' && value.trim()) return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function extractFirestoreErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || '').trim().toLowerCase();
  }
  return '';
}

function isRetryableFirestoreError(err: unknown): boolean {
  const code = extractFirestoreErrorCode(err);
  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'internal' ||
    code === 'resource-exhausted'
  ) {
    return true;
  }
  const msg = normalizeSearchText(err instanceof Error ? err.message : String(err || ''));
  return (
    msg.includes('timeout') ||
    msg.includes('tempo limite') ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('unavailable') ||
    msg.includes('resource-exhausted') ||
    msg.includes('429')
  );
}

export function computeRetryBackoffMs(
  attempt: number,
  errorCode: string,
  jitterFn: () => number = Math.random
): number {
  const safeAttempt = Math.max(0, Math.min(9, Math.floor(attempt)));
  const normCode = String(errorCode || '').trim().toLowerCase();
  const isQuotaOrRateLimit = normCode === 'resource-exhausted' || normCode.includes('429');
  if (isQuotaOrRateLimit) {
    const schedule = [4000, 10000, 22000, 45000, 60000, 60000, 60000, 60000, 60000, 60000];
    const jitter = Math.round(Math.max(0, Math.min(1, jitterFn())) * 1500);
    return schedule[safeAttempt] + jitter;
  }
  const schedule = [1200, 2500, 5000, 10000, 15000, 25000, 35000, 45000, 60000, 60000];
  const jitter = Math.round(Math.max(0, Math.min(1, jitterFn())) * 800);
  return schedule[safeAttempt] + jitter;
}

function isNetworkOrOfflineError(err: unknown): boolean {
  const code = extractFirestoreErrorCode(err);
  if (code === 'unavailable' || code === 'deadline-exceeded') return true;
  const msg = normalizeSearchText(err instanceof Error ? err.message : String(err || ''));
  return (
    msg.includes('timeout') ||
    msg.includes('tempo limite') ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('unavailable')
  );
}

export function formatFirestoreErrorDetails(
  err: unknown,
  context: 'leitura' | 'gravação' | 'limpeza'
): {
  code: string;
  httpStatus: number;
  message: string;
  isOffline: boolean;
} {
  const code = extractFirestoreErrorCode(err) || 'unknown';
  const httpStatus = mapFirestoreErrorCodeToHttpStatus(code);
  const rawMessage = err instanceof Error ? err.message : String(err || 'Erro desconhecido.');
  const isOffline = isNetworkOrOfflineError(err);

  let cause = rawMessage;
  if (code === 'permission-denied') {
    cause =
      'Permissão negada pelo Firestore. Confirme se seu e-mail (Google ou E-mail/Senha) está ativo em Equipe Autorizada (/staff_invites ou /staff_profiles) com perfil Gestor ou Administrador e se as regras estão publicadas.';
  } else if (code === 'unauthenticated') {
    cause =
      'Sessão Firebase Auth expirada ou inválida. Faça login novamente com Google ou E-mail/Senha.';
  } else if (code === 'resource-exhausted') {
    cause =
      'Limite de cota diária ou taxa de gravação do Firestore atingido (HTTP 429). Os lotes já confirmados estão salvos e a fila pendente será retomada automaticamente quando a cota estiver disponível.';
  } else if (code === 'invalid-argument') {
    cause = `Payload rejeitado pelo Firestore (tamanho de documento/lote ou campo inválido): ${rawMessage}`;
  } else if (code === 'not-found') {
    cause = `Banco de dados Firestore não encontrado (${connectedFirebaseSummary.firestore_database_id || '(default)'}).`;
  } else if (code === 'deadline-exceeded' || /tempo limite|timeout/i.test(rawMessage)) {
    cause = `Tempo limite excedido na ${context} do Firestore. Verifique a conexão e tente retomar.`;
  } else if (code === 'unavailable' || isOffline) {
    cause = `Sem conexão com o Firestore no momento (${rawMessage}).`;
  }

  const badgeParts = [code !== 'unknown' ? code : null, httpStatus > 0 ? `HTTP ${httpStatus}` : null]
    .filter(Boolean)
    .join(' · ');

  return {
    code,
    httpStatus,
    message: badgeParts ? `[${badgeParts}] ${cause}` : cause,
    isOffline,
  };
}

class TimeoutError extends Error {
  code = 'deadline-exceeded';
  constructor(message: string) {
    super(message);
    this.name = 'TimeoutError';
  }
}

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new TimeoutError(`Tempo limite de ${Math.round(timeoutMs / 1000)}s excedido (${label}).`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Agrupa operações em batches pequenos e sequenciais respeitando TANTO o limite
 * de operações (maxOps) QUANTO o teto de bytes por requisição (maxBytes).
 */
export function planSequentialBatches(
  ops: PlannedFirestoreOp[],
  maxOps: number = MAX_BATCH_OPS,
  maxBytes: number = MAX_BATCH_BYTES
): PlannedFirestoreBatch[] {
  if (ops.length === 0) return [];
  const batches: PlannedFirestoreBatch[] = [];
  let currentOps: PlannedFirestoreOp[] = [];
  let currentBytes = 0;

  for (const op of ops) {
    const opBytes = Math.max(256, op.estimatedBytes);
    const wouldExceedOps = currentOps.length >= maxOps;
    const wouldExceedBytes = currentOps.length > 0 && currentBytes + opBytes > maxBytes;

    if (wouldExceedOps || wouldExceedBytes) {
      batches.push({
        batchIndex: batches.length,
        ops: currentOps,
        estimatedBytes: currentBytes,
        chunkIndexes: currentOps
          .map((item) => item.chunkIndex)
          .filter((idx): idx is number => typeof idx === 'number'),
      });
      currentOps = [];
      currentBytes = 0;
    }

    currentOps.push(op);
    currentBytes += opBytes;
  }

  if (currentOps.length > 0) {
    batches.push({
      batchIndex: batches.length,
      ops: currentOps,
      estimatedBytes: currentBytes,
      chunkIndexes: currentOps
        .map((item) => item.chunkIndex)
        .filter((idx): idx is number => typeof idx === 'number'),
    });
  }

  return batches;
}

async function commitSingleBatchWithRetry(
  batchPlan: PlannedFirestoreBatch,
  label: string,
  timeoutMs: number = BATCH_TIMEOUT_MS,
  maxRetries: number = MAX_BATCH_RETRIES,
  onRetry?: (info: {
    attempt: number;
    maxAttempts: number;
    backoffMs: number;
    error: unknown;
    code: string;
    httpStatus: number;
    message: string;
  }) => void
): Promise<void> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      if (batchPlan.ops.length === 1) {
        const single = batchPlan.ops[0];
        if (single.type === 'set' && single.data) {
          // Gravação individual direta com setDoc (sem merge): substitui o doc inteiro e limpa rows2..rows8 legados
          await withTimeout(
            setDoc(single.ref, single.data),
            timeoutMs,
            `${label} (tentativa ${attempt + 1})`
          );
        } else {
          await withTimeout(
            deleteDoc(single.ref),
            timeoutMs,
            `${label} (tentativa ${attempt + 1})`
          );
        }
      } else {
        const batch = writeBatch(firestore);
        for (const op of batchPlan.ops) {
          if (op.type === 'set' && op.data) {
            // Substituição integral do documento sem merge: limpa automaticamente campos legados (ex.: rows2..rows8)
            batch.set(op.ref, op.data);
          } else {
            batch.delete(op.ref);
          }
        }
        await withTimeout(batch.commit(), timeoutMs, `${label} (tentativa ${attempt + 1})`);
      }
      return;
    } catch (err) {
      lastErr = err;
      const details = formatFirestoreErrorDetails(err, 'gravação');
      const errCode = details.code;
      // Cota esgotada (429 / resource-exhausted): não insistir em loop de retry
      const effectiveMaxRetries = errCode === 'resource-exhausted' ? 0 : maxRetries;
      const canRetry = attempt < effectiveMaxRetries && isRetryableFirestoreError(err);
      if (!canRetry) break;
      const backoffMs = computeRetryBackoffMs(attempt, errCode);
      onRetry?.({
        attempt: attempt + 1,
        maxAttempts: effectiveMaxRetries + 1,
        backoffMs,
        error: err,
        code: errCode,
        httpStatus: details.httpStatus,
        message: details.message,
      });
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  throw lastErr;
}

/**
 * Divide qualquer lista de operações em envios sequenciais (preferindo setDoc/deleteDoc individual),
 * com pacing entre operações, timeout curto (15s), retry exponencial e feedback em tempo real.
 */
export async function commitFirestoreOpsInBatches(
  ops: Array<
    | { type: 'set'; ref: DocumentReference; data: Record<string, unknown>; chunkIndex?: number }
    | { type: 'delete'; ref: DocumentReference; chunkIndex?: number }
  >,
  onBatchProgress?: (doneBatches: number, totalBatches: number, confirmedBatch: PlannedFirestoreBatch) => void,
  options?: {
    maxOps?: number;
    maxBytes?: number;
    timeoutMs?: number;
    maxRetries?: number;
    pacingMs?: number;
    onBatchStart?: (batchNumber: number, totalBatches: number, batchPlan: PlannedFirestoreBatch) => void;
    onBatchRetry?: (
      batchNumber: number,
      totalBatches: number,
      batchPlan: PlannedFirestoreBatch,
      info: {
        attempt: number;
        maxAttempts: number;
        backoffMs: number;
        error: unknown;
        code: string;
        httpStatus: number;
        message: string;
      }
    ) => void;
  }
): Promise<{
  ok: true;
  batchesCommitted: number;
  totalBatches: number;
  confirmedChunkIndexes: number[];
} | {
  ok: false;
  error: unknown;
  failedBatchNumber: number;
  totalBatches: number;
  confirmedChunkIndexes: number[];
}> {
  if (ops.length === 0) {
    return { ok: true, batchesCommitted: 0, totalBatches: 0, confirmedChunkIndexes: [] };
  }

  const plannedOps: PlannedFirestoreOp[] = ops.map((op) => ({
    type: op.type,
    ref: op.ref,
    data: op.type === 'set' ? op.data : undefined,
    chunkIndex: op.chunkIndex,
    estimatedBytes: op.type === 'set' ? estimateJsonBytes(op.data) : 256,
  }));

  const batches = planSequentialBatches(
    plannedOps,
    options?.maxOps ?? MAX_BATCH_OPS,
    options?.maxBytes ?? MAX_BATCH_BYTES
  );
  const pacingMs = options?.pacingMs ?? INTER_BATCH_PACING_MS;
  const confirmedChunkIndexes: number[] = [];

  for (let i = 0; i < batches.length; i += 1) {
    if (i > 0 && pacingMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, pacingMs));
    }
    const batchPlan = batches[i];
    options?.onBatchStart?.(i + 1, batches.length, batchPlan);
    try {
      await commitSingleBatchWithRetry(
        batchPlan,
        `lote ${i + 1}/${batches.length}`,
        options?.timeoutMs ?? BATCH_TIMEOUT_MS,
        options?.maxRetries ?? MAX_BATCH_RETRIES,
        (retryInfo) => {
          options?.onBatchRetry?.(i + 1, batches.length, batchPlan, retryInfo);
        }
      );
      confirmedChunkIndexes.push(...batchPlan.chunkIndexes);
      onBatchProgress?.(i + 1, batches.length, batchPlan);
    } catch (err) {
      return {
        ok: false,
        error: err,
        failedBatchNumber: i + 1,
        totalBatches: batches.length,
        confirmedChunkIndexes,
      };
    }
  }

  return {
    ok: true,
    batchesCommitted: batches.length,
    totalBatches: batches.length,
    confirmedChunkIndexes,
  };
}

/**
 * Determina quais índices de chunk precisam ser reescritos dado um conjunto de índices de linha alterados.
 * Se changedIndexes for passado como [] e previousChunkCount > 0 (zero alterações), retorna [].
 * Se changedIndexes for undefined ou previousChunkCount === 0, retorna todos os chunks.
 */
export function computeDirtyChunkIndexes(
  totalRows: number,
  chunkSize: number,
  changedIndexes?: number[],
  previousChunkCount?: number
): number[] {
  const newChunkCount = Math.ceil(totalRows / chunkSize);
  if (newChunkCount === 0) return [];
  if (!changedIndexes || previousChunkCount === undefined || previousChunkCount === 0) {
    return Array.from({ length: newChunkCount }, (_, i) => i);
  }
  const dirty = new Set<number>();
  for (const rowIdx of changedIndexes) {
    const ci = Math.floor(rowIdx / chunkSize);
    if (ci >= 0 && ci < newChunkCount) {
      dirty.add(ci);
    }
  }
  if (newChunkCount > previousChunkCount) {
    for (let i = previousChunkCount; i < newChunkCount; i += 1) {
      dirty.add(i);
    }
  }
  return Array.from(dirty).sort((a, b) => a - b);
}

/**
 * Carrega os dados de importação de uma aba a partir do Firestore (fonte única da verdade),
 * sempre com timeout explícito para nunca travar em "Sincronizando..." infinito.
 */
export interface LoadSharedTabImportOptions {
  skipLocalCache?: boolean;
  onProgress?: (progress: SpreadsheetParseProgress) => void;
  timeoutMs?: number;
  windowMinDate?: string;
  windowMaxDate?: string;
  fullHistory?: boolean;
  unit?: UnitId;
}

export async function loadSharedTabImportState(
  tabKey: LocalImportTabKey,
  options?: LoadSharedTabImportOptions
): Promise<TabImportState> {
  const unit = normalizeUnitId(options?.unit);
  const docId = resolveImportDocId(tabKey, unit);
  if (!isFirebaseAuthConnected()) {
    return {
      ...createEmptyTabImportState(tabKey),
      cloudSyncStatus: 'not_authenticated',
      cloudSyncError:
        'Entre com Google ou E-mail/Senha autorizado para carregar os dados compartilhados no Firebase.',
    };
  }

  const readTimeout = options?.timeoutMs ?? READ_TIMEOUT_MS;
  const effectiveWindowMin = options?.fullHistory
    ? undefined
    : options?.windowMinDate || getRollingSixMonthWindowSaoPaulo().minDate;
  const effectiveWindowMax = options?.fullHistory
    ? undefined
    : options?.windowMaxDate || undefined;

  let lastKnownMetaStats: TabImportState['cloudMetaStats'] = null;
  try {
    const metaRef = doc(firestore, 'internal_imports', docId);
    const metaSnap = await withTimeout(
      getDoc(metaRef),
      readTimeout,
      `leitura de metadados (${docId})`
    );

    if (!metaSnap.exists()) {
      return {
        ...createEmptyTabImportState(tabKey),
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
        cloudMetaStats: null,
        isStaleCache: false,
        staleCacheReason: null,
        lastSuccessfulSyncAt: new Date().toISOString(),
      };
    }

    const metaData = metaSnap.data();
    const totalRows = Number(metaData.totalRows || 0);
    const chunkCount = Number(metaData.chunkCount || 0);
    const remoteUpdatedIso = toIsoTimestamp(metaData.updatedAt, '') || '';
    const lastImportedIso = toIsoTimestamp(metaData.lastImportedAt, null);
    const remoteChunkHashes = Array.isArray(metaData.chunkHashes)
      ? metaData.chunkHashes.map((h: unknown) => String(h))
      : undefined;
    const remoteChunkDateBounds = sanitizeChunkDateBounds(metaData.chunkDateBounds);
    const lastReport =
      metaData.lastReport && typeof metaData.lastReport === 'object'
        ? (metaData.lastReport as ImportReportStats)
        : null;
    const rawBaseline =
      'baselineCoveredThrough' in metaData
        ? (metaData.baselineCoveredThrough as string | null | undefined)
        : undefined;
    const effectiveBaseline = resolveEffectiveBaselineDate(rawBaseline);
    const persistedBaseline = effectiveBaseline ?? '';
    const remoteCoveredRanges = sanitizeCoveredRangesList(metaData.coveredRanges);
    const remoteImportHistory = sanitizeImportHistoryList(metaData.importHistory);
    const syncIsoNow = new Date().toISOString();

    lastKnownMetaStats = {
      totalRows,
      distinctOsCount: Number(metaData.distinctOsCount || 0),
      totalServico: Number(metaData.totalServico || 0),
      totalMercadoria: Number(metaData.totalMercadoria || 0),
      valorTotal: Number(metaData.valorTotal || 0),
      fileName: typeof metaData.fileName === 'string' ? metaData.fileName : null,
      updatedAt: remoteUpdatedIso || null,
      lastImportedAt: lastImportedIso,
      importedByName:
        typeof metaData.importedByName === 'string' ? metaData.importedByName : null,
    };

    if (totalRows === 0) {
      await clearTabImportState(tabKey, unit).catch(() => {});
      return {
        ...createEmptyTabImportState(tabKey),
        lastImportedAt: null,
        updatedAt: remoteUpdatedIso || null,
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
        lastReport,
        baselineCoveredThrough: persistedBaseline,
        coveredRanges: remoteCoveredRanges,
        importHistory: remoteImportHistory,
        isStaleCache: false,
        staleCacheReason: null,
        lastSuccessfulSyncAt: syncIsoNow,
      };
    }

    // Usa IndexedDB como acelerador se metadados coincidirem E o cache cobrir o período pedido
    if (!options?.skipLocalCache) {
      const local = await loadTabImportState(tabKey, unit);
      const updatedMatch = Boolean(remoteUpdatedIso && local.updatedAt === remoteUpdatedIso);
      const hashesMatch = Boolean(
        remoteChunkHashes &&
          remoteChunkHashes.length > 0 &&
          local.chunkHashes &&
          local.chunkHashes.length === remoteChunkHashes.length &&
          local.chunkHashes.every((h, idx) => h === remoteChunkHashes[idx])
      );
      const localCoversWindow = options?.fullHistory
        ? !local.loadedWindowOnly && local.rows.length === totalRows
        : !local.loadedWindowOnly
          ? local.rows.length === totalRows
          : Boolean(
              effectiveWindowMin &&
                local.loadedWindowMinDate &&
                local.loadedWindowMinDate <= effectiveWindowMin &&
                !effectiveWindowMax
            );
      if (
        local.rows.length > 0 &&
        localCoversWindow &&
        local.cloudSyncStatus === 'synced' &&
        (updatedMatch || hashesMatch)
      ) {
        return {
          ...local,
          lastImportedAt: lastImportedIso ?? local.lastImportedAt,
          importedByUid:
            typeof metaData.importedByUid === 'string'
              ? metaData.importedByUid
              : local.importedByUid,
          importedByName:
            typeof metaData.importedByName === 'string'
              ? metaData.importedByName
              : local.importedByName,
          importedByEmail:
            typeof metaData.importedByEmail === 'string'
              ? metaData.importedByEmail
              : local.importedByEmail,
          lastFileName:
            typeof metaData.fileName === 'string' ? metaData.fileName : local.lastFileName,
          lastReport: lastReport ?? local.lastReport,
          chunkHashes: remoteChunkHashes ?? local.chunkHashes,
          chunkDateBounds: remoteChunkDateBounds ?? local.chunkDateBounds,
          baselineCoveredThrough: persistedBaseline,
          coveredRanges: remoteCoveredRanges,
          importHistory: remoteImportHistory,
          cloudMetaStats: lastKnownMetaStats,
          cloudSyncStatus: 'synced',
          cloudSyncError: null,
          isStaleCache: false,
          staleCacheReason: null,
          lastSuccessfulSyncAt: local.lastSuccessfulSyncAt || remoteUpdatedIso || syncIsoNow,
        };
      }
    }

    const canSelectChunksByWindow = Boolean(
      !options?.fullHistory &&
        effectiveWindowMin &&
        remoteChunkDateBounds &&
        chunkCount > 0 &&
        remoteChunkDateBounds.length === chunkCount
    );

    const targetChunkIndexes = canSelectChunksByWindow
      ? remoteChunkDateBounds!
          .map((bounds, idx) =>
            doesChunkOverlapDateRange(bounds, effectiveWindowMin!, effectiveWindowMax)
              ? idx
              : -1
          )
          .filter((idx) => idx >= 0)
      : [];

    const usePartialWindowDownload =
      canSelectChunksByWindow && targetChunkIndexes.length < chunkCount;

    options?.onProgress?.({
      phase: 'reading',
      percent: 15,
      processed: 0,
      total: totalRows,
      message: usePartialWindowDownload
        ? `Baixando ${targetChunkIndexes.length} lote(s) recente(s) da nuvem...`
        : `Baixando ${totalRows.toLocaleString('pt-BR')} registros da nuvem...`,
    });

    const columns = getColumnsForTab(tabKey);
    const remoteRows: ImportedSpreadsheetRow[] = [];

    if (usePartialWindowDownload) {
      if (targetChunkIndexes.length > 0) {
        const chunkSnaps = await withTimeout(
          Promise.all(
            targetChunkIndexes.map((idx) =>
              getDoc(doc(firestore, 'internal_imports', docId, 'chunks', getChunkDocId(idx)))
            )
          ),
          Math.max(readTimeout, 45_000),
          `download parcial dos lotes (${docId})`
        );
        for (const chunkDoc of chunkSnaps) {
          if (!chunkDoc.exists()) continue;
          const cdata = chunkDoc.data() as Record<string, unknown>;
          const hydratedChunk = hydrateChunkFromFirestore(
            cdata,
            tabKey,
            columns,
            remoteRows.length
          );
          for (const item of hydratedChunk) {
            remoteRows.push(item);
          }
        }
      }
    } else {
      const chunksQuery = query(
        collection(firestore, 'internal_imports', docId, 'chunks'),
        orderBy('chunkIndex', 'asc')
      );
      const chunksSnap = await withTimeout(
        getDocs(chunksQuery),
        Math.max(readTimeout, 45_000),
        `download dos lotes (${docId})`
      );

      chunksSnap.forEach((chunkDoc) => {
        const cdata = chunkDoc.data() as Record<string, unknown>;
        const hydratedChunk = hydrateChunkFromFirestore(cdata, tabKey, columns, remoteRows.length);
        for (const item of hydratedChunk) {
          remoteRows.push(item);
        }
      });
    }

    const remoteState: TabImportState = {
      tabKey,
      rows: remoteRows,
      lastImportedAt: lastImportedIso,
      lastFileName: typeof metaData.fileName === 'string' ? metaData.fileName : null,
      updatedAt: remoteUpdatedIso || syncIsoNow,
      importedByUid: typeof metaData.importedByUid === 'string' ? metaData.importedByUid : null,
      importedByName: typeof metaData.importedByName === 'string' ? metaData.importedByName : null,
      importedByEmail:
        typeof metaData.importedByEmail === 'string' ? metaData.importedByEmail : null,
      cloudSyncStatus: 'synced',
      cloudSyncError: null,
      lastReport,
      chunkHashes: remoteChunkHashes,
      chunkDateBounds: remoteChunkDateBounds,
      baselineCoveredThrough: persistedBaseline,
      coveredRanges: remoteCoveredRanges,
      importHistory: remoteImportHistory,
      cloudMetaStats: lastKnownMetaStats,
      isStaleCache: false,
      staleCacheReason: null,
      lastSuccessfulSyncAt: syncIsoNow,
      loadedWindowOnly: usePartialWindowDownload,
      loadedWindowMinDate: usePartialWindowDownload ? effectiveWindowMin || null : null,
    };

    // Atualiza cache local apenas como espelho validado da nuvem (não substitui base completa sem necessidade se só pediu subjanela menor para consulta aprovada)
    if (!effectiveWindowMax) {
      void saveTabImportState(tabKey, remoteState, unit).catch(() => {});
    }

    options?.onProgress?.({
      phase: 'done',
      percent: 100,
      processed: remoteRows.length,
      total: remoteRows.length,
      message: 'Dados sincronizados do Firebase.',
    });

    return remoteState;
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'leitura');
    console.error('[sharedSpreadsheetStore] Erro ao ler Firestore:', {
      tabKey,
      unit,
      docId,
      ...getActiveFirestoreTargetInfo(),
      code: details.code,
      httpStatus: details.httpStatus,
      message: details.message,
    });

    // NUNCA limpa a tela em erro de cota (429) ou rede: preserva a última cópia válida do cache local
    const cached = await loadTabImportState(tabKey, unit).catch(() => createEmptyTabImportState(tabKey));
    if (cached.rows && cached.rows.length > 0) {
      return {
        ...cached,
        cloudMetaStats: lastKnownMetaStats || cached.cloudMetaStats || null,
        cloudSyncStatus:
          details.isOffline || details.code === 'resource-exhausted' ? 'pending' : 'error',
        cloudSyncError: details.message,
        isStaleCache: true,
        staleCacheReason: details.message,
        lastSuccessfulSyncAt:
          cached.lastSuccessfulSyncAt || cached.updatedAt || cached.lastImportedAt || null,
      };
    }

    return {
      ...createEmptyTabImportState(tabKey),
      lastFileName: lastKnownMetaStats?.fileName || null,
      lastImportedAt: lastKnownMetaStats?.lastImportedAt || null,
      updatedAt: lastKnownMetaStats?.updatedAt || null,
      importedByName: lastKnownMetaStats?.importedByName || null,
      cloudMetaStats: lastKnownMetaStats,
      cloudSyncStatus:
        details.isOffline || details.code === 'resource-exhausted' ? 'pending' : 'error',
      cloudSyncError: details.message,
      isStaleCache: Boolean(lastKnownMetaStats && lastKnownMetaStats.totalRows > 0),
      staleCacheReason: details.message,
    };
  }
}

/**
 * Grava a importação DIRETAMENTE no Firestore compartilhado em lotes pequenos e sequenciais.
 * - Suporta gravação incremental leve (só chunks afetados)
 * - Compacta linhas para reduzir ~60% do tamanho de cada documento
 * - Suporta retomada segura via `alreadyConfirmedChunkIndexes` sem regravar lotes confirmados
 * - Nunca exibe sucesso antes da confirmação de TODOS os lotes + metadados
 */
export async function saveSharedTabImportState(
  tabKey: LocalImportTabKey,
  state: TabImportState,
  user?: SharedImportUserContext | null,
  fileName?: string | null,
  options?: {
    changedIndexes?: number[];
    previousChunkCount?: number;
    alreadyConfirmedChunkIndexes?: number[];
    alreadyConfirmedChunkHashes?: string[];
    lastReport?: ImportReportStats | null;
    forceRewriteAllChunks?: boolean;
    attemptCount?: number;
    skippedGroupHeaders?: number;
    coverageMeta?: ImportCoverageMetaInput;
    unit?: UnitId;
    onProgress?: (progress: SpreadsheetParseProgress) => void;
    onChunkBatchConfirmed?: (confirmedChunkIndexes: number[]) => void;
  }
): Promise<SaveSharedImportResult> {
  const unit = normalizeUnitId(options?.unit);
  const docId = resolveImportDocId(tabKey, unit);
  if (!isFirebaseAuthConnected()) {
    return {
      ok: false,
      cloudSync: 'not_authenticated',
      blockedReason: 'auth_required',
      error:
        'Importação bloqueada: sua sessão não está conectada ao Firebase Auth (Google ou E-mail/Senha). Entre com sua conta autorizada para salvar na nuvem compartilhada.',
    };
  }

  if (user?.role && !canUserManageImport(user.role)) {
    return {
      ok: false,
      cloudSync: 'forbidden',
      blockedReason: 'forbidden',
      error:
        'Permissão negada: apenas Gestores e Administradores podem importar ou alterar planilhas compartilhadas.',
    };
  }

  if (
    user?.role &&
    resolveEffectiveUnit({
      role: user.role,
      userUnits: (user as { unidades?: UnitId[] | null }).unidades,
      userUnit: (user as { unidade?: UnitId | null }).unidade,
      requestedUnit: unit,
    }) !== unit
  ) {
    return {
      ok: false,
      cloudSync: 'forbidden',
      blockedReason: 'forbidden',
      error: 'Permissão negada: você só pode importar dados para uma unidade autorizada.',
    };
  }

  const actor = resolveActorContext(user);
  if (!actor.uid) {
    return {
      ok: false,
      cloudSync: 'not_authenticated',
      blockedReason: 'auth_required',
      error: 'Sessão Firebase Auth inválida. Faça login novamente com Google ou E-mail/Senha.',
    };
  }

  const resolvedFileName = (fileName || state.lastFileName || 'planilha.xlsx').trim().slice(0, 255);
  const summary = computeImportedSummary(state.rows, state.rows.length, tabKey);
  const statusCounts = computeStatusCounts(state.rows, tabKey);
  const columns = getColumnsForTab(tabKey);
  const lastReport = options?.lastReport ?? state.lastReport ?? null;
  const confirmedSet = new Set<number>(options?.alreadyConfirmedChunkIndexes || []);
  const targetInfo = getActiveFirestoreTargetInfo();
  const attemptCount = Math.max(1, options?.attemptCount ?? 1);

  let queueDraft: PendingUploadQueueEntry = {
    tabKey,
    unit,
    fileName: resolvedFileName,
    candidateState: state,
    changedIndexes: options?.changedIndexes || [],
    confirmedChunkIndexes: Array.from(confirmedSet),
    chunksTotal: 0,
    chunkHashes: [],
    lastReport,
    skippedGroupHeaders: options?.skippedGroupHeaders,
    attemptCount,
    nextRetryAt: null,
    lastError: null,
    lastErrorCode: null,
    lastHttpStatus: 0,
    updatedAt: new Date().toISOString(),
    coverageMeta: options?.coverageMeta,
  };

  try {
    const metaRef = doc(firestore, 'internal_imports', docId);

    let prevChunkCount = options?.previousChunkCount;
    let prevTotalRows = 0;
    let prevChunkRowCounts: number[] | null = null;
    let prevChunkHashes: string[] | null = null;
    let prevBaseline: string | null | undefined = state.baselineCoveredThrough;
    let prevCoveredRanges: ImportCoverageRange[] = sanitizeCoveredRangesList(state.coveredRanges);
    let prevImportHistory: ImportHistoryEntry[] = sanitizeImportHistoryList(state.importHistory);
    if (prevChunkCount === undefined) {
      try {
        const prevMetaSnap = await withTimeout(
          getDoc(metaRef),
          READ_TIMEOUT_MS,
          `verificação de metadados (${docId})`
        );
        if (prevMetaSnap.exists()) {
          const prevData = prevMetaSnap.data();
          prevChunkCount = Number(prevData.chunkCount || 0);
          prevTotalRows = Number(prevData.totalRows || 0);
          if (Array.isArray(prevData.chunkRowCounts)) {
            prevChunkRowCounts = prevData.chunkRowCounts.map((n: unknown) => Number(n || 0));
          }
          if (Array.isArray(prevData.chunkHashes)) {
            prevChunkHashes = prevData.chunkHashes.map((h: unknown) => String(h));
          }
          prevBaseline =
            'baselineCoveredThrough' in prevData
              ? (prevData.baselineCoveredThrough as string | null | undefined)
              : undefined;
          prevCoveredRanges = sanitizeCoveredRangesList(prevData.coveredRanges);
          prevImportHistory = sanitizeImportHistoryList(prevData.importHistory);
        } else {
          prevChunkCount = 0;
        }
      } catch (err) {
        const details = formatFirestoreErrorDetails(err, 'leitura');
        if (details.code === 'permission-denied' || details.code === 'unauthenticated') {
          throw err;
        }
        prevChunkCount = 0;
      }
    }

    // Proteção absoluta do histórico desde 2023: nunca permite que uma visão parcial de 6 meses sobrescreva a base completa
    if (state.loadedWindowOnly && prevTotalRows > state.rows.length) {
      return {
        ok: false,
        cloudSync: 'error',
        error:
          'Proteção de histórico: esta tela está com apenas a janela de 6 meses carregada. Recarregue o histórico completo antes de importar para nunca apagar registros anteriores (desde 2023).',
      };
    }

    const effectiveBaseline = resolveEffectiveBaselineDate(prevBaseline) ?? DEFAULT_BASELINE_COVERED_THROUGH;
    const nextBaseline =
      prevBaseline === '' || prevBaseline === null ? '' : effectiveBaseline;

    const cleanCoverageRange = options?.coverageMeta
      ? sanitizeCoverageRange({
          start: options.coverageMeta.periodStart,
          end: options.coverageMeta.periodEnd,
        })
      : null;

    const nextCoveredRanges = cleanCoverageRange
      ? mergeCoverageRanges([...prevCoveredRanges, cleanCoverageRange])
      : prevCoveredRanges;

    const importIsoNow = new Date().toISOString();
    const newHistoryEntry: ImportHistoryEntry | null =
      cleanCoverageRange && options?.coverageMeta
        ? {
            id: `${tabKey}-${Date.now().toString(36)}`,
            tabKey,
            periodStart: cleanCoverageRange.start,
            periodEnd: cleanCoverageRange.end,
            importedAt: importIsoNow,
            fileName: resolvedFileName,
            rowCount: Math.max(0, Math.round(options.coverageMeta.fileRowCount)),
            distinctOsCount: Math.max(0, Math.round(options.coverageMeta.fileDistinctOsCount)),
            totalRowsAfterMerge: state.rows.length,
            importedByName: actor.name,
            ...(actor.email ? { importedByEmail: actor.email } : {}),
            dateBasis: getImportCoverageDateBasis(tabKey),
          }
        : null;

    const nextImportHistory = newHistoryEntry
      ? [newHistoryEntry, ...prevImportHistory].slice(0, MAX_IMPORT_HISTORY_ENTRIES)
      : prevImportHistory;

    const packed = packRowsIntoCompactChunks(state.rows, columns, {
      existingChunkRowCounts: prevChunkCount > 0 ? prevChunkRowCounts : null,
      changedIndexes:
        prevChunkCount > 0 && prevChunkRowCounts && prevChunkRowCounts.length > 0
          ? options?.changedIndexes
          : undefined,
    });

    const newChunkCount = packed.chunks.length;

    // Ao retomar fila após reempacotamento ou atualização de layout, valida confirmações contra os hashes atuais
    let resumeHashes = options?.alreadyConfirmedChunkHashes;
    if (confirmedSet.size > 0 && (!resumeHashes || resumeHashes.length === 0)) {
      const queued = await loadPendingUploadQueue(tabKey, unit).catch(() => null);
      if (queued && Array.isArray(queued.chunkHashes) && queued.chunkHashes.length > 0) {
        resumeHashes = queued.chunkHashes;
      }
    }
    for (const idx of Array.from(confirmedSet)) {
      const chunk = packed.chunks[idx];
      if (!chunk) {
        confirmedSet.delete(idx);
        continue;
      }
      if (resumeHashes && resumeHashes.length > 0 && resumeHashes[idx] !== chunk.contentHash) {
        confirmedSet.delete(idx);
      }
    }

    const chunkDateBounds: ChunkDateBounds[] = packed.chunks.map((c) =>
      computeChunkDateBounds(state.rows.slice(c.startRowIndex, c.endRowIndex), tabKey)
    );
    const rawDirtyChunkIndexes = packed.dirtyChunkIndexes;
    const hashFilteredDirtyIndexes = filterDirtyChunksByHash(
      packed.chunks,
      rawDirtyChunkIndexes,
      prevChunkHashes,
      options?.forceRewriteAllChunks
    );
    const pendingChunkIndexes = hashFilteredDirtyIndexes.filter((idx) => !confirmedSet.has(idx));
    const hasTrailingOrphansToDelete = Boolean(prevChunkCount && prevChunkCount > newChunkCount);

    // Atalho por hash/incremento: se nenhum chunk mudou E não há novo período de cobertura para registrar
    if (
      prevChunkCount > 0 &&
      prevTotalRows === state.rows.length &&
      !hasTrailingOrphansToDelete &&
      hashFilteredDirtyIndexes.length === 0 &&
      !cleanCoverageRange
    ) {
      await clearPendingUploadQueue(tabKey, unit).catch(() => {});
      options?.onProgress?.({
        phase: 'done',
        percent: 100,
        processed: state.rows.length,
        total: state.rows.length,
        message: 'Nenhuma alteração nova — base na nuvem já está atualizada (0 gravações extras).',
      });
      return {
        ok: true,
        cloudSync: 'synced',
        updatedAt: state.updatedAt || new Date().toISOString(),
        lastImportedAt: state.lastImportedAt || new Date().toISOString(),
        chunksWritten: 0,
        chunksTotal: 0,
        confirmedChunkIndexes: Array.from(confirmedSet),
        skippedNoChanges: true,
        baselineCoveredThrough: nextBaseline,
        coveredRanges: nextCoveredRanges,
        importHistory: nextImportHistory,
      };
    }

    const totalChunksToSend = hashFilteredDirtyIndexes.length;
    queueDraft = {
      ...queueDraft,
      chunksTotal: totalChunksToSend,
      chunkHashes: packed.chunkHashes,
      confirmedChunkIndexes: Array.from(confirmedSet),
    };
    await savePendingUploadQueue(queueDraft, unit).catch(() => {});

    const ops: Array<
      | { type: 'set'; ref: DocumentReference; data: Record<string, unknown>; chunkIndex: number }
      | { type: 'delete'; ref: DocumentReference; chunkIndex?: number }
    > = [];

    // 1. Prepara somente chunks com hash diferente (e ainda não confirmados)
    for (const chunkIdx of pendingChunkIndexes) {
      const packedChunk = packed.chunks[chunkIdx];
      if (!packedChunk) continue;
      const payload: Record<string, unknown> = {
        tabKey,
        unit,
        v: packedChunk.v,
        chunkIndex: packedChunk.chunkIndex,
        cols: packedChunk.cols,
        rows: packedChunk.rows,
        rowCount: packedChunk.rowCount,
        contentHash: packedChunk.contentHash,
        updatedAt: serverTimestamp(),
      };
      if (packedChunk.estimatedBytes > MAX_DOC_SAFE_BYTES) {
        const err = new Error(
          `Lote ${getChunkDocId(chunkIdx)} excede o limite seguro (${Math.round(packedChunk.estimatedBytes / 1024)} KB > ${Math.round(MAX_DOC_SAFE_BYTES / 1024)} KB). Reduza textos muito longos nesse trecho.`
        ) as Error & { code?: string };
        err.code = 'invalid-argument';
        throw err;
      }

      const chunkRef = doc(
        firestore,
        'internal_imports',
        docId,
        'chunks',
        getChunkDocId(chunkIdx)
      );
      ops.push({
        type: 'set',
        ref: chunkRef,
        data: payload,
        chunkIndex: chunkIdx,
      });
    }

    // 2. Remove chunks excedentes (inclusive sobras de layouts antigos com mais chunks)
    if (prevChunkCount && prevChunkCount > newChunkCount) {
      for (let i = newChunkCount; i < prevChunkCount; i += 1) {
        const orphanRef = doc(
          firestore,
          'internal_imports',
          docId,
          'chunks',
          getChunkDocId(i)
        );
        ops.push({ type: 'delete', ref: orphanRef });
      }
    }

    const alreadyDoneChunks = confirmedSet.size;
    const plannedBatchesPreview = planSequentialBatches(
      ops.map((op) => ({
        type: op.type,
        ref: op.ref,
        data: op.type === 'set' ? op.data : undefined,
        chunkIndex: op.chunkIndex,
        estimatedBytes: op.type === 'set' ? estimateJsonBytes(op.data) : 256,
      })),
      MAX_BATCH_OPS,
      MAX_BATCH_BYTES
    );

    const totalBatches = Math.max(1, plannedBatchesPreview.length);
    console.info('[sharedSpreadsheetStore] Iniciando envio sequencial v2 ao Firestore', {
      ...targetInfo,
      tabKey,
      totalRows: state.rows.length,
      totalChunks: newChunkCount,
      maxChunkRows: MAX_CHUNK_ROWS,
      maxChunkBytes: MAX_CHUNK_BYTES,
      dirtyChunks: pendingChunkIndexes.length,
      skippedByHash: rawDirtyChunkIndexes.length - hashFilteredDirtyIndexes.length,
      alreadyConfirmed: alreadyDoneChunks,
      totalBatches: plannedBatchesPreview.length,
    });

    const initialPct =
      totalChunksToSend > 0
        ? Math.max(2, Math.min(90, Math.round((alreadyDoneChunks / totalChunksToSend) * 90)))
        : 50;

    options?.onProgress?.({
      phase: 'uploading',
      percent: initialPct,
      processed: alreadyDoneChunks,
      total: totalChunksToSend > 0 ? totalChunksToSend : totalBatches,
      confirmedChunks: alreadyDoneChunks,
      totalChunks: totalChunksToSend,
      currentChunkNumber: alreadyDoneChunks + (pendingChunkIndexes.length > 0 ? 1 : 0),
      lastError: null,
      lastErrorCode: null,
      lastHttpStatus: 0,
      message:
        alreadyDoneChunks > 0
          ? `Retomando envio: ${alreadyDoneChunks}/${totalChunksToSend} já confirmados, enviando ${pendingChunkIndexes.length} pendente(s)...`
          : `Enviando ${pendingChunkIndexes.length} chunk(s) individuais (${alreadyDoneChunks}/${totalChunksToSend})...`,
    });

    let writtenChunksCount = alreadyDoneChunks;
    const totalExpectedOps = alreadyDoneChunks + Math.max(1, plannedBatchesPreview.length);
    const batchResult = await commitFirestoreOpsInBatches(
      ops,
      (doneB, totalB, confirmedBatch) => {
        for (const ci of confirmedBatch.chunkIndexes) {
          if (ci >= 0 && ci < newChunkCount) {
            confirmedSet.add(ci);
          }
        }
        writtenChunksCount = confirmedSet.size;
        const confirmedList = Array.from(confirmedSet).sort((a, b) => a - b);
        queueDraft = {
          ...queueDraft,
          confirmedChunkIndexes: confirmedList,
          lastError: null,
          lastErrorCode: null,
          lastHttpStatus: 0,
        };
        void savePendingUploadQueue(queueDraft, unit).catch(() => {});
        options?.onChunkBatchConfirmed?.(confirmedList);
        const totalWork = alreadyDoneChunks + Math.max(1, totalB);
        const doneWork = alreadyDoneChunks + doneB;
        const pct = Math.min(94, Math.max(3, Math.round((doneWork / totalWork) * 94)));
        const shownConfirmed =
          totalChunksToSend > 0 ? Math.min(writtenChunksCount, totalChunksToSend) : doneB;
        const shownTotal = totalChunksToSend > 0 ? totalChunksToSend : totalB;
        options?.onProgress?.({
          phase: 'uploading',
          percent: pct,
          processed: shownConfirmed,
          total: shownTotal,
          confirmedChunks: shownConfirmed,
          totalChunks: totalChunksToSend,
          currentChunkNumber: shownConfirmed,
          lastError: null,
          lastErrorCode: null,
          lastHttpStatus: 0,
          message:
            totalChunksToSend > 0
              ? `Chunk ${shownConfirmed}/${totalChunksToSend} confirmado no Firebase`
              : `Limpando excedente ${doneB}/${totalB}...`,
        });
      },
      {
        maxOps: MAX_BATCH_OPS,
        maxBytes: MAX_BATCH_BYTES,
        timeoutMs: BATCH_TIMEOUT_MS,
        maxRetries: MAX_BATCH_RETRIES,
        pacingMs: INTER_BATCH_PACING_MS,
        onBatchStart: (batchNumber, totalB) => {
          const currentConfirmed = confirmedSet.size;
          const totalWork = alreadyDoneChunks + Math.max(1, totalB);
          const doneWork = alreadyDoneChunks + Math.max(0, batchNumber - 1);
          const pct = Math.max(2, Math.min(93, Math.round((doneWork / totalWork) * 94)));
          const activeChunkNumber =
            totalChunksToSend > 0
              ? Math.min(totalChunksToSend, currentConfirmed + 1)
              : batchNumber;
          options?.onProgress?.({
            phase: 'uploading',
            percent: pct,
            processed: currentConfirmed,
            total: totalChunksToSend > 0 ? totalChunksToSend : totalB,
            confirmedChunks: currentConfirmed,
            totalChunks: totalChunksToSend,
            currentChunkNumber: activeChunkNumber,
            message:
              totalChunksToSend > 0
                ? `Enviando chunk ${activeChunkNumber}/${totalChunksToSend} (${currentConfirmed}/${totalChunksToSend} confirmados)...`
                : `Removendo excedente ${batchNumber}/${totalB}...`,
          });
        },
        onBatchRetry: (batchNumber, totalB, _batchPlan, retryInfo) => {
          const currentConfirmed = confirmedSet.size;
          const totalWork = totalExpectedOps;
          const doneWork = alreadyDoneChunks + Math.max(0, batchNumber - 1);
          const pct = Math.max(2, Math.min(93, Math.round((doneWork / totalWork) * 94)));
          const activeChunkNumber =
            totalChunksToSend > 0
              ? Math.min(totalChunksToSend, currentConfirmed + 1)
              : batchNumber;
          const retrySec = (retryInfo.backoffMs / 1000).toFixed(1).replace('.', ',');
          queueDraft = {
            ...queueDraft,
            confirmedChunkIndexes: Array.from(confirmedSet).sort((a, b) => a - b),
            lastError: retryInfo.message,
            lastErrorCode: retryInfo.code,
            lastHttpStatus: retryInfo.httpStatus,
            updatedAt: new Date().toISOString(),
          };
          void savePendingUploadQueue(queueDraft, unit).catch(() => {});
          options?.onProgress?.({
            phase: 'uploading',
            percent: pct,
            processed: currentConfirmed,
            total: totalChunksToSend > 0 ? totalChunksToSend : totalB,
            confirmedChunks: currentConfirmed,
            totalChunks: totalChunksToSend,
            currentChunkNumber: activeChunkNumber,
            retryAttempt: retryInfo.attempt,
            maxRetryAttempts: retryInfo.maxAttempts,
            lastError: retryInfo.message,
            lastErrorCode: retryInfo.code,
            lastHttpStatus: retryInfo.httpStatus,
            message:
              totalChunksToSend > 0
                ? `Chunk ${activeChunkNumber}/${totalChunksToSend} falhou (${retryInfo.code || 'erro'}${retryInfo.httpStatus ? ` HTTP ${retryInfo.httpStatus}` : ''}) — tentativa ${retryInfo.attempt}/${retryInfo.maxAttempts}, nova tentativa em ${retrySec}s...`
                : `Excedente ${batchNumber}/${totalB} falhou — tentativa ${retryInfo.attempt}/${retryInfo.maxAttempts}...`,
          });
        },
      }
    );

    if (!batchResult.ok) {
      for (const ci of batchResult.confirmedChunkIndexes) {
        confirmedSet.add(ci);
      }
      const details = formatFirestoreErrorDetails(batchResult.error, 'gravação');
      const isQuota = details.code === 'resource-exhausted';
      const backoffMs = isQuota
        ? QUOTA_COOLDOWN_MS
        : computeRetryBackoffMs(attemptCount - 1, details.code);
      const nextRetryIso =
        isQuota || isRetryableFirestoreError(batchResult.error)
          ? new Date(Date.now() + backoffMs).toISOString()
          : null;
      const errorMsg = `Falha no lote ${batchResult.failedBatchNumber}/${batchResult.totalBatches} (${confirmedSet.size}/${totalChunksToSend} chunks confirmados). ${details.message}`;

      await savePendingUploadQueue({
        ...queueDraft,
        confirmedChunkIndexes: Array.from(confirmedSet),
        nextRetryAt: nextRetryIso,
        lastError: errorMsg,
        lastErrorCode: details.code,
        lastHttpStatus: details.httpStatus,
      }, unit).catch(() => {});

      console.error('[sharedSpreadsheetStore] Falha no envio sequencial:', {
        ...targetInfo,
        tabKey,
        failedBatchNumber: batchResult.failedBatchNumber,
        totalBatches: batchResult.totalBatches,
        confirmedChunks: confirmedSet.size,
        totalChunks: totalChunksToSend,
        code: details.code,
        httpStatus: details.httpStatus,
        message: details.message,
      });
      return {
        ok: false,
        cloudSync: details.isOffline || details.code === 'resource-exhausted' ? 'pending' : 'error',
        errorCode: details.code,
        httpStatus: details.httpStatus,
        error: errorMsg,
        chunksWritten: confirmedSet.size,
        chunksTotal: totalChunksToSend,
        confirmedChunkIndexes: Array.from(confirmedSet),
        chunkHashes: packed.chunkHashes,
        failedBatchNumber: batchResult.failedBatchNumber,
        totalBatches: batchResult.totalBatches,
      };
    }

    // 3. Por último, comita metadados SOMENTE depois de TODOS os chunks confirmados
    options?.onProgress?.({
      phase: 'uploading',
      percent: 96,
      processed: totalChunksToSend,
      total: totalChunksToSend,
      confirmedChunks: confirmedSet.size,
      totalChunks: totalChunksToSend,
      lastError: null,
      lastErrorCode: null,
      lastHttpStatus: 0,
      message: 'Confirmando metadados e totais na nuvem...',
    });

    const metaPayload: Record<string, unknown> = {
      tabKey,
      unit,
      importedByUid: actor.uid,
      importedByName: actor.name,
      ...(actor.email ? { importedByEmail: actor.email } : {}),
      fileName: resolvedFileName,
      totalRows: state.rows.length,
      distinctOsCount: summary.distinctOsCount,
      totalServico: summary.totalServico,
      totalMercadoria: summary.totalMercadoria,
      valorTotal: summary.valorTotal,
      chunkCount: newChunkCount,
      chunkRowCounts: packed.chunkRowCounts,
      chunkHashes: packed.chunkHashes,
      chunkDateBounds,
      statusCounts,
      baselineCoveredThrough: nextBaseline,
      coveredRanges: nextCoveredRanges,
      importHistory: nextImportHistory,
      ...(lastReport ? { lastReport } : {}),
      lastImportedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await withTimeout(setDoc(metaRef, metaPayload), BATCH_TIMEOUT_MS, `metadados (${tabKey})`);

    // Lê de volta o documento de metadados do servidor para confirmar gravação real antes de exibir selo verde
    let confirmedUpdatedAt = new Date().toISOString();
    let confirmedLastImportedAt = confirmedUpdatedAt;
    let confirmedSnap;
    try {
      confirmedSnap = await withTimeout(
        getDoc(metaRef),
        READ_TIMEOUT_MS,
        `confirmação de metadados (${tabKey})`
      );
    } catch (confirmErr) {
      const confirmDetails = formatFirestoreErrorDetails(confirmErr, 'gravação');
      return {
        ok: false,
        cloudSync: 'pending',
        error: `Lotes enviados, mas a confirmação final no Firebase falhou: ${confirmDetails.message}`,
        errorCode: confirmDetails.code,
        httpStatus: confirmDetails.httpStatus,
        chunksWritten: confirmedSet.size,
        chunksTotal: totalChunksToSend,
        confirmedChunkIndexes: Array.from(confirmedSet).sort((a, b) => a - b),
      };
    }

    if (!confirmedSnap.exists()) {
      return {
        ok: false,
        cloudSync: 'pending',
        error:
          'Os lotes foram enviados, mas o registro de confirmação não foi encontrado na releitura do Firebase.',
        errorCode: 'not-found',
        chunksWritten: confirmedSet.size,
        chunksTotal: totalChunksToSend,
        confirmedChunkIndexes: Array.from(confirmedSet).sort((a, b) => a - b),
      };
    }

    const cd = confirmedSnap.data();
    const confirmedTotalRows = Number(cd.totalRows ?? -1);
    if (confirmedTotalRows !== state.rows.length) {
      return {
        ok: false,
        cloudSync: 'pending',
        error: `Releitura divergiu: enviado ${state.rows.length} linha(s), confirmado ${confirmedTotalRows} no Firebase.`,
        errorCode: 'data-loss',
        chunksWritten: confirmedSet.size,
        chunksTotal: totalChunksToSend,
        confirmedChunkIndexes: Array.from(confirmedSet).sort((a, b) => a - b),
      };
    }

    confirmedUpdatedAt = toIsoTimestamp(cd.updatedAt, confirmedUpdatedAt) || confirmedUpdatedAt;
    confirmedLastImportedAt =
      toIsoTimestamp(cd.lastImportedAt, confirmedLastImportedAt) || confirmedLastImportedAt;

    lastSelfConfirmedUpdatedByTab.set(docId, confirmedUpdatedAt);

    const confirmedMetaStats: TabImportState['cloudMetaStats'] = {
      totalRows: state.rows.length,
      distinctOsCount: summary.distinctOsCount,
      totalServico: summary.totalServico,
      totalMercadoria: summary.totalMercadoria,
      valorTotal: summary.valorTotal,
      fileName: resolvedFileName,
      updatedAt: confirmedUpdatedAt,
      lastImportedAt: confirmedLastImportedAt,
      importedByName: actor.name,
    };

    const syncedRecord: TabImportState = {
      ...state,
      tabKey,
      lastFileName: resolvedFileName,
      lastImportedAt: confirmedLastImportedAt,
      updatedAt: confirmedUpdatedAt,
      importedByUid: actor.uid,
      importedByName: actor.name,
      importedByEmail: actor.email || null,
      cloudSyncStatus: 'synced',
      cloudSyncError: null,
      lastReport,
      chunkHashes: packed.chunkHashes,
      chunkDateBounds,
      baselineCoveredThrough: nextBaseline,
      coveredRanges: nextCoveredRanges,
      importHistory: nextImportHistory,
      cloudMetaStats: confirmedMetaStats,
      isStaleCache: false,
      staleCacheReason: null,
      lastSuccessfulSyncAt: confirmedUpdatedAt,
      loadedWindowOnly: false,
      loadedWindowMinDate: null,
    };

    await clearPendingUploadQueue(tabKey, unit).catch(() => {});
    await saveTabImportState(tabKey, syncedRecord, unit).catch(() => {});

    console.info('[sharedSpreadsheetStore] Gravação confirmada no Firestore', {
      ...targetInfo,
      tabKey,
      totalRows: state.rows.length,
      chunksWritten: confirmedSet.size,
      updatedAt: confirmedUpdatedAt,
    });

    options?.onProgress?.({
      phase: 'done',
      percent: 100,
      processed: state.rows.length,
      total: state.rows.length,
      message: 'Confirmado e salvo no Firebase!',
    });

    return {
      ok: true,
      cloudSync: 'synced',
      updatedAt: confirmedUpdatedAt,
      lastImportedAt: confirmedLastImportedAt,
      chunksWritten: confirmedSet.size,
      chunksTotal: totalChunksToSend,
      confirmedChunkIndexes: Array.from(confirmedSet),
      skippedNoChanges: totalChunksToSend === 0 && !hasTrailingOrphansToDelete,
      baselineCoveredThrough: nextBaseline,
      coveredRanges: nextCoveredRanges,
      importHistory: nextImportHistory,
      chunkDateBounds,
    };
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'gravação');
    const isQuota = details.code === 'resource-exhausted';
    const backoffMs = isQuota
      ? QUOTA_COOLDOWN_MS
      : computeRetryBackoffMs(attemptCount - 1, details.code);
    const nextRetryIso =
      isQuota || isRetryableFirestoreError(err)
        ? new Date(Date.now() + backoffMs).toISOString()
        : null;

    await savePendingUploadQueue({
      ...queueDraft,
      confirmedChunkIndexes: Array.from(confirmedSet),
      nextRetryAt: nextRetryIso,
      lastError: details.message,
      lastErrorCode: details.code,
      lastHttpStatus: details.httpStatus,
    }, unit).catch(() => {});

    console.error('[sharedSpreadsheetStore] Erro ao gravar Firestore:', {
      ...targetInfo,
      tabKey,
      code: details.code,
      httpStatus: details.httpStatus,
      confirmedChunks: confirmedSet.size,
      message: details.message,
    });
    return {
      ok: false,
      cloudSync: details.isOffline || details.code === 'resource-exhausted' ? 'pending' : 'error',
      errorCode: details.code,
      httpStatus: details.httpStatus,
      error:
        details.isOffline || details.code === 'resource-exhausted'
          ? `Pendente de sincronização: ${details.message}`
          : `Erro ao salvar no Firebase: ${details.message}`,
      confirmedChunkIndexes: Array.from(confirmedSet),
    };
  }
}

export async function resumePendingUploadForTab(
  tabKey: LocalImportTabKey,
  user?: SharedImportUserContext | null,
  options?: {
    unit?: UnitId;
    onProgress?: (progress: SpreadsheetParseProgress) => void;
    onChunkBatchConfirmed?: (confirmedChunkIndexes: number[]) => void;
  }
): Promise<SaveSharedImportResult | null> {
  const unit = normalizeUnitId(options?.unit);
  const entry = await loadPendingUploadQueue(tabKey, unit);
  if (!entry) return null;
  return saveSharedTabImportState(tabKey, entry.candidateState, user, entry.fileName, {
    unit,
    changedIndexes: entry.changedIndexes,
    alreadyConfirmedChunkIndexes: entry.confirmedChunkIndexes,
    alreadyConfirmedChunkHashes: entry.chunkHashes,
    lastReport: entry.lastReport,
    attemptCount: (entry.attemptCount || 0) + 1,
    skippedGroupHeaders: entry.skippedGroupHeaders,
    coverageMeta: entry.coverageMeta,
    onProgress: options?.onProgress,
    onChunkBatchConfirmed: options?.onChunkBatchConfirmed,
  });
}

/**
 * Migra automaticamente dados antigos salvos apenas localmente (IndexedDB) para o Firestore
 * quando um Gestor ou Administrador faz login com Google/Firebase Auth, sem duplicar registros.
 */
export async function migrateLocalImportsToFirestore(
  tabKey: LocalImportTabKey,
  user?: SharedImportUserContext | null,
  onProgress?: (progress: SpreadsheetParseProgress) => void,
  unit?: UnitId
): Promise<MigrationReport> {
  const resolvedUnit = normalizeUnitId(unit);
  if (!isFirebaseAuthConnected() || (user?.role && !canUserManageImport(user.role))) {
    return { tabKey, migrated: false, addedCount: 0, updatedCount: 0, duplicateCount: 0 };
  }

  try {
    const local = await loadTabImportState(tabKey, resolvedUnit);
    if (!local.rows || local.rows.length === 0 || local.cloudSyncStatus === 'synced') {
      return { tabKey, migrated: false, addedCount: 0, updatedCount: 0, duplicateCount: 0 };
    }

    const remote = await loadSharedTabImportState(tabKey, { skipLocalCache: true, unit: resolvedUnit });
    if (remote.cloudSyncStatus === 'error' || remote.cloudSyncStatus === 'pending') {
      return {
        tabKey,
        migrated: false,
        addedCount: 0,
        updatedCount: 0,
        duplicateCount: 0,
        error: remote.cloudSyncError || undefined,
      };
    }

    const merged = upsertRowsWithReport(remote.rows, local.rows, tabKey);
    if (merged.addedCount === 0 && merged.updatedCount === 0) {
      await saveTabImportState(tabKey, {
        ...remote,
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
      }, resolvedUnit).catch(() => {});
      return {
        tabKey,
        migrated: false,
        addedCount: 0,
        updatedCount: 0,
        duplicateCount: merged.duplicateCount,
      };
    }

    const saveRes = await saveSharedTabImportState(
      tabKey,
      {
        tabKey,
        rows: merged.mergedRows,
        lastImportedAt: new Date().toISOString(),
        lastFileName: local.lastFileName || remote.lastFileName || 'migracao-local.xlsx',
        updatedAt: new Date().toISOString(),
      },
      user,
      local.lastFileName || remote.lastFileName || 'migracao-local.xlsx',
      {
        unit: resolvedUnit,
        changedIndexes: merged.changedIndexes,
        lastReport: {
          addedCount: merged.addedCount,
          updatedCount: merged.updatedCount,
          duplicateCount: merged.duplicateCount,
          errorCount: 0,
        },
        onProgress,
      }
    );

    if (!saveRes.ok) {
      return {
        tabKey,
        migrated: false,
        addedCount: 0,
        updatedCount: 0,
        duplicateCount: 0,
        error: saveRes.error,
      };
    }

    return {
      tabKey,
      migrated: true,
      addedCount: merged.addedCount,
      updatedCount: merged.updatedCount,
      duplicateCount: merged.duplicateCount,
    };
  } catch (err) {
    return {
      tabKey,
      migrated: false,
      addedCount: 0,
      updatedCount: 0,
      duplicateCount: 0,
      error: err instanceof Error ? err.message : 'Falha na migração automática.',
    };
  }
}

/**
 * Limpa os dados importados de uma aba no Firestore compartilhado (batches sequenciais com timeout)
 * e no cache local. Restrito a Gestor/Admin autenticados via Google/Firebase Auth.
 */
export async function clearSharedTabImportState(
  tabKey: LocalImportTabKey,
  user?: SharedImportUserContext | null,
  unit?: UnitId
): Promise<{ ok: boolean; cloudSync: CloudSyncState | 'forbidden'; error?: string }> {
  const resolvedUnit = normalizeUnitId(unit);
  const docId = resolveImportDocId(tabKey, resolvedUnit);
  if (!isFirebaseAuthConnected()) {
    return {
      ok: false,
      cloudSync: 'not_authenticated',
      error: 'Entre com sua conta Google autorizada para limpar os dados compartilhados no Firebase.',
    };
  }

  if (user?.role && !canUserManageImport(user.role)) {
    return {
      ok: false,
      cloudSync: 'forbidden',
      error: 'Permissão negada: apenas Gestores e Administradores podem limpar a base compartilhada.',
    };
  }

  const actor = resolveActorContext(user);

  try {
    const metaRef = doc(firestore, 'internal_imports', docId);
    const existingChunksSnap = await withTimeout(
      getDocs(collection(firestore, 'internal_imports', docId, 'chunks')),
      Math.max(READ_TIMEOUT_MS, 30_000),
      `listagem de chunks (${docId})`
    );

    const deleteOps: Array<{ type: 'delete'; ref: DocumentReference }> = [];
    existingChunksSnap.forEach((c) => {
      deleteOps.push({ type: 'delete', ref: c.ref });
    });

    const delResult = await commitFirestoreOpsInBatches(deleteOps, undefined, {
      maxOps: 50,
      maxBytes: MAX_BATCH_BYTES,
      timeoutMs: BATCH_TIMEOUT_MS,
      maxRetries: MAX_BATCH_RETRIES,
    });

    if (!delResult.ok) {
      const details = formatFirestoreErrorDetails(delResult.error, 'limpeza');
      return {
        ok: false,
        cloudSync: details.isOffline ? 'pending' : 'error',
        error: `Falha ao remover lotes (${delResult.failedBatchNumber}/${delResult.totalBatches}): ${details.message}`,
      };
    }

    const metaBatch = writeBatch(firestore);
    metaBatch.set(metaRef, {
      tabKey,
      unit: resolvedUnit,
      importedByUid: actor.uid,
      importedByName: actor.name,
      ...(actor.email ? { importedByEmail: actor.email } : {}),
      fileName: '',
      totalRows: 0,
      distinctOsCount: 0,
      totalServico: 0,
      totalMercadoria: 0,
      valorTotal: 0,
      chunkCount: 0,
      chunkRowCounts: [],
      statusCounts: {},
      baselineCoveredThrough: '',
      coveredRanges: [],
      importHistory: [],
      lastImportedAt: null,
      updatedAt: serverTimestamp(),
    });
    await withTimeout(metaBatch.commit(), BATCH_TIMEOUT_MS, `limpeza de metadados (${docId})`);

    lastSelfConfirmedUpdatedByTab.delete(docId);
    await clearPendingUploadQueue(tabKey, resolvedUnit).catch(() => {});
    await clearTabImportState(tabKey, resolvedUnit).catch(() => {});
    return { ok: true, cloudSync: 'synced' };
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'limpeza');
    console.error('[sharedSpreadsheetStore] Erro ao limpar no Firestore:', {
      tabKey,
      unit: resolvedUnit,
      docId,
      ...getActiveFirestoreTargetInfo(),
      code: details.code,
      httpStatus: details.httpStatus,
      message: details.message,
    });
    return {
      ok: false,
      cloudSync: details.isOffline ? 'pending' : 'error',
      error: details.message,
    };
  }
}

/**
 * Conecta um listener em tempo real no documento de metadados da aba no Firestore.
 * Ignora eco imediato do próprio cliente após gravação confirmada para poupar leituras.
 */
export function subscribeSharedTabImport(
  tabKey: LocalImportTabKey,
  onRemoteChange: (updatedState: TabImportState) => void,
  options?: Pick<LoadSharedTabImportOptions, 'windowMinDate' | 'windowMaxDate' | 'fullHistory' | 'unit'>
): () => void {
  const unit = normalizeUnitId(options?.unit);
  const docId = resolveImportDocId(tabKey, unit);
  if (!isFirebaseAuthConnected()) {
    return () => {};
  }

  try {
    const metaRef = doc(firestore, 'internal_imports', docId);
    let lastKnownUpdated = '';
    let quotaBlockedUntil = 0;

    const unsub = onSnapshot(
      metaRef,
      async (snap) => {
        if (!snap.exists()) return;
        if (Date.now() < quotaBlockedUntil) {
          return;
        }
        const data = snap.data();
        const updatedIso = toIsoTimestamp(data.updatedAt, '') || '';
        if (updatedIso && updatedIso === lastKnownUpdated) {
          return;
        }
        lastKnownUpdated = updatedIso;

        // Evita re-baixar todos os chunks se acabou de ser gravado por esta própria aba
        const selfUpdated = lastSelfConfirmedUpdatedByTab.get(docId);
        if (updatedIso && selfUpdated && updatedIso === selfUpdated) {
          return;
        }

        const refreshed = await loadSharedTabImportState(tabKey, {
          skipLocalCache: false,
          unit,
          windowMinDate: options?.windowMinDate,
          windowMaxDate: options?.windowMaxDate,
          fullHistory: options?.fullHistory,
        });
        if (
          refreshed.isStaleCache &&
          refreshed.cloudSyncError &&
          /cota|quota|429|resource-exhausted/i.test(refreshed.cloudSyncError)
        ) {
          quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
        }
        onRemoteChange(refreshed);
      },
      (err) => {
        const details = formatFirestoreErrorDetails(err, 'leitura');
        if (details.code === 'resource-exhausted') {
          quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
        }
        console.warn('[sharedSpreadsheetStore] Snapshot listener error:', {
          tabKey,
          unit,
          docId,
          code: details.code,
          httpStatus: details.httpStatus,
          message: details.message,
        });
      }
    );

    return unsub;
  } catch {
    return () => {};
  }
}
