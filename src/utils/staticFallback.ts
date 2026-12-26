import {
  INITIAL_FAQS,
  INITIAL_MODELS,
  INITIAL_PARTS,
  INITIAL_REVISION_TABS,
  INITIAL_SEGMENTS,
  INITIAL_SEO_SETTINGS,
  UPCOMING_APRIL_2026_MODEL_TEMPLATES,
  buildRevisionPartsForProfile,
  getDefaultTmoByModelName,
  getOfficialRevisionPartsByModelName,
  normalizeCanonicalPartCode,
} from '../server/seedData.ts';
import type {
  AdminUser,
  CalculatorSettings,
  ConsultantProfile,
  FaqItem,
  InsurerCompany,
  IntegrationsData,
  MotoModel,
  PanelModulesAdminConfig,
  Part,
  PriceSyncLogResult,
  PublicBootstrapData,
  RevisionPart,
  RevisionTab,
  RevisionTmo,
  Segment,
  SeoSettings,
  UpcomingModelTemplate,
} from '../types.ts';
import {
  normalizeIntegrationsData,
  normalizePublicBootstrapData,
  normalizeSeoSettings,
} from './bootstrapNormalize.ts';
import type { BackupRestorePayload } from './gestorBackup.ts';
import { normalizeCalculatorSettings } from './revisionCalculator.ts';
import {
  CONSULTANT_SEED_PROFILES,
  DEFAULT_INSURERS_SEED,
  GESTOR_SEED_PROFILES,
  normalizeConsultantUsername,
  splitFullName,
} from './seguradoras.ts';
import {
  applyVisualAppearanceTokens,
  mergeWithDefaultVisualConfig,
  saveLocalVisualConfig,
  stripUnsafeKeys,
} from './visualBuilder.ts';

function composeDisplayName(firstName: string, lastName: string, fallback: string): string {
  const joined = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ').trim();
  return joined || fallback;
}

