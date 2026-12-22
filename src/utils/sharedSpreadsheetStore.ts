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
  writeBatch,
} from 'firebase/firestore';
import { auth, firestore } from '../lib/firebase.ts';
import {
  computeImportedSummary,
  createEmptyTabImportState,
  type ImportedSpreadsheetRow,
  type LocalImportTabKey,
  type TabImportState,
} from './localSpreadsheetImport.ts';
import {
  clearTabImportState,
  loadTabImportState,
  saveTabImportState,
} from './localSpreadsheetStore.ts';

export const CHUNK_SIZE = 100;

export interface SharedImportUserContext {
  uid?: string | null;
  name?: string | null;
  email?: string | null;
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
  updatedAt: string;
}

function resolveUserContext(user?: SharedImportUserContext | null): {
  uid: string;
  name: string;
  email?: string;
} {
  const currentFb = auth.currentUser;
  const uid = user?.uid || currentFb?.uid || 'offline-staff';
  const name =
    user?.name ||
    currentFb?.displayName ||
    user?.email ||
    currentFb?.email ||
    'Funcionário Rodaleve';
  const email = user?.email || currentFb?.email || undefined;
  return { uid, name, email };
}

export function isFirebaseAuthConnected(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

/**
 * Carrega os dados de importação de uma aba:
 * 1. Primeiro obtém o cache local (IndexedDB/localStorage) para exibição imediata e sem bloqueio.
 * 2. Se o usuário estiver autenticado no Firebase, consulta o Firestore (/internal_imports/{tabKey}).
 * 3. Se houver dados remotos compartilhados mais novos ou válidos, carrega todos os chunks,
 *    reconstrói o estado, sincroniza o cache local e retorna os dados atualizados.
 */
export async function loadSharedTabImportState(
  tabKey: LocalImportTabKey,
  options?: { skipLocalCache?: boolean }
): Promise<TabImportState> {
  const local = options?.skipLocalCache
    ? createEmptyTabImportState(tabKey)
    : await loadTabImportState(tabKey);

  if (!isFirebaseAuthConnected()) {
    return {
      ...local,
      cloudSyncStatus: 'local_only',
      cloudSyncError:
        'Sincronização em nuvem desativada: conecte com o Google para compartilhar dados com outros funcionários.',
    };
  }

  try {
    const metaRef = doc(firestore, 'internal_imports', tabKey);
    const metaSnap = await getDoc(metaRef);

    if (!metaSnap.exists()) {
      return {
        ...local,
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
      };
    }

    const metaData = metaSnap.data();
    const totalRows = Number(metaData.totalRows || 0);

    // Se o conjunto compartilhado foi limpo por outro funcionário
    if (totalRows === 0) {
      if (local.rows.length > 0) {
        await clearTabImportState(tabKey);
      }
      return {
        ...createEmptyTabImportState(tabKey),
        lastImportedAt: null,
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
      };
    }

    // Carrega todos os chunks da subcoleção ordenados por chunkIndex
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

    const lastImportedIso =
      metaData.lastImportedAt && typeof metaData.lastImportedAt.toDate === 'function'
        ? metaData.lastImportedAt.toDate().toISOString()
        : typeof metaData.lastImportedAt === 'string'
          ? metaData.lastImportedAt
          : null;

    const updatedIso =
      metaData.updatedAt && typeof metaData.updatedAt.toDate === 'function'
        ? metaData.updatedAt.toDate().toISOString()
        : typeof metaData.updatedAt === 'string'
          ? metaData.updatedAt
          : new Date().toISOString();

    const remoteState: TabImportState = {
      tabKey,
      rows: remoteRows,
      lastImportedAt: lastImportedIso,
      lastFileName: typeof metaData.fileName === 'string' ? metaData.fileName : local.lastFileName,
      updatedAt: updatedIso,
      importedByUid: typeof metaData.importedByUid === 'string' ? metaData.importedByUid : null,
      importedByName: typeof metaData.importedByName === 'string' ? metaData.importedByName : null,
      importedByEmail:
        typeof metaData.importedByEmail === 'string' ? metaData.importedByEmail : null,
      cloudSyncStatus: 'synced',
      cloudSyncError: null,
    };

    // Reconcilia o cache local com a fonte da verdade na nuvem
    await saveTabImportState(tabKey, remoteState);
    return remoteState;
  } catch (err) {
    console.warn('[sharedSpreadsheetStore] Erro ao sincronizar com Firestore, usando cache local:', err);
    return {
      ...local,
      cloudSyncStatus: 'local_only',
      cloudSyncError:
        err instanceof Error ? `Falha temporária ao ler nuvem: ${err.message}` : 'Falha na nuvem.',
    };
  }
}

/**
 * Salva a importação no cache local e no Firestore compartilhado (usando chunks e batch writes).
 */
export async function saveSharedTabImportState(
  tabKey: LocalImportTabKey,
  state: TabImportState,
  user?: SharedImportUserContext | null,
  fileName?: string | null
): Promise<{ ok: boolean; cloudSync: 'synced' | 'local_only'; error?: string }> {
  const actor = resolveUserContext(user);
  const resolvedFileName = (fileName || state.lastFileName || 'planilha.xlsx').trim();
  const summary = computeImportedSummary(state.rows, state.rows.length, tabKey);

  const localRecord: TabImportState = {
    ...state,
    tabKey,
    lastFileName: resolvedFileName,
    lastImportedAt: state.lastImportedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    importedByUid: actor.uid,
    importedByName: actor.name,
    importedByEmail: actor.email || null,
    cloudSyncStatus: isFirebaseAuthConnected() ? 'synced' : 'local_only',
    cloudSyncError: isFirebaseAuthConnected()
      ? null
      : 'Conecte com o Google para compartilhar com outros funcionários.',
  };

  // Salva primeiro no cache local para não perder os dados
  await saveTabImportState(tabKey, localRecord);

  if (!isFirebaseAuthConnected()) {
    return { ok: true, cloudSync: 'local_only' };
  }

  try {
    const chunkCount = Math.ceil(state.rows.length / CHUNK_SIZE);
    const metaRef = doc(firestore, 'internal_imports', tabKey);

    // Remove chunks antigos existentes
    try {
      const existingChunksSnap = await getDocs(
        collection(firestore, 'internal_imports', tabKey, 'chunks')
      );
      if (!existingChunksSnap.empty) {
        const deleteBatch = writeBatch(firestore);
        existingChunksSnap.forEach((c) => deleteBatch.delete(c.ref));
        await deleteBatch.commit();
      }
    } catch {
      // Ignora erro de exclusão de chunks prévios
    }

    // Salva metadados e novos chunks via batch write
    const batch = writeBatch(firestore);

    batch.set(metaRef, {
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
      chunkCount,
      lastImportedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (let i = 0; i < chunkCount; i += 1) {
      const start = i * CHUNK_SIZE;
      const end = start + CHUNK_SIZE;
      const slice = state.rows.slice(start, end);
      const chunkRef = doc(
        firestore,
        'internal_imports',
        tabKey,
        'chunks',
        `chunk_${String(i).padStart(4, '0')}`
      );
      batch.set(chunkRef, {
        tabKey,
        chunkIndex: i,
        rows: slice,
        rowCount: slice.length,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { ok: true, cloudSync: 'synced' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao gravar na nuvem';
    console.error('[sharedSpreadsheetStore] Erro ao gravar Firestore:', err);
    return { ok: true, cloudSync: 'local_only', error: msg };
  }
}

/**
 * Limpa os dados importados de uma aba tanto no cache local quanto no Firestore compartilhado.
 */
export async function clearSharedTabImportState(
  tabKey: LocalImportTabKey,
  user?: SharedImportUserContext | null
): Promise<{ ok: boolean; cloudSync: 'synced' | 'local_only' }> {
  const actor = resolveUserContext(user);

  await clearTabImportState(tabKey);

  if (!isFirebaseAuthConnected()) {
    return { ok: true, cloudSync: 'local_only' };
  }

  try {
    const metaRef = doc(firestore, 'internal_imports', tabKey);

    // Deleta os chunks da subcoleção
    const existingChunksSnap = await getDocs(
      collection(firestore, 'internal_imports', tabKey, 'chunks')
    );
    const batch = writeBatch(firestore);
    existingChunksSnap.forEach((c) => batch.delete(c.ref));

    batch.set(metaRef, {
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
      lastImportedAt: null,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return { ok: true, cloudSync: 'synced' };
  } catch (err) {
    console.warn('[sharedSpreadsheetStore] Erro ao limpar no Firestore:', err);
    return { ok: true, cloudSync: 'local_only' };
  }
}

/**
 * Conecta um listener em tempo real no documento de metadados da aba no Firestore.
 * Quando outro funcionário importar ou limpar uma planilha, atualiza os dados em tempo real.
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
        const updatedIso =
          data.updatedAt && typeof data.updatedAt.toDate === 'function'
            ? data.updatedAt.toDate().toISOString()
            : typeof data.updatedAt === 'string'
              ? data.updatedAt
              : '';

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
