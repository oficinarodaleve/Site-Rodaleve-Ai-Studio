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
  InsurerEntityType,
  InsurerOrder,
  ReleaseTermPartyType,
  SeguradoraReleaseTermRecord,
} from '../types.ts';
import { buildSeguradoraChecklistDocId } from '../utils/localSpreadsheetAdapters.ts';
import {
  getTodayIsoDateLocal,
  sanitizeInsurerEntityType,
} from '../utils/seguradoras.ts';
import {
  enqueueOfflineMutation,
  isOfflineOrQuotaError,
} from './offlineMutationQueue.ts';

const RELEASE_TERMS_COLLECTION = 'seguradoras_release_terms';
const WRITE_TIMEOUT_MS = 18_000;
export const RELEASE_TERM_CITY = 'Vitória da Conquista';

export interface SaveReleaseTermInput {
  order: Pick<
    InsurerOrder,
    | 'id'
    | 'os_number'
    | 'plate'
    | 'chassi'
    | 'bike_model'
    | 'customer_name'
    | 'consultant_name'
    | 'insurer_name'
    | 'insurer_type'
  >;
  claim_number: string;
  party_type: ReleaseTermPartyType;
  has_deductible: boolean;
  deductible_value: number;
  term_date?: string;
  actor: {
    uid?: string | null;
    name?: string | null;
    email?: string | null;
  };
}

export interface SaveReleaseTermResult {
  ok: boolean;
  termId: string;
  record?: SeguradoraReleaseTermRecord;
  error?: string;
  errorCode?: string;
  httpStatus?: number;
}

