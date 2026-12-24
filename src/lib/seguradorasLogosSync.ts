import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  limit,
} from 'firebase/firestore';
import DOMPurify from 'dompurify';
import {
  auth,
  firestore,
  mapFirestoreErrorCodeToHttpStatus,
} from './firebase.ts';
import {
  hasFirebaseStaffSession,
  isGestorOrAdminRole,
  type StaffRole,
} from './staffProfiles.ts';
import {
  enqueueOfflineMutation,
  flushOfflineMutations,
  isOfflineOrQuotaError,
  isQuotaExceededError,
  listOfflineMutations,
  removeOfflineMutation,
  type OfflineMutationItem,
  type OfflineSyncHandler,
} from './offlineMutationQueue.ts';
import {
  deleteLogoFromCache,
  loadCachedInsurerLogoById,
  loadCachedInsurerLogos,
  markLocalPendingLogoDeleteInCache,
  markLogoSyncedToCache,
  mergeRemoteLogosWithCache,
  saveLocalPendingLogoToCache,
  type LogosCloudStatus,
  type LogosSyncStateMeta,
} from './seguradorasLogosCache.ts';
import type {
  InsurerEntityType,
  SeguradoraLogoMimeType,
  SeguradoraLogoRecord,
  UserRole,
} from '../types.ts';
import { normalizeInsurerNameKey } from '../utils/seguradoras.ts';
import { mergeSeededOfficialLogos } from './officialInsurerLogosSeed.ts';

export { mergeSeededOfficialLogos } from './officialInsurerLogosSeed.ts';
export type { LogosCloudStatus, LogosSyncStateMeta };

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
  const cached = await loadCachedInsurerLogos();
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser)) {
    return mergeSeededOfficialLogos(cached);
  }
  try {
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
    const merged = await mergeRemoteLogosWithCache(map, {
      isAuthoritativeCloudSnapshot: !snap.metadata?.fromCache,
    });
    return mergeSeededOfficialLogos(merged);
  } catch {
    return mergeSeededOfficialLogos(cached);
  }
}

export function subscribeSeguradoraLogos(
  onData: (logosById: Record<string, SeguradoraLogoRecord>) => void,
  onError?: (err: Error, meta?: { code?: string; httpStatus?: number; status?: LogosCloudStatus }) => void,
  onStatus?: (meta: LogosSyncStateMeta) => void
): () => void {
  let cancelled = false;
  const fbUser = auth.currentUser;
  const signedIn = hasFirebaseStaffSession(fbUser);

  onStatus?.({ status: signedIn ? 'loading' : 'offline' });

  void loadCachedInsurerLogos().then((cached) => {
    if (!cancelled) {
      onData(mergeSeededOfficialLogos(cached));
    }
  });

  if (!signedIn) {
    return () => {
      cancelled = true;
    };
  }

  const colRef = query(collection(firestore, LOGOS_COLLECTION), limit(200));
  const unsub = onSnapshot(
    colRef,
    (snapshot) => {
      if (cancelled) return;
      const fromCache = Boolean(snapshot.metadata?.fromCache);
      const map: Record<string, SeguradoraLogoRecord> = {};
      snapshot.forEach((docSnap) => {
        const decoded = decodeLogoDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (decoded) {
          map[docSnap.id] = decoded;
        }
      });

      void mergeRemoteLogosWithCache(map, {
        isAuthoritativeCloudSnapshot: !fromCache,
      }).then((merged) => {
        if (cancelled) return;
        onData(mergeSeededOfficialLogos(merged));
        if (fromCache && snapshot.empty) {
          onStatus?.({ status: 'offline' });
        } else {
          onStatus?.({
            status: 'cloud',
            lastSyncedAt: new Date().toISOString(),
          });
        }
      });
    },
    (error) => {
      if (cancelled) return;
      const code = (error as { code?: string })?.code || '';
      const httpStatus = mapFirestoreErrorCodeToHttpStatus(code);
      const errObj = error instanceof Error ? error : new Error(String(error));
      const status: LogosCloudStatus = isQuotaExceededError(error)
        ? 'quota'
        : isOfflineOrQuotaError(error)
          ? 'offline'
          : 'error';

      onStatus?.({
        status,
        errorMessage: errObj.message,
      });

      // Nunca apaga o cache local quando a nuvem falha por cota/offline
      void loadCachedInsurerLogos().then((cached) => {
        if (!cancelled) {
          onData(mergeSeededOfficialLogos(cached));
        }
      });

      if (onError) {
        onError(errObj, { code, httpStatus, status });
      }
    }
  );

  return () => {
    cancelled = true;
    unsub();
  };
}

