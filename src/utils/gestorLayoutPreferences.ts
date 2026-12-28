export interface GestorLayoutPreferences {
  favoriteTabIds: string[];
  tabOrder: string[];
  sidebarWidth: number;
  iconSize: number;
}

export const GESTOR_LAYOUT_EVENT = 'rodaleve:gestor-layout-changed';

export const DEFAULT_GESTOR_LAYOUT: GestorLayoutPreferences = {
  favoriteTabIds: [],
  tabOrder: [],
  sidebarWidth: 256,
  iconSize: 16,
};

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback;
};

const cleanIds = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0))] : [];

const storageKey = (userKey?: string | null) =>
  `rodaleve_gestor_layout_v1:${(userKey || 'sem-login').trim().toLowerCase()}`;

export function normalizeGestorLayout(value: unknown): GestorLayoutPreferences {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<GestorLayoutPreferences>;
  return {
    favoriteTabIds: cleanIds(raw.favoriteTabIds),
    tabOrder: cleanIds(raw.tabOrder),
    sidebarWidth: clamp(raw.sidebarWidth, 200, 360, DEFAULT_GESTOR_LAYOUT.sidebarWidth),
    iconSize: clamp(raw.iconSize, 14, 24, DEFAULT_GESTOR_LAYOUT.iconSize),
  };
}

export function loadGestorLayout(userKey?: string | null): GestorLayoutPreferences {
  try {
    const saved = window.localStorage.getItem(storageKey(userKey));
    return saved ? normalizeGestorLayout(JSON.parse(saved)) : { ...DEFAULT_GESTOR_LAYOUT };
  } catch {
    return { ...DEFAULT_GESTOR_LAYOUT };
  }
}

export function saveGestorLayout(userKey: string | null | undefined, prefs: GestorLayoutPreferences) {
  const normalized = normalizeGestorLayout(prefs);
  try {
    window.localStorage.setItem(storageKey(userKey), JSON.stringify(normalized));
  } catch {}
  window.dispatchEvent(new CustomEvent(GESTOR_LAYOUT_EVENT, { detail: { userKey: userKey || null } }));
  return normalized;
}

export function resetGestorLayout(userKey?: string | null) {
  try {
    window.localStorage.removeItem(storageKey(userKey));
  } catch {}
  window.dispatchEvent(new CustomEvent(GESTOR_LAYOUT_EVENT, { detail: { userKey: userKey || null } }));
  return { ...DEFAULT_GESTOR_LAYOUT };
}

/** Only reorders the tabs it receives, so permission-filtered lists never gain tabs. */
export function orderGestorTabs<T extends { id: string }>(tabs: T[], prefs: GestorLayoutPreferences): T[] {
  const orderIndex = new Map(prefs.tabOrder.map((id, index) => [id, index]));
  const favorites = new Set(prefs.favoriteTabIds);
  return tabs
    .map((tab, index) => ({ tab, index }))
    .sort((a, b) => {
      const favA = favorites.has(a.tab.id) ? 0 : 1;
      const favB = favorites.has(b.tab.id) ? 0 : 1;
      if (favA !== favB) return favA - favB;
      const orderA = orderIndex.get(a.tab.id) ?? Number.MAX_SAFE_INTEGER;
      const orderB = orderIndex.get(b.tab.id) ?? Number.MAX_SAFE_INTEGER;
      return orderA !== orderB ? orderA - orderB : a.index - b.index;
    })
    .map(({ tab }) => tab);
}
