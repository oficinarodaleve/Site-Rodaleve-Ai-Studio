import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { and, asc, desc, eq, gte, max, sql } from 'drizzle-orm';
import compression from 'compression';
import express, { type Response } from 'express';
import JSZip from 'jszip';
import multer from 'multer';
import { db } from './src/db/index.ts';
import {
  DEFAULT_TRACKING_PIXELS_CONFIG,
  deleteSettingKey,
  ensureDatabaseSeeded,
  getAdminTrackingPixelsConfig,
  getCalculatorSettings,
  getCloudSyncConfig,
  getIntegrationRow,
  getLastPriceSync,
  getPublicTrackingConfig,
  getSeoSettings,
  getSettingValue,
  getVisualBuilderConfig,
  listAllModelsOrdered,
  listFaqsOrdered,
  listPartsOrdered,
  listRevisionPartsOrdered,
  listRevisionTabsOrdered,
  listRevisionTmoOrdered,
  listSegmentsOrdered,
  listVisibleModelsOrdered,
  maskSecret,
  saveCloudSyncConfig,
  upsertSettingValue,
} from './src/db/repository.ts';
import { isValidModel3dInput, normalizeModel3dInput } from './src/utils/model3d.ts';
import {
  isValidModel360Input,
  parseModel360Images,
  serializeModel360Images,
} from './src/utils/model360.ts';
import {
  deduplicateRevisionItems,
  defaultFreeFirstTwoLaborForModel,
} from './src/utils/pricing.ts';
import { createModelImageHandler } from './src/server/modelImageAllowlist.ts';
import { resolveOffRoadModelLocalImage } from './src/utils/mediaUrl.ts';
import {
  aggregateAnalyticsDashboard,
  isRestrictedTelemetryPath,
  sanitizeIncomingAnalyticsPayload,
  type AnalyticsEventType,
  type AnalyticsPeriod,
} from './src/utils/clickAnalytics.ts';
import { resolveExternalTelemetryStatus } from './src/utils/metaPixel.ts';
import { normalizeCalculatorSettings } from './src/utils/revisionCalculator.ts';
import {
  applyOfficialDomainToSeo,
  buildJsonLdGraph,
  buildSyncedRobotsTxt,
  buildSyncedSitemapXml,
  ensureInternalRobotsDisallows,
  LEGACY_CANONICAL_HOST,
  normalizeDomainConfig,
  resolveCanonicalBaseUrl,
} from './src/utils/seoSchema.ts';
import { normalizeLegacyHoursInFaqAnswer } from './src/utils/mediaUrl.ts';
import { verifyDomainConnection } from './src/server/domainCheck.ts';
import {
  buildPlacesCorsHeaders,
  handlePlacesAutocompleteRequest,
  handlePlacesDetailsRequest,
  resolveAllowedCorsOrigin,
} from './src/server/placesProxy.ts';
import {
  analyticsEvents,
  faqs,
  integrations,
  models,
  partPrices,
  parts,
  revisionParts,
  revisionTabs,
  revisionTmo,
  segments,
  siteSettings,
  uploadedFiles,
} from './src/db/schema.ts';
import {
  type AuthRequest,
  requireAdminOnly,
  requireAuth,
  requireNotMecanicoWrite,
  requirePanelOrStaffAuth,
  tryResolveAuthenticatedStaff,
} from './src/middleware/auth.ts';
import {
  DEFAULT_MICROWORK_BASE_URL,
  DEFAULT_MICROWORK_COMPANY_ID,
  DEFAULT_MICROWORK_SCHEMA,
  executeMicroWorkTerceiroQuery,
  executeQueuedMicroWorkRequest,
  fetchMicroWorkBoxOsGrid,
  fetchMicroWorkConsultores,
  fetchMicroWorkOsDetailById,
  getCachedBoxSnapshot,
  getEffectiveMicroWorkToken,
  normalizeBearerToken,
  normalizeMicroWorkBaseUrl,
  normalizeMicroWorkCompanyId,
  normalizeMicroWorkSchema,
  resetBoxSyncLockOnStartup,
  startWeeklySyncScheduler,
  syncMicroWorkPrices,
  testMicroWorkConnection,
} from './src/server/microwork.ts';
import { fetchMicroWorkRelatorio } from './src/server/relatorio.ts';
import {
  isUnitAllowedForUser,
  parseRequestedUnitId,
  resolveEffectiveUnit,
} from './src/utils/units.ts';
import {
  extractGestorApiKeyFromHeaders,
  ingestMwSnapshot,
  queryMicroWorkViaAgent,
  verifyGestorAgentApiKey,
} from './src/server/mwAgent.ts';
import type { MicroWorkProfileContext } from './src/utils/microworkProfiles.ts';
import {
  claimInitialPanelPassword,
  clearAdminFailedAttempts,
  clearAdminPanelPassword,
  clearAdminSessionCookie,
  clearFailedAttempts,
  clearPanelSessionCookie,
  ensurePanelSessionVersionLoaded,
  extractAdminCookieFromRequest,
  extractBearerFromRequest,
  extractPanelTokenFromRequest,
  isAdminRateLimited,
  isPanelLockEnabled,
  isPanelPasswordConfigured,
  isRateLimited,
  isSameOriginOrCustomHeader,
  issueAdminPasswordToken,
  issueConsultantToken,
  issuePanelToken,
  recordAdminFailedAttempt,
  recordFailedAttempt,
  requirePanelAuth,
  revokeAllPanelSessions,
  setAdminPanelPassword,
  setAdminSessionCookie,
  setPanelSessionCookie,
  verifyPanelPassword,
  verifyPanelToken,
} from './src/server/panelAuth.ts';
import {
  getAdminPanelModulesConfig,
  getPublicPanelSeoConfig,
  getStoredPanelSecrets,
  saveAdminPanelModulesConfig,
} from './src/server/panelConfig.ts';
import {
  adminSetConsultantActive,
  adminUpdateConsultantPassword,
  changeOwnConsultantPassword,
  deleteInsurer,
  deleteInsurerOrder,
  ensureInsurerCatalogEntry,
  exportSeguradorasBackupData,
  findConsultantByUsername,
  getSeguradorasState,
  listInsurersOrdered,
  mergeInsurerOrdersInDb,
  restoreSeguradorasInsideTx,
  updateOwnConsultantAvatar,
  updateOwnConsultantProfile,
  upsertInsurer,
  upsertInsurerOrder,
  verifyConsultantLogin,
} from './src/server/seguradoras.ts';
import { consultantRowToProfile } from './src/server/seguradorasFormat.ts';
import { normalizeCloudSyncConfig } from './src/utils/bootstrapNormalize.ts';
import {
  deleteSupabaseInsurer,
  deleteSupabaseSeguradorasOrder,
  extractSupabaseOriginFromUrl,
  type SupabaseDirectCredentials,
  upsertSupabaseGestorState,
  upsertSupabaseInsurers,
  upsertSupabaseRodaleveConfig,
  upsertSupabaseSeguradorasOrders,
  validateSafeCloudHttpUrl,
} from './src/utils/cloudSync.ts';
import { stripUnsafeKeys } from './src/utils/visualBuilder.ts';
import { normalizeConsultantUsername } from './src/utils/seguradoras.ts';
import {
  buildConsultantScope,
  type ConsultantScopeState,
  doesRowMatchConsultantScope,
  doesValueMatchConsultantAliases,
  filterRowsByConsultantScope,
  scopeRelatorioPayloadForConsultant,
} from './src/utils/consultantScope.ts';
import {
  appendJsonParamsToUrl,
  clampTimeoutMs,
  interpolateJsonTemplate,
  normalizeHttpMethod,
  parseAndValidateHeadersJson,
  SAMPLE_BOX_CONSULTORES_TEMPLATE_VARS,
  SAMPLE_BOX_GRID_TEMPLATE_VARS,
  SAMPLE_RELATORIO_TEMPLATE_VARS,
  SAMPLE_SEGURADORAS_TEMPLATE_VARS,
  validateJsonBodyTemplate,
  validateSafeExternalPanelUrl,
} from './src/utils/panelModuleConfig.ts';
import {
  INITIAL_SEO_SETTINGS,
  UPCOMING_APRIL_2026_MODEL_TEMPLATES,
  getDefaultTmoByModelName,
} from './src/server/seedData.ts';

resetBoxSyncLockOnStartup();
startWeeklySyncScheduler();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
  'image/gif': '.gif',
};

const EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.gif': 'image/gif',
};

const ALLOWED_UPLOAD_EXTS = new Set(['.png', '.svg', '.webp', '.jpg', '.jpeg', '.ico', '.gif']);
const ALLOWED_AVATAR_EXTS = new Set(['.png', '.webp', '.jpg', '.jpeg', '.gif']);
const ALLOWED_AVATAR_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);
const AVATAR_MAX_BYTES = 4 * 1024 * 1024;

async function persistUploadedFile(
  buffer: Buffer,
  originalName: string,
  incomingMime: string,
  forcedFilename?: string
): Promise<{ filename: string; mimeType: string; url: string }> {
  const rawExt = path.extname(String(forcedFilename || originalName || '')).toLowerCase();
  const cleanMime = String(incomingMime || '').split(';')[0].trim().toLowerCase();
  const mimeExt = MIME_TO_EXT[cleanMime] || '';
  const ext = ALLOWED_UPLOAD_EXTS.has(rawExt)
    ? rawExt
    : ALLOWED_UPLOAD_EXTS.has(mimeExt)
      ? mimeExt
      : '.png';
  const safeName = forcedFilename
    ? path.basename(forcedFilename).replace(/[^a-zA-Z0-9._-]/g, '_')
    : `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const canonicalMime = EXT_TO_MIME[ext] || (cleanMime.startsWith('image/') ? cleanMime : 'image/png');
  const nowIso = new Date().toISOString();

  await db
    .insert(uploadedFiles)
    .values({
      filename: safeName,
      mimeType: canonicalMime,
      dataBase64: buffer.toString('base64'),
      sizeBytes: buffer.length,
      createdAt: nowIso,
    })
    .onConflictDoUpdate({
      target: uploadedFiles.filename,
      set: {
        mimeType: canonicalMime,
        dataBase64: buffer.toString('base64'),
        sizeBytes: buffer.length,
        createdAt: nowIso,
      },
    });

  // Warm local disk cache (best effort; DB is the persistent source of truth)
  try {
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    const targetPath = path.resolve(UPLOADS_DIR, safeName);
    if (targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      fs.writeFileSync(targetPath, buffer);
    }
  } catch {
    // Ignore disk cache write errors
  }

  return { filename: safeName, mimeType: canonicalMime, url: `/uploads/${safeName}` };
}

async function readUploadedFile(
  rawFilename: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeName = path.basename(rawFilename || '');
  if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
    return null;
  }
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
    return null;
  }

  const localPath = path.resolve(UPLOADS_DIR, safeName);
  if (localPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(localPath)) {
    try {
      const buffer = fs.readFileSync(localPath);
      if (buffer.length > 0) {
        return { buffer, mimeType: EXT_TO_MIME[ext] || 'application/octet-stream' };
      }
    } catch {
      // Fallback to Cloud SQL
    }
  }

  try {
    const rows = await db
      .select({
        mimeType: uploadedFiles.mimeType,
        dataBase64: uploadedFiles.dataBase64,
      })
      .from(uploadedFiles)
      .where(eq(uploadedFiles.filename, safeName));

    const row = rows[0];
    if (!row?.dataBase64) return null;

    const buffer = Buffer.from(row.dataBase64, 'base64');
    if (buffer.length === 0) return null;

    // Warm local disk cache asynchronously for subsequent requests
    try {
      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }
      if (localPath.startsWith(UPLOADS_DIR + path.sep)) {
        fs.writeFileSync(localPath, buffer);
      }
    } catch {
      // Ignore cache warming failures
    }

    return {
      buffer,
      mimeType: row.mimeType || EXT_TO_MIME[ext] || 'application/octet-stream',
    };
  } catch (err) {
    console.error(`Failed reading uploaded file ${safeName} from Cloud SQL:`, err);
    return null;
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();
    const isImageMime = mime.startsWith('image/');
    if (ALLOWED_UPLOAD_EXTS.has(ext) || isImageMime) {
      cb(null, true);
      return;
    }
    cb(new Error('Formato inválido. Envie apenas imagens PNG, JPG, WEBP, SVG ou ICO.'));
  },
});

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR_MAX_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    const extOk = ext ? ALLOWED_AVATAR_EXTS.has(ext) : false;
    const mimeOk = mime ? ALLOWED_AVATAR_MIMES.has(mime) : false;
    if ((extOk && (!mime || mimeOk)) || (!ext && mimeOk)) {
      cb(null, true);
      return;
    }
    cb(new Error('Formato inválido para foto de perfil. Envie apenas PNG, JPG, WEBP ou GIF.'));
  },
});

app.use(
  compression({
    threshold: 1024,
  })
);
app.use(express.json({ limit: '25mb' }));
app.use((req, res, next) => {
  const normalized = req.path.replace(/\/+$/, '');
  if (
    normalized === '/box' ||
    normalized.startsWith('/box/') ||
    normalized === '/relatorio' ||
    normalized.startsWith('/relatorio/') ||
    normalized === '/seguradoras' ||
    normalized.startsWith('/seguradoras/') ||
    normalized === '/gestor' ||
    normalized.startsWith('/gestor/') ||
    normalized === '/login' ||
    normalized.startsWith('/login/') ||
    normalized === '/api' ||
    normalized.startsWith('/api/')
  ) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  next();
});
app.get('/uploads/:filename', async (req, res) => {
  const file = await readUploadedFile(req.params.filename);
  if (!file) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Length', String(file.buffer.length));
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(file.buffer);
});

function parseOptionalLaborPrice(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Number(parsed.toFixed(2));
}

function parseOptionalOilLiters(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 25) return null;
  return Number(parsed.toFixed(3));
}

function parseOilSaleMode(raw: unknown): 'exact' | 'closed_bottle_1l' {
  return raw === 'closed_bottle_1l' ? 'closed_bottle_1l' : 'exact';
}

function formatModelRow(row: typeof models.$inferSelect) {
  const rawImageUrl = row.imageUrl || '';
  const resolvedImageUrl = resolveOffRoadModelLocalImage(row.name, rawImageUrl) || rawImageUrl;
  return {
    id: row.id,
    name: row.name,
    segment_slug: row.segmentSlug,
    image_url: resolvedImageUrl,
    modelo_3d_url: row.modelo3dUrl || '',
    imagens_360: parseModel360Images(row.imagens360),
    hidden: Boolean(row.hidden),
    sort_order: row.sortOrder,
    labor_price:
      row.laborPrice !== null && row.laborPrice !== undefined
        ? Number(row.laborPrice)
        : null,
    oil_liters:
      row.oilLiters !== null && row.oilLiters !== undefined
        ? Number(row.oilLiters)
        : null,
    oil_sale_mode: parseOilSaleMode(row.oilSaleMode),
    free_first_two_labor:
      row.freeFirstTwoLabor !== undefined && row.freeFirstTwoLabor !== null
        ? Boolean(row.freeFirstTwoLabor)
        : defaultFreeFirstTwoLaborForModel(row.name),
  };
}

function formatPartRow(row: typeof parts.$inferSelect) {
  const code = String(row.code || '');
  const description = String(row.description || '');
  const unit = (row.unit || 'UN').trim() || 'UN';
  const price = Number(row.price);
  const microworkPrice =
    row.microworkPrice !== null && row.microworkPrice !== undefined
      ? Number(row.microworkPrice)
      : null;
  const syncStatus = row.syncStatus || '';
  const isKit =
    unit.toUpperCase() === 'KIT' ||
    /^(?:0123|0904)[BD]K/i.test(code.replace(/[-\s]+/g, '')) ||
    /^kit\s+revis[aã]o\b/i.test(description);
  const pricePending =
    price <= 0 &&
    microworkPrice === null &&
    /pendente|aguardando|n[aã]o encontrado|zerado/i.test(syncStatus);

  return {
    code,
    description,
    unit,
    default_qty: Number(row.defaultQty),
    price,
    mode: row.mode === 'manual' ? 'manual' : 'auto',
    is_optional: Boolean(row.isOptional),
    is_kit: isKit,
    price_pending: pricePending,
    descricao_recomendacao: row.descricaoRecomendacao || '',
    microwork_price: microworkPrice,
    manual_fallback_price:
      row.manualFallbackPrice !== null && row.manualFallbackPrice !== undefined
        ? Number(row.manualFallbackPrice)
        : null,
    manual_fallback_updated_at: row.manualFallbackUpdatedAt || null,
    sync_status: syncStatus,
    updated_at: row.updatedAt || '',
  };
}

function formatSegmentRow(row: typeof segments.$inferSelect) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    visible: Boolean(row.visible),
    sort_order: row.sortOrder,
  };
}

function formatRevisionTabRow(row: typeof revisionTabs.$inferSelect) {
  return {
    id: row.id,
    revision_number: row.revisionNumber,
    label: row.label,
    subtitle: row.subtitle || '',
    visible: Boolean(row.visible),
    sort_order: row.sortOrder,
  };
}

function formatRevisionPartRow(row: typeof revisionParts.$inferSelect) {
  return {
    id: row.id,
    model_id: row.modelId,
    revision_number: row.revisionNumber,
    part_code: row.partCode,
    quantity: Number(row.quantity),
  };
}

function formatRevisionTmoRow(row: typeof revisionTmo.$inferSelect) {
  return {
    id: row.id,
    model_id: row.modelId,
    revision_number: row.revisionNumber,
    tmo_hours: Number(row.tmoHours),
  };
}

function parseOptionalTmoHours(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(num) || num < 0) return null;
  return Number(Math.min(999, num).toFixed(2));
}

function formatFaqRow(row: typeof faqs.$inferSelect) {
  return {
    id: row.id,
    question: row.question,
    answer: normalizeLegacyHoursInFaqAnswer(row.answer),
    sort_order: row.sortOrder,
  };
}

function extractGoogleSiteVerificationCode(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return '';
  let candidate = trimmed;
  if (/<meta\b/i.test(trimmed) || /\bcontent\s*=/i.test(trimmed)) {
    const match = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/>]+))/i.exec(trimmed);
    if (!match) return '';
    candidate = (match[1] ?? match[2] ?? match[3] ?? '').trim();
  }
  return candidate.replace(/[^A-Za-z0-9_-]/g, '');
}

// Google Search Console HTML verification file
app.get('/googlefeed0c0c9ebc374e.html', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send('google-site-verification: googlefeed0c0c9ebc374e.html');
});

// Dynamic SEO technical files
app.get('/robots.txt', async (req, res) => {
  try {
    const seo = await getSeoSettings();
    const hostHeader = req.get('host');
    const reqOrigin =
      hostHeader && !/^localhost(?::|$)|^127\.0\.0\.1(?::|$)/i.test(hostHeader)
        ? `https://${hostHeader}`
        : undefined;
    const baseUrl = resolveCanonicalBaseUrl(seo, reqOrigin);
    const rawRobots = seo.robots_txt || INITIAL_SEO_SETTINGS.robots_txt;
    const mustSyncDomain =
      !seo.robots_txt ||
      rawRobots.includes(LEGACY_CANONICAL_HOST) ||
      Boolean(seo.domain_config?.enabled && seo.domain_config?.custom_domain);
    const synced = mustSyncDomain
      ? buildSyncedRobotsTxt(baseUrl, rawRobots)
      : ensureInternalRobotsDisallows(rawRobots);
    res.type('text/plain').send(synced);
  } catch {
    res.type('text/plain').send(INITIAL_SEO_SETTINGS.robots_txt);
  }
});

app.get('/sitemap.xml', async (req, res) => {
  try {
    const seo = await getSeoSettings();
    const hostHeader = req.get('host');
    const reqOrigin =
      hostHeader && !/^localhost(?::|$)|^127\.0\.0\.1(?::|$)/i.test(hostHeader)
        ? `https://${hostHeader}`
        : undefined;
    const baseUrl = resolveCanonicalBaseUrl(seo, reqOrigin);
    const rawSitemap = seo.sitemap_xml || INITIAL_SEO_SETTINGS.sitemap_xml;
    const mustSyncDomain =
      !seo.sitemap_xml ||
      rawSitemap.includes(LEGACY_CANONICAL_HOST) ||
      Boolean(seo.domain_config?.enabled && seo.domain_config?.custom_domain);
    const synced = mustSyncDomain ? buildSyncedSitemapXml(baseUrl, rawSitemap) : rawSitemap;
    res.type('application/xml').send(synced);
  } catch {
    res.type('application/xml').send(INITIAL_SEO_SETTINGS.sitemap_xml);
  }
});

// SSE clients & non-blocking cloud mirror helpers for Seguradoras & Gestor Sync
const seguradorasSseClients = new Set<Response>();

function broadcastSeguradorasEvent(payload: Record<string, unknown>): void {
  const serialized = `event: seguradoras\ndata: ${JSON.stringify({
    ...payload,
    timestamp: new Date().toISOString(),
  })}\n\n`;
  for (const clientRes of Array.from(seguradorasSseClients)) {
    try {
      clientRes.write(serialized);
    } catch {
      seguradorasSseClients.delete(clientRes);
    }
  }
}

async function mirrorSeguradorasToCloud(opts: {
  orders?: Array<Awaited<ReturnType<typeof upsertInsurerOrder>>>;
  deletedOrderId?: string;
  insurers?: Array<Awaited<ReturnType<typeof upsertInsurer>>>;
  deletedInsurerId?: string;
}): Promise<void> {
  try {
    const cloudCfg = await getCloudSyncConfig();
    if (!cloudCfg.enabled || cloudCfg.provider !== 'supabase') return;
    if (opts.orders && opts.orders.length > 0) {
      await upsertSupabaseSeguradorasOrders(cloudCfg, opts.orders);
    }
    if (opts.deletedOrderId) {
      await deleteSupabaseSeguradorasOrder(cloudCfg, opts.deletedOrderId);
    }
    if (opts.insurers && opts.insurers.length > 0) {
      await upsertSupabaseInsurers(cloudCfg, opts.insurers);
    }
    if (opts.deletedInsurerId) {
      await deleteSupabaseInsurer(cloudCfg, opts.deletedInsurerId);
    }
  } catch (err) {
    console.warn('[CloudSync] Falha ao espelhar Seguradoras na nuvem:', err);
  }
}

async function mirrorGestorStateToCloud(
  stateKey: string,
  payload: Record<string, unknown>,
  updatedBy = 'Gestor Rodaleve'
): Promise<void> {
  try {
    const cloudCfg = await getCloudSyncConfig();
    if (!cloudCfg.enabled || cloudCfg.provider !== 'supabase' || !cloudCfg.sync_gestor_config) {
      return;
    }
    await upsertSupabaseGestorState(cloudCfg, stateKey, payload, updatedBy);
  } catch (err) {
    console.warn('[CloudSync] Falha ao espelhar estado do Gestor na nuvem:', err);
  }
}

// Auth endpoints (Firebase Authentication + Senha Única + Login por Consultor)
app.get('/api/auth/password-status', async (_req, res) => {
  try {
    const [configured, seo, visualBuilder] = await Promise.all([
      isPanelPasswordConfigured(),
      getSeoSettings().catch(() => null),
      getVisualBuilderConfig().catch(() => null),
    ]);
    const logoUrl =
      visualBuilder?.imageOverrides?.['site_logo'] ||
      seo?.logo_url ||
      seo?.gestor_logo_url ||
      '/rodaleve-gestor-logo.svg';
    res.setHeader('Cache-Control', 'no-store');
    res.json({ configured, logoUrl });
  } catch (err) {
    console.error('Error in GET /api/auth/password-status:', err);
    res.status(500).json({ error: 'Falha ao verificar status da senha única.' });
  }
});

app.post('/api/auth/password-claim', async (req, res) => {
  try {
    await ensurePanelSessionVersionLoaded();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = await claimInitialPanelPassword(password);
    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    const adminToken = issueAdminPasswordToken();
    const panelToken = issuePanelToken();
    setAdminSessionCookie(res, adminToken);
    setPanelSessionCookie(res, panelToken);
    res.json({
      ok: true,
      token: adminToken,
      panelToken,
      user: {
        id: 1,
        email: 'gestor@rodaleve.com.br',
        name: 'Gestor Rodaleve',
        role: 'admin',
      },
    });
  } catch (err) {
    console.error('Error in POST /api/auth/password-claim:', err);
    res.status(500).json({ error: 'Falha ao definir a senha única de acesso.' });
  }
});

app.post('/api/auth/password-login', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isAdminRateLimited(clientIp)) {
    res.status(429).json({
      error: 'Muitas tentativas incorretas. Aguarde alguns minutos antes de tentar novamente.',
    });
    return;
  }

  try {
    const configured = await isPanelPasswordConfigured();
    if (!configured) {
      res.status(409).json({
        code: 'PASSWORD_UNSET',
        error: 'Senha única ainda não definida. Defina a senha de primeiro acesso para continuar.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Digite sua senha de acesso.' });
      return;
    }

    const valid = await verifyPanelPassword(password);
    res.setHeader('Cache-Control', 'no-store');
    if (!valid) {
      recordAdminFailedAttempt(clientIp);
      res.status(401).json({ error: 'Senha incorreta. Verifique e tente novamente.' });
      return;
    }

    clearAdminFailedAttempts(clientIp);
    const adminToken = issueAdminPasswordToken();
    const panelToken = issuePanelToken();
    setAdminSessionCookie(res, adminToken);
    setPanelSessionCookie(res, panelToken);
    res.json({
      ok: true,
      token: adminToken,
      panelToken,
      user: {
        id: 1,
        email: 'gestor@rodaleve.com.br',
        name: 'Gestor Rodaleve',
        role: 'admin',
      },
    });
  } catch (err) {
    console.error('Error in POST /api/auth/password-login:', err);
    res.status(500).json({ error: 'Falha ao autenticar com senha.' });
  }
});

app.post('/api/auth/consultant-login', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isAdminRateLimited(clientIp)) {
    res.status(429).json({
      error: 'Muitas tentativas incorretas. Aguarde alguns minutos antes de tentar novamente.',
    });
    return;
  }

  try {
    await ensurePanelSessionVersionLoaded();
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = await verifyConsultantLogin(username, password, 'consultant');
    res.setHeader('Cache-Control', 'no-store');

    if (!result.ok) {
      if (result.status === 401) {
        recordAdminFailedAttempt(clientIp);
      }
      res.status(result.status).json({ error: result.error });
      return;
    }

    clearAdminFailedAttempts(clientIp);
    const token = issueConsultantToken({
      id: result.consultant.id,
      username: result.consultant.username,
      displayName: result.consultant.displayName,
      sessionVersion: result.consultant.sessionVersion,
      role: 'consultant',
    });
    const panelToken = issuePanelToken();
    setAdminSessionCookie(res, token);
    setPanelSessionCookie(res, panelToken);

    res.json({
      ok: true,
      token,
      panelToken,
      user: {
        id: result.consultant.id,
        email: `${result.consultant.username}@rodaleve.local`,
        name: result.profile.display_name,
        role: 'consultant',
        username: result.profile.username,
        first_name: result.profile.first_name,
        last_name: result.profile.last_name,
        whatsapp: result.profile.whatsapp,
        avatar_url: result.profile.avatar_url,
      },
    });
  } catch (err) {
    console.error('Error in POST /api/auth/consultant-login:', err);
    res.status(500).json({ error: 'Falha ao autenticar consultor.' });
  }
});

