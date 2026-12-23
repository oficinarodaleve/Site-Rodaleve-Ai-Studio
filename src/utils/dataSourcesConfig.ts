import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, firestore } from '../lib/firebase.ts';
import { hasFirebaseStaffSession } from '../lib/staffProfiles.ts';

export type TabDataSourceMode = 'import' | 'api';
export type InternalTabKey = 'box' | 'relatorio' | 'seguradoras';

export interface DataSourcesConfig {
  box: TabDataSourceMode;
  relatorio: TabDataSourceMode;
  seguradoras: TabDataSourceMode;
  updatedAt?: string;
  updatedByUid?: string;
  updatedByName?: string;
}

export const DEFAULT_DATA_SOURCES_CONFIG: DataSourcesConfig = {
  box: 'import',
  relatorio: 'import',
  seguradoras: 'import',
};

export const DATA_SOURCES_STORAGE_KEY = 'rodaleve_data_sources_config_v1';
export const DATA_SOURCES_CHANGED_EVENT = 'rodaleve-data-sources-changed';

export function sanitizeDataSourceMode(raw: unknown): TabDataSourceMode {
  return raw === 'api' ? 'api' : 'import';
}

export function readLocalDataSourcesConfig(): DataSourcesConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_DATA_SOURCES_CONFIG };
  try {
    const raw = window.localStorage?.getItem(DATA_SOURCES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DATA_SOURCES_CONFIG };
    const parsed = JSON.parse(raw) as Partial<DataSourcesConfig>;
    return {
      box: sanitizeDataSourceMode(parsed.box),
      relatorio: sanitizeDataSourceMode(parsed.relatorio),
      seguradoras: sanitizeDataSourceMode(parsed.seguradoras),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
      updatedByUid: typeof parsed.updatedByUid === 'string' ? parsed.updatedByUid : undefined,
      updatedByName: typeof parsed.updatedByName === 'string' ? parsed.updatedByName : undefined,
    };
  } catch {
    return { ...DEFAULT_DATA_SOURCES_CONFIG };
  }
}

export function saveLocalDataSourcesConfig(config: DataSourcesConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(DATA_SOURCES_STORAGE_KEY, JSON.stringify(config));
    window.dispatchEvent(
      new CustomEvent<DataSourcesConfig>(DATA_SOURCES_CHANGED_EVENT, { detail: config })
    );
  } catch {
    // Ignore storage quota or access issues
  }
}

/**
 * Carrega a configuração de fonte de dados:
 * 1. Retorna o cache local imediatamente.
 * 2. Se autenticado no Firebase, sincroniza com Firestore (/internal_config/data_sources).
 */
export async function loadDataSourcesConfig(): Promise<DataSourcesConfig> {
  const local = readLocalDataSourcesConfig();

  const user = auth.currentUser;
  if (!hasFirebaseStaffSession(user)) {
    return local;
  }

  try {
    const ref = doc(firestore, 'internal_config', 'data_sources');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const remoteConfig: DataSourcesConfig = {
        box: sanitizeDataSourceMode(data.box),
        relatorio: sanitizeDataSourceMode(data.relatorio),
        seguradoras: sanitizeDataSourceMode(data.seguradoras),
        updatedAt:
          data.updatedAt && typeof data.updatedAt.toDate === 'function'
            ? data.updatedAt.toDate().toISOString()
            : typeof data.updatedAt === 'string'
              ? data.updatedAt
              : new Date().toISOString(),
        updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : undefined,
        updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : undefined,
      };
      saveLocalDataSourcesConfig(remoteConfig);
      return remoteConfig;
    }
  } catch {
    // Mantém configuração local se a rede ou o Firestore não responderem
  }

  return local;
}

/**
 * Salva a configuração de fonte de dados no Firestore (se autenticado) e no cache local.
 */
export async function saveDataSourcesConfig(
  next: Partial<DataSourcesConfig>,
  user?: { uid?: string; name?: string; email?: string }
): Promise<DataSourcesConfig> {
  const current = readLocalDataSourcesConfig();
  const merged: DataSourcesConfig = {
    box: next.box ? sanitizeDataSourceMode(next.box) : current.box,
    relatorio: next.relatorio ? sanitizeDataSourceMode(next.relatorio) : current.relatorio,
    seguradoras: next.seguradoras
      ? sanitizeDataSourceMode(next.seguradoras)
      : current.seguradoras,
    updatedAt: new Date().toISOString(),
    updatedByUid: user?.uid || auth.currentUser?.uid || current.updatedByUid,
    updatedByName:
      user?.name ||
      auth.currentUser?.displayName ||
      user?.email ||
      auth.currentUser?.email ||
      current.updatedByName ||
      'Funcionário',
  };

  saveLocalDataSourcesConfig(merged);

  const fbUser = auth.currentUser;
  if (hasFirebaseStaffSession(fbUser) && fbUser) {
    try {
      const ref = doc(firestore, 'internal_config', 'data_sources');
      await setDoc(
        ref,
        {
          configId: 'data_sources',
          box: merged.box,
          relatorio: merged.relatorio,
          seguradoras: merged.seguradoras,
          updatedByUid: merged.updatedByUid || fbUser.uid,
          updatedByName: merged.updatedByName || fbUser.displayName || 'Funcionário',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('[dataSourcesConfig] Falha ao persistir no Firestore, mantido em cache local:', err);
    }
  }

  return merged;
}

/**
 * Inscreve um listener para receber mudanças de fonte de dados em tempo real
 * (tanto via eventos de janela local/storage quanto via Firestore onSnapshot quando conectado).
 */
export function subscribeDataSourcesConfig(
  onUpdate: (config: DataSourcesConfig) => void
): () => void {
  const handleLocalEvent = (e: Event) => {
    const detail = (e as CustomEvent<DataSourcesConfig>).detail;
    if (detail) {
      onUpdate(detail);
    } else {
      onUpdate(readLocalDataSourcesConfig());
    }
  };

  const handleStorage = (e: StorageEvent) => {
    if (e.key === DATA_SOURCES_STORAGE_KEY) {
      onUpdate(readLocalDataSourcesConfig());
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(DATA_SOURCES_CHANGED_EVENT, handleLocalEvent);
    window.addEventListener('storage', handleStorage);
  }

  let unsubFirestore: (() => void) | null = null;
  const user = auth.currentUser;
  if (hasFirebaseStaffSession(user)) {
    try {
      const ref = doc(firestore, 'internal_config', 'data_sources');
      unsubFirestore = onSnapshot(
        ref,
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          const remote: DataSourcesConfig = {
            box: sanitizeDataSourceMode(data.box),
            relatorio: sanitizeDataSourceMode(data.relatorio),
            seguradoras: sanitizeDataSourceMode(data.seguradoras),
            updatedAt:
              data.updatedAt && typeof data.updatedAt.toDate === 'function'
                ? data.updatedAt.toDate().toISOString()
                : typeof data.updatedAt === 'string'
                  ? data.updatedAt
                  : undefined,
            updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : undefined,
            updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : undefined,
          };
          saveLocalDataSourcesConfig(remote);
          onUpdate(remote);
        },
        () => {
          // Erros de permissão/rede não quebram o listener local
        }
      );
    } catch {
      // Ignora erro de subscrição remota
    }
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener(DATA_SOURCES_CHANGED_EVENT, handleLocalEvent);
      window.removeEventListener('storage', handleStorage);
    }
    if (unsubFirestore) {
      unsubFirestore();
    }
  };
}
