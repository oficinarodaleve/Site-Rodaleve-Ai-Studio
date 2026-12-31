import React from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarDays, CheckCircle2, Minus } from 'lucide-react';
import { formatCurrencyBRL } from '../../utils/relatorioSync';
import type { YoYComparisonResult, YoYMetricDelta, YoYMonthCoverage } from '../../utils/relatorioYoY';

interface YoYComparisonCardProps {
  comparison: YoYComparisonResult;
  unitLabel?: string;
  hideConsultantTable?: boolean;
  hideSummaryCards?: boolean;
  eyebrow?: string;
  entityLabel?: string;
  subtitle?: string;
  variant?: 'default' | 'reuniao';
  emptyTableMessage?: string;
}

function formatPctDelta(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return 'sem base';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1).replace('.', ',')}%`;
}

function formatCurrencyDelta(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  return `${sign}${formatCurrencyBRL(Math.abs(val))}`;
}

function formatPassagens(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Number.isInteger(val)
    ? val.toLocaleString('pt-BR')
    : val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatIntDelta(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${formatPassagens(val)}`;
}

function CoverageBadge({ coverage }: { coverage: YoYMonthCoverage }) {
  if (coverage.status === 'complete') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        {coverage.label}: {coverage.statusLabel}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200">
      <AlertTriangle className="h-3 w-3 shrink-0" />
      {coverage.label}: {coverage.statusLabel}
    </span>
  );
}

