import {
  type AppearanceClickSoundStyle,
  loadAppearancePreferences,
  loadVisitorAppearancePreferences,
} from './appearancePreferences';

type AudioContextCtor = typeof AudioContext;

let sharedAudioContext: AudioContext | null = null;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getAudioContext(): AudioContext | null {
  const Ctor = resolveAudioContextCtor();
  if (!Ctor) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new Ctor();
  }
  return sharedAudioContext;
}

/** Volume baixo padrão (0–1) para clique das abas sem incomodar. */
export const TAB_CLICK_SOUND_VOLUME = 0.045;

export interface PlayTabClickOptions {
  /** Estilo explícito (ex.: prévia ao clicar em "Testar som"). */
  style?: AppearanceClickSoundStyle;
  /** Escopo de leitura da preferência ('gestor' | 'visitor' | 'auto'). */
  scope?: 'auto' | 'gestor' | 'visitor';
  /** Ignora a verificação de desativado ao testar explicitamente. */
  force?: boolean;
  /** Sobrescreve o volume padrão (clamp 0–0.2 para manter sempre baixo). */
  volume?: number;
}

function resolveSavedClickSoundStyle(
  scope: 'auto' | 'gestor' | 'visitor' = 'auto'
): AppearanceClickSoundStyle {
  const resolvedScope =
    scope === 'auto'
      ? typeof window !== 'undefined' && !window.location.pathname.startsWith('/gestor')
        ? 'visitor'
        : 'gestor'
      : scope;
  if (resolvedScope === 'visitor') {
    return loadVisitorAppearancePreferences().tabClickSoundStyle;
  }
  const prefs = loadAppearancePreferences();
  return !prefs.tabClickSoundEnabled || prefs.tabClickSoundStyle === 'off'
    ? 'off'
    : prefs.tabClickSoundStyle;
}

function playSoftClick(ctx: AudioContext, now: number, peakGain: number): void {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2600, now);
  filter.Q.setValueAtTime(1.1, now);
  filter.connect(ctx.destination);

  const bodyOsc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  bodyOsc.type = 'triangle';
  bodyOsc.frequency.setValueAtTime(1120, now);
  bodyOsc.frequency.exponentialRampToValueAtTime(380, now + 0.028);

  bodyGain.gain.setValueAtTime(0.0001, now);
  bodyGain.gain.linearRampToValueAtTime(peakGain, now + 0.0025);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

  bodyOsc.connect(bodyGain);
  bodyGain.connect(filter);
  bodyOsc.start(now);
  bodyOsc.stop(now + 0.042);

  const tickOsc = ctx.createOscillator();
  const tickGain = ctx.createGain();
  tickOsc.type = 'sine';
  tickOsc.frequency.setValueAtTime(2350, now);
  tickOsc.frequency.exponentialRampToValueAtTime(1320, now + 0.016);

  tickGain.gain.setValueAtTime(0.0001, now);
  tickGain.gain.linearRampToValueAtTime(peakGain * 0.32, now + 0.0015);
  tickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

  tickOsc.connect(tickGain);
  tickGain.connect(filter);
  tickOsc.start(now);
  tickOsc.stop(now + 0.024);
}

function playGlassClick(ctx: AudioContext, now: number, peakGain: number): void {
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1950, now);
  filter.Q.setValueAtTime(2.4, now);
  filter.connect(ctx.destination);

  const mainOsc = ctx.createOscillator();
  const mainGain = ctx.createGain();
  mainOsc.type = 'sine';
  mainOsc.frequency.setValueAtTime(1780, now);
  mainOsc.frequency.exponentialRampToValueAtTime(1420, now + 0.044);

  mainGain.gain.setValueAtTime(0.0001, now);
  mainGain.gain.linearRampToValueAtTime(peakGain * 0.95, now + 0.002);
  mainGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);

  mainOsc.connect(mainGain);
  mainGain.connect(filter);
  mainOsc.start(now);
  mainOsc.stop(now + 0.056);

  const shimmerOsc = ctx.createOscillator();
  const shimmerGain = ctx.createGain();
  shimmerOsc.type = 'sine';
  shimmerOsc.frequency.setValueAtTime(3280, now);
  shimmerOsc.frequency.exponentialRampToValueAtTime(2640, now + 0.028);

  shimmerGain.gain.setValueAtTime(0.0001, now);
  shimmerGain.gain.linearRampToValueAtTime(peakGain * 0.28, now + 0.0012);
  shimmerGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

  shimmerOsc.connect(shimmerGain);
  shimmerGain.connect(filter);
  shimmerOsc.start(now);
  shimmerOsc.stop(now + 0.036);
}