app.post('/api/auth/gestor-login', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isAdminRateLimited(clientIp)) {
    res.status(429).json({
      error: 'Muitas tentativas incorretas. Aguarde alguns minutos antes de tentar novamente.',
    });
    return;
  }

  try {
    await ensurePanelSessionVersionLoaded();
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = await verifyConsultantLogin(username, password, 'gestor');
    res.setHeader('Cache-Control', 'no-store');

    if (!result.ok) {
      if (result.status === 401) {
        recordAdminFailedAttempt(clientIp);
      }
      res.status(result.status).json({ error: result.error });
      return;
    }

    clearAdminFailedAttempts(clientIp);
    const token = issueConsultantToken({
      id: result.consultant.id,
      username: result.consultant.username,
      displayName: result.consultant.displayName,
      sessionVersion: result.consultant.sessionVersion,
      role: 'gestor',
    });
    const panelToken = issuePanelToken();
    setAdminSessionCookie(res, token);
    setPanelSessionCookie(res, panelToken);

    res.json({
      ok: true,
      token,
      panelToken,
      user: {
        id: result.consultant.id,
        email: `${result.consultant.username}@rodaleve.local`,
        name: result.profile.display_name,
        role: 'gestor',
        username: result.profile.username,
        first_name: result.profile.first_name,
        last_name: result.profile.last_name,
        whatsapp: result.profile.whatsapp,
        avatar_url: result.profile.avatar_url,
      },
    });
  } catch (err) {
    console.error('Error in POST /api/auth/gestor-login:', err);
    res.status(500).json({ error: 'Falha ao autenticar gestor.' });
  }
});

app.get('/api/auth/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (
    !req.adminUser ||
    (req.adminUser.role !== 'consultant' && req.adminUser.role !== 'gestor') ||
    !req.adminUser.username
  ) {
    res.status(403).json({ error: 'Endpoint exclusivo para consultores e gestores autenticados.' });
    return;
  }
  try {
    const row = await findConsultantByUsername(req.adminUser.username);
    if (!row || row.active !== 1) {
      res.status(404).json({ error: 'Perfil não encontrado ou inativo.' });
      return;
    }
    const profile = consultantRowToProfile(row);
    res.json({
      ok: true,
      profile,
      user: {
        id: profile.id,
        email: `${profile.username}@rodaleve.local`,
        name: profile.display_name,
        role: profile.role,
        username: profile.username,
        first_name: profile.first_name,
        last_name: profile.last_name,
        whatsapp: profile.whatsapp,
        avatar_url: profile.avatar_url,
      },
    });
  } catch (err) {
    console.error('Error in GET /api/auth/profile:', err);
    res.status(500).json({ error: 'Falha ao carregar dados do perfil.' });
  }
});

app.put('/api/auth/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (
    !req.adminUser ||
    (req.adminUser.role !== 'consultant' && req.adminUser.role !== 'gestor') ||
    !req.adminUser.username
  ) {
    res.status(403).json({ error: 'Endpoint exclusivo para consultores e gestores autenticados.' });
    return;
  }
  try {
    const result = await updateOwnConsultantProfile(req.adminUser.username, {
      first_name: typeof req.body?.first_name === 'string' ? req.body.first_name : undefined,
      last_name: typeof req.body?.last_name === 'string' ? req.body.last_name : undefined,
      whatsapp: typeof req.body?.whatsapp === 'string' ? req.body.whatsapp : undefined,
      avatar_url: typeof req.body?.avatar_url === 'string' ? req.body.avatar_url : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    setAdminSessionCookie(res, result.token);
    broadcastSeguradorasEvent({
      type: 'profile_updated',
      actor: result.profile.display_name,
    });

    res.json({
      ok: true,
      token: result.token,
      profile: result.profile,
      user: {
        id: result.profile.id,
        email: `${result.profile.username}@rodaleve.local`,
        name: result.profile.display_name,
        role: result.profile.role,
        username: result.profile.username,
        first_name: result.profile.first_name,
        last_name: result.profile.last_name,
        whatsapp: result.profile.whatsapp,
        avatar_url: result.profile.avatar_url,
      },
    });
  } catch (err) {
    console.error('Error in PUT /api/auth/profile:', err);
    res.status(500).json({ error: 'Falha ao atualizar perfil.' });
  }
});

app.post('/api/auth/profile/avatar', requireAuth, (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (
    !req.adminUser ||
    (req.adminUser.role !== 'consultant' && req.adminUser.role !== 'gestor') ||
    !req.adminUser.username
  ) {
    res.status(403).json({ error: 'Endpoint exclusivo para consultores e gestores autenticados.' });
    return;
  }

  const targetUsername = req.adminUser.username;
  const contentType = String(req.headers['content-type'] || '').toLowerCase();

  const finishSave = async (buffer: Buffer, originalName: string, mimeType: string) => {
    const ext = path.extname(originalName || '').toLowerCase();
    const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
    const extOk = ext ? ALLOWED_AVATAR_EXTS.has(ext) : false;
    const mimeOk = cleanMime ? ALLOWED_AVATAR_MIMES.has(cleanMime) : false;

    if (!((extOk && (!cleanMime || mimeOk)) || (!ext && mimeOk))) {
      res.status(400).json({
        error: 'Formato inválido para foto de perfil. Envie apenas PNG, JPG, WEBP ou GIF.',
      });
      return;
    }
    if (buffer.length === 0 || buffer.length > AVATAR_MAX_BYTES) {
      res.status(400).json({
        error: 'Foto inválida ou muito grande. O limite máximo permitido é de 4 MB.',
      });
      return;
    }

    const saved = await persistUploadedFile(buffer, originalName, cleanMime || 'image/png');
    const updated = await updateOwnConsultantAvatar(targetUsername, saved.url);
    if (!updated.ok) {
      res.status(updated.status).json({ error: updated.error });
      return;
    }

    broadcastSeguradorasEvent({
      type: 'profile_updated',
      actor: updated.profile.display_name,
    });

    res.json({
      ok: true,
      avatar_url: saved.url,
      profile: updated.profile,
      user: {
        id: updated.profile.id,
        email: `${updated.profile.username}@rodaleve.local`,
        name: updated.profile.display_name,
        role: updated.profile.role,
        username: updated.profile.username,
        first_name: updated.profile.first_name,
        last_name: updated.profile.last_name,
        whatsapp: updated.profile.whatsapp,
        avatar_url: updated.profile.avatar_url,
      },
    });
  };

  if (contentType.includes('application/json')) {
    const { filename, mimeType, dataBase64 } = (req.body || {}) as {
      filename?: string;
      mimeType?: string;
      dataBase64?: string;
    };
    if (typeof dataBase64 !== 'string' || !dataBase64.trim()) {
      res.status(400).json({ error: 'Nenhuma imagem de perfil foi recebida.' });
      return;
    }
    const cleanBase64 = dataBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    void finishSave(buffer, filename || 'avatar.png', mimeType || 'image/png').catch((err) => {
      console.error('Error saving base64 profile avatar:', err);
      res.status(500).json({ error: 'Falha ao salvar foto de perfil.' });
    });
    return;
  }

  avatarUpload.single('file')(req, res, (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({
          error: 'Foto muito grande. O limite máximo permitido é de 4 MB.',
        });
        return;
      }
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao processar foto de perfil.',
      });
      return;
    }
    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      res.status(400).json({ error: 'Nenhum arquivo de imagem foi recebido.' });
      return;
    }
    void finishSave(req.file.buffer, req.file.originalname, req.file.mimetype).catch((saveErr) => {
      console.error('Error persisting profile avatar to Cloud SQL:', saveErr);
      res.status(500).json({ error: 'Falha ao salvar foto de perfil.' });
    });
  });
});

app.post('/api/auth/consultant/change-password', requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (
    !req.adminUser ||
    (req.adminUser.role !== 'consultant' && req.adminUser.role !== 'gestor') ||
    !req.adminUser.username
  ) {
    res.status(403).json({ error: 'Endpoint exclusivo para consultores e gestores autenticados.' });
    return;
  }

  try {
    const currentPassword =
      typeof req.body?.current_password === 'string' ? req.body.current_password : '';
    const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';
    const confirmPassword =
      typeof req.body?.confirm_password === 'string' ? req.body.confirm_password : undefined;
    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Informe a senha atual e a nova senha.' });
      return;
    }
    if (confirmPassword !== undefined && confirmPassword !== newPassword) {
      res.status(400).json({ error: 'A confirmação da nova senha não coincide.' });
      return;
    }

    const result = await changeOwnConsultantPassword(
      req.adminUser.username,
      currentPassword,
      newPassword
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    setAdminSessionCookie(res, result.token);
    res.json({ ok: true, token: result.token, updatedAt: result.updatedAt });
  } catch (err) {
    console.error('Error in POST /api/auth/consultant/change-password:', err);
    res.status(500).json({ error: 'Falha ao atualizar senha.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  const hasCookie = Boolean(extractAdminCookieFromRequest(req));
  if (hasCookie && !extractBearerFromRequest(req) && !isSameOriginOrCustomHeader(req)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({
      code: 'CSRF_CHECK_FAILED',
      error: 'Origem da requisição não autorizada.',
    });
    return;
  }
  clearAdminSessionCookie(res);
  clearPanelSessionCookie(res);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.adminAuthMethod === 'consultant' || req.adminAuthMethod === 'gestor') {
    res.json({ user: req.adminUser, authMethod: req.adminAuthMethod });
    return;
  }
  if (req.adminAuthMethod === 'password') {
    const refreshedToken = issueAdminPasswordToken();
    setAdminSessionCookie(res, refreshedToken);
    res.json({ user: req.adminUser, token: refreshedToken, authMethod: 'password' });
    return;
  }
  res.json({ user: req.adminUser, authMethod: 'firebase' });
});

function readDefaultBoxSupabaseCredentials(): SupabaseDirectCredentials | null {
  try {
    const cfgPath = path.join(process.cwd(), 'box-sync-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = fs.readFileSync(cfgPath, 'utf-8');
    const parsed = JSON.parse(raw) as { syncUrl?: string; anonKey?: string };
    const origin = extractSupabaseOriginFromUrl(parsed.syncUrl);
    const anonKey = typeof parsed.anonKey === 'string' ? parsed.anonKey.trim() : '';
    if (!origin || !anonKey) return null;
    return { url: origin, anon_key: anonKey };
  } catch {
    return null;
  }
}

async function getExtraSiteConfig(): Promise<Record<string, unknown> | null> {
  try {
    const raw = await getSettingValue('rodaleve_extra_config');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return stripUnsafeKeys(parsed as Record<string, unknown>);
    }
    return null;
  } catch {
    return null;
  }
}

async function buildPublicBootstrapPayload() {
  const [
    modelRows,
    segmentRows,
    revisionTabRows,
    partRows,
    revisionPartRows,
    revisionTmoRows,
    faqRows,
    seo,
    lastPriceSync,
    mapsRow,
    customRow,
    trackingConfig,
    visualBuilder,
    calculatorSettings,
    panelModules,
    extraConfig,
  ] = await Promise.all([
    listVisibleModelsOrdered(),
    listSegmentsOrdered(true),
    listRevisionTabsOrdered(true),
    listPartsOrdered(false),
    listRevisionPartsOrdered(),
    listRevisionTmoOrdered(),
    listFaqsOrdered(),
    getSeoSettings(),
    getLastPriceSync(),
    getIntegrationRow('google_maps'),
    getIntegrationRow('custom_integrations'),
    getPublicTrackingConfig(),
    getVisualBuilderConfig(),
    getCalculatorSettings(),
    getPublicPanelSeoConfig(),
    getExtraSiteConfig(),
  ]);

  const allCustom = customRow
    ? (JSON.parse(customRow.configJson) as Array<{
        id: string;
        name: string;
        value: string;
        active: boolean;
      }>)
    : [];
  const publicIntegrations = allCustom.filter(
    (item) =>
      item.active &&
      !item.name.toLowerCase().includes('webhook') &&
      !item.name.toLowerCase().includes('secret')
  );

  return {
    models: modelRows.map(formatModelRow),
    segments: segmentRows.map(formatSegmentRow),
    revision_tabs: revisionTabRows.map(formatRevisionTabRow),
    parts: partRows.map(formatPartRow),
    revision_parts: revisionPartRows.map(formatRevisionPartRow),
    revision_tmo: revisionTmoRows.map(formatRevisionTmoRow),
    faqs: faqRows.map(formatFaqRow),
    seo,
    last_price_sync: lastPriceSync,
    maps_config: {
      active: mapsRow ? Boolean(mapsRow.active) : true,
      api_key: '',
    },
    public_integrations: publicIntegrations,
    tracking_config: trackingConfig,
    visual_builder: visualBuilder,
    calculator_settings: calculatorSettings,
    panel_modules: panelModules,
    extra_config: extraConfig,
  };
}

async function resolveServerPlacesApiKey(): Promise<string> {
  const envServerKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
  if (envServerKey) return envServerKey;
  try {
    const mapsRow = await getIntegrationRow('google_maps');
    if (mapsRow?.configJson) {
      const parsed = JSON.parse(mapsRow.configJson) as { custom_api_key?: string };
      const dbKey = (parsed.custom_api_key || '').trim();
      if (dbKey) return dbKey;
    }
  } catch {
    // Segue para fallback de ambiente
  }
  return (process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

// Public Places Autocomplete & Details Proxy (chave exclusivamente no servidor + CORS por allowlist)
app.options('/api/places/autocomplete', (req, res) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const host =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : typeof req.headers.host === 'string'
        ? req.headers.host
        : undefined;
  const cors = resolveAllowedCorsOrigin(origin, host);
  if (!cors.allowed) {
    res.setHeader('Vary', 'Origin');
    res.status(403).json({ ok: false, error: 'Origem não autorizada.', code: 'ORIGIN_NOT_ALLOWED' });
    return;
  }
  const corsHeaders = buildPlacesCorsHeaders(cors.originHeader);
  for (const [k, v] of Object.entries(corsHeaders)) res.setHeader(k, v);
  res.status(204).end();
});

app.all('/api/places/autocomplete', async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    res.status(405).json({ ok: false, error: 'Método não permitido.', code: 'METHOD_NOT_ALLOWED' });
    return;
  }
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const host =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : typeof req.headers.host === 'string'
        ? req.headers.host
        : undefined;
  const body = req.method === 'POST' && req.body && typeof req.body === 'object'
    ? (req.body as Record<string, unknown>)
    : {};
  const apiKey = await resolveServerPlacesApiKey();
  const result = await handlePlacesAutocompleteRequest({
    origin,
    requestHost: host,
    clientIp: req.ip || req.socket.remoteAddress || 'unknown',
    rawQuery: req.method === 'POST' ? (body.q ?? body.input) : req.query.q,
    rawLat: req.method === 'POST' ? body.lat : req.query.lat,
    rawLng: req.method === 'POST' ? body.lng : req.query.lng,
    rawSessionToken: req.method === 'POST' ? body.sessionToken : req.query.sessionToken,
    apiKey,
  });
  for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
  res.status(result.status).json(result.body);
});

app.options('/api/places/details', (req, res) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const host =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : typeof req.headers.host === 'string'
        ? req.headers.host
        : undefined;
  const cors = resolveAllowedCorsOrigin(origin, host);
  if (!cors.allowed) {
    res.setHeader('Vary', 'Origin');
    res.status(403).json({ ok: false, error: 'Origem não autorizada.', code: 'ORIGIN_NOT_ALLOWED' });
    return;
  }
  const corsHeaders = buildPlacesCorsHeaders(cors.originHeader);
  for (const [k, v] of Object.entries(corsHeaders)) res.setHeader(k, v);
  res.status(204).end();
});

app.all('/api/places/details', async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    res.status(405).json({ ok: false, error: 'Método não permitido.', code: 'METHOD_NOT_ALLOWED' });
    return;
  }
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const host =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : typeof req.headers.host === 'string'
        ? req.headers.host
        : undefined;
  const apiKey = await resolveServerPlacesApiKey();
  const result = await handlePlacesDetailsRequest({
    origin,
    requestHost: host,
    clientIp: req.ip || req.socket.remoteAddress || 'unknown',
    rawPlaceId: req.query.placeId,
    rawSessionToken: req.query.sessionToken,
    apiKey,
  });
  for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
  res.status(result.status).json(result.body);
});

// Public Bootstrap (permite leitura cross-origin segura de preços para build estático sem expor chaves de API)
app.options('/api/public/bootstrap', (_req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.status(204).end();
});

app.get('/api/public/bootstrap', async (_req, res) => {
  try {
    const payload = await buildPublicBootstrapPayload();
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.json(payload);
  } catch (err) {
    console.error('Error in /api/public/bootstrap:', err);
    res.status(500).json({ error: 'Falha ao carregar os dados públicos da tabela.' });
  }
});

// Allowlisted proxy for official Honda off-road transparent images (no SSRF)
app.get('/api/model-image/:slug', createModelImageHandler());

// Rate limit map for public click analytics ingestion
const analyticsTrackWindow = new Map<string, { count: number; resetAt: number }>();

function isAnalyticsTrackRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const entry = analyticsTrackWindow.get(ipKey);
  if (!entry || now > entry.resetAt) {
    analyticsTrackWindow.set(ipKey, { count: 1, resetAt: now + 60_000 });
    if (analyticsTrackWindow.size > 2000) {
      const oldestKey = analyticsTrackWindow.keys().next().value;
      if (oldestKey) analyticsTrackWindow.delete(oldestKey);
    }
    return false;
  }
  entry.count += 1;
  return entry.count > 150;
}

// Public Click & Traffic Origin Tracking
app.post('/api/analytics/track', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isAnalyticsTrackRateLimited(clientIp)) {
    res.status(429).json({ ok: false });
    return;
  }
  const sanitized = sanitizeIncomingAnalyticsPayload(req.body);
  if (!sanitized) {
    res.status(400).json({ ok: false, error: 'Evento de clique inválido.' });
    return;
  }

  let refererRestricted = false;
  const refererHeader = req.get('referer');
  if (refererHeader) {
    try {
      const refUrl = new URL(refererHeader);
      refererRestricted = isRestrictedTelemetryPath(refUrl.pathname, refUrl.search);
    } catch {
      refererRestricted = isRestrictedTelemetryPath(refererHeader);
    }
  }

  const isAdminSessionRequest =
    req.body?.isAdmin === true ||
    Boolean(req.headers.authorization) ||
    Boolean(req.headers['x-admin-token']);

  if (
    isAdminSessionRequest ||
    refererRestricted ||
    isRestrictedTelemetryPath(sanitized.pagePath)
  ) {
    res.status(202).json({ ok: true, ignored: true });
    return;
  }

  try {
    await db.insert(analyticsEvents).values({
      sessionId: sanitized.sessionId,
      eventType: sanitized.eventType,
      modelId: sanitized.modelId,
      modelName: sanitized.modelName,
      revisionNumber: sanitized.revisionNumber,
      channel: sanitized.channel,
      utmSource: sanitized.utmSource,
      utmMedium: sanitized.utmMedium,
      utmCampaign: sanitized.utmCampaign,
      utmContent: sanitized.utmContent,
      referrerHost: sanitized.referrerHost,
      pagePath: sanitized.pagePath,
    });
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Error in POST /api/analytics/track:', err);
    res.status(500).json({ ok: false });
  }
});

// Autenticação por senha dos painéis (/box e /relatorio) ou sessão de Consultor/Administrador
app.get('/api/panel/status', async (req, res) => {
  try {
    const [configured, lockEnabled, panelModules, staffSession] = await Promise.all([
      isPanelPasswordConfigured(),
      isPanelLockEnabled(),
      getPublicPanelSeoConfig(),
      tryResolveAuthenticatedStaff(req as AuthRequest),
    ]);
    const incomingToken = extractPanelTokenFromRequest(req);
    const tokenUnlocked = configured && verifyPanelToken(incomingToken);
    const staffUnlocked = Boolean(staffSession?.user);
    const unlocked = !lockEnabled || tokenUnlocked || staffUnlocked;
    res.setHeader('Cache-Control', 'no-store');
    if (tokenUnlocked || staffUnlocked) {
      const refreshedToken = issuePanelToken();
      setPanelSessionCookie(res, refreshedToken);
      res.json({
        configured,
        unlocked: true,
        lockEnabled,
        panelModules,
        token: refreshedToken,
        ...(staffSession?.user ? { user: staffSession.user } : {}),
      });
      return;
    }
    res.json({
      configured,
      unlocked,
      lockEnabled,
      panelModules,
    });
  } catch (err) {
    console.error('Error in GET /api/panel/status:', err);
    res.status(500).json({ error: 'Falha ao verificar estado de acesso do painel.' });
  }
});

app.post('/api/panel/claim', async (req, res) => {
  try {
    await ensurePanelSessionVersionLoaded();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = await claimInitialPanelPassword(password);
    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    const token = issuePanelToken();
    setPanelSessionCookie(res, token);
    res.json({ ok: true, token });
  } catch (err) {
    console.error('Error in POST /api/panel/claim:', err);
    res.status(500).json({ error: 'Falha ao registrar a senha inicial do painel.' });
  }
});

app.post('/api/panel/unlock', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(clientIp)) {
    res.status(429).json({
      error: 'Muitas tentativas incorretas. Aguarde alguns minutos antes de tentar novamente.',
    });
    return;
  }

  try {
    const configured = await isPanelPasswordConfigured();
    if (!configured) {
      res.status(409).json({
        code: 'PANEL_PASSWORD_UNSET',
        error: 'Senha inicial ainda não definida no servidor.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Digite sua senha de acesso.' });
      return;
    }

    const valid = await verifyPanelPassword(password);
    res.setHeader('Cache-Control', 'no-store');
    if (!valid) {
      recordFailedAttempt(clientIp);
      res.status(401).json({ error: 'Senha incorreta. Verifique e tente novamente.' });
      return;
    }

    clearFailedAttempts(clientIp);
    const token = issuePanelToken();
    setPanelSessionCookie(res, token);
    res.json({ ok: true, token });
  } catch (err) {
    console.error('Error in POST /api/panel/unlock:', err);
    res.status(500).json({ error: 'Falha ao validar a senha de acesso.' });
  }
});

app.post('/api/panel/logout', (req, res) => {
  if (!extractBearerFromRequest(req) && !isSameOriginOrCustomHeader(req)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({
      code: 'CSRF_CHECK_FAILED',
      error: 'Origem da requisição não autorizada.',
    });
    return;
  }
  clearPanelSessionCookie(res);
  clearAdminSessionCookie(res);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true });
});

async function resolveServerConsultantScope(req: AuthRequest): Promise<ConsultantScopeState> {
  if (!req.adminUser) {
    try {
      await tryResolveAuthenticatedStaff(req);
    } catch {
      // Sem sessão staff válida (ex.: chave de agente do Gestor ou senha do painel)
    }
  }
  if (req.adminUser?.role !== 'consultant') {
    return buildConsultantScope(null);
  }
  const aliases = [req.adminUser.name, req.adminUser.username]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);
  return buildConsultantScope({
    role: 'consultant',
    microworkAliases: aliases,
    name: req.adminUser.name,
    username: req.adminUser.username,
    email: req.adminUser.email,
  });
}

function buildEmptyServerRelatorioPayload(body: Record<string, unknown> | undefined) {
  const today = new Date().toISOString().slice(0, 10);
  const start =
    typeof body?.dataInicial === 'string' && body.dataInicial.trim()
      ? body.dataInicial.trim()
      : `${today.slice(0, 7)}-01`;
  const end =
    typeof body?.dataFinal === 'string' && body.dataFinal.trim()
      ? body.dataFinal.trim()
      : today;
  return {
    summary: {
      vendasGerais: 0,
      vendasMaoDeObra: 0,
      vendasMercadorias: 0,
      passagens: 0,
      ticketPorPassagem: 0,
      revisoes: 0,
    },
    mixMercadorias: [],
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
      consultores: [],
      tecnicos: [],
      tiposOs: [],
    },
    lastUpdatedAt: new Date().toISOString(),
    periodStart: start,
    periodEnd: end,
  };
}

function filterBoxRawArrayByScope(items: unknown, scope: ConsultantScopeState): unknown[] {
  if (!Array.isArray(items)) return [];
  if (!scope.isRestricted) return items;
  if (!scope.hasLink) return [];
  return filterRowsByConsultantScope(
    items.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object')),
    scope
  );
}

