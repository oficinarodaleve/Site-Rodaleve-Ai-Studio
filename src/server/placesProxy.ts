export const ALLOWED_PLACES_PROXY_ORIGINS: readonly string[] = [
  'https://oficina.oficinarodaleve.workers.dev',
  'https://site-oficina-rodaleve.vercel.app',
  'https://site-oficina-rodaleve.pages.dev',
  'https://oficina.rodaleve.com.br',
  'https://www.oficina.rodaleve.com.br',
  'https://oficinarodaleve.ai.studio',
];

const PAGES_PREVIEW_ORIGIN_REGEX =
  /^https:\/\/[a-z0-9-]{1,63}\.site-oficina-rodaleve\.pages\.dev$/;

const DEFAULT_BIAS_LAT = -14.8522614; // Vitória da Conquista - BA
const DEFAULT_BIAS_LNG = -40.8484967;
const AUTOCOMPLETE_MIN_LEN = 3;
const AUTOCOMPLETE_MAX_LEN = 120;
const PLACE_ID_REGEX = /^[A-Za-z0-9._-]{8,300}$/;
const SESSION_TOKEN_REGEX = /^[A-Za-z0-9_-]{8,128}$/;

const AUTOCOMPLETE_CACHE_TTL_MS = 2 * 60 * 1000;
const DETAILS_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const UPSTREAM_TIMEOUT_MS = 5000;

const RATE_WINDOW_MS = 60 * 1000;
const AUTOCOMPLETE_RATE_LIMIT = 45;
const DETAILS_RATE_LIMIT = 30;
const MAX_RATE_BUCKETS = 2000;

