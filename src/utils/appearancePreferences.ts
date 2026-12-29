export type GestorThemeMode = 'light' | 'dark';
export type AppearanceFontSize = 'compact' | 'normal' | 'large';
export type AppearanceTableDensity = 'comfortable' | 'compact';
export type AppearanceCursorStyle =
  | 'pigmeu'
  | 'glass-ring'
  | 'red-dot'
  | 'classic-rodaleve'
  | 'off';
export type AppearanceClickSoundStyle =
  | 'soft'
  | 'glass'
  | 'mechanical'
  | 'pop'
  | 'off';

export interface AppearancePreferences {
  gestorTheme: GestorThemeMode;
  accentColor: string;
  fontSize: AppearanceFontSize;
  tableDensity: AppearanceTableDensity;
  glassEnabled: boolean;
  animationsEnabled: boolean;
  cursorStyle: AppearanceCursorStyle;
  customCursorEnabled: boolean;
  tabClickSoundStyle: AppearanceClickSoundStyle;
  tabClickSoundEnabled: boolean;
}

export interface AccentPreset {
  id: string;
  label: string;
  hex: string;
  hover: string;
  softLight: string;
  softDark: string;
  textDark: string;
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  {
    id: 'honda-red',
    label: 'Vermelho Honda',
    hex: '#C8102E',
    hover: '#A50D25',
    softLight: '#FBE9EC',
    softDark: '#2D141B',
    textDark: '#FF6B81',
  },
  {
    id: 'rally-orange',
    label: 'Laranja Rally',
    hex: '#C2410C',
    hover: '#9A3412',
    softLight: '#FFEDD5',
    softDark: '#2C1810',
    textDark: '#FB923C',
  },
  {
    id: 'racing-blue',
    label: 'Azul Racing',
    hex: '#1D4ED8',
    hover: '#1E40AF',
    softLight: '#DBEAFE',
    softDark: '#12203B',
    textDark: '#60A5FA',
  },
  {
    id: 'oficina-green',
    label: 'Verde Oficina',
    hex: '#15803D',
    hover: '#166534',
    softLight: '#DCFCE7',
    softDark: '#10261A',
    textDark: '#4ADE80',
  },
  {
    id: 'graphite',
    label: 'Grafite',
    hex: '#334155',
    hover: '#1E293B',
    softLight: '#E2E8F0',
    softDark: '#1E2530',
    textDark: '#CBD5E1',
  },
  {
    id: 'carbon',
    label: 'Preto Carbono',
    hex: '#111827',
    hover: '#030712',
    softLight: '#E5E7EB',
    softDark: '#1F242D',
    textDark: '#E5E7EB',
  },
] as const;

export const DEFAULT_APPEARANCE_PREFERENCES: AppearancePreferences = {
  gestorTheme: 'light',
  accentColor: '#C8102E',
  fontSize: 'normal',
  tableDensity: 'comfortable',
  glassEnabled: true,
  animationsEnabled: true,
  cursorStyle: 'pigmeu',
  customCursorEnabled: true,
  tabClickSoundStyle: 'soft',
  tabClickSoundEnabled: true,
};

export type VisitorThemeMode = 'light' | 'dark' | 'system';

export interface VisitorAppearancePreferences {
  theme: VisitorThemeMode;
  cursorStyle: AppearanceCursorStyle;
  tabClickSoundStyle: AppearanceClickSoundStyle;
}

export const DEFAULT_VISITOR_APPEARANCE_PREFERENCES: VisitorAppearancePreferences = {
  theme: 'system',
  cursorStyle: 'pigmeu',
  tabClickSoundStyle: 'soft',
};

