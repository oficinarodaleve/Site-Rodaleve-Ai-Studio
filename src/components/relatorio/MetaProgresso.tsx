import React from 'react';

const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function MetaProgresso({ label, atual, meta }: { label: string; atual: number; meta: number }) {
  if (!meta || meta <= 0) return null;
  const pct = (atual / meta) * 100;
  const faltam = Math.max(0, meta - atual);
  const acima = Math.max(0, atual - meta);
  const status = pct >= 110 ? '10% acima da meta' : pct >= 100 ? 'Meta batida' : 'Sem bater a meta';
  const cor = pct >= 110 ? '#7c3aed' : pct >= 100 ? '#16a34a' : pct >= 70 ? '#d97706' : '#dc2626';
  return (
    <div style={{ minWidth: 180 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
        <span>{label}</span><strong>{pct.toFixed(1).replace('.', ',')}%</strong>
      </div>
      <div style={{ height: 8, background: '#e5e7eb', borderRadius: 999, overflow: 'hidden', margin: '4px 0' }}>
        <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: cor, borderRadius: 999 }} />
      </div>
      <div style={{ fontSize: 11, color: cor, fontWeight: 600 }}>
        {status}{pct < 100 ? ` - faltam ${fmtBRL(faltam)}` : ` - ${fmtBRL(acima)} acima`} (meta {fmtBRL(meta)})
      </div>
    </div>
  );
}

export function somaMetasOficina(metasPorConsultor: Record<string, { metaMaoObra?: number; metaPecas?: number; metaTotal?: number }> | undefined) {
  const lista = Object.values(metasPorConsultor || {});
  return {
    metaMaoObra: lista.reduce((s, m) => s + (Number(m.metaMaoObra) || 0), 0),
    metaPecas: lista.reduce((s, m) => s + (Number(m.metaPecas) || 0), 0),
    metaTotal: lista.reduce((s, m) => s + (Number(m.metaTotal) || (Number(m.metaMaoObra) || 0) + (Number(m.metaPecas) || 0)), 0),
    consultores: lista.length,
  };
}
