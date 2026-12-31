import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AdminUser, PublicBootstrapData, PublicPanelSeoConfig } from './types';
import {
  adminFetch,
  clearAdminToken,
  getAdminToken,
  readStaffRoleHint,
  writeStaffRoleHint,
} from './utils/adminAuth';
import { DEFAULT_UNIT_ID, type UnitId } from './utils/units';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicPage } from './components/PublicPage';
import { PigmeuCursor } from './components/PigmeuCursor';
import { PanelSeoHeadSync, SeoHeadSync } from './components/SeoHeadSync';
import {
  APPEARANCE_CHANGE_EVENT,
  type AppearancePreferences,
  DEFAULT_APPEARANCE_PREFERENCES,
  VISITOR_APPEARANCE_CHANGE_EVENT,
  type VisitorAppearancePreferences,
  applyAppearancePreferences,
  loadAppearancePreferences,
  loadVisitorAppearancePreferences,
  resolveVisitorIsDark,
  saveVisitorAppearancePreferences,
} from './utils/appearancePreferences';
import { fetchWithRetry, normalizePublicBootstrapData } from './utils/bootstrapNormalize';
import {
  LANGUAGE_META,
  SiteLanguage,
  UI_TRANSLATIONS,
  getInitialLanguage,
  persistLanguage,
} from './utils/i18n';

import {
  clearPanelToken,
  fetchPanelStatus,
  logoutPanelSession,
} from './utils/panelAuth';
import boxSyncConfig from '../box-sync-config.json';
import {
  BOOTSTRAP_CACHE_KEY,
  applyImportedPayloadToLocalCaches,
  clearStaticSession,
  getStaticSessionUser,
  isJsonResponse,
  isStaticHostMode,
  markStaticHostMode,
  readCachedOrEmbeddedPublicBootstrap,
  setStaticSessionUser,
} from './utils/staticFallback';
import {
  extractSupabaseOriginFromUrl,
  fetchSupabaseRodaleveConfig,
} from './utils/cloudSync';
import { applyVisualAppearanceTokens } from './utils/visualBuilder';
import {
  OFFICIAL_PUBLIC_ORIGIN,
  resolveRemoteBootstrapUploadUrls,
} from './utils/mediaUrl';
import {
  OFFICIAL_GESTOR_URL,
  isExternalPublicHost,
  isInternalOnlyRoute,
  shouldRedirectPublicHostRoute,
} from './utils/publicHostGuard';

const AdminPanel = lazy(() =>
  import('./components/admin/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
const AdminLogin = lazy(() =>
  import('./components/admin/AdminLogin').then((m) => ({ default: m.AdminLogin }))
);
const BoxPage = lazy(() => import('./components/box/BoxPage'));
const RelatorioPage = lazy(() => import('./components/relatorio/RelatorioPage'));
const SeguradorasPage = lazy(() => import('./components/seguradoras/SeguradorasPage'));

function readAdminHint(): boolean {
  return readStaffRoleHint() === 'admin';
}

function readAnyStaffHint(): boolean {
  return readStaffRoleHint() !== null;
}

function writeAdminHint(loggedIn: boolean): void {
  writeStaffRoleHint(loggedIn ? 'admin' : null);
}

type InitialBootstrapState = {
  data: PublicBootstrapData | null;
  source: 'inline' | 'cache' | 'none';
};

function readInitialPublicBootstrap(): InitialBootstrapState {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { data: null, source: 'none' };
  }
  try {
    const inlineEl = document.getElementById('__RODALEVE_BOOTSTRAP__');
    if (inlineEl?.textContent) {
      const parsed = JSON.parse(inlineEl.textContent) as unknown;
      const normalized = normalizePublicBootstrapData(parsed);
      if (normalized.models.length > 0 || normalized.revision_tabs.length > 0) {
        try {
          window.localStorage?.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(normalized));
        } catch {
          // Ignore storage quota errors
        }
        return { data: normalized, source: 'inline' };
      }
    }
  } catch {
    // Fallback to localStorage cache
  }

  try {
    const cached = window.localStorage?.getItem(BOOTSTRAP_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as unknown;
      const normalized = normalizePublicBootstrapData(parsed);
      if (normalized.models.length > 0 || normalized.revision_tabs.length > 0) {
        return { data: normalized, source: 'cache' };
      }
    }
  } catch {
    // Ignore corrupted cache
  }

  return { data: null, source: 'none' };
}

