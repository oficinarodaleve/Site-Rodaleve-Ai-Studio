import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, CalendarDays, Crown, GraduationCap, Medal, Sparkles, Target, Trophy, Upload } from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { firestore } from '../../lib/firebase';
import { StaffAvatar } from '../internal/StaffAvatar';
import { formatCurrencyBRL } from '../../utils/relatorioSync';
import { loadComissoesConfig } from './ComissoesBonificacoesSection';
import { splitUniqueTecnicoNames } from '../../utils/boxNormalize';
import { extractIsoDatePart } from '../../utils/localSpreadsheetAdapters';
import { parseBrazilianNumber } from '../../utils/localSpreadsheetImport';
import { getVendaReferenciaDate } from '../../utils/vendaDate';
import type { ImportCoverageRange } from '../../utils/importCoverage';
import { computeYoYComparison, getPreviousYearMonth } from '../../utils/relatorioYoY';
import { YoYComparisonCard } from './YoYComparisonCard'; import { somaMetasOficina } from './MetaProgresso';
import {
  buildCanonicalTecnicos,
  calcularReuniaoBonificacoes,
  defaultComissoesConfig,
  getMetasDoConsultor,
  getMetasDoTecnico,
  isPersonExcluded,
  KIT_LIMPEZA_CODIGO,
  normalizeKey,
  PRIMARY_COMISSOES_CONSULTANTS,
  resolvePrimaryConsultant,
  resolverMetasDoMes,
  somarOsQuatroConsultores,
  type ComissoesConfig,
} from '../../utils/comissoesBonificacoes';

type AnyRow = Record<string, any>;
type RankItem = { key?: string; nome: string; qtd: number; valor: number; bonus: number; detalhe?: string };

const PODIUM_TITLES = {
  proHonda: 'Pódio - Pro Honda (Consultores)',
  staffConsultores: 'Pódio - Staff (Consultores)',
  boxExpress: 'Pódio - Staff (Equipe Box Express)',
  interna: 'Pódio - Staff (Equipe Interna)',
} as const;

const hasMetaCadastrada = (m: { metaPecas: number | null; metaMaoObra: number | null }) =>
  (m.metaPecas != null && m.metaPecas > 0) || (m.metaMaoObra != null && m.metaMaoObra > 0);

// Mecânicos exclusivos do Box Express: não entram no pódio da Equipe Interna.
export const BOX_EXPRESS_ONLY_FIRST_NAMES = new Set([
  'WANDERLEY',
  'ERIC',
  'WALLAS',
]);

export const isBoxExpressOnlyTecnico = (nome: string): boolean => {
  const firstName = norm(nome).split(/\s+/)[0] || '';
  return BOX_EXPRESS_ONLY_FIRST_NAMES.has(firstName);
};

export type ProdutivoOsRow = {
  tecnico: string;
  tipoOs: string;
  total: number;
};

export function rankProdutivosFromOs(osList: ProdutivoOsRow[], express: boolean): RankItem[] {
  const map = new Map<string, RankItem>();
  osList.forEach((r) => {
    const isExpress = norm(r.tipoOs).includes('EXPRESS');
    if (isExpress !== express) return;
    const names = splitUniqueTecnicoNames(r.tecnico);
    if (names.length === 0) return;
    const share = names.length;
    for (const nome of names) {
      if (!nome || norm(nome).includes('SEM TECNICO') || ['RUAN', 'EMERSON', 'NATA', 'OSCAR'].includes(norm(nome).split(' ')[0])) continue;
      if (express !== isBoxExpressOnlyTecnico(nome)) continue; // Box Express: somente Eric, Wanderley e Wallas
      const it = map.get(nome) || {
        nome,
        qtd: 0,
        valor: 0,
        bonus: 0,
        detalhe: express ? 'O.S. expressas no mês' : 'O.S. internas no mês',
      };
      it.qtd += 1;
      it.valor += r.total / share;
      map.set(nome, it);
    }
  });
  return Array.from(map.values()).sort((a, b) => b.qtd - a.qtd || b.valor - a.valor);
}

export interface ReuniaoSectionProps {
  rows: AnyRow[];
  tecnicoRows: AnyRow[];
  osRows: AnyRow[];
  productRecords: AnyRow[];
  filters: { mes?: string; dataInicial?: string; dataFinal?: string };
  canManage: boolean;
  onMonthChange: (mes: string) => void;
  coveredRanges?: ImportCoverageRange[] | null;
  unitLabel?: string;
}

const glass =
  'rounded-[28px] border border-white/70 bg-white/75 shadow-[0_18px_50px_-24px_rgba(15,23,42,.35)] backdrop-blur-xl dark:border-white/10 dark:bg-zinc-900/70';

const norm = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

