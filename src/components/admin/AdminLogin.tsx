import React, { useEffect, useMemo, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../../lib/firebase';
import { ensureFirestoreAdminDoc } from '../../lib/firestoreSync';
import {
  activateStaffInviteWithPassword,
  formatFirebaseAuthErrorPtBr,
  isAdminRole,
  resolveCurrentFirebaseStaffProfile,
  sendStaffPasswordReset,
  signInWithStaffEmailPassword,
  type StaffProfileDoc,
} from '../../lib/staffProfiles';
import { AdminUser } from '../../types';
import {
  adminFetch,
  clearAdminToken,
  setAdminToken,
  writeStaffRoleHint,
} from '../../utils/adminAuth';
import { setPanelUnlockedHint } from '../../utils/panelAuth';
import {
  isJsonResponse,
  markStaticHostMode,
  setStaticPanelUnlocked,
  setStaticSessionUser,
} from '../../utils/staticFallback';

import { withBasePath } from '../../utils/mediaUrl';

interface AdminLoginProps {
  logoUrl?: string;
  onSuccess: (user: AdminUser) => void | Promise<void>;
  onBackToSite: () => void;
}

const DEFAULT_RODALEVE_LOGO_SRC = '/image-76606ec4.png';
const DARK_RODALEVE_LOGO_SRC = '/image-650653bc.png';
const GOOGLE_G_ICON_SRC = '/image-93c0c412.png';

function detectIsDarkTheme(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  try {
    if (
      document.documentElement.classList.contains('dark') ||
      document.documentElement.dataset.theme === 'dark'
    ) {
      return true;
    }
    const visitorRaw = window.localStorage?.getItem('rodaleve_visitor_appearance_v1');
    if (visitorRaw) {
      try {
        const parsed = JSON.parse(visitorRaw) as { theme?: string } | null;
        if (parsed?.theme === 'dark') return true;
        if (parsed?.theme === 'light') return false;
      } catch {
        // Ignora JSON inválido
      }
    }
    const gestorRaw = window.localStorage?.getItem('rodaleve_appearance_v1');
    if (gestorRaw) {
      try {
        const parsed = JSON.parse(gestorRaw) as { gestorTheme?: string } | null;
        if (parsed?.gestorTheme === 'dark') return true;
      } catch {
        // Ignora JSON inválido
      }
    }
    return (
      window.localStorage?.getItem('rodaleve_theme') === 'dark' ||
      window.localStorage?.getItem('rodaleve-theme') === 'dark' ||
      Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches)
    );
  } catch {
    return false;
  }
}

function resolveSafeLogoSrc(_rawUrl?: string, darkTheme = false): { src: string; isDarkBrandLogo: boolean } {
  return darkTheme
    ? { src: withBasePath(DARK_RODALEVE_LOGO_SRC), isDarkBrandLogo: true }
    : { src: withBasePath(DEFAULT_RODALEVE_LOGO_SRC), isDarkBrandLogo: false };
}

function readCachedBootstrapLogo(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage?.getItem('rodaleve_bootstrap_cache_v1');
    if (!raw) return '';
    const parsed = JSON.parse(raw) as {
      visual_builder?: { imageOverrides?: Record<string, string> };
      seo?: { logo_url?: string; gestor_logo_url?: string };
    } | null;
    return (
      parsed?.visual_builder?.imageOverrides?.['site_logo'] ||
      parsed?.seo?.logo_url ||
      parsed?.seo?.gestor_logo_url ||
      ''
    );
  } catch {
    return '';
  }
}

