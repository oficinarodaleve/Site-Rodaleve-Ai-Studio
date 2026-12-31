import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  UserCheck,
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
  hasFirebaseStaffSession,
  isAdminRole,
  resolveCurrentFirebaseStaffProfile,
  sendStaffPasswordReset,
  signInWithStaffEmailPassword,
  type StaffProfileDoc,
} from '../../lib/staffProfiles';
import type { AdminUser } from '../../types';
import { adminFetch, clearAdminToken, setAdminToken, writeStaffRoleHint } from '../../utils/adminAuth';
import { setPanelUnlockedHint } from '../../utils/panelAuth';
import {
  isJsonResponse,
  markStaticHostMode,
  setStaticPanelUnlocked,
  setStaticSessionUser,
} from '../../utils/staticFallback';

type EmailAuthMode = 'login' | 'first_access' | 'reset';

interface StaffFirebaseAuthCardProps {
  variant?: 'slate' | 'glass';
  currentUser?: AdminUser | null;
  onAuthResolved?: (user: AdminUser) => void;
  onFirebaseStateChange?: (connected: boolean) => void;
}

function formatRoleLabel(role?: string | null): string {
  const norm = String(role || '').trim().toLowerCase();
  if (norm === 'superadmin' || norm === 'admin') return 'Administrador';
  if (norm === 'gestor') return 'Gestor';
  if (norm === 'mecanico') return 'Mecânico/Técnico';
  return 'Consultor';
}

function getProviderLabel(fbUser: FirebaseUser | null): string {
  if (!fbUser) return 'Sessão local';
  const ids = Array.isArray(fbUser.providerData) ? fbUser.providerData.map((p) => p?.providerId) : [];
  const hasGoogle = ids.includes('google.com');
  const hasPassword = ids.includes('password');
  if (hasGoogle && hasPassword) return 'Google + E-mail/Senha';
  if (hasGoogle) return 'Google';
  if (hasPassword) return 'E-mail e Senha';
  return fbUser.emailVerified ? 'Google' : 'Firebase Auth';
}