function readLocalVisualConfigRaw(): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem('rodaleve_visual_builder_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export const BOOTSTRAP_CACHE_KEY = 'rodaleve_bootstrap_cache_v1';
export const EXTRA_CONFIG_STORAGE_KEY = 'rodaleve_extra_config_v1';
const ADMIN_BOOTSTRAP_CACHE_KEY = 'rodaleve_gestor_admin_cache_v1';
const SEGURADORAS_CACHE_KEY = 'rodaleve_seguradoras_cache_v1';
const STATIC_PROFILES_KEY = 'rodaleve_static_profiles_v1';
const STATIC_ADMIN_PASS_KEY = 'rodaleve_static_admin_pass_v1';
const STATIC_SESSION_STORAGE_KEY = 'rodaleve_static_session_v1';
const STATIC_PANEL_UNLOCKED_KEY = 'rodaleve_static_panel_unlocked_v1';

export function readLocalExtraConfig(): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(EXTRA_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (stripUnsafeKeys(parsed) as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function saveLocalExtraConfig(extra: Record<string, unknown> | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (extra && Object.keys(extra).length > 0) {
      window.localStorage?.setItem(
        EXTRA_CONFIG_STORAGE_KEY,
        JSON.stringify(stripUnsafeKeys(extra))
      );
    } else {
      window.localStorage?.removeItem(EXTRA_CONFIG_STORAGE_KEY);
    }
  } catch {
    // Ignora limite de quota do storage
  }
}



let detectedStaticHostMode = false;
let inMemoryStaticSessionUser: AdminUser | null = null;
let inMemoryStaticPanelUnlocked = false;

export function markStaticHostMode(): void {
  detectedStaticHostMode = true;
}

export function isStaticHostMode(): boolean {
  return detectedStaticHostMode;
}

/**
 * Verifica se a resposta HTTP possui cabeçalho Content-Type indicando JSON válido.
 * Evita erros de parse ("Unexpected token '<', <!doctype ...") quando o host estático
 * devolve index.html para rotas /api/*.
 */
export function isJsonResponse(res: Response): boolean {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  return contentType.includes('application/json') || contentType.includes('+json');
}

/**
 * Detecta se a resposta de uma rota /api/* veio de uma hospedagem estática (ex.: Cloudflare Pages/Workers)
 * retornando HTML ou texto plano em vez de JSON.
 */
export function isNonJsonApiResponse(res: Response): boolean {
  if (isJsonResponse(res)) return false;
  markStaticHostMode();
  return true;
}

export interface SafeJsonResult<T> {
  ok: boolean;
  isJson: boolean;
  status: number;
  data: T | null;
}

/**
 * Lê o corpo JSON de forma segura: só chama res.json() quando o header Content-Type
 * confirma application/json. Nunca lança SyntaxError por HTML retornado em /api/*.
 */
export async function safeParseJsonResponse<T = unknown>(
  res: Response
): Promise<SafeJsonResult<T>> {
  const jsonHeader = isJsonResponse(res);
  if (!jsonHeader) {
    markStaticHostMode();
    return {
      ok: false,
      isJson: false,
      status: res.status,
      data: null,
    };
  }
  try {
    const parsed = (await res.json()) as T;
    return {
      ok: res.ok,
      isJson: true,
      status: res.status,
      data: parsed,
    };
  } catch {
    return {
      ok: false,
      isJson: false,
      status: res.status,
      data: null,
    };
  }
}

export interface EmbeddedAdminBootstrap {
  models: MotoModel[];
  segments: Segment[];
  revision_tabs: RevisionTab[];
  parts: Part[];
  revision_parts: RevisionPart[];
  revision_tmo: RevisionTmo[];
  model_templates: UpcomingModelTemplate[];
  faqs: FaqItem[];
  seo: SeoSettings;
  last_price_sync: string;
  last_price_sync_log?: PriceSyncLogResult | null;
  integrations: IntegrationsData;
  calculator_settings: CalculatorSettings;
  panel_modules?: PanelModulesAdminConfig | null;
}

function buildEmbeddedSeedCatalog() {
  const nowIso = new Date().toISOString();

  const segments: Segment[] = INITIAL_SEGMENTS.map((seg, idx) => ({
    id: idx + 1,
    slug: seg.slug,
    name: seg.name,
    visible: Boolean(seg.visible),
    sort_order: seg.sort_order,
  }));

  const revision_tabs: RevisionTab[] = INITIAL_REVISION_TABS.map((tab, idx) => ({
    id: idx + 1,
    revision_number: tab.revision_number,
    label: tab.label,
    subtitle: tab.subtitle,
    visible: Boolean(tab.visible),
    sort_order: tab.sort_order,
  }));

  const parts: Part[] = INITIAL_PARTS.map((p) => ({
    code: p.code,
    description: p.description,
    unit: p.unit,
    default_qty: p.default_qty,
    price: p.price,
    mode: p.mode === 'manual' ? 'manual' : 'auto',
    is_optional: Boolean(p.is_optional),
    is_kit: Boolean(p.is_kit),
    price_pending: Boolean(p.price_pending),
    descricao_recomendacao: p.descricao_recomendacao || '',
    microwork_price: p.microwork_price,
    sync_status: p.sync_status,
    updated_at: nowIso,
  }));

  const partCodeCanonicalMap = new Map<string, string>();
  for (const part of parts) {
    partCodeCanonicalMap.set(normalizeCanonicalPartCode(part.code), part.code);
  }

  const models: MotoModel[] = INITIAL_MODELS.map((m, idx) => ({
    id: idx + 1,
    name: m.name,
    segment_slug: m.segment_slug,
    image_url: m.image_url,
    hidden: Boolean(m.hidden),
    sort_order: m.sort_order,
    oil_liters: m.oil_liters ?? null,
    oil_sale_mode: m.oil_sale_mode ?? 'exact',
  }));

  const revision_parts: RevisionPart[] = [];
  const revision_tmo: RevisionTmo[] = [];
  let rpId = 1;
  let tmoId = 1;

  INITIAL_MODELS.forEach((m, idx) => {
    const modelId = idx + 1;
    const tmoList = getDefaultTmoByModelName(m.name);

    for (let rev = 1; rev <= 7; rev++) {
      const officialItems = getOfficialRevisionPartsByModelName(m.name, rev);
      const profileItems = buildRevisionPartsForProfile(m.profile, rev);

      // Mantém itens oficiais quando existirem + óleo/opcionais do perfil quando não duplicados
      const chosenRaw = officialItems.length > 0 ? [...officialItems] : [...profileItems];
      const officialCanons = new Set(
        officialItems.map((item) => normalizeCanonicalPartCode(item.part_code))
      );
      if (officialItems.length > 0) {
        for (const profItem of profileItems) {
          const canon = normalizeCanonicalPartCode(profItem.part_code);
          if (
            (canon === '90401KRMR20' || canon === '9410912000' || canon === '90401KWPF00') &&
            (officialCanons.has('9410912000') ||
              officialCanons.has('90401KWPF00') ||
              officialCanons.has('90401KRMR20'))
          ) {
            continue;
          }
          if (
            (canon === '15410MFJD01' || canon === '15410MFJD02') &&
            (officialCanons.has('15410MFJD02') || officialCanons.has('15410MFJD01'))
          ) {
            continue;
          }
          const alreadyPresent = chosenRaw.some(
            (existing) => normalizeCanonicalPartCode(existing.part_code) === canon
          );
          if (!alreadyPresent) {
            const matchedPart = parts.find(
              (pt) => normalizeCanonicalPartCode(pt.code) === canon
            );
            // Inclui óleo genuíno e itens opcionais recomendados do perfil
            if (
              matchedPart &&
              (matchedPart.is_optional ||
                matchedPart.description.toLowerCase().includes('óleo'))
            ) {
              chosenRaw.push(profItem);
            }
          }
        }
      }

      const seenCanon = new Set<string>();
      for (const item of chosenRaw) {
        const canon = normalizeCanonicalPartCode(item.part_code);
        if (!canon || seenCanon.has(canon)) continue;
        seenCanon.add(canon);
        const resolvedCode = partCodeCanonicalMap.get(canon) || item.part_code;
        revision_parts.push({
          id: rpId++,
          model_id: modelId,
          revision_number: rev,
          part_code: resolvedCode,
          quantity: item.quantity,
        });
      }

      if (tmoList && typeof tmoList[rev - 1] === 'number') {
        revision_tmo.push({
          id: tmoId++,
          model_id: modelId,
          revision_number: rev,
          tmo_hours: tmoList[rev - 1],
        });
      }
    }
  });

  const faqs: FaqItem[] = INITIAL_FAQS.map((f, idx) => ({
    id: idx + 1,
    question: f.question,
    answer: f.answer,
    sort_order: idx + 1,
  }));

  const seo: SeoSettings = normalizeSeoSettings(INITIAL_SEO_SETTINGS);
  const calculator_settings: CalculatorSettings = normalizeCalculatorSettings(null);
  const visual_builder = readLocalVisualConfigRaw();

  return {
    models,
    segments,
    revision_tabs,
    parts,
    revision_parts,
    revision_tmo,
    faqs,
    seo,
    calculator_settings,
    visual_builder,
    last_price_sync: nowIso,
  };
}

/**
 * Constrói o payload completo da Página Pública diretamente a partir dos dados embutidos
 * (zero dependência de servidor Node/Express).
 */
export function buildEmbeddedPublicBootstrapData(): PublicBootstrapData {
  const catalog = buildEmbeddedSeedCatalog();
  const visibleModels = catalog.models.filter((m) => !m.hidden);
  const visibleModelIds = new Set(visibleModels.map((m) => m.id));
  const visibleSegments = catalog.segments.filter((s) => s.visible);
  const visibleTabs = catalog.revision_tabs.filter((t) => t.visible);

  return normalizePublicBootstrapData({
    models: visibleModels,
    segments: visibleSegments,
    revision_tabs: visibleTabs,
    parts: catalog.parts,
    revision_parts: catalog.revision_parts.filter((rp) => visibleModelIds.has(rp.model_id)),
    revision_tmo: catalog.revision_tmo.filter((tmo) => visibleModelIds.has(tmo.model_id)),
    faqs: catalog.faqs,
    seo: catalog.seo,
    last_price_sync: catalog.last_price_sync,
    visual_builder: catalog.visual_builder,
    calculator_settings: catalog.calculator_settings,
    extra_config: {
      ...(readLocalExtraConfig() || {}),
      catalog_version: 'csv_final_2026_v2',
    },
    panel_modules: {
      lock_enabled: true,
      box_title: 'Painel BOX',
      relatorio_title: 'Painel de Relatório',
    },
  });
}

/**
 * Tenta ler o cache salvo em localStorage; caso esteja vazio, inválido ou em versão de catálogo anterior,
 * gera os dados padrão embutidos atualizados preservando SEO/Visual Builder locais.
 */
export function readCachedOrEmbeddedPublicBootstrap(): PublicBootstrapData {
  const embedded = buildEmbeddedPublicBootstrapData();
  if (typeof window !== 'undefined') {
    try {
      const cached = window.localStorage?.getItem(BOOTSTRAP_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as unknown;
        const normalized = normalizePublicBootstrapData(parsed);
        const hasUpdatedCatalog =
          normalized.extra_config?.catalog_version === 'csv_final_2026_v2' &&
          normalized.models.length >= 25;
        if (hasUpdatedCatalog && normalized.models.length > 0 && normalized.revision_tabs.length > 0) {
          return normalized;
        }
        if (normalized.models.length > 0) {
          const upgraded: PublicBootstrapData = {
            ...embedded,
            seo: normalized.seo || embedded.seo,
            visual_builder: normalized.visual_builder ?? embedded.visual_builder,
          };
          try {
            window.localStorage?.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(upgraded));
          } catch {
            // Ignora limite de quota
          }
          return upgraded;
        }
      }
    } catch {
      // Ignora cache corrompido
    }
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(embedded));
    } catch {
      // Ignora limite de quota do storage
    }
  }
  return embedded;
}

