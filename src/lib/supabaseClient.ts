import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  CloudSyncConfig,
  ConsultantProfile,
  InsurerChecklistMap,
  InsurerEntityType,
  InsurerOrder,
  InsurerOsGeneralStatus,
  VistoriaComplementarStatus,
} from '../types.ts';
import {
  extractSupabaseOriginFromUrl,
  validateSafeCloudHttpUrl,
  type SupabaseDirectCredentials,
} from '../utils/cloudSync.ts';
import { stripUnsafeKeys } from '../utils/visualBuilder.ts';

export const NATIVE_SUPABASE_STORAGE_KEY = 'rodaleve_supabase_native_config_v1';

export interface NativeSupabaseStoredConfig {
  url: string;
  anon_key: string;
  enabled: boolean;
  connected?: boolean;
  last_synced_at?: string;
  last_status_message?: string;
}

export interface RodaleveUsuarioRow {
  username: string;
  nome: string;
  sobrenome: string;
  perfil: string;
  whatsapp: string;
  foto_url: string;
  senha?: string;
  updated_at?: string;
}

export interface RodaleveSeguradoraOsRow {
  id: string;
  numero_os: string;
  placa: string;
  data_abertura: string;
  tipo: string;
  empresa: string;
  modelo: string;
  consultor_username: string;
  cliente: string;
  whatsapp: string;
  status: string;
  vistoria_complementar: string;
  observacoes: string;
  checklist: InsurerChecklistMap;
  updated_at: string;
}

export interface NativeSupabaseSyncResult {
  ok: boolean;
  connected: boolean;
  message: string;
  tables: {
    rodaleve_config: { ok: boolean; column?: 'data' | 'dados' | 'value'; detail?: string };
    rodaleve_usuarios: { ok: boolean; count: number; detail?: string };
    rodaleve_seguradoras_os: { ok: boolean; count: number; detail?: string };
  };
  remoteConfig?: Record<string, unknown> | null;
  remoteUsers?: RodaleveUsuarioRow[];
  remoteOrders?: InsurerOrder[];
}

const clientCache = new Map<string, SupabaseClient>();

export function readStoredNativeSupabaseConfig(): NativeSupabaseStoredConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(NATIVE_SUPABASE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeSupabaseStoredConfig> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const url = typeof parsed.url === 'string' ? parsed.url.trim() : '';
    const anonKey = typeof parsed.anon_key === 'string' ? parsed.anon_key.trim() : '';
    if (!url || !anonKey) return null;
    return {
      url,
      anon_key: anonKey,
      enabled: parsed.enabled !== false,
      connected: Boolean(parsed.connected),
      last_synced_at: typeof parsed.last_synced_at === 'string' ? parsed.last_synced_at : undefined,
      last_status_message:
        typeof parsed.last_status_message === 'string' ? parsed.last_status_message : undefined,
    };
  } catch {
    return null;
  }
}

export function saveStoredNativeSupabaseConfig(config: NativeSupabaseStoredConfig | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!config || (!config.url.trim() && !config.anon_key.trim())) {
      window.localStorage?.removeItem(NATIVE_SUPABASE_STORAGE_KEY);
      return;
    }
    window.localStorage?.setItem(
      NATIVE_SUPABASE_STORAGE_KEY,
      JSON.stringify({
        url: config.url.trim(),
        anon_key: config.anon_key.trim(),
        enabled: config.enabled !== false,
        connected: Boolean(config.connected),
        last_synced_at: config.last_synced_at,
        last_status_message: config.last_status_message,
      })
    );
  } catch {
    // Ignora limite de storage em sandbox
  }
}

export function resolveNativeSupabaseCredentials(options?: {
  direct?: SupabaseDirectCredentials | null;
  cloudConfig?: CloudSyncConfig | null;
  fallback?: SupabaseDirectCredentials | null;
}): { ok: true; url: string; anonKey: string } | { ok: false; error: string } {
  const stored = readStoredNativeSupabaseConfig();
  const candidates: Array<{ url?: string; anonKey?: string }> = [
    { url: options?.direct?.url, anonKey: options?.direct?.anon_key },
    { url: options?.cloudConfig?.supabase?.url, anonKey: options?.cloudConfig?.supabase?.anon_key },
    stored && stored.enabled ? { url: stored.url, anonKey: stored.anon_key } : {},
    { url: options?.fallback?.url, anonKey: options?.fallback?.anon_key },
  ];

  let lastError = 'Informe a URL do projeto Supabase e a Anon Public Key.';
  for (const cand of candidates) {
    const rawUrl = String(cand.url || '').trim();
    const rawKey = String(cand.anonKey || '').trim();
    if (!rawUrl || !rawKey) continue;
    const check = validateSafeCloudHttpUrl(rawUrl);
    if (!check.ok) {
      lastError = check.error;
      continue;
    }
    return { ok: true, url: check.origin, anonKey: rawKey };
  }
  return { ok: false, error: lastError };
}

