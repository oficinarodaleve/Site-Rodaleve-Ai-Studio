import React from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
  TrendingUp,
  Wallet,
  Wrench,
} from 'lucide-react';

export type DashboardTone = 'red' | 'emerald' | 'amber' | 'sky' | 'violet' | 'slate';

export interface DashboardCard {
  label: string;
  value: React.ReactNode;
  detail?: string;
  tone?: DashboardTone;
  icon?: React.ComponentType<{ className?: string }>;
  footer?: React.ReactNode;
}

export interface DashboardBar {
  label: string;
  value: number;
  display?: string;
  tone?: DashboardTone;
}

export interface DashboardExtraMetric {
  label: string;
  value: React.ReactNode;
  detail?: string;
}

interface Props {
  eyebrow: string;
  title: string;
  subtitle?: string;
  periodLabel?: string;
  cards?: DashboardCard[];
  cardRows?: DashboardCard[][];
  chartTitle?: string;
  bars?: DashboardBar[];
  extraMetric?: DashboardExtraMetric;
  emptyText?: string;
}

const barToneClasses: Record<DashboardTone, { bar: string; valueLight: string; valueDark: string }> = {
  red: { bar: 'bg-[#C8102E]', valueLight: 'text-[#C8102E]', valueDark: 'dark:text-red-300' },
  emerald: { bar: 'bg-emerald-500', valueLight: 'text-emerald-700', valueDark: 'dark:text-emerald-300' },
  amber: { bar: 'bg-amber-500', valueLight: 'text-amber-700', valueDark: 'dark:text-amber-300' },
  sky: { bar: 'bg-sky-500', valueLight: 'text-sky-700', valueDark: 'dark:text-sky-300' },
  violet: { bar: 'bg-violet-500', valueLight: 'text-violet-700', valueDark: 'dark:text-violet-300' },
  slate: { bar: 'bg-zinc-500 dark:bg-zinc-400', valueLight: 'text-zinc-700', valueDark: 'dark:text-zinc-300' },
};

const detailToneClasses: Record<DashboardTone, string> = {
  red: 'text-[#B30E29] dark:text-red-300',
  emerald: 'text-emerald-700 dark:text-emerald-300',
  amber: 'text-amber-700 dark:text-amber-300',
  sky: 'text-sky-700 dark:text-sky-300',
  violet: 'text-violet-700 dark:text-violet-300',
  slate: 'text-zinc-500 dark:text-zinc-400',
};

function resolveFallbackIcon(label: string, tone?: DashboardTone) {
  const norm = label.toLowerCase();
  if (norm.includes('atras') || norm.includes('pendent')) return AlertTriangle;
  if (norm.includes('pront') || norm.includes('fechad') || norm.includes('autoriz')) return CheckCircle2;
  if (norm.includes('conclu')) return ShieldCheck;
  if (norm.includes('previs') || norm.includes('entrega')) return CalendarClock;
  if (norm.includes('valor') || norm.includes('venda') || norm.includes('ticket')) return Wallet;
  if (norm.includes('passag') || norm.includes('vistoria')) return Activity;
  if (norm.includes('revis')) return Wrench;
  if (norm.includes('o.s.') || norm.includes('os ')) return ClipboardList;
  if (tone === 'emerald') return CheckCircle2;
  if (tone === 'red') return AlertTriangle;
  if (tone === 'amber') return TrendingUp;
  return BarChart3;
}

function resolveGridColsClass(count: number): string {
  if (count >= 6) return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6';
  if (count === 5) return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5';
  if (count === 3) return 'grid-cols-1 sm:grid-cols-3';
  return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
}