/**
 * Constrói o payload completo do Gestor a partir dos dados embutidos
 * (inclui modelos ocultos e templates de lançamentos).
 */
export function buildEmbeddedAdminBootstrapData(): EmbeddedAdminBootstrap {
  const catalog = buildEmbeddedSeedCatalog();
  return {
    models: catalog.models,
    segments: catalog.segments,
    revision_tabs: catalog.revision_tabs,
    parts: catalog.parts,
    revision_parts: catalog.revision_parts,
    revision_tmo: catalog.revision_tmo,
    model_templates: UPCOMING_APRIL_2026_MODEL_TEMPLATES.map((tpl) => ({
      ...tpl,
      tmo_by_revision: [...tpl.tmo_by_revision],
    })),
    faqs: catalog.faqs,
    seo: catalog.seo,
    last_price_sync: catalog.last_price_sync,
    last_price_sync_log: null,
    integrations: normalizeIntegrationsData(undefined),
    calculator_settings: catalog.calculator_settings,
    panel_modules: null,
  };
}

/**
 * Aplica um BackupRestorePayload completo (incluindo layout, aparência, logo, banners, cores,
 * tipografia, cabeçalho, rodapé, SEO, domínio, categorias, modelos, fotos, preços e campos extras)
 * diretamente aos caches locais (localStorage) e variáveis de aparência CSS.
 * Garante funcionamento integral tanto no servidor quanto em hospedagem estática (Cloudflare).
 */
