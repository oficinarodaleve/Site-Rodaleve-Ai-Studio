import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import {
  type StaffInviteDoc,
  type StaffProfileDoc,
  type StaffRole,
  deleteStaffInvite,
  isBootstrappedAdminEmail,
  listStaffInvites,
  listStaffProfiles,
  updateStaffProfileRoleOrStatus,
  upsertStaffInvite,
} from '../../lib/staffProfiles';

interface StaffAccessPanelProps {
  onToast: (type: 'success' | 'error', msg: string) => void;
}

const ROLE_LABELS: Record<StaffRole, string> = {
  superadmin: 'Super Admin',
  admin: 'Administrador',
  gestor: 'Gestor',
  consultant: 'Consultor (somente leitura)',
};

export function StaffAccessPanel({ onToast }: StaffAccessPanelProps) {
  const [fbReady, setFbReady] = useState(false);
  const [fbSignedIn, setFbSignedIn] = useState(false);
  const [fbEmail, setFbEmail] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [invites, setInvites] = useState<StaffInviteDoc[]>([]);
  const [profiles, setProfiles] = useState<StaffProfileDoc[]>([]);

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<StaffRole>('consultant');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbReady(true);
      const valid = Boolean(user && user.uid && user.emailVerified);
      setFbSignedIn(valid);
      setFbEmail(valid ? user?.email || '' : '');
    });
    return () => unsub();
  }, []);

  const refreshLists = useCallback(async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [invList, profList] = await Promise.all([listStaffInvites(), listStaffProfiles()]);
      setInvites(invList);
      setProfiles(profList);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar a lista de funcionários do Firestore.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (fbReady && fbSignedIn) {
      void refreshLists();
    }
  }, [fbReady, fbSignedIn, refreshLists]);

  const handleAddInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await upsertStaffInvite({
        email: newEmail,
        name: newName,
        role: newRole,
        active: true,
      });
      setNewEmail('');
      setNewName('');
      setNewRole('consultant');
      await refreshLists();
      onToast('success', 'E-mail Google autorizado salvo no Firestore!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao autorizar funcionário.';
      setErrorMsg(msg);
      onToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleInvite = async (invite: StaffInviteDoc) => {
    setSaving(true);
    try {
      await upsertStaffInvite({
        email: invite.email,
        name: invite.name,
        role: invite.role,
        active: !invite.active,
      });
      await refreshLists();
      onToast('success', invite.active ? 'Acesso suspenso.' : 'Acesso reativado.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao atualizar convite.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteInvite = async (email: string) => {
    setSaving(true);
    try {
      await deleteStaffInvite(email);
      await refreshLists();
      onToast('success', `Convite removido para ${email}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao remover convite.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateProfileRole = async (profile: StaffProfileDoc, role: StaffRole) => {
    setSaving(true);
    try {
      await updateStaffProfileRoleOrStatus(profile.uid, { role });
      await refreshLists();
      onToast('success', `Perfil de ${profile.email} atualizado para ${ROLE_LABELS[role]}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao atualizar perfil.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleProfileActive = async (profile: StaffProfileDoc) => {
    setSaving(true);
    try {
      await updateStaffProfileRoleOrStatus(profile.uid, { active: !profile.active });
      await refreshLists();
      onToast('success', profile.active ? 'Usuário desativado.' : 'Usuário reativado.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao alterar status.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="glass-card lg:col-span-2 space-y-4 rounded-2xl border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand-text" />
            <h3 className="font-display text-sm font-bold text-ink">
              Equipe Autorizada (Login Google / Firebase Auth)
            </h3>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Cadastre os e-mails Google dos funcionários em <code className="font-mono">/staff_invites</code>.{' '}
            <strong className="text-ink">Consultor</strong> apenas lê os dados importados (não vê o painel de importação nem o botão Limpar).{' '}
            <strong className="text-ink">Gestor</strong> e <strong className="text-ink">Administrador</strong> podem importar e limpar planilhas na nuvem.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {fbSignedIn ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {fbEmail}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Login Google necessário
            </span>
          )}
          <button
            type="button"
            disabled={!fbSignedIn || loading}
            onClick={() => void refreshLists()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-ink hover:border-brand disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      </div>

      {!fbSignedIn ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
          Para cadastrar ou editar a equipe no Firestore, entre no Gestor usando <strong>Entrar com Google</strong> com uma conta de Administrador.
        </div>
      ) : (
        <>
          {errorMsg && (
            <div className="rounded-xl border border-brand/30 bg-brand-soft p-3 text-xs text-brand-text">
              {errorMsg}
            </div>
          )}

          <form
            onSubmit={handleAddInvite}
            className="glass-soft grid grid-cols-1 gap-3 rounded-xl border p-4 md:grid-cols-12"
          >
            <div className="md:col-span-4">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                E-mail Google do Funcionário
              </label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="nome@gmail.com"
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                Nome
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex.: Consultora Vitória"
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                Perfil de Permissão
              </label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as StaffRole)}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
              >
                <option value="consultant">Consultor (somente leitura)</option>
                <option value="gestor">Gestor (pode importar/limpar)</option>
                <option value="admin">Administrador (acesso total)</option>
              </select>
            </div>
            <div className="flex items-end md:col-span-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Autorizar
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {/* Convites pendentes/cadastrados */}
            <div className="rounded-xl border border-border bg-surface/60 p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <h4 className="text-xs font-bold text-ink">
                  Pré-Autorizações (/staff_invites) · {invites.length}
                </h4>
              </div>
              {invites.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Nenhum e-mail cadastrado ainda. Adicione o e-mail Google acima antes do primeiro login do funcionário.
                </p>
              ) : (
                <div className="space-y-2">
                  {invites.map((inv) => (
                    <div
                      key={inv.email}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{inv.name || inv.email}</p>
                        <p className="truncate font-mono text-[11px] text-ink-muted">{inv.email}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] font-bold text-ink">
                          {ROLE_LABELS[inv.role]}
                        </span>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleToggleInvite(inv)}
                          className={`cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold ${
                            inv.active
                              ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {inv.active ? 'Ativo' : 'Suspenso'}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          aria-label={`Remover convite ${inv.email}`}
                          onClick={() => void handleDeleteInvite(inv.email)}
                          className="cursor-pointer rounded-lg border border-border p-1 text-ink-muted hover:border-brand hover:text-brand-text"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Perfis já ativos */}
            <div className="rounded-xl border border-border bg-surface/60 p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Contas Ativas (/staff_profiles) · {profiles.length}
                </h4>
              </div>
              {profiles.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Nenhuma conta vinculada ainda. Assim que o funcionário fizer login com Google, o perfil aparece aqui.
                </p>
              ) : (
                <div className="space-y-2">
                  {profiles.map((prof) => {
                    const isBootstrapped = isBootstrappedAdminEmail(prof.email);
                    return (
                      <div
                        key={prof.uid}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">{prof.name || prof.email}</p>
                          <p className="truncate font-mono text-[11px] text-ink-muted">{prof.email}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            disabled={saving || isBootstrapped}
                            value={prof.role}
                            onChange={(e) =>
                              void handleUpdateProfileRole(prof, e.target.value as StaffRole)
                            }
                            className="rounded-lg border border-border bg-surface px-2 py-1 text-[10px] font-bold text-ink disabled:opacity-60"
                          >
                            <option value="consultant">Consultor</option>
                            <option value="gestor">Gestor</option>
                            <option value="admin">Admin</option>
                            {prof.role === 'superadmin' && <option value="superadmin">Super Admin</option>}
                          </select>
                          <button
                            type="button"
                            disabled={saving || isBootstrapped}
                            onClick={() => void handleToggleProfileActive(prof)}
                            className={`cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold disabled:opacity-50 ${
                              prof.active
                                ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border border-brand/30 bg-brand-soft text-brand-text'
                            }`}
                          >
                            {prof.active ? 'Ativo' : 'Bloqueado'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
