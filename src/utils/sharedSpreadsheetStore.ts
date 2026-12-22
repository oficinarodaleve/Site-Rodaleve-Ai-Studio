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
import { auth, firestore } from '../lib/firebase.ts';
import { isGestorOrAdminRole } from '../lib/staffProfiles.ts';
import {
  computeImportedSummary,
  createEmptyTabImportState,
  normalizeSearchText,
  upsertRowsWithReport,
  type CloudSyncState,
  type ImportedSpreadsheetRow,
  type ImportReportStats,
  type LocalImportTabKey,
  type SpreadsheetParseProgress,
  type TabImportState,
} from './localSpreadsheetImport.ts';
import {
  clearTabImportState,
  loadTabImportState,
  saveTabImportState,
} from './localSpreadsheetStore.ts';

export const CHUNK_SIZE = 250;
export const MAX_BATCH_OPS = 400;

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
  updatedAt?: string;
  lastImportedAt?: string;
  chunksWritten?: number;
}

export interface MigrationReport {
  tabKey: LocalImportTabKey;
  migrated: boolean;
  addedCount: number;
  updatedCount: number;
  duplicateCount: number;
  error?: string;
}

export function isFirebaseAuthConnected(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.uid && auth.currentUser.emailVerified);
}

export function canUserManageImport(role?: string | null): boolean {
  return isGestorOrAdminRole(role);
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

function isNetworkOrOfflineError(err: unknown): boolean {
  const msg = normalizeSearchText(err instanceof Error ? err.message : String(err || ''));
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').toLowerCase()
      : '';
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('unavailable')
  );
}

/**
 * Divide qualquer lista de operações em múltiplos writeBatch respeitando o limite do Firestore (max 400 ops/batch).
 */
