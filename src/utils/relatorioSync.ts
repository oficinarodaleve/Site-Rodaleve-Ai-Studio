import type {
  MixMercadoriaItem,
  RelatorioFilterOptions,
  RelatorioFilters,
  RelatorioPayload,
} from '../types/relatorio';
import { CONSULTOR_CATALOG, getTodayBahiaIsoDate, TECNICO_CATALOG } from './boxNormalize';
import { getPanelToken } from './panelAuth';
import { isJsonResponse, markStaticHostMode } from './staticFallback';
import { DEFAULT_UNIT_ID, normalizeUnitId, type UnitId } from './units';

export class RelatorioSyncError extends Error {
  status?: number;
  code?: string;
  stage?: string;
  missingVars?: string[];
  partialFilterOptions?: Partial<RelatorioFilterOptions>;
  isTokenLocked: boolean;
  isAuthError: boolean;
  isForbidden: boolean;
  isTokenMissing: boolean;
  isConfigMissing: boolean;
  isPanelAuthRequired: boolean;

  constructor(
    message: string,
    options?: {
      status?: number;
      code?: string;
      stage?: string;
      missingVars?: string[];
      partialFilterOptions?: Partial<RelatorioFilterOptions>;
      isTokenLocked?: boolean;
      isAuthError?: boolean;
      isForbidden?: boolean;
      isTokenMissing?: boolean;
      isConfigMissing?: boolean;
      isPanelAuthRequired?: boolean;
    }
  ) {
    super(message);
    this.name = 'RelatorioSyncError';
    this.status = options?.status;
    this.code = options?.code;
    this.stage = options?.stage;
    this.missingVars = options?.missingVars;
    this.partialFilterOptions = options?.partialFilterOptions;
    this.isTokenLocked = Boolean(options?.isTokenLocked);
    this.isAuthError = Boolean(options?.isAuthError);
    this.isForbidden = Boolean(options?.isForbidden);
    this.isTokenMissing = Boolean(options?.isTokenMissing);
    this.isConfigMissing = Boolean(options?.isConfigMissing);
    this.isPanelAuthRequired = Boolean(options?.isPanelAuthRequired);
  }
}

export const EMPTY_MIX_MERCADORIAS: MixMercadoriaItem[] = [
  { key: 'pecas', label: 'PEÇAS', valor: 0, unidades: 0 },
  { key: 'boutique', label: 'BOUTIQUE', valor: 0, unidades: 0 },
  { key: 'acessorios_originais', label: 'ACESSÓRIOS ORIGINAIS', valor: 0, unidades: 0 },
  { key: 'acessorios_nao_originais', label: 'ACESSÓRIOS NÃO ORIGINAIS', valor: 0, unidades: 0 },
  { key: 'pneus', label: 'PNEUS', valor: 0, unidades: 0 },
  { key: 'staff', label: 'STAFF', valor: 0, unidades: 0 },
  { key: 'lubrificantes', label: 'LUBRIFICANTES', valor: 0, unidades: 0 },
  { key: 'nao_classificado', label: 'NÃO CLASSIFICADO', valor: 0, unidades: 0 },
];

export function getMonthRangeBahia(mes: string): { dataInicial: string; dataFinal: string } {
  const today = getTodayBahiaIsoDate();
  const match = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!match) {
    return {
      dataInicial: `${today.slice(0, 7)}-01`,
      dataFinal: today,
    };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const fullMonthEnd = `${match[1]}-${match[2]}-${String(lastDay).padStart(2, '0')}`;
  const isCurrentMonth = mes === today.slice(0, 7);
  return {
    dataInicial: `${match[1]}-${match[2]}-01`,
    dataFinal: isCurrentMonth && today < fullMonthEnd ? today : fullMonthEnd,
  };
}

export function createDefaultRelatorioFilters(): RelatorioFilters {
  const today = getTodayBahiaIsoDate();
  const mes = today.slice(0, 7);
  const { dataInicial, dataFinal } = getMonthRangeBahia(mes);
  return {
    mes,
    dataInicial,
    dataFinal,
    consultor: 'TODOS',
    tecnico: 'TODOS',
    tipoOs: 'TODOS',
  };
}

