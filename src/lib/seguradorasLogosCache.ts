import type { SeguradoraLogoRecord } from '../types.ts';
import { normalizeInsurerNameKey } from '../utils/seguradoras.ts';
import { mergeSeededOfficialLogos } from './officialInsurerLogosSeed.ts';

export type LogosCloudStatus =
  | 'idle'
  | 'loading'
  | 'cloud'
  | 'quota'
  | 'offline'
  | 'error';

export interface LogosSyncStateMeta {
  status: LogosCloudStatus;
  lastSyncedAt?: string;
  errorMessage?: string;
}

export interface LogoCacheMetaSummary {
  logoId: string;
  insurer_name: string;
  entity_type: SeguradoraLogoRecord['entity_type'];
  mime_type: SeguradoraLogoRecord['mime_type'];
  updatedByUid: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
  cachedAt: string;
  cacheSource: 'cloud' | 'local';
  pendingSync: boolean;
  pendingAction?: 'upsert' | 'delete';
  linkedLegalNames: string[];
  linkedAliases: string[];
  linkedCnpjs: string[];
}

export interface CachedRodaleveLogoEntry {
  assetKey: 'rodaleve_gestor_logo';
  sourceUrl: string;
  dataUrl: string;
  cachedAt: string;
}

export interface BindingMetadataLike {
  bindingId?: string;
  insurerId?: string;
  insurerName?: string;
  legalNames?: string[];
  aliases?: string[];
  cnpjs?: string[];
}

const DB_NAME = 'rodaleve_logos_cache_v1';
const DB_VERSION = 1;
const STORE_LOGOS = 'insurer_logos';
const STORE_ASSETS = 'app_assets';

export const LOGOS_META_STORAGE_KEY = 'rodaleve_logos_meta_v1';
export const LOGOS_FALLBACK_STORAGE_KEY = 'rodaleve_logos_fallback_v1';
export const RODALEVE_LOGO_CACHE_STORAGE_KEY = 'rodaleve_gestor_logo_cache_v1';
const BINDINGS_STORAGE_KEY = 'rodaleve_insurer_bindings_v1';

// Espelho em memória para ambientes sem IndexedDB (testes Node / navegação restrita)
const memoryLogosStore = new Map<string, SeguradoraLogoRecord>();
let memoryRodaleveLogo: CachedRodaleveLogoEntry | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function hasLocalStorage(): boolean {
  return typeof localStorage !== 'undefined' && localStorage !== null;
}