// Snapshot em cache (leitura não-destrutiva para evitar tela zerada se o MicroWork estiver ocupado/indisponível)
app.get('/api/box/snapshot', requirePanelOrStaffAuth, async (req: AuthRequest, res) => {
  try {
    const scope = await resolveServerConsultantScope(req);
    const requestedDate = typeof req.query.date === 'string' ? req.query.date.trim() : undefined;
    const snapshot = await getCachedBoxSnapshot(requestedDate);
    res.setHeader('Cache-Control', 'no-store');
    if (snapshot && scope.isRestricted) {
      const scopedRows = filterBoxRawArrayByScope(snapshot.rows, scope);
      const scopedConsultores = Array.isArray(snapshot.consultores)
        ? snapshot.consultores.filter((c) =>
            doesValueMatchConsultantAliases(
              typeof c?.nome === 'string' ? c.nome : '',
              scope.normalizedAliases
            )
          )
        : undefined;
      res.status(200).json({
        ok: true,
        snapshot: {
          ...snapshot,
          rows: scopedRows,
          totalCount: scopedRows.length,
          ...(scopedConsultores ? { consultores: scopedConsultores } : {}),
        },
      });
      return;
    }
    res.status(200).json({ ok: true, snapshot });
  } catch (err) {
    console.error(
      'Error in GET /api/box/snapshot:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    res.status(500).json({ error: 'Falha ao consultar o snapshot em cache do BOX.' });
  }
});

// Proxy backend seguro para consultar diretamente a grade de O.S. do MicroWork CLOUD DMS (/api/servico/os/grid/obtergrid)
app.post('/api/box/sync', requirePanelOrStaffAuth, requireNotMecanicoWrite, async (req: AuthRequest, res) => {
  try {
    const scope = await resolveServerConsultantScope(req);
    if (scope.isRestricted && !scope.hasLink) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json([]);
      return;
    }
    const result = await fetchMicroWorkBoxOsGrid({
      date: req.body?.date ?? req.body?.data,
      periodoInicial: req.body?.PeriodoInicial,
      periodoFinal: req.body?.PeriodoFinal,
      skip: req.body?.Skip,
      take: req.body?.Take ?? 100,
      triggerType: req.body?.trigger_type,
    });

    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      const isUpstreamAuthFailure =
        result.status === 401 ||
        result.status === 403 ||
        result.code === 'MICROWORK_AUTH_ERROR' ||
        result.code === 'MICROWORK_FORBIDDEN';
      const httpStatus = isUpstreamAuthFailure ? 502 : result.status || 502;
      res.status(httpStatus).json({
        code: result.code || 'MICROWORK_ERROR',
        ...(result.status ? { upstream_status: result.status } : {}),
        error: result.errorMessage || 'Falha ao consultar a grade de O.S. do MicroWork.',
        ...(result.startedAt ? { started_at: result.startedAt } : {}),
        ...(result.elapsedSeconds !== undefined ? { elapsed_seconds: result.elapsedSeconds } : {}),
        ...(result.retryAfterSeconds !== undefined
          ? { retry_after_seconds: result.retryAfterSeconds }
          : {}),
      });
      return;
    }

    const payloadRows = scope.isRestricted
      ? filterBoxRawArrayByScope(result.data, scope)
      : (result.data ?? []);
    res.status(200).json(payloadRows);
  } catch (err) {
    console.error('Error in POST /api/box/sync:', err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({
      code: 'MICROWORK_ERROR',
      error: err instanceof Error ? err.message : 'Falha ao consultar o MicroWork.',
    });
  }
});

// Lista dinâmica de consultores via MicroWork (/api/utilitario/pessoa/pesquisarpessoas) com cache e fallback seguro
app.get('/api/box/consultores', requirePanelOrStaffAuth, async (req: AuthRequest, res) => {
  try {
    const scope = await resolveServerConsultantScope(req);
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const filtro = typeof req.query.filtro === 'string' ? req.query.filtro.trim().slice(0, 80) : '';
    const result = await fetchMicroWorkConsultores(forceRefresh, filtro);
    const scopedConsultores = scope.isRestricted
      ? result.consultores.filter((c) =>
          scope.hasLink &&
          doesValueMatchConsultantAliases(
            typeof c?.nome === 'string' ? c.nome : '',
            scope.normalizedAliases
          )
        )
      : result.consultores;
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: result.ok,
      consultores: scopedConsultores,
      source: result.source,
      lastSuccessAt: result.lastSuccessAt,
      ...(result.warning ? { warning: result.warning } : {}),
    });
  } catch (err) {
    console.error(
      'Error in GET /api/box/consultores:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    res.status(500).json({
      code: 'MICROWORK_ERROR',
      error: 'Falha ao carregar consultores.',
    });
  }
});

// Consulta sob demanda de detalhes completos de uma O.S. (ao abrir a gaveta lateral no /box)
app.get('/api/box/os/:id', requirePanelOrStaffAuth, async (req: AuthRequest, res) => {
  try {
    const scope = await resolveServerConsultantScope(req);
    const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const numeroOsHint =
      typeof req.query.numeroOs === 'string' ? req.query.numeroOs.trim() : undefined;
    const result = await fetchMicroWorkOsDetailById(rawId, numeroOsHint);
    res.setHeader('Cache-Control', 'no-store');
    if (result.status === 400) {
      res.status(400).json({
        ok: false,
        error: result.errorMessage || 'Identificador de O.S. inválido.',
      });
      return;
    }
    if (
      scope.isRestricted &&
      result.ok &&
      result.ordem &&
      !doesRowMatchConsultantScope(result.ordem as unknown as Record<string, unknown>, scope)
    ) {
      res.status(403).json({
        ok: false,
        code: 'CONSULTANT_SCOPE_DENIED',
        error: 'Esta O.S. pertence a outro consultor.',
      });
      return;
    }
    res.status(200).json({
      ok: result.ok,
      ...(result.skipped ? { skipped: true } : {}),
      ...(result.ordem ? { ordem: result.ordem } : {}),
      ...(result.errorMessage ? { message: result.errorMessage } : {}),
    });
  } catch (err) {
    console.error(
      'Error in GET /api/box/os/:id:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    res.status(200).json({
      ok: false,
      skipped: true,
      message: 'Não foi possível carregar os detalhes adicionais da O.S.',
    });
  }
});

// Proxy backend seguro para consultar indicadores e faturamento da oficina (/relatorio) no MicroWork CLOUD DMS
app.post('/api/relatorio/sync', requirePanelOrStaffAuth, requireNotMecanicoWrite, async (req: AuthRequest, res) => {
  try {
    const scope = await resolveServerConsultantScope(req);
    if (scope.isRestricted && !scope.hasLink) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(buildEmptyServerRelatorioPayload(req.body as Record<string, unknown>));
      return;
    }

    const effectiveConsultor = scope.isRestricted
      ? scope.aliases[0] || ''
      : req.body?.consultor;

    const requestedUnitRaw = req.body?.unit ?? req.body?.unidade ?? req.query?.unidade ?? req.query?.unit;
    const requestedUnitParsed = parseRequestedUnitId(requestedUnitRaw);
    const effectiveUnit = resolveEffectiveUnit({
      role: req.adminUser?.role,
      userUnits: req.adminUser?.unidades,
      userUnit: req.adminUser?.unidade,
      requestedUnit: requestedUnitParsed,
    });
    if (
      req.adminUser &&
      requestedUnitParsed &&
      !isUnitAllowedForUser({
        role: req.adminUser.role,
        userUnits: req.adminUser.unidades,
        userUnit: req.adminUser.unidade,
        targetUnit: requestedUnitParsed,
      })
    ) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(403).json({
        code: 'UNIT_FORBIDDEN',
        error: 'Seu usuário não tem permissão para acessar dados de outra unidade.',
      });
      return;
    }

    const result = await fetchMicroWorkRelatorio({
      unit: effectiveUnit,
      mes: req.body?.mes,
      dataInicial: req.body?.dataInicial,
      dataFinal: req.body?.dataFinal,
      consultor: effectiveConsultor,
      tecnico: req.body?.tecnico,
      tipoOs: req.body?.tipoOs,
    });

    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      const isUpstreamAuthFailure =
        result.status === 401 ||
        result.status === 403 ||
        result.code === 'MICROWORK_AUTH_ERROR' ||
        result.code === 'MICROWORK_FORBIDDEN';
      const safeStatus = isUpstreamAuthFailure
        ? 502
        : result.status && result.status >= 400 && result.status < 500
          ? result.status
          : result.status === 504
            ? 504
            : 502;
      const safePartialFilterOptions =
        scope.isRestricted && result.partialFilterOptions
          ? {
              ...result.partialFilterOptions,
              consultores: (result.partialFilterOptions.consultores || []).filter((name) =>
                doesValueMatchConsultantAliases(name, scope.normalizedAliases)
              ),
            }
          : result.partialFilterOptions;
      res.status(safeStatus).json({
        code: result.code || 'MICROWORK_ERROR',
        ...(result.status ? { upstream_status: result.status } : {}),
        error: result.errorMessage || 'Falha ao consultar o relatório da oficina no MicroWork.',
        ...(result.stage ? { stage: result.stage } : {}),
        ...(result.missingVars ? { missingVars: result.missingVars } : {}),
        ...(safePartialFilterOptions ? { partialFilterOptions: safePartialFilterOptions } : {}),
      });
      return;
    }

    const safeData =
      scope.isRestricted && result.data
        ? scopeRelatorioPayloadForConsultant(result.data, scope)
        : result.data;
    res.status(200).json(safeData);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Unknown error';
    console.error('Error in POST /api/relatorio/sync:', errMsg);
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({
      code: 'MICROWORK_ERROR',
      stage: 'Dados do Relatório',
      error: `Falha ao consultar o relatório da oficina: ${errMsg}`,
    });
  }
});

// Proxy autenticado unificado para POST https://microworkcloud.com.br/api/integracao/terceiro (Box, Relatório e Seguradoras)
app.post('/api/microwork/terceiro', requirePanelOrStaffAuth, requireNotMecanicoWrite, async (req: AuthRequest, res) => {
  try {
    const scope = await resolveServerConsultantScope(req);
    const rawContext = typeof req.body?.context === 'string' ? req.body.context.trim().toLowerCase() : '';
    if (rawContext !== 'box' && rawContext !== 'relatorio' && rawContext !== 'seguradoras') {
      res.status(400).json({
        ok: false,
        code: 'MICROWORK_ERROR',
        error: 'Parâmetro "context" inválido. Informe "box", "relatorio" ou "seguradoras".',
      });
      return;
    }

    if (scope.isRestricted && !scope.hasLink) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        ok: true,
        context: rawContext,
        rows: [],
        data: null,
        payloadSent: null,
      });
      return;
    }

    const startDate = typeof req.body?.startDate === 'string' ? req.body.startDate.trim() : undefined;
    const endDate = typeof req.body?.endDate === 'string' ? req.body.endDate.trim() : undefined;
    const listaempresas = Array.isArray(req.body?.listaempresas)
      ? req.body.listaempresas.slice(0, 20)
      : undefined;
    const extraFilters =
      req.body?.extraFilters && typeof req.body.extraFilters === 'object' && !Array.isArray(req.body.extraFilters)
        ? (req.body.extraFilters as Record<string, string | number | boolean | null>)
        : undefined;

    const result = await executeMicroWorkTerceiroQuery({
      context: rawContext,
      startDate,
      endDate,
      listaempresas,
      extraFilters,
    });

    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      const safeStatus =
        result.status === 401 || result.status === 403
          ? 502
          : result.status >= 400 && result.status < 600
            ? result.status
            : 502;
      res.status(safeStatus).json({
        ok: false,
        code: result.code || 'MICROWORK_ERROR',
        context: result.context,
        error: result.errorMessage || 'Falha ao consultar a API MicroWork.',
        payloadSent: result.payloadSent,
      });
      return;
    }

    const scopedRows = scope.isRestricted
      ? filterBoxRawArrayByScope(result.rows, scope)
      : result.rows;
    res.status(200).json({
      ok: true,
      context: result.context,
      rows: scopedRows,
      data: scope.isRestricted ? { Data: scopedRows } : result.data,
      payloadSent: result.payloadSent,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Erro interno inesperado.';
    console.error('Error in POST /api/microwork/terceiro:', errMsg);
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({
      ok: false,
      code: 'MICROWORK_ERROR',
      error: `Falha ao consultar integração MicroWork: ${errMsg}`,
    });
  }
});

// Middleware de autenticação por chave do Gestor (GESTOR_MW_AGENT_KEY) ou sessão autenticada do painel/equipe
const requireGestorAgentAuth: express.RequestHandler = (req, res, next) => {
  const apiKey = extractGestorApiKeyFromHeaders(req.headers as Record<string, unknown>);
  if (apiKey && verifyGestorAgentApiKey(apiKey)) {
    next();
    return;
  }
  requirePanelOrStaffAuth(req, res, next);
};

function createMwAgentRouteHandler(context: MicroWorkProfileContext): express.RequestHandler {
  return async (req, res) => {
    try {
      const rawBody = req.body;
      const bodyIsArray = Array.isArray(rawBody);
      const body =
        !bodyIsArray && rawBody && typeof rawBody === 'object'
          ? (rawBody as Record<string, unknown>)
          : {};
      const query = req.query as Record<string, unknown>;

      const rawStart =
        typeof body.startDate === 'string'
          ? body.startDate.trim()
          : typeof query.startDate === 'string'
            ? query.startDate.trim()
            : undefined;
      const rawEnd =
        typeof body.endDate === 'string'
          ? body.endDate.trim()
          : typeof query.endDate === 'string'
            ? query.endDate.trim()
            : undefined;

      let listaempresas: Array<number | string> | undefined;
      if (Array.isArray(body.listaempresas)) {
        listaempresas = body.listaempresas.slice(0, 20) as Array<number | string>;
      } else if (typeof query.empresas === 'string' && query.empresas.trim()) {
        listaempresas = query.empresas
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 20);
      }

      const extraFilters =
        body.extraFilters && typeof body.extraFilters === 'object' && !Array.isArray(body.extraFilters)
          ? (body.extraFilters as Record<string, string | number | boolean | null>)
          : undefined;

      const hasIngestPayload =
        req.method === 'POST' &&
        (bodyIsArray ||
          Array.isArray(body.Data) ||
          Array.isArray(body.data) ||
          Array.isArray(body.rows) ||
          (body.payload !== undefined &&
            body.payload !== null &&
            (Array.isArray(body.payload) || typeof body.payload === 'object')));

      const forceLive = query.live === '1' || query.live === 'true' || body.live === true;
      const snapshotOnly =
        body.snapshotOnly === true ||
        query.snapshot === '1' ||
        query.snapshot === 'true' ||
        query.snapshotOnly === '1' ||
        (req.method === 'GET' && !forceLive && (context === 'seguradoras' || context === 'relatorio'));

      const authReq = req as AuthRequest;
      const rawUnitParam = body.unit ?? body.unidade ?? query.unidade ?? query.unit;
      const parsedUnitParam = parseRequestedUnitId(rawUnitParam);
      const effectiveMwUnit = resolveEffectiveUnit({
        role: authReq.adminUser?.role,
        userUnits: authReq.adminUser?.unidades,
        userUnit: authReq.adminUser?.unidade,
        requestedUnit: parsedUnitParam,
      });
      if (
        context === 'relatorio' &&
        authReq.adminUser &&
        parsedUnitParam &&
        !isUnitAllowedForUser({
          role: authReq.adminUser.role,
          userUnits: authReq.adminUser.unidades,
          userUnit: authReq.adminUser.unidade,
          targetUnit: parsedUnitParam,
        })
      ) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(403).json({
          ok: false,
          code: 'UNIT_FORBIDDEN',
          error: 'Seu usuário não tem permissão para acessar dados de outra unidade.',
        });
        return;
      }

      const result = hasIngestPayload
        ? await ingestMwSnapshot({
            context,
            unit: context === 'relatorio' ? effectiveMwUnit : undefined,
            rawPayload: bodyIsArray ? rawBody : body.payload ?? rawBody,
            schema: typeof body.schema === 'string' ? body.schema : undefined,
            startDate: rawStart,
            endDate: rawEnd,
            listaempresas,
          })
        : await queryMicroWorkViaAgent({
            context,
            unit: context === 'relatorio' ? effectiveMwUnit : undefined,
            startDate: rawStart,
            endDate: rawEnd,
            listaempresas,
            extraFilters,
            snapshotOnly,
          });

      res.setHeader('Cache-Control', 'no-store');
      if (!result.ok) {
        const httpStatus =
          result.code === 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK'
            ? 503
            : result.status === 401 || result.status === 403
              ? 502
              : result.status >= 400 && result.status < 600
                ? result.status
                : 502;
        res.status(httpStatus).json({
          ok: false,
          code: result.code || 'MICROWORK_ERROR',
          context: result.context,
          ...(result.unit ? { unit: result.unit } : {}),
          schema: result.schema,
          source: result.source,
          ...(result.skippedOtherUnit
            ? {
                skippedOtherUnit: result.skippedOtherUnit,
                skippedOtherUnitLabel: result.skippedOtherUnitLabel,
              }
            : {}),
          networkBlocked: Boolean(result.networkBlocked),
          challengeDetected: Boolean(result.challengeDetected),
          ...(result.rayId ? { rayId: result.rayId } : {}),
          retryAttempted: Boolean(result.retryAttempted),
          tokenRotated: Boolean(result.tokenRotated),
          error: result.error || 'Falha ao consultar agente intermediário MicroWork.',
          payloadSent: result.payloadSent,
          snapshot: result.snapshot ?? null,
        });
        return;
      }

      const scope = await resolveServerConsultantScope(req as AuthRequest);
      if (scope.isRestricted) {
        const scopedRows = filterBoxRawArrayByScope(result.rows, scope);
        const scopedSegNorm = result.seguradorasNormalized
          ? filterBoxRawArrayByScope(result.seguradorasNormalized, scope)
          : undefined;
        const scopedSegCand = result.seguradorasCandidates
          ? filterBoxRawArrayByScope(result.seguradorasCandidates, scope)
          : undefined;
        const scopedRelRows = result.relatorioRows
          ? filterBoxRawArrayByScope(result.relatorioRows, scope)
          : undefined;
        const safeSnapshot = result.snapshot
          ? {
              ...result.snapshot,
              rowCount: scopedRows.length,
              rows: scopedRows,
            }
          : null;
        res.status(200).json({
          ok: true,
          context: result.context,
          ...(result.unit ? { unit: result.unit } : {}),
          schema: result.schema,
          source: result.source,
          fetchedAt: result.fetchedAt,
          rowCount: scopedRows.length,
          rows: scopedRows,
          ...(result.skippedOtherUnit
            ? {
                skippedOtherUnit: result.skippedOtherUnit,
                skippedOtherUnitLabel: result.skippedOtherUnitLabel,
              }
            : {}),
          ...(scopedSegNorm ? { seguradorasNormalized: scopedSegNorm } : {}),
          ...(scopedSegCand ? { seguradorasCandidates: scopedSegCand } : {}),
          ...(scopedRelRows ? { relatorioRows: scopedRelRows } : {}),
          // relatorioKpis omitido para consultores para não expor totais globais da equipe
          tokenRotated: Boolean(result.tokenRotated),
          retryAttempted: Boolean(result.retryAttempted),
          payloadSent: result.payloadSent,
          snapshot: safeSnapshot,
        });
        return;
      }

      res.status(200).json({
        ok: true,
        context: result.context,
        ...(result.unit ? { unit: result.unit } : {}),
        schema: result.schema,
        source: result.source,
        fetchedAt: result.fetchedAt,
        rowCount: result.rowCount,
        rows: result.rows,
        ...(result.skippedOtherUnit
          ? {
              skippedOtherUnit: result.skippedOtherUnit,
              skippedOtherUnitLabel: result.skippedOtherUnitLabel,
            }
          : {}),
        ...(result.seguradorasNormalized
          ? { seguradorasNormalized: result.seguradorasNormalized }
          : {}),
        ...(result.seguradorasCandidates
          ? { seguradorasCandidates: result.seguradorasCandidates }
          : {}),
        ...(result.relatorioRows ? { relatorioRows: result.relatorioRows } : {}),
        ...(result.relatorioKpis ? { relatorioKpis: result.relatorioKpis } : {}),
        tokenRotated: Boolean(result.tokenRotated),
        retryAttempted: Boolean(result.retryAttempted),
        payloadSent: result.payloadSent,
        snapshot: result.snapshot ?? null,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Erro interno inesperado.';
      console.error(`Error in /api/mw/${context}:`, errMsg);
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({
        ok: false,
        code: 'MICROWORK_ERROR',
        context,
        error: `Falha no agente intermediário MicroWork (${context}): ${errMsg}`,
      });
    }
  };
}

// Rotas internas autenticadas por chave do Gestor (ou sessão) para o agente intermediário MicroWork
app.get('/api/mw/box', requireGestorAgentAuth, createMwAgentRouteHandler('box'));
app.post('/api/mw/box', requireGestorAgentAuth, requireNotMecanicoWrite, createMwAgentRouteHandler('box'));
app.get('/api/mw/relatorio', requireGestorAgentAuth, createMwAgentRouteHandler('relatorio'));
app.post('/api/mw/relatorio', requireGestorAgentAuth, requireNotMecanicoWrite, createMwAgentRouteHandler('relatorio'));
app.get('/api/mw/seguradoras', requireGestorAgentAuth, createMwAgentRouteHandler('seguradoras'));
app.post('/api/mw/seguradoras', requireGestorAgentAuth, requireNotMecanicoWrite, createMwAgentRouteHandler('seguradoras'));

// Fallback CORS seguro no backend para a Edge Function sync-box
let cachedBoxFallbackConfig: { syncUrl: string; anonKey: string } | null = null;
function getBoxFallbackConfig(): { syncUrl: string; anonKey: string } {
  if (cachedBoxFallbackConfig) return cachedBoxFallbackConfig;
  const configPath = path.join(process.cwd(), 'box-sync-config.json');
  let fileSyncUrl = '';
  let fileAnonKey = '';
  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
        syncUrl?: unknown;
        anonKey?: unknown;
      };
      if (typeof parsed.syncUrl === 'string') fileSyncUrl = parsed.syncUrl.trim();
      if (typeof parsed.anonKey === 'string') fileAnonKey = parsed.anonKey.trim();
    } catch {
      // Fallback para variáveis de ambiente
    }
  }
  const syncUrl = process.env.BOX_SYNC_URL?.trim() || fileSyncUrl;
  const anonKey = process.env.BOX_SYNC_ANON_KEY?.trim() || fileAnonKey;
  if (!syncUrl || !anonKey) {
    throw new Error('Configuração de fallback sync-box ausente no servidor.');
  }
  const parsedUrl = new URL(syncUrl);
  if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname.endsWith('.supabase.co')) {
    throw new Error('URL de fallback sync-box inválida.');
  }
  cachedBoxFallbackConfig = { syncUrl: parsedUrl.toString(), anonKey };
  return cachedBoxFallbackConfig;
}

app.post('/api/box/sync-fallback', requirePanelOrStaffAuth, requireNotMecanicoWrite, async (req, res) => {
  try {
    const triggerType = req.body?.trigger_type === 'manual' ? 'manual' : 'automatic';
    const { syncUrl, anonKey } = getBoxFallbackConfig();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    let upstreamRes: globalThis.Response;
    try {
      upstreamRes = await fetch(syncUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
        body: JSON.stringify({
          action: 'sync',
          trigger_type: triggerType,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    const rawText = await upstreamRes.text();
    const contentType = upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8';
    res.setHeader('Cache-Control', 'no-store');
    res.status(upstreamRes.status).type(contentType).send(rawText);
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    console.error(
      'Error in POST /api/box/sync-fallback:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    res.status(isTimeout ? 504 : 502).json({
      error: isTimeout
        ? 'Tempo limite excedido ao consultar a função de fallback do BOX.'
        : 'Falha ao conectar com a função de fallback do BOX.',
    });
  }
});

function resolveAnalyticsPeriodStart(period: AnalyticsPeriod): Date | null {
  const now = new Date();
  if (period === 'today') {
    // Midnight in America/Bahia (UTC-3)
    const bahiaOffsetMs = 3 * 60 * 60 * 1000;
    const bahiaNow = new Date(now.getTime() - bahiaOffsetMs);
    const midnightUtcMs =
      Date.UTC(bahiaNow.getUTCFullYear(), bahiaNow.getUTCMonth(), bahiaNow.getUTCDate()) +
      bahiaOffsetMs;
    return new Date(midnightUtcMs);
  }
  if (period === '7d') {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  }
  if (period === '30d') {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }
  return null;
}

app.get('/api/admin/analytics/clicks', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  try {
    const rawPeriod = typeof req.query.period === 'string' ? req.query.period.trim() : '30d';
    const period: AnalyticsPeriod =
      rawPeriod === 'today' || rawPeriod === '7d' || rawPeriod === '30d' || rawPeriod === 'all'
        ? rawPeriod
        : '30d';
    const channelFilter =
      typeof req.query.channel === 'string' ? req.query.channel.trim() : 'all';
    const rawModelId =
      typeof req.query.modelId === 'string' ? Number(req.query.modelId.trim()) : NaN;
    const modelIdFilter = Number.isInteger(rawModelId) && rawModelId > 0 ? rawModelId : null;

    const startDate = resolveAnalyticsPeriodStart(period);
    const [dbRows, trackingConfig, seo] = await Promise.all([
      startDate
        ? db
            .select()
            .from(analyticsEvents)
            .where(gte(analyticsEvents.createdAt, startDate))
            .orderBy(desc(analyticsEvents.createdAt))
            .limit(10000)
        : db
            .select()
            .from(analyticsEvents)
            .orderBy(desc(analyticsEvents.createdAt))
            .limit(10000),
      getPublicTrackingConfig(),
      getSeoSettings(),
    ]);

    const normalized = dbRows.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      eventType: r.eventType as AnalyticsEventType,
      modelId: r.modelId ?? null,
      modelName: r.modelName,
      revisionNumber: r.revisionNumber ?? null,
      channel: r.channel,
      utmSource: r.utmSource,
      utmMedium: r.utmMedium,
      utmCampaign: r.utmCampaign,
      utmContent: r.utmContent,
      referrerHost: r.referrerHost,
      pagePath: r.pagePath,
      createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
    }));

    const dashboard = aggregateAnalyticsDashboard(normalized, {
      period,
      channelFilter,
      modelIdFilter,
    });

    const externalStatus = resolveExternalTelemetryStatus(seo, trackingConfig);
    dashboard.telemetryStatus = {
      externalActive: externalStatus.externalActive,
      activeProviders: externalStatus.activeProviders,
      providers: externalStatus.providers,
      gestorExcluded: true,
    };

    res.setHeader('Cache-Control', 'no-store');
    res.json(dashboard);
  } catch (err) {
    console.error('Error in GET /api/admin/analytics/clicks:', err);
    res.status(500).json({ error: 'Falha ao carregar relatório de cliques e origem.' });
  }
});

app.delete('/api/admin/analytics/clicks', requireAuth, requireAdminOnly, async (_req: AuthRequest, res: Response) => {
  try {
    await db.delete(analyticsEvents);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  } catch (err) {
    console.error('Error in DELETE /api/admin/analytics/clicks:', err);
    res.status(500).json({ error: 'Falha ao limpar registros de cliques e origem.' });
  }
});

