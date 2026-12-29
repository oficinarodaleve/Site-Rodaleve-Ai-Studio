export interface CachedStaffPhotoEntry {
  photoKey: string;
  uid?: string;
  email?: string;
  username?: string;
  name?: string;
  microworkAliases?: string[];
  photoDataUrl: string;
  pendingSync?: boolean;
  cachedAt: string;
}

export interface StaffPhotoLookupRef {
  uid?: string | null;
  email?: string | null;
  username?: string | null;
  name?: string | null;
}

const DB_NAME = 'rodaleve_staff_photos_cache_v1';
const DB_VERSION = 1;
const STORE_PHOTOS = 'staff_photos';
export const STAFF_PHOTOS_FALLBACK_STORAGE_KEY = 'rodaleve_staff_photos_fallback_v1';
export const STAFF_PHOTO_CACHE_UPDATED_EVENT = 'rodaleve-staff-photo-cache-updated';
export const MAX_CACHED_STAFF_PHOTO_BYTES = 350_000;

const memoryPhotoStore = new Map<string, CachedStaffPhotoEntry>();

export function notifyStaffPhotoCacheUpdated(): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new Event(STAFF_PHOTO_CACHE_UPDATED_EVENT));
  } catch {
    // ignore event errors
  }
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function hasLocalStorage(): boolean {
  return typeof localStorage !== 'undefined' && localStorage !== null;
}

function normalizeEmail(raw?: string | null): string {
  return String(raw || '').trim().toLowerCase();
}

function normalizeUsername(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 80);
}

function normalizePersonKey(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function sanitizeStaffPhotoSourceUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(trimmed) &&
    trimmed.length <= MAX_CACHED_STAFF_PHOTO_BYTES
  ) {
    return trimmed;
  }
  if (/^data:image\/svg\+xml;charset=utf-8,/i.test(trimmed) && trimmed.length <= MAX_CACHED_STAFF_PHOTO_BYTES) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && trimmed.length <= 512) {
    return trimmed;
  }
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed) && trimmed.length <= 1024) {
    return trimmed;
  }
  return '';
}

export function deriveStaffPhotoKey(ref: {
  email?: string | null;
  username?: string | null;
  uid?: string | null;
  name?: string | null;
}): string {
  const email = normalizeEmail(ref.email);
  if (email) return `email:${email}`;
  const username = normalizeUsername(ref.username);
  if (username) return `user:${username}`;
  const uid = String(ref.uid || '').trim();
  if (uid && !uid.startsWith('invite:')) return `uid:${uid}`;
  const name = normalizePersonKey(ref.name);
  if (name) return `name:${name}`;
  return '';
}

function openPhotoDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
          db.createObjectStore(STORE_PHOTOS, { keyPath: 'photoKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetAllStaffPhotos(): Promise<CachedStaffPhotoEntry[] | null> {
  const db = await openPhotoDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PHOTOS, 'readonly');
      const store = tx.objectStore(STORE_PHOTOS);
      const req = store.getAll();
      req.onsuccess = () => {
        const res = Array.isArray(req.result) ? (req.result as CachedStaffPhotoEntry[]) : [];
        db.close();
        resolve(res);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(null);
    }
  });
}

async function idbPutStaffPhotos(entries: CachedStaffPhotoEntry[]): Promise<boolean> {
  if (entries.length === 0) return true;
  const db = await openPhotoDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PHOTOS, 'readwrite');
      const store = tx.objectStore(STORE_PHOTOS);
      for (const entry of entries) {
        store.put(entry);
      }
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

async function idbDeleteStaffPhotos(keys: string[]): Promise<boolean> {
  if (keys.length === 0) return true;
  const db = await openPhotoDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PHOTOS, 'readwrite');
      const store = tx.objectStore(STORE_PHOTOS);
      for (const key of keys) {
        store.delete(key);
      }
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

function readFallbackStorageMap(): Record<string, CachedStaffPhotoEntry> {
  if (!hasLocalStorage()) return {};
  try {
    const raw = localStorage.getItem(STAFF_PHOTOS_FALLBACK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, CachedStaffPhotoEntry>;
    }
    return {};
  } catch {
    return {};
  }
}

