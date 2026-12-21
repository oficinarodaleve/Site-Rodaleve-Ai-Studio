import { isJsonResponse, markStaticHostMode } from './staticFallback.ts';

export const MICROWORK_TERCEIRO_URL = 'https://microworkcloud.com.br/api/integracao/terceiro';
export const MICROWORK_TERCEIRO_HOST = 'microworkcloud.com.br';
export const MICROWORK_DEFAULT_IDIOMA = 1;
export const MICROWORK_DEFAULT_EMPRESAS: readonly number[] = [1, 2, 3];

export type MicroWorkProfileContext = 'box' | 'relatorio' | 'seguradoras';

export type MicroWorkFilterValue = string | number | boolean | null;

export interface MicroWorkProfileConfig {
  context: MicroWorkProfileContext;
  label: string;
  idrelatorioconfiguracao: number;
  idrelatorioconsulta: number;
  idrelatorioconfiguracaoleiaute: number;
  idrelatoriousuarioleiaute: number;
  ididioma: number;
  listaempresas: number[];
  dateKeys: {
    startKey: 'Periododeemissaoinicial' | 'Periododeconclusaoinicial';
    endKey: 'Periododeemissaofinal' | 'Periododeconclusaofinal';
  };
  defaultPeriod: {
    startDate: string;
    endDate: string;
  };
  defaultFilters: Record<string, MicroWorkFilterValue>;
}

/**
 * Configuração central dos 3 contextos da API MicroWork (`POST /api/integracao/terceiro`),
 * reutilizada pelas abas Box, Relatório e Seguradoras.
 */
export const MICROWORK_PROFILES: Record<MicroWorkProfileContext, MicroWorkProfileConfig> = {
  box: {
    context: 'box',
    label: 'BOX Oficina',
    idrelatorioconfiguracao: 190,
    idrelatorioconsulta: 95,
    idrelatorioconfiguracaoleiaute: 190,
    idrelatoriousuarioleiaute: 400,
    ididioma: MICROWORK_DEFAULT_IDIOMA,
    listaempresas: [...MICROWORK_DEFAULT_EMPRESAS],
    dateKeys: {
      startKey: 'Periododeemissaoinicial',
      endKey: 'Periododeemissaofinal',
    },
    defaultPeriod: {
      startDate: '2026-12-17',
      endDate: '2026-12-17',
    },
    defaultFilters: {
      Tipodeordemdeservico: null,
      OSSituacao: '1,4,8,2,5',
      Tipoitem: '3,1,4,2',
      ItensServicosCancelados: 'False',
      TipoVeiculoOS: '1,2',
      ConsiderarTecnico: 'True',
      Consultor: null,
      Tecnico: null,
      Cliente: null,
      Seguradora: null,
      Placa: null,
      NumeroOS: null,
    },
  },
  relatorio: {
    context: 'relatorio',
    label: 'Relatório Oficina',
    idrelatorioconfiguracao: 188,
    idrelatorioconsulta: 95,
    idrelatorioconfiguracaoleiaute: 188,
    idrelatoriousuarioleiaute: 16,
    ididioma: MICROWORK_DEFAULT_IDIOMA,
    listaempresas: [...MICROWORK_DEFAULT_EMPRESAS],
    dateKeys: {
      startKey: 'Periododeconclusaoinicial',
      endKey: 'Periododeconclusaofinal',
    },
    defaultPeriod: {
      startDate: '2026-12-01',
      endDate: '2026-12-17',
    },
    defaultFilters: {
      SomenteMercadoriaOriginalFabrica: 'False',
      NumeroColeta: '',
      VeiculoCliente: null,
      Municipio: null,
      Tipoitem: '3,1,4,2',
      Tiposervico: null,
      IdsServicos: null,
      NumeroOS: null,
      IdsMercadorias: null,
      TipoMercadoria: null,
      MarcaMercadoria: null,
      Modelo: null,
      Periododeconclusaofinal: '__END_DATE__',
      Consultor: null,
      Periododeconclusaoinicial: '__START_DATE__',
      Tecnico: null,
      AnoInicial: 0,
      AnoFinal: 9999,
      ItensServicosCancelados: 'True',
      TipoRecepcao: null,
      EstadoVeiculo: null,
      Pessoa: null,
      TipoVeiculoOS: '1,2',
      TipoBaixaDocumento: null,
      NomeEmissaoDocumento: null,
      SituacaoConcluidaNF: null,
      Tipodeordemdeservico: null,
      TipoOrdemServicoInterno: null,
      TipoDeVeiculoModelo: null,
      NumeroContratoFrotista: '',
      EquipeAtendimentoFrotista: null,
      GrupoDoModelo: null,
      SomenteManutencaoFrotista: 'False',
      NaoIncluirPessoa: null,
      Segmento: null,
      FontePagadora: null,
      ConsiderarTecnico: 'True',
    },
  },
  seguradoras: {
    context: 'seguradoras',
    label: 'Seguradoras & Associações',
    idrelatorioconfiguracao: 190,
    idrelatorioconsulta: 95,
    idrelatorioconfiguracaoleiaute: 190,
    idrelatoriousuarioleiaute: 228,
    ididioma: MICROWORK_DEFAULT_IDIOMA,
    listaempresas: [...MICROWORK_DEFAULT_EMPRESAS],
    dateKeys: {
      startKey: 'Periododeemissaoinicial',
      endKey: 'Periododeemissaofinal',
    },
    defaultPeriod: {
      startDate: '2026-12-01',
      endDate: '2026-12-17',
    },
    defaultFilters: {
      SomenteMercadoriaOriginalFabrica: 'False',
      NumeroColeta: '',
      SituacaoConcluidaNF: null,
      VeiculoCliente: null,
      Periododeemissaofinal: '__END_DATE__',
      Periododeemissaoinicial: '__START_DATE__',
      Modelo: null,
      Tipodeordemdeservico: '46,47,48,81',
      Consultor: null,
      Pessoa: null,
      Tiposervico: null,
      Tecnico: null,
      NumeroOS: null,
      OSSituacao: '1,8,2,5',
      Tipoitem: '3,1,4,2',
      ItensServicosCancelados: 'False',
      Municipio: null,
      TipoRecepcao: null,
      EstadoVeiculo: null,
      TipoOrdemServicoInterno: null,
      TipoBaixaDocumento: null,
      NomeEmissaoDocumento: null,
      NumeroContratoFrotista: '',
      EquipeAtendimentoFrotista: null,
      TipoVeiculoOS: '1,2',
      TipoDeVeiculoModelo: null,
      GrupoDoModelo: null,
      SomenteManutencaoFrotista: 'False',
      NaoIncluirPessoa: null,
      Segmento: null,
      FontePagadora: null,
      ConsiderarTecnico: 'True',
    },
  },
};

