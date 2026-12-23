import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  limit,
} from 'firebase/firestore';
import DOMPurify from 'dompurify';
import {
  auth,
  firestore,
  mapFirestoreErrorCodeToHttpStatus,
} from './firebase.ts';
import { hasFirebaseStaffSession } from './staffProfiles.ts';
import type {
  InsurerEntityType,
  SeguradoraLogoMimeType,
  SeguradoraLogoRecord,
} from '../types.ts';
import { normalizeInsurerNameKey } from '../utils/seguradoras.ts';

const LOGOS_COLLECTION = 'seguradoras_logos';
const MAX_LOGO_SIDE_PX = 400;
const MAX_LOGO_DATA_URL_BYTES = 180_000;
const WRITE_TIMEOUT_MS = 18_000;

export function buildInsurerLogoDocId(nameOrId: string): string {
  const normalized = normalizeInsurerNameKey(nameOrId)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return normalized || 'empresa';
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

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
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

function sanitizeSvgToDataUrl(rawSvg: string): {
  ok: true;
  mimeType: 'image/svg+xml';
  dataUrl: string;
} | { ok: false; error: string } {
  const clean = DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
    FORBID_ATTR: [
      'onload',
      'onerror',
      'onclick',
      'onmouseover',
      'onfocus',
      'onblur',
      'xlink:href',
    ],
  }).trim();

  if (!clean || !clean.toLowerCase().includes('<svg')) {
    return { ok: false, error: 'Arquivo SVG inválido ou vazio após higienização.' };
  }

  const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
  if (encoded.length > MAX_LOGO_DATA_URL_BYTES) {
    return {
      ok: false,
      error: 'O SVG está muito grande. Exporte uma versão otimizada (até 150 KB) ou PNG.',
    };
  }
  return { ok: true, mimeType: 'image/svg+xml', dataUrl: encoded };
}

function compressRasterImageFile(file: File): Promise<
  | { ok: true; mimeType: SeguradoraLogoMimeType; dataUrl: string }
  | { ok: false; error: string }
> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve({ ok: false, error: 'Não foi possível ler o arquivo de imagem.' });
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        resolve({ ok: false, error: 'Conteúdo da imagem vazio.' });
        return;
      }
      const img = new Image();
      img.onerror = () => resolve({ ok: false, error: 'Formato de imagem não suportado pelo navegador.' });
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve({ ok: false, error: 'Dimensões da imagem inválidas.' });
          return;
        }
        const scale = Math.min(1, MAX_LOGO_SIDE_PX / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ ok: false, error: 'Falha ao processar imagem no navegador.' });
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Mantém transparência com PNG/WebP para logos; fallback para JPEG comprimido se passar do limite
        let mimeType: SeguradoraLogoMimeType = 'image/png';
        let dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length > MAX_LOGO_DATA_URL_BYTES) {
          mimeType = 'image/webp';
          dataUrl = canvas.toDataURL('image/webp', 0.86);
        }
        if (dataUrl.length > MAX_LOGO_DATA_URL_BYTES) {
          mimeType = 'image/webp';
          dataUrl = canvas.toDataURL('image/webp', 0.7);
        }
        if (dataUrl.length > MAX_LOGO_DATA_URL_BYTES) {
          ctx.fillStyle = '#FFFFFF';
          ctx.globalCompositeOperation = 'destination-over';
          ctx.fillRect(0, 0, targetW, targetH);
          mimeType = 'image/jpeg';
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (dataUrl.length > MAX_LOGO_DATA_URL_BYTES) {
          resolve({
            ok: false,
            error: 'A logo comprimida excedeu o limite seguro de armazenamento (150 KB). Use uma imagem mais simples.',
          });
          return;
        }

        resolve({ ok: true, mimeType, dataUrl });
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export async function prepareLogoFileForCloud(file: File): Promise<
  | { ok: true; mimeType: SeguradoraLogoMimeType; dataUrl: string }
  | { ok: false; error: string }
> {
  const lowerName = file.name.toLowerCase();
  const isSvg = file.type === 'image/svg+xml' || lowerName.endsWith('.svg');
  const isPng = file.type === 'image/png' || lowerName.endsWith('.png');
  const isJpg =
    file.type === 'image/jpeg' || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg');
  const isWebp = file.type === 'image/webp' || lowerName.endsWith('.webp');

  if (!isSvg && !isPng && !isJpg && !isWebp) {
    return { ok: false, error: 'Envie uma logo nos formatos PNG, JPG, WebP ou SVG.' };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { ok: false, error: 'O arquivo original deve ter no máximo 5 MB.' };
  }

  if (isSvg) {
    const text = await file.text();
    return sanitizeSvgToDataUrl(text);
  }

  return compressRasterImageFile(file);
}

function decodeLogoDoc(docId: string, data: Record<string, unknown>): SeguradoraLogoRecord | null {
  const dataUrl = typeof data.data_url === 'string' ? data.data_url : '';
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;

  const nowIso = new Date().toISOString();
  const updatedAt = timestampToIso(data.updatedAt, nowIso);
  const createdAt = timestampToIso(data.createdAt, updatedAt);
  const entityType: InsurerEntityType =
    data.entity_type === 'Associação' ? 'Associação' : 'Seguradora';
  const rawMime = typeof data.mime_type === 'string' ? data.mime_type : 'image/png';
  const mimeType: SeguradoraLogoMimeType =
    rawMime === 'image/jpeg' ||
    rawMime === 'image/svg+xml' ||
    rawMime === 'image/webp' ||
    rawMime === 'image/png'
      ? rawMime
      : 'image/png';

  return {
    logoId: typeof data.logoId === 'string' && data.logoId ? data.logoId : docId,
    insurer_name: typeof data.insurer_name === 'string' ? data.insurer_name : docId,
    entity_type: entityType,
    mime_type: mimeType,
    data_url: dataUrl,
    updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
    updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : '',
    createdAt,
    updatedAt,
  };
}

export async function loadAllSeguradoraLogos(): Promise<Record<string, SeguradoraLogoRecord>> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser)) {
    return {};
  }
  const snap = await withTimeout(
    getDocs(query(collection(firestore, LOGOS_COLLECTION), limit(200))),
    'leitura das logos de seguradoras'
  );
  const map: Record<string, SeguradoraLogoRecord> = {};
  snap.forEach((docSnap) => {
    const decoded = decodeLogoDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
    if (decoded) {
      map[docSnap.id] = decoded;
    }
  });
  return map;
}

