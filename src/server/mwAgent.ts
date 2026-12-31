import crypto from 'node:crypto';
import {
  ensureDatabaseSeeded,
  getIntegrationRow,
  getSettingValue,
  upsertSettingValue,
} from '../db/repository.ts';
import {
  attemptMicroWorkAuthRecovery,
  captureMicroWorkNewToken,
  DEFAULT_MICROWORK_BASE_URL,
  DEFAULT_MICROWORK_SCHEMA,
  getEffectiveMicroWorkToken,
  normalizeBearerToken,
  normalizeMicroWorkSchema,
} from './microwork.ts';
import { getStoredPanelModulesDocument, getStoredPanelSecrets } from './panelConfig.ts';
import { pickString } from '../utils/boxNormalize.ts';
import {
  buildMicroWorkTerceiroPayload,
  getCurrentMonthIsoRange,
  isIsoDateYmd,
  MICROWORK_PROFILES,
  MICROWORK_TERCEIRO_HOST,
  MICROWORK_TERCEIRO_URL,
  type MicroWorkFilterValue,
  type MicroWorkProfileContext,
  type MicroWorkTerceiroRequestPayload,
} from '../utils/microworkProfiles.ts';
import {
  computeRelatorioKpisFromObterDados,
  extractObterDadosRows,
  parseObterDadosRelatorio,
  parseObterDadosSeguradoraRow,
  type NormalizedObterDadosRelatorioRow,
  type NormalizedObterDadosSeguradoraRow,
  type ObterDadosRelatorioKpis,
} from '../utils/microworkObterDados.ts';
import type { InsurerOrder } from '../types.ts';
import {
  normalizeOsNumber,
  normalizePlate,
  sanitizeInsurerEntityType,
  sanitizeOpenedAtDate,
} from '../utils/seguradoras.ts';
import {
  getUnitLabel,
  normalizeUnitId,
  partitionRowsByTargetUnit,
  type UnitId,
} from '../utils/units.ts';

export const MW_SNAPSHOT_SETTING_PREFIX = 'mw_agent_snapshot_';
const MW_DEFAULT_TIMEOUT_MS = 25000;
const MW_CONFLICT_RETRY_DELAY_MS = 1200;
const MW_MAX_PERSISTED_ROWS = 25000;
const MW_MAX_INGEST_ROWS = 25000;

function buildMwRelatorioRowDedupKey(row: Record<string, unknown>): string {
  const keys = Object.keys(row).sort();
  return keys
    .map((k) => {
      const val = row[k];
      if (val === null || val === undefined) return `${k}=`;
      if (typeof val === 'number' && Number.isFinite(val)) {
        return `${k}=${Math.round((val + Number.EPSILON) * 100) / 100}`;
      }
      if (typeof val === 'object') {
        return `${k}=${JSON.stringify(val)}`;
      }
      return `${k}=${String(val).trim().replace(/\s+/g, ' ').toUpperCase()}`;
    })
    .join('\u001f');
}

