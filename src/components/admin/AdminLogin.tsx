import React, { useEffect, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { auth, googleAuthProvider } from '../../lib/firebase';
import { ensureFirestoreAdminDoc } from '../../lib/firestoreSync';
import { AdminUser } from '../../types';
import {
  adminFetch,
  clearAdminToken,
  setAdminToken,
  writeStaffRoleHint,
} from '../../utils/adminAuth';
import { setPanelToken, setPanelUnlockedHint } from '../../utils/panelAuth';
import { CONSULTANT_SEED_PROFILES } from '../../utils/seguradoras';

interface AdminLoginProps {
  onSuccess: (user: AdminUser) => void | Promise<void>;
  onBackToSite: () => void;
}

type LoginProfileMode = 'consultant' | 'admin';

const CUSTOM_USERNAME_OPTION = '__CUSTOM__';

export function AdminLogin({ onSuccess, onBackToSite }: AdminLoginProps) {
  const [loginMode, setLoginMode] = useState<LoginProfileMode>('consultant');

  // Estado de login do Administrador
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingPassword, setLoadingPassword] = useState(false);
  const [checkingPasswordStatus, setCheckingPasswordStatus] = useState(true);
  const [passwordConfigured, setPasswordConfigured] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Estado de login do Consultor
  const [selectedConsultant, setSelectedConsultant] = useState<string>(
    CONSULTANT_SEED_PROFILES[0]?.username || 'anacaroline'
  );
  const [customUsername, setCustomUsername] = useState('');
  const [consultantPassword, setConsultantPassword] = useState('');
  const [showConsultantPassword, setShowConsultantPassword] = useState(false);
  const [loadingConsultant, setLoadingConsultant] = useState(false);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/password-status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { configured: true }))
      .then((data: { configured?: boolean }) => {
        if (!active) return;
        setPasswordConfigured(data.configured !== false);
      })
      .catch(() => {
        if (active) setPasswordConfigured(true);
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
      setError('Erro de conexão ao autenticar consultor. Tente novamente.');
    } finally {
      setLoadingConsultant(false);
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
      setError('Erro de conexão ao validar senha. Tente novamente.');
    } finally {
      setLoadingPassword(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoadingGoogle(true);
    setError(null);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      setAdminToken(idToken);

      const res = await adminFetch('/api/auth/me');
      const data = (await res.json().catch(() => ({}))) as {
        user?: AdminUser;
        error?: string;
      };

      if (!res.ok || !data.user) {
        clearAdminToken();
        try {
          window.localStorage?.removeItem('rodaleve_admin_hint');
        } catch {
          // Ignore storage errors
        }
        await signOut(auth).catch(() => {});
        setError(
          data.error ||
            'Esta conta Google não possui permissão de acesso ao painel administrativo.'
        );
        return;
      }

      writeStaffRoleHint('admin');
      void ensureFirestoreAdminDoc(data.user).catch(() => {});
      await onSuccess(data.user);
    } catch (err) {
      clearAdminToken();
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Login cancelado. Selecione sua conta Google autorizada para continuar.');
      } else if (code === 'auth/popup-blocked') {
        setError(
          'O navegador bloqueou a janela de login do Google. Permita pop-ups para este site e tente novamente.'
        );
      } else {
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Erro ao autenticar com o Google. Tente novamente.'
        );
      }
    } finally {
      setLoadingGoogle(false);
    }
  };

  const busy = loadingGoogle || loadingPassword || loadingConsultant;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface px-4 py-12">
      <div className="glass-card w-full max-w-md rounded-2xl border p-8 shadow-sm">
        <div className="text-center">
          <p className="font-display text-2xl font-extrabold uppercase tracking-tight">
            <span className="text-ink">RODALEVE </span>
            <span className="text-brand-text">GESTOR</span>
          </p>
          <p className="mt-1.5 text-sm text-ink-muted">
            Acesso restrito para Consultores de Seguradoras e Administradores
          </p>
        </div>

        {/* Seletor de Perfil */}
        <div
          role="tablist"
          aria-label="Perfil de acesso"
          className="mt-6 grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-surface-neutral p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={loginMode === 'consultant'}
            disabled={busy}
            onClick={() => handleModeSwitch('consultant')}
            className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
              loginMode === 'consultant'
                ? 'bg-card text-brand-text shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Consultor
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={loginMode === 'admin'}
            disabled={busy}
            onClick={() => handleModeSwitch('admin')}
            className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
              loginMode === 'admin'
                ? 'bg-card text-brand-text shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Administrador
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {error && (
            <div className="rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-2.5 text-xs font-medium text-brand-text">
              {error}
            </div>
          )}

          {loginMode === 'consultant' ? (
            <form onSubmit={(e) => void handleConsultantSubmit(e)} className="space-y-3.5">
              <div className="rounded-xl border border-border bg-surface-neutral p-3.5 text-xs leading-relaxed text-ink-muted">
                <div className="flex items-start gap-2.5">
                  <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                  <div>
                    <p className="font-bold text-ink">Painel de Seguradoras &amp; Atendimento</p>
                    <p className="mt-0.5">
                      Acesse com seu usuário individual para abrir OS de seguradoras, acompanhar vistorias e consultar preços de peças.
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