// Admin Bootstrap
app.get('/api/admin/bootstrap', requireAuth, requireAdminOnly, async (_req: AuthRequest, res: Response) => {
  try {
    const [
      modelRows,
      segmentRows,
      revisionTabRows,
      partRows,
      revisionPartRows,
      revisionTmoRows,
      faqRows,
      seo,
      lastPriceSync,
      lastPriceSyncLogRaw,
      mapsRow,
      mwRow,
      customRow,
      trackingPixels,
      cloudSync,
      calculatorSettings,
      panelModules,
    ] = await Promise.all([
      listAllModelsOrdered(),
      listSegmentsOrdered(false),
      listRevisionTabsOrdered(false),
      listPartsOrdered(true),
      listRevisionPartsOrdered(),
      listRevisionTmoOrdered(),
      listFaqsOrdered(),
      getSeoSettings(),
      getLastPriceSync(),
      getSettingValue('last_price_sync_log'),
      getIntegrationRow('google_maps'),
      getIntegrationRow('microwork'),
      getIntegrationRow('custom_integrations'),
      getAdminTrackingPixelsConfig(),
      getCloudSyncConfig(),
      getCalculatorSettings(),
      getAdminPanelModulesConfig(),
    ]);

    const mapsCfg = mapsRow ? JSON.parse(mapsRow.configJson) : { custom_api_key: '' };
    let mwCfg: Record<string, unknown> = {};
    if (mwRow?.configJson) {
      try {
        mwCfg = JSON.parse(mwRow.configJson) as Record<string, unknown>;
      } catch {
        mwCfg = {};
      }
    }
    let normalizedMwEndpoint = DEFAULT_MICROWORK_BASE_URL;
    try {
      normalizedMwEndpoint = normalizeMicroWorkBaseUrl(
        typeof mwCfg.endpoint_url === 'string' ? mwCfg.endpoint_url : DEFAULT_MICROWORK_BASE_URL
      );
    } catch {
      normalizedMwEndpoint =
        typeof mwCfg.endpoint_url === 'string' && mwCfg.endpoint_url.trim()
          ? mwCfg.endpoint_url.trim()
          : DEFAULT_MICROWORK_BASE_URL;
    }
    const effectiveToken = normalizeBearerToken(
      mwRow?.secretValue || process.env.MICROWORK_TOKEN || ''
    );
    const customIntegrations = customRow ? JSON.parse(customRow.configJson) : [];

    let lastPriceSyncLog: Record<string, unknown> | null = null;
    if (lastPriceSyncLogRaw) {
      try {
        const parsedLog = JSON.parse(lastPriceSyncLogRaw) as Record<string, unknown> | null;
        if (parsedLog && typeof parsedLog === 'object') {
          lastPriceSyncLog = {
            success: Boolean(parsedLog.success),
            timestamp: typeof parsedLog.timestamp === 'string' ? parsedLog.timestamp : '',
            updatedCount: Number(parsedLog.updatedCount || 0),
            preservedCount: Number(parsedLog.preservedCount || 0),
            manualCount: Number(parsedLog.manualCount || 0),
            contingencyCount: Number(parsedLog.contingencyCount || 0),
            contingencyCodes: Array.isArray(parsedLog.contingencyCodes)
              ? parsedLog.contingencyCodes.map((c) => String(c))
              : [],
            updatedCodes: Array.isArray(parsedLog.updatedCodes)
              ? parsedLog.updatedCodes.map((c) => String(c))
              : [],
            notFoundCodes: Array.isArray(parsedLog.notFoundCodes)
              ? parsedLog.notFoundCodes.map((c) => String(c))
              : [],
            companyNotFoundCodes: Array.isArray(parsedLog.companyNotFoundCodes)
              ? parsedLog.companyNotFoundCodes.map((c) => String(c))
              : [],
            zeroOrNullCodes: Array.isArray(parsedLog.zeroOrNullCodes)
              ? parsedLog.zeroOrNullCodes.map((c) => String(c))
              : [],
            errorDetails: Array.isArray(parsedLog.errorDetails)
              ? parsedLog.errorDetails
                  .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
                  .map((e) => ({
                    code: String(e.code || ''),
                    detail: String(e.detail || ''),
                  }))
              : [],
            message: typeof parsedLog.message === 'string' ? parsedLog.message : '',
          };
        }
      } catch {
        lastPriceSyncLog = null;
      }
    }

    res.json({
      models: modelRows.map(formatModelRow),
      segments: segmentRows.map(formatSegmentRow),
      revision_tabs: revisionTabRows.map(formatRevisionTabRow),
      parts: partRows.map(formatPartRow),
      revision_parts: revisionPartRows.map(formatRevisionPartRow),
      revision_tmo: revisionTmoRows.map(formatRevisionTmoRow),
      model_templates: UPCOMING_APRIL_2026_MODEL_TEMPLATES,
      faqs: faqRows.map(formatFaqRow),
      seo,
      last_price_sync: lastPriceSync,
      last_price_sync_log: lastPriceSyncLog,
      calculator_settings: calculatorSettings,
      integrations: {
        google_maps: {
          active: mapsRow ? Boolean(mapsRow.active) : true,
          custom_api_key: mapsCfg.custom_api_key || '',
        },
        microwork: {
          auto_sync_enabled: Boolean(mwCfg.auto_sync_enabled ?? true),
          update_mode: mwCfg.update_mode === 'manual' ? 'manual' : 'auto_api',
          endpoint_url: normalizedMwEndpoint,
          schema: normalizeMicroWorkSchema(
            typeof mwCfg.schema === 'string' ? mwCfg.schema : DEFAULT_MICROWORK_SCHEMA
          ),
          company_id: normalizeMicroWorkCompanyId(
            mwCfg.company_id as string | number | undefined
          ),
          has_token: Boolean(effectiveToken),
          token_masked: maskSecret(effectiveToken),
          frequency: mwCfg.frequency === 'daily' ? 'daily' : 'weekly',
          last_sync_at:
            typeof mwCfg.last_sync_at === 'string' && mwCfg.last_sync_at
              ? mwCfg.last_sync_at
              : lastPriceSync,
          last_sync_result:
            typeof mwCfg.last_sync_result === 'string' && mwCfg.last_sync_result
              ? mwCfg.last_sync_result
              : 'Pronto',
        },
        custom_integrations: customIntegrations,
        tracking_pixels: trackingPixels,
        cloud_sync: cloudSync,
      },
      panel_modules: panelModules,
    });
  } catch (err) {
    console.error('Error in /api/admin/bootstrap:', err);
    res.status(500).json({ error: 'Falha ao carregar os dados administrativos.' });
  }
});

// Aba 1: Revisões (update model + revision parts + optional TMO)
app.put(
  '/api/admin/revisions/:modelId/:revisionNumber',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    const modelId = Number(req.params.modelId);
    const revisionNumber = Number(req.params.revisionNumber);
    const { items, tmo_hours } = req.body as {
      items: Array<{ part_code: string; quantity: number }>;
      tmo_hours?: number | string | null;
    };

    if (!Number.isFinite(modelId) || !Number.isFinite(revisionNumber) || !Array.isArray(items)) {
      res.status(400).json({ error: 'Dados inválidos.' });
      return;
    }

    const hasTmoField = tmo_hours !== undefined;
    const parsedTmo = hasTmoField ? parseOptionalTmoHours(tmo_hours) : null;
    if (
      hasTmoField &&
      tmo_hours !== null &&
      tmo_hours !== '' &&
      parsedTmo === null
    ) {
      res.status(400).json({ error: 'Informe um valor válido de TMO em horas (>= 0).' });
      return;
    }

    try {
      await ensureDatabaseSeeded();
      await db.transaction(async (tx) => {
        await tx
          .delete(revisionParts)
          .where(
            and(
              eq(revisionParts.modelId, modelId),
              eq(revisionParts.revisionNumber, revisionNumber)
            )
          );
        const rows = deduplicateRevisionItems(
          items
            .filter((item) => item.part_code && Number(item.quantity) > 0)
            .map((item) => ({
              modelId,
              revisionNumber,
              partCode: item.part_code,
              part_code: item.part_code,
              quantity: Number(item.quantity),
            }))
        ).map(({ modelId: mId, revisionNumber: revNum, partCode, quantity }) => ({
          modelId: mId,
          revisionNumber: revNum,
          partCode,
          quantity,
        }));
        if (rows.length > 0) {
          await tx.insert(revisionParts).values(rows);
        }

        if (hasTmoField) {
          if (parsedTmo === null) {
            await tx
              .delete(revisionTmo)
              .where(
                and(
                  eq(revisionTmo.modelId, modelId),
                  eq(revisionTmo.revisionNumber, revisionNumber)
                )
              );
          } else {
            await tx
              .insert(revisionTmo)
              .values({
                modelId,
                revisionNumber,
                tmoHours: parsedTmo,
              })
              .onConflictDoUpdate({
                target: [revisionTmo.modelId, revisionTmo.revisionNumber],
                set: { tmoHours: parsedTmo },
              });
          }
        }
      });

      const [updated, tmoRow] = await Promise.all([
        db
          .select()
          .from(revisionParts)
          .where(
            and(
              eq(revisionParts.modelId, modelId),
              eq(revisionParts.revisionNumber, revisionNumber)
            )
          )
          .orderBy(asc(revisionParts.id)),
        db
          .select()
          .from(revisionTmo)
          .where(
            and(
              eq(revisionTmo.modelId, modelId),
              eq(revisionTmo.revisionNumber, revisionNumber)
            )
          ),
      ]);

      res.json({
        ok: true,
        items: updated.map(formatRevisionPartRow),
        tmo_hours: tmoRow[0] ? Number(tmoRow[0].tmoHours) : null,
      });
    } catch (err) {
      console.error('Error updating revision parts:', err);
      res.status(500).json({ error: 'Falha ao salvar itens da revisão.' });
    }
  }
);

app.put(
  '/api/admin/tmo/batch',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    const { entries } = req.body as {
      entries?: Array<{
        model_id?: number;
        revision_number?: number;
        tmo_hours?: number | string | null;
      }>;
    };

    if (!Array.isArray(entries)) {
      res.status(400).json({ error: 'Lista de TMOs inválida.' });
      return;
    }

    try {
      await ensureDatabaseSeeded();
      await db.transaction(async (tx) => {
        for (const entry of entries) {
          const modelId = Number(entry.model_id);
          const revisionNumber = Number(entry.revision_number);
          if (
            !Number.isFinite(modelId) ||
            modelId <= 0 ||
            !Number.isFinite(revisionNumber) ||
            revisionNumber < 1 ||
            revisionNumber > 7
          ) {
            continue;
          }
          const parsed = parseOptionalTmoHours(entry.tmo_hours);
          if (parsed === null) {
            await tx
              .delete(revisionTmo)
              .where(
                and(
                  eq(revisionTmo.modelId, modelId),
                  eq(revisionTmo.revisionNumber, revisionNumber)
                )
              );
          } else {
            await tx
              .insert(revisionTmo)
              .values({
                modelId,
                revisionNumber,
                tmoHours: parsed,
              })
              .onConflictDoUpdate({
                target: [revisionTmo.modelId, revisionTmo.revisionNumber],
                set: { tmoHours: parsed },
              });
          }
        }
      });

      const updatedTmo = await listRevisionTmoOrdered();
      res.json({ ok: true, revision_tmo: updatedTmo.map(formatRevisionTmoRow) });
    } catch (err) {
      console.error('Error batch updating TMO:', err);
      res.status(500).json({ error: 'Falha ao salvar TMOs em lote.' });
    }
  }
);

app.put(
  '/api/admin/tmo/:modelId/:revisionNumber',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    const modelId = Number(req.params.modelId);
    const revisionNumber = Number(req.params.revisionNumber);
    const { tmo_hours } = req.body as { tmo_hours?: number | string | null };

    if (
      !Number.isFinite(modelId) ||
      modelId <= 0 ||
      !Number.isFinite(revisionNumber) ||
      revisionNumber < 1 ||
      revisionNumber > 7
    ) {
      res.status(400).json({ error: 'Modelo ou revisão inválido.' });
      return;
    }

    const parsed = parseOptionalTmoHours(tmo_hours);
    if (tmo_hours !== null && tmo_hours !== undefined && tmo_hours !== '' && parsed === null) {
      res.status(400).json({ error: 'Informe um TMO válido em horas (>= 0).' });
      return;
    }

    try {
      await ensureDatabaseSeeded();
      if (parsed === null) {
        await db
          .delete(revisionTmo)
          .where(
            and(
              eq(revisionTmo.modelId, modelId),
              eq(revisionTmo.revisionNumber, revisionNumber)
            )
          );
      } else {
        await db
          .insert(revisionTmo)
          .values({
            modelId,
            revisionNumber,
            tmoHours: parsed,
          })
          .onConflictDoUpdate({
            target: [revisionTmo.modelId, revisionTmo.revisionNumber],
            set: { tmoHours: parsed },
          });
      }
      res.json({ ok: true, model_id: modelId, revision_number: revisionNumber, tmo_hours: parsed });
    } catch (err) {
      console.error('Error updating single TMO:', err);
      res.status(500).json({ error: 'Falha ao salvar TMO da revisão.' });
    }
  }
);

app.delete(
  '/api/admin/revisions/:modelId/:revisionNumber/parts',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    const modelId = Number(req.params.modelId);
    const revisionNumber = Number(req.params.revisionNumber);
    if (
      !Number.isFinite(modelId) ||
      modelId <= 0 ||
      !Number.isFinite(revisionNumber) ||
      revisionNumber < 1 ||
      revisionNumber > 7
    ) {
      res.status(400).json({ error: 'Modelo ou revisão inválido.' });
      return;
    }

    try {
      await ensureDatabaseSeeded();
      const deleted = await db
        .delete(revisionParts)
        .where(
          and(
            eq(revisionParts.modelId, modelId),
            eq(revisionParts.revisionNumber, revisionNumber)
          )
        )
        .returning({ id: revisionParts.id });

      res.json({ ok: true, deleted_count: deleted.length });
    } catch (err) {
      console.error('Error clearing model revision parts:', err);
      res.status(500).json({ error: 'Falha ao excluir peças deste modelo na revisão.' });
    }
  }
);

app.delete(
  '/api/admin/revisions/by-revision/:revisionNumber/parts',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    const revisionNumber = Number(req.params.revisionNumber);
    if (!Number.isFinite(revisionNumber) || revisionNumber < 1 || revisionNumber > 7) {
      res.status(400).json({ error: 'Número de revisão inválido.' });
      return;
    }

    try {
      await ensureDatabaseSeeded();
      const deleted = await db
        .delete(revisionParts)
        .where(eq(revisionParts.revisionNumber, revisionNumber))
        .returning({ id: revisionParts.id });

      res.json({ ok: true, revision_number: revisionNumber, deleted_count: deleted.length });
    } catch (err) {
      console.error('Error clearing all models revision parts:', err);
      res.status(500).json({ error: 'Falha ao excluir peças de todos os modelos nesta revisão.' });
    }
  }
);

app.post('/api/admin/revisions/clone', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const { source_revision, target_revision } = req.body as {
    source_revision?: number;
    target_revision?: number;
  };
  const src = Number(source_revision);
  const tgt = Number(target_revision);

  if (!Number.isFinite(src) || !Number.isFinite(tgt) || src === tgt) {
    res.status(400).json({ error: 'Selecione uma revisão de origem diferente da revisão atual.' });
    return;
  }

  try {
    await ensureDatabaseSeeded();
    const [sourceItems, sourceTmo] = await Promise.all([
      db
        .select({
          modelId: revisionParts.modelId,
          partCode: revisionParts.partCode,
          quantity: revisionParts.quantity,
        })
        .from(revisionParts)
        .where(eq(revisionParts.revisionNumber, src))
        .orderBy(asc(revisionParts.id)),
      db
        .select({
          modelId: revisionTmo.modelId,
          tmoHours: revisionTmo.tmoHours,
        })
        .from(revisionTmo)
        .where(eq(revisionTmo.revisionNumber, src)),
    ]);

    await db.transaction(async (tx) => {
      await tx.delete(revisionParts).where(eq(revisionParts.revisionNumber, tgt));
      const rows = sourceItems.map((item) => ({
        modelId: item.modelId,
        revisionNumber: tgt,
        partCode: item.partCode,
        quantity: item.quantity,
      }));
      for (let i = 0; i < rows.length; i += 400) {
        await tx.insert(revisionParts).values(rows.slice(i, i + 400));
      }

      await tx.delete(revisionTmo).where(eq(revisionTmo.revisionNumber, tgt));
      if (sourceTmo.length > 0) {
        const tmoRows = sourceTmo.map((t) => ({
          modelId: t.modelId,
          revisionNumber: tgt,
          tmoHours: t.tmoHours,
        }));
        for (let i = 0; i < tmoRows.length; i += 400) {
          await tx.insert(revisionTmo).values(tmoRows.slice(i, i + 400));
        }
      }
    });

    res.json({
      ok: true,
      copied_count: sourceItems.length,
      copied_tmo_count: sourceTmo.length,
      source_revision: src,
      target_revision: tgt,
    });
  } catch (err) {
    console.error('Error cloning revision:', err);
    res.status(500).json({ error: 'Falha ao clonar revisão.' });
  }
});

// Aba 2: Preços e Peças
app.post('/api/admin/parts', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const {
    code,
    description,
    unit,
    default_qty,
    price,
    manual_fallback_price,
    mode,
    is_optional,
    descricao_recomendacao,
  } = req.body as {
    code?: string;
    description?: string;
    unit?: string;
    default_qty?: number;
    price?: number;
    manual_fallback_price?: number | null;
    mode?: string;
    is_optional?: boolean;
    descricao_recomendacao?: string;
  };

  if (!code?.trim() || !description?.trim()) {
    res.status(400).json({ error: 'Código Honda e Descrição são obrigatórios.' });
    return;
  }

  try {
    await ensureDatabaseSeeded();
    const nowIso = new Date().toISOString();
    const cleanCode = code.trim();
    const existing = await db.select({ code: parts.code }).from(parts).where(eq(parts.code, cleanCode));
    if (existing.length > 0) {
      res.status(409).json({ error: 'Já existe uma peça cadastrada com este código.' });
      return;
    }

    const numPrice = Math.max(0, Number(price || 0) || 0);
    const parsedExplicitFallback =
      manual_fallback_price !== null &&
      manual_fallback_price !== undefined &&
      Number.isFinite(Number(manual_fallback_price)) &&
      Number(manual_fallback_price) > 0
        ? Number(manual_fallback_price)
        : null;
    const effectiveFallback = parsedExplicitFallback ?? (numPrice > 0 ? numPrice : null);
    const partMode = mode === 'manual' ? 'manual' : 'auto';
    const status =
      partMode === 'manual'
        ? 'Manual'
        : effectiveFallback !== null
          ? 'Contingência inicial salva (aguardando sync)'
          : 'Aguardando sync';
    const cleanUnit = (unit || 'UN').trim().toUpperCase().slice(0, 16) || 'UN';
    const cleanDescRecomendacao =
      typeof descricao_recomendacao === 'string'
        ? descricao_recomendacao.trim().slice(0, 600)
        : '';

    const [created] = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(parts)
        .values({
          code: cleanCode,
          description: description.trim(),
          unit: cleanUnit,
          defaultQty: Number(default_qty || (cleanUnit === 'ML' ? 1000 : 1)),
          price: numPrice,
          mode: partMode,
          isOptional: is_optional ? 1 : 0,
          descricaoRecomendacao: cleanDescRecomendacao,
          microworkPrice: null,
          manualFallbackPrice: effectiveFallback,
          manualFallbackUpdatedAt: effectiveFallback !== null ? nowIso : null,
          syncStatus: status,
          updatedAt: nowIso,
        })
        .returning();

      await tx.insert(partPrices).values({
        partCode: cleanCode,
        price: numPrice,
        updatedAt: nowIso,
        source: 'manual_create',
      });

      return inserted;
    });

    res.json({ part: formatPartRow(created) });
  } catch (err) {
    console.error('Error creating part:', err);
    res.status(500).json({ error: 'Falha ao cadastrar peça.' });
  }
});

app.put('/api/admin/parts/batch', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const { changes } = req.body as {
    changes: Array<{
      original_code: string;
      code: string;
      description: string;
      unit: string;
      price: number;
      manual_fallback_price?: number | null;
      apply_contingency?: boolean;
      mode: 'auto' | 'manual';
      is_optional: boolean;
      descricao_recomendacao?: string;
    }>;
  };

  if (!Array.isArray(changes)) {
    res.status(400).json({ error: 'Lista de alterações inválida.' });
    return;
  }

  try {
    await ensureDatabaseSeeded();
    const nowIso = new Date().toISOString();

    await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(parts);
      const existingByCode = new Map(existingRows.map((row) => [row.code, row]));

      for (const c of changes) {
        const nextCode = c.code.trim();
        const origCode = c.original_code.trim();
        if (!nextCode || !origCode) continue;

        const oldPart = existingByCode.get(origCode);
        const cleanUnit = (c.unit || 'UN').trim().toUpperCase().slice(0, 16) || 'UN';
        const nextMode = c.mode === 'manual' ? 'manual' : 'auto';

        const requestedPrice = Math.max(0, Number(c.price || 0) || 0);
        const oldFallback =
          oldPart?.manualFallbackPrice !== null && oldPart?.manualFallbackPrice !== undefined
            ? Number(oldPart.manualFallbackPrice)
            : null;

        let nextFallback: number | null = oldFallback;
        if (c.manual_fallback_price !== undefined) {
          const parsedFallback = Number(c.manual_fallback_price);
          nextFallback =
            c.manual_fallback_price !== null &&
            Number.isFinite(parsedFallback) &&
            parsedFallback > 0
              ? parsedFallback
              : null;
        }
        if (nextFallback === null) {
          if (requestedPrice > 0) {
            nextFallback = requestedPrice;
          } else if (
            oldPart?.microworkPrice !== null &&
            oldPart?.microworkPrice !== undefined &&
            Number(oldPart.microworkPrice) > 0
          ) {
            nextFallback = Number(oldPart.microworkPrice);
          }
        }

        const fallbackChanged = nextFallback !== oldFallback;
        const nextFallbackUpdatedAt = fallbackChanged
          ? nextFallback !== null
            ? nowIso
            : null
          : oldPart?.manualFallbackUpdatedAt ?? (nextFallback !== null ? nowIso : null);

        let effectivePrice = requestedPrice;
        let nextStatus = oldPart?.syncStatus || 'Atualizado no Gestor';

        if (c.apply_contingency && nextFallback !== null && nextFallback > 0) {
          effectivePrice = nextFallback;
          nextStatus = 'Contingência (preço manual aplicado)';
        } else if (nextMode === 'manual') {
          nextStatus = 'Manual';
        } else if (
          !oldPart ||
          oldPart.mode !== nextMode ||
          Math.abs(Number(oldPart.price) - effectivePrice) > 0.0001
        ) {
          nextStatus = 'Atualizado no Gestor';
        }

        const cleanDescRecomendacao =
          c.descricao_recomendacao !== undefined
            ? String(c.descricao_recomendacao || '').trim().slice(0, 600)
            : oldPart?.descricaoRecomendacao || '';

        if (nextCode !== origCode) {
          const linkedRevParts = await tx
            .select()
            .from(revisionParts)
            .where(eq(revisionParts.partCode, origCode));
          if (oldPart) {
            await tx.insert(parts).values({
              code: nextCode,
              description: c.description.trim(),
              unit: cleanUnit,
              defaultQty: oldPart.defaultQty,
              price: effectivePrice,
              mode: nextMode,
              isOptional: c.is_optional ? 1 : 0,
              descricaoRecomendacao: cleanDescRecomendacao,
              microworkPrice: oldPart.microworkPrice,
              manualFallbackPrice: nextFallback,
              manualFallbackUpdatedAt: nextFallbackUpdatedAt,
              syncStatus: nextStatus,
              updatedAt: nowIso,
            });
            for (const rp of linkedRevParts) {
              await tx
                .update(revisionParts)
                .set({ partCode: nextCode })
                .where(eq(revisionParts.id, rp.id));
            }
            await tx.delete(parts).where(eq(parts.code, origCode));
          }
        } else {
          await tx
            .update(parts)
            .set({
              description: c.description.trim(),
              unit: cleanUnit,
              price: effectivePrice,
              mode: nextMode,
              isOptional: c.is_optional ? 1 : 0,
              descricaoRecomendacao: cleanDescRecomendacao,
              manualFallbackPrice: nextFallback,
              manualFallbackUpdatedAt: nextFallbackUpdatedAt,
              syncStatus: nextStatus,
              updatedAt: nowIso,
            })
            .where(eq(parts.code, origCode));
        }

        if (!oldPart || Math.abs(Number(oldPart.price) - effectivePrice) > 0.0001) {
          await tx.insert(partPrices).values({
            partCode: nextCode,
            price: effectivePrice,
            updatedAt: nowIso,
            source: c.apply_contingency ? 'contingency_manual' : 'gestor_edit',
          });
        }
      }
    });

    const partRows = await listPartsOrdered(true);
    res.json({ ok: true, parts: partRows.map(formatPartRow) });
  } catch (err) {
    console.error('Error updating parts batch:', err);
    res.status(500).json({ error: 'Falha ao atualizar peças em lote.' });
  }
});

app.delete('/api/admin/parts/:code', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  try {
    await ensureDatabaseSeeded();
    const code = decodeURIComponent(req.params.code);
    await db.delete(parts).where(eq(parts.code, code));
    res.json({ ok: true });
  } catch (err) {
    console.error('Error deleting part:', err);
    res.status(500).json({ error: 'Falha ao remover peça.' });
  }
});

app.post('/api/admin/prices/sync', requireAuth, requireAdminOnly, async (_req: AuthRequest, res: Response) => {
  try {
    const result = await syncMicroWorkPrices(true);
    const partRows = await listPartsOrdered(true);
    res.json({ result, parts: partRows.map(formatPartRow) });
  } catch (err) {
    console.error('Error syncing prices:', err);
    const errMsg =
      err instanceof Error && err.message
        ? `Falha ao sincronizar preços com o ERP MicroWork: ${err.message}`
        : 'Falha ao sincronizar preços com o ERP MicroWork.';
    res.status(500).json({
      error: errMsg,
      result: {
        success: false,
        timestamp: new Date().toISOString(),
        updatedCount: 0,
        preservedCount: 0,
        message: errMsg,
      },
    });
  }
});

// Aba 3: Modelos e Fotos
app.get('/api/admin/model-templates', requireAuth, requireAdminOnly, (_req: AuthRequest, res: Response) => {
  res.json({ templates: UPCOMING_APRIL_2026_MODEL_TEMPLATES });
});