const mesDe = (v: unknown) => {
  const isoDate = extractIsoDatePart(v);
  if (isoDate) return isoDate.slice(0, 7);
  const s = String(v ?? '');
  const iso = s.match(/(\d{4})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const br = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return br ? `${br[3]}-${br[2].padStart(2, '0')}` : '';
};

const labelMes = (mes: string) => {
  const [y, m] = mes.split('-').map(Number);
  if (!y || !m) return mes;
  const s = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 15)));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function resolveReuniaoMetasMes(
  cfg: Pick<
    ComissoesConfig,
    'metasPorConsultor' | 'metasPorTecnico' | 'metasPorMes' | 'extraPneus' | 'extraAcessorios'
  >,
  mesSelecionado: string
) {
  const resolvido = resolverMetasDoMes(cfg, mesSelecionado);
  const subtitle = resolvido.propria
    ? null
    : resolvido.mesOrigem
      ? `Usando as metas vigentes de ${labelMes(resolvido.mesOrigem)} (Gestor > Comissões, Bonificações e Metas).`
      : 'Usando as metas vigentes cadastradas em Comissões, Bonificações e Metas.';
  return {
    ...resolvido,
    eyebrow: 'MÊS VIGENTE' as const,
    heading: `Metas de ${labelMes(resolvido.mes)}`,
    subtitle,
  };
}

const pct = (a: number, b: number) =>
  b > 0
    ? `${a >= b ? '+' : ''}${(((a - b) / b) * 100).toFixed(1).replace('.', ',')}%`
    : 'sem base no mês anterior';

const cell = (r: AnyRow, keys: string[]) => {
  const src = r.cells || r;
  const e = Object.entries(src).find(([k]) => keys.some((key) => norm(k).includes(key)));
  return e?.[1];
};

const fmtMetaVal = (val: number | null | undefined) =>
  val == null || !Number.isFinite(val) ? 'sem meta' : formatCurrencyBRL(val);

