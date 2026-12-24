import React, { useEffect, useMemo, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import {
  ArrowLeft,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  UserCheck,
  Users,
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
import { setPanelToken, setPanelUnlockedHint } from '../../utils/panelAuth';
import { CONSULTANT_SEED_PROFILES, GESTOR_SEED_PROFILES } from '../../utils/seguradoras';
import {
  claimStaticAdminPassword,
  hasStaticAdminPasswordConfigured,
  isJsonResponse,
  markStaticHostMode,
  setStaticPanelUnlocked,
  setStaticSessionUser,
  verifyStaticAdminPassword,
  verifyStaticStaffLogin,
} from '../../utils/staticFallback';

interface AdminLoginProps {
  logoUrl?: string;
  onSuccess: (user: AdminUser) => void | Promise<void>;
  onBackToSite: () => void;
}

type LoginProfileMode = 'consultant' | 'gestor' | 'admin';

const CUSTOM_USERNAME_OPTION = '__CUSTOM__';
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
  const [loginMode, setLoginMode] = useState<LoginProfileMode>('consultant');
  const [serverLogoUrl, setServerLogoUrl] = useState<string>(() => readCachedBootstrapLogo());
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  // Estado de login Firebase (Google + E-mail/Senha) para Consultor, Gestor e Admin
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmailAuth, setLoadingEmailAuth] = useState(false);
  const [emailAuthMode, setEmailAuthMode] = useState<'login' | 'first_access' | 'reset'>('login');
  const [fbEmail, setFbEmail] = useState('');
  const [fbPassword, setFbPassword] = useState('');
  const [fbConfirmPassword, setFbConfirmPassword] = useState('');
  const [fbDisplayName, setFbDisplayName] = useState('');
  const [showFbPassword, setShowFbPassword] = useState(false);
  const [showLegacyLogin, setShowLegacyLogin] = useState(false);

  // Estado de login local do Administrador
  const [loadingPassword, setLoadingPassword] = useState(false);
  const [checkingPasswordStatus, setCheckingPasswordStatus] = useState(true);
  const [passwordConfigured, setPasswordConfigured] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Estado de login local do Consultor
  const [selectedConsultant, setSelectedConsultant] = useState<string>(
    CONSULTANT_SEED_PROFILES[0]?.username || 'anacaroline'
  );
  const [customUsername, setCustomUsername] = useState('');
  const [consultantPassword, setConsultantPassword] = useState('');
  const [showConsultantPassword, setShowConsultantPassword] = useState(false);
  const [loadingConsultant, setLoadingConsultant] = useState(false);

  // Estado de login local do Gestor
  const [selectedGestor, setSelectedGestor] = useState<string>(
    GESTOR_SEED_PROFILES[0]?.username || 'rafaelsertao'
  );
  const [customGestorUsername, setCustomGestorUsername] = useState('');
  const [gestorPassword, setGestorPassword] = useState('');
  const [showGestorPassword, setShowGestorPassword] = useState(false);
  const [loadingGestor, setLoadingGestor] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const resolvedLogoSrc = useMemo(
    () => resolveSafeLogoSrc(logoUrl || serverLogoUrl),
    [logoUrl, serverLogoUrl]
  );

  useEffect(() => {
    setLogoImgFailed(false);
  }, [resolvedLogoSrc]);

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/password-status', { cache: 'no-store' })
      .then(async (res) => {
        if (!isJsonResponse(res)) {
          markStaticHostMode();
          return { configured: hasStaticAdminPasswordConfigured() };
        }
        return res.ok ? ((await res.json()) as { configured?: boolean; logoUrl?: string }) : { configured: true };
      })
      .then((data: { configured?: boolean; logoUrl?: string }) => {
        if (!active) return;
        setPasswordConfigured(data.configured !== false);
        if (typeof data.logoUrl === 'string' && data.logoUrl.trim()) {
          setServerLogoUrl(data.logoUrl.trim());
        }
      })
      .catch(() => {
        if (active) setPasswordConfigured(hasStaticAdminPasswordConfigured());
      })
      .finally(() => {
        if (active) setCheckingPasswordStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleModeSwitch = (next: LoginProfileMode) => {
    setError(null);
    setLoginMode(next);
  };

  const handleConsultantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const username =
      selectedConsultant === CUSTOM_USERNAME_OPTION
        ? customUsername.trim().toLowerCase()
        : selectedConsultant;

    if (!username) {
      setError('Selecione ou digite o nome de usuário do consultor.');
      return;
    }
    if (!consultantPassword.trim()) {
      setError('Digite a senha do consultor.');
      return;
    }

    setLoadingConsultant(true);
    try {
      const res = await fetch('/api/auth/consultant-login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          username,
          password: consultantPassword,
        }),
      });

      if (!isJsonResponse(res)) {
        markStaticHostMode();
        const staticRes = await verifyStaticStaffLogin('consultant', username, consultantPassword);
        if (!staticRes.ok || !staticRes.user) {
          setError(staticRes.error || 'Usuário ou senha de consultor inválidos.');
          return;
        }
        setPanelUnlockedHint(true);
        writeStaffRoleHint('consultant');
        await onSuccess(staticRes.user);
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        panelToken?: string;
        user?: AdminUser;
        error?: string;
      };

      if (!res.ok || !data.user) {
        setError(data.error || 'Usuário ou senha de consultor inválidos.');
        return;
      }

      if (data.token) {
        setAdminToken(data.token);
      }
      if (data.panelToken) {
        setPanelToken(data.panelToken);
        setPanelUnlockedHint(true);
      }
      writeStaffRoleHint('consultant');
      await onSuccess(data.user);
    } catch {
      const staticRes = await verifyStaticStaffLogin('consultant', username, consultantPassword);
      if (staticRes.ok && staticRes.user) {
        setPanelUnlockedHint(true);
        writeStaffRoleHint('consultant');
        await onSuccess(staticRes.user);
        return;
      }
      setError(staticRes.error || 'Erro de conexão ao autenticar consultor. Tente novamente.');
    } finally {
      setLoadingConsultant(false);
    }
  };

  const handleGestorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const username =
      selectedGestor === CUSTOM_USERNAME_OPTION
        ? customGestorUsername.trim().toLowerCase()
        : selectedGestor;

    if (!username) {
      setError('Selecione ou digite o nome de usuário do gestor.');
      return;
    }
    if (!gestorPassword.trim()) {
      setError('Digite a senha do gestor.');
      return;
    }

    setLoadingGestor(true);
    try {
      const res = await fetch('/api/auth/gestor-login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          username,
          password: gestorPassword,
        }),
      });

      if (!isJsonResponse(res)) {
        markStaticHostMode();
        const staticRes = await verifyStaticStaffLogin('gestor', username, gestorPassword);
        if (!staticRes.ok || !staticRes.user) {
          setError(staticRes.error || 'Usuário ou senha de gestor inválidos.');
          return;
        }
        setPanelUnlockedHint(true);
        writeStaffRoleHint('gestor');
        await onSuccess(staticRes.user);
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        panelToken?: string;
        user?: AdminUser;
        error?: string;
      };

      if (!res.ok || !data.user) {
        setError(data.error || 'Usuário ou senha de gestor inválidos.');
        return;
      }

      if (data.token) {
        setAdminToken(data.token);
      }
      if (data.panelToken) {
        setPanelToken(data.panelToken);
        setPanelUnlockedHint(true);
      }
      writeStaffRoleHint('gestor');
      await onSuccess(data.user);
    } catch {
      const staticRes = await verifyStaticStaffLogin('gestor', username, gestorPassword);
      if (staticRes.ok && staticRes.user) {
        setPanelUnlockedHint(true);
        writeStaffRoleHint('gestor');
        await onSuccess(staticRes.user);
        return;
      }
      setError(staticRes.error || 'Erro de conexão ao autenticar gestor. Tente novamente.');
    } finally {
      setLoadingGestor(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = password.trim();
    if (!passwordConfigured) {
      if (trimmed.length < 6) {
        setError('Defina uma senha única com pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('A confirmação da senha não coincide.');
        return;
      }
    } else if (!trimmed) {
      setError('Digite a senha de acesso.');
      return;
    }

    setLoadingPassword(true);
    try {
      const endpoint = passwordConfigured ? '/api/auth/password-login' : '/api/auth/password-claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ password }),
      });

      if (!isJsonResponse(res)) {
        markStaticHostMode();
        const staticRes = passwordConfigured
          ? await verifyStaticAdminPassword(password)
          : await claimStaticAdminPassword(password);
        if (!staticRes.ok || !staticRes.user) {
          if ('needsSetup' in staticRes && staticRes.needsSetup) {
            setPasswordConfigured(false);
          }
          setError(staticRes.error || 'Não foi possível autenticar com a senha informada.');
          return;
        }
        setPanelUnlockedHint(true);
        writeStaffRoleHint('admin');
        await onSuccess(staticRes.user);
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        panelToken?: string;
        user?: AdminUser;
        code?: string;
        error?: string;
      };

      if (!res.ok || !data.user) {
        if (data.code === 'PASSWORD_UNSET') {
          setPasswordConfigured(false);
        }
        setError(data.error || 'Não foi possível autenticar com a senha informada.');
        return;
      }

      if (data.token) {
        setAdminToken(data.token);
      }
      if (data.panelToken) {
        setPanelToken(data.panelToken);
        setPanelUnlockedHint(true);
      }
      writeStaffRoleHint('admin');
      await onSuccess(data.user);
    } catch {
      const staticRes = passwordConfigured
        ? await verifyStaticAdminPassword(password)
        : await claimStaticAdminPassword(password);
      if (staticRes.ok && staticRes.user) {
        setPanelUnlockedHint(true);
        writeStaffRoleHint('admin');
        await onSuccess(staticRes.user);
        return;
      }
      setError(staticRes.error || 'Erro de conexão ao validar senha. Tente novamente.');
    } finally {
      setLoadingPassword(false);
    }
  };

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

  const busy =
    loadingGoogle || loadingEmailAuth || loadingPassword || loadingConsultant || loadingGestor;

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-surface px-4 py-12">
      {/* Halos suaves para profundidade Glass Board */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -top-28 -left-24 h-[420px] w-[420px] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(218,37,29,0.07) 0%, rgba(218,37,29,0) 70%)',
            filter: 'blur(64px)',
          }}
        />
        <div
          className="absolute -bottom-28 -right-24 h-[460px] w-[460px] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(148,163,184,0.14) 0%, rgba(148,163,184,0) 72%)',
            filter: 'blur(72px)',
          }}
        />
      </div>

      <div className="glass-card relative z-10 w-full max-w-md rounded-2xl border p-8 shadow-sm">
        <div className="flex flex-col items-center text-center">
          {resolvedLogoSrc && !logoImgFailed ? (
            <img
              src={resolvedLogoSrc}
              alt="Rodaleve Honda"
              referrerPolicy="no-referrer"
              onError={() => setLogoImgFailed(true)}
              className="mx-auto h-auto max-h-14 w-auto max-w-[220px] select-none object-contain"
            />
          ) : (
            <div className="mx-auto flex items-center justify-center gap-2.5 select-none">
              <div
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand"
              >
                <span className="font-display text-xl font-black leading-none tracking-tight text-on-brand">
                  R
                </span>
              </div>
              <div className="flex flex-col text-left leading-none">
                <span className="font-display text-2xl font-black tracking-tight text-brand-text">
                  RODALEVE
                </span>
                <span className="mt-1 text-[9px] font-bold uppercase tracking-widest text-ink-muted">
                  CONCESSIONÁRIA HONDA
                </span>
              </div>
            </div>
          )}
          <p className="mt-3 text-sm text-ink-muted">
            Acesso restrito — Gestor, BOX, Relatórios e Seguradoras (Consultores, Gestores e Administradores)
          </p>
        </div>

        <div className="mt-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-2.5 text-xs font-medium text-brand-text">
              {error}
            </div>
          )}

          {infoMessage && (
            <div className="rounded-xl border border-emerald-300/70 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
              {infoMessage}
            </div>
          )}

          {/* Bloco Principal Firebase (Google + E-mail e Senha para Consultor, Gestor e Admin) */}
          <div className="space-y-3 rounded-xl border border-border bg-surface-neutral/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink">
                Acesso na nuvem (Equipe Autorizada)
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-ink-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-brand-text" />
                Consultor · Gestor · Admin
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={busy}
              className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand shadow-xs transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              {loadingGoogle ? 'Autenticando...' : 'Entrar com Google'}
            </button>

            <div className="relative flex items-center py-0.5">
              <div className="grow border-t border-border" />
              <span className="mx-3 shrink-0 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                ou entre com e-mail e senha
              </span>
              <div className="grow border-t border-border" />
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
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  emailAuthMode === 'login'
                    ? 'bg-card text-brand-text shadow-xs border border-brand/30'
                    : 'text-ink-muted hover:text-ink'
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
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  emailAuthMode === 'first_access'
                    ? 'bg-card text-brand-text shadow-xs border border-brand/30'
                    : 'text-ink-muted hover:text-ink'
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
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  emailAuthMode === 'reset'
                    ? 'bg-card text-brand-text shadow-xs border border-brand/30'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Esqueci minha senha
              </button>
            </div>

            <form onSubmit={(e) => void handleFirebaseEmailSubmit(e)} className="space-y-2.5">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="email"
                  value={fbEmail}
                  onChange={(e) => setFbEmail(e.target.value)}
                  autoComplete="email"
                  required
                  disabled={busy}
                  placeholder="seu.email@empresa.com.br"
                  className="w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                />
              </div>

              {emailAuthMode === 'first_access' && (
                <input
                  type="text"
                  value={fbDisplayName}
                  onChange={(e) => setFbDisplayName(e.target.value)}
                  disabled={busy}
                  placeholder="Seu nome completo (opcional)"
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                />
              )}

              {emailAuthMode !== 'reset' && (
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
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
                        : 'Digite sua senha'
                    }
                    className="w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-9 text-xs text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFbPassword((v) => !v)}
                    aria-label="Mostrar ou ocultar senha"
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                  >
                    {showFbPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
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
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                />
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:border-brand/50 hover:text-brand-text disabled:opacity-60"
              >
                <Mail className="h-3.5 w-3.5 text-brand-text" />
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
            onClick={() => setShowLegacyLogin((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-border/80 bg-surface px-3.5 py-2 text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
          >
            <span>Acesso alternativo (usuário ou senha local do painel)</span>
            {showLegacyLogin ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showLegacyLogin && (
            <>
              {/* Seletor de Perfil (3 Abas: Consultor | Gestor | Administrador) */}
              <div
                role="tablist"
                aria-label="Perfil de acesso"
                className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface-neutral p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMode === 'consultant'}
                  disabled={busy}
                  onClick={() => handleModeSwitch('consultant')}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold transition-all ${
                    loginMode === 'consultant'
                      ? 'bg-card text-brand-text shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>Consultor</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMode === 'gestor'}
                  disabled={busy}
                  onClick={() => handleModeSwitch('gestor')}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold transition-all ${
                    loginMode === 'gestor'
                      ? 'bg-card text-brand-text shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Briefcase className="h-3.5 w-3.5 shrink-0" />
                  <span>Gestor</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMode === 'admin'}
                  disabled={busy}
                  onClick={() => handleModeSwitch('admin')}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold transition-all ${
                    loginMode === 'admin'
                      ? 'bg-card text-brand-text shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Administrador</span>
                </button>
              </div>

          {loginMode === 'consultant' ? (
            <form onSubmit={(e) => void handleConsultantSubmit(e)} className="space-y-3.5">
              <div className="rounded-xl border border-border bg-surface-neutral p-3.5 text-xs leading-relaxed text-ink-muted">
                <div className="flex items-start gap-2.5">
                  <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                  <div>
                    <p className="font-bold text-ink">Painel de Seguradoras &amp; Atendimento</p>
                    <p className="mt-0.5">
                      Acesse com seu usuário individual para abrir OS de seguradoras, acompanhar suas vistorias e consultar BOX e Relatório.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Consultor responsável
                </label>
                <select
                  value={selectedConsultant}
                  disabled={busy}
                  onChange={(e) => setSelectedConsultant(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm font-medium text-ink focus:border-brand focus:outline-none disabled:opacity-60"
                >
                  {CONSULTANT_SEED_PROFILES.map((profile) => (
                    <option key={profile.username} value={profile.username}>
                      {profile.display_name} ({profile.username})
                    </option>
                  ))}
                  <option value={CUSTOM_USERNAME_OPTION}>Outro usuário cadastrado...</option>
                </select>
              </div>

              {selectedConsultant === CUSTOM_USERNAME_OPTION && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    Usuário
                  </label>
                  <input
                    type="text"
                    value={customUsername}
                    onChange={(e) => setCustomUsername(e.target.value)}
                    autoComplete="username"
                    disabled={busy}
                    placeholder="Ex.: nomeusuario"
                    className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Senha</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    type={showConsultantPassword ? 'text' : 'password'}
                    value={consultantPassword}
                    onChange={(e) => setConsultantPassword(e.target.value)}
                    autoComplete="current-password"
                    disabled={busy}
                    placeholder="Digite sua senha de consultor"
                    className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-10 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConsultantPassword((v) => !v)}
                    aria-label="Mostrar ou ocultar senha"
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                  >
                    {showConsultantPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60"
              >
                <UserCheck className="h-4 w-4" />
                {loadingConsultant ? 'Entrando...' : 'Entrar como Consultor'}
              </button>
            </form>
          ) : loginMode === 'gestor' ? (
            <form onSubmit={(e) => void handleGestorSubmit(e)} className="space-y-3.5">
              <div className="rounded-xl border border-border bg-surface-neutral p-3.5 text-xs leading-relaxed text-ink-muted">
                <div className="flex items-start gap-2.5">
                  <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                  <div>
                    <p className="font-bold text-ink">Painel Gerencial da Oficina</p>
                    <p className="mt-0.5">
                      Acompanhe o BOX, Relatórios e o status de todos os consultores em Seguradoras &amp; Associações.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Gestor responsável
                </label>
                <select
                  value={selectedGestor}
                  disabled={busy}
                  onChange={(e) => setSelectedGestor(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm font-medium text-ink focus:border-brand focus:outline-none disabled:opacity-60"
                >
                  {GESTOR_SEED_PROFILES.map((profile) => (
                    <option key={profile.username} value={profile.username}>
                      {profile.display_name} ({profile.username})
                    </option>
                  ))}
                  <option value={CUSTOM_USERNAME_OPTION}>Outro usuário gestor...</option>
                </select>
              </div>

              {selectedGestor === CUSTOM_USERNAME_OPTION && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    Usuário
                  </label>
                  <input
                    type="text"
                    value={customGestorUsername}
                    onChange={(e) => setCustomGestorUsername(e.target.value)}
                    autoComplete="username"
                    disabled={busy}
                    placeholder="Ex.: rafaelsertao"
                    className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Senha</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    type={showGestorPassword ? 'text' : 'password'}
                    value={gestorPassword}
                    onChange={(e) => setGestorPassword(e.target.value)}
                    autoComplete="current-password"
                    disabled={busy}
                    placeholder="Digite sua senha de gestor"
                    className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-10 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGestorPassword((v) => !v)}
                    aria-label="Mostrar ou ocultar senha"
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                  >
                    {showGestorPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60"
              >
                <Briefcase className="h-4 w-4" />
                {loadingGestor ? 'Entrando...' : 'Entrar como Gestor'}
              </button>
            </form>
          ) : (
            <>
              {/* Opção 1: Entrar com a Senha Única (mesma senha do BOX e Relatório) */}
              <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-3">
                <div className="rounded-xl border border-border bg-surface-neutral p-3.5 text-xs leading-relaxed text-ink-muted">
                  <div className="flex items-start gap-2.5">
                    <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                    <div>
                      <p className="font-bold text-ink">
                        {passwordConfigured
                          ? 'Entrar com Senha Única'
                          : 'Definir Senha Única (1º acesso)'}
                      </p>
                      <p className="mt-0.5">
                        {passwordConfigured
                          ? 'Utilize a mesma senha compartilhada dos painéis BOX e Relatório.'
                          : 'Defina a senha que será usada igualmente no Gestor, no BOX (/box) e no Relatório (/relatorio).'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={passwordConfigured ? 'current-password' : 'new-password'}
                    disabled={busy || checkingPasswordStatus}
                    placeholder={
                      passwordConfigured
                        ? 'Digite a senha única'
                        : 'Nova senha única (mín. 6 caracteres)'
                    }
                    className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-10 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Mostrar ou ocultar senha"
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {!passwordConfigured && (
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    disabled={busy}
                    placeholder="Confirmar nova senha única"
                    className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                )}

                <button
                  type="submit"
                  disabled={busy || checkingPasswordStatus}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" />
                  {loadingPassword
                    ? 'Entrando...'
                    : passwordConfigured
                      ? 'Entrar com Senha'
                      : 'Definir Senha e Entrar'}
                </button>
              </form>

              <div className="relative flex items-center py-0.5">
                <div className="grow border-t border-border" />
                <span className="mx-3 shrink-0 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  ou
                </span>
                <div className="grow border-t border-border" />
              </div>

              {/* Opção 2: Entrar com Google */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={busy}
                  className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:border-brand/50 hover:bg-surface-neutral disabled:opacity-60"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  {loadingGoogle ? 'Autenticando...' : 'Entrar com Google'}
                </button>
                <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-ink-muted">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-brand-text" />
                  Apenas contas Google autorizadas ou a senha única definida no Gestor.
                </p>
              </div>
            </>
          )}
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onBackToSite}
          className="mt-5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para o site público
        </button>
      </div>
    </div>
  );
}
