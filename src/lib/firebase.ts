import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  type Auth,
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  setPersistence,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createSafeAuth(): Auth {
  const isBrowser = typeof window !== 'undefined';
  try {
    return initializeAuth(app, {
      persistence: [
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      ...(isBrowser ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
    });
  } catch {
    try {
      return getAuth(app);
    } catch {
      return initializeAuth(app, {
        persistence: inMemoryPersistence,
        ...(isBrowser ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
      });
    }
  }
}

export const auth = createSafeAuth();
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
export { browserPopupRedirectResolver };

let persistenceSetupPromise: Promise<void> | null = null;

/**
 * Garante explicitamente que a sessão do Firebase Auth seja persistida no navegador
 * (localStorage/IndexedDB -> sessionStorage -> memória) antes de qualquer login.
 */
export async function ensureAuthLocalPersistence(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!persistenceSetupPromise) {
    persistenceSetupPromise = (async () => {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch {
        try {
          await setPersistence(auth, browserSessionPersistence);
        } catch {
          // Mantém persistência já configurada pelo initializeAuth
        }
      }
    })();
  }
  await persistenceSetupPromise;
}

function createSafeFirestoreInstance(targetApp: FirebaseApp, databaseId?: string): Firestore {
  const normalizedDb = String(databaseId || '').trim();
  const useNamedDb = Boolean(normalizedDb && normalizedDb.toLowerCase() !== '(default)');
  try {
    return useNamedDb
      ? initializeFirestore(targetApp, { experimentalAutoDetectLongPolling: true }, normalizedDb)
      : initializeFirestore(targetApp, { experimentalAutoDetectLongPolling: true });
  } catch {
    return useNamedDb ? getFirestore(targetApp, normalizedDb) : getFirestore(targetApp);
  }
}

export const firestore = createSafeFirestoreInstance(app, firebaseConfig.firestoreDatabaseId);

export const connectedFirebaseSummary = {
  api_key: firebaseConfig.apiKey || '',
  auth_domain: firebaseConfig.authDomain || '',
  project_id: firebaseConfig.projectId || '',
  app_id: firebaseConfig.appId || '',
  firestore_database_id: firebaseConfig.firestoreDatabaseId || '',
};

export interface DynamicFirebaseConfigInput {
  api_key?: string;
  auth_domain?: string;
  project_id?: string;
  app_id?: string;
  firestore_database_id?: string;
}

const dynamicFirestoreCache = new Map<string, Firestore>();

export function normalizeFirestoreDatabaseId(raw?: string | null): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned || cleaned.toLowerCase() === '(default)') return '(default)';
  return cleaned;
}

/**
 * Resolve uma instância do Firestore respeitando exatamente o Project ID e o
 * Database ID configurados (incluindo bancos nomeados como ai-studio-...).
 * Reutiliza a instância padrão quando os IDs coincidem com firebase-applet-config.json.
 */
export function getFirestoreForConfig(target?: DynamicFirebaseConfigInput | null): {
  db: Firestore;
  projectId: string;
  databaseId: string;
  usesDefaultApp: boolean;
} {
  const defaultProject = (firebaseConfig.projectId || '').trim();
  const defaultDbId = normalizeFirestoreDatabaseId(firebaseConfig.firestoreDatabaseId);
  const projectId = (target?.project_id || defaultProject).trim();
  const databaseId = normalizeFirestoreDatabaseId(
    target?.firestore_database_id ?? firebaseConfig.firestoreDatabaseId
  );

  if (!projectId || (projectId === defaultProject && databaseId === defaultDbId)) {
    return {
      db: firestore,
      projectId: defaultProject,
      databaseId: defaultDbId,
      usesDefaultApp: true,
    };
  }

  const cacheKey = `${projectId}::${databaseId}::${(target?.api_key || '').trim().slice(0, 16)}`;
  const cached = dynamicFirestoreCache.get(cacheKey);
  if (cached) {
    return {
      db: cached,
      projectId,
      databaseId,
      usesDefaultApp: false,
    };
  }

  const appName = `rodaleve-cfg-${projectId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`;
  let targetApp: FirebaseApp;
  const existing = getApps().find((a) => a.name === appName);
  if (existing) {
    targetApp = existing;
  } else {
    targetApp = initializeApp(
      {
        apiKey: (target?.api_key || firebaseConfig.apiKey || '').trim(),
        authDomain: (target?.auth_domain || firebaseConfig.authDomain || `${projectId}.firebaseapp.com`).trim(),
        projectId,
        appId: (target?.app_id || firebaseConfig.appId || '').trim(),
      },
      appName
    );
  }

  const instance = createSafeFirestoreInstance(targetApp, databaseId);
  dynamicFirestoreCache.set(cacheKey, instance);
  return {
    db: instance,
    projectId,
    databaseId,
    usesDefaultApp: false,
  };
}

export function mapFirestoreErrorCodeToHttpStatus(code?: string): number {
  switch ((code || '').toLowerCase()) {
    case 'unauthenticated':
      return 401;
    case 'permission-denied':
      return 403;
    case 'not-found':
      return 404;
    case 'already-exists':
    case 'aborted':
      return 409;
    case 'invalid-argument':
    case 'failed-precondition':
      return 400;
    case 'resource-exhausted':
      return 429;
    case 'deadline-exceeded':
      return 504;
    case 'unavailable':
      return 503;
    default:
      return 0;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionCheckPromise: Promise<boolean> | null = null;

export function testFirestoreConnection(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (!connectionCheckPromise) {
    connectionCheckPromise = (async () => {
      try {
        await getDocFromServer(doc(firestore, 'test', 'connection'));
        return true;
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error('Please check your Firebase configuration.');
        }
        return false;
      }
    })();
  }
  return connectionCheckPromise;
}

if (typeof window !== 'undefined') {
  void testFirestoreConnection();
}