export function getSupabaseClient(
  rawUrl: string,
  rawAnonKey: string
): { ok: true; client: SupabaseClient; origin: string } | { ok: false; error: string } {
  const check = validateSafeCloudHttpUrl(rawUrl);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  const anonKey = String(rawAnonKey || '').trim();
  if (!anonKey) {
    return { ok: false, error: 'Chave pública (anon key) do Supabase ausente.' };
  }
  const cacheKey = `${check.origin}::${anonKey}`;
  let client = clientCache.get(cacheKey);
  if (!client) {
    client = createClient(check.origin, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    clientCache.set(cacheKey, client);
  }
  return { ok: true, client, origin: check.origin };
}

/**
 * Lê `rodaleve_config` via `@supabase/supabase-js`, suportando a coluna JSONB `data`
 * com fallback automático para `dados` (ou `value`/`config`/`payload`).
 */
export async function readRodaleveConfigViaSdk(options?: {
  direct?: SupabaseDirectCredentials | null;
  cloudConfig?: CloudSyncConfig | null;
  fallback?: SupabaseDirectCredentials | null;
}): Promise<{
  ok: boolean;
  config: Record<string, unknown> | null;
  column?: 'data' | 'dados' | 'value';
  error?: string;
}> {
  const creds = resolveNativeSupabaseCredentials(options);
  if (!creds.ok) return { ok: false, config: null, error: creds.error };
  const clientRes = getSupabaseClient(creds.url, creds.anonKey);
  if (!clientRes.ok) return { ok: false, config: null, error: clientRes.error };

  try {
    const { data: rows, error } = await clientRes.client
      .from('rodaleve_config')
      .select('*')
      .limit(100);

    if (error) {
      return { ok: false, config: null, error: error.message };
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: true, config: null, column: 'data' };
    }

    const validRows = rows.filter(
      (r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r))
    );
    if (validRows.length === 0) return { ok: true, config: null, column: 'data' };

    const primary =
      validRows.find((r) => r.id === 'main' || r.id === 1 || r.id === '1') || validRows[0];

    // Prioriza coluna `data` (JSONB), depois fallback `dados`
    if (primary.data && typeof primary.data === 'object' && !Array.isArray(primary.data)) {
      return {
        ok: true,
        config: stripUnsafeKeys(primary.data as Record<string, unknown>),
        column: 'data',
      };
    }
    if (primary.dados && typeof primary.dados === 'object' && !Array.isArray(primary.dados)) {
      return {
        ok: true,
        config: stripUnsafeKeys(primary.dados as Record<string, unknown>),
        column: 'dados',
      };
    }

    // Compatibilidade com formato chave-valor (`key`/`value`) caso exista
    if ('key' in primary && 'value' in primary) {
      const merged: Record<string, unknown> = {};
      const master = validRows.find((r) =>
        ['site_config', 'rodaleve_config', 'main', 'default'].includes(String(r.key || ''))
      );
      if (master?.value && typeof master.value === 'object' && !Array.isArray(master.value)) {
        Object.assign(merged, stripUnsafeKeys(master.value as Record<string, unknown>));
      }
      for (const row of validRows) {
        const k = String(row.key || '').trim();
        if (!k || ['site_config', 'rodaleve_config', 'main', 'default'].includes(k)) continue;
        merged[k] = stripUnsafeKeys(row.value);
      }
      return {
        ok: true,
        config: Object.keys(merged).length > 0 ? stripUnsafeKeys(merged) : null,
        column: 'value',
      };
    }

    return { ok: true, config: null, column: 'data' };
  } catch (err) {
    return {
      ok: false,
      config: null,
      error: err instanceof Error ? err.message : 'Falha ao ler rodaleve_config no Supabase.',
    };
  }
}