export const APPEARANCE_STORAGE_KEY = 'rodaleve_appearance_prefs_v1';
export const APPEARANCE_ACTIVE_USER_KEY = 'rodaleve_appearance_active_user_v1';
export const APPEARANCE_CHANGE_EVENT = 'rodaleve-appearance-change';
export const VISITOR_APPEARANCE_STORAGE_KEY = 'rodaleve_visitor_appearance_v1';
export const VISITOR_APPEARANCE_CHANGE_EVENT = 'rodaleve-visitor-appearance-change';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const VALID_CURSOR_STYLES = new Set<AppearanceCursorStyle>([
  'pigmeu',
  'glass-ring',
  'red-dot',
  'classic-rodaleve',
  'off',
]);

const VALID_SOUND_STYLES = new Set<AppearanceClickSoundStyle>([
  'soft',
  'glass',
  'mechanical',
  'pop',
  'off',
]);

const VALID_VISITOR_THEMES = new Set<VisitorThemeMode>(['light', 'dark', 'system']);

let inMemoryActiveUserKey = '';

// Gestor/Box/Seguradoras/Relatórios/login seguem o mesmo tema do site público.
export function sharedGestorTheme(): GestorThemeMode {
  const systemDark = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return resolveVisitorIsDark(loadVisitorAppearancePreferences().theme, systemDark) ? 'dark' : 'light';
}

function sanitizeAccentColor(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return HEX_COLOR_RE.test(str) ? str : DEFAULT_APPEARANCE_PREFERENCES.accentColor;
}

export function normalizeAppearanceUserKey(rawUserKey?: string | null): string {
  const clean = String(rawUserKey || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9@._-]/g, '_')
    .slice(0, 120);
  return clean;
}

export function getAppearanceStorageKey(userKey?: string | null): string {
  const normalized = normalizeAppearanceUserKey(userKey);
  return normalized ? `${APPEARANCE_STORAGE_KEY}:u:${normalized}` : APPEARANCE_STORAGE_KEY;
}

function getEffectiveActiveUserKey(): string {
  if (inMemoryActiveUserKey) return inMemoryActiveUserKey;
  if (typeof window === 'undefined') return '';
  try {
    return normalizeAppearanceUserKey(window.localStorage?.getItem(APPEARANCE_ACTIVE_USER_KEY));
  } catch {
    return '';
  }
}

function emitAppearanceChange(detail: AppearancePreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(APPEARANCE_CHANGE_EVENT, { detail }));
  } catch {
    // Ignore event errors in non-DOM tests
  }
}

function emitVisitorAppearanceChange(detail: VisitorAppearancePreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(VISITOR_APPEARANCE_CHANGE_EVENT, { detail }));
  } catch {
    // Ignore event errors in non-DOM tests
  }
}

export function normalizeVisitorAppearancePreferences(
  raw: Partial<VisitorAppearancePreferences> | null | undefined
): VisitorAppearancePreferences {
  const theme: VisitorThemeMode =
    typeof raw?.theme === 'string' && VALID_VISITOR_THEMES.has(raw.theme as VisitorThemeMode)
      ? (raw.theme as VisitorThemeMode)
      : DEFAULT_VISITOR_APPEARANCE_PREFERENCES.theme;

  const cursorStyle: AppearanceCursorStyle =
    typeof raw?.cursorStyle === 'string' &&
    VALID_CURSOR_STYLES.has(raw.cursorStyle as AppearanceCursorStyle)
      ? (raw.cursorStyle as AppearanceCursorStyle)
      : DEFAULT_VISITOR_APPEARANCE_PREFERENCES.cursorStyle;

  const tabClickSoundStyle: AppearanceClickSoundStyle =
    typeof raw?.tabClickSoundStyle === 'string' &&
    VALID_SOUND_STYLES.has(raw.tabClickSoundStyle as AppearanceClickSoundStyle)
      ? (raw.tabClickSoundStyle as AppearanceClickSoundStyle)
      : DEFAULT_VISITOR_APPEARANCE_PREFERENCES.tabClickSoundStyle;

  return { theme, cursorStyle, tabClickSoundStyle };
}

export function resolveVisitorIsDark(
  theme: VisitorThemeMode,
  systemPrefersDark: boolean
): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return systemPrefersDark;
}

