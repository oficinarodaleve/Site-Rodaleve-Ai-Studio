import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, firestore as db } from '../../lib/firebase';
import { hasFirebaseStaffSession, subscribeStaffProfiles } from '../../lib/staffProfiles';
import { subscribeTecnicoPhotos } from '../../lib/tecnicoPhotos';
import {
  buildCanonicalConsultants,
  buildCanonicalTecnicos,
  calcularBonificacoesProdutosConsultor,
  calcularBonificacoesProdutosTecnico,
  calcularLinha,
  resolverMetasDoMes,
  calcularLinhaTecnico,
  COMISSOES_CONFIG_DOC_ID,
  defaultComissoesConfig,
  isPersonExcluded,
  mergeComissoesConfig,
  normalizeCode,
  normalizeKey,
  rankingExtra,
  sameConsultorName,
  seedBonificacoes,
  seedBonificacoesTecnico,
  type BonificacaoProdutoResultado,
  type CanonicalConsultant,
  type ComissoesConfig,
  type StaffAliasSource,
} from '../../utils/comissoesBonificacoes';
import { splitUniqueTecnicoNames } from '../../utils/boxNormalize';
import { getVendaReferenciaMonth } from '../../utils/vendaDate';
import { StaffAvatar } from '../internal/StaffAvatar';

export const fmtBRL = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v)
    ? '—'
    : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const mergeConfig = (raw: unknown): ComissoesConfig => mergeComissoesConfig(raw);

export async function loadComissoesConfig(): Promise<ComissoesConfig> {
  const snap = await getDoc(doc(db, 'internal_config', COMISSOES_CONFIG_DOC_ID));
  return mergeConfig(snap.exists() ? snap.data() : null);
}

export const sameConsultor = sameConsultorName;

const FAIXA_LABEL: Record<string, string> = {
  semBater: 'sem bater a meta',
  batendo: 'batendo a meta',
  acima10: '10% acima da meta',
  semMeta: 'sem meta / pendente',
};

type CalculatedRow = ReturnType<typeof calcularLinha> & {
  bp: BonificacaoProdutoResultado[];
  isPrimary?: boolean; bonificacaoExtraPneus?: number; bonificacaoExtraAcessorios?: number;
};

