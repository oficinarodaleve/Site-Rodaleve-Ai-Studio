import React, { useEffect, useRef, useState } from 'react';

interface PigmeuCursorProps {
  enabled: boolean;
  animationsEnabled?: boolean;
}

const CLICKABLE_SELECTOR =
  'a, button, [role="button"], [role="option"], [role="tab"], summary, label, [data-cursor="pointer"]';

const TEXT_INPUT_SELECTOR =
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]), textarea, select, [contenteditable="true"], [contenteditable=""]';

/**
 * Custom desktop cursor ("Cursor Pigmeu"):
 * - Fine-pointer desktop only (never mounted on mobile/touch).
 * - Respects prefers-reduced-motion and Gestor Aparência toggle.
 * - Restores native cursor over text inputs, textareas, selects, and contenteditable.
 * - pointer-events: none so clicks and keyboard focus remain 100% untouched.
 */
export function PigmeuCursor({ enabled, animationsEnabled = true }: PigmeuCursorProps) {
  const [eligible, setEligible] = useState(false);
  const arrowRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled) {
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
  }, [enabled]);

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

    const applyStyles = () => {
      const arrow = arrowRef.current;
      const ring = ringRef.current;
      const shouldShow = visible && !overText;

      if (arrow) {
        const scale = pressed ? 0.8 : hovering ? 1.04 : 1;
        arrow.style.opacity = shouldShow ? '1' : '0';
        arrow.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) scale(${scale})`;
      }
      if (ring) {
        const ringScale = pressed ? 0.78 : hovering ? 1 : 0.45;
        ring.style.opacity = shouldShow && hovering ? '0.92' : '0';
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
  }, [eligible, animationsEnabled]);

  if (!eligible) return null;

  return (
    <div
      aria-hidden="true"
      data-html2canvas-ignore="true"
      className="pointer-events-none fixed inset-0 z-[99999] overflow-hidden"
    >
      {/* Anel vermelho sutil exibido no hover em elementos clicáveis */}
      <div
        ref={ringRef}
        className="pointer-events-none fixed left-0 top-0 h-9 w-9 rounded-full border-2 opacity-0"
        style={{
          borderColor: 'var(--brand, #C8102E)',
          backgroundColor: 'rgba(200, 16, 46, 0.08)',
          transition: animationsEnabled
            ? 'opacity 140ms ease, transform 120ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'none',
          willChange: 'transform, opacity',
        }}
      />

      {/* Seta Pigmeu: preta, borda branca nítida e detalhe vermelho Honda */}
      <div
        ref={arrowRef}
        className="pointer-events-none fixed left-0 top-0 opacity-0"
        style={{
          transformOrigin: '2px 2px',
          transition: animationsEnabled
            ? 'opacity 110ms ease, transform 90ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'none',
          filter: 'drop-shadow(0 2px 5px rgba(15, 23, 42, 0.28))',
          willChange: 'transform, opacity',
        }}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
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
      </div>
    </div>
  );
}