function playMechanicalClick(ctx: AudioContext, now: number, peakGain: number): void {
  // Crisp tactile switch snap: ultra-short high-slope pulse + low keycap thud
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1450, now);
  filter.Q.setValueAtTime(1.5, now);
  filter.connect(ctx.destination);

  const snapOsc = ctx.createOscillator();
  const snapGain = ctx.createGain();
  snapOsc.type = 'square';
  snapOsc.frequency.setValueAtTime(2100, now);
  snapOsc.frequency.exponentialRampToValueAtTime(340, now + 0.011);

  snapGain.gain.setValueAtTime(0.0001, now);
  snapGain.gain.linearRampToValueAtTime(peakGain * 0.65, now + 0.001);
  snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);

  snapOsc.connect(snapGain);
  snapGain.connect(filter);
  snapOsc.start(now);
  snapOsc.stop(now + 0.016);

  const thudOsc = ctx.createOscillator();
  const thudGain = ctx.createGain();
  thudOsc.type = 'triangle';
  thudOsc.frequency.setValueAtTime(420, now + 0.003);
  thudOsc.frequency.exponentialRampToValueAtTime(175, now + 0.022);

  thudGain.gain.setValueAtTime(0.0001, now + 0.003);
  thudGain.gain.linearRampToValueAtTime(peakGain * 0.85, now + 0.005);
  thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);

  thudOsc.connect(thudGain);
  thudGain.connect(ctx.destination);
  thudOsc.start(now + 0.003);
  thudOsc.stop(now + 0.028);
}

function playPopClick(ctx: AudioContext, now: number, peakGain: number): void {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2200, now);
  filter.Q.setValueAtTime(1.2, now);
  filter.connect(ctx.destination);

  const popOsc = ctx.createOscillator();
  const popGain = ctx.createGain();
  popOsc.type = 'sine';
  popOsc.frequency.setValueAtTime(340, now);
  popOsc.frequency.exponentialRampToValueAtTime(790, now + 0.024);

  popGain.gain.setValueAtTime(0.0001, now);
  popGain.gain.linearRampToValueAtTime(peakGain * 1.15, now + 0.004);
  popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

  popOsc.connect(popGain);
  popGain.connect(filter);
  popOsc.start(now);
  popOsc.stop(now + 0.036);
}

/**
 * Gera um clique curto e suave via WebAudio (sem arquivo externo).
 * Suporta os modos: soft (Suave), glass (Glass), mechanical (Mecânico), pop (Pop) e off (Desativado).
 * Não depende de animações/reduced-motion: respeita apenas o modo escolhido.
 * Deve ser chamado apenas a partir de interação do usuário (clique ou teclado).
 */
export function playTabClickSound(options?: PlayTabClickOptions): boolean {
  const chosenStyle: AppearanceClickSoundStyle =
    options?.style ?? resolveSavedClickSoundStyle(options?.scope);

  if (chosenStyle === 'off') {
    if (!options?.force) return false;
    return false;
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const rawVol = typeof options?.volume === 'number' ? options.volume : TAB_CLICK_SOUND_VOLUME;
    const peakGain = Math.max(0, Math.min(0.2, rawVol));
    if (peakGain <= 0) return false;

    switch (chosenStyle) {
      case 'glass':
        playGlassClick(ctx, now, peakGain);
        break;
      case 'mechanical':
        playMechanicalClick(ctx, now, peakGain);
        break;
      case 'pop':
        playPopClick(ctx, now, peakGain);
        break;
      case 'soft':
      default:
        playSoftClick(ctx, now, peakGain);
        break;
    }

    return true;
  } catch {
    return false;
  }
}