function writeFallbackStorageMap(map: Record<string, CachedStaffPhotoEntry>): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(STAFF_PHOTOS_FALLBACK_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Se exceder cota no localStorage, tenta manter ao menos itens pendentes; IndexedDB e memória mantêm tudo
    try {
      const pendingOnly: Record<string, CachedStaffPhotoEntry> = {};
      for (const [key, entry] of Object.entries(map)) {
        if (entry.pendingSync) pendingOnly[key] = entry;
      }
      if (Object.keys(pendingOnly).length > 0) {
        localStorage.setItem(STAFF_PHOTOS_FALLBACK_STORAGE_KEY, JSON.stringify(pendingOnly));
      }
    } catch {
      // IndexedDB + memory fallback intacto
    }
  }
}

function getAllEntriesSync(): Record<string, CachedStaffPhotoEntry> {
  const merged: Record<string, CachedStaffPhotoEntry> = {};
  const fallback = readFallbackStorageMap();
  for (const [key, entry] of Object.entries(fallback)) {
    if (entry && typeof entry.photoKey === 'string' && sanitizeStaffPhotoSourceUrl(entry.photoDataUrl)) {
      merged[key] = entry;
    }
  }
  for (const [key, entry] of memoryPhotoStore.entries()) {
    if (entry && sanitizeStaffPhotoSourceUrl(entry.photoDataUrl)) {
      merged[key] = entry;
    }
  }
  return merged;
}

function buildNormalizedEntry(input: {
  uid?: string | null;
  email?: string | null;
  username?: string | null;
  name?: string | null;
  microworkAliases?: string[];
  photoDataUrl: string;
  pendingSync?: boolean;
}): CachedStaffPhotoEntry | null {
  const safePhoto = sanitizeStaffPhotoSourceUrl(input.photoDataUrl);
  if (!safePhoto) return null;
  const photoKey = deriveStaffPhotoKey(input);
  if (!photoKey) return null;

  return {
    photoKey,
    uid: input.uid ? String(input.uid).trim() : undefined,
    email: normalizeEmail(input.email) || undefined,
    username: normalizeUsername(input.username) || undefined,
    name: input.name ? String(input.name).trim().slice(0, 120) : undefined,
    microworkAliases: Array.isArray(input.microworkAliases)
      ? Array.from(new Set(input.microworkAliases.map((a) => String(a || '').trim()).filter(Boolean)))
      : undefined,
    photoDataUrl: safePhoto,
    pendingSync: Boolean(input.pendingSync),
    cachedAt: new Date().toISOString(),
  };
}

function mergeEntryMetadata(
  existing: CachedStaffPhotoEntry | undefined,
  next: CachedStaffPhotoEntry
): CachedStaffPhotoEntry {
  const aliases = Array.from(
    new Set([...(existing?.microworkAliases || []), ...(next.microworkAliases || [])].filter(Boolean))
  );
  return {
    ...existing,
    ...next,
    uid: next.uid || existing?.uid,
    email: next.email || existing?.email,
    username: next.username || existing?.username,
    name: next.name || existing?.name,
    microworkAliases: aliases.length > 0 ? aliases : undefined,
  };
}

/**
 * Grava imediatamente a foto em memória + fallback localStorage e dispara IndexedDB em segundo plano.
 */
export function saveStaffPhotoToCacheSync(input: {
  uid?: string | null;
  email?: string | null;
  username?: string | null;
  name?: string | null;
  microworkAliases?: string[];
  photoDataUrl: string;
  pendingSync?: boolean;
}): CachedStaffPhotoEntry | null {
  const built = buildNormalizedEntry(input);
  if (!built) return null;
  const current = getAllEntriesSync();
  const merged = mergeEntryMetadata(current[built.photoKey], built);
  memoryPhotoStore.set(merged.photoKey, merged);
  current[merged.photoKey] = merged;
  writeFallbackStorageMap(current);
  void idbPutStaffPhotos([merged]);
  notifyStaffPhotoCacheUpdated();
  return merged;
}

