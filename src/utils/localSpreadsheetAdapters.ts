import type { InsurerChecklistMap, InsurerOrder, InsurerOsGeneralStatus } from '../types.ts';
import type {
  DailyMetricPoint,
  PerformancePersonRow,
  RelatorioFilters,
  RelatorioPayload,
} from '../types/relatorio.ts';
import type { OrdemServico, StatusOS } from './boxNormalize.ts';
import { getTodayBahiaIsoDate, splitUniqueTecnicoNames } from './boxNormalize.ts';
import {
  formatSpreadsheetDateBR,
  isValidSeguradoraOsNumber,
  normalizeSearchText,
  normalizeSpreadsheetDate,
  parseBrazilianNumber,
  type ImportedSpreadsheetRow,
  type LocalImportTabKey,
} from './localSpreadsheetImport.ts';
import { areAllChecklistStepsCompleted, sanitizeInsurerEntityType, sanitizePlateAndChassi } from './seguradoras.ts';
import { getVendaReferenciaDate } from './vendaDate.ts';

const BAHIA_OFFSET_MS = 3 * 60 * 60 * 1000;

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function cleanText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/\s+/g, ' ').trim();
}

export function extractIsoDatePart(raw: unknown): string {
  const normalized = normalizeSpreadsheetDate(raw);
  if (!normalized) return '';
  const m = normalized.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

export function extractTimeHHMMPart(raw: unknown): string {
  const normalized = normalizeSpreadsheetDate(raw);
  if (!normalized) return '';
  const m = normalized.match(/^\d{4}-\d{2}-\d{2}\s+(\d{2}:\d{2})$/);
  return m ? m[1] : '';
}

function buildBahiaIsoTimestamp(dateIso: string, hhmm?: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return new Date().toISOString();
  const [y, m, d] = dateIso.split('-').map(Number);
  let hh = 12;
  let mm = 0;
  if (hhmm && /^\d{2}:\d{2}$/.test(hhmm)) {
    const [hStr, mStr] = hhmm.split(':');
    hh = Number(hStr);
    mm = Number(mStr);
  }
  return new Date(Date.UTC(y, m - 1, d, hh, mm, 0, 0) + BAHIA_OFFSET_MS).toISOString();
}

function formatDateTimeShortBR(dateIso: string, hhmm?: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return '--:--';
  const [, m, d] = dateIso.split('-');
  return hhmm ? `${d}/${m} ${hhmm}` : `${d}/${m}`;
}

function formatDurationMinutes(totalMinutes: number): string {
  const mins = Math.max(1, Math.round(totalMinutes));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h >= 48) {
    const days = Math.floor(h / 24);
    const remH = h % 24;
    return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
  }
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

export interface DerivedBoxStatusResult {
  status: StatusOS;
  statusDetalhe?: string;
  isFinalizada: boolean;
}

/**
 * Deriva a categoria de status do BOX preservando o texto original de Situação Apontamento.
 */
export function deriveBoxStatusFromImport(
  situacaoRaw: string,
  dataEntregaRaw: string,
  tecnicoRaw: string,
  todayIso = getTodayBahiaIsoDate(),
  nowMs = Date.now()
): DerivedBoxStatusResult {
  const sitNorm = normalizeSearchText(situacaoRaw);
  const hasTecnico = Boolean(tecnicoRaw && tecnicoRaw !== '—' && tecnicoRaw !== 'SEM TÉCNICO');

  const isDone =
    sitNorm.includes('pront') ||
    sitNorm.includes('conclu') ||
    sitNorm.includes('finaliz') ||
    sitNorm.includes('encerr') ||
    sitNorm.includes('entreg') ||
    sitNorm.includes('faturad') ||
    sitNorm.includes('fechad');

  if (isDone) {
    return { status: 'PRONTA', isFinalizada: true };
  }

  const deliveryDateIso = extractIsoDatePart(dataEntregaRaw);
  const deliveryTime = extractTimeHHMMPart(dataEntregaRaw);

  if (deliveryDateIso) {
    if (deliveryTime) {
      const targetMs = new Date(buildBahiaIsoTimestamp(deliveryDateIso, deliveryTime)).getTime();
      const diffMin = Math.round((targetMs - nowMs) / 60_000);
      if (diffMin < 0) {
        return {
          status: 'ATRASADA',
          statusDetalhe: `Atrasada há ${formatDurationMinutes(Math.abs(diffMin))}`,
          isFinalizada: false,
        };
      }
      if (diffMin <= 60) {
        return {
          status: 'ENTREGA PRÓXIMA',
          statusDetalhe: diffMin === 0 ? 'Entrega agora' : `Entrega em ${diffMin} min`,
          isFinalizada: false,
        };
      }
    } else {
      if (deliveryDateIso < todayIso) {
        return {
          status: 'ATRASADA',
          statusDetalhe: `Previsão ${formatDateTimeShortBR(deliveryDateIso)}`,
          isFinalizada: false,
        };
      }
      if (deliveryDateIso === todayIso) {
        return {
          status: 'ENTREGA PRÓXIMA',
          statusDetalhe: 'Entrega hoje',
          isFinalizada: false,
        };
      }
    }
  }

  const isActiveSit =
    sitNorm.includes('andamento') ||
    sitNorm.includes('execuc') ||
    sitNorm.includes('trabalh') ||
    sitNorm.includes('iniciad') ||
    sitNorm.includes('abert') ||
    sitNorm.includes('box') ||
    sitNorm.includes('servic') ||
    sitNorm.includes('aguard');

  if (isActiveSit || hasTecnico) {
    return { status: 'EM ANDAMENTO', isFinalizada: false };
  }

  return { status: 'PROGRAMADO', isFinalizada: false };
}

/**
 * Retorna a data mais recente (YYYY-MM-DD) encontrada nos registros importados da aba.
 */
export function getMostRecentIsoDateFromRows(
  rows: ImportedSpreadsheetRow[],
  tabKey: LocalImportTabKey
): string | null {
  let latest = '';
  for (const row of rows) {
    const candidates =
      tabKey === 'seguradoras'
        ? [extractIsoDatePart(row.cells.emissao)]
        : [extractIsoDatePart(row.cells.dataEntrega), extractIsoDatePart(row.cells.emissao)];
    for (const d of candidates) {
      if (d && d > latest) latest = d;
    }
  }
  return latest || null;
}

/**
 * Retorna o intervalo completo de datas (YYYY-MM-DD) presente nas linhas importadas.
 */
export function getImportedRelatorioDateBounds(rows: ImportedSpreadsheetRow[]): {
  minDate: string;
  maxDate: string;
  hasDates: boolean;
} {
  let minDate = '';
  let maxDate = '';
  for (const row of rows) {
    const d = getVendaReferenciaDate(row);
    if (!d) continue;
    if (!minDate || d < minDate) minDate = d;
    if (!maxDate || d > maxDate) maxDate = d;
  }
  if (!minDate || !maxDate) {
    const today = getTodayBahiaIsoDate();
    return { minDate: today, maxDate: today, hasDates: false };
  }
  return { minDate, maxDate, hasDates: true };
}

/**
 * Soma única de valores financeiros para garantir consistência entre cards, resumo e rodapé da tabela.
 */
export function sumFinancialTotals(
  items: Array<{ totalServico?: number; totalMercadoria?: number; valorTotal?: number }>
): {
  totalServico: number;
  totalMercadoria: number;
  valorTotal: number;
} {
  let totalServico = 0;
  let totalMercadoria = 0;
  let valorTotal = 0;
  for (const item of items) {
    totalServico += Number.isFinite(item.totalServico) ? Number(item.totalServico) : 0;
    totalMercadoria += Number.isFinite(item.totalMercadoria) ? Number(item.totalMercadoria) : 0;
    valorTotal += Number.isFinite(item.valorTotal) ? Number(item.valorTotal) : 0;
  }
  return {
    totalServico: roundCurrency(totalServico),
    totalMercadoria: roundCurrency(totalMercadoria),
    valorTotal: roundCurrency(valorTotal),
  };
}

/**
 * Adaptador: 15 colunas importadas (Box/Relatórios) -> OrdemServico[] consumido pela aba BOX.
 */
export function adaptImportedRowsToBoxOrders(
  rows: ImportedSpreadsheetRow[],
  options?: { todayIso?: string; nowMs?: number }
): OrdemServico[] {
  const todayIso = options?.todayIso || getTodayBahiaIsoDate();
  const nowMs = options?.nowMs ?? Date.now();

  return rows.map((row) => {
    const c = row.cells;
    const emissaoRaw = cleanText(c.emissao);
    const dataEntregaRaw = cleanText(c.dataEntrega || c.entrega || c.previsaoEntrega);
    const situacaoRaw = cleanText(c.situacaoApontamento || c.situacao || c.statusBox);
    const numeroOs = cleanText(c.numeroOs || c.numeroOS || c.os);
    const tipoOs = cleanText(c.tipoOs || c.tipoOS || c.tipo);
    const pessoa = cleanText(c.pessoa || c.cliente);
    const modelo = cleanText(c.modelo || c.veiculo);
    const rawPlaca = cleanText(c.placa).toUpperCase();
    const rawChassi = cleanText(c.chassi || c.chassis || c.vin).toUpperCase();
    const sanitizedVehicle = sanitizePlateAndChassi(rawPlaca, rawChassi);
    const placa = sanitizedVehicle.plate || '';
    const chassi = sanitizedVehicle.chassi || '';
    const consultor = cleanText(c.consultor);
    const solicitacao = cleanText(c.solicitacaoCliente || c.solicitacao);
    const tecnico = cleanText(c.tecnico);
    const tmo = cleanText(c.tmoServico || c.tmo);

    const totalServico = parseBrazilianNumber(c.valorServico ?? c.totalServico);
    const totalMercadoria = parseBrazilianNumber(c.valorMercadoria ?? c.totalMercadoria);
    const valorTotal = parseBrazilianNumber(c.valorTotal ?? c.valor);

    const deliveryDateIso = extractIsoDatePart(dataEntregaRaw);
    const deliveryTime = extractTimeHHMMPart(dataEntregaRaw);
    const emissaoDateIso = extractIsoDatePart(emissaoRaw);
    const dataReferencia = deliveryDateIso || emissaoDateIso || undefined;

    const previsao = deliveryDateIso
      ? deliveryDateIso === todayIso && deliveryTime
        ? deliveryTime
        : formatDateTimeShortBR(deliveryDateIso, deliveryTime)
      : emissaoDateIso
        ? formatDateTimeShortBR(emissaoDateIso, extractTimeHHMMPart(emissaoRaw))
        : '--:--';

    const previsaoEntrega = deliveryDateIso
      ? buildBahiaIsoTimestamp(deliveryDateIso, deliveryTime)
      : emissaoDateIso
        ? buildBahiaIsoTimestamp(emissaoDateIso, extractTimeHHMMPart(emissaoRaw))
        : undefined;

    const derived = deriveBoxStatusFromImport(situacaoRaw, dataEntregaRaw, tecnico, todayIso, nowMs);

    return {
      id: `imp-box-${row.id}`,
      rawId: `imp-box-${row.id}`,
      status: derived.status,
      ...(derived.statusDetalhe ? { statusDetalhe: derived.statusDetalhe } : {}),
      isFinalizada: derived.isFinalizada,
      situacaoApontamento: situacaoRaw || 'Não informada',
      previsao,
      ...(previsaoEntrega ? { previsaoEntrega } : {}),
      ...(dataReferencia ? { dataReferencia } : {}),
      ...(emissaoRaw ? { emissao: formatSpreadsheetDateBR(emissaoRaw) } : {}),
      ...(dataEntregaRaw ? { dataEntrega: formatSpreadsheetDateBR(dataEntregaRaw) } : {}),
      os: numeroOs || '—',
      tipo: tipoOs || '—',
      cliente: pessoa || '—',
      veiculo: modelo || '—',
      placa: placa || '—',
      ...(chassi ? { chassi } : {}),
      consultor: consultor || '—',
      solicitacao: solicitacao || '—',
      tmo: tmo || '—',
      tecnico: tecnico || undefined,
      totalServico,
      totalMercadoria,
      valorTotal,
      dataSource: 'import',
    };
  });
}

function addDistinctOs(map: Map<string, Set<string>>, key: string, osKey: string) {
  let set = map.get(key);
  if (!set) {
    set = new Set<string>();
    map.set(key, set);
  }
  set.add(osKey);
}

/**
 * Adaptador: 15 colunas importadas (Box/Relatórios) -> RelatorioPayload completo para a aba Relatórios.
 */
export function adaptImportedRowsToRelatorioPayload(
  rows: ImportedSpreadsheetRow[],
  filters: RelatorioFilters,
  options?: {
    lastImportedAt?: string | null;
    /**
     * Usado para Consultor vinculado: permite exibir Performance por Técnico e todos os
     * técnicos (exceção autorizada) sem expor nenhum dado/total de outros consultores nos
     * cards, séries, Mix, Top Produtos ou Performance por Consultor.
     */
    unscopedRowsForTecnicos?: ImportedSpreadsheetRow[];
  }
): RelatorioPayload {
  const consultoresSet = new Set<string>();
  const tecnicosSet = new Set<string>();
  const tiposSet = new Set<string>();

  for (const row of rows) {
    const consultor = cleanText(row.cells.consultor);
    const tecnicoRaw = cleanText(row.cells.tecnico);
    const tipo = cleanText(row.cells.tipoOs);
    if (consultor) consultoresSet.add(consultor);
    if (tipo) tiposSet.add(tipo);
    if (tecnicoRaw) {
      for (const name of splitUniqueTecnicoNames(tecnicoRaw)) {
        if (name) tecnicosSet.add(name);
      }
    }
  }

  const filterConsultorNorm = normalizeSearchText(filters.consultor);
  const filterTecnicoNorm = normalizeSearchText(filters.tecnico);
  const filterTipoNorm = normalizeSearchText(filters.tipoOs);
  const useDateFilter = Boolean(filters.dataInicial && filters.dataFinal);

  const filtered = rows.filter((row) => {
    const dateIso = getVendaReferenciaDate(row);

    if (useDateFilter && dateIso) {
      if (dateIso < filters.dataInicial || dateIso > filters.dataFinal) return false;
    }

    if (filters.consultor && filters.consultor !== 'TODOS') {
      if (normalizeSearchText(row.cells.consultor) !== filterConsultorNorm) return false;
    }

    if (filters.tecnico && filters.tecnico !== 'TODOS') {
      const names = splitUniqueTecnicoNames(cleanText(row.cells.tecnico));
      if (!names.some((n) => normalizeSearchText(n) === filterTecnicoNorm)) return false;
    }

    if (filters.tipoOs && filters.tipoOs !== 'TODOS') {
      if (normalizeSearchText(row.cells.tipoOs) !== filterTipoNorm) return false;
    }

    return true;
  });

  let vendasGerais = 0;
  let vendasMaoDeObra = 0; let vendasServicos = 0;
  let vendasMercadorias = 0;
  let revisoes = 0; let passagensSum = 0; const consultorPassagens = new Map<string, number>(); const tecnicoPassagens = new Map<string, number>(); const dailyPassagens = new Map<string, number>();
  const distinctOs = new Set<string>();

  const allOsKeys = new Set<string>();
  const assignedDayByOs = new Map<string, string>();
  const assignedConsultorByOs = new Map<string, string>();
  const assignedTecnicoByOs = new Map<string, string>();

  const dailyTotals = new Map<string, { faturamento: number; osSet: Set<string> }>();
  const consultorTotals = new Map<
    string,
    { vendas: number; maoDeObra: number; mercadorias: number }
  >();
  const consultorOs = new Map<string, Set<string>>();
  const tecnicoTotals = new Map<
    string,
    { vendas: number; maoDeObra: number; mercadorias: number }
  >();
  const tecnicoOs = new Map<string, Set<string>>();

  for (let i = 0; i < filtered.length; i += 1) {
    const row = filtered[i];
    const vServ = parseBrazilianNumber(row.cells.valorServico); const vRev = parseBrazilianNumber(row.cells.totalRevisao);
    const vMerc = parseBrazilianNumber(row.cells.valorMercadoria);
    const vTotal = parseBrazilianNumber(row.cells.valorTotal);

    vendasMaoDeObra += vServ + vRev; vendasServicos += vServ;
    vendasMercadorias += vMerc;
    vendasGerais += vTotal; passagensSum += parseBrazilianNumber(row.cells.qtdePassagem);

    const numeroOs = cleanText(row.cells.numeroOs).toUpperCase();
    const osKey = numeroOs || `__ROW_${i}`;
    if (numeroOs) distinctOs.add(numeroOs);
    allOsKeys.add(osKey);

    const tipoNorm = normalizeSearchText(row.cells.tipoOs);
    if (true) {
      revisoes += vRev;
    }

    const dateIso = getVendaReferenciaDate(row);
    if (dateIso) {
      const currDay = dailyTotals.get(dateIso) || { faturamento: 0, osSet: new Set<string>() };
      currDay.faturamento += vTotal; dailyPassagens.set(dateIso, (dailyPassagens.get(dateIso) || 0) + parseBrazilianNumber(row.cells.qtdePassagem));
      if (!assignedDayByOs.has(osKey)) {
        assignedDayByOs.set(osKey, dateIso);
        currDay.osSet.add(osKey);
      }
      dailyTotals.set(dateIso, currDay);
    }

    const consultor = cleanText(row.cells.consultor) || 'Sem consultor';
    const currCons = consultorTotals.get(consultor) || {
      vendas: 0,
      maoDeObra: 0,
      mercadorias: 0,
    };
    currCons.vendas += vTotal; consultorPassagens.set(consultor, (consultorPassagens.get(consultor) || 0) + parseBrazilianNumber(row.cells.qtdePassagem));
    currCons.maoDeObra += vServ + vRev; currCons.servico = (currCons.servico || 0) + vServ; currCons.revisao = (currCons.revisao || 0) + vRev;
    currCons.mercadorias += vMerc;
    consultorTotals.set(consultor, currCons);
    if (!assignedConsultorByOs.has(osKey)) {
      assignedConsultorByOs.set(osKey, consultor);
      addDistinctOs(consultorOs, consultor, osKey);
    }

    const tecnicoNames = splitUniqueTecnicoNames(cleanText(row.cells.tecnico));
    const tecKeys = tecnicoNames.length > 0 ? tecnicoNames : ['Sem técnico'];
    const share = tecKeys.length;
    for (const tec of tecKeys) {
      const currTec = tecnicoTotals.get(tec) || {
        vendas: 0,
        maoDeObra: 0,
        mercadorias: 0,
      };
      currTec.vendas += vTotal / share; tecnicoPassagens.set(tec, (tecnicoPassagens.get(tec) || 0) + parseBrazilianNumber(row.cells.qtdePassagem) / share);
      currTec.maoDeObra += (vServ + vRev) / share; currTec.servico = (currTec.servico || 0) + vServ / share; currTec.revisao = (currTec.revisao || 0) + vRev / share;
      currTec.mercadorias += vMerc / share;
      tecnicoTotals.set(tec, currTec);
    }
    if (!assignedTecnicoByOs.has(osKey)) {
      const firstTec = tecKeys[0];
      assignedTecnicoByOs.set(osKey, firstTec);
      addDistinctOs(tecnicoOs, firstTec, osKey);
    }
  }

  const passagens = passagensSum > 0 ? passagensSum : allOsKeys.size;
  const vendasGeraisRounded = roundCurrency(vendasGerais);
  const vendasMaoDeObraRounded = roundCurrency(vendasMaoDeObra);
  const vendasMercadoriasRounded = roundCurrency(vendasMercadorias);
  const revisoesRounded = roundCurrency(revisoes);

  const serieDiaria: DailyMetricPoint[] = Array.from(dailyTotals.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([dateIso, val]) => {
      const [, m, d] = dateIso.split('-');
      return {
        dateIso,
        label: `${d}/${m}`,
        faturamento: roundCurrency(val.faturamento),
        passagens: dailyPassagens.get(dateIso) || val.osSet.size,
      };
    });

  const performanceConsultor: PerformancePersonRow[] = Array.from(consultorTotals.entries())
    .map(([nome, val]) => ({
      nome,
      passagens: consultorPassagens.get(nome) || consultorOs.get(nome)?.size || 0,
      vendas: roundCurrency(val.vendas),
      maoDeObra: roundCurrency(val.maoDeObra), servico: roundCurrency(val.servico || 0), revisao: roundCurrency(val.revisao || 0),
      mercadorias: roundCurrency(val.mercadorias),
    }))
    .sort((a, b) => b.vendas - a.vendas || a.nome.localeCompare(b.nome, 'pt-BR'));

  // Quando unscopedRowsForTecnicos é fornecido (ex.: Consultor vinculado),
  // recalcula apenas tecnicosSet e performanceTecnico sobre todas as O.S. filtradas por
  // período/técnico/tipo (sem filtrar por consultor), mantendo TODO o restante estritamente no escopo do consultor.
  let finalTecnicoRows: PerformancePersonRow[] = Array.from(tecnicoTotals.entries())
    .map(([nome, val]) => ({
      nome,
      passagens: tecnicoPassagens.get(nome) || tecnicoOs.get(nome)?.size || 0,
      vendas: roundCurrency(val.vendas),
      maoDeObra: roundCurrency(val.maoDeObra), servico: roundCurrency(val.servico || 0), revisao: roundCurrency(val.revisao || 0),
      mercadorias: roundCurrency(val.mercadorias),
    }))
    .sort((a, b) => b.vendas - a.vendas || a.nome.localeCompare(b.nome, 'pt-BR'));

  if (Array.isArray(options?.unscopedRowsForTecnicos)) {
    const allTecTotals = new Map<string, { vendas: number; maoDeObra: number; mercadorias: number }>();
    const allTecOs = new Map<string, Set<string>>();
    const assignedAllTecByOs = new Map<string, string>();
    tecnicoPassagens.clear(); const allTecRows = options.unscopedRowsForTecnicos;

    for (const row of allTecRows) {
      const tecnicoRaw = cleanText(row.cells.tecnico);
      if (tecnicoRaw) {
        for (const name of splitUniqueTecnicoNames(tecnicoRaw)) {
          if (name) tecnicosSet.add(name);
        }
      }
    }

    const filteredForTec = allTecRows.filter((row) => {
      const dateIso = getVendaReferenciaDate(row);
      if (useDateFilter && dateIso) {
        if (dateIso < filters.dataInicial || dateIso > filters.dataFinal) return false;
      }
      if (filters.tecnico && filters.tecnico !== 'TODOS') {
        const names = splitUniqueTecnicoNames(cleanText(row.cells.tecnico));
        if (!names.some((n) => normalizeSearchText(n) === filterTecnicoNorm)) return false;
      }
      if (filters.tipoOs && filters.tipoOs !== 'TODOS') {
        if (normalizeSearchText(row.cells.tipoOs) !== filterTipoNorm) return false;
      }
      return true;
    });

    for (let i = 0; i < filteredForTec.length; i += 1) {
      const row = filteredForTec[i];
      const vServ = parseBrazilianNumber(row.cells.valorServico); const vRev = parseBrazilianNumber(row.cells.totalRevisao);
      const vMerc = parseBrazilianNumber(row.cells.valorMercadoria);
      const vTotal = parseBrazilianNumber(row.cells.valorTotal);
      const numeroOs = cleanText(row.cells.numeroOs).toUpperCase();
      const osKey = numeroOs || `__TEC_ROW_${i}`;
      const tecnicoNames = splitUniqueTecnicoNames(cleanText(row.cells.tecnico));
      const tecKeys = tecnicoNames.length > 0 ? tecnicoNames : ['Sem técnico'];
      const share = tecKeys.length;
      for (const tec of tecKeys) {
        const currTec = allTecTotals.get(tec) || { vendas: 0, maoDeObra: 0, mercadorias: 0 };
        currTec.vendas += vTotal / share; tecnicoPassagens.set(tec, (tecnicoPassagens.get(tec) || 0) + parseBrazilianNumber(row.cells.qtdePassagem) / share);
        currTec.maoDeObra += (vServ + vRev) / share; currTec.servico = (currTec.servico || 0) + vServ / share; currTec.revisao = (currTec.revisao || 0) + vRev / share;
        currTec.mercadorias += vMerc / share;
        allTecTotals.set(tec, currTec);
      }
      if (!assignedAllTecByOs.has(osKey)) {
        const firstTec = tecKeys[0];
        assignedAllTecByOs.set(osKey, firstTec);
        addDistinctOs(allTecOs, firstTec, osKey);
      }
    }

    finalTecnicoRows = Array.from(allTecTotals.entries())
      .map(([nome, val]) => ({
        nome,
        passagens: tecnicoPassagens.get(nome) || allTecOs.get(nome)?.size || 0,
        vendas: roundCurrency(val.vendas),
        maoDeObra: roundCurrency(val.maoDeObra), servico: roundCurrency(val.servico || 0), revisao: roundCurrency(val.revisao || 0),
        mercadorias: roundCurrency(val.mercadorias),
      }))
      .sort((a, b) => b.vendas - a.vendas || a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  const performanceTecnico: PerformancePersonRow[] = finalTecnicoRows;

  const bounds = getImportedRelatorioDateBounds(rows);

  return {
    summary: {
      vendasGerais: vendasGeraisRounded,
      vendasMaoDeObra: vendasMaoDeObraRounded,
      vendasMercadorias: vendasMercadoriasRounded,
      passagens,
      ticketPorPassagem: passagens > 0 ? roundCurrency(vendasGeraisRounded / passagens) : 0,
      servicos: Math.round(vendasServicos * 100) / 100, revisoes: revisoesRounded,
    },
    mixMercadorias: [
      { key: 'pecas', label: 'Peças', valor: 0, unidades: 0 },
      { key: 'boutique', label: 'Boutique', valor: 0, unidades: 0 },
      { key: 'acessorios_originais', label: 'Acessórios Originais', valor: 0, unidades: 0 },
      { key: 'acessorios_nao_originais', label: 'Acessórios Não Originais', valor: 0, unidades: 0 },
      { key: 'pneus', label: 'Pneus', valor: 0, unidades: 0 },
      { key: 'staff', label: 'Staff', valor: 0, unidades: 0 },
      { key: 'lubrificantes', label: 'Lubrificantes', valor: 0, unidades: 0 },
      { key: 'nao_classificado', label: 'Não Classificado', valor: 0, unidades: 0 },
    ],
    serieDiaria,
    performanceConsultor,
    performanceTecnico,
    topProdutos: [],
    rentabilidadePecas: {
      faturamentoPecas: 0,
      cmvPecas: 0,
      lucroPecas: 0,
      rentabilidadePercent: 0,
    },
    filterOptions: {
      consultores: Array.from(consultoresSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      tecnicos: Array.from(tecnicosSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      tiposOs: Array.from(tiposSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    },
    lastUpdatedAt: options?.lastImportedAt || '',
    periodStart: useDateFilter ? filters.dataInicial : bounds.minDate,
    periodEnd: useDateFilter ? filters.dataFinal : bounds.maxDate,
  };
}

/**
 * Mapeia texto de situação/status da planilha de Seguradoras para os status internos do painel.
 * Normaliza acentos e caixa alta/baixa para mapear CONCLUÍDA, ABERTA, PENDENTE, FECHADA e variações.
 */
export function mapSpreadsheetStatusToInsurerStatus(
  raw: unknown
): InsurerOsGeneralStatus {
  const norm = normalizeSearchText(raw);
  if (!norm) return 'Em Aberto';
  if (
    norm.includes('conclu') ||
    norm.includes('entreg') ||
    norm.includes('finaliz') ||
    norm.includes('baixad')
  ) {
    return 'Concluída';
  }
  if (norm.includes('fechad') || norm.includes('faturad') || norm.includes('encerr')) {
    return 'Fechado';
  }
  if (norm.includes('pendent') || norm.includes('aguard')) {
    return 'Pendente';
  }
  if (norm.includes('abert') || norm.includes('execuc') || norm.includes('andamento')) {
    return 'Em Aberto';
  }
  return 'Em Aberto';
}

function fnv1aSlug(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Gera um ID determinístico no Firestore para `/seguradoras_checklists/{checklistId}`
 * baseado no Nº da O.S. (normalizado) para nunca perder o checklist em reimportações.
 */
export function buildSeguradoraChecklistDocId(order: {
  os_number?: string;
  plate?: string;
  id?: string;
}): string {
  const rawOs = cleanText(order.os_number).toUpperCase();
  if (rawOs && isValidSeguradoraOsNumber(rawOs)) {
    const safeOs = rawOs.replace(/[^A-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '');
    if (safeOs && safeOs.length <= 72) {
      return `os_${safeOs}`;
    }
    return `os_${fnv1aSlug(rawOs)}`;
  }

  const plateClean = cleanText(order.plate).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (plateClean) {
    return `pl_${plateClean.slice(0, 20)}`;
  }

  const safeId = cleanText(order.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return safeId ? `ord_${safeId}` : `ord_${fnv1aSlug(JSON.stringify(order))}`;
}

export function deriveOrderStatusWithChecklist(
  baseStatus: InsurerOsGeneralStatus,
  checklist?: InsurerChecklistMap
): InsurerOsGeneralStatus {
  if (baseStatus === 'Concluída') return 'Concluída';
  if (!checklist) return baseStatus;
  if (areAllChecklistStepsCompleted(checklist) || checklist.veiculo_entregue?.completed) {
    return 'Concluída';
  }
  if (checklist.cliente_avisado_pagamento_retirada?.completed && baseStatus === 'Em Aberto') {
    return 'Fechado';
  }
  return baseStatus;
}

/**
 * Adaptador: 10+ colunas importadas (Seguradoras, incluindo cabeçalhos agrupados) -> InsurerOrder[].
 * Exclui automaticamente linhas sem Nº O.S. válido (como linha de total / S/N).
 */
export function adaptImportedRowsToInsurerOrders(
  rows: ImportedSpreadsheetRow[],
  options?: { lastImportedAt?: string | null }
): InsurerOrder[] {
  const fallbackTimestamp = options?.lastImportedAt || new Date().toISOString();
  const orders: InsurerOrder[] = [];

  for (const row of rows) {
    const c = row.cells;
    const numeroOs = cleanText(c.numeroOs);
    if (!isValidSeguradoraOsNumber(numeroOs)) {
      continue;
    }

    const emissaoRaw = cleanText(c.emissao);
    const openedAt = extractIsoDatePart(emissaoRaw) || undefined;
    const emissaoTime = extractTimeHHMMPart(emissaoRaw);
    const createdAt = openedAt ? buildBahiaIsoTimestamp(openedAt, emissaoTime) : fallbackTimestamp;

    const pessoa = cleanText(c.pessoa) || 'Cliente não informado';
    const seguradora = cleanText(c.seguradora) || 'Não informada';
    const modelo = cleanText(c.modelo);
    const rawCells = c as Record<string, unknown>;
    const rawPlaca =
      cleanText(rawCells.placa) ||
      cleanText(rawCells.Placa) ||
      cleanText(rawCells.PLACA) ||
      cleanText(rawCells.placaVeiculo) ||
      cleanText(rawCells.PlacaVeiculo) ||
      cleanText(rawCells.placa_veiculo) ||
      cleanText(rawCells.placas) ||
      cleanText(rawCells.plate) ||
      cleanText(rawCells['Placa Veículo']) ||
      cleanText(rawCells['Placa do Veículo']);
    const rawChassi =
      cleanText(rawCells.chassi) ||
      cleanText(rawCells.Chassi) ||
      cleanText(rawCells.CHASSI) ||
      cleanText(rawCells.chassis) ||
      cleanText(rawCells.vin);
    const vehicle = sanitizePlateAndChassi(rawPlaca, rawChassi);
    const placa = vehicle.plate;
    const chassi = vehicle.chassi;
    const consultor = cleanText(c.consultor);
    const tipoOs = cleanText(c.tipoOs);
    const situacaoRaw = cleanText(c.situacao || c.situacaoApontamento || c.status);
    const mappedStatus = mapSpreadsheetStatusToInsurerStatus(situacaoRaw);
    const totalServico = parseBrazilianNumber(c.totalServico);
    const totalMercadoria = parseBrazilianNumber(c.totalMercadoria);
    const valorTotal = parseBrazilianNumber(c.valorTotal);

    const consultorUsername = consultor
      ? normalizeSearchText(consultor).replace(/[^a-z0-9]/g, '')
      : '';

    orders.push({
      id: `imp-seg-${row.id}`,
      os_number: numeroOs,
      plate: placa,
      bike_model: modelo,
      customer_name: pessoa,
      whatsapp: '',
      insurer_name: seguradora,
      insurer_type: sanitizeInsurerEntityType(undefined, seguradora),
      consultant_username: consultorUsername,
      consultant_name: consultor,
      status: mappedStatus,
      vistoria_status: 'Não necessária',
      notes: tipoOs ? `Tipo O.S.: ${tipoOs}` : '',
      checklist: {},
      ...(openedAt ? { opened_at: openedAt } : {}),
      ...(chassi ? { chassi } : {}),
      total_servico: totalServico,
      total_mercadoria: totalMercadoria,
      valor_total: valorTotal,
      data_source: 'import',
      created_at: createdAt,
      updated_at: fallbackTimestamp,
      updated_by: 'Importação Excel/CSV',
    });
  }

  const dedupedByOs = new Map<string, InsurerOrder>();
  const finalOrders: InsurerOrder[] = [];
  for (const order of orders) {
    const rawKey = order.os_number.trim().toUpperCase().replace(/\s+/g, '');
    const canonKey = /^0+(\d+)$/.test(rawKey) ? rawKey.replace(/^0+(\d+)$/, '$1') : rawKey;
    const prev = dedupedByOs.get(canonKey);
    if (!prev) {
      dedupedByOs.set(canonKey, order);
      finalOrders.push(order);
    } else {
      const prevScore =
        (prev.plate ? 1 : 0) +
        (prev.chassi ? 1 : 0) +
        (prev.bike_model ? 1 : 0) +
        (prev.consultant_name ? 1 : 0) +
        (prev.notes ? 1 : 0) +
        (prev.opened_at ? 1 : 0) +
        (prev.status === 'Concluída' ? 1 : 0);
      const nextScore =
        (order.plate ? 1 : 0) +
        (order.chassi ? 1 : 0) +
        (order.bike_model ? 1 : 0) +
        (order.consultant_name ? 1 : 0) +
        (order.notes ? 1 : 0) +
        (order.opened_at ? 1 : 0) +
        (order.status === 'Concluída' ? 1 : 0);
      const primary = nextScore > prevScore ? order : prev;
      const secondary = nextScore > prevScore ? prev : order;
      const merged: InsurerOrder = {
        ...secondary,
        ...primary,
        plate: primary.plate || secondary.plate,
        chassi: primary.chassi || secondary.chassi,
        bike_model: primary.bike_model || secondary.bike_model,
        customer_name:
          primary.customer_name && primary.customer_name !== 'Cliente não informado'
            ? primary.customer_name
            : secondary.customer_name,
        insurer_name:
          primary.insurer_name && primary.insurer_name !== 'Não informada'
            ? primary.insurer_name
            : secondary.insurer_name,
        consultant_name: primary.consultant_name || secondary.consultant_name,
        consultant_username: primary.consultant_username || secondary.consultant_username,
        notes: primary.notes || secondary.notes,
        opened_at: primary.opened_at || secondary.opened_at,
      };
      const idx = finalOrders.indexOf(prev);
      if (idx >= 0) finalOrders[idx] = merged;
      dedupedByOs.set(canonKey, merged);
    }
  }

  return finalOrders;
}