export interface NormalizedPlaceSuggestion {
  id: string;
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

export interface NormalizedPlaceDetails {
  placeId: string;
  formattedAddress: string;
  displayName: string;
  location: { lat: number; lng: number } | null;
}

export interface PlacesProxyResponse<T> {
  status: number;
  body: T;
  headers: Record<string, string>;
}

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const autocompleteCache = new Map<string, CacheEntry<NormalizedPlaceSuggestion[]>>();
const detailsCache = new Map<string, CacheEntry<NormalizedPlaceDetails>>();
const rateBuckets = new Map<string, RateBucket>();

function pruneCacheIfNeeded<T>(cache: Map<string, CacheEntry<T>>, now: number): void {
  if (cache.size < MAX_CACHE_ENTRIES) return;
  for (const [k, v] of cache.entries()) {
    if (v.expiresAt <= now) cache.delete(k);
  }
  while (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function clearPlacesProxyCachesForTests(): void {
  autocompleteCache.clear();
  detailsCache.clear();
  rateBuckets.clear();
}

export function checkPlacesRateLimit(
  bucketKey: string,
  limit: number,
  now = Date.now()
): boolean {
  const existing = rateBuckets.get(bucketKey);
  if (!existing || now >= existing.resetAt) {
    if (rateBuckets.size >= MAX_RATE_BUCKETS) {
      for (const [k, v] of rateBuckets.entries()) {
        if (now >= v.resetAt) rateBuckets.delete(k);
      }
      if (rateBuckets.size >= MAX_RATE_BUCKETS) {
        const oldest = rateBuckets.keys().next().value;
        if (oldest !== undefined) rateBuckets.delete(oldest);
      }
    }
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  existing.count += 1;
  return existing.count <= limit;
}

/**
 * Resolve e valida o cabeçalho Origin contra a allowlist estrita.
 * Nunca retorna "*". Permite também a própria origem do preview/servidor atual
 * e subdomínios de preview do projeto Cloudflare Pages (`*.site-oficina-rodaleve.pages.dev`).
 */
export function resolveAllowedCorsOrigin(
  rawOrigin: string | undefined,
  requestHost?: string
): { allowed: boolean; originHeader: string | null } {
  const origin = (rawOrigin || '').trim();
  if (!origin) {
    return { allowed: true, originHeader: null };
  }

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return { allowed: false, originHeader: null };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { allowed: false, originHeader: null };
  }

  const normalizedOrigin = parsed.origin.toLowerCase();
  if (
    ALLOWED_PLACES_PROXY_ORIGINS.includes(normalizedOrigin) ||
    PAGES_PREVIEW_ORIGIN_REGEX.test(normalizedOrigin)
  ) {
    return { allowed: true, originHeader: parsed.origin };
  }

  const host = (requestHost || '').trim().toLowerCase().split(',')[0].trim();
  if (host && parsed.host.toLowerCase() === host) {
    return { allowed: true, originHeader: parsed.origin };
  }

  return { allowed: false, originHeader: null };
}

export function buildPlacesCorsHeaders(originHeader: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  };
  if (originHeader) {
    headers['Access-Control-Allow-Origin'] = originHeader;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

export function sanitizeAutocompleteInput(rawQuery: unknown): {
  ok: true;
  query: string;
} | {
  ok: false;
  error: string;
} {
  if (typeof rawQuery !== 'string') {
    return { ok: false, error: 'Informe um endereço para buscar sugestões.' };
  }
  const cleaned = rawQuery.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length < AUTOCOMPLETE_MIN_LEN) {
    return {
      ok: false,
      error: `Digite pelo menos ${AUTOCOMPLETE_MIN_LEN} caracteres para buscar endereços.`,
    };
  }
  if (cleaned.length > AUTOCOMPLETE_MAX_LEN) {
    return {
      ok: false,
      error: `A busca de endereço deve ter no máximo ${AUTOCOMPLETE_MAX_LEN} caracteres.`,
    };
  }
  return { ok: true, query: cleaned };
}

export function sanitizeBrazilCoords(
  rawLat: unknown,
  rawLng: unknown
): { lat: number; lng: number } {
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  const validLat = Number.isFinite(lat) && lat >= -35 && lat <= 6;
  const validLng = Number.isFinite(lng) && lng >= -75 && lng <= -30;
  if (validLat && validLng) {
    return { lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)) };
  }
  return { lat: DEFAULT_BIAS_LAT, lng: DEFAULT_BIAS_LNG };
}

export function sanitizePlaceId(rawPlaceId: unknown): string | null {
  if (typeof rawPlaceId !== 'string') return null;
  const trimmed = rawPlaceId.trim();
  return PLACE_ID_REGEX.test(trimmed) ? trimmed : null;
}

export function sanitizeSessionToken(rawToken: unknown): string | undefined {
  if (typeof rawToken !== 'string') return undefined;
  const trimmed = rawToken.trim();
  return SESSION_TOKEN_REGEX.test(trimmed) ? trimmed : undefined;
}

export function normalizeGoogleAutocompletePayload(
  payload: unknown
): NormalizedPlaceSuggestion[] {
  const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const rawList = Array.isArray(root.suggestions) ? root.suggestions : [];
  const results: NormalizedPlaceSuggestion[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const pred = (item as Record<string, unknown>).placePrediction;
    if (!pred || typeof pred !== 'object') continue;
    const p = pred as Record<string, unknown>;

    const placeIdRaw = typeof p.placeId === 'string' ? p.placeId.trim() : '';
    const placeResource = typeof p.place === 'string' ? p.place.replace(/^places\//, '').trim() : '';
    const placeId = placeIdRaw || placeResource;
    if (!placeId) continue;

    const textObj = p.text && typeof p.text === 'object' ? (p.text as Record<string, unknown>) : {};
    const sf =
      p.structuredFormat && typeof p.structuredFormat === 'object'
        ? (p.structuredFormat as Record<string, unknown>)
        : {};
    const mainObj =
      sf.mainText && typeof sf.mainText === 'object'
        ? (sf.mainText as Record<string, unknown>)
        : {};
    const secObj =
      sf.secondaryText && typeof sf.secondaryText === 'object'
        ? (sf.secondaryText as Record<string, unknown>)
        : {};

    const description = typeof textObj.text === 'string' ? textObj.text.trim() : '';
    const mainText =
      (typeof mainObj.text === 'string' ? mainObj.text.trim() : '') || description || placeId;
    const secondaryText = typeof secObj.text === 'string' ? secObj.text.trim() : '';

    results.push({
      id: placeId,
      placeId,
      description: description || [mainText, secondaryText].filter(Boolean).join(', '),
      mainText,
      secondaryText,
    });

    if (results.length >= 6) break;
  }

  return results;
}

export function normalizeGooglePlaceDetailsPayload(
  payload: unknown,
  fallbackPlaceId: string
): NormalizedPlaceDetails {
  const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const id = typeof root.id === 'string' && root.id.trim() ? root.id.trim() : fallbackPlaceId;
  const formattedAddress =
    typeof root.formattedAddress === 'string' ? root.formattedAddress.trim() : '';
  const displayNameObj =
    root.displayName && typeof root.displayName === 'object'
      ? (root.displayName as Record<string, unknown>)
      : {};
  const displayName = typeof displayNameObj.text === 'string' ? displayNameObj.text.trim() : '';

  const locObj =
    root.location && typeof root.location === 'object'
      ? (root.location as Record<string, unknown>)
      : null;
  const lat = Number(locObj?.latitude);
  const lng = Number(locObj?.longitude);
  const location =
    locObj && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;

  return {
    placeId: id,
    formattedAddress,
    displayName,
    location,
  };
}

function classifyUpstreamPlacesError(status: number, bodyText: string): {
  status: number;
  code: string;
  error: string;
} {
  const lower = bodyText.toLowerCase();
  if (lower.includes('http_referrer_blocked') || lower.includes('referrer')) {
    return {
      status: 502,
      code: 'PLACES_KEY_REFERRER_RESTRICTED',
      error: 'A chave configurada no servidor não permite chamadas de servidor para a API Places.',
    };
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'PLACES_QUOTA_EXCEEDED',
      error: 'Limite temporário de consultas de endereço atingido.',
    };
  }
  if (status === 401 || status === 403) {
    return {
      status: 502,
      code: 'PLACES_AUTH_ERROR',
      error: 'Serviço de sugestões de endereço indisponível no servidor.',
    };
  }
  return {
    status: 502,
    code: 'PLACES_UPSTREAM_ERROR',
    error: 'Não foi possível consultar sugestões de endereço agora.',
  };
}

export async function handlePlacesAutocompleteRequest(params: {
  origin?: string;
  requestHost?: string;
  clientIp: string;
  rawQuery: unknown;
  rawLat?: unknown;
  rawLng?: unknown;
  rawSessionToken?: unknown;
  apiKey: string;
  fetchImpl?: typeof fetch;
  now?: number;
}): Promise<PlacesProxyResponse<Record<string, unknown>>> {
  const now = params.now ?? Date.now();
  const cors = resolveAllowedCorsOrigin(params.origin, params.requestHost);
  if (!cors.allowed) {
    return {
      status: 403,
      body: { ok: false, error: 'Origem não autorizada.', code: 'ORIGIN_NOT_ALLOWED' },
      headers: { Vary: 'Origin', 'Cache-Control': 'no-store' },
    };
  }
  const headers = buildPlacesCorsHeaders(cors.originHeader);

  if (!checkPlacesRateLimit(`ac:${params.clientIp}`, AUTOCOMPLETE_RATE_LIMIT, now)) {
    return {
      status: 429,
      body: {
        ok: false,
        error: 'Muitas consultas em sequência. Aguarde alguns segundos.',
        code: 'RATE_LIMITED',
      },
      headers,
    };
  }

  const sanitized = sanitizeAutocompleteInput(params.rawQuery);
  if (!sanitized.ok) {
    return {
      status: 400,
      body: { ok: false, error: sanitized.error, code: 'INVALID_QUERY' },
      headers,
    };
  }

  const trimmedKey = (params.apiKey || '').trim();
  if (!trimmedKey) {
    return {
      status: 503,
      body: {
        ok: false,
        error: 'Chave de servidor do Google Places não configurada.',
        code: 'PLACES_NOT_CONFIGURED',
      },
      headers,
    };
  }

  const bias = sanitizeBrazilCoords(params.rawLat, params.rawLng);
  const cacheKey = `${sanitized.query.toLowerCase()}|${bias.lat.toFixed(1)}|${bias.lng.toFixed(1)}`;
  const cached = autocompleteCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return {
      status: 200,
      body: { ok: true, suggestions: cached.value, cached: true },
      headers,
    };
  }