export function applyImportedPayloadToLocalCaches(
  payload: BackupRestorePayload,
  currentAdmin?: EmbeddedAdminBootstrap | null
): {
  adminData: EmbeddedAdminBootstrap;
  publicData: PublicBootstrapData;
  extraConfig: Record<string, unknown> | null;
} {
  const baseAdmin = currentAdmin || buildEmbeddedAdminBootstrapData();
  const basePublic = readCachedOrEmbeddedPublicBootstrap();

  const nextModels =
    Array.isArray(payload.models) && payload.models.length > 0 ? payload.models : baseAdmin.models;
  const nextSegments =
    Array.isArray(payload.segments) && payload.segments.length > 0
      ? payload.segments
      : baseAdmin.segments;
  const nextTabs =
    Array.isArray(payload.revision_tabs) && payload.revision_tabs.length > 0
      ? payload.revision_tabs
      : baseAdmin.revision_tabs;
  const nextParts =
    Array.isArray(payload.parts) && payload.parts.length > 0 ? payload.parts : baseAdmin.parts;
  const nextRevisionParts =
    Array.isArray(payload.revision_parts) && payload.revision_parts.length > 0
      ? payload.revision_parts
      : baseAdmin.revision_parts;
  const nextRevisionTmo =
    Array.isArray(payload.revision_tmo) && payload.revision_tmo.length > 0
      ? payload.revision_tmo
      : baseAdmin.revision_tmo;
  const nextFaqs =
    Array.isArray(payload.faqs) && payload.faqs.length > 0 ? payload.faqs : baseAdmin.faqs;

  const mergedSeoRaw: Record<string, unknown> = {
    ...(baseAdmin.seo as unknown as Record<string, unknown>),
    ...(payload.seo ? (stripUnsafeKeys(payload.seo) as unknown as Record<string, unknown>) : {}),
    ...(payload.gestor_branding ? stripUnsafeKeys(payload.gestor_branding) : {}),
  };
  if (payload.seo?.domain_config) {
    mergedSeoRaw.domain_config = {
      ...(baseAdmin.seo.domain_config || {}),
      ...stripUnsafeKeys(payload.seo.domain_config),
    };
  }
  const nextSeo = normalizeSeoSettings(mergedSeoRaw);

  const nextIntegrations = payload.integrations
    ? normalizeIntegrationsData({
        ...baseAdmin.integrations,
        ...stripUnsafeKeys(payload.integrations),
        tracking_pixels: {
          ...(baseAdmin.integrations.tracking_pixels || {}),
          ...(payload.integrations.tracking_pixels || {}),
        },
        cloud_sync: {
          ...(baseAdmin.integrations.cloud_sync || {}),
          ...(payload.integrations.cloud_sync || {}),
        },
      })
    : baseAdmin.integrations;

  const nextCalculator = payload.calculator_settings
    ? normalizeCalculatorSettings({
        ...baseAdmin.calculator_settings,
        ...stripUnsafeKeys(payload.calculator_settings),
      })
    : baseAdmin.calculator_settings;

  const modelIds = nextModels.map((m) => m.id);
  const nextVisualBuilder = payload.visual_builder
    ? mergeWithDefaultVisualConfig(
        {
          ...(basePublic.visual_builder || {}),
          ...stripUnsafeKeys(payload.visual_builder),
        },
        modelIds
      )
    : basePublic.visual_builder || null;

  if (nextVisualBuilder) {
    saveLocalVisualConfig(nextVisualBuilder);
  }

  const extraCombined: Record<string, unknown> = {
    ...(readLocalExtraConfig() || {}),
    ...(payload.extra_fields && typeof payload.extra_fields === 'object'
      ? (stripUnsafeKeys(payload.extra_fields) as Record<string, unknown>)
      : {}),
  };
  const extraConfig = Object.keys(extraCombined).length > 0 ? extraCombined : null;
  if (extraConfig) {
    saveLocalExtraConfig(extraConfig);
  }

  applyVisualAppearanceTokens(nextVisualBuilder, extraConfig);

  const nextAdminData: EmbeddedAdminBootstrap = {
    ...baseAdmin,
    models: nextModels,
    segments: nextSegments,
    revision_tabs: nextTabs,
    parts: nextParts,
    revision_parts: nextRevisionParts,
    revision_tmo: nextRevisionTmo,
    faqs: nextFaqs,
    seo: nextSeo,
    integrations: nextIntegrations,
    calculator_settings: nextCalculator,
    last_price_sync: new Date().toISOString(),
  };

  const visibleModels = nextModels.filter((m) => !m.hidden);
  const visibleModelIds = new Set(visibleModels.map((m) => m.id));
  const nextPublicData = normalizePublicBootstrapData({
    ...basePublic,
    models: visibleModels,
    segments: nextSegments.filter((s) => s.visible !== false),
    revision_tabs: nextTabs.filter((t) => t.visible !== false),
    parts: nextParts,
    revision_parts: nextRevisionParts.filter((rp) => visibleModelIds.has(rp.model_id)),
    revision_tmo: nextRevisionTmo.filter((t) => visibleModelIds.has(t.model_id)),
    faqs: nextFaqs,
    seo: nextSeo,
    visual_builder: nextVisualBuilder,
    calculator_settings: nextCalculator,
    extra_config: extraConfig,
    last_price_sync: nextAdminData.last_price_sync,
  });

  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(nextPublicData));
      window.localStorage?.setItem(ADMIN_BOOTSTRAP_CACHE_KEY, JSON.stringify(nextAdminData));
      if (payload.seguradoras && (payload.seguradoras.orders || payload.seguradoras.insurers)) {
        const existingSegRaw = window.localStorage?.getItem(SEGURADORAS_CACHE_KEY);
        const existingSeg = existingSegRaw
          ? (JSON.parse(existingSegRaw) as Record<string, unknown>)
          : {};
        window.localStorage?.setItem(
          SEGURADORAS_CACHE_KEY,
          JSON.stringify({
            ...existingSeg,
            ...(Array.isArray(payload.seguradoras.orders)
              ? { orders: payload.seguradoras.orders }
              : {}),
            ...(Array.isArray(payload.seguradoras.insurers)
              ? { insurers: payload.seguradoras.insurers }
              : {}),
            savedAt: new Date().toISOString(),
          })
        );
      }
    } catch {
      // Ignora limite de quota do storage
    }
  }

  return {
    adminData: nextAdminData,
    publicData: nextPublicData,
    extraConfig,
  };
}

