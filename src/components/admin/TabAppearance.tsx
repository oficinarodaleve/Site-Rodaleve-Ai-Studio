import React, { useEffect, useState } from 'react';
import {
  Check,
  Layers,
  Moon,
  MousePointer2,
  Paintbrush,
  RotateCcw,
  Rows3,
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
  type AppearanceTableDensity,
  loadAppearancePreferences,
  resetAppearancePreferences,
  resolveAccentTokens,
  saveAppearancePreferences,
} from '../../utils/appearancePreferences';
import { playTabClickSound } from '../../utils/tabClickSound';

interface TabAppearanceProps {
  userKey?: string;
  userLabel?: string;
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

const TABLE_DENSITY_OPTIONS: ReadonlyArray<{
  id: AppearanceTableDensity;
  label: string;
  desc: string;
}> = [
  { id: 'comfortable', label: 'Confortável (padrão)', desc: 'Mais espaço para leitura' },
  { id: 'compact', label: 'Compacta', desc: 'Mais linhas visíveis na tabela' },
];

export function TabAppearance({ userKey, userLabel, onToast }: TabAppearanceProps) {
  const [prefs, setPrefs] = useState<AppearancePreferences>(() =>
    loadAppearancePreferences(userKey)
  );
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => {
    setPrefs(loadAppearancePreferences(userKey));
    const sync = () => setPrefs(loadAppearancePreferences(userKey));
    window.addEventListener(APPEARANCE_CHANGE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_CHANGE_EVENT, sync);
  }, [userKey]);

  const updatePref = (patch: Partial<AppearancePreferences>, feedbackMsg?: string) => {
    const saved = saveAppearancePreferences(patch, userKey);
    setPrefs(saved);
    if (feedbackMsg) {
      onToast?.('success', feedbackMsg);
    }
  };

  const handleConfirmReset = () => {
    const restored = resetAppearancePreferences(userKey);
    setPrefs(restored);
    setConfirmResetOpen(false);
    const targetName = userLabel ? ` de ${userLabel}` : '';
    onToast?.('success', `Aparência${targetName} restaurada para o padrão claro Vermelho Honda.`);
  };

  // Tokens derivados para a prévia ao vivo em tempo real
  const previewIsDark = prefs.gestorTheme === 'dark';
  const previewAccent = resolveAccentTokens(prefs.accentColor, previewIsDark);
  const previewFontScale =
    prefs.fontSize === 'compact'
      ? 'text-[10px]'
      : prefs.fontSize === 'large'
        ? 'text-[12.5px]'
        : 'text-[11px]';
  const previewCellPad = prefs.tableDensity === 'compact' ? 'px-2.5 py-1' : 'px-2.5 py-2';
  const previewGlass = prefs.glassEnabled;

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
                Preferências salvas por usuário{userLabel ? ` (${userLabel})` : ''} neste navegador e aplicadas ao recarregar.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConfirmResetOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar padrão
          </button>
        </div>

        {/* Confirmação simples inline (sem window.confirm) para restaurar só o usuário logado */}
        {confirmResetOpen && (
          <div
            role="alertdialog"
            aria-label="Confirmar restauração de aparência"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/35 bg-brand-soft/60 px-4 py-3 text-xs"
          >
            <p className="font-medium text-ink">
              Restaurar apenas as preferências de aparência
              {userLabel ? ` de ${userLabel}` : ' deste usuário'} para o padrão claro Vermelho Honda?
              Outros usuários não serão afetados.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="cursor-pointer rounded-lg border border-border bg-card px-3 py-1.5 font-semibold text-ink hover:border-brand/50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 font-bold text-on-brand hover:bg-brand-hover"
              >
                Confirmar restauração
              </button>
            </div>
          </div>
        )}

        {/* 1. Prévia ao vivo (mini menu lateral glass, card, tabela e botão) */}
        <div className="mt-6 border-t border-border/80 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Prévia ao vivo
            </h3>
            <span className="text-[11px] font-medium text-ink-muted">
              {previewIsDark ? 'Modo Escuro' : 'Modo Claro'} ·{' '}
              {previewGlass ? 'Glass ligado' : 'Sólido'} ·{' '}
              {prefs.tableDensity === 'compact' ? 'Tabela compacta' : 'Tabela confortável'}
            </span>
          </div>

