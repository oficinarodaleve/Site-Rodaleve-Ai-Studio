import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  APILoadingStatus,
  APIProvider,
  Map as GoogleMap,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Bike,
  Car,
  Clock,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Search,
  Star,
  X,
} from 'lucide-react';
import { UnitLocation } from '../types';
import { LANGUAGE_META, SiteLanguage, UI_TRANSLATIONS } from '../utils/i18n';
import { OFFICIAL_PUBLIC_ORIGIN, isOfficialOrDevOrigin } from '../utils/mediaUrl';
import {
  AddressSuggestionItem,
  fetchAddressSuggestionsWithFallback,
  resolveFallbackCoordsForAddress,
} from '../utils/addressAutocomplete';
import { ErrorBoundary } from './ErrorBoundary';
import { WhatsAppIcon, buildWhatsAppHref, getUnitWhatsAppNumber } from './WhatsAppIcon';const Route3DModal = React.lazy(() => import('./Route3DModal'));

interface UnitsMapSectionProps {
  units: UnitLocation[];
  mapsActive: boolean;
  /** Deprecated: a chave do Maps é lida exclusivamente de import.meta.env.VITE_GOOGLE_MAPS_API_KEY */
  mapsApiKey?: string;
  language?: SiteLanguage;
  renderEyebrow?: () => React.ReactNode;
  renderTitle?: () => React.ReactNode;
  renderSubtitle?: () => React.ReactNode;
  onTrackUnitsClick?: (detail?: string) => void;
}

interface RouteOverlayProps {
  origin: string | google.maps.LatLngLiteral | null;
  destination: google.maps.LatLngLiteral | null;
  travelMode: 'moto' | 'carro';
  onRouteResult: (info: { distanceKm: string; durationMin: number } | null, error: string | null) => void;
}

function hasValidCoords(unit: Pick<UnitLocation, 'lat' | 'lng'>): boolean {
  const lat = Number(unit.lat);
  const lng = Number(unit.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function formatUnitAddress(unit: UnitLocation): string {
  const streetPart = unit.number ? `${unit.street}, ${unit.number}` : unit.street;
  const neighborhoodPart = unit.neighborhood ? ` - ${unit.neighborhood}` : '';
  return `${streetPart}${neighborhoodPart}, ${unit.city} - ${unit.state}, ${unit.zip}`;
}

function buildUnitPlaceQuery(unit: UnitLocation): string {
  const fullAddr = formatUnitAddress(unit);
  const nameLower = (unit.name || '').toLowerCase();
  const brandPrefix =
    nameLower.includes('rodaleve') || unit.id === 'vitoria-da-conquista'
      ? 'Rodaleve Honda'
      : unit.name || 'Rodaleve Honda';
  return `${brandPrefix}, ${fullAddr}`;
}

function buildDirectMapsUrl(unit: UnitLocation): string {
  if (hasValidCoords(unit)) {
    return `https://www.google.com/maps/search/?api=1&query=${Number(unit.lat)},${Number(unit.lng)}`;
  }
  const query = buildUnitPlaceQuery(unit);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function resolveUnitMapsHref(unit: UnitLocation): string {
  const gmb = (unit.gmb_url || '').trim();
  const isGenericSearchQuery = /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/i.test(gmb);
  if (hasValidCoords(unit) && (!gmb || isGenericSearchQuery)) {
    return buildDirectMapsUrl(unit);
  }
  return gmb || buildDirectMapsUrl(unit);
}

function resolvePlacesProxyBaseUrl(): string {
  try {
    const override = (import.meta.env.VITE_PLACES_PROXY_URL || '').trim();
    if (override) {
      return override.replace(/\/+$/, '');
    }
  } catch {
    // Ignore env access errors
  }
  if (isOfficialOrDevOrigin()) {
    return '';
  }
  return OFFICIAL_PUBLIC_ORIGIN;
}

function formatOriginParam(origin?: string | google.maps.LatLngLiteral | null): string {
  if (!origin) return '';
  if (typeof origin === 'string') return origin.trim();
  const lat = Number(origin.lat);
  const lng = Number(origin.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return `${lat},${lng}`;
  }
  return '';
}

function buildDirectionsUrl(
  unit: UnitLocation,
  origin?: string | google.maps.LatLngLiteral | null
): string {
  const dest = hasValidCoords(unit)
    ? `${Number(unit.lat)},${Number(unit.lng)}`
    : encodeURIComponent(buildUnitPlaceQuery(unit));
  const originStr = formatOriginParam(origin);
  const originPart = originStr ? `&origin=${encodeURIComponent(originStr)}` : '';
  return `https://www.google.com/maps/dir/?api=1${originPart}&destination=${dest}`;
}

function buildEmbedMapsUrl(
  unit: UnitLocation,
  origin?: string | google.maps.LatLngLiteral | null
): string {
  const query = buildUnitPlaceQuery(unit);
  const originStr = formatOriginParam(origin);
  if (originStr) {
    const dest = hasValidCoords(unit) ? `${Number(unit.lat)},${Number(unit.lng)}` : query;
    return `https://www.google.com/maps?saddr=${encodeURIComponent(originStr)}&daddr=${encodeURIComponent(dest)}&output=embed`;
  }
  return `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`;
}

function getBahiaOpenStatus(): boolean | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Bahia',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());

    const weekday = parts.find((p) => p.type === 'weekday')?.value || '';
    const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? -1);
    const minuteRaw = Number(parts.find((p) => p.type === 'minute')?.value ?? -1);
    if (!Number.isFinite(hourRaw) || !Number.isFinite(minuteRaw)) return null;

    const hour = hourRaw === 24 ? 0 : hourRaw;
    const totalMinutes = hour * 60 + minuteRaw;

    // Segunda a sexta: 07:36–18:24; sábado e domingo: fechado
    if (['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(weekday)) {
      return totalMinutes >= 7 * 60 + 36 && totalMinutes < 18 * 60 + 24;
    }
    return false;
  } catch {
    return null;
  }
}

function formatReadableUnitHours(rawHours: string | undefined, language: SiteLanguage): string {
  const trimmed = (rawHours || '').trim();
  const defaultReadable =
    language === 'en'
      ? 'Mon–Fri 07:36–18:24 · Sat & Sun Closed'
      : language === 'es'
        ? 'Lun–Vie 07:36–18:24 · Sáb y Dom Cerrado'
        : 'Seg a Sex 07:36–18:24 · Sáb e Dom Fechado';
  if (
    !trimmed ||
    /07[:h]30|18[:h]00|12[:h]00/i.test(trimmed) ||
    /^mo-fr\s+07:36-18:24$/i.test(trimmed)
  ) {
    return defaultReadable;
  }
  return trimmed;
}

function resolveCssToken(name: string, fallback: string): string {
  if (typeof window === 'undefined' || !document?.documentElement) return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

function RouteOverlay({ origin, destination, travelMode, onRouteResult }: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    if (!routesLib || !map || !origin || !destination) return;

    polylinesRef.current.forEach((p) => {
      try {
        p.setMap(null);
      } catch {
        // Ignore polyline cleanup errors when map instance is already torn down
      }
    });
    polylinesRef.current = [];

    let cancelled = false;

    const compute = async (mode: 'TWO_WHEELER' | 'DRIVING') => {
      const request = {
        origin,
        destination,
        travelMode: mode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };
      return (routesLib.Route as unknown as { computeRoutes: (req: unknown) => Promise<{ routes: any[] }> }).computeRoutes(
        request
      );
    };

    (async () => {
      try {
        let response: { routes: any[] };
        try {
          response = await compute(travelMode === 'moto' ? 'TWO_WHEELER' : 'DRIVING');
        } catch (err) {
          if (travelMode === 'moto') {
            response = await compute('DRIVING');
          } else {
            throw err;
          }
        }

        if (cancelled) return;
        const primaryRoute = response?.routes?.[0];
        if (!primaryRoute) {
          onRouteResult(null, 'Não foi possível encontrar uma rota para este endereço.');
          return;
        }

        const newPolylines: google.maps.Polyline[] = primaryRoute.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: resolveCssToken('--brand', '#C8102E'),
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        const distanceKm = ((primaryRoute.distanceMeters ?? 0) / 1000).toFixed(1).replace('.', ',');
        const durationMin = Math.max(1, Math.round((primaryRoute.durationMillis ?? 0) / 60000));
        onRouteResult({ distanceKm, durationMin }, null);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('Quota')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteResult(null, 'Não foi possível calcular a rota neste momento. Tente abrir diretamente no Google Maps.');
      }
    })();

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => {
        try {
          p.setMap(null);
        } catch {
          // Ignore polyline cleanup errors on unmount
        }
      });
      polylinesRef.current = [];
    };
  }, [routesLib, map, origin, destination, travelMode, onRouteResult]);

  return null;
}