export function mergeMwRelatorioRowsIdempotent(
  existingRows: Record<string, unknown>[],
  incomingRows: Record<string, unknown>[]
): {
  rows: Record<string, unknown>[];
  addedCount: number;
  duplicateCount: number;
} {
  const seen = new Set<string>();
  const merged: Record<string, unknown>[] = [];
  let duplicateCount = 0;

  for (const row of existingRows) {
    if (!row || typeof row !== 'object') continue;
    const key = buildMwRelatorioRowDedupKey(row);
    if (seen.has(key)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(key);
    merged.push(row);
  }

  let addedCount = 0;
  for (const row of incomingRows) {
    if (!row || typeof row !== 'object') continue;
    const key = buildMwRelatorioRowDedupKey(row);
    if (seen.has(key)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(key);
    merged.push(row);
    addedCount += 1;
  }

  return { rows: merged, addedCount, duplicateCount };
}

export type MwAgentErrorCode =
  | 'MW_AGENT_AUTH_REQUIRED'
  | 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK'
  | 'MICROWORK_TOKEN_MISSING'
  | 'MICROWORK_AUTH_ERROR'
  | 'MICROWORK_FORBIDDEN'
  | 'MICROWORK_CONFLICT'
  | 'MICROWORK_NETWORK_ERROR'
  | 'MICROWORK_INVALID_RESPONSE'
  | 'MICROWORK_EMPTY_RESULT'
  | 'MICROWORK_ERROR';

export interface CloudflareChallengeDetection {
  blocked: boolean;
  reason?: string;
  rayId?: string;
  matchedSignal?: string;
}

export interface MwAgentSnapshot {
  context: MicroWorkProfileContext;
  unit?: UnitId;
  schema: string;
  fetchedAt: string;
  startDate: string;
  endDate: string;
  listaempresas: number[];
  payloadSent?: MicroWorkTerceiroRequestPayload;
  rowCount: number;
  rows: Record<string, unknown>[];
  seguradorasNormalized?: NormalizedObterDadosSeguradoraRow[];
  seguradorasCandidates?: Partial<InsurerOrder>[];
  relatorioRows?: NormalizedObterDadosRelatorioRow[];
  relatorioKpis?: ObterDadosRelatorioKpis;
}

export interface MwAgentQueryResult {
  ok: boolean;
  status: number;
  context: MicroWorkProfileContext;
  unit?: UnitId;
  schema: string;
  source: 'microwork-live' | 'persisted-snapshot' | 'synced-snapshot' | 'error';
  rows: Record<string, unknown>[];
  rowCount: number;
  skippedOtherUnit?: number;
  skippedOtherUnitLabel?: string | null;
  seguradorasNormalized?: NormalizedObterDadosSeguradoraRow[];
  seguradorasCandidates?: Partial<InsurerOrder>[];
  relatorioRows?: NormalizedObterDadosRelatorioRow[];
  relatorioKpis?: ObterDadosRelatorioKpis;
  payloadSent?: MicroWorkTerceiroRequestPayload;
  fetchedAt?: string;
  tokenRotated?: boolean;
  retryAttempted?: boolean;
  networkBlocked?: boolean;
  challengeDetected?: boolean;
  rayId?: string;
  code?: MwAgentErrorCode;
  error?: string;
  snapshot?: MwAgentSnapshot | null;
}

interface SchemaRuntimeState {
  bearerToken: string;
  updatedAt: number;
}

// Estado em memória e locks estritamente isolados por schema (ex.: org000485)
const schemaLockTails = new Map<string, Promise<void>>();
const schemaRefreshInFlight = new Map<
  string,
  Promise<{ recovered: boolean; token: string; useCookieOnly: boolean }>
>();
const schemaTokenMemory = new Map<string, SchemaRuntimeState>();
const memorySnapshots = new Map<string, MwAgentSnapshot>();

/**
 * Resolve a chave de snapshot preservando 100% de compatibilidade com Vitória da Conquista:
 * - Vitória (ou contextos não-relatorio): `relatorio`, `box`, `seguradoras`
 * - Guanambi no relatório: `relatorio__guanambi`
 */
export function getSnapshotStorageKey(
  context: MicroWorkProfileContext,
  unit?: UnitId | string | null
): string {
  if (context === 'relatorio' && normalizeUnitId(unit) === 'guanambi') {
    return 'relatorio__guanambi';
  }
  return context;
}

/**
 * Executa uma operação sob lock exclusivo por schema para impedir tempestade de refresh
 * e colisões de sessão (HTTP 409) na API MicroWork.
 */
export function runWithSchemaLock<T>(schema: string, task: () => Promise<T>): Promise<T> {
  const key = normalizeMicroWorkSchema(schema || DEFAULT_MICROWORK_SCHEMA);
  const previous = schemaLockTails.get(key) ?? Promise.resolve();
  const execution = previous.then(() => task());
  const nextTail = execution.then(
    () => undefined,
    () => undefined
  );
  schemaLockTails.set(key, nextTail);
  void nextTail.finally(() => {
    if (schemaLockTails.get(key) === nextTail) {
      schemaLockTails.delete(key);
    }
  });
  return execution;
}

export function getInMemorySchemaBearer(schema: string): string {
  const key = normalizeMicroWorkSchema(schema || DEFAULT_MICROWORK_SCHEMA);
  return schemaTokenMemory.get(key)?.bearerToken || '';
}

export function setInMemorySchemaBearer(schema: string, rawToken: string): string {
  const key = normalizeMicroWorkSchema(schema || DEFAULT_MICROWORK_SCHEMA);
  const cleaned = normalizeBearerToken(rawToken);
  if (cleaned) {
    schemaTokenMemory.set(key, { bearerToken: cleaned, updatedAt: Date.now() });
  }
  return cleaned;
}

export function resetMwAgentMemoryForTests(): void {
  schemaLockTails.clear();
  schemaRefreshInFlight.clear();
  schemaTokenMemory.clear();
  memorySnapshots.clear();
}

/**
 * Extrai token atualizado do header `x-new-token` (ou cabeçalhos equivalentes)
 * e atualiza imediatamente o Bearer em memória para o schema atual.
 */
export function updateBearerFromResponseHeaders(
  schema: string,
  headers: Headers,
  baseToken?: string,
  persistToDb = true
): { rotated: boolean; token: string } {
  const rawNewToken =
    headers.get('x-new-token') ||
    headers.get('X-New-Token') ||
    headers.get('x-refresh-token') ||
    headers.get('x-access-token') ||
    '';

  const cleaned = normalizeBearerToken(rawNewToken);
  if (!cleaned || cleaned.length <= 10) {
    return { rotated: false, token: '' };
  }

  setInMemorySchemaBearer(schema, cleaned);
  captureMicroWorkNewToken(headers, baseToken, persistToDb);
  return { rotated: true, token: cleaned };
}

/**
 * Detecta desafios HTML do Cloudflare / WAF (ex.: "Just a moment", `cf-mitigated`,
 * `/cdn-cgi/challenge-platform`, bloqueio de IP) para retornar erro específico de rede/IP.
 */
export function detectCloudflareWafChallenge(
  status: number,
  headers: Headers,
  rawBody: string
): CloudflareChallengeDetection {
  const rayId = headers.get('cf-ray')?.trim() || undefined;
  const cfMitigated = (headers.get('cf-mitigated') || '').trim().toLowerCase();
  const contentType = (headers.get('content-type') || '').trim().toLowerCase();
  const body = String(rawBody || '');
  const trimmed = body.trim();
  const isHtml =
    contentType.includes('text/html') ||
    contentType.includes('application/xhtml') ||
    /^<!doctype\s+html|^<html\b/i.test(trimmed);

  if (cfMitigated.includes('challenge') || cfMitigated.includes('block')) {
    return {
      blocked: true,
      rayId,
      matchedSignal: `cf-mitigated:${cfMitigated}`,
      reason:
        'Bloqueio de rede/IP detectado (desafio Cloudflare WAF via cabeçalho cf-mitigated). Execute o agente intermediário em rede ou IP autorizado.',
    };
  }

  const patterns: Array<{ label: string; regex: RegExp }> = [
    { label: 'just-a-moment', regex: /<title>\s*just a moment\b|just a moment\.\.\./i },
    { label: 'cf-challenge-platform', regex: /\/cdn-cgi\/challenge-platform/i },
    { label: 'cf-turnstile-or-browser-check', regex: /cf-browser-verification|_cf_chl_opt|cf-challenge-running/i },
    { label: 'attention-required-cloudflare', regex: /attention required!\s*\|\s*cloudflare/i },
    { label: 'sorry-you-have-been-blocked', regex: /sorry,\s*you have been blocked/i },
    { label: 'enable-js-cookies-challenge', regex: /enable javascript and cookies to continue/i },
    { label: 'cloudflare-access-denied', regex: /error\s*1020|access denied[\s\S]{0,120}cloudflare/i },
  ];

  if (isHtml || status === 403 || status === 503 || status === 429) {
    for (const p of patterns) {
      if (p.regex.test(body)) {
        return {
          blocked: true,
          rayId,
          matchedSignal: p.label,
          reason:
            'Bloqueio de rede/IP detectado: a MicroWork retornou página de desafio Cloudflare/WAF ("Just a moment"). Rode o agente intermediário na rede ou IP liberado pela oficina.',
        };
      }
    }
  }

  return { blocked: false, rayId };
}

/**
 * Valida a chave de acesso interna do Gestor (`GESTOR_MW_AGENT_KEY`) usando
 * comparação em tempo constante (SHA-256 + timingSafeEqual).
 */
export function verifyGestorAgentApiKey(candidateRaw: string | null | undefined): boolean {
  const configured = (process.env.GESTOR_MW_AGENT_KEY || '').trim();
  const candidate = String(candidateRaw || '').trim();
  if (!configured || !candidate) return false;
  const a = crypto.createHash('sha256').update(configured).digest();
  const b = crypto.createHash('sha256').update(candidate).digest();
  return crypto.timingSafeEqual(a, b);
}

export function extractGestorApiKeyFromHeaders(headers: Record<string, unknown>): string {
  const xGestor = headers['x-gestor-api-key'];
  if (typeof xGestor === 'string' && xGestor.trim()) return xGestor.trim();
  const xApi = headers['x-api-key'];
  if (typeof xApi === 'string' && xApi.trim()) return xApi.trim();
  const auth = headers.authorization;
  if (typeof auth === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (match?.[1]) return match[1].trim();
  }
  return '';
}

/**
 * Converte uma linha bruta da consulta MicroWork (`seguradoras`) em um candidato
 * compatível com a aba Seguradoras & Associações (sem sobrescrever dados locais).
 */
export function mapMicroWorkRowToSeguradoraCandidate(
  row: Record<string, unknown>,
  nowIso: string
): Partial<InsurerOrder> | null {
  const normalized = parseObterDadosSeguradoraRow(row);
  const osNumber = normalizeOsNumber(normalized.numeroOs);
  const plate = normalizePlate(normalized.placa);
  if (!osNumber && !plate) return null;

  const bikeModel = normalized.modelo;
  const customerName = normalized.cliente;
  const whatsapp = pickString(row, [
    'Telefone',
    'Celular',
    'WhatsApp',
    'Fone',
    'TelefoneCliente',
    'whatsapp',
  ]);
  const insurerName = normalized.seguradora || normalized.tipo;
  const consultantName = normalized.consultor;
  const rawOpened = normalized.emissao;
  const rawStatus = pickString(row, ['Situacao', 'OSSituacao', 'Status', 'status']);
  const explicitNotes = pickString(row, ['Observacao', 'Observacoes', 'Defeito', 'observacoes']);
  const extraParts: string[] = [];
  if (normalized.chassi) extraParts.push(`Chassi: ${normalized.chassi}`);
  if (normalized.diasOficina > 0) extraParts.push(`Dias oficina: ${normalized.diasOficina}`);
  if (normalized.valorTotal > 0) {
    extraParts.push(
      `Total: R$ ${normalized.valorTotal.toFixed(2).replace('.', ',')}`
    );
  }
  const notes = [explicitNotes, extraParts.join(' · ')].filter(Boolean).join(' | ');

  const lowerStatus = rawStatus.toLowerCase();
  const status: InsurerOrder['status'] =
    lowerStatus.includes('conclu') || lowerStatus.includes('entreg')
      ? 'Concluída'
      : lowerStatus.includes('fech') || lowerStatus.includes('fatur')
        ? 'Fechado'
        : lowerStatus.includes('pend') || lowerStatus.includes('aguard')
          ? 'Pendente'
          : 'Em Aberto';

  return {
    id: osNumber ? `mw-os-${osNumber}` : `mw-pl-${plate}`,
    os_number: osNumber,
    plate,
    bike_model: bikeModel,
    customer_name: customerName,
    whatsapp,
    insurer_name: insurerName || 'Seguradora (MicroWork)',
    insurer_type: sanitizeInsurerEntityType(undefined, insurerName),
    consultant_name: consultantName,
    status,
    vistoria_status: 'Não necessária',
    notes,
    opened_at: sanitizeOpenedAtDate(rawOpened, nowIso.slice(0, 10)),
    created_at: nowIso,
    updated_at: nowIso,
    updated_by: 'MicroWork Agente',
  };
}

export async function persistMwSnapshot(snapshot: MwAgentSnapshot): Promise<void> {
  const storageKey = getSnapshotStorageKey(snapshot.context, snapshot.unit);
  memorySnapshots.set(storageKey, snapshot);
  const isTestRuntime = Boolean(process.env.NODE_TEST_CONTEXT) || process.env.NODE_ENV === 'test';
  if (isTestRuntime) return;
  try {
    const trimmedSnapshot: MwAgentSnapshot = {
      ...snapshot,
      rows: snapshot.rows.slice(0, MW_MAX_PERSISTED_ROWS),
      ...(snapshot.seguradorasNormalized
        ? { seguradorasNormalized: snapshot.seguradorasNormalized.slice(0, MW_MAX_PERSISTED_ROWS) }
        : {}),
      ...(snapshot.seguradorasCandidates
        ? { seguradorasCandidates: snapshot.seguradorasCandidates.slice(0, MW_MAX_PERSISTED_ROWS) }
        : {}),
      ...(snapshot.relatorioRows
        ? { relatorioRows: snapshot.relatorioRows.slice(0, MW_MAX_PERSISTED_ROWS) }
        : {}),
    };
    await upsertSettingValue(
      `${MW_SNAPSHOT_SETTING_PREFIX}${storageKey}`,
      JSON.stringify(trimmedSnapshot)
    );
  } catch (err) {
    console.warn(
      `[MW AGENT] Falha ao persistir snapshot (${storageKey}):`,
      err instanceof Error ? err.message : 'erro desconhecido'
    );
  }
}

export async function getPersistedMwSnapshot(
  context: MicroWorkProfileContext,
  unit?: UnitId | string | null
): Promise<MwAgentSnapshot | null> {
  const storageKey = getSnapshotStorageKey(context, unit);
  const mem = memorySnapshots.get(storageKey);
  if (mem) return mem;
  try {
    await ensureDatabaseSeeded();
    const raw = await getSettingValue(`${MW_SNAPSHOT_SETTING_PREFIX}${storageKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MwAgentSnapshot | null;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.rows)) {
      return null;
    }
    memorySnapshots.set(storageKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function sanitizeMicroWorkCookie(raw?: string | null): string {
  return String(raw || '')
    .replace(/[\r\n]/g, '')
    .trim();
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

async function performSingleSchemaRefresh(ctx: {
  schema: string;
  failedToken: string;
  dbSecretValue?: string | null;
  cookie: string;
  baseToken: string;
  customRecovery?: () => Promise<{ recovered: boolean; token: string; useCookieOnly: boolean }>;
}): Promise<{ recovered: boolean; token: string; useCookieOnly: boolean }> {
  const existing = schemaRefreshInFlight.get(ctx.schema);
  if (existing) {
    return existing;
  }

  const run = (async () => {
    const latestMem = getInMemorySchemaBearer(ctx.schema);
    if (latestMem && latestMem !== ctx.failedToken) {
      return { recovered: true, token: latestMem, useCookieOnly: false };
    }

    if (ctx.customRecovery) {
      const custom = await ctx.customRecovery();
      if (custom.recovered && custom.token) {
        setInMemorySchemaBearer(ctx.schema, custom.token);
      }
      return custom;
    }

    const res = await attemptMicroWorkAuthRecovery({
      baseUrl: DEFAULT_MICROWORK_BASE_URL,
      schema: ctx.schema,
      failedToken: ctx.failedToken,
      dbSecretValue: ctx.dbSecretValue,
      cookie: ctx.cookie,
      baseToken: ctx.baseToken,
    });
    if (res.recovered && res.token) {
      setInMemorySchemaBearer(ctx.schema, res.token);
    }
    return res;
  })().finally(() => {
    if (schemaRefreshInFlight.get(ctx.schema) === run) {
      schemaRefreshInFlight.delete(ctx.schema);
    }
  });

  schemaRefreshInFlight.set(ctx.schema, run);
  return run;
}

/**
 * Executa a consulta intermediária autenticada para `box`, `relatorio` ou `seguradoras`:
 * - Lock exclusivo por schema (default `org000485`)
 * - Atualiza Bearer em memória quando `x-new-token` é recebido
 * - Em HTTP 401 ou 409, realiza no máximo 1 renovação e 1 repetição
 * - Detecta desafios Cloudflare/WAF ("Just a moment") e retorna `MICROWORK_CLOUDFLARE_NETWORK_BLOCK`
 * - Persiste o último snapshot válido no banco para uso posterior (especialmente aba Seguradoras)
 */
export async function queryMicroWorkViaAgent(params: {
  context: MicroWorkProfileContext;
  unit?: UnitId | string | null;
  startDate?: string | null;
  endDate?: string | null;
  listaempresas?: Array<number | string> | null;
  extraFilters?: Record<string, MicroWorkFilterValue | undefined> | null;
  snapshotOnly?: boolean;
  // Injeções opcionais para testes automatizados
  fetchImpl?: typeof fetch;
  overrideCredentials?: {
    schema?: string;
    token?: string;
    cookie?: string;
  };
  customRecovery?: () => Promise<{ recovered: boolean; token: string; useCookieOnly: boolean }>;
  conflictDelayMs?: number;
}): Promise<MwAgentQueryResult> {
  const context = params.context;
  const resolvedUnit = context === 'relatorio' ? normalizeUnitId(params.unit) : undefined;
  if (!(context in MICROWORK_PROFILES)) {
    return {
      ok: false,
      status: 400,
      context: 'box',
      schema: DEFAULT_MICROWORK_SCHEMA,
      source: 'error',
      rows: [],
      rowCount: 0,
      code: 'MICROWORK_ERROR',
      error: 'Contexto inválido. Utilize "box", "relatorio" ou "seguradoras".',
    };
  }

  if (params.snapshotOnly) {
    const snap = await getPersistedMwSnapshot(context, resolvedUnit);
    if (!snap) {
      return {
        ok: false,
        status: 404,
        context,
        ...(resolvedUnit ? { unit: resolvedUnit } : {}),
        schema: DEFAULT_MICROWORK_SCHEMA,
        source: 'error',
        rows: [],
        rowCount: 0,
        code: 'MICROWORK_ERROR',
        error:
          resolvedUnit
            ? `Nenhum snapshot válido salvo para "${context}" (${getUnitLabel(resolvedUnit)}) ainda.`
            : `Nenhum snapshot válido salvo para o contexto "${context}" ainda.`,
        snapshot: null,
      };
    }
    return {
      ok: true,
      status: 200,
      context,
      ...(resolvedUnit ? { unit: resolvedUnit } : {}),
      schema: snap.schema,
      source: 'persisted-snapshot',
      rows: snap.rows,
      rowCount: snap.rowCount,
      ...(snap.seguradorasNormalized ? { seguradorasNormalized: snap.seguradorasNormalized } : {}),
      ...(snap.seguradorasCandidates ? { seguradorasCandidates: snap.seguradorasCandidates } : {}),
      ...(snap.relatorioRows ? { relatorioRows: snap.relatorioRows } : {}),
      ...(snap.relatorioKpis ? { relatorioKpis: snap.relatorioKpis } : {}),
      payloadSent: snap.payloadSent,
      fetchedAt: snap.fetchedAt,
      snapshot: snap,
    };
  }

  let dbSecretValue: string | null | undefined = null;
  let schema = DEFAULT_MICROWORK_SCHEMA;
  let baseToken = '';
  let cookie = '';

  if (params.overrideCredentials) {
    schema = normalizeMicroWorkSchema(params.overrideCredentials.schema || DEFAULT_MICROWORK_SCHEMA);
    baseToken = normalizeBearerToken(params.overrideCredentials.token || '');
    cookie = sanitizeMicroWorkCookie(params.overrideCredentials.cookie || '');
  } else {
    await ensureDatabaseSeeded();
    const [row, panelDoc, panelSecrets] = await Promise.all([
      getIntegrationRow('microwork'),
      getStoredPanelModulesDocument(),
      getStoredPanelSecrets(),
    ]);
    dbSecretValue = row?.secretValue;
    const cfg = parseJsonSafe<{ schema?: string }>(row?.configJson, {});
    schema = normalizeMicroWorkSchema(
      process.env.MICROWORK_SCHEMA?.trim() ||
        (panelDoc.customized ? panelDoc.box.schema : '') ||
        cfg.schema ||
        DEFAULT_MICROWORK_SCHEMA
    );
    baseToken = normalizeBearerToken(process.env.MICROWORK_TOKEN || row?.secretValue || '');
    cookie = sanitizeMicroWorkCookie(process.env.MICROWORK_COOKIE || panelSecrets.cookie || '');
  }

  const profile = MICROWORK_PROFILES[context];
  const currentMonthFallback =
    context === 'relatorio' || context === 'seguradoras'
      ? getCurrentMonthIsoRange()
      : profile.defaultPeriod;
  const resolvedStartDate = isIsoDateYmd(params.startDate)
    ? params.startDate.trim()
    : currentMonthFallback.startDate;
  const resolvedEndDate = isIsoDateYmd(params.endDate)
    ? params.endDate.trim()
    : currentMonthFallback.endDate;

  const payload = buildMicroWorkTerceiroPayload(context, {
    startDate: resolvedStartDate,
    endDate: resolvedEndDate,
    listaempresas: params.listaempresas,
    extraFilters: params.extraFilters,
  });

  const doFetch = params.fetchImpl ?? fetch;
  const isMockFetch = Boolean(params.fetchImpl);
  const conflictDelayMs =
    typeof params.conflictDelayMs === 'number' && params.conflictDelayMs >= 0
      ? params.conflictDelayMs
      : MW_CONFLICT_RETRY_DELAY_MS;

  return runWithSchemaLock(schema, async () => {
    const envBearer = params.overrideCredentials
      ? ''
      : normalizeBearerToken(process.env.MICROWORK_TOKEN || '');
    const initialToken =
      getInMemorySchemaBearer(schema) ||
      envBearer ||
      (params.overrideCredentials ? baseToken : getEffectiveMicroWorkToken(dbSecretValue)) ||
      baseToken;

    if (!initialToken && !cookie) {
      const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
      return {
        ok: false,
        status: 503,
        context,
        schema,
        source: 'error',
        rows: [],
        rowCount: 0,
        payloadSent: payload,
        code: 'MICROWORK_TOKEN_MISSING',
        error:
          'Credenciais da MicroWork não configuradas no servidor (defina MICROWORK_TOKEN ou MICROWORK_COOKIE nas variáveis de ambiente).',
        snapshot: lastSnap,
      };
    }

    const executeSingleCall = async (bearerToken: string, useCookieOnly = false) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        Host: MICROWORK_TERCEIRO_HOST,
        'x-schema': schema,
      };
      if (bearerToken && !useCookieOnly) {
        headers.Authorization = `Bearer ${bearerToken}`;
      }
      if (cookie) {
        headers.Cookie = cookie;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), MW_DEFAULT_TIMEOUT_MS);
      try {
        const resp = await doFetch(MICROWORK_TERCEIRO_URL, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const rawText = await resp.text();
        const rotated = updateBearerFromResponseHeaders(
          schema,
          resp.headers,
          baseToken,
          !isMockFetch
        );
        return { resp, rawText, rotated };
      } finally {
        clearTimeout(timer);
      }
    };

    let tokenRotated = false;
    let retryAttempted = false;

    try {
      let attempt = await executeSingleCall(initialToken, false);
      if (attempt.rotated.rotated) {
        tokenRotated = true;
      }

      // 1) Detecta Cloudflare/WAF antes de qualquer retry para não mascarar bloqueio de IP
      let cfCheck = detectCloudflareWafChallenge(
        attempt.resp.status,
        attempt.resp.headers,
        attempt.rawText
      );
      if (cfCheck.blocked) {
        const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
        return {
          ok: false,
          status: 503,
          context,
          schema,
          source: 'error',
          rows: [],
          rowCount: 0,
          payloadSent: payload,
          tokenRotated,
          retryAttempted: false,
          networkBlocked: true,
          challengeDetected: true,
          rayId: cfCheck.rayId,
          code: 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK',
          error: cfCheck.reason,
          snapshot: lastSnap,
        };
      }

      // 2) Em 401 ou 409, executa NO MÁXIMO 1 renovação e 1 repetição
      if (attempt.resp.status === 401 || attempt.resp.status === 409) {
        retryAttempted = true;
        let nextToken = attempt.rotated.rotated
          ? attempt.rotated.token
          : getInMemorySchemaBearer(schema) || initialToken;
        let useCookieOnly = false;

        if (attempt.resp.status === 409 && conflictDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, conflictDelayMs));
        }

        if (!attempt.rotated.rotated) {
          const recovery = await performSingleSchemaRefresh({
            schema,
            failedToken: initialToken,
            dbSecretValue,
            cookie,
            baseToken,
            customRecovery: params.customRecovery,
          });
          if (recovery.recovered) {
            nextToken = recovery.token;
            useCookieOnly = recovery.useCookieOnly;
            if (recovery.token && recovery.token !== initialToken) {
              tokenRotated = true;
            }
          }
        }

        // Executa exatamente 1 repetição (para 409 ou quando houve renovação de token no 401)
        const shouldRetry =
          attempt.resp.status === 409 ||
          attempt.rotated.rotated ||
          nextToken !== initialToken ||
          useCookieOnly;

        if (shouldRetry) {
          attempt = await executeSingleCall(nextToken, useCookieOnly);
          if (attempt.rotated.rotated) {
            tokenRotated = true;
          }
          cfCheck = detectCloudflareWafChallenge(
            attempt.resp.status,
            attempt.resp.headers,
            attempt.rawText
          );
          if (cfCheck.blocked) {
            const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
            return {
              ok: false,
              status: 503,
              context,
              schema,
              source: 'error',
              rows: [],
              rowCount: 0,
              payloadSent: payload,
              tokenRotated,
              retryAttempted: true,
              networkBlocked: true,
              challengeDetected: true,
              rayId: cfCheck.rayId,
              code: 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK',
              error: cfCheck.reason,
              snapshot: lastSnap,
            };
          }
        }
      }

      const { resp, rawText } = attempt;
      if (!resp.ok) {
        const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
        const code: MwAgentErrorCode =
          resp.status === 401
            ? 'MICROWORK_AUTH_ERROR'
            : resp.status === 403
              ? 'MICROWORK_FORBIDDEN'
              : resp.status === 409
                ? 'MICROWORK_CONFLICT'
                : 'MICROWORK_ERROR';
        return {
          ok: false,
          status: resp.status,
          context,
          schema,
          source: 'error',
          rows: [],
          rowCount: 0,
          payloadSent: payload,
          tokenRotated,
          retryAttempted,
          code,
          error:
            resp.status === 401
              ? 'Sessão/token da MicroWork expirado ou inválido após tentativa única de renovação.'
              : resp.status === 409
                ? 'Conflito de concorrência (HTTP 409) na sessão MicroWork após tentativa única de repetição.'
                : `MicroWork (${context}) retornou erro HTTP ${resp.status}.`,
          snapshot: lastSnap,
        };
      }

      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      const trimmed = rawText.trim();
      if (contentType.includes('text/html') || /^<!doctype|^<html\b/i.test(trimmed)) {
        const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
        return {
          ok: false,
          status: 502,
          context,
          schema,
          source: 'error',
          rows: [],
          rowCount: 0,
          payloadSent: payload,
          tokenRotated,
          retryAttempted,
          code: 'MICROWORK_INVALID_RESPONSE',
          error: `MicroWork (${context}) retornou HTML inesperado em vez de JSON.`,
          snapshot: lastSnap,
        };
      }

      let parsed: unknown = [];
      if (trimmed) {
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
          return {
            ok: false,
            status: 502,
            context,
            schema,
            source: 'error',
            rows: [],
            rowCount: 0,
            payloadSent: payload,
            tokenRotated,
            retryAttempted,
            code: 'MICROWORK_INVALID_RESPONSE',
            error: `Resposta JSON inválida recebida da MicroWork (${context}).`,
            snapshot: lastSnap,
          };
        }
      }

      const rawExtractedRows = extractObterDadosRows(parsed);
      const partitioned =
        context === 'relatorio' && resolvedUnit
          ? partitionRowsByTargetUnit(rawExtractedRows, resolvedUnit)
          : {
              accepted: rawExtractedRows,
              skippedOtherUnit: 0,
              skippedOtherUnitId: null,
              skippedOtherUnitLabel: null,
            };
      const extractedRows = partitioned.accepted;

      if (
        (context === 'relatorio' || context === 'seguradoras') &&
        extractedRows.length === 0
      ) {
        const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
        const allFromOtherUnit =
          context === 'relatorio' &&
          rawExtractedRows.length > 0 &&
          partitioned.skippedOtherUnit === rawExtractedRows.length;
        return {
          ok: false,
          status: allFromOtherUnit ? 422 : 404,
          context,
          ...(resolvedUnit ? { unit: resolvedUnit } : {}),
          schema,
          source: 'error',
          rows: [],
          rowCount: 0,
          skippedOtherUnit: partitioned.skippedOtherUnit,
          skippedOtherUnitLabel: partitioned.skippedOtherUnitLabel,
          payloadSent: payload,
          tokenRotated,
          retryAttempted,
          code: 'MICROWORK_EMPTY_RESULT',
          error: allFromOtherUnit
            ? `Nenhum registro destinado a ${getUnitLabel(resolvedUnit)}: todos os ${rawExtractedRows.length} registro(s) pertencem explicitamente a ${partitioned.skippedOtherUnitLabel}. O último snapshot válido foi mantido.`
            : context === 'relatorio'
              ? `A MicroWork retornou uma lista vazia para o relatório no período ${resolvedStartDate} a ${resolvedEndDate}. O último snapshot válido foi mantido.`
              : `A MicroWork retornou uma lista vazia de seguradoras no período ${resolvedStartDate} a ${resolvedEndDate}. O último snapshot válido foi mantido.`,
          snapshot: lastSnap,
        };
      }

      const fetchedAt = new Date().toISOString();
      const prevSnapForMerge =
        context === 'relatorio' ? await getPersistedMwSnapshot(context, resolvedUnit) : null;
      const mergedRelatorio =
        context === 'relatorio' && prevSnapForMerge?.rows?.length
          ? mergeMwRelatorioRowsIdempotent(prevSnapForMerge.rows, extractedRows)
          : null;
      const finalRows = mergedRelatorio ? mergedRelatorio.rows : extractedRows;
      const finalStartDate =
        prevSnapForMerge?.startDate && isIsoDateYmd(prevSnapForMerge.startDate) && prevSnapForMerge.startDate < resolvedStartDate
          ? prevSnapForMerge.startDate
          : resolvedStartDate;
      const finalEndDate =
        prevSnapForMerge?.endDate && isIsoDateYmd(prevSnapForMerge.endDate) && prevSnapForMerge.endDate > resolvedEndDate
          ? prevSnapForMerge.endDate
          : resolvedEndDate;
      const built = buildSnapshotArtifacts(context, finalRows, fetchedAt);

      const snapshot: MwAgentSnapshot = {
        context,
        ...(resolvedUnit ? { unit: resolvedUnit } : {}),
        schema,
        fetchedAt,
        startDate: finalStartDate,
        endDate: finalEndDate,
        listaempresas: payload.listaempresas,
        payloadSent: payload,
        rowCount: finalRows.length,
        rows: finalRows,
        ...built,
      };
      await persistMwSnapshot(snapshot);

      return {
        ok: true,
        status: 200,
        context,
        ...(resolvedUnit ? { unit: resolvedUnit } : {}),
        schema,
        source: 'microwork-live',
        rows: finalRows,
        rowCount: finalRows.length,
        ...(partitioned.skippedOtherUnit > 0
          ? {
              skippedOtherUnit: partitioned.skippedOtherUnit,
              skippedOtherUnitLabel: partitioned.skippedOtherUnitLabel,
            }
          : {}),
        ...built,
        payloadSent: payload,
        fetchedAt,
        tokenRotated,
        retryAttempted,
        snapshot,
      };
    } catch (err) {
      const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: isTimeout ? 504 : 502,
        context,
        schema,
        source: 'error',
        rows: [],
        rowCount: 0,
        payloadSent: payload,
        tokenRotated,
        retryAttempted,
        code: 'MICROWORK_NETWORK_ERROR',
        error: isTimeout
          ? `Tempo limite excedido ao consultar MicroWork (${context}).`
          : err instanceof Error
            ? err.message
            : `Erro de rede ao consultar MicroWork (${context}).`,
        snapshot: lastSnap,
      };
    }
  });
}

function buildSnapshotArtifacts(
  context: MicroWorkProfileContext,
  extractedRows: Record<string, unknown>[],
  fetchedAt: string
): Pick<
  MwAgentSnapshot,
  'seguradorasNormalized' | 'seguradorasCandidates' | 'relatorioRows' | 'relatorioKpis'
> {
  if (context === 'seguradoras') {
    return {
      seguradorasNormalized: extractedRows.map((r) => parseObterDadosSeguradoraRow(r)),
      seguradorasCandidates: extractedRows
        .map((r) => mapMicroWorkRowToSeguradoraCandidate(r, fetchedAt))
        .filter((item): item is Partial<InsurerOrder> => Boolean(item)),
    };
  }
  if (context === 'relatorio') {
    const relatorioRows = parseObterDadosRelatorio(extractedRows);
    return {
      relatorioRows,
      relatorioKpis: computeRelatorioKpisFromObterDados(relatorioRows),
    };
  }
  return {};
}

/**
 * Recebe e persiste um snapshot real de `ObterDados` (`{ Data: [...] }` ou array)
 * enviado pelo agente/navegador autenticado. Nunca sobrescreve um snapshot válido
 * com `Data: []` e nunca armazena cookies ou tokens enviados pelo cliente.
 */
export async function ingestMwSnapshot(params: {
  context: MicroWorkProfileContext;
  unit?: UnitId | string | null;
  rawPayload: unknown;
  schema?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  listaempresas?: Array<number | string> | null;
}): Promise<MwAgentQueryResult> {
  const context = params.context;
  const resolvedUnit = context === 'relatorio' ? normalizeUnitId(params.unit) : undefined;
  const schema = normalizeMicroWorkSchema(params.schema || DEFAULT_MICROWORK_SCHEMA);
  const rawExtractedRows = extractObterDadosRows(params.rawPayload).slice(0, MW_MAX_INGEST_ROWS);

  if (rawExtractedRows.length === 0) {
    const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
    return {
      ok: false,
      status: 422,
      context,
      ...(resolvedUnit ? { unit: resolvedUnit } : {}),
      schema,
      source: 'error',
      rows: [],
      rowCount: 0,
      code: 'MICROWORK_EMPTY_RESULT',
      error: `Snapshot ignorado: o payload de ${context} veio vazio (Data: []). O último snapshot válido foi preservado.`,
      snapshot: lastSnap,
    };
  }

  const partitioned =
    context === 'relatorio' && resolvedUnit
      ? partitionRowsByTargetUnit(rawExtractedRows, resolvedUnit)
      : {
          accepted: rawExtractedRows,
          skippedOtherUnit: 0,
          skippedOtherUnitId: null,
          skippedOtherUnitLabel: null,
        };
  const extractedRows = partitioned.accepted;

  if (extractedRows.length === 0) {
    const lastSnap = await getPersistedMwSnapshot(context, resolvedUnit);
    return {
      ok: false,
      status: 422,
      context,
      ...(resolvedUnit ? { unit: resolvedUnit } : {}),
      schema,
      source: 'error',
      rows: [],
      rowCount: 0,
      skippedOtherUnit: partitioned.skippedOtherUnit,
      skippedOtherUnitLabel: partitioned.skippedOtherUnitLabel,
      code: 'MICROWORK_EMPTY_RESULT',
      error: `Snapshot ignorado para ${getUnitLabel(resolvedUnit)}: todos os ${rawExtractedRows.length} registro(s) pertencem explicitamente a ${partitioned.skippedOtherUnitLabel}. O último snapshot válido foi preservado.`,
      snapshot: lastSnap,
    };
  }

  const profile = MICROWORK_PROFILES[context];
  const monthFallback = getCurrentMonthIsoRange();
  const resolvedStartDate = isIsoDateYmd(params.startDate)
    ? params.startDate.trim()
    : monthFallback.startDate;
  const resolvedEndDate = isIsoDateYmd(params.endDate)
    ? params.endDate.trim()
    : monthFallback.endDate;
  const fetchedAt = new Date().toISOString();
  const prevSnapForMerge =
    context === 'relatorio' ? await getPersistedMwSnapshot(context, resolvedUnit) : null;
  const mergedRelatorio =
    context === 'relatorio' && prevSnapForMerge?.rows?.length
      ? mergeMwRelatorioRowsIdempotent(prevSnapForMerge.rows, extractedRows)
      : null;
  const finalRows = mergedRelatorio ? mergedRelatorio.rows : extractedRows;
  const finalStartDate =
    prevSnapForMerge?.startDate && isIsoDateYmd(prevSnapForMerge.startDate) && prevSnapForMerge.startDate < resolvedStartDate
      ? prevSnapForMerge.startDate
      : resolvedStartDate;
  const finalEndDate =
    prevSnapForMerge?.endDate && isIsoDateYmd(prevSnapForMerge.endDate) && prevSnapForMerge.endDate > resolvedEndDate
      ? prevSnapForMerge.endDate
      : resolvedEndDate;
  const built = buildSnapshotArtifacts(context, finalRows, fetchedAt);

  const snapshot: MwAgentSnapshot = {
    context,
    ...(resolvedUnit ? { unit: resolvedUnit } : {}),
    schema,
    fetchedAt,
    startDate: finalStartDate,
    endDate: finalEndDate,
    listaempresas: Array.isArray(params.listaempresas)
      ? params.listaempresas
          .map((x) => (typeof x === 'number' ? x : Number.parseInt(String(x), 10)))
          .filter((n) => Number.isInteger(n) && n > 0)
      : [...profile.listaempresas],
    rowCount: finalRows.length,
    rows: finalRows,
    ...built,
  };

  await persistMwSnapshot(snapshot);

  return {
    ok: true,
    status: 200,
    context,
    ...(resolvedUnit ? { unit: resolvedUnit } : {}),
    schema,
    source: 'synced-snapshot',
    rows: finalRows,
    rowCount: finalRows.length,
    ...(partitioned.skippedOtherUnit > 0
      ? {
          skippedOtherUnit: partitioned.skippedOtherUnit,
          skippedOtherUnitLabel: partitioned.skippedOtherUnitLabel,
        }
      : {}),
    ...built,
    fetchedAt,
    snapshot,
  };
}

