export interface AddressSuggestionItem {
  id: string;
  placeId: string;
  mainText: string;
  secondaryText: string;
  description: string;
  source: 'proxy' | 'photon' | 'nominatim';
  coords?: { lat: number; lng: number };
}

export interface AddressAutocompleteResult {
  suggestions: AddressSuggestionItem[];
  error: string | null;
  provider: 'proxy' | 'photon' | 'nominatim' | null;
}

interface BiasCenter {
  lat: number;
  lng: number;
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function isWithinBrazilBounds(lat: number, lng: number): boolean {
  return isValidLatLng(lat, lng) && lat >= -35 && lat <= 6 && lng >= -75 && lng <= -30;
}

function dedupeParts(parts: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const clean = (raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function normalizePhotonPayload(payload: unknown): AddressSuggestionItem[] {
  const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const features = Array.isArray(root.features) ? root.features : [];
  const results: AddressSuggestionItem[] = [];
  const seenDescriptions = new Set<string>();

  for (let i = 0; i < features.length; i += 1) {
    const f = features[i];
    if (!f || typeof f !== 'object') continue;
    const feat = f as Record<string, unknown>;
    const geom =
      feat.geometry && typeof feat.geometry === 'object'
        ? (feat.geometry as Record<string, unknown>)
        : {};
    const coordsArr = Array.isArray(geom.coordinates) ? geom.coordinates : [];
    const lng = Number(coordsArr[0]);
    const lat = Number(coordsArr[1]);
    if (!isWithinBrazilBounds(lat, lng)) continue;

    const props =
      feat.properties && typeof feat.properties === 'object'
        ? (feat.properties as Record<string, unknown>)
        : {};
    const countryCode = typeof props.countrycode === 'string' ? props.countrycode.trim().toUpperCase() : '';
    if (countryCode && countryCode !== 'BR') continue;

    const name = typeof props.name === 'string' ? props.name.trim() : '';
    const street = typeof props.street === 'string' ? props.street.trim() : '';
    const houseNumber = typeof props.housenumber === 'string' ? props.housenumber.trim() : '';
    const district =
      (typeof props.district === 'string' ? props.district.trim() : '') ||
      (typeof props.locality === 'string' ? props.locality.trim() : '');
    const city =
      (typeof props.city === 'string' ? props.city.trim() : '') ||
      (typeof props.county === 'string' ? props.county.trim() : '');
    const state = typeof props.state === 'string' ? props.state.trim() : '';

    const streetLine = street ? (houseNumber ? `${street}, ${houseNumber}` : street) : '';
    const mainText =
      name && streetLine && name.toLowerCase() !== street.toLowerCase()
        ? `${name} (${streetLine})`
        : streetLine || name || district || city || state;
    if (!mainText) continue;

    const secParts = dedupeParts([
      district && district.toLowerCase() !== mainText.toLowerCase() ? district : '',
      city && city.toLowerCase() !== mainText.toLowerCase() ? city : '',
      state,
    ]);
    const secondaryText = secParts.join(', ');
    const description = [mainText, secondaryText].filter(Boolean).join(' - ');
    const dedupeKey = description.toLowerCase();
    if (seenDescriptions.has(dedupeKey)) continue;
    seenDescriptions.add(dedupeKey);

    const osmId = props.osm_id !== undefined ? String(props.osm_id) : `idx-${i}`;
    results.push({
      id: `photon-${osmId}-${i}`,
      placeId: '',
      mainText,
      secondaryText,
      description,
      source: 'photon',
      coords: { lat, lng },
    });
    if (results.length >= 5) break;
  }

  return results;
}

export function normalizeNominatimPayload(payload: unknown): AddressSuggestionItem[] {
  const list = Array.isArray(payload) ? payload : [];
  const results: AddressSuggestionItem[] = [];
  const seenDescriptions = new Set<string>();

  for (let i = 0; i < list.length; i += 1) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!isWithinBrazilBounds(lat, lng)) continue;

    const addr =
      item.address && typeof item.address === 'object'
        ? (item.address as Record<string, unknown>)
        : {};
    const displayName = typeof item.display_name === 'string' ? item.display_name.trim() : '';

    const road =
      (typeof addr.road === 'string' ? addr.road.trim() : '') ||
      (typeof addr.pedestrian === 'string' ? addr.pedestrian.trim() : '') ||
      (typeof addr.residential === 'string' ? addr.residential.trim() : '');
    const houseNumber = typeof addr.house_number === 'string' ? addr.house_number.trim() : '';
    const neighbourhood =
      (typeof addr.suburb === 'string' ? addr.suburb.trim() : '') ||
      (typeof addr.neighbourhood === 'string' ? addr.neighbourhood.trim() : '') ||
      (typeof addr.city_district === 'string' ? addr.city_district.trim() : '');
    const city =
      (typeof addr.city === 'string' ? addr.city.trim() : '') ||
      (typeof addr.town === 'string' ? addr.town.trim() : '') ||
      (typeof addr.village === 'string' ? addr.village.trim() : '') ||
      (typeof addr.municipality === 'string' ? addr.municipality.trim() : '');
    const state = typeof addr.state === 'string' ? addr.state.trim() : '';
    const specificName = typeof item.name === 'string' ? item.name.trim() : '';

    const streetLine = road ? (houseNumber ? `${road}, ${houseNumber}` : road) : '';
    const fallbackFirst = displayName.split(',')[0]?.trim() || '';
    const mainText =
      specificName && streetLine && specificName.toLowerCase() !== road.toLowerCase()
        ? `${specificName} (${streetLine})`
        : streetLine || specificName || neighbourhood || fallbackFirst;
    if (!mainText) continue;

    const secParts = dedupeParts([
      neighbourhood && neighbourhood.toLowerCase() !== mainText.toLowerCase() ? neighbourhood : '',
      city && city.toLowerCase() !== mainText.toLowerCase() ? city : '',
      state,
    ]);
    const secondaryText =
      secParts.join(', ') ||
      displayName
        .split(',')
        .slice(1, 4)
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ');
    const description = [mainText, secondaryText].filter(Boolean).join(' - ') || displayName;
    const dedupeKey = description.toLowerCase();
    if (seenDescriptions.has(dedupeKey)) continue;
    seenDescriptions.add(dedupeKey);

    const osmId = item.place_id !== undefined ? String(item.place_id) : `idx-${i}`;
    results.push({
      id: `nominatim-${osmId}-${i}`,
      placeId: '',
      mainText,
      secondaryText,
      description,
      source: 'nominatim',
      coords: { lat, lng },
    });
    if (results.length >= 5) break;
  }

  return results;
}

function normalizeProxyPayload(payload: unknown): AddressSuggestionItem[] {
  const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const list = Array.isArray(root.suggestions) ? root.suggestions : [];
  return list
    .filter((s): s is Record<string, unknown> =>
      Boolean(s && typeof s === 'object' && ((s as Record<string, unknown>).placeId || (s as Record<string, unknown>).description || (s as Record<string, unknown>).mainText))
    )
    .slice(0, 5)
    .map((s, idx) => {
      const placeId = String(s.placeId || '').trim();
      const desc = String(s.description || s.mainText || '').trim();
      return {
        id: String(s.id || placeId || `proxy-${idx}`),
        placeId,
        mainText: String(s.mainText || desc).trim(),
        secondaryText: String(s.secondaryText || '').trim(),
        description: desc,
        source: 'proxy' as const,
      };
    });
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  parentSignal?: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

export async function fetchFallbackAddressSuggestions(params: {
  query: string;
  biasCenter: BiasCenter;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; suggestions: AddressSuggestionItem[]; provider: 'photon' | 'nominatim' | null }> {
  const fetchFn = params.fetchImpl ?? fetch;
  let anySucceeded = false;

  // 1) Photon (Komoot/OSM) - rápido para typeahead com viés próximo às unidades da Rodaleve
  try {
    const photonUrl = new URL('https://photon.komoot.io/api/');
    photonUrl.searchParams.set('q', params.query);
    photonUrl.searchParams.set('limit', '6');
    photonUrl.searchParams.set('lat', String(params.biasCenter.lat));
    photonUrl.searchParams.set('lon', String(params.biasCenter.lng));

    const res = await fetchWithTimeout(photonUrl.toString(), 4500, params.signal, fetchFn);
    if (res.ok) {
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('json')) {
        anySucceeded = true;
        const json = (await res.json()) as unknown;
        const suggestions = normalizePhotonPayload(json);
        if (suggestions.length > 0) {
          return { ok: true, suggestions, provider: 'photon' };
        }
      }
    }
  } catch (err) {
    if (params.signal?.aborted) throw err;
  }

  if (params.signal?.aborted) {
    return { ok: false, suggestions: [], provider: null };
  }

  // 2) OpenStreetMap Nominatim (restrito ao Brasil e com viewbox regional)
  try {
    const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
    nomUrl.searchParams.set('q', params.query);
    nomUrl.searchParams.set('format', 'jsonv2');
    nomUrl.searchParams.set('addressdetails', '1');
    nomUrl.searchParams.set('countrycodes', 'br');
    nomUrl.searchParams.set('limit', '5');
    nomUrl.searchParams.set('accept-language', 'pt-BR');
    nomUrl.searchParams.set(
      'viewbox',
      `${(params.biasCenter.lng - 1.5).toFixed(4)},${(params.biasCenter.lat + 1.5).toFixed(4)},${(params.biasCenter.lng + 1.5).toFixed(4)},${(params.biasCenter.lat - 1.5).toFixed(4)}`
    );

    const res = await fetchWithTimeout(nomUrl.toString(), 5000, params.signal, fetchFn);
    if (res.ok) {
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('json')) {
        anySucceeded = true;
        const json = (await res.json()) as unknown;
        const suggestions = normalizeNominatimPayload(json);
        return {
          ok: true,
          suggestions,
          provider: suggestions.length > 0 ? 'nominatim' : anySucceeded ? 'nominatim' : null,
        };
      }
    }
  } catch (err) {
    if (params.signal?.aborted) throw err;
  }

  return {
    ok: anySucceeded,
    suggestions: [],
    provider: anySucceeded ? 'photon' : null,
  };
}

export async function fetchAddressSuggestionsWithFallback(params: {
  query: string;
  biasCenter: BiasCenter;
  proxyBaseUrl: string;
  sessionToken?: string | null;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<AddressAutocompleteResult> {
  const fetchFn = params.fetchImpl ?? fetch;
  const searchParams = new URLSearchParams({
    q: params.query,
    lat: String(params.biasCenter.lat),
    lng: String(params.biasCenter.lng),
  });
  if (params.sessionToken) {
    searchParams.set('sessionToken', params.sessionToken);
  }

  const base = params.proxyBaseUrl.replace(/\/+$/, '');
  const proxyUrl = `${base}/api/places/autocomplete?${searchParams.toString()}`;

  try {
    const res = await fetchWithTimeout(proxyUrl, 4500, params.signal, fetchFn);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('json')) {
      const data = (await res.json()) as { ok?: boolean; suggestions?: unknown };
      if (data && data.ok !== false && Array.isArray(data.suggestions)) {
        const items = normalizeProxyPayload(data);
        if (items.length > 0) {
          return { suggestions: items, error: null, provider: 'proxy' };
        }
        // Se a ponte retornou 0 resultados, tenta o fallback antes de assumir vazio
        const extra = await fetchFallbackAddressSuggestions({
          query: params.query,
          biasCenter: params.biasCenter,
          signal: params.signal,
          fetchImpl: fetchFn,
        });
        if (extra.ok && extra.suggestions.length > 0) {
          return { suggestions: extra.suggestions, error: null, provider: extra.provider };
        }
        return { suggestions: [], error: null, provider: 'proxy' };
      }
    }
  } catch (err) {
    if (params.signal?.aborted) {
      return { suggestions: [], error: null, provider: null };
    }
  }

  if (params.signal?.aborted) {
    return { suggestions: [], error: null, provider: null };
  }

  const fallback = await fetchFallbackAddressSuggestions({
    query: params.query,
    biasCenter: params.biasCenter,
    signal: params.signal,
    fetchImpl: fetchFn,
  });

  if (fallback.ok) {
    return {
      suggestions: fallback.suggestions,
      error: null,
      provider: fallback.provider,
    };
  }

  return {
    suggestions: [],
    error:
      'Não foi possível buscar sugestões de endereço no momento. Você ainda pode digitar seu endereço completo ou usar "Usar minha localização".',
    provider: null,
  };
}

export async function resolveFallbackCoordsForAddress(params: {
  address: string;
  biasCenter: BiasCenter;
  fetchImpl?: typeof fetch;
}): Promise<{ lat: number; lng: number } | null> {
  try {
    const res = await fetchFallbackAddressSuggestions({
      query: params.address,
      biasCenter: params.biasCenter,
      fetchImpl: params.fetchImpl,
    });
    const first = res.suggestions.find((item) => item.coords && isValidLatLng(item.coords.lat, item.coords.lng));
    return first?.coords ?? null;
  } catch {
    return null;
  }
}
