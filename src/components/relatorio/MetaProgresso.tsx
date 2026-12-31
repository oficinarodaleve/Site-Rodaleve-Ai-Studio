import React from 'react';

const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function MetaProgresso({
  label,
  atual,
  meta,
}: {
  label: string;
  atual: number;
  meta: number;
}) {
  if (!meta || meta <= 0) return null;
  const pct = (atual / meta) * 100;
  const faltam = Math.max(0, meta - atual);
  const acima = Math.max(0, atual - meta);
  const status =
    pct >= 110 ? '10% acima da meta' : pct >= 100 ? 'Meta atingida' : 'Meta não atingida';
  const colorClasses =
    pct >= 110
      ? { text: 'text-violet-700 dark:text-violet-300', bar: 'bg-violet-600 dark:bg-violet-400' }
      : pct >= 100
        ? { text: 'text-emerald-700 dark:text-emerald-300', bar: 'bg-emerald-600 dark:bg-emerald-400' }
        : pct >= 70
          ? { text: 'text-amber-700 dark:text-amber-300', bar: 'bg-amber-500 dark:bg-amber-400' }
          : { text: 'text-red-700 dark:text-red-300', bar: 'bg-red-600 dark:bg-red-400' };

  return (
    <div className="min-w-0 w-full space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
        <span className="truncate font-medium text-zinc-600 dark:text-zinc-300">{label}</span>
        <strong className={`shrink-0 tabular-nums font-bold ${colorClasses.text}`}>
          {pct.toFixed(1).replace('.', ',')}%
        </strong>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200/90 dark:bg-white/10">
        <div
          className={`h-full rounded-full transition-all duration-300 ${colorClasses.bar}`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
      <p className={`text-[11px] font-semibold leading-snug tabular-nums ${colorClasses.text}`}>
        {status}
        {pct < 100 ? ` · faltam ${fmtBRL(faltam)}` : ` · passou ${fmtBRL(acima)}`}{' '}
        <span className="font-normal text-zinc-500 dark:text-zinc-400">
          (meta {fmtBRL(meta)})
        </span>
      </p>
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