/**
 * Grava `rodaleve_config` via `@supabase/supabase-js` usando a coluna `data` (JSONB),
 * com fallback automático caso a coluna na tabela se chame `dados` (ou formato chave-valor `key`/`value`).
 */
export async function writeRodaleveConfigViaSdk(
  fullConfig: Record<string, unknown>,
  options?: {
    direct?: SupabaseDirectCredentials | null;
    cloudConfig?: CloudSyncConfig | null;
    fallback?: SupabaseDirectCredentials | null;
    updatedBy?: string;
  }
): Promise<{ ok: boolean; column?: 'data' | 'dados' | 'value'; error?: string }> {
  const creds = resolveNativeSupabaseCredentials(options);
  if (!creds.ok) return { ok: false, error: creds.error };
  const clientRes = getSupabaseClient(creds.url, creds.anonKey);
  if (!clientRes.ok) return { ok: false, error: clientRes.error };

  const sanitized = stripUnsafeKeys(fullConfig);
  const nowIso = new Date().toISOString();
  const updatedBy = (options?.updatedBy || 'Gestor Rodaleve').trim();

  try {
    const { data: sampleRows } = await clientRes.client
      .from('rodaleve_config')
      .select('*')
      .limit(5);

    const sample =
      Array.isArray(sampleRows) && sampleRows.length > 0
        ? (sampleRows[0] as Record<string, unknown>)
        : null;
    const cols = new Set(sample ? Object.keys(sample) : []);
    const rowId = sample?.id ?? 'main';

    // Se a tabela existente usa `key` + `value`
    if (sample && cols.has('key') && cols.has('value')) {
      const kvRows = [
        {
          key: 'site_config',
          value: sanitized,
          ...(cols.has('updated_by') ? { updated_by: updatedBy } : {}),
          ...(cols.has('updated_at') ? { updated_at: nowIso } : {}),
        },
        ...Object.entries(sanitized)
          .filter(([k, v]) => k !== 'site_config' && v !== undefined)
          .map(([k, v]) => ({
            key: k,
            value: v,
            ...(cols.has('updated_by') ? { updated_by: updatedBy } : {}),
            ...(cols.has('updated_at') ? { updated_at: nowIso } : {}),
          })),
      ];
      const { error } = await clientRes.client
        .from('rodaleve_config')
        .upsert(kvRows, { onConflict: 'key' });
      if (!error) return { ok: true, column: 'value' };
    }

    // Se já sabemos que a coluna é `dados`
    if (sample && cols.has('dados') && !cols.has('data')) {
      const row: Record<string, unknown> = { id: rowId, dados: sanitized };
      if (cols.has('updated_at')) row.updated_at = nowIso;
      const { error } = await clientRes.client
        .from('rodaleve_config')
        .upsert([row], { onConflict: 'id' });
      if (!error) return { ok: true, column: 'dados' };
      return { ok: false, error: error.message };
    }

    // Tenta coluna padrão `data` (JSONB) primeiro
    const dataRowWithTs = { id: rowId, data: sanitized, updated_at: nowIso };
    const firstTry = await clientRes.client
      .from('rodaleve_config')
      .upsert([dataRowWithTs], { onConflict: 'id' });
    if (!firstTry.error) return { ok: true, column: 'data' };

    // Tenta sem `updated_at` caso a tabela tenha apenas (id, data)
    const dataRowMinimal = { id: rowId, data: sanitized };
    const secondTry = await clientRes.client
      .from('rodaleve_config')
      .upsert([dataRowMinimal], { onConflict: 'id' });
    if (!secondTry.error) return { ok: true, column: 'data' };

    // Fallback automático caso a coluna JSONB se chame `dados`
    const dadosRowWithTs = { id: rowId, dados: sanitized, updated_at: nowIso };
    const thirdTry = await clientRes.client
      .from('rodaleve_config')
      .upsert([dadosRowWithTs], { onConflict: 'id' });
    if (!thirdTry.error) return { ok: true, column: 'dados' };

    const dadosRowMinimal = { id: rowId, dados: sanitized };
    const fourthTry = await clientRes.client
      .from('rodaleve_config')
      .upsert([dadosRowMinimal], { onConflict: 'id' });
    if (!fourthTry.error) return { ok: true, column: 'dados' };

    // Último fallback: chave-valor (key, value)
    const kvFallback = await clientRes.client
      .from('rodaleve_config')
      .upsert([{ key: 'site_config', value: sanitized, updated_at: nowIso }], { onConflict: 'key' });
    if (!kvFallback.error) return { ok: true, column: 'value' };

    return { ok: false, error: firstTry.error.message || thirdTry.error.message };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erro ao salvar rodaleve_config via Supabase SDK.',
    };
  }
}

