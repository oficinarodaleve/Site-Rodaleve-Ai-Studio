import {
  createEmptyTabImportState,
  type ImportReportStats,
  type LocalImportTabKey,
  type TabImportState,
} from './localSpreadsheetImport.ts';

const DB_NAME = 'rodaleve_local_imports_v1';
const DB_VERSION = 2;
const STORE_NAME = 'imports_by_tab';
const QUEUE_STORE_NAME = 'pending_upload_queue_v1';
const LOCAL_STORAGE_PREFIX = 'rodaleve_local_import_';
const QUEUE_STORAGE_PREFIX = 'rodaleve_upload_queue_';

export interface PendingUploadQueueEntry {
  tabKey: LocalImportTabKey;
  fileName: string;
  candidateState: TabImportState;
  changedIndexes: number[];
  confirmedChunkIndexes: number[];
  chunksTotal: number;
  chunkHashes: string[];
  lastReport: ImportReportStats | null;
  skippedGroupHeaders?: number;
  attemptCount: number;
  nextRetryAt: string | null;
  lastError: string | null;
  lastErrorCode: string | null;
  lastHttpStatus: number;
  updatedAt: string;
  coverageMeta?: {
    periodStart: string;
    periodEnd: string;
    fileRowCount: number;
    fileDistinctOsCount: number;
  };
}

// Fallback em memória caso o navegador bloqueie IndexedDB e localStorage (ex.: navegação privada restrita ou testes Node)
const memoryFallback = new Map<LocalImportTabKey, TabImportState>();
const queueMemoryFallback = new Map<LocalImportTabKey, PendingUploadQueueEntry>();

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openImportsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'tabKey' });
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE_NAME)) {
        db.createObjectStore(QUEUE_STORE_NAME, { keyPath: 'tabKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir IndexedDB local.'));
  });
}

