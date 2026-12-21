import type JSZipType from 'jszip';
import type {
  CalculatorSettings,
  FaqItem,
  IntegrationsData,
  MotoModel,
  Part,
  RevisionPart,
  RevisionTab,
  RevisionTmo,
  Segment,
  SeguradorasBackupData,
  SeoSettings,
  VisualBuilderConfig,
} from '../types.ts';
import { adminFetch } from './adminAuth.ts';
import { computeModelRevision } from './pricing.ts';
import {
  createDefaultVisualConfig,
  loadLocalVisualConfig,
  stripUnsafeKeys,
} from './visualBuilder.ts';

const AUTOSAVE_PREF_KEY = 'rodaleve_gestor_autosave';
const DRAFT_CACHE_PREFIX = 'rodaleve_gestor_draft_';
let memoryAutoSavePref: boolean | null = null;
const memoryDraftCache: Record<string, string> = {};

export function getAutoSavePreference(): boolean {
  if (memoryAutoSavePref !== null) return memoryAutoSavePref;
  try {
    const val = window.localStorage?.getItem(AUTOSAVE_PREF_KEY);
    if (val === 'false') {
      memoryAutoSavePref = false;
      return false;
    }
  } catch {
    // Fallback em memória
  }
  memoryAutoSavePref = true;
  return true;
}