  const sessionToken = sanitizeSessionToken(params.rawSessionToken);
  const requestBody: Record<string, unknown> = {
    input: sanitized.query,
    languageCode: 'pt-BR',
    regionCode: 'br',
    includedRegionCodes: ['br'],
    origin: { latitude: bias.lat, longitude: bias.lng },
    locationBias: {
      rectangle: {
        low: {
          latitude: Number((bias.lat - 0.8).toFixed(4)),
          longitude: Number((bias.lng - 0.8).toFixed(4)),
        },
        high: {
          latitude: Number((bias.lat + 0.8).toFixed(4)),
          longitude: Number((bias.lng + 0.8).toFixed(4)),
        },
      },
    },
  };
  if (sessionToken) {
    requestBody.sessionToken = sessionToken;
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstreamRes = await fetchFn('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': trimmedKey,
        'X-Goog-FieldMask':
          'suggestions.placePrediction.placeId,suggestions.placePrediction.place,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text',
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!upstreamRes.ok) {
      const errorText = await upstreamRes.text().catch(() => '');
      const classified = classifyUpstreamPlacesError(upstreamRes.status, errorText);
      return {
        status: classified.status,
        body: { ok: false, error: classified.error, code: classified.code },
        headers,
      };
    }

    const json = (await upstreamRes.json()) as unknown;
    const suggestions = normalizeGoogleAutocompletePayload(json);
    pruneCacheIfNeeded(autocompleteCache, now);
    autocompleteCache.set(cacheKey, {
      expiresAt: now + AUTOCOMPLETE_CACHE_TTL_MS,
      value: suggestions,
    });

    return {
      status: 200,
      body: { ok: true, suggestions, cached: false },
      headers,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return {
      status: isTimeout ? 504 : 502,
      body: {
        ok: false,
        error: isTimeout
          ? 'Tempo esgotado ao consultar sugestões de endereço.'
          : 'Não foi possível consultar sugestões de endereço agora.',
        code: isTimeout ? 'PLACES_TIMEOUT' : 'PLACES_NETWORK_ERROR',
      },
      headers,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function handlePlacesDetailsRequest(params: {
  origin?: string;
  requestHost?: string;
  clientIp: string;
  rawPlaceId: unknown;
  rawSessionToken?: unknown;
  apiKey: string;
  fetchImpl?: typeof fetch;
  now?: number;
}): Promise<PlacesProxyResponse<Record<string, unknown>>> {
  const now = params.now ?? Date.now();
  const cors = resolveAllowedCorsOrigin(params.origin, params.requestHost);
  if (!cors.allowed) {
    return {
      status: 403,
      body: { ok: false, error: 'Origem não autorizada.', code: 'ORIGIN_NOT_ALLOWED' },
      headers: { Vary: 'Origin', 'Cache-Control': 'no-store' },
    };
  }
  const headers = buildPlacesCorsHeaders(cors.originHeader);

  if (!checkPlacesRateLimit(`dt:${params.clientIp}`, DETAILS_RATE_LIMIT, now)) {
    return {
      status: 429,
      body: {
        ok: false,
        error: 'Muitas consultas em sequência. Aguarde alguns segundos.',
        code: 'RATE_LIMITED',
      },
      headers,
    };
  }

  const placeId = sanitizePlaceId(params.rawPlaceId);
  if (!placeId) {
    return {
      status: 400,
      body: { ok: false, error: 'Identificador de endereço inválido.', code: 'INVALID_PLACE_ID' },
      headers,
    };
  }

  const trimmedKey = (params.apiKey || '').trim();
  if (!trimmedKey) {
    return {
      status: 503,
      body: {
        ok: false,
        error: 'Chave de servidor do Google Places não configurada.',
        code: 'PLACES_NOT_CONFIGURED',
      },
      headers,
    };
  }

  const cached = detailsCache.get(placeId);
  if (cached && cached.expiresAt > now) {
    return {
      status: 200,
      body: { ok: true, ...cached.value, cached: true },
      headers,
    };
  }

  const sessionToken = sanitizeSessionToken(params.rawSessionToken);
  const query = new URLSearchParams({
    languageCode: 'pt-BR',
    regionCode: 'BR',
  });
  if (sessionToken) {
    query.set('sessionToken', sessionToken);
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstreamRes = await fetchFn(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?${query.toString()}`,
      {
        method: 'GET',
        headers: {
          'X-Goog-Api-Key': trimmedKey,
          'X-Goog-FieldMask': 'id,formattedAddress,displayName,location',
        },
        signal: controller.signal,
      }
    );

    if (!upstreamRes.ok) {
      const errorText = await upstreamRes.text().catch(() => '');
      const classified = classifyUpstreamPlacesError(upstreamRes.status, errorText);
      return {
        status: classified.status,
        body: { ok: false, error: classified.error, code: classified.code },
        headers,
      };
    }

    const json = (await upstreamRes.json()) as unknown;
    const details = normalizeGooglePlaceDetailsPayload(json, placeId);
    pruneCacheIfNeeded(detailsCache, now);
    detailsCache.set(placeId, {
      expiresAt: now + DETAILS_CACHE_TTL_MS,
      value: details,
    });

    return {
      status: 200,
      body: { ok: true, ...details, cached: false },
      headers,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return {
      status: isTimeout ? 504 : 502,
      body: {
        ok: false,
        error: isTimeout
          ? 'Tempo esgotado ao obter detalhes do endereço.'
          : 'Não foi possível obter detalhes do endereço agora.',
        code: isTimeout ? 'PLACES_TIMEOUT' : 'PLACES_NETWORK_ERROR',
      },
      headers,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
