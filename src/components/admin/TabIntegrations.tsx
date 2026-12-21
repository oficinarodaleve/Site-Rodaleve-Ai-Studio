import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Eye,
  EyeOff,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  CloudSyncConfig,
  CloudSyncProvider,
  CustomIntegration,
  IntegrationsData,
  TrackingPixelsAdminConfig,
} from '../../types';
import { connectedFirebaseSummary } from '../../lib/firebase';
import { testFirestoreReadWriteConnection } from '../../lib/firestoreSync';
import {
  NATIVE_SUPABASE_TABLES_SQL,
  readStoredNativeSupabaseConfig,
  saveStoredNativeSupabaseConfig,
  testAndSyncNativeSupabase,
} from '../../lib/supabaseClient';
import { adminFetch } from '../../utils/adminAuth';
import {
  DEFAULT_CLOUD_SYNC_CONFIG,
  normalizeCloudSyncConfig,
} from '../../utils/bootstrapNormalize';
import {
  SUPABASE_SEGURADORAS_SQL,
  readStoredCloudSyncConfig,
  saveStoredCloudSyncConfig,
} from '../../utils/cloudSync';
import {
  saveGestorDraftCache,
  validateAndSummarizePayload,
} from '../../utils/gestorBackup';
import {
  extractGoogleSiteVerificationCode,
  sanitizeGoogleConversionLabel,
  sanitizeGoogleTagId,
  sanitizeGtmId,
  sanitizePixelId,
  sanitizeTikTokPixelId,
} from '../../utils/metaPixel';
import { formatDateTimeBR } from '../../utils/pricing';
import { loadSeguradorasOfflineCache } from '../../utils/seguradoras';
import {
  applyImportedPayloadToLocalCaches,
  buildEmbeddedStaffProfiles,
  isJsonResponse,
  markStaticHostMode,
  readCachedOrEmbeddedPublicBootstrap,
} from '../../utils/staticFallback';

const DEFAULT_TRACKING_PIXELS: TrackingPixelsAdminConfig = {
  gtm: { enabled: false, container_id: '' },
  ga4: { enabled: false, measurement_id: '' },
  google_ads: { enabled: false, ads_id: '', conversion_label: '' },
  meta_pixel: {
    enabled: false,
    pixel_id: '',
    has_capi_token: false,
    capi_token_masked: '',
    domain_verification: '',
  },
  tiktok_pixel: {
    enabled: false,
    pixel_id: '',
    has_events_token: false,
    events_token_masked: '',
  },
  google_search_console: {
    verification_code: '',
  },
};

function validateTrackingPixelsForm(
  cfg: TrackingPixelsAdminConfig,
  rawGscInput?: string
): string | null {
  const gtmId = cfg.gtm.container_id.trim().toUpperCase();
  const ga4Id = cfg.ga4.measurement_id.trim().toUpperCase();
  const adsId = cfg.google_ads.ads_id.trim().toUpperCase();
  const metaId = cfg.meta_pixel.pixel_id.trim();
  const ttId = cfg.tiktok_pixel.pixel_id.trim().toUpperCase();

  if (gtmId && !/^GTM-[A-Z0-9]{4,16}$/.test(gtmId)) {
    return 'ID do Contêiner GTM inválido. Use o formato GTM-XXXXXXX.';
  }
  if (ga4Id && !/^G-[A-Z0-9]{4,20}$/.test(ga4Id)) {
    return 'ID da Métrica GA4 inválido. Use o formato G-XXXXXXXXXX.';
  }
  if (adsId && !/^AW-[A-Z0-9]{5,20}$/.test(adsId)) {
    return 'ID da Tag do Google Ads inválido. Use o formato AW-123456789.';
  }
  if (metaId && !/^\d{5,25}$/.test(metaId)) {
    return 'ID do Pixel da Meta inválido. Informe apenas dígitos numéricos.';
  }
  if (ttId && !/^[A-Z0-9_-]{6,32}$/.test(ttId)) {
    return 'ID do Pixel do TikTok inválido. Informe letras e números (mínimo 6 caracteres).';
  }
  if ((rawGscInput || '').trim() && !extractGoogleSiteVerificationCode(rawGscInput)) {
    return 'Código ou tag do Google Search Console inválido. Cole a tag completa com content="..." ou apenas o código de verificação.';
  }
  return null;
}

interface TabIntegrationsProps {
  integrations: IntegrationsData;
  onSaved: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
  autoSaveEnabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onAutoSaveStart?: () => void;
  onAutoSaveComplete?: () => void;
  onAutoSaveError?: (msg?: string) => void;
}