function readFromLocalStorageFallback(tabKey: LocalImportTabKey): TabImportState | null {
  try {
    const raw = window.localStorage?.getItem(`${LOCAL_STORAGE_PREFIX}${tabKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TabImportState>;
    if (!parsed || !Array.isArray(parsed.rows)) return null;
    return {
      tabKey,
      rows: parsed.rows,
      lastImportedAt: typeof parsed.lastImportedAt === 'string' ? parsed.lastImportedAt : null,
      lastFileName: typeof parsed.lastFileName === 'string' ? parsed.lastFileName : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      chunkHashes: Array.isArray(parsed.chunkHashes)
        ? parsed.chunkHashes.map((h) => String(h))
        : undefined,
    };
  } catch {
    return null;
  }
}

export async function loadTabImportState(tabKey: LocalImportTabKey): Promise<TabImportState> {
  if (typeof window === 'undefined') {
    return memoryFallback.get(tabKey) || createEmptyTabImportState(tabKey);
  }

  if (isIndexedDbAvailable()) {
    try {
      const db = await openImportsDb();
      const result = await new Promise<TabImportState | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(tabKey);
        req.onsuccess = () => resolve(req.result as TabImportState | undefined);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (result && Array.isArray(result.rows)) {
        memoryFallback.set(tabKey, result);
        return result;
      }
      return createEmptyTabImportState(tabKey);
    } catch {
      // Cai para fallback localStorage/memória
    }
  }

  return (
    readFromLocalStorageFallback(tabKey) ||
    memoryFallback.get(tabKey) ||
    createEmptyTabImportState(tabKey)
  );
}

export async function saveTabImportState(
  tabKey: LocalImportTabKey,
  state: TabImportState
): Promise<{ storage: 'indexeddb' | 'localstorage' | 'memory' }> {
  const record: TabImportState = {
    ...state,
    tabKey,
    updatedAt: state.updatedAt || new Date().toISOString(),
  };
  memoryFallback.set(tabKey, record);

  if (typeof window === 'undefined') {
    return { storage: 'memory' };
  }

  if (isIndexedDbAvailable()) {
    try {
      const db = await openImportsDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(record);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
        tx.onabort = () => reject(tx.error || new Error('Transação IndexedDB abortada.'));
      });
      db.close();
      return { storage: 'indexeddb' };
    } catch {
      // Cai para localStorage / memória caso IndexedDB falhe
    }
  }

  try {
    window.localStorage?.setItem(`${LOCAL_STORAGE_PREFIX}${tabKey}`, JSON.stringify(record));
    return { storage: 'localstorage' };
  } catch {
    return { storage: 'memory' };
  }
}

export async function clearTabImportState(tabKey: LocalImportTabKey): Promise<void> {
  memoryFallback.delete(tabKey);

  if (typeof window === 'undefined') return;

  if (isIndexedDbAvailable()) {
    try {
      const db = await openImportsDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(tabKey);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      db.close();
    } catch {
      // Ignora falha de limpeza no IndexedDB e garante limpeza no fallback
    }
  }

  try {
    window.localStorage?.removeItem(`${LOCAL_STORAGE_PREFIX}${tabKey}`);
  } catch {
    // Ignore storage access errors
  }
}

export async function loadPendingUploadQueue(
  tabKey: LocalImportTabKey
): Promise<PendingUploadQueueEntry | null> {
  if (typeof window === 'undefined') {
    return queueMemoryFallback.get(tabKey) || null;
  }

  if (isIndexedDbAvailable()) {
    try {
      const db = await openImportsDb();
      const result = await new Promise<PendingUploadQueueEntry | undefined>((resolve, reject) => {
        if (!db.objectStoreNames.contains(QUEUE_STORE_NAME)) {
          resolve(undefined);
          return;
        }
        const tx = db.transaction(QUEUE_STORE_NAME, 'readonly');
        const store = tx.objectStore(QUEUE_STORE_NAME);
        const req = store.get(tabKey);
        req.onsuccess = () => resolve(req.result as PendingUploadQueueEntry | undefined);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (result && result.candidateState && Array.isArray(result.candidateState.rows)) {
        queueMemoryFallback.set(tabKey, result);
        return result;
      }
      return null;
    } catch {
      // Cai para fallback localStorage/memória
    }
  }

  try {
    const raw = window.localStorage?.getItem(`${QUEUE_STORAGE_PREFIX}${tabKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as PendingUploadQueueEntry;
      if (parsed && parsed.candidateState && Array.isArray(parsed.candidateState.rows)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors
  }

  return queueMemoryFallback.get(tabKey) || null;
}

export async function savePendingUploadQueue(
  entry: PendingUploadQueueEntry
): Promise<{ storage: 'indexeddb' | 'localstorage' | 'memory' }> {
  const normalized: PendingUploadQueueEntry = {
    ...entry,
    confirmedChunkIndexes: Array.from(new Set(entry.confirmedChunkIndexes)).sort((a, b) => a - b),
    updatedAt: new Date().toISOString(),
  };
  queueMemoryFallback.set(entry.tabKey, normalized);

  if (typeof window === 'undefined') {
    return { storage: 'memory' };
  }

  if (isIndexedDbAvailable()) {
    try {
      const db = await openImportsDb();
      if (db.objectStoreNames.contains(QUEUE_STORE_NAME)) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(QUEUE_STORE_NAME, 'readwrite');
          const store = tx.objectStore(QUEUE_STORE_NAME);
          const req = store.put(normalized);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
          tx.onabort = () => reject(tx.error || new Error('Transação IndexedDB da fila abortada.'));
        });
        db.close();
        return { storage: 'indexeddb' };
      }
      db.close();
    } catch {
      // Cai para localStorage/memória
    }
  }

  try {
    window.localStorage?.setItem(
      `${QUEUE_STORAGE_PREFIX}${entry.tabKey}`,
      JSON.stringify(normalized)
    );
    return { storage: 'localstorage' };
  } catch {
    return { storage: 'memory' };
  }
}

export async function clearPendingUploadQueue(tabKey: LocalImportTabKey): Promise<void> {
  queueMemoryFallback.delete(tabKey);

  if (typeof window === 'undefined') return;

  if (isIndexedDbAvailable()) {
    try {
      const db = await openImportsDb();
      if (db.objectStoreNames.contains(QUEUE_STORE_NAME)) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(QUEUE_STORE_NAME, 'readwrite');
          const store = tx.objectStore(QUEUE_STORE_NAME);
          const req = store.delete(tabKey);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        });
      }
      db.close();
    } catch {
      // Ignora erro IndexedDB
    }
  }

  try {
    window.localStorage?.removeItem(`${QUEUE_STORAGE_PREFIX}${tabKey}`);
  } catch {
    // Ignore storage access errors
  }
}
