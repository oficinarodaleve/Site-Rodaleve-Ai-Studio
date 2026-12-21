import type {
  CloudSyncConfig,
  InsurerCompany,
  InsurerOrder,
} from '../types.ts';
import { normalizeCloudSyncConfig } from './bootstrapNormalize.ts';

export const CLOUD_SYNC_STORAGE_KEY = 'rodaleve_cloud_sync_config_v1';
export const CLOUD_SYNC_UPDATED_EVENT = 'rodaleve:cloud-sync-updated';

export type SeguradorasCloudBadgeTone = 'connected' | 'warning' | 'error' | 'offline';

export type SeguradorasCloudBadgeStatus = {
  syncedToCloud: boolean;
  tone: SeguradorasCloudBadgeTone;
  label: string;
  detail: string;
  providerLabel: string;
  lastTestedAt?: string;
};

export function readStoredCloudSyncConfig(): CloudSyncConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(CLOUD_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return normalizeCloudSyncConfig(parsed);
  } catch {
    return null;
  }
}

export function saveStoredCloudSyncConfig(raw: CloudSyncConfig | null | undefined): CloudSyncConfig | null {
  if (typeof window === 'undefined' || !raw) return null;
  try {
    const normalized = normalizeCloudSyncConfig(raw);
    window.localStorage?.setItem(CLOUD_SYNC_STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent(CLOUD_SYNC_UPDATED_EVENT, { detail: normalized }));
    return normalized;
  } catch {
    return null;
  }
}

export function isCloudSyncConfiguredAndActive(config: CloudSyncConfig | null | undefined): boolean {
  if (!config || !config.enabled || config.provider === 'none') return false;
  if (config.provider === 'supabase') {
    return Boolean(config.supabase.url.trim() && config.supabase.anon_key.trim());
  }
  if (config.provider === 'firebase') {
    return Boolean(
      config.firebase.project_id.trim() &&
        config.firebase.api_key.trim() &&
        config.firebase.firestore_database_id.trim()
    );
  }
  return false;
}

export function resolveSeguradorasCloudStatus(options: {
  cloudConfig?: CloudSyncConfig | null;
  online: boolean;
  outboxCount: number;
  lastSyncError?: string | null;
  firebaseClientAuthenticated?: boolean;
}): SeguradorasCloudBadgeStatus {
  const cfg = normalizeCloudSyncConfig(options.cloudConfig);
  const configuredAndActive = isCloudSyncConfiguredAndActive(cfg);
  const providerLabel =
    cfg.provider === 'firebase'
      ? `Firebase Firestore (${cfg.firebase.project_id || 'sem projeto'})`
      : cfg.provider === 'supabase'
        ? 'Supabase'
        : 'Armazenamento Local';

  if (!options.online) {
    return {
      syncedToCloud: false,
      tone: 'offline',
      label: 'Salvo Localmente (Modo Offline)',
      detail:
        options.outboxCount > 0
          ? `${options.outboxCount} alteração(ões) na fila — serão sincronizadas ao reconectar.`
          : 'Sem conexão com a internet. Suas alterações seguem protegidas neste dispositivo.',
      providerLabel,
      lastTestedAt: cfg.last_tested_at || undefined,
    };
  }

  if (options.outboxCount > 0) {
    return {
      syncedToCloud: false,
      tone: 'warning',
      label: `Sincronização Pendente (${options.outboxCount})`,
      detail: `${options.outboxCount} alteração(ões) aguardando envio para ${providerLabel}. Dados locais protegidos.`,
      providerLabel,
      lastTestedAt: cfg.last_tested_at || undefined,
    };
  }

  if (options.lastSyncError) {
    return {
      syncedToCloud: false,
      tone: 'error',
      label: 'Erro na Nuvem (Dados Locais Protegidos)',
      detail: options.lastSyncError,
      providerLabel,
      lastTestedAt: cfg.last_tested_at || undefined,
    };
  }

  if (!configuredAndActive) {
    return {
      syncedToCloud: false,
      tone: 'offline',
      label: 'Salvo Localmente (Modo Offline / Sem Nuvem)',
      detail:
        'Banco em nuvem (Firebase/Supabase) não ativado em Integrações & API. Dados salvos no servidor e navegador local.',
      providerLabel,
      lastTestedAt: cfg.last_tested_at || undefined,
    };
  }

  if (cfg.last_status === 'error') {
    return {
      syncedToCloud: false,
      tone: 'error',
      label: `Erro de Conexão — ${cfg.provider === 'firebase' ? 'Firestore' : 'Supabase'}`,
      detail:
        cfg.last_status_message ||
        `Falha ao validar ${providerLabel}. Dados locais preservados sem sobrescrita.`,
      providerLabel,
      lastTestedAt: cfg.last_tested_at || undefined,
    };
  }

  if (cfg.last_status === 'connected') {
    if (cfg.provider === 'firebase' && options.firebaseClientAuthenticated === false) {
      return {
        syncedToCloud: true,
        tone: 'warning',
        label: 'Nuvem Ativa (Login Google p/ Tempo Real)',
        detail:
          cfg.last_status_message ||
          `${providerLabel} configurado e acessível. Entre com Google verificado para leitura/escrita direta pelo navegador.`,
        providerLabel,
        lastTestedAt: cfg.last_tested_at || undefined,
      };
    }
    return {
      syncedToCloud: true,
      tone: 'connected',
      label: 'Sincronizado na Nuvem',
      detail:
        cfg.last_status_message ||
        `Compartilhado em tempo real via ${providerLabel} entre todos os consultores e administrador.`,
      providerLabel,
      lastTestedAt: cfg.last_tested_at || undefined,
    };
  }

  return {
    syncedToCloud: false,
    tone: 'warning',
    label: `Nuvem Configurada (Não Validada)`,
    detail:
      cfg.last_status_message ||
      `${providerLabel} está ativo em Integrações & API. Clique em "Testar Conexão Nuvem" para validar leitura e escrita reais.`,
    providerLabel,
    lastTestedAt: cfg.last_tested_at || undefined,
  };
}

