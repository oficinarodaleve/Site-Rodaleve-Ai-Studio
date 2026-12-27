import { useEffect, useState } from 'react';
import { withBasePath } from './mediaUrl.ts';

/**
 * Logo oficial da Rodaleve no modo claro (public/1001238866_1_xwkq.png / .webp).
 */
export const LIGHT_BRAND_LOGO_PATH = '/1001238866_1_xwkq.png';
export const LIGHT_BRAND_LOGO_WEBP_PATH = '/1001238866_1_xwkq.webp';

/**
 * Logo oficial da Rodaleve no modo escuro (public/1001238874_3_uqxf.png / .webp).
 */
export const DARK_BRAND_LOGO_PATH = '/1001238874_3_uqxf.png';
export const DARK_BRAND_LOGO_WEBP_PATH = '/1001238874_3_uqxf.webp';

export function resolveBrandLogoSrc(isDark: boolean): string {
  return withBasePath(isDark ? DARK_BRAND_LOGO_PATH : LIGHT_BRAND_LOGO_PATH);
}

export function resolveBrandLogoWebpSrc(isDark: boolean): string {
  return withBasePath(isDark ? DARK_BRAND_LOGO_WEBP_PATH : LIGHT_BRAND_LOGO_WEBP_PATH);
}

export function detectDocumentIsDarkTheme(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  try {
    if (
      document.documentElement.classList.contains('dark') ||
      document.documentElement.dataset.theme === 'dark'
    ) {
      return true;
    }
    if (document.documentElement.dataset.theme === 'light') {
      return false;
    }
    const visitorRaw = window.localStorage?.getItem('rodaleve_visitor_appearance_v1');
    if (visitorRaw) {
      try {
        const parsed = JSON.parse(visitorRaw) as { theme?: string } | null;
        if (parsed?.theme === 'dark') return true;
        if (parsed?.theme === 'light') return false;
      } catch {
        // Ignora JSON inválido
      }
    }
    const gestorRaw = window.localStorage?.getItem('rodaleve_appearance_v1');
    if (gestorRaw) {
      try {
        const parsed = JSON.parse(gestorRaw) as { gestorTheme?: string } | null;
        if (parsed?.gestorTheme === 'dark') return true;
        if (parsed?.gestorTheme === 'light') return false;
      } catch {
        // Ignora JSON inválido
      }
    }
    return (
      window.localStorage?.getItem('rodaleve_theme') === 'dark' ||
      window.localStorage?.getItem('rodaleve-theme') === 'dark' ||
      Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches)
    );
  } catch {
    return false;
  }
}

export function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => detectDocumentIsDarkTheme());

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const sync = () => setIsDark(detectDocumentIsDarkTheme());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', sync);
    window.addEventListener('storage', sync);
    window.addEventListener('rodaleve:appearance-changed', sync);
    window.addEventListener('rodaleve:visitor-appearance-changed', sync);
    return () => {
      observer.disconnect();
      mq?.removeEventListener?.('change', sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('rodaleve:appearance-changed', sync);
      window.removeEventListener('rodaleve:visitor-appearance-changed', sync);
    };
  }, []);

  return isDark;
}

export function useBrandLogo(): { src: string; webpSrc: string; isDark: boolean } {
  const isDark = useIsDarkTheme();
  return {
    src: resolveBrandLogoSrc(isDark),
    webpSrc: resolveBrandLogoWebpSrc(isDark),
    isDark,
  };
}