export function resolveVisitorTheme(theme: VisitorThemeMode): GestorThemeMode {
  const systemPrefersDark =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  return resolveVisitorIsDark(theme, systemPrefersDark) ? 'dark' : 'light';
}

export function loadVisitorAppearancePreferences(): VisitorAppearancePreferences {
  if (typeof window === 'undefined') return DEFAULT_VISITOR_APPEARANCE_PREFERENCES;
  try {
    const raw = window.localStorage?.getItem(VISITOR_APPEARANCE_STORAGE_KEY);
    if (raw) {
      return normalizeVisitorAppearancePreferences(
        JSON.parse(raw) as Partial<VisitorAppearancePreferences>
      );
    }
    const legacyTheme = window.localStorage?.getItem('rodaleve_theme');
    if (legacyTheme === 'dark') {
      return { ...DEFAULT_VISITOR_APPEARANCE_PREFERENCES, theme: 'dark' };
    }
    return DEFAULT_VISITOR_APPEARANCE_PREFERENCES;
  } catch {
    return DEFAULT_VISITOR_APPEARANCE_PREFERENCES;
  }
}

export function saveVisitorAppearancePreferences(
  patch: Partial<VisitorAppearancePreferences>
): VisitorAppearancePreferences {
  const current = loadVisitorAppearancePreferences();
  const merged = normalizeVisitorAppearancePreferences({
    ...current,
    ...patch,
  });

  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(VISITOR_APPEARANCE_STORAGE_KEY, JSON.stringify(merged));
      if (merged.theme === 'dark' || merged.theme === 'light') {
        window.localStorage?.setItem('rodaleve_theme', merged.theme);
      } else {
        window.localStorage?.removeItem('rodaleve_theme');
      }
    } catch {
      // Ignore storage restrictions
    }
    emitVisitorAppearanceChange(merged);
  }
  return merged;
}

export function resetVisitorAppearancePreferences(): VisitorAppearancePreferences {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.removeItem(VISITOR_APPEARANCE_STORAGE_KEY);
      window.localStorage?.removeItem('rodaleve_theme');
    } catch {
      // Ignore
    }
    emitVisitorAppearanceChange(DEFAULT_VISITOR_APPEARANCE_PREFERENCES);
  }
  return DEFAULT_VISITOR_APPEARANCE_PREFERENCES;
}

export function setActiveAppearanceUser(userKey?: string | null): AppearancePreferences {
  const normalized = normalizeAppearanceUserKey(userKey);
  inMemoryActiveUserKey = normalized;
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage?.setItem(APPEARANCE_ACTIVE_USER_KEY, normalized);
      } else {
        window.localStorage?.removeItem(APPEARANCE_ACTIVE_USER_KEY);
      }
    } catch {
      // Ignore storage restrictions
    }
  }
  const resolved = loadAppearancePreferences(normalized || undefined);
  emitAppearanceChange(resolved);
  return resolved;
}

function resolveCursorSettings(
  raw: Partial<AppearancePreferences> | null | undefined
): { cursorStyle: AppearanceCursorStyle; customCursorEnabled: boolean } {
  const rawStyle = raw?.cursorStyle;
  if (typeof rawStyle === 'string' && VALID_CURSOR_STYLES.has(rawStyle as AppearanceCursorStyle)) {
    const style = rawStyle as AppearanceCursorStyle;
    if (style !== 'off' && raw?.customCursorEnabled === false) {
      return { cursorStyle: 'off', customCursorEnabled: false };
    }
    return {
      cursorStyle: style,
      customCursorEnabled: style !== 'off',
    };
  }
  if (typeof raw?.customCursorEnabled === 'boolean') {
    return {
      cursorStyle: raw.customCursorEnabled ? 'pigmeu' : 'off',
      customCursorEnabled: raw.customCursorEnabled,
    };
  }
  return {
    cursorStyle: DEFAULT_APPEARANCE_PREFERENCES.cursorStyle,
    customCursorEnabled: DEFAULT_APPEARANCE_PREFERENCES.customCursorEnabled,
  };
}