export function createEmptyRelatorioPayload(
  filters: RelatorioFilters,
  unit: UnitId = DEFAULT_UNIT_ID
): RelatorioPayload {
  const isVitoria = normalizeUnitId(unit) === DEFAULT_UNIT_ID;
  return {
    summary: {
      vendasGerais: 0,
      vendasMaoDeObra: 0,
      vendasMercadorias: 0,
      passagens: 0,
      ticketPorPassagem: 0,
      revisoes: 0,
    },
    mixMercadorias: EMPTY_MIX_MERCADORIAS.map((item) => ({ ...item })),
    serieDiaria: [],
    performanceConsultor: [],
    performanceTecnico: [],
    topProdutos: [],
    rentabilidadePecas: {
      faturamentoPecas: 0,
      cmvPecas: 0,
      lucroPecas: 0,
      rentabilidadePercent: 0,
    },
    filterOptions: {
      consultores: isVitoria
        ? CONSULTOR_CATALOG.map((c) => c.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'))
        : [],
      tecnicos: isVitoria
        ? TECNICO_CATALOG.map((t) => t.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'))
        : [],
      tiposOs: [],
    },
    lastUpdatedAt: '',
    periodStart: filters.dataInicial,
    periodEnd: filters.dataFinal,
  };
}

export function formatRelatorioLastUpdated(isoTimestamp?: string): string {
  if (!isoTimestamp) return '--/--/----, --:--';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return '--/--/----, --:--';
  const datePart = parsed.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Bahia',
  });
  const timePart = parsed.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Bahia',
  });
  return `${datePart}, ${timePart}`;
}

export function formatCurrencyBRL(value: number): string {
  return (Number.isFinite(value) ? value : 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

let inFlightPromise: Promise<RelatorioPayload> | null = null;
let inFlightKey = '';

async function performSyncRequest(
  filters: RelatorioFilters,
  unit: UnitId = DEFAULT_UNIT_ID
): Promise<RelatorioPayload> {
  const resolvedUnit = normalizeUnitId(unit);
  const panelToken = getPanelToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (panelToken) {
    headers.Authorization = `Bearer ${panelToken}`;
  }

  const res = await fetch('/api/relatorio/sync', {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify({
      unit: resolvedUnit,
      unidade: resolvedUnit,
      mes: filters.mes,
      dataInicial: filters.dataInicial,
      dataFinal: filters.dataFinal,
      consultor: filters.consultor,
      tecnico: filters.tecnico,
      tipoOs: filters.tipoOs,
    }),
  });

  if (!isJsonResponse(res)) {
    markStaticHostMode();
    throw new RelatorioSyncError(
      'Modo estático ativo (sem servidor Node/Express). A sincronização ao vivo do MicroWork exige o servidor backend.',
      {
        status: res.status,
        code: 'STATIC_HOST_NON_JSON',
        isConfigMissing: true,
      }
    );
  }

  const rawText = await res.text();
  let parsed: unknown = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const obj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    const code = typeof obj.code === 'string' ? obj.code : undefined;
    const stage = typeof obj.stage === 'string' ? obj.stage : undefined;
    const missingVars = Array.isArray(obj.missingVars)
      ? obj.missingVars.filter((x): x is string => typeof x === 'string')
      : undefined;
    const partialFilterOptions =
      obj.partialFilterOptions && typeof obj.partialFilterOptions === 'object'
        ? (obj.partialFilterOptions as Partial<RelatorioFilterOptions>)
        : undefined;
    const msg =
      typeof obj.error === 'string' && obj.error.trim()
        ? obj.error.trim()
        : `Falha ao atualizar relatório (HTTP ${res.status}).`;

    const isPanelRequired = res.status === 401 && code === 'PANEL_AUTH_REQUIRED';

    throw new RelatorioSyncError(msg, {
      status: res.status,
      code,
      stage,
      missingVars,
      partialFilterOptions,
      isTokenLocked:
        res.status === 409 ||
        code === 'MICROWORK_CONFLICT' ||
        /token\s+locked\s+due\s+to\s+concurrent\s+access/i.test(msg),
      isAuthError: code === 'MICROWORK_AUTH_ERROR' || (res.status === 401 && !isPanelRequired),
      isForbidden:
        code === 'MICROWORK_FORBIDDEN' || (res.status === 403 && code !== 'CSRF_CHECK_FAILED'),
      isTokenMissing: code === 'MICROWORK_TOKEN_MISSING',
      isConfigMissing: code === 'MICROWORK_CONFIG_MISSING',
      isPanelAuthRequired: isPanelRequired,
    });
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new RelatorioSyncError('Resposta inválida recebida do servidor do relatório.', {
      status: res.status,
    });
  }

  return parsed as RelatorioPayload;
}

export async function syncRelatorioFromServer(
  filters: RelatorioFilters,
  unit: UnitId = DEFAULT_UNIT_ID
): Promise<RelatorioPayload> {
  const resolvedUnit = normalizeUnitId(unit);
  const key = JSON.stringify({ unit: resolvedUnit, filters });
  if (inFlightPromise && inFlightKey === key) {
    return inFlightPromise;
  }

  const run = performSyncRequest(filters, resolvedUnit).finally(() => {
    if (inFlightPromise === run) {
      inFlightPromise = null;
      inFlightKey = '';
    }
  });

  inFlightPromise = run;
  inFlightKey = key;
  return run;
}

export {
  buildMicroWorkFilterString,
  buildMicroWorkTerceiroPayload,
  MICROWORK_PROFILES,
} from './microworkProfiles';

export async function fetchRelatorioViaMicroWorkTerceiro(options?: {
  startDate?: string;
  endDate?: string;
  listaempresas?: number[];
}) {
  const { fetchMicroWorkTerceiroViaProxy } = await import('./microworkProfiles');
  return fetchMicroWorkTerceiroViaProxy('relatorio', {
    startDate: options?.startDate,
    endDate: options?.endDate,
    listaempresas: options?.listaempresas,
    authToken: getPanelToken(),
  });
}

function extractIsoDateFromMwText(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoMatch) return isoMatch[1];
  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(trimmed);
  if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  return '';
}