export async function saveStaffPhotoToCache(input: {
  uid?: string | null;
  email?: string | null;
  username?: string | null;
  name?: string | null;
  microworkAliases?: string[];
  photoDataUrl: string;
  pendingSync?: boolean;
}): Promise<CachedStaffPhotoEntry | null> {
  const saved = saveStaffPhotoToCacheSync(input);
  if (!saved) return null;
  await idbPutStaffPhotos([saved]);
  return saved;
}

export function deleteStaffPhotoFromCacheSync(ref: StaffPhotoLookupRef): void {
  const current = getAllEntriesSync();
  const keysToDelete: string[] = [];
  const emailNorm = normalizeEmail(ref.email);
  const usernameNorm = normalizeUsername(ref.username);
  const uidNorm = String(ref.uid || '').trim();
  const directKey = deriveStaffPhotoKey(ref);

  for (const [key, entry] of Object.entries(current)) {
    if (
      key === directKey ||
      (emailNorm && normalizeEmail(entry.email) === emailNorm) ||
      (usernameNorm && normalizeUsername(entry.username) === usernameNorm) ||
      (uidNorm && entry.uid === uidNorm)
    ) {
      keysToDelete.push(key);
    }
  }

  for (const key of keysToDelete) {
    memoryPhotoStore.delete(key);
    delete current[key];
  }
  if (keysToDelete.length > 0) {
    writeFallbackStorageMap(current);
    void idbDeleteStaffPhotos(keysToDelete);
    notifyStaffPhotoCacheUpdated();
  }
}

export async function deleteStaffPhotoFromCache(ref: StaffPhotoLookupRef): Promise<void> {
  const idbList = await idbGetAllStaffPhotos();
  if (idbList) {
    for (const entry of idbList) {
      if (entry && !memoryPhotoStore.has(entry.photoKey)) {
        memoryPhotoStore.set(entry.photoKey, entry);
      }
    }
  }
  deleteStaffPhotoFromCacheSync(ref);
}

export function syncStaffTeamPhotosToCacheSync(
  items: Array<{
    uid?: string | null;
    email?: string | null;
    username?: string | null;
    name?: string | null;
    microworkAliases?: string[];
    photoDataUrl?: string | null;
  }>,
  options?: { pendingSync?: boolean }
): void {
  if (!items || items.length === 0) return;
  const current = getAllEntriesSync();
  const toPersistIdb: CachedStaffPhotoEntry[] = [];
  let changed = false;

  for (const item of items) {
    const built = buildNormalizedEntry({
      uid: item.uid,
      email: item.email,
      username: item.username,
      name: item.name,
      microworkAliases: item.microworkAliases,
      photoDataUrl: item.photoDataUrl || '',
      pendingSync: options?.pendingSync,
    });
    if (!built) continue;
    const existing = current[built.photoKey];
    if (existing?.pendingSync && !options?.pendingSync) {
      // Não sobrescreve foto pendente local com dado remoto mais antigo enquanto não sincronizou
      continue;
    }
    const merged = mergeEntryMetadata(existing, built);
    memoryPhotoStore.set(merged.photoKey, merged);
    current[merged.photoKey] = merged;
    toPersistIdb.push(merged);
    changed = true;
  }

  if (changed) {
    writeFallbackStorageMap(current);
    void idbPutStaffPhotos(toPersistIdb);
    notifyStaffPhotoCacheUpdated();
  }
}

export function loadAllCachedStaffPhotosSync(): Record<string, CachedStaffPhotoEntry> {
  return getAllEntriesSync();
}

export async function loadAllCachedStaffPhotos(): Promise<Record<string, CachedStaffPhotoEntry>> {
  const merged = getAllEntriesSync();
  const idbList = await idbGetAllStaffPhotos();
  let loadedFromIdb = false;
  if (idbList) {
    for (const entry of idbList) {
      if (entry && typeof entry.photoKey === 'string' && sanitizeStaffPhotoSourceUrl(entry.photoDataUrl)) {
        const mem = memoryPhotoStore.get(entry.photoKey);
        if (mem?.pendingSync && !entry.pendingSync) {
          merged[entry.photoKey] = mem;
        } else {
          merged[entry.photoKey] = entry;
          memoryPhotoStore.set(entry.photoKey, entry);
          loadedFromIdb = true;
        }
      }
    }
  }
  if (loadedFromIdb) {
    notifyStaffPhotoCacheUpdated();
  }
  return merged;
}