/** Resumo unificado com versão completa para modo claro e escuro em Box, Relatórios e Seguradoras. */
export default function PremiumDashboardSummary({
  eyebrow,
  title,
  subtitle,
  periodLabel,
  cards = [],
  cardRows,
  chartTitle,
  bars = [],
  extraMetric,
  emptyText,
}: Props) {
  const maxBar = Math.max(0, ...bars.map((bar) => (Number.isFinite(bar.value) ? bar.value : 0)));
  const hasBarData = maxBar > 0;
  const rowsToRender = cardRows && cardRows.length > 0 ? cardRows : [cards];

  return (
    <section className="overflow-hidden rounded-[28px] border border-zinc-200/90 bg-white text-zinc-900 shadow-sm dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:shadow-2xl dark:shadow-black/40">
      <div className="relative px-5 py-6 sm:px-7 sm:py-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[#C8102E]/[0.07] blur-3xl dark:bg-[#C8102E]/20"
        />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#C8102E] dark:text-red-400">
              {eyebrow}
            </p>
            <h2 className="mt-1.5 text-2xl font-black leading-tight tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                {subtitle}
              </p>
            )}
          </div>
          {periodLabel && (
            <span className="shrink-0 whitespace-nowrap rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold tabular-nums text-zinc-700 dark:border-white/10 dark:bg-zinc-800/80 dark:text-zinc-200">
              {periodLabel}
            </span>
          )}
        </div>

        <div className="relative mt-6 space-y-3.5">
          {rowsToRender.map((rowCards, rowIdx) => {
            const rowGridColsClass =
              cardRows && cardRows.length > 0
                ? rowCards.length === 3
                  ? 'grid-cols-1 md:grid-cols-3'
                  : resolveGridColsClass(rowCards.length)
                : resolveGridColsClass(rowCards.length);
            const valueSizeClass =
              rowCards.length >= 4
                ? 'whitespace-nowrap text-[clamp(1.05rem,1.5vw,1.55rem)]'
                : 'whitespace-nowrap text-[clamp(1.2rem,2vw,1.75rem)]';
            return (
              <div key={rowIdx} className={`grid gap-3.5 ${rowGridColsClass}`}>
                {rowCards.map((card) => {
                  const Icon = card.icon || resolveFallbackIcon(card.label, card.tone);
                  const detailCls = detailToneClasses[card.tone || 'slate'];
                  return (
                    <article
                      key={card.label}
                      className="flex min-w-0 flex-col justify-between rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 transition-colors dark:border-white/10 dark:bg-zinc-800/50 sm:p-5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2.5">
                          <p className="min-w-0 text-[11px] font-bold uppercase tracking-[0.08em] leading-snug text-zinc-500 dark:text-zinc-400">
                            {card.label}
                          </p>
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C8102E]/10 text-[#C8102E] dark:bg-[#C8102E]/20 dark:text-red-300">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                        </div>
                        <p
                          className={`mt-3 font-black leading-none tracking-tight tabular-nums text-zinc-900 dark:text-white ${valueSizeClass}`}
                        >
                          {card.value}
                        </p>
                        {card.detail && (
                          <p className={`mt-2 text-xs font-medium leading-snug ${detailCls}`}>
                            {card.detail}
                          </p>
                        )}
                      </div>
                      {card.footer && (
                        <div className="mt-3.5 border-t border-zinc-200/70 pt-3 dark:border-white/10">
                          {card.footer}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            );
          })}
        </div>

        {(bars.length > 0 || extraMetric) && (
          <div className="relative mt-5 border-t border-zinc-200/80 pt-5 dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                {chartTitle || 'Comparativo'}
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                {extraMetric && (
                  <div className="flex items-baseline gap-2 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                    <span>{extraMetric.label}:</span>
                    <strong className="text-sm font-extrabold text-zinc-900 dark:text-white">
                      {extraMetric.value}
                    </strong>
                    {extraMetric.detail && (
                      <span className="hidden sm:inline text-[11px]">· {extraMetric.detail}</span>
                    )}
                  </div>
                )}
                {bars.length > 0 && !hasBarData && (
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Sem dados neste período
                  </span>
                )}
              </div>
            </div>

            {bars.length > 0 && (
              <div className="mt-4 space-y-3">
                {bars.map((bar) => {
                  const tone = barToneClasses[bar.tone || 'slate'];
                  const width = hasBarData
                    ? Math.max(2, Math.round(((Number.isFinite(bar.value) ? bar.value : 0) / maxBar) * 100))
                    : 0;
                  return (
                    <div
                      key={bar.label}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[180px_minmax(0,1fr)_120px]"
                    >
                      <span className="truncate text-sm font-medium text-zinc-700 dark:text-zinc-200">
                        {bar.label}
                      </span>
                      <span
                        className={`text-right text-sm font-bold tabular-nums sm:order-3 ${tone.valueLight} ${tone.valueDark}`}
                      >
                        {bar.display || String(bar.value)}
                      </span>
                      <span className="col-span-2 h-2.5 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/10 sm:order-2 sm:col-span-1">
                        <span
                          className={`block h-full rounded-full transition-all duration-300 ${tone.bar}`}
                          style={{ width: `${width}%` }}
                        />
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {bars.length > 0 && !hasBarData && emptyText && (
              <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">{emptyText}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
