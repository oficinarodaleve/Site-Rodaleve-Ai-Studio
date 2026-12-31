import React, { useEffect, useMemo, useState } from 'react';
import { LocalExcelImportSection } from '../internal/LocalExcelImportSection';
import { loadSharedTabImportState, subscribeSharedTabImport } from '../../utils/sharedSpreadsheetStore';
import { adaptImportedRowsToBoxOrders } from '../../utils/localSpreadsheetAdapters';
import { formatSpreadsheetDateBR } from '../../utils/localSpreadsheetImport';
import { doesValueMatchConsultantAliases, isDefaultConsultantName } from '../../utils/consultantScope';
import {
  comissaoDaFaixa,
  getMetasDoConsultor,
  normalizeKey,
  type ComissoesConfig,
} from '../../utils/comissoesBonificacoes';
import { fmtBRL, loadComissoesConfig, sameConsultor } from './ComissoesBonificacoesSection';
import { getUnitLabel, normalizeUnitId, type UnitId } from '../../utils/units';
import { StaffAvatar } from '../internal/StaffAvatar';

function formatDateOnlyBR(raw: unknown): string {
  const txt = String(raw || '').trim();
  if (!txt || txt === '—') return '—';
  const isoOnly = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(txt);
  if (isoOnly) {
    return `${isoOnly[3]}/${isoOnly[2]}/${isoOnly[1]}`;
  }
  const formatted = formatSpreadsheetDateBR(txt);
  if (!formatted || formatted === '—') return '—';
  return formatted.split(' ')[0] || '—';
}

