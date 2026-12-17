import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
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
import { OperationType, auth, firestore, handleFirestoreError } from './firebase';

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
  const user = auth.currentUser;
  return Boolean(user && user.uid && user.emailVerified);
}

export async function ensureFirestoreAdminDoc(user: AdminUser): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !fbUser.email) return;
  if (user.role === 'consultant' || user.role === 'gestor') return;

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
  if (!fbUser || !fbUser.emailVerified) return;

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
  if (!fbUser || !fbUser.emailVerified) return;

  const orderId = sanitizeFirestoreId(orderIdRaw, 'os');
  const path = `seguradoras_orders/${orderId}`;
  try {
    await deleteDoc(doc(firestore, 'seguradoras_orders', orderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncInsurerToFirestore(insurer: InsurerCompany): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const insurerId = sanitizeFirestoreId(insurer.id, 'seg');
  const path = `seguradoras_insurers/${insurerId}`;
  const ref = doc(firestore, 'seguradoras_insurers', insurerId);

  const insurerName = String(insurer.name || '').trim().slice(0, 120) || 'Seguradora';
  const updatable = {
    name: insurerName,
    entity_type: sanitizeInsurerEntityType(insurer.entity_type, insurerName),
    phone: String(insurer.phone || '').trim().slice(0, 40),
    notes: String(insurer.notes || '').trim().slice(0, 500),
    active: Boolean(insurer.active),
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

export async function syncGestorStateToFirestore(
  stateKeyRaw: string,
  payload: Record<string, unknown>,
  updatedBy = 'Gestor Rodaleve'
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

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

export function subscribeFirestoreOrders(
  onOrders: (orders: InsurerOrder[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!canUseFirestoreClientSync()) {
    return () => {};
  }

  const colRef = collection(firestore, 'seguradoras_orders');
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
      try {
        handleFirestoreError(error, OperationType.LIST, 'seguradoras_orders');
      } catch (wrappedErr) {
        if (onError) {
          onError(wrappedErr instanceof Error ? wrappedErr : new Error(String(wrappedErr)));
        }
      }
    }
  );
}