function resolveSoundSettings(
  raw: Partial<AppearancePreferences> | null | undefined
): { tabClickSoundStyle: AppearanceClickSoundStyle; tabClickSoundEnabled: boolean } {
  const rawStyle = raw?.tabClickSoundStyle;
  if (typeof rawStyle === 'string' && VALID_SOUND_STYLES.has(rawStyle as AppearanceClickSoundStyle)) {
    const style = rawStyle as AppearanceClickSoundStyle;
    if (style !== 'off' && raw?.tabClickSoundEnabled === false) {
      return { tabClickSoundStyle: 'off', tabClickSoundEnabled: false };
    }
    return {
      tabClickSoundStyle: style,
      tabClickSoundEnabled: style !== 'off',
    };
  }
  if (typeof raw?.tabClickSoundEnabled === 'boolean') {
    return {
      tabClickSoundStyle: raw.tabClickSoundEnabled ? 'soft' : 'off',
      tabClickSoundEnabled: raw.tabClickSoundEnabled,
    };
  }
  return {
    tabClickSoundStyle: DEFAULT_APPEARANCE_PREFERENCES.tabClickSoundStyle,
    tabClickSoundEnabled: DEFAULT_APPEARANCE_PREFERENCES.tabClickSoundEnabled,
  };
}

export function normalizeAppearancePreferences(
  raw: Partial<AppearancePreferences> | null | undefined
): AppearancePreferences {
  const gestorTheme: GestorThemeMode =
    raw?.gestorTheme === 'dark' || raw?.gestorTheme === 'light'
      ? raw.gestorTheme
      : DEFAULT_APPEARANCE_PREFERENCES.gestorTheme;
  const fontSize: AppearanceFontSize =
    raw?.fontSize === 'compact' || raw?.fontSize === 'large' ? raw.fontSize : 'normal';
  const tableDensity: AppearanceTableDensity =
    raw?.tableDensity === 'compact' ? 'compact' : 'comfortable';
  const cursor = resolveCursorSettings(raw);
  const sound = resolveSoundSettings(raw);

  return {
    gestorTheme,
    accentColor: sanitizeAccentColor(raw?.accentColor),
    fontSize,
    tableDensity,
    glassEnabled:
      typeof raw?.glassEnabled === 'boolean'
        ? raw.glassEnabled
        : DEFAULT_APPEARANCE_PREFERENCES.glassEnabled,
    animationsEnabled:
      typeof raw?.animationsEnabled === 'boolean'
        ? raw.animationsEnabled
        : DEFAULT_APPEARANCE_PREFERENCES.animationsEnabled,
    cursorStyle: cursor.cursorStyle,
    customCursorEnabled: cursor.customCursorEnabled,
    tabClickSoundStyle: sound.tabClickSoundStyle,
    tabClickSoundEnabled: sound.tabClickSoundEnabled,
  };
}

export function loadAppearancePreferences(userKey?: string | null): AppearancePreferences {
  if (typeof window === 'undefined') return normalizeAppearancePreferences(DEFAULT_APPEARANCE_PREFERENCES);
  const resolvedUserKey =
    userKey !== undefined ? normalizeAppearanceUserKey(userKey) : getEffectiveActiveUserKey();

  try {
    if (resolvedUserKey) {
      const userRaw = window.localStorage?.getItem(getAppearanceStorageKey(resolvedUserKey));
      if (userRaw) {
        return normalizeAppearancePreferences(JSON.parse(userRaw) as Partial<AppearancePreferences>);
      }
      // Usuário específico sem preferência salva ainda -> retorna padrão (não vaza config de outro usuário)
      return normalizeAppearancePreferences(DEFAULT_APPEARANCE_PREFERENCES);
    }

    const raw = window.localStorage?.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return normalizeAppearancePreferences(DEFAULT_APPEARANCE_PREFERENCES);
    return normalizeAppearancePreferences(JSON.parse(raw) as Partial<AppearancePreferences>);
  } catch {
    return normalizeAppearancePreferences(DEFAULT_APPEARANCE_PREFERENCES);
  }
}