/**
 * Lista padrão embutida de Associações (Vitória da Conquista & Região) e Seguradoras.
 */
export function buildEmbeddedInsurersList(): InsurerCompany[] {
  const nowIso = new Date().toISOString();
  return DEFAULT_INSURERS_SEED.map((item) => ({
    id: item.id,
    name: item.name,
    entity_type: item.entity_type,
    phone: '',
    notes: '',
    active: true,
    sort_order: item.sort_order,
    created_at: nowIso,
    updated_at: nowIso,
  }));
}

interface StoredStaticProfileOverride {
  first_name?: string;
  last_name?: string;
  display_name?: string;
  whatsapp?: string;
  avatar_url?: string;
  active?: boolean;
  updated_at?: string;
}

function readStaticProfileOverrides(): Record<string, StoredStaticProfileOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage?.getItem(STATIC_PROFILES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, StoredStaticProfileOverride>)
      : {};
  } catch {
    return {};
  }
}

function writeStaticProfileOverrides(map: Record<string, StoredStaticProfileOverride>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(STATIC_PROFILES_KEY, JSON.stringify(map));
  } catch {
    // Ignora erro de storage
  }
}

/**
 * Lista padrão embutida de Consultores e Gestor (mesclada com edições locais de perfil).
 */
export function buildEmbeddedStaffProfiles(): ConsultantProfile[] {
  const overrides = readStaticProfileOverrides();
  const baseList: Array<{ username: string; display_name: string; role: 'consultant' | 'gestor' }> =
    [
      ...CONSULTANT_SEED_PROFILES.map((c) => ({ ...c, role: 'consultant' as const })),
      ...GESTOR_SEED_PROFILES.map((g) => ({ ...g, role: 'gestor' as const })),
    ];

  return baseList.map((seed, idx) => {
    const override = overrides[seed.username] || {};
    const split = splitFullName(override.display_name || seed.display_name);
    const firstName = override.first_name ?? split.firstName;
    const lastName = override.last_name ?? split.lastName;
    const displayName = composeDisplayName(firstName, lastName, seed.display_name);
    return {
      id: idx + 1,
      username: seed.username,
      display_name: displayName,
      role: seed.role,
      first_name: firstName,
      last_name: lastName,
      whatsapp: override.whatsapp || '',
      avatar_url: override.avatar_url || '',
      active: override.active !== false,
      updated_at: override.updated_at || '',
    };
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.subtle) {
    const digest = await cryptoObj.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  throw new Error('Web Crypto API indisponível neste navegador.');
}



interface StoredStaticAdminPassword {
  salt: string;
  hash: string;
}

function readStaticAdminPassRecord(): StoredStaticAdminPassword | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(STATIC_ADMIN_PASS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredStaticAdminPassword> | null;
    if (parsed && typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return { salt: parsed.salt, hash: parsed.hash };
    }
    return null;
  } catch {
    return null;
  }
}

export function hasStaticAdminPasswordConfigured(): boolean {
  return readStaticAdminPassRecord() !== null;
}

function buildStaticAdminUser(email?: string, name?: string): AdminUser {
  return {
    id: 0,
    email: email || 'admin@rodaleve.local',
    name: name || 'Administrador Rodaleve',
    role: 'admin',
  };
}

export async function claimStaticAdminPassword(
  password: string
): Promise<{ ok: boolean; user?: AdminUser; error?: string }> {
  if (password.trim().length < 6) {
    return { ok: false, error: 'Defina uma senha única com pelo menos 6 caracteres.' };
  }
  const randomBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(randomBytes);
  const salt = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const hash = await sha256Hex(`admin:${salt}:${password}`);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(STATIC_ADMIN_PASS_KEY, JSON.stringify({ salt, hash }));
    } catch {
      // Ignora erro de storage
    }
  }
  const user = buildStaticAdminUser();
  setStaticSessionUser(user);
  setStaticPanelUnlocked(true);
  return { ok: true, user };
}

