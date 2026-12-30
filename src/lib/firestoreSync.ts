import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  AdminUser,
  InsurerChecklistMap,
  InsurerCompany,
  InsurerOrder,
} from '../types';
import {
  sanitizeChecklistMap,
  sanitizeInsurerEntityType,
  sanitizeInsurerStatus,
  sanitizeOpenedAtDate,
  sanitizeVistoriaStatus,
} from '../utils/seguradoras';
import {
  type DynamicFirebaseConfigInput,
  OperationType,
  auth,
  firestore,
  getFirestoreForConfig,
  handleFirestoreError,
  mapFirestoreErrorCodeToHttpStatus,
} from './firebase';
import { hasFirebaseStaffSession } from './staffProfiles';

function sanitizeFirestoreId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}-${Date.now()}`;
}

function toIsoString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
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

function normalizeChecklistForFirestore(checklist: InsurerChecklistMap | undefined): Record<string, Record<string, string | boolean>> {
  const clean = sanitizeChecklistMap(checklist);
  const result: Record<string, Record<string, string | boolean>> = {};
  for (const [key, val] of Object.entries(clean)) {
    if (!val) continue;
    const entry: Record<string, string | boolean> = {
      completed: Boolean(val.completed),
      completed_by: String(val.completed_by || '').slice(0, 120),
      completed_at: String(val.completed_at || '').slice(0, 60),
    };
    if (typeof val.notes === 'string' && val.notes.trim()) {
      entry.notes = val.notes.trim().slice(0, 500);
    }
    result[key] = entry;
  }
  return result;
}

export function canUseFirestoreClientSync(): boolean {
  if (typeof window === 'undefined') return false;
  return hasFirebaseStaffSession(auth.currentUser);
}

export async function ensureFirestoreAdminDoc(user: AdminUser): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !fbUser.email) return;
  if (user.role === 'consultant' || user.role === 'gestor' || user.role === 'mecanico') return;

  const uid = sanitizeFirestoreId(fbUser.uid, 'admin');
  const path = `admins/${uid}`;
  const ref = doc(firestore, 'admins', uid);

  try {
    const snap = await getDoc(ref);
    const normalizedRole = user.role === 'superadmin' ? 'superadmin' : 'admin';
    const normalizedName = String(user.name || fbUser.displayName || 'Administrador')
      .trim()
      .slice(0, 120) || 'Administrador';
    const normalizedEmail = String(fbUser.email || user.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 180);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        email: normalizedEmail,
        name: normalizedName,
        role: normalizedRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email: normalizedEmail,
        name: normalizedName,
        role: normalizedRole,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    // Regra de bootstrap permite apenas e-mails autorizados; falhas são tratadas de forma rastreável
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncOrderToFirestore(order: InsurerOrder): Promise<void> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) return;

  const orderId = sanitizeFirestoreId(order.id, 'os');
  const path = `seguradoras_orders/${orderId}`;
  const ref = doc(firestore, 'seguradoras_orders', orderId);

  const updatable = {
    os_number: String(order.os_number || '').trim().slice(0, 60) || '-',
    plate: String(order.plate || '').trim().slice(0, 12) || '-',
    bike_model: String(order.bike_model || '').trim().slice(0, 120),
    customer_name: String(order.customer_name || '').trim().slice(0, 140) || 'Cliente',
    whatsapp: String(order.whatsapp || '').trim().slice(0, 40),
    insurer_name: String(order.insurer_name || '').trim().slice(0, 120) || 'Porto Seguro',
    insurer_type: sanitizeInsurerEntityType(order.insurer_type, order.insurer_name),
    consultant_username: String(order.consultant_username || '').trim().slice(0, 80),
    consultant_name: String(order.consultant_name || '').trim().slice(0, 120),
    status: sanitizeInsurerStatus(order.status),
    vistoria_status: sanitizeVistoriaStatus(order.vistoria_status),
    notes: String(order.notes || '').trim().slice(0, 2000),
    checklist: normalizeChecklistForFirestore(order.checklist),
    opened_at: sanitizeOpenedAtDate(order.opened_at, order.created_at),
    closed_at: String(order.closed_at || '').trim().slice(0, 60),
    updated_by: String(order.updated_by || fbUser.displayName || fbUser.email || 'Admin')
      .trim()
      .slice(0, 120),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: orderId,
        ...updatable,
        ownerUid: fbUser.uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, updatable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteOrderFromFirestore(orderIdRaw: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser)) return;

  const orderId = sanitizeFirestoreId(orderIdRaw, 'os');
  const path = `seguradoras_orders/${orderId}`;
  try {
    await deleteDoc(doc(firestore, 'seguradoras_orders', orderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface FirestoreInsurerCatalogEntry extends InsurerCompany {
  deleted?: boolean;
}

const DEFAULT_SEED_ID_SET_CACHE: { ids: Set<string> | null } = { ids: null };

export function mergeCloudInsurerCatalogWithSeed(
  cloudDocs: FirestoreInsurerCatalogEntry[],
  seedList: ReadonlyArray<{
    id: string;
    name: string;
    entity_type: InsurerCompany['entity_type'];
    sort_order: number;
  }>
): InsurerCompany[] {
  const seedIds = new Set(seedList.map((s) => s.id));
  DEFAULT_SEED_ID_SET_CACHE.ids = seedIds;
  const nowIso = new Date().toISOString();
  const byId = new Map<string, InsurerCompany>();
  const deletedIds = new Set<string>();

  for (const seed of seedList) {
    byId.set(seed.id, {
      id: seed.id,
      name: seed.name,
      entity_type: seed.entity_type,
      phone: '',
      notes: '',
      active: true,
      sort_order: seed.sort_order,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  for (const docItem of cloudDocs) {
    const cleanId = sanitizeFirestoreId(docItem.id, 'seg');
    if (docItem.deleted === true) {
      deletedIds.add(cleanId);
      byId.delete(cleanId);
      continue;
    }
    deletedIds.delete(cleanId);
    const seedFallback = byId.get(cleanId);
    byId.set(cleanId, {
      id: cleanId,
      name: String(docItem.name || seedFallback?.name || cleanId).trim(),
      entity_type: sanitizeInsurerEntityType(docItem.entity_type, docItem.name),
      phone: String(docItem.phone || ''),
      notes: String(docItem.notes || ''),
      active: Boolean(docItem.active),
      sort_order:
        typeof docItem.sort_order === 'number' && Number.isFinite(docItem.sort_order)
          ? docItem.sort_order
          : (seedFallback?.sort_order ?? 999),
      created_at: docItem.created_at || seedFallback?.created_at || nowIso,
      updated_at: docItem.updated_at || nowIso,
    });
  }

  // Deduplica caso exista um registro antigo na nuvem com mesmo nome normalizado de um seed não deletado
  const byNormName = new Map<string, InsurerCompany>();
  for (const item of byId.values()) {
    const normKey = item.name
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');
    const prev = byNormName.get(normKey);
    if (!prev) {
      byNormName.set(normKey, item);
      continue;
    }
    // Prefere o item vindo explicitamente da nuvem (não-seed) ou o com id canônico
    const prevIsSeed = seedIds.has(prev.id) && !cloudDocs.some((d) => d.id === prev.id);
    const curIsSeed = seedIds.has(item.id) && !cloudDocs.some((d) => d.id === item.id);
    if (prevIsSeed && !curIsSeed) {
      byNormName.set(normKey, item);
    } else if (!prevIsSeed && !curIsSeed && seedIds.has(item.id) && !seedIds.has(prev.id)) {
      byNormName.set(normKey, item);
    }
  }

  return Array.from(byNormName.values())
    .filter((item) => !deletedIds.has(item.id))
    .sort((a, b) => {
      if (a.entity_type !== b.entity_type) {
        return a.entity_type === 'Associação' ? -1 : 1;
      }
      return a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR');
    });
}

export async function syncInsurerToFirestore(
  insurer: InsurerCompany,
  opts?: { deleted?: boolean }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) return;

  const insurerId = sanitizeFirestoreId(insurer.id, 'seg');
  const path = `seguradoras_insurers/${insurerId}`;
  const ref = doc(firestore, 'seguradoras_insurers', insurerId);

  const insurerName = String(insurer.name || '').trim().slice(0, 120) || 'Seguradora';
  const isDeleted = opts?.deleted === true;
  const updatable = {
    name: insurerName,
    entity_type: sanitizeInsurerEntityType(insurer.entity_type, insurerName),
    phone: String(insurer.phone || '').trim().slice(0, 40),
    notes: String(insurer.notes || '').trim().slice(0, 500),
    active: isDeleted ? false : Boolean(insurer.active),
    deleted: isDeleted,
    sort_order: Math.max(0, Math.min(9999, Number(insurer.sort_order) || 0)),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: insurerId,
        ...updatable,
        ownerUid: fbUser.uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, updatable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteInsurerFromFirestore(
  insurer: InsurerCompany | { id: string; name?: string; entity_type?: InsurerCompany['entity_type']; sort_order?: number },
  isSeedItem: boolean
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) return;

  const insurerId = sanitizeFirestoreId(insurer.id, 'seg');
  const path = `seguradoras_insurers/${insurerId}`;
  try {
    if (isSeedItem) {
      await syncInsurerToFirestore(
        {
          id: insurerId,
          name: insurer.name || insurerId,
          entity_type: insurer.entity_type || 'Seguradora',
          phone: '',
          notes: '',
          active: false,
          sort_order: insurer.sort_order ?? 999,
        },
        { deleted: true }
      );
    } else {
      await deleteDoc(doc(firestore, 'seguradoras_insurers', insurerId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeFirestoreInsurers(
  onInsurers: (docs: FirestoreInsurerCatalogEntry[]) => void,
  onError?: (err: Error, meta?: { code?: string; httpStatus?: number; rawMessage: string }) => void,
  fbConfig?: DynamicFirebaseConfigInput | null
): () => void {
  if (!canUseFirestoreClientSync()) {
    return () => {};
  }

  let targetDb = firestore;
  try {
    targetDb = getFirestoreForConfig(fbConfig).db;
  } catch {
    targetDb = firestore;
  }

  const colRef = collection(targetDb, 'seguradoras_insurers');
  const q = query(colRef, limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: FirestoreInsurerCatalogEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const updatedIso = toIsoString(d.updatedAt, new Date().toISOString());
        const createdIso = toIsoString(d.createdAt, updatedIso);
        const name = String(d.name || docSnap.id).trim();
        return {
          id: String(d.id || docSnap.id),
          name,
          entity_type: sanitizeInsurerEntityType(d.entity_type, name),
          phone: String(d.phone || ''),
          notes: String(d.notes || ''),
          active: Boolean(d.active),
          deleted: d.deleted === true,
          sort_order: Number.isFinite(Number(d.sort_order)) ? Number(d.sort_order) : 999,
          created_at: createdIso,
          updated_at: updatedIso,
        };
      });
      onInsurers(items);
    },
    (error) => {
      const fbErr = error as { code?: string; message?: string };
      const code = String(fbErr?.code || 'unknown');
      const httpStatus = mapFirestoreErrorCodeToHttpStatus(code) || undefined;
      const rawMessage = error instanceof Error ? error.message : String(error);
      if (onError) {
        onError(error instanceof Error ? error : new Error(rawMessage), {
          code,
          httpStatus,
          rawMessage,
        });
      }
    }
  );
}

export async function syncGestorStateToFirestore(
  stateKeyRaw: string,
  payload: Record<string, unknown>,
  updatedBy = 'Gestor Rodaleve'
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) return;

  const stateId = sanitizeFirestoreId(stateKeyRaw, 'state');
  const path = `gestor_sync_state/${stateId}`;
  const ref = doc(firestore, 'gestor_sync_state', stateId);

  const updatable = {
    payload,
    updated_by: String(updatedBy || 'Gestor Rodaleve').trim().slice(0, 120),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        state_key: stateId,
        ...updatable,
        ownerUid: fbUser.uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, updatable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface FirestoreConnectionTestResult {
  ok: boolean;
  mode: 'client_rw' | 'unauthenticated' | 'config_invalid' | 'error';
  needsAuth?: boolean;
  projectId: string;
  databaseId: string;
  path: string;
  httpStatus?: number;
  errorCode?: string;
  latencyMs: number;
  testedAt: string;
  message: string;
  rawError?: string;
}

/**
 * Executa uma escrita e leitura real diretamente do servidor Firestore
 * (gestor_sync_state/connection_health) respeitando Project ID e Database ID configurados.
 */
export async function testFirestoreReadWriteConnection(
  fbConfig?: DynamicFirebaseConfigInput | null,
  updatedBy = 'Gestor Rodaleve'
): Promise<FirestoreConnectionTestResult> {
  const testedAt = new Date().toISOString();
  const path = 'gestor_sync_state/connection_health';
  const startedAt = Date.now();

  const rawProject = String(fbConfig?.project_id || '').trim();
  const rawDbId = String(fbConfig?.firestore_database_id || '').trim();
  if (!rawProject || !rawDbId) {
    return {
      ok: false,
      mode: 'config_invalid',
      projectId: rawProject,
      databaseId: rawDbId,
      path,
      httpStatus: 400,
      errorCode: 'invalid-argument',
      latencyMs: 0,
      testedAt,
      message: 'Preencha Project ID, Web API Key e Firestore Database ID antes de testar.',
    };
  }

  let resolved: ReturnType<typeof getFirestoreForConfig>;
  try {
    resolved = getFirestoreForConfig(fbConfig);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      mode: 'config_invalid',
      projectId: rawProject,
      databaseId: rawDbId,
      path,
      httpStatus: 400,
      errorCode: 'init-error',
      latencyMs: Date.now() - startedAt,
      testedAt,
      message: `Falha ao inicializar Firebase SDK para "${rawProject}" / "${rawDbId}": ${rawMsg}`,
      rawError: rawMsg,
    };
  }

  const fbUser = auth.currentUser;
  if (!resolved.usesDefaultApp) {
    return {
      ok: false,
      mode: 'unauthenticated',
      needsAuth: true,
      projectId: resolved.projectId,
      databaseId: resolved.databaseId,
      path,
      latencyMs: Date.now() - startedAt,
      testedAt,
      message: `O projeto "${resolved.projectId}" difere da sessão Google ativa do app. Verificando via REST...`,
    };
  }

  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    return {
      ok: false,
      mode: 'unauthenticated',
      needsAuth: true,
      projectId: resolved.projectId,
      databaseId: resolved.databaseId,
      path,
      latencyMs: Date.now() - startedAt,
      testedAt,
      message:
        'Sessão Firebase (Google ou E-mail/Senha) não está ativa neste navegador. Verificando acessibilidade do banco via REST...',
    };
  }

  const ref = doc(resolved.db, 'gestor_sync_state', 'connection_health');
  try {
    const existingSnap = await getDocFromServer(ref);
    const payload = {
      probe: 'health_check',
      project_id: resolved.projectId,
      database_id: resolved.databaseId,
      checked_at: testedAt,
    };
    const safeUpdatedBy = String(updatedBy || fbUser.displayName || fbUser.email || 'Admin')
      .trim()
      .slice(0, 120);

    if (!existingSnap.exists()) {
      await setDoc(ref, {
        state_key: 'connection_health',
        payload,
        updated_by: safeUpdatedBy,
        ownerUid: fbUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        payload,
        updated_by: safeUpdatedBy,
        updatedAt: serverTimestamp(),
      });
    }

    // Releitura obrigatória direto do servidor para confirmar persistência real
    const verifySnap = await getDocFromServer(ref);
    if (!verifySnap.exists()) {
      throw new Error('Documento de verificação não encontrado após escrita no servidor.');
    }

    const latencyMs = Date.now() - startedAt;
    const msg = `Escrita e leitura reais validadas no Firestore (HTTP 200 · ${resolved.projectId} / ${resolved.databaseId} · ${latencyMs}ms).`;
    console.info('[Firestore Health Check OK]', {
      projectId: resolved.projectId,
      databaseId: resolved.databaseId,
      path,
      latencyMs,
      checkedAt: testedAt,
    });
    return {
      ok: true,
      mode: 'client_rw',
      projectId: resolved.projectId,
      databaseId: resolved.databaseId,
      path,
      httpStatus: 200,
      latencyMs,
      testedAt,
      message: msg,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const fbErr = err as { code?: string; message?: string };
    const code = String(fbErr?.code || 'unknown');
    const rawMsg = err instanceof Error ? err.message : String(err);
    const httpStatus = mapFirestoreErrorCodeToHttpStatus(code) || 500;

    let friendlyReason = rawMsg;
    if (code === 'permission-denied') {
      friendlyReason = `Permissão negada pelas regras do Firestore (HTTP 403 · permission-denied). Confirme se o e-mail "${fbUser.email}" é administrador autorizado em firestore.rules.`;
    } else if (code === 'not-found') {
      friendlyReason = `Banco Firestore "${resolved.databaseId}" não encontrado no projeto "${resolved.projectId}" (HTTP 404 · not-found).`;
    } else if (code === 'unauthenticated') {
      friendlyReason = `Autenticação expirada no Firebase Auth (HTTP 401 · unauthenticated). Faça login novamente com Google.`;
    } else if (code === 'resource-exhausted') {
      friendlyReason = `Cota diária do Firestore excedida (HTTP 429 · resource-exhausted).`;
    } else if (code === 'unavailable' || /client is offline/i.test(rawMsg)) {
      friendlyReason = `Firestore indisponível ou cliente offline (HTTP 503 · unavailable). Verifique a conexão e a configuração do banco.`;
    }

    console.error('[Firestore Health Check ERROR]', {
      httpStatus,
      code,
      projectId: resolved.projectId,
      databaseId: resolved.databaseId,
      path,
      userEmail: fbUser.email,
      rawError: rawMsg,
    });

    return {
      ok: false,
      mode: 'error',
      projectId: resolved.projectId,
      databaseId: resolved.databaseId,
      path,
      httpStatus,
      errorCode: code,
      latencyMs,
      testedAt,
      message: friendlyReason,
      rawError: rawMsg,
    };
  }
}

export function subscribeFirestoreOrders(
  onOrders: (orders: InsurerOrder[]) => void,
  onError?: (err: Error, meta?: { code?: string; httpStatus?: number; rawMessage: string }) => void,
  fbConfig?: DynamicFirebaseConfigInput | null
): () => void {
  if (!canUseFirestoreClientSync()) {
    return () => {};
  }

  let targetDb = firestore;
  try {
    targetDb = getFirestoreForConfig(fbConfig).db;
  } catch {
    targetDb = firestore;
  }

  const colRef = collection(targetDb, 'seguradoras_orders');
  const q = query(colRef, orderBy('updatedAt', 'desc'), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const orders: InsurerOrder[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const updatedIso = toIsoString(d.updatedAt, new Date().toISOString());
        const createdIso = toIsoString(d.createdAt, updatedIso);
        return {
          id: String(d.id || docSnap.id),
          os_number: String(d.os_number || ''),
          plate: String(d.plate || ''),
          bike_model: String(d.bike_model || ''),
          customer_name: String(d.customer_name || ''),
          whatsapp: String(d.whatsapp || ''),
          insurer_name: String(d.insurer_name || ''),
          insurer_type: sanitizeInsurerEntityType(d.insurer_type, String(d.insurer_name || '')),
          consultant_username: String(d.consultant_username || ''),
          consultant_name: String(d.consultant_name || ''),
          status: sanitizeInsurerStatus(d.status),
          vistoria_status: sanitizeVistoriaStatus(d.vistoria_status),
          notes: String(d.notes || ''),
          checklist: sanitizeChecklistMap(d.checklist),
          opened_at: sanitizeOpenedAtDate(d.opened_at, createdIso),
          closed_at: String(d.closed_at || ''),
          created_at: createdIso,
          updated_at: updatedIso,
          updated_by: String(d.updated_by || ''),
        };
      });
      onOrders(orders);
    },
    (error) => {
      const fbErr = error as { code?: string; message?: string };
      const code = String(fbErr?.code || 'unknown');
      const httpStatus = mapFirestoreErrorCodeToHttpStatus(code) || undefined;
      const rawMessage = error instanceof Error ? error.message : String(error);
      try {
        handleFirestoreError(error, OperationType.LIST, 'seguradoras_orders');
      } catch (wrappedErr) {
        if (onError) {
          onError(wrappedErr instanceof Error ? wrappedErr : new Error(rawMessage), {
            code,
            httpStatus,
            rawMessage,
          });
        }
      }
    }
  );
}