function Podium({
  title,
  subtitle,
  items,
  role,
  unit,
  notice,
}: {
  title: string;
  subtitle: string;
  items: RankItem[];
  role: string;
  unit: string;
  notice?: string | null;
}) {
  const comVenda = items.filter((i) => i.qtd > 0 || i.bonus > 0);
  const semVenda = items.filter((i) => i.qtd <= 0 && i.bonus <= 0);
  const top = comVenda.slice(0, 3);
  const below = [...comVenda.slice(3), ...semVenda];
  const order = top.length === 3 ? [top[1], top[0], top[2]] : top;
  const heights =
    top.length === 3
      ? ['h-20 sm:h-24', 'h-28 sm:h-36', 'h-16 sm:h-20']
      : ['h-28 sm:h-36', 'h-20 sm:h-24', 'h-16 sm:h-20'];
  const medals = [
    'from-amber-200 via-yellow-400 to-amber-600 text-amber-950',
    'from-zinc-200 to-zinc-400 text-zinc-800',
    'from-orange-200 to-amber-700 text-white',
  ];

  const qtyLabelBelow =
    role === 'Técnico' ? 'Quantidade de O.S.' : 'Quantidade de itens vendidos';

  return (
    <section className={`${glass} overflow-hidden p-5 sm:p-6`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-black tracking-tight text-zinc-950 dark:text-white">
            {title}
          </h3>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>
        </div>
        <span className="rounded-2xl bg-[#C8102E]/10 p-2.5 text-[#C8102E]">
          <Trophy className="h-5 w-5" />
        </span>
      </div>

      {notice && (
        <p className="mt-4 rounded-2xl border border-amber-300/70 bg-amber-50/80 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          {notice}
        </p>
      )}

      {top.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-zinc-300 p-5 text-center text-sm text-zinc-500 dark:border-white/15">
          Sem dados importados para este ranking no mês.
        </p>
      ) : (
        <div
          className={`mt-7 grid items-end gap-2 sm:gap-4 ${
            top.length === 1 ? 'grid-cols-1 max-w-[240px] mx-auto' : top.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
          }`}
        >
          {order.map((item, visual) => {
            const pos = top.indexOf(item);
            return (
              <div
                key={`${item.nome}-${pos}`}
                className="flex min-w-0 flex-col items-center text-center"
              >
                {pos === 0 && <Crown className="mb-1 h-6 w-6 text-amber-500" />}
                <div className="relative">
                  <StaffAvatar
                    name={item.nome}
                    roleLabel={role}
                    size="md"
                    className="h-14 w-14 text-base sm:h-16 sm:w-16 sm:text-lg"
                  />
                  <span
                    className={`absolute -bottom-2 -right-2 flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br text-sm font-black shadow-lg ring-4 ring-white dark:ring-zinc-900 ${medals[pos]}`}
                  >
                    {pos + 1}
                  </span>
                </div>
                <p
                  className="mt-4 w-full truncate text-xs font-black text-zinc-900 dark:text-white sm:text-sm"
                  title={item.nome}
                >
                  {item.nome}
                </p>
                <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                  {item.qtd.toLocaleString('pt-BR')} {unit}
                </p>
                <p className="mt-0.5 text-xs font-black tabular-nums text-zinc-800 dark:text-zinc-100">
                  Faturamento: {formatCurrencyBRL(item.valor)}
                </p>
                <p className="text-[11px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  Bonificação: {formatCurrencyBRL(item.bonus)}
                </p>
                {item.detalhe && (
                  <p className="mt-0.5 text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
                    {item.detalhe}
                  </p>
                )}
                <div
                  className={`mt-3 flex w-full items-start justify-center rounded-t-[22px] border border-white/60 bg-gradient-to-b pt-3 text-3xl font-black shadow-inner backdrop-blur dark:border-white/10 ${heights[visual]} ${
                    pos === 0
                      ? 'from-amber-300/80 to-[#C8102E]/70 text-white'
                      : pos === 1
                        ? 'from-zinc-200/90 to-zinc-400/50 text-zinc-700 dark:from-white/20 dark:to-white/5 dark:text-white'
                        : 'from-orange-200/90 to-orange-400/40 text-orange-900 dark:from-orange-400/30 dark:to-orange-500/10 dark:text-orange-100'
                  }`}
                >
                  {pos + 1}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {below.length > 0 && (
        <ol className="mt-4 divide-y divide-zinc-100 dark:divide-white/5">
          {below.map((item, i) => (
            <li key={item.nome} className="flex items-start gap-3 py-2.5 text-xs">
              <span className="w-6 shrink-0 pt-0.5 font-black text-zinc-400">
                {top.length + i + 1}
              </span>
              <StaffAvatar name={item.nome} roleLabel={role} size="xs" className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-zinc-800 dark:text-zinc-100">
                  {item.nome}
                </p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] leading-snug">
                  <span className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">
                    Total faturamento: <b>{formatCurrencyBRL(item.valor)}</b>
                  </span>
                  <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    Bonificação: <b>{formatCurrencyBRL(item.bonus)}</b>
                  </span>
                  <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                    {qtyLabelBelow}:{' '}
                    <b className="text-zinc-800 dark:text-zinc-100">
                      {item.qtd.toLocaleString('pt-BR')}
                    </b>
                  </span>
                </div>
                {item.detalhe && (
                  <p className="mt-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                    {item.detalhe}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function ReuniaoSection({
  rows: _rows,
  tecnicoRows,
  osRows,
  productRecords,
  filters,
  canManage,
  onMonthChange,
  coveredRanges,
  unitLabel,
}: ReuniaoSectionProps) {
  const osNorm = useMemo(
    () =>
      (osRows || []).map((r) => {
        const rawData = getVendaReferenciaDate(r);
        const rawConsultor =
          r.cells?.consultor ?? cell(r, ['CONSULTOR', 'VENDEDOR']) ?? r.consultor ?? '';
        const rawPecas =
          r.cells?.valorMercadoria ??
          cell(r, ['MERCADORIA', 'PECAS']) ??
          r.valorPecas ??
          r.mercadoria ??
          0;
        const rawMo =
          r.cells?.valorServico ??
          cell(r, ['SERVICO', 'MAO DE OBRA']) ??
          r.valorServicos ??
          r.servico ??
          0;
        const pecas = parseBrazilianNumber(rawPecas);
        const mo = parseBrazilianNumber(rawMo) + parseBrazilianNumber(r.cells?.totalRevisao ?? r.totalRevisao ?? 0);
        const numeroOs = String(
          r.cells?.numeroOs ?? cell(r, ['NUMERO OS', 'NUMERO']) ?? r.numeroOs ?? ''
        ).trim();
        const tecnico = String(
          r.cells?.tecnico ?? cell(r, ['TECNICO']) ?? r.tecnico ?? r.technician ?? ''
        ).trim();
        const tipoOs = String(
          r.cells?.tipoOs ?? cell(r, ['TIPO']) ?? r.tipoOs ?? r.serviceType ?? ''
        ).trim();
        return {
          mes: mesDe(rawData),
          consultor: String(rawConsultor).trim(),
          numeroOs,
          pecas,
          mo,
          total: pecas + mo,
          tecnico,
          tipoOs,
        };
      }),
    [osRows]
  );

  const meses = useMemo(
    () =>
      Array.from(
        new Set([
          ...osNorm.map((r) => r.mes),
          ...(productRecords || []).map((r) => mesDe(r.dateIso || r.date)),
        ].filter(Boolean))
      ).sort(),
    [osNorm, productRecords]
  );

  const mesAtual =
    filters.mes ||
    mesDe(filters.dataInicial) ||
    meses[meses.length - 1] ||
    new Date().toISOString().slice(0, 7);

  const [mes, setMes] = useState(mesAtual);
  useEffect(() => {
    setMes(mesAtual);
  }, [mesAtual]);

  const [config, setConfig] = useState<ComissoesConfig | null>(null);
  const [showTechWithoutMeta, setShowTechWithoutMeta] = useState(false);
  const [lms, setLms] = useState<Record<string, Record<string, number>>>({});
  const [lmsMsg, setLmsMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadComissoesConfig()
      .then(setConfig)
      .catch(() => {});
  }, []);

  useEffect(() => {
    getDoc(doc(firestore, 'relatorioConfig', 'reuniaoLms'))
      .then((s) => {
        if (s.exists()) setLms((s.data() as any).porMes || {});
      })
      .catch(() => {
        try {
          setLms(JSON.parse(localStorage.getItem('reuniaoLms') || '{}'));
        } catch {}
      });
  }, []);

  const salvarLms = async (next: Record<string, Record<string, number>>) => {
    setLms(next);
    localStorage.setItem('reuniaoLms', JSON.stringify(next));
    try {
      await setDoc(
        doc(firestore, 'relatorioConfig', 'reuniaoLms'),
        { porMes: next, atualizadoEm: new Date().toISOString() },
        { merge: true }
      );
      setLmsMsg('LMS salvo na nuvem.');
    } catch {
      setLmsMsg('LMS salvo neste navegador; nuvem indisponível agora.');
    }
  };

  const ano = mes.slice(0, 4);
  const mesAnterior = getPreviousYearMonth(mes) || `${Number(ano) - 1}-${mes.slice(5)}`;

  // Regras 1 e 2: SOMENTE O.S. importadas dos 4 consultores padrão; TOTAL = PEÇAS + M.O.
  const osMes = useMemo(() => osNorm.filter((r) => r.mes === mes), [osNorm, mes]);
  const osAnoAnterior = useMemo(
    () => osNorm.filter((r) => r.mes === mesAnterior),
    [osNorm, mesAnterior]
  );
  const osAcumulado = useMemo(
    () => osNorm.filter((r) => r.mes.startsWith(ano) && r.mes <= mes),
    [osNorm, ano, mes]
  );

  const atual = useMemo(() => somarOsQuatroConsultores(osMes), [osMes]);
  const anterior = useMemo(() => somarOsQuatroConsultores(osAnoAnterior), [osAnoAnterior]);
  const acumulado = useMemo(() => somarOsQuatroConsultores(osAcumulado), [osAcumulado]);

  const yoyComparison = useMemo(
    () =>
      computeYoYComparison(osRows || [], {
        currentMonth: mes,
        previousMonth: mesAnterior,
        coveredRanges,
        totalMode: 'valorTotal',
        consultantAllowMatcher: (rawName) => {
          const matched = resolvePrimaryConsultant(rawName);
          return matched ? { key: matched.key, label: matched.label } : { key: 'geral', label: 'Oficina (geral)' };
        },
      }),
    [osRows, mes, mesAnterior, coveredRanges]
  );

  const produtosMes = useMemo(
    () => (productRecords || []).filter((r) => mesDe(r.dateIso || r.date) === mes),
    [productRecords, mes]
  );

  // Regras 3, 4, 5 e 8: rankings separados Kit+Repara e Staff (+ Limpeza Capacete na bonificação)
  const { kitRepara, staffConsultores, unitValues } = useMemo(
    () => calcularReuniaoBonificacoes(produtosMes, config),
    [produtosMes, config]
  );

  const totalKitReparaQtd = kitRepara.reduce((s, i) => s + i.qtd, 0);
  const kitNotice =
    totalKitReparaQtd === 0
      ? `Nenhum produto ${KIT_LIMPEZA_CODIGO} ou Repara Pneu importado em ${labelMes(mes)} — falta importação de produtos do mês.`
      : totalKitReparaQtd === 1
        ? `A importação atual trouxe apenas 1 un. de ${KIT_LIMPEZA_CODIGO}/Repara Pneu em ${labelMes(mes)} — falta importação de produtos com ${KIT_LIMPEZA_CODIGO}/Repara do mês.`
        : null;

  const rankingProdutivos = (express: boolean) => rankProdutivosFromOs(osMes, express);

  const boxExpress = useMemo(() => rankingProdutivos(true), [osMes]);
  const interna = useMemo(() => rankingProdutivos(false), [osMes]);

  const cfgSafe = config || defaultComissoesConfig();
  const metasMesAtual = useMemo(
    () => resolveReuniaoMetasMes(cfgSafe, mes),
    [cfgSafe, mes]
  );

  // Regra 1 e 6: Consultores = somente os 4 padrão.
  const consultoresPadrao = PRIMARY_COMISSOES_CONSULTANTS;

  // Consultores com meta cadastrada para o mês selecionado (pódios e lista de metas).
  const consultoresComMetaMes = useMemo(
    () =>
      new Set(
        consultoresPadrao
          .filter((def) =>
            hasMetaCadastrada(
              getMetasDoConsultor(cfgSafe, def.label, [...def.knownAliases], mes)
            )
          )
          .map((def) => def.key)
      ),
    [consultoresPadrao, cfgSafe, mes]
  );

  const consultoresMetasMes = useMemo(
    () => consultoresPadrao.filter((def) => consultoresComMetaMes.has(def.key)),
    [consultoresPadrao, consultoresComMetaMes]
  );

  const kitReparaExibido = useMemo(
    () => kitRepara.filter((i) => consultoresComMetaMes.has(i.key)),
    [kitRepara, consultoresComMetaMes]
  );
  const staffConsultoresExibido = useMemo(
    () => staffConsultores.filter((i) => consultoresComMetaMes.has(i.key)),
    [staffConsultores, consultoresComMetaMes]
  );

  // Regra 6: Técnicos vindos das metas salvas no Gestor + relatórios + O.S. do mês.
  const tecnicosMetas = useMemo(() => {
    const rawNames: string[] = [];
    for (const k of Object.keys(metasMesAtual.metasPorTecnico || {})) {
      if (k && !norm(k).includes('SEM TECNICO')) rawNames.push(k);
    }
    for (const r of tecnicoRows || []) {
      const n = String(r.nome || r.tecnico || '').trim();
      if (n && !norm(n).includes('SEM TECNICO')) rawNames.push(n);
    }
    for (const r of osMes) {
      for (const n of splitUniqueTecnicoNames(r.tecnico)) {
        if (n && !norm(n).includes('SEM TECNICO')) rawNames.push(n);
      }
    }
    return buildCanonicalTecnicos([], rawNames).filter(
      (t) =>
        !norm(t.label).includes('SEM TECNICO') &&
        !isPersonExcluded({ key: t.key, aliases: t.aliases }, cfgSafe.tecnicosExcluidos) && !/(^|\s)(ruan|emerson|nata|oscar)(\s|$)/.test(String(t.key || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
    );
  }, [
    metasMesAtual.metasPorTecnico,
    tecnicoRows,
    osMes,
    cfgSafe.tecnicosExcluidos,
  ]);

  const tecnicoTemMetaNoMes = (rawName: string, targetMes: string) => {
    const normName = normalizeKey(rawName);
    const matched = tecnicosMetas.find(
      (t) => t.key === normName || t.aliases.includes(normName)
    );
    const m = getMetasDoTecnico(
      cfgSafe,
      matched?.label || rawName,
      matched?.aliases || [],
      targetMes
    );
    return hasMetaCadastrada(m);
  };

  const boxExpressExibido = useMemo(
    () =>
      showTechWithoutMeta
        ? boxExpress
        : boxExpress.filter((item) => tecnicoTemMetaNoMes(item.nome, mes)),
    [boxExpress, showTechWithoutMeta, tecnicosMetas, cfgSafe, mes]
  );

  const internaExibido = useMemo(
    () =>
      showTechWithoutMeta
        ? interna
        : interna.filter((item) => tecnicoTemMetaNoMes(item.nome, mes)),
    [interna, showTechWithoutMeta, tecnicosMetas, cfgSafe, mes]
  );

  const tecnicosMetasExibidos = useMemo(
    () =>
      showTechWithoutMeta
        ? tecnicosMetas
        : tecnicosMetas.filter((tec) =>
            hasMetaCadastrada(getMetasDoTecnico(cfgSafe, tec.label, tec.aliases, mes))
          ),
    [tecnicosMetas, showTechWithoutMeta, cfgSafe, mes]
  );

  const pessoasLms = useMemo(
    () =>
      Array.from(
        new Set([
          ...consultoresPadrao.map((c) => c.label),
          ...tecnicosMetas.map((t) => t.label),
        ])
      ).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [consultoresPadrao, tecnicosMetas]
  );

  const importarLms = async (file: File) => {
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer());
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const linhas: AnyRow[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const porPessoa = { ...(lms[mes] || {}) };
      let n = 0;
      linhas.forEach((linha) => {
        const entries = Object.entries(linha);
        const nome = String(
          entries.find(([k]) => /nome|pessoa|consultor|tecnico|colaborador/i.test(norm(k)))?.[1] ||
            entries[0]?.[1] ||
            ''
        ).trim();
        const bruto =
          entries.find(([k]) => /lms|percent|conclus|treinamento/i.test(norm(k)))?.[1] ??
          entries[1]?.[1];
        let valor = Number(String(bruto ?? '').replace('%', '').replace(',', '.'));
        if (!nome || !Number.isFinite(valor)) return;
        if (valor > 0 && valor <= 1) valor *= 100;
        porPessoa[nome] = Math.max(0, Math.min(100, valor));
        n += 1;
      });
      await salvarLms({ ...lms, [mes]: porPessoa });
      setLmsMsg(`${n} pessoa(s) importada(s) no LMS de ${labelMes(mes)}.`);
    } catch {
      setLmsMsg('Não foi possível ler o arquivo LMS. Use Excel/CSV com colunas Nome e LMS %.');
    }
  };

  const cards = [
    { label: 'PEÇAS OFICINA', atual: atual.pecas, anterior: anterior.pecas, acumulado: acumulado.pecas },
    { label: 'MÃO DE OBRA', atual: atual.mo, anterior: anterior.mo, acumulado: acumulado.mo },
    { label: 'TOTAL OFICINA', atual: atual.total, anterior: anterior.total, acumulado: acumulado.total },
  ];

  const totalKitBonus = kitRepara.reduce((a, i) => a + i.bonus, 0);
  const totalKitValor = kitRepara.reduce((a, i) => a + i.valor, 0);
  const totalStaffBonus = staffConsultores.reduce((a, i) => a + i.bonus, 0);
  const totalStaffQtd = staffConsultores.reduce((a, i) => a + i.qtd, 0);
  const totalStaffValor = staffConsultores.reduce((a, i) => a + i.valor, 0);

  return (
    <div className="space-y-5">
      <section className={`${glass} relative overflow-hidden p-6 sm:p-8`}>
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#C8102E]/15 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.28em] text-[#C8102E]">
              RELATÓRIOS · REUNIÃO
            </p>
            <h2 className="mt-2 text-3xl font-black tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
              Relatório da Reunião
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-zinc-500 dark:text-zinc-400">
              Resultados, pódios, metas e bonificações calculados automaticamente das importações Excel/CSV e da API MicroWork já existentes. Somente o LMS é lançado/importado manualmente pelo gestor.
            </p>
          </div>
          <label className="text-xs font-black uppercase tracking-wider text-zinc-500">
            MÊS DA REUNIÃO
            <select
              value={mes}
              onChange={(e) => {
                setMes(e.target.value);
                onMonthChange(e.target.value);
              }}
              className="mt-2 block rounded-2xl border border-zinc-200 bg-white/90 px-4 py-3 text-sm font-black normal-case tracking-normal text-zinc-900 shadow-sm outline-none focus:border-[#C8102E] dark:border-white/10 dark:bg-zinc-900 dark:text-white"
            >
              {Array.from(new Set([mes, ...meses]))
                .sort()
                .reverse()
                .map((m) => (
                  <option key={m} value={m}>
                    {labelMes(m)}
                  </option>
                ))}
            </select>
          </label>
        </div>

        <div className="relative mt-6 grid gap-4 md:grid-cols-3">
          {cards.map((c) => (
            <article
              key={c.label}
              className="rounded-[24px] border border-white/70 bg-white/70 p-5 shadow-sm backdrop-blur dark:border-white/10 dark:bg-white/5"
            >
              <p className="text-[11px] font-black uppercase tracking-[.2em] text-zinc-400">
                {c.label}
              </p>
              <p className="mt-2 text-2xl font-black tabular-nums text-zinc-950 dark:text-white">
                {formatCurrencyBRL(c.atual)}
              </p>
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                {labelMes(mesAnterior)}:{' '}
                <b className="tabular-nums">
                  {yoyComparison.previousCoverage.status === 'missing'
                    ? 'sem dado'
                    : formatCurrencyBRL(c.anterior)}
                </b>{' '}
                ·{' '}
                <span
                  className={
                    yoyComparison.previousCoverage.status === 'missing'
                      ? 'font-black text-amber-700 dark:text-amber-300'
                      : c.atual >= c.anterior && anterior.os
                        ? 'font-black text-emerald-600'
                        : 'font-black text-[#C8102E]'
                  }
                >
                  {yoyComparison.previousCoverage.status === 'missing'
                    ? 'sem base'
                    : anterior.os
                      ? pct(c.atual, c.anterior)
                      : 'sem base'}
                </span>
                {yoyComparison.previousCoverage.status === 'partial' && (
                  <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-300">
                    (cobertura parcial)
                  </span>
                )}
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Acumulado {ano} até {labelMes(mes)}:{' '}
                <b className="tabular-nums text-zinc-800 dark:text-zinc-100">
                  {formatCurrencyBRL(c.acumulado)}
                </b>
              </p>
            </article>
          ))}
        </div>

        <p className="relative mt-4 flex flex-wrap items-center gap-2 text-xs font-bold text-zinc-500 dark:text-zinc-400">
          <CalendarDays className="h-4 w-4 text-[#C8102E]" />
          <span>
            {atual.os.toLocaleString('pt-BR')} O.S. no mês ·{' '}
            {acumulado.os.toLocaleString('pt-BR')} O.S. no acumulado do ano · Fonte: O.S. importadas dos 4 consultores padrão (data de conclusão/fechamento/faturamento).
          </span>
        </p>
      </section>

      <YoYComparisonCard
        comparison={yoyComparison}
        unitLabel={unitLabel}
        variant="reuniao" hideConsultantTable
        subtitle="Comparativo geral da oficina (faturamento, passagens, ticket, peças e mão de obra) por data de conclusão/fechamento/faturamento."
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <Podium
          title={PODIUM_TITLES.proHonda}
          subtitle={`Somente ${KIT_LIMPEZA_CODIGO} (${formatCurrencyBRL(unitValues.kitLimpeza)}/un.) + Repara Pneu (${formatCurrencyBRL(unitValues.reparaPneu)}/un.) dos 4 consultores padrão.`}
          items={kitReparaExibido}
          role="Consultor"
          unit="un."
          notice={kitNotice}
        />
        <Podium
          title={PODIUM_TITLES.staffConsultores}
          subtitle={`Redutor (${formatCurrencyBRL(unitValues.redutor)}), Limpa Bico (${formatCurrencyBRL(unitValues.limpaBico)}) e Kit Revisão (${formatCurrencyBRL(unitValues.kitRevisao)}). Bonificação inclui Limpeza Capacete (${formatCurrencyBRL(unitValues.limpezaCapacete)}) à parte, sem somar na qtd. Staff.`}
          items={staffConsultoresExibido}
          role="Consultor"
          unit="un."
        />
        <div className="flex items-center justify-end xl:col-span-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border border-zinc-200/80 bg-white/80 px-4 py-2 text-xs font-bold text-zinc-700 shadow-sm backdrop-blur transition hover:border-[#C8102E]/40 dark:border-white/10 dark:bg-zinc-900/70 dark:text-zinc-200">
            <input
              type="checkbox"
              checked={showTechWithoutMeta}
              onChange={(e) => setShowTechWithoutMeta(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 accent-[#C8102E]"
            />
            <span>Mostrar técnicos sem meta</span>
          </label>
        </div>
        <Podium
          title={PODIUM_TITLES.boxExpress}
          subtitle="Técnicos por O.S. expressas no mês e valor total das O.S."
          items={boxExpressExibido}
          role="Técnico"
          unit="O.S."
        />
        <Podium
          title={PODIUM_TITLES.interna}
          subtitle="Técnicos por O.S. internas/não expressas no mês e valor total das O.S."
          items={internaExibido}
          role="Técnico"
          unit="O.S."
        />
      </div>

      <section className={`${glass} p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.22em] text-[#C8102E]">
              {metasMesAtual.eyebrow}
            </p>
            <h3 className="mt-1 flex items-center gap-2 text-xl font-black text-zinc-950 dark:text-white">
              <Target className="h-5 w-5 text-[#C8102E]" /> {metasMesAtual.heading}
            </h3>
            {metasMesAtual.subtitle && (
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {metasMesAtual.subtitle}
              </p>
            )}
          </div>
          <Sparkles className="h-6 w-6 text-amber-500" />
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className="rounded-[24px] bg-white/60 p-4 dark:bg-white/5">
            <h4 className="text-sm font-black text-zinc-900 dark:text-white">
              Consultores
            </h4>
            {consultoresMetasMes.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                Nenhum consultor com meta cadastrada para {labelMes(mes)}.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-100 dark:divide-white/5">
                {consultoresMetasMes.map((def) => {
                  const m = getMetasDoConsultor(cfgSafe, def.label, [...def.knownAliases], mes);
                  return (
                    <li key={def.key} className="flex items-center gap-3 py-2.5 text-xs">
                      <StaffAvatar name={def.label} roleLabel="Consultor" size="xs" />
                      <span className="min-w-0 flex-1 truncate font-bold">{def.label}</span>
                      <span className="text-right tabular-nums text-zinc-500">
                        Peças{' '}
                        <b className="text-zinc-900 dark:text-white">
                          {fmtMetaVal(m.metaPecas)}
                        </b>
                        <br />
                        M.O.{' '}
                        <b className="text-zinc-900 dark:text-white">
                          {fmtMetaVal(m.metaMaoObra)}
                        </b>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-[24px] bg-white/60 p-4 dark:bg-white/5">
            <h4 className="text-sm font-black text-zinc-900 dark:text-white">
              Técnicos / Produtivos
            </h4>
            {tecnicosMetasExibidos.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                Nenhum técnico com meta cadastrada para {labelMes(mes)}.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-100 dark:divide-white/5">
                {tecnicosMetasExibidos.map((tec) => {
                  const m = getMetasDoTecnico(cfgSafe, tec.label, tec.aliases, mes);
                  const displayName =
                    tec.label === normalizeKey(tec.label)
                      ? tec.label
                          .toLowerCase()
                          .replace(/(^|\s)\S/g, (c) => c.toUpperCase())
                      : tec.label;
                  return (
                    <li key={tec.key} className="flex items-center gap-3 py-2.5 text-xs">
                      <StaffAvatar name={displayName} roleLabel="Técnico" size="xs" />
                      <span className="min-w-0 flex-1 truncate font-bold">{displayName}</span>
                      <span className="text-right tabular-nums text-zinc-500">
                        Peças{' '}
                        <b className="text-zinc-900 dark:text-white">
                          {fmtMetaVal(m.metaPecas)}
                        </b>
                        <br />
                        M.O.{' '}
                        <b className="text-zinc-900 dark:text-white">
                          {fmtMetaVal(m.metaMaoObra)}
                        </b>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={`${glass} p-6`}>
          <h3 className="flex items-center gap-2 text-xl font-black text-zinc-950 dark:text-white">
            <Award className="h-5 w-5 text-[#C8102E]" /> Bonificações por pódio
          </h3>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Totais separados por ranking (valores unitários lidos do Gestor, sem somar o total geral de Comissões).
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[22px] bg-gradient-to-br from-amber-100/90 to-white/60 p-4 dark:from-amber-400/15 dark:to-white/5">
              <p className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                {PODIUM_TITLES.proHonda}
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums">
                {formatCurrencyBRL(totalKitBonus)}
              </p>
              <p className="text-xs text-zinc-500">
                {totalKitReparaQtd.toLocaleString('pt-BR')} un. · Faturamento {formatCurrencyBRL(totalKitValor)}
              </p>
            </div>
            <div className="rounded-[22px] bg-gradient-to-br from-emerald-100/90 to-white/60 p-4 dark:from-emerald-400/15 dark:to-white/5">
              <p className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                {PODIUM_TITLES.staffConsultores}
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums">
                {formatCurrencyBRL(totalStaffBonus)}
              </p>
              <p className="text-xs text-zinc-500">
                {totalStaffQtd.toLocaleString('pt-BR')} un. Staff · Faturamento {formatCurrencyBRL(totalStaffValor)}
              </p>
            </div>
          </div>
          <p className="mt-4 rounded-2xl border border-dashed border-zinc-300 p-4 text-xs text-zinc-500 dark:border-white/15">
            Cada pódio exibe individualmente quantidade, faturamento e bonificação pelas regras vigentes no Gestor. O bônus de Limpeza Capacete entra apenas na bonificação de {PODIUM_TITLES.staffConsultores} (detalhado à parte).
          </p>
        </section>

        <section className={`${glass} p-6`}>
          <h3 className="flex items-center gap-2 text-xl font-black text-zinc-950 dark:text-white">
            <Medal className="h-5 w-5 text-[#C8102E]" /> Regras da reunião
          </h3>
          <ul className="mt-4 space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            <li>
              • Base de consultores: somente os 4 padrão (Lázaro Victor, Kailane Almeida, Ana Caroline e Rafael Sertão), casados por nome completo normalizado sem acento.
            </li>
            <li>
              • Cards do mês: Peças e Mão de Obra das O.S. importadas dos 4 consultores, com Total = Peças + M.O. Sem importação de fechamento do mês, não inclui balcão/fechamento.
            </li>
            <li>
              • {PODIUM_TITLES.proHonda}: somente {KIT_LIMPEZA_CODIGO} e códigos de Repara Pneu do Gestor (06155LUB015 não entra no Staff).
            </li>
            <li>
              • {PODIUM_TITLES.staffConsultores}: somente Redutor de Atrito, Limpa Bico e Kit Revisão na quantidade; bonificação inclui Limpeza Capacete detalhada à parte pelo valor do Gestor.
            </li>
            <li>
              • Metas do mês selecionado vêm do Gestor (Peças e M.O. para consultores e técnicos).
            </li>
            <li>• LMS é o único lançamento manual do gestor, por pessoa/mês, com meta de 90%.</li>
          </ul>
        </section>
      </div>

      <section className={`${glass} p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.22em] text-[#C8102E]">
              Manual do gestor
            </p>
            <h3 className="mt-1 flex items-center gap-2 text-xl font-black text-zinc-950 dark:text-white">
              <GraduationCap className="h-5 w-5 text-[#C8102E]" /> LMS — {labelMes(mes)} · meta 90%
            </h3>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Digite o percentual por pessoa ou importe Excel/CSV com colunas Nome e LMS %. Este é o único dado manual da aba.
            </p>
            {lmsMsg && <p className="mt-2 text-xs font-black text-emerald-600">{lmsMsg}</p>}
          </div>
          {canManage && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importarLms(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#C8102E] px-4 py-3 text-sm font-black text-white shadow-lg shadow-red-600/20 transition hover:brightness-110"
              >
                <Upload className="h-4 w-4" /> Importar LMS Excel/CSV
              </button>
            </>
          )}
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {pessoasLms.map((nome) => {
            const valor = lms[mes]?.[nome];
            const ok = typeof valor === 'number' && valor >= 90;
            return (
              <div
                key={nome}
                className="rounded-[22px] border border-white/70 bg-white/65 p-4 backdrop-blur dark:border-white/10 dark:bg-white/5"
              >
                <div className="flex items-center gap-3">
                  <StaffAvatar name={nome} roleLabel="Equipe" size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black" title={nome}>
                      {nome}
                    </p>
                    <p
                      className={`text-xs font-black ${
                        ok ? 'text-emerald-600' : 'text-[#C8102E]'
                      }`}
                    >
                      {typeof valor === 'number'
                        ? `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% ${
                            ok ? '· meta atingida' : '· abaixo de 90%'
                          }`
                        : 'sem lançamento'}
                    </p>
                  </div>
                  {canManage && (
                    <label className="text-right text-[10px] font-black uppercase text-zinc-400">
                      LMS %
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={valor ?? ''}
                        placeholder="—"
                        onChange={(e) => {
                          const v =
                            e.target.value === ''
                              ? undefined
                              : Math.max(0, Math.min(100, Number(e.target.value)));
                          const porPessoa = { ...(lms[mes] || {}) };
                          if (v === undefined || Number.isNaN(v)) delete porPessoa[nome];
                          else porPessoa[nome] = v;
                          salvarLms({ ...lms, [mes]: porPessoa });
                        }}
                        className="mt-1 block w-20 rounded-xl border border-zinc-200 bg-white px-2 py-2 text-right text-sm font-black tabular-nums outline-none focus:border-[#C8102E] dark:border-white/10 dark:bg-zinc-900"
                      />
                    </label>
                  )}
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/10">
                  <div
                    className={`h-full rounded-full ${ok ? 'bg-emerald-500' : 'bg-[#C8102E]'}`}
                    style={{ width: `${Math.min(100, valor || 0)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
