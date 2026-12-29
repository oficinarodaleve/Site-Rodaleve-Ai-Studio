import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, LogOut, ShieldCheck, UserCheck, XCircle } from 'lucide-react';
import {
  AdminUser,
  CloudSyncConfig,
  MotoModel,
  PanelPageSeoConfig,
  PublicBootstrapData,
} from '../../types';
import { adminFetch } from '../../utils/adminAuth';
import { fetchWithRetry } from '../../utils/bootstrapNormalize';
import {
  CLOUD_SYNC_STORAGE_KEY,
  CLOUD_SYNC_UPDATED_EVENT,
  readStoredCloudSyncConfig,
  saveStoredCloudSyncConfig,
} from '../../utils/cloudSync';
import {
  isJsonResponse,
  markStaticHostMode,
  readCachedOrEmbeddedPublicBootstrap,
} from '../../utils/staticFallback';
import { TabSeguradoras } from '../admin/TabSeguradoras';
import { StaffProfileModal } from './StaffProfileModal';
import { useBrandLogo } from '../../utils/brandLogo';
import InternalThemeToggle from '../internal/InternalThemeToggle';

export interface SeguradorasPageProps {
  user: AdminUser;
  logoUrl?: string;
  seoConfig?: PanelPageSeoConfig | null;
  onNavigate: (path: string) => void;
  onLogout: () => Promise<void> | void;
  onUserUpdated?: (user: AdminUser) => void;
}

const DEFAULT_RODALEVE_LOGO_SRC = '/rodaleve-gestor-logo.svg';

function resolveSafeLogoSrc(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return DEFAULT_RODALEVE_LOGO_SRC;
  if (trimmed.startsWith('/') || trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback para logo padrão
  }
  return DEFAULT_RODALEVE_LOGO_SRC;
}