export function validateSafeCloudHttpUrl(
  rawUrl: string
): { ok: true; origin: string } | { ok: false; error: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Informe a URL do projeto na nuvem.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'URL inválida. Use o formato https://seu-projeto.supabase.co.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Apenas URLs HTTPS são permitidas para sincronização em nuvem.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === '::1' ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return { ok: false, error: 'Endereços locais ou privados não são permitidos.' };
  }
  return { ok: true, origin: parsed.origin };
}

function buildSupabaseHeaders(anonKey: string, extra?: Record<string, string>): Record<string, string> {
  const key = anonKey.trim();
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export async function fetchSupabaseSeguradorasOrders(
  config: CloudSyncConfig
): Promise<InsurerOrder[] | null> {
  if (!config.enabled || config.provider !== 'supabase') return null;
  const urlCheck = validateSafeCloudHttpUrl(config.supabase.url);
  if (!urlCheck.ok || !config.supabase.anon_key.trim()) return null;

  const table = encodeURIComponent(config.supabase.orders_table || 'seguradoras_orders');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `${urlCheck.origin}/rest/v1/${table}?select=*&order=updated_at.desc&limit=500`,
      {
        method: 'GET',
        headers: buildSupabaseHeaders(config.supabase.anon_key),
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows)) return null;
    return rows as InsurerOrder[];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function upsertSupabaseSeguradorasOrders(
  config: CloudSyncConfig,
  orders: InsurerOrder[]
): Promise<boolean> {
  if (!config.enabled || config.provider !== 'supabase' || orders.length === 0) return false;
  const urlCheck = validateSafeCloudHttpUrl(config.supabase.url);
  if (!urlCheck.ok || !config.supabase.anon_key.trim()) return false;

  const table = encodeURIComponent(config.supabase.orders_table || 'seguradoras_orders');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`${urlCheck.origin}/rest/v1/${table}?on_conflict=id`, {
      method: 'POST',
      headers: buildSupabaseHeaders(config.supabase.anon_key, {
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify(
        orders.map((o) => ({
          id: o.id,
          os_number: o.os_number,
          plate: o.plate,
          bike_model: o.bike_model,
          customer_name: o.customer_name,
          whatsapp: o.whatsapp,
          insurer_name: o.insurer_name,
          insurer_type: o.insurer_type || 'Seguradora',
          consultant_username: o.consultant_username,
          consultant_name: o.consultant_name,
          status: o.status,
          vistoria_status: o.vistoria_status,
          notes: o.notes || '',
          checklist: o.checklist || {},
          opened_at: o.opened_at || '',
          closed_at: o.closed_at || '',
          created_at: o.created_at,
          updated_at: o.updated_at,
          updated_by: o.updated_by || '',
        }))
      ),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function deleteSupabaseSeguradorasOrder(
  config: CloudSyncConfig,
  orderId: string
): Promise<boolean> {
  if (!config.enabled || config.provider !== 'supabase' || !orderId) return false;
  const urlCheck = validateSafeCloudHttpUrl(config.supabase.url);
  if (!urlCheck.ok || !config.supabase.anon_key.trim()) return false;

  const table = encodeURIComponent(config.supabase.orders_table || 'seguradoras_orders');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `${urlCheck.origin}/rest/v1/${table}?id=eq.${encodeURIComponent(orderId)}`,
      {
        method: 'DELETE',
        headers: buildSupabaseHeaders(config.supabase.anon_key),
        signal: controller.signal,
      }
    );
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function upsertSupabaseInsurers(
  config: CloudSyncConfig,
  insurersList: InsurerCompany[]
): Promise<boolean> {
  if (!config.enabled || config.provider !== 'supabase' || insurersList.length === 0) return false;
  const urlCheck = validateSafeCloudHttpUrl(config.supabase.url);
  if (!urlCheck.ok || !config.supabase.anon_key.trim()) return false;

  const table = encodeURIComponent(config.supabase.insurers_table || 'seguradoras_insurers');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`${urlCheck.origin}/rest/v1/${table}?on_conflict=id`, {
      method: 'POST',
      headers: buildSupabaseHeaders(config.supabase.anon_key, {
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify(
        insurersList.map((i) => ({
          id: i.id,
          name: i.name,
          entity_type: i.entity_type || 'Seguradora',
          phone: i.phone || '',
          notes: i.notes || '',
          active: Boolean(i.active),
          sort_order: Number(i.sort_order) || 0,
          created_at: i.created_at || new Date().toISOString(),
          updated_at: i.updated_at || new Date().toISOString(),
        }))
      ),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function deleteSupabaseInsurer(
  config: CloudSyncConfig,
  insurerId: string
): Promise<boolean> {
  if (!config.enabled || config.provider !== 'supabase' || !insurerId) return false;
  const urlCheck = validateSafeCloudHttpUrl(config.supabase.url);
  if (!urlCheck.ok || !config.supabase.anon_key.trim()) return false;

  const table = encodeURIComponent(config.supabase.insurers_table || 'seguradoras_insurers');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `${urlCheck.origin}/rest/v1/${table}?id=eq.${encodeURIComponent(insurerId)}`,
      {
        method: 'DELETE',
        headers: buildSupabaseHeaders(config.supabase.anon_key),
        signal: controller.signal,
      }
    );
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function upsertSupabaseGestorState(
  config: CloudSyncConfig,
  stateKey: string,
  payload: Record<string, unknown>,
  updatedBy = 'Gestor Rodaleve'
): Promise<boolean> {
  if (!config.enabled || config.provider !== 'supabase' || !config.sync_gestor_config) {
    return false;
  }
  const urlCheck = validateSafeCloudHttpUrl(config.supabase.url);
  if (!urlCheck.ok || !config.supabase.anon_key.trim()) return false;

  const table = encodeURIComponent(config.supabase.state_table || 'gestor_sync_state');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`${urlCheck.origin}/rest/v1/${table}?on_conflict=state_key`, {
      method: 'POST',
      headers: buildSupabaseHeaders(config.supabase.anon_key, {
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify([
        {
          state_key: stateKey,
          payload,
          updated_by: updatedBy,
          updated_at: new Date().toISOString(),
        },
      ]),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface SupabaseDirectCredentials {
  url: string;
  anon_key: string;
}

export interface RodaleveConfigSyncResult {
  ok: boolean;
  table: string;
  strategy?: string;
  keysSaved: number;
  error?: string;
}

const UNSAFE_SYNC_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeSyncValue<T>(input: T, depth = 0): T {
  if (depth > 25 || input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeSyncValue(item, depth + 1)) as unknown as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (UNSAFE_SYNC_KEYS.has(k)) continue;
      out[k] = sanitizeSyncValue(v, depth + 1);
    }
    return out as T;
  }
  return input;
}

export function extractSupabaseOriginFromUrl(rawUrl: string | undefined | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  const check = validateSafeCloudHttpUrl(trimmed);
  return check.ok ? check.origin : '';
}

export function resolveSupabaseCredentialsForRodaleve(
  cloudConfig?: CloudSyncConfig | null,
  fallbackCredentials?: SupabaseDirectCredentials | null
): { ok: true; origin: string; anonKey: string } | { ok: false; error: string } {
  const candidates: Array<{ url?: string; anonKey?: string }> = [
    {
      url: cloudConfig?.supabase?.url,
      anonKey: cloudConfig?.supabase?.anon_key,
    },
    {
      url: fallbackCredentials?.url,
      anonKey: fallbackCredentials?.anon_key,
    },
  ];

  let lastError = 'Credenciais do Supabase não configuradas.';
  for (const cand of candidates) {
    const rawUrl = String(cand.url || '').trim();
    const rawKey = String(cand.anonKey || '').trim();
    if (!rawUrl || !rawKey) continue;
    const urlCheck = validateSafeCloudHttpUrl(rawUrl);
    if (!urlCheck.ok) {
      lastError = urlCheck.error;
      continue;
    }
    return { ok: true, origin: urlCheck.origin, anonKey: rawKey };
  }

  return { ok: false, error: lastError };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function postSupabaseUpsert(
  origin: string,
  anonKey: string,
  table: string,
  onConflict: string,
  body: unknown
): Promise<{ ok: boolean; status: number; detail: string }> {
  try {
    const res = await fetchWithTimeout(
      `${origin}/rest/v1/${encodeURIComponent(table)}?on_conflict=${encodeURIComponent(onConflict)}`,
      {
        method: 'POST',
        headers: buildSupabaseHeaders(anonKey, {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify(body),
      },
      12000
    );
    if (res.ok) {
      return { ok: true, status: res.status, detail: '' };
    }
    const text = await res.text().catch(() => '');
    return { ok: false, status: res.status, detail: text.slice(0, 260) };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      detail: err instanceof Error ? err.message : 'Falha de conexão com Supabase.',
    };
  }
}

const KV_KEY_CANDIDATES = ['key', 'config_key', 'state_key', 'name', 'slug'] as const;
const KV_VAL_CANDIDATES = ['value', 'data', 'config', 'payload', 'content', 'settings', 'json'] as const;
const MASTER_SNAPSHOT_KEYS = ['site_config', 'rodaleve_config', 'main', 'default', 'config'] as const;

/**
 * Salva TODAS as chaves da configuração importada (layout, aparência, logo, banners, cores,
 * tipografia, cabeçalho, rodapé, SEO, domínio, categorias, modelos, fotos, preços e campos extras)
 * na tabela `rodaleve_config` do Supabase, adaptando-se automaticamente à estrutura de colunas
 * existente na tabela (chave-valor, linha única com jsonb ou colunas diretas).
 */
export async function upsertSupabaseRodaleveConfig(
  fullConfig: Record<string, unknown>,
  options?: {
    cloudConfig?: CloudSyncConfig | null;
    fallbackCredentials?: SupabaseDirectCredentials | null;
    updatedBy?: string;
    tableName?: string;
  }
): Promise<RodaleveConfigSyncResult> {
  const table = (options?.tableName || 'rodaleve_config').trim() || 'rodaleve_config';
  const creds = resolveSupabaseCredentialsForRodaleve(
    options?.cloudConfig,
    options?.fallbackCredentials
  );
  if (!creds.ok) {
    return { ok: false, table, keysSaved: 0, error: creds.error };
  }

  const sanitized = sanitizeSyncValue(fullConfig);
  const topKeys = Object.keys(sanitized);
  const nowIso = new Date().toISOString();
  const updatedBy = (options?.updatedBy || 'Gestor Rodaleve').trim();

  // 1) Inspeciona o formato atual da tabela `rodaleve_config`
  let existingRows: Record<string, unknown>[] | null = null;
  let probeStatus = 0;
  let probeError = '';
  try {
    const probeRes = await fetchWithTimeout(
      `${creds.origin}/rest/v1/${encodeURIComponent(table)}?select=*&limit=25`,
      {
        method: 'GET',
        headers: buildSupabaseHeaders(creds.anonKey),
      },
      7000
    );
    probeStatus = probeRes.status;
    if (probeRes.ok) {
      const parsed = (await probeRes.json().catch(() => null)) as unknown;
      if (Array.isArray(parsed)) {
        existingRows = parsed.filter(
          (r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r))
        );
      }
    } else {
      probeError = await probeRes.text().catch(() => '');
    }
  } catch (err) {
    probeError = err instanceof Error ? err.message : 'Timeout ao consultar tabela no Supabase.';
  }

  // Se a tabela não existe (404) ou sem permissão (401/403), retorna mensagem clara
  if (probeStatus === 404) {
    return {
      ok: false,
      table,
      keysSaved: 0,
      error: `Tabela "${table}" não encontrada no Supabase (${probeError || 'HTTP 404'}).`,
    };
  }

  // 2) Se já existem registros na tabela, respeita exatamente o schema descoberto
  if (existingRows && existingRows.length > 0) {
    const sample = existingRows[0];
    const cols = new Set(Object.keys(sample));
    const hasUpdatedAt = cols.has('updated_at');
    const hasUpdatedBy = cols.has('updated_by');

    const keyCol = KV_KEY_CANDIDATES.find((c) => cols.has(c));
    const valCol = KV_VAL_CANDIDATES.find((c) => cols.has(c));

    // Caso A: tabela chave-valor (ex.: key/value, state_key/payload, config_key/data)
    if (keyCol && valCol) {
      const existingMasterKey = existingRows
        .map((r) => String(r[keyCol] || ''))
        .find((k) => (MASTER_SNAPSHOT_KEYS as readonly string[]).includes(k));
      const masterKey = existingMasterKey || 'site_config';

      const buildKvRow = (k: string, v: unknown) => {
        const row: Record<string, unknown> = { [keyCol]: k, [valCol]: v };
        if (hasUpdatedAt) row.updated_at = nowIso;
        if (hasUpdatedBy) row.updated_by = updatedBy;
        return row;
      };

      const rowsToUpsert: Record<string, unknown>[] = [buildKvRow(masterKey, sanitized)];
      for (const [k, v] of Object.entries(sanitized)) {
        if (k === masterKey || v === undefined) continue;
        rowsToUpsert.push(buildKvRow(k, v));
      }

      const multiAttempt = await postSupabaseUpsert(
        creds.origin,
        creds.anonKey,
        table,
        keyCol,
        rowsToUpsert
      );
      if (multiAttempt.ok) {
        return {
          ok: true,
          table,
          strategy: `kv-multi:${keyCol}/${valCol}`,
          keysSaved: topKeys.length,
        };
      }

      // Fallback: apenas a linha mestre completa se houver limite ou constraint por linha
      const singleAttempt = await postSupabaseUpsert(
        creds.origin,
        creds.anonKey,
        table,
        keyCol,
        [buildKvRow(masterKey, sanitized)]
      );
      if (singleAttempt.ok) {
        return {
          ok: true,
          table,
          strategy: `kv-master:${keyCol}/${valCol}`,
          keysSaved: topKeys.length,
        };
      }
      return {
        ok: false,
        table,
        keysSaved: 0,
        error: singleAttempt.detail || multiAttempt.detail || 'Falha ao salvar em rodaleve_config.',
      };
    }

    // Caso B: linha única com `id` + coluna jsonb container (config/data/value/payload) e/ou colunas diretas
    if (cols.has('id')) {
      const rowId = sample.id ?? 'main';
      const row: Record<string, unknown> = { id: rowId };
      if (valCol) {
        row[valCol] = sanitized;
      }
      for (const col of cols) {
        if (col === 'id' || col === valCol || col === 'created_at') continue;
        if (col === 'updated_at') {
          row.updated_at = nowIso;
        } else if (col === 'updated_by') {
          row.updated_by = updatedBy;
        } else if (col in sanitized) {
          row[col] = sanitized[col];
        }
      }

      const idAttempt = await postSupabaseUpsert(creds.origin, creds.anonKey, table, 'id', [row]);
      if (idAttempt.ok) {
        return {
          ok: true,
          table,
          strategy: valCol ? `id-container:${valCol}` : 'id-direct-columns',
          keysSaved: topKeys.length,
        };
      }
      return {
        ok: false,
        table,
        keysSaved: 0,
        error: idAttempt.detail || 'Falha ao atualizar registro em rodaleve_config.',
      };
    }
  }

  // 3) Tabela vazia (ou sem amostra retornada): tenta os formatos padrão mais comuns de `rodaleve_config`
  const kvRowsWithMeta: Record<string, unknown>[] = [
    { key: 'site_config', value: sanitized, updated_by: updatedBy, updated_at: nowIso },
    ...Object.entries(sanitized)
      .filter(([k, v]) => k !== 'site_config' && v !== undefined)
      .map(([k, v]) => ({ key: k, value: v, updated_by: updatedBy, updated_at: nowIso })),
  ];
  const kvRowsMinimal: Record<string, unknown>[] = [
    { key: 'site_config', value: sanitized, updated_at: nowIso },
    ...Object.entries(sanitized)
      .filter(([k, v]) => k !== 'site_config' && v !== undefined)
      .map(([k, v]) => ({ key: k, value: v, updated_at: nowIso })),
  ];
  const kvRowsPlain: Record<string, unknown>[] = [
    { key: 'site_config', value: sanitized },
    ...Object.entries(sanitized)
      .filter(([k, v]) => k !== 'site_config' && v !== undefined)
      .map(([k, v]) => ({ key: k, value: v })),
  ];

  const fallbackStrategies: Array<{ name: string; onConflict: string; body: unknown }> = [
    { name: 'kv:key/value+meta', onConflict: 'key', body: kvRowsWithMeta },
    { name: 'kv:key/value+ts', onConflict: 'key', body: kvRowsMinimal },
    { name: 'kv:key/value', onConflict: 'key', body: kvRowsPlain },
    {
      name: 'id:main/config',
      onConflict: 'id',
      body: [{ id: 'main', config: sanitized, updated_at: nowIso }],
    },
    {
      name: 'id:main/data',
      onConflict: 'id',
      body: [{ id: 'main', data: sanitized, updated_at: nowIso }],
    },
    {
      name: 'id:main/value',
      onConflict: 'id',
      body: [{ id: 'main', value: sanitized, updated_at: nowIso }],
    },
    {
      name: 'id:main/payload',
      onConflict: 'id',
      body: [{ id: 'main', payload: sanitized, updated_at: nowIso }],
    },
    {
      name: 'state_key/payload',
      onConflict: 'state_key',
      body: [{ state_key: 'site_config', payload: sanitized, updated_by: updatedBy, updated_at: nowIso }],
    },
    {
      name: 'id:1/config',
      onConflict: 'id',
      body: [{ id: 1, config: sanitized, updated_at: nowIso }],
    },
    {
      name: 'id:1/data',
      onConflict: 'id',
      body: [{ id: 1, data: sanitized, updated_at: nowIso }],
    },
  ];

  let lastDetail = probeError || 'Não foi possível gravar na tabela rodaleve_config.';
  for (const strat of fallbackStrategies) {
    const res = await postSupabaseUpsert(
      creds.origin,
      creds.anonKey,
      table,
      strat.onConflict,
      strat.body
    );
    if (res.ok) {
      return {
        ok: true,
        table,
        strategy: strat.name,
        keysSaved: topKeys.length,
      };
    }
    if (res.detail) lastDetail = res.detail;
    // Se erro for 401/403 (RLS/Auth) ou 404 (tabela ausente), não precisa insistir nas demais variações
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      break;
    }
  }

  return {
    ok: false,
    table,
    keysSaved: 0,
    error: lastDetail,
  };
}

/**
 * Lê a configuração completa salva em `rodaleve_config` no Supabase, reconstruindo
 * todas as chaves (layout, aparência, logo, banners, cores, tipografia, SEO, domínio,
 * categorias, modelos, fotos, preços e campos extras) independentemente do layout da tabela.
 */
export async function fetchSupabaseRodaleveConfig(options?: {
  cloudConfig?: CloudSyncConfig | null;
  fallbackCredentials?: SupabaseDirectCredentials | null;
  tableName?: string;
}): Promise<Record<string, unknown> | null> {
  const table = (options?.tableName || 'rodaleve_config').trim() || 'rodaleve_config';
  const creds = resolveSupabaseCredentialsForRodaleve(
    options?.cloudConfig,
    options?.fallbackCredentials
  );
  if (!creds.ok) return null;

  try {
    const res = await fetchWithTimeout(
      `${creds.origin}/rest/v1/${encodeURIComponent(table)}?select=*&limit=200`,
      {
        method: 'GET',
        headers: buildSupabaseHeaders(creds.anonKey),
      },
      7000
    );
    if (!res.ok) return null;
    const rows = (await res.json().catch(() => null)) as unknown;
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const validRows = rows.filter(
      (r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r))
    );
    if (validRows.length === 0) return null;

    const sampleCols = new Set(Object.keys(validRows[0]));
    const keyCol = KV_KEY_CANDIDATES.find((c) => sampleCols.has(c));
    const valCol = KV_VAL_CANDIDATES.find((c) => sampleCols.has(c));

    // Formato chave-valor
    if (keyCol && valCol) {
      const merged: Record<string, unknown> = {};
      const masterRow = validRows.find((r) =>
        (MASTER_SNAPSHOT_KEYS as readonly string[]).includes(String(r[keyCol] || ''))
      );
      if (masterRow && masterRow[valCol] && typeof masterRow[valCol] === 'object' && !Array.isArray(masterRow[valCol])) {
        Object.assign(merged, sanitizeSyncValue(masterRow[valCol] as Record<string, unknown>));
      }
      for (const row of validRows) {
        const k = String(row[keyCol] || '').trim();
        if (!k || (MASTER_SNAPSHOT_KEYS as readonly string[]).includes(k)) continue;
        merged[k] = sanitizeSyncValue(row[valCol]);
      }
      return Object.keys(merged).length > 0 ? sanitizeSyncValue(merged) : null;
    }

    // Formato linha única com container jsonb e/ou colunas diretas
    const primaryRow =
      validRows.find((r) => r.id === 'main' || r.id === 1 || r.id === '1') || validRows[0];
    const merged: Record<string, unknown> = {};
    if (valCol && primaryRow[valCol] && typeof primaryRow[valCol] === 'object' && !Array.isArray(primaryRow[valCol])) {
      Object.assign(merged, sanitizeSyncValue(primaryRow[valCol] as Record<string, unknown>));
    }
    for (const [k, v] of Object.entries(primaryRow)) {
      if (k === 'id' || k === valCol || k === 'created_at' || k === 'updated_at' || k === 'updated_by') {
        continue;
      }
      if (v !== undefined && v !== null) {
        merged[k] = sanitizeSyncValue(v);
      }
    }
    return Object.keys(merged).length > 0 ? sanitizeSyncValue(merged) : null;
  } catch {
    return null;
  }
}

export const SUPABASE_SEGURADORAS_SQL = `-- Execute no SQL Editor do seu projeto Supabase para habilitar sincronização compartilhada
create table if not exists public.rodaleve_config (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.seguradoras_orders (
  id text primary key,
  os_number text not null,
  plate text not null,
  bike_model text not null default '',
  customer_name text not null,
  whatsapp text not null default '',
  insurer_name text not null,
  insurer_type text not null default 'Seguradora',
  consultant_username text not null default '',
  consultant_name text not null default '',
  status text not null default 'Em Aberto',
  vistoria_status text not null default 'Não necessária',
  notes text not null default '',
  checklist jsonb not null default '{}'::jsonb,
  opened_at text not null default '',
  closed_at text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
alter table public.seguradoras_orders add column if not exists insurer_type text not null default 'Seguradora';
alter table public.seguradoras_orders add column if not exists opened_at text not null default '';

create table if not exists public.seguradoras_insurers (
  id text primary key,
  name text not null,
  entity_type text not null default 'Seguradora',
  phone text not null default '',
  notes text not null default '',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.seguradoras_insurers add column if not exists entity_type text not null default 'Seguradora';

create table if not exists public.gestor_sync_state (
  state_key text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);`;