export function findCachedStaffPhoto(
  ref: StaffPhotoLookupRef,
  entriesMap?: Record<string, CachedStaffPhotoEntry>
): CachedStaffPhotoEntry | null {
  const map = entriesMap || getAllEntriesSync();
  const entries = Object.values(map);
  if (entries.length === 0) return null;

  const uid = String(ref.uid || '').trim();
  if (uid) {
    const byUid = entries.find((e) => e.uid === uid && sanitizeStaffPhotoSourceUrl(e.photoDataUrl));
    if (byUid) return byUid;
  }

  const email = normalizeEmail(ref.email);
  if (email) {
    const byEmail = entries.find(
      (e) => normalizeEmail(e.email) === email && sanitizeStaffPhotoSourceUrl(e.photoDataUrl)
    );
    if (byEmail) return byEmail;
  }

  const username = normalizeUsername(ref.username);
  if (username) {
    const byUser = entries.find((e) => {
      if (!sanitizeStaffPhotoSourceUrl(e.photoDataUrl)) return false;
      const eUser = normalizeUsername(e.username);
      const emailLocal = normalizeUsername(normalizeEmail(e.email).split('@')[0]);
      const aliasHit = (e.microworkAliases || []).some((a) => normalizeUsername(a) === username);
      return eUser === username || emailLocal === username || aliasHit;
    });
    if (byUser) return byUser;
  }

  const nameNorm = normalizePersonKey(ref.name);
  if (nameNorm) {
    const byAlias = entries.find(
      (e) =>
        sanitizeStaffPhotoSourceUrl(e.photoDataUrl) &&
        (e.microworkAliases || []).some((a) => normalizePersonKey(a) === nameNorm)
    );
    if (byAlias) return byAlias;

    const byExactName = entries.find(
      (e) =>
        sanitizeStaffPhotoSourceUrl(e.photoDataUrl) && normalizePersonKey(e.name) === nameNorm
    );
    if (byExactName) return byExactName;

    if (nameNorm.length >= 4) {
      const targetTokens = nameNorm.split(' ').filter((t) => t.length >= 3);
      const partialMatches = entries.filter((e) => {
        if (!sanitizeStaffPhotoSourceUrl(e.photoDataUrl)) return false;
        const candidates = [e.name, ...(e.microworkAliases || [])]
          .map((c) => normalizePersonKey(c))
          .filter(Boolean);
        return candidates.some((cand) => {
          if (cand.startsWith(nameNorm) || nameNorm.startsWith(cand)) return true;
          const candTokens = cand.split(' ').filter((t) => t.length >= 3);
          if (candTokens.length >= 2 && targetTokens.length >= 2) {
            const shorter = candTokens.length <= targetTokens.length ? candTokens : targetTokens;
            const longer = candTokens.length <= targetTokens.length ? targetTokens : candTokens;
            if (shorter.every((t) => longer.includes(t))) return true;
          }
          return candTokens.some((t) => t.length >= 4 && (t === nameNorm || t.startsWith(nameNorm)));
        });
      });
      if (partialMatches.length >= 1) return [...partialMatches].sort((a, b) => { const score = (e: CachedStaffPhotoEntry) => Math.max(...[e.name || '', ...(e.microworkAliases || [])].map((n) => { const p = normalizePersonKey(n).split(' ').filter((t) => t.length >= 3); return (p.length && p.every((t, i) => targetTokens[i] === t) ? 100 : 0) + p.length; })); return score(b) - score(a); })[0];
    }
  }

  return null;
}

export function clearMemoryStaffPhotoCacheForTests(): void {
  memoryPhotoStore.clear();
}