export async function commitFirestoreOpsInBatches(
  ops: Array<
    | { type: 'set'; ref: DocumentReference; data: Record<string, unknown> }
    | { type: 'delete'; ref: DocumentReference }
  >,
  onBatchProgress?: (doneBatches: number, totalBatches: number) => void
): Promise<void> {
  if (ops.length === 0) return;
  const totalBatches = Math.ceil(ops.length / MAX_BATCH_OPS);
  for (let b = 0; b < totalBatches; b += 1) {
    const slice = ops.slice(b * MAX_BATCH_OPS, (b + 1) * MAX_BATCH_OPS);
    const batch = writeBatch(firestore);
    for (const op of slice) {
      if (op.type === 'set') {
        batch.set(op.ref, op.data);
      } else {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
    onBatchProgress?.(b + 1, totalBatches);
  }
}

/**
 * Determina quais índices de chunk precisam ser reescritos dado um conjunto de índices de linha alterados.
 * Se changedIndexes for undefined ou vazio com diferença de tamanho, retorna todos os chunks necessários.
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
 * Carrega os dados de importação de uma aba a partir do Firestore (fonte única da verdade).
 * Nunca retorna cache local como verdade compartilhada quando não há login Google/Firebase Auth.
 */
export async function loadSharedTabImportState(
  tabKey: LocalImportTabKey,
  options?: {
    skipLocalCache?: boolean;
    onProgress?: (progress: SpreadsheetParseProgress) => void;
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

  try {
    const metaRef = doc(firestore, 'internal_imports', tabKey);
    const metaSnap = await getDoc(metaRef);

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

    const chunksQuery = query(
      collection(firestore, 'internal_imports', tabKey, 'chunks'),
      orderBy('chunkIndex', 'asc')
    );
    const chunksSnap = await getDocs(chunksQuery);

    const remoteRows: ImportedSpreadsheetRow[] = [];
    chunksSnap.forEach((chunkDoc) => {
      const cdata = chunkDoc.data();
      if (Array.isArray(cdata.rows)) {
        remoteRows.push(...(cdata.rows as ImportedSpreadsheetRow[]));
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
    const isOffline = isNetworkOrOfflineError(err);
    const msg = err instanceof Error ? err.message : 'Falha ao consultar nuvem.';
    console.warn('[sharedSpreadsheetStore] Erro ao ler Firestore:', err);
    return {
      ...createEmptyTabImportState(tabKey),
      cloudSyncStatus: isOffline ? 'pending' : 'error',
      cloudSyncError: isOffline
        ? 'Sem conexão com o Firebase no momento. Tente novamente quando voltar online.'
        : `Erro ao ler nuvem (${msg}).`,
    };
  }
}

/**
 * Grava a importação DIRETAMENTE no Firestore compartilhado em lotes/chunks incrementais.
 * Bloqueia completamente se não houver login Google/Firebase Auth ou se o usuário não for Gestor/Admin.
 * NUNCA salva localmente silenciosamente como resultado final de importação.
 */
export async function saveSharedTabImportState(
  tabKey: LocalImportTabKey,
  state: TabImportState,
  user?: SharedImportUserContext | null,
  fileName?: string | null,
  options?: {
    changedIndexes?: number[];
    previousChunkCount?: number;
    lastReport?: ImportReportStats | null;
    onProgress?: (progress: SpreadsheetParseProgress) => void;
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

  try {
    const metaRef = doc(firestore, 'internal_imports', tabKey);

    let prevChunkCount = options?.previousChunkCount;
    if (prevChunkCount === undefined) {
      try {
        const prevMetaSnap = await getDoc(metaRef);
        if (prevMetaSnap.exists()) {
          prevChunkCount = Number(prevMetaSnap.data().chunkCount || 0);
        } else {
          prevChunkCount = 0;
        }
      } catch {
        prevChunkCount = 0;
      }
    }

    const dirtyChunkIndexes = computeDirtyChunkIndexes(
      state.rows.length,
      CHUNK_SIZE,
      options?.changedIndexes,
      prevChunkCount
    );

    const ops: Array<
      | { type: 'set'; ref: DocumentReference; data: Record<string, unknown> }
      | { type: 'delete'; ref: DocumentReference }
    > = [];

    // 1. Atualiza apenas os chunks modificados/novos
    for (const chunkIdx of dirtyChunkIndexes) {
      const start = chunkIdx * CHUNK_SIZE;
      const slice = state.rows.slice(start, start + CHUNK_SIZE);
      const chunkRef = doc(
        firestore,
        'internal_imports',
        tabKey,
        'chunks',
        `chunk_${String(chunkIdx).padStart(4, '0')}`
      );
      ops.push({
        type: 'set',
        ref: chunkRef,
        data: {
          tabKey,
          chunkIndex: chunkIdx,
          rows: slice,
          rowCount: slice.length,
          updatedAt: serverTimestamp(),
        },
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
          `chunk_${String(i).padStart(4, '0')}`
        );
        ops.push({ type: 'delete', ref: orphanRef });
      }
    }

    // 3. Por último, comita metadados após os chunks (garante leitura consistente via onSnapshot)
    const totalBatches = Math.max(1, Math.ceil((ops.length + 1) / MAX_BATCH_OPS));
    options?.onProgress?.({
      phase: 'uploading',
      percent: 10,
      processed: 0,
      total: ops.length + 1,
      message: `Enviando ${dirtyChunkIndexes.length} lote(s) para o Firebase...`,
    });

    await commitFirestoreOpsInBatches(ops, (doneB, totalB) => {
      const pct = Math.min(92, Math.round((doneB / Math.max(1, totalB + 1)) * 90) + 5);
      options?.onProgress?.({
        phase: 'uploading',
        percent: pct,
        processed: doneB,
        total: totalBatches,
        message: `Enviando nuvem (lote ${doneB} de ${totalB})...`,
      });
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
    await metaBatch.commit();

    // Lê de volta o timestamp confirmado do servidor para manter cache local exato
    let confirmedUpdatedAt = new Date().toISOString();
    let confirmedLastImportedAt = confirmedUpdatedAt;
    try {
      const confirmedSnap = await getDoc(metaRef);
      if (confirmedSnap.exists()) {
        const cd = confirmedSnap.data();
        confirmedUpdatedAt = toIsoTimestamp(cd.updatedAt, confirmedUpdatedAt) || confirmedUpdatedAt;
        confirmedLastImportedAt =
          toIsoTimestamp(cd.lastImportedAt, confirmedLastImportedAt) || confirmedLastImportedAt;
      }
    } catch {
      // Mantém ISO local como fallback após commit já confirmado
    }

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
      chunksWritten: dirtyChunkIndexes.length,
    };
  } catch (err) {
    const isOffline = isNetworkOrOfflineError(err);
    const msg = err instanceof Error ? err.message : 'Erro desconhecido ao gravar no Firestore.';
    console.error('[sharedSpreadsheetStore] Erro ao gravar Firestore:', err);
    return {
      ok: false,
      cloudSync: isOffline ? 'pending' : 'error',
      error: isOffline
        ? `Pendente de sincronização: sem conexão com o Firebase (${msg}).`
        : `Erro ao salvar no Firebase: ${msg}`,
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
      // Já está todo no Firebase; apenas atualiza cache local como sincronizado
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
 * Limpa os dados importados de uma aba no Firestore compartilhado (multi-batch) e no cache local.
 * Restrito a Gestor/Admin autenticados via Google/Firebase Auth.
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
    const existingChunksSnap = await getDocs(
      collection(firestore, 'internal_imports', tabKey, 'chunks')
    );

    const deleteOps: Array<{ type: 'delete'; ref: DocumentReference }> = [];
    existingChunksSnap.forEach((c) => {
      deleteOps.push({ type: 'delete', ref: c.ref });
    });

    await commitFirestoreOpsInBatches(deleteOps);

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
    await metaBatch.commit();

    await clearTabImportState(tabKey).catch(() => {});
    return { ok: true, cloudSync: 'synced' };
  } catch (err) {
    const isOffline = isNetworkOrOfflineError(err);
    const msg = err instanceof Error ? err.message : 'Erro ao limpar dados no Firebase.';
    console.warn('[sharedSpreadsheetStore] Erro ao limpar no Firestore:', err);
    return {
      ok: false,
      cloudSync: isOffline ? 'pending' : 'error',
      error: msg,
    };
  }
}

/**
 * Conecta um listener em tempo real no documento de metadados da aba no Firestore.
 * Quando outro funcionário Gestor/Admin importar ou limpar uma planilha, recarrega da nuvem.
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

        const refreshed = await loadSharedTabImportState(tabKey, { skipLocalCache: true });
        onRemoteChange(refreshed);
      },
      (err) => {
        console.warn('[sharedSpreadsheetStore] Snapshot listener error:', err);
      }
    );

    return unsub;
  } catch {
    return () => {};
  }
}