export function saveAppearancePreferences(
  next: Partial<AppearancePreferences>,
  userKey?: string | null
): AppearancePreferences {
  const resolvedUserKey =
    userKey !== undefined ? normalizeAppearanceUserKey(userKey) : getEffectiveActiveUserKey();

  const current = loadAppearancePreferences(resolvedUserKey || undefined);
  const patch: Partial<AppearancePreferences> = { ...next };

  // Keep enum style & boolean flag synchronized cleanly for partial updates
  if (patch.cursorStyle !== undefined) {
    if (patch.customCursorEnabled === undefined) {
      patch.customCursorEnabled = patch.cursorStyle !== 'off';
    }
  } else if (patch.customCursorEnabled !== undefined) {
    patch.cursorStyle = patch.customCursorEnabled
      ? current.cursorStyle !== 'off'
        ? current.cursorStyle
        : 'pigmeu'
      : 'off';
  }

  if (patch.tabClickSoundStyle !== undefined) {
    if (patch.tabClickSoundEnabled === undefined) {
      patch.tabClickSoundEnabled = patch.tabClickSoundStyle !== 'off';
    }
  } else if (patch.tabClickSoundEnabled !== undefined) {
    patch.tabClickSoundStyle = patch.tabClickSoundEnabled
      ? current.tabClickSoundStyle !== 'off'
        ? current.tabClickSoundStyle
        : 'soft'
      : 'off';
  }

  const merged = normalizeAppearancePreferences({
    ...current,
    ...patch,
  });

  if (typeof window !== 'undefined') {
    const targetKey = getAppearanceStorageKey(resolvedUserKey || undefined);
    try {
      window.localStorage?.setItem(targetKey, JSON.stringify(merged));
    } catch {
      // Ignore storage restrictions
    }
    emitAppearanceChange(merged);
  }
  return merged;
}

export function resetAppearancePreferences(userKey?: string | null): AppearancePreferences {
  const resolvedUserKey =
    userKey !== undefined ? normalizeAppearanceUserKey(userKey) : getEffectiveActiveUserKey();

  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.removeItem(getAppearanceStorageKey(resolvedUserKey || undefined));
    } catch {
      // Ignore
    }
    emitAppearanceChange(DEFAULT_APPEARANCE_PREFERENCES);
  }
  return normalizeAppearancePreferences(DEFAULT_APPEARANCE_PREFERENCES);
}