function ResultadoTable({
  rows,
  roleLabel,
  dsrPercentual,
  showFooterTotals,
}: {
  rows: CalculatedRow[];
  roleLabel: string;
  dsrPercentual: number | null;
  showFooterTotals: boolean;
}) {
  const totais = useMemo(
    () =>
      rows.reduce(
        (acc, l) => ({
          pecas: acc.pecas + l.pecas,
          comissaoPecas: acc.comissaoPecas + (l.pecasCalc.valorComissao ?? 0),
          maoObra: acc.maoObra + l.maoObra,
          comissaoMaoObra: acc.comissaoMaoObra + (l.maoObraCalc.valorComissao ?? 0),
          bonificacoes: acc.bonificacoes + l.bonificacoes,
          salario: acc.salario + (l.salario ?? 0),
          dsr: acc.dsr + (l.dsr ?? 0),
          total: acc.total + l.total,
        }),
        {
          pecas: 0,
          comissaoPecas: 0,
          maoObra: 0,
          comissaoMaoObra: 0,
          bonificacoes: 0,
          salario: 0,
          dsr: 0,
          total: 0,
        }
      ),
    [rows]
  );

  const [bonifAberta, setBonifAberta] = useState<string | null>(null);
  const categoriaBonif = (x: BonificacaoProdutoResultado) => {
    if ((x.descricao || '').toLowerCase().includes('bateria')) return 'Bateria Honda';
    const t = `${x.descricao || ''} ${x.codigo}`.toLowerCase();
    if (t.includes('capacete')) return 'Limpeza Capacete (por descrição)';
    if (t.includes('pro honda')) return 'Pro Honda';
    if (t.includes('staff')) return 'Staff';
    if (t.includes('pneu')) return 'Bonificação extra — Pneus';
    if (t.includes('acess')) return 'Bonificação extra — Acessórios';
    return 'Staff / Pro Honda';
  };
  const fmtQtd = (q: number) =>
    Number.isInteger(q) ? String(q) : q.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

  return (
    <table className="w-full min-w-[1120px] text-left text-xs">
      <thead>
        <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
          <th className="py-2.5 pr-4">{roleLabel}</th>
          <th className="py-2.5 pr-3">Metas (peças / M.O. / total)</th>
          <th className="py-2.5 pr-3">Peças / comissão</th>
          <th className="py-2.5 pr-3">Mão de obra / comissão</th>
          <th className="py-2.5 pr-3">Bonificações</th>
          <th className="py-2.5 pr-3 text-right">Salário</th>
          <th className="py-2.5 pr-3 text-right">DSR</th>
          <th className="py-2.5 text-right">Total</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((l) => {
          const pendingParts: string[] = [];
          if (l.semMeta) pendingParts.push('meta');
          if (l.semPercentual) pendingParts.push('percentual');
          if (l.salario == null) pendingParts.push('salário');
          if (l.dsr == null) pendingParts.push('DSR');
          return (
            <tr key={l.consultor} className="align-top hover:bg-slate-50/70">
              <td className="py-3 pr-4">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <StaffAvatar name={l.consultor} roleLabel={roleLabel} size="sm" />
                  <span>{l.consultor}</span>
                </div>
                {l.incompleto && (
                  <div className="mt-1 text-[11px] font-semibold text-amber-700">
                    pendente: definir {pendingParts.join('/')} no Gestor
                  </div>
                )}
              </td>
              <td className="py-3 pr-3 tabular-nums text-[11px] leading-relaxed">
                <div>
                  <span className="text-slate-500">Peças: </span>
                  {l.semMetaPecas ? (
                    <span className="font-semibold text-amber-700">sem meta / pendente</span>
                  ) : (
                    <span className="font-semibold text-slate-800">{fmtBRL(l.metaPecas)}</span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500">M.O.: </span>
                  {l.semMetaMaoObra ? (
                    <span className="font-semibold text-amber-700">sem meta / pendente</span>
                  ) : (
                    <span className="font-semibold text-slate-800">{fmtBRL(l.metaMaoObra)}</span>
                  )}
                </div>
                <div className="font-bold text-slate-900">Total: {fmtBRL(l.metaTotal)}</div>{l.metaTotal != null && l.metaTotal > 0 ? (() => { const metaTotal = l.metaTotal; const feito = l.pecas + l.maoObra; const pct = Math.min(100, Math.max(0, (feito / metaTotal) * 100)); const falta = Math.max(0, metaTotal - feito); const circ = 2 * Math.PI * 16; return (<div className="mt-2 flex items-center gap-2"><span className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center"><svg viewBox="0 0 40 40" className="h-11 w-11 -rotate-90"><circle cx="20" cy="20" r="16" fill="none" stroke="#e2e8f0" strokeWidth="5" /><circle cx="20" cy="20" r="16" fill="none" stroke={pct >= 100 ? '#059669' : '#0ea5e9'} strokeWidth="5" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ - (circ * pct) / 100} /></svg><span className="absolute text-[10px] font-extrabold text-slate-800">{pct.toFixed(0)}%</span></span><span className="text-[11px] leading-snug text-slate-600">{pct >= 100 ? <strong className="text-emerald-700">Meta batida! 🎉</strong> : <>Faltam <strong className="text-slate-900">{fmtBRL(falta)}</strong> pra meta</>}<span className="block">{fmtBRL(feito)} de {fmtBRL(metaTotal)}</span></span></div>); })() : null}
              </td>
              <td className="py-3 pr-3 tabular-nums">
                <div>{fmtBRL(l.pecas)}</div>
                <div
                  className={`text-[11px] ${
                    l.semMetaPecas || l.semPercentualPecas
                      ? 'font-semibold text-amber-700'
                      : 'text-slate-500'
                  }`}
                >
                  {l.semPercentualPecas
                    ? `${FAIXA_LABEL[l.pecasCalc.faixa]} · % pendente`
                    : `${FAIXA_LABEL[l.pecasCalc.faixa]} · ${l.pecasCalc.percentual ?? '—'}%`}
                </div>
                <b className="text-slate-900">{fmtBRL(l.pecasCalc.valorComissao)}</b>
              </td>
              <td className="py-3 pr-3 tabular-nums">
                <div>{fmtBRL(l.maoObra)}</div>
                <div
                  className={`text-[11px] ${
                    l.semMetaMaoObra || l.semPercentualMaoObra
                      ? 'font-semibold text-amber-700'
                      : 'text-slate-500'
                  }`}
                >
                  {l.semPercentualMaoObra
                    ? `${FAIXA_LABEL[l.maoObraCalc.faixa]} · % pendente`
                    : `${FAIXA_LABEL[l.maoObraCalc.faixa]} · ${l.maoObraCalc.percentual ?? '—'}%`}
                </div>
                <b className="text-slate-900">{fmtBRL(l.maoObraCalc.valorComissao)}</b>
              </td>
              <td className="py-3 pr-3 tabular-nums">
                <button type="button" title="Clique para ver o detalhamento da bonificação" onClick={() => setBonifAberta(bonifAberta === l.consultor ? null : l.consultor)} className="font-semibold text-slate-900 underline decoration-dotted underline-offset-4 hover:text-emerald-700">{fmtBRL(l.bonificacoes)}</button>{bonifAberta === l.consultor ? (<><button type="button" aria-label="Fechar detalhamento" className="fixed inset-0 z-40 cursor-default bg-slate-900/30" onClick={() => setBonifAberta(null)} /><span className="fixed left-1/2 top-1/2 z-50 block max-h-[85vh] w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xl"><span className="flex items-start justify-between gap-3"><strong className="text-base text-slate-900">Bonificação — {l.consultor}</strong><button type="button" aria-label="Fechar" onClick={() => setBonifAberta(null)} className="rounded-full bg-slate-100 px-2 py-0.5 text-sm font-bold text-slate-600">×</button></span><span className="mt-1 block text-xs text-slate-500">Referente a que foi vendido, quantas unidades e quanto vale cada uma:</span>{l.bp.filter((x) => x.qtd > 0).map((x, idx) => (<span key={x.codigo || normalizeKey(x.descricao) || String(idx)} className="mt-3 block rounded-lg bg-slate-50 p-3"><span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">{categoriaBonif(x)}</span><span className="mt-1 block font-semibold text-slate-800">{x.descricao || x.codigo}</span><span className="block text-xs text-slate-500">{x.codigo ? `Código: ${x.codigo}` : 'Sem código (por descrição)'}</span>{x.isFaixaBateria && (<span className="mt-0.5 block text-[11px] text-slate-500">Faixa mensal: &lt;10 un. = R$ 0 · 10–15 un. = R$ 3/un. · &gt;15 un. = R$ 5/un. (todas as un.)</span>)}<span className="mt-1 block text-sm text-slate-700">{fmtQtd(x.qtd)} un. × {x.valor == null ? 'em branco' : fmtBRL(x.valor)} por unidade = <strong>{fmtBRL(x.total)}</strong></span></span>))}{(l.bonificacaoExtraPneus || 0) > 0 ? (<span className="mt-3 block rounded-lg bg-slate-50 p-3"><span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Bonificação extra — Pneus</span><span className="mt-1 block font-semibold text-slate-800">Prêmio de maior vendedor de pneus</span><span className="mt-1 block text-sm text-slate-700">1 prêmio × {fmtBRL(l.bonificacaoExtraPneus)} = <strong>{fmtBRL(l.bonificacaoExtraPneus)}</strong></span></span>) : null}{(l.bonificacaoExtraAcessorios || 0) > 0 ? (<span className="mt-3 block rounded-lg bg-slate-50 p-3"><span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Bonificação extra — Acessórios</span><span className="mt-1 block font-semibold text-slate-800">Prêmio de maior vendedor de acessórios</span><span className="mt-1 block text-sm text-slate-700">1 prêmio × {fmtBRL(l.bonificacaoExtraAcessorios)} = <strong>{fmtBRL(l.bonificacaoExtraAcessorios)}</strong></span></span>) : null}{!l.bp.some((x) => x.qtd > 0) && !(l.bonificacaoExtraPneus || 0) && !(l.bonificacaoExtraAcessorios || 0) && l.bonificacaoExtra ? (<span className="mt-3 block rounded-lg bg-slate-50 p-3"><span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Bonificação extra — Pneus/Acessórios</span><span className="mt-1 block text-sm text-slate-700">1 prêmio × {fmtBRL(l.bonificacaoExtra)} = <strong>{fmtBRL(l.bonificacaoExtra)}</strong></span></span>) : null}{!l.bp.some((x) => x.qtd > 0) && !l.bonificacaoExtra ? (<span className="mt-3 block text-sm text-slate-600">Sem bonificação neste período.</span>) : null}<span className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 text-sm"><span className="text-slate-600">Total da bonificação</span><strong className="text-base text-emerald-700">{fmtBRL(l.bonificacoes)}</strong></span></span></>) : null}
                <div className="hidden">
                  {l.bp
                    .filter((x) => x.qtd > 0)
                    .map(
                      (x) =>
                        `${x.codigo || x.descricao}: ${fmtQtd(x.qtd)} × ${
                          x.valor == null ? 'em branco' : fmtBRL(x.valor)
                        } = ${fmtBRL(x.total)}`
                    )
                    .join(' · ') || 'sem itens bonificados'}
                  {l.bonificacaoExtra ? ` · extra ${fmtBRL(l.bonificacaoExtra)}` : ''}
                </div>
              </td>
              <td className="py-3 pr-3 text-right tabular-nums">
                <div className="font-medium text-slate-800">{fmtBRL(l.salario)}</div>
                <div className="text-[10px] text-slate-500">
                  {l.salarioIndividual != null ? 'individual' : 'padrão'}
                </div>
              </td>
              <td className="py-3 pr-3 text-right tabular-nums">
                <div className="font-semibold text-slate-900">{fmtBRL(l.dsr)}</div>
                <div className="text-[11px] text-slate-500">
                  {fmtBRL(l.comissoes)} × {dsrPercentual ?? '—'}%
                </div>
              </td>
              <td className="py-3 text-right font-black text-slate-950 tabular-nums">
                {fmtBRL(l.total)}
              </td>
            </tr>
          );
        })}
      </tbody>
      {showFooterTotals && rows.length > 0 && (
        <tfoot>
          <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-slate-950 tabular-nums">
            <td className="py-3 pr-4">Total Geral ({rows.length})</td>
            <td className="py-3 pr-3 text-[11px] font-semibold text-slate-500">
              Por {roleLabel.toLowerCase()}
            </td>
            <td className="py-3 pr-3">
              <div>{fmtBRL(totais.pecas)}</div>
              <div className="text-[11px] font-semibold text-slate-600">
                Comissão: {fmtBRL(totais.comissaoPecas)}
              </div>
            </td>
            <td className="py-3 pr-3">
              <div>{fmtBRL(totais.maoObra)}</div>
              <div className="text-[11px] font-semibold text-slate-600">
                Comissão: {fmtBRL(totais.comissaoMaoObra)}
              </div>
            </td>
            <td className="py-3 pr-3">{fmtBRL(totais.bonificacoes)}</td>
            <td className="py-3 pr-3 text-right">{fmtBRL(totais.salario)}</td>
            <td className="py-3 pr-3 text-right">{fmtBRL(totais.dsr)}</td>
            <td className="py-3 text-right font-black">{fmtBRL(totais.total)}</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}

export default function ComissoesBonificacoesSection({
  rows,
  tecnicoRows = [],
  osRows = [],
  productRecords,
  filters,
  consultantScope,
  canManage, onMonthChange, monthOptions, mesesComDado, rowsPorMes,
}: {
  rows: any[];
  tecnicoRows?: any[];
  osRows?: any[];
  productRecords: any[];
  filters: any;
  consultantScope: any;
  canManage: boolean; onMonthChange?: (mes: string) => void; monthOptions?: Array<{ value: string; label: string }>; mesesComDado?: string[]; rowsPorMes?: Record<string, any[]>;
}) {
  const [cfg, setCfg] = useState<ComissoesConfig>(defaultComissoesConfig);
  const [staffProfiles, setStaffProfiles] = useState<StaffAliasSource[]>([]);
  const [status, setStatus] = useState('Carregando configurações salvas…');
  const [showOtherConsultants, setShowOtherConsultants] = useState(false);

  const restricted = !!consultantScope?.isRestricted;
  const aliases: string[] = consultantScope?.normalizedAliases || [];
  const inScope = (name: string) =>
    !restricted ||
    aliases.some((a) => sameConsultorName(name, a)) ||
    sameConsultorName(name, consultantScope?.consultantName || '');

  useEffect(() => {
    let active = true;
    const unsubProfiles = subscribeStaffProfiles((profiles) => {
      if (!active) return;
      setStaffProfiles(profiles);
    });
    const unsubTecPhotos = subscribeTecnicoPhotos(() => undefined);

    loadComissoesConfig()
      .then((c) => {
        if (!active) return;
        setCfg(c);
        setStatus('');
      })
      .catch(() => {
        if (!active) return;
        setStatus(
          'Não foi possível carregar as configurações salvas. Confira o login do Firebase/Gestor.'
        );
      });

    if (!hasFirebaseStaffSession(auth.currentUser)) {
      return () => {
        active = false;
        unsubProfiles();
        unsubTecPhotos();
      };
    }

    const unsub = onSnapshot(
      doc(db, 'internal_config', COMISSOES_CONFIG_DOC_ID),
      (snap) => {
        if (!active || !snap.exists()) return;
        setCfg(mergeConfig(snap.data()));
        setStatus('');
      },
      () => {
        // Mantém estado atual em erro transitório
      }
    );

    return () => {
      active = false;
      unsubProfiles();
      unsubTecPhotos();
      unsub();
    };
  }, []);

  const produtosPeriodo = useMemo(() => {
    const minDate = String(filters?.dataInicial || filters?.dateStart || '').trim();
    const maxDate = String(filters?.dataFinal || filters?.dateEnd || '').trim();
    return (productRecords || []).filter((p) => {
      const d = String(p.dateIso || '').slice(0, 10);
      if (minDate && d && d < minDate) return false;
      if (maxDate && d && d > maxDate) return false;
      return true;
    });
  }, [productRecords, filters]);

  const effectiveBonificacoes = useMemo(
    () => seedBonificacoes(cfg.bonificacoesProdutos, produtosPeriodo),
    [cfg.bonificacoesProdutos, produtosPeriodo]
  );

  const effectiveBonificacoesTecnico = useMemo(
    () =>
      seedBonificacoesTecnico(
        cfg.bonificacoesProdutosTecnico,
        produtosPeriodo,
        effectiveBonificacoes
      ),
    [cfg.bonificacoesProdutosTecnico, produtosPeriodo, effectiveBonificacoes]
  );

  const canonicalMap = useMemo(() => {
    const rawNames: string[] = [];
    for (const r of rows || []) {
      const n = String(r.nome || r.consultor || '').trim();
      if (n) rawNames.push(n);
    }
    for (const p of produtosPeriodo) {
      const n = String(p.consultant || '').trim();
      if (n) rawNames.push(n);
    }
    for (const k of Object.keys(cfg.metasPorConsultor || {})) {
      if (k) rawNames.push(k);
    }
    for (const n of cfg.consultoresAdicionados || []) {
      if (n) rawNames.push(n);
    }
    const groups = buildCanonicalConsultants(staffProfiles, rawNames, {
      includePrimaryDefaults: true,
    });
    const byAlias = new Map<string, CanonicalConsultant>();
    for (const g of groups) {
      byAlias.set(g.key, g);
      for (const a of g.aliases) byAlias.set(a, g);
    }
    return { groups, byAlias };
  }, [rows, produtosPeriodo, staffProfiles, cfg.metasPorConsultor, cfg.consultoresAdicionados]);

  const canonicalTecnicoMap = useMemo(() => {
    const rawNames: string[] = [];
    for (const r of tecnicoRows || []) {
      const n = String(r.nome || r.tecnico || '').trim();
      if (n) rawNames.push(n);
    }
    for (const r of osRows || []) {
      const tecs = splitUniqueTecnicoNames(String(r.cells?.tecnico || ''));
      for (const t of tecs) rawNames.push(t);
    }
    for (const k of Object.keys(cfg.metasPorTecnico || {})) {
      if (k) rawNames.push(k);
    }
    for (const n of cfg.tecnicosAdicionados || []) {
      if (n) rawNames.push(n);
    }
    const groups = buildCanonicalTecnicos(staffProfiles, rawNames);
    const byAlias = new Map<string, CanonicalConsultant>();
    for (const g of groups) {
      byAlias.set(g.key, g);
      for (const a of g.aliases) byAlias.set(a, g);
    }
    return { groups, byAlias };
  }, [tecnicoRows, osRows, staffProfiles, cfg.metasPorTecnico, cfg.tecnicosAdicionados]);

  const resolveCanonicalFrom = (
    mapInfo: { groups: CanonicalConsultant[]; byAlias: Map<string, CanonicalConsultant> },
    rawName: string
  ): CanonicalConsultant | null => {
    const trimmed = String(rawName || '').trim();
    const norm = normalizeKey(trimmed);
    if (!norm) return null;
    const exact = mapInfo.byAlias.get(norm);
    if (exact) return exact;
    const matches = mapInfo.groups.filter((g) =>
      g.aliases.some((alias) => sameConsultorName(alias, norm))
    );
    return matches.length === 1 ? matches[0] : null;
  };

  const consultores = useMemo(() => {
    const map = new Map<
      string,
      {
        consultor: string;
        key: string;
        aliases: string[];
        isPrimary: boolean;
        pecas: number;
        maoObra: number;
      }
    >();
    const ensure = (rawName: string) => {
      const canonical = resolveCanonicalFrom(canonicalMap, rawName);
      const label = canonical ? canonical.label : rawName;
      const key = canonical ? canonical.key : normalizeKey(rawName);
      const groupAliases = canonical ? canonical.aliases : [key];
      const isPrimary = Boolean(canonical?.isPrimary);
      if (isPersonExcluded({ key, aliases: groupAliases }, cfg.consultoresExcluidos)) {
        return null;
      }
      if (restricted && !groupAliases.some((a) => inScope(a)) && !inScope(label)) {
        return null;
      }
      let cur = map.get(key);
      if (!cur) {
        cur = { consultor: label, key, aliases: groupAliases, isPrimary, pecas: 0, maoObra: 0 };
        map.set(key, cur);
      }
      return cur;
    };

    for (const g of canonicalMap.groups) {
      if (g.isPrimary || (cfg.consultoresAdicionados || []).some((n) => g.aliases.includes(normalizeKey(n)))) {
        ensure(g.label);
      }
    }

    for (const r of rows || []) {
      const nome = String(r.nome || r.consultor || '').trim();
      if (!nome) continue;
      const cur = ensure(nome);
      if (!cur) continue;
      cur.pecas += Number(r.mercadorias || 0);
      cur.maoObra += Number(r.maoDeObra || 0);
    }
    for (const p of produtosPeriodo) {
      const nome = String(p.consultant || '').trim();
      if (!nome) continue;
      ensure(nome);
    }
    const order = new Map(canonicalMap.groups.map((g, i) => [g.key, i]));
    return [...map.values()].sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      const ai = order.get(a.key);
      const bi = order.get(b.key);
      if (ai !== undefined && bi !== undefined) return ai - bi;
      return a.consultor.localeCompare(b.consultor, 'pt-BR');
    });
  }, [
    rows,
    produtosPeriodo,
    canonicalMap,
    cfg.consultoresExcluidos,
    cfg.consultoresAdicionados,
    restricted,
    aliases.join('|'),
  ]);

  const tecnicos = useMemo(() => {
    const map = new Map<
      string,
      {
        tecnico: string;
        key: string;
        aliases: string[];
        pecas: number;
        maoObra: number;
      }
    >();
    const ensure = (rawName: string) => {
      const canonical = resolveCanonicalFrom(canonicalTecnicoMap, rawName);
      const label = canonical ? canonical.label : rawName;
      const key = canonical ? canonical.key : normalizeKey(rawName);
      const groupAliases = canonical ? canonical.aliases : [key];
      if (isPersonExcluded({ key, aliases: groupAliases }, cfg.tecnicosExcluidos)) {
        return null;
      }
      let cur = map.get(key);
      if (!cur) {
        cur = { tecnico: label, key, aliases: groupAliases, pecas: 0, maoObra: 0 };
        map.set(key, cur);
      }
      return cur;
    };

    for (const r of tecnicoRows || []) {
      const nome = String(r.nome || r.tecnico || '').trim();
      if (!nome) continue;
      const cur = ensure(nome);
      if (!cur) continue;
      cur.pecas += Number(r.mercadorias || 0);
      cur.maoObra += Number(r.maoDeObra || 0);
    }
    for (const g of canonicalTecnicoMap.groups) {
      ensure(g.label);
    }
    return [...map.values()].sort((a, b) => a.tecnico.localeCompare(b.tecnico, 'pt-BR'));
  }, [tecnicoRows, canonicalTecnicoMap, cfg.tecnicosExcluidos]);

  const osToTecnicos = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const row of osRows || []) {
      const osKey = String(row.cells?.numeroOs || '').trim().toUpperCase();
      const tecRaw = String(row.cells?.tecnico || '').trim();
      if (!osKey || !tecRaw) continue;
      const names = splitUniqueTecnicoNames(tecRaw);
      if (names.length > 0) map.set(osKey, names);
    }
    return map;
  }, [osRows]);

  const vendasCategoria = (cat: 'pneus' | 'acessorios') => {
    const map = new Map<string, { consultor: string; valor: number }>();
    for (const p of produtosPeriodo) {
      const c = String(p.category || '').toLowerCase();
      const ok = cat === 'pneus' ? c === 'pneus' : c.includes('acessorio') || c === 'boutique';
      if (!ok) continue;
      const nome = String(p.consultant || '').trim();
      if (!nome) continue;
      const canonical = resolveCanonicalFrom(canonicalMap, nome);
      const k = canonical ? canonical.key : normalizeKey(nome);
      const label = canonical ? canonical.label : nome;
      const cur = map.get(k) || { consultor: label, valor: 0 };
      cur.valor += Number(p.totalValue ?? p.grossValue ?? p.netValue ?? 0);
      map.set(k, cur);
    }
    return [...map.values()];
  };

  const mesRelatorio = filters.mes && /^[0-9]{4}-[0-9]{2}$/.test(filters.mes) ? filters.mes : String(filters.dataInicial || filters.dataFinal || '').slice(0, 7);
  const metasRelatorio = resolverMetasDoMes(cfg, mesRelatorio);
  const extraPneus = rankingExtra(vendasCategoria('pneus'), metasRelatorio.extraPneus);
  const extraAcess = rankingExtra(vendasCategoria('acessorios'), metasRelatorio.extraAcessorios);

  const matchesConsultorRow = (p: any, consultor: string, groupAliases: string[]) => {
    const pName = String(p.consultant || '').trim();
    const pCanonical = resolveCanonicalFrom(canonicalMap, pName);
    if (pCanonical) {
      return (
        pCanonical.key === normalizeKey(consultor) ||
        pCanonical.aliases.some((a) => groupAliases.includes(a))
      );
    }
    return (
      sameConsultorName(pName, consultor) ||
      groupAliases.some((a) => sameConsultorName(pName, a))
    );
  };

  const bonusProdutoConsultor = (consultor: string, groupAliases: string[]) =>
    calcularBonificacoesProdutosConsultor(effectiveBonificacoes, produtosPeriodo, (p) =>
      matchesConsultorRow(p, consultor, groupAliases)
    );

  const bonusProdutoTecnico = (tecnicoKey: string, tecnicoLabel: string, groupAliases: string[]) =>
    calcularBonificacoesProdutosTecnico(effectiveBonificacoesTecnico, produtosPeriodo, (p) => {
      const docNum = String(p.documentNumber || '').trim().toUpperCase();
      const matchedTecs = docNum ? osToTecnicos.get(docNum) : undefined;
      if (matchedTecs && matchedTecs.length > 0) {
        const share = matchedTecs.length;
        const matchesThisTec = matchedTecs.some((tName) => {
          const c = resolveCanonicalFrom(canonicalTecnicoMap, tName);
          if (c) return c.key === tecnicoKey;
          return (
            sameConsultorName(tName, tecnicoLabel) ||
            groupAliases.some((a) => sameConsultorName(tName, a))
          );
        });
        return matchesThisTec ? 1 / share : 0;
      }

      // Fallback seguro quando não há vínculo de O.S.: só atribui se corresponder exclusivamente ao técnico.
      const seller = String(p.consultant || '').trim();
      if (!seller) return 0;
      const matchedCons = resolveCanonicalFrom(canonicalMap, seller);
      if (matchedCons) return 0;
      const matchedTec = resolveCanonicalFrom(canonicalTecnicoMap, seller);
      return matchedTec && matchedTec.key === tecnicoKey ? 1 : 0;
    });

  const linhasConsultores: CalculatedRow[] = consultores.map((c) => {
    const bp = bonusProdutoConsultor(c.consultor, c.aliases);
    const extra =
      (extraPneus.vencedor &&
      (sameConsultorName(extraPneus.vencedor, c.consultor) ||
        c.aliases.some((a) => sameConsultorName(extraPneus.vencedor!, a)))
        ? metasRelatorio.extraPneus.premio ?? 0
        : 0) +
      (extraAcess.vencedor &&
      (sameConsultorName(extraAcess.vencedor, c.consultor) ||
        c.aliases.some((a) => sameConsultorName(extraAcess.vencedor!, a)))
        ? metasRelatorio.extraAcessorios.premio ?? 0
        : 0);
    return {
      ...calcularLinha(
        {
          consultor: c.consultor,
          pecas: c.pecas,
          maoObra: c.maoObra,
          bonificacaoProdutos: bp.reduce((s, x) => s + x.total, 0),
          bonificacaoExtra: extra,
        },
        cfg,
        c.aliases, mesRelatorio
      ),
      bp,
      bonificacaoExtraPneus: extraPneus.vencedor && (sameConsultorName(extraPneus.vencedor, c.consultor) || c.aliases.some((a) => sameConsultorName(extraPneus.vencedor!, a))) ? metasRelatorio.extraPneus.premio ?? 0 : 0, bonificacaoExtraAcessorios: extraAcess.vencedor && (sameConsultorName(extraAcess.vencedor, c.consultor) || c.aliases.some((a) => sameConsultorName(extraAcess.vencedor!, a))) ? metasRelatorio.extraAcessorios.premio ?? 0 : 0, isPrimary: c.isPrimary,
    };
  });

  const linhasTecnicos: CalculatedRow[] = tecnicos.map((t) => {
    const bp = bonusProdutoTecnico(t.key, t.tecnico, t.aliases);
    return {
      ...calcularLinhaTecnico(
        {
          consultor: t.tecnico,
          pecas: t.pecas,
          maoObra: t.maoObra,
          bonificacaoProdutos: bp.reduce((s, x) => s + x.total, 0),
          bonificacaoExtra: 0,
        },
        cfg,
        t.aliases, mesRelatorio
      ),
      bp,
      isPrimary: true,
    };
  });

  const otherConsultantsCount = linhasConsultores.filter((l) => !l.isPrimary).length;
  const consultoresVisiveis =
    restricted || showOtherConsultants
      ? linhasConsultores
      : linhasConsultores.filter((l) => l.isPrimary);

  const mesBaseDash = filters.mes && /^\d{4}-\d{2}$/.test(filters.mes) ? filters.mes : new Date().toISOString().slice(0, 7); const mesesDashboard = Array.from({ length: 6 }, (_, i) => { const [yy, mm] = mesBaseDash.split('-').map(Number); const d = new Date(yy, mm - 1 - (5 - i), 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }); const mesDeData = (s: any) => { const t = String(s || ''); const iso = t.match(/^(\d{4})-(\d{2})/); if (iso) return `${iso[1]}-${iso[2]}`; const br = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/); return br ? `${br[3]}-${br[2]}` : ''; }; const dashboard6 = mesesDashboard.map((mes) => { const osMes = osRows.filter((o: any) => getVendaReferenciaMonth(o) === mes); const prodMes = productRecords.filter((p: any) => mesDeData(p.dateIso || p.data) === mes); const temDado = osMes.length > 0 || prodMes.length > 0; const vendasExtraMes = (extraCfg: any) => consultoresVisiveis.map((l) => ({ consultor: l.consultor, valor: prodMes.filter((p: any) => (extraCfg.codigos || []).map((c: string) => normalizeCode(c)).includes(normalizeCode(p.productCode)) && sameConsultorName(p.consultant || '', l.consultor)).reduce((s: number, p: any) => s + Number(p.totalValue || 0), 0) })); const extraPneusMes = rankingExtra(vendasExtraMes(resolverMetasDoMes(cfg, mes).extraPneus), resolverMetasDoMes(cfg, mes).extraPneus); const extraAcessMes = rankingExtra(vendasExtraMes(resolverMetasDoMes(cfg, mes).extraAcessorios), resolverMetasDoMes(cfg, mes).extraAcessorios); const porConsultor = consultoresVisiveis.map((l) => { const nome = l.consultor; const perfMes = (rowsPorMes?.[mes] || []).find((r: any) => sameConsultorName(r.consultor || r.nome || '', nome)); const pecas = Number(perfMes?.mercadorias ?? perfMes?.pecas ?? 0); const maoObra = Number(perfMes?.maoDeObra ?? perfMes?.maoObra ?? 0); const cMeta = consultores.find((c) => c.consultor === nome); const bpMesList = calcularBonificacoesProdutosConsultor(effectiveBonificacoes, prodMes, (p: any) => matchesConsultorRow(p, nome, cMeta?.aliases || [])); const bpMes = bpMesList.reduce((s, x) => s + x.total, 0); const extraMes = (extraPneusMes.vencedor && sameConsultorName(extraPneusMes.vencedor, nome) ? resolverMetasDoMes(cfg, mes).extraPneus.premio ?? 0 : 0) + (extraAcessMes.vencedor && sameConsultorName(extraAcessMes.vencedor, nome) ? metasRelatorio.extraAcessorios.premio ?? 0 : 0); const linha: any = calcularLinha({ consultor: nome, pecas, maoObra, bonificacaoProdutos: bpMes, bonificacaoExtra: extraMes } as any, cfg, cMeta?.aliases || [], mes as any); return { nome, pecas, maoObra, comissao: (linha.pecasCalc?.valorComissao || 0) + (linha.maoObraCalc?.valorComissao || 0), bonificacao: bpMes + extraMes, comissaoPecas: linha.pecasCalc?.valorComissao || 0, comissaoMaoObra: linha.maoObraCalc?.valorComissao || 0, bonifStaff: bpMes, extraPneus: extraPneusMes.vencedor && sameConsultorName(extraPneusMes.vencedor, nome) ? resolverMetasDoMes(cfg, mes).extraPneus.premio : 0, extraAcessorios: extraAcessMes.vencedor && sameConsultorName(extraAcessMes.vencedor, nome) ? metasRelatorio.extraAcessorios.premio : 0, aptoPneus: (extraPneusMes.aptos || []).some((a: any) => sameConsultorName(a?.consultor || a?.nome || String(a || ''), nome)), aptoAcessorios: (extraAcessMes.aptos || []).some((a: any) => sameConsultorName(a?.consultor || a?.nome || String(a || ''), nome)), dsr: linha.dsr || 0, total: linha.total || 0 }; }); const total = porConsultor.reduce((acc: any, c: any) => ({ pecas: acc.pecas + c.pecas, maoObra: acc.maoObra + c.maoObra, comissao: acc.comissao + c.comissao, bonificacao: acc.bonificacao + c.bonificacao, dsr: acc.dsr + c.dsr, total: acc.total + c.total }), { pecas: 0, maoObra: 0, comissao: 0, bonificacao: 0, dsr: 0, total: 0 }); return { mes, temDado, porConsultor, total }; }); const maxDashTotal = Math.max(1, ...dashboard6.map((d) => d.total.total)); const RankingCard = ({
    titulo,
    dados,
    extra,
  }: {
    titulo: string;
    dados: ReturnType<typeof rankingExtra>;
    extra: ComissoesConfig['extraPneus'];
  }) => (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-slate-900">Bonificação extra — {titulo}</h3>
        <span className="text-xs text-slate-500 tabular-nums">
          Meta: <b>{fmtBRL(extra.meta)}</b> · Prêmio: <b>{fmtBRL(extra.premio)}</b>
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Apto quem vender pelo menos a meta. Ganha somente o maior vendedor apto da categoria (fora do DSR).
      </p>
      {dados.empate && (
        <p className="mt-2.5 text-xs font-semibold text-amber-700">
          Empate entre aptos no maior valor: prêmio não atribuído até desempatar.
        </p>
      )}
      <p className="mt-2.5 text-xs text-slate-700">
        Vencedor: <b>{dados.vencedor || '—'}</b> · Aptos: <b>{dados.aptos.length}</b>
      </p>
      <ol className="mt-2.5 space-y-1.5 text-xs">
        {dados.ranking
          .filter((r) => !restricted || inScope(r.consultor))
          .map((r, idx) => (
            <li
              key={r.consultor}
              className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 last:border-b-0"
            >
              <span className="flex min-w-0 items-center gap-2 text-slate-800">
                <span className="font-semibold text-slate-400 tabular-nums">{idx + 1}.</span>
                <StaffAvatar name={r.consultor} roleLabel="Consultor" size="xs" />
                <span className="truncate font-medium">{r.consultor}</span>
                {r.apto && (
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    apto
                  </span>
                )}
                {r.vencedor && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                    vencedor
                  </span>
                )}
              </span>
              <b className="shrink-0 text-slate-900 tabular-nums">{fmtBRL(r.valor)}</b>
            </li>
          ))}
        {dados.ranking.filter((r) => !restricted || inScope(r.consultor)).length === 0 && (
          <li className="py-2 text-slate-400">Nenhuma venda registrada nesta categoria no período.</li>
        )}
      </ol>
      {restricted && (
        <p className="mt-2 text-[11px] text-slate-500">
          Consultor visualiza somente a própria linha; vencedor e quantidade de aptos são exibidos.
        </p>
      )}
    </div>
  );

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900">
              Comissões, Bonificações e Metas — Resultado
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Resultado calculado automaticamente a partir das vendas de O.S. e produtos importados no período selecionado.{' '}
              {canManage
                ? 'Salários, metas individuais, percentuais e tabelas de bonificação Staff (Consultores e Técnicos) são configurados no Gestor Rodaleve.'
                : 'Consultor visualiza apenas o próprio resultado.'}
            </p>
            <p className="mt-2 text-xs text-slate-700">
              <b>Fórmula:</b> DSR = (comissão peças + comissão mão de obra) &times; {cfg.dsrPercentual ?? 16}% &middot;{' '}
              <b>Bonificações fora do DSR</b> &middot;{' '}
              <b>Total = salário + comissões + bonificações + DSR</b>
            </p>
          </div>
          {canManage && (
            <a
              href="/gestor?tab=comissoes"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              Configurar no Gestor
            </a>
          )}
        </div>
        {status && <p className="mt-2 text-xs font-medium text-slate-600">{status}</p>}

        {/* Resumo somente leitura das regras vigentes */}
        <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Salário padrão</div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {fmtBRL(cfg.salarioAtual)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">DSR vigente</div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {cfg.dsrPercentual == null ? '—' : `${cfg.dsrPercentual}%`}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Metas e percentuais</div>
            <div className="mt-0.5 font-bold text-slate-900">
              Separados por função (Consultores e Técnicos)
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RankingCard titulo="Pneus" dados={extraPneus} extra={metasRelatorio.extraPneus} />
        <RankingCard titulo="Acessórios" dados={extraAcess} extra={metasRelatorio.extraAcessorios} />
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white/80 p-5 text-zinc-900 shadow-sm backdrop-blur dark:border-zinc-700/60 dark:bg-zinc-900/70 dark:text-white"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-base font-bold">Comissões por mês — comparativo dos últimos 6 meses</h3><p className="text-xs text-slate-300">Só dados importados. Mês sem dado aparece como “sem dado”, sem estimativa.</p></div><label className="flex items-center gap-2 text-sm font-semibold">Mês <select aria-label="Selecionar mês das comissões" className="rounded-xl border border-white/30 bg-white px-3 py-2 text-sm font-semibold text-slate-900" value={filters.mes || mesBaseDash} onChange={(e) => onMonthChange?.(e.target.value)}>{(monthOptions?.length ? monthOptions : mesesDashboard.map((mes) => ({ value: mes, label: mes }))).map((m) => (<option key={m.value} value={m.value}>{m.label}{mesesComDado && !mesesComDado.includes(m.value) ? ' (sem dado)' : ''}</option>))}</select></label></div><div className="mt-5 grid grid-cols-6 items-end gap-2 sm:gap-3">{dashboard6.map((d) => (<div key={d.mes} className="flex flex-col items-center gap-1"><span className="text-[10px] font-semibold text-red-700 dark:text-red-300 sm:text-xs">{d.temDado ? fmtBRL(d.total.total) : 'sem dado'}</span><div className="flex h-28 w-full items-end rounded-lg bg-zinc-100 dark:bg-white/10 p-1"><div className={d.temDado ? 'w-full rounded-md bg-red-600' : 'w-full rounded-md bg-slate-600'} style={{ height: `${d.temDado ? Math.max(6, (d.total.total / maxDashTotal) * 100) : 4}%` }} /></div><span className="text-[10px] font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-300 sm:text-xs">{d.mes.slice(5)}/{d.mes.slice(2, 4)}</span></div>))}</div><div className="mt-5 overflow-x-auto rounded-xl bg-white text-slate-800"><table className="w-full min-w-[720px] text-sm tabular-nums"><thead><tr className="bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Mês</th><th className="px-3 py-2 text-right">Peças</th><th className="px-3 py-2 text-right">Mão de obra</th><th className="px-3 py-2 text-right">Comissão</th><th className="px-3 py-2 text-right">Bonificação</th><th className="px-3 py-2 text-right">DSR</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2 text-right">Variação</th></tr></thead><tbody>{dashboard6.map((d, i) => { const ant = i > 0 ? dashboard6[i - 1] : null; const variacao = ant?.temDado && d.temDado && ant.total.total ? ((d.total.total - ant.total.total) / ant.total.total) * 100 : null; return (<tr key={d.mes} className="border-t border-slate-100"><td className="px-3 py-2 font-semibold">{d.mes.slice(5)}/{d.mes.slice(0, 4)}{d.temDado ? '' : ' · sem dado'}</td><td className="px-3 py-2 text-right">{d.temDado ? fmtBRL(d.total.pecas) : '—'}</td><td className="px-3 py-2 text-right">{d.temDado ? fmtBRL(d.total.maoObra) : '—'}</td><td className="px-3 py-2 text-right">{d.temDado ? fmtBRL(d.total.comissao) : '—'}</td><td className="px-3 py-2 text-right">{d.temDado ? fmtBRL(d.total.bonificacao) : '—'}</td><td className="px-3 py-2 text-right">{d.temDado ? fmtBRL(d.total.dsr) : '—'}</td><td className="px-3 py-2 text-right font-bold text-emerald-700">{d.temDado ? fmtBRL(d.total.total) : 'sem dado'}</td><td className="px-3 py-2 text-right font-semibold">{variacao == null ? '—' : `${variacao >= 0 ? '▲ +' : '▼ '}${variacao.toFixed(1).replace('.', ',')}%`}</td></tr>); })}</tbody></table></div><div className="mt-4 overflow-x-auto rounded-xl bg-zinc-100 dark:bg-white/10 p-3"><p className="mb-2 text-xs font-bold uppercase tracking-wide text-red-700 dark:text-red-300">Detalhe por consultor em cada mês (faturado, comissões, bonificações, DSR e total)</p><table className="w-full min-w-[640px] text-sm tabular-nums"><thead><tr className="text-left text-xs uppercase tracking-wide text-slate-300"><th className="py-1 pr-3">Consultor</th>{dashboard6.map((d) => (<th key={d.mes} className="py-1 pr-3 text-right">{d.mes.slice(5)}/{d.mes.slice(2, 4)}</th>))}</tr></thead><tbody>{consultoresVisiveis.map((l) => (<tr key={l.consultor} className="border-t border-white/10"><td className="py-1.5 pr-3 font-semibold">{l.consultor}</td>{dashboard6.map((d) => { const c = d.porConsultor.find((x: any) => x.nome === l.consultor); return (<td key={d.mes} className="min-w-44 py-2 pr-3 align-top text-right text-[11px] leading-5">{d.temDado && c ? (<div><div>Peças faturadas: <b>{fmtBRL(c.pecas)}</b></div><div>Comissão peças: {fmtBRL(c.comissaoPecas)}</div><div>Serviço/mão de obra faturado: <b>{fmtBRL(c.maoObra)}</b></div><div>Comissão mão de obra: {fmtBRL(c.comissaoMaoObra)}</div><div>Bonificação Staff/Pro Honda: {fmtBRL(c.bonifStaff)}</div><div>Extra Pneus: {(c.extraPneus ?? 0) > 0 ? fmtBRL(c.extraPneus) + ' (vencedor)' : c.aptoPneus ? 'apto, sem prêmio' : '—'}</div><div>Extra Acessórios: {(c.extraAcessorios ?? 0) > 0 ? fmtBRL(c.extraAcessorios) + ' (vencedor)' : c.aptoAcessorios ? 'apto, sem prêmio' : '—'}</div><div>DSR: {fmtBRL(c.dsr)}</div><div className="mt-1 border-t border-zinc-200 pt-1 font-bold text-red-700 dark:border-zinc-700 dark:text-red-300">Total: {fmtBRL(c.total)}</div></div>) : 'sem dado'}</td>); })}</tr>))}</tbody></table></div></div>{/* Consultores */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-slate-900">
            {restricted ? 'Seu resultado no período (Consultor)' : 'Consultores'}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {!restricted && otherConsultantsCount > 0 && (
              <button
                type="button"
                aria-expanded={showOtherConsultants}
                onClick={() => setShowOtherConsultants((prev) => !prev)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                {showOtherConsultants
                  ? 'Ocultar outros consultores'
                  : 'Mostrar outros consultores'}
              </button>
            )}
            <span className="text-xs text-slate-500 tabular-nums">
              {consultoresVisiveis.length} consultor(es)
            </span>
          </div>
        </div>

        {!consultoresVisiveis.length ? (
          <p className="text-xs text-slate-500">
            Nenhum consultor encontrado no período importado/filtrado.
          </p>
        ) : (
          <ResultadoTable
            rows={consultoresVisiveis}
            roleLabel="Consultor"
            dsrPercentual={cfg.dsrPercentual}
            showFooterTotals={!restricted}
          />
        )}
      </div>

      {/* Técnicos */}
      {!restricted && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900">Técnicos</h3>
              <p className="text-[11px] text-slate-500">
                Usa metas, salários, percentuais e tabela Staff próprios do técnico (sem assumir valores do consultor).
              </p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {linhasTecnicos.length} técnico(s)
            </span>
          </div>

          {!linhasTecnicos.length ? (
            <p className="text-xs text-slate-500">
              Nenhum técnico encontrado no período importado/filtrado.
            </p>
          ) : (
            <ResultadoTable
              rows={linhasTecnicos}
              roleLabel="Técnico"
              dsrPercentual={cfg.dsrPercentual}
              showFooterTotals
            />
          )}
        </div>
      )}
    </section>
  );
}
