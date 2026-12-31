import React from 'react';

const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const HIDDEN_TECNICOS_EXIBICAO = ['ruan', 'emerson', 'nata', 'oscar'] as const;

const HIDDEN_TECNICOS_REGEX = /(^|\s)(ruan|emerson|nata|oscar)(\s|$)/;

/** Oculta apenas da exibição (Relatórios e Reunião/pódios) sem apagar nenhum dado. */
export function isHiddenTecnicoExibicao(rawName: unknown): boolean {
  const norm = String(rawName ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!norm) return false;
  return HIDDEN_TECNICOS_REGEX.test(norm);
}

export type MetaStatusTone = 'violet' | 'emerald' | 'amber' | 'red' | 'slate';

export interface MetaStatusInfo {
  hasMeta: boolean;
  pct: number;
  faltam: number;
  acima: number;
  badgeLabel: '10% acima' | 'Meta batida' | 'Sem bater' | 'Sem meta';
  statusText: '10% acima da meta' | 'Meta batida' | 'Sem bater a meta' | 'Sem meta';
  tone: MetaStatusTone;
}

export function getMetaStatusInfo(atual: number, meta: number): MetaStatusInfo {
  if (!Number.isFinite(meta) || meta <= 0) {
    return {
      hasMeta: false,
      pct: 0,
      faltam: 0,
      acima: 0,
      badgeLabel: 'Sem meta',
      statusText: 'Sem meta',
      tone: 'slate',
    };
  }
  const safeAtual = Number.isFinite(atual) ? atual : 0;
  const pct = (safeAtual / meta) * 100;
  const faltam = Math.max(0, meta - safeAtual);
  const acima = Math.max(0, safeAtual - meta);
  if (pct >= 110) {
    return {
      hasMeta: true,
      pct,
      faltam,
      acima,
      badgeLabel: '10% acima',
      statusText: '10% acima da meta',
      tone: 'violet',
    };
  }
  if (pct >= 100) {
    return {
      hasMeta: true,
      pct,
      faltam,
      acima,
      badgeLabel: 'Meta batida',
      statusText: 'Meta batida',
      tone: 'emerald',
    };
  }
  return {
    hasMeta: true,
    pct,
    faltam,
    acima,
    badgeLabel: 'Sem bater',
    statusText: 'Sem bater a meta',
    tone: pct >= 70 ? 'amber' : 'red',
  };
}

const TONE_CLASSES: Record<
  MetaStatusTone,
  { text: string; bar: string; badge: string }
> = {
  violet: {
    text: 'text-violet-700 dark:text-violet-300',
    bar: 'bg-violet-600 dark:bg-violet-400',
    badge:
      'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200',
  },
  emerald: {
    text: 'text-emerald-700 dark:text-emerald-300',
    bar: 'bg-emerald-600 dark:bg-emerald-400',
    badge:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200',
  },
  amber: {
    text: 'text-amber-700 dark:text-amber-300',
    bar: 'bg-amber-500 dark:bg-amber-400',
    badge:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200',
  },
  red: {
    text: 'text-red-700 dark:text-red-300',
    bar: 'bg-red-600 dark:bg-red-400',
    badge:
      'border-red-200 bg-red-50 text-red-800 dark:border-red-500/35 dark:bg-red-500/15 dark:text-red-200',
  },
  slate: {
    text: 'text-zinc-500 dark:text-zinc-400',
    bar: 'bg-zinc-300 dark:bg-zinc-600',
    badge:
      'border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-400',
  },
};

export function MetaStatusBadge({
  atual,
  meta,
  labelPrefix,
}: {
  atual: number;
  meta: number;
  labelPrefix?: string;
}) {
  const info = getMetaStatusInfo(atual, meta);
  const cls = TONE_CLASSES[info.tone].badge;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums ${cls}`}
    >
      {labelPrefix ? `${labelPrefix}: ` : ''}
      {info.badgeLabel}
      {info.hasMeta ? ` · ${info.pct.toFixed(1).replace('.', ',')}%` : ''}
    </span>
  );
}

export function MetaProgresso({
  label,
  atual,
  meta,
}: {
  label: string;
  atual: number;
  meta: number;
}) {
  const info = getMetaStatusInfo(atual, meta);
  if (!info.hasMeta) return null;
  const colorClasses = TONE_CLASSES[info.tone];

  return (
    <div className="min-w-0 w-full space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
        <span className="truncate font-semibold text-zinc-700 dark:text-zinc-200">{label}</span>
        <strong className={`shrink-0 whitespace-nowrap tabular-nums font-bold ${colorClasses.text}`}>
          {info.pct.toFixed(1).replace('.', ',')}%
        </strong>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200/90 dark:bg-white/10">
        <div
          className={`h-full rounded-full transition-all duration-300 ${colorClasses.bar}`}
          style={{ width: `${Math.min(100, Math.max(0, info.pct))}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] leading-snug tabular-nums">
        <span className="whitespace-nowrap font-medium text-zinc-600 dark:text-zinc-300">
          {fmtBRL(atual)}{' '}
          <span className="text-zinc-400 dark:text-zinc-500">de</span> {fmtBRL(meta)}
        </span>
        <span className={`whitespace-nowrap font-semibold ${colorClasses.text}`}>
          {info.pct < 100
            ? `${info.badgeLabel} · faltam ${fmtBRL(info.faltam)}`
            : `${info.badgeLabel} · passou ${fmtBRL(info.acima)}`}
        </span>
      </div>
    </div>
  );
}

export function somaMetasOficina(
  metasPorConsultor:
    | Record<
        string,
        { metaMaoObra?: number | null; metaPecas?: number | null; metaTotal?: number | null }
      >
    | undefined
) {
  let metaMaoObra = 0;
  let metaPecas = 0;
  let metaTotal = 0;
  let consultores = 0;

  for (const m of Object.values(metasPorConsultor || {})) {
    if (!m) continue;
    const mo = Number(m.metaMaoObra) || 0;
    const pecas = Number(m.metaPecas) || 0;
    const total = Number(m.metaTotal) || mo + pecas;
    if (mo > 0 || pecas > 0 || total > 0) {
      consultores += 1;
    }
    metaMaoObra += mo;
    metaPecas += pecas;
    metaTotal += total;
  }

  return {
    metaMaoObra,
    metaPecas,
    metaTotal,
    consultores,
  };
}