// --- Tabela `rodaleve_usuarios` ---

export async function fetchRodaleveUsuariosViaSdk(options?: {
  direct?: SupabaseDirectCredentials | null;
  cloudConfig?: CloudSyncConfig | null;
  fallback?: SupabaseDirectCredentials | null;
}): Promise<{ ok: boolean; users: RodaleveUsuarioRow[]; error?: string }> {
  const creds = resolveNativeSupabaseCredentials(options);
  if (!creds.ok) return { ok: false, users: [], error: creds.error };
  const clientRes = getSupabaseClient(creds.url, creds.anonKey);
  if (!clientRes.ok) return { ok: false, users: [], error: clientRes.error };

  try {
    const { data, error } = await clientRes.client
      .from('rodaleve_usuarios')
      .select('username, nome, sobrenome, perfil, whatsapp, foto_url, senha')
      .order('username', { ascending: true });

    if (error) {
      return { ok: false, users: [], error: error.message };
    }
    const list: RodaleveUsuarioRow[] = (Array.isArray(data) ? (data as unknown[]) : [])
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((r) => ({
        username: String(r.username || '').trim().toLowerCase(),
        nome: String(r.nome || '').trim(),
        sobrenome: String(r.sobrenome || '').trim(),
        perfil: String(r.perfil || 'consultant').trim().toLowerCase(),
        whatsapp: String(r.whatsapp || '').trim(),
        foto_url: String(r.foto_url || '').trim(),
        senha: typeof r.senha === 'string' ? r.senha : undefined,
      }))
      .filter((u) => Boolean(u.username));
    return { ok: true, users: list };
  } catch (err) {
    return {
      ok: false,
      users: [],
      error: err instanceof Error ? err.message : 'Erro ao ler rodaleve_usuarios.',
    };
  }
}

export async function upsertRodaleveUsuariosViaSdk(
  profiles: Array<
    Pick<
      ConsultantProfile,
      'username' | 'first_name' | 'last_name' | 'display_name' | 'role' | 'whatsapp' | 'avatar_url'
    > & { senha?: string }
  >,
  options?: {
    direct?: SupabaseDirectCredentials | null;
    cloudConfig?: CloudSyncConfig | null;
    fallback?: SupabaseDirectCredentials | null;
  }
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (profiles.length === 0) return { ok: true, count: 0 };
  const creds = resolveNativeSupabaseCredentials(options);
  if (!creds.ok) return { ok: false, count: 0, error: creds.error };
  const clientRes = getSupabaseClient(creds.url, creds.anonKey);
  if (!clientRes.ok) return { ok: false, count: 0, error: clientRes.error };

  const rows = profiles
    .map((p) => {
      const parts = (p.display_name || '').trim().split(/\s+/);
      const nome = (p.first_name || parts[0] || p.username).trim();
      const sobrenome = (p.last_name || parts.slice(1).join(' ') || '').trim();
      const row: Record<string, unknown> = {
        username: String(p.username || '').trim().toLowerCase(),
        nome,
        sobrenome,
        perfil: p.role === 'gestor' ? 'gestor' : 'consultant',
        whatsapp: String(p.whatsapp || '').trim(),
        foto_url: String(p.avatar_url || '').trim(),
      };
      if (p.senha !== undefined) {
        row.senha = p.senha;
      }
      return row;
    })
    .filter((r) => Boolean(r.username));

  try {
    const { error } = await clientRes.client
      .from('rodaleve_usuarios')
      .upsert(rows, { onConflict: 'username' });
    if (error) return { ok: false, count: 0, error: error.message };
    return { ok: true, count: rows.length };
  } catch (err) {
    return {
      ok: false,
      count: 0,
      error: err instanceof Error ? err.message : 'Erro ao salvar rodaleve_usuarios.',
    };
  }
}