export function subscribeSeguradoraLogos(
  onData: (logosById: Record<string, SeguradoraLogoRecord>) => void,
  onError?: (err: Error, meta?: { code?: string; httpStatus?: number }) => void
): () => void {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser)) {
    return () => {};
  }

  const colRef = query(collection(firestore, LOGOS_COLLECTION), limit(200));
  return onSnapshot(
    colRef,
    (snapshot) => {
      const map: Record<string, SeguradoraLogoRecord> = {};
      snapshot.forEach((docSnap) => {
        const decoded = decodeLogoDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (decoded) {
          map[docSnap.id] = decoded;
        }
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

export function findLogoForInsurerName(
  logosById: Record<string, SeguradoraLogoRecord>,
  insurerName: string
): SeguradoraLogoRecord | null {
  const targetId = buildInsurerLogoDocId(insurerName);
  if (logosById[targetId]) return logosById[targetId];

  const targetKey = normalizeInsurerNameKey(insurerName);
  if (!targetKey) return null;

  for (const record of Object.values(logosById)) {
    if (normalizeInsurerNameKey(record.insurer_name) === targetKey) {
      return record;
    }
  }
  return null;
}

export async function saveSeguradoraLogo(params: {
  insurerName: string;
  entityType: InsurerEntityType;
  file: File;
  actorName?: string | null;
}): Promise<{
  ok: boolean;
  record?: SeguradoraLogoRecord;
  error?: string;
}> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    return {
      ok: false,
      error: 'Faça login com Firebase Auth (Google ou E-mail/Senha) como Gestor ou Administrador para alterar logos.',
    };
  }

  const prepared = await prepareLogoFileForCloud(params.file);
  if (!prepared.ok) {
    return { ok: false, error: prepared.error };
  }

  const logoId = buildInsurerLogoDocId(params.insurerName);
  const safeName = params.insurerName.trim().slice(0, 120);
  const actorName = String(params.actorName || fbUser.displayName || fbUser.email || 'Gestor Rodaleve')
    .trim()
    .slice(0, 120);
  const nowIso = new Date().toISOString();

  try {
    const docRef = doc(firestore, LOGOS_COLLECTION, logoId);
    await withTimeout(
      setDoc(docRef, {
        logoId,
        insurer_name: safeName,
        entity_type: params.entityType,
        mime_type: prepared.mimeType,
        data_url: prepared.dataUrl,
        updatedByUid: fbUser.uid,
        updatedByName: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      `salvamento da logo ${safeName}`
    );

    return {
      ok: true,
      record: {
        logoId,
        insurer_name: safeName,
        entity_type: params.entityType,
        mime_type: prepared.mimeType,
        data_url: prepared.dataUrl,
        updatedByUid: fbUser.uid,
        updatedByName: actorName,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || 'unknown';
    const httpStatus = mapFirestoreErrorCodeToHttpStatus(code);
    const rawMsg = err instanceof Error ? err.message : String(err);
    const detail =
      code === 'permission-denied'
        ? `Sem permissão (HTTP ${httpStatus || 403}) para salvar logos. Apenas Gestor ou Administrador pode gerenciar logos.`
        : `Erro ao salvar logo na nuvem (${code}): ${rawMsg}`;
    return { ok: false, error: detail };
  }
}

export async function removeSeguradoraLogo(insurerName: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    return {
      ok: false,
      error: 'Login Firebase necessário para remover logos.',
    };
  }

  const logoId = buildInsurerLogoDocId(insurerName);
  try {
    await withTimeout(
      deleteDoc(doc(firestore, LOGOS_COLLECTION, logoId)),
      `remoção da logo ${insurerName}`
    );
    return { ok: true };
  } catch (err) {
    const code = (err as { code?: string })?.code || 'unknown';
    const httpStatus = mapFirestoreErrorCodeToHttpStatus(code);
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error:
        code === 'permission-denied'
          ? `Sem permissão (HTTP ${httpStatus || 403}) para remover logos.`
          : `Falha ao remover logo (${code}): ${rawMsg}`,
    };
  }
}