export async function verifyStaticAdminPassword(
  password: string
): Promise<{ ok: boolean; needsSetup?: boolean; user?: AdminUser; error?: string }> {
  const record = readStaticAdminPassRecord();
  if (!record) {
    return {
      ok: false,
      needsSetup: true,
      error: 'Defina a senha única de acesso para este navegador.',
    };
  }
  const candidateHash = await sha256Hex(`admin:${record.salt}:${password}`);
  if (candidateHash !== record.hash) {
    return { ok: false, error: 'Senha incorreta. Tente novamente.' };
  }
  const user = buildStaticAdminUser();
  setStaticSessionUser(user);
  setStaticPanelUnlocked(true);
  return { ok: true, user };
}

const STATIC_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface StoredStaticSessionEnvelope {
  user: AdminUser;
  expiresAt: number;
}

interface StoredStaticPanelUnlockEnvelope {
  unlocked: true;
  expiresAt: number;
}

function isValidAdminUserObject(candidate: unknown): candidate is AdminUser {
  if (!candidate || typeof candidate !== 'object') return false;
  const parsed = candidate as Partial<AdminUser>;
  return typeof parsed.name === 'string' && typeof parsed.email === 'string';
}

function readStoredSessionFromStorage(
  storage: Storage | undefined,
  nowMs: number
): { user: AdminUser; expiresAt: number; legacy: boolean } | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STATIC_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;

    const asEnvelope = parsed as Partial<StoredStaticSessionEnvelope>;
    if (asEnvelope.user !== undefined && typeof asEnvelope.expiresAt === 'number') {
      if (asEnvelope.expiresAt <= nowMs) {
        storage.removeItem(STATIC_SESSION_STORAGE_KEY);
        return null;
      }
      if (isValidAdminUserObject(asEnvelope.user)) {
        return { user: asEnvelope.user, expiresAt: asEnvelope.expiresAt, legacy: false };
      }
      return null;
    }

    if (isValidAdminUserObject(parsed)) {
      return { user: parsed, expiresAt: nowMs + STATIC_SESSION_TTL_MS, legacy: true };
    }
  } catch {
    // Ignora storage corrompido
  }
  return null;
}