export function TabIntegrations({
  integrations,
  onSaved,
  onToast,
  autoSaveEnabled = true,
  onDirtyChange,
  onAutoSaveStart,
  onAutoSaveComplete,
  onAutoSaveError,
}: TabIntegrationsProps) {
  const [mapsActive, setMapsActive] = useState(integrations.google_maps.active);
  const [mapsKey, setMapsKey] = useState(integrations.google_maps.custom_api_key);
  const [showMapsKey, setShowMapsKey] = useState(false);

  const DEFAULT_MW_ENDPOINT = 'https://microworkcloud.com.br';
  const DEFAULT_MW_SCHEMA = 'org000485';
  const DEFAULT_MW_COMPANY_ID = '3';

  const [mwAuto, setMwAuto] = useState(integrations.microwork.auto_sync_enabled);
  const [mwMode, setMwMode] = useState<'manual' | 'auto_api'>(
    integrations.microwork.update_mode
  );
  const [mwEndpoint, setMwEndpoint] = useState(
    integrations.microwork.endpoint_url || DEFAULT_MW_ENDPOINT
  );
  const [mwSchema, setMwSchema] = useState(
    integrations.microwork.schema || DEFAULT_MW_SCHEMA
  );
  const [mwCompanyId, setMwCompanyId] = useState(
    integrations.microwork.company_id || DEFAULT_MW_COMPANY_ID
  );
  const [mwNewToken, setMwNewToken] = useState('');
  const [showMwToken, setShowMwToken] = useState(false);
  const [mwFreq, setMwFreq] = useState<'daily' | 'weekly'>(
    integrations.microwork.frequency
  );

  const [customItems, setCustomItems] = useState<CustomIntegration[]>(
    integrations.custom_integrations || []
  );

  const [newIntName, setNewIntName] = useState('');
  const [newIntValue, setNewIntValue] = useState('');

  const incomingTp = integrations.tracking_pixels || DEFAULT_TRACKING_PIXELS;
  const [tpGtmEnabled, setTpGtmEnabled] = useState(incomingTp.gtm.enabled);
  const [tpGtmId, setTpGtmId] = useState(incomingTp.gtm.container_id);

  const [tpGa4Enabled, setTpGa4Enabled] = useState(incomingTp.ga4.enabled);
  const [tpGa4Id, setTpGa4Id] = useState(incomingTp.ga4.measurement_id);

  const [tpAdsEnabled, setTpAdsEnabled] = useState(incomingTp.google_ads.enabled);
  const [tpAdsId, setTpAdsId] = useState(incomingTp.google_ads.ads_id);
  const [tpAdsLabel, setTpAdsLabel] = useState(incomingTp.google_ads.conversion_label);

  const [tpMetaEnabled, setTpMetaEnabled] = useState(incomingTp.meta_pixel.enabled);
  const [tpMetaId, setTpMetaId] = useState(incomingTp.meta_pixel.pixel_id);
  const [tpMetaDomain, setTpMetaDomain] = useState(incomingTp.meta_pixel.domain_verification);
  const [tpMetaNewCapi, setTpMetaNewCapi] = useState('');
  const [tpMetaClearCapi, setTpMetaClearCapi] = useState(false);
  const [showMetaCapi, setShowMetaCapi] = useState(false);

  const [tpTtEnabled, setTpTtEnabled] = useState(incomingTp.tiktok_pixel.enabled);
  const [tpTtId, setTpTtId] = useState(incomingTp.tiktok_pixel.pixel_id);
  const [tpTtNewToken, setTpTtNewToken] = useState('');
  const [tpTtClearToken, setTpTtClearToken] = useState(false);
  const [showTtToken, setShowTtToken] = useState(false);

  const [tpGscVerification, setTpGscVerification] = useState(
    incomingTp.google_search_console?.verification_code || ''
  );

  const storedCloudSync = useMemo(() => readStoredCloudSyncConfig(), []);
  const serverCloudSync = normalizeCloudSyncConfig(integrations.cloud_sync);
  const initialCloudSync =
    serverCloudSync.provider !== 'none' || !storedCloudSync ? serverCloudSync : storedCloudSync;
  const storedNativeSb = useMemo(() => readStoredNativeSupabaseConfig(), []);
  const [cloudProvider, setCloudProvider] = useState<CloudSyncProvider>(
    initialCloudSync.provider !== 'none'
      ? initialCloudSync.provider
      : storedNativeSb?.url && storedNativeSb?.anon_key
        ? 'supabase'
        : 'none'
  );
  const [cloudEnabled, setCloudEnabled] = useState(
    initialCloudSync.enabled || Boolean(storedNativeSb?.enabled && storedNativeSb?.url)
  );
  const [cloudSyncConfig, setCloudSyncConfig] = useState(initialCloudSync.sync_gestor_config);
  const [cloudSyncAnalytics, setCloudSyncAnalytics] = useState(initialCloudSync.sync_analytics);
  const [cloudFbApiKey, setCloudFbApiKey] = useState(initialCloudSync.firebase.api_key);
  const [cloudFbAuthDomain, setCloudFbAuthDomain] = useState(initialCloudSync.firebase.auth_domain);
  const [cloudFbProjectId, setCloudFbProjectId] = useState(initialCloudSync.firebase.project_id);
  const [cloudFbAppId, setCloudFbAppId] = useState(initialCloudSync.firebase.app_id);
  const [cloudFbDbId, setCloudFbDbId] = useState(initialCloudSync.firebase.firestore_database_id);
  const [cloudSbUrl, setCloudSbUrl] = useState(
    initialCloudSync.supabase.url || storedNativeSb?.url || ''
  );
  const [cloudSbAnonKey, setCloudSbAnonKey] = useState(
    initialCloudSync.supabase.anon_key || storedNativeSb?.anon_key || ''
  );
  const [cloudSbOrdersTable, setCloudSbOrdersTable] = useState(
    initialCloudSync.supabase.orders_table
  );
  const [cloudSbInsurersTable, setCloudSbInsurersTable] = useState(
    initialCloudSync.supabase.insurers_table
  );
  const [cloudSbStateTable, setCloudSbStateTable] = useState(initialCloudSync.supabase.state_table);
  const [showSbKey, setShowSbKey] = useState(false);
  const [showSupabaseSql, setShowSupabaseSql] = useState(false);
  const [testingCloud, setTestingCloud] = useState(false);
  const [cloudLastStatus, setCloudLastStatus] = useState<CloudSyncConfig['last_status']>(
    initialCloudSync.last_status || 'unconfigured'
  );
  const [cloudLastTestedAt, setCloudLastTestedAt] = useState<string | undefined>(
    initialCloudSync.last_tested_at || undefined
  );
  const [nativeSupabaseConnected, setNativeSupabaseConnected] = useState<boolean>(
    Boolean(
      storedNativeSb?.connected ||
        (initialCloudSync.provider === 'supabase' && initialCloudSync.last_status === 'connected')
    )
  );
  const [nativeSupabaseSyncedAt, setNativeSupabaseSyncedAt] = useState<string | undefined>(
    storedNativeSb?.last_synced_at || initialCloudSync.last_tested_at || undefined
  );
  const [cloudTestFeedback, setCloudTestFeedback] = useState<{
    ok: boolean;
    msg: string;
    httpStatus?: number;
    errorCode?: string;
    mode?: string;
    latencyMs?: number;
  } | null>(() => {
    if (initialCloudSync.provider === 'firebase' && initialCloudSync.last_status_message) {
      return {
        ok: initialCloudSync.last_status === 'connected',
        msg: initialCloudSync.last_status_message,
      };
    }
    if (storedNativeSb?.last_status_message) {
      return {
        ok: Boolean(storedNativeSb.connected),
        msg: storedNativeSb.last_status_message,
      };
    }
    if (initialCloudSync.last_status_message) {
      return {
        ok: initialCloudSync.last_status === 'connected',
        msg: initialCloudSync.last_status_message,
      };
    }
    return null;
  });

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  useEffect(() => {
    setMapsActive(integrations.google_maps.active);
    setMapsKey(integrations.google_maps.custom_api_key);
    setMwAuto(integrations.microwork.auto_sync_enabled);
    setMwMode(integrations.microwork.update_mode);
    setMwEndpoint(integrations.microwork.endpoint_url || DEFAULT_MW_ENDPOINT);
    setMwSchema(integrations.microwork.schema || DEFAULT_MW_SCHEMA);
    setMwCompanyId(integrations.microwork.company_id || DEFAULT_MW_COMPANY_ID);
    setMwFreq(integrations.microwork.frequency);
    setCustomItems(integrations.custom_integrations || []);

    const tp = integrations.tracking_pixels || DEFAULT_TRACKING_PIXELS;
    setTpGtmEnabled(tp.gtm.enabled);
    setTpGtmId(tp.gtm.container_id);
    setTpGa4Enabled(tp.ga4.enabled);
    setTpGa4Id(tp.ga4.measurement_id);
    setTpAdsEnabled(tp.google_ads.enabled);
    setTpAdsId(tp.google_ads.ads_id);
    setTpAdsLabel(tp.google_ads.conversion_label);
    setTpMetaEnabled(tp.meta_pixel.enabled);
    setTpMetaId(tp.meta_pixel.pixel_id);
    setTpMetaDomain(tp.meta_pixel.domain_verification);
    setTpTtEnabled(tp.tiktok_pixel.enabled);
    setTpTtId(tp.tiktok_pixel.pixel_id);
    setTpGscVerification(tp.google_search_console?.verification_code || '');

    const cs = normalizeCloudSyncConfig(integrations.cloud_sync);
    const localSb = readStoredNativeSupabaseConfig();
    setCloudProvider(
      cs.provider !== 'none'
        ? cs.provider
        : localSb?.url && localSb?.anon_key
          ? 'supabase'
          : 'none'
    );
    setCloudEnabled(cs.enabled || Boolean(localSb?.enabled && localSb?.url));
    setCloudSyncConfig(cs.sync_gestor_config);
    setCloudSyncAnalytics(cs.sync_analytics);
    setCloudFbApiKey(cs.firebase.api_key);
    setCloudFbAuthDomain(cs.firebase.auth_domain);
    setCloudFbProjectId(cs.firebase.project_id);
    setCloudFbAppId(cs.firebase.app_id);
    setCloudFbDbId(cs.firebase.firestore_database_id);
    setCloudSbUrl(cs.supabase.url || localSb?.url || '');
    setCloudSbAnonKey(cs.supabase.anon_key || localSb?.anon_key || '');
    setCloudSbOrdersTable(cs.supabase.orders_table);
    setCloudSbInsurersTable(cs.supabase.insurers_table);
    setCloudSbStateTable(cs.supabase.state_table);
    setCloudLastStatus(cs.last_status || 'unconfigured');
    setCloudLastTestedAt(cs.last_tested_at || undefined);
    if (cs.provider === 'firebase' && cs.last_status_message) {
      setCloudTestFeedback((prev) =>
        prev?.httpStatus
          ? prev
          : { ok: cs.last_status === 'connected', msg: cs.last_status_message || '' }
      );
    }
    if (cs.provider !== 'none') {
      saveStoredCloudSyncConfig(cs);
    }
    setNativeSupabaseConnected(
      Boolean(localSb?.connected || (cs.provider === 'supabase' && cs.last_status === 'connected'))
    );
    if (localSb?.last_synced_at || cs.last_tested_at) {
      setNativeSupabaseSyncedAt(localSb?.last_synced_at || cs.last_tested_at || undefined);
    }
  }, [integrations]);

  const extractedGscCode = useMemo(
    () => extractGoogleSiteVerificationCode(tpGscVerification),
    [tpGscVerification]
  );

  const currentTrackingState: TrackingPixelsAdminConfig = useMemo(
    () => ({
      gtm: { enabled: tpGtmEnabled, container_id: tpGtmId.trim().toUpperCase() },
      ga4: { enabled: tpGa4Enabled, measurement_id: tpGa4Id.trim().toUpperCase() },
      google_ads: {
        enabled: tpAdsEnabled,
        ads_id: tpAdsId.trim().toUpperCase(),
        conversion_label: tpAdsLabel.trim(),
      },
      meta_pixel: {
        enabled: tpMetaEnabled,
        pixel_id: sanitizePixelId(tpMetaId),
        has_capi_token: incomingTp.meta_pixel.has_capi_token,
        capi_token_masked: incomingTp.meta_pixel.capi_token_masked,
        domain_verification: tpMetaDomain.trim(),
      },
      tiktok_pixel: {
        enabled: tpTtEnabled,
        pixel_id: tpTtId.trim().toUpperCase(),
        has_events_token: incomingTp.tiktok_pixel.has_events_token,
        events_token_masked: incomingTp.tiktok_pixel.events_token_masked,
      },
      google_search_console: {
        verification_code: extractedGscCode,
      },
    }),
    [
      tpGtmEnabled,
      tpGtmId,
      tpGa4Enabled,
      tpGa4Id,
      tpAdsEnabled,
      tpAdsId,
      tpAdsLabel,
      tpMetaEnabled,
      tpMetaId,
      tpMetaDomain,
      tpTtEnabled,
      tpTtId,
      extractedGscCode,
      incomingTp,
    ]
  );

  const trackingValidationError = useMemo(
    () => validateTrackingPixelsForm(currentTrackingState, tpGscVerification),
    [currentTrackingState, tpGscVerification]
  );

  const currentCloudSyncState: CloudSyncConfig = useMemo(() => {
    const base = normalizeCloudSyncConfig(integrations.cloud_sync);
    return {
      provider: cloudProvider,
      enabled: cloudProvider === 'none' ? false : cloudEnabled,
      sync_gestor_config: cloudSyncConfig,
      sync_analytics: cloudSyncAnalytics,
      firebase: {
        api_key: cloudFbApiKey.trim(),
        auth_domain: cloudFbAuthDomain.trim(),
        project_id: cloudFbProjectId.trim(),
        app_id: cloudFbAppId.trim(),
        firestore_database_id: cloudFbDbId.trim(),
      },
      supabase: {
        url: cloudSbUrl.trim(),
        anon_key: cloudSbAnonKey.trim(),
        orders_table: cloudSbOrdersTable.trim() || DEFAULT_CLOUD_SYNC_CONFIG.supabase.orders_table,
        insurers_table:
          cloudSbInsurersTable.trim() || DEFAULT_CLOUD_SYNC_CONFIG.supabase.insurers_table,
        state_table: cloudSbStateTable.trim() || DEFAULT_CLOUD_SYNC_CONFIG.supabase.state_table,
      },
      last_tested_at: cloudLastTestedAt || base.last_tested_at,
      last_status: cloudLastStatus || base.last_status,
      last_status_message: cloudTestFeedback?.msg || base.last_status_message,
    };
  }, [
    integrations.cloud_sync,
    cloudLastTestedAt,
    cloudLastStatus,
    cloudTestFeedback,
    cloudProvider,
    cloudEnabled,
    cloudSyncConfig,
    cloudSyncAnalytics,
    cloudFbApiKey,
    cloudFbAuthDomain,
    cloudFbProjectId,
    cloudFbAppId,
    cloudFbDbId,
    cloudSbUrl,
    cloudSbAnonKey,
    cloudSbOrdersTable,
    cloudSbInsurersTable,
    cloudSbStateTable,
  ]);

  const isDirty = useMemo(() => {
    const baseTp = integrations.tracking_pixels || DEFAULT_TRACKING_PIXELS;
    const baseCs = normalizeCloudSyncConfig(integrations.cloud_sync);
    return (
      mapsActive !== integrations.google_maps.active ||
      mapsKey.trim() !== (integrations.google_maps.custom_api_key || '').trim() ||
      mwAuto !== integrations.microwork.auto_sync_enabled ||
      mwMode !== integrations.microwork.update_mode ||
      (mwEndpoint.trim() || DEFAULT_MW_ENDPOINT) !==
        (integrations.microwork.endpoint_url || DEFAULT_MW_ENDPOINT).trim() ||
      (mwSchema.trim() || DEFAULT_MW_SCHEMA) !==
        (integrations.microwork.schema || DEFAULT_MW_SCHEMA).trim() ||
      (mwCompanyId.trim() || DEFAULT_MW_COMPANY_ID) !==
        (integrations.microwork.company_id || DEFAULT_MW_COMPANY_ID).trim() ||
      mwFreq !== integrations.microwork.frequency ||
      mwNewToken.trim().length > 0 ||
      JSON.stringify(customItems) !== JSON.stringify(integrations.custom_integrations || []) ||
      tpGtmEnabled !== baseTp.gtm.enabled ||
      tpGtmId.trim().toUpperCase() !== baseTp.gtm.container_id ||
      tpGa4Enabled !== baseTp.ga4.enabled ||
      tpGa4Id.trim().toUpperCase() !== baseTp.ga4.measurement_id ||
      tpAdsEnabled !== baseTp.google_ads.enabled ||
      tpAdsId.trim().toUpperCase() !== baseTp.google_ads.ads_id ||
      tpAdsLabel.trim() !== baseTp.google_ads.conversion_label ||
      tpMetaEnabled !== baseTp.meta_pixel.enabled ||
      sanitizePixelId(tpMetaId) !== baseTp.meta_pixel.pixel_id ||
      tpMetaDomain.trim() !== baseTp.meta_pixel.domain_verification ||
      tpMetaNewCapi.trim().length > 0 ||
      tpMetaClearCapi ||
      tpTtEnabled !== baseTp.tiktok_pixel.enabled ||
      tpTtId.trim().toUpperCase() !== baseTp.tiktok_pixel.pixel_id ||
      tpTtNewToken.trim().length > 0 ||
      tpTtClearToken ||
      tpGscVerification.trim() !== (baseTp.google_search_console?.verification_code || '') ||
      currentCloudSyncState.provider !== baseCs.provider ||
      currentCloudSyncState.enabled !== baseCs.enabled ||
      currentCloudSyncState.sync_gestor_config !== baseCs.sync_gestor_config ||
      currentCloudSyncState.sync_analytics !== baseCs.sync_analytics ||
      JSON.stringify(currentCloudSyncState.firebase) !== JSON.stringify(baseCs.firebase) ||
      JSON.stringify(currentCloudSyncState.supabase) !== JSON.stringify(baseCs.supabase)
    );
  }, [
    mapsActive,
    mapsKey,
    mwAuto,
    mwMode,
    mwEndpoint,
    mwSchema,
    mwCompanyId,
    mwFreq,
    mwNewToken,
    customItems,
    integrations,
    tpGtmEnabled,
    tpGtmId,
    tpGa4Enabled,
    tpGa4Id,
    tpAdsEnabled,
    tpAdsId,
    tpAdsLabel,
    tpMetaEnabled,
    tpMetaId,
    tpMetaDomain,
    tpMetaNewCapi,
    tpMetaClearCapi,
    tpTtEnabled,
    tpTtId,
    tpTtNewToken,
    tpTtClearToken,
    tpGscVerification,
    currentCloudSyncState,
  ]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const buildPayload = () => ({
    google_maps: {
      active: mapsActive,
      custom_api_key: mapsKey.trim(),
    },
    microwork: {
      auto_sync_enabled: mwAuto,
      update_mode: mwMode,
      endpoint_url: mwEndpoint.trim() || DEFAULT_MW_ENDPOINT,
      schema: mwSchema.trim() || DEFAULT_MW_SCHEMA,
      company_id: mwCompanyId.replace(/[^\d]/g, '') || DEFAULT_MW_COMPANY_ID,
      new_token: mwNewToken.trim() || undefined,
      frequency: mwFreq,
    },
    custom_integrations: customItems,
    tracking_pixels: {
      gtm: currentTrackingState.gtm,
      ga4: currentTrackingState.ga4,
      google_ads: currentTrackingState.google_ads,
      meta_pixel: {
        enabled: currentTrackingState.meta_pixel.enabled,
        pixel_id: currentTrackingState.meta_pixel.pixel_id,
        domain_verification: currentTrackingState.meta_pixel.domain_verification,
        new_capi_token: tpMetaNewCapi.trim() || undefined,
        clear_capi_token: tpMetaClearCapi || undefined,
      },
      tiktok_pixel: {
        enabled: currentTrackingState.tiktok_pixel.enabled,
        pixel_id: currentTrackingState.tiktok_pixel.pixel_id,
        new_events_token: tpTtNewToken.trim() || undefined,
        clear_events_token: tpTtClearToken || undefined,
      },
      google_search_console: {
        verification_code: extractedGscCode,
      },
    },
    cloud_sync: currentCloudSyncState,
  });

  useEffect(() => {
    if (!autoSaveEnabled || !isDirty || saving || trackingValidationError) return;
    const timer = setTimeout(async () => {
      onAutoSaveStart?.();
      const payload = buildPayload();
      saveGestorDraftCache('integracoes', payload);
      if (cloudProvider === 'supabase' && cloudSbUrl.trim() && cloudSbAnonKey.trim()) {
        saveStoredNativeSupabaseConfig({
          url: cloudSbUrl.trim(),
          anon_key: cloudSbAnonKey.trim(),
          enabled: cloudEnabled,
          connected: nativeSupabaseConnected,
          last_synced_at: nativeSupabaseSyncedAt,
        });
      }
      try {
        const res = await adminFetch('/api/admin/integrations', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!isJsonResponse(res)) {
          markStaticHostMode();
          onAutoSaveComplete?.();
          return;
        }
        if (!res.ok) throw new Error('Erro ao salvar integrações.');
        const autoSaveJson = (await res.json().catch(() => ({}))) as {
          cloud_sync?: CloudSyncConfig;
        };
        saveStoredCloudSyncConfig(autoSaveJson.cloud_sync || payload.cloud_sync);
        if (mwNewToken.trim()) setMwNewToken('');
        if (tpMetaNewCapi.trim() || tpMetaClearCapi) {
          setTpMetaNewCapi('');
          setTpMetaClearCapi(false);
        }
        if (tpTtNewToken.trim() || tpTtClearToken) {
          setTpTtNewToken('');
          setTpTtClearToken(false);
        }
        await onSaved();
        onAutoSaveComplete?.();
      } catch {
        onAutoSaveError?.('Erro ao salvar — tente novamente');
      }
    }, 850);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    autoSaveEnabled,
    isDirty,
    saving,
    trackingValidationError,
    mapsActive,
    mapsKey,
    mwAuto,
    mwMode,
    mwEndpoint,
    mwSchema,
    mwCompanyId,
    mwNewToken,
    mwFreq,
    customItems,
    currentTrackingState,
    currentCloudSyncState,
    tpMetaNewCapi,
    tpMetaClearCapi,
    tpTtNewToken,
    tpTtClearToken,
  ]);

  const handleSave = async () => {
    if (trackingValidationError) {
      onToast('error', trackingValidationError);
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload();
      saveGestorDraftCache('integracoes', payload);
      if (cloudProvider === 'supabase' && cloudSbUrl.trim() && cloudSbAnonKey.trim()) {
        saveStoredNativeSupabaseConfig({
          url: cloudSbUrl.trim(),
          anon_key: cloudSbAnonKey.trim(),
          enabled: cloudEnabled,
          connected: nativeSupabaseConnected,
          last_synced_at: nativeSupabaseSyncedAt,
        });
      } else if (cloudProvider === 'none') {
        saveStoredNativeSupabaseConfig(null);
        setNativeSupabaseConnected(false);
      }

      const res = await adminFetch('/api/admin/integrations', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        saveStoredCloudSyncConfig(payload.cloud_sync);
        onToast(
          'success',
          'Configurações salvas localmente no navegador (modo estático Cloudflare).'
        );
        return;
      }
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        cloud_sync?: CloudSyncConfig;
      };
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar integrações.');
      saveStoredCloudSyncConfig(json.cloud_sync || payload.cloud_sync);
      setMwNewToken('');
      setTpMetaNewCapi('');
      setTpMetaClearCapi(false);
      setTpTtNewToken('');
      setTpTtClearToken(false);
      await onSaved();
      onToast('success', 'Configurações de integrações, APIs e pixels salvas.');
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestFeedback(null);
    try {
      const res = await adminFetch('/api/admin/integrations/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint_url: mwEndpoint.trim() || DEFAULT_MW_ENDPOINT,
          schema: mwSchema.trim() || DEFAULT_MW_SCHEMA,
          company_id: mwCompanyId.replace(/[^\d]/g, '') || DEFAULT_MW_COMPANY_ID,
          new_token: mwNewToken.trim() || undefined,
        }),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setTestFeedback({
          ok: false,
          msg: 'Modo estático ativo (sem servidor Node). O teste direto do MicroWork exige o proxy backend.',
        });
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setTestFeedback({
          ok: false,
          msg: data.message || data.error || `Falha ao testar conexão (HTTP ${res.status}).`,
        });
        return;
      }
      setTestFeedback({
        ok: Boolean(data.ok),
        msg:
          data.message ||
          (data.ok
            ? 'Conexão OK com o servidor MicroWork.'
            : `Erro HTTP ${data.status ?? res.status} ao consultar MicroWork.`),
      });
    } catch {
      setTestFeedback({ ok: false, msg: 'Erro de rede ao testar conexão com o MicroWork.' });
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      if (isDirty && !trackingValidationError) {
        const payload = buildPayload();
        const saveRes = await adminFetch('/api/admin/integrations', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!isJsonResponse(saveRes)) {
          markStaticHostMode();
          saveGestorDraftCache('integracoes', payload);
          onToast(
            'error',
            'Modo estático ativo: a sincronização automática de preços MicroWork requer o backend.'
          );
          return;
        }
        const saveJson = (await saveRes.json().catch(() => ({}))) as { error?: string };
        if (!saveRes.ok) {
          throw new Error(saveJson.error || 'Erro ao salvar configurações antes da sincronização.');
        }
        saveGestorDraftCache('integracoes', payload);
        if (mwNewToken.trim()) setMwNewToken('');
      }

      const res = await adminFetch('/api/admin/prices/sync', { method: 'POST' });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        onToast(
          'error',
          'Modo estático ativo: a sincronização automática de preços MicroWork requer o backend.'
        );
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        result?: { success?: boolean; message?: string };
        error?: string;
      };
      await onSaved();
      if (!res.ok || data.result?.success === false) {
        onToast(
          'error',
          data.result?.message || data.error || `Falha na sincronização (HTTP ${res.status}).`
        );
        return;
      }
      onToast('success', data.result?.message || 'Sincronização executada.');
    } catch (e) {
      onToast(
        'error',
        e instanceof Error ? e.message : 'Erro ao executar sincronização com o MicroWork.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleAddCustom = () => {
    if (!newIntName.trim() || !newIntValue.trim()) {
      onToast('error', 'Informe o nome e a chave/URL da integração.');
      return;
    }
    setCustomItems((prev) => [
      ...prev,
      {
        id: `${Date.now()}`,
        name: newIntName.trim(),
        value: newIntValue.trim(),
        active: true,
      },
    ]);
    setNewIntName('');
    setNewIntValue('');
  };

  const handleUseConnectedFirebase = () => {
    setCloudProvider('firebase');
    setCloudEnabled(true);
    setCloudFbApiKey(connectedFirebaseSummary.api_key);
    setCloudFbAuthDomain(connectedFirebaseSummary.auth_domain);
    setCloudFbProjectId(connectedFirebaseSummary.project_id);
    setCloudFbAppId(connectedFirebaseSummary.app_id);
    setCloudFbDbId(connectedFirebaseSummary.firestore_database_id);
    setCloudTestFeedback({
      ok: true,
      msg: 'Credenciais do Firebase Firestore conectado preenchidas! Clique em Testar Conexão Nuvem ou Salvar.',
    });
  };

  const combinedSupabaseSql = `${NATIVE_SUPABASE_TABLES_SQL}\n\n${SUPABASE_SEGURADORAS_SQL}`;

  const handleCopySupabaseSql = async () => {
    try {
      await navigator.clipboard.writeText(combinedSupabaseSql);
      onToast('success', 'Script SQL do Supabase copiado para a área de transferência.');
    } catch {
      onToast('error', 'Não foi possível copiar o SQL automaticamente.');
    }
  };

  const handleTestCloudConnection = async () => {
    setTestingCloud(true);
    setCloudTestFeedback(null);
    try {
      if (cloudProvider === 'supabase') {
        const cleanUrl = cloudSbUrl.trim();
        const cleanKey = cloudSbAnonKey.trim();
        if (!cleanUrl || !cleanKey) {
          setNativeSupabaseConnected(false);
          setCloudTestFeedback({
            ok: false,
            msg: 'Informe o Supabase Project URL e a Supabase Anon Public Key antes de testar.',
          });
          return;
        }

        const localBootstrap = readCachedOrEmbeddedPublicBootstrap();
        const localSeg = loadSeguradorasOfflineCache();
        const localUsers = buildEmbeddedStaffProfiles();

        const syncRes = await testAndSyncNativeSupabase({
          url: cleanUrl,
          anonKey: cleanKey,
          localConfig: localBootstrap as unknown as Record<string, unknown>,
          localUsers,
          localOrders: localSeg?.orders || [],
          updatedBy: 'Gestor Rodaleve',
        });

        setNativeSupabaseConnected(syncRes.connected);
        const sbTestedAt = new Date().toISOString();
        setNativeSupabaseSyncedAt(sbTestedAt);
        setCloudLastTestedAt(sbTestedAt);
        setCloudLastStatus(syncRes.connected ? 'connected' : 'error');
        setCloudTestFeedback({ ok: syncRes.ok, msg: syncRes.message });
        saveStoredCloudSyncConfig({
          ...currentCloudSyncState,
          last_tested_at: sbTestedAt,
          last_status: syncRes.connected ? 'connected' : 'error',
          last_status_message: syncRes.message,
        });

        if (syncRes.remoteConfig && Object.keys(syncRes.remoteConfig).length > 0) {
          try {
            const parsed = validateAndSummarizePayload(
              syncRes.remoteConfig,
              'rodaleve_config.json',
              'json'
            );
            applyImportedPayloadToLocalCaches(parsed.payload);
          } catch {
            // Mantém cache local se formato remoto for parcial
          }
        }

        // Também persiste no backend quando disponível (silencioso em modo estático Cloudflare)
        try {
          const payload = buildPayload();
          const saveRes = await adminFetch('/api/admin/integrations', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (isJsonResponse(saveRes) && saveRes.ok) {
            const saveJson = (await saveRes.json().catch(() => ({}))) as {
              cloud_sync?: CloudSyncConfig;
            };
            if (saveJson.cloud_sync) {
              saveStoredCloudSyncConfig(saveJson.cloud_sync);
            }
            await onSaved();
          } else if (!isJsonResponse(saveRes)) {
            markStaticHostMode();
          }
        } catch {
          // Modo estático / offline: credenciais já salvas localmente
        }

        onToast(syncRes.ok ? 'success' : 'error', syncRes.message);
        return;
      }

      // Firebase Firestore: tenta escrita + leitura real no navegador quando autenticado com Google verificado
      let clientProbe:
        | Awaited<ReturnType<typeof testFirestoreReadWriteConnection>>
        | undefined;
      if (cloudProvider === 'firebase') {
        clientProbe = await testFirestoreReadWriteConnection(
          currentCloudSyncState.firebase,
          'Gestor Rodaleve'
        );
        if (clientProbe.mode === 'config_invalid') {
          const testedAt = clientProbe.testedAt;
          setCloudLastStatus('error');
          setCloudLastTestedAt(testedAt);
          setCloudTestFeedback({
            ok: false,
            msg: clientProbe.message,
            httpStatus: clientProbe.httpStatus,
            errorCode: clientProbe.errorCode,
            mode: clientProbe.mode,
            latencyMs: clientProbe.latencyMs,
          });
          saveStoredCloudSyncConfig({
            ...currentCloudSyncState,
            last_tested_at: testedAt,
            last_status: 'error',
            last_status_message: clientProbe.message,
          });
          console.error('[CloudSync Test ERROR]', clientProbe);
          onToast('error', clientProbe.message);
          return;
        }
      }

      const requestBody: {
        cloud_sync: CloudSyncConfig;
        client_probe?: typeof clientProbe;
      } = {
        cloud_sync: currentCloudSyncState,
      };
      if (clientProbe && (clientProbe.mode === 'client_rw' || clientProbe.mode === 'error')) {
        requestBody.client_probe = clientProbe;
      }

      const res = await adminFetch('/api/admin/integrations/test-cloud', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        if (clientProbe && (clientProbe.mode === 'client_rw' || clientProbe.mode === 'error')) {
          setCloudLastStatus(clientProbe.ok ? 'connected' : 'error');
          setCloudLastTestedAt(clientProbe.testedAt);
          setCloudTestFeedback({
            ok: clientProbe.ok,
            msg: clientProbe.message,
            httpStatus: clientProbe.httpStatus,
            errorCode: clientProbe.errorCode,
            mode: clientProbe.mode,
            latencyMs: clientProbe.latencyMs,
          });
          saveStoredCloudSyncConfig({
            ...currentCloudSyncState,
            last_tested_at: clientProbe.testedAt,
            last_status: clientProbe.ok ? 'connected' : 'error',
            last_status_message: clientProbe.message,
          });
          onToast(clientProbe.ok ? 'success' : 'error', clientProbe.message);
          return;
        }
        setCloudTestFeedback({
          ok: false,
          msg: 'Modo Local Offline ativo (hospedagem estática). Entre com Google verificado ou use Supabase para testar diretamente pelo navegador.',
        });
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        http_status?: number;
        error_code?: string;
        mode?: string;
        latency_ms?: number;
        message?: string;
        error?: string;
        cloud_sync?: CloudSyncConfig;
      };

      const resolvedStatus = data.cloud_sync?.last_status || (data.ok && res.ok ? 'connected' : 'error');
      const resolvedTestedAt = data.cloud_sync?.last_tested_at || new Date().toISOString();
      const resolvedMsg =
        data.message ||
        data.error ||
        (data.ok && res.ok
          ? 'Conexão compartilhada em nuvem validada com sucesso.'
          : `Falha ao testar banco em nuvem (HTTP ${data.http_status ?? res.status}).`);

      setCloudLastStatus(resolvedStatus);
      setCloudLastTestedAt(resolvedTestedAt);
      setCloudTestFeedback({
        ok: Boolean(data.ok && res.ok),
        msg: resolvedMsg,
        httpStatus: data.http_status ?? res.status,
        errorCode: data.error_code,
        mode: data.mode,
        latencyMs: data.latency_ms,
      });

      if (data.cloud_sync) {
        saveStoredCloudSyncConfig(data.cloud_sync);
      } else {
        saveStoredCloudSyncConfig({
          ...currentCloudSyncState,
          last_tested_at: resolvedTestedAt,
          last_status: resolvedStatus,
          last_status_message: resolvedMsg,
        });
      }

      if (data.ok && res.ok) {
        console.info('[CloudSync Test OK]', {
          provider: cloudProvider,
          httpStatus: data.http_status ?? res.status,
          errorCode: data.error_code || 'OK',
          mode: data.mode || 'rest_probe',
          latencyMs: data.latency_ms ?? 0,
          testedAt: resolvedTestedAt,
          projectId: currentCloudSyncState.firebase.project_id,
          databaseId: currentCloudSyncState.firebase.firestore_database_id,
        });
        onToast('success', resolvedMsg);
      } else {
        console.error('[CloudSync Test ERROR]', {
          provider: cloudProvider,
          httpStatus: data.http_status ?? res.status,
          errorCode: data.error_code || 'ERROR',
          mode: data.mode || 'rest_probe',
          latencyMs: data.latency_ms ?? 0,
          message: resolvedMsg,
          projectId: currentCloudSyncState.firebase.project_id,
          databaseId: currentCloudSyncState.firebase.firestore_database_id,
        });
        onToast('error', resolvedMsg);
      }

      await onSaved();
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Erro de rede ao testar conexão com a nuvem (${err.message}).`
          : 'Erro de rede ao testar conexão com a nuvem.';
      console.error('[CloudSync Test ERROR]', err);
      setCloudLastStatus('error');
      setCloudTestFeedback({ ok: false, msg, errorCode: 'NETWORK_ERROR' });
      onToast('error', msg);
    } finally {
      setTestingCloud(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Integrações & APIs
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Configure Google Maps, sincronização automática com o ERP MicroWork e webhooks externos.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className={`inline-flex items-center gap-2 self-start rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60 ${
            !autoSaveEnabled && isDirty ? 'ring-2 ring-brand/40 ring-offset-2' : ''
          }`}
        >
          <Save className="h-4 w-4" />
          {saving ? 'Salvando...' : 'Salvar Configurações'}
        </button>
      </div>

      {/* Card 1: Google Maps */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">
              Integração Google Maps
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Desativada, o site mostra um link direto para o Google Maps.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setMapsActive(!mapsActive)}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
              mapsActive
                ? 'bg-brand text-on-brand'
                : 'bg-surface-neutral text-ink-muted'
            }`}
          >
            {mapsActive ? 'Ativo' : 'Inativo'}
          </button>
        </div>

        <div className="mt-4">
          <label className="block text-xs font-semibold text-ink">
            Chave da API Google Maps (opcional — sobrescreve a chave do ambiente)
          </label>
          <div className="mt-1.5 flex items-center gap-2">
            <input
              type={showMapsKey ? 'text' : 'password'}
              value={mapsKey}
              onChange={(e) => setMapsKey(e.target.value)}
              placeholder="Usando chave provisionada do projeto (ou cole AIza...)"
              className="flex-1 rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowMapsKey(!showMapsKey)}
              aria-label="Mostrar ou ocultar chave"
              className="rounded-xl border border-border bg-card p-2 text-ink-muted hover:bg-surface-neutral hover:text-ink"
            >
              {showMapsKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMapsKey('')}
              aria-label="Limpar chave"
              className="rounded-xl border border-border bg-card p-2 text-ink-muted hover:bg-brand-soft hover:text-brand-text"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-[11px] text-ink-muted">
            Restrinja a chave por domínio no Google Cloud. Ela fica visível no código do site, como toda chave de mapa.
          </p>
        </div>
      </div>

      {/* Card 2: Preços e estoque (ERP MicroWork) */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">
              Preços e estoque (ERP da oficina — MicroWork)
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Atualiza apenas o valor de venda (ValorBaseVenda) das peças automaticamente pelo código Honda no ERP, sem alterar estoque e sem expor o token no front-end.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setMwAuto(!mwAuto)}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
              mwAuto ? 'bg-brand text-on-brand' : 'bg-surface-neutral text-ink-muted'
            }`}
          >
            {mwAuto ? 'Ligada' : 'Desligada'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-ink">
              Modo de atualização
            </label>
            <select
              value={mwMode}
              onChange={(e) => setMwMode(e.target.value as 'manual' | 'auto_api')}
              className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
            >
              <option value="auto_api">Automático via API (MicroWork)</option>
              <option value="manual">Manual</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink">
              Frequência de atualização
            </label>
            <select
              value={mwFreq}
              onChange={(e) => setMwFreq(e.target.value as 'daily' | 'weekly')}
              className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
            >
              <option value="weekly">Semanalmente (padrão)</option>
              <option value="daily">Diariamente</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink">
              URL Base da API MicroWork
            </label>
            <input
              type="url"
              value={mwEndpoint}
              onChange={(e) => setMwEndpoint(e.target.value)}
              placeholder="https://microworkcloud.com.br"
              className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink">
              Schema MicroWork
            </label>
            <input
              type="text"
              value={mwSchema}
              onChange={(e) => setMwSchema(e.target.value)}
              placeholder="org000485"
              className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink">
              ID da Empresa
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={mwCompanyId}
              onChange={(e) => setMwCompanyId(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="3"
              className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink">
              Token / chave de autenticação (Bearer — armazenado apenas no servidor)
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                type={showMwToken ? 'text' : 'password'}
                value={mwNewToken}
                onChange={(e) => setMwNewToken(e.target.value)}
                placeholder={
                  integrations.microwork.has_token
                    ? `Token salvo (${integrations.microwork.token_masked}) — digite apenas para substituir`
                    : 'Cole aqui o Bearer token secreto do MicroWork'
                }
                className="flex-1 rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowMwToken(!showMwToken)}
                aria-label="Mostrar ou ocultar token MicroWork"
                className="rounded-xl border border-border bg-card p-2 text-ink-muted hover:bg-surface-neutral hover:text-ink"
              >
                {showMwToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-ink-muted">
              O prefixo &ldquo;Bearer &rdquo; é removido automaticamente caso seja colado junto com o token.
            </p>
          </div>
        </div>

        {/* Regra de mapeamento */}
        <div className="mt-4 rounded-xl border border-border bg-surface-neutral p-3.5 text-xs text-ink-muted">
          <p className="font-bold text-ink">Regra de mapeamento:</p>
          <p className="mt-0.5">
            O preço é vinculado pelo código Honda da peça. Peças configuradas em modo Manual nunca são sobrescritas, e se a consulta falhar ou retornar zero/vazio, o último preço salvo é preservado.
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={testing}
            onClick={handleTestConnection}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-surface-neutral disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4 text-ink-muted" />
            {testing ? 'Testando...' : 'Testar Conexão'}
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncNow}
            className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-bold text-on-ink transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Sincronizando...' : 'Sincronizar Preços Agora'}
          </button>
        </div>

        {testFeedback && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              testFeedback.ok
                ? 'border-border bg-surface-neutral text-ink'
                : 'border-brand/30 bg-brand-soft text-brand-text'
            }`}
          >
            {testFeedback.msg}
          </div>
        )}

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-border bg-surface p-3.5 text-xs">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
          <div>
            <p className="font-bold text-ink">
              Última sincronização: {formatDateTimeBR(integrations.microwork.last_sync_at)}
            </p>
            <p className="mt-0.5 text-ink-muted">
              {integrations.microwork.last_sync_result}
            </p>
          </div>
        </div>
      </div>

      {/* Card 3: Outras chaves e webhooks */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-base font-bold text-ink">
          Outras chaves e webhooks
        </h2>
        <p className="mt-0.5 text-xs text-ink-muted">
          Google Analytics (GA4), Pixel da Meta, webhook de leads ou Firebase.
        </p>

        <div className="mt-4 space-y-2.5">
          {customItems.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Nenhuma integração adicional cadastrada.
            </p>
          ) : (
            customItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3"
              >
                <div className="flex flex-1 flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) =>
                      setCustomItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))
                      )
                    }
                    className="w-44 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-ink focus:border-brand focus:outline-none"
                  />
                  <input
                    type="text"
                    value={item.value}
                    onChange={(e) =>
                      setCustomItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, value: e.target.value } : it))
                      )
                    }
                    className="min-w-[200px] flex-1 rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCustomItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, active: !it.active } : it
                        )
                      )
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                      item.active
                        ? 'bg-brand text-on-brand'
                        : 'bg-surface-neutral text-ink-muted'
                    }`}
                  >
                    {item.active ? 'Ativo' : 'Inativo'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCustomItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-brand-soft hover:text-brand-text"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-border/70 pt-4">
          <input
            type="text"
            value={newIntName}
            onChange={(e) => setNewIntName(e.target.value)}
            placeholder="Nome (ex.: Google Analytics GA4)"
            className="w-56 rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
          />
          <input
            type="text"
            value={newIntValue}
            onChange={(e) => setNewIntValue(e.target.value)}
            placeholder="ID, chave ou URL do webhook..."
            className="min-w-[220px] flex-1 rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAddCustom}
            className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-bold text-on-ink transition-opacity hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova Chave / Integração
          </button>
        </div>
      </div>

      {/* Card 4: Pixels, Tags & Rastreamento */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                Pixels, Tags & Rastreamento
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Configure tags de análise e pixels de conversão para campanhas de anúncios sem precisar editar o código do site.
              </p>
            </div>
          </div>
        </div>

        {/* Aviso de segurança / privacidade */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-border bg-surface-neutral p-3.5 text-xs text-ink-muted">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
          <p>
            Tokens secretos de API (server-side) são armazenados apenas no servidor e nunca expostos no front-end. Quando uma tag estiver desativada ou sem ID preenchido, nenhum script dela é carregado no site.
          </p>
        </div>

        {trackingValidationError && (
          <div className="mt-3 rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-2.5 text-xs font-semibold text-brand-text">
            {trackingValidationError}
          </div>
        )}

        <div className="mt-5 space-y-4">
          {/* 1. Google Tag Manager (GTM) */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Google Tag Manager (GTM)
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Injeta o snippet padrão do GTM no <code className="font-mono">&lt;head&gt;</code> e <code className="font-mono">&lt;noscript&gt;</code> logo após a abertura do <code className="font-mono">&lt;body&gt;</code> apenas quando ativo.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={tpGtmEnabled}
                onClick={() => setTpGtmEnabled(!tpGtmEnabled)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                  tpGtmEnabled
                    ? 'bg-brand text-on-brand'
                    : 'bg-surface-neutral text-ink-muted'
                }`}
              >
                {tpGtmEnabled ? 'Ativo' : 'Desativado'}
              </button>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-semibold text-ink">
                ID do Contêiner GTM
              </label>
              <input
                type="text"
                value={tpGtmId}
                onChange={(e) => setTpGtmId(sanitizeGtmId(e.target.value))}
                placeholder="GTM-XXXXXXX"
                className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none sm:max-w-sm"
              />
            </div>
          </div>

          {/* 2. Google Analytics 4 (GA4) */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Google Analytics 4 (GA4)
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Carrega o <code className="font-mono">gtag.js</code> e dispara <code className="font-mono">page_view</code> automaticamente na navegação entre rotas públicas.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={tpGa4Enabled}
                onClick={() => setTpGa4Enabled(!tpGa4Enabled)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                  tpGa4Enabled
                    ? 'bg-brand text-on-brand'
                    : 'bg-surface-neutral text-ink-muted'
                }`}
              >
                {tpGa4Enabled ? 'Ativo' : 'Desativado'}
              </button>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-semibold text-ink">
                ID da Métrica GA4
              </label>
              <input
                type="text"
                value={tpGa4Id}
                onChange={(e) => setTpGa4Id(sanitizeGoogleTagId(e.target.value))}
                placeholder="G-XXXXXXXXXX"
                className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none sm:max-w-sm"
              />
            </div>
          </div>

          {/* 3. Google Ads (Conversões & Remarketing) */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Google Ads (Conversões & Remarketing)
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Rastreia remarketing e conversões de cliques no WhatsApp e solicitações de revisão.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={tpAdsEnabled}
                onClick={() => setTpAdsEnabled(!tpAdsEnabled)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                  tpAdsEnabled
                    ? 'bg-brand text-on-brand'
                    : 'bg-surface-neutral text-ink-muted'
                }`}
              >
                {tpAdsEnabled ? 'Ativo' : 'Desativado'}
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink">
                  ID da Tag do Google Ads
                </label>
                <input
                  type="text"
                  value={tpAdsId}
                  onChange={(e) => setTpAdsId(sanitizeGoogleTagId(e.target.value))}
                  placeholder="AW-123456789"
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Rótulo de Conversão de Lead / WhatsApp (opcional)
                </label>
                <input
                  type="text"
                  value={tpAdsLabel}
                  onChange={(e) => setTpAdsLabel(sanitizeGoogleConversionLabel(e.target.value))}
                  placeholder="AbCdEfGhIjKlMnOpQr"
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 4. Meta Pixel (Facebook & Instagram) */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Meta Pixel (Facebook & Instagram)
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Dispara <code className="font-mono">PageView</code>, <code className="font-mono">ViewContent</code> e <code className="font-mono">Lead / Contact</code> automaticamente nas ações públicas.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={tpMetaEnabled}
                onClick={() => setTpMetaEnabled(!tpMetaEnabled)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                  tpMetaEnabled
                    ? 'bg-brand text-on-brand'
                    : 'bg-surface-neutral text-ink-muted'
                }`}
              >
                {tpMetaEnabled ? 'Ativo' : 'Desativado'}
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink">
                  ID do Pixel da Meta
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={tpMetaId}
                  onChange={(e) => setTpMetaId(sanitizePixelId(e.target.value))}
                  placeholder="123456789012345"
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Código de verificação de domínio da Meta (opcional)
                </label>
                <input
                  type="text"
                  value={tpMetaDomain}
                  onChange={(e) => setTpMetaDomain(e.target.value)}
                  placeholder="Ex.: abcdef1234567890ghijkl"
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink">
                  Token da Conversions API / CAPI (opcional — armazenado apenas no servidor)
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type={showMetaCapi ? 'text' : 'password'}
                    value={tpMetaNewCapi}
                    onChange={(e) => {
                      setTpMetaNewCapi(e.target.value);
                      if (e.target.value) setTpMetaClearCapi(false);
                    }}
                    placeholder={
                      tpMetaClearCapi
                        ? 'Token será removido ao salvar'
                        : incomingTp.meta_pixel.has_capi_token
                          ? `Token salvo (${incomingTp.meta_pixel.capi_token_masked}) — digite apenas para substituir`
                          : 'Cole aqui o token secreto da Conversions API (CAPI)'
                    }
                    className="flex-1 rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMetaCapi(!showMetaCapi)}
                    aria-label="Mostrar ou ocultar token CAPI"
                    className="rounded-xl border border-border bg-card p-2 text-ink-muted hover:bg-surface-neutral hover:text-ink"
                  >
                    {showMetaCapi ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTpMetaNewCapi('');
                      setTpMetaClearCapi(true);
                    }}
                    aria-label="Limpar token CAPI"
                    className="rounded-xl border border-border bg-card p-2 text-ink-muted hover:bg-brand-soft hover:text-brand-text"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 5. TikTok Pixel */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink">TikTok Pixel</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Dispara eventos de visualização de página, modelos e conversão de contato no TikTok Ads.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={tpTtEnabled}
                onClick={() => setTpTtEnabled(!tpTtEnabled)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                  tpTtEnabled
                    ? 'bg-brand text-on-brand'
                    : 'bg-surface-neutral text-ink-muted'
                }`}
              >
                {tpTtEnabled ? 'Ativo' : 'Desativado'}
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink">
                  ID do Pixel do TikTok
                </label>
                <input
                  type="text"
                  value={tpTtId}
                  onChange={(e) => setTpTtId(sanitizeTikTokPixelId(e.target.value))}
                  placeholder="CXXXXXXXXXXXXXXXXX"
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Token da Events API (opcional — armazenado apenas no servidor)
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type={showTtToken ? 'text' : 'password'}
                    value={tpTtNewToken}
                    onChange={(e) => {
                      setTpTtNewToken(e.target.value);
                      if (e.target.value) setTpTtClearToken(false);
                    }}
                    placeholder={
                      tpTtClearToken
                        ? 'Token será removido ao salvar'
                        : incomingTp.tiktok_pixel.has_events_token
                          ? `Token salvo (${incomingTp.tiktok_pixel.events_token_masked}) — digite apenas para substituir`
                          : 'Cole aqui o token da Events API'
                    }
                    className="flex-1 rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTtToken(!showTtToken)}
                    aria-label="Mostrar ou ocultar token TikTok"
                    className="rounded-xl border border-border bg-card p-2 text-ink-muted hover:bg-surface-neutral hover:text-ink"
                  >
                    {showTtToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTpTtNewToken('');
                      setTpTtClearToken(true);
                    }}
                    aria-label="Limpar token TikTok"
                    className="rounded-xl border border-border bg-card p-2 text-ink-muted hover:bg-brand-soft hover:text-brand-text"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
          {/* 6. Google Search Console (Verificação de Domínio) */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div>
              <h3 className="text-sm font-bold text-ink">
                Google Search Console (Verificação de Domínio)
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                Injeta automaticamente a meta tag{' '}
                <code className="font-mono">
                  &lt;meta name=&quot;google-site-verification&quot; content=&quot;...&quot; /&gt;
                </code>{' '}
                no <code className="font-mono">&lt;head&gt;</code> das páginas públicas quando preenchido.
              </p>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-semibold text-ink">
                Código de verificação ou tag HTML completa
              </label>
              <input
                type="text"
                value={tpGscVerification}
                onChange={(e) => setTpGscVerification(e.target.value)}
                placeholder='<meta name="google-site-verification" content="seu-codigo" /> ou apenas o código'
                className="mt-1.5 w-full rounded-xl border border-border bg-card px-3.5 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
              />
              {tpGscVerification.trim() &&
              (/<meta\b/i.test(tpGscVerification) || /\bcontent\s*=/i.test(tpGscVerification)) &&
              extractedGscCode ? (
                <p className="mt-1.5 text-[11px] font-medium text-brand-text">
                  Código extraído automaticamente: <code className="font-mono font-semibold">{extractedGscCode}</code>
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-ink-muted">
                  Cole a tag HTML completa fornecida pelo Google Search Console ou apenas o valor do atributo <code className="font-mono">content</code>.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Eventos padrão rastreados automaticamente */}
        <div className="mt-4 rounded-xl border border-border bg-surface-neutral p-3.5 text-xs text-ink-muted">
          <p className="font-bold text-ink">
            Eventos padrão rastreados automaticamente (quando ativos):
          </p>
          <ul className="mt-1.5 space-y-1">
            <li>
              • <span className="font-semibold text-ink">Visualização de página (PageView):</span> disparado nas páginas públicas (nunca nas rotas <code className="font-mono">/gestor</code>).
            </li>
            <li>
              • <span className="font-semibold text-ink">Visualização de produto/modelo (ViewContent):</span> disparado ao selecionar modelos, revisões ou segmentos na tabela de preços.
            </li>
            <li>
              • <span className="font-semibold text-ink">Conversão / Contato (Lead / Contact):</span> disparado ao clicar nos botões de WhatsApp e agendamento de revisão.
            </li>
          </ul>
        </div>
      </div>

      {/* Card 5: Sincronização Compartilhada na Nuvem (Seguradoras & Gestor) */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <Cloud className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                Sincronização Compartilhada na Nuvem (Seguradoras & Gestor)
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Conecte Firebase Firestore ou Supabase para sincronizar em tempo real OS de Seguradoras, consultores e configurações entre todos os dispositivos.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={cloudEnabled && cloudProvider !== 'none'}
            disabled={cloudProvider === 'none'}
            onClick={() => setCloudEnabled((prev) => !prev)}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
              cloudEnabled && cloudProvider !== 'none'
                ? 'bg-brand text-on-brand'
                : 'bg-surface-neutral text-ink-muted'
            }`}
          >
            {cloudEnabled && cloudProvider !== 'none' ? 'Nuvem Ativa' : 'Desativada'}
          </button>
        </div>

        {/* Seletor de provedor */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {(
            [
              {
                id: 'none',
                title: 'Desativado (Local / Servidor)',
                desc: 'Usa banco do servidor + cache offline no navegador',
              },
              {
                id: 'firebase',
                title: 'Firebase Firestore',
                desc: 'Sincronização em tempo real via Firestore',
              },
              {
                id: 'supabase',
                title: 'Supabase (REST / Realtime)',
                desc: 'Cole a URL do projeto e chave pública anon',
              },
            ] as const
          ).map((opt) => {
            const active = cloudProvider === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setCloudProvider(opt.id);
                  if (opt.id !== 'none') setCloudEnabled(true);
                  else setCloudEnabled(false);
                }}
                className={`cursor-pointer rounded-xl border p-3 text-left transition-all ${
                  active
                    ? 'border-brand bg-brand-soft/60 shadow-xs'
                    : 'border-border bg-surface hover:border-brand/40'
                }`}
              >
                <p className="text-xs font-bold text-ink">{opt.title}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Opções de escopo compartilhado */}
        {cloudProvider !== 'none' && (
          <div className="mt-4 flex flex-wrap gap-4 rounded-xl border border-border bg-surface p-3.5 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
              <input
                type="checkbox"
                checked={cloudSyncConfig}
                onChange={(e) => setCloudSyncConfig(e.target.checked)}
                className="h-4 w-4 rounded accent-brand"
              />
              Espelhar configurações do Gestor (SEO, preços, modelos)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
              <input
                type="checkbox"
                checked={cloudSyncAnalytics}
                onChange={(e) => setCloudSyncAnalytics(e.target.checked)}
                className="h-4 w-4 rounded accent-brand"
              />
              Sincronizar telemetria de Cliques & Origem
            </label>
          </div>
        )}

        {/* Campos Firebase Firestore */}
        {cloudProvider === 'firebase' && (
          <div className="mt-4 space-y-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <Database className="h-4 w-4 text-brand-text" />
                Credenciais Públicas do Firebase Firestore
              </div>
              {connectedFirebaseSummary.project_id && (
                <button
                  type="button"
                  onClick={handleUseConnectedFirebase}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-brand/30 bg-brand-soft px-3 py-1.5 text-[11px] font-bold text-brand-text hover:opacity-90"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Usar Firebase Conectado ({connectedFirebaseSummary.project_id})
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink">Project ID</label>
                <input
                  type="text"
                  value={cloudFbProjectId}
                  onChange={(e) => setCloudFbProjectId(e.target.value)}
                  placeholder="meu-projeto-firebase"
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Firestore Database ID
                </label>
                <input
                  type="text"
                  value={cloudFbDbId}
                  onChange={(e) => setCloudFbDbId(e.target.value)}
                  placeholder="(default) ou ID do banco"
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">Web API Key</label>
                <input
                  type="text"
                  value={cloudFbApiKey}
                  onChange={(e) => setCloudFbApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">Auth Domain</label>
                <input
                  type="text"
                  value={cloudFbAuthDomain}
                  onChange={(e) => setCloudFbAuthDomain(e.target.value)}
                  placeholder="meu-projeto.firebaseapp.com"
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink">App ID</label>
                <input
                  type="text"
                  value={cloudFbAppId}
                  onChange={(e) => setCloudFbAppId(e.target.value)}
                  placeholder="1:123456:web:abcdef"
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* Campos Supabase (Integração Nativa via @supabase/supabase-js) */}
        {cloudProvider === 'supabase' && (
          <div className="mt-4 space-y-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink">
                <Database className="h-4 w-4 text-brand-text" />
                Integração Nativa com Supabase
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    nativeSupabaseConnected && cloudEnabled && cloudSbUrl.trim() && cloudSbAnonKey.trim()
                      ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border border-border bg-surface-neutral text-ink-muted'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      nativeSupabaseConnected && cloudEnabled && cloudSbUrl.trim() && cloudSbAnonKey.trim()
                        ? 'bg-emerald-500'
                        : 'bg-amber-500'
                    }`}
                  />
                  {nativeSupabaseConnected && cloudEnabled && cloudSbUrl.trim() && cloudSbAnonKey.trim()
                    ? 'Conectado ao Supabase'
                    : 'Modo Local Offline'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowSupabaseSql((v) => !v)}
                className="text-[11px] font-bold text-brand-text hover:underline"
              >
                {showSupabaseSql ? 'Ocultar SQL das tabelas' : 'Ver SQL das tabelas (rodaleve_*)'}
              </button>
            </div>

            <p className="text-[11px] text-ink-muted">
              Sincronização direta via <code className="font-mono">@supabase/supabase-js</code> nas tabelas{' '}
              <code className="font-mono font-semibold text-ink">rodaleve_config</code>,{' '}
              <code className="font-mono font-semibold text-ink">rodaleve_usuarios</code> e{' '}
              <code className="font-mono font-semibold text-ink">rodaleve_seguradoras_os</code>.
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink">
                  Supabase Project URL
                </label>
                <input
                  type="url"
                  value={cloudSbUrl}
                  onChange={(e) => setCloudSbUrl(e.target.value)}
                  placeholder="https://seu-projeto.supabase.co"
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink">
                  Supabase Anon Public Key
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type={showSbKey ? 'text' : 'password'}
                    value={cloudSbAnonKey}
                    onChange={(e) => setCloudSbAnonKey(e.target.value)}
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    className="flex-1 rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSbKey((v) => !v)}
                    aria-label="Mostrar ou ocultar chave Supabase"
                    className="rounded-xl border border-border bg-card p-2 text-ink-muted hover:bg-surface-neutral hover:text-ink"
                  >
                    {showSbKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">Tabela de OS</label>
                <input
                  type="text"
                  value={cloudSbOrdersTable}
                  onChange={(e) => setCloudSbOrdersTable(e.target.value)}
                  placeholder="rodaleve_seguradoras_os"
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Tabela de Seguradoras
                </label>
                <input
                  type="text"
                  value={cloudSbInsurersTable}
                  onChange={(e) => setCloudSbInsurersTable(e.target.value)}
                  placeholder="seguradoras_insurers"
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink">
                  Tabela de Estado do Gestor
                </label>
                <input
                  type="text"
                  value={cloudSbStateTable}
                  onChange={(e) => setCloudSbStateTable(e.target.value)}
                  placeholder="rodaleve_config"
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            {showSupabaseSql && (
              <div className="rounded-xl border border-border bg-card p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-ink">
                    Script SQL para criar as tabelas nativas no Supabase
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopySupabaseSql()}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-bold text-ink hover:bg-surface-neutral"
                  >
                    <Copy className="h-3 w-3" />
                    Copiar SQL
                  </button>
                </div>
                <pre className="max-h-56 overflow-auto rounded-lg bg-surface-neutral p-2.5 font-mono text-[10px] leading-relaxed text-ink">
                  {combinedSupabaseSql}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* Botão de Teste e Status */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={testingCloud || cloudProvider === 'none'}
            onClick={() => void handleTestCloudConnection()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-surface-neutral disabled:opacity-50"
          >
            {testingCloud ? (
              <RefreshCw className="h-4 w-4 animate-spin text-brand-text" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-brand-text" />
            )}
            {testingCloud
              ? cloudProvider === 'supabase'
                ? 'Conectando e Sincronizando...'
                : 'Testando Nuvem...'
              : cloudProvider === 'supabase'
                ? 'Testar Conexão & Sincronizar Agora'
                : 'Testar Conexão Nuvem'}
          </button>

          {cloudProvider !== 'supabase' && (() => {
            const isFbActive =
              cloudProvider === 'firebase' &&
              cloudEnabled &&
              Boolean(cloudFbProjectId.trim() && cloudFbApiKey.trim() && cloudFbDbId.trim());
            const badgeTone = !isFbActive
              ? 'offline'
              : cloudLastStatus === 'connected'
                ? 'connected'
                : cloudLastStatus === 'error'
                  ? 'error'
                  : 'warning';
            const badgeClass =
              badgeTone === 'connected'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                : badgeTone === 'error'
                  ? 'border-brand/40 bg-brand-soft text-brand-text'
                  : 'border-border bg-surface-neutral text-ink-muted';
            const dotClass =
              badgeTone === 'connected'
                ? 'bg-emerald-500'
                : badgeTone === 'error'
                  ? 'bg-brand'
                  : 'bg-amber-500';
            const badgeLabel = !isFbActive
              ? 'Modo Local Offline'
              : cloudLastStatus === 'connected'
                ? 'Conectado ao Firebase Firestore'
                : cloudLastStatus === 'error'
                  ? 'Erro no Firestore'
                  : 'Configurado (Clique em Testar)';
            return (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${badgeClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                {badgeLabel}
              </span>
            );
          })()}

          {(cloudLastTestedAt || nativeSupabaseSyncedAt || integrations.cloud_sync?.last_tested_at) && (
            <span className="text-[11px] text-ink-muted">
              Última sincronização:{' '}
              {formatDateTimeBR(
                cloudLastTestedAt ||
                  nativeSupabaseSyncedAt ||
                  integrations.cloud_sync?.last_tested_at ||
                  ''
              )}
            </span>
          )}
        </div>

        {(cloudTestFeedback || integrations.cloud_sync?.last_status_message) && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              cloudTestFeedback
                ? cloudTestFeedback.ok
                  ? 'border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-brand/30 bg-brand-soft text-brand-text'
                : integrations.cloud_sync?.last_status === 'connected'
                  ? 'border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-brand/30 bg-brand-soft text-brand-text'
            }`}
          >
            <p>{cloudTestFeedback?.msg || integrations.cloud_sync?.last_status_message}</p>
            {cloudTestFeedback &&
              (cloudTestFeedback.httpStatus ||
                cloudTestFeedback.errorCode ||
                cloudTestFeedback.latencyMs !== undefined) && (
                <p className="mt-1 font-mono text-[10px] opacity-80">
                  {cloudTestFeedback.httpStatus ? `HTTP ${cloudTestFeedback.httpStatus}` : ''}
                  {cloudTestFeedback.errorCode ? ` · ${cloudTestFeedback.errorCode}` : ''}
                  {cloudTestFeedback.mode ? ` · ${cloudTestFeedback.mode}` : ''}
                  {cloudTestFeedback.latencyMs !== undefined
                    ? ` · ${cloudTestFeedback.latencyMs}ms`
                    : ''}
                </p>
              )}
          </div>
        )}
      </div>

      <p className="text-center text-xs text-ink-muted">
        Sem chaves configuradas, o site continua funcionando com os dados e preços cadastrados manualmente no gestor.
      </p>
    </div>
  );
}
