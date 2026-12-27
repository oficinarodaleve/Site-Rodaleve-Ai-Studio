import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { auth, firestore as db } from './firebase';
import { hasFirebaseStaffSession } from './staffProfiles';
import {
  deleteStaffPhotoFromCache,
  saveStaffPhotoToCache,
  syncStaffTeamPhotosToCacheSync,
} from './staffPhotoCache';
import { deriveTecnicoPhotoId, normalizeKey } from '../utils/comissoesBonificacoes';

export type TecnicoPhotoMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export interface TecnicoPhotoRecord {
  photoId: string;
  techKey: string;
  name: string;
  mimeType: TecnicoPhotoMimeType;
  dataUrl: string;
  updatedByUid: string;
  updatedByName: string;
  updatedAt: string;
}

export const TECNICO_PHOTOS_COLLECTION = 'internal_tecnico_photos';
const MAX_TECNICO_PHOTO_SIDE_PX = 256;
const MAX_TECNICO_PHOTO_BYTES = 180_000;
const MAX_ORIGINAL_FILE_BYTES = 8 * 1024 * 1024;

function timestampToIso(value: unknown): string {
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
      return new Date().toISOString();
    }
  }
  return typeof value === 'string' && value.trim() ? value.trim() : new Date().toISOString();
}

function isAllowedMimeType(raw: unknown): raw is TecnicoPhotoMimeType {
  return raw === 'image/png' || raw === 'image/jpeg' || raw === 'image/webp';
}

