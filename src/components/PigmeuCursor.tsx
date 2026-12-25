import React, { useEffect, useRef, useState } from 'react';
import type { AppearanceCursorStyle } from '../utils/appearancePreferences';

interface PigmeuCursorProps {
  enabled: boolean;
  cursorStyle?: AppearanceCursorStyle;
  animationsEnabled?: boolean;
}

const CLICKABLE_SELECTOR =
  'a, button, [role="button"], [role="option"], [role="tab"], summary, label, [data-cursor="pointer"]';

const TEXT_INPUT_SELECTOR =
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]), textarea, select, [contenteditable="true"], [contenteditable=""]';

export function CursorPreviewGraphic({
  style,
  hovering = false,
  pressed = false,
  accentHex,
}: {
  style: AppearanceCursorStyle;
  hovering?: boolean;
  pressed?: boolean;
  accentHex?: string;
}) {
  const brand = accentHex || 'var(--brand, #C8102E)';

  if (style === 'off') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M5 3L17 11L11.2 12.2L9 18L5 3Z"
          fill="#FFFFFF"
          stroke="#0F172A"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (style === 'glass-ring') {
    const ringSize = pressed ? 18 : hovering ? 30 : 24;
    return (
      <div className="relative flex h-9 w-9 items-center justify-center" aria-hidden="true">
        <div
          className="rounded-full border transition-all duration-150"
          style={{
            width: `${ringSize}px`,
            height: `${ringSize}px`,
            background: hovering
              ? 'radial-gradient(circle, rgba(255,255,255,0.28) 0%, rgba(200,16,46,0.16) 100%)'
              : 'rgba(255,255,255,0.18)',
            borderColor: hovering ? brand : 'rgba(255,255,255,0.85)',
            boxShadow: `0 0 0 1px rgba(15,23,42,0.25), 0 4px 12px -2px ${
              hovering ? 'rgba(200,16,46,0.45)' : 'rgba(15,23,42,0.2)'
            }`,
            backdropFilter: 'blur(6px)',
          }}
        />
        <span
          className="absolute h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: brand, boxShadow: '0 0 0 1px rgba(255,255,255,0.9)' }}
        />
      </div>
    );
  }

  if (style === 'red-dot') {
    const haloScale = pressed ? 0.78 : hovering ? 1.25 : 0.9;
    return (
      <div className="relative flex h-9 w-9 items-center justify-center" aria-hidden="true">
        <span
          className="absolute h-6 w-6 rounded-full border transition-transform duration-150"
          style={{
            transform: `scale(${haloScale})`,
            borderColor: brand,
            backgroundColor: hovering ? 'rgba(200,16,46,0.12)' : 'transparent',
            opacity: hovering ? 0.9 : 0.38,
          }}
        />
        <span
          className="h-3 w-3 rounded-full border-2 border-white shadow-sm"
          style={{
            backgroundColor: brand,
            transform: `scale(${pressed ? 0.8 : 1})`,
          }}
        />
      </div>
    );
  }

  if (style === 'classic-rodaleve') {
    return (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        style={{
          transform: `scale(${pressed ? 0.84 : hovering ? 1.06 : 1})`,
          filter: 'drop-shadow(0 2px 4px rgba(15,23,42,0.26))',
        }}
      >
        <path
          d="M4 2.5L18.5 11.2L11.4 12.8L9 19.6L4 2.5Z"
          fill="#FFFFFF"
          stroke="#0F172A"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M4 2.5L11.2 6.9L7.4 8.2L6.2 11.4L4 2.5Z"
          fill={brand}
        />
      </svg>
    );
  }

  // 'pigmeu' (padrão)
  return (
    <div className="relative flex h-9 w-9 items-center justify-center" aria-hidden="true">
      {hovering && (
        <span
          className="absolute h-7 w-7 rounded-full border-2"
          style={{ borderColor: brand, backgroundColor: 'rgba(200,16,46,0.08)' }}
        />
      )}
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        style={{
          transform: `scale(${pressed ? 0.8 : hovering ? 1.04 : 1})`,
          filter: 'drop-shadow(0 2px 4px rgba(15, 23, 42, 0.25))',
        }}
      >
        <path
          d="M3.2 2.4L19.4 10.6L11.7 12.6L9.1 20.1L3.2 2.4Z"
          fill="#0F172A"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M6.4 6.2L12.6 9.8L9.6 10.8L8.4 13.7L6.4 6.2Z"
          fill={brand}
        />
      </svg>
    </div>
  );
}

