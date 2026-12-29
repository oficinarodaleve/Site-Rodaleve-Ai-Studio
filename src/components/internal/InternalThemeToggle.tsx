import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import {
  APPEARANCE_CHANGE_EVENT,
  loadAppearancePreferences,
  saveAppearancePreferences,
  type GestorThemeMode,
} from '../../utils/appearancePreferences';

interface InternalThemeToggleProps {
  className?: string;
}

/**
 * Alterna o tema (claro/escuro) das rotas internas (/box, /relatorio, /seguradoras, /gestor)
 * salvando gestorTheme nas preferências existentes sem alterar o tema do site público.
 */
export function InternalThemeToggle({ className = '' }: InternalThemeToggleProps) {
  const [theme, setTheme] = useState<GestorThemeMode>(
    () => loadAppearancePreferences().gestorTheme
  );

  useEffect(() => {
    const sync = () => {
      setTheme(loadAppearancePreferences().gestorTheme);
    };
    window.addEventListener(APPEARANCE_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(APPEARANCE_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const isDark = theme === 'dark';

  const handleToggle = () => {
    const next: GestorThemeMode = isDark ? 'light' : 'dark';
    setTheme(next);
    saveAppearancePreferences({ gestorTheme: next });
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
      aria-pressed={isDark}
      title={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
      className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/40 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-zinc-800 dark:hover:text-white ${className}`}
    >
      {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}

export default InternalThemeToggle;