function writeSessionEnvelope(user: AdminUser, expiresAt: number): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify({ user, expiresAt } satisfies StoredStaticSessionEnvelope);
  try {
    window.localStorage?.setItem(STATIC_SESSION_STORAGE_KEY, serialized);
  } catch {
    // Ignora bloqueio de localStorage
  }
  try {
    window.sessionStorage?.setItem(STATIC_SESSION_STORAGE_KEY, serialized);
  } catch {
    // Ignora bloqueio de sessionStorage
  }
}

export function setStaticSessionUser(user: AdminUser | null, ttlMs = STATIC_SESSION_TTL_MS): void {
  inMemoryStaticSessionUser = user;
  if (typeof window === 'undefined') return;
  if (user) {
    const safeTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : STATIC_SESSION_TTL_MS;
    writeSessionEnvelope(user, Date.now() + safeTtl);
    return;
  }
  try {
    window.localStorage?.removeItem(STATIC_SESSION_STORAGE_KEY);
  } catch {
    // Ignora bloqueio de localStorage
  }
  try {
    window.sessionStorage?.removeItem(STATIC_SESSION_STORAGE_KEY);
  } catch {
    // Ignora bloqueio de sessionStorage
  }
}

export function getStaticSessionUser(): AdminUser | null {
  const nowMs = Date.now();
  if (typeof window === 'undefined') {
    return inMemoryStaticSessionUser;
  }
  const fromLocal = readStoredSessionFromStorage(window.localStorage, nowMs);
  if (fromLocal) {
    inMemoryStaticSessionUser = fromLocal.user;
    if (fromLocal.legacy) {
      writeSessionEnvelope(fromLocal.user, fromLocal.expiresAt);
    }
    return fromLocal.user;
  }

  const fromSession = readStoredSessionFromStorage(window.sessionStorage, nowMs);
  if (fromSession) {
    inMemoryStaticSessionUser = fromSession.user;
    writeSessionEnvelope(fromSession.user, fromSession.expiresAt);
    return fromSession.user;
  }

  if (inMemoryStaticSessionUser) {
    return inMemoryStaticSessionUser;
  }
  return null;
}