function PublicLoadingSkeleton() {
  return (
    <div className="min-h-screen bg-surface" aria-busy="true">
      <header className="sticky top-0 z-50 w-full border-b border-border bg-card/90">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="h-8 w-32 rounded-lg bg-surface-neutral" />
          <div className="flex items-center gap-2">
            <div className="h-9 w-24 rounded-full bg-surface-neutral" />
            <div className="h-9 w-36 rounded-full bg-brand/85" />
          </div>
        </div>
      </header>
      <section className="w-full border-b border-border bg-card py-10 sm:py-12">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="h-3.5 w-44 rounded bg-brand-soft" />
          <div className="mt-3 h-9 w-4/5 max-w-xl rounded-lg bg-surface-neutral" />
          <div className="mt-3 h-5 w-3/4 max-w-lg rounded bg-surface" />
        </div>
      </section>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex gap-2 overflow-hidden">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-14 w-28 shrink-0 rounded-2xl border border-border bg-card"
            />
          ))}
        </div>
        <div className="mt-6 flex gap-4 overflow-hidden">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-[430px] w-[285px] shrink-0 rounded-2xl border border-border bg-card sm:w-[318px]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const initialBootstrapRef = useRef<InitialBootstrapState | null>(null);
  if (initialBootstrapRef.current === null) {
    initialBootstrapRef.current = readInitialPublicBootstrap();
  }
  const initialBootstrap = initialBootstrapRef.current;

  const [route, setRoute] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [publicData, setPublicData] = useState<PublicBootstrapData | null>(initialBootstrap.data);
  const [loading, setLoading] = useState<boolean>(() => !initialBootstrap.data);
  const [error, setError] = useState<string | null>(null);
  const [visitorPrefs, setVisitorPrefs] = useState<VisitorAppearancePreferences>(() =>
    loadVisitorAppearancePreferences()
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const [appearancePrefs, setAppearancePrefs] = useState<AppearancePreferences>(() =>
    loadAppearancePreferences()
  );
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState<boolean>(
    false /* visitante nao ve botoes internos: so apos verificacao de sessao confirmar funcionario */
  );
  const [authUser, setAuthUser] = useState<AdminUser | null>(null);
  const [relatorioActiveUnit, setRelatorioActiveUnit] = useState<UnitId>(DEFAULT_UNIT_ID);
  const [checkingStaffAuth, setCheckingStaffAuth] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (shouldRedirectPublicHostRoute(window.location.pathname)) return false;
    const norm = window.location.pathname.replace(/\/+$/, '');
    return norm === '/seguradoras' || norm === '/box' || norm === '/relatorio';
  });
  const [panelModulesStatus, setPanelModulesStatus] = useState<PublicPanelSeoConfig | null>(null);
  const [isEditMode, setIsEditMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.location.search.includes('visual_editor=1');
  });
  const [isHtmlEditMode, setIsHtmlEditMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.location.search.includes('html_editor=1');
  });
  const [language, setLanguage] = useState<SiteLanguage>(() => getInitialLanguage());
  const hasPublicDataRef = useRef(Boolean(initialBootstrap.data));

  const loadPublicData = useCallback(async (options?: { manualRetry?: boolean }) => {
    if (options?.manualRetry) {
      setError(null);
      if (!hasPublicDataRef.current) {
        setLoading(true);
      }
    }
    try {
      const win = window as Window & { __rodaleveBootstrapPromise?: Promise<Response> };
      const preloadedPromise = !options?.manualRetry ? win.__rodaleveBootstrapPromise : undefined;
      if (preloadedPromise) {
        win.__rodaleveBootstrapPromise = undefined;
      }

      let res: Response | null = null;
      if (preloadedPromise) {
        try {
          const candidate = await preloadedPromise;
          if (candidate.ok && isJsonResponse(candidate)) {
            res = candidate;
          }
        } catch {
          res = null;
        }
      }

      if (!res) {
        res = await fetchWithRetry(() => fetch(/(^|\.)(github\.io|pages\.dev)$/.test(window.location.hostname) ? `${OFFICIAL_PUBLIC_ORIGIN}/api/public/bootstrap` : '/api/public/bootstrap'), 1, 300);
      }

      if (!res.ok || !isJsonResponse(res)) {
        if (!isJsonResponse(res)) {
          markStaticHostMode();
        }
        const fallbackData = readCachedOrEmbeddedPublicBootstrap();
        hasPublicDataRef.current = true;
        setPublicData(fallbackData);
        setError(null);

        // Em build estático fora do AI Studio (ex.: Cloudflare Workers), tenta hidratar
        // a partir do bootstrap oficial público (sem credenciais) e normaliza `/uploads/...`.
        const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
        const hydrateFromRemoteOrSupabase = async () => {
          if (currentOrigin !== OFFICIAL_PUBLIC_ORIGIN) {
            try {
              const controller = new AbortController();
              const timeoutId = window.setTimeout(() => controller.abort(), 5000);
              const remoteRes = await fetch(`${OFFICIAL_PUBLIC_ORIGIN}/api/public/bootstrap`, {
                credentials: 'omit',
                signal: controller.signal,
              }).finally(() => window.clearTimeout(timeoutId));
              if (remoteRes.ok && isJsonResponse(remoteRes)) {
                const remoteJson = (await remoteRes.json()) as unknown;
                const withResolvedMedia = resolveRemoteBootstrapUploadUrls(remoteJson);
                const normalizedRemote = normalizePublicBootstrapData(withResolvedMedia);
                if (normalizedRemote.models.length > 0) {
                  setPublicData(normalizedRemote);
                  try {
                    window.localStorage?.setItem(
                      BOOTSTRAP_CACHE_KEY,
                      JSON.stringify(normalizedRemote)
                    );
                  } catch {
                    // Ignore storage quota errors
                  }
                  return;
                }
              }
            } catch {
              // Segue para fallback Supabase / dados padrão embutidos
            }
          }

          const supabaseOrigin = extractSupabaseOriginFromUrl(boxSyncConfig.syncUrl);
          const fallbackCreds =
            supabaseOrigin && boxSyncConfig.anonKey
              ? { url: supabaseOrigin, anon_key: boxSyncConfig.anonKey }
              : null;
          try {
            const { readRodaleveConfigViaSdk } = await import('./lib/supabaseClient');
            const sdkRes = await readRodaleveConfigViaSdk({ fallback: fallbackCreds });
            const remoteCfg =
              sdkRes.ok && sdkRes.config && Object.keys(sdkRes.config).length > 0
                ? sdkRes.config
                : fallbackCreds
                  ? await fetchSupabaseRodaleveConfig({
                      fallbackCredentials: fallbackCreds,
                      tableName: 'rodaleve_config',
                    })
                  : null;
            if (!remoteCfg || Object.keys(remoteCfg).length === 0) return;
            const { validateAndSummarizePayload } = await import('./utils/gestorBackup');
            const parsed = validateAndSummarizePayload(remoteCfg, 'rodaleve_config.json', 'json');
            const applied = applyImportedPayloadToLocalCaches(parsed.payload);
            setPublicData(applied.publicData);
          } catch {
            // Mantém cache local / dados embutidos silenciosamente
          }
        };
        void hydrateFromRemoteOrSupabase();
        return;
      }

      const rawJson = (await res.json()) as unknown;
      const normalized = normalizePublicBootstrapData(rawJson);
      hasPublicDataRef.current = true;
      setPublicData(normalized);
      setError(null);
      try {
        window.localStorage?.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(normalized));
      } catch {
        // Ignore storage quota errors
      }
    } catch {
      const fallbackData = readCachedOrEmbeddedPublicBootstrap();
      hasPublicDataRef.current = true;
      setPublicData((prev) => prev || fallbackData);
      setError(null);

      // Tenta bootstrap oficial remoto sem credenciais em caso de falha de rede no endpoint local
      const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
      if (currentOrigin !== OFFICIAL_PUBLIC_ORIGIN) {
        void (async () => {
          try {
            const controller = new AbortController();
            const timeoutId = window.setTimeout(() => controller.abort(), 5000);
            const remoteRes = await fetch(`${OFFICIAL_PUBLIC_ORIGIN}/api/public/bootstrap`, {
              credentials: 'omit',
              signal: controller.signal,
            }).finally(() => window.clearTimeout(timeoutId));
            if (!remoteRes.ok || !isJsonResponse(remoteRes)) return;
            const remoteJson = (await remoteRes.json()) as unknown;
            const normalizedRemote = normalizePublicBootstrapData(
              resolveRemoteBootstrapUploadUrls(remoteJson)
            );
            if (normalizedRemote.models.length > 0) {
              setPublicData(normalizedRemote);
              try {
                window.localStorage?.setItem(
                  BOOTSTRAP_CACHE_KEY,
                  JSON.stringify(normalizedRemote)
                );
              } catch {
                // Ignore storage quota errors
              }
            }
          } catch {
            // Mantém dados padrão / cache local silenciosamente
          }
        })();
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialBootstrap.source === 'inline') {
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      let timerId: number | null = null;
      let idleId: number | null = null;
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(() => void loadPublicData(), { timeout: 2500 });
      } else {
        timerId = window.setTimeout(() => void loadPublicData(), 1800);
      }
      return () => {
        if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
          win.cancelIdleCallback(idleId);
        }
        if (timerId !== null) {
          window.clearTimeout(timerId);
        }
      };
    }

    void loadPublicData();
    return undefined;
  }, [initialBootstrap.source, loadPublicData]);

  // Verifica e mantém a sessão (Administrador ou Consultor) sincronizada entre rotas sem derrubar em falhas transitórias
  useEffect(() => {
    let active = true;
    let unsubscribeIdToken: (() => void) | undefined;
    const normalizedPath = route.replace(/\/+$/, '');
    const isProtectedInternalPanel =
      normalizedPath === '/seguradoras' ||
      normalizedPath === '/box' ||
      normalizedPath === '/relatorio' ||
      normalizedPath === '/relatorios';

    const verifyAdminSession = async () => {
      const instantStaticUser = getStaticSessionUser();
      if (instantStaticUser && active) {
        setAuthUser(instantStaticUser);
        const instantRole =
          instantStaticUser.role === 'consultant'
            ? 'consultant'
            : instantStaticUser.role === 'gestor'
              ? 'gestor'
              : instantStaticUser.role === 'mecanico'
                ? 'mecanico'
                : 'admin';
        writeStaffRoleHint(instantRole);
        setIsAdminLoggedIn(instantRole === 'admin');
        if (instantRole !== 'admin') {
          setIsEditMode(false);
          setIsHtmlEditMode(false);
        }
        if (isProtectedInternalPanel) {
          setCheckingStaffAuth(false);
        }
      } else if (isProtectedInternalPanel && active) {
        setCheckingStaffAuth(true);
      }
      const maxCheckTimer = isProtectedInternalPanel
        ? window.setTimeout(() => {
            if (active) setCheckingStaffAuth(false);
          }, 4200)
        : null;
      try {
        const [{ adminFetch, setAdminToken, waitForAuthReadySafe }, { auth }, { onIdTokenChanged }] =
          await Promise.all([
            import('./utils/adminAuth'),
            import('./lib/firebase'),
            import('firebase/auth'),
          ]);
        await waitForAuthReadySafe(2500);
        if (!active) return;

        const hydratedFirebaseUserRef: { current: AdminUser | null } = { current: null };
        // Restaura usuário a partir do Firebase Auth persistido e provisiona/sincroniza /staff_profiles/{uid}
        const hydrateFromFirebaseProfile = async (fbUser: { uid: string; email?: string | null; displayName?: string | null; photoURL?: string | null }) => {
          try {
            const { resolveCurrentFirebaseStaffProfile, isAdminRole } = await import('./lib/staffProfiles');
            const staffProfile = await resolveCurrentFirebaseStaffProfile();
            if (!active || !staffProfile) return;
            const role: 'consultant' | 'gestor' | 'mecanico' | 'admin' =
              isAdminRole(staffProfile.role)
                ? 'admin'
                : staffProfile.role === 'gestor'
                  ? 'gestor'
                  : staffProfile.role === 'mecanico'
                    ? 'mecanico'
                    : 'consultant';
            const hydratedUser: AdminUser = {
              id: 0,
              email: staffProfile.email || fbUser.email || '',
              professionalEmail: staffProfile.professionalEmail || '',
              secondaryEmail: staffProfile.secondaryEmail || '',
              username: staffProfile.username || '',
              name: staffProfile.name || fbUser.displayName || staffProfile.email || 'Equipe Rodaleve',
              role,
              unidade: staffProfile.unidade,
              unidades: staffProfile.unidades,
              microworkAliases: staffProfile.microworkAliases,
              avatar_url: fbUser.photoURL || '',
            };
            hydratedFirebaseUserRef.current = hydratedUser;
            writeStaffRoleHint(role);
            setStaticSessionUser(hydratedUser);
            setAuthUser((prev) => ({
              ...(prev || {}),
              ...hydratedUser,
              id: prev?.id ?? hydratedUser.id,
              avatar_url: hydratedUser.avatar_url || prev?.avatar_url || '',
            }));
            setIsAdminLoggedIn(role === 'admin');
            if (role !== 'admin') {
              setIsEditMode(false);
              setIsHtmlEditMode(false);
            }
          } catch {
            // Falha transitória de rede/cota não bloqueia sessão local existente
          }
        };

        if (auth.currentUser) {
          try {
            const freshToken = await auth.currentUser.getIdToken();
            if (active && freshToken) setAdminToken(freshToken);
          } catch {
            // Ignora falha transitória de renovação
          }
          if (!instantStaticUser && active) {
            const hintRole = readStaffRoleHint();
            const restoredRole = hintRole || 'consultant';
            const restoredUser: AdminUser = {
              id: 0,
              email: auth.currentUser.email || '',
              name: auth.currentUser.displayName || auth.currentUser.email || 'Equipe Rodaleve',
              role: restoredRole,
              avatar_url: auth.currentUser.photoURL || '',
            };
            if (restoredUser.email) {
              setAuthUser((prev) => prev || restoredUser);
              setIsAdminLoggedIn(restoredRole === 'admin');
            }
          }
          if (active) {
            await hydrateFromFirebaseProfile(auth.currentUser);
          }
        }

        let hadFirebaseUser = Boolean(auth.currentUser);
        let lastHydratedUid = auth.currentUser?.uid || '';
        unsubscribeIdToken = onIdTokenChanged(auth, async (fbUser) => {
          if (!active) return;
          if (!fbUser) {
            lastHydratedUid = '';
            hydratedFirebaseUserRef.current = null;
            if (hadFirebaseUser) {
              hadFirebaseUser = false;
              const staticStillValid = getStaticSessionUser();
              if (!staticStillValid) {
                clearAdminToken();
                writeAdminHint(false);
                setAuthUser(null);
                setIsAdminLoggedIn(false);
                setIsEditMode(false);
                setIsHtmlEditMode(false);
              }
            }
            return;
          }
          hadFirebaseUser = true;
          try {
            const freshToken = await fbUser.getIdToken();
            if (active) setAdminToken(freshToken);
          } catch {
            // Mantém token atual em caso de falha transitória de rede
          }
          if (fbUser.uid && fbUser.uid !== lastHydratedUid) {
            lastHydratedUid = fbUser.uid;
            await hydrateFromFirebaseProfile(fbUser);
          }
        });

        // Em host estático já detectado, não bloqueia esperando /api/auth/me
        if (isStaticHostMode()) {
          return;
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const fetchTimeout = controller ? window.setTimeout(() => controller.abort(), 2500) : null;
        const res = await adminFetch('/api/auth/me', { signal: controller?.signal }).finally(() => {
          if (fetchTimeout !== null) window.clearTimeout(fetchTimeout);
        });
        if (!active) return;
        if (!isJsonResponse(res)) {
          markStaticHostMode();
          const staticUser = getStaticSessionUser();
          if (staticUser) {
            setAuthUser(staticUser);
            const role =
              staticUser.role === 'consultant'
                ? 'consultant'
                : staticUser.role === 'gestor'
                  ? 'gestor'
                  : staticUser.role === 'mecanico'
                    ? 'mecanico'
                    : 'admin';
            writeStaffRoleHint(role);
            setIsAdminLoggedIn(role === 'admin');
            if (role !== 'admin') {
              setIsEditMode(false);
              setIsHtmlEditMode(false);
            }
          }
          return;
        }
        if (res.ok) {
          const json = (await res.json().catch(() => ({}))) as {
            token?: string;
            user?: AdminUser;
          };
          if (json.token) {
            setAdminToken(json.token);
          }
          if (json.user) {
            // Nunca sobrescreve perfil Firebase resolvido com cookie/sessão legado sem aliases/unidades/role
            const hydrated = hydratedFirebaseUserRef.current;
            const mergedAuthUser: AdminUser = hydrated
              ? {
                  ...json.user,
                  ...hydrated,
                  id: json.user.id || hydrated.id,
                  avatar_url: hydrated.avatar_url || json.user.avatar_url || '',
                }
              : json.user;
            setAuthUser(mergedAuthUser);
            if (
              mergedAuthUser.role === 'consultant' ||
              mergedAuthUser.role === 'gestor' ||
              mergedAuthUser.role === 'mecanico'
            ) {
              writeStaffRoleHint(mergedAuthUser.role);
              setIsAdminLoggedIn(false);
              setIsEditMode(false);
              setIsHtmlEditMode(false);
            } else {
              writeStaffRoleHint('admin');
              setIsAdminLoggedIn(true);
            }
          }
        } else if (res.status === 401 || res.status === 403) {
          // Só encerra a sessão se NÃO houver usuário Firebase válido nem sessão local válida
          const hasValidFirebaseUser = Boolean(auth.currentUser);
          const hasValidStaticSession = Boolean(getStaticSessionUser());
          if (!hasValidFirebaseUser && !hasValidStaticSession) {
            clearAdminToken();
            writeStaffRoleHint(null);
            setAuthUser(null);
            setIsAdminLoggedIn(false);
            setIsEditMode(false);
            setIsHtmlEditMode(false);
          }
        }
      } catch {
        const staticUser = getStaticSessionUser();
        if (active && staticUser) {
          setAuthUser(staticUser);
          setIsAdminLoggedIn(
            staticUser.role !== 'consultant' &&
              staticUser.role !== 'gestor' &&
              staticUser.role !== 'mecanico'
          );
        }
        // Nunca desloga automaticamente por falha temporária de rede ou do servidor
      } finally {
        if (maxCheckTimer !== null) window.clearTimeout(maxCheckTimer);
        if (active && isProtectedInternalPanel) {
          setCheckingStaffAuth(false);
        }
      }
    };

    const blockedOnPublicHost = shouldRedirectPublicHostRoute(route);
    const shouldVerifyImmediately =
      !blockedOnPublicHost &&
      (route.startsWith('/gestor') ||
        normalizedPath === '/seguradoras' ||
        normalizedPath === '/box' ||
        normalizedPath === '/relatorio' ||
        normalizedPath === '/relatorios' ||
        Boolean(getAdminToken()) ||
        readAnyStaffHint() ||
        (typeof window !== 'undefined' &&
          (window.location.search.includes('visual_editor=1') ||
            window.location.search.includes('html_editor=1'))));

    if (shouldVerifyImmediately) {
      void verifyAdminSession();
    }

    return () => {
      active = false;
      unsubscribeIdToken?.();
    };
  }, [route]);

  // Verifica sessão do painel (/box e /relatorio(s)) via cookie HttpOnly ou login de consultor/admin
  useEffect(() => {
    if (shouldRedirectPublicHostRoute(route)) return;
    const normalized = route.replace(/\/+$/, '');
    const isPanelRoute =
      normalized === '/box' || normalized === '/relatorio' || normalized === '/relatorios';
    if (!isPanelRoute && !readAnyStaffHint()) return;

    let active = true;
    void fetchPanelStatus()
      .then((status) => {
        if (!active) return;
        if (status.panelModules) {
          setPanelModulesStatus(status.panelModules);
        }
        if (status.user) {
          setAuthUser(status.user);
          setIsAdminLoggedIn(
            status.user.role !== 'consultant' &&
              status.user.role !== 'gestor' &&
              status.user.role !== 'mecanico'
          );
        }
      })
      .catch(() => {
        // Mantém estado atual em caso de falha temporária de conexão
      });

    return () => {
      active = false;
    };
  }, [route]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname);
      setIsEditMode(window.location.search.includes('visual_editor=1'));
      setIsHtmlEditMode(window.location.search.includes('html_editor=1'));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const syncAppearance = () => {
      setAppearancePrefs(loadAppearancePreferences());
      setVisitorPrefs(loadVisitorAppearancePreferences());
    };
    window.addEventListener(APPEARANCE_CHANGE_EVENT, syncAppearance);
    window.addEventListener(VISITOR_APPEARANCE_CHANGE_EVENT, syncAppearance);
    window.addEventListener('storage', syncAppearance);
    return () => {
      window.removeEventListener(APPEARANCE_CHANGE_EVENT, syncAppearance);
      window.removeEventListener(VISITOR_APPEARANCE_CHANGE_EVENT, syncAppearance);
      window.removeEventListener('storage', syncAppearance);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const visitorIsDark = resolveVisitorIsDark(visitorPrefs.theme, systemPrefersDark);

  useEffect(() => {
    const root = document.documentElement;
    const normalizedPath = route.replace(/\/+$/, '');
    const isGestorRoute = route.startsWith('/gestor');
    const isStandaloneLightRoute =
      normalizedPath === '/box' ||
      normalizedPath === '/relatorio' ||
      normalizedPath === '/seguradoras';
    const isInternalThemeRoute = isGestorRoute || isStandaloneLightRoute;
    const isDarkActive = isInternalThemeRoute
      ? appearancePrefs.gestorTheme === 'dark'
      : visitorIsDark;
    if (isDarkActive) {
      root.classList.add('dark');
      root.dataset.theme = 'dark';
    } else {
      root.classList.remove('dark');
      root.dataset.theme = 'light';
    }
    const surfacePrefs: AppearancePreferences = isGestorRoute
      ? appearancePrefs
      : {
          ...DEFAULT_APPEARANCE_PREFERENCES,
          cursorStyle: visitorPrefs.cursorStyle,
          customCursorEnabled: visitorPrefs.cursorStyle !== 'off',
          tabClickSoundStyle: visitorPrefs.tabClickSoundStyle,
          tabClickSoundEnabled: visitorPrefs.tabClickSoundStyle !== 'off',
        };
    if (!isDarkActive) {
      applyVisualAppearanceTokens(publicData?.visual_builder, publicData?.extra_config);
    }
    applyAppearancePreferences(surfacePrefs, { isDarkActive });
  }, [
    route,
    appearancePrefs,
    visitorPrefs,
    visitorIsDark,
    publicData?.visual_builder,
    publicData?.extra_config,
  ]);

  useEffect(() => {
    const isGestorRoute = route.startsWith('/gestor');
    const normalizedPath = route.replace(/\/+$/, '');
    const isStandaloneRoute =
      normalizedPath === '/box' ||
      normalizedPath === '/relatorio' ||
      normalizedPath === '/seguradoras' ||
      normalizedPath === '/login';
    const langMeta = LANGUAGE_META[language] || LANGUAGE_META.pt;
    document.documentElement.lang = isGestorRoute || isStandaloneRoute ? 'pt-BR' : langMeta.htmlLang;
  }, [language, route]);

  const handleChangeLanguage = useCallback((nextLang: SiteLanguage) => {
    setLanguage(nextLang);
    persistLanguage(nextLang);
  }, []);

  const navigate = useCallback((path: string) => {
    const [pathname] = path.split('?');
    if (isExternalPublicHost() && isInternalOnlyRoute(pathname || '/')) {
      window.location.assign(OFFICIAL_GESTOR_URL);
      return;
    }
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== path) {
      window.history.pushState({}, '', path);
      setRoute(pathname || '/');
      setIsEditMode(path.includes('visual_editor=1'));
      setIsHtmlEditMode(path.includes('html_editor=1'));
      window.scrollTo({ top: 0 });
    }
  }, []);

  // Atalho discreto Ctrl+Shift+G (ou Cmd+Shift+G) para acessar /gestor sem exibir botões a visitantes comuns
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        navigate('/gestor');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  const enterEditMode = useCallback(() => {
    setIsHtmlEditMode(false);
    setIsEditMode(true);
    window.history.pushState({}, '', '/?visual_editor=1');
    setRoute('/');
    window.scrollTo({ top: 0 });
  }, []);

  const exitEditModeToGestor = useCallback(() => {
    setIsEditMode(false);
    setIsHtmlEditMode(false);
    navigate('/gestor');
  }, [navigate]);

  const enterHtmlEditMode = useCallback(() => {
    setIsEditMode(false);
    setIsHtmlEditMode(true);
    window.history.pushState({}, '', '/?html_editor=1');
    setRoute('/');
    window.scrollTo({ top: 0 });
  }, []);

  const exitHtmlEditMode = useCallback(() => {
    setIsHtmlEditMode(false);
    navigate('/');
  }, [navigate]);

  const exitHtmlEditModeToGestor = useCallback(() => {
    setIsHtmlEditMode(false);
    navigate('/gestor?tab=editor_html');
  }, [navigate]);

  const blockedInternalOnPublicHost = shouldRedirectPublicHostRoute(route);
  const isGestor = !blockedInternalOnPublicHost && route.startsWith('/gestor');
  const normalizedRoute = route.replace(/\/+$/, '');
  const isBox = !blockedInternalOnPublicHost && normalizedRoute === '/box';
  const isRelatorio =
    !blockedInternalOnPublicHost &&
    (normalizedRoute === '/relatorio' || normalizedRoute === '/relatorios');
  const isSeguradoras = !blockedInternalOnPublicHost && normalizedRoute === '/seguradoras';
  const isLogin = !blockedInternalOnPublicHost && normalizedRoute === '/login';

  useEffect(() => {
    if (blockedInternalOnPublicHost && typeof window !== 'undefined') {
      window.location.replace(OFFICIAL_GESTOR_URL);
    }
  }, [blockedInternalOnPublicHost]);
  const panelLogoUrl =
    publicData?.visual_builder?.imageOverrides?.['site_logo'] ||
    publicData?.seo?.logo_url ||
    publicData?.seo?.gestor_logo_url ||
    '/1001238866_1_xwkq.png';

  const handlePanelAuthExpired = useCallback(() => {
    void fetchPanelStatus()
      .then((status) => {
        if (!status.unlocked) {
          clearPanelToken();
        }
      })
      .catch(() => {
        // Não bloqueia a tela se foi erro momentâneo de rede
      });
  }, []);

  const handleStaffLogout = useCallback(async () => {
    try {
      await adminFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Garantir limpeza local mesmo se a rede falhar
    }
    await logoutPanelSession().catch(() => undefined);
    try {
      const [{ auth }, { signOut }] = await Promise.all([
        import('./lib/firebase'),
        import('firebase/auth'),
      ]);
      await signOut(auth).catch(() => undefined);
    } catch {
      // Ignore Firebase logout errors
    }
    try {
      window.localStorage?.removeItem('rodaleve_gestor_admin_cache_v1');
    } catch {
      // Ignore storage removal errors
    }
    clearAdminToken();
    clearPanelToken();
    clearStaticSession();
    writeStaffRoleHint(null);
    setAuthUser(null);
    setIsAdminLoggedIn(false);
    setIsEditMode(false);
    setIsHtmlEditMode(false);
  }, []);

  const handlePanelLogout = useCallback(() => {
    void handleStaffLogout();
  }, [handleStaffLogout]);

  const handleAdminAuthChange = useCallback((loggedIn: boolean, u?: AdminUser) => {
    setAuthUser(loggedIn && u ? u : null);
    setIsAdminLoggedIn(
      Boolean(
        loggedIn &&
          u?.role !== 'consultant' &&
          u?.role !== 'gestor' &&
          u?.role !== 'mecanico'
      )
    );
  }, []);

  const panelModules = panelModulesStatus || publicData?.panel_modules || null;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isBox || isRelatorio || isSeguradoras || isGestor || isLogin) {
      let meta = document.head.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'robots');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', 'noindex, nofollow');
    }
  }, [isBox, isRelatorio, isSeguradoras, isGestor, isLogin]);

  return (
    <>
      <PigmeuCursor
        enabled={
          isGestor
            ? appearancePrefs.customCursorEnabled && appearancePrefs.cursorStyle !== 'off'
            : visitorPrefs.cursorStyle !== 'off'
        }
        cursorStyle={isGestor ? appearancePrefs.cursorStyle : visitorPrefs.cursorStyle}
        animationsEnabled={isGestor ? appearancePrefs.animationsEnabled : true}
      />
      {!isBox && !isRelatorio && !isSeguradoras && !isGestor && !isLogin && (
        <SeoHeadSync
          seo={publicData?.seo ?? null}
          faqs={publicData?.faqs ?? []}
          models={publicData?.models ?? []}
        />
      )}

      {(isBox || isRelatorio || isSeguradoras || isGestor || isLogin) && (
        <PanelSeoHeadSync
          pageSeo={
            isBox
              ? panelModules?.box_seo ?? null
              : isRelatorio
                ? panelModules?.relatorio_seo ?? null
                : isSeguradoras
                  ? panelModules?.seguradoras_seo ?? null
                  : null
          }
          seo={publicData?.seo ?? null}
          routePath={isGestor ? '/gestor' : normalizedRoute}
        />
      )}

      {gmpQuotaExceeded && !isGestor && !isLogin && !isBox && !isRelatorio && !isSeguradoras && (
        <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900 shadow-sm md:text-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-amber-950 underline hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {blockedInternalOnPublicHost ? (
        <main className="flex min-h-screen flex-col items-center justify-center bg-surface px-4 text-center">
          <div className="max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h1 className="text-lg font-bold text-ink">Acesso Restrito Rodaleve</h1>
            <p className="mt-2 text-sm text-ink-muted">
              Esta área interna está disponível exclusivamente no endereço oficial da Rodaleve.
            </p>
            <a
              href={OFFICIAL_GESTOR_URL}
              className="mt-5 inline-flex items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-on-brand transition-colors hover:bg-brand-hover"
            >
              Ir para o painel oficial
            </a>
          </div>
        </main>
      ) : isSeguradoras ? (
        <ErrorBoundary
          screenName={panelModules?.seguradoras_seo?.meta_title || 'Painel Seguradoras | Rodaleve'}
          onReset={() => {
            setError(null);
          }}
        >
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-surface text-sm font-medium text-ink-muted">
                Carregando Seguradoras &amp; Associações...
              </div>
            }
          >
            {checkingStaffAuth && !authUser ? (
              <div className="flex min-h-screen items-center justify-center bg-surface text-sm text-ink-muted">
                Verificando acesso...
              </div>
            ) : !authUser ? (
              <AdminLogin
                logoUrl={panelLogoUrl}
                onSuccess={(loggedUser) => {
                  setAuthUser(loggedUser);
                  setIsAdminLoggedIn(
                    loggedUser.role !== 'consultant' &&
                      loggedUser.role !== 'gestor' &&
                      loggedUser.role !== 'mecanico'
                  );
                  if (loggedUser.role === 'mecanico') {
                    navigate('/relatorio');
                  }
                }}
                onBackToSite={() => navigate('/')}
              />
            ) : authUser.role === 'mecanico' ? (
              (() => {
                navigate('/relatorio');
                return (
                  <div className="flex min-h-screen items-center justify-center bg-surface text-sm text-ink-muted">
                    Redirecionando para o Relatório...
                  </div>
                );
              })()
            ) : (
              <SeguradorasPage
                user={authUser}
                logoUrl={panelLogoUrl}
                seoConfig={panelModules?.seguradoras_seo}
                onNavigate={navigate}
                onLogout={handleStaffLogout}
                onUserUpdated={setAuthUser}
              />
            )}
          </Suspense>
        </ErrorBoundary>
      ) : isRelatorio ? (
        <ErrorBoundary
          screenName={panelModules?.relatorio_seo?.meta_title || 'Oficina — Relatório | Rodaleve'}
          onReset={() => {
            setError(null);
          }}
        >
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-surface text-sm font-medium text-[#64748b]">
                Carregando Painel de Relatório...
              </div>
            }
          >
            {checkingStaffAuth && !authUser ? (
              <div className="flex min-h-screen items-center justify-center bg-surface text-sm text-[#64748b]">
                Verificando acesso...
              </div>
            ) : !authUser ? (
              <AdminLogin
                logoUrl={panelLogoUrl}
                onSuccess={(loggedUser) => {
                  setAuthUser(loggedUser);
                  setIsAdminLoggedIn(
                    loggedUser.role !== 'consultant' &&
                      loggedUser.role !== 'gestor' &&
                      loggedUser.role !== 'mecanico'
                  );
                }}
                onBackToSite={() => navigate('/')}
              />
            ) : (
              <RelatorioPage
                initialTab={(new URLSearchParams(window.location.search).get('aba') as any) || undefined}
                onActiveUnitChange={setRelatorioActiveUnit}
                boxContent={
                  authUser.role === 'mecanico' ? undefined : (
                    <BoxPage
                      unit={relatorioActiveUnit}
                      logoUrl={panelLogoUrl}
                      authUser={authUser}
                      seoConfig={panelModules?.box_seo || null}
                      catalogModels={publicData?.models || []}
                      onNavigate={navigate}
                      onPanelAuthExpired={handlePanelAuthExpired}
                      onLogoutPanel={handlePanelLogout}
                    />
                  )
                }
                seguradorasContent={
                  authUser.role === 'mecanico' ? undefined : (
                    <SeguradorasPage
                      unit={relatorioActiveUnit}
                      user={authUser as any}
                      logoUrl={panelLogoUrl}
                      seoConfig={panelModules?.seguradoras_seo || null}
                      onNavigate={navigate}
                      onLogout={handlePanelLogout}
                      onUserUpdated={setAuthUser}
                    />
                  )
                }
                logoUrl={panelLogoUrl}
                authUser={authUser}
                isAdminLoggedIn={isAdminLoggedIn}
                seoConfig={panelModules?.relatorio_seo}
                onNavigate={navigate}
                onPanelAuthExpired={handlePanelAuthExpired}
                onLogoutPanel={handlePanelLogout}
              />
            )}
          </Suspense>
        </ErrorBoundary>
      ) : isBox ? (
        <ErrorBoundary
          screenName={panelModules?.box_seo?.meta_title || 'BOX | Rodaleve'}
          onReset={() => {
            setError(null);
          }}
        >
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-surface text-sm font-medium text-[#64748b]">
                Carregando Painel BOX...
              </div>
            }
          >
            {checkingStaffAuth && !authUser ? (
              <div className="flex min-h-screen items-center justify-center bg-surface text-sm text-[#64748b]">
                Verificando acesso...
              </div>
            ) : !authUser ? (
              <AdminLogin
                logoUrl={panelLogoUrl}
                onSuccess={(loggedUser) => {
                  setAuthUser(loggedUser);
                  setIsAdminLoggedIn(
                    loggedUser.role !== 'consultant' &&
                      loggedUser.role !== 'gestor' &&
                      loggedUser.role !== 'mecanico'
                  );
                  if (loggedUser.role === 'mecanico') {
                    navigate('/relatorio');
                  }
                }}
                onBackToSite={() => navigate('/')}
              />
            ) : authUser.role === 'mecanico' ? (
              (() => {
                navigate('/relatorio');
                return (
                  <div className="flex min-h-screen items-center justify-center bg-surface text-sm text-ink-muted">
                    Redirecionando para o Relatório...
                  </div>
                );
              })()
            ) : (
              <BoxPage
                logoUrl={panelLogoUrl}
                authUser={authUser}
                seoConfig={panelModules?.box_seo}
                catalogModels={publicData?.models || []}
                onNavigate={navigate}
                onPanelAuthExpired={handlePanelAuthExpired}
                onLogoutPanel={handlePanelLogout}
              />
            )}
          </Suspense>
        </ErrorBoundary>
      ) : isLogin ? (
        <ErrorBoundary
          screenName="Acesso Restrito | Rodaleve"
          onReset={() => {
            setError(null);
          }}
        >
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-surface text-sm font-medium text-ink-muted">
                Carregando acesso...
              </div>
            }
          >
            <AdminLogin
              logoUrl={panelLogoUrl}
              onSuccess={(loggedUser) => {
                setAuthUser(loggedUser);
                setIsAdminLoggedIn(
                  loggedUser.role !== 'consultant' &&
                    loggedUser.role !== 'gestor' &&
                    loggedUser.role !== 'mecanico'
                );
                navigate(loggedUser.role === 'mecanico' ? '/relatorio' : '/gestor');
              }}
              onBackToSite={() => navigate('/')}
            />
          </Suspense>
        </ErrorBoundary>
      ) : isGestor ? (
        <ErrorBoundary
          screenName="Gestor Rodaleve"
          onReset={() => {
            setError(null);
          }}
        >
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-surface text-sm font-medium text-ink-muted">
                Carregando Gestor Rodaleve...
              </div>
            }
          >
            <AdminPanel
              logoUrl={panelLogoUrl}
              onNavigate={navigate}
              onPublicDataChanged={loadPublicData}
              onOpenVisualEditor={enterEditMode}
              onOpenHtmlEditor={enterHtmlEditMode}
              onAuthChange={handleAdminAuthChange}
            />
          </Suspense>
        </ErrorBoundary>
      ) : loading ? (
        <PublicLoadingSkeleton />
      ) : error || !publicData ? (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-surface px-4 text-center">
          <p className="text-base font-bold text-ink">
            {(UI_TRANSLATIONS[language] || UI_TRANSLATIONS.pt).loadErrorTitle}
          </p>
          <p className="text-sm text-ink-muted">{error}</p>
          <button
            type="button"
            onClick={() => void loadPublicData({ manualRetry: true })}
            className="rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-on-brand transition-colors hover:bg-brand-hover"
          >
            {(UI_TRANSLATIONS[language] || UI_TRANSLATIONS.pt).tryAgain}
          </button>
        </div>
      ) : (
        <ErrorBoundary
          screenName="Página Pública"
          onReset={() => {
            setError(null);
            return loadPublicData();
          }}
        >
          <PublicPage
            data={publicData}
            currentPath={route}
            language={language}
            onChangeLanguage={handleChangeLanguage}
            darkMode={visitorIsDark}
            onToggleDarkMode={() =>
              saveVisitorAppearancePreferences({
                theme: visitorIsDark ? 'light' : 'dark',
              })
            }
            onNavigate={navigate}
            authUser={authUser}
            isAdminLoggedIn={isAdminLoggedIn}
            onLogout={handleStaffLogout}
            isEditMode={isEditMode && isAdminLoggedIn}
            isHtmlEditMode={isHtmlEditMode && isAdminLoggedIn}
            onEnterEditMode={enterEditMode}
            onEnterHtmlEditMode={enterHtmlEditMode}
            onExitHtmlEditMode={exitHtmlEditMode}
            onExitHtmlEditModeToGestor={exitHtmlEditModeToGestor}
            onExitEditModeToGestor={exitEditModeToGestor}
            onPublicDataChanged={loadPublicData}
          />
        </ErrorBoundary>
      )}
    </>
  );
}