          <div
            aria-label="Prévia visual das configurações de aparência"
            className={`mt-3 overflow-hidden rounded-2xl border p-3.5 transition-colors ${previewFontScale}`}
            style={{
              backgroundColor: previewIsDark ? '#0B0D13' : '#F4F3EF',
              backgroundImage: previewIsDark
                ? `radial-gradient(55% 65% at 12% 10%, ${previewAccent.brand}2B 0%, transparent 70%), radial-gradient(45% 60% at 90% 90%, ${previewAccent.brand}1C 0%, transparent 70%)`
                : `radial-gradient(55% 65% at 12% 10%, ${previewAccent.brand}14 0%, transparent 70%)`,
              borderColor: previewIsDark ? 'rgba(255,255,255,0.14)' : '#E2E8F0',
              color: previewIsDark ? '#F1F5F9' : '#0F172A',
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[152px_1fr]">
              {/* Mini Menu Lateral */}
              <div
                className="flex flex-col gap-1.5 rounded-2xl border p-2.5"
                style={{
                  background: previewGlass
                    ? previewIsDark
                      ? 'linear-gradient(155deg, rgba(34,38,49,0.78), rgba(18,21,28,0.62))'
                      : 'linear-gradient(155deg, rgba(255,255,255,0.85), rgba(255,255,255,0.6))'
                    : previewIsDark
                      ? '#141821'
                      : '#FFFFFF',
                  backdropFilter: previewGlass ? 'blur(16px)' : 'none',
                  borderColor: previewIsDark
                    ? previewGlass
                      ? 'rgba(255,255,255,0.16)'
                      : '#2B3240'
                    : '#E2E8F0',
                  boxShadow: previewGlass
                    ? previewIsDark
                      ? 'inset 0 1px 0 rgba(255,255,255,0.18), 0 8px 20px -8px rgba(0,0,0,0.55)'
                      : 'inset 0 1px 0 rgba(255,255,255,0.95), 0 8px 20px -10px rgba(15,23,42,0.14)'
                    : 'none',
                }}
              >
                <div
                  className="mb-0.5 px-2 text-[9px] font-bold uppercase tracking-wider"
                  style={{ color: previewIsDark ? '#94A3B8' : '#64748B' }}
                >
                  Menu
                </div>
                <div
                  className="flex items-center justify-between rounded-full border px-2.5 py-1.5 font-bold"
                  style={{
                    background: previewGlass
                      ? previewIsDark
                        ? `linear-gradient(135deg, ${previewAccent.brand}42, rgba(18,20,26,0.66))`
                        : `linear-gradient(135deg, ${previewAccent.brand}20, rgba(255,255,255,0.85))`
                      : previewIsDark
                        ? `${previewAccent.brand}42`
                        : `${previewAccent.brand}18`,
                    borderColor: previewIsDark
                      ? `${previewAccent.text}7A`
                      : `${previewAccent.brand}5A`,
                    boxShadow: previewGlass
                      ? `0 4px 12px -4px ${previewAccent.brand}80`
                      : 'none',
                    color: previewIsDark ? '#FFFFFF' : '#0F172A',
                  }}
                >
                  <span className="truncate">Revisões</span>
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor: previewIsDark ? previewAccent.text : previewAccent.brand,
                      boxShadow: `0 0 8px ${previewAccent.brand}`,
                    }}
                  />
                </div>
                <div
                  className="rounded-full px-2.5 py-1 font-medium"
                  style={{ color: previewIsDark ? '#CBD5E1' : '#475569' }}
                >
                  Modelos
                </div>
                <div
                  className="rounded-full px-2.5 py-1 font-medium"
                  style={{ color: previewIsDark ? '#CBD5E1' : '#475569' }}
                >
                  Aparência
                </div>
              </div>

