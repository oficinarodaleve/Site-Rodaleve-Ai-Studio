import React, { useEffect, useRef, useState } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface HeroAnimatedTitleProps {
  text: string;
  className?: string;
}

/**
 * Título do hero com revelação leve por linhas (sem depender de JS para ficar visível)
 * e uma palavra de destaque em serifada itálica na cor da marca.
 */
export function HeroAnimatedTitle({ text, className = '' }: HeroAnimatedTitleProps) {
  const clean = (text || '').trim();
  if (!clean) return null;

  const accentCandidates = ['revisão', 'revisao', 'service', 'revisión', 'revision', 'rodaleve'];
  const words = clean.split(/\s+/);
  let accentIdx = words.findIndex((w) =>
    accentCandidates.includes(
      w
        .toLowerCase()
        .replace(/[.,!?;:()]/g, '')
    )
  );
  if (accentIdx < 0 && words.length > 0) {
    accentIdx = words.length - 1;
  }

  // Divide em 2 linhas equilibradas para revelação suave por linha
  const splitIdx = Math.max(1, Math.ceil(words.length * 0.5));
  const lines = words.length >= 4 ? [words.slice(0, splitIdx), words.slice(splitIdx)] : [words];

  let runningIndex = 0;
  return (
    <h1 className={className}>
      {lines.map((lineWords, lineIdx) => (
        <span key={lineIdx} className="rl-hero-line-mask block">
          <span
            className="rl-hero-line inline-block"
            style={{ animationDelay: `${lineIdx * 95}ms` }}
          >
            {lineWords.map((word, wIdx) => {
              const currentGlobalIdx = runningIndex++;
              const isAccent = currentGlobalIdx === accentIdx;
              const trailingSpace = wIdx < lineWords.length - 1 ? ' ' : '';
              return (
                <React.Fragment key={currentGlobalIdx}>
                  {isAccent ? (
                    <em className="rl-hero-accent italic text-brand-text">{word}</em>
                  ) : (
                    word
                  )}
                  {trailingSpace}
                </React.Fragment>
              );
            })}
          </span>
        </span>
      ))}
    </h1>
  );
}

interface HeroCircularSealProps {
  className?: string;
}

/**
 * Selo circular SVG leve com textPath girando devagar no canto do hero.
 * Desligado automaticamente em prefers-reduced-motion e discreto no mobile.
 */
export function HeroCircularSeal({ className = '' }: HeroCircularSealProps) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      <div className="relative flex h-24 w-24 items-center justify-center rounded-full border border-slate-900/12 bg-white/82 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-[#0F1115]/82 lg:h-28 lg:w-28">
        <svg
          viewBox="0 0 120 120"
          className="rl-seal-spin h-full w-full"
          role="presentation"
        >
          <defs>
            <path
              id="rodaleve-seal-circle"
              d="M 60,60 m -44,0 a 44,44 0 1,1 88,0 a 44,44 0 1,1 -88,0"
            />
          </defs>
          <text
            fill="currentColor"
            className="text-slate-700 dark:text-slate-200"
            fontSize="9.3"
            fontWeight="700"
            letterSpacing="1.65"
          >
            <textPath href="#rodaleve-seal-circle" startOffset="0%">
              RODALEVE • REVISÃO HONDA • VCA E GBI •
            </textPath>
          </text>
        </svg>
        <span className="absolute flex h-9 w-9 items-center justify-center rounded-full bg-brand/10 text-xs font-extrabold tracking-tight text-brand-text dark:bg-brand/25">
          7R
        </span>
      </div>
    </div>
  );
}

interface CountUpStatProps {
  value: number;
  label: string;
  suffix?: string;
}

/**
 * Contador numérico leve que anima uma única vez via IntersectionObserver.
 * Sempre exibe o valor real imediatamente caso JS/observer não dispare ou em reduced-motion.
 */
export function CountUpStat({ value, label, suffix = '' }: CountUpStatProps) {
  const safeValue = Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
  const [display, setDisplay] = useState<number>(safeValue);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const animatedRef = useRef(false);

  useEffect(() => {
    setDisplay(safeValue);
  }, [safeValue]);

  useEffect(() => {
    if (safeValue <= 0 || animatedRef.current) return;
    if (prefersReducedMotion()) {
      animatedRef.current = true;
      setDisplay(safeValue);
      return;
    }
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver !== 'function') return;

    let rafId = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting || animatedRef.current) return;
        animatedRef.current = true;
        observer.disconnect();

        const duration = 760;
        const startTime = performance.now();
        const startVal = safeValue > 6 ? Math.max(1, Math.floor(safeValue * 0.35)) : 0;

        const tick = (now: number) => {
          const progress = Math.min(1, (now - startTime) / duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          const next = Math.round(startVal + (safeValue - startVal) * eased);
          setDisplay(next);
          if (progress < 1) {
            rafId = window.requestAnimationFrame(tick);
          } else {
            setDisplay(safeValue);
          }
        };
        rafId = window.requestAnimationFrame(tick);
      },
      { threshold: 0.25 }
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [safeValue]);

  return (
    <div ref={hostRef} className="flex flex-col">
      <span className="font-display text-2xl font-extrabold leading-none tracking-tight text-ink tabular-nums sm:text-[26px]">
        {display}
        {suffix}
      </span>
      <span className="mt-1 text-xs font-medium text-ink-muted">{label}</span>
    </div>
  );
}