app.post('/api/admin/models', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const {
    name,
    segment_slug,
    image_url,
    modelo_3d_url,
    imagens_360,
    hidden,
    labor_price,
    oil_liters,
    oil_sale_mode,
    free_first_two_labor,
    template_key,
    tmo_by_revision,
  } = req.body as {
    name?: string;
    segment_slug?: string;
    image_url?: string;
    modelo_3d_url?: string;
    imagens_360?: string[] | string;
    hidden?: boolean;
    labor_price?: number | null;
    oil_liters?: number | string | null;
    oil_sale_mode?: string;
    free_first_two_labor?: boolean;
    template_key?: string;
    tmo_by_revision?: number[];
  };
  if (!name?.trim()) {
    res.status(400).json({ error: 'Nome do modelo é obrigatório.' });
    return;
  }
  if (!isValidModel3dInput(modelo_3d_url)) {
    res.status(400).json({
      error: 'Link do modelo 3D inválido. Use uma URL http(s), embed iframe ou caminho relativo.',
    });
    return;
  }
  if (!isValidModel360Input(imagens_360)) {
    res.status(400).json({
      error: 'Lista de imagens 360° contém URL inválida. Use apenas caminhos /uploads/... ou URLs http(s).',
    });
    return;
  }

  try {
    await ensureDatabaseSeeded();
    const [{ maxSort }] = await db
      .select({ maxSort: max(models.sortOrder) })
      .from(models);

    const matchedTemplate = template_key
      ? UPCOMING_APRIL_2026_MODEL_TEMPLATES.find((t) => t.key === template_key)
      : undefined;

    const cleanName = name.trim();
    const cleanModel3dUrl = normalizeModel3dInput(
      modelo_3d_url !== undefined ? modelo_3d_url : matchedTemplate?.modelo_3d_url
    );
    const cleanImagens360 = serializeModel360Images(
      imagens_360 !== undefined ? imagens_360 : matchedTemplate?.imagens_360
    );
    const resolvedTmos =
      Array.isArray(tmo_by_revision) && tmo_by_revision.length > 0
        ? tmo_by_revision
        : matchedTemplate?.tmo_by_revision || getDefaultTmoByModelName(cleanName);

    const result = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(models)
        .values({
          name: cleanName,
          segmentSlug: segment_slug || matchedTemplate?.segment_slug || 'cub_scooter',
          imageUrl: image_url || matchedTemplate?.image_url || '',
          modelo3dUrl: cleanModel3dUrl,
          imagens360: cleanImagens360,
          hidden: hidden ? 1 : 0,
          sortOrder: Number(maxSort ?? 0) + 1,
          laborPrice: parseOptionalLaborPrice(labor_price),
          oilLiters: parseOptionalOilLiters(
            oil_liters !== undefined ? oil_liters : matchedTemplate?.oil_liters
          ),
          oilSaleMode: parseOilSaleMode(oil_sale_mode || matchedTemplate?.oil_sale_mode),
          freeFirstTwoLabor:
            typeof free_first_two_labor === 'boolean'
              ? free_first_two_labor
                ? 1
                : 0
              : defaultFreeFirstTwoLaborForModel(cleanName)
                ? 1
                : 0,
        })
        .returning();

      let createdTmos: Array<typeof revisionTmo.$inferSelect> = [];
      if (resolvedTmos && resolvedTmos.length > 0) {
        const tmoValues = resolvedTmos
          .slice(0, 7)
          .map((hours, idx) => ({
            modelId: created.id,
            revisionNumber: idx + 1,
            tmoHours: Number(hours),
          }))
          .filter((item) => Number.isFinite(item.tmoHours) && item.tmoHours >= 0);

        if (tmoValues.length > 0) {
          createdTmos = await tx
            .insert(revisionTmo)
            .values(tmoValues)
            .onConflictDoNothing()
            .returning();
        }
      }

      return { created, createdTmos };
    });

    res.json({
      model: formatModelRow(result.created),
      revision_tmo: result.createdTmos.map(formatRevisionTmoRow),
    });
  } catch (err) {
    console.error('Error creating model:', err);
    res.status(500).json({ error: 'Falha ao criar modelo.' });
  }
});

app.put('/api/admin/models/:id', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  const {
    name,
    segment_slug,
    image_url,
    modelo_3d_url,
    imagens_360,
    hidden,
    labor_price,
    oil_liters,
    oil_sale_mode,
    free_first_two_labor,
  } = req.body as {
    name: string;
    segment_slug: string;
    image_url: string;
    modelo_3d_url?: string;
    imagens_360?: string[] | string;
    hidden: boolean;
    labor_price?: number | null;
    oil_liters?: number | string | null;
    oil_sale_mode?: string;
    free_first_two_labor?: boolean;
  };
  if (!name?.trim()) {
    res.status(400).json({ error: 'Nome do modelo é obrigatório.' });
    return;
  }
  if (!isValidModel3dInput(modelo_3d_url)) {
    res.status(400).json({
      error: 'Link do modelo 3D inválido. Use uma URL http(s), embed iframe ou caminho relativo.',
    });
    return;
  }
  if (!isValidModel360Input(imagens_360)) {
    res.status(400).json({
      error: 'Lista de imagens 360° contém URL inválida. Use apenas caminhos /uploads/... ou URLs http(s).',
    });
    return;
  }

  try {
    await ensureDatabaseSeeded();
    const updatePayload: Partial<typeof models.$inferInsert> = {
      name: name.trim(),
      segmentSlug: segment_slug,
      imageUrl: image_url || '',
      hidden: hidden ? 1 : 0,
    };
    if (modelo_3d_url !== undefined) {
      updatePayload.modelo3dUrl = normalizeModel3dInput(modelo_3d_url);
    }
    if (imagens_360 !== undefined) {
      updatePayload.imagens360 = serializeModel360Images(imagens_360);
    }
    if (labor_price !== undefined) {
      updatePayload.laborPrice = parseOptionalLaborPrice(labor_price);
    }
    if (oil_liters !== undefined) {
      updatePayload.oilLiters = parseOptionalOilLiters(oil_liters);
    }
    if (oil_sale_mode !== undefined) {
      updatePayload.oilSaleMode = parseOilSaleMode(oil_sale_mode);
    }
    if (typeof free_first_two_labor === 'boolean') {
      updatePayload.freeFirstTwoLabor = free_first_two_labor ? 1 : 0;
    }

    const [updated] = await db
      .update(models)
      .set(updatePayload)
      .where(eq(models.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Modelo não encontrado.' });
      return;
    }

    res.json({ model: formatModelRow(updated) });
  } catch (err) {
    console.error('Error updating model:', err);
    res.status(500).json({ error: 'Falha ao atualizar modelo.' });
  }
});

app.put('/api/admin/models/:id/labor', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'ID de modelo inválido.' });
    return;
  }
  const { labor_price, free_first_two_labor } = req.body as {
    labor_price?: number | string | null;
    free_first_two_labor?: boolean;
  };
  const hasLaborPriceField = labor_price !== undefined;
  const parsedLabor =
    labor_price === null || labor_price === undefined || labor_price === ''
      ? null
      : Number(labor_price);
  if (hasLaborPriceField && parsedLabor !== null && (!Number.isFinite(parsedLabor) || parsedLabor < 0)) {
    res.status(400).json({ error: 'Informe um valor válido de mão de obra (>= 0).' });
    return;
  }

  const updateFields: Partial<typeof models.$inferInsert> = {};
  if (hasLaborPriceField) {
    updateFields.laborPrice = parsedLabor !== null ? Number(parsedLabor.toFixed(2)) : null;
  }
  if (typeof free_first_two_labor === 'boolean') {
    updateFields.freeFirstTwoLabor = free_first_two_labor ? 1 : 0;
  }

  if (Object.keys(updateFields).length === 0) {
    res.status(400).json({ error: 'Nenhuma alteração informada para mão de obra.' });
    return;
  }

  try {
    await ensureDatabaseSeeded();
    const [updated] = await db
      .update(models)
      .set(updateFields)
      .where(eq(models.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Modelo não encontrado.' });
      return;
    }

    res.json({ model: formatModelRow(updated) });
  } catch (err) {
    console.error('Error updating model labor price:', err);
    res.status(500).json({ error: 'Falha ao salvar valor de mão de obra.' });
  }
});

app.delete('/api/admin/models/:id/labor', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'ID de modelo inválido.' });
    return;
  }

  try {
    await ensureDatabaseSeeded();
    const [updated] = await db
      .update(models)
      .set({ laborPrice: null })
      .where(eq(models.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Modelo não encontrado.' });
      return;
    }

    res.json({ model: formatModelRow(updated) });
  } catch (err) {
    console.error('Error clearing model labor price:', err);
    res.status(500).json({ error: 'Falha ao remover valor de mão de obra.' });
  }
});

app.delete('/api/admin/models/:id', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  try {
    await ensureDatabaseSeeded();
    const id = Number(req.params.id);
    await db.delete(models).where(eq(models.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Error deleting model:', err);
    res.status(500).json({ error: 'Falha ao excluir modelo.' });
  }
});

// Aba 4: Perguntas Frequentes
app.put('/api/admin/faqs', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const { faqs: incomingFaqs } = req.body as {
    faqs: Array<{ id?: number; question: string; answer: string }>;
  };
  if (!Array.isArray(incomingFaqs)) {
    res.status(400).json({ error: 'Formato inválido.' });
    return;
  }

  try {
    await ensureDatabaseSeeded();
    await db.transaction(async (tx) => {
      await tx.delete(faqs);
      const rows = incomingFaqs
        .filter((f) => f.question.trim() || f.answer.trim())
        .map((f, idx) => ({
          question: f.question.trim(),
          answer: f.answer.trim(),
          sortOrder: idx + 1,
        }));
      if (rows.length > 0) {
        await tx.insert(faqs).values(rows);
      }
    });

    const updated = await listFaqsOrdered();
    res.json({ ok: true, faqs: updated.map(formatFaqRow) });
  } catch (err) {
    console.error('Error updating FAQs:', err);
    res.status(500).json({ error: 'Falha ao salvar perguntas frequentes.' });
  }
});

// Aba 5: Categorias e Abas
app.put('/api/admin/categories', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const { segments: incomingSegs, revision_tabs: incomingTabs } = req.body as {
    segments: Array<{ slug: string; name: string; visible: boolean }>;
    revision_tabs: Array<{
      revision_number: number;
      label: string;
      subtitle: string;
      visible: boolean;
    }>;
  };

  if (!Array.isArray(incomingSegs) || !Array.isArray(incomingTabs)) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }

  try {
    await ensureDatabaseSeeded();
    await db.transaction(async (tx) => {
      await tx.delete(segments);
      const segRows = incomingSegs
        .filter((s) => s.slug.trim() && s.name.trim())
        .map((s, idx) => ({
          slug: s.slug.trim(),
          name: s.name.trim(),
          visible: s.visible ? 1 : 0,
          sortOrder: idx + 1,
        }));
      if (segRows.length > 0) {
        await tx.insert(segments).values(segRows);
      }

      await tx.delete(revisionTabs);
      const tabRows = incomingTabs.map((t, idx) => ({
        revisionNumber: Number(t.revision_number),
        label: t.label.trim() || `${t.revision_number}ª Revisão`,
        subtitle: t.subtitle || '',
        visible: t.visible ? 1 : 0,
        sortOrder: idx + 1,
      }));
      if (tabRows.length > 0) {
        await tx.insert(revisionTabs).values(tabRows);
      }
    });

    const [updatedSegments, updatedTabs] = await Promise.all([
      listSegmentsOrdered(false),
      listRevisionTabsOrdered(false),
    ]);

    res.json({
      ok: true,
      segments: updatedSegments.map(formatSegmentRow),
      revision_tabs: updatedTabs.map(formatRevisionTabRow),
    });
  } catch (err) {
    console.error('Error updating categories:', err);
    res.status(500).json({ error: 'Falha ao salvar categorias e abas.' });
  }
});

// Aba 6: SEO & Identidade + Domínio Oficial
app.put('/api/admin/seo', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const seoPayload = req.body;
  if (!seoPayload || typeof seoPayload !== 'object') {
    res.status(400).json({ error: 'Configurações de SEO inválidas.' });
    return;
  }

  try {
    const currentSeo = await getSeoSettings();
    const incomingPixel = (seoPayload as { meta_pixel?: Record<string, unknown> }).meta_pixel;
    const incomingGoogleTag = (seoPayload as { google_tag?: Record<string, unknown> }).google_tag;
    const incomingTikTok = (seoPayload as { tiktok_pixel?: Record<string, unknown> }).tiktok_pixel;
    const incomingDomain = (seoPayload as { domain_config?: Record<string, unknown> })
      .domain_config;

    const normalizedDomain = normalizeDomainConfig(
      incomingDomain
        ? {
            ...currentSeo.domain_config,
            ...incomingDomain,
          }
        : currentSeo.domain_config
    );

    let mergedSeo = {
      ...INITIAL_SEO_SETTINGS,
      ...seoPayload,
      domain_config: normalizedDomain,
      meta_pixel: {
        ...INITIAL_SEO_SETTINGS.meta_pixel,
        ...(incomingPixel || {}),
        events: {
          ...INITIAL_SEO_SETTINGS.meta_pixel.events,
          ...((incomingPixel?.events as Record<string, boolean>) || {}),
        },
      },
      google_tag: {
        ...INITIAL_SEO_SETTINGS.google_tag,
        ...(incomingGoogleTag || {}),
        events: {
          ...INITIAL_SEO_SETTINGS.google_tag.events,
          ...((incomingGoogleTag?.events as Record<string, boolean>) || {}),
        },
      },
      tiktok_pixel: {
        ...INITIAL_SEO_SETTINGS.tiktok_pixel,
        ...(incomingTikTok || {}),
        events: {
          ...INITIAL_SEO_SETTINGS.tiktok_pixel.events,
          ...((incomingTikTok?.events as Record<string, boolean>) || {}),
        },
      },
      units: Array.isArray((seoPayload as { units?: unknown[] }).units)
        ? (seoPayload as { units: unknown[] }).units
        : INITIAL_SEO_SETTINGS.units,
    };

    const wasEnabled = Boolean(currentSeo.domain_config?.enabled);
    const isNowEnabled = Boolean(normalizedDomain.enabled);
    if (isNowEnabled || (wasEnabled && !isNowEnabled)) {
      const hostHeader = req.get('host');
      const reqOrigin =
        hostHeader && !/^localhost(?::|$)|^127\.0\.0\.1(?::|$)/i.test(hostHeader)
          ? `https://${hostHeader}`
          : undefined;
      mergedSeo = applyOfficialDomainToSeo(mergedSeo, normalizedDomain, reqOrigin);
    }

    await upsertSettingValue('seo', JSON.stringify(mergedSeo));
    void mirrorGestorStateToCloud(
      'seo',
      mergedSeo as unknown as Record<string, unknown>,
      req.adminUser?.name || 'Gestor Rodaleve'
    );
    res.json({ ok: true, seo: mergedSeo });
  } catch (err) {
    console.error('Error saving SEO settings:', err);
    res.status(500).json({ error: 'Falha ao salvar configurações de SEO.' });
  }
});

// Verificador de Status DNS & HTTPS do Domínio Personalizado
app.post('/api/admin/domain/check', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const { domain, domain_type } = (req.body || {}) as {
    domain?: string;
    domain_type?: 'root' | 'subdomain';
  };
  try {
    const result = await verifyDomainConnection(
      domain,
      domain_type === 'root' ? 'root' : 'subdomain'
    );
    res.json(result);
  } catch (err) {
    console.error('Error verifying custom domain:', err);
    res.status(500).json({ error: 'Falha ao testar conexão DNS do domínio.' });
  }
});

// Cabeçalho e Logo do Gestor (atualização direta pelo topo do painel ou SEO)
app.put('/api/admin/gestor-branding', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const { gestor_logo_url, gestor_title, gestor_subtitle } = req.body as {
    gestor_logo_url?: string;
    gestor_title?: string;
    gestor_subtitle?: string;
  };
  try {
    const currentSeo = await getSeoSettings();
    const nextSeo = {
      ...currentSeo,
      gestor_logo_url:
        typeof gestor_logo_url === 'string'
          ? gestor_logo_url.trim()
          : currentSeo.gestor_logo_url || INITIAL_SEO_SETTINGS.gestor_logo_url,
      gestor_title:
        typeof gestor_title === 'string' && gestor_title.trim()
          ? gestor_title.trim()
          : INITIAL_SEO_SETTINGS.gestor_title,
      gestor_subtitle:
        typeof gestor_subtitle === 'string' && gestor_subtitle.trim()
          ? gestor_subtitle.trim()
          : INITIAL_SEO_SETTINGS.gestor_subtitle,
    };
    await upsertSettingValue('seo', JSON.stringify(nextSeo));
    res.json({ ok: true, seo: nextSeo });
  } catch (err) {
    console.error('Error updating gestor branding:', err);
    res.status(500).json({ error: 'Falha ao salvar identificação do Gestor.' });
  }
});