const CORPORATE_NOISE_WORDS = new Set([
  'ltda',
  'me',
  'epp',
  'eireli',
  'sa',
  'cia',
  'companhia',
  'de',
  'do',
  'da',
  'dos',
  'das',
  'e',
  'em',
  'gerais',
  'seguro',
  'seguros',
  'seguradora',
  'seguradoras',
  'associacao',
  'associação',
  'beneficios',
  'clube',
  'grupo',
  'sociedade',
  'anonima',
  'corretora',
  'servico',
  'servicos',
  'administradora',
  'residencia',
  'previdencia',
  'vida',
  'ramos',
  'elementares',
  'brasil',
  'brasileira',
  'nacional',
  'protecao',
  'veicular',
]);

export function normalizeCorporateInsurerKey(raw: string): string {
  const base = normalizeInsurerNameKey(raw)
    .replace(/\bs\s*\.?\s*\/?\s*a\.?\b/g, ' ')
    .replace(/\bauto\s*\/\s*re\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!base) return '';
  const tokens = base.split(/\s+/).filter(Boolean);
  const filtered = tokens.filter((tok) => !CORPORATE_NOISE_WORDS.has(tok));
  return (filtered.length > 0 ? filtered : tokens).join(' ');
}

export const INSURER_MATCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  // 19 Associações
  'zeus-protecao-veicular': ['zeus protecao veicular', 'zeus protecao', 'zeus pv', 'zeus'],
  'br-motos': ['br motos', 'brmotos', 'br moto', 'brmoto'],
  'ative-motos': ['ative motos', 'ativemotos', 'ative moto', 'ativa motos', 'ative'],
  'protecar': ['protecar', 'prote car', 'protecar protecao veicular', 'protecar brasil', 'aapvc protecao veicular', 'aapvc'],
  'forca-car': ['forca car', 'forcacar', 'forca car protecao veicular'],
  'atlas': ['atlas', 'atlas protecao', 'atlas protecao veicular', 'atlas seguros', 'atlas beneficios'],
  'bem-car': ['bem car', 'bemcar', 'bem car protecao veicular', 'bem protege'],
  'auto-7': ['auto 7', 'auto7', 'auto sete', 'autosete'],
  'apvs-brasil': ['apvs brasil', 'apvs', 'apvs protecao veicular', 'associacao de protecao veicular e servicos sociais'],
  'proauto': ['proauto', 'pro auto', 'proauto protecao veicular'],
  'avap': ['avap', 'avap protecao veicular', 'avap brasil'],
  'uniauto': ['uniauto', 'uni auto', 'uniauto protecao veicular', 'uniauto protecao'],
  'lion-protecao-veicular': ['lion protecao veicular', 'lion protecao', 'lion pv', 'lion', 'lion beneficios'],
  'agv-brasil': ['agv brasil', 'agv', 'agv protecao veicular'],
  'america-protecao-veicular': ['america protecao veicular', 'america protecao', 'america pv', 'america beneficios'],
  'solidy-protecao-veicular': ['solidy protecao veicular', 'solidy protecao', 'solidy pv', 'solidy'],
  'lider-protecao-veicular': ['lider protecao veicular', 'lider protecao', 'lider pv', 'lider'],
  'prime-protecao-veicular': ['prime protecao veicular', 'prime protecao', 'prime pv', 'prime beneficios'],
  'segurauto': ['segurauto', 'segur auto', 'segurauto protecao veicular'],
  'pro-motos': ['pro motos', 'promotos', 'pro moto', 'promoto', 'pro motos protecao veicular'],
  'protege-mais-auto-clube': ['protege mais auto clube beneficios', 'protege mais auto clube e beneficios', 'protege mais auto clube', 'protege auto clube'],
  'protemax': ['associ de benefi automotivos protemax', 'associacao de beneficios automotivos protemax', 'protemax clube de beneficios', 'protemax'],
  'alamo-beneficios': ['alamo associacao de assistencia e beneficios', 'alamo beneficios', 'alamo'],
  'tottal-motos': ['tottalmotos associacao de beneficios mutuos', 'tottal motos associacao de beneficios mutuos', 'tottal motos protecao veicular', 'tottalmotos', 'tottal motos'],
  // 15 Seguradoras
  'ituran': ['ituran', 'ituran com seguro', 'ituran sistemas', 'ituran monitoramento'],
  'youse': ['youse', 'youse seguros', 'caixa seguradora', 'youse caixa'],
  'outras-seguradoras': ['outras seguradoras', 'outra seguradora', 'outras', 'diversas'],
  'porto-seguro': ['porto seguro', 'portoseguro', 'porto seguro cia', 'porto seguros', 'porto'],
  'azul-seguros': ['azul seguros', 'azul companhia', 'azul seguro', 'azul'],
  'itau-seguros': ['itau seguros', 'itau auto', 'itau seguradora', 'itau unibanco seguros', 'itau'],
  'tokio-marine': ['tokio marine', 'tokiomarine', 'tokio marine seguradora', 'tokyo marine', 'tokio'],
  'suhai': ['suhai seguradora', 'suhai seguros', 'suhai'],
  'allianz': ['allianz', 'allianz seguros', 'alianz', 'allianz seguradora'],
  'mapfre': ['mapfre', 'mapfre seguros', 'mapfre seguradora', 'mafre', 'mapfre vera cruz'],
  'bradesco-seguros': ['bradesco seguros', 'bradesco auto', 'bradesco seguradora', 'bradesco'],
  'hdi-seguros': ['hdi seguros', 'hdi seguradora', 'hdi global', 'hdi'],
  'liberty-yelum': ['liberty yelum', 'liberty', 'yelum', 'liberty seguros', 'yelum seguros', 'yelum seguradora', 'liberty seguradora'],
  'zurich': ['zurich', 'zurich seguros', 'zurich minas brasil', 'zurich seguradora', 'zurich santander'],
  'sompo-seguros': ['sompo seguros s a', 'sompo seguros sa', 'sompo seguros', 'sompo'],
};