function dedupeList(values: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const trimmed = String(v || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function readBindingsFromStorage(): BindingMetadataLike[] {
  if (!hasLocalStorage()) return [];
  try {
    const raw = localStorage.getItem(BINDINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function enrichRecordWithBindings(
  record: SeguradoraLogoRecord,
  bindings?: BindingMetadataLike[],
  cachedAtOverride?: string
): SeguradoraLogoRecord {
  const sourceBindings =
    bindings && bindings.length > 0 ? bindings : readBindingsFromStorage();
  const logoKey = normalizeInsurerNameKey(record.insurer_name);
  const matchedBinding = sourceBindings.find((b) => {
    const bId = String(b.bindingId || b.insurerId || '').trim();
    if (bId && bId === record.logoId) return true;
    const bNameKey = normalizeInsurerNameKey(String(b.insurerName || ''));
    return Boolean(bNameKey && logoKey && bNameKey === logoKey);
  });

  const linkedLegalNames = dedupeList([
    ...(record.linkedLegalNames || []),
    ...(matchedBinding?.legalNames || []),
  ]);
  const linkedAliases = dedupeList([
    ...(record.linkedAliases || []),
    ...(matchedBinding?.aliases || []),
  ]);
  const linkedCnpjs = dedupeList([
    ...(record.linkedCnpjs || []),
    ...(matchedBinding?.cnpjs || []),
  ]);

  return {
    ...record,
    cacheSource: record.cacheSource || 'cloud',
    pendingSync: Boolean(record.pendingSync),
    cachedAt: cachedAtOverride || record.cachedAt || new Date().toISOString(),
    linkedLegalNames,
    linkedAliases,
    linkedCnpjs,
  };
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_LOGOS)) {
          db.createObjectStore(STORE_LOGOS, { keyPath: 'logoId' });
        }
        if (!db.objectStoreNames.contains(STORE_ASSETS)) {
          db.createObjectStore(STORE_ASSETS, { keyPath: 'assetKey' });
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

async function idbGetAllLogos(): Promise<SeguradoraLogoRecord[] | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOGOS, 'readonly');
      const store = tx.objectStore(STORE_LOGOS);
      const req = store.getAll();
      req.onsuccess = () => {
        const res = Array.isArray(req.result) ? (req.result as SeguradoraLogoRecord[]) : [];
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

async function idbPutLogos(records: SeguradoraLogoRecord[]): Promise<boolean> {
  if (records.length === 0) return true;
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOGOS, 'readwrite');
      const store = tx.objectStore(STORE_LOGOS);
      for (const rec of records) {
        store.put(rec);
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

async function idbDeleteLogos(logoIds: string[]): Promise<boolean> {
  if (logoIds.length === 0) return true;
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOGOS, 'readwrite');
      const store = tx.objectStore(STORE_LOGOS);
      for (const id of logoIds) {
        store.delete(id);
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

function readFallbackStorageMap(): Record<string, SeguradoraLogoRecord> {
  if (!hasLocalStorage()) return {};
  try {
    const raw = localStorage.getItem(LOGOS_FALLBACK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, SeguradoraLogoRecord>;
    }
    return {};
  } catch {
    return {};
  }
}

function writeFallbackStorageMap(map: Record<string, SeguradoraLogoRecord>): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(LOGOS_FALLBACK_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Se exceder cota do localStorage, prioriza itens pendentes locais para não perder envios
    try {
      const pendingOnly: Record<string, SeguradoraLogoRecord> = {};
      for (const [id, rec] of Object.entries(map)) {
        if (rec.pendingSync) pendingOnly[id] = rec;
      }
      if (Object.keys(pendingOnly).length > 0) {
        localStorage.setItem(LOGOS_FALLBACK_STORAGE_KEY, JSON.stringify(pendingOnly));
      } else {
        localStorage.removeItem(LOGOS_FALLBACK_STORAGE_KEY);
      }
    } catch {
      // IndexedDB e metadados preservam o restante
    }
  }
}

function toMetaSummary(rec: SeguradoraLogoRecord): LogoCacheMetaSummary {
  return {
    logoId: rec.logoId,
    insurer_name: rec.insurer_name,
    entity_type: rec.entity_type,
    mime_type: rec.mime_type,
    updatedByUid: rec.updatedByUid,
    updatedByName: rec.updatedByName,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    cachedAt: rec.cachedAt || new Date().toISOString(),
    cacheSource: rec.cacheSource || 'cloud',
    pendingSync: Boolean(rec.pendingSync),
    pendingAction: rec.pendingAction,
    linkedLegalNames: rec.linkedLegalNames || [],
    linkedAliases: rec.linkedAliases || [],
    linkedCnpjs: rec.linkedCnpjs || [],
  };
}

function writeMetaStorage(map: Record<string, SeguradoraLogoRecord>): void {
  if (!hasLocalStorage()) return;
  try {
    const meta: Record<string, LogoCacheMetaSummary> = {};
    for (const [id, rec] of Object.entries(map)) {
      meta[id] = toMetaSummary(rec);
    }
    localStorage.setItem(LOGOS_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // ignore quota errors
  }
}

export function readCachedLogosMetaSummary(): Record<string, LogoCacheMetaSummary> {
  if (!hasLocalStorage()) return {};
  try {
    const raw = localStorage.getItem(LOGOS_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, LogoCacheMetaSummary>)
      : {};
  } catch {
    return {};
  }
}

async function readAllRawCachedMap(): Promise<Record<string, SeguradoraLogoRecord>> {
  const merged: Record<string, SeguradoraLogoRecord> = {};

  // 1) Memória (mesma sessão)
  for (const [id, rec] of memoryLogosStore.entries()) {
    merged[id] = rec;
  }

  // 2) Fallback localStorage
  const fallback = readFallbackStorageMap();
  for (const [id, rec] of Object.entries(fallback)) {
    if (!merged[id] && rec && typeof rec.logoId === 'string') {
      merged[id] = rec;
    }
  }

  // 3) IndexedDB (fonte primária persistente para binários)
  const idbList = await idbGetAllLogos();
  if (idbList) {
    for (const rec of idbList) {
      if (rec && typeof rec.logoId === 'string') {
        merged[rec.logoId] = rec;
        memoryLogosStore.set(rec.logoId, rec);
      }
    }
  }

  return merged;
}

async function persistFullRawCacheMap(map: Record<string, SeguradoraLogoRecord>): Promise<void> {
  const existingIds = new Set(memoryLogosStore.keys());
  const idbList = await idbGetAllLogos();
  if (idbList) {
    for (const rec of idbList) existingIds.add(rec.logoId);
  }

  memoryLogosStore.clear();
  const recordsToPut: SeguradoraLogoRecord[] = [];
  for (const [id, rec] of Object.entries(map)) {
    memoryLogosStore.set(id, rec);
    recordsToPut.push(rec);
  }

  const removedIds = Array.from(existingIds).filter((id) => !map[id]);
  if (removedIds.length > 0) {
    await idbDeleteLogos(removedIds);
  }
  const idbOk = await idbPutLogos(recordsToPut);
  if (!idbOk) {
    writeFallbackStorageMap(map);
  } else {
    // Mesmo com IndexedDB ok, mantém itens pequenos/pendentes no fallback se couber
    writeFallbackStorageMap(map);
  }
  writeMetaStorage(map);
}

/**
 * Carrega logos salvas no cache local (IndexedDB + fallback localStorage).
 * Por padrão omite exclusões pendentes de sincronização (pendingAction === 'delete').
 */
export async function loadCachedInsurerLogos(options?: {
  includePendingDeletes?: boolean;
}): Promise<Record<string, SeguradoraLogoRecord>> {
  const raw = await readAllRawCachedMap();
  if (options?.includePendingDeletes) {
    return mergeSeededOfficialLogos(raw);
  }
  const visible: Record<string, SeguradoraLogoRecord> = {};
  for (const [id, rec] of Object.entries(raw)) {
    if (rec.pendingSync && rec.pendingAction === 'delete') continue;
    if (!rec.data_url || !rec.data_url.startsWith('data:image/')) continue;
    visible[id] = rec;
  }
  return mergeSeededOfficialLogos(visible);
}

/**
 * Versão síncrona rápida para testes / primeira renderização quando há fallback ou memória populada.
 */
export function loadCachedInsurerLogosSync(): Record<string, SeguradoraLogoRecord> {
  const result: Record<string, SeguradoraLogoRecord> = {};
  const fallback = readFallbackStorageMap();
  for (const [id, rec] of Object.entries(fallback)) {
    if (rec.pendingSync && rec.pendingAction === 'delete') continue;
    if (rec.data_url && rec.data_url.startsWith('data:image/')) {
      result[id] = rec;
    }
  }
  for (const [id, rec] of memoryLogosStore.entries()) {
    if (rec.pendingSync && rec.pendingAction === 'delete') {
      delete result[id];
      continue;
    }
    if (rec.data_url && rec.data_url.startsWith('data:image/')) {
      result[id] = rec;
    }
  }
  return mergeSeededOfficialLogos(result);
}

export async function loadCachedInsurerLogoById(
  logoId: string,
  options?: { includePendingDeletes?: boolean }
): Promise<SeguradoraLogoRecord | null> {
  const all = await loadCachedInsurerLogos(options);
  return all[logoId] || null;
}

/**
 * Salva logo alterada/importada offline ou sob cota como pendente de sincronização.
 */
export async function saveLocalPendingLogoToCache(
  record: SeguradoraLogoRecord,
  bindings?: BindingMetadataLike[]
): Promise<SeguradoraLogoRecord> {
  const nowIso = new Date().toISOString();
  const enriched = enrichRecordWithBindings(
    {
      ...record,
      cacheSource: 'local',
      pendingSync: true,
      pendingAction: 'upsert',
      cachedAt: nowIso,
    },
    bindings,
    nowIso
  );
  const current = await readAllRawCachedMap();
  current[enriched.logoId] = enriched;
  await persistFullRawCacheMap(current);
  return enriched;
}

/**
 * Salva logo confirmada na nuvem no cache local (preservando dados de vínculo e data/hora do cache).
 */
export async function markLogoSyncedToCache(
  record: SeguradoraLogoRecord,
  bindings?: BindingMetadataLike[]
): Promise<SeguradoraLogoRecord> {
  const nowIso = new Date().toISOString();
  const enriched = enrichRecordWithBindings(
    {
      ...record,
      cacheSource: 'cloud',
      pendingSync: false,
      pendingAction: undefined,
      cachedAt: nowIso,
    },
    bindings,
    nowIso
  );
  const current = await readAllRawCachedMap();
  current[enriched.logoId] = enriched;
  await persistFullRawCacheMap(current);
  return enriched;
}

/**
 * Marca remoção pendente de uma logo quando nuvem/cota está indisponível.
 */
export async function markLocalPendingLogoDeleteInCache(
  logoId: string,
  existingRecord?: SeguradoraLogoRecord | null
): Promise<void> {
  const nowIso = new Date().toISOString();
  const current = await readAllRawCachedMap();
  const target = current[logoId] || existingRecord;
  if (!target) return;
  current[logoId] = {
    ...target,
    cacheSource: 'local',
    pendingSync: true,
    pendingAction: 'delete',
    cachedAt: nowIso,
    updatedAt: nowIso,
  };
  await persistFullRawCacheMap(current);
}

/**
 * Remove definitivamente uma logo do cache local (após deleteDoc na nuvem).
 */
export async function deleteLogoFromCache(logoId: string): Promise<void> {
  const current = await readAllRawCachedMap();
  if (current[logoId]) {
    delete current[logoId];
    await persistFullRawCacheMap(current);
  }
}

/**
 * Mescla snapshot remoto do Firestore com o cache local sem jamais apagar
 * alterações pendentes locais nem limpar o cache quando o snapshot é vazio/cache-only.
 */
export async function mergeRemoteLogosWithCache(
  remoteMap: Record<string, SeguradoraLogoRecord>,
  options: {
    isAuthoritativeCloudSnapshot: boolean;
    bindings?: BindingMetadataLike[];
  }
): Promise<Record<string, SeguradoraLogoRecord>> {
  const currentRaw = await readAllRawCachedMap();
  const nowIso = new Date().toISOString();
  const nextRaw: Record<string, SeguradoraLogoRecord> = {};

  const remoteEntries = Object.entries(remoteMap);

  // Mantém itens do cache local conforme regra de autoridade
  for (const [id, cached] of Object.entries(currentRaw)) {
    if (cached.pendingSync) {
      // Nunca descarta pendentes locais até sincronizar
      nextRaw[id] = enrichRecordWithBindings(cached, options.bindings, cached.cachedAt);
      continue;
    }

    if (remoteMap[id]) {
      // Será atualizado pelo bloco remoto abaixo
      continue;
    }

    // Se o snapshot NÃO veio do servidor (fromCache) ou veio vazio por falha, preserva cache anterior
    if (!options.isAuthoritativeCloudSnapshot || remoteEntries.length === 0) {
      nextRaw[id] = enrichRecordWithBindings(cached, options.bindings, cached.cachedAt);
    }
  }

  for (const [id, remoteRec] of remoteEntries) {
    const localPending = currentRaw[id];
    if (localPending?.pendingSync) {
      // Alteração local pendente prevalece visualmente até sincronizar
      nextRaw[id] = enrichRecordWithBindings(localPending, options.bindings, localPending.cachedAt);
      continue;
    }
    nextRaw[id] = enrichRecordWithBindings(
      {
        ...remoteRec,
        cacheSource: 'cloud',
        pendingSync: false,
        pendingAction: undefined,
        cachedAt: nowIso,
      },
      options.bindings,
      nowIso
    );
  }

  await persistFullRawCacheMap(nextRaw);

  const visible: Record<string, SeguradoraLogoRecord> = {};
  for (const [id, rec] of Object.entries(nextRaw)) {
    if (rec.pendingSync && rec.pendingAction === 'delete') continue;
    if (!rec.data_url || !rec.data_url.startsWith('data:image/')) continue;
    visible[id] = rec;
  }
  return visible;
}

/**
 * Atualiza razão social / aliases / CNPJs nos registros em cache quando os vínculos mudam.
 */
export async function refreshCachedLogosBindingMetadata(
  bindings: BindingMetadataLike[]
): Promise<Record<string, SeguradoraLogoRecord>> {
  const currentRaw = await readAllRawCachedMap();
  const updatedRaw: Record<string, SeguradoraLogoRecord> = {};
  for (const [id, rec] of Object.entries(currentRaw)) {
    updatedRaw[id] = enrichRecordWithBindings(rec, bindings, rec.cachedAt);
  }
  await persistFullRawCacheMap(updatedRaw);
  const visible: Record<string, SeguradoraLogoRecord> = {};
  for (const [id, rec] of Object.entries(updatedRaw)) {
    if (rec.pendingSync && rec.pendingAction === 'delete') continue;
    if (!rec.data_url || !rec.data_url.startsWith('data:image/')) continue;
    visible[id] = rec;
  }
  return visible;
}

// ---------- Cache local da logo da Rodaleve do Gestor ----------

export function loadCachedRodaleveLogoSync(preferredSourceUrl?: string | null): string | null {
  const source = String(preferredSourceUrl || '').trim();
  const pickIfCompatible = (entry: CachedRodaleveLogoEntry | null): string | null => {
    if (!entry?.dataUrl || !entry.dataUrl.startsWith('data:image/')) return null;
    if (!source) return entry.dataUrl;
    if (source.startsWith('data:image/')) return source;
    if (!entry.sourceUrl || entry.sourceUrl === source) return entry.dataUrl;
    return entry.dataUrl;
  };

  if (memoryRodaleveLogo) {
    const hit = pickIfCompatible(memoryRodaleveLogo);
    if (hit) return hit;
  }

  if (hasLocalStorage()) {
    try {
      const raw = localStorage.getItem(RODALEVE_LOGO_CACHE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CachedRodaleveLogoEntry;
        memoryRodaleveLogo = parsed;
        const hit = pickIfCompatible(parsed);
        if (hit) return hit;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export async function loadCachedRodaleveLogo(
  preferredSourceUrl?: string | null
): Promise<CachedRodaleveLogoEntry | null> {
  const syncHit = loadCachedRodaleveLogoSync(preferredSourceUrl);
  const db = await openCacheDb();
  if (db) {
    const idbEntry = await new Promise<CachedRodaleveLogoEntry | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_ASSETS, 'readonly');
        const store = tx.objectStore(STORE_ASSETS);
        const req = store.get('rodaleve_gestor_logo');
        req.onsuccess = () => {
          db.close();
          resolve((req.result as CachedRodaleveLogoEntry | undefined) || null);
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

    if (idbEntry?.dataUrl?.startsWith('data:image/')) {
      memoryRodaleveLogo = idbEntry;
      if (hasLocalStorage()) {
        try {
          localStorage.setItem(RODALEVE_LOGO_CACHE_STORAGE_KEY, JSON.stringify(idbEntry));
        } catch {
          // ignore
        }
      }
      return idbEntry;
    }
  }

  if (syncHit) {
    return (
      memoryRodaleveLogo || {
        assetKey: 'rodaleve_gestor_logo',
        sourceUrl: String(preferredSourceUrl || '').trim(),
        dataUrl: syncHit,
        cachedAt: new Date().toISOString(),
      }
    );
  }
  return null;
}

export async function saveCachedRodaleveLogo(
  sourceUrl: string,
  dataUrl: string
): Promise<CachedRodaleveLogoEntry | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  const entry: CachedRodaleveLogoEntry = {
    assetKey: 'rodaleve_gestor_logo',
    sourceUrl: String(sourceUrl || '').trim() || 'inline',
    dataUrl,
    cachedAt: new Date().toISOString(),
  };
  memoryRodaleveLogo = entry;
  if (hasLocalStorage()) {
    try {
      localStorage.setItem(RODALEVE_LOGO_CACHE_STORAGE_KEY, JSON.stringify(entry));
    } catch {
      // ignore localStorage quota
    }
  }
  const db = await openCacheDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_ASSETS, 'readwrite');
        tx.objectStore(STORE_ASSETS).put(entry);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve();
      }
    });
  }
  return entry;
}

export function clearMemoryLogoCacheForTests(): void {
  memoryLogosStore.clear();
  memoryRodaleveLogo = null;
}