// Backup & Restore (Gestor)
app.post('/api/admin/backup/restore', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const payload = req.body as Record<string, unknown>;
  if (!payload || typeof payload !== 'object') {
    res.status(400).json({ error: 'Arquivo de backup inválido.' });
    return;
  }

  const nowIso = new Date().toISOString();

  const restoredUploadNames = new Set<string>();
  if (payload.embedded_uploads && typeof payload.embedded_uploads === 'object') {
    for (const [rawName, dataUrl] of Object.entries(
      payload.embedded_uploads as Record<string, unknown>
    )) {
      if (typeof dataUrl !== 'string') continue;
      const safeFile = path.basename(String(rawName || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
      const ext = path.extname(safeFile).toLowerCase();
      if (!safeFile || !ALLOWED_UPLOAD_EXTS.has(ext)) continue;

      const b64Match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl.trim());
      const utf8Match = /^data:([^,]+),(.+)$/i.exec(dataUrl.trim());
      try {
        if (b64Match) {
          const buf = Buffer.from(b64Match[2], 'base64');
          await persistUploadedFile(buf, safeFile, b64Match[1], safeFile);
          restoredUploadNames.add(safeFile);
        } else if (utf8Match) {
          const buf = Buffer.from(decodeURIComponent(utf8Match[2]), 'utf8');
          await persistUploadedFile(buf, safeFile, utf8Match[1], safeFile);
          restoredUploadNames.add(safeFile);
        }
      } catch {
        // Ignora entrada de upload corrompida individualmente
      }
    }
  }

  const normalizeRestoredMediaUrl = (rawUrl: unknown): string => {
    if (typeof rawUrl !== 'string') return '';
    const trimmed = rawUrl.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('data:image/')) return trimmed;
    if (trimmed.startsWith('uploads/')) return `/${trimmed}`;
    if (trimmed.startsWith('src/assets/')) return `/${trimmed}`;
    const uploadsMatch = /\/uploads\/([^/?#]+)/i.exec(trimmed);
    if (uploadsMatch?.[1]) {
      const filename = path.basename(uploadsMatch[1]);
      if (
        restoredUploadNames.has(filename) ||
        fs.existsSync(path.join(UPLOADS_DIR, filename))
      ) {
        return `/uploads/${filename}`;
      }
    }
    return trimmed;
  };

  try {
    await ensureDatabaseSeeded();
    await db.transaction(async (tx) => {
      if (Array.isArray(payload.segments) && payload.segments.length > 0) {
        await tx.delete(segments);
        const segRows = (payload.segments as Array<Record<string, unknown>>)
          .filter((s) => s.slug && s.name)
          .map((s, idx) => ({
            slug: String(s.slug),
            name: String(s.name),
            visible: s.visible === false || s.visible === 0 ? 0 : 1,
            sortOrder: Number(s.sort_order ?? idx + 1),
          }));
        if (segRows.length > 0) {
          await tx.insert(segments).values(segRows);
        }
      }

      if (Array.isArray(payload.revision_tabs) && payload.revision_tabs.length > 0) {
        await tx.delete(revisionTabs);
        const tabRows = (payload.revision_tabs as Array<Record<string, unknown>>)
          .filter((t) => Number(t.revision_number))
          .map((t, idx) => {
            const revNum = Number(t.revision_number);
            return {
              revisionNumber: revNum,
              label: String(t.label || `${revNum}ª Revisão`),
              subtitle: String(t.subtitle || ''),
              visible: t.visible === false || t.visible === 0 ? 0 : 1,
              sortOrder: Number(t.sort_order ?? idx + 1),
            };
          });
        if (tabRows.length > 0) {
          await tx.insert(revisionTabs).values(tabRows);
        }
      }

      if (Array.isArray(payload.parts) && payload.parts.length > 0) {
        for (const p of payload.parts as Array<Record<string, unknown>>) {
          if (!p.code || !p.description) continue;
          const partCode = String(p.code).trim();
          const rowPrice = Number(p.price ?? 0);
          const restoredFallback =
            p.manual_fallback_price != null && Number(p.manual_fallback_price) > 0
              ? Number(p.manual_fallback_price)
              : rowPrice > 0
                ? rowPrice
                : null;
          const restoredFallbackUpdatedAt =
            typeof p.manual_fallback_updated_at === 'string' && p.manual_fallback_updated_at.trim()
              ? p.manual_fallback_updated_at
              : restoredFallback !== null
                ? String(p.updated_at || nowIso)
                : null;
          const rowValues = {
            code: partCode,
            description: String(p.description).trim(),
            unit: String(p.unit || 'UN').trim().toUpperCase().slice(0, 16) || 'UN',
            defaultQty: Number(p.default_qty ?? 1),
            price: rowPrice,
            mode: p.mode === 'manual' ? 'manual' : 'auto',
            isOptional: p.is_optional ? 1 : 0,
            descricaoRecomendacao:
              typeof p.descricao_recomendacao === 'string'
                ? p.descricao_recomendacao.trim().slice(0, 600)
                : '',
            microworkPrice: p.microwork_price != null ? Number(p.microwork_price) : null,
            manualFallbackPrice: restoredFallback,
            manualFallbackUpdatedAt: restoredFallbackUpdatedAt,
            syncStatus: String(p.sync_status || 'Restaurado'),
            updatedAt: String(p.updated_at || nowIso),
          };
          await tx
            .insert(parts)
            .values(rowValues)
            .onConflictDoUpdate({
              target: parts.code,
              set: {
                description: rowValues.description,
                unit: rowValues.unit,
                defaultQty: rowValues.defaultQty,
                price: rowValues.price,
                mode: rowValues.mode,
                isOptional: rowValues.isOptional,
                descricaoRecomendacao: rowValues.descricaoRecomendacao,
                microworkPrice: rowValues.microworkPrice,
                manualFallbackPrice: rowValues.manualFallbackPrice,
                manualFallbackUpdatedAt: rowValues.manualFallbackUpdatedAt,
                syncStatus: rowValues.syncStatus,
                updatedAt: rowValues.updatedAt,
              },
            });
        }
      }

      if (Array.isArray(payload.models) && payload.models.length > 0) {
        await tx.delete(revisionTmo);
        await tx.delete(revisionParts);
        await tx.delete(models);
        const modelRows = (payload.models as Array<Record<string, unknown>>)
          .filter((m) => Boolean(m.name))
          .map((m) => ({
            id: Number(m.id),
            name: String(m.name).trim(),
            segmentSlug: String(m.segment_slug || 'cub_scooter'),
            imageUrl: normalizeRestoredMediaUrl(m.image_url),
            modelo3dUrl: normalizeModel3dInput(m.modelo_3d_url),
            imagens360: serializeModel360Images(
              Array.isArray(m.imagens_360)
                ? m.imagens_360.map((u) => normalizeRestoredMediaUrl(u))
                : m.imagens_360
            ),
            hidden: m.hidden ? 1 : 0,
            sortOrder: Number(m.sort_order ?? 0),
            laborPrice: parseOptionalLaborPrice(m.labor_price),
            oilLiters: parseOptionalOilLiters(m.oil_liters),
            oilSaleMode: parseOilSaleMode(m.oil_sale_mode),
            freeFirstTwoLabor:
              typeof m.free_first_two_labor === 'boolean'
                ? m.free_first_two_labor
                  ? 1
                  : 0
                : defaultFreeFirstTwoLaborForModel(String(m.name))
                  ? 1
                  : 0,
          }));
        if (modelRows.length > 0) {
          await tx.insert(models).values(modelRows);
        }
        await tx.execute(
          sql`SELECT setval(pg_get_serial_sequence('models', 'id'), COALESCE((SELECT MAX(id) FROM models), 1), true)`
        );
      }

      if (Array.isArray(payload.revision_parts)) {
        await tx.delete(revisionParts);
        const existingModels = await tx.select({ id: models.id }).from(models);
        const existingParts = await tx.select({ code: parts.code }).from(parts);
        const modelSet = new Set(existingModels.map((m) => m.id));
        const partSet = new Set(existingParts.map((p) => p.code));

        const rpRows = (payload.revision_parts as Array<Record<string, unknown>>)
          .filter((rp) => modelSet.has(Number(rp.model_id)) && partSet.has(String(rp.part_code)))
          .map((rp) => ({
            modelId: Number(rp.model_id),
            revisionNumber: Number(rp.revision_number),
            partCode: String(rp.part_code),
            quantity: Number(rp.quantity ?? 1),
          }));
        for (let i = 0; i < rpRows.length; i += 400) {
          await tx.insert(revisionParts).values(rpRows.slice(i, i + 400));
        }
      }

      if (Array.isArray(payload.revision_tmo)) {
        await tx.delete(revisionTmo);
        const existingModels = await tx.select({ id: models.id }).from(models);
        const modelSet = new Set(existingModels.map((m) => m.id));
        const tmoRows = (payload.revision_tmo as Array<Record<string, unknown>>)
          .map((rt) => ({
            modelId: Number(rt.model_id),
            revisionNumber: Number(rt.revision_number),
            tmoHours: parseOptionalTmoHours(rt.tmo_hours),
          }))
          .filter(
            (rt): rt is { modelId: number; revisionNumber: number; tmoHours: number } =>
              modelSet.has(rt.modelId) &&
              Number.isFinite(rt.revisionNumber) &&
              rt.revisionNumber >= 1 &&
              rt.revisionNumber <= 7 &&
              rt.tmoHours !== null
          );
        for (let i = 0; i < tmoRows.length; i += 400) {
          await tx.insert(revisionTmo).values(tmoRows.slice(i, i + 400)).onConflictDoNothing();
        }
      }

      if (Array.isArray(payload.faqs)) {
        await tx.delete(faqs);
        const faqRows = (payload.faqs as Array<Record<string, unknown>>)
          .filter((f) => Boolean(f.question))
          .map((f, idx) => ({
            question: String(f.question),
            answer: String(f.answer || ''),
            sortOrder: Number(f.sort_order ?? idx + 1),
          }));
        if (faqRows.length > 0) {
          await tx.insert(faqs).values(faqRows);
        }
      }

      if (payload.seo && typeof payload.seo === 'object') {
        const incomingSeo = payload.seo as Record<string, unknown>;
        const brandingOverride =
          payload.gestor_branding && typeof payload.gestor_branding === 'object'
            ? (payload.gestor_branding as Record<string, unknown>)
            : {};
        const mergedSeo = {
          ...INITIAL_SEO_SETTINGS,
          ...incomingSeo,
          favicon_url: normalizeRestoredMediaUrl(incomingSeo.favicon_url),
          logo_url: normalizeRestoredMediaUrl(incomingSeo.logo_url),
          gestor_logo_url: normalizeRestoredMediaUrl(
            incomingSeo.gestor_logo_url ??
              brandingOverride.gestor_logo_url ??
              INITIAL_SEO_SETTINGS.gestor_logo_url
          ),
          gestor_title: String(
            incomingSeo.gestor_title ||
              brandingOverride.gestor_title ||
              INITIAL_SEO_SETTINGS.gestor_title
          ),
          gestor_subtitle: String(
            incomingSeo.gestor_subtitle ||
              brandingOverride.gestor_subtitle ||
              INITIAL_SEO_SETTINGS.gestor_subtitle
          ),
          og_image: normalizeRestoredMediaUrl(incomingSeo.og_image),
        };
        await tx
          .insert(siteSettings)
          .values({ key: 'seo', value: JSON.stringify(mergedSeo) })
          .onConflictDoUpdate({
            target: siteSettings.key,
            set: { value: JSON.stringify(mergedSeo) },
          });
      }

      if (payload.visual_builder && typeof payload.visual_builder === 'object') {
        const vb = stripUnsafeKeys({
          ...(payload.visual_builder as Record<string, unknown>),
        }) as Record<string, unknown>;
        if (vb.imageOverrides && typeof vb.imageOverrides === 'object') {
          const nextOverrides: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(vb.imageOverrides as Record<string, unknown>)) {
            nextOverrides[k] = typeof v === 'string' ? normalizeRestoredMediaUrl(v) : v;
          }
          vb.imageOverrides = nextOverrides;
        }
        await tx
          .insert(siteSettings)
          .values({ key: 'visual_builder', value: JSON.stringify(vb) })
          .onConflictDoUpdate({
            target: siteSettings.key,
            set: { value: JSON.stringify(vb) },
          });
      }

      // Preserva TODOS os campos extras e snapshot completo do JSON importado (layout, aparência,
      // logo, banners, cores, tipografia, cabeçalho, rodapé, domínio, chaves legadas/extras).
      const sanitizedPayloadAll = stripUnsafeKeys(payload as Record<string, unknown>);
      const rawExtraFields =
        sanitizedPayloadAll.extra_fields &&
        typeof sanitizedPayloadAll.extra_fields === 'object' &&
        !Array.isArray(sanitizedPayloadAll.extra_fields)
          ? (sanitizedPayloadAll.extra_fields as Record<string, unknown>)
          : {};
      const collectedExtraConfig: Record<string, unknown> = { ...rawExtraFields };
      const extraCandidateKeys = [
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
        'logo',
        'domain',
        'dominio',
        'brand',
      ];
      for (const key of extraCandidateKeys) {
        if (sanitizedPayloadAll[key] !== undefined && collectedExtraConfig[key] === undefined) {
          collectedExtraConfig[key] = sanitizedPayloadAll[key];
        }
      }
      if (Object.keys(collectedExtraConfig).length > 0) {
        await tx
          .insert(siteSettings)
          .values({
            key: 'rodaleve_extra_config',
            value: JSON.stringify(collectedExtraConfig),
          })
          .onConflictDoUpdate({
            target: siteSettings.key,
            set: { value: JSON.stringify(collectedExtraConfig) },
          });
      }

      const fullRodaleveSnapshot: Record<string, unknown> = {
        ...(sanitizedPayloadAll.raw_config &&
        typeof sanitizedPayloadAll.raw_config === 'object' &&
        !Array.isArray(sanitizedPayloadAll.raw_config)
          ? (sanitizedPayloadAll.raw_config as Record<string, unknown>)
          : {}),
        ...collectedExtraConfig,
      };
      for (const [k, v] of Object.entries(sanitizedPayloadAll)) {
        if (k === 'raw_config' || k === 'embedded_uploads' || v === undefined) continue;
        fullRodaleveSnapshot[k] = v;
      }
      await tx
        .insert(siteSettings)
        .values({
          key: 'rodaleve_config',
          value: JSON.stringify(fullRodaleveSnapshot),
        })
        .onConflictDoUpdate({
          target: siteSettings.key,
          set: { value: JSON.stringify(fullRodaleveSnapshot) },
        });

      if (payload.calculator_settings && typeof payload.calculator_settings === 'object') {
        const normalizedCalc = normalizeCalculatorSettings(payload.calculator_settings);
        await tx
          .insert(siteSettings)
          .values({ key: 'calculator_settings', value: JSON.stringify(normalizedCalc) })
          .onConflictDoUpdate({
            target: siteSettings.key,
            set: { value: JSON.stringify(normalizedCalc) },
          });
      }

      if (payload.integrations && typeof payload.integrations === 'object') {
        const ints = payload.integrations as Record<string, Record<string, unknown>>;
        if (ints.google_maps) {
          const cfg = JSON.stringify({
            custom_api_key: String(ints.google_maps.custom_api_key || ''),
          });
          const activeVal = ints.google_maps.active ? 1 : 0;
          await tx
            .insert(integrations)
            .values({
              key: 'google_maps',
              name: 'Google Maps Platform',
              configJson: cfg,
              secretValue: '',
              active: activeVal,
              updatedAt: nowIso,
            })
            .onConflictDoUpdate({
              target: integrations.key,
              set: { configJson: cfg, active: activeVal, updatedAt: nowIso },
            });
        }
        if (ints.microwork) {
          const existingMw = await tx
            .select({ secretValue: integrations.secretValue })
            .from(integrations)
            .where(eq(integrations.key, 'microwork'));
          let restoredEndpoint = DEFAULT_MICROWORK_BASE_URL;
          try {
            restoredEndpoint = normalizeMicroWorkBaseUrl(String(ints.microwork.endpoint_url || ''));
          } catch {
            restoredEndpoint = DEFAULT_MICROWORK_BASE_URL;
          }
          const cfg = JSON.stringify({
            auto_sync_enabled: Boolean(ints.microwork.auto_sync_enabled),
            update_mode: ints.microwork.update_mode === 'manual' ? 'manual' : 'auto_api',
            endpoint_url: restoredEndpoint,
            schema: normalizeMicroWorkSchema(
              ints.microwork.schema == null ? undefined : String(ints.microwork.schema)
            ),
            company_id: normalizeMicroWorkCompanyId(
              ints.microwork.company_id == null ? undefined : String(ints.microwork.company_id)
            ),
            frequency: ints.microwork.frequency === 'daily' ? 'daily' : 'weekly',
            last_sync_at: String(ints.microwork.last_sync_at || nowIso),
            last_sync_result: String(ints.microwork.last_sync_result || 'Restaurado via backup'),
          });
          await tx
            .insert(integrations)
            .values({
              key: 'microwork',
              name: 'ERP MicroWork',
              configJson: cfg,
              secretValue: existingMw[0]?.secretValue || '',
              active: 1,
              updatedAt: nowIso,
            })
            .onConflictDoUpdate({
              target: integrations.key,
              set: { configJson: cfg, updatedAt: nowIso },
            });
        }
        if (Array.isArray(ints.custom_integrations)) {
          const existingCustomRows = await tx
            .select({ configJson: integrations.configJson })
            .from(integrations)
            .where(eq(integrations.key, 'custom_integrations'));
          let existingCustomList: Array<{ id?: string; name?: string; value?: string }> = [];
          try {
            existingCustomList = existingCustomRows[0]
              ? JSON.parse(existingCustomRows[0].configJson)
              : [];
          } catch {
            existingCustomList = [];
          }
          const sanitizedCustom = (
            ints.custom_integrations as Array<{
              id?: string;
              name?: string;
              value?: string;
              active?: boolean;
            }>
          ).map((item) => {
            if (item.value === '•••• (protegido)') {
              const match = existingCustomList.find(
                (ex) => (item.id && ex.id === item.id) || (item.name && ex.name === item.name)
              );
              return { ...item, value: match?.value ?? '' };
            }
            return item;
          });
          const cfg = JSON.stringify(sanitizedCustom);
          await tx
            .insert(integrations)
            .values({
              key: 'custom_integrations',
              name: 'Outras chaves e webhooks',
              configJson: cfg,
              secretValue: '',
              active: 1,
              updatedAt: nowIso,
            })
            .onConflictDoUpdate({
              target: integrations.key,
              set: { configJson: cfg, updatedAt: nowIso },
            });
        }
        if (ints.tracking_pixels && typeof ints.tracking_pixels === 'object') {
          const tp = ints.tracking_pixels as Record<string, Record<string, unknown>>;
          const existingTp = await tx
            .select({ secretValue: integrations.secretValue })
            .from(integrations)
            .where(eq(integrations.key, 'tracking_pixels'));
          const nextTpCfg = {
            gtm: {
              enabled: Boolean(tp.gtm?.enabled),
              container_id: String(tp.gtm?.container_id || '').trim().toUpperCase(),
            },
            ga4: {
              enabled: Boolean(tp.ga4?.enabled),
              measurement_id: String(tp.ga4?.measurement_id || '').trim().toUpperCase(),
            },
            google_ads: {
              enabled: Boolean(tp.google_ads?.enabled),
              ads_id: String(tp.google_ads?.ads_id || '').trim().toUpperCase(),
              conversion_label: String(tp.google_ads?.conversion_label || '').trim(),
            },
            meta_pixel: {
              enabled: Boolean(tp.meta_pixel?.enabled),
              pixel_id: String(tp.meta_pixel?.pixel_id || '').replace(/\D/g, ''),
              domain_verification: String(tp.meta_pixel?.domain_verification || '').trim(),
            },
            tiktok_pixel: {
              enabled: Boolean(tp.tiktok_pixel?.enabled),
              pixel_id: String(tp.tiktok_pixel?.pixel_id || '').trim().toUpperCase(),
            },
            google_search_console: {
              verification_code: extractGoogleSiteVerificationCode(
                (tp.google_search_console as { verification_code?: unknown } | undefined)
                  ?.verification_code
              ),
            },
          };
          const cfg = JSON.stringify(nextTpCfg);
          await tx
            .insert(integrations)
            .values({
              key: 'tracking_pixels',
              name: 'Pixels, Tags & Rastreamento',
              configJson: cfg,
              secretValue:
                existingTp[0]?.secretValue ||
                JSON.stringify({ meta_capi_token: '', tiktok_events_token: '' }),
              active: 1,
              updatedAt: nowIso,
            })
            .onConflictDoUpdate({
              target: integrations.key,
              set: { configJson: cfg, updatedAt: nowIso },
            });
        }
        if (ints.cloud_sync && typeof ints.cloud_sync === 'object') {
          const normalizedCloud = normalizeCloudSyncConfig(ints.cloud_sync);
          const cfg = JSON.stringify(normalizedCloud);
          await tx
            .insert(integrations)
            .values({
              key: 'cloud_sync',
              name: 'Sincronização Compartilhada na Nuvem',
              configJson: cfg,
              secretValue: '',
              active: normalizedCloud.enabled ? 1 : 0,
              updatedAt: nowIso,
            })
            .onConflictDoUpdate({
              target: integrations.key,
              set: {
                configJson: cfg,
                active: normalizedCloud.enabled ? 1 : 0,
                updatedAt: nowIso,
              },
            });
        }
      }

      if (payload.seguradoras && typeof payload.seguradoras === 'object') {
        await restoreSeguradorasInsideTx(
          tx,
          payload.seguradoras as Parameters<typeof restoreSeguradorasInsideTx>[1]
        );
      }
    });

    broadcastSeguradorasEvent({ type: 'orders_merged', actor: req.adminUser?.name || 'Admin' });

    // Monta o snapshot completo (preservando TODAS as chaves extras + seções restauradas) e salva no Supabase `rodaleve_config`
    let supabaseSync: { ok: boolean; table: string; strategy?: string; keysSaved: number; error?: string } = {
      ok: false,
      table: 'rodaleve_config',
      keysSaved: 0,
      error: 'Sincronização com Supabase não executada.',
    };
    try {
      const sanitizedReq = stripUnsafeKeys(payload as Record<string, unknown>);
      const [latestSeo, latestVb, latestCloud, latestCalc] = await Promise.all([
        getSeoSettings().catch(() => null),
        getVisualBuilderConfig().catch(() => null),
        getCloudSyncConfig().catch(() => null),
        getCalculatorSettings().catch(() => null),
      ]);
      const rodaleveDoc: Record<string, unknown> = {
        ...(sanitizedReq.raw_config &&
        typeof sanitizedReq.raw_config === 'object' &&
        !Array.isArray(sanitizedReq.raw_config)
          ? (sanitizedReq.raw_config as Record<string, unknown>)
          : {}),
        ...(sanitizedReq.extra_fields &&
        typeof sanitizedReq.extra_fields === 'object' &&
        !Array.isArray(sanitizedReq.extra_fields)
          ? (sanitizedReq.extra_fields as Record<string, unknown>)
          : {}),
      };
      for (const [k, v] of Object.entries(sanitizedReq)) {
        if (k === 'raw_config' || k === 'embedded_uploads' || v === undefined) continue;
        rodaleveDoc[k] = v;
      }
      if (latestSeo) rodaleveDoc.seo = latestSeo;
      if (latestVb) rodaleveDoc.visual_builder = latestVb;
      if (latestCalc) rodaleveDoc.calculator_settings = latestCalc;

      supabaseSync = await upsertSupabaseRodaleveConfig(rodaleveDoc, {
        cloudConfig: latestCloud,
        fallbackCredentials: readDefaultBoxSupabaseCredentials(),
        updatedBy: req.adminUser?.name || 'Admin',
        tableName: 'rodaleve_config',
      });
      void mirrorGestorStateToCloud('rodaleve_config', rodaleveDoc, req.adminUser?.name || 'Admin');
    } catch (syncErr) {
      supabaseSync = {
        ok: false,
        table: 'rodaleve_config',
        keysSaved: 0,
        error:
          syncErr instanceof Error
            ? syncErr.message
            : 'Falha ao enviar configuração para rodaleve_config no Supabase.',
      };
    }

    res.json({ ok: true, supabase_sync: supabaseSync });
  } catch (err) {
    console.error('Error restoring backup:', err);
    res.status(500).json({ error: 'Falha ao restaurar backup no banco de dados.' });
  }
});

// Exportar Estrutura Completa do Site + Snapshot Cloud SQL + Assets + Backup Gestor (.zip)
const ZIP_IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.gmp_cache',
  '.aistudio',
  '.next',
  '.turbo',
]);

function shouldSkipZipEntry(relPath: string, isDir: boolean): boolean {
  const normalized = relPath.replace(/\\/g, '/');
  const baseName = path.posix.basename(normalized);

  if (isDir) {
    return ZIP_IGNORED_DIRS.has(baseName);
  }

  if (baseName === '.DS_Store' || baseName.endsWith('.log')) return true;
  if (baseName === '.env' || (baseName.startsWith('.env.') && baseName !== '.env.example')) {
    return true;
  }
  if (
    normalized === 'data/rodaleve.db' ||
    normalized === 'data/rodaleve.db-wal' ||
    normalized === 'data/rodaleve.db-shm'
  ) {
    return true;
  }
  return false;
}

function addWorkspaceDirToZip(zip: JSZip, rootDir: string, currentDir: string): void {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
    if (!relPath) continue;

    if (entry.isDirectory()) {
      if (shouldSkipZipEntry(relPath, true)) continue;
      addWorkspaceDirToZip(zip, rootDir, fullPath);
    } else if (entry.isFile()) {
      if (shouldSkipZipEntry(relPath, false)) continue;
      zip.file(relPath, fs.readFileSync(fullPath));
    }
  }
}