const ALIAS_LOOKUP_ENTRIES: ReadonlyArray<{
  canonicalId: string;
  aliasRaw: string;
  aliasCorp: string;
}> = Object.entries(INSURER_MATCH_ALIASES)
  .flatMap(([canonicalId, aliases]) =>
    aliases.map((alias) => ({
      canonicalId,
      aliasRaw: normalizeInsurerNameKey(alias).replace(/[^a-z0-9]+/g, ' ').trim(),
      aliasCorp: normalizeCorporateInsurerKey(alias),
    }))
  )
  .filter((entry) => entry.aliasRaw.length > 0)
  .sort((a, b) => b.aliasRaw.length - a.aliasRaw.length);

function matchesWordBoundary(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  if (haystack === needle) return true;
  if (needle.length < 3) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(haystack);
}

export function resolveCanonicalInsurerId(insurerName: string): string | null {
  const rawSlug = buildInsurerLogoDocId(insurerName);
  if (rawSlug && INSURER_MATCH_ALIASES[rawSlug]) {
    return rawSlug;
  }

  const rawSpaced = normalizeInsurerNameKey(insurerName)
    .replace(/\bs\s*\.?\s*\/?\s*a\.?\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const corpSpaced = normalizeCorporateInsurerKey(insurerName);

  if (!rawSpaced && !corpSpaced) return null;

  // 1) Exato no alias normalizado ou corporativo
  for (const entry of ALIAS_LOOKUP_ENTRIES) {
    if (entry.aliasRaw === rawSpaced || (corpSpaced && entry.aliasCorp === corpSpaced)) {
      return entry.canonicalId;
    }
  }

  // 2) Casamento por fronteira de palavra (mais específico primeiro)
  for (const entry of ALIAS_LOOKUP_ENTRIES) {
    if (entry.canonicalId === 'outras-seguradoras') continue;
    if (
      matchesWordBoundary(rawSpaced, entry.aliasRaw) ||
      (entry.aliasCorp && matchesWordBoundary(corpSpaced, entry.aliasCorp))
    ) {
      return entry.canonicalId;
    }
  }

  // 3) Verifica se "outras seguradoras" bate explicitamente
  if (matchesWordBoundary(rawSpaced, 'outras seguradoras') || rawSpaced === 'outras') {
    return 'outras-seguradoras';
  }

  return null;
}

export function findLogoForInsurerName(
  logosById: Record<string, SeguradoraLogoRecord>,
  insurerName: string
): SeguradoraLogoRecord | null {
  if (!insurerName || !insurerName.trim()) return null;

  const targetId = buildInsurerLogoDocId(insurerName);
  if (logosById[targetId]) return logosById[targetId];

  const targetKey = normalizeInsurerNameKey(insurerName);
  const targetCorp = normalizeCorporateInsurerKey(insurerName);
  const allRecords = Object.values(logosById);
  if (allRecords.length === 0) return null;

  // 1) Nome normalizado exato
  if (targetKey) {
    for (const record of allRecords) {
      if (normalizeInsurerNameKey(record.insurer_name) === targetKey) {
        return record;
      }
    }
  }

  // 2) Canonical ID (casa razão social completa da O.S. com nome curto do catálogo)
  const canonicalId = resolveCanonicalInsurerId(insurerName);
  if (canonicalId) {
    if (logosById[canonicalId]) return logosById[canonicalId];
    for (const record of allRecords) {
      if (
        buildInsurerLogoDocId(record.insurer_name) === canonicalId ||
        resolveCanonicalInsurerId(record.insurer_name) === canonicalId
      ) {
        return record;
      }
    }
  }

  // 3) Chave corporativa exata (sem S.A., LTDA, Seguros, Proteção Veicular, etc.)
  if (targetCorp) {
    for (const record of allRecords) {
      if (normalizeCorporateInsurerKey(record.insurer_name) === targetCorp) {
        return record;
      }
    }
  }

  // 4) Fronteira de palavra usando os nomes cadastrados (mais longo primeiro)
  const rawSpaced = targetKey
    .replace(/\bs\s*\.?\s*\/?\s*a\.?\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const candidates = allRecords
    .map((record) => ({
      record,
      corp: normalizeCorporateInsurerKey(record.insurer_name),
      raw: normalizeInsurerNameKey(record.insurer_name)
        .replace(/[^a-z0-9]+/g, ' ')
        .trim(),
    }))
    .filter((c) => c.corp.length >= 3 || c.raw.length >= 3)
    .sort((a, b) => b.corp.length - a.corp.length);

  for (const c of candidates) {
    if (
      matchesWordBoundary(rawSpaced, c.raw) ||
      (c.corp && matchesWordBoundary(targetCorp, c.corp))
    ) {
      return c.record;
    }
  }

  return null;
}

const KNOWN_LIGHT_LOGO_IDS = new Set(['atlas', 'lion-protecao-veicular', 'protege-mais-auto-clube']);
const darkBackdropCache = new Map<string, boolean>();

export function hintLogoNeedsDarkBackdrop(insurerName?: string): boolean {
  if (!insurerName) return false;
  const canonical = resolveCanonicalInsurerId(insurerName);
  return canonical ? KNOWN_LIGHT_LOGO_IDS.has(canonical) : false;
}

export function detectLogoNeedsDarkBackdropAsync(
  dataUrl: string,
  insurerName?: string
): Promise<boolean> {
  const cacheKey = `${insurerName || ''}::${dataUrl.slice(0, 64)}:${dataUrl.length}`;
  const cached = darkBackdropCache.get(cacheKey);
  if (typeof cached === 'boolean') {
    return Promise.resolve(cached);
  }
  const fallback = hintLogoNeedsDarkBackdrop(insurerName);
  if (typeof document === 'undefined' || !dataUrl.startsWith('data:image/')) {
    return Promise.resolve(fallback);
  }

  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => {
      resolve(fallback);
    }, 1500);

    img.onerror = () => {
      clearTimeout(timer);
      darkBackdropCache.set(cacheKey, fallback);
      resolve(fallback);
    };

    img.onload = () => {
      clearTimeout(timer);
      try {
        const w = Math.min(96, Math.max(16, img.naturalWidth || 64));
        const h = Math.min(96, Math.max(16, img.naturalHeight || 64));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const pixels = ctx.getImageData(0, 0, w, h).data;

        let opaqueCount = 0;
        let brightOpaqueCount = 0;
        let lumSum = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const a = pixels[i + 3];
          if (a < 40) continue;
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          opaqueCount += 1;
          lumSum += lum;
          if (lum >= 205) brightOpaqueCount += 1;
        }

        if (opaqueCount === 0) {
          darkBackdropCache.set(cacheKey, fallback);
          resolve(fallback);
          return;
        }

        const totalPixels = w * h;
        const transparentRatio = 1 - opaqueCount / totalPixels;
        const avgLum = lumSum / opaqueCount;
        const brightRatio = brightOpaqueCount / opaqueCount;

        // Logos com fundo transparente e traço majoritariamente branco/claro exigem fundo escuro
        const needsDark =
          (transparentRatio >= 0.12 && (avgLum >= 195 || brightRatio >= 0.62)) ||
          (fallback && transparentRatio >= 0.08 && (avgLum >= 120 || brightRatio >= 0.15));

        darkBackdropCache.set(cacheKey, needsDark);
        resolve(needsDark);
      } catch {
        darkBackdropCache.set(cacheKey, fallback);
        resolve(fallback);
      }
    };

    img.src = dataUrl;
  });
}