// --- Tabela `rodaleve_seguradoras_os` ---

export function mapInsurerOrderToRodaleveOsRow(order: InsurerOrder): RodaleveSeguradoraOsRow {
  return {
    id: String(order.id || ''),
    numero_os: String(order.os_number || ''),
    placa: String(order.plate || ''),
    data_abertura: String(order.opened_at || order.created_at?.slice(0, 10) || ''),
    tipo: String(order.insurer_type || 'Seguradora'),
    empresa: String(order.insurer_name || ''),
    modelo: String(order.bike_model || ''),
    consultor_username: String(order.consultant_username || ''),
    cliente: String(order.customer_name || ''),
    whatsapp: String(order.whatsapp || ''),
    status: String(order.status || 'Em Aberto'),
    vistoria_complementar: String(order.vistoria_status || 'Não necessária'),
    observacoes: String(order.notes || ''),
    checklist: (order.checklist && typeof order.checklist === 'object'
      ? stripUnsafeKeys(order.checklist)
      : {}) as InsurerChecklistMap,
    updated_at: order.updated_at || new Date().toISOString(),
  };
}

export function mapRodaleveOsRowToInsurerOrder(row: Record<string, unknown>): InsurerOrder {
  const tipoRaw = String(row.tipo || row.insurer_type || 'Seguradora');
  const insurerType: InsurerEntityType =
    tipoRaw.toLowerCase().includes('assoc') ? 'Associação' : 'Seguradora';
  const statusRaw = String(row.status || 'Em Aberto');
  const status: InsurerOsGeneralStatus =
    statusRaw === 'Pendente' || statusRaw === 'Fechado' || statusRaw === 'Concluída'
      ? statusRaw
      : 'Em Aberto';
  const vistoriaRaw = String(
    row.vistoria_complementar || row.vistoria_status || 'Não necessária'
  );
  const vistoriaStatus: VistoriaComplementarStatus =
    vistoriaRaw === 'Aguardando solicitação' ||
    vistoriaRaw === 'Solicitada — Aguardando autorização' ||
    vistoriaRaw === 'Autorizada' ||
    vistoriaRaw === 'Negada'
      ? vistoriaRaw
      : 'Não necessária';
  const updatedAt = String(row.updated_at || new Date().toISOString());
  const openedAt = String(row.data_abertura || row.opened_at || updatedAt.slice(0, 10));
  const consultorUsername = String(row.consultor_username || row.consultant_username || '').trim();

  return {
    id: String(row.id || ''),
    os_number: String(row.numero_os || row.os_number || ''),
    plate: String(row.placa || row.plate || ''),
    bike_model: String(row.modelo || row.bike_model || ''),
    customer_name: String(row.cliente || row.customer_name || ''),
    whatsapp: String(row.whatsapp || ''),
    insurer_name: String(row.empresa || row.insurer_name || ''),
    insurer_type: insurerType,
    consultant_username: consultorUsername,
    consultant_name: String(row.consultant_name || consultorUsername || ''),
    status,
    vistoria_status: vistoriaStatus,
    notes: String(row.observacoes || row.notes || ''),
    checklist: (row.checklist && typeof row.checklist === 'object' && !Array.isArray(row.checklist)
      ? stripUnsafeKeys(row.checklist as InsurerChecklistMap)
      : {}) as InsurerChecklistMap,
    opened_at: openedAt,
    created_at: String(row.created_at || updatedAt),
    updated_at: updatedAt,
  };
}

export async function fetchRodaleveSeguradorasOsViaSdk(options?: {
  direct?: SupabaseDirectCredentials | null;
  cloudConfig?: CloudSyncConfig | null;
  fallback?: SupabaseDirectCredentials | null;
}): Promise<{ ok: boolean; orders: InsurerOrder[]; error?: string }> {
  const creds = resolveNativeSupabaseCredentials(options);
  if (!creds.ok) return { ok: false, orders: [], error: creds.error };
  const clientRes = getSupabaseClient(creds.url, creds.anonKey);
  if (!clientRes.ok) return { ok: false, orders: [], error: clientRes.error };

  try {
    const { data, error } = await clientRes.client
      .from('rodaleve_seguradoras_os')
      .select(
        'id, numero_os, placa, data_abertura, tipo, empresa, modelo, consultor_username, cliente, whatsapp, status, vistoria_complementar, observacoes, checklist, updated_at'
      )
      .order('updated_at', { ascending: false })
      .limit(500);

    if (error) {
      return { ok: false, orders: [], error: error.message };
    }
    const orders = (Array.isArray(data) ? (data as unknown[]) : [])
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map(mapRodaleveOsRowToInsurerOrder)
      .filter((o) => Boolean(o.id));
    return { ok: true, orders };
  } catch (err) {
    return {
      ok: false,
      orders: [],
      error: err instanceof Error ? err.message : 'Erro ao ler rodaleve_seguradoras_os.',
    };
  }
}

