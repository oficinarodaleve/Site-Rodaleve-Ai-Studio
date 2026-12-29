import React from 'react';

export type DashboardTone = 'red' | 'emerald' | 'amber' | 'sky' | 'violet' | 'slate';

export interface DashboardCard {
  label: string;
  value: React.ReactNode;
  detail?: string;
  tone?: DashboardTone;
}

export interface DashboardBar {
  label: string;
  value: number;
  display?: string;
  tone?: DashboardTone;
}

interface Props {
  eyebrow: string;
  title: string;
  subtitle?: string;
  periodLabel?: string;
  cards: DashboardCard[];
  chartTitle?: string;
  bars?: DashboardBar[];
  emptyText?: string;
}

const toneClasses: Record<DashboardTone, { dot: string; bar: string; text: string }> = {
  red: { dot: 'bg-red-500', bar: 'bg-red-500', text: 'text-red-300' },
  emerald: { dot: 'bg-emerald-400', bar: 'bg-emerald-400', text: 'text-emerald-300' },
  amber: { dot: 'bg-amber-400', bar: 'bg-amber-400', text: 'text-amber-300' },
  sky: { dot: 'bg-sky-400', bar: 'bg-sky-400', text: 'text-sky-300' },
  violet: { dot: 'bg-violet-400', bar: 'bg-violet-400', text: 'text-violet-300' },
  slate: { dot: 'bg-slate-400', bar: 'bg-slate-400', text: 'text-slate-300' },
};

/** Resumo premium (cards grandes + gráfico de barras) para Box, Relatórios e Seguradoras. */
export default function PremiumDashboardSummary({ eyebrow, title, subtitle, periodLabel, cards, chartTitle, bars = [], emptyText }: Props) {
  const maxBar = Math.max(0, ...bars.map((bar) => (Number.isFinite(bar.value) ? bar.value : 0)));
  const hasBarData = maxBar > 0;
  return (
    <section className="overflow-hidden rounded-[28px] bg-slate-950 text-white shadow-2xl shadow-slate-950/25 ring-1 ring-white/10">
      <div className="relative px-5 py-6 sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-red-600/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-56 w-56 rounded-full bg-sky-500/20 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-red-400">{eyebrow}</p>
            <h2 className="mt-2 text-3xl font-black leading-tight tracking-tight sm:text-4xl">{title}</h2>
            {subtitle && <p className="mt-2 max-w-2xl text-base leading-relaxed text-slate-300">{subtitle}</p>}
          </div>
          {periodLabel && (
            <span className="rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm font-semibold text-white">
              {periodLabel}
            </span>
          )}
        </div>

        <div className="relative mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map((card) => {
            const tone = toneClasses[card.tone || 'slate'];
            return (
              <article key={card.label} className="rounded-3xl border border-white/10 bg-white/[0.07] p-4 backdrop-blur sm:p-5">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone.dot}`} />
                  <span className="leading-snug">{card.label}</span>
                </p>
                <p className="mt-3 break-words text-3xl font-black leading-none tracking-tight sm:text-4xl">{card.value}</p>
                {card.detail && <p className={`mt-2 text-sm font-medium leading-snug ${tone.text}`}>{card.detail}</p>}
              </article>
            );
          })}
        </div>

        {bars.length > 0 && (
          <div className="relative mt-6 rounded-3xl border border-white/10 bg-white/[0.05] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold">{chartTitle || 'Comparativo'}</h3>
              {!hasBarData && <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-300">Sem dados neste período</span>}
            </div>
            <div className="mt-4 space-y-3">
              {bars.map((bar) => {
                const tone = toneClasses[bar.tone || 'slate'];
                const width = hasBarData ? Math.max(2, Math.round(((Number.isFinite(bar.value) ? bar.value : 0) / maxBar) * 100)) : 0;
                return (
                  <div key={bar.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[180px_minmax(0,1fr)_110px]">
                    <span className="truncate text-sm font-medium text-slate-200">{bar.label}</span>
                    <span className="text-right text-sm font-bold text-white sm:order-3">{bar.display || String(bar.value)}</span>
                    <span className="col-span-2 h-3 overflow-hidden rounded-full bg-white/10 sm:order-2 sm:col-span-1">
                      <span className={`block h-full rounded-full ${tone.bar}`} style={{ width: `${width}%` }} />
                    </span>
                  </div>
                );
              })}
            </div>
            {!hasBarData && emptyText && <p className="mt-3 text-sm text-slate-400">{emptyText}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