export interface SeguradoraLogoPreparedUpload {
  mimeType: SeguradoraLogoMimeType;
  dataUrl: string;
}

export interface SeguradoraLogoCloudOps {
  hasSession?: () => { signedIn: boolean; uid: string };
  writeLogo?: (payload: {
    logoId: string;
    insurer_name: string;
    entity_type: InsurerEntityType;
    mime_type: SeguradoraLogoMimeType;
    data_url: string;
    updatedByUid: string;
    updatedByName: string;
  }) => Promise<void>;
}

async function defaultWriteLogoToFirestore(payload: {
  logoId: string;
  insurer_name: string;
  entity_type: InsurerEntityType;
  mime_type: SeguradoraLogoMimeType;
  data_url: string;
  updatedByUid: string;
  updatedByName: string;
}): Promise<void> {
  const docRef = doc(firestore, LOGOS_COLLECTION, payload.logoId);
  const existingSnap = await withTimeout(
    getDoc(docRef),
    `verificação da logo ${payload.insurer_name}`
  );
  if (existingSnap.exists()) {
    await withTimeout(
      updateDoc(docRef, {
        insurer_name: payload.insurer_name,
        entity_type: payload.entity_type,
        mime_type: payload.mime_type,
        data_url: payload.data_url,
        updatedByUid: payload.updatedByUid,
        updatedByName: payload.updatedByName,
        updatedAt: serverTimestamp(),
      }),
      `atualização da logo ${payload.insurer_name}`
    );
  } else {
    await withTimeout(
      setDoc(docRef, {
        logoId: payload.logoId,
        insurer_name: payload.insurer_name,
        entity_type: payload.entity_type,
        mime_type: payload.mime_type,
        data_url: payload.data_url,
        updatedByUid: payload.updatedByUid,
        updatedByName: payload.updatedByName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      `criação da logo ${payload.insurer_name}`
    );
  }
}

export async function saveSeguradoraLogo(params: {
  insurerName: string;
  entityType: InsurerEntityType;
  file?: File;
  preparedUpload?: SeguradoraLogoPreparedUpload;
  actorUid?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  actorRole?: UserRole | StaffRole | string | null;
  cloudOps?: SeguradoraLogoCloudOps;
}): Promise<{
  ok: boolean;
  synced?: boolean;
  pendingSync?: boolean;
  pendingReason?: string;
  record?: SeguradoraLogoRecord;
  error?: string;
}> {
  if (params.actorRole && !isGestorOrAdminRole(params.actorRole)) {
    return {
      ok: false,
      error: 'Sem permissão (HTTP 403) para salvar logos. Apenas Gestor ou Administrador pode gerenciar logos.',
    };
  }

  let prepared: { ok: true; mimeType: SeguradoraLogoMimeType; dataUrl: string } | { ok: false; error: string };
  if (params.preparedUpload) {
    prepared = {
      ok: true,
      mimeType: params.preparedUpload.mimeType,
      dataUrl: params.preparedUpload.dataUrl,
    };
  } else if (params.file) {
    prepared = await prepareLogoFileForCloud(params.file);
  } else {
    return { ok: false, error: 'Nenhum arquivo de imagem informado.' };
  }

  if (!prepared.ok) {
    return { ok: false, error: prepared.error };
  }

  const sessionFromOps = params.cloudOps?.hasSession?.();
  const fbUser = auth.currentUser;
  const signedIn = sessionFromOps
    ? sessionFromOps.signedIn
    : hasFirebaseStaffSession(fbUser) && Boolean(fbUser);
  const logoId = buildInsurerLogoDocId(params.insurerName);
  const safeName = params.insurerName.trim().slice(0, 120);
  const actorUid = String(
    sessionFromOps?.uid || fbUser?.uid || params.actorUid || 'local'
  ).trim();
  const actorName = String(
    params.actorName || fbUser?.displayName || fbUser?.email || 'Gestor Rodaleve'
  )
    .trim()
    .slice(0, 120);
  const actorEmail = String(params.actorEmail || fbUser?.email || '').trim();
  const nowIso = new Date().toISOString();
  const authorizedInApp = isGestorOrAdminRole(params.actorRole);

  const candidateRecord: SeguradoraLogoRecord = {
    logoId,
    insurer_name: safeName,
    entity_type: params.entityType,
    mime_type: prepared.mimeType,
    data_url: prepared.dataUrl,
    updatedByUid: actorUid,
    updatedByName: actorName,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Preserva cópia anterior para rollback apenas se usuário não tiver permissão no app
  const previousCached = await loadCachedInsurerLogoById(logoId);

  // Salva SEMPRE primeiro no cache local (IndexedDB + metadados) antes de qualquer chamada à nuvem
  const pendingRecord = await saveLocalPendingLogoToCache(candidateRecord);

  const enqueueLogoUpsert = (reason: string) => {
    enqueueOfflineMutation({
      entityType: 'seguradora_logo',
      entityId: logoId,
      label: `Logo: ${safeName}`,
      action: 'upsert',
      // Nunca grava data_url base64 na fila do localStorage; imagem completa fica no IndexedDB
      payload: {
        logoId,
        insurer_name: safeName,
        entity_type: params.entityType,
        mime_type: prepared.mimeType,
        updatedAt: nowIso,
      },
      baseUpdatedAt: null,
      actor: {
        uid: actorUid,
        name: actorName,
        email: actorEmail,
      },
      lastError: reason,
    });
  };

  if (!signedIn || !actorUid || actorUid === 'local') {
    const reason = 'Sessão Firebase desconectada — salva no cache local como Pendente de sincronização.';
    enqueueLogoUpsert(reason);
    return {
      ok: true,
      synced: false,
      pendingSync: true,
      pendingReason: reason,
      record: pendingRecord,
    };
  }

  try {
    const writeFn = params.cloudOps?.writeLogo || defaultWriteLogoToFirestore;
    await writeFn({
      logoId,
      insurer_name: safeName,
      entity_type: params.entityType,
      mime_type: prepared.mimeType,
      data_url: prepared.dataUrl,
      updatedByUid: actorUid,
      updatedByName: actorName,
    });

    const syncedRecord = await markLogoSyncedToCache(candidateRecord);
    removeOfflineMutation(`seguradora_logo:${logoId}`);
    return {
      ok: true,
      synced: true,
      pendingSync: false,
      record: syncedRecord,
    };
  } catch (err) {
    const code = String((err as { code?: string })?.code || 'unknown').toLowerCase();
    const httpStatus = mapFirestoreErrorCodeToHttpStatus(code);
    const rawMsg = err instanceof Error ? err.message : String(err);

    if (isOfflineOrQuotaError(err)) {
      const reason = isQuotaExceededError(err)
        ? 'Cota do Firestore indisponível — salva no cache local e marcada como Pendente de sincronização.'
        : 'Conexão indisponível — salva no cache local e marcada como Pendente de sincronização.';
      enqueueLogoUpsert(rawMsg || code);
      return {
        ok: true,
        synced: false,
        pendingSync: true,
        pendingReason: reason,
        record: pendingRecord,
      };
    }

    // Se o usuário é Gestor ou Administrador reconhecido no painel, NUNCA descarta a logo enviada do cache local
    if (authorizedInApp || code.includes('permission-denied')) {
      if (authorizedInApp) {
        const reason = code.includes('permission-denied')
          ? `Permissão Firebase pendente (HTTP ${httpStatus || 403}) — salva no cache local como Pendente de sincronização. Confirme o login Google/E-mail autorizado para enviar à nuvem.`
          : `Falha temporária na nuvem (${code}) — salva no cache local como Pendente de sincronização.`;
        enqueueLogoUpsert(rawMsg || code);
        return {
          ok: true,
          synced: false,
          pendingSync: true,
          pendingReason: reason,
          record: pendingRecord,
        };
      }
    }

    // Somente se actorRole desconhecido e sem autorização: restaura cache anterior
    if (previousCached) {
      if (previousCached.pendingSync) {
        await saveLocalPendingLogoToCache(previousCached);
      } else {
        await markLogoSyncedToCache(previousCached);
      }
    } else {
      await deleteLogoFromCache(logoId);
    }
    removeOfflineMutation(`seguradora_logo:${logoId}`);
    const detail = code.includes('permission-denied')
      ? `Sem permissão (HTTP ${httpStatus || 403}) para salvar logos. Apenas Gestor ou Administrador pode gerenciar logos.`
      : `Erro ao salvar logo na nuvem (${code}): ${rawMsg}`;
    return { ok: false, error: detail };
  }
}

export async function removeSeguradoraLogo(
  insurerName: string,
  options?: {
    actorUid?: string | null;
    actorName?: string | null;
    actorEmail?: string | null;
    actorRole?: UserRole | StaffRole | string | null;
    existingRecord?: SeguradoraLogoRecord | null;
  }
): Promise<{
  ok: boolean;
  synced?: boolean;
  pendingSync?: boolean;
  pendingReason?: string;
  error?: string;
}> {
  if (options?.actorRole && !isGestorOrAdminRole(options.actorRole)) {
    return {
      ok: false,
      error: 'Sem permissão (HTTP 403) para remover logos. Apenas Gestor ou Administrador pode gerenciar logos.',
    };
  }

  const fbUser = auth.currentUser;
  const signedIn = hasFirebaseStaffSession(fbUser) && Boolean(fbUser);
  const logoId = buildInsurerLogoDocId(insurerName);
  const cachedExisting =
    options?.existingRecord || (await loadCachedInsurerLogoById(logoId));
  const authorizedInApp = isGestorOrAdminRole(options?.actorRole);

  const enqueueDelete = (reason: string) => {
    enqueueOfflineMutation({
      entityType: 'seguradora_logo',
      entityId: logoId,
      label: `Remoção de logo: ${insurerName}`,
      action: 'delete',
      payload: {
        logoId,
        insurer_name: insurerName,
      },
      baseUpdatedAt: null,
      actor: {
        uid: String(fbUser?.uid || options?.actorUid || 'local'),
        name: String(options?.actorName || fbUser?.displayName || 'Gestor Rodaleve').slice(0, 120),
        email: String(options?.actorEmail || fbUser?.email || ''),
      },
      lastError: reason,
    });
  };

  if (!signedIn || !fbUser) {
    const reason = 'Sessão Firebase indisponível — remoção marcada como pendente de sincronização.';
    await markLocalPendingLogoDeleteInCache(logoId, cachedExisting);
    enqueueDelete(reason);
    return {
      ok: true,
      synced: false,
      pendingSync: true,
      pendingReason: reason,
    };
  }

  try {
    await withTimeout(
      deleteDoc(doc(firestore, LOGOS_COLLECTION, logoId)),
      `remoção da logo ${insurerName}`
    );
    await deleteLogoFromCache(logoId);
    removeOfflineMutation(`seguradora_logo:${logoId}`);
    return { ok: true, synced: true, pendingSync: false };
  } catch (err) {
    const code = String((err as { code?: string })?.code || 'unknown').toLowerCase();
    const httpStatus = mapFirestoreErrorCodeToHttpStatus(code);
    const rawMsg = err instanceof Error ? err.message : String(err);

    if (isOfflineOrQuotaError(err) || authorizedInApp) {
      const reason = isQuotaExceededError(err)
        ? 'Cota do Firestore indisponível — remoção salva no cache local como pendente.'
        : code.includes('permission-denied')
          ? `Permissão Firebase pendente (HTTP ${httpStatus || 403}) — remoção salva no cache local como pendente.`
          : 'Conexão indisponível — remoção salva no cache local como pendente.';
      await markLocalPendingLogoDeleteInCache(logoId, cachedExisting);
      enqueueDelete(rawMsg || code);
      return {
        ok: true,
        synced: false,
        pendingSync: true,
        pendingReason: reason,
      };
    }

    return {
      ok: false,
      error: code.includes('permission-denied')
        ? `Sem permissão (HTTP ${httpStatus || 403}) para remover logos.`
        : `Falha ao remover logo (${code}): ${rawMsg}`,
    };
  }
}

export function createSeguradoraLogoSyncHandler(): OfflineSyncHandler {
  return {
    applyMutation: async (item: OfflineMutationItem) => {
      const fbUser = auth.currentUser;
      if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
        const err = new Error('Sessão Firebase indisponível para sincronizar logo.') as Error & {
          code?: string;
        };
        err.code = 'unavailable';
        throw err;
      }

      const logoId = item.entityId;
      if (item.action === 'delete') {
        await withTimeout(
          deleteDoc(doc(firestore, LOGOS_COLLECTION, logoId)),
          `remoção pendente da logo ${logoId}`
        );
        await deleteLogoFromCache(logoId);
        return;
      }

      const allRaw = await loadCachedInsurerLogos({ includePendingDeletes: true });
      const cachedRec = allRaw[logoId];
      if (!cachedRec || !cachedRec.data_url || !cachedRec.data_url.startsWith('data:image/')) {
        // Sem binário local disponível para reenviar; remove pendência órfã para não travar fila
        return;
      }

      await defaultWriteLogoToFirestore({
        logoId,
        insurer_name: cachedRec.insurer_name,
        entity_type: cachedRec.entity_type,
        mime_type: cachedRec.mime_type,
        data_url: cachedRec.data_url,
        updatedByUid: fbUser.uid,
        updatedByName: String(
          cachedRec.updatedByName || fbUser.displayName || 'Gestor Rodaleve'
        ).slice(0, 120),
      });
      await markLogoSyncedToCache(cachedRec);
    },
  };
}

export function countPendingSeguradoraLogos(): number {
  return listOfflineMutations({ entityTypes: ['seguradora_logo'] }).length;
}

export async function flushPendingSeguradoraLogos(options?: {
  force?: boolean;
  onlyId?: string;
}): Promise<{
  synced: number;
  conflicts: number;
  failed: number;
  logosById: Record<string, SeguradoraLogoRecord>;
}> {
  const res = await flushOfflineMutations(
    {
      seguradora_logo: createSeguradoraLogoSyncHandler(),
    },
    options
  );
  const logosById = await loadCachedInsurerLogos();
  return {
    ...res,
    logosById,
  };
}
