import React from 'react';
import { StaffAvatar } from '../internal/StaffAvatar';
import { formatCurrencyBRL } from '../../utils/relatorioSync';
import type { RankingPersonRow, RankingSortMetric } from '../../utils/relatorioRankings';
import { MetaProgresso, MetaStatusBadge } from './MetaProgresso';

export interface RankingPersonMeta {
  metaPecas: number;
  metaMaoObra: number;
  metaTotal: number;
}

interface RankingListCardProps {
  title: string;
  subtitle: string;
  roleLabel: 'Consultor' | 'Técnico';
  rows: RankingPersonRow[];
  sortBy: RankingSortMetric;
  onSortChange: (metric: RankingSortMetric) => void;
  getMeta: (nome: string) => RankingPersonMeta;
  emptyMessage: string;
  headerAction?: React.ReactNode;
}

const SORT_OPTIONS: ReadonlyArray<readonly [RankingSortMetric, string]> = [
  ['passagens', 'Passagens O.S.'],
  ['maoDeObra', 'Mão de Obra'],
  ['mercadorias', 'Mercadoria'],
  ['staff', 'Staff'],
  ['pneus', 'Pneus'],
  ['acessorios', 'Acessórios'],
  ['proHonda', 'Pro Honda'],
];

function getRankBadgeClass(idx: number): string {
  if (idx === 0) {
    return 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200';
  }
  if (idx === 1) {
    return 'border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-400/40 dark:bg-zinc-500/15 dark:text-zinc-200';
  }
  if (idx === 2) {
    return 'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-400/40 dark:bg-orange-500/15 dark:text-orange-200';
  }
  return 'border-zinc-200 bg-white text-zinc-500 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-400';
}

function resolveRowMaoDeObra(row: RankingPersonRow): number {
  const serv = Number(row.servico) || 0;
  const rev = Number(row.revisao) || 0;
  const soma = serv + rev;
  if (soma > 0) return soma;
  return Number(row.maoDeObra) || 0;
}