function darkenHex(hex: string, factor = 0.82): string {
  const clean = hex.replace('#', '');
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function mixWithWhite(hex: string, whiteRatio = 0.9): string {
  const clean = hex.replace('#', '');
  const r = Math.round(parseInt(clean.slice(0, 2), 16) * (1 - whiteRatio) + 255 * whiteRatio);
  const g = Math.round(parseInt(clean.slice(2, 4), 16) * (1 - whiteRatio) + 255 * whiteRatio);
  const b = Math.round(parseInt(clean.slice(4, 6), 16) * (1 - whiteRatio) + 255 * whiteRatio);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function resolveAccentTokens(accentHex: string, isDark: boolean) {
  const normalized = sanitizeAccentColor(accentHex);
  const preset = ACCENT_PRESETS.find((p) => p.hex.toUpperCase() === normalized);
  if (preset) {
    return {
      brand: preset.hex,
      hover: preset.hover,
      soft: isDark ? preset.softDark : preset.softLight,
      text: isDark ? preset.textDark : preset.hex,
    };
  }
  return {
    brand: normalized,
    hover: darkenHex(normalized, 0.82),
    soft: isDark ? darkenHex(normalized, 0.25) : mixWithWhite(normalized, 0.9),
    text: isDark ? mixWithWhite(normalized, 0.35) : normalized,
  };
}

const NEUTRAL_THEME_VARS = [
  '--ink',
  '--ink-muted',
  '--surface',
  '--surface-neutral',
  '--card',
  '--border',
] as const;

export function applyAppearancePreferences(
  prefs: AppearancePreferences,
  options?: { isDarkActive?: boolean }
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = Boolean(options?.isDarkActive ?? root.classList.contains('dark'));
  const tokens = resolveAccentTokens(prefs.accentColor, isDark);

  // When dark mode is active, ensure any inline neutral CSS variables from Visual Builder
  // never override .dark semantic surface/text tokens.
  if (isDark) {
    for (const cssVar of NEUTRAL_THEME_VARS) {
      root.style.removeProperty(cssVar);
    }
  }

  root.style.setProperty('--brand', tokens.brand);
  root.style.setProperty('--brand-hover', tokens.hover);
  root.style.setProperty('--brand-soft', tokens.soft);
  root.style.setProperty('--brand-text', tokens.text);

  root.setAttribute('data-font-size', prefs.fontSize);
  root.setAttribute('data-table-density', prefs.tableDensity);
  root.setAttribute('data-glass', prefs.glassEnabled ? 'on' : 'off');
  root.setAttribute('data-animations', prefs.animationsEnabled ? 'on' : 'off');
  root.setAttribute('data-cursor', prefs.cursorStyle === 'off' ? 'off' : 'on');
  root.setAttribute('data-cursor-style', prefs.cursorStyle);
}


// Sincroniza cursor e sons de clique entre o Gestor e o site público:
// a mesma preferência vale nos dois, igual ao tema já compartilhado.
let syncingSharedAppearance = false;

function syncSharedAppearancePreferences() {
  if (typeof window === 'undefined') return;
  window.addEventListener(APPEARANCE_CHANGE_EVENT, (event) => {
    if (syncingSharedAppearance) return;
    const detail = (event as CustomEvent<AppearancePreferences>).detail;
    if (!detail) return;
    const visitor = loadVisitorAppearancePreferences();
    if (visitor.cursorStyle === detail.cursorStyle && visitor.tabClickSoundStyle === detail.tabClickSoundStyle) return;
    syncingSharedAppearance = true;
    try {
      saveVisitorAppearancePreferences({
        cursorStyle: detail.cursorStyle,
        tabClickSoundStyle: detail.tabClickSoundStyle,
      });
    } finally {
      syncingSharedAppearance = false;
    }
  });
  window.addEventListener(VISITOR_APPEARANCE_CHANGE_EVENT, (event) => {
    if (syncingSharedAppearance) return;
    const detail = (event as CustomEvent<VisitorAppearancePreferences>).detail;
    if (!detail) return;
    const gestor = loadAppearancePreferences();
    if (gestor.cursorStyle === detail.cursorStyle && gestor.tabClickSoundStyle === detail.tabClickSoundStyle) return;
    syncingSharedAppearance = true;
    try {
      saveAppearancePreferences({
        cursorStyle: detail.cursorStyle,
        tabClickSoundStyle: detail.tabClickSoundStyle,
      });
    } finally {
      syncingSharedAppearance = false;
    }
  });
  try {
    if (window.localStorage.getItem(VISITOR_APPEARANCE_STORAGE_KEY)) {
      const visitor = loadVisitorAppearancePreferences();
      const gestor = loadAppearancePreferences();
      if (gestor.cursorStyle !== visitor.cursorStyle || gestor.tabClickSoundStyle !== visitor.tabClickSoundStyle) {
        syncingSharedAppearance = true;
        try {
          saveAppearancePreferences({
            cursorStyle: visitor.cursorStyle,
            tabClickSoundStyle: visitor.tabClickSoundStyle,
          });
        } finally {
          syncingSharedAppearance = false;
        }
      }
    }
  } catch {}
}

syncSharedAppearancePreferences();