app.post('/api/admin/export-site-zip', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const rootDir = process.cwd();
  const zip = new JSZip();

  try {
    addWorkspaceDirToZip(zip, rootDir, rootDir);

    // Garante inclusão de todos os uploads persistidos no Cloud SQL
    const dbUploadRows = await db
      .select({ filename: uploadedFiles.filename, dataBase64: uploadedFiles.dataBase64 })
      .from(uploadedFiles);
    for (const row of dbUploadRows) {
      if (row.filename && row.dataBase64) {
        zip.file(`data/uploads/${row.filename}`, Buffer.from(row.dataBase64, 'base64'));
      }
    }

    // Snapshot consistente dos dados atuais do Cloud SQL (PostgreSQL)
    const [
      modelRows,
      segmentRows,
      revisionTabRows,
      partRows,
      revisionPartRows,
      revisionTmoRows,
      faqRows,
      seo,
      visualBuilder,
      seguradorasData,
    ] = await Promise.all([
      listAllModelsOrdered(),
      listSegmentsOrdered(false),
      listRevisionTabsOrdered(false),
      listPartsOrdered(false),
      listRevisionPartsOrdered(),
      listRevisionTmoOrdered(),
      listFaqsOrdered(),
      getSeoSettings(),
      getVisualBuilderConfig(),
      exportSeguradorasBackupData(),
    ]);

    zip.file(
      'backup-gestor/cloudsql-snapshot.json',
      JSON.stringify(
        {
          exported_at: new Date().toISOString(),
          models: modelRows.map(formatModelRow),
          segments: segmentRows.map(formatSegmentRow),
          revision_tabs: revisionTabRows.map(formatRevisionTabRow),
          parts: partRows.map(formatPartRow),
          revision_parts: revisionPartRows.map(formatRevisionPartRow),
          revision_tmo: revisionTmoRows.map(formatRevisionTmoRow),
          faqs: faqRows.map(formatFaqRow),
          seo,
          visual_builder: visualBuilder,
          seguradoras: seguradorasData,
        },
        null,
        2
      )
    );

    const backupFiles = (req.body as { backup_files?: Record<string, unknown> })?.backup_files;
    if (backupFiles && typeof backupFiles === 'object') {
      for (const [name, content] of Object.entries(backupFiles)) {
        if (typeof content === 'string' && /^[a-z0-9._-]+\.json$/i.test(name)) {
          zip.file(`backup-gestor/${name}`, content);
        }
      }
    }

    if (!zip.file('README.md')) {
      zip.file(
        'README.md',
        `# Rodaleve Honda — Tabela de Manutenção e Revisões + Rodaleve Gestor

Pacote completo exportado com toda a estrutura do site (frontend React + Vite + Tailwind, backend Express + PostgreSQL/Drizzle, imagens enviadas e backup do Gestor).

## Como executar em outra plataforma

1. Instale as dependências:
   \`\`\`bash
   npm install
   \`\`\`
2. Configure as variáveis de ambiente copiando \`.env.example\` para \`.env\` (incluindo \`SQL_HOST\`, \`SQL_DB_NAME\`, \`SQL_USER\`, \`SQL_PASSWORD\`, \`SQL_ADMIN_USER\`, \`SQL_ADMIN_PASSWORD\`).
3. Ambiente de desenvolvimento:
   \`\`\`bash
   npm run dev
   \`\`\`
4. Build e execução em produção:
   \`\`\`bash
   npm run build
   npm start
   \`\`\`
`
      );
    }

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const dateSlug = new Date().toISOString().slice(0, 10);
    const filename = `rodaleve-site-completo-${dateSlug}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  } catch (err) {
    console.error('Erro ao exportar ZIP completo do site:', err);
    res.status(500).json({
      error:
        err instanceof Error
          ? `Falha ao gerar ZIP completo: ${err.message}`
          : 'Falha ao gerar ZIP completo do site.',
    });
  }
});

// Visual Builder config persistence
app.put('/api/admin/visual-builder', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const payload = req.body as Record<string, unknown>;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    res.status(400).json({ error: 'Configuração do editor visual inválida.' });
    return;
  }
  if (payload.htmlOverrides !== undefined) {
    if (
      !payload.htmlOverrides ||
      typeof payload.htmlOverrides !== 'object' ||
      Array.isArray(payload.htmlOverrides)
    ) {
      res.status(400).json({ error: 'Estrutura de htmlOverrides inválida.' });
      return;
    }
    const sanitizedOverrides: Record<string, string> = {};
    for (const [k, v] of Object.entries(payload.htmlOverrides as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'string' && v.trim().length > 0) {
        sanitizedOverrides[k] = v;
      }
    }
    payload.htmlOverrides = sanitizedOverrides;
  }
  if (payload.heroImagePosition !== undefined) {
    const rawPos = payload.heroImagePosition;
    if (!rawPos || typeof rawPos !== 'object' || Array.isArray(rawPos)) {
      res.status(400).json({ error: 'Estrutura de heroImagePosition inválida.' });
      return;
    }
    const posObj = rawPos as Record<string, unknown>;
    const x = Number(posObj.x);
    const y = Number(posObj.y);
    const zoom = posObj.zoom === undefined ? 100 : Number(posObj.zoom);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(zoom)) {
      res.status(400).json({ error: 'Valores numéricos inválidos em heroImagePosition.' });
      return;
    }
    payload.heroImagePosition = {
      x: Math.min(100, Math.max(0, Math.round(x))),
      y: Math.min(100, Math.max(0, Math.round(y))),
      zoom: Math.min(160, Math.max(100, Math.round(zoom))),
    };
  }
  try {
    await upsertSettingValue('visual_builder', JSON.stringify(payload));
    res.json({ ok: true, visual_builder: payload });
  } catch (err) {
    console.error('Error saving visual builder:', err);
    res.status(500).json({ error: 'Falha ao salvar alterações do editor visual.' });
  }
});

app.delete('/api/admin/visual-builder', requireAuth, requireAdminOnly, async (_req: AuthRequest, res: Response) => {
  try {
    await deleteSettingKey('visual_builder');
    res.json({ ok: true });
  } catch (err) {
    console.error('Error deleting visual builder:', err);
    res.status(500).json({ error: 'Falha ao restaurar editor visual.' });
  }
});

// Calculator settings persistence
app.put('/api/admin/calculator-settings', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const payload = req.body as Record<string, unknown>;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    res.status(400).json({ error: 'Configurações da calculadora inválidas.' });
    return;
  }
  try {
    const normalized = normalizeCalculatorSettings(payload);
    await upsertSettingValue('calculator_settings', JSON.stringify(normalized));
    res.json({ ok: true, calculator_settings: normalized });
  } catch (err) {
    console.error('Error saving calculator settings:', err);
    res.status(500).json({ error: 'Falha ao salvar parâmetros da calculadora.' });
  }
});

app.delete(
  '/api/admin/calculator-settings',
  requireAuth,
  requireAdminOnly,
  async (_req: AuthRequest, res: Response) => {
    try {
      await deleteSettingKey('calculator_settings');
      res.json({ ok: true, calculator_settings: normalizeCalculatorSettings(null) });
    } catch (err) {
      console.error('Error resetting calculator settings:', err);
      res.status(500).json({ error: 'Falha ao restaurar configurações da calculadora.' });
    }
  }
);

// Aba 7: Integrações & APIs
app.put('/api/admin/integrations', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  const { google_maps, microwork, custom_integrations, tracking_pixels, cloud_sync } = req.body as {
    google_maps: { active: boolean; custom_api_key: string };
    microwork: {
      auto_sync_enabled: boolean;
      update_mode: 'manual' | 'auto_api';
      endpoint_url: string;
      schema?: string;
      company_id?: string | number;
      new_token?: string;
      frequency: 'daily' | 'weekly';
    };
    custom_integrations: Array<{ id: string; name: string; value: string; active: boolean }>;
    tracking_pixels?: {
      gtm?: { enabled: boolean; container_id: string };
      ga4?: { enabled: boolean; measurement_id: string };
      google_ads?: { enabled: boolean; ads_id: string; conversion_label?: string };
      meta_pixel?: {
        enabled: boolean;
        pixel_id: string;
        domain_verification?: string;
        new_capi_token?: string;
        clear_capi_token?: boolean;
      };
      tiktok_pixel?: {
        enabled: boolean;
        pixel_id: string;
        new_events_token?: string;
        clear_events_token?: boolean;
      };
      google_search_console?: {
        verification_code?: string;
      };
    };
    cloud_sync?: unknown;
  };

  if (tracking_pixels) {
    const gtmId = (tracking_pixels.gtm?.container_id || '').trim().toUpperCase();
    const ga4Id = (tracking_pixels.ga4?.measurement_id || '').trim().toUpperCase();
    const adsId = (tracking_pixels.google_ads?.ads_id || '').trim().toUpperCase();
    const metaId = (tracking_pixels.meta_pixel?.pixel_id || '').trim();
    const ttId = (tracking_pixels.tiktok_pixel?.pixel_id || '').trim().toUpperCase();
    const rawGsc = String(tracking_pixels.google_search_console?.verification_code || '').trim();
    const extractedGsc = extractGoogleSiteVerificationCode(rawGsc);

    if (gtmId && !/^GTM-[A-Z0-9]{4,16}$/.test(gtmId)) {
      res.status(400).json({ error: 'ID do Contêiner GTM inválido. Use o formato GTM-XXXXXXX.' });
      return;
    }
    if (ga4Id && !/^G-[A-Z0-9]{4,20}$/.test(ga4Id)) {
      res.status(400).json({ error: 'ID da Métrica GA4 inválido. Use o formato G-XXXXXXXXXX.' });
      return;
    }
    if (adsId && !/^AW-[A-Z0-9]{5,20}$/.test(adsId)) {
      res
        .status(400)
        .json({ error: 'ID da Tag do Google Ads inválido. Use o formato AW-123456789.' });
      return;
    }
    if (metaId && !/^\d{5,25}$/.test(metaId)) {
      res
        .status(400)
        .json({ error: 'ID do Pixel da Meta inválido. Informe apenas dígitos numéricos.' });
      return;
    }
    if (ttId && !/^[A-Z0-9_-]{6,32}$/.test(ttId)) {
      res
        .status(400)
        .json({ error: 'ID do Pixel do TikTok inválido. Use letras e números (mín. 6 caracteres).' });
      return;
    }
    if (rawGsc && !extractedGsc) {
      res.status(400).json({
        error:
          'Código ou tag do Google Search Console inválido. Cole a tag completa com content="..." ou apenas o código de verificação.',
      });
      return;
    }
  }

  try {
    await ensureDatabaseSeeded();
    const nowIso = new Date().toISOString();

    const mapsCfg = JSON.stringify({ custom_api_key: google_maps?.custom_api_key || '' });
    const mapsActive = google_maps?.active ? 1 : 0;
    await db
      .insert(integrations)
      .values({
        key: 'google_maps',
        name: 'Google Maps Platform',
        configJson: mapsCfg,
        secretValue: '',
        active: mapsActive,
        updatedAt: nowIso,
      })
      .onConflictDoUpdate({
        target: integrations.key,
        set: { configJson: mapsCfg, active: mapsActive, updatedAt: nowIso },
      });

    let normalizedBaseUrl = DEFAULT_MICROWORK_BASE_URL;
    try {
      normalizedBaseUrl = normalizeMicroWorkBaseUrl(microwork?.endpoint_url);
    } catch (urlErr) {
      res.status(400).json({
        error:
          urlErr instanceof Error ? urlErr.message : 'URL Base da API MicroWork inválida.',
      });
      return;
    }

    const existingMw = await getIntegrationRow('microwork');
    let oldMwCfg: Record<string, unknown> = {};
    if (existingMw?.configJson) {
      try {
        oldMwCfg = JSON.parse(existingMw.configJson) as Record<string, unknown>;
      } catch {
        oldMwCfg = {};
      }
    }
    const cleanNewToken = normalizeBearerToken(microwork?.new_token);
    const nextSecret =
      cleanNewToken.length > 0
        ? cleanNewToken
        : normalizeBearerToken(existingMw?.secretValue || '');

    const nextMwCfg = JSON.stringify({
      ...oldMwCfg,
      auto_sync_enabled: Boolean(microwork?.auto_sync_enabled),
      update_mode: microwork?.update_mode === 'manual' ? 'manual' : 'auto_api',
      endpoint_url: normalizedBaseUrl,
      schema: normalizeMicroWorkSchema(
        microwork?.schema ?? (typeof oldMwCfg.schema === 'string' ? oldMwCfg.schema : DEFAULT_MICROWORK_SCHEMA)
      ),
      company_id: normalizeMicroWorkCompanyId(
        microwork?.company_id ?? (oldMwCfg.company_id as string | number | undefined) ?? DEFAULT_MICROWORK_COMPANY_ID
      ),
      frequency: microwork?.frequency === 'daily' ? 'daily' : 'weekly',
    });

    await db
      .insert(integrations)
      .values({
        key: 'microwork',
        name: 'ERP MicroWork',
        configJson: nextMwCfg,
        secretValue: nextSecret,
        active: 1,
        updatedAt: nowIso,
      })
      .onConflictDoUpdate({
        target: integrations.key,
        set: { configJson: nextMwCfg, secretValue: nextSecret, updatedAt: nowIso },
      });

    const customCfg = JSON.stringify(Array.isArray(custom_integrations) ? custom_integrations : []);
    await db
      .insert(integrations)
      .values({
        key: 'custom_integrations',
        name: 'Outras chaves e webhooks',
        configJson: customCfg,
        secretValue: '',
        active: 1,
        updatedAt: nowIso,
      })
      .onConflictDoUpdate({
        target: integrations.key,
        set: { configJson: customCfg, updatedAt: nowIso },
      });

    if (tracking_pixels) {
      const existingTp = await getIntegrationRow('tracking_pixels');

      let prevSecrets = { meta_capi_token: '', tiktok_events_token: '' };
      if (existingTp?.secretValue) {
        try {
          const parsed = JSON.parse(existingTp.secretValue) as {
            meta_capi_token?: string;
            tiktok_events_token?: string;
          };
          prevSecrets = {
            meta_capi_token: parsed.meta_capi_token || '',
            tiktok_events_token: parsed.tiktok_events_token || '',
          };
        } catch {
          // ignore malformed JSON
        }
      }

      const nextCapiToken = tracking_pixels.meta_pixel?.clear_capi_token
        ? ''
        : tracking_pixels.meta_pixel?.new_capi_token?.trim()
          ? tracking_pixels.meta_pixel.new_capi_token.trim()
          : prevSecrets.meta_capi_token;

      const nextTikTokToken = tracking_pixels.tiktok_pixel?.clear_events_token
        ? ''
        : tracking_pixels.tiktok_pixel?.new_events_token?.trim()
          ? tracking_pixels.tiktok_pixel.new_events_token.trim()
          : prevSecrets.tiktok_events_token;

      const nextTpConfig = {
        gtm: {
          enabled: Boolean(tracking_pixels.gtm?.enabled),
          container_id: (tracking_pixels.gtm?.container_id || '').trim().toUpperCase(),
        },
        ga4: {
          enabled: Boolean(tracking_pixels.ga4?.enabled),
          measurement_id: (tracking_pixels.ga4?.measurement_id || '').trim().toUpperCase(),
        },
        google_ads: {
          enabled: Boolean(tracking_pixels.google_ads?.enabled),
          ads_id: (tracking_pixels.google_ads?.ads_id || '').trim().toUpperCase(),
          conversion_label: (tracking_pixels.google_ads?.conversion_label || '').trim(),
        },
        meta_pixel: {
          enabled: Boolean(tracking_pixels.meta_pixel?.enabled),
          pixel_id: (tracking_pixels.meta_pixel?.pixel_id || '')
            .replace(/\s+/g, '')
            .replace(/\D/g, ''),
          domain_verification: (tracking_pixels.meta_pixel?.domain_verification || '').trim(),
        },
        tiktok_pixel: {
          enabled: Boolean(tracking_pixels.tiktok_pixel?.enabled),
          pixel_id: (tracking_pixels.tiktok_pixel?.pixel_id || '').trim().toUpperCase(),
        },
        google_search_console: {
          verification_code: extractGoogleSiteVerificationCode(
            tracking_pixels.google_search_console?.verification_code
          ),
        },
      };

      const tpCfgStr = JSON.stringify(nextTpConfig || DEFAULT_TRACKING_PIXELS_CONFIG);
      const tpSecretsStr = JSON.stringify({
        meta_capi_token: nextCapiToken,
        tiktok_events_token: nextTikTokToken,
      });

      await db
        .insert(integrations)
        .values({
          key: 'tracking_pixels',
          name: 'Pixels, Tags & Rastreamento',
          configJson: tpCfgStr,
          secretValue: tpSecretsStr,
          active: 1,
          updatedAt: nowIso,
        })
        .onConflictDoUpdate({
          target: integrations.key,
          set: { configJson: tpCfgStr, secretValue: tpSecretsStr, updatedAt: nowIso },
        });
    }

    let savedCloudSync = await getCloudSyncConfig();
    if (cloud_sync !== undefined) {
      savedCloudSync = await saveCloudSyncConfig(cloud_sync);
      broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor: req.adminUser?.name || 'Admin' });
    }

    res.json({
      ok: true,
      has_token: Boolean(nextSecret || process.env.MICROWORK_TOKEN),
      token_masked: maskSecret(nextSecret || process.env.MICROWORK_TOKEN || ''),
      tracking_pixels: await getAdminTrackingPixelsConfig(),
      cloud_sync: savedCloudSync,
    });
  } catch (err) {
    console.error('Error saving integrations:', err);
    res.status(500).json({ error: 'Falha ao salvar integrações.' });
  }
});

app.post('/api/admin/integrations/test', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  try {
    const { endpoint_url, schema, company_id, new_token } = req.body as {
      endpoint_url?: string;
      schema?: string;
      company_id?: string | number;
      new_token?: string;
    };
    const existingMw = await getIntegrationRow('microwork');
    let oldCfg: Record<string, unknown> = {};
    if (existingMw?.configJson) {
      try {
        oldCfg = JSON.parse(existingMw.configJson) as Record<string, unknown>;
      } catch {
        oldCfg = {};
      }
    }

    const targetUrl =
      (endpoint_url ?? (typeof oldCfg.endpoint_url === 'string' ? oldCfg.endpoint_url : '')).trim() ||
      DEFAULT_MICROWORK_BASE_URL;
    const schemaVal = normalizeMicroWorkSchema(
      schema ?? (typeof oldCfg.schema === 'string' ? oldCfg.schema : DEFAULT_MICROWORK_SCHEMA)
    );
    const companyIdVal = normalizeMicroWorkCompanyId(
      company_id ?? (oldCfg.company_id as string | number | undefined) ?? DEFAULT_MICROWORK_COMPANY_ID
    );
    const token = normalizeBearerToken(
      new_token || existingMw?.secretValue || process.env.MICROWORK_TOKEN || ''
    );

    const result = await testMicroWorkConnection({
      baseUrl: targetUrl,
      schema: schemaVal,
      companyId: companyIdVal,
      token,
    });
    res.json(result);
  } catch (err) {
    res.json({
      ok: false,
      message: `Não foi possível testar a conexão com o MicroWork (${
        err instanceof Error ? err.message : 'erro inesperado'
      }).`,
    });
  }
});

app.post('/api/admin/integrations/test-cloud', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const body = (req.body || {}) as {
      cloud_sync?: unknown;
      client_probe?: {
        ok?: boolean;
        mode?: 'client_rw' | 'error' | 'unauthenticated' | 'config_invalid';
        httpStatus?: number;
        errorCode?: string;
        latencyMs?: number;
        path?: string;
        message?: string;
        testedAt?: string;
      };
    };
    const cfg = normalizeCloudSyncConfig(body.cloud_sync ?? (await getCloudSyncConfig()));
    const nowIso = new Date().toISOString();
    const actor = req.adminUser?.name || 'Admin';

    if (cfg.provider === 'none') {
      const saved = await saveCloudSyncConfig({
        ...cfg,
        enabled: false,
        last_tested_at: nowIso,
        last_status: 'unconfigured',
        last_status_message: 'Sincronização em nuvem desativada (modo servidor/local).',
      });
      broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor });
      res.json({ ok: true, http_status: 200, mode: 'disabled', message: saved.last_status_message, cloud_sync: saved });
      return;
    }

    if (cfg.provider === 'firebase') {
      const projectId = cfg.firebase.project_id.trim();
      const apiKey = cfg.firebase.api_key.trim();
      const rawDbId = cfg.firebase.firestore_database_id.trim();
      const dbId = !rawDbId || rawDbId.toLowerCase() === '(default)' ? '(default)' : rawDbId;

      if (!projectId || !apiKey || !rawDbId) {
        const msg = 'Preencha Project ID, Web API Key e Firestore Database ID.';
        const saved = await saveCloudSyncConfig({
          ...cfg,
          last_tested_at: nowIso,
          last_status: 'unconfigured',
          last_status_message: msg,
        });
        broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor });
        res.status(400).json({ ok: false, http_status: 400, error_code: 'INVALID_ARGUMENT', mode: 'config_invalid', message: msg, cloud_sync: saved });
        return;
      }

      if (!/^[a-z][a-z0-9-]{4,62}$/.test(projectId)) {
        const msg = `Project ID inválido ("${projectId}"). Use apenas letras minúsculas, dígitos e hífens.`;
        const saved = await saveCloudSyncConfig({
          ...cfg,
          last_tested_at: nowIso,
          last_status: 'error',
          last_status_message: msg,
        });
        broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor });
        res.status(400).json({ ok: false, http_status: 400, error_code: 'INVALID_ARGUMENT', mode: 'config_invalid', message: msg, cloud_sync: saved });
        return;
      }

      if (dbId !== '(default)' && !/^[a-z][a-z0-9-]{2,126}$/.test(dbId)) {
        const msg = `Firestore Database ID inválido ("${dbId}").`;
        const saved = await saveCloudSyncConfig({
          ...cfg,
          last_tested_at: nowIso,
          last_status: 'error',
          last_status_message: msg,
        });
        broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor });
        res.status(400).json({ ok: false, http_status: 400, error_code: 'INVALID_ARGUMENT', mode: 'config_invalid', message: msg, cloud_sync: saved });
        return;
      }

      // 1) Se o navegador autenticado (Google) executou escrita+leitura real via Firebase SDK, persiste o resultado verificado
      const probe = body.client_probe;
      if (probe && (probe.mode === 'client_rw' || probe.mode === 'error') && typeof probe.ok === 'boolean') {
        const httpStatus = Number.isFinite(probe.httpStatus) ? Number(probe.httpStatus) : probe.ok ? 200 : 500;
        const safeMsg = String(probe.message || '').trim().slice(0, 300) || (
          probe.ok
            ? `Escrita e leitura reais validadas no Firestore (${projectId} / ${dbId}).`
            : `Falha no teste real do Firestore (HTTP ${httpStatus}).`
        );
        const saved = await saveCloudSyncConfig({
          ...cfg,
          last_tested_at: nowIso,
          last_status: probe.ok ? 'connected' : 'error',
          last_status_message: safeMsg,
        });
        broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor });
        console.info('[test-cloud:firebase]', {
          mode: probe.mode,
          ok: probe.ok,
          httpStatus,
          errorCode: probe.errorCode || '',
          projectId,
          databaseId: dbId,
          latencyMs: probe.latencyMs || 0,
        });
        res.json({
          ok: probe.ok,
          http_status: httpStatus,
          error_code: probe.errorCode || (probe.ok ? 'OK' : 'ERROR'),
          mode: probe.mode,
          latency_ms: probe.latencyMs || 0,
          message: safeMsg,
          cloud_sync: saved,
        });
        return;
      }

      // 2) Fallback real via Firestore REST API (nunca finge "connected" sem resposta HTTP real)
      const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/test/connection?key=${encodeURIComponent(apiKey)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const startedAt = Date.now();
      let ok = false;
      let httpStatus = 0;
      let errorCode = '';
      let message = '';
      try {
        const resp = await fetch(restUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        httpStatus = resp.status;
        const rawText = await resp.text().catch(() => '');
        let fbErrStatus = '';
        let fbErrMsg = '';
        if (rawText) {
          try {
            const parsed = JSON.parse(rawText) as { error?: { status?: string; message?: string } };
            fbErrStatus = String(parsed?.error?.status || '');
            fbErrMsg = String(parsed?.error?.message || '');
          } catch {
            // mantém rawText truncado
          }
        }
        const latencyMs = Date.now() - startedAt;

        if (resp.ok) {
          ok = true;
          errorCode = 'OK';
          message = `HTTP 200: Banco Firestore "${dbId}" (${projectId}) acessível (${latencyMs}ms). Faça login Google para validar escrita real.`;
        } else if (resp.status === 404 || fbErrStatus === 'NOT_FOUND') {
          ok = false;
          errorCode = fbErrStatus || 'NOT_FOUND';
          message = `HTTP ${resp.status} (${errorCode}): Banco "${dbId}" não encontrado no projeto "${projectId}". ${fbErrMsg || ''}`.trim();
        } else if (resp.status === 403 || fbErrStatus === 'PERMISSION_DENIED') {
          ok = false;
          errorCode = fbErrStatus || 'PERMISSION_DENIED';
          message = `HTTP 403 (PERMISSION_DENIED): Banco "${dbId}" existe e está ativo em "${projectId}", mas as regras do Firestore exigem login Google verificado (Admin) para leitura e escrita.`;
        } else if (resp.status === 400 || fbErrStatus === 'INVALID_ARGUMENT') {
          ok = false;
          errorCode = fbErrStatus || 'INVALID_ARGUMENT';
          message = `HTTP ${resp.status} (${errorCode}): Configuração inválida (${fbErrMsg || 'verifique API Key, Project ID e Database ID'}).`;
        } else {
          ok = false;
          errorCode = fbErrStatus || `HTTP_${resp.status}`;
          message = `HTTP ${resp.status} (${errorCode}): ${fbErrMsg || 'Resposta inesperada do Firestore.'}`;
        }
      } catch (fetchErr) {
        ok = false;
        const isTimeout = fetchErr instanceof Error && fetchErr.name === 'AbortError';
        httpStatus = isTimeout ? 504 : 502;
        errorCode = isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR';
        message = isTimeout
          ? `HTTP 504 (TIMEOUT): Tempo limite excedido ao consultar Firestore (${projectId} / ${dbId}).`
          : `HTTP 502 (NETWORK_ERROR): Falha de rede ao consultar Firestore (${fetchErr instanceof Error ? fetchErr.message : 'erro'}).`;
      } finally {
        clearTimeout(timer);
      }

      const latencyMs = Date.now() - startedAt;
      const saved = await saveCloudSyncConfig({
        ...cfg,
        last_tested_at: nowIso,
        last_status: ok ? 'connected' : 'error',
        last_status_message: message.slice(0, 300),
      });
      broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor });
      console.info('[test-cloud:firebase-rest]', {
        ok,
        httpStatus,
        errorCode,
        projectId,
        databaseId: dbId,
        latencyMs,
      });
      res.json({
        ok,
        http_status: httpStatus,
        error_code: errorCode,
        mode: 'rest_probe',
        latency_ms: latencyMs,
        message: saved.last_status_message,
        cloud_sync: saved,
      });
      return;
    }

    // Supabase test com proteção SSRF
    const urlCheck = validateSafeCloudHttpUrl(cfg.supabase.url);
    if (!urlCheck.ok) {
      const saved = await saveCloudSyncConfig({
        ...cfg,
        last_tested_at: nowIso,
        last_status: 'error',
        last_status_message: urlCheck.error,
      });
      broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor });
      res.status(400).json({ ok: false, http_status: 400, error_code: 'INVALID_URL', message: urlCheck.error, cloud_sync: saved });
      return;
    }

    const anonKey = cfg.supabase.anon_key.trim();
    if (!anonKey) {
      const msg = 'Informe a chave pública anon do projeto Supabase.';
      const saved = await saveCloudSyncConfig({
        ...cfg,
        last_tested_at: nowIso,
        last_status: 'unconfigured',
        last_status_message: msg,
      });
      broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor });
      res.status(400).json({ ok: false, http_status: 400, error_code: 'MISSING_KEY', message: msg, cloud_sync: saved });
      return;
    }

    const table = encodeURIComponent(cfg.supabase.orders_table || 'seguradoras_orders');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    let ok = false;
    let httpStatus = 0;
    let message = '';
    try {
      const resp = await fetch(`${urlCheck.origin}/rest/v1/${table}?select=id&limit=1`, {
        method: 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
        signal: controller.signal,
      });
      httpStatus = resp.status;
      if (resp.ok) {
        ok = true;
        message = `Conexão validada com Supabase (${urlCheck.origin}, tabela ${cfg.supabase.orders_table}).`;
      } else {
        const bodyText = (await resp.text().catch(() => '')).slice(0, 180);
        ok = false;
        message =
          resp.status === 404 || /relation .* does not exist/i.test(bodyText)
            ? `Conexão com Supabase OK, mas a tabela "${cfg.supabase.orders_table}" ainda não foi criada. Execute o script SQL indicado.`
            : `Supabase respondeu HTTP ${resp.status}. Verifique URL, chave anon e políticas RLS.`;
      }
    } catch (fetchErr) {
      ok = false;
      httpStatus = fetchErr instanceof Error && fetchErr.name === 'AbortError' ? 504 : 502;
      message =
        fetchErr instanceof Error && fetchErr.name === 'AbortError'
          ? 'Tempo limite excedido ao conectar ao Supabase.'
          : 'Não foi possível conectar ao servidor Supabase informado.';
    } finally {
      clearTimeout(timer);
    }

    const saved = await saveCloudSyncConfig({
      ...cfg,
      last_tested_at: nowIso,
      last_status: ok ? 'connected' : 'error',
      last_status_message: message,
    });
    broadcastSeguradorasEvent({ type: 'cloud_sync_updated', actor });
    res.json({ ok, http_status: httpStatus, message, cloud_sync: saved });
  } catch (err) {
    console.error('Error in POST /api/admin/integrations/test-cloud:', err);
    res.status(500).json({ ok: false, http_status: 500, message: 'Falha ao testar banco em nuvem.' });
  }
});

// Aba BOX & Relatório: Configurações, Acesso, Senha e SEO
app.get(
  '/api/admin/box-relatorio-config',
  requireAuth,
  requireAdminOnly,
  async (_req: AuthRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const config = await getAdminPanelModulesConfig();
      res.json(config);
    } catch (err) {
      console.error('Error in GET /api/admin/box-relatorio-config:', err);
      res.status(500).json({ error: 'Falha ao carregar configurações de BOX e Relatório.' });
    }
  }
);

app.put(
  '/api/admin/box-relatorio-config',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const result = await saveAdminPanelModulesConfig(body);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, config: result.config });
    } catch (err) {
      console.error('Error in PUT /api/admin/box-relatorio-config:', err);
      res.status(500).json({ error: 'Falha ao salvar configurações de BOX e Relatório.' });
    }
  }
);

app.post(
  '/api/admin/box-relatorio-config/password',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const { action, new_password } = (req.body || {}) as {
        action?: 'set' | 'clear' | 'revoke';
        new_password?: string;
      };

      if (action === 'set') {
        const result = await setAdminPanelPassword(
          typeof new_password === 'string' ? new_password : ''
        );
        if (!result.ok) {
          res.status(400).json({ error: result.error });
          return;
        }
        clearPanelSessionCookie(res);
        let refreshedAdminToken: string | undefined;
        if (req.adminAuthMethod === 'password') {
          refreshedAdminToken = issueAdminPasswordToken();
          setAdminSessionCookie(res, refreshedAdminToken);
        }
        const config = await getAdminPanelModulesConfig();
        res.json({
          ok: true,
          message:
            'Senha única de acesso (Gestor, /box e /relatorio) atualizada e sessões anteriores encerradas.',
          config,
          ...(refreshedAdminToken ? { adminToken: refreshedAdminToken } : {}),
        });
        return;
      }

      if (action === 'clear') {
        await clearAdminPanelPassword();
        clearPanelSessionCookie(res);
        clearAdminSessionCookie(res);
        const config = await getAdminPanelModulesConfig();
        res.json({
          ok: true,
          message: 'Senha personalizada removida do banco de dados.',
          config,
        });
        return;
      }

      if (action === 'revoke') {
        await revokeAllPanelSessions();
        clearPanelSessionCookie(res);
        let refreshedAdminToken: string | undefined;
        if (req.adminAuthMethod === 'password') {
          refreshedAdminToken = issueAdminPasswordToken();
          setAdminSessionCookie(res, refreshedAdminToken);
        }
        const config = await getAdminPanelModulesConfig();
        res.json({
          ok: true,
          message: 'Todas as sessões ativas de /box e /relatorio foram encerradas.',
          config,
          ...(refreshedAdminToken ? { adminToken: refreshedAdminToken } : {}),
        });
        return;
      }

      res.status(400).json({ error: 'Ação de senha inválida.' });
    } catch (err) {
      console.error('Error in POST /api/admin/box-relatorio-config/password:', err);
      res.status(500).json({ error: 'Falha ao atualizar a senha de acesso do painel.' });
    }
  }
);

app.post(
  '/api/admin/box-relatorio-config/test',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const {
        target = 'box_grid',
        url,
        method,
        headers_json,
        body_json,
        schema,
        company_id,
        timeout_ms,
      } = (req.body || {}) as {
        target?: 'box_grid' | 'box_consultores' | 'relatorio' | 'seguradoras';
        url?: string;
        method?: string;
        headers_json?: string;
        body_json?: string;
        schema?: string;
        company_id?: string | number;
        timeout_ms?: number;
      };

      const urlCheck = validateSafeExternalPanelUrl(url, {
        allowEmpty: false,
        allowTemplatePlaceholders: target === 'seguradoras',
        fieldLabel:
          target === 'relatorio'
            ? 'URL da API do Relatório'
            : target === 'seguradoras'
              ? 'URL da API de Seguradoras'
              : 'URL do endpoint BOX',
      });
      if (!urlCheck.ok) {
        res.status(400).json({ ok: false, error: urlCheck.error });
        return;
      }

      const headersCheck = parseAndValidateHeadersJson(headers_json || '{}');
      if (!headersCheck.ok) {
        res.status(400).json({ ok: false, error: headersCheck.error });
        return;
      }

      const cleanMethod = normalizeHttpMethod(method, 'POST');
      const cleanSchema = normalizeMicroWorkSchema(schema || DEFAULT_MICROWORK_SCHEMA);
      const companyIdNum =
        Number.parseInt(normalizeMicroWorkCompanyId(company_id || DEFAULT_MICROWORK_COMPANY_ID), 10) ||
        3;

      const sampleVars =
        target === 'relatorio'
          ? { ...SAMPLE_RELATORIO_TEMPLATE_VARS, idEmpresa: companyIdNum }
          : target === 'seguradoras'
            ? { ...SAMPLE_SEGURADORAS_TEMPLATE_VARS, idEmpresa: companyIdNum }
            : target === 'box_consultores'
              ? SAMPLE_BOX_CONSULTORES_TEMPLATE_VARS
              : { ...SAMPLE_BOX_GRID_TEMPLATE_VARS, idEmpresa: companyIdNum };

      const bodyCheck = validateJsonBodyTemplate(body_json || '{}', sampleVars);
      if (!bodyCheck.ok) {
        res.status(400).json({ ok: false, error: bodyCheck.error });
        return;
      }

      const resolvedTestUrl =
        target === 'seguradoras'
          ? urlCheck.value
              .replace(/\{\{cnv\}\}/g, encodeURIComponent(String(sampleVars.cnv || 'rmf2k')))
              .replace(/\{\{schema\}\}/g, encodeURIComponent(cleanSchema))
              .replace(/\{idEmpresa\}/g, String(companyIdNum))
          : urlCheck.value;
      const payloadObj = interpolateJsonTemplate(bodyCheck.formatted, sampleVars);
      const finalUrl =
        cleanMethod === 'GET' ? appendJsonParamsToUrl(resolvedTestUrl, payloadObj) : resolvedTestUrl;
      const serializedBody = cleanMethod === 'POST' ? JSON.stringify(payloadObj) : undefined;

      const [mwRow, panelSecrets] = await Promise.all([
        getIntegrationRow('microwork'),
        getStoredPanelSecrets(),
      ]);
      const baseToken = normalizeBearerToken(process.env.MICROWORK_TOKEN || mwRow?.secretValue || '');
      const token = getEffectiveMicroWorkToken(mwRow?.secretValue);
      const cookie = (panelSecrets.cookie || process.env.MICROWORK_COOKIE || '')
        .replace(/[\r\n]/g, '')
        .trim();

      const startedAt = Date.now();
      const { resp, rawText } = await executeQueuedMicroWorkRequest({
        url: finalUrl,
        method: cleanMethod,
        timeoutMs: Math.min(clampTimeoutMs(timeout_ms, 15000), 20000),
        dbSecretValue: mwRow?.secretValue,
        baseToken,
        logContext: `admin-test:${target}`,
        ...(serializedBody !== undefined ? { body: serializedBody } : {}),
        buildHeaders: (effectiveToken) => {
          const reqHeaders: Record<string, string> = {
            Accept: 'application/json, text/plain, */*',
            ...(cleanMethod === 'POST' ? { 'Content-Type': 'application/json; charset=UTF-8' } : {}),
            Origin: 'https://microworkcloud.com.br',
            Referer: 'https://microworkcloud.com.br/cloud/',
            'x-schema': cleanSchema,
            ...headersCheck.headers,
          };
          const tok = effectiveToken || token;
          if (tok) reqHeaders.Authorization = `Bearer ${tok}`;
          if (cookie) reqHeaders.Cookie = cookie;
          return reqHeaders;
        },
      });
      const latencyMs = Date.now() - startedAt;
      const contentType = resp.headers.get('content-type') || 'desconhecido';
      const looksHtml = /<!doctype|<html/i.test(rawText);

      let recordCount: number | null = null;
      let preview = rawText.trim().slice(0, 420);
      if (!looksHtml && rawText.trim()) {
        try {
          const parsed = JSON.parse(rawText) as unknown;
          if (Array.isArray(parsed)) {
            recordCount = parsed.length;
          } else if (parsed && typeof parsed === 'object') {
            const obj = parsed as Record<string, unknown>;
            const arr =
              (Array.isArray(obj.data) && obj.data) ||
              (Array.isArray(obj.items) && obj.items) ||
              (Array.isArray(obj.registros) && obj.registros) ||
              (Array.isArray(obj.Data) && obj.Data) ||
              null;
            if (arr) recordCount = arr.length;
          }
          preview = JSON.stringify(parsed, null, 2).slice(0, 420);
        } catch {
          // mantem preview em texto
        }
      }

      const isTokenLocked409 =
        resp.status === 409 && /token\s+locked\s+due\s+to\s+concurrent\s+access/i.test(rawText);
      const isCloudflareHtml403 = resp.status === 403 && looksHtml;

      res.json({
        ok: resp.ok && !looksHtml,
        status: resp.status,
        latencyMs,
        method: cleanMethod,
        url: finalUrl,
        contentType,
        recordCount,
        preview,
        message: resp.ok
          ? looksHtml
            ? `Endpoint respondeu HTTP ${resp.status} em HTML (verifique autenticação/URL).`
            : `Conexão validada com sucesso (HTTP ${resp.status} em ${latencyMs}ms).`
          : isTokenLocked409
            ? 'MicroWork bloqueou o token (HTTP 409 · Token locked due to concurrent access). A sessão do token está expirada ou em uso simultâneo — cole um novo Token Bearer / Token API em Acesso, Senha & Credenciais.'
            : isCloudflareHtml403
              ? 'MicroWork/Cloudflare retornou HTTP 403 em HTML. Atualize o Token Bearer e o Cookie de sessão na sub-aba Acesso, Senha & Credenciais.'
              : `Endpoint retornou HTTP ${resp.status} (${resp.statusText || 'erro'}).`,
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      res.status(200).json({
        ok: false,
        status: isTimeout ? 504 : 502,
        latencyMs: 0,
        message: isTimeout
          ? 'Tempo limite excedido ao testar o endpoint.'
          : `Falha ao testar endpoint: ${err instanceof Error ? err.message : 'erro de rede'}`,
      });
    }
  }
);

// Módulo Restrito de Seguradoras (Acesso: Consultores + Administradores)
app.get('/api/seguradoras/state', requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const consultantScope =
      req.adminUser?.role === 'consultant' ? req.adminUser.username : undefined;
    const [state, cloudSync] = await Promise.all([
      getSeguradorasState(consultantScope),
      getCloudSyncConfig(),
    ]);
    res.json({
      ...state,
      cloud_sync: cloudSync,
    });
  } catch (err) {
    console.error('Error in GET /api/seguradoras/state:', err);
    res.status(500).json({ error: 'Falha ao carregar dados de Seguradoras.' });
  }
});

app.get('/api/seguradoras/events', requireAuth, (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(': connected\n\n');
  seguradorasSseClients.add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      seguradorasSseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    seguradorasSseClients.delete(res);
  });
});

app.post('/api/seguradoras/insurers', requireAuth, requireNotMecanicoWrite, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!req.adminUser) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  try {
    const result = await ensureInsurerCatalogEntry({
      name: typeof req.body?.name === 'string' ? req.body.name : '',
      entity_type: typeof req.body?.entity_type === 'string' ? req.body.entity_type : undefined,
    });
    const insurersList = await listInsurersOrdered();
    if (result.created) {
      broadcastSeguradorasEvent({
        type: 'insurers_updated',
        actor: req.adminUser.name,
      });
      void mirrorSeguradorasToCloud({ insurers: insurersList });
    }
    res.json({
      ok: true,
      insurer: result.insurer,
      created: result.created,
      insurers: insurersList,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Falha ao cadastrar associação ou seguradora.',
    });
  }
});

app.post('/api/seguradoras/orders', requireAuth, requireNotMecanicoWrite, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!req.adminUser) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const saved = await upsertInsurerOrder(body, req.adminUser);
    const insurersList = await listInsurersOrdered();
    broadcastSeguradorasEvent({
      type: 'order_upsert',
      orderId: saved.id,
      actor: req.adminUser.name,
    });
    void mirrorSeguradorasToCloud({ orders: [saved], insurers: insurersList });
    res.json({ ok: true, order: saved, insurers: insurersList });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao salvar OS de seguradora.';
    res.status(message.includes('responsabilidade') ? 403 : 400).json({ error: message });
  }
});

app.put('/api/seguradoras/orders/:id', requireAuth, requireNotMecanicoWrite, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!req.adminUser) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const saved = await upsertInsurerOrder(
      { ...body, id: String(req.params.id || '') },
      req.adminUser
    );
    const insurersList = await listInsurersOrdered();
    broadcastSeguradorasEvent({
      type: 'order_upsert',
      orderId: saved.id,
      actor: req.adminUser.name,
    });
    void mirrorSeguradorasToCloud({ orders: [saved], insurers: insurersList });
    res.json({ ok: true, order: saved, insurers: insurersList });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao atualizar OS de seguradora.';
    res.status(message.includes('responsabilidade') ? 403 : 400).json({ error: message });
  }
});

app.delete('/api/seguradoras/orders/:id', requireAuth, requireNotMecanicoWrite, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!req.adminUser) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  try {
    const orderId = String(req.params.id || '').trim();
    const result = await deleteInsurerOrder(orderId, req.adminUser);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastSeguradorasEvent({
      type: 'order_delete',
      orderId,
      actor: req.adminUser.name,
    });
    void mirrorSeguradorasToCloud({ deletedOrderId: orderId });
    res.json({ ok: true });
  } catch (err) {
    console.error('Error in DELETE /api/seguradoras/orders/:id:', err);
    res.status(500).json({ error: 'Falha ao remover OS de seguradora.' });
  }
});

app.post('/api/seguradoras/orders/merge', requireAuth, requireNotMecanicoWrite, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!req.adminUser) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  try {
    const incoming = Array.isArray(req.body?.orders)
      ? req.body.orders
      : Array.isArray(req.body)
        ? req.body
        : null;
    if (!incoming) {
      res.status(400).json({ error: 'Informe a lista de OS para mesclar.' });
      return;
    }
    const result = await mergeInsurerOrdersInDb(incoming);
    broadcastSeguradorasEvent({
      type: 'orders_merged',
      actor: req.adminUser.name,
    });
    void mirrorSeguradorasToCloud({ orders: result.mergedOrders });
    const scopedOrders =
      req.adminUser.role === 'consultant' && req.adminUser.username
        ? result.mergedOrders.filter(
            (o) =>
              normalizeConsultantUsername(o.consultant_username) ===
              normalizeConsultantUsername(req.adminUser!.username || '')
          )
        : result.mergedOrders;
    res.json({ ok: true, ...result, mergedOrders: scopedOrders });
  } catch (err) {
    console.error('Error in POST /api/seguradoras/orders/merge:', err);
    res.status(500).json({ error: 'Falha ao mesclar OS importadas.' });
  }
});

// Administração de Seguradoras e Consultores (Somente Administrador)
app.post(
  '/api/admin/seguradoras/insurers',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const insurer = await upsertInsurer({
        id: typeof req.body?.id === 'string' ? req.body.id : undefined,
        name: typeof req.body?.name === 'string' ? req.body.name : '',
        entity_type: typeof req.body?.entity_type === 'string' ? req.body.entity_type : undefined,
        phone: typeof req.body?.phone === 'string' ? req.body.phone : '',
        notes: typeof req.body?.notes === 'string' ? req.body.notes : '',
        active: req.body?.active !== false,
        sort_order: req.body?.sort_order !== undefined ? Number(req.body.sort_order) : undefined,
      });
      const insurersList = await listInsurersOrdered();
      broadcastSeguradorasEvent({
        type: 'insurers_updated',
        actor: req.adminUser?.name || 'Admin',
      });
      void mirrorSeguradorasToCloud({ insurers: insurersList });
      res.json({ ok: true, insurer, insurers: insurersList });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Falha ao salvar seguradora.',
      });
    }
  }
);

app.delete(
  '/api/admin/seguradoras/insurers/:id',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const insurerId = String(req.params.id || '').trim();
      await deleteInsurer(insurerId);
      const insurersList = await listInsurersOrdered();
      broadcastSeguradorasEvent({
        type: 'insurers_updated',
        actor: req.adminUser?.name || 'Admin',
      });
      void mirrorSeguradorasToCloud({ deletedInsurerId: insurerId });
      res.json({ ok: true, insurers: insurersList });
    } catch (err) {
      console.error('Error in DELETE /api/admin/seguradoras/insurers/:id:', err);
      res.status(500).json({ error: 'Falha ao remover seguradora.' });
    }
  }
);

// Redefinição de senha de consultores por Gestor ou Administrador (sem exigir senha atual)
app.post(
  '/api/seguradoras/consultants/:username/password',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const role = req.adminUser?.role;
    if (!req.adminUser || (role !== 'gestor' && role !== 'admin' && role !== 'superadmin')) {
      res.status(403).json({
        error: 'Apenas Gestores ou Administradores podem redefinir senhas de consultores.',
      });
      return;
    }
    try {
      const result = await adminUpdateConsultantPassword(String(req.params.username || ''), {
        resetToDefault: Boolean(req.body?.reset_to_default),
        newPassword: typeof req.body?.new_password === 'string' ? req.body.new_password : '',
        actorRole: role,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        consultant: result.profile,
        default_label: result.defaultLabel,
      });
    } catch (err) {
      console.error('Error in POST /api/seguradoras/consultants/:username/password:', err);
      res.status(500).json({ error: 'Falha ao atualizar senha do consultor.' });
    }
  }
);

app.post(
  '/api/admin/seguradoras/consultants/:username/password',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const result = await adminUpdateConsultantPassword(String(req.params.username || ''), {
        resetToDefault: Boolean(req.body?.reset_to_default),
        newPassword: typeof req.body?.new_password === 'string' ? req.body.new_password : '',
        actorRole: req.adminUser?.role || 'admin',
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        consultant: result.profile,
        default_label: result.defaultLabel,
      });
    } catch (err) {
      console.error('Error updating consultant password:', err);
      res.status(500).json({ error: 'Falha ao atualizar senha do consultor.' });
    }
  }
);

app.post(
  '/api/admin/seguradoras/consultants/:username/active',
  requireAuth,
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const result = await adminSetConsultantActive(
        String(req.params.username || ''),
        Boolean(req.body?.active)
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true, consultant: result.profile });
    } catch (err) {
      console.error('Error updating consultant status:', err);
      res.status(500).json({ error: 'Falha ao alterar status do consultor.' });
    }
  }
);

// File upload for model photos, favicon, logo, og:image, gestor logo (persisted in Cloud SQL + disk cache)
app.post('/api/upload', requireAuth, requireAdminOnly, (req: AuthRequest, res: Response) => {
  upload.single('file')(req, res, (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({
            error: 'Arquivo muito grande. O limite máximo permitido é de 8 MB.',
          });
          return;
        }
        res.status(400).json({
          error: `Falha no envio do arquivo (${err.code}).`,
        });
        return;
      }
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao processar arquivo de imagem.',
      });
      return;
    }
    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      res.status(400).json({ error: 'Nenhum arquivo de imagem foi recebido.' });
      return;
    }
    void persistUploadedFile(req.file.buffer, req.file.originalname, req.file.mimetype)
      .then((saved) => res.json({ url: saved.url }))
      .catch((saveErr) => {
        console.error('Error persisting uploaded file to Cloud SQL:', saveErr);
        res.status(500).json({ error: 'Falha ao salvar imagem no banco de dados.' });
      });
  });
});

// Fallback JSON base64 upload when multipart/form-data is interrupted by proxy/browser
app.post('/api/upload-base64', requireAuth, requireAdminOnly, async (req: AuthRequest, res: Response) => {
  try {
    const { filename, mimeType, dataBase64 } = req.body as {
      filename?: string;
      mimeType?: string;
      dataBase64?: string;
    };

    if (typeof dataBase64 !== 'string' || !dataBase64.trim()) {
      res.status(400).json({ error: 'Nenhum dado de imagem foi recebido.' });
      return;
    }

    const rawExt = path.extname(String(filename || '')).toLowerCase();
    const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
    const mimeExt = MIME_TO_EXT[cleanMime] || '';
    const ext = ALLOWED_UPLOAD_EXTS.has(rawExt) ? rawExt : ALLOWED_UPLOAD_EXTS.has(mimeExt) ? mimeExt : '';

    if (!ext && !cleanMime.startsWith('image/')) {
      res.status(400).json({
        error: 'Formato inválido. Envie apenas imagens PNG, JPG, WEBP, SVG ou ICO.',
      });
      return;
    }

    const cleanB64 = dataBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length === 0) {
      res.status(400).json({ error: 'O arquivo de imagem está vazio.' });
      return;
    }
    if (buffer.length > 8 * 1024 * 1024) {
      res.status(400).json({
        error: 'Arquivo muito grande. O limite máximo permitido é de 8 MB.',
      });
      return;
    }

    const saved = await persistUploadedFile(buffer, String(filename || `upload${ext || '.png'}`), cleanMime);
    res.json({ url: saved.url });
  } catch (err) {
    console.error('Error in /api/upload-base64:', err);
    res.status(500).json({ error: 'Falha ao salvar arquivo de imagem no servidor.' });
  }
});

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function upsertHtmlMeta(
  html: string,
  attr: 'name' | 'property',
  key: string,
  content: string
): string {
  const safeVal = escapeHtmlAttr(content);
  const tag = `<meta ${attr}="${key}" content="${safeVal}" />`;
  const regex = new RegExp(`<meta\\s+[^>]*${attr}=["']${key}["'][^>]*>`, 'i');
  if (regex.test(html)) {
    return html.replace(regex, tag);
  }
  return html.replace(/<\/head>/i, `    ${tag}\n  </head>`);
}

function removeHtmlMeta(html: string, attr: 'name' | 'property', key: string): string {
  const regex = new RegExp(`\\s*<meta\\s+[^>]*${attr}=["']${key}["'][^>]*>\\s*`, 'gi');
  return html.replace(regex, '\n    ');
}

function upsertHtmlCanonical(html: string, href: string): string {
  const safeVal = escapeHtmlAttr(href);
  const tag = `<link rel="canonical" href="${safeVal}" />`;
  const regex = /<link\s+[^>]*rel=["']canonical["'][^>]*>/i;
  if (regex.test(html)) {
    return html.replace(regex, tag);
  }
  return html.replace(/<\/head>/i, `    ${tag}\n  </head>`);
}

function upsertHtmlJsonLd(html: string, jsonLdObj: unknown): string {
  const safeJson = JSON.stringify(jsonLdObj).replace(/</g, '\\u003c');
  const scriptTag = `<script type="application/ld+json" data-rodaleve-jsonld="true">${safeJson}</script>`;
  const regex = /<script\s+[^>]*data-rodaleve-jsonld=["']true["'][^>]*>[\s\S]*?<\/script>/i;
  if (regex.test(html)) {
    return html.replace(regex, scriptTag);
  }
  return html.replace(/<\/head>/i, `    ${scriptTag}\n  </head>`);
}

function removeHtmlJsonLd(html: string): string {
  return html.replace(/\s*<script\s+[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '\n    ');
}

function resolvePublicOrigin(
  seo: Parameters<typeof resolveCanonicalBaseUrl>[0],
  hostHeader: string | undefined
): string {
  const reqOrigin =
    hostHeader && !/^localhost(?::|$)|^127\.0\.0\.1(?::|$)/i.test(hostHeader)
      ? `https://${hostHeader}`
      : undefined;
  return resolveCanonicalBaseUrl(seo, reqOrigin);
}

function getKnownOgDimensions(urlOrPath: string): { width?: string; height?: string } {
  const clean = urlOrPath.split('?')[0].toLowerCase();
  if (clean.includes('open-graph_0af5280d.webp')) {
    return { width: '1678', height: '937' };
  }
  if (clean.endsWith('/og-image.jpg')) {
    return { width: '1200', height: '670' };
  }
  return {};
}

async function resolvePublicOgImageUrl(
  rawOgImage: string | undefined,
  publicOrigin: string,
  distDir: string
): Promise<{ url: string; mime: string; width?: string; height?: string }> {
  const defaultUrl = `${publicOrigin}/assets/aistudio/open-graph_0af5280d.webp`;
  const defaultMeta = {
    url: defaultUrl,
    mime: 'image/webp',
    width: '1678',
    height: '937',
  };
  const raw = (rawOgImage || '').trim();
  if (!raw || raw.startsWith('data:')) {
    return defaultMeta;
  }
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    const ext = raw.split('?')[0].split('.').pop()?.toLowerCase() || 'jpg';
    const mime =
      ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : ext === 'svg'
            ? 'image/svg+xml'
            : 'image/jpeg';
    return { url: raw, mime, ...getKnownOgDimensions(raw) };
  }
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  if (normalized.startsWith('/uploads/')) {
    const filename = path.basename(normalized);
    const existingFile = filename ? await readUploadedFile(filename) : null;
    if (!filename || !existingFile) {
      return defaultMeta;
    }
    const ext = path.extname(filename).toLowerCase();
    const mime =
      existingFile.mimeType ||
      (ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : ext === '.svg'
            ? 'image/svg+xml'
            : 'image/jpeg');
    return { url: `${publicOrigin}/uploads/${filename}`, mime };
  }
  if (normalized.includes('rodaleve_og_banner')) {
    return defaultMeta;
  }
  const relPath = normalized.replace(/^\/+/, '');
  const distCandidate = path.join(distDir, relPath);
  const publicCandidate = path.join(process.cwd(), 'public', relPath);
  const resolvedDisk = fs.existsSync(distCandidate)
    ? distCandidate
    : fs.existsSync(publicCandidate)
      ? publicCandidate
      : null;
  if (resolvedDisk) {
    const ext = path.extname(resolvedDisk).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : ext === '.svg'
            ? 'image/svg+xml'
            : 'image/jpeg';
    const finalUrl = `${publicOrigin}${normalized}`;
    return { url: finalUrl, mime, ...getKnownOgDimensions(finalUrl) };
  }
  return defaultMeta;
}

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const publicAssetsDir = path.resolve(process.cwd(), 'public', 'assets');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '365d',
        immutable: true,
      })
    );
    if (fs.existsSync(publicAssetsDir)) {
      app.use(
        '/assets',
        express.static(publicAssetsDir, {
          maxAge: '30d',
        })
      );
    }
    app.use(
      '/src/assets',
      express.static(path.join(distDir, 'src/assets'), {
        maxAge: '30d',
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '30d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', async (req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      try {
        let html = fs.readFileSync(indexPath, 'utf8');
        const normalizedPath = req.path.replace(/\/+$/, '') || '/';
        const restrictedMetaMap: Record<string, { title: string; description: string; canonicalPath: string }> = {
          '/box': {
            title: 'BOX | Rodaleve',
            description: 'Acesso restrito — Acompanhamento interno de oficina Rodaleve.',
            canonicalPath: '/box',
          },
          '/relatorio': {
            title: 'Relatório Interno | Rodaleve',
            description: 'Acesso restrito — Relatórios internos da oficina Rodaleve.',
            canonicalPath: '/relatorio',
          },
          '/seguradoras': {
            title: 'Seguradoras & Associações | Rodaleve',
            description: 'Acesso restrito — Controle interno de seguradoras e associações Rodaleve.',
            canonicalPath: '/seguradoras',
          },
          '/login': {
            title: 'Acesso Restrito | Rodaleve',
            description: 'Área de autenticação exclusiva da equipe autorizada da Rodaleve.',
            canonicalPath: '/login',
          },
          '/gestor': {
            title: 'Gestor | Rodaleve',
            description: 'Acesso restrito à equipe autorizada da Rodaleve.',
            canonicalPath: '/gestor',
          },
        };
        const restrictedKey =
          normalizedPath === '/gestor' || normalizedPath.startsWith('/gestor/')
            ? '/gestor'
            : normalizedPath === '/login' || normalizedPath.startsWith('/login/')
              ? '/login'
              : normalizedPath === '/box' || normalizedPath.startsWith('/box/')
                ? '/box'
                : normalizedPath === '/relatorio' || normalizedPath.startsWith('/relatorio/')
                  ? '/relatorio'
                  : normalizedPath === '/seguradoras' || normalizedPath.startsWith('/seguradoras/')
                    ? '/seguradoras'
                    : null;
        const restrictedMeta = restrictedKey ? restrictedMetaMap[restrictedKey] : null;
        if (restrictedMeta) {
          const publicOrigin = resolvePublicOrigin(INITIAL_SEO_SETTINGS, req.get('host'));
          const canonicalUrl = `${publicOrigin}${restrictedMeta.canonicalPath}`;
          html = html.replace(
            /<title>[\s\S]*?<\/title>/i,
            `<title>${escapeHtmlAttr(restrictedMeta.title)}</title>`
          );
          html = upsertHtmlMeta(html, 'name', 'description', restrictedMeta.description);
          html = upsertHtmlMeta(html, 'name', 'robots', 'noindex, nofollow');
          html = removeHtmlMeta(html, 'name', 'keywords');
          html = upsertHtmlCanonical(html, canonicalUrl);
          html = upsertHtmlMeta(html, 'property', 'og:type', 'website');
          html = upsertHtmlMeta(html, 'property', 'og:site_name', 'Rodaleve Honda');
          html = upsertHtmlMeta(html, 'property', 'og:url', canonicalUrl);
          html = upsertHtmlMeta(html, 'property', 'og:title', restrictedMeta.title);
          html = upsertHtmlMeta(html, 'property', 'og:description', restrictedMeta.description);
          html = removeHtmlMeta(html, 'property', 'og:image');
          html = removeHtmlMeta(html, 'property', 'og:image:secure_url');
          html = removeHtmlMeta(html, 'property', 'og:image:type');
          html = removeHtmlMeta(html, 'property', 'og:image:width');
          html = removeHtmlMeta(html, 'property', 'og:image:height');
          html = removeHtmlMeta(html, 'property', 'og:image:alt');
          html = upsertHtmlMeta(html, 'name', 'twitter:card', 'summary');
          html = upsertHtmlMeta(html, 'name', 'twitter:title', restrictedMeta.title);
          html = upsertHtmlMeta(html, 'name', 'twitter:description', restrictedMeta.description);
          html = removeHtmlMeta(html, 'name', 'twitter:image');
          html = removeHtmlJsonLd(html);
        } else {
          const payload = await buildPublicBootstrapPayload().catch(() => null);
          const seo = payload?.seo || INITIAL_SEO_SETTINGS;
          const tracking = payload?.tracking_config || null;
          const publicOrigin = resolvePublicOrigin(seo, req.get('host'));
          const pageTitle = seo.meta_title || 'Oficina Rodaleve | Agende a Revisão da Sua Honda';
          const pageDesc =
            seo.meta_description ||
            'Consulte peças genuínas e valores estimados por modelo de cada revisão programada Honda na concessionária autorizada Rodaleve.';
          const ogTitle = seo.og_same_title ? pageTitle : seo.og_title || pageTitle;
          const ogDesc = seo.og_same_description ? pageDesc : seo.og_description || pageDesc;
          const ogUrl = seo.domain_config?.enabled
            ? `${publicOrigin}/`
            : seo.canonical_url?.trim() || `${publicOrigin}/`;
          const { url: ogImageUrl, mime: ogImageMime, width: ogWidth, height: ogHeight } =
            await resolvePublicOgImageUrl(seo.og_image, publicOrigin, distDir);

          html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(pageTitle)}</title>`);
          html = upsertHtmlMeta(html, 'name', 'description', pageDesc);
          html = upsertHtmlMeta(html, 'name', 'robots', seo.robots_policy || 'index, follow');
          html = upsertHtmlCanonical(html, ogUrl);
          html = upsertHtmlMeta(html, 'property', 'og:type', seo.og_type || 'website');
          html = upsertHtmlMeta(
            html,
            'property',
            'og:site_name',
            seo.company_name || seo.short_name || 'Rodaleve Honda'
          );
          html = upsertHtmlMeta(html, 'property', 'og:url', ogUrl);
          html = upsertHtmlMeta(html, 'property', 'og:title', ogTitle);
          html = upsertHtmlMeta(html, 'property', 'og:description', ogDesc);
          html = upsertHtmlMeta(html, 'property', 'og:image', ogImageUrl);
          html = upsertHtmlMeta(html, 'property', 'og:image:secure_url', ogImageUrl);
          html = upsertHtmlMeta(html, 'property', 'og:image:type', ogImageMime);
          if (ogWidth && ogHeight) {
            html = upsertHtmlMeta(html, 'property', 'og:image:width', ogWidth);
            html = upsertHtmlMeta(html, 'property', 'og:image:height', ogHeight);
          } else {
            html = removeHtmlMeta(html, 'property', 'og:image:width');
            html = removeHtmlMeta(html, 'property', 'og:image:height');
          }
          html = upsertHtmlMeta(html, 'name', 'twitter:card', seo.twitter_card || 'summary_large_image');
          html = upsertHtmlMeta(html, 'name', 'twitter:title', ogTitle);
          html = upsertHtmlMeta(html, 'name', 'twitter:description', ogDesc);
          html = upsertHtmlMeta(html, 'name', 'twitter:image', ogImageUrl);

          const jsonLdGraph = buildJsonLdGraph(
            seo,
            payload?.faqs || [],
            payload?.models || [],
            publicOrigin
          );
          html = upsertHtmlJsonLd(html, jsonLdGraph);

          const gscCode = extractGoogleSiteVerificationCode(
            tracking?.google_search_console?.verification_code
          );
          if (gscCode && !html.includes(`content="${escapeHtmlAttr(gscCode)}"`)) {
            html = html.replace(
              '</head>',
              `    <meta name="google-site-verification" content="${escapeHtmlAttr(gscCode)}" />\n  </head>`
            );
          }

          const fbVerify = (tracking?.meta_pixel?.domain_verification || '').trim();
          if (fbVerify) {
            html = upsertHtmlMeta(html, 'name', 'facebook-domain-verification', fbVerify);
          }

          if (payload) {
            const safeBootstrapJson = JSON.stringify(payload).replace(/</g, '\\u003c');
            const bootstrapScript = `<script id="__RODALEVE_BOOTSTRAP__" type="application/json">${safeBootstrapJson}</script>`;
            html = html.replace('</head>', `    ${bootstrapScript}\n  </head>`);
          }
        }
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.type('html').send(html);
      } catch {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.sendFile(indexPath);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rodaleve Honda server running on http://localhost:${PORT}`);
  });
}

void startServer();