function MetricTile({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-xl border px-3 py-2 ${
        highlight
          ? 'border-zinc-300/90 bg-white dark:border-white/15 dark:bg-zinc-900'
          : 'border-zinc-200/70 bg-white/80 dark:border-white/10 dark:bg-zinc-900/60'
      }`}
    >
      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {label}
      </p>
      <p
        className={`mt-0.5 whitespace-nowrap text-xs tabular-nums ${
          highlight
            ? 'font-bold text-zinc-900 dark:text-white'
            : 'font-semibold text-zinc-800 dark:text-zinc-200'
        }`}
      >
        {value}
      </p>
    </div>
  );
}

export function RankingListCard({
  title,
  subtitle,
  roleLabel,
  rows,
  sortBy,
  onSortChange,
  getMeta,
  emptyMessage,
  headerAction,
}: RankingListCardProps) {
  const totals = rows.reduce(
    (acc, row) => {
      const servico = Number(row.servico) || 0;
      const revisao = Number(row.revisao) || 0;
      const mo = resolveRowMaoDeObra(row);
      return {
        passagens: acc.passagens + row.passagens,
        servico: acc.servico + servico,
        revisao: acc.revisao + revisao,
        maoDeObra: acc.maoDeObra + mo,
        mercadorias: acc.mercadorias + row.mercadorias,
        staff: acc.staff + row.staff,
        pneus: acc.pneus + row.pneus,
        acessorios: acc.acessorios + row.acessorios,
        proHonda: acc.proHonda + row.proHonda,
        vendas: acc.vendas + row.vendas,
      };
    },
    {
      passagens: 0,
      servico: 0,
      revisao: 0,
      maoDeObra: 0,
      mercadorias: 0,
      staff: 0,
      pneus: 0,
      acessorios: 0,
      proHonda: 0,
      vendas: 0,
    }
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3.5 dark:border-white/10 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-zinc-900 dark:text-white">{title}</h2>
          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
            Ordenar por:
          </span>
          {SORT_OPTIONS.map(([metric, label]) => (
            <button
              key={metric}
              type="button"
              onClick={() => onSortChange(metric)}
              className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                sortBy === metric
                  ? 'bg-[#C8102E] text-white'
                  : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="ml-1 whitespace-nowrap text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
            {rows.length} registro(s)
          </span>
        </div>
      </div>

      {headerAction && (
        <div className="border-b border-zinc-100 bg-zinc-50/50 px-4 py-2 dark:border-white/5 dark:bg-zinc-800/30 sm:px-5">
          {headerAction}
        </div>
      )}

      <div className="space-y-3 p-3.5 sm:p-5">
        {rows.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-400 dark:text-zinc-500">
            {emptyMessage}
          </div>
        ) : (
          rows.map((row, idx) => {
            const moValor = resolveRowMaoDeObra(row);
            const servicoValor = Number(row.servico) || 0;
            const revisaoValor = Number(row.revisao) || 0;
            const meta = getMeta(row.nome);
            const hasPecasMeta = meta.metaPecas > 0;
            const hasMoMeta = meta.metaMaoObra > 0;
            const hasTotalMeta = meta.metaTotal > 0;
            const hasAnyMeta = hasPecasMeta || hasMoMeta || hasTotalMeta;

            // Selo principal prioriza meta total; caso contrário usa a única meta cadastrada
            const badgeAtual = hasTotalMeta
              ? row.vendas
              : hasMoMeta
                ? moValor
                : hasPecasMeta
                  ? row.mercadorias
                  : 0;
            const badgeMeta = hasTotalMeta
              ? meta.metaTotal
              : hasMoMeta
                ? meta.metaMaoObra
                : hasPecasMeta
                  ? meta.metaPecas
                  : 0;
            const badgePrefix = hasTotalMeta
              ? undefined
              : hasMoMeta
                ? 'MO'
                : hasPecasMeta
                  ? 'Peças'
                  : undefined;

            return (
              <article
                key={row.nome}
                className="rounded-2xl border border-zinc-200/80 bg-zinc-50/55 p-3.5 transition-colors hover:border-zinc-300 dark:border-white/10 dark:bg-zinc-800/35 dark:hover:border-white/20 sm:p-4"
              >
                {/* Cabeçalho do card: posição, avatar, nome, selo de meta e total */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-xs font-black tabular-nums ${getRankBadgeClass(
                        idx
                      )}`}
                    >
                      {idx + 1}º
                    </span>
                    <StaffAvatar name={row.nome} roleLabel={roleLabel} size="sm" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-bold text-zinc-900 dark:text-white sm:text-base">
                          {row.nome}
                        </h3>
                        <MetaStatusBadge
                          atual={badgeAtual}
                          meta={badgeMeta}
                          labelPrefix={badgePrefix}
                        />
                      </div>
                      <p className="mt-0.5 whitespace-nowrap text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        <strong className="font-semibold text-zinc-700 dark:text-zinc-200">
                          {row.passagens.toLocaleString('pt-BR')}
                        </strong>{' '}
                        {row.passagens === 1 ? 'passagem O.S.' : 'passagens O.S.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 border-t border-zinc-200/60 pt-2 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0 dark:border-white/10">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                      Vendas O.S.
                    </span>
                    <span className="whitespace-nowrap text-[clamp(1.05rem,1.6vw,1.35rem)] font-black leading-none tracking-tight tabular-nums text-zinc-900 dark:text-white">
                      {formatCurrencyBRL(row.vendas)}
                    </span>
                  </div>
                </div>

                {/* Progresso das metas: Peças/Mercadoria, Mão de Obra e Total separados */}
                {hasAnyMeta && (
                  <div className="mt-3.5 grid grid-cols-1 gap-3 lg:grid-cols-3">
                    {hasPecasMeta && (
                      <div className="min-w-0 rounded-xl border border-zinc-200/75 bg-white p-3 dark:border-white/10 dark:bg-zinc-900/70">
                        <MetaProgresso
                          label="Peças / Mercadoria"
                          atual={row.mercadorias}
                          meta={meta.metaPecas}
                        />
                      </div>
                    )}
                    {hasMoMeta && (
                      <div className="min-w-0 rounded-xl border border-zinc-200/75 bg-white p-3 dark:border-white/10 dark:bg-zinc-900/70">
                        <MetaProgresso
                          label="Mão de Obra (Serv. + Rev.)"
                          atual={moValor}
                          meta={meta.metaMaoObra}
                        />
                      </div>
                    )}
                    {hasTotalMeta && (
                      <div className="min-w-0 rounded-xl border border-zinc-200/75 bg-white p-3 dark:border-white/10 dark:bg-zinc-900/70">
                        <MetaProgresso
                          label="Meta Total"
                          atual={row.vendas}
                          meta={meta.metaTotal}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Quebra limpa de valores: nunca aperta nem quebra número */}
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
                  <MetricTile label="Serviço" value={formatCurrencyBRL(servicoValor)} />
                  <MetricTile label="Revisão" value={formatCurrencyBRL(revisaoValor)} />
                  <MetricTile
                    label="M.O. (S+R)"
                    value={formatCurrencyBRL(moValor)}
                    highlight
                  />
                  <MetricTile
                    label="Mercadoria"
                    value={formatCurrencyBRL(row.mercadorias)}
                    highlight
                  />
                  <MetricTile label="Staff" value={formatCurrencyBRL(row.staff)} />
                  <MetricTile label="Pneus" value={formatCurrencyBRL(row.pneus)} />
                  <MetricTile label="Acessórios" value={formatCurrencyBRL(row.acessorios)} />
                  <MetricTile label="Pro Honda" value={formatCurrencyBRL(row.proHonda)} />
                </div>
              </article>
            );
          })
        )}
      </div>

      {rows.length > 0 && (
        <div className="border-t-2 border-zinc-200 bg-zinc-50 px-4 py-3.5 dark:border-white/10 dark:bg-zinc-800/60 sm:px-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-200">
              Total exibido ({rows.length})
            </span>
            <div className="flex items-center gap-4 text-xs font-bold tabular-nums text-zinc-900 dark:text-white">
              <span className="whitespace-nowrap">
                {totals.passagens.toLocaleString('pt-BR')} passagens
              </span>
              <span className="whitespace-nowrap">{formatCurrencyBRL(totals.vendas)}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
            <MetricTile label="Serviço" value={formatCurrencyBRL(totals.servico)} />
            <MetricTile label="Revisão" value={formatCurrencyBRL(totals.revisao)} />
            <MetricTile label="M.O. (S+R)" value={formatCurrencyBRL(totals.maoDeObra)} highlight />
            <MetricTile
              label="Mercadoria"
              value={formatCurrencyBRL(totals.mercadorias)}
              highlight
            />
            <MetricTile label="Staff" value={formatCurrencyBRL(totals.staff)} />
            <MetricTile label="Pneus" value={formatCurrencyBRL(totals.pneus)} />
            <MetricTile label="Acessórios" value={formatCurrencyBRL(totals.acessorios)} />
            <MetricTile label="Pro Honda" value={formatCurrencyBRL(totals.proHonda)} />
          </div>
        </div>
      )}
    </div>
  );
}