export function setAutoSavePreference(enabled: boolean): void {
  memoryAutoSavePref = enabled;
  try {
    window.localStorage?.setItem(AUTOSAVE_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Fallback em memória
  }
}

export function saveGestorDraftCache(sectionKey: string, payload: unknown): void {
  const json = JSON.stringify({ updated_at: new Date().toISOString(), payload });
  memoryDraftCache[sectionKey] = json;
  try {
    window.localStorage?.setItem(`${DRAFT_CACHE_PREFIX}${sectionKey}`, json);
  } catch {
    // Fallback em memória
  }
}

export interface GestorExportSource {
  models: MotoModel[];
  segments: Segment[];
  revision_tabs: RevisionTab[];
  parts: Part[];
  revision_parts: RevisionPart[];
  revision_tmo?: RevisionTmo[];
  faqs: FaqItem[];
  seo: SeoSettings;
  last_price_sync: string;
  integrations: IntegrationsData;
  calculator_settings?: CalculatorSettings | null;
  visual_builder?: Partial<VisualBuilderConfig> | null;
  seguradoras?: SeguradorasBackupData | null;
  embedded_uploads?: Record<string, string>;
  extra_config?: Record<string, unknown> | null;
}

export interface BackupRestorePayload {
  models?: MotoModel[];
  segments?: Segment[];
  revision_tabs?: RevisionTab[];
  parts?: Part[];
  revision_parts?: RevisionPart[];
  revision_tmo?: RevisionTmo[];
  faqs?: FaqItem[];
  seo?: SeoSettings;
  gestor_branding?: {
    gestor_logo_url?: string;
    gestor_title?: string;
    gestor_subtitle?: string;
  };
  integrations?: Partial<IntegrationsData>;
  calculator_settings?: Partial<CalculatorSettings> | null;
  visual_builder?: Partial<VisualBuilderConfig> | null;
  seguradoras?: Partial<SeguradorasBackupData> | null;
  embedded_uploads?: Record<string, string>;
  layout?: Record<string, unknown>;
  appearance?: Record<string, unknown>;
  theme?: Record<string, unknown> | string;
  colors?: Record<string, unknown>;
  typography?: Record<string, unknown>;
  banners?: unknown;
  header?: Record<string, unknown>;
  footer?: Record<string, unknown>;
  logo?: unknown;
  domain?: unknown;
  extra_fields?: Record<string, unknown>;
  raw_config?: Record<string, unknown>;
  [key: string]: unknown;
}

function extractUploadFilename(url: string | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  const match = /(?:^|\/)uploads\/([^/?#]+)/i.exec(trimmed);
  return match?.[1] || null;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao converter imagem para backup.'));
    reader.readAsDataURL(blob);
  });
}

export async function collectEmbeddedUploads(
  source: GestorExportSource
): Promise<Record<string, string>> {
  const urls = new Set<string>();
  const addUrl = (u?: string) => {
    if (u && /(?:^|\/)uploads\//i.test(u.trim())) {
      urls.add(u.trim());
    }
  };

  addUrl(source.seo?.favicon_url);
  addUrl(source.seo?.logo_url);
  addUrl(source.seo?.gestor_logo_url);
  addUrl(source.seo?.og_image);

  for (const m of source.models || []) {
    addUrl(m.image_url);
    for (const frameUrl of m.imagens_360 || []) {
      addUrl(frameUrl);
    }
  }
  if (source.visual_builder?.imageOverrides) {
    for (const v of Object.values(source.visual_builder.imageOverrides)) {
      addUrl(v);
    }
  }
  for (const s of source.visual_builder?.sections || []) {
    addUrl(s.customData?.image_url);
  }

  const embedded: Record<string, string> = {};
  await Promise.all(
    Array.from(urls).map(async (rawUrl) => {
      const filename = extractUploadFilename(rawUrl);
      if (!filename) return;
      const fetchPath = rawUrl.startsWith('http')
        ? rawUrl
        : rawUrl.startsWith('/')
          ? rawUrl
          : `/${rawUrl}`;
      try {
        const res = await fetch(fetchPath);
        if (!res.ok) return;
        const blob = await res.blob();
        if (blob.size > 8 * 1024 * 1024) return;
        const dataUrl = await blobToDataUrl(blob);
        if (dataUrl.startsWith('data:')) {
          embedded[filename] = dataUrl;
        }
      } catch {
        // Ignora silenciosamente se URL externa ou bloqueada
      }
    })
  );

  return embedded;
}

export function buildGestorBackupFiles(source: GestorExportSource): Record<string, string> {
  const exportedAt = new Date().toISOString();

  const partsMap: Record<string, Part> = {};
  for (const p of source.parts) partsMap[p.code] = p;
  const tmoMap: Record<string, number> = {};
  for (const t of source.revision_tmo || []) {
    tmoMap[`${t.model_id}_${t.revision_number}`] = Number(t.tmo_hours);
  }

  const revisoesDetalhadas = source.models.map((m) => ({
    model_id: m.id,
    model_name: m.name,
    segment_slug: m.segment_slug,
    labor_price: m.labor_price ?? null,
    oil_liters: m.oil_liters ?? null,
    oil_sale_mode: m.oil_sale_mode ?? 'exact',
    revisions: source.revision_tabs.map((tab) => {
      const tmoHours = tmoMap[`${m.id}_${tab.revision_number}`] ?? null;
      const calc = computeModelRevision(
        m.id,
        tab.revision_number,
        source.revision_parts,
        partsMap,
        m.labor_price,
        {
          oilLiters: m.oil_liters,
          oilSaleMode: m.oil_sale_mode,
          tmoHours,
        }
      );
      return {
        revision_number: tab.revision_number,
        label: tab.label,
        subtitle: tab.subtitle,
        tmo_hours: calc.tmoHours,
        labor_cost: calc.laborCost,
        total_without_optionals: calc.totalWithoutOptionals,
        total_with_optionals: calc.totalWithOptionals,
        items: calc.items.map((it) => ({
          part_code: it.part.code,
          description: it.part.description,
          unit: it.part.unit,
          quantity: it.revisionPart.quantity,
          unit_price: it.part.price,
          is_optional: it.part.is_optional,
          line_total: it.lineTotal,
        })),
      };
    }),
  }));

  const revisoesJson = {
    exported_at: exportedAt,
    revision_parts: source.revision_parts,
    revision_tmo: source.revision_tmo || [],
    calculated_by_model: revisoesDetalhadas,
  };

  const precosEPecasJson = {
    exported_at: exportedAt,
    last_price_sync: source.last_price_sync,
    parts: source.parts,
  };

  const modelosEFotosJson = {
    exported_at: exportedAt,
    models: source.models,
  };

  const faqsJson = {
    exported_at: exportedAt,
    faqs: source.faqs,
  };

  const categoriasEAbasJson = {
    exported_at: exportedAt,
    segments: source.segments,
    revision_tabs: source.revision_tabs,
  };

  const seoEIdentidadeJson = {
    exported_at: exportedAt,
    seo: source.seo,
  };

  // Export integration config without raw secret tokens (preserving masked representation)
  const integracoesSeguras = {
    exported_at: exportedAt,
    google_maps: {
      active: source.integrations.google_maps.active,
      custom_api_key_configured: Boolean(source.integrations.google_maps.custom_api_key),
      custom_api_key: source.integrations.google_maps.custom_api_key,
    },
    microwork: {
      auto_sync_enabled: source.integrations.microwork.auto_sync_enabled,
      update_mode: source.integrations.microwork.update_mode,
      endpoint_url: source.integrations.microwork.endpoint_url,
      schema: source.integrations.microwork.schema,
      company_id: source.integrations.microwork.company_id,
      has_token: source.integrations.microwork.has_token,
      token_masked: source.integrations.microwork.token_masked,
      frequency: source.integrations.microwork.frequency,
      last_sync_at: source.integrations.microwork.last_sync_at,
      last_sync_result: source.integrations.microwork.last_sync_result,
    },
    custom_integrations: source.integrations.custom_integrations.map((c) => ({
      ...c,
      value: /secret|token|webhook/i.test(c.name) ? '•••• (protegido)' : c.value,
    })),
    tracking_pixels: source.integrations.tracking_pixels,
    cloud_sync: source.integrations.cloud_sync,
  };

  const visualBuilderData =
    source.visual_builder ||
    loadLocalVisualConfig() ||
    createDefaultVisualConfig(source.models.map((m) => m.id));
  const siteConteudoELayoutJson = {
    exported_at: exportedAt,
    visual_builder: visualBuilderData,
  };

  const resumoGeralJson = {
    backup_version: '1.0',
    exported_at: exportedAt,
    brand: source.seo.company_name || 'Rodaleve Honda',
    counts: {
      models: source.models.length,
      parts: source.parts.length,
      revision_parts: source.revision_parts.length,
      revision_tmo: source.revision_tmo?.length || 0,
      faqs: source.faqs.length,
      segments: source.segments.length,
      revision_tabs: source.revision_tabs.length,
    },
    segments: source.segments,
    revision_tabs: source.revision_tabs,
    parts: source.parts,
    models: source.models,
    revision_parts: source.revision_parts,
    revision_tmo: source.revision_tmo || [],
    faqs: source.faqs,
    seo: source.seo,
    integrations: integracoesSeguras,
    calculator_settings: source.calculator_settings ?? undefined,
    visual_builder: visualBuilderData,
    seguradoras: source.seguradoras ?? undefined,
  };

  const configGestorJson = {
    backup_version: '1.0',
    exported_at: exportedAt,
    gestor_branding: {
      gestor_logo_url: source.seo.gestor_logo_url || '/rodaleve-gestor-logo.svg',
      gestor_title: source.seo.gestor_title || 'Gestor Rodaleve',
      gestor_subtitle: source.seo.gestor_subtitle || 'Tabela de manutenção e revisões',
    },
    seo: source.seo,
    integrations: integracoesSeguras,
    calculator_settings: source.calculator_settings ?? undefined,
    segments: source.segments,
    revision_tabs: source.revision_tabs,
    parts: source.parts,
    models: source.models,
    revision_parts: source.revision_parts,
    revision_tmo: source.revision_tmo || [],
    faqs: source.faqs,
    visual_builder: visualBuilderData,
    seguradoras: source.seguradoras ?? undefined,
    ...(source.extra_config && typeof source.extra_config === 'object'
      ? { extra_fields: stripUnsafeKeys(source.extra_config) }
      : {}),
    embedded_uploads:
      source.embedded_uploads && Object.keys(source.embedded_uploads).length > 0
        ? source.embedded_uploads
        : undefined,
  };

  const siteConfigJson = {
    backup_version: '1.0',
    exported_at: exportedAt,
    brand: source.seo.company_name || 'Rodaleve Honda',
    seo: source.seo,
    units: source.seo.units,
    tracking_pixels: integracoesSeguras.tracking_pixels,
    visual_builder: visualBuilderData,
    faqs: source.faqs,
    segments: source.segments,
    revision_tabs: source.revision_tabs,
    models: source.models,
  };

  const seguradorasJson = source.seguradoras
    ? {
        exported_at: exportedAt,
        insurers: source.seguradoras.insurers,
        orders: source.seguradoras.orders,
      }
    : undefined;

  return {
    'config-gestor.json': JSON.stringify(configGestorJson, null, 2),
    'site-config.json': JSON.stringify(siteConfigJson, null, 2),
    'revisoes.json': JSON.stringify(revisoesJson, null, 2),
    'precos-e-pecas.json': JSON.stringify(precosEPecasJson, null, 2),
    'modelos-e-fotos.json': JSON.stringify(modelosEFotosJson, null, 2),
    'perguntas-frequentes.json': JSON.stringify(faqsJson, null, 2),
    'categorias-e-abas.json': JSON.stringify(categoriasEAbasJson, null, 2),
    'seo-e-identidade.json': JSON.stringify(seoEIdentidadeJson, null, 2),
    'integracoes-e-apis.json': JSON.stringify(integracoesSeguras, null, 2),
    'site-conteudo-e-layout.json': JSON.stringify(siteConteudoELayoutJson, null, 2),
    ...(seguradorasJson ? { 'seguradoras.json': JSON.stringify(seguradorasJson, null, 2) } : {}),
    'resumo-geral.json': JSON.stringify(resumoGeralJson, null, 2),
  };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportGestorConfigJson(source: GestorExportSource): string {
  const files = buildGestorBackupFiles(source);
  const jsonContent = files['config-gestor.json'];
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const filename = 'configuracoes-gestor.json';
  triggerBlobDownload(blob, filename);
  return filename;
}

export function exportHtmlEditorBackupJson(visualBuilder: VisualBuilderConfig): string {
  const dateSlug = new Date().toISOString().slice(0, 10);
  const htmlOverrides = visualBuilder.htmlOverrides || {};
  const payload = {
    backup_version: '1.0',
    backup_type: 'html_editor',
    exported_at: new Date().toISOString(),
    html_overrides_count: Object.keys(htmlOverrides).length,
    html_overrides: htmlOverrides,
    visual_builder: visualBuilder,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const filename = `rodaleve-editor-html-backup-${dateSlug}.json`;
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function exportGestorBackupZip(source: GestorExportSource): Promise<string> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const dateSlug = new Date().toISOString().slice(0, 10);
  const files = buildGestorBackupFiles(source);

  for (const [name, content] of Object.entries(files)) {
    zip.file(name, content);
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const filename = `rodaleve-gestor-backup-${dateSlug}.zip`;
  triggerBlobDownload(blob, filename);

  return filename;
}

export async function exportFullSiteZip(source: GestorExportSource): Promise<string> {
  const backupFiles = buildGestorBackupFiles(source);
  const res = await adminFetch('/api/admin/export-site-zip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ backup_files: backupFiles }),
  });

  if (!res.ok) {
    let message = 'Erro ao gerar arquivo ZIP completo do site.';
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson?.error) message = errJson.error;
    } catch {
      // Ignora corpo não JSON
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const dateSlug = new Date().toISOString().slice(0, 10);
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] || `rodaleve-site-completo-${dateSlug}.zip`;

  triggerBlobDownload(blob, filename);
  return filename;
}

export interface ParsedBackupSummary {
  fileName: string;
  format: 'json' | 'zip';
  backupVersion: string;
  exportedAt: string | null;
  sections: string[];
  counts: {
    models: number;
    parts: number;
    revision_parts: number;
    faqs: number;
    segments: number;
    revision_tabs: number;
    units: number;
  };
}

export interface ParsedBackupResult {
  payload: BackupRestorePayload;
  summary: ParsedBackupSummary;
}

const STANDARD_TOP_LEVEL_KEYS = new Set([
  'backup_version',
  'backup_type',
  'exported_at',
  'counts',
  'models',
  'segments',
  'revision_tabs',
  'parts',
  'revision_parts',
  'revision_tmo',
  'faqs',
  'seo',
  'gestor_branding',
  'integrations',
  'calculator_settings',
  'visual_builder',
  'seguradoras',
  'embedded_uploads',
  'extra_fields',
  'raw_config',
]);

const VISUAL_APPEARANCE_KEYS = [
  'layout',
  'appearance',
  'aparencia',
  'theme',
  'tema',
  'colors',
  'cores',
  'typography',
  'tipografia',
  'banners',
  'banner',
  'header',
  'cabecalho',
  'footer',
  'rodape',
] as const;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isSafeMediaString(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^\s*(javascript|vbscript):/i.test(trimmed)) return false;
  return true;
}

function extractUrlFromValue(value: unknown): string | null {
  if (isSafeMediaString(value)) return value.trim();
  if (isPlainRecord(value)) {
    for (const k of ['url', 'src', 'image_url', 'imageUrl', 'logo_url', 'logoUrl', 'desktop', 'main', 'hero']) {
      if (isSafeMediaString(value[k])) return String(value[k]).trim();
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const candidate = extractUrlFromValue(item);
      if (candidate) return candidate;
    }
  }
  return null;
}

/**
 * Monta o documento completo para salvar em Supabase `rodaleve_config`,
 * preservando TODAS as chaves originais do JSON importado sem descartar campos extras.
 */
export function buildRodaleveConfigDocument(
  payload: BackupRestorePayload
): Record<string, unknown> {
  const sanitizedRaw = isPlainRecord(payload.raw_config)
    ? (stripUnsafeKeys(payload.raw_config) as Record<string, unknown>)
    : {};
  const sanitizedExtras = isPlainRecord(payload.extra_fields)
    ? (stripUnsafeKeys(payload.extra_fields) as Record<string, unknown>)
    : {};

  const doc: Record<string, unknown> = {
    ...sanitizedRaw,
    ...sanitizedExtras,
  };

  // Preserva também quaisquer outras chaves diretas presentes no payload
  for (const [k, v] of Object.entries(payload)) {
    if (k === 'raw_config' || k === 'extra_fields' || v === undefined) continue;
    doc[k] = stripUnsafeKeys(v);
  }

  // Garante que as estruturas normalizadas mais recentes prevaleçam sem apagar extras
  if (payload.segments) doc.segments = stripUnsafeKeys(payload.segments);
  if (payload.revision_tabs) doc.revision_tabs = stripUnsafeKeys(payload.revision_tabs);
  if (payload.parts) doc.parts = stripUnsafeKeys(payload.parts);
  if (payload.models) doc.models = stripUnsafeKeys(payload.models);
  if (payload.revision_parts) doc.revision_parts = stripUnsafeKeys(payload.revision_parts);
  if (payload.revision_tmo) doc.revision_tmo = stripUnsafeKeys(payload.revision_tmo);
  if (payload.faqs) doc.faqs = stripUnsafeKeys(payload.faqs);
  if (payload.seo) doc.seo = stripUnsafeKeys(payload.seo);
  if (payload.gestor_branding) doc.gestor_branding = stripUnsafeKeys(payload.gestor_branding);
  if (payload.integrations) doc.integrations = stripUnsafeKeys(payload.integrations);
  if (payload.calculator_settings) {
    doc.calculator_settings = stripUnsafeKeys(payload.calculator_settings);
  }
  if (payload.visual_builder) doc.visual_builder = stripUnsafeKeys(payload.visual_builder);
  if (payload.seguradoras) doc.seguradoras = stripUnsafeKeys(payload.seguradoras);
  if (Object.keys(sanitizedExtras).length > 0) {
    doc.extra_fields = sanitizedExtras;
  }

  return stripUnsafeKeys(doc);
}

export function validateAndSummarizePayload(
  rawInput: Record<string, unknown>,
  fileName: string,
  format: 'json' | 'zip'
): ParsedBackupResult {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    throw new Error('Estrutura de backup inválida: o arquivo não contém um objeto JSON válido.');
  }

  const sanitizedTop = stripUnsafeKeys(rawInput) as Record<string, unknown>;

  // Suporta arquivos embrulhados em { config: {...} }, { data: {...} }, { payload: {...} } ou { rodaleve_config: {...} }
  // mantendo todas as chaves externas preservadas em raw_config / extra_fields.
  let working: Record<string, unknown> = sanitizedTop;
  const hasDirectRecognizedKey = Object.keys(sanitizedTop).some(
    (k) =>
      STANDARD_TOP_LEVEL_KEYS.has(k) ||
      (VISUAL_APPEARANCE_KEYS as readonly string[]).includes(k) ||
      ['categories', 'categorias', 'modelos', 'motos', 'pecas', 'prices', 'precos', 'logo', 'domain', 'dominio', 'units', 'unidades', 'site_config'].includes(k)
  );
  if (!hasDirectRecognizedKey) {
    for (const wrapperKey of ['rodaleve_config', 'site_config', 'config', 'data', 'payload']) {
      const inner = sanitizedTop[wrapperKey];
      if (isPlainRecord(inner) && Object.keys(inner).length > 0) {
        working = { ...sanitizedTop, ...inner };
        break;
      }
    }
  } else if (isPlainRecord(sanitizedTop.site_config)) {
    working = { ...sanitizedTop.site_config, ...sanitizedTop };
  }

  const pickArray = <T,>(...keys: string[]): T[] | undefined => {
    for (const k of keys) {
      if (Array.isArray(working[k])) return working[k] as T[];
    }
    return undefined;
  };

  // --- Visual Builder + Layout + Aparência + Cores + Tipografia + Banners + Header + Footer ---
  let mergedVisualBuilder: Partial<VisualBuilderConfig> | undefined = isPlainRecord(
    working.visual_builder
  )
    ? ({ ...working.visual_builder } as Partial<VisualBuilderConfig>)
    : undefined;

  const ensureVisualBuilder = (): Partial<VisualBuilderConfig> => {
    if (!mergedVisualBuilder) mergedVisualBuilder = {};
    return mergedVisualBuilder;
  };

  if (isPlainRecord(working.html_overrides)) {
    const vb = ensureVisualBuilder();
    vb.htmlOverrides = {
      ...(isPlainRecord(vb.htmlOverrides) ? (vb.htmlOverrides as Record<string, string>) : {}),
      ...(working.html_overrides as Record<string, string>),
    };
  }
  if (isPlainRecord(working.htmlOverrides)) {
    const vb = ensureVisualBuilder();
    vb.htmlOverrides = {
      ...(isPlainRecord(vb.htmlOverrides) ? (vb.htmlOverrides as Record<string, string>) : {}),
      ...(working.htmlOverrides as Record<string, string>),
    };
  }
  if (isPlainRecord(working.imageOverrides)) {
    const vb = ensureVisualBuilder();
    vb.imageOverrides = {
      ...(isPlainRecord(vb.imageOverrides) ? (vb.imageOverrides as Record<string, string>) : {}),
      ...(working.imageOverrides as Record<string, string>),
    };
  }
  if (isPlainRecord(working.siteContent)) {
    const vb = ensureVisualBuilder();
    vb.siteContent = {
      ...(isPlainRecord(vb.siteContent)
        ? (vb.siteContent as VisualBuilderConfig['siteContent'])
        : {}),
      ...(working.siteContent as VisualBuilderConfig['siteContent']),
    };
  }
  if (Array.isArray(working.sections)) {
    const vb = ensureVisualBuilder();
    if (!Array.isArray(vb.sections)) {
      vb.sections = working.sections as VisualBuilderConfig['sections'];
    }
  }
  if (Array.isArray(working.modelOrder)) {
    const vb = ensureVisualBuilder();
    if (!Array.isArray(vb.modelOrder)) {
      vb.modelOrder = working.modelOrder as number[];
    }
  }
  if (Array.isArray(working.hiddenModelIds)) {
    const vb = ensureVisualBuilder();
    if (!Array.isArray(vb.hiddenModelIds)) {
      vb.hiddenModelIds = working.hiddenModelIds as number[];
    }
  }
  if (isPlainRecord(working.heroImagePosition)) {
    const vb = ensureVisualBuilder();
    if (!vb.heroImagePosition) {
      vb.heroImagePosition = working.heroImagePosition as unknown as VisualBuilderConfig['heroImagePosition'];
    }
  }

  let hasAppearanceKeys = false;
  for (const key of VISUAL_APPEARANCE_KEYS) {
    if (working[key] !== undefined && working[key] !== null) {
      hasAppearanceKeys = true;
      const vb = ensureVisualBuilder() as Record<string, unknown>;
      if (vb[key] === undefined) {
        vb[key] = working[key];
      }
      // Normaliza aliases PT -> EN também dentro de visual_builder sem apagar a chave original
      if (key === 'aparencia' && vb.appearance === undefined && isPlainRecord(working[key])) {
        vb.appearance = working[key];
      }
      if (key === 'tema' && vb.theme === undefined) {
        vb.theme = working[key] as VisualBuilderConfig['theme'];
      }
      if (key === 'cores' && vb.colors === undefined && isPlainRecord(working[key])) {
        vb.colors = working[key];
      }
      if (key === 'tipografia' && vb.typography === undefined && isPlainRecord(working[key])) {
        vb.typography = working[key];
      }
      if (key === 'banner' && vb.banners === undefined) {
        vb.banners = working[key];
      }
      if (key === 'cabecalho' && vb.header === undefined && isPlainRecord(working[key])) {
        vb.header = working[key];
      }
      if (key === 'rodape' && vb.footer === undefined && isPlainRecord(working[key])) {
        vb.footer = working[key];
      }
    }
  }

  // Mapeia banner principal para imageOverrides.hero_banner caso não exista
  const bannerSource = working.banners ?? working.banner ?? mergedVisualBuilder?.banners;
  const heroBannerUrl = extractUrlFromValue(bannerSource);
  if (heroBannerUrl) {
    const vb = ensureVisualBuilder();
    vb.imageOverrides = {
      ...(isPlainRecord(vb.imageOverrides) ? (vb.imageOverrides as Record<string, string>) : {}),
    };
    if (!vb.imageOverrides.hero_banner) {
      vb.imageOverrides.hero_banner = heroBannerUrl;
    }
  }

  // --- SEO, Logo, Domínio, Unidades e Branding ---
  const rawSeoObj = isPlainRecord(working.seo) ? ({ ...working.seo } as Record<string, unknown>) : null;
  let mergedSeo: Record<string, unknown> | undefined = rawSeoObj ? { ...rawSeoObj } : undefined;
  const ensureSeo = (): Record<string, unknown> => {
    if (!mergedSeo) mergedSeo = {};
    return mergedSeo;
  };

  const logoSource =
    working.logo ??
    working.logo_url ??
    working.site_logo ??
    (isPlainRecord(working.header) ? working.header.logo ?? working.header.logo_url : undefined);
  const resolvedLogoUrl = extractUrlFromValue(logoSource);
  if (resolvedLogoUrl) {
    const seoTarget = ensureSeo();
    if (!seoTarget.logo_url) seoTarget.logo_url = resolvedLogoUrl;
    const vb = ensureVisualBuilder();
    vb.imageOverrides = {
      ...(isPlainRecord(vb.imageOverrides) ? (vb.imageOverrides as Record<string, string>) : {}),
    };
    if (!vb.imageOverrides.site_logo) {
      vb.imageOverrides.site_logo = resolvedLogoUrl;
    }
    if (vb.logo === undefined && logoSource !== undefined) {
      vb.logo = logoSource;
    }
  }
  if (isSafeMediaString(working.gestor_logo_url)) {
    const seoTarget = ensureSeo();
    if (!seoTarget.gestor_logo_url) seoTarget.gestor_logo_url = working.gestor_logo_url.trim();
  }
  const faviconUrl = extractUrlFromValue(working.favicon ?? working.favicon_url);
  if (faviconUrl) {
    const seoTarget = ensureSeo();
    if (!seoTarget.favicon_url) seoTarget.favicon_url = faviconUrl;
  }
  if (typeof working.brand === 'string' && working.brand.trim()) {
    const seoTarget = ensureSeo();
    if (!seoTarget.company_name) seoTarget.company_name = working.brand.trim();
  }
  if (typeof working.company_name === 'string' && working.company_name.trim()) {
    const seoTarget = ensureSeo();
    if (!seoTarget.company_name) seoTarget.company_name = working.company_name.trim();
  }
  if (typeof working.meta_title === 'string' && working.meta_title.trim()) {
    const seoTarget = ensureSeo();
    if (!seoTarget.meta_title) seoTarget.meta_title = working.meta_title.trim();
  }
  if (typeof working.meta_description === 'string' && working.meta_description.trim()) {
    const seoTarget = ensureSeo();
    if (!seoTarget.meta_description) seoTarget.meta_description = working.meta_description.trim();
  }
  if (typeof working.canonical_url === 'string' && working.canonical_url.trim()) {
    const seoTarget = ensureSeo();
    if (!seoTarget.canonical_url) seoTarget.canonical_url = working.canonical_url.trim();
  }

  // Domínio (domain / dominio / custom_domain / domain_config)
  const rawDomain = working.domain_config ?? working.domain ?? working.dominio ?? working.custom_domain;
  if (rawDomain !== undefined && rawDomain !== null) {
    const seoTarget = ensureSeo();
    if (typeof rawDomain === 'string' && rawDomain.trim()) {
      const existingDom = isPlainRecord(seoTarget.domain_config) ? seoTarget.domain_config : {};
      seoTarget.domain_config = {
        domain_type: 'subdomain',
        ...existingDom,
        custom_domain: String(existingDom.custom_domain || rawDomain.trim()),
        enabled: existingDom.enabled !== false,
      };
    } else if (isPlainRecord(rawDomain)) {
      const existingDom = isPlainRecord(seoTarget.domain_config) ? seoTarget.domain_config : {};
      seoTarget.domain_config = {
        ...rawDomain,
        ...existingDom,
        custom_domain: String(
          existingDom.custom_domain ||
            rawDomain.custom_domain ||
            rawDomain.domain ||
            rawDomain.host ||
            ''
        ),
        enabled:
          existingDom.enabled !== undefined
            ? Boolean(existingDom.enabled)
            : rawDomain.enabled !== false,
      };
    }
  }

  // Unidades (units / unidades)
  const rawUnits = pickArray<Record<string, unknown>>('units', 'unidades');
  if (rawUnits && rawUnits.length > 0) {
    const seoTarget = ensureSeo();
    if (!Array.isArray(seoTarget.units) || seoTarget.units.length === 0) {
      seoTarget.units = rawUnits;
    }
  }

  // --- Integrações (incluindo tracking_pixels / cloud_sync no topo) ---
  let mergedIntegrations: Partial<IntegrationsData> | undefined = isPlainRecord(working.integrations)
    ? ({ ...working.integrations } as Partial<IntegrationsData>)
    : undefined;
  if (isPlainRecord(working.tracking_pixels)) {
    mergedIntegrations = {
      ...(mergedIntegrations || {}),
      tracking_pixels:
        mergedIntegrations?.tracking_pixels ||
        (working.tracking_pixels as unknown as IntegrationsData['tracking_pixels']),
    };
  }
  if (isPlainRecord(working.cloud_sync)) {
    mergedIntegrations = {
      ...(mergedIntegrations || {}),
      cloud_sync:
        mergedIntegrations?.cloud_sync ||
        (working.cloud_sync as unknown as IntegrationsData['cloud_sync']),
    };
  }

  // --- Coleta de TODOS os campos extras sem descartar nenhuma chave do arquivo anterior ---
  const extraFields: Record<string, unknown> = {};
  if (isPlainRecord(working.extra_fields)) {
    Object.assign(extraFields, working.extra_fields);
  }
  for (const [k, v] of Object.entries(sanitizedTop)) {
    if (!STANDARD_TOP_LEVEL_KEYS.has(k) && v !== undefined) {
      extraFields[k] = v;
    }
  }
  for (const [k, v] of Object.entries(working)) {
    if (!STANDARD_TOP_LEVEL_KEYS.has(k) && v !== undefined && !(k in extraFields)) {
      extraFields[k] = v;
    }
  }

  const extraFieldKeys = Object.keys(extraFields);

  const payload: BackupRestorePayload = {
    ...extraFields,
    segments: pickArray<Segment>('segments', 'categories', 'categorias'),
    revision_tabs: pickArray<RevisionTab>('revision_tabs', 'revisoes_abas', 'tabs'),
    parts: pickArray<Part>('parts', 'pecas', 'prices', 'precos'),
    models: pickArray<MotoModel>('models', 'modelos', 'motos'),
    revision_parts: pickArray<RevisionPart>('revision_parts', 'itens_revisao'),
    revision_tmo: pickArray<RevisionTmo>('revision_tmo', 'tmo'),
    faqs: pickArray<FaqItem>('faqs', 'perguntas_frequentes'),
    seo: mergedSeo ? (mergedSeo as unknown as SeoSettings) : undefined,
    gestor_branding: isPlainRecord(working.gestor_branding)
      ? (working.gestor_branding as BackupRestorePayload['gestor_branding'])
      : undefined,
    integrations: mergedIntegrations,
    calculator_settings: isPlainRecord(working.calculator_settings)
      ? (working.calculator_settings as Partial<CalculatorSettings>)
      : undefined,
    visual_builder: mergedVisualBuilder,
    seguradoras: isPlainRecord(working.seguradoras)
      ? (working.seguradoras as Partial<SeguradorasBackupData>)
      : undefined,
    embedded_uploads: isPlainRecord(working.embedded_uploads)
      ? (working.embedded_uploads as Record<string, string>)
      : undefined,
    extra_fields: extraFieldKeys.length > 0 ? extraFields : undefined,
    raw_config: sanitizedTop,
  };

  const sections: string[] = [];
  if (payload.models?.length) sections.push(`Modelos e Fotos (${payload.models.length})`);
  if (payload.parts?.length) sections.push(`Peças e Preços (${payload.parts.length})`);
  if (payload.revision_parts?.length) {
    sections.push(`Itens de Revisão (${payload.revision_parts.length})`);
  }
  if (payload.revision_tmo?.length) {
    sections.push(`TMO por Revisão (${payload.revision_tmo.length})`);
  }
  if (payload.segments?.length) sections.push(`Categorias / Segmentos (${payload.segments.length})`);
  if (payload.revision_tabs?.length) {
    sections.push(`Abas de Revisão (${payload.revision_tabs.length})`);
  }
  if (payload.faqs?.length) sections.push(`Perguntas Frequentes (${payload.faqs.length})`);
  if (payload.seo) sections.push('SEO, Logo, Domínio & Unidades');
  if (payload.integrations) sections.push('Integrações, APIs & Pixels');
  if (payload.calculator_settings) sections.push('Calculadora de Revisões');
  if (payload.visual_builder || hasAppearanceKeys) {
    sections.push('Layout, Aparência, Cores, Tipografia, Banners, Cabeçalho & Rodapé');
  }
  if (payload.seguradoras?.orders?.length || payload.seguradoras?.insurers?.length) {
    sections.push(`Seguradoras (${payload.seguradoras.orders?.length || 0} OS)`);
  }
  const embeddedCount = payload.embedded_uploads
    ? Object.keys(payload.embedded_uploads).length
    : 0;
  if (embeddedCount > 0) sections.push(`Imagens Anexas (${embeddedCount})`);
  if (extraFieldKeys.length > 0) {
    sections.push(`Campos Extras Preservados (${extraFieldKeys.length})`);
  }

  if (sections.length === 0) {
    throw new Error(
      'Arquivo reconhecido, mas nenhuma seção válida do Gestor Rodaleve (modelos, peças, layout, aparência, SEO, domínio ou campos extras) foi encontrada.'
    );
  }

  const seoUnits = payload.seo && Array.isArray(payload.seo.units) ? payload.seo.units.length : 0;

  return {
    payload,
    summary: {
      fileName,
      format,
      backupVersion: String(working.backup_version || sanitizedTop.backup_version || '1.0'),
      exportedAt:
        typeof working.exported_at === 'string'
          ? working.exported_at
          : typeof sanitizedTop.exported_at === 'string'
            ? sanitizedTop.exported_at
            : null,
      sections,
      counts: {
        models: payload.models?.length || 0,
        parts: payload.parts?.length || 0,
        revision_parts: payload.revision_parts?.length || 0,
        faqs: payload.faqs?.length || 0,
        segments: payload.segments?.length || 0,
        revision_tabs: payload.revision_tabs?.length || 0,
        units: seoUnits,
      },
    },
  };
}