export function SeguradorasPage({
  user,
  logoUrl,
  seoConfig,
  onNavigate,
  onLogout,
  onUserUpdated,
}: SeguradorasPageProps) {
  const isConsultant = user.role === 'consultant';
  const isGestor = user.role === 'gestor';
  const canEditOwnProfile = isConsultant || isGestor;
  const [models, setModels] = useState<MotoModel[]>([]);
  const [cloudSyncConfig, setCloudSyncConfig] = useState<CloudSyncConfig | undefined>(
    () => readStoredCloudSyncConfig() || undefined
  );
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const { src: brandLogoSrc } = useBrandLogo();
  const resolvedLogoSrc = useMemo(() => {
    void logoUrl;
    return brandLogoSrc;
  }, [brandLogoSrc, logoUrl]);

  useEffect(() => {
    setLogoImgFailed(false);
  }, [resolvedLogoSrc]);

  useEffect(() => {
    document.title = seoConfig?.meta_title?.trim() || 'Painel Seguradoras | Rodaleve';
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        'content',
        seoConfig?.meta_description?.trim() ||
          'Seguradoras e Associações — Controle de O.S., vistorias complementares, peças e liberação da oficina Rodaleve.'
      );
    }
    const metaRobots = document.querySelector('meta[name="robots"]');
    if (metaRobots) {
      metaRobots.setAttribute('content', seoConfig?.robots_policy || 'noindex, nofollow');
    }
  }, [seoConfig]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchWithRetry(() => fetch('/api/public/bootstrap'), 1, 300)
        .then((r) => {
          if (!isJsonResponse(r)) {
            markStaticHostMode();
            return null;
          }
          return r.ok ? (r.json() as Promise<Partial<PublicBootstrapData>>) : null;
        })
        .catch(() => null),
      adminFetch('/api/seguradoras/state')
        .then((r) => {
          if (!isJsonResponse(r)) {
            markStaticHostMode();
            return null;
          }
          return r.ok ? (r.json() as Promise<{ cloud_sync?: CloudSyncConfig }>) : null;
        })
        .catch(() => null),
    ]).then(([pub, seg]) => {
      if (!active) return;
      if (pub && Array.isArray(pub.models) && pub.models.length > 0) {
        setModels(pub.models);
      } else {
        setModels(readCachedOrEmbeddedPublicBootstrap().models);
      }
      if (seg?.cloud_sync) {
        saveStoredCloudSyncConfig(seg.cloud_sync);
        setCloudSyncConfig(seg.cloud_sync);
      }
    });

    const handleCloudUpdated = (event: Event) => {
      const detail = (event as CustomEvent<CloudSyncConfig | undefined>).detail;
      setCloudSyncConfig(detail || readStoredCloudSyncConfig() || undefined);
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === CLOUD_SYNC_STORAGE_KEY) {
        setCloudSyncConfig(readStoredCloudSyncConfig() || undefined);
      }
    };
    window.addEventListener(CLOUD_SYNC_UPDATED_EVENT, handleCloudUpdated);
    window.addEventListener('storage', handleStorage);

    return () => {
      active = false;
      window.removeEventListener(CLOUD_SYNC_UPDATED_EVENT, handleCloudUpdated);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const showToast = useCallback((type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  }, []);

  return (
    <div className="seguradoras-shell relative min-h-screen w-full max-w-full overflow-x-clip bg-[#f4f5f7] text-zinc-900 dark:bg-zinc-950 dark:text-white">
      {/* Halos atmosféricos Glass Board */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -top-32 -left-24 h-[460px] w-[460px] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(218,37,29,0.065) 0%, rgba(218,37,29,0) 70%)',
            filter: 'blur(64px)',
          }}
        />
        <div
          className="absolute top-[26%] -right-28 h-[520px] w-[520px] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(148,163,184,0.12) 0%, rgba(148,163,184,0) 70%)',
            filter: 'blur(72px)',
          }}
        />
      </div>

      {/* Cabeçalho Glass Board */}
      <header className="glass-header sticky top-0 z-40 w-full border-b">
        <div className="mx-auto flex w-full max-w-none lg:max-w-[1680px] flex-wrap items-center justify-between gap-2.5 sm:gap-4 px-2.5 py-2.5 sm:px-6 sm:py-3">
          {/* Esquerda: Marca + Título */}
          <div className="flex items-center gap-3.5 min-w-0">
            <a
              href="https://oficina.rodaleve.com.br/"
              onClick={(e) => {
                e.preventDefault();
                window.location.assign('https://oficina.rodaleve.com.br/');
              }}
              className="flex shrink-0 items-center"
            >
              {resolvedLogoSrc && !logoImgFailed ? (
                <img
                  src={resolvedLogoSrc}
                  alt="Rodaleve"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="h-auto max-h-[42px] w-auto max-w-[180px] object-contain select-none"
                />
              ) : (
                <div className="flex h-[42px] items-center rounded-xl border border-border bg-surface-neutral px-3">
                  <span className="font-display text-sm font-extrabold tracking-tight text-brand-text">
                    RODALEVE
                  </span>
                </div>
              )}
            </a>
            <div className="border-l border-border/80 pl-3.5 min-w-0">
              <h1 className="font-display text-base font-bold leading-tight tracking-tight text-ink sm:text-lg truncate sm:whitespace-nowrap">
                Seguradoras &amp; Associações
              </h1>
              <p className="text-xs text-ink-muted truncate">
                Controle de OS, vistorias complementares e peças
              </p>
            </div>
          </div>

          {/* Centro: Navegação interna padrão */}
          <nav
            aria-label="Navegação interna"
            className="flex w-full sm:w-auto items-center gap-4 sm:gap-5 overflow-x-auto no-scrollbar text-sm font-medium text-ink-muted"
          >
            <a
              href="https://oficina.rodaleve.com.br/"
              onClick={(e) => {
                e.preventDefault();
                window.location.assign('https://oficina.rodaleve.com.br/');
              }}
              className="whitespace-nowrap shrink-0 border-b-2 border-transparent py-1 transition-colors hover:text-ink"
            >
              Voltar para o Site (Tabela de Revisões)
            </a>
            <a
              href="/box"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/box');
              }}
              className="whitespace-nowrap shrink-0 border-b-2 border-transparent py-1 transition-colors hover:text-ink"
            >
              BOX
            </a>
            <a
              href="/relatorio"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/relatorio');
              }}
              className="whitespace-nowrap shrink-0 border-b-2 border-transparent py-1 transition-colors hover:text-ink"
            >
              Relatório
            </a>
            <a
              href="/seguradoras"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/seguradoras');
              }}
              className="whitespace-nowrap shrink-0 border-b-2 border-[#C8102E] py-1 font-semibold text-ink"
            >
              Seguradoras
            </a>
            {!isConsultant && !isGestor && (
              <a
                href="/gestor"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/gestor');
                }}
                className="whitespace-nowrap shrink-0 border-b-2 border-transparent py-1 transition-colors hover:text-ink"
              >
                Ir para o Gestor
              </a>
            )}
          </nav>

          {/* Direita: Usuário logado (clicável para Meu Perfil) + Sair */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto justify-between sm:justify-end min-w-0">
            {canEditOwnProfile ? (
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                title="Abrir Meu Perfil (foto, nome, WhatsApp e senha)"
                className="glass-pill inline-flex cursor-pointer items-center gap-2 rounded-full border py-1 pl-1.5 pr-3 text-xs font-bold text-ink transition-colors hover:border-brand/50 hover:bg-white/95"
              >
                {user.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={user.name}
                    className="h-6 w-6 rounded-full border border-border/80 object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand-text">
                    <UserCheck className="h-3.5 w-3.5" />
                  </span>
                )}
                <span>{user.name}</span>
                {isGestor ? (
                  <span className="font-medium text-ink-muted">· Gestor</span>
                ) : (
                  <span className="font-medium text-ink-muted">· Perfil</span>
                )}
              </button>
            ) : (
              <span className="glass-pill inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold text-ink">
                <ShieldCheck className="h-3.5 w-3.5 text-brand-text" />
                <span>{user.name}</span>
              </span>
            )}

            <InternalThemeToggle />

            <button
              type="button"
              onClick={() => void onLogout()}
              title="Encerrar sessão"
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-3.5 py-1.5 text-xs font-bold text-on-ink transition-opacity hover:opacity-90"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-none lg:max-w-[1680px] px-2 py-3 sm:px-6 sm:py-6 min-w-0">
        <TabSeguradoras
          user={user}
          logoUrl={logoUrl}
          models={models}
          cloudSyncConfig={cloudSyncConfig}
          onToast={showToast}
          onOpenProfile={canEditOwnProfile ? () => setProfileModalOpen(true) : undefined}
          onUserUpdated={onUserUpdated}
        />
      </main>

      {canEditOwnProfile && (
        <StaffProfileModal
          open={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          user={user}
          onUserUpdated={onUserUpdated}
          onToast={showToast}
        />
      )}

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-lg ${
            toast.type === 'success'
              ? 'glass-card text-ink'
              : 'border-brand/30 bg-brand-soft/95 text-brand-text backdrop-blur-md'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-ink" />
          ) : (
            <XCircle className="h-4 w-4 text-brand-text" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}

export default SeguradorasPage;