/**
 * Custom desktop cursor ("Cursor Pigmeu" + estilos configuráveis):
 * - Fine-pointer desktop only (never mounted on mobile/touch).
 * - Respects prefers-reduced-motion and Gestor Aparência choice ('pigmeu', 'glass-ring', 'red-dot', 'classic-rodaleve', 'off').
 * - Restores native cursor over text inputs, textareas, selects, and contenteditable.
 * - pointer-events: none so clicks and keyboard focus remain 100% untouched.
 */
export function PigmeuCursor({
  enabled,
  cursorStyle = 'pigmeu',
  animationsEnabled = true,
}: PigmeuCursorProps) {
  const effectiveEnabled = enabled && cursorStyle !== 'off';
  const [eligible, setEligible] = useState(false);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !effectiveEnabled) {
      setEligible(false);
      return;
    }
    const finePointerMq = window.matchMedia('(pointer: fine) and (hover: hover)');
    const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');

    const evaluate = () => {
      setEligible(finePointerMq.matches && !reducedMotionMq.matches);
    };
    evaluate();

    finePointerMq.addEventListener?.('change', evaluate);
    reducedMotionMq.addEventListener?.('change', evaluate);
    return () => {
      finePointerMq.removeEventListener?.('change', evaluate);
      reducedMotionMq.removeEventListener?.('change', evaluate);
    };
  }, [effectiveEnabled]);

  useEffect(() => {
    const root = document.documentElement;
    if (!eligible) {
      root.classList.remove('pigmeu-cursor-active');
      return;
    }

    root.classList.add('pigmeu-cursor-active');

    let rafId: number | null = null;
    let targetX = -100;
    let targetY = -100;
    let ringX = -100;
    let ringY = -100;
    let visible = false;
    let overText = false;
    let hovering = false;
    let pressed = false;

    const centeredMain = cursorStyle === 'glass-ring' || cursorStyle === 'red-dot';

    const applyStyles = () => {
      const main = mainRef.current;
      const ring = ringRef.current;
      const shouldShow = visible && !overText;

      if (main) {
        const scale = pressed
          ? 0.8
          : hovering
            ? cursorStyle === 'glass-ring'
              ? 1.24
              : 1.04
            : 1;
        main.style.opacity = shouldShow ? '1' : '0';
        main.style.transform = centeredMain
          ? `translate3d(${targetX}px, ${targetY}px, 0) translate(-50%, -50%) scale(${scale})`
          : `translate3d(${targetX}px, ${targetY}px, 0) scale(${scale})`;
      }
      if (ring) {
        const showRing =
          shouldShow &&
          (cursorStyle === 'pigmeu'
            ? hovering
            : cursorStyle === 'red-dot'
              ? true
              : false);
        const ringScale = pressed
          ? 0.78
          : hovering
            ? cursorStyle === 'red-dot'
              ? 1.18
              : 1
            : 0.65;
        ring.style.opacity = showRing ? (hovering ? '0.92' : '0.42') : '0';
        ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) scale(${ringScale})`;
      }
    };

    const tick = () => {
      const lerp = animationsEnabled ? 0.24 : 1;
      ringX += (targetX - ringX) * lerp;
      ringY += (targetY - ringY) * lerp;
      applyStyles();
      if (Math.abs(targetX - ringX) > 0.2 || Math.abs(targetY - ringY) > 0.2) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        ringX = targetX;
        ringY = targetY;
        applyStyles();
        rafId = null;
      }
    };

    const scheduleTick = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!visible) {
        visible = true;
        ringX = targetX;
        ringY = targetY;
      }
      const el = e.target as Element | null;
      overText = Boolean(el?.closest?.(TEXT_INPUT_SELECTOR));
      hovering = !overText && Boolean(el?.closest?.(CLICKABLE_SELECTOR));
      applyStyles();
      scheduleTick();
    };

    const handleDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      pressed = true;
      applyStyles();
    };

    const handleUp = () => {
      pressed = false;
      applyStyles();
    };

    const handleLeave = () => {
      visible = false;
      pressed = false;
      hovering = false;
      applyStyles();
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerdown', handleDown, { passive: true });
    window.addEventListener('pointerup', handleUp, { passive: true });
    document.addEventListener('pointerleave', handleLeave, { passive: true });
    window.addEventListener('blur', handleLeave);

    return () => {
      root.classList.remove('pigmeu-cursor-active');
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerdown', handleDown);
      window.removeEventListener('pointerup', handleUp);
      document.removeEventListener('pointerleave', handleLeave);
      window.removeEventListener('blur', handleLeave);
    };
  }, [eligible, animationsEnabled, cursorStyle]);

  if (!eligible) return null;

  return (
    <div
      aria-hidden="true"
      data-html2canvas-ignore="true"
      className="pointer-events-none fixed inset-0 z-[99999] overflow-hidden"
    >
      {/* Anel de destaque exibido no modo Pigmeu (hover) e Ponto vermelho */}
      {(cursorStyle === 'pigmeu' || cursorStyle === 'red-dot') && (
        <div
          ref={ringRef}
          className={`pointer-events-none fixed left-0 top-0 rounded-full border-2 opacity-0 ${
            cursorStyle === 'red-dot' ? 'h-7 w-7' : 'h-9 w-9'
          }`}
          style={{
            borderColor: 'var(--brand, #C8102E)',
            backgroundColor: 'rgba(200, 16, 46, 0.08)',
            transition: animationsEnabled
              ? 'opacity 140ms ease, transform 120ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'none',
            willChange: 'transform, opacity',
          }}
        />
      )}

      {/* Elemento principal do cursor escolhido */}
      <div
        ref={mainRef}
        className="pointer-events-none fixed left-0 top-0 opacity-0"
        style={{
          transformOrigin:
            cursorStyle === 'glass-ring' || cursorStyle === 'red-dot'
              ? 'center center'
              : '2px 2px',
          transition: animationsEnabled
            ? 'opacity 110ms ease, transform 90ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'none',
          willChange: 'transform, opacity',
        }}
      >
        {cursorStyle === 'glass-ring' && (
          <div
            className="relative flex h-7 w-7 items-center justify-center rounded-full border"
            style={{
              background:
                'radial-gradient(circle, rgba(255,255,255,0.22) 0%, rgba(200,16,46,0.12) 100%)',
              borderColor: 'rgba(255,255,255,0.88)',
              boxShadow:
                '0 0 0 1.5px var(--brand, #C8102E), 0 6px 16px -4px rgba(15, 23, 42, 0.35)',
              backdropFilter: 'blur(6px)',
              WebkitBackdropFilter: 'blur(6px)',
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: 'var(--brand, #C8102E)',
                boxShadow: '0 0 0 1px rgba(255,255,255,0.92)',
              }}
            />
          </div>
        )}

        {cursorStyle === 'red-dot' && (
          <div
            className="h-3.5 w-3.5 rounded-full border-2 border-white shadow-md"
            style={{
              backgroundColor: 'var(--brand, #C8102E)',
              boxShadow: '0 2px 8px rgba(200, 16, 46, 0.45)',
            }}
          />
        )}

        {cursorStyle === 'classic-rodaleve' && (
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{ filter: 'drop-shadow(0 2px 5px rgba(15, 23, 42, 0.32))' }}
          >
            <path
              d="M4 2.5L18.5 11.2L11.4 12.8L9 19.6L4 2.5Z"
              fill="#FFFFFF"
              stroke="#0F172A"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d="M4 2.5L11.2 6.9L7.4 8.2L6.2 11.4L4 2.5Z"
              fill="var(--brand, #C8102E)"
            />
          </svg>
        )}

        {cursorStyle === 'pigmeu' && (
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{ filter: 'drop-shadow(0 2px 5px rgba(15, 23, 42, 0.28))' }}
          >
            <path
              d="M3.2 2.4L19.4 10.6L11.7 12.6L9.1 20.1L3.2 2.4Z"
              fill="#0F172A"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M6.4 6.2L12.6 9.8L9.6 10.8L8.4 13.7L6.4 6.2Z"
              fill="var(--brand, #C8102E)"
            />
          </svg>
        )}
      </div>
    </div>
  );
}