              {/* Mini Card + Tabela + Botão */}
              <div
                className="flex flex-col gap-2.5 rounded-2xl border p-3"
                style={{
                  backgroundColor: previewGlass
                    ? previewIsDark
                      ? 'rgba(20,24,33,0.82)'
                      : 'rgba(255,255,255,0.78)'
                    : previewIsDark
                      ? '#141821'
                      : '#FFFFFF',
                  backdropFilter: previewGlass ? 'blur(14px)' : 'none',
                  borderColor: previewIsDark
                    ? previewGlass
                      ? 'rgba(255,255,255,0.12)'
                      : '#2B3240'
                    : '#E2E8F0',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div
                      className="font-bold leading-tight"
                      style={{ color: previewIsDark ? '#F8FAFC' : '#0F172A' }}
                    >
                      Resumo do painel
                    </div>
                    <div
                      className="text-[10px]"
                      style={{ color: previewIsDark ? '#94A3B8' : '#64748B' }}
                    >
                      Visual aplicado em cards, inputs e tabelas
                    </div>
                  </div>
                  <span
                    className="inline-flex items-center rounded-full px-3 py-1 text-[10px] font-bold text-white shadow-xs"
                    style={{ backgroundColor: previewAccent.brand }}
                  >
                    Salvar ajuste
                  </span>
                </div>

                <div
                  className="overflow-hidden rounded-xl border"
                  style={{
                    borderColor: previewIsDark ? 'rgba(255,255,255,0.1)' : '#E2E8F0',
                  }}
                >
                  <div
                    className="grid grid-cols-3 border-b text-[9px] font-bold uppercase tracking-wider"
                    style={{
                      background: previewIsDark
                        ? 'linear-gradient(180deg,#1D222E,#141821)'
                        : 'linear-gradient(180deg,#FFFFFF,#F1F5F9)',
                      borderBottom: `2px solid ${previewAccent.brand}`,
                      color: previewIsDark ? '#F1F5F9' : '#0F172A',
                    }}
                  >
                    <div className={previewCellPad}>Modelo</div>
                    <div className={previewCellPad}>Revisão</div>
                    <div className={`${previewCellPad} text-right`}>Status</div>
                  </div>
                  {[
                    ['CG 160 Titan', '1ª revisão', 'Ativo'],
                    ['CB 300F Twister', '2ª revisão', 'Revisado'],
                  ].map(([model, rev, status], idx) => (
                    <div
                      key={model}
                      className="grid grid-cols-3 items-center"
                      style={{
                        borderTop:
                          idx > 0
                            ? `1px solid ${previewIsDark ? 'rgba(255,255,255,0.07)' : '#F1F5F9'}`
                            : 'none',
                        color: previewIsDark ? '#E2E8F0' : '#334155',
                      }}
                    >
                      <div className={`${previewCellPad} font-semibold truncate`}>{model}</div>
                      <div className={`${previewCellPad} truncate`}>{rev}</div>
                      <div className={`${previewCellPad} text-right font-bold`} style={{ color: previewAccent.text }}>
                        {status}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Tema do Gestor */}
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

        {/* 3. Cor de destaque */}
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

        {/* 4. Tamanho de fonte + Densidade das tabelas */}
        <div className="mt-6 grid grid-cols-1 gap-5 border-t border-border/80 pt-5 lg:grid-cols-2">
          <div>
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
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-3 text-left transition-colors ${
                      active
                        ? 'border-brand bg-brand-soft/60 ring-1 ring-brand/30'
                        : 'border-border bg-card hover:border-brand/50'
                    }`}
                  >
                    <div>
                      <div className={`font-bold text-ink ${opt.sampleClass}`}>{opt.label}</div>
                      <div className="text-[11px] text-ink-muted">{opt.desc}</div>
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0 text-brand-text" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <Rows3 className="h-4 w-4 text-brand-text" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Densidade das tabelas
              </h3>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {TABLE_DENSITY_OPTIONS.map((opt) => {
                const active = prefs.tableDensity === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      updatePref(
                        { tableDensity: opt.id },
                        `Densidade das tabelas: ${opt.id === 'compact' ? 'Compacta' : 'Confortável'}.`
                      )
                    }
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                      active
                        ? 'border-brand bg-brand-soft/60 ring-1 ring-brand/30'
                        : 'border-border bg-card hover:border-brand/50'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-bold text-ink">{opt.label}</div>
                      <div className="text-[11px] text-ink-muted">{opt.desc}</div>
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0 text-brand-text" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 5. Glass, Animações, Cursor Pigmeu e Som de clique */}
        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-border/80 pt-5 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start gap-3">
              <Layers className="mt-0.5 h-5 w-5 shrink-0 text-brand-text" />
              <div>
                <div className="text-sm font-bold text-ink">Efeito Glass</div>
                <p className="text-xs text-ink-muted">
                  Ligado mantém o menu e as abas translúcidos com blur; desligado usa superfícies sólidas legíveis.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.glassEnabled}
              aria-label="Alternar efeito glass"
              onClick={() => {
                const next = !prefs.glassEnabled;
                updatePref(
                  { glassEnabled: next },
                  next ? 'Efeito Glass ativado.' : 'Modo sólido ativado (Glass desligado).'
                );
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors ${
                prefs.glassEnabled ? 'bg-brand' : 'bg-ink/25'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  prefs.glassEnabled ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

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