export function buildSeguradoraReleaseTermDocId(
  order: Pick<InsurerOrder, 'id' | 'os_number' | 'plate'>
): string {
  return buildSeguradoraChecklistDocId(order);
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

function withWriteTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error(
        `Tempo limite (${Math.round(WRITE_TIMEOUT_MS / 1000)}s) em ${label}.`
      ) as Error & { code?: string };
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

function decodeTermDoc(
  docId: string,
  data: Record<string, unknown>
): SeguradoraReleaseTermRecord {
  const nowIso = new Date().toISOString();
  const updatedAt = timestampToIso(data.updatedAt, nowIso);
  const createdAt = timestampToIso(data.createdAt, updatedAt);
  const insurerName = typeof data.insurer_name === 'string' ? data.insurer_name : '';
  const entityType: InsurerEntityType = sanitizeInsurerEntityType(data.insurer_type, insurerName);
  const partyType: ReleaseTermPartyType =
    data.party_type === 'Terceiro' ? 'Terceiro' : 'Associado';
  const hasDeductible = Boolean(data.has_deductible);
  const deductibleNum = Number(data.deductible_value || 0);

  return {
    termId: typeof data.termId === 'string' && data.termId ? data.termId : docId,
    os_number: typeof data.os_number === 'string' ? data.os_number : '',
    plate: typeof data.plate === 'string' ? data.plate : '',
    chassi: typeof data.chassi === 'string' ? data.chassi : '',
    bike_model: typeof data.bike_model === 'string' ? data.bike_model : '',
    customer_name: typeof data.customer_name === 'string' ? data.customer_name : '',
    consultant_name: typeof data.consultant_name === 'string' ? data.consultant_name : '',
    insurer_name: insurerName,
    insurer_type: entityType,
    claim_number: typeof data.claim_number === 'string' ? data.claim_number : '',
    party_type: partyType,
    has_deductible: hasDeductible,
    deductible_value: Number.isFinite(deductibleNum) && deductibleNum >= 0 ? deductibleNum : 0,
    city: typeof data.city === 'string' && data.city ? data.city : RELEASE_TERM_CITY,
    term_date:
      typeof data.term_date === 'string' && data.term_date
        ? data.term_date
        : getTodayIsoDateLocal(),
    updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
    updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : '',
    updatedByEmail: typeof data.updatedByEmail === 'string' ? data.updatedByEmail : '',
    createdAt,
    updatedAt,
  };
}

export function subscribeSeguradoraReleaseTerms(
  onData: (termsById: Record<string, SeguradoraReleaseTermRecord>) => void,
  onError?: (err: Error, meta?: { code?: string; httpStatus?: number }) => void
): () => void {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser)) {
    return () => {};
  }

  const colRef = query(collection(firestore, RELEASE_TERMS_COLLECTION), limit(5000));
  return onSnapshot(
    colRef,
    (snapshot) => {
      const map: Record<string, SeguradoraReleaseTermRecord> = {};
      snapshot.forEach((docSnap) => {
        map[docSnap.id] = decodeTermDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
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

export async function saveSeguradoraReleaseTerm(
  input: SaveReleaseTermInput
): Promise<SaveReleaseTermResult> {
  const { order, actor } = input;
  const termId = buildSeguradoraReleaseTermDocId(order);

  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    return {
      ok: false,
      termId,
      errorCode: 'unauthenticated',
      httpStatus: 401,
      error: 'Sessão Firebase (Google ou E-mail/Senha) necessária para salvar o Termo de Liberação na nuvem.',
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
      termId,
      errorCode: 'unauthenticated',
      httpStatus: 401,
      error: 'Usuário autenticado sem e-mail válido.',
    };
  }

  const safeOs = (String(order.os_number || '').trim() || 'S/N').slice(0, 60);
  const safePlate = String(order.plate || '').trim().toUpperCase().slice(0, 20);
  const safeChassi = String(order.chassi || '').trim().toUpperCase().slice(0, 40);
  const safeModel = String(order.bike_model || '').trim().slice(0, 120);
  const safeCustomer = String(order.customer_name || '').trim().slice(0, 140);
  const safeConsultant = String(order.consultant_name || '').trim().slice(0, 120);
  const safeInsurer = String(order.insurer_name || '').trim().slice(0, 120);
  const safeInsurerType = sanitizeInsurerEntityType(order.insurer_type, safeInsurer);
  const safeClaim = String(input.claim_number || '').trim().slice(0, 80);
  const safeParty: ReleaseTermPartyType =
    input.party_type === 'Terceiro' ? 'Terceiro' : 'Associado';
  const hasDeductible = Boolean(input.has_deductible);
  const rawDeductible = Number(input.deductible_value || 0);
  const deductibleValue =
    hasDeductible && Number.isFinite(rawDeductible) && rawDeductible >= 0
      ? Math.min(1_000_000, Math.round(rawDeductible * 100) / 100)
      : 0;
  const termDate =
    input.term_date && /^\d{4}-\d{2}-\d{2}$/.test(input.term_date)
      ? input.term_date
      : getTodayIsoDateLocal();
  const nowIso = new Date().toISOString();

  const docRef = doc(firestore, RELEASE_TERMS_COLLECTION, termId);
  try {
    const snap = await withWriteTimeout(getDoc(docRef), `leitura termo ${termId}`);
    if (snap.exists()) {
      await withWriteTimeout(
        updateDoc(docRef, {
          plate: safePlate,
          chassi: safeChassi,
          bike_model: safeModel,
          customer_name: safeCustomer,
          consultant_name: safeConsultant,
          insurer_name: safeInsurer,
          insurer_type: safeInsurerType,
          claim_number: safeClaim,
          party_type: safeParty,
          has_deductible: hasDeductible,
          deductible_value: deductibleValue,
          city: RELEASE_TERM_CITY,
          term_date: termDate,
          updatedByUid: uid,
          updatedByName: name,
          updatedByEmail: email,
          updatedAt: serverTimestamp(),
        }),
        `atualização termo ${termId}`
      );
      const existingData = snap.data() as Record<string, unknown>;
      return {
        ok: true,
        termId,
        record: {
          termId,
          os_number:
            typeof existingData.os_number === 'string' ? existingData.os_number : safeOs,
          plate: safePlate,
          chassi: safeChassi,
          bike_model: safeModel,
          customer_name: safeCustomer,
          consultant_name: safeConsultant,
          insurer_name: safeInsurer,
          insurer_type: safeInsurerType,
          claim_number: safeClaim,
          party_type: safeParty,
          has_deductible: hasDeductible,
          deductible_value: deductibleValue,
          city: RELEASE_TERM_CITY,
          term_date: termDate,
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
        termId,
        os_number: safeOs,
        plate: safePlate,
        chassi: safeChassi,
        bike_model: safeModel,
        customer_name: safeCustomer,
        consultant_name: safeConsultant,
        insurer_name: safeInsurer,
        insurer_type: safeInsurerType,
        claim_number: safeClaim,
        party_type: safeParty,
        has_deductible: hasDeductible,
        deductible_value: deductibleValue,
        city: RELEASE_TERM_CITY,
        term_date: termDate,
        updatedByUid: uid,
        updatedByName: name,
        updatedByEmail: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      `criação termo ${termId}`
    );

    return {
      ok: true,
      termId,
      record: {
        termId,
        os_number: safeOs,
        plate: safePlate,
        chassi: safeChassi,
        bike_model: safeModel,
        customer_name: safeCustomer,
        consultant_name: safeConsultant,
        insurer_name: safeInsurer,
        insurer_type: safeInsurerType,
        claim_number: safeClaim,
        party_type: safeParty,
        has_deductible: hasDeductible,
        deductible_value: deductibleValue,
        city: RELEASE_TERM_CITY,
        term_date: termDate,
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
        entityType: 'seguradoras_release_term',
        entityId: termId,
        label: `Termo O.S. ${safeOs}`,
        action: 'upsert',
        payload: {
          termId,
          os_number: safeOs,
          plate: safePlate,
          chassi: safeChassi,
          bike_model: safeModel,
          customer_name: safeCustomer,
          consultant_name: safeConsultant,
          insurer_name: safeInsurer,
          insurer_type: safeInsurerType,
          claim_number: safeClaim,
          party_type: safeParty,
          has_deductible: hasDeductible,
          deductible_value: deductibleValue,
          city: RELEASE_TERM_CITY,
          term_date: termDate,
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
        termId,
        error: 'Salvo localmente (pendente de sincronização com a nuvem).',
        errorCode: code,
        httpStatus,
        record: {
          termId,
          os_number: safeOs,
          plate: safePlate,
          chassi: safeChassi,
          bike_model: safeModel,
          customer_name: safeCustomer,
          consultant_name: safeConsultant,
          insurer_name: safeInsurer,
          insurer_type: safeInsurerType,
          claim_number: safeClaim,
          party_type: safeParty,
          has_deductible: hasDeductible,
          deductible_value: deductibleValue,
          city: RELEASE_TERM_CITY,
          term_date: termDate,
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
        ? `Sem permissão no Firebase (${statusLabel}${code}). Verifique se o usuário está ativo na Equipe Autorizada.`
        : `Falha ao salvar Termo de Liberação (${statusLabel}${code}): ${rawMsg}`;
    return {
      ok: false,
      termId,
      error: detail,
      errorCode: code,
      httpStatus,
    };
  }
}
