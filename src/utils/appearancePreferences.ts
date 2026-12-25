export type GestorThemeMode = 'light' | 'dark';
export type AppearanceFontSize = 'compact' | 'normal' | 'large';

export interface AppearancePreferences {
  gestorTheme: GestorThemeMode;
  accentColor: string;
  fontSize: AppearanceFontSize;
  animationsEnabled: boolean;
  customCursorEnabled: boolean;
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
  animationsEnabled: true,
  customCursorEnabled: true,
  tabClickSoundEnabled: true,
};

export const APPEARANCE_STORAGE_KEY = 'rodaleve_appearance_prefs_v1';
export const APPEARANCE_CHANGE_EVENT = 'rodaleve-appearance-change';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeAccentColor(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return HEX_COLOR_RE.test(str) ? str : DEFAULT_APPEARANCE_PREFERENCES.accentColor;
}

export function normalizeAppearancePreferences(
  raw: Partial<AppearancePreferences> | null | undefined
): AppearancePreferences {
  const gestorTheme: GestorThemeMode = raw?.gestorTheme === 'dark' ? 'dark' : 'light';
  const fontSize: AppearanceFontSize =
    raw?.fontSize === 'compact' || raw?.fontSize === 'large' ? raw.fontSize : 'normal';
  return {
    gestorTheme,
    accentColor: sanitizeAccentColor(raw?.accentColor),
    fontSize,
    animationsEnabled:
      typeof raw?.animationsEnabled === 'boolean'
        ? raw.animationsEnabled
        : DEFAULT_APPEARANCE_PREFERENCES.animationsEnabled,
    customCursorEnabled:
      typeof raw?.customCursorEnabled === 'boolean'
        ? raw.customCursorEnabled
        : DEFAULT_APPEARANCE_PREFERENCES.customCursorEnabled,
    tabClickSoundEnabled:
      typeof raw?.tabClickSoundEnabled === 'boolean'
        ? raw.tabClickSoundEnabled
        : DEFAULT_APPEARANCE_PREFERENCES.tabClickSoundEnabled,
  };
}

export function loadAppearancePreferences(): AppearancePreferences {
  if (typeof window === 'undefined') return DEFAULT_APPEARANCE_PREFERENCES;
  try {
    const raw = window.localStorage?.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AppearancePreferences> | null;
    return normalizeAppearancePreferences(parsed);
  } catch {
    return DEFAULT_APPEARANCE_PREFERENCES;
  }
}

export function saveAppearancePreferences(next: Partial<AppearancePreferences>): AppearancePreferences {
  const merged = normalizeAppearancePreferences({
    ...loadAppearancePreferences(),
    ...next,
  });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage restrictions
    }
    try {
      window.dispatchEvent(new CustomEvent(APPEARANCE_CHANGE_EVENT, { detail: merged }));
    } catch {
      // Ignore event errors in non-DOM tests
    }
  }
  return merged;
}

export function resetAppearancePreferences(): AppearancePreferences {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.removeItem(APPEARANCE_STORAGE_KEY);
    } catch {
      // Ignore
    }
    try {
      window.dispatchEvent(
        new CustomEvent(APPEARANCE_CHANGE_EVENT, { detail: DEFAULT_APPEARANCE_PREFERENCES })
      );
    } catch {
      // Ignore
    }
  }
  return DEFAULT_APPEARANCE_PREFERENCES;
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

export function applyAppearancePreferences(
  prefs: AppearancePreferences,
  options?: { isDarkActive?: boolean }
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = Boolean(options?.isDarkActive ?? root.classList.contains('dark'));
  const tokens = resolveAccentTokens(prefs.accentColor, isDark);

  root.style.setProperty('--brand', tokens.brand);
  root.style.setProperty('--brand-hover', tokens.hover);
  root.style.setProperty('--brand-soft', tokens.soft);
  root.style.setProperty('--brand-text', tokens.text);

  root.setAttribute('data-font-size', prefs.fontSize);
  root.setAttribute('data-animations', prefs.animationsEnabled ? 'on' : 'off');
  root.setAttribute('data-cursor', prefs.customCursorEnabled ? 'on' : 'off');
}