export interface MicroWorkTerceiroRequestPayload {
  idrelatorioconfiguracao: number;
  idrelatorioconsulta: number;
  idrelatorioconfiguracaoleiaute: number;
  idrelatoriousuarioleiaute: number;
  ididioma: number;
  listaempresas: number[];
  filtros: string;
}

export interface MicroWorkTerceiroBuildOptions {
  startDate?: string | null;
  endDate?: string | null;
  listaempresas?: Array<number | string> | null;
  extraFilters?: Record<string, MicroWorkFilterValue | undefined> | null;
}

export function isIsoDateYmd(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

/**
 * Retorna o intervalo completo do mês atual (`YYYY-MM-01` até o último dia do mês).
 */
export function getCurrentMonthIsoRange(now: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const mm = String(monthIndex + 1).padStart(2, '0');
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const dd = String(lastDay).padStart(2, '0');
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${dd}`,
  };
}

export function normalizeMicroWorkEmpresas(
  input?: Array<number | string> | null,
  fallback: readonly number[] = MICROWORK_DEFAULT_EMPRESAS
): number[] {
  if (!Array.isArray(input) || input.length === 0) {
    return [...fallback];
  }
  const seen = new Set<number>();
  const normalized: number[] = [];
  for (const item of input) {
    const num = typeof item === 'number' ? item : Number.parseInt(String(item).trim(), 10);
    if (Number.isInteger(num) && num > 0 && num <= 999999 && !seen.has(num)) {
      seen.add(num);
      normalized.push(num);
    }
  }
  return normalized.length > 0 ? normalized : [...fallback];
}

function sanitizeFilterSegment(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/;+/g, ',')
    .trim();
}

function serializeFilterValue(value: MicroWorkFilterValue): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null';
  if (value === '') return '';
  return sanitizeFilterSegment(value);
}

/**
 * Monta a string de `filtros` em linha única (sem quebras de linha nem espaços extras)
 * com datas dinâmicas e fallback seguro para o período padrão de cada contexto.
 */
export function buildMicroWorkFilterString(
  context: MicroWorkProfileContext,
  options?: Pick<MicroWorkTerceiroBuildOptions, 'startDate' | 'endDate' | 'extraFilters'>
): string {
  const profile = MICROWORK_PROFILES[context];
  const startDate = isIsoDateYmd(options?.startDate)
    ? options!.startDate!.trim()
    : profile.defaultPeriod.startDate;
  const endDate = isIsoDateYmd(options?.endDate)
    ? options!.endDate!.trim()
    : profile.defaultPeriod.endDate;

  const mergedDefaults: Record<string, MicroWorkFilterValue> = {
    ...profile.defaultFilters,
  };

  const hasOrderedDatePlaceholders =
    profile.dateKeys.startKey in mergedDefaults || profile.dateKeys.endKey in mergedDefaults;

  if (options?.extraFilters && typeof options.extraFilters === 'object') {
    for (const [rawKey, rawVal] of Object.entries(options.extraFilters)) {
      if (rawVal === undefined) continue;
      const cleanKey = rawKey.replace(/[^A-Za-z0-9_]/g, '').trim();
      if (!cleanKey) continue;
      if (cleanKey === profile.dateKeys.startKey || cleanKey === profile.dateKeys.endKey) {
        continue;
      }
      if (cleanKey === '__proto__' || cleanKey === 'constructor' || cleanKey === 'prototype') {
        continue;
      }
      mergedDefaults[cleanKey] = rawVal;
    }
  }

  const entries: Array<[string, MicroWorkFilterValue]> = [];
  if (!hasOrderedDatePlaceholders) {
    entries.push([profile.dateKeys.startKey, startDate]);
    entries.push([profile.dateKeys.endKey, endDate]);
  }

  for (const [k, v] of Object.entries(mergedDefaults)) {
    if (k === profile.dateKeys.startKey && v === '__START_DATE__') {
      entries.push([k, startDate]);
    } else if (k === profile.dateKeys.endKey && v === '__END_DATE__') {
      entries.push([k, endDate]);
    } else {
      entries.push([k, v]);
    }
  }

  return entries
    .map(([k, v]) => `${k}=${serializeFilterValue(v)}`)
    .join(';')
    .replace(/[\r\n]+/g, '')
    .trim();
}

/**
 * Constrói o payload JSON completo pronto para envio ao endpoint
 * `POST https://microworkcloud.com.br/api/integracao/terceiro`.
 */
export function buildMicroWorkTerceiroPayload(
  context: MicroWorkProfileContext,
  options?: MicroWorkTerceiroBuildOptions
): MicroWorkTerceiroRequestPayload {
  const profile = MICROWORK_PROFILES[context];
  return {
    idrelatorioconfiguracao: profile.idrelatorioconfiguracao,
    idrelatorioconsulta: profile.idrelatorioconsulta,
    idrelatorioconfiguracaoleiaute: profile.idrelatorioconfiguracaoleiaute,
    idrelatoriousuarioleiaute: profile.idrelatoriousuarioleiaute,
    ididioma: MICROWORK_DEFAULT_IDIOMA,
    listaempresas: normalizeMicroWorkEmpresas(options?.listaempresas, profile.listaempresas),
    filtros: buildMicroWorkFilterString(context, options),
  };
}

export interface MicroWorkProxyResponse<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  context: MicroWorkProfileContext;
  rows: T[];
  rawData?: unknown;
  source?: 'microwork-live' | 'persisted-snapshot' | 'error';
  fetchedAt?: string;
  seguradorasCandidates?: Array<Record<string, unknown>>;
  snapshot?: {
    fetchedAt: string;
    rowCount: number;
    rows: T[];
    seguradorasCandidates?: Array<Record<string, unknown>>;
  } | null;
  networkBlocked?: boolean;
  challengeDetected?: boolean;
  rayId?: string;
  payloadSent?: MicroWorkTerceiroRequestPayload;
  code?:
    | 'STATIC_HOST_NON_JSON'
    | 'CORS_OR_NETWORK_ERROR'
    | 'MW_AGENT_AUTH_REQUIRED'
    | 'PANEL_AUTH_REQUIRED'
    | 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK'
    | 'MICROWORK_TOKEN_MISSING'
    | 'MICROWORK_AUTH_ERROR'
    | 'MICROWORK_FORBIDDEN'
    | 'MICROWORK_CONFLICT'
    | 'MICROWORK_INVALID_RESPONSE'
    | 'MICROWORK_EMPTY_RESULT'
    | 'MICROWORK_ERROR';
  errorMessage?: string;
}

/**
 * Cliente seguro para o front-end: consulta o agente intermediário server-side
 * (`/api/mw/box`, `/api/mw/relatorio` ou `/api/mw/seguradoras`), sem depender de
 * `cf_clearance` ou Bearer Token no navegador.
 */
export async function fetchMicroWorkTerceiroViaProxy<T = Record<string, unknown>>(
  context: MicroWorkProfileContext,
  options?: MicroWorkTerceiroBuildOptions & {
    authToken?: string | null;
    gestorApiKey?: string | null;
    snapshotOnly?: boolean;
    proxyUrl?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<MicroWorkProxyResponse<T>> {
  const doFetch = options?.fetchImpl ?? fetch;
  const targetUrl = options?.proxyUrl?.trim() || `/api/mw/${context}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options?.authToken && options.authToken.trim()) {
    headers.Authorization = `Bearer ${options.authToken.trim()}`;
  }
  if (options?.gestorApiKey && options.gestorApiKey.trim()) {
    headers['X-Gestor-Api-Key'] = options.gestorApiKey.trim();
  }

  try {
    const res = await doFetch(targetUrl, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({
        context,
        startDate: options?.startDate || undefined,
        endDate: options?.endDate || undefined,
        listaempresas: options?.listaempresas || undefined,
        extraFilters: options?.extraFilters || undefined,
        snapshotOnly: options?.snapshotOnly || undefined,
      }),
    });

    if (!isJsonResponse(res)) {
      markStaticHostMode();
      return {
        ok: false,
        status: res.status || 200,
        context,
        rows: [],
        code: 'STATIC_HOST_NON_JSON',
        errorMessage:
          'Modo estático ativo (sem servidor proxy Node/Express). Configure o agente intermediário em rede/IP autorizado para consultar a MicroWork.',
      };
    }

    const parsed = (await res.json().catch(() => null)) as {
      ok?: boolean;
      code?: MicroWorkProxyResponse['code'];
      error?: string;
      rows?: T[];
      data?: unknown;
      source?: 'microwork-live' | 'persisted-snapshot' | 'error';
      fetchedAt?: string;
      seguradorasCandidates?: Array<Record<string, unknown>>;
      snapshot?: MicroWorkProxyResponse<T>['snapshot'];
      networkBlocked?: boolean;
      challengeDetected?: boolean;
      rayId?: string;
      payloadSent?: MicroWorkTerceiroRequestPayload;
    } | null;

    if (!res.ok || !parsed?.ok) {
      return {
        ok: false,
        status: res.status,
        context,
        rows: [],
        code: parsed?.code || (res.status === 401 ? 'PANEL_AUTH_REQUIRED' : 'MICROWORK_ERROR'),
        networkBlocked: Boolean(parsed?.networkBlocked),
        challengeDetected: Boolean(parsed?.challengeDetected),
        rayId: parsed?.rayId,
        snapshot: parsed?.snapshot ?? null,
        errorMessage:
          parsed?.error || `Falha ao consultar MicroWork (${context}) · HTTP ${res.status}.`,
        payloadSent: parsed?.payloadSent,
      };
    }

    return {
      ok: true,
      status: res.status,
      context,
      rows: Array.isArray(parsed.rows) ? parsed.rows : [],
      rawData: parsed.data,
      source: parsed.source,
      fetchedAt: parsed.fetchedAt,
      seguradorasCandidates: parsed.seguradorasCandidates,
      snapshot: parsed.snapshot ?? null,
      payloadSent: parsed.payloadSent,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Erro de rede';
    const isCors = /cors|failed to fetch|networkerror|load failed/i.test(rawMsg);
    return {
      ok: false,
      status: 0,
      context,
      rows: [],
      code: 'CORS_OR_NETWORK_ERROR',
      errorMessage: isCors
        ? 'Falha de rede ou bloqueio CORS ao acessar o agente intermediário MicroWork.'
        : rawMsg,
    };
  }
}
