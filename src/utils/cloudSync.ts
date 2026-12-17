import type {
  CloudSyncConfig,
  InsurerCompany,
  InsurerOrder,
} from '../types.ts';
import { normalizeCloudSyncConfig } from './bootstrapNormalize.ts';

export type SeguradorasCloudBadgeStatus = {
  syncedToCloud: boolean;
  label: string;
  detail: string;
  providerLabel: string;
};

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
}): SeguradorasCloudBadgeStatus {
  const cfg = normalizeCloudSyncConfig(options.cloudConfig);
  const providerLabel =
    cfg.provider === 'firebase'
      ? 'Firebase Firestore'
      : cfg.provider === 'supabase'
        ? 'Supabase'
        : 'Armazenamento Local';

  if (!options.online) {
    return {
      syncedToCloud: false,
      label: 'Salvo Localmente (Modo Offline / Sem Nuvem)',
      detail:
        options.outboxCount > 0
          ? `${options.outboxCount} alteração(ões) na fila — serão sincronizadas ao reconectar.`
          : 'Sem conexão com a internet. Suas alterações seguem protegidas neste dispositivo.',
      providerLabel,
    };
  }

  if (options.outboxCount > 0) {
    return {
      syncedToCloud: false,
      label: 'Salvo Localmente (Modo Offline / Sem Nuvem)',
      detail: `${options.outboxCount} alteração(ões) aguardando envio para sincronizar.`,
      providerLabel,
    };
  }

  if (options.lastSyncError) {
    return {
      syncedToCloud: false,
      label: 'Salvo Localmente (Modo Offline / Sem Nuvem)',
      detail: options.lastSyncError,
      providerLabel,
    };
  }

  if (isCloudSyncConfiguredAndActive(cfg) && cfg.last_status !== 'error') {
    return {
      syncedToCloud: true,
      label: 'Sincronizado na Nuvem',
      detail: `Compartilhado em tempo real via ${providerLabel} entre todos os consultores e administrador.`,
      providerLabel,
    };
  }

  return {
    syncedToCloud: false,
    label: 'Salvo Localmente (Modo Offline / Sem Nuvem)',
    detail:
      'Banco em nuvem (Firebase/Supabase) não ativado em Integrações & API. Dados salvos no servidor e navegador local.',
    providerLabel,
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

export const SUPABASE_SEGURADORAS_SQL = `-- Execute no SQL Editor do seu projeto Supabase para habilitar sincronização compartilhada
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
