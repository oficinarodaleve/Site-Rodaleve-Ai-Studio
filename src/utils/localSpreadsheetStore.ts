import {
  createEmptyTabImportState,
  type LocalImportTabKey,
  type TabImportState,
} from './localSpreadsheetImport.ts';

const DB_NAME = 'rodaleve_local_imports_v1';
const DB_VERSION = 1;
const STORE_NAME = 'imports_by_tab';
const LOCAL_STORAGE_PREFIX = 'rodaleve_local_import_';

// Fallback em memória caso o navegador bloqueie IndexedDB e localStorage (ex.: navegação privada restrita)
const memoryFallback = new Map<LocalImportTabKey, TabImportState>();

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
    };
  } catch {
    return null;
  }
}

export async function loadTabImportState(tabKey: LocalImportTabKey): Promise<TabImportState> {
  if (typeof window === 'undefined') {
    return createEmptyTabImportState(tabKey);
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
    updatedAt: new Date().toISOString(),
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