function DeltaPill({ delta, kind }: { delta: YoYMetricDelta; kind: 'currency' | 'integer' }) {
  if (delta.previous === null) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
        <Minus className="h-3 w-3" />
        Sem dado no mês anterior
      </span>
    );
  }
  const absText = kind === 'currency' ? formatCurrencyDelta(delta.diffAbs) : formatIntDelta(delta.diffAbs);
  const pctText = formatPctDelta(delta.diffPct);
  const isUp = (delta.diffAbs ?? 0) > 0;
  const isDown = (delta.diffAbs ?? 0) < 0;
  const toneClass = isUp
    ? 'text-emerald-700 dark:text-emerald-400'
    : isDown
      ? 'text-[#C8102E] dark:text-red-400'
      : 'text-zinc-600 dark:text-zinc-300';

  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-bold tabular-nums ${toneClass}`}>
      {isUp ? (
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
      ) : isDown ? (
        <ArrowDownRight className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <Minus className="h-3.5 w-3.5 shrink-0" />
      )}
      <span>{absText}</span>
      <span className="opacity-85">({pctText})</span>
    </span>
  );
}

export function YoYComparisonCard({
  comparison,
  unitLabel,
  hideConsultantTable = false,
  hideSummaryCards = false,
  eyebrow = 'Comparativo mês anterior',
  entityLabel = 'Consultor',
  subtitle,
  variant = 'default',
  emptyTableMessage,
}: YoYComparisonCardProps) {
  const {
    currentLabel,
    previousLabel,
    currentCoverage,
    previousCoverage,
    totals,
    consultores,
    hasAnyPreviousData,
  } = comparison;

  const cards: Array<{
    key: string;
    label: string;
    kind: 'currency' | 'integer';
    delta: YoYMetricDelta;
  }> = [
    { key: 'total', label: 'Faturamento Total', kind: 'currency', delta: totals.total },
    { key: 'passagens', label: 'Passagens', kind: 'integer', delta: totals.passagens },
    { key: 'ticket', label: 'Ticket Médio', kind: 'currency', delta: totals.ticketMedio },
    { key: 'pecas', label: 'Peças / Mercadorias', kind: 'currency', delta: totals.pecas },
    { key: 'mo', label: 'Mão de Obra (Serv. + Rev.)', kind: 'currency', delta: totals.maoObra },
  ];

  const shellClass =
    variant === 'reuniao'
      ? 'rounded-[28px] border border-white/70 bg-white/75 p-5 sm:p-6 shadow-sm backdrop-blur dark:border-white/10 dark:bg-zinc-900/75 space-y-5'
      : 'rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-zinc-900 space-y-4';

  return (
    <section className={shellClass} aria-label={`${eyebrow}: ${currentLabel} versus ${previousLabel}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E] flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" />
            {eyebrow}{unitLabel ? ` · ${unitLabel}` : ''}
          </p>
          <h2 className="mt-1 text-base sm:text-lg font-bold text-zinc-900 dark:text-white">
            {currentLabel} × {previousLabel}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {subtitle ||
              'Data de referência: conclusão/fechamento/faturamento · MO = Serviço + Revisão · Passagens soma Qtde Passagem.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CoverageBadge coverage={currentCoverage} />
          <CoverageBadge coverage={previousCoverage} />
        </div>
      </div>

      {(previousCoverage.status !== 'complete' || currentCoverage.status !== 'complete') && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100 space-y-1"
        >
          {previousCoverage.status !== 'complete' && (
            <p>
              <strong>{previousLabel} ({previousCoverage.statusLabel.toLowerCase()}):</strong>{' '}
              {previousCoverage.detail}
            </p>
          )}
          {currentCoverage.status !== 'complete' && (
            <p>
              <strong>{currentLabel} ({currentCoverage.statusLabel.toLowerCase()}):</strong>{' '}
              {currentCoverage.detail}
            </p>
          )}
        </div>
      )}

      {!hideSummaryCards && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {cards.map((c) => (
            <article
              key={c.key}
              className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-3.5 dark:border-white/10 dark:bg-zinc-800/50 space-y-1.5"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                {c.label}
              </p>
              <p className="text-lg font-extrabold tabular-nums text-zinc-900 dark:text-white">
                {c.kind === 'currency'
                  ? formatCurrencyBRL(c.delta.current)
                  : formatPassagens(c.delta.current)}
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {previousLabel}:{' '}
                <strong className="text-zinc-700 dark:text-zinc-200">
                  {c.delta.previous === null
                    ? 'sem dado'
                    : c.kind === 'currency'
                      ? formatCurrencyBRL(c.delta.previous)
                      : formatPassagens(c.delta.previous)}
                </strong>
              </p>
              <div>
                <DeltaPill delta={c.delta} kind={c.kind} />
              </div>
            </article>
          ))}
        </div>
      )}

      {!hideConsultantTable && consultores.length === 0 && emptyTableMessage && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-4 text-xs text-zinc-500 dark:border-white/10 dark:bg-zinc-800/40 dark:text-zinc-400">
          {emptyTableMessage}
        </div>
      )}

      {!hideConsultantTable && consultores.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-white/10">
          <table className="w-full min-w-[900px] text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold text-zinc-500 dark:border-white/10 dark:bg-zinc-800/70 dark:text-zinc-400">
                <th className="py-2.5 px-3 w-12 text-center">#</th>
                <th className="py-2.5 px-3">{entityLabel}</th>
                <th className="py-2.5 px-3 text-right">{currentLabel}</th>
                <th className="py-2.5 px-3 text-right">{previousLabel}</th>
                <th className="py-2.5 px-3 text-right">Dif. (R$)</th>
                <th className="py-2.5 px-3 text-right">Var. %</th>
                <th className="py-2.5 px-3 text-right">Pass. Atual</th>
                <th className="py-2.5 px-3 text-right">Pass. Ant.</th>
                <th className="py-2.5 px-3 text-right">Ticket Atual</th>
                <th className="py-2.5 px-3 text-right">Peças (Atual / Ant.)</th>
                <th className="py-2.5 px-3 text-right">M.O. (Atual / Ant.)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-white/5 tabular-nums">
              {consultores.map((row) => {
                const isUp = (row.diffTotal ?? 0) > 0;
                const isDown = (row.diffTotal ?? 0) < 0;
                return (
                  <tr
                    key={row.key}
                    className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-3 text-center font-bold text-zinc-500 dark:text-zinc-400">
                      {row.rankCurrent ?? '—'}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-zinc-900 dark:text-white">
                      {row.nome}
                      {row.rankPrevious !== null && (
                        <span className="ml-1.5 text-[10px] font-normal text-zinc-400">
                          (ant. #{row.rankPrevious})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-zinc-900 dark:text-white">
                      {formatCurrencyBRL(row.current.total)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-600 dark:text-zinc-300">
                      {row.previous === null ? 'sem dado' : formatCurrencyBRL(row.previous.total)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold ${
                        row.diffTotal === null
                          ? 'text-zinc-400'
                          : isUp
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isDown
                              ? 'text-[#C8102E] dark:text-red-400'
                              : 'text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {formatCurrencyDelta(row.diffTotal)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold ${
                        row.diffTotalPct === null
                          ? 'text-zinc-400'
                          : isUp
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isDown
                              ? 'text-[#C8102E] dark:text-red-400'
                              : 'text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {formatPctDelta(row.diffTotalPct)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-zinc-900 dark:text-white whitespace-nowrap">
                      {formatPassagens(row.current.passagens)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      {row.previous === null ? 'sem dado' : formatPassagens(row.previous.passagens)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-700 dark:text-zinc-200">
                      {formatCurrencyBRL(row.current.ticketMedio)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      {formatCurrencyBRL(row.current.pecas)} /{' '}
                      {row.previous === null ? '—' : formatCurrencyBRL(row.previous.pecas)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      {formatCurrencyBRL(row.current.maoObra)} /{' '}
                      {row.previous === null ? '—' : formatCurrencyBRL(row.previous.maoObra)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!hasAnyPreviousData && (
            <div className="border-t border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-[11px] text-zinc-500 dark:border-white/10 dark:bg-zinc-800/40 dark:text-zinc-400">
              Os valores de {previousLabel} aparecerão automaticamente assim que a planilha ou API de {previousLabel} for importada (sem apagar ou duplicar os outros meses).
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default YoYComparisonCard;
