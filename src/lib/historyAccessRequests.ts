import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, firestore } from './firebase';
import { isGestorOrAdminRole, type StaffRole } from './staffProfiles';
import type { LocalImportTabKey } from '../utils/localSpreadsheetImport';
import {
  HISTORY_ACCESS_DEFAULT_HOURS,
  type HistoryAccessRequestDoc,
  type HistoryAccessRequestStatus,
} from '../utils/historyWindow';
import { formatFirestoreErrorDetails, withTimeout } from '../utils/sharedSpreadsheetStore';

const COLLECTION_NAME = 'history_access_requests';

function toIsoString(val: unknown): string | null {
  if (typeof val === 'string' && val.trim()) return val.trim();
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

function mapDocToRequest(id: string, data: Record<string, unknown>): HistoryAccessRequestDoc | null {
  const tabKey =
    data.tabKey === 'box' || data.tabKey === 'relatorio' || data.tabKey === 'seguradoras'
      ? data.tabKey
      : null;
  const status: HistoryAccessRequestStatus =
    data.status === 'approved' || data.status === 'denied' ? data.status : 'pending';
  const roleRaw = String(data.requesterRole || 'consultant');
  const requesterRole: StaffRole =
    roleRaw === 'superadmin' || roleRaw === 'admin' || roleRaw === 'gestor' || roleRaw === 'mecanico'
      ? roleRaw
      : 'consultant';

  if (!tabKey || !data.periodStart || !data.periodEnd || !data.requesterUid) return null;

  return {
    requestId: id,
    tabKey,
    periodStart: String(data.periodStart),
    periodEnd: String(data.periodEnd),
    requesterUid: String(data.requesterUid),
    requesterName: String(data.requesterName || data.requesterEmail || 'Funcionário'),
    requesterEmail: String(data.requesterEmail || ''),
    requesterRole,
    reason: typeof data.reason === 'string' ? data.reason : undefined,
    status,
    reviewedByUid: typeof data.reviewedByUid === 'string' ? data.reviewedByUid : undefined,
    reviewedByName: typeof data.reviewedByName === 'string' ? data.reviewedByName : undefined,
    reviewedByEmail: typeof data.reviewedByEmail === 'string' ? data.reviewedByEmail : undefined,
    reviewedAt: typeof data.reviewedAt === 'string' ? data.reviewedAt : undefined,
    expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function subscribeHistoryAccessRequests(params: {
  tabKey?: LocalImportTabKey;
  isGestorOrAdmin: boolean;
  currentUid?: string | null;
  onUpdate: (requests: HistoryAccessRequestDoc[]) => void;
  onError?: (message: string, code: string) => void;
}): () => void {
  const uid = params.currentUid || auth.currentUser?.uid || '';
  if (!auth.currentUser || !uid) {
    params.onUpdate([]);
    return () => {};
  }

  try {
    const colRef = collection(firestore, COLLECTION_NAME);
    const constraints = params.isGestorOrAdmin
      ? [limit(60)]
      : [where('requesterUid', '==', uid), limit(30)];
    const q = query(colRef, ...constraints);

    return onSnapshot(
      q,
      (snap) => {
        const list: HistoryAccessRequestDoc[] = [];
        snap.forEach((docSnap) => {
          const parsed = mapDocToRequest(docSnap.id, docSnap.data() as Record<string, unknown>);
          if (!parsed) return;
          if (params.tabKey && parsed.tabKey !== params.tabKey) return;
          list.push(parsed);
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        params.onUpdate(list);
      },
      (err) => {
        const details = formatFirestoreErrorDetails(err, 'leitura');
        params.onError?.(details.message, details.code);
      }
    );
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'leitura');
    params.onError?.(details.message, details.code);
    return () => {};
  }
}

export async function createHistoryAccessRequest(input: {
  tabKey: LocalImportTabKey;
  periodStart: string;
  periodEnd: string;
  reason?: string;
  requesterName?: string;
  requesterEmail?: string;
  requesterRole?: string | null;
}): Promise<{ ok: true; requestId: string } | { ok: false; error: string }> {
  const fbUser = auth.currentUser;
  if (!fbUser?.uid || !fbUser.email) {
    return {
      ok: false,
      error: 'Conecte sua conta Google ou E-mail/Senha (Firebase Auth) para registrar a solicitação.',
    };
  }

  const start = input.periodStart <= input.periodEnd ? input.periodStart : input.periodEnd;
  const end = input.periodStart <= input.periodEnd ? input.periodEnd : input.periodStart;
  const requestId = `req_${input.tabKey}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const roleRaw = String(input.requesterRole || 'consultant');
  const requesterRole: StaffRole =
    roleRaw === 'superadmin' || roleRaw === 'admin' || roleRaw === 'gestor' || roleRaw === 'mecanico'
      ? roleRaw
      : 'consultant';
  const cleanReason = (input.reason || '').trim().slice(0, 400);

  try {
    const ref = doc(firestore, COLLECTION_NAME, requestId);
    const payload: Record<string, unknown> = {
      requestId,
      tabKey: input.tabKey,
      periodStart: start,
      periodEnd: end,
      requesterUid: fbUser.uid,
      requesterName: (input.requesterName || fbUser.displayName || fbUser.email).trim().slice(0, 120),
      requesterEmail: (input.requesterEmail || fbUser.email).trim().toLowerCase().slice(0, 180),
      requesterRole,
      ...(cleanReason ? { reason: cleanReason } : {}),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await withTimeout(setDoc(ref, payload), 15_000, 'criação de solicitação de histórico');
    return { ok: true, requestId };
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'gravação');
    return { ok: false, error: details.message };
  }
}

export async function reviewHistoryAccessRequest(input: {
  requestId: string;
  decision: 'approved' | 'denied';
  reviewerName?: string;
  reviewerEmail?: string;
  reviewerRole?: string | null;
  durationHours?: number;
}): Promise<{ ok: true; expiresAt?: string } | { ok: false; error: string }> {
  const fbUser = auth.currentUser;
  if (!fbUser?.uid || !fbUser.email) {
    return { ok: false, error: 'Sessão Firebase Auth necessária para aprovar/negar solicitações.' };
  }
  if (input.reviewerRole && !isGestorOrAdminRole(input.reviewerRole)) {
    return { ok: false, error: 'Apenas Gestores e Administradores podem liberar acesso ao histórico antigo.' };
  }

  const now = new Date();
  const hours = Math.max(1, Math.min(168, input.durationHours ?? HISTORY_ACCESS_DEFAULT_HOURS));
  const expiresAt =
    input.decision === 'approved'
      ? new Date(now.getTime() + hours * 3600_000).toISOString()
      : undefined;

  try {
    const ref = doc(firestore, COLLECTION_NAME, input.requestId);
    const updatePayload: Record<string, unknown> = {
      status: input.decision,
      reviewedByUid: fbUser.uid,
      reviewedByName: (input.reviewerName || fbUser.displayName || fbUser.email).trim().slice(0, 120),
      reviewedByEmail: (input.reviewerEmail || fbUser.email).trim().toLowerCase().slice(0, 180),
      reviewedAt: now.toISOString(),
      updatedAt: serverTimestamp(),
      ...(expiresAt ? { expiresAt } : { expiresAt: '' }),
    };
    await withTimeout(updateDoc(ref, updatePayload), 15_000, 'revisão de solicitação de histórico');
    return { ok: true, expiresAt };
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'gravação');
    return { ok: false, error: details.message };
  }
}

export async function deleteHistoryAccessRequest(requestId: string): Promise<boolean> {
  try {
    await withTimeout(deleteDoc(doc(firestore, COLLECTION_NAME, requestId)), 15_000, 'remoção de solicitação');
    return true;
  } catch {
    return false;
  }
}
