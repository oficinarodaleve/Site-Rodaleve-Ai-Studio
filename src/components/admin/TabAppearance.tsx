import React, { useEffect, useState } from 'react';
import {
  Check,
  Moon,
  MousePointer2,
  Paintbrush,
  RotateCcw,
  Sparkles,
  Sun,
  Type,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  APPEARANCE_CHANGE_EVENT,
  type AppearanceFontSize,
  type AppearancePreferences,
  loadAppearancePreferences,
  resetAppearancePreferences,
  saveAppearancePreferences,
} from '../../utils/appearancePreferences';
import { playTabClickSound } from '../../utils/tabClickSound';

interface TabAppearanceProps {
  onToast?: (type: 'success' | 'error', msg: string) => void;
}

const FONT_SIZE_OPTIONS: ReadonlyArray<{
  id: AppearanceFontSize;
  label: string;
  desc: string;
  sampleClass: string;
}> = [
  { id: 'compact', label: 'Compacto', desc: 'Mais informação por tela', sampleClass: 'text-xs' },
  { id: 'normal', label: 'Padrão', desc: 'Equilíbrio recomendado', sampleClass: 'text-sm' },
  { id: 'large', label: 'Grande', desc: 'Leitura mais confortável', sampleClass: 'text-base' },
];

export function TabAppearance({ onToast }: TabAppearanceProps) {
  const [prefs, setPrefs] = useState<AppearancePreferences>(() => loadAppearancePreferences());

  useEffect(() => {
    const sync = () => setPrefs(loadAppearancePreferences());
    window.addEventListener(APPEARANCE_CHANGE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_CHANGE_EVENT, sync);
  }, []);

  const updatePref = (patch: Partial<AppearancePreferences>, feedbackMsg?: string) => {
    const saved = saveAppearancePreferences(patch);
    setPrefs(saved);
    if (feedbackMsg) {
      onToast?.('success', feedbackMsg);
    }
  };

  const handleReset = () => {
    const restored = resetAppearancePreferences();
    setPrefs(restored);
    onToast?.('success', 'Aparência restaurada para o padrão claro Vermelho Honda.');
  };

  return (
    <section className="space-y-5">
      <div className="glass-card rounded-2xl border p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <Paintbrush className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-ink">
                Aparência do Painel &amp; Site
              </h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                As preferências são salvas automaticamente neste navegador e aplicadas ao recarregar.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar padrão
          </button>
        </div>

        {/* 1. Tema do Gestor */}
        <div className="mt-6 border-t border-border/80 pt-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            Tema do Gestor
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => updatePref({ gestorTheme: 'light' }, 'Tema claro ativado no Gestor.')}
              className={`flex cursor-pointer items-center justify-between rounded-xl border p-4 text-left transition-colors ${
                prefs.gestorTheme === 'light'
                  ? 'border-brand bg-brand-soft/60 text-ink ring-1 ring-brand/30'
                  : 'border-border bg-card text-ink hover:border-brand/50'
              }`}
            >
              <div className="flex items-center gap-3">
                <Sun className="h-5 w-5 text-brand-text" />
                <div>
                  <div className="text-sm font-bold">Claro (padrão)</div>
                  <div className="text-xs text-ink-muted">Visual leve com alto contraste</div>
                </div>
              </div>
              {prefs.gestorTheme === 'light' && (
                <Check className="h-4 w-4 shrink-0 text-brand-text" />
              )}
            </button>

            <button
              type="button"
              onClick={() => updatePref({ gestorTheme: 'dark' }, 'Tema escuro ativado no Gestor.')}
              className={`flex cursor-pointer items-center justify-between rounded-xl border p-4 text-left transition-colors ${
                prefs.gestorTheme === 'dark'
                  ? 'border-brand bg-brand-soft/60 text-ink ring-1 ring-brand/30'
                  : 'border-border bg-card text-ink hover:border-brand/50'
              }`}
            >
              <div className="flex items-center gap-3">
                <Moon className="h-5 w-5 text-brand-text" />
                <div>
                  <div className="text-sm font-bold">Escuro</div>
                  <div className="text-xs text-ink-muted">Confortável para ambientes com pouca luz</div>
                </div>
              </div>
              {prefs.gestorTheme === 'dark' && (
                <Check className="h-4 w-4 shrink-0 text-brand-text" />
              )}
            </button>
          </div>
        </div>

        {/* 2. Cor de destaque */}
        <div className="mt-6 border-t border-border/80 pt-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            Cor de destaque
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {ACCENT_PRESETS.map((preset) => {
              const active = prefs.accentColor.toUpperCase() === preset.hex.toUpperCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    updatePref({ accentColor: preset.hex }, `Cor de destaque: ${preset.label}.`)
                  }
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-brand bg-brand-soft/60 ring-1 ring-brand/30'
                      : 'border-border bg-card hover:border-brand/50'
                  }`}
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/70 shadow-xs"
                    style={{ backgroundColor: preset.hex }}
                  >
                    {active && <Check className="h-3 w-3 text-white" />}
                  </span>
                  <span className="truncate text-xs font-semibold text-ink">{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Tamanho de fonte */}
        <div className="mt-6 border-t border-border/80 pt-5">
          <div className="flex items-center gap-2">
            <Type className="h-4 w-4 text-brand-text" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Tamanho de fonte
            </h3>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {FONT_SIZE_OPTIONS.map((opt) => {
              const active = prefs.fontSize === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    updatePref({ fontSize: opt.id }, `Tamanho de fonte: ${opt.label}.`)
                  }
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                    active
                      ? 'border-brand bg-brand-soft/60 ring-1 ring-brand/30'
                      : 'border-border bg-card hover:border-brand/50'
                  }`}
                >
                  <div>
                    <div className={`font-bold text-ink ${opt.sampleClass}`}>{opt.label}</div>
                    <div className="text-xs text-ink-muted">{opt.desc}</div>
                  </div>
                  {active && <Check className="h-4 w-4 shrink-0 text-brand-text" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Animações, 5. Cursor Pigmeu e 6. Som de clique */}
        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-border/80 pt-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-brand-text" />
              <div>
                <div className="text-sm font-bold text-ink">Animações</div>
                <p className="text-xs text-ink-muted">
                  Bordas animadas, transições suaves e movimento do anel do cursor.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.animationsEnabled}
              aria-label="Alternar animações"
              onClick={() =>
                updatePref(
                  { animationsEnabled: !prefs.animationsEnabled },
                  !prefs.animationsEnabled ? 'Animações ativadas.' : 'Animações desativadas.'
                )
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors ${
                prefs.animationsEnabled ? 'bg-brand' : 'bg-ink/25'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  prefs.animationsEnabled ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start gap-3">
              <MousePointer2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-text" />
              <div>
                <div className="text-sm font-bold text-ink">Cursor Pigmeu (desktop)</div>
                <p className="text-xs text-ink-muted">
                  Seta preta com borda branca e anel vermelho ao passar em botões. Ao desligar, volta ao cursor normal no site e no Gestor.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.customCursorEnabled}
              aria-label="Alternar cursor personalizado"
              onClick={() =>
                updatePref(
                  { customCursorEnabled: !prefs.customCursorEnabled },
                  !prefs.customCursorEnabled
                    ? 'Cursor Pigmeu ativado (desktop).'
                    : 'Cursor normal restaurado.'
                )
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors ${
                prefs.customCursorEnabled ? 'bg-brand' : 'bg-ink/25'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  prefs.customCursorEnabled ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start gap-3">
              {prefs.tabClickSoundEnabled ? (
                <Volume2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-text" />
              ) : (
                <VolumeX className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" />
              )}
              <div>
                <div className="text-sm font-bold text-ink">Som de clique</div>
                <p className="text-xs text-ink-muted">
                  Clique curto e suave em volume baixo ao trocar de aba no Gestor (independe das animações).
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.tabClickSoundEnabled}
              aria-label="Alternar som de clique nas abas"
              onClick={() => {
                const next = !prefs.tabClickSoundEnabled;
                updatePref(
                  { tabClickSoundEnabled: next },
                  next ? 'Som de clique ativado (volume baixo).' : 'Som de clique desativado.'
                );
                if (next) {
                  playTabClickSound({ force: true });
                }
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors ${
                prefs.tabClickSoundEnabled ? 'bg-brand' : 'bg-ink/25'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  prefs.tabClickSoundEnabled ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
