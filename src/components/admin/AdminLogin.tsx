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
import {
  auth,
  browserPopupRedirectResolver,
  ensureAuthLocalPersistence,
  googleAuthProvider,
} from '../../lib/firebase';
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
import {
  resolveBrandLogoSrc,
  useIsDarkTheme,
} from '../../utils/brandLogo'; import { loadVisitorAppearancePreferences, resolveVisitorTheme, saveVisitorAppearancePreferences, type VisitorThemeMode } from '../../utils/appearancePreferences';

interface AdminLoginProps {
  logoUrl?: string;
  onSuccess: (user: AdminUser) => void | Promise<void>;
  onBackToSite: () => void;
}

const GOOGLE_G_ICON_SRC = '/image-93c0c412.png';

function resolveSafeLogoSrc(_rawUrl?: string, darkTheme = false): { src: string; isDarkBrandLogo: boolean } {
  return {
    src: resolveBrandLogoSrc(darkTheme),
    isDarkBrandLogo: darkTheme,
  };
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
  const darkTheme = useIsDarkTheme(); const [visitorTheme, setVisitorTheme] = useState<VisitorThemeMode>(() => loadVisitorAppearancePreferences().theme); const applyLoginTheme = (theme: VisitorThemeMode) => { setVisitorTheme(theme); saveVisitorAppearancePreferences({ theme }); document.documentElement.classList.toggle('dark', resolveVisitorTheme(theme) === 'dark'); };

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
      unidade: staffProfile.unidade,
      unidades: staffProfile.unidades,
      microworkAliases: staffProfile.microworkAliases,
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
              : staffProfile.role === 'mecanico'
                ? 'mecanico'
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
        setStaticSessionUser(fallbackFbUser);
        setStaticPanelUnlocked(true);
        setPanelUnlockedHint(true);
        writeStaffRoleHint(
          isAdminRole(staffProfile.role)
            ? 'admin'
            : staffProfile.role === 'gestor'
              ? 'gestor'
              : staffProfile.role === 'mecanico'
                ? 'mecanico'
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
        email: staffProfile.email || data.user.email,
        professionalEmail: staffProfile.professionalEmail || data.user.professionalEmail || '',
        secondaryEmail: staffProfile.secondaryEmail || data.user.secondaryEmail || '',
        username: staffProfile.username || data.user.username || '',
        name: staffProfile.name || currentFb.displayName || data.user.name || staffProfile.email,
        role: resolvedRole,
        unidade: staffProfile.unidade ?? data.user.unidade,
        unidades: staffProfile.unidades ?? data.user.unidades,
        microworkAliases: staffProfile.microworkAliases ?? data.user.microworkAliases,
        avatar_url: currentFb.photoURL || data.user.avatar_url || '',
      };
      setStaticSessionUser(mergedUser);
      setStaticPanelUnlocked(true);
      setPanelUnlockedHint(true);
      writeStaffRoleHint(
        isAdminRole(resolvedRole)
          ? 'admin'
          : resolvedRole === 'gestor'
            ? 'gestor'
            : resolvedRole === 'mecanico'
              ? 'mecanico'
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
            : staffProfile.role === 'mecanico'
              ? 'mecanico'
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
      if (!auth || !googleAuthProvider) {
        throw new Error('auth/argument-error');
      }
      await ensureAuthLocalPersistence();
      await signInWithPopup(auth, googleAuthProvider, browserPopupRedirectResolver);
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
        formatFirebaseAuthErrorPtBr(err, 'Erro ao autenticar com E-mail e Senha.')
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
              className="flex justify-center"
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
            Acesso restrito — Gestor, BOX, Relatórios e Seguradoras (Consultores, Mecânicos/Técnicos, Gestores e Administradores)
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
                Consultor · Mecânico/Técnico · Gestor · Admin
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
                ou entre com usuário, e-mail e senha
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
              <div className="space-y-1">
                <label htmlFor="admin-login-identifier" className="block text-[11px] font-semibold text-slate-200/90">
                  {emailAuthMode === 'reset'
                    ? 'E-mail cadastrado'
                    : 'Usuário, e-mail profissional ou e-mail pessoal'}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-4 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="admin-login-identifier"
                    type={emailAuthMode === 'reset' ? 'email' : 'text'}
                    value={fbEmail}
                    onChange={(e) => setFbEmail(e.target.value)}
                    autoComplete={emailAuthMode === 'reset' ? 'email' : 'username'}
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    disabled={busy}
                    placeholder={
                      emailAuthMode === 'reset'
                        ? 'Seu e-mail profissional ou pessoal'
                        : 'Usuário, e-mail profissional ou pessoal'
                    }
                    className="login-glass-input login-glass-input--with-icon w-full rounded-xl py-2.5 text-xs disabled:opacity-60"
                  />
                </div>
                <p className="text-[10px] leading-snug text-slate-300/75">
                  {emailAuthMode === 'reset'
                    ? 'Informe o e-mail profissional ou pessoal cadastrado para receber o link.'
                    : 'Aceita seu nome de usuário cadastrado, e-mail profissional ou e-mail pessoal.'}
                </p>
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
                      : 'Entrar com Usuário/E-mail e Senha'}
              </button>
            <div className="mt-5 flex items-center justify-center gap-2" aria-label="Personalizar aparência"><span className="text-xs font-semibold">Tema:</span>{(['light', 'dark', 'system'] as VisitorThemeMode[]).map((theme) => (<button key={theme} type="button" aria-pressed={visitorTheme === theme} onClick={() => applyLoginTheme(theme)} className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${visitorTheme === theme ? 'border-red-600 bg-red-600 text-white' : 'border-slate-400/50 bg-transparent'}`}>{theme === 'light' ? 'Claro' : theme === 'dark' ? 'Escuro' : 'Sistema'}</button>))}</div></form>
          </div>

          <button
            type="button"
            onClick={onBackToSite}
            className="login-glass-focus mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-300/85 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para o Site
          </button>
        </div>
      </main>
    </div>
  );
}