export async function upsertRodaleveSeguradorasOsViaSdk(
  orders: InsurerOrder[],
  options?: {
    direct?: SupabaseDirectCredentials | null;
    cloudConfig?: CloudSyncConfig | null;
    fallback?: SupabaseDirectCredentials | null;
  }
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (orders.length === 0) return { ok: true, count: 0 };
  const creds = resolveNativeSupabaseCredentials(options);
  if (!creds.ok) return { ok: false, count: 0, error: creds.error };
  const clientRes = getSupabaseClient(creds.url, creds.anonKey);
  if (!clientRes.ok) return { ok: false, count: 0, error: clientRes.error };

  const rows = orders.map(mapInsurerOrderToRodaleveOsRow).filter((r) => Boolean(r.id));
  try {
    const { error } = await clientRes.client
      .from('rodaleve_seguradoras_os')
      .upsert(rows, { onConflict: 'id' });
    if (error) return { ok: false, count: 0, error: error.message };
    return { ok: true, count: rows.length };
  } catch (err) {
    return {
      ok: false,
      count: 0,
      error: err instanceof Error ? err.message : 'Erro ao salvar rodaleve_seguradoras_os.',
    };
  }
}

export async function deleteRodaleveSeguradorasOsViaSdk(
  orderId: string,
  options?: {
    direct?: SupabaseDirectCredentials | null;
    cloudConfig?: CloudSyncConfig | null;
    fallback?: SupabaseDirectCredentials | null;
  }
): Promise<{ ok: boolean; error?: string }> {
  if (!orderId) return { ok: false, error: 'ID da OS não informado.' };
  const creds = resolveNativeSupabaseCredentials(options);
  if (!creds.ok) return { ok: false, error: creds.error };
  const clientRes = getSupabaseClient(creds.url, creds.anonKey);
  if (!clientRes.ok) return { ok: false, error: clientRes.error };

  try {
    const { error } = await clientRes.client
      .from('rodaleve_seguradoras_os')
      .delete()
      .eq('id', orderId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erro ao excluir OS em rodaleve_seguradoras_os.',
    };
  }
}

/**
 * Testa a conexão com o Supabase usando `@supabase/supabase-js` e sincroniza agora as 3 tabelas:
 * `rodaleve_config`, `rodaleve_usuarios` e `rodaleve_seguradoras_os`.
 */
