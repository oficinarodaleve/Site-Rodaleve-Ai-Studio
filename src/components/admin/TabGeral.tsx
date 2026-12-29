// @ts-nocheck
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpRight, BarChart3, Car, ClipboardList, Clock3, Flame, LayoutDashboard, ShieldCheck, TrendingUp, Wallet, Wrench } from 'lucide-react';
import { fetchCachedBoxSnapshot, syncBoxFromMicroWork, getTodayBahiaIsoDate } from '../../utils/boxSync';
import { loadAllLocalProductStates, loadAllSharedProductStates } from '../../utils/relatorioProductSalesStore';
import { buildConsultantScope, doesValueMatchConsultantAliases } from '../../utils/consultantScope';
import { subscribeFirestoreOrders } from '../../lib/firestoreSync';

const RED = '#C8102E';
const money = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(Number(v) || 0);
const compact = (v) => 'R$ ' + new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(v) || 0);
const num = (v) => { const n = typeof v === 'string' ? Number(v.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.')) : Number(v); return Number.isFinite(n) ? n : 0; };
const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function parseDate(v) {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v) ? null : v;
  const s = String(v).trim();
  const br = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (br) { const y = br[3].length === 2 ? 2000 + Number(br[3]) : Number(br[3]); const d = new Date(y, Number(br[2]) - 1, Number(br[1]), Number(br[4] || 0), Number(br[5] || 0)); return isNaN(d) ? null : d; }
  const d = new Date(s); return isNaN(d) ? null : d;
}
const monthKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const monthLabel = (k) => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') + '/' + String(y).slice(2); };
const isClosed = (s) => /(entreg|fechad|cancelad|conclu|finaliz|faturad|encerrad)/.test(norm(s));
const card = 'rounded-[26px] border border-black/[0.06] bg-white/70 shadow-[0_18px_50px_rgba(0,0,0,0.07)] backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.055] dark:shadow-[0_18px_50px_rgba(0,0,0,0.35)]';
const sub = 'text-[13px] leading-snug text-zinc-500 dark:text-zinc-400';
const title = 'text-[15px] font-bold tracking-tight text-zinc-900 dark:text-white';
function Empty({ text }) { return <div className="flex min-h-[120px] items-center justify-center rounded-2xl border border-dashed border-zinc-300/80 px-4 text-center text-sm text-zinc-500 dark:border-white/15 dark:text-zinc-400">{text}</div>; }
function Kpi({ icon: Icon, label, value, hint, href, onClick }) {
  const inner = (<><div className="flex items-start justify-between gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-2xl text-white shadow-lg" style={{ background: 'linear-gradient(135deg,#E4002B,#8F0A20)' }}><Icon size={19} /></span><ArrowUpRight size={16} className="text-zinc-400" /></div><p className="mt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">{label}</p><p className="mt-1 truncate text-[26px] font-black leading-none tracking-tight text-zinc-950 dark:text-white">{value}</p><p className={sub + ' mt-2'}>{hint}</p></>);
  const cls = card + ' block w-full p-5 text-left transition hover:-translate-y-0.5';
  return href ? <a href={href} className={cls}>{inner}</a> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}
export default function TabGeral({ user, onNavigate }) {
  const [orders, setOrders] = useState([]);
  const [sales, setSales] = useState([]);
  const [insurer, setInsurer] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState([]);
  const scope = useMemo(() => buildConsultantScope(user || {}), [user]);
  const restricted = !!scope?.isRestricted;
  const mine = (value) => !restricted || doesValueMatchConsultantAliases(value || '', scope.aliases || []);
  useEffect(() => {
    let alive = true;
    (async () => {
      const errs = [];
      try { let box = await fetchCachedBoxSnapshot(); let rows = Array.isArray(box) ? box : box?.orders || []; if (!rows.length) { box = await syncBoxFromMicroWork({ triggerType: 'automatic', targetDate: getTodayBahiaIsoDate(), userId: user?.id || 'dashboard-geral', userName: user?.name || user?.email || 'Dashboard geral' }); rows = Array.isArray(box) ? box : box?.orders || []; } if (alive) setOrders(rows); } catch { errs.push('Box/O.S.'); }
      try {
        const [shared, local] = await Promise.allSettled([loadAllSharedProductStates(), loadAllLocalProductStates()]);
        const seen = new Set(); const rows = [];
        [shared, local].forEach((r) => { if (r.status !== 'fulfilled' || !r.value) return; Object.values(r.value).forEach((st) => (st?.records || []).forEach((rec) => { const id = rec.id || JSON.stringify(rec).slice(0, 120); if (!seen.has(id)) { seen.add(id); rows.push(rec); } })); });
        if (alive) setSales(rows);
      } catch { errs.push('Relatórios/Comissões'); }
      if (alive) { setErrors(errs); setLoading(false); }
    })();
    let unsub;
    try { unsub = subscribeFirestoreOrders((rows) => { if (alive) setInsurer(Array.isArray(rows) ? rows : []); }); } catch { /* sem dado */ }
    return () => { alive = false; if (typeof unsub === 'function') unsub(); };
  }, []);
  const os = useMemo(() => orders.filter((o) => mine(o.consultorApelido || o.consultor || o.consultant)), [orders, restricted]);
  const vendas = useMemo(() => sales.filter((r) => mine(r.consultant || r.consultor)), [sales, restricted]);
  const seg = useMemo(() => insurer.filter((o) => mine(o.consultor || o.consultant || o.consultorApelido)), [insurer, restricted]);
  const openOs = os.filter((o) => !isClosed(o.status));
  const openSeg = seg.filter((o) => !isClosed(o.status));
  const receitaOs = os.reduce((a, o) => a + num(o.valorTotal ?? o.total ?? o.valor), 0);
  const receitaVendas = vendas.reduce((a, r) => a + num(r.totalValue ?? r.valorTotal), 0);
  const comissao = vendas.reduce((a, r) => a + num(r.commissionValue), 0);
  const lucro = vendas.reduce((a, r) => a + num(r.profitValue), 0);
  const servicos = os.reduce((a, o) => a + num(o.totalServico), 0);
  const mercadorias = os.reduce((a, o) => a + num(o.totalMercadoria), 0);
  const months = useMemo(() => {
    const map = new Map();
    const add = (date, field, value) => { const d = parseDate(date); if (!d) return; const k = monthKey(d); if (!map.has(k)) map.set(k, { key: k, os: 0, vendas: 0, lucro: 0 }); map.get(k)[field] += num(value); };
    os.forEach((o) => add(o.emissao || o.dataAbertura || o.dataEntrega, 'os', o.valorTotal ?? o.total));
    vendas.forEach((r) => { add(r.date, 'vendas', r.totalValue); add(r.date, 'lucro', r.profitValue); });
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-6);
  }, [os, vendas]);
  const maxMonth = Math.max(1, ...months.map((m) => Math.max(m.os, m.vendas)));
  const maxProfit = Math.max(1, ...months.map((m) => Math.abs(m.lucro)));
  const byConsultant = useMemo(() => {
    const map = new Map();
    os.forEach((o) => { const k = o.consultorApelido || o.consultor || 'Sem consultor'; map.set(k, (map.get(k) || 0) + num(o.valorTotal ?? o.total)); });
    return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6);
  }, [os]);
  const maxConsultant = Math.max(1, ...byConsultant.map((c) => c.value));
  const byStatus = useMemo(() => {
    const map = new Map();
    openOs.forEach((o) => { const k = o.status || 'Sem status'; map.set(k, (map.get(k) || 0) + 1); });
    return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 7);
  }, [openOs]);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const overdue = openOs.filter((o) => { const d = parseDate(o.previsao || o.dataPrevisao); return d && d < today; });
  const noForecast = openOs.filter((o) => !parseDate(o.previsao || o.dataPrevisao));
  const waiting = openOs.filter((o) => /(aguard|peca|autoriz|aprov)/.test(norm(o.status)));
  const heat = useMemo(() => {
    const bands = [[7, 10], [10, 13], [13, 16], [16, 19]];
    const grid = Array.from({ length: 7 }, () => bands.map(() => 0));
    let timed = 0;
    const add = (v) => { const d = parseDate(v); if (!d) return; const h = d.getHours(); if (!h) return; const b = bands.findIndex(([a, z]) => h >= a && h < z); if (b < 0) return; grid[(d.getDay() + 6) % 7][b] += 1; timed += 1; };
    os.forEach((o) => { (o.apontamentosDetalhes || []).forEach((a) => add(a.inicio || a.dataInicio || a.start)); if (!(o.apontamentosDetalhes || []).length) add(o.emissao); });
    return { grid, timed, max: Math.max(1, ...grid.flat()) };
  }, [os]);
  const days = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const bandLabels = ['7–10h', '10–13h', '13–16h', '16–19h'];
  const go = (tab) => () => onNavigate && onNavigate(tab);
  return (
    <div className="relative mx-auto w-full max-w-[1500px] space-y-5 p-1 sm:p-2">
      <div aria-hidden className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-[#C8102E]/15 blur-3xl dark:bg-[#C8102E]/20" />
      <header className={card + ' relative overflow-hidden p-6 sm:p-8'}>
        <div aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: RED }} />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: RED }}><LayoutDashboard size={15} /> Dashboard geral</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-zinc-950 dark:text-white sm:text-4xl">Visão geral da oficina</h1>
            <p className={sub + ' mt-2 max-w-2xl'}>Box, Relatórios, Comissões, Seguradoras e O.S. em aberto em um só lugar{restricted ? ' — mostrando somente os seus dados.' : '.'}</p>
          </div>
          <div className="rounded-2xl bg-zinc-950 px-4 py-3 text-white dark:bg-white dark:text-zinc-950">
            <p className="text-[11px] font-semibold uppercase tracking-wider opacity-60">Receita acompanhada</p>
            <p className="text-2xl font-black">{loading ? '…' : money(receitaOs + receitaVendas)}</p>
          </div>
        </div>
        {errors.length > 0 && <p className="mt-4 flex items-center gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300"><AlertTriangle size={16} /> Sem dado de: {errors.join(', ')}. Os demais cards usam os dados importados disponíveis.</p>}
      </header>
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={ClipboardList} label="O.S. em aberto" value={loading ? '…' : openOs.length} hint={os.length ? os.length + ' O.S. importadas no Box' : 'Sem dado importado do Box'} href="/box" />
        <Kpi icon={Wrench} label="Receita das O.S." value={loading ? '…' : compact(receitaOs)} hint={'Serviços ' + compact(servicos) + ' · Mercadorias ' + compact(mercadorias)} href="/box" />
        <Kpi icon={BarChart3} label="Vendas de produtos" value={loading ? '…' : compact(receitaVendas)} hint={vendas.length ? vendas.length + ' registros nos Relatórios' : 'Sem dado importado de vendas'} href="/relatorio" />
        <Kpi icon={Wallet} label="Comissões" value={loading ? '…' : compact(comissao)} hint={'Lucro de produtos: ' + money(lucro)} onClick={go('comissoes')} />
        <Kpi icon={ShieldCheck} label="Seguradoras em aberto" value={openSeg.length} hint={seg.length ? seg.length + ' ordens de seguradoras importadas' : 'Sem dado importado de seguradoras'} href="/seguradoras" />
        <Kpi icon={Clock3} label="Previsões vencidas" value={overdue.length} hint={noForecast.length + ' O.S. abertas sem previsão'} href="/box" />
        <Kpi icon={Car} label="Aguardando / pendentes" value={waiting.length} hint="Status de espera, peça ou autorização" href="/box" />
        <Kpi icon={TrendingUp} label="Ticket médio O.S." value={os.length ? compact(receitaOs / os.length) : 'Sem dado'} hint="Receita das O.S. ÷ O.S. importadas" href="/box" />
      </section>
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className={card + ' p-6 xl:col-span-2'}>
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className={title}>Receita / vendas por mês</h2><p className={sub}>O.S. do Box (vermelho) × vendas de produtos dos Relatórios (preto/branco)</p></div><span className="rounded-full bg-[#C8102E]/10 px-3 py-1 text-xs font-bold text-[#C8102E]">Últimos meses com dado</span></div>
          {months.length ? <div className="mt-8 flex h-56 items-end gap-3 sm:gap-6">{months.map((m) => (<div key={m.key} className="flex min-w-0 flex-1 flex-col items-center gap-2"><div className="flex h-44 w-full items-end justify-center gap-1.5"><div title={'O.S. ' + money(m.os)} className="w-4 rounded-t-xl sm:w-7" style={{ height: Math.max(3, m.os / maxMonth * 100) + '%', background: 'linear-gradient(180deg,#E4002B,#8F0A20)' }} /><div title={'Vendas ' + money(m.vendas)} className="w-4 rounded-t-xl bg-zinc-900 dark:bg-white sm:w-7" style={{ height: Math.max(3, m.vendas / maxMonth * 100) + '%' }} /></div><span className="text-xs font-semibold capitalize text-zinc-500 dark:text-zinc-400">{monthLabel(m.key)}</span><span className="text-[11px] text-zinc-400">{compact(m.os + m.vendas)}</span></div>))}</div> : <div className="mt-6"><Empty text="Sem dado — importe Box ou Relatórios para ver a receita por mês." /></div>}
        </div>
        <div className={card + ' p-6'}>
          <h2 className={title}>Lucro / perda de produtos</h2><p className={sub}>Profit dos registros importados, por mês</p>
          {months.some((m) => m.lucro) ? <div className="mt-6 space-y-3">{months.map((m) => (<div key={m.key}><div className="flex justify-between text-xs"><span className="font-semibold capitalize text-zinc-600 dark:text-zinc-300">{monthLabel(m.key)}</span><span className={m.lucro >= 0 ? 'font-bold text-zinc-900 dark:text-white' : 'font-bold text-[#C8102E]'}>{money(m.lucro)}</span></div><div className="mt-1 h-2.5 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/10"><div className="h-full rounded-full" style={{ width: Math.abs(m.lucro) / maxProfit * 100 + '%', background: m.lucro >= 0 ? '#111' : RED }} /></div></div>))}</div> : <div className="mt-6"><Empty text="Sem dado de lucro importado." /></div>}
        </div>
      </section>
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className={card + ' p-6'}>
          <h2 className={title}>Comparativo por consultor</h2><p className={sub}>Receita das O.S. no Box</p>
          {byConsultant.length ? <div className="mt-6 space-y-4">{byConsultant.map((c, i) => (<div key={c.name}><div className="flex justify-between gap-3 text-sm"><span className="truncate font-semibold text-zinc-800 dark:text-zinc-100">{c.name}</span><span className="font-bold text-zinc-950 dark:text-white">{compact(c.value)}</span></div><div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/10"><div className="h-full rounded-full" style={{ width: c.value / maxConsultant * 100 + '%', background: i === 0 ? RED : '#111827', opacity: 1 - i * 0.12 }} /></div></div>))}</div> : <div className="mt-6"><Empty text="Sem dado do Box para comparar." /></div>}
        </div>
        <div className={card + ' p-6'}>
          <h2 className={title}>Status das O.S. em aberto</h2><p className={sub}>Pendências por etapa atual</p>
          {byStatus.length ? <ul className="mt-5 space-y-3">{byStatus.map((s) => (<li key={s.name} className="flex items-center justify-between gap-3 rounded-2xl bg-zinc-100/80 px-4 py-3 dark:bg-white/[0.06]"><span className="truncate text-sm font-medium text-zinc-700 dark:text-zinc-200">{s.name}</span><span className="rounded-full px-2.5 py-0.5 text-xs font-black text-white" style={{ background: RED }}>{s.value}</span></li>))}</ul> : <div className="mt-6"><Empty text="Sem O.S. em aberto nos dados importados." /></div>}
        </div>
        <div className={card + ' p-6'}>
          <h2 className="flex items-center gap-2 text-[15px] font-bold text-zinc-900 dark:text-white"><Flame size={17} style={{ color: RED }} /> Mapa de calor de passagens</h2>
          <p className={sub}>Dia da semana × faixa de hora (apontamentos/emissão com hora)</p>
          {heat.timed ? <div className="mt-5"><div className="grid grid-cols-[34px_repeat(4,1fr)] gap-1.5 text-[10px] font-semibold text-zinc-500 dark:text-zinc-400"><span />{bandLabels.map((b) => <span key={b} className="text-center">{b}</span>)}{heat.grid.map((row, di) => (<React.Fragment key={days[di]}><span className="flex items-center">{days[di]}</span>{row.map((v, bi) => <span key={bi} title={days[di] + ' ' + bandLabels[bi] + ': ' + v} className="flex h-8 items-center justify-center rounded-lg text-[11px] font-bold" style={{ background: v ? 'rgba(200,16,46,' + (0.18 + v / heat.max * 0.82) + ')' : 'rgba(120,120,130,0.12)', color: v / heat.max > 0.45 ? '#fff' : undefined }}>{v || '·'}</span>)}</React.Fragment>))}</div><p className={sub + ' mt-3'}>{heat.timed} passagens com hora nos dados importados.</p></div> : <div className="mt-6"><Empty text="Sem dado de hora nas passagens importadas — mapa marcado como sem dado, sem estimativa." /></div>}
        </div>
      </section>
      <section className={card + ' p-6'}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className={title}>Pendências que pedem atenção</h2><p className={sub}>Calculadas só dos dados importados; nada é estimado.</p></div><a href="/box" className="rounded-full px-4 py-2 text-sm font-bold text-white" style={{ background: RED }}>Abrir Box</a></div>
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[[overdue.length, 'O.S. abertas com previsão vencida'], [noForecast.length, 'O.S. abertas sem previsão'], [waiting.length, 'O.S. aguardando peça/autorização']].map(([n, label]) => (<div key={label} className="rounded-2xl bg-zinc-100/80 p-4 dark:bg-white/[0.06]"><p className="text-3xl font-black text-zinc-950 dark:text-white">{n}</p><p className={sub + ' mt-1'}>{label}</p></div>))}
        </div>
        {overdue.length > 0 && <ul className="mt-5 divide-y divide-zinc-200/70 dark:divide-white/10">{overdue.slice(0, 5).map((o, i) => (<li key={o.id || i} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span className="font-semibold text-zinc-800 dark:text-zinc-100">O.S. {o.numero || o.os || '—'} · {o.veiculoModelo || o.modelo || o.placa || 'Veículo sem dado'}</span><span className="text-zinc-500 dark:text-zinc-400">{o.status || 'Sem status'} · previsão {o.previsao || o.dataPrevisao}</span></li>))}</ul>}
      </section>
    </div>
  );
}