export function AdminLogin({ logoUrl, onSuccess, onBackToSite }: AdminLoginProps) {
  const [serverLogoUrl, setServerLogoUrl] = useState<string>(() => readCachedBootstrapLogo());
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [darkTheme, setDarkTheme] = useState<boolean>(() => detectIsDarkTheme());

  // Estado de login Firebase (Google + E-mail/Senha)
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmailAuth, setLoadingEmailAuth] = useState(false);
  const [emailAuthMode, setEmailAuthMode] = useState<'login' | 'first_access' | 'reset'>('login');
  const [fbEmail, setFbEmail] = useState('');
  const [fbPassword, setFbPassword] = useState('');
  const [fbConfirmPassword, setFbConfirmPassword] = useState('');
  const [fbDisplayName, setFbDisplayName] = useState('');
  const [showFbPassword, setShowFbPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const sync = () => setDarkTheme(detectIsDarkTheme());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', sync);
    window.addEventListener('storage', sync);
    window.addEventListener('rodaleve:appearance-changed', sync);
    window.addEventListener('rodaleve:visitor-appearance-changed', sync);
    return () => {
      observer.disconnect();
      mq?.removeEventListener?.('change', sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('rodaleve:appearance-changed', sync);
      window.removeEventListener('rodaleve:visitor-appearance-changed', sync);
    };
  }, []);

  const logoInfo = useMemo(
    () => resolveSafeLogoSrc(logoUrl || serverLogoUrl, darkTheme),
    [logoUrl, serverLogoUrl, darkTheme]
  );
  const resolvedLogoSrc = logoInfo.src;

  useEffect(() => {
    setLogoImgFailed(false);
  }, [resolvedLogoSrc]);

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/password-status', { cache: 'no-store' })
      .then(async (res) => {
        if (!isJsonResponse(res)) {
          markStaticHostMode();
          return { configured: true };
        }
        return res.ok ? ((await res.json()) as { configured?: boolean; logoUrl?: string }) : { configured: true };
      })
      .then((data: { configured?: boolean; logoUrl?: string }) => {
        if (!active) return;
        if (typeof data.logoUrl === 'string' && data.logoUrl.trim()) {
          setServerLogoUrl(data.logoUrl.trim());
        }
      })
      .catch(() => {})
      .finally(() => {});
    return () => {
      active = false;
    };
  }, []);

  const finishFirebaseStaffLogin = async (staffProfile: StaffProfileDoc) => {
    const currentFb = auth.currentUser;
    if (!currentFb) {
      throw new Error('Sessão Firebase Auth expirada. Tente entrar novamente.');
    }

    const idToken = await currentFb.getIdToken();
    setAdminToken(idToken);

    const fallbackFbUser: AdminUser = {
      id: 0,
      email: staffProfile.email,
      professionalEmail: staffProfile.professionalEmail || '',
      secondaryEmail: staffProfile.secondaryEmail || '',
      name: staffProfile.name || currentFb.displayName || staffProfile.email,
      role: staffProfile.role,
      avatar_url: currentFb.photoURL || '',
    };

    try {
      const res = await adminFetch('/api/auth/me');
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticSessionUser(fallbackFbUser);
        setStaticPanelUnlocked(true);
        setPanelUnlockedHint(true);
        writeStaffRoleHint(
          isAdminRole(staffProfile.role)
            ? 'admin'
            : staffProfile.role === 'gestor'
              ? 'gestor'
              : 'consultant'
        );
        if (isAdminRole(staffProfile.role)) {
          void ensureFirestoreAdminDoc(fallbackFbUser).catch(() => {});
        }
        await onSuccess(fallbackFbUser);
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        user?: AdminUser;
        error?: string;
      };

      if (!res.ok || !data.user) {
        setPanelUnlockedHint(true);
        writeStaffRoleHint(
          isAdminRole(staffProfile.role)
            ? 'admin'
            : staffProfile.role === 'gestor'
              ? 'gestor'
              : 'consultant'
        );
        if (isAdminRole(staffProfile.role)) {
          void ensureFirestoreAdminDoc(fallbackFbUser).catch(() => {});
        }
        await onSuccess(fallbackFbUser);
        return;
      }

      const resolvedRole = staffProfile.role || data.user.role || 'consultant';
      const mergedUser: AdminUser = {
        ...data.user,
        role: resolvedRole,
      };
      writeStaffRoleHint(
        isAdminRole(resolvedRole)
          ? 'admin'
          : resolvedRole === 'gestor'
            ? 'gestor'
            : 'consultant'
      );
      if (isAdminRole(resolvedRole)) {
        void ensureFirestoreAdminDoc(mergedUser).catch(() => {});
      }
      await onSuccess(mergedUser);
    } catch {
      setStaticSessionUser(fallbackFbUser);
      setStaticPanelUnlocked(true);
      setPanelUnlockedHint(true);
      writeStaffRoleHint(
        isAdminRole(staffProfile.role)
          ? 'admin'
          : staffProfile.role === 'gestor'
            ? 'gestor'
            : 'consultant'
      );
      if (isAdminRole(staffProfile.role)) {
        void ensureFirestoreAdminDoc(fallbackFbUser).catch(() => {});
      }
      await onSuccess(fallbackFbUser);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoadingGoogle(true);
    setError(null);
    setInfoMessage(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      const staffProfile = await resolveCurrentFirebaseStaffProfile();
      if (!staffProfile) {
        clearAdminToken();
        writeStaffRoleHint(null);
        await signOut(auth).catch(() => {});
        setError(
          'Esta conta Google não está ativa na Equipe Autorizada (/staff_invites). Solicite ao Gestor ou Administrador o cadastro do seu e-mail.'
        );
        return;
      }
      await finishFirebaseStaffLogin(staffProfile);
    } catch (err) {
      clearAdminToken();
      setError(
        formatFirebaseAuthErrorPtBr(err, 'Erro ao autenticar com o Google. Tente novamente.')
      );
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleFirebaseEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoadingEmailAuth(true);

    try {
      if (emailAuthMode === 'reset') {
        await sendStaffPasswordReset(fbEmail);
        setInfoMessage(
          `Link para criar ou redefinir sua senha enviado para ${fbEmail.trim().toLowerCase()}. Verifique sua caixa de entrada e o spam.`
        );
        setEmailAuthMode('login');
        return;
      }

      if (emailAuthMode === 'first_access') {
        if (fbPassword !== fbConfirmPassword) {
          setError('A confirmação da senha não coincide.');
          return;
        }
        const profile = await activateStaffInviteWithPassword(
          fbEmail,
          fbPassword,
          fbDisplayName
        );
        await finishFirebaseStaffLogin(profile);
        return;
      }

      const profile = await signInWithStaffEmailPassword(fbEmail, fbPassword);
      await finishFirebaseStaffLogin(profile);
    } catch (err) {
      clearAdminToken();
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Erro ao autenticar com E-mail e Senha.'
      );
    } finally {
      setLoadingEmailAuth(false);
    }
  };

  const busy = loadingGoogle || loadingEmailAuth;

  return (
    <div className="login-glass-bg relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-10 sm:py-14">
      {/* Malha sutil e halos vermelhos Honda suaves para profundidade do glass */}
      <div aria-hidden="true" className="login-glass-grid pointer-events-none fixed inset-0" />
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -top-36 -left-28 h-[460px] w-[460px] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(200,16,46,0.24) 0%, rgba(200,16,46,0) 70%)',
            filter: 'blur(72px)',
          }}
        />
        <div
          className="absolute -right-28 -bottom-36 h-[500px] w-[500px] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(200,16,46,0.18) 0%, rgba(200,16,46,0) 72%)',
            filter: 'blur(82px)',
          }}
        />
      </div>

      <main className="login-glass-card relative z-10 w-full max-w-[440px] rounded-[28px] p-6 sm:p-9">
        <div className="flex flex-col items-center text-center">
          {resolvedLogoSrc && !logoImgFailed ? (
            <div
              className={`inline-flex items-center justify-center rounded-2xl px-5 py-2.5 shadow-[0_10px_28px_-10px_rgba(0,0,0,0.65)] ${
                logoInfo.isDarkBrandLogo
                  ? 'border border-white/15 bg-black/35'
                  : 'bg-white/95 ring-1 ring-white/50'
              }`}
            >
              <img
                src={resolvedLogoSrc}
                alt="Rodaleve Honda"
                referrerPolicy="no-referrer"
                onError={() => setLogoImgFailed(true)}
                className="mx-auto h-auto max-h-12 w-auto max-w-[210px] select-none object-contain"
              />
            </div>
          ) : (
            <div className="mx-auto flex select-none items-center justify-center gap-2.5">
              <div
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#C8102E] shadow-[0_8px_22px_-6px_rgba(200,16,46,0.7)] ring-1 ring-white/25"
              >
                <span className="font-display text-xl font-black leading-none tracking-tight text-white">
                  R
                </span>
              </div>
              <div className="flex flex-col text-left leading-none">
                <span className="font-display text-2xl font-black tracking-tight text-white">
                  RODALEVE
                </span>
                <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.22em] text-slate-300/85">
                  CONCESSIONÁRIA HONDA
                </span>
              </div>
            </div>
          )}
          <p className="mt-4 max-w-[340px] text-[13px] leading-relaxed text-slate-300/90">
            Acesso restrito — Gestor, BOX, Relatórios e Seguradoras (Consultores, Gestores e Administradores)
          </p>
        </div>

        <div className="mt-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-100 backdrop-blur-md"
            >
              {error}
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-medium text-emerald-100 backdrop-blur-md"
            >
              {infoMessage}
            </div>
          )}

          {/* Bloco Principal Firebase (Google + E-mail/Senha para Consultor, Gestor e Admin) */}
          <div className="space-y-3.5 rounded-2xl border border-white/12 bg-white/[0.045] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">
                Acesso na nuvem (Equipe Autorizada)
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-300/85">
                <ShieldCheck className="h-3.5 w-3.5 text-[#FF6B81]" />
                Consultor · Gestor · Admin
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={busy}
              className="login-glass-primary-btn login-glass-focus flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60"
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white p-0.5 shadow-xs">
                <img
                  src={withBasePath(GOOGLE_G_ICON_SRC)}
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full object-contain"
                />
              </span>
              {loadingGoogle ? 'Autenticando...' : 'Entrar com Google'}
            </button>

            <div className="relative flex items-center py-0.5">
              <div className="grow border-t border-white/12" />
              <span className="mx-3 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                ou entre com e-mail e senha
              </span>
              <div className="grow border-t border-white/12" />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEmailAuthMode('login');
                  setError(null);
                  setInfoMessage(null);
                }}
                className={`login-glass-focus cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                  emailAuthMode === 'login'
                    ? 'border border-[#FF6B81]/50 bg-[#C8102E]/25 text-white shadow-[0_0_14px_-4px_rgba(200,16,46,0.7)]'
                    : 'border border-transparent text-slate-300/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEmailAuthMode('first_access');
                  setError(null);
                  setInfoMessage(null);
                }}
                className={`login-glass-focus cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                  emailAuthMode === 'first_access'
                    ? 'border border-[#FF6B81]/50 bg-[#C8102E]/25 text-white shadow-[0_0_14px_-4px_rgba(200,16,46,0.7)]'
                    : 'border border-transparent text-slate-300/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                1º acesso — Criar minha senha
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEmailAuthMode('reset');
                  setError(null);
                  setInfoMessage(null);
                }}
                className={`login-glass-focus cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                  emailAuthMode === 'reset'
                    ? 'border border-[#FF6B81]/50 bg-[#C8102E]/25 text-white shadow-[0_0_14px_-4px_rgba(200,16,46,0.7)]'
                    : 'border border-transparent text-slate-300/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                Esqueci minha senha
              </button>
            </div>

            <form onSubmit={(e) => void handleFirebaseEmailSubmit(e)} className="login-glass-form space-y-3">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={fbEmail}
                  onChange={(e) => setFbEmail(e.target.value)}
                  autoComplete="email"
                  required
                  disabled={busy}
                  placeholder="E-mail de acesso"
                  className="login-glass-input login-glass-input--with-icon w-full rounded-xl py-2.5 text-xs disabled:opacity-60"
                />
              </div>

              {emailAuthMode === 'first_access' && (
                <input
                  type="text"
                  value={fbDisplayName}
                  onChange={(e) => setFbDisplayName(e.target.value)}
                  disabled={busy}
                  placeholder="Seu nome completo (opcional)"
                  className="login-glass-input w-full rounded-xl px-4 py-2.5 text-xs disabled:opacity-60"
                />
              )}

              {emailAuthMode !== 'reset' && (
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showFbPassword ? 'text' : 'password'}
                    value={fbPassword}
                    onChange={(e) => setFbPassword(e.target.value)}
                    autoComplete={emailAuthMode === 'first_access' ? 'new-password' : 'current-password'}
                    required
                    disabled={busy}
                    placeholder={
                      emailAuthMode === 'first_access'
                        ? 'Crie sua senha (mín. 6 caracteres)'
                        : 'Senha de acesso'
                    }
                    className="login-glass-input login-glass-input--with-icon w-full rounded-xl py-2.5 text-xs disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFbPassword((v) => !v)}
                    aria-label="Mostrar ou ocultar senha"
                    className="login-glass-focus absolute right-3 top-1/2 z-10 -translate-y-1/2 cursor-pointer rounded-md p-1.5 text-slate-400 transition-colors hover:text-white"
                  >
                    {showFbPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              )}

              {emailAuthMode === 'first_access' && (
                <input
                  type={showFbPassword ? 'text' : 'password'}
                  value={fbConfirmPassword}
                  onChange={(e) => setFbConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  disabled={busy}
                  placeholder="Confirmar nova senha"
                  className="login-glass-input w-full rounded-xl px-3.5 py-2.5 text-xs disabled:opacity-60"
                />
              )}

              <button
                type="submit"
                disabled={busy}
                className="login-glass-secondary-btn login-glass-focus flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-60"
              >
                <Mail className="h-3.5 w-3.5 text-[#FF6B81]" />
                {loadingEmailAuth
                  ? 'Processando...'
                  : emailAuthMode === 'first_access'
                    ? 'Criar senha e entrar'
                    : emailAuthMode === 'reset'
                      ? 'Enviar link para criar/redefinir senha'
                      : 'Entrar com E-mail e Senha'}
              </button>
            </form>
          </div>

          <button
            type="button"
            onClick={onBackToSite}
            className="login-glass-focus mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-300/85 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para o site público
          </button>
        </div>
      </main>
    </div>
  );
}