export async function testAndSyncNativeSupabase(params: {
  url: string;
  anonKey: string;
  localConfig?: Record<string, unknown> | null;
  localUsers?: ConsultantProfile[];
  localOrders?: InsurerOrder[];
  updatedBy?: string;
}): Promise<NativeSupabaseSyncResult> {
  const direct: SupabaseDirectCredentials = {
    url: extractSupabaseOriginFromUrl(params.url) || params.url.trim(),
    anon_key: params.anonKey.trim(),
  };
  const clientRes = getSupabaseClient(direct.url, direct.anon_key);
  if (!clientRes.ok) {
    return {
      ok: false,
      connected: false,
      message: clientRes.error,
      tables: {
        rodaleve_config: { ok: false, detail: clientRes.error },
        rodaleve_usuarios: { ok: false, count: 0, detail: clientRes.error },
        rodaleve_seguradoras_os: { ok: false, count: 0, detail: clientRes.error },
      },
    };
  }

  const [cfgRead, usersRead, osRead] = await Promise.all([
    readRodaleveConfigViaSdk({ direct }),
    fetchRodaleveUsuariosViaSdk({ direct }),
    fetchRodaleveSeguradorasOsViaSdk({ direct }),
  ]);

  let cfgOk = cfgRead.ok;
  let cfgCol = cfgRead.column;
  let cfgDetail = cfgRead.error;
  if (cfgRead.ok && params.localConfig && Object.keys(params.localConfig).length > 0) {
    const writeRes = await writeRodaleveConfigViaSdk(params.localConfig, {
      direct,
      updatedBy: params.updatedBy,
    });
    if (writeRes.ok) {
      cfgOk = true;
      cfgCol = writeRes.column;
    } else {
      cfgDetail = writeRes.error;
    }
  }

  let usersOk = usersRead.ok;
  let usersCount = usersRead.users.length;
  let usersDetail = usersRead.error;
  if (usersRead.ok && params.localUsers && params.localUsers.length > 0) {
    const syncUsers = await upsertRodaleveUsuariosViaSdk(params.localUsers, { direct });
    if (syncUsers.ok) {
      usersCount = Math.max(usersCount, syncUsers.count);
    } else {
      usersDetail = syncUsers.error;
    }
  }

  let osOk = osRead.ok;
  let osCount = osRead.orders.length;
  let osDetail = osRead.error;
  if (osRead.ok && params.localOrders && params.localOrders.length > 0) {
    const syncOrders = await upsertRodaleveSeguradorasOsViaSdk(params.localOrders, { direct });
    if (syncOrders.ok) {
      osCount = Math.max(osCount, syncOrders.count);
    } else {
      osDetail = syncOrders.error;
    }
  }

  const anyConnected = cfgOk || usersOk || osOk;
  const allOk = cfgOk && usersOk && osOk;
  const okTables = [
    cfgOk ? `rodaleve_config (${cfgCol || 'data'})` : null,
    usersOk ? `rodaleve_usuarios (${usersCount})` : null,
    osOk ? `rodaleve_seguradoras_os (${osCount})` : null,
  ].filter(Boolean);
  const failedTables = [
    !cfgOk ? `rodaleve_config: ${cfgDetail || 'erro'}` : null,
    !usersOk ? `rodaleve_usuarios: ${usersDetail || 'erro'}` : null,
    !osOk ? `rodaleve_seguradoras_os: ${osDetail || 'erro'}` : null,
  ].filter(Boolean);

  const message = allOk
    ? `Conectado ao Supabase! Sincronizado: ${okTables.join(' · ')}.`
    : anyConnected
      ? `Conectado parcialmente ao Supabase (${okTables.join(', ')}). Pendências: ${failedTables.join(' | ')}.`
      : `Não foi possível conectar ao Supabase: ${failedTables.join(' | ')}.`;

  saveStoredNativeSupabaseConfig({
    url: direct.url,
    anon_key: direct.anon_key,
    enabled: true,
    connected: anyConnected,
    last_synced_at: new Date().toISOString(),
    last_status_message: message,
  });

  return {
    ok: anyConnected,
    connected: anyConnected,
    message,
    tables: {
      rodaleve_config: { ok: cfgOk, column: cfgCol, detail: cfgDetail },
      rodaleve_usuarios: { ok: usersOk, count: usersCount, detail: usersDetail },
      rodaleve_seguradoras_os: { ok: osOk, count: osCount, detail: osDetail },
    },
    remoteConfig: cfgRead.config,
    remoteUsers: usersRead.users,
    remoteOrders: osRead.orders,
  };
}

export const NATIVE_SUPABASE_TABLES_SQL = `-- Execute no SQL Editor do seu projeto Supabase para criar as 3 tabelas nativas do Rodaleve
create table if not exists public.rodaleve_config (
  id text primary key default 'main',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.rodaleve_usuarios (
  username text primary key,
  nome text not null default '',
  sobrenome text not null default '',
  perfil text not null default 'consultant',
  whatsapp text not null default '',
  foto_url text not null default '',
  senha text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.rodaleve_seguradoras_os (
  id text primary key,
  numero_os text not null default '',
  placa text not null default '',
  data_abertura text not null default '',
  tipo text not null default 'Seguradora',
  empresa text not null default '',
  modelo text not null default '',
  consultor_username text not null default '',
  cliente text not null default '',
  whatsapp text not null default '',
  status text not null default 'Em Aberto',
  vistoria_complementar text not null default 'Não necessária',
  observacoes text not null default '',
  checklist jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);`;