function decodeTecnicoPhotoDoc(
  docId: string,
  data: Record<string, unknown>
): TecnicoPhotoRecord | null {
  const dataUrl = typeof data.data_url === 'string' ? data.data_url.trim() : '';
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  const techKey = normalizeKey(data.techKey || data.name || docId);
  const name = String(data.name || techKey || docId).trim().slice(0, 120);
  if (!techKey || !name) return null;
  return {
    photoId: docId,
    techKey,
    name,
    mimeType: isAllowedMimeType(data.mime_type) ? data.mime_type : 'image/webp',
    dataUrl,
    updatedByUid: String(data.updatedByUid || '').trim(),
    updatedByName: String(data.updatedByName || 'Gestor').trim(),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

/**
 * Redimensiona e comprime uma foto de técnico no navegador (máx 256×256, <= 180 KB),
 * mantendo o armazenamento exclusivamente interno (Firestore + cache local de avatares).
 */
export async function compressTecnicoPhotoFile(
  file: File
): Promise<
  { ok: true; mimeType: TecnicoPhotoMimeType; dataUrl: string } | { ok: false; error: string }
> {
  const lowerName = String(file.name || '').toLowerCase();
  const isPng = file.type === 'image/png' || lowerName.endsWith('.png');
  const isJpg =
    file.type === 'image/jpeg' || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg');
  const isWebp = file.type === 'image/webp' || lowerName.endsWith('.webp');

  if (!isPng && !isJpg && !isWebp) {
    return { ok: false, error: 'Envie uma foto nos formatos PNG, JPG ou WebP.' };
  }
  if (file.size > MAX_ORIGINAL_FILE_BYTES) {
    return { ok: false, error: 'O arquivo de imagem deve ter no máximo 8 MB.' };
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () =>
      resolve({ ok: false, error: 'Não foi possível ler o arquivo de imagem.' });
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        resolve({ ok: false, error: 'Conteúdo da imagem vazio.' });
        return;
      }
      const img = new Image();
      img.onerror = () =>
        resolve({ ok: false, error: 'Formato de imagem não suportado pelo navegador.' });
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve({ ok: false, error: 'Dimensões da imagem inválidas.' });
          return;
        }
        // Crop quadrado centralizado para melhor enquadramento em avatares circulares
        const side = Math.min(w, h);
        const sx = Math.max(0, Math.round((w - side) / 2));
        const sy = Math.max(0, Math.round((h - side) / 2));
        const target = Math.min(MAX_TECNICO_PHOTO_SIDE_PX, side);

        const canvas = document.createElement('canvas');
        canvas.width = target;
        canvas.height = target;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ ok: false, error: 'Falha ao processar imagem no navegador.' });
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, target, target);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);

        let mimeType: TecnicoPhotoMimeType = 'image/webp';
        let dataUrl = canvas.toDataURL('image/webp', 0.84);
        if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > MAX_TECNICO_PHOTO_BYTES) {
          mimeType = 'image/webp';
          dataUrl = canvas.toDataURL('image/webp', 0.68);
        }
        if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > MAX_TECNICO_PHOTO_BYTES) {
          mimeType = 'image/jpeg';
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (dataUrl.length > MAX_TECNICO_PHOTO_BYTES) {
          mimeType = 'image/jpeg';
          dataUrl = canvas.toDataURL('image/jpeg', 0.62);
        }
        if (dataUrl.length > MAX_TECNICO_PHOTO_BYTES) {
          resolve({
            ok: false,
            error: 'A foto comprimida excedeu o limite permitido. Tente uma imagem menor.',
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

export function syncTecnicoPhotosToAvatarCache(photos: TecnicoPhotoRecord[]): void {
  if (!photos || photos.length === 0) return;
  syncStaffTeamPhotosToCacheSync(
    photos.map((p) => ({
      name: p.name,
      microworkAliases: Array.from(new Set([p.name, p.techKey].filter(Boolean))),
      photoDataUrl: p.dataUrl,
    }))
  );
}

export function findTecnicoPhoto(
  photos: TecnicoPhotoRecord[],
  person: { key: string; label?: string; aliases?: string[] }
): TecnicoPhotoRecord | null {
  if (!photos || photos.length === 0) return null;
  const candidateKeys = new Set(
    [person.key, person.label || '', ...(person.aliases || [])]
      .map((s) => normalizeKey(s))
      .filter(Boolean)
  );
  if (candidateKeys.size === 0) return null;
  for (const photo of photos) {
    if (
      candidateKeys.has(normalizeKey(photo.techKey)) ||
      candidateKeys.has(normalizeKey(photo.name))
    ) {
      return photo;
    }
  }
  return null;
}

export async function loadTecnicoPhotosOnce(): Promise<TecnicoPhotoRecord[]> {
  if (!hasFirebaseStaffSession(auth.currentUser)) return [];
  const q = query(collection(db, TECNICO_PHOTOS_COLLECTION), limit(100));
  const snap = await getDocs(q);
  const list: TecnicoPhotoRecord[] = [];
  snap.forEach((docSnap) => {
    const decoded = decodeTecnicoPhotoDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
    if (decoded) list.push(decoded);
  });
  syncTecnicoPhotosToAvatarCache(list);
  return list;
}

export function subscribeTecnicoPhotos(
  onUpdate: (photos: TecnicoPhotoRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!hasFirebaseStaffSession(auth.currentUser)) {
    return () => undefined;
  }
  const q = query(collection(db, TECNICO_PHOTOS_COLLECTION), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: TecnicoPhotoRecord[] = [];
      snap.forEach((docSnap) => {
        const decoded = decodeTecnicoPhotoDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (decoded) list.push(decoded);
      });
      syncTecnicoPhotosToAvatarCache(list);
      onUpdate(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function saveTecnicoPhoto(params: {
  techKey: string;
  name: string;
  mimeType: TecnicoPhotoMimeType;
  dataUrl: string;
  currentUserName?: string;
}): Promise<TecnicoPhotoRecord> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    throw new Error('Conecte o login Firebase (Gestor/Admin) para salvar fotos de técnicos.');
  }
  const cleanKey = normalizeKey(params.techKey || params.name).slice(0, 120);
  const cleanName = String(params.name || cleanKey).trim().slice(0, 120);
  if (!cleanKey || !cleanName) {
    throw new Error('Nome do técnico inválido para salvar foto.');
  }
  const photoId = deriveTecnicoPhotoId(cleanKey);
  const updatedByName = String(
    params.currentUserName || fbUser.displayName || fbUser.email || 'Gestor'
  )
    .trim()
    .slice(0, 120);
  const updatedAt = new Date().toISOString();

  await setDoc(doc(db, TECNICO_PHOTOS_COLLECTION, photoId), {
    photoId,
    techKey: cleanKey,
    name: cleanName,
    mime_type: params.mimeType,
    data_url: params.dataUrl,
    updatedByUid: fbUser.uid,
    updatedByName: updatedByName || 'Gestor',
    updatedAt,
  });

  await saveStaffPhotoToCache({
    name: cleanName,
    microworkAliases: Array.from(new Set([cleanName, cleanKey])),
    photoDataUrl: params.dataUrl,
  });

  return {
    photoId,
    techKey: cleanKey,
    name: cleanName,
    mimeType: params.mimeType,
    dataUrl: params.dataUrl,
    updatedByUid: fbUser.uid,
    updatedByName: updatedByName || 'Gestor',
    updatedAt,
  };
}

export async function deleteTecnicoPhoto(params: {
  techKey: string;
  name: string;
  aliases?: string[];
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    throw new Error('Conecte o login Firebase (Gestor/Admin) para remover fotos de técnicos.');
  }
  const cleanKey = normalizeKey(params.techKey || params.name);
  const photoId = deriveTecnicoPhotoId(cleanKey);
  await deleteDoc(doc(db, TECNICO_PHOTOS_COLLECTION, photoId));
  await deleteStaffPhotoFromCache({ name: params.name });
  if (cleanKey && normalizeKey(params.name) !== cleanKey) {
    await deleteStaffPhotoFromCache({ name: cleanKey });
  }
  for (const alias of params.aliases || []) {
    if (alias) {
      await deleteStaffPhotoFromCache({ name: alias });
    }
  }
}
