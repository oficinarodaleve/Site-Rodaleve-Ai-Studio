import { loadAppearancePreferences } from './appearancePreferences';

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

/** Volume baixo padrão (0–1) para clique de aba suave tipo glass dashboard. */
export const TAB_CLICK_SOUND_VOLUME = 0.045;

export interface PlayTabClickOptions {
  /** Ignora a leitura da preferência salva (ex.: prévia ao ativar o toggle). */
  force?: boolean;
  /** Sobrescreve o volume padrão (clamp 0–0.2 para evitar som alto). */
  volume?: number;
}

/**
 * Gera um clique curto e suave via WebAudio (sem arquivo externo).
 * Não depende de animações/reduced-motion: respeita apenas o toggle `tabClickSoundEnabled`.
 * Deve ser chamado apenas a partir de interação do usuário (clique ou teclado).
 */
export function playTabClickSound(options?: PlayTabClickOptions): boolean {
  if (!options?.force && !loadAppearancePreferences().tabClickSoundEnabled) {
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

    // Filtro suave para dar textura "glass" sem agudos estridentes
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.Q.setValueAtTime(1.1, now);
    filter.connect(ctx.destination);

    // Corpo principal: toque macio com queda rápida de frequência (~30ms)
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

    // Transiente cristalino bem sutil (~18ms)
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

    return true;
  } catch {
    return false;
  }
}