/**
 * Resolves exact coordinates for each dealership unit using Places API (New) Place.searchByText
 * (so business name + address resolves directly onto the dealership POI) with Geocoder fallback.
 */
function UnitAddressGeocoder({
  units,
  onResolved,
}: {
  units: UnitLocation[];
  onResolved: (coordsById: Record<string, google.maps.LatLngLiteral>) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const geocodingLib = useMapsLibrary('geocoding');
  const cacheRef = useRef<Record<string, google.maps.LatLngLiteral>>({});

  useEffect(() => {
    if ((!placesLib && !geocodingLib) || units.length === 0) return;
    let cancelled = false;
    const geocoder = geocodingLib ? new geocodingLib.Geocoder() : null;

    (async () => {
      const updates: Record<string, google.maps.LatLngLiteral> = {};
      for (const unit of units) {
        if (hasValidCoords(unit)) {
          continue;
        }
        const placeQuery = buildUnitPlaceQuery(unit);
        const addrQuery = formatUnitAddress(unit);
        const cacheKey = `${unit.id}::${placeQuery}`;
        if (cacheRef.current[cacheKey]) {
          updates[unit.id] = cacheRef.current[cacheKey];
          continue;
        }

        let resolved: google.maps.LatLngLiteral | null = null;

        if (placesLib?.Place?.searchByText) {
          try {
            const { places } = await placesLib.Place.searchByText({
              textQuery: placeQuery,
              fields: ['displayName', 'location'],
              locationBias: { lat: unit.lat, lng: unit.lng },
              maxResultCount: 1,
              language: 'pt-BR',
              region: 'br',
            });
            const loc = places?.[0]?.location;
            if (loc) {
              resolved = { lat: loc.lat(), lng: loc.lng() };
            }
          } catch {
            // Fall through to Geocoder fallback
          }
        }

        if (!resolved && geocoder) {
          for (const q of [placeQuery, addrQuery]) {
            try {
              const result = await geocoder.geocode({ address: q, region: 'BR' });
              const loc = result.results?.[0]?.geometry?.location;
              if (loc) {
                resolved = { lat: loc.lat(), lng: loc.lng() };
                break;
              }
            } catch {
              // Try next query or fall back silently to stored unit.lat / unit.lng
            }
          }
        }

        if (resolved) {
          cacheRef.current[cacheKey] = resolved;
          updates[unit.id] = resolved;
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        onResolved(updates);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [placesLib, geocodingLib, units, onResolved]);

  return null;
}

function isValidGoogleMapsApiKey(rawKey?: string | null): boolean {
  const key = (rawKey || '').trim();
  if (!key || key.length < 20) return false;
  const upper = key.toUpperCase();
  if (
    upper.includes('MY_API_KEY') ||
    upper.includes('YOUR_API_KEY') ||
    upper.includes('REPLACE') ||
    upper.includes('PLACEHOLDER')
  ) {
    return false;
  }
  return /^AIza[0-9A-Za-z_-]{20,}$/.test(key);
}

function MapReadyGuard({ children }: { children: React.ReactNode }) {
  const map = useMap();
  const apiIsLoaded = useApiIsLoaded();
  if (!apiIsLoaded || !map) return null;
  return <>{children}</>;
}

function MapStatusAwareRenderer({
  mapsUnavailable,
  onUnavailable,
  renderGridContent,
}: {
  mapsUnavailable: boolean;
  onUnavailable: () => void;
  renderGridContent: (mode: 'ready' | 'loading' | 'fallback') => React.ReactNode;
}) {
  const status = useApiLoadingStatus();

  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      onUnavailable();
    }
  }, [status, onUnavailable]);

  if (
    mapsUnavailable ||
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
    return <>{renderGridContent('fallback')}</>;
  }

  if (status !== APILoadingStatus.LOADED) {
    return <>{renderGridContent('loading')}</>;
  }

  return <>{renderGridContent('ready')}</>;
}

function SafePinMarker({
  position,
  title,
  background,
  borderColor = '#FFFFFF',
  glyphColor = '#FFFFFF',
  scale = 1.0,
  onClick,
  onMarkerChange,
}: {
  position: google.maps.LatLngLiteral;
  title: string;
  background: string;
  borderColor?: string;
  glyphColor?: string;
  scale?: number;
  onClick?: () => void;
  onMarkerChange?: (marker: google.maps.marker.AdvancedMarkerElement | null) => void;
}) {
  const map = useMap();
  const apiIsLoaded = useApiIsLoaded();
  const markerLib = useMapsLibrary('marker');
  const markerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const pinRef = useRef<google.maps.marker.PinElement | null>(null);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;
  const onMarkerChangeRef = useRef(onMarkerChange);
  onMarkerChangeRef.current = onMarkerChange;

  useEffect(() => {
    const authFailed =
      typeof window !== 'undefined' &&
      Boolean((window as Window & { __rodaleveGmpAuthFailed?: boolean }).__rodaleveGmpAuthFailed);

    if (
      authFailed ||
      !apiIsLoaded ||
      !map ||
      !markerLib?.AdvancedMarkerElement ||
      !markerLib?.PinElement
    ) {
      return;
    }

    try {
      const mapDiv = typeof map.getDiv === 'function' ? map.getDiv() : null;
      if (!mapDiv || !mapDiv.isConnected) return;
    } catch {
      return;
    }

    let marker: google.maps.marker.AdvancedMarkerElement | null = null;
    let pin: google.maps.marker.PinElement | null = null;
    let clickListener: google.maps.MapsEventListener | null = null;

    try {
      pin = new markerLib.PinElement({
        background,
        borderColor,
        glyphColor,
        scale,
      });
      pinRef.current = pin;

      marker = new markerLib.AdvancedMarkerElement({
        map,
        position,
        title,
      });
      marker.append(pin);

      if (onClickRef.current && typeof marker.addListener === 'function') {
        clickListener = marker.addListener('click', () => {
          onClickRef.current?.();
        });
      }
      markerRef.current = marker;
      onMarkerChangeRef.current?.(marker);
    } catch {
      // Ignore transient Google Maps marker initialization failures (e.g. auth failure)
    }

    return () => {
      onMarkerChangeRef.current?.(null);
      try {
        clickListener?.remove();
      } catch {
        // Ignore listener cleanup errors
      }
      try {
        if (marker) {
          marker.map = null;
        }
      } catch {
        // Guard against Google Maps marker.js getRootNode error when map tears down
      }
      try {
        pin?.remove();
      } catch {
        // Ignore DOM cleanup errors
      }
      markerRef.current = null;
      pinRef.current = null;
    };
  }, [apiIsLoaded, map, markerLib]);

  useEffect(() => {
    try {
      if (markerRef.current) {
        markerRef.current.position = position;
        markerRef.current.title = title;
      }
      if (pinRef.current) {
        pinRef.current.background = background;
        pinRef.current.borderColor = borderColor;
        pinRef.current.glyphColor = glyphColor;
        pinRef.current.scale = scale;
      }
    } catch {
      // Ignore transient property update failures
    }
  }, [position, title, background, borderColor, glyphColor, scale]);

  return null;
}

function SafeInfoWindow({
  anchor,
  onCloseClick,
  children,
}: {
  anchor: google.maps.marker.AdvancedMarkerElement;
  onCloseClick: () => void;
  children: React.ReactNode;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const [contentContainer, setContentContainer] = useState<HTMLDivElement | null>(null);
  const onCloseClickRef = useRef(onCloseClick);
  onCloseClickRef.current = onCloseClick;

  useEffect(() => {
    if (!map || !mapsLib?.InfoWindow || !anchor) return;

    const container = document.createElement('div');
    setContentContainer(container);

    let infoWindow: google.maps.InfoWindow | null = null;
    let closeListener: google.maps.MapsEventListener | null = null;

    try {
      infoWindow = new mapsLib.InfoWindow({ content: container });
      closeListener = infoWindow.addListener('closeclick', () => {
        onCloseClickRef.current();
      });
      infoWindow.open({ map, anchor, shouldFocus: false });
    } catch {
      // Ignore transient Google Maps InfoWindow failures
    }

    return () => {
      try {
        closeListener?.remove();
      } catch {
        // Ignore listener cleanup errors
      }
      try {
        infoWindow?.set('anchor', null);
        infoWindow?.close();
      } catch {
        // Ignore InfoWindow unmount errors
      }
      setContentContainer(null);
    };
  }, [map, mapsLib, anchor]);

  if (!contentContainer) return null;
  return createPortal(children, contentContainer);
}

function UnitMarker({
  unit,
  position,
  isSelected,
  isInfoOpen,
  openInMapsLabel,
  getDirectionsLabel,
  onSelect,
  onCloseInfo,
}: {
  unit: UnitLocation;
  position: google.maps.LatLngLiteral;
  isSelected: boolean;
  isInfoOpen: boolean;
  openInMapsLabel: string;
  getDirectionsLabel: string;
  onSelect: () => void;
  onCloseInfo: () => void;
}) {
  const [marker, setMarker] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  const pinBackground = isSelected
    ? resolveCssToken('--brand', '#C8102E')
    : resolveCssToken('--ink', '#111827');
  const pinBorderAndGlyph = resolveCssToken('--on-brand', '#FFFFFF');

  return (
    <>
      <SafePinMarker
        position={position}
        title={unit.name}
        background={pinBackground}
        borderColor={pinBorderAndGlyph}
        glyphColor={pinBorderAndGlyph}
        scale={isSelected ? 1.25 : 1.05}
        onClick={onSelect}
        onMarkerChange={setMarker}
      />
      {isInfoOpen && marker && (
        <SafeInfoWindow anchor={marker} onCloseClick={onCloseInfo}>
          <div className="min-w-[230px] p-1 text-ink">
            <p className="text-sm font-bold text-ink">{unit.name}</p>
            <p className="mt-1 text-xs text-ink-muted">{formatUnitAddress(unit)}</p>
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                {Number(unit.rating ?? 4.8).toFixed(1)}
              </span>
              <div className="flex items-center gap-2.5">
                <a
                  href={buildDirectionsUrl(unit)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-brand-text hover:underline"
                >
                  {getDirectionsLabel}
                </a>
                <a
                  href={resolveUnitMapsHref(unit)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-ink-muted hover:text-ink hover:underline"
                >
                  {openInMapsLabel}
                </a>
              </div>
            </div>
          </div>
        </SafeInfoWindow>
      )}
    </>
  );
}

interface OriginSuggestionItem {
  id: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  placePrediction?: google.maps.places.PlacePrediction;
  placeId?: string;
  coords?: google.maps.LatLngLiteral;
}

function OriginAutocompleteInput({
  value,
  onChange,
  onSelectOrigin,
  onClear,
  biasCenter,
  placeholder,
  clearAddressLabel,
  autoFocus,
}: {
  value: string;
  onChange: (next: string) => void;
  onSelectOrigin: (label: string, origin: string | google.maps.LatLngLiteral) => void;
  onClear: () => void;
  biasCenter: google.maps.LatLngLiteral;
  placeholder: string;
  clearAddressLabel: string;
  autoFocus?: boolean;
}) {
  const placesLib = useMapsLibrary('places');
  const geocodingLib = useMapsLibrary('geocoding');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const skipNextFetchRef = useRef(false);
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const [suggestions, setSuggestions] = useState<OriginSuggestionItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    const onPointerDown = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const trimmed = value.trim();
    const isCoordString = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.test(trimmed);
    if (trimmed.length < 3 || isCoordString) {
      abortRef.current?.abort();
      setSuggestions([]);
      setIsLoading(false);
      setIsOpen(false);
      setSearchError(null);
      return;
    }

    const reqId = ++requestIdRef.current;
    setIsLoading(true);
    setSearchError(null);

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      let items: OriginSuggestionItem[] = [];
      let sdkErrorOccurred = false;

      if (placesLib?.AutocompleteSuggestion?.fetchAutocompleteSuggestions) {
        try {
          if (!sessionTokenRef.current && placesLib.AutocompleteSessionToken) {
            sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
          }
          const request: google.maps.places.AutocompleteRequest = {
            input: trimmed,
            sessionToken: sessionTokenRef.current ?? undefined,
            language: 'pt-BR',
            region: 'br',
            includedRegionCodes: ['br'],
            origin: biasCenter,
            locationBias: {
              north: biasCenter.lat + 0.8,
              south: biasCenter.lat - 0.8,
              east: biasCenter.lng + 0.8,
              west: biasCenter.lng - 0.8,
            },
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          };
          const { suggestions: raw } =
            await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(request);

          items = (raw || [])
            .filter((s) => Boolean(s.placePrediction))
            .slice(0, 5)
            .map((s, idx) => {
              const pred = s.placePrediction!;
              return {
                id: pred.placeId || `pred-${idx}`,
                mainText: pred.mainText?.text || pred.text.text,
                secondaryText: pred.secondaryText?.text || '',
                fullText: pred.text.text,
                placePrediction: pred,
              };
            });
        } catch {
          sdkErrorOccurred = true;
        }
      }

      if (items.length === 0 && geocodingLib?.Geocoder) {
        try {
          const geocoder = new geocodingLib.Geocoder();
          const { results } = await geocoder.geocode({
            address: trimmed,
            region: 'BR',
            componentRestrictions: { country: 'BR' },
            bounds: {
              north: biasCenter.lat + 0.8,
              south: biasCenter.lat - 0.8,
              east: biasCenter.lng + 0.8,
              west: biasCenter.lng - 0.8,
            },
          });
          items = (results || []).slice(0, 5).map((r, idx) => {
            const parts = r.formatted_address.split(',');
            const main = parts[0]?.trim() || r.formatted_address;
            const sec = parts.slice(1).join(',').trim();
            return {
              id: r.place_id || `geo-${idx}`,
              mainText: main,
              secondaryText: sec,
              fullText: r.formatted_address,
              coords: {
                lat: r.geometry.location.lat(),
                lng: r.geometry.location.lng(),
              },
            };
          });
          sdkErrorOccurred = false;
        } catch {
          sdkErrorOccurred = true;
        }
      }

      let fallbackError: string | null = null;
      if (items.length === 0 && (sdkErrorOccurred || (!placesLib && !geocodingLib))) {
        const fallbackResult = await fetchAddressSuggestionsWithFallback({
          query: trimmed,
          biasCenter,
          proxyBaseUrl: resolvePlacesProxyBaseUrl(),
          signal: controller.signal,
        });
        items = fallbackResult.suggestions.map((s) => ({
          id: s.id,
          mainText: s.mainText,
          secondaryText: s.secondaryText,
          fullText: s.description,
          placeId: s.placeId || undefined,
          coords: s.coords,
        }));
        fallbackError = fallbackResult.error;
      }

      if (reqId !== requestIdRef.current) return;
      setSuggestions(items);
      setActiveIndex(-1);
      setIsLoading(false);
      setSearchError(items.length === 0 ? fallbackError : null);
      setIsOpen(items.length > 0);
    }, 220);

    return () => clearTimeout(timer);
  }, [value, placesLib, geocodingLib, biasCenter]);

  const handleSelectItem = useCallback(
    async (item: OriginSuggestionItem) => {
      skipNextFetchRef.current = true;
      setIsOpen(false);
      setSuggestions([]);
      setActiveIndex(-1);
      setSearchError(null);

      if (item.placePrediction) {
        try {
          const place = item.placePrediction.toPlace();
          await place.fetchFields({
            fields: ['location', 'formattedAddress', 'displayName'],
          });
          sessionTokenRef.current = null;
          const label = place.formattedAddress || item.fullText;
          const coords = place.location
            ? { lat: place.location.lat(), lng: place.location.lng() }
            : undefined;
          onSelectOrigin(label, coords || label);
          return;
        } catch {
          sessionTokenRef.current = null;
          onSelectOrigin(item.fullText, item.fullText);
          return;
        }
      }

      if (item.coords) {
        onSelectOrigin(item.fullText, item.coords);
        return;
      }

      if (item.placeId) {
        const resolved = await resolveFallbackCoordsForAddress({
          address: item.fullText,
          biasCenter,
        });
        onSelectOrigin(item.fullText, resolved || item.fullText);
        return;
      }

      onSelectOrigin(item.fullText, item.fullText);
    },
    [onSelectOrigin, biasCenter]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      void handleSelectItem(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder={placeholder}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-9 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
        />
        {isLoading ? (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-ink-muted" />
        ) : value ? (
          <button
            type="button"
            onClick={() => {
              setSuggestions([]);
              setIsOpen(false);
              setSearchError(null);
              onClear();
            }}
            aria-label={clearAddressLabel}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-ink-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-border bg-card py-1 shadow-xl"
        >
          {suggestions.map((item, idx) => (
            <li key={item.id} role="option" aria-selected={idx === activeIndex}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  void handleSelectItem(item);
                }}
                className={`flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors ${
                  idx === activeIndex ? 'bg-brand-soft' : 'hover:bg-surface'
                }`}
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-ink">{item.mainText}</p>
                  {item.secondaryText && (
                    <p className="truncate text-[11px] text-ink-muted">{item.secondaryText}</p>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {searchError && (
        <p role="alert" className="mt-1.5 text-[11px] font-medium text-brand-text">
          {searchError}
        </p>
      )}
    </div>
  );
}

function createSessionToken(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function ProxyOriginAutocompleteInput({
  value,
  onChange,
  onSelectOrigin,
  onClear,
  biasCenter,
  placeholder,
  clearAddressLabel,
  autoFocus,
}: {
  value: string;
  onChange: (next: string) => void;
  onSelectOrigin: (label: string, origin: string | google.maps.LatLngLiteral) => void;
  onClear: () => void;
  biasCenter: google.maps.LatLngLiteral;
  placeholder: string;
  clearAddressLabel: string;
  autoFocus?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  const skipNextFetchRef = useRef(false);
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const [suggestions, setSuggestions] = useState<AddressSuggestionItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [noResultsAfterSearch, setNoResultsAfterSearch] = useState(false);

  useEffect(() => {
    const onPointerDown = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const trimmed = value.trim();
    const isCoordString = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.test(trimmed);
    if (trimmed.length < 3 || isCoordString) {
      abortRef.current?.abort();
      setSuggestions([]);
      setIsLoading(false);
      setIsOpen(false);
      setSearchError(null);
      setNoResultsAfterSearch(false);
      return;
    }

    const reqId = ++requestIdRef.current;
    setIsLoading(true);
    setSearchError(null);
    setNoResultsAfterSearch(false);

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!sessionTokenRef.current) {
        sessionTokenRef.current = createSessionToken();
      }
      const result = await fetchAddressSuggestionsWithFallback({
        query: trimmed,
        biasCenter,
        proxyBaseUrl: resolvePlacesProxyBaseUrl(),
        sessionToken: sessionTokenRef.current,
        signal: controller.signal,
      });

      if (reqId !== requestIdRef.current || controller.signal.aborted) return;
      setSuggestions(result.suggestions);
      setActiveIndex(-1);
      setIsLoading(false);
      setSearchError(result.error);
      const isEmpty = !result.error && result.suggestions.length === 0 && trimmed.length >= 4;
      setNoResultsAfterSearch(isEmpty);
      setIsOpen(result.suggestions.length > 0 || isEmpty);
    }, 240);

    return () => clearTimeout(timer);
  }, [value, biasCenter.lat, biasCenter.lng]);

  const handleSelectItem = useCallback(
    async (item: AddressSuggestionItem) => {
      skipNextFetchRef.current = true;
      setIsOpen(false);
      setSuggestions([]);
      setActiveIndex(-1);
      setSearchError(null);
      setNoResultsAfterSearch(false);

      const currentToken = sessionTokenRef.current;
      sessionTokenRef.current = null;

      if (item.coords) {
        onSelectOrigin(item.description, item.coords);
        return;
      }

      if (!item.placeId) {
        const resolved = await resolveFallbackCoordsForAddress({
          address: item.description,
          biasCenter,
        });
        onSelectOrigin(item.description, resolved || item.description);
        return;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      try {
        const proxyBase = resolvePlacesProxyBaseUrl();
        const params = new URLSearchParams({ placeId: item.placeId });
        if (currentToken) params.set('sessionToken', currentToken);
        const res = await fetch(`${proxyBase}/api/places/details?${params.toString()}`, {
          method: 'GET',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !contentType.includes('json')) {
          const fallbackCoords = await resolveFallbackCoordsForAddress({
            address: item.description,
            biasCenter,
          });
          onSelectOrigin(item.description, fallbackCoords || item.description);
          return;
        }
        const data = (await res.json()) as {
          formattedAddress?: string;
          location?: { lat?: number; lng?: number } | null;
          lat?: number;
          lng?: number;
        };
        const label = (data.formattedAddress || '').trim() || item.description;
        const lat = Number(data.location?.lat ?? data.lat);
        const lng = Number(data.location?.lng ?? data.lng);
        const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
        if (hasCoords) {
          onSelectOrigin(label, { lat, lng });
          return;
        }
        const fallbackCoords = await resolveFallbackCoordsForAddress({
          address: label,
          biasCenter,
        });
        onSelectOrigin(label, fallbackCoords || label);
      } catch {
        const fallbackCoords = await resolveFallbackCoordsForAddress({
          address: item.description,
          biasCenter,
        });
        onSelectOrigin(item.description, fallbackCoords || item.description);
      } finally {
        clearTimeout(timeoutId);
      }
    },
    [onSelectOrigin, biasCenter]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      void handleSelectItem(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => {
            if (suggestions.length > 0 || noResultsAfterSearch) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder={placeholder}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-9 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
        />
        {isLoading ? (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-ink-muted" />
        ) : value ? (
          <button
            type="button"
            onClick={() => {
              setSuggestions([]);
              setIsOpen(false);
              setSearchError(null);
              setNoResultsAfterSearch(false);
              onClear();
            }}
            aria-label={clearAddressLabel}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-ink-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-border bg-card py-1 shadow-xl"
        >
          {suggestions.map((item, idx) => (
            <li key={item.id || item.placeId || `proxy-sug-${idx}`} role="option" aria-selected={idx === activeIndex}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  void handleSelectItem(item);
                }}
                className={`flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors ${
                  idx === activeIndex ? 'bg-brand-soft' : 'hover:bg-surface'
                }`}
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-ink">{item.mainText}</p>
                  {item.secondaryText && (
                    <p className="truncate text-[11px] text-ink-muted">{item.secondaryText}</p>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {isOpen && suggestions.length === 0 && noResultsAfterSearch && !searchError && !isLoading && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-xl border border-border bg-card px-3 py-2.5 text-[11px] text-ink-muted shadow-lg">
          Nenhum endereço encontrado. Tente incluir a cidade (ex.: Vitória da Conquista) ou clique em &quot;Usar minha localização&quot;.
        </div>
      )}

      {searchError && (
        <p role="alert" className="mt-1.5 text-[11px] font-medium text-brand-text">
          {searchError}
        </p>
      )}
    </div>
  );
}

function MapCameraController({
  units,
  coordsById,
  selectedTab,
}: {
  units: UnitLocation[];
  coordsById: Record<string, google.maps.LatLngLiteral>;
  selectedTab: string;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');

  useEffect(() => {
    if (!map || units.length === 0) return;

    try {
      if (selectedTab === 'both' && units.length > 1 && coreLib) {
        const bounds = new coreLib.LatLngBounds();
        units.forEach((u) =>
          bounds.extend(
            coordsById[u.id] || {
              lat: Number(u.lat) || -14.8655,
              lng: Number(u.lng) || -40.8385,
            }
          )
        );
        map.fitBounds(bounds, 60);
      } else {
        const target = units.find((u) => u.id === selectedTab) || units[0];
        const pos = coordsById[target.id] || {
          lat: Number(target.lat) || -14.8655,
          lng: Number(target.lng) || -40.8385,
        };
        map.panTo(pos);
        map.setZoom(16);
      }
    } catch {
      // Ignore transient Google Maps camera errors when SDK fails to initialize
    }
  }, [map, coreLib, units, coordsById, selectedTab]);

  return null;
}

export function UnitsMapSection({
  units,
  mapsActive,
  mapsApiKey,
  language = 'pt',
  renderEyebrow,
  renderTitle,
  renderSubtitle,
  onTrackUnitsClick,
}: UnitsMapSectionProps) {
  const dict = UI_TRANSLATIONS[language];
  const [selectedTab, setSelectedTab] = useState<string>(units[0]?.id || 'vitoria-da-conquista');
  const [infoOpenUnitId, setInfoOpenUnitId] = useState<string | null>(units[0]?.id || 'vitoria-da-conquista');
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'satellite'>('roadmap');
  const [travelMode, setTravelMode] = useState<'moto' | 'carro'>('moto'); const [route3dUnitId, setRoute3dUnitId] = useState<string | null>(null);
  const [originInput, setOriginInput] = useState('');
  const [activeOrigin, setActiveOrigin] = useState<string | google.maps.LatLngLiteral | null>(null);
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: string; durationMin: number } | null>(null);
  // Resumo de distancia/tempo abaixo de Tracar rota mesmo sem a chave do Google Maps (mapa em iframe): calcula via OSRM.
  useEffect(() => {
    if (!activeOrigin) { setRouteSummary(null); return; }
    const dest = units.find((u) => u.id === selectedTab) || units[0];
    if (!dest || !dest.lat || !dest.lng) return;
    const controller = new AbortController();
    (async () => {
      try {
        let origin: { lat: number; lng: number } | null = typeof activeOrigin !== 'string' ? activeOrigin : null;
        if (!origin) {
          const geoRes = await fetch('https://photon.komoot.io/api/?limit=1&q=' + encodeURIComponent(activeOrigin as string), { signal: controller.signal });
          const geo = await geoRes.json();
          const coords = geo?.features?.[0]?.geometry?.coordinates;
          if (Array.isArray(coords)) origin = { lat: coords[1], lng: coords[0] };
        }
        if (!origin) return;
        const routeRes = await fetch('https://router.project-osrm.org/route/v1/driving/' + origin.lng + ',' + origin.lat + ';' + dest.lng + ',' + dest.lat + '?overview=false', { signal: controller.signal });
        const route = await routeRes.json();
        const leg = route?.routes?.[0];
        if (leg && typeof leg.distance === 'number' && typeof leg.duration === 'number') {
          setRouteSummary({ distanceKm: (leg.distance / 1000).toFixed(1).replace('.', ','), durationMin: Math.max(1, Math.round(leg.duration / 60)) });
        }
      } catch { /* mantem o resumo do mapa, se houver */ }
    })();
    return () => controller.abort();
  }, [activeOrigin, selectedTab, units]);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [geocodedCoords, setGeocodedCoords] = useState<Record<string, google.maps.LatLngLiteral>>({});
  const [mapsUnavailable, setMapsUnavailable] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean((window as Window & { __rodaleveGmpAuthFailed?: boolean }).__rodaleveGmpAuthFailed)
      : false
  );

  const sectionRef = useRef<HTMLElement | null>(null);
  const inputFocusedRef = useRef(false);
  const selectedOriginRef = useRef<{ label: string; origin: string | google.maps.LatLngLiteral } | null>(null);
  const [shouldLoadMaps, setShouldLoadMaps] = useState(false);

  useEffect(() => {
    const globallyFailed =
      typeof window !== 'undefined' &&
      Boolean((window as Window & { __rodaleveGmpAuthFailed?: boolean }).__rodaleveGmpAuthFailed);
    setMapsUnavailable(globallyFailed);
  }, [mapsActive]);

  useEffect(() => {
    const onUnavailable = () => setMapsUnavailable(true);
    window.addEventListener('gmp-auth-failure', onUnavailable);
    window.addEventListener('gmp-quota-exceeded', onUnavailable);
    return () => {
      window.removeEventListener('gmp-auth-failure', onUnavailable);
      window.removeEventListener('gmp-quota-exceeded', onUnavailable);
    };
  }, []);

  useEffect(() => {
    if (shouldLoadMaps) return;
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShouldLoadMaps(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoadMaps(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldLoadMaps]);

  const safeUnits = Array.isArray(units) ? units : [];
  const activeUnit = safeUnits.find((u) => u.id === selectedTab) || safeUnits[0];

  const handleGeocoded = useCallback((resolved: Record<string, google.maps.LatLngLiteral>) => {
    setGeocodedCoords((prev) => ({ ...prev, ...resolved }));
  }, []);

  const coordsById = useMemo(() => {
    const map: Record<string, google.maps.LatLngLiteral> = {};
    for (const u of safeUnits) {
      if (hasValidCoords(u)) {
        map[u.id] = { lat: Number(u.lat), lng: Number(u.lng) };
      } else {
        map[u.id] = geocodedCoords[u.id] || {
          lat: -14.8655,
          lng: -40.8385,
        };
      }
    }
    return map;
  }, [safeUnits, geocodedCoords]);

  const isOpenNow = useMemo(() => getBahiaOpenStatus(), []);

  const handleFocusOnMap = useCallback((unitId: string) => {
    setShouldLoadMaps(true);
    setSelectedTab(unitId);
    setInfoOpenUnitId(unitId);
  }, []);

  const handleUseMyLocation = () => {
    setShouldLoadMaps(true);
    onTrackUnitsClick?.('use_location');
    if (!navigator.geolocation) {
      setRouteError(dict.geoUnsupported);
      return;
    }
    setLocating(true);
    setRouteError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setOriginInput(`${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`);
        setActiveOrigin(coords);
        setLocating(false);
      },
      () => {
        setRouteError(dict.geoError);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleTraceRoute = (e: React.FormEvent) => {
    e.preventDefault();
    setShouldLoadMaps(true);
    onTrackUnitsClick?.(`trace_route:${activeUnit?.id || ''}`);
    const trimmed = originInput.trim();
    if (!trimmed) {
      setRouteError(dict.originRequiredError);
      return;
    }
    setRouteError(null);
    const coordMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      setActiveOrigin({ lat: Number(coordMatch[1]), lng: Number(coordMatch[2]) });
    } else if (selectedOriginRef.current && selectedOriginRef.current.label === trimmed) {
      setActiveOrigin(selectedOriginRef.current.origin);
    } else {
      setActiveOrigin(trimmed);
    }
  };

  const handleRouteResult = useCallback(
    (info: { distanceKm: string; durationMin: number } | null, error: string | null) => {
      setRouteSummary(info);
      setRouteError(error);
    },
    []
  );

  // Lê a chave SOMENTE da variável de build VITE_GOOGLE_MAPS_API_KEY (nunca hardcoded ou via payload remoto)
  const effectiveMapsApiKey = useMemo(() => {
    try {
      return ''; // Google Maps desativado: sem chave no front
    } catch {
      return '';
    }
  }, []);

  const handleMarkUnavailable = useCallback(() => {
    setMapsUnavailable(true);
  }, []);

  if (safeUnits.length === 0 || !activeUnit) return null;

  const hasValidKey = isValidGoogleMapsApiKey(effectiveMapsApiKey);
  const canLoadInteractiveMap = mapsActive && hasValidKey && !mapsUnavailable;
  const visibleUnits =
    selectedTab === 'both' ? safeUnits : safeUnits.filter((u) => u.id === activeUnit.id);
  const activeUnitCoords = coordsById[activeUnit.id] || {
    lat: Number(activeUnit.lat) || -14.8655,
    lng: Number(activeUnit.lng) || -40.8385,
  };
  const originMarkerCoords =
    activeOrigin && typeof activeOrigin === 'object' ? activeOrigin : null;

  const renderGridContent = (mapMode: 'ready' | 'loading' | 'fallback' | 'deferred') => {
    const interactiveMapActive = mapMode === 'ready';
    return (
      <div className="mt-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left Column: Route Planner + Unit Card(s) */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* Route Card */}
          <form
            onSubmit={handleTraceRoute}
            className="glass-card rounded-2xl border p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-ink">
                {dict.unitsRouteTitle(activeUnit?.city || activeUnit?.name || '')}
              </h3>
              <div className="glass-pill inline-flex rounded-lg border p-0.5">
                <button
                  type="button"
                  onClick={() => setTravelMode('moto')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    travelMode === 'moto'
                      ? 'bg-ink text-on-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Bike className="h-3.5 w-3.5" />
                  {dict.modeMoto}
                </button>
                <button
                  type="button"
                  onClick={() => setTravelMode('carro')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    travelMode === 'carro'
                      ? 'bg-ink text-on-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Car className="h-3.5 w-3.5" />
                  {dict.modeCar}
                </button>
              </div>
            </div>

            <div className="mt-3.5 space-y-2.5">
              {interactiveMapActive ? (
                <OriginAutocompleteInput
                  value={originInput}
                  onChange={(next) => {
                    if (selectedOriginRef.current && selectedOriginRef.current.label !== next.trim()) {
                      selectedOriginRef.current = null;
                    }
                    setOriginInput(next);
                  }}
                  onSelectOrigin={(label, origin) => {
                    selectedOriginRef.current = { label: label.trim(), origin };
                    setOriginInput(label);
                    setRouteError(null);
                    setActiveOrigin(origin);
                  }}
                  onClear={() => {
                    selectedOriginRef.current = null;
                    setOriginInput('');
                    setActiveOrigin(null);
                    setRouteSummary(null);
                    setRouteError(null);
                  }}
                  biasCenter={activeUnitCoords}
                  placeholder={dict.originPlaceholder}
                  clearAddressLabel={dict.clearAddress}
                  autoFocus={inputFocusedRef.current}
                />
              ) : !canLoadInteractiveMap ? (
                <ProxyOriginAutocompleteInput
                  value={originInput}
                  onChange={(next) => {
                    if (selectedOriginRef.current && selectedOriginRef.current.label !== next.trim()) {
                      selectedOriginRef.current = null;
                    }
                    setOriginInput(next);
                  }}
                  onSelectOrigin={(label, origin) => {
                    selectedOriginRef.current = { label: label.trim(), origin };
                    setOriginInput(label);
                    setRouteError(null);
                    setActiveOrigin(origin);
                  }}
                  onClear={() => {
                    selectedOriginRef.current = null;
                    setOriginInput('');
                    setActiveOrigin(null);
                    setRouteSummary(null);
                    setRouteError(null);
                  }}
                  biasCenter={activeUnitCoords}
                  placeholder={dict.originPlaceholder}
                  clearAddressLabel={dict.clearAddress}
                  autoFocus={inputFocusedRef.current}
                />
              ) : (
                <input
                  type="text"
                  value={originInput}
                  onFocus={() => {
                    inputFocusedRef.current = true;
                    setShouldLoadMaps(true);
                  }}
                  onBlur={() => {
                    inputFocusedRef.current = false;
                  }}
                  onChange={(e) => {
                    inputFocusedRef.current = true;
                    setShouldLoadMaps(true);
                    setOriginInput(e.target.value);
                  }}
                  placeholder={dict.originPlaceholderFallback}
                  className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
                />
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  disabled={locating}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-neutral disabled:opacity-60"
                >
                  <Crosshair className="h-3.5 w-3.5 text-brand-text" />
                  {locating ? dict.locating : dict.useMyLocation}
                </button>

                <button
                  type="submit"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-surface-neutral px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-border"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  {dict.traceRouteBtn}
                </button>
              </div>
            </div>

            {routeSummary && (
              <div className="mt-3 flex items-center justify-between rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs text-ink">
                <span className="font-medium">{dict.routeCalculated(travelMode)}</span>
                <span className="font-mono font-semibold tabular-nums">
                  {routeSummary.distanceKm} km · ~{routeSummary.durationMin >= 60 ? Math.floor(routeSummary.durationMin / 60) + ' h ' + (routeSummary.durationMin % 60) + ' min' : routeSummary.durationMin + ' min'}
                </span>
              </div>
            )}

            {routeError && (
              <p className="mt-2.5 text-xs font-medium text-brand-text">{routeError}</p>
            )}
          </form>

          {/* Unit Details Cards */}
          <div className="flex flex-col gap-3">
            {visibleUnits.map((unit) => {
              const readableHours = formatReadableUnitHours(unit.hours, language);
              return (
                <div
                  key={unit.id}
                  className="glass-card rounded-2xl border p-5 transition-shadow hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <h4 className="text-base font-bold text-ink">{unit.name}</h4>
                    {isOpenNow !== null && (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isOpenNow
                            ? 'bg-whatsapp/15 text-whatsapp'
                            : 'bg-surface-neutral text-ink-muted'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isOpenNow ? 'bg-whatsapp' : 'bg-ink-muted'
                          }`}
                        />
                        {isOpenNow ? dict.openNowBadge : dict.closedNowBadge}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 space-y-1.5 text-sm text-ink-muted">
                    <p className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                      <span>{formatUnitAddress(unit)}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Phone className="h-4 w-4 shrink-0 text-ink-muted" />
                      <a
                        href={`tel:${(unit.phone || '').replace(/\D/g, '')}`}
                        className="tabular-nums hover:underline"
                      >
                        {unit.phone}
                      </a>
                    </p>
                    <p className="flex items-center gap-2 text-xs text-ink-muted">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                      <span>
                        <strong className="font-semibold text-ink">{dict.hoursLabel}:</strong>{' '}
                        {readableHours}
                      </span>
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">{hasValidCoords(unit) && (<button type="button" onClick={() => { setSelectedTab(unit.id); setRoute3dUnitId(unit.id); onTrackUnitsClick?.(`route_3d:${unit.id}`); }} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-black text-white shadow-sm transition-colors hover:bg-red-700"><Navigation className="h-3.5 w-3.5" />Ver rota em 3D</button>)}
                    <button
                      type="button"
                      onClick={() => handleFocusOnMap(unit.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface"
                    >
                      <MapPin className="h-3.5 w-3.5 text-brand-text" />
                      {dict.focusOnMap}
                    </button>
                    <a
                      href={buildDirectionsUrl(unit, activeUnit.id === unit.id ? activeOrigin : null)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrackUnitsClick?.(`directions:${unit.id}`)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-brand/30 bg-brand-soft px-3 py-2 text-xs font-bold text-brand-text transition-colors hover:bg-brand hover:text-on-brand"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      {dict.getDirections}
                    </a>
                    <a
                      href={resolveUnitMapsHref(unit)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrackUnitsClick?.(`open_maps:${unit.id}`)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-on-ink transition-opacity hover:opacity-90"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {dict.openInMaps}
                    </a>
                    <a
                      href={buildWhatsAppHref(
                        getUnitWhatsAppNumber(unit),
                        `Olá, Rodaleve ${unit.city}! Gostaria de informações sobre revisão Honda.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-whatsapp px-3 py-2 text-xs font-bold text-on-whatsapp transition-colors hover:bg-whatsapp-hover"
                    >
                      <WhatsAppIcon className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Interactive Google Map */}
        <div className="glass-card relative flex min-h-[420px] flex-col overflow-hidden rounded-2xl border lg:col-span-7">
          {mapMode === 'ready' ? (
            <>
              {/* Map/Satellite switcher */}
              <div className="glass-card absolute left-3 top-3 z-10 inline-flex rounded-xl border p-1 shadow-sm">
                <button
                  type="button"
                  onClick={() => setMapTypeId('roadmap')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    mapTypeId === 'roadmap'
                      ? 'bg-ink text-on-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {dict.mapView}
                </button>
                <button
                  type="button"
                  onClick={() => setMapTypeId('satellite')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    mapTypeId === 'satellite'
                      ? 'bg-ink text-on-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {dict.satelliteView}
                </button>
              </div>

              <div className="h-[460px] w-full flex-1 lg:h-full">
                <GoogleMap
                  defaultCenter={activeUnitCoords}
                  defaultZoom={16}
                  mapId="DEMO_MAP_ID"
                  mapTypeId={mapTypeId}
                  gestureHandling="greedy"
                  disableDefaultUI={false}
                  streetViewControl={false}
                  mapTypeControl={false}
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                >
                  <MapReadyGuard>
                    <UnitAddressGeocoder units={safeUnits} onResolved={handleGeocoded} />
                    <MapCameraController
                      units={safeUnits}
                      coordsById={coordsById}
                      selectedTab={selectedTab}
                    />
                    {originMarkerCoords && (
                      <SafePinMarker
                        position={originMarkerCoords}
                        title={dict.yourStartPoint}
                        background={resolveCssToken('--ink-muted', '#6B7280')}
                        borderColor={resolveCssToken('--on-brand', '#FFFFFF')}
                        glyphColor={resolveCssToken('--on-brand', '#FFFFFF')}
                        scale={1.0}
                      />
                    )}
                    {safeUnits.map((u) => (
                      <UnitMarker
                        key={u.id}
                        unit={u}
                        position={coordsById[u.id] || { lat: u.lat, lng: u.lng }}
                        isSelected={
                          selectedTab === u.id || (selectedTab === 'both' && u.id === activeUnit.id)
                        }
                        isInfoOpen={infoOpenUnitId === u.id}
                        openInMapsLabel={dict.openInMaps}
                        getDirectionsLabel={dict.getDirections}
                        onSelect={() => {
                          setSelectedTab(u.id);
                          setInfoOpenUnitId(u.id);
                        }}
                        onCloseInfo={() => setInfoOpenUnitId(null)}
                      />
                    ))}
                    {activeOrigin && activeUnit && (
                      <RouteOverlay
                        origin={activeOrigin}
                        destination={activeUnitCoords}
                        travelMode={travelMode}
                        onRouteResult={handleRouteResult}
                      />
                    )}
                  </MapReadyGuard>
                </GoogleMap>
              </div>
            </>
          ) : mapMode === 'loading' ? (
            <div className="flex h-full min-h-[420px] flex-col items-center justify-center p-8 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-brand" />
              <p className="mt-3 text-sm font-semibold text-ink">
                Carregando mapa interativo...
              </p>
              <a
                href={resolveUnitMapsHref(activeUnit)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackUnitsClick?.(`open_maps:${activeUnit.id}`)}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {dict.openCityInMaps(activeUnit.city)}
              </a>
            </div>
          ) : mapMode === 'deferred' ? (
            <div className="relative flex h-full min-h-[420px] flex-col">
              {safeUnits.length > 1 && (
                <div className="glass-card absolute left-3 top-3 z-10 inline-flex flex-wrap items-center gap-1 rounded-xl border p-1 shadow-sm">
                  {safeUnits.map((u) => {
                    const isActiveEmbed = activeUnit.id === u.id;
                    return (
                      <button
                        key={`deferred-switch-${u.id}`}
                        type="button"
                        onClick={() => {
                          setSelectedTab(u.id);
                          setShouldLoadMaps(true);
                        }}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                          isActiveEmbed
                            ? 'bg-ink text-on-ink'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {u.city || u.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <iframe
                key={`deferred-${activeUnit.id}-${formatOriginParam(activeOrigin) || 'dest'}`}
                src={buildEmbedMapsUrl(activeUnit, activeOrigin)}
                title={`Mapa — ${activeUnit.name}`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
                className="h-[460px] w-full flex-1 border-0 lg:h-full lg:min-h-[420px]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border bg-card/95 px-4 py-3 backdrop-blur-sm">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-ink">{activeUnit.name}</p>
                  <p className="truncate text-[11px] text-ink-muted">
                    {formatUnitAddress(activeUnit)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShouldLoadMaps(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-on-brand transition-colors hover:bg-brand-hover"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Ativar mapa interativo
                  </button>
                  <a
                    href={buildDirectionsUrl(activeUnit, activeOrigin)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackUnitsClick?.(`directions:${activeUnit.id}`)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-neutral"
                  >
                    <Navigation className="h-3.5 w-3.5 text-brand-text" />
                    {dict.getDirections}
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <div className="relative flex h-full min-h-[420px] flex-col">
              {safeUnits.length > 1 && (
                <div className="glass-card absolute left-3 top-3 z-10 inline-flex flex-wrap items-center gap-1 rounded-xl border p-1 shadow-sm">
                  {safeUnits.map((u) => {
                    const isActiveEmbed = activeUnit.id === u.id;
                    return (
                      <button
                        key={`embed-switch-${u.id}`}
                        type="button"
                        onClick={() => setSelectedTab(u.id)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                          isActiveEmbed
                            ? 'bg-ink text-on-ink'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {u.city || u.name}
                      </button>
                    );
                  })}
                </div>
              )}

              <iframe
                key={`${activeUnit.id}-${formatOriginParam(activeOrigin) || 'dest'}`}
                src={buildEmbedMapsUrl(activeUnit, activeOrigin)}
                title={`Mapa — ${activeUnit.name}`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
                className="h-[460px] w-full flex-1 border-0 lg:h-full lg:min-h-[420px]"
              />

              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border bg-card/95 px-4 py-3 backdrop-blur-sm">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-ink">{activeUnit.name}</p>
                  <p className="truncate text-[11px] text-ink-muted">
                    {formatUnitAddress(activeUnit)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={buildDirectionsUrl(activeUnit, activeOrigin)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackUnitsClick?.(`directions:${activeUnit.id}`)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-on-brand transition-colors hover:bg-brand-hover"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    {dict.getDirections}
                  </a>
                  <a
                    href={resolveUnitMapsHref(activeUnit)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackUnitsClick?.(`open_maps:${activeUnit.id}`)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-neutral"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {dict.openInMaps}
                  </a>
                  <a
                    href={buildWhatsAppHref(
                      getUnitWhatsAppNumber(activeUnit),
                      `Olá, Rodaleve ${activeUnit.city}! Gostaria de informações sobre revisão Honda.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-whatsapp px-3.5 py-2 text-xs font-bold text-on-whatsapp transition-colors hover:bg-whatsapp-hover"
                  >
                    <WhatsAppIcon className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      id="unidades"
      ref={sectionRef}
      className="w-full border-t border-border/60 bg-transparent py-16"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            {renderEyebrow ? (
              renderEyebrow()
            ) : (
              <p className="text-xs font-bold uppercase tracking-widest text-brand-text">
                Onde estamos
              </p>
            )}
            {renderTitle ? (
              renderTitle()
            ) : (
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                Unidades e Como Chegar
              </h2>
            )}
            {renderSubtitle ? (
              renderSubtitle()
            ) : (
              <p className="mt-1.5 text-sm text-ink-muted">
                Localize nossas concessionárias autorizadas em Vitória da Conquista e Guanambi.
              </p>
            )}
          </div>

          <div className="glass-soft inline-flex flex-wrap items-center gap-1.5 rounded-xl border p-1">
            {safeUnits.map((u) => {
              const shortCity = u.city || u.name;
              const active = selectedTab === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setShouldLoadMaps(true);
                    setSelectedTab(u.id);
                    setInfoOpenUnitId(u.id);
                  }}
                  className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-brand text-on-brand shadow-sm'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {shortCity}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setShouldLoadMaps(true);
                setSelectedTab('both');
              }}
              className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                selectedTab === 'both'
                  ? 'bg-brand text-on-brand shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {dict.viewBothUnits}
            </button>
          </div>
        </div>

        <ErrorBoundary
          screenName="Mapa das Unidades"
          onError={(err) => {
            console.error('[UnitsMapSection] Erro no mapa interativo:', err);
            setMapsUnavailable(true);
          }}
          fallback={renderGridContent('fallback')}
        >
          {canLoadInteractiveMap ? (
            shouldLoadMaps ? (
              <APIProvider
                apiKey={effectiveMapsApiKey}
                language={(LANGUAGE_META[language] || LANGUAGE_META.pt).htmlLang}
                region="BR"
                libraries={['marker', 'routes', 'geocoding', 'places']}
                onError={handleMarkUnavailable}
              >
                <MapStatusAwareRenderer
                  mapsUnavailable={mapsUnavailable}
                  onUnavailable={handleMarkUnavailable}
                  renderGridContent={renderGridContent}
                />
              </APIProvider>
            ) : (
              renderGridContent('deferred')
            )
          ) : (
            renderGridContent('fallback')
          )}
        </ErrorBoundary>
      </div>
    {route3dUnitId && (() => { const u = safeUnits.find((x) => x.id === route3dUnitId); if (!u) return null; const dest = u.id === 'vitoria-da-conquista' ? { lat: -14.85229, lng: -40.848481 } : coordsById[u.id]; return (<React.Suspense fallback={null}><Route3DModal unitName={u.name} address={formatUnitAddress(u)} destination={dest} origin={activeOrigin && typeof activeOrigin === 'object' ? activeOrigin : null} originLabel={typeof activeOrigin === 'string' ? activeOrigin : originInput} mapsHref={buildDirectionsUrl(u, activeOrigin)} whatsappHref={buildWhatsAppHref(getUnitWhatsAppNumber(u), 'Olá, Rodaleve! Quero agendar uma revisão Honda.')} onClose={() => setRoute3dUnitId(null)} /></React.Suspense>); })()}</section>
  );
}