function parseDateOnlyBR(raw: unknown): Date | null {   const txt = formatDateOnlyBR(raw);   const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt);   if (!m) return null;   const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));   return Number.isNaN(d.getTime()) ? null : d; } function fmtDateBR(d: Date): string { return d.toLocaleDateString('pt-BR'); } function normalizeOsNumero(raw: unknown): string {   return String(raw ?? '').replace(/\D/g, '').replace(/^0+/, ''); } function extrairNumerosOs(lista: any[]): string[] {   const out = new Set<string>();   for (const r of lista || []) {     if (!r || typeof r !== 'object') continue;     for (const [k, v] of Object.entries(r)) {       const key = normalizeKey(k);       if (key === 'os' || key === 'nos' || key.includes('ordem') || key.includes('numeroos') || key === 'numero' || (key.endsWith('os') && key.length <= 6)) {         const n = normalizeOsNumero(v);         if (n.length >= 3) out.add(n);       }     }   }   return [...out]; } export default function OsEmAbertoSection({
  rows,
  consultantScope,
  canManage,
  currentUser,
  firebaseAuthenticated,
  unit,
}: {
  rows: any[];
  consultantScope: any;
  canManage: boolean;
  currentUser: any;
  firebaseAuthenticated: boolean;
  unit?: UnitId;
}) {
  const resolvedUnit = normalizeUnitId(unit);
  const unitLabel = getUnitLabel(resolvedUnit);
  const [orders, setOrders] = useState<any[]>([]);
  const [cfg, setCfg] = useState<ComissoesConfig | null>(null);
  const [info, setInfo] = useState(''); const [relatorioNumeros, setRelatorioNumeros] = useState<string[]>([]); const [periodoCopiado, setPeriodoCopiado] = useState(false); const [colFilters, setColFilters] = useState<Record<string, string>>({}); const osColValue = (o: any, label: string) => { const m: any = { 'Situação': o.situacao, 'Emissão': o.dataAbertura || o.emissao, 'Entrega': o.dataEntrega || o.entrega, 'Nº OS': o.os || o.numeroOS || o.numeroOs, 'Tipo': o.tipoOs || o.tipo, 'Pessoa': o.cliente, 'Modelo': o.modelo, 'Placa': o.placa, 'Chassi': o.chassi, 'Solicitação': o.solicitacao, 'Técnico': o.tecnico, 'TMO': o.tmo, 'Total Serviço': o.totalServico, 'Mercadoria': o.totalMercadoria, 'Valor': o.valorTotal }; return String(m[label] ?? ''); }; const normTxt = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); const passaColFilters = (o: any) => Object.entries(colFilters).every(([label, v]) => !v || normTxt(osColValue(o, label)).includes(normTxt(String(v)))); const [expandidos, setExpandidos] = useState<Record<string, boolean>>({}); const [showAllConsultantsOs, setShowAllConsultantsOs] = useState(false); const toggleExpandido = (nome: string) => setExpandidos((prev) => ({ ...prev, [nome]: !prev[nome] }));

  const reload = async () => {
    try {
      const st: any = await loadSharedTabImportState('osAberto', { unit: resolvedUnit });
      const all = adaptImportedRowsToBoxOrders(st?.rows || []);
      setOrders(all); try { const stRel: any = await loadSharedTabImportState('relatorio', { unit: resolvedUnit }); setRelatorioNumeros(extrairNumerosOs(stRel?.rows || [])); } catch { setRelatorioNumeros([]); }
      const fileLabel = String(st?.lastFileName || st?.fileName || '').trim();
      setInfo(
        fileLabel
          ? `Relatório O.S. em Aberto (${unitLabel}): ${fileLabel}`
          : all.length > 0
            ? `Relatório O.S. em Aberto (${unitLabel}) carregado (${all.length} registro(s)).`
            : `Nenhum relatório de O.S. em Aberto importado para ${unitLabel} ainda.`
      );
    } catch {
      setInfo(`Não foi possível carregar o relatório de O.S. em Aberto (${unitLabel}).`);
    }
  };

  useEffect(() => {
    setOrders([]);
    setRelatorioNumeros([]);
    setExpandidos({});
    reload();
    loadComissoesConfig().then(setCfg).catch(() => setCfg(null));
    const unsub = subscribeSharedTabImport('osAberto', () => reload(), { unit: resolvedUnit }); const unsubRel = subscribeSharedTabImport('relatorio', () => reload(), { unit: resolvedUnit });
    return () => {
      try {
        (unsub as any)?.(); (unsubRel as any)?.();
      } catch {
        // noop
      }
    };
  }, [resolvedUnit]);

  const restricted = !!consultantScope?.isRestricted;
  const abertas = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            !o.isFinalizada && !relatorioNumeros.some((n) => normalizeOsNumero(n) !== '' && normalizeOsNumero(n) === normalizeOsNumero(o.os || o.numeroOS || o.numeroOs)) &&
            (!restricted || doesValueMatchConsultantAliases(o.consultor, consultantScope))
        )
        .sort((a, b) => Number(b.valorTotal || 0) - Number(a.valorTotal || 0)),
    [orders, restricted, consultantScope, relatorioNumeros]
  );

  const valorDaOs = (o: any) => Number(o.valorTotal ?? ((Number(o.totalMercadoria) || 0) + (Number(o.totalServico) || 0))) || 0; const abertasComValor = abertas.filter((o: any) => valorDaOs(o) > 0 || !/REVISÃO DE ENTREGA/i.test(String(o.tipo || o.tipoOS || o.tipoOs || ''))); const abertasSemValor = abertas.length - abertasComValor.length; const alertaAbertas = useMemo(() => { const hoje = new Date(); hoje.setHours(0,0,0,0); const comData = abertasComValor.map((o:any)=>({o,d:parseDateOnlyBR(o.emissao)})).filter((x:any)=>!!x.d); if (!comData.length) return null; const maisAntiga = comData.reduce((a:any,b:any)=>(b.d<a.d?b:a), comData[0]); const idade = (d:Date)=>Math.floor((hoje.getTime()-d.getTime())/86400000); const relSet = new Set(relatorioNumeros); const jaNoRelatorio = abertasComValor.filter((o:any)=>{ const n=normalizeOsNumero(o.numero||o.os||o.id); return !!n && relSet.has(n); }); return { total: abertasComValor.length, maisAntigaData: maisAntiga.d as Date, idadeMaisAntiga: idade(maisAntiga.d), mais7: comData.filter((x:any)=>idade(x.d)>7).length, mais14: comData.filter((x:any)=>idade(x.d)>14).length, mais30: comData.filter((x:any)=>idade(x.d)>30).length, jaNoRelatorio, periodo: fmtDateBR(maisAntiga.d)+' a '+fmtDateBR(hoje) }; }, [abertas, relatorioNumeros]); const porConsultor = useMemo(() => {
    const map = new Map<string, any>();
    for (const o of abertas) {
      const nome = String(o.consultor || 'Sem consultor');
      const k = normalizeKey(nome);
      const cur = map.get(k) || { consultor: nome, qtd: 0, pecas: 0, maoObra: 0, falta: 0 };
      cur.qtd++;
      cur.pecas += Number(o.totalMercadoria || 0);
      cur.maoObra += Number(o.totalServico || 0);
      cur.falta += Number(
        o.valorTotal ?? Number(o.totalMercadoria || 0) + Number(o.totalServico || 0)
      );
      map.set(k, cur);
    }
    return [...map.values()].sort((a, b) => b.falta - a.falta);
  }, [abertas]);

  const potencial = (c: any) => {
    if (!cfg) return null;
    const atualPecas = (rows || [])
      .filter((r) => sameConsultor(String(r.nome || r.consultor || ''), c.consultor))
      .reduce((s, r) => s + Number(r.mercadorias || 0), 0);
    const atualMao = (rows || [])
      .filter((r) => sameConsultor(String(r.nome || r.consultor || ''), c.consultor))
      .reduce((s, r) => s + Number(r.maoDeObra || 0), 0);
    const metas = getMetasDoConsultor(cfg, c.consultor);
    const antes = [
      comissaoDaFaixa(atualPecas, metas.metaPecas, cfg.percentuaisPecas).valorComissao,
      comissaoDaFaixa(atualMao, metas.metaMaoObra, cfg.percentuaisMaoObra).valorComissao,
    ];
    const depois = [
      comissaoDaFaixa(atualPecas + c.pecas, metas.metaPecas, cfg.percentuaisPecas).valorComissao,
      comissaoDaFaixa(atualMao + c.maoObra, metas.metaMaoObra, cfg.percentuaisMaoObra).valorComissao,
    ];
    if ([...antes, ...depois].some((v) => v == null)) return null;
    const diff = depois[0]! + depois[1]! - (antes[0]! + antes[1]!);
    const fatorDsr = cfg.dsrPercentual == null ? 1 : 1 + cfg.dsrPercentual / 100; const atual = (antes[0]! + antes[1]!) * fatorDsr; const total = (depois[0]! + depois[1]!) * fatorDsr; return { atual, aumento: total - atual, total };
  };

  const totalFalta = abertas.reduce(
    (s, o) => s + Number(o.valorTotal ?? Number(o.totalServico || 0) + Number(o.totalMercadoria || 0)),
    0
  );

  const hojeBR = (() => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; })(); const resumoDe = (lista: any[]) => { const valorDe = (o: any) => Number(o.valorTotal ?? Number(o.totalServico || 0) + Number(o.totalMercadoria || 0)); const comValor = lista.filter((o) => valorDe(o) > 0); const datas = comValor.map((o) => { const s = String(o.emissao || ''); const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`; const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); return br ? s.slice(0, 10) : ''; }).filter(Boolean).sort((a, b) => a.slice(6).localeCompare(b.slice(6)) || a.slice(3, 5).localeCompare(b.slice(3, 5)) || a.slice(0, 2).localeCompare(b.slice(0, 2))); return { qtd: comValor.length, total: comValor.reduce((s, o) => s + valorDe(o), 0), periodo: datas.length ? `${datas[0]} até ${hojeBR}` : 'sem O.S. com valor', revisoes: lista.filter((o) => valorDe(o) <= 0 && String(o.tipo || '').toLowerCase().includes('revis')).length }; }; const resumoGeral = resumoDe(abertas); const groupedByConsultor = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const o of abertas) {
      const n = String(o.consultor || 'Sem consultor');
      if (!m.has(n)) m.set(n, []);
      m.get(n)!.push(o);
    }
    return Array.from(m.entries()).sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'pt-BR'));
  }, [abertas]);

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-500/40 dark:bg-amber-500/10">
        <h2 className="text-xl font-black text-zinc-900 dark:text-white">O.S. em Aberto</h2>
        <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-200">
          ⚠️ <b>Atenção: faturar quanto antes.</b> O.S. em aberto ainda não entrou no faturamento do
          período; ao faturar, ela aumenta a venda atual e pode aumentar a comissão atual (inclusive
          mudando a faixa da meta).
        </p>
        <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
          {orders.length > 0 && info === 'Nenhum relatório de O.S. em Aberto importado ainda.'
            ? `Relatório O.S. em Aberto carregado (${orders.length} registro(s)).`
            : info}
        </p>
        <p className="mt-3 text-lg text-zinc-900 dark:text-white">
          Falta faturar: <b>{fmtBRL(totalFalta)}</b> em <b>{abertasComValor.length}</b> O.S. com valor em aberto
          {restricted ? ' (somente as suas)' : ''}.
          {abertasSemValor > 0 && (
            <span className="mt-1 block text-xs font-normal opacity-80">
              + {abertasSemValor} O.S. de R$ 0,00 (revisões de entrega) em aberto — só informativo, continuam na lista abaixo.
            </span>
          )}
        </p>
      </div>

      {alertaAbertas && alertaAbertas.idadeMaisAntiga > 7 && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-400 dark:border-amber-500/40 bg-amber-100 dark:bg-amber-500/15 p-4 text-sm text-amber-950 dark:text-amber-100 shadow-sm"
        >
          <p className="font-bold">
            ⚠️ Em aberto desde {fmtDateBR(alertaAbertas.maisAntigaData)} ({alertaAbertas.idadeMaisAntiga} dias) — puxe um novo relatório a partir dessa data pra conferir se já faturaram.
          </p>
          <p className="mt-1 opacity-90">
            Mais de 7 dias: {alertaAbertas.mais7} · Mais de 14 dias: {alertaAbertas.mais14} · Mais de 30 dias: {alertaAbertas.mais30}
          </p>
          {alertaAbertas.jaNoRelatorio.length > 0 && (
            <p className="mt-1 font-semibold">
              ✅ {alertaAbertas.jaNoRelatorio.length} dessas O.S. já aparecem em Relatórios (possível faturamento):{' '}
              {alertaAbertas.jaNoRelatorio
                .slice(0, 10)
                .map((o: any) => String(o.numero || o.os || o.id))
                .join(', ')}
              {alertaAbertas.jaNoRelatorio.length > 10 ? '…' : ''}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span>
              Período sugerido pra exportar no Microwork: <strong>{alertaAbertas.periodo}</strong>
            </span>
            <button
              type="button"
              className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-black"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(alertaAbertas.periodo);
                  setPeriodoCopiado(true);
                } catch {
                  setPeriodoCopiado(false);
                }
              }}
            >
              {periodoCopiado ? 'Período copiado ✓' : 'Copiar período'}
            </button>
          </div>
        </div>
      )}
      <LocalExcelImportSection
        tabKey="osAberto"
        unit={resolvedUnit}
        canImport={canManage}
        canManageImport={canManage}
        firebaseAuthenticated={firebaseAuthenticated}
        currentUser={currentUser}
        onStateChange={() => reload()}
      >
        <div className="mb-3">
          <h3 className="font-bold">Importar relatório de O.S. em Aberto</h3>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Importe a planilha de O.S. em Aberto para acompanhamento das ordens pendentes e potencial de comissão.
          </p>
        </div>
      </LocalExcelImportSection>

      <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-zinc-900">
        <h3 className="mb-3 font-bold text-zinc-900 dark:text-white">Falta faturar por consultor</h3>
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-left text-zinc-500 dark:text-zinc-400">
              <th className="py-2 pr-3">Consultor</th>
              <th className="py-2 pr-3">O.S.</th>
              <th className="py-2 pr-3">Peças</th>
              <th className="py-2 pr-3">Mão de obra</th>
              <th className="py-2 pr-3">Falta faturar</th>
              <th className="py-2">Comissão + DSR: atual + o que falta faturar = total</th>
            </tr>
          </thead>
          <tbody>
            {porConsultor.some((c) => !isDefaultConsultantName(c.consultor)) ? (<tr><td colSpan={8} className="px-3 py-2"><button type="button" onClick={() => setShowAllConsultantsOs((v) => !v)} className="rounded-full border border-red-600/40 px-3 py-1 text-xs font-semibold text-red-700 dark:text-red-300">{showAllConsultantsOs ? 'Mostrar só os 4 consultores padrão' : 'Mostrar todos os consultores'}</button></td></tr>) : null}{(showAllConsultantsOs ? porConsultor : porConsultor.filter((c) => isDefaultConsultantName(c.consultor))).map((c) => {
              const pot = potencial(c);
              return (
                <tr key={c.consultor} className="border-t border-zinc-100 dark:border-white/10 text-zinc-800 dark:text-zinc-200">
                  <td className="py-2 pr-3 font-bold text-zinc-900 dark:text-white">
                    <span className="inline-flex items-center gap-2">
                      <StaffAvatar name={c.consultor} size="sm" />
                      <span>{c.consultor}</span>
                    </span>
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{c.qtd}</td>
                  <td className="py-2 pr-3 tabular-nums">{fmtBRL(c.pecas)}</td>
                  <td className="py-2 pr-3 tabular-nums">{fmtBRL(c.maoObra)}</td>
                  <td className="py-2 pr-3 font-black tabular-nums text-amber-700 dark:text-amber-300">
                    {fmtBRL(c.falta)}
                  </td>
                  <td className="py-2 tabular-nums">
                    {pot ? (<span className="block text-zinc-700 dark:text-zinc-300"><span className="block">Atual (já faturado): <strong>{fmtBRL(pot.atual)}</strong></span><span className="block">Se faturar tudo que falta: <strong className="text-emerald-700 dark:text-emerald-400">+ {fmtBRL(pot.aumento)}</strong></span><span className="block">Ficaria no total: <strong className="text-emerald-800 dark:text-emerald-300">{fmtBRL(pot.total)}</strong></span><span className="block text-[11px] text-zinc-500 dark:text-zinc-400">comissão + DSR</span></span>) : fmtBRL(null)}
                    {pot == null && (
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        {' '}
                        (configurar metas/percentuais em Comissões, Bonificações e Metas no Gestor)
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!porConsultor.length && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Nenhuma O.S. em aberto no relatório importado.</p>
        )}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-zinc-900">
        <h3 className="mb-3 font-bold text-zinc-900 dark:text-white">
          O.S. em aberto ({abertas.length}) — agrupado por Consultor <span className="ml-3 inline-flex gap-2 align-middle"><button type="button" className="rounded-full border border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-800 px-3 py-1 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700" onClick={() => setExpandidos(Object.fromEntries(groupedByConsultor.map(([nome]) => [nome, true])))}>Expandir todos</button><button type="button" className="rounded-full border border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-800 px-3 py-1 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700" onClick={() => setExpandidos({})}>Recolher todos</button></span>
        </h3>
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 dark:border-white/10 text-left text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {[
                'Situação',
                'Emissão',
                'Entrega',
                'NºOS',
                'Tipo',
                'Pessoa',
                'Modelo',
                'Placa',
                'Chassi',
                'Solicitação',
                'Técnico',
                'TMO',
                'Total Serviço',
                'Mercadoria',
                'Valor',
              ].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2 text-left">{h}<input aria-label={`Filtrar ${h}`} value={colFilters[h] || ''} onChange={(e) => setColFilters((p) => ({ ...p, [h]: e.target.value }))} placeholder="Filtrar" className="mt-1 block w-24 rounded border border-zinc-300 px-1 py-0.5 text-xs font-normal normal-case tracking-normal text-zinc-800" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groupedByConsultor.some(([n]) => !isDefaultConsultantName(n)) ? (<tr><td colSpan={12} className="px-4 py-2"><button type="button" onClick={() => setShowAllConsultantsOs((v) => !v)} className="rounded-full border border-red-600/40 px-3 py-1 text-xs font-semibold text-red-700 dark:text-red-300">{showAllConsultantsOs ? "Mostrar só os 4 consultores padrão" : "Mostrar todos os consultores"}</button></td></tr>) : null}{(showAllConsultantsOs ? groupedByConsultor : groupedByConsultor.filter(([n]) => isDefaultConsultantName(n))).flatMap(([nome, items]) => {
              const sumServico = items.reduce((s, o) => s + Number(o.totalServico || 0), 0);
              const sumMercadoria = items.reduce((s, o) => s + Number(o.totalMercadoria || 0), 0);
              const sumValor = items.reduce(
                (s, o) =>
                  s + Number(o.valorTotal ?? Number(o.totalServico || 0) + Number(o.totalMercadoria || 0)),
                0
              );

              return [
                <tr key={`g-${nome}`} className="bg-zinc-100 dark:bg-zinc-800 font-black text-zinc-900 dark:text-white">
                  <td colSpan={15} className="px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2">
                        <StaffAvatar name={nome} size="xs" />
                        <span>
                          <button type="button" onClick={() => toggleExpandido(nome)} aria-expanded={!!expandidos[nome]} className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-left"><span aria-hidden="true">{expandidos[nome] ? '▼' : '▶'}</span><span>Consultor: {nome}</span><span className="font-normal text-zinc-600 dark:text-zinc-300">— {resumoDe(items).qtd} O.S. com valor · Falta faturar {fmtBRL(resumoDe(items).total)} · Período: {resumoDe(items).periodo}{resumoDe(items).revisoes > 0 ? ` · + ${resumoDe(items).revisoes} revisões de entrega R$ 0` : ''}</span><span className="ml-auto rounded-full bg-white dark:bg-zinc-700 px-2 py-0.5 text-xs font-semibold text-zinc-600 dark:text-zinc-200">{expandidos[nome] ? 'Recolher' : 'Expandir'}</span></button>
                        </span>
                      </span>
                      <span className="text-xs font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                        Serviço {fmtBRL(sumServico)} · Mercadoria {fmtBRL(sumMercadoria)} · Valor{' '}
                        {fmtBRL(sumValor)}
                      </span>
                    </div>
                  </td>
                </tr>,
                ...(expandidos[nome] ? items.filter(passaColFilters) : []).map((o, idx) => {
                  const numeroOs = o.os || o.numeroOS || o.numeroOs || '—';
                  const tipoOs = o.tipo || o.tipoOS || o.tipoOs || '—';
                  const pessoa = o.cliente || o.pessoa || '—';
                  const modelo = o.veiculo || o.modelo || '—';
                  const placa = o.placa || '—';
                  const chassi = o.chassi || '—';
                  const solicitacao = o.solicitacao || o.solicitacaoCliente || '—';
                  const tecnico = o.tecnico || '—';
                  const tmo = o.tmo || o.tmoServico || '—';
                  const emissao = formatDateOnlyBR(o.emissao);
                  const entrega = formatDateOnlyBR(o.dataEntrega || o.previsaoEntrega);
                  const totalServico = Number(o.totalServico || 0);
                  const totalMercadoria = Number(o.totalMercadoria || 0);
                  const valor = Number(o.valorTotal ?? totalServico + totalMercadoria);

                  return (
                    <tr key={`${String(o.id || numeroOs)}-${idx}`} className="border-t border-zinc-100 dark:border-white/5 text-zinc-700 dark:text-zinc-200">
                      <td className="whitespace-nowrap px-3 py-2">{o.situacaoApontamento || o.statusBox || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{emissao}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{entrega}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums">{numeroOs}</td>
                      <td className="whitespace-nowrap px-3 py-2">{tipoOs}</td>
                      <td className="whitespace-nowrap px-3 py-2">{pessoa}</td>
                      <td className="whitespace-nowrap px-3 py-2">{modelo}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono">{placa}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono">{chassi}</td>
                      <td className="max-w-[280px] truncate px-3 py-2" title={solicitacao}>
                        {solicitacao}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {tecnico !== '—' ? (
                          <span className="inline-flex items-center gap-1.5">
                            <StaffAvatar name={tecnico} size="xs" />
                            <span>{tecnico}</span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{tmo}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                        {fmtBRL(totalServico)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                        {fmtBRL(totalMercadoria)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums">
                        {fmtBRL(valor)}
                      </td>
                    </tr>
                  );
                }),
                <tr key={`sub-${nome}`} className={expandidos[nome] ? 'border-t border-zinc-200 dark:border-white/10 bg-zinc-50/80 dark:bg-zinc-800/60 text-xs font-bold text-zinc-700 dark:text-zinc-200' : 'hidden'}>
                  <td colSpan={12} className="px-3 py-2 text-right">
                    Subtotal ({nome} · {items.length} O.S.):
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {fmtBRL(sumServico)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {fmtBRL(sumMercadoria)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-black tabular-nums text-zinc-900 dark:text-white">
                    {fmtBRL(sumValor)}
                  </td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
        {!groupedByConsultor.length && (
          <p className="py-4 text-sm text-zinc-500 dark:text-zinc-400">Nenhuma O.S. em aberto encontrada.</p>
        )}
      </div>
    </section>
  );
}