function readStoredPanelUnlockedFromStorage(
  storage: Storage | undefined,
  nowMs: number
): { unlocked: true; expiresAt: number; legacy: boolean } | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STATIC_PANEL_UNLOCKED_KEY);
    if (!raw) return null;
    if (raw === '1') {
      return { unlocked: true, expiresAt: nowMs + STATIC_SESSION_TTL_MS, legacy: true };
    }
    const parsed = JSON.parse(raw) as Partial<StoredStaticPanelUnlockEnvelope> | null;
    if (parsed && parsed.unlocked === true && typeof parsed.expiresAt === 'number') {
      if (parsed.expiresAt <= nowMs) {
        storage.removeItem(STATIC_PANEL_UNLOCKED_KEY);
        return null;
      }
      return { unlocked: true, expiresAt: parsed.expiresAt, legacy: false };
    }
  } catch {
    // Ignora storage corrompido
  }
  return null;
}

function writePanelUnlockedEnvelope(expiresAt: number): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify({
    unlocked: true,
    expiresAt,
  } satisfies StoredStaticPanelUnlockEnvelope);
  try {
    window.localStorage?.setItem(STATIC_PANEL_UNLOCKED_KEY, serialized);
  } catch {
    // Ignora erro de localStorage
  }
  try {
    window.sessionStorage?.setItem(STATIC_PANEL_UNLOCKED_KEY, serialized);
  } catch {
    // Ignora erro de sessionStorage
  }
}

export function setStaticPanelUnlocked(
  unlocked: boolean,
  ttlMs = STATIC_SESSION_TTL_MS
): void {
  inMemoryStaticPanelUnlocked = unlocked;
  if (typeof window === 'undefined') return;
  if (unlocked) {
    const safeTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : STATIC_SESSION_TTL_MS;
    writePanelUnlockedEnvelope(Date.now() + safeTtl);
    return;
  }
  try {
    window.localStorage?.removeItem(STATIC_PANEL_UNLOCKED_KEY);
  } catch {
    // Ignora erro de localStorage
  }
  try {
    window.sessionStorage?.removeItem(STATIC_PANEL_UNLOCKED_KEY);
  } catch {
    // Ignora erro de sessionStorage
  }
}

export function isStaticPanelUnlocked(): boolean {
  if (inMemoryStaticPanelUnlocked || getStaticSessionUser() !== null) return true;
  if (typeof window === 'undefined') return false;
  const nowMs = Date.now();
  const fromLocal = readStoredPanelUnlockedFromStorage(window.localStorage, nowMs);
  if (fromLocal) {
    inMemoryStaticPanelUnlocked = true;
    if (fromLocal.legacy) {
      writePanelUnlockedEnvelope(fromLocal.expiresAt);
    }
    return true;
  }
  const fromSession = readStoredPanelUnlockedFromStorage(window.sessionStorage, nowMs);
  if (fromSession) {
    inMemoryStaticPanelUnlocked = true;
    writePanelUnlockedEnvelope(fromSession.expiresAt);
    return true;
  }
  return false;
}

export function clearStaticSession(): void {
  setStaticSessionUser(null);
  setStaticPanelUnlocked(false);
}