export async function parseAndValidateBackupFile(file: File): Promise<ParsedBackupResult> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.json')) {
    let parsed: BackupRestorePayload & { backup_version?: string; exported_at?: string };
    try {
      const text = await file.text();
      parsed = JSON.parse(text) as BackupRestorePayload & {
        backup_version?: string;
        exported_at?: string;
      };
    } catch {
      throw new Error('O arquivo JSON está corrompido ou com sintaxe inválida.');
    }
    return validateAndSummarizePayload(parsed, file.name, 'json');
  }

  if (lower.endsWith('.zip')) {
    let zip: JSZipType;
    try {
      const { default: JSZip } = await import('jszip');
      zip = await JSZip.loadAsync(file);
    } catch {
      throw new Error('Não foi possível abrir o arquivo .zip. Verifique se o pacote não está corrompido.');
    }

    const readJson = async <T,>(name: string): Promise<T | null> => {
      const entry = zip.file(name) || zip.file(`backup-gestor/${name}`);
      if (!entry) return null;
      try {
        const content = await entry.async('string');
        return JSON.parse(content) as T;
      } catch {
        throw new Error(`O arquivo interno "${name}" dentro do ZIP está inválido ou corrompido.`);
      }
    };

    const extractZipUploads = async (): Promise<Record<string, string>> => {
      const uploadsMap: Record<string, string> = {};
      const extMime: Record<string, string> = {
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        webp: 'image/webp',
        svg: 'image/svg+xml',
        ico: 'image/x-icon',
        gif: 'image/gif',
      };
      const entries = Object.values(zip.files).filter(
        (f) => !f.dir && /^(?:data\/)?uploads\/[^/]+$/i.test(f.name)
      );
      for (const entry of entries) {
        const filename = entry.name.split('/').pop() || '';
        const ext = filename.split('.').pop()?.toLowerCase() || '';
        const mime = extMime[ext];
        if (!filename || !mime) continue;
        try {
          const b64 = await entry.async('base64');
          uploadsMap[filename] = `data:${mime};base64,${b64}`;
        } catch {
          // Ignora arquivo corrompido individualmente
        }
      }
      return uploadsMap;
    };

    const zipEmbeddedUploads = await extractZipUploads();

    const configGestor = await readJson<
      BackupRestorePayload & { backup_version?: string; exported_at?: string }
    >('config-gestor.json');
    if (
      configGestor &&
      (configGestor.models || configGestor.parts || configGestor.seo || configGestor.faqs)
    ) {
      return validateAndSummarizePayload(
        {
          ...configGestor,
          embedded_uploads: {
            ...zipEmbeddedUploads,
            ...(configGestor.embedded_uploads || {}),
          },
        },
        file.name,
        'zip'
      );
    }

    const resumo = await readJson<
      BackupRestorePayload & { backup_version?: string; exported_at?: string }
    >('resumo-geral.json');
    if (resumo && (resumo.models || resumo.parts || resumo.seo || resumo.faqs)) {
      return validateAndSummarizePayload(
        {
          ...resumo,
          embedded_uploads: {
            ...zipEmbeddedUploads,
            ...(resumo.embedded_uploads || {}),
          },
        },
        file.name,
        'zip'
      );
    }

    const rev = await readJson<{ revision_parts?: RevisionPart[]; revision_tmo?: RevisionTmo[] }>('revisoes.json');
    const pecas = await readJson<{ parts?: Part[] }>('precos-e-pecas.json');
    const mods = await readJson<{ models?: MotoModel[] }>('modelos-e-fotos.json');
    const faqs = await readJson<{ faqs?: FaqItem[] }>('perguntas-frequentes.json');
    const cats = await readJson<{ segments?: Segment[]; revision_tabs?: RevisionTab[] }>(
      'categorias-e-abas.json'
    );
    const seo = await readJson<{ seo?: SeoSettings; exported_at?: string }>('seo-e-identidade.json');
    const ints = await readJson<Partial<IntegrationsData>>('integracoes-e-apis.json');
    const layout = await readJson<{ visual_builder?: VisualBuilderConfig | null }>(
      'site-conteudo-e-layout.json'
    );
    const seguradorasFile = await readJson<Partial<SeguradorasBackupData>>('seguradoras.json');

    return validateAndSummarizePayload(
      {
        exported_at: seo?.exported_at,
        segments: cats?.segments,
        revision_tabs: cats?.revision_tabs,
        parts: pecas?.parts,
        models: mods?.models,
        revision_parts: rev?.revision_parts,
        revision_tmo: rev?.revision_tmo,
        faqs: faqs?.faqs,
        seo: seo?.seo,
        integrations: ints || undefined,
        visual_builder: layout?.visual_builder,
        seguradoras: seguradorasFile || undefined,
        embedded_uploads:
          Object.keys(zipEmbeddedUploads).length > 0 ? zipEmbeddedUploads : undefined,
      },
      file.name,
      'zip'
    );
  }

  throw new Error('Formato não suportado. Selecione um arquivo .zip ou .json de backup do Gestor.');
}

export async function parseBackupFile(file: File): Promise<BackupRestorePayload> {
  const { payload } = await parseAndValidateBackupFile(file);
  return payload;
}