/**
 * Converte um payload `ObterDados` (`{ Data: [...] }`, array ou snapshot salvo)
 * em `RelatorioPayload` somando valores monetários em todas as linhas válidas
 * e contando OS/passagens sem duplicar OS.
 */
export async function buildRelatorioPayloadFromObterDados(
  rawPayload: unknown,
  filters: RelatorioFilters,
  fetchedAt?: string,
  unit: UnitId = DEFAULT_UNIT_ID
): Promise<RelatorioPayload | null> {
  const isVitoria = normalizeUnitId(unit) === DEFAULT_UNIT_ID;
  const {
    computeRelatorioKpisFromObterDados,
    parseObterDadosRelatorio,
  } = await import('./microworkObterDados');

  const allNormalized = parseObterDadosRelatorio(rawPayload);
  if (allNormalized.length === 0) return null;

  const consultorSet = new Set<string>(
    isVitoria ? CONSULTOR_CATALOG.map((c) => c.nome) : []
  );
  const tipoSet = new Set<string>();
  for (const r of allNormalized) {
    if (r.consultor) consultorSet.add(r.consultor);
    if (r.tipoOs) tipoSet.add(r.tipoOs);
  }

  const consultorFilterNorm = filters.consultor.trim().toLowerCase();
  const tipoFilterNorm = filters.tipoOs.trim().toLowerCase();

  const filtered = allNormalized.filter((r) => {
    const rowIso =
      extractIsoDateFromMwText(r.conclusao) ||
      extractIsoDateFromMwText(r.dataEmissao) ||
      extractIsoDateFromMwText(r.emissao);
    if (
      filters.mes !== 'ALL' &&
      rowIso &&
      (rowIso < filters.dataInicial || rowIso > filters.dataFinal)
    ) {
      return false;
    }
    if (
      consultorFilterNorm &&
      consultorFilterNorm !== 'todos' &&
      r.consultor.trim().toLowerCase() !== consultorFilterNorm
    ) {
      return false;
    }
    if (
      tipoFilterNorm &&
      tipoFilterNorm !== 'todos' &&
      r.tipoOs.trim().toLowerCase() !== tipoFilterNorm
    ) {
      return false;
    }
    return true;
  });

  const rowsToAggregate = filtered.length > 0 ? filtered : allNormalized;
  const kpis = computeRelatorioKpisFromObterDados(rowsToAggregate);

  const dailyMap = new Map<
    string,
    { dateIso: string; label: string; faturamento: number; passagens: number }
  >();
  const consultorMap = new Map<
    string,
    { nome: string; passagens: number; vendas: number; maoDeObra: number; mercadorias: number }
  >();
  const seenOsGlobal = new Set<string>();
  const assignedOsDaily = new Set<string>();
  const assignedOsConsultor = new Set<string>();

  for (let idx = 0; idx < rowsToAggregate.length; idx += 1) {
    const r = rowsToAggregate[idx];
    const osKey = (r.numeroOs || '').trim().toUpperCase() || `__row_${idx}`;
    seenOsGlobal.add(osKey);

    const dateIso =
      extractIsoDateFromMwText(r.conclusao) ||
      extractIsoDateFromMwText(r.dataEmissao) ||
      extractIsoDateFromMwText(r.emissao) ||
      filters.dataInicial;
    if (dateIso) {
      const [, m, d] = dateIso.split('-');
      let pt = dailyMap.get(dateIso);
      if (!pt) {
        pt = { dateIso, label: m && d ? `${d}/${m}` : dateIso, faturamento: 0, passagens: 0 };
        dailyMap.set(dateIso, pt);
      }
      pt.faturamento = Math.round((pt.faturamento + r.valorTotal) * 100) / 100;
      if (!assignedOsDaily.has(osKey)) {
        assignedOsDaily.add(osKey);
        pt.passagens += 1;
      }
    }

    const cName = r.consultor || '—';
    let cEntry = consultorMap.get(cName);
    if (!cEntry) {
      cEntry = { nome: cName, passagens: 0, vendas: 0, maoDeObra: 0, mercadorias: 0 };
      consultorMap.set(cName, cEntry);
    }
    cEntry.vendas = Math.round((cEntry.vendas + r.valorTotal) * 100) / 100;
    cEntry.maoDeObra = Math.round((cEntry.maoDeObra + r.totalServico) * 100) / 100;
    cEntry.mercadorias = Math.round((cEntry.mercadorias + r.totalMercadoria) * 100) / 100;
    if (!assignedOsConsultor.has(osKey)) {
      assignedOsConsultor.add(osKey);
      cEntry.passagens += 1;
    }
  }

  const consistentPassagens = seenOsGlobal.size;
  const consistentTicket =
    consistentPassagens > 0 ? Math.round((kpis.valorTotal / consistentPassagens) * 100) / 100 : 0;

  const cmvEstimado = Math.max(
    0,
    Math.round((kpis.totalMercadoria - kpis.lucroMercadorias) * 100) / 100
  );
  const rentPercent =
    kpis.totalMercadoria > 0
      ? Math.round((kpis.lucroMercadorias / kpis.totalMercadoria) * 10000) / 100
      : 0;

  return {
    summary: {
      vendasGerais: kpis.valorTotal,
      vendasMaoDeObra: kpis.totalServico,
      vendasMercadorias: kpis.totalMercadoria,
      passagens: consistentPassagens,
      ticketPorPassagem: consistentTicket,
      revisoes: kpis.totalRevisao,
    },
    mixMercadorias: EMPTY_MIX_MERCADORIAS.map((item) =>
      item.key === 'pecas'
        ? { ...item, valor: kpis.totalMercadoria, unidades: kpis.qtdeOs }
        : { ...item }
    ),
    serieDiaria: Array.from(dailyMap.values()).sort((a, b) => a.dateIso.localeCompare(b.dateIso)),
    performanceConsultor: Array.from(consultorMap.values()).sort((a, b) => b.vendas - a.vendas),
    performanceTecnico: [],
    topProdutos: [],
    rentabilidadePecas: {
      faturamentoPecas: kpis.totalMercadoria,
      cmvPecas: cmvEstimado,
      lucroPecas: kpis.lucroMercadorias,
      rentabilidadePercent: rentPercent,
    },
    filterOptions: {
      consultores: Array.from(consultorSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      tecnicos: isVitoria
        ? TECNICO_CATALOG.map((t) => t.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'))
        : [],
      tiposOs: Array.from(tipoSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    },
    lastUpdatedAt: fetchedAt || new Date().toISOString(),
    periodStart: filters.dataInicial,
    periodEnd: filters.dataFinal,
  };
}

/**
 * Busca o último snapshot válido de `/api/mw/relatorio` (GET) para manter o painel
 * funcional quando o servidor não tem sessão ativa (`CloudSession`/`cf_clearance`).
 */
export async function fetchRelatorioSnapshotPayload(
  filters: RelatorioFilters,
  unit: UnitId = DEFAULT_UNIT_ID
): Promise<{ payload: RelatorioPayload; fetchedAt?: string; rowCount: number } | null> {
  const resolvedUnit = normalizeUnitId(unit);
  const panelToken = getPanelToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (panelToken) {
    headers.Authorization = `Bearer ${panelToken}`;
  }

  try {
    const query = resolvedUnit === DEFAULT_UNIT_ID ? '' : `?unidade=${encodeURIComponent(resolvedUnit)}`;
    const res = await fetch(`/api/mw/relatorio${query}`, {
      method: 'GET',
      headers,
      credentials: 'include',
    });
    if (!isJsonResponse(res) || !res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      rows?: unknown[];
      fetchedAt?: string;
      rowCount?: number;
      snapshot?: { rows?: unknown[]; fetchedAt?: string; rowCount?: number } | null;
    } | null;
    if (!data?.ok) return null;
    const rawRows = Array.isArray(data.rows) && data.rows.length > 0
      ? data.rows
      : Array.isArray(data.snapshot?.rows)
        ? data.snapshot!.rows!
        : [];
    if (rawRows.length === 0) return null;
    const fetchedAt = data.fetchedAt || data.snapshot?.fetchedAt;
    const payload = await buildRelatorioPayloadFromObterDados(rawRows, filters, fetchedAt, resolvedUnit);
    if (!payload) return null;
    return { payload, fetchedAt, rowCount: rawRows.length };
  } catch {
    return null;
  }
}

/**
 * Envia um snapshot real de `ObterDados` (`{ Data: [...] }` ou array) para
 * `POST /api/mw/relatorio`, persistindo sem sobrescrever snapshot válido se vazio.
 */
export async function uploadRelatorioObterDadosSnapshot(
  rawPayload: unknown,
  filters: RelatorioFilters,
  unit: UnitId = DEFAULT_UNIT_ID
): Promise<{ payload: RelatorioPayload; fetchedAt?: string; rowCount: number }> {
  const resolvedUnit = normalizeUnitId(unit);
  const panelToken = getPanelToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (panelToken) {
    headers.Authorization = `Bearer ${panelToken}`;
  }

  const res = await fetch('/api/mw/relatorio', {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify({
      unit: resolvedUnit,
      unidade: resolvedUnit,
      payload: rawPayload,
      startDate: filters.dataInicial,
      endDate: filters.dataFinal,
    }),
  });

  if (!isJsonResponse(res)) {
    throw new RelatorioSyncError(
      'Modo estático ativo: não foi possível gravar o snapshot no servidor.',
      { status: res.status, code: 'STATIC_HOST_NON_JSON' }
    );
  }

  const parsed = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    code?: string;
    rows?: unknown[];
    rowCount?: number;
    fetchedAt?: string;
  } | null;

  if (!res.ok || !parsed?.ok) {
    throw new RelatorioSyncError(
      parsed?.error || `Falha ao salvar snapshot de relatório (HTTP ${res.status}).`,
      { status: res.status, code: parsed?.code }
    );
  }

  const built = await buildRelatorioPayloadFromObterDados(
    parsed.rows || rawPayload,
    filters,
    parsed.fetchedAt,
    resolvedUnit
  );
  if (!built) {
    throw new RelatorioSyncError(
      'Nenhum registro válido encontrado no JSON ObterDados importado.',
      { status: 422, code: 'MICROWORK_EMPTY_RESULT' }
    );
  }
  return {
    payload: built,
    fetchedAt: parsed.fetchedAt,
    rowCount: parsed.rowCount || 0,
  };
}