export function StaffFirebaseAuthCard({
  variant = 'slate',
  currentUser,
  onAuthResolved,
  onFirebaseStateChange,
}: StaffFirebaseAuthCardProps) {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [resolvedProfile, setResolvedProfile] = useState<StaffProfileDoc | null>(null);
  const [emailFormOpen, setEmailFormOpen] = useState(false);
  const [emailMode, setEmailMode] = useState<EmailAuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyEmail, setBusyEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const firebaseConnected = hasFirebaseStaffSession(fbUser);

  const lastAutoResolvedUidRef = React.useRef<string>('');

  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setFbUser(nextUser);
      const connected = hasFirebaseStaffSession(nextUser);
      onFirebaseStateChange?.(connected);
      if (connected && nextUser) {
        void resolveCurrentFirebaseStaffProfile()
          .then((profile) => {
            setResolvedProfile(profile);
            if (profile && lastAutoResolvedUidRef.current !== nextUser.uid) {
              lastAutoResolvedUidRef.current = nextUser.uid;
              onAuthResolved?.({
                id: currentUser?.id || 0,
                email: profile.email || currentUser?.email || '',
                professionalEmail: profile.professionalEmail || currentUser?.professionalEmail || '',
                secondaryEmail: profile.secondaryEmail || currentUser?.secondaryEmail || '',
                username: profile.username || currentUser?.username || '',
                name: profile.name || nextUser.displayName || currentUser?.name || profile.email,
                role: profile.role,
                unidade: profile.unidade,
                unidades: profile.unidades,
                microworkAliases: profile.microworkAliases,
                avatar_url: nextUser.photoURL || currentUser?.avatar_url || '',
              });
            }
          })
          .catch(() => {
            setResolvedProfile(null);
          });
      } else {
        lastAutoResolvedUidRef.current = '';
        setResolvedProfile(null);
      }
    });
    return () => unsub();
  }, [currentUser, onAuthResolved, onFirebaseStateChange]);

  const applyResolvedUser = async (
    staffProfile: StaffProfileDoc,
    firebaseAccount: FirebaseUser
  ): Promise<void> => {
    const idToken = await firebaseAccount.getIdToken().catch(() => '');
    if (idToken) {
      setAdminToken(idToken);
    }

    let nextUser: AdminUser = {
      id: currentUser?.id || 0,
      email: staffProfile.email,
      professionalEmail: staffProfile.professionalEmail || '',
      secondaryEmail: staffProfile.secondaryEmail || '',
      name: staffProfile.name || firebaseAccount.displayName || staffProfile.email,
      role: staffProfile.role,
      unidade: staffProfile.unidade,
      unidades: staffProfile.unidades,
      microworkAliases: staffProfile.microworkAliases,
      avatar_url: firebaseAccount.photoURL || currentUser?.avatar_url || '',
    };

    try {
      const res = await adminFetch('/api/auth/me');
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticSessionUser(nextUser);
        setStaticPanelUnlocked(true);
      } else if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { user?: AdminUser };
        if (data.user) {
          nextUser = {
            ...data.user,
            email: staffProfile.email || data.user.email,
            professionalEmail: staffProfile.professionalEmail || data.user.professionalEmail || '',
            secondaryEmail: staffProfile.secondaryEmail || data.user.secondaryEmail || '',
            username: staffProfile.username || data.user.username || '',
            name: staffProfile.name || firebaseAccount.displayName || data.user.name || staffProfile.email,
            role: staffProfile.role || data.user.role,
            unidade: staffProfile.unidade ?? data.user.unidade,
            unidades: staffProfile.unidades ?? data.user.unidades,
            microworkAliases: staffProfile.microworkAliases ?? data.user.microworkAliases,
            avatar_url: firebaseAccount.photoURL || data.user.avatar_url || '',
          };
        }
      }
    } catch {
      setStaticSessionUser(nextUser);
      setStaticPanelUnlocked(true);
    }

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
      void ensureFirestoreAdminDoc(nextUser).catch(() => {});
    }
    setResolvedProfile(staffProfile);
    onFirebaseStateChange?.(true);
    onAuthResolved?.(nextUser);
  };

  const handleGoogleSignIn = async () => {
    setBusyGoogle(true);
    setError(null);
    setNotice(null);
    try {
      if (!auth || !googleAuthProvider) {
        throw new Error('auth/argument-error');
      }
      await ensureAuthLocalPersistence();
      const cred = await signInWithPopup(auth, googleAuthProvider, browserPopupRedirectResolver);
      const profile = await resolveCurrentFirebaseStaffProfile();
      if (!profile) {
        clearAdminToken();
        writeStaffRoleHint(null);
        await signOut(auth).catch(() => {});
        setError(
          'Esta conta Google não está ativa na Equipe Autorizada (/staff_invites). Solicite ao Gestor ou Administrador o cadastro do seu e-mail.'
        );
        return;
      }
      await applyResolvedUser(profile, cred.user);
      setNotice(`Conectado via Google como ${profile.name} (${formatRoleLabel(profile.role)}).`);
      setEmailFormOpen(false);
    } catch (err) {
      setError(formatFirebaseAuthErrorPtBr(err, 'Erro ao entrar com Google.'));
    } finally {
      setBusyGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusyEmail(true);
    try {
      if (emailMode === 'reset') {
        await sendStaffPasswordReset(email);
        setNotice(
          `Link de criação/redefinição de senha enviado para ${email.trim().toLowerCase()}. Verifique a caixa de entrada e o spam.`
        );
        setEmailMode('login');
        return;
      }

      if (emailMode === 'first_access') {
        if (password !== confirmPassword) {
          setError('A confirmação da senha não coincide.');
          return;
        }
        const profile = await activateStaffInviteWithPassword(email, password, displayName);
        if (auth.currentUser) {
          await applyResolvedUser(profile, auth.currentUser);
        }
        setNotice(`1º acesso ativado com sucesso para ${profile.name} (${formatRoleLabel(profile.role)}).`);
        setPassword('');
        setConfirmPassword('');
        setEmailFormOpen(false);
        return;
      }

      const profile = await signInWithStaffEmailPassword(email, password);
      if (auth.currentUser) {
        await applyResolvedUser(profile, auth.currentUser);
      }
      setNotice(`Conectado como ${profile.name} (${formatRoleLabel(profile.role)}).`);
      setPassword('');
      setEmailFormOpen(false);
    } catch (err) {
      setError(formatFirebaseAuthErrorPtBr(err, 'Erro ao autenticar com E-mail e Senha.'));
    } finally {
      setBusyEmail(false);
    }
  };

  const handleDisconnectFirebase = async () => {
    setError(null);
    setNotice(null);
    if (auth) {
      await signOut(auth).catch(() => {});
    }
    clearAdminToken();
    setResolvedProfile(null);
    onFirebaseStateChange?.(false);
  };

  const displayRole = formatRoleLabel(resolvedProfile?.role || currentUser?.role);
  const displayUserName =
    resolvedProfile?.name || fbUser?.displayName || currentUser?.name || fbUser?.email || 'Funcionário';
  const displayEmail = resolvedProfile?.email || fbUser?.email || currentUser?.email || '';

  const containerClass =
    variant === 'glass'
      ? 'glass-card rounded-2xl border px-4 py-2.5 text-xs dark:border-white/10 dark:bg-zinc-900/80'
      : 'rounded-2xl border border-zinc-200/90 bg-white px-4 py-2.5 text-xs shadow-xs dark:border-white/10 dark:bg-zinc-900';

  if (firebaseConnected) {
    return (
      <div className={containerClass}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <Cloud className="h-3.5 w-3.5 shrink-0" />
            Firebase conectado ({getProviderLabel(fbUser)})
          </span>

          <button
            type="button"
            onClick={() => void handleDisconnectFirebase()}
            title="Desconectar ou trocar conta Firebase (Google / E-mail)"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 transition-colors hover:border-red-300 hover:text-red-700 dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-red-400/50 dark:hover:text-red-300"
          >
            <LogOut className="h-3 w-3" />
            Trocar conta
          </button>
        </div>
        {notice && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            {notice}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={
        variant === 'glass'
          ? 'glass-card rounded-2xl border border-amber-300/70 bg-amber-500/5 p-4 text-xs'
          : 'rounded-lg border border-amber-300 bg-amber-50/90 p-4 text-xs text-amber-950'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 max-w-2xl">
          <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold text-slate-900 dark:text-ink">
                Sessão local sem conexão ao Firebase ({displayUserName} · {displayRole})
              </p>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-700 dark:text-ink-muted">
              Conecte-se com Google ou E-mail e Senha da Equipe Autorizada para sincronizar dados na nuvem compartilhada (inclusive para Consultores).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busyGoogle || busyEmail}
            onClick={() => void handleGoogleSignIn()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#C8102E] px-3 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#A50D25] disabled:opacity-60"
          >
            <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            {busyGoogle ? 'Conectando...' : 'Entrar com Google'}
          </button>

          <button
            type="button"
            onClick={() => {
              setEmailFormOpen((v) => !v);
              setError(null);
            }}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-border dark:bg-card dark:text-ink"
          >
            <Mail className="h-3.5 w-3.5 text-[#C8102E]" />
            Usuário / E-mail e Senha
            {emailFormOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {emailFormOpen && (
        <form
          onSubmit={(e) => void handleEmailSubmit(e)}
          className="mt-3.5 space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-border dark:bg-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-border">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEmailMode('login');
                  setError(null);
                }}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  emailMode === 'login'
                    ? 'bg-[#C8102E] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-surface-neutral dark:text-ink-muted'
                }`}
              >
                Entrar com Usuário ou E-mail
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmailMode('first_access');
                  setError(null);
                }}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  emailMode === 'first_access'
                    ? 'bg-[#C8102E] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-surface-neutral dark:text-ink-muted'
                }`}
              >
                1º acesso — Criar minha senha
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmailMode('reset');
                  setError(null);
                }}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  emailMode === 'reset'
                    ? 'bg-[#C8102E] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-surface-neutral dark:text-ink-muted'
                }`}
              >
                Esqueci minha senha
              </button>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] text-slate-500 dark:text-ink-muted">
              <ShieldCheck className="h-3 w-3 text-[#C8102E]" />
              Validação na Equipe Autorizada
            </span>
          </div>

          <div className="space-y-1">
            <label htmlFor="staff-auth-card-identifier" className="block text-[11px] font-semibold text-slate-700 dark:text-ink">
              {emailMode === 'reset'
                ? 'E-mail cadastrado (profissional ou pessoal)'
                : 'Usuário, e-mail profissional ou e-mail pessoal'}
            </label>
            <p className="text-[10px] text-slate-500 dark:text-ink-muted">
              {emailMode === 'reset'
                ? 'Informe o e-mail profissional ou pessoal vinculado ao seu cadastro.'
                : 'Entre com seu nome de usuário cadastrado, e-mail profissional ou e-mail pessoal.'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              id="staff-auth-card-identifier"
              type={emailMode === 'reset' ? 'email' : 'text'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={
                emailMode === 'reset'
                  ? 'seu.email@empresa.com.br ou pessoal'
                  : 'Usuário, e-mail profissional ou pessoal'
              }
              autoComplete={emailMode === 'reset' ? 'email' : 'username'}
              autoCapitalize="none"
              spellCheck={false}
              required
              disabled={busyEmail}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#C8102E] focus:outline-none dark:border-border dark:bg-surface dark:text-ink"
            />

            {emailMode === 'first_access' && (
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Seu nome (opcional)"
                disabled={busyEmail}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#C8102E] focus:outline-none dark:border-border dark:bg-surface dark:text-ink"
              />
            )}

            {emailMode !== 'reset' && (
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={emailMode === 'first_access' ? 'Criar senha (mín. 6 caracteres)' : 'Sua senha'}
                  autoComplete={emailMode === 'first_access' ? 'new-password' : 'current-password'}
                  required
                  disabled={busyEmail}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-3 pr-8 text-xs text-slate-900 focus:border-[#C8102E] focus:outline-none dark:border-border dark:bg-surface dark:text-ink"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Mostrar ou ocultar senha"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            )}

            {emailMode === 'first_access' && (
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirmar nova senha"
                autoComplete="new-password"
                required
                disabled={busyEmail}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#C8102E] focus:outline-none dark:border-border dark:bg-surface dark:text-ink"
              />
            )}

            <button
              type="submit"
              disabled={busyEmail}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#C8102E] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#A50D25] disabled:opacity-60"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {busyEmail
                ? 'Processando...'
                : emailMode === 'first_access'
                  ? 'Ativar e entrar'
                  : emailMode === 'reset'
                    ? 'Enviar link de senha'
                    : 'Entrar'}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="mt-2.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-2.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800">
          {notice}
        </p>
      )}
    </div>
  );
}
