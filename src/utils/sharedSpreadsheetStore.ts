import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import {
  auth,
  connectedFirebaseSummary,
  firestore,
  mapFirestoreErrorCodeToHttpStatus,
} from '../lib/firebase.ts';
import { isGestorOrAdminRole } from '../lib/staffProfiles.ts';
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
  clearTabImportState,
  loadTabImportState,
  saveTabImportState,
} from './localSpreadsheetStore.ts';

/**
 * Limites conservadores para evitar o teto de 1 MiB/documento e 10 MiB/commit do Firestore:
 * - 100 linhas compactadas por chunk (~40–65 KB típicos, >15x abaixo de 1 MiB)
 * - No máximo 4 chunks ou ~400 KB estimados por writeBatch sequencial (>25x abaixo de 10 MiB)
 */
export const CHUNK_SIZE = 100;
export const MAX_BATCH_OPS = 4;
export const MAX_BATCH_BYTES = 400_000;
export const MAX_DOC_SAFE_BYTES = 850_000;
export const BATCH_TIMEOUT_MS = 25_000;
export const READ_TIMEOUT_MS = 20_000;
export const MAX_BATCH_RETRIES = 2;

export interface SharedImportUserContext {
  uid?: string | null;
  name?: string | null;
  email?: string | null;
  role?: string | null;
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
  statusCounts?: Record<string, number>;
  lastReport?: ImportReportStats | null;
  updatedAt: string;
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
  failedBatchNumber?: number;
  totalBatches?: number;
  skippedNoChanges?: boolean;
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
const lastSelfConfirmedUpdatedByTab = new Map<LocalImportTabKey, string>();

export function isFirebaseAuthConnected(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.uid && auth.currentUser.emailVerified);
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

/**
 * Estima tamanho serializado aproximado em bytes UTF-8 de um payload JSON.
 */
export function estimateJsonBytes(value: unknown): number {
  try {
    const str = JSON.stringify(value);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    return str.length * 2;
  } catch {
    return MAX_BATCH_BYTES;
  }
}

/**
 * Compacta uma linha para gravação no Firestore removendo strings duplicadas
 * (dedupKey e stableKey são reconstruídas na leitura, reduzindo ~60% do tamanho).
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
 * Reconstrói stableKey e dedupKey ao ler linhas compactadas do Firestore.
 */
export function hydrateRowFromFirestore(
  raw: { id?: string; dedupKey?: string; stableKey?: string; cells?: Record<string, string | number> },
  tabKey: LocalImportTabKey,
  columns: SpreadsheetColumnDef[],
  fallbackIdx: number
): ImportedSpreadsheetRow {
  const cells = raw.cells && typeof raw.cells === 'object' ? raw.cells : {};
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
    code === 'internal'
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
    msg.includes('unavailable')
  );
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
      'Permissão negada pelo Firestore. Confirme se seu e-mail Google está ativo em Equipe Autorizada (/staff_invites ou /staff_profiles) com perfil Gestor ou Administrador e se as regras estão publicadas.';
  } else if (code === 'unauthenticated') {
    cause = 'Sessão Google/Firebase Auth expirada ou inválida. Faça login novamente com Google.';
  } else if (code === 'resource-exhausted') {
    cause =
      'Limite de cota diária ou taxa de gravação do Firestore atingido. Aguarde alguns minutos ou verifique a cota do projeto.';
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
  maxRetries: number = MAX_BATCH_RETRIES
): Promise<void> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const batch = writeBatch(firestore);
      for (const op of batchPlan.ops) {
        if (op.type === 'set' && op.data) {
          batch.set(op.ref, op.data);
        } else {
          batch.delete(op.ref);
        }
      }
      await withTimeout(batch.commit(), timeoutMs, `${label} (tentativa ${attempt + 1})`);
      return;
    } catch (err) {
      lastErr = err;
      const canRetry = attempt < maxRetries && isRetryableFirestoreError(err);
      if (!canRetry) break;
      const backoffMs = 600 * (attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  throw lastErr;
}

/**
 * Divide qualquer lista de operações em batches pequenos e sequenciais,
 * com timeout por lote, retry apenas do lote falho e callback de confirmação por lote.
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
  const confirmedChunkIndexes: number[] = [];

  for (let i = 0; i < batches.length; i += 1) {
    const batchPlan = batches[i];
    try {
      await commitSingleBatchWithRetry(
        batchPlan,
        `lote ${i + 1}/${batches.length}`,
        options?.timeoutMs ?? BATCH_TIMEOUT_MS,
        options?.maxRetries ?? MAX_BATCH_RETRIES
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
export async function loadSharedTabImportState(
  tabKey: LocalImportTabKey,
  options?: {
    skipLocalCache?: boolean;
    onProgress?: (progress: SpreadsheetParseProgress) => void;
    timeoutMs?: number;
  }
): Promise<TabImportState> {
  if (!isFirebaseAuthConnected()) {
    return {
      ...createEmptyTabImportState(tabKey),
      cloudSyncStatus: 'not_authenticated',
      cloudSyncError:
        'Entre com sua conta Google autorizada para carregar os dados compartilhados no Firebase.',
    };
  }

  const readTimeout = options?.timeoutMs ?? READ_TIMEOUT_MS;

  try {
    const metaRef = doc(firestore, 'internal_imports', tabKey);
    const metaSnap = await withTimeout(
      getDoc(metaRef),
      readTimeout,
      `leitura de metadados (${tabKey})`
    );

    if (!metaSnap.exists()) {
      return {
        ...createEmptyTabImportState(tabKey),
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
      };
    }

    const metaData = metaSnap.data();
    const totalRows = Number(metaData.totalRows || 0);
    const remoteUpdatedIso = toIsoTimestamp(metaData.updatedAt, '') || '';
    const lastImportedIso = toIsoTimestamp(metaData.lastImportedAt, null);
    const lastReport =
      metaData.lastReport && typeof metaData.lastReport === 'object'
        ? (metaData.lastReport as ImportReportStats)
        : null;

    if (totalRows === 0) {
      await clearTabImportState(tabKey).catch(() => {});
      return {
        ...createEmptyTabImportState(tabKey),
        lastImportedAt: null,
        updatedAt: remoteUpdatedIso || null,
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
        lastReport,
      };
    }

    // Usa IndexedDB apenas como acelerador se o carimbo de atualização e total coincidirem exatamente com a nuvem
    if (!options?.skipLocalCache) {
      const local = await loadTabImportState(tabKey);
      if (
        local.rows.length === totalRows &&
        local.cloudSyncStatus === 'synced' &&
        remoteUpdatedIso &&
        local.updatedAt === remoteUpdatedIso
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
          cloudSyncStatus: 'synced',
          cloudSyncError: null,
        };
      }
    }

    options?.onProgress?.({
      phase: 'reading',
      percent: 15,
      processed: 0,
      total: totalRows,
      message: `Baixando ${totalRows.toLocaleString('pt-BR')} registros da nuvem...`,
    });

    const columns = getColumnsForTab(tabKey);
    const chunksQuery = query(
      collection(firestore, 'internal_imports', tabKey, 'chunks'),
      orderBy('chunkIndex', 'asc')
    );
    const chunksSnap = await withTimeout(
      getDocs(chunksQuery),
      Math.max(readTimeout, 45_000),
      `download dos lotes (${tabKey})`
    );

    const remoteRows: ImportedSpreadsheetRow[] = [];
    chunksSnap.forEach((chunkDoc) => {
      const cdata = chunkDoc.data();
      if (Array.isArray(cdata.rows)) {
        for (const rawRow of cdata.rows as Array<{
          id?: string;
          dedupKey?: string;
          stableKey?: string;
          cells?: Record<string, string | number>;
        }>) {
          remoteRows.push(hydrateRowFromFirestore(rawRow, tabKey, columns, remoteRows.length));
        }
      }
    });

    const remoteState: TabImportState = {
      tabKey,
      rows: remoteRows,
      lastImportedAt: lastImportedIso,
      lastFileName: typeof metaData.fileName === 'string' ? metaData.fileName : null,
      updatedAt: remoteUpdatedIso || new Date().toISOString(),
      importedByUid: typeof metaData.importedByUid === 'string' ? metaData.importedByUid : null,
      importedByName: typeof metaData.importedByName === 'string' ? metaData.importedByName : null,
      importedByEmail:
        typeof metaData.importedByEmail === 'string' ? metaData.importedByEmail : null,
      cloudSyncStatus: 'synced',
      cloudSyncError: null,
      lastReport,
    };

    // Atualiza cache local apenas como espelho validado da nuvem
    void saveTabImportState(tabKey, remoteState).catch(() => {});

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
      ...getActiveFirestoreTargetInfo(),
      code: details.code,
      httpStatus: details.httpStatus,
      message: details.message,
    });
    return {
      ...createEmptyTabImportState(tabKey),
      cloudSyncStatus: details.isOffline ? 'pending' : 'error',
      cloudSyncError: details.message,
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
    lastReport?: ImportReportStats | null;
    onProgress?: (progress: SpreadsheetParseProgress) => void;
    onChunkBatchConfirmed?: (confirmedChunkIndexes: number[]) => void;
  }
): Promise<SaveSharedImportResult> {
  if (!isFirebaseAuthConnected()) {
    return {
      ok: false,
      cloudSync: 'not_authenticated',
      blockedReason: 'auth_required',
      error:
        'Importação bloqueada: sua sessão não está conectada ao Google/Firebase Auth. Entre com sua conta Google autorizada para salvar na nuvem compartilhada.',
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

  const actor = resolveActorContext(user);
  if (!actor.uid) {
    return {
      ok: false,
      cloudSync: 'not_authenticated',
      blockedReason: 'auth_required',
      error: 'Sessão Firebase Auth inválida. Faça login novamente com sua conta Google.',
    };
  }

  const resolvedFileName = (fileName || state.lastFileName || 'planilha.xlsx').trim().slice(0, 255);
  const summary = computeImportedSummary(state.rows, state.rows.length, tabKey);
  const statusCounts = computeStatusCounts(state.rows, tabKey);
  const newChunkCount = Math.ceil(state.rows.length / CHUNK_SIZE);
  const lastReport = options?.lastReport ?? state.lastReport ?? null;
  const confirmedSet = new Set<number>(options?.alreadyConfirmedChunkIndexes || []);
  const targetInfo = getActiveFirestoreTargetInfo();

  try {
    const metaRef = doc(firestore, 'internal_imports', tabKey);

    let prevChunkCount = options?.previousChunkCount;
    let prevTotalRows = 0;
    if (prevChunkCount === undefined) {
      try {
        const prevMetaSnap = await withTimeout(
          getDoc(metaRef),
          READ_TIMEOUT_MS,
          `verificação de metadados (${tabKey})`
        );
        if (prevMetaSnap.exists()) {
          const prevData = prevMetaSnap.data();
          prevChunkCount = Number(prevData.chunkCount || 0);
          prevTotalRows = Number(prevData.totalRows || 0);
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

    // Se a nuvem ainda está vazia (0 chunks), nunca confia em changedIndexes parcial
    const allDirtyChunkIndexes = computeDirtyChunkIndexes(
      state.rows.length,
      CHUNK_SIZE,
      prevChunkCount > 0 ? options?.changedIndexes : undefined,
      prevChunkCount
    );

    const pendingChunkIndexes = allDirtyChunkIndexes.filter((idx) => !confirmedSet.has(idx));

    // Atalho incremental leve: se já existe base na nuvem e nada mudou (100% duplicadas)
    if (
      prevChunkCount > 0 &&
      prevTotalRows === state.rows.length &&
      allDirtyChunkIndexes.length === 0 &&
      (prevChunkCount <= newChunkCount)
    ) {
      options?.onProgress?.({
        phase: 'done',
        percent: 100,
        processed: state.rows.length,
        total: state.rows.length,
        message: 'Nenhuma alteração nova — base na nuvem já está atualizada.',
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
      };
    }

    const ops: Array<
      | { type: 'set'; ref: DocumentReference; data: Record<string, unknown>; chunkIndex: number }
      | { type: 'delete'; ref: DocumentReference; chunkIndex: number }
    > = [];

    // 1. Prepara chunks compactados e valida teto individual de 850 KB por documento
    for (const chunkIdx of pendingChunkIndexes) {
      const start = chunkIdx * CHUNK_SIZE;
      const slice = state.rows.slice(start, start + CHUNK_SIZE).map(compactRowForFirestore);
      const payload: Record<string, unknown> = {
        tabKey,
        chunkIndex: chunkIdx,
        rows: slice,
        rowCount: slice.length,
        updatedAt: serverTimestamp(),
      };
      const estimatedDocBytes = estimateJsonBytes({
        tabKey,
        chunkIndex: chunkIdx,
        rows: slice,
        rowCount: slice.length,
      });
      if (estimatedDocBytes > MAX_DOC_SAFE_BYTES) {
        const err = new Error(
          `Lote ${getChunkDocId(chunkIdx)} excede o limite seguro (${Math.round(estimatedDocBytes / 1024)} KB > ${Math.round(MAX_DOC_SAFE_BYTES / 1024)} KB). Reduza textos muito longos nesse trecho.`
        ) as Error & { code?: string };
        err.code = 'invalid-argument';
        throw err;
      }

      const chunkRef = doc(
        firestore,
        'internal_imports',
        tabKey,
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

    // 2. Remove apenas chunks excedentes caso a base tenha diminuído
    if (prevChunkCount && prevChunkCount > newChunkCount) {
      for (let i = newChunkCount; i < prevChunkCount; i += 1) {
        const orphanRef = doc(
          firestore,
          'internal_imports',
          tabKey,
          'chunks',
          getChunkDocId(i)
        );
        ops.push({ type: 'delete', ref: orphanRef, chunkIndex: i });
      }
    }

    const totalChunksToSend = allDirtyChunkIndexes.length;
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
    console.info('[sharedSpreadsheetStore] Iniciando envio sequencial ao Firestore', {
      ...targetInfo,
      tabKey,
      totalRows: state.rows.length,
      chunkSize: CHUNK_SIZE,
      maxBatchOps: MAX_BATCH_OPS,
      maxBatchBytes: MAX_BATCH_BYTES,
      dirtyChunks: pendingChunkIndexes.length,
      alreadyConfirmed: alreadyDoneChunks,
      totalBatches: plannedBatchesPreview.length,
    });

    const initialPct =
      totalChunksToSend > 0
        ? Math.min(90, Math.round((alreadyDoneChunks / totalChunksToSend) * 90))
        : 50;

    options?.onProgress?.({
      phase: 'uploading',
      percent: Math.max(2, initialPct),
      processed: alreadyDoneChunks,
      total: totalChunksToSend,
      message:
        alreadyDoneChunks > 0
          ? `Retomando envio: ${pendingChunkIndexes.length} lote(s) pendente(s) em ${totalBatches} requisição(ões)...`
          : `Enviando ${pendingChunkIndexes.length} chunk(s) em ${totalBatches} lote(s) pequenos...`,
    });

    let writtenChunksCount = alreadyDoneChunks;
    const batchResult = await commitFirestoreOpsInBatches(
      ops,
      (doneB, totalB, confirmedBatch) => {
        for (const ci of confirmedBatch.chunkIndexes) {
          confirmedSet.add(ci);
        }
        writtenChunksCount = confirmedSet.size;
        options?.onChunkBatchConfirmed?.(Array.from(confirmedSet));
        const pct =
          totalChunksToSend > 0
            ? Math.min(94, Math.round((writtenChunksCount / totalChunksToSend) * 92))
            : Math.min(94, Math.round((doneB / Math.max(1, totalB)) * 92));
        options?.onProgress?.({
          phase: 'uploading',
          percent: Math.max(3, pct),
          processed: writtenChunksCount,
          total: totalChunksToSend,
          message: `Lote ${doneB}/${totalB} confirmado (${writtenChunksCount}/${totalChunksToSend} chunks)...`,
        });
      },
      {
        maxOps: MAX_BATCH_OPS,
        maxBytes: MAX_BATCH_BYTES,
        timeoutMs: BATCH_TIMEOUT_MS,
        maxRetries: MAX_BATCH_RETRIES,
      }
    );

    if (!batchResult.ok) {
      for (const ci of batchResult.confirmedChunkIndexes) {
        confirmedSet.add(ci);
      }
      const details = formatFirestoreErrorDetails(batchResult.error, 'gravação');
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
        cloudSync: details.isOffline ? 'pending' : 'error',
        errorCode: details.code,
        httpStatus: details.httpStatus,
        error: `Falha no lote ${batchResult.failedBatchNumber}/${batchResult.totalBatches} (${confirmedSet.size}/${totalChunksToSend} chunks confirmados). ${details.message}`,
        chunksWritten: confirmedSet.size,
        chunksTotal: totalChunksToSend,
        confirmedChunkIndexes: Array.from(confirmedSet),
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
      message: 'Confirmando metadados e totais na nuvem...',
    });

    const metaPayload: Record<string, unknown> = {
      tabKey,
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
      statusCounts,
      ...(lastReport ? { lastReport } : {}),
      lastImportedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const metaBatch = writeBatch(firestore);
    metaBatch.set(metaRef, metaPayload);
    await withTimeout(metaBatch.commit(), BATCH_TIMEOUT_MS, `metadados (${tabKey})`);

    // Lê de volta o timestamp confirmado do servidor para manter cache local exato
    let confirmedUpdatedAt = new Date().toISOString();
    let confirmedLastImportedAt = confirmedUpdatedAt;
    try {
      const confirmedSnap = await withTimeout(
        getDoc(metaRef),
        READ_TIMEOUT_MS,
        `confirmação de metadados (${tabKey})`
      );
      if (confirmedSnap.exists()) {
        const cd = confirmedSnap.data();
        confirmedUpdatedAt = toIsoTimestamp(cd.updatedAt, confirmedUpdatedAt) || confirmedUpdatedAt;
        confirmedLastImportedAt =
          toIsoTimestamp(cd.lastImportedAt, confirmedLastImportedAt) || confirmedLastImportedAt;
      }
    } catch {
      // Mantém ISO local como fallback após commit já confirmado
    }

    lastSelfConfirmedUpdatedByTab.set(tabKey, confirmedUpdatedAt);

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
    };

    await saveTabImportState(tabKey, syncedRecord).catch(() => {});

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
    };
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'gravação');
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
      cloudSync: details.isOffline ? 'pending' : 'error',
      errorCode: details.code,
      httpStatus: details.httpStatus,
      error: details.isOffline
        ? `Pendente de sincronização: ${details.message}`
        : `Erro ao salvar no Firebase: ${details.message}`,
      confirmedChunkIndexes: Array.from(confirmedSet),
    };
  }
}

/**
 * Migra automaticamente dados antigos salvos apenas localmente (IndexedDB) para o Firestore
 * quando um Gestor ou Administrador faz login com Google/Firebase Auth, sem duplicar registros.
 */
export async function migrateLocalImportsToFirestore(
  tabKey: LocalImportTabKey,
  user?: SharedImportUserContext | null,
  onProgress?: (progress: SpreadsheetParseProgress) => void
): Promise<MigrationReport> {
  if (!isFirebaseAuthConnected() || (user?.role && !canUserManageImport(user.role))) {
    return { tabKey, migrated: false, addedCount: 0, updatedCount: 0, duplicateCount: 0 };
  }

  try {
    const local = await loadTabImportState(tabKey);
    if (!local.rows || local.rows.length === 0 || local.cloudSyncStatus === 'synced') {
      return { tabKey, migrated: false, addedCount: 0, updatedCount: 0, duplicateCount: 0 };
    }

    const remote = await loadSharedTabImportState(tabKey, { skipLocalCache: true });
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
      }).catch(() => {});
      return {
        tabKey,
        migrated: false,
        addedCount: 0,
        updatedCount: 0,
        duplicateCount: merged.duplicateCount,
      };
    }

    const prevChunkCount = Math.ceil(remote.rows.length / CHUNK_SIZE);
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
        changedIndexes: merged.changedIndexes,
        previousChunkCount: prevChunkCount,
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
  user?: SharedImportUserContext | null
): Promise<{ ok: boolean; cloudSync: CloudSyncState | 'forbidden'; error?: string }> {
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
    const metaRef = doc(firestore, 'internal_imports', tabKey);
    const existingChunksSnap = await withTimeout(
      getDocs(collection(firestore, 'internal_imports', tabKey, 'chunks')),
      Math.max(READ_TIMEOUT_MS, 30_000),
      `listagem de chunks (${tabKey})`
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
      statusCounts: {},
      lastImportedAt: null,
      updatedAt: serverTimestamp(),
    });
    await withTimeout(metaBatch.commit(), BATCH_TIMEOUT_MS, `limpeza de metadados (${tabKey})`);

    lastSelfConfirmedUpdatedByTab.delete(tabKey);
    await clearTabImportState(tabKey).catch(() => {});
    return { ok: true, cloudSync: 'synced' };
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'limpeza');
    console.error('[sharedSpreadsheetStore] Erro ao limpar no Firestore:', {
      tabKey,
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
  onRemoteChange: (updatedState: TabImportState) => void
): () => void {
  if (!isFirebaseAuthConnected()) {
    return () => {};
  }

  try {
    const metaRef = doc(firestore, 'internal_imports', tabKey);
    let lastKnownUpdated = '';

    const unsub = onSnapshot(
      metaRef,
      async (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const updatedIso = toIsoTimestamp(data.updatedAt, '') || '';
        if (updatedIso && updatedIso === lastKnownUpdated) {
          return;
        }
        lastKnownUpdated = updatedIso;

        // Evita re-baixar todos os chunks se acabou de ser gravado por esta própria aba
        const selfUpdated = lastSelfConfirmedUpdatedByTab.get(tabKey);
        if (updatedIso && selfUpdated && updatedIso === selfUpdated) {
          return;
        }

        const refreshed = await loadSharedTabImportState(tabKey, { skipLocalCache: false });
        onRemoteChange(refreshed);
      },
      (err) => {
        const details = formatFirestoreErrorDetails(err, 'leitura');
        console.warn('[sharedSpreadsheetStore] Snapshot listener error:', {
          tabKey,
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
