import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  firestore,
  mapFirestoreErrorCodeToHttpStatus,
} from './firebase.ts';
import { hasFirebaseStaffSession } from './staffProfiles.ts';
import type {
  InsurerChecklistMap,
  InsurerOrder,
  VistoriaComplementarStatus,
} from '../types.ts';
import { buildSeguradoraChecklistDocId } from '../utils/localSpreadsheetAdapters.ts';
import { VISTORIA_STATUS_OPTIONS } from '../utils/seguradoras.ts';
import {
  enqueueOfflineMutation,
  isOfflineOrQuotaError,
} from './offlineMutationQueue.ts';

const CHECKLIST_COLLECTION = 'seguradoras_checklists';
const WRITE_TIMEOUT_MS = 18_000;

export interface SeguradoraChecklistRecord {
  checklistId: string;
  os_number: string;
  plate: string;
  checklist: InsurerChecklistMap;
  vistoria_status: VistoriaComplementarStatus;
  updatedByUid: string;
  updatedByName: string;
  updatedByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface SeguradoraChecklistActor {
  uid?: string | null;
  name?: string | null;
  email?: string | null;
}

export interface SaveChecklistResult {
  ok: boolean;
  checklistId: string;
  error?: string;
  errorCode?: string;
  httpStatus?: number;
  record?: SeguradoraChecklistRecord;
}

function timestampToIso(value: unknown, fallbackIso: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return fallbackIso;
    }
  }
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  return fallbackIso;
}

function sanitizeVistoriaStatus(raw: unknown): VistoriaComplementarStatus {
  const str = typeof raw === 'string' ? raw.trim() : '';
  return (VISTORIA_STATUS_OPTIONS as readonly string[]).includes(str)
    ? (str as VistoriaComplementarStatus)
    : 'Não necessária';
}

function sanitizeChecklistForFirestore(checklist: InsurerChecklistMap): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  if (!checklist || typeof checklist !== 'object') return cleaned;

  for (const [stepKey, stepState] of Object.entries(checklist)) {
    if (!stepState || typeof stepState !== 'object') continue;
    const entry: Record<string, unknown> = {
      completed: Boolean(stepState.completed),
      completed_by: String(stepState.completed_by || '').trim().slice(0, 120),
      completed_at: String(stepState.completed_at || '').trim().slice(0, 60),
    };
    if (stepState.completed_by_uid) {
      entry.completed_by_uid = String(stepState.completed_by_uid).trim().slice(0, 128);
    }
    if (stepState.completed_by_email) {
      entry.completed_by_email = String(stepState.completed_by_email).trim().slice(0, 180);
    }
    if (stepState.notes) {
      entry.notes = String(stepState.notes).trim().slice(0, 500);
    }
    cleaned[stepKey] = entry;
  }
  return cleaned;
}

function withWriteTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Tempo limite (${Math.round(WRITE_TIMEOUT_MS / 1000)}s) em ${label}.`) as Error & {
        code?: string;
      };
      err.code = 'deadline-exceeded';
      reject(err);
    }, WRITE_TIMEOUT_MS);

    promise.then(
      (res) => {
        if (timer) clearTimeout(timer);
        resolve(res);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function decodeDocSnapshot(
  docId: string,
  data: Record<string, unknown>
): SeguradoraChecklistRecord {
  const nowIso = new Date().toISOString();
  const updatedAt = timestampToIso(data.updatedAt, nowIso);
  const createdAt = timestampToIso(data.createdAt, updatedAt);

  return {
    checklistId: typeof data.checklistId === 'string' && data.checklistId ? data.checklistId : docId,
    os_number: typeof data.os_number === 'string' ? data.os_number : '',
    plate: typeof data.plate === 'string' ? data.plate : '',
    checklist:
      data.checklist && typeof data.checklist === 'object'
        ? (data.checklist as InsurerChecklistMap)
        : {},
    vistoria_status: sanitizeVistoriaStatus(data.vistoria_status),
    updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
    updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : '',
    updatedByEmail: typeof data.updatedByEmail === 'string' ? data.updatedByEmail : '',
    createdAt,
    updatedAt,
  };
}

/**
 * Escuta em tempo real a coleção `/seguradoras_checklists` quando há usuário Google autenticado.
 * Mantém checklists independentes das reimportações de planilhas em `/internal_imports`.
 */
export function subscribeSeguradoraChecklists(
  onData: (recordsById: Record<string, SeguradoraChecklistRecord>) => void,
  onError?: (err: Error, meta?: { code?: string; httpStatus?: number }) => void
): () => void {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser)) {
    return () => {};
  }

  const colRef = query(collection(firestore, CHECKLIST_COLLECTION), limit(5000));
  return onSnapshot(
    colRef,
    (snapshot) => {
      const map: Record<string, SeguradoraChecklistRecord> = {};
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        map[docSnap.id] = decodeDocSnapshot(docSnap.id, raw);
      });
      onData(map);
    },
    (error) => {
      const code = (error as { code?: string })?.code || '';
      const httpStatus = mapFirestoreErrorCodeToHttpStatus(code);
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)), { code, httpStatus });
      }
    }
  );
}

/**
 * Salva checklist de 8 etapas + vistoria complementar em `/seguradoras_checklists/{checklistId}`.
 * Permitido para Consultor, Gestor e Administrador autenticados com Google na Equipe Autorizada.
 */
export async function saveSeguradoraChecklistUpdate(params: {
  order: Pick<InsurerOrder, 'id' | 'os_number' | 'plate'>;
  checklist: InsurerChecklistMap;
  vistoria_status: VistoriaComplementarStatus;
  actor: SeguradoraChecklistActor;
}): Promise<SaveChecklistResult> {
  const { order, checklist, vistoria_status, actor } = params;
  const checklistId = buildSeguradoraChecklistDocId(order);

  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    return {
      ok: false,
      checklistId,
      errorCode: 'unauthenticated',
      httpStatus: 401,
      error: 'Sessão Firebase (Google ou E-mail/Senha) necessária para salvar o checklist na nuvem compartilhada.',
    };
  }

  const uid = fbUser.uid;
  const email = (fbUser.email || actor.email || '').trim().toLowerCase().slice(0, 180);
  const name =
    String(actor.name || fbUser.displayName || email || 'Equipe Rodaleve')
      .trim()
      .slice(0, 120) || 'Equipe Rodaleve';

  if (!email) {
    return {
      ok: false,
      checklistId,
      errorCode: 'unauthenticated',
      httpStatus: 401,
      error: 'Conta Google sem e-mail verificado.',
    };
  }

  const safeOs = (String(order.os_number || '').trim() || 'S/N').slice(0, 60);
  const safePlate = String(order.plate || '').trim().toUpperCase().slice(0, 20);
  const safeVistoria = sanitizeVistoriaStatus(vistoria_status);
  const safeChecklist = sanitizeChecklistForFirestore(checklist);
  const docRef = doc(firestore, CHECKLIST_COLLECTION, checklistId);
  const nowIso = new Date().toISOString();

  try {
    const snap = await withWriteTimeout(getDoc(docRef), `leitura checklist ${checklistId}`);
    if (snap.exists()) {
      await withWriteTimeout(
        updateDoc(docRef, {
          checklist: safeChecklist,
          vistoria_status: safeVistoria,
          updatedByUid: uid,
          updatedByName: name,
          updatedByEmail: email,
          updatedAt: serverTimestamp(),
        }),
        `atualização checklist ${checklistId}`
      );
      const existingData = snap.data() as Record<string, unknown>;
      return {
        ok: true,
        checklistId,
        record: {
          checklistId,
          os_number:
            typeof existingData.os_number === 'string' ? existingData.os_number : safeOs,
          plate: typeof existingData.plate === 'string' ? existingData.plate : safePlate,
          checklist: safeChecklist as InsurerChecklistMap,
          vistoria_status: safeVistoria,
          updatedByUid: uid,
          updatedByName: name,
          updatedByEmail: email,
          createdAt: timestampToIso(existingData.createdAt, nowIso),
          updatedAt: nowIso,
        },
      };
    }

    await withWriteTimeout(
      setDoc(docRef, {
        checklistId,
        os_number: safeOs,
        plate: safePlate,
        checklist: safeChecklist,
        vistoria_status: safeVistoria,
        updatedByUid: uid,
        updatedByName: name,
        updatedByEmail: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      `criação checklist ${checklistId}`
    );

    return {
      ok: true,
      checklistId,
      record: {
        checklistId,
        os_number: safeOs,
        plate: safePlate,
        checklist: safeChecklist as InsurerChecklistMap,
        vistoria_status: safeVistoria,
        updatedByUid: uid,
        updatedByName: name,
        updatedByEmail: email,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || 'unknown';
    const httpStatus = mapFirestoreErrorCodeToHttpStatus(code);
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (isOfflineOrQuotaError(err)) {
      enqueueOfflineMutation({
        entityType: 'seguradoras_checklist',
        entityId: checklistId,
        label: `Checklist O.S. ${safeOs}`,
        action: 'upsert',
        payload: {
          checklistId,
          os_number: safeOs,
          plate: safePlate,
          checklist: safeChecklist,
          vistoria_status: safeVistoria,
          updatedByUid: uid,
          updatedByName: name,
          updatedByEmail: email,
        },
        baseUpdatedAt: null,
        actor: { uid, name, email },
        lastError: rawMsg,
      });
      return {
        ok: true,
        checklistId,
        error: 'Salvo localmente (pendente de sincronização com a nuvem).',
        errorCode: code,
        httpStatus,
        record: {
          checklistId,
          os_number: safeOs,
          plate: safePlate,
          checklist: safeChecklist as InsurerChecklistMap,
          vistoria_status: safeVistoria,
          updatedByUid: uid,
          updatedByName: name,
          updatedByEmail: email,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      };
    }
    const statusLabel = httpStatus ? `HTTP ${httpStatus} · ` : '';
    const detail =
      code === 'permission-denied'
        ? `Sem permissão no Firebase (${statusLabel}${code}). Verifique se o usuário está ativo na Equipe Autorizada e se as regras foram publicadas.`
        : `Falha ao salvar checklist no Firebase (${statusLabel}${code}): ${rawMsg}`;
    return {
      ok: false,
      checklistId,
      error: detail,
      errorCode: code,
      httpStatus,
    };
  }
}
