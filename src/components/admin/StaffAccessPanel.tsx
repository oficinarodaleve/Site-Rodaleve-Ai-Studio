import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import {
  areAllUnitsSelected,
  canAccessAllUnits,
  DEFAULT_UNIT_ID,
  derivePrimaryUnit,
  deriveStaffUnits,
  formatStaffUnitsBadgeLabel,
  normalizeUnitId,
  toggleAllStaffUnits,
  toggleSingleStaffUnit,
  UNIT_OPTIONS,
  validateStaffUnitsForRole,
  type UnitId,
} from '../../utils/units';
import {
  PREAUTHORIZED_EXISTING_AUTH_UID_BACKFILL,
  type StaffBackfillResult,
  type StaffInviteDoc,
  type StaffProfileDoc,
  type StaffRole,
  activatePreAuthorizedInviteWithUid,
  backfillExistingStaffProfilesFromInvites,
  composeStaffFullName,
  compressStaffPhotoFile,
  createStaffSyncHandlers,
  deleteStaffInviteGuarded,
  deleteStaffProfileGuarded,
  doesStaffItemHaveEmail,
  filterCanonicalStaffInvites,
  getAllStaffEmails,
  hasFirebaseStaffSession,
  isAdminRole,
  isBootstrappedAdminEmail,
  isGestorOrAdminRole,
  listStaffInvites,
  listStaffProfiles,
  loadCachedStaffInvites,
  loadCachedStaffProfiles,
  mergeTeamWithLegacyMigration,
  normalizeDualStaffEmails,
  normalizeStaffEmail,
  resolveCurrentFirebaseStaffProfile,
  sanitizeStaffUsername,
  saveCachedStaffInvites,
  saveCachedStaffProfiles,
  seedMissingLegacyInvitesToCloud,
  sendStaffPasswordReset,
  splitStaffNameParts,
  updateStaffProfileRoleOrStatus,
  upsertStaffInvite,
  validateAndCheckStaffEmailConflict,
} from '../../lib/staffProfiles';
import {
  flushOfflineMutations,
  isOfflineOrQuotaError,
  listOfflineMutations,
} from '../../lib/offlineMutationQueue';
import type { ConsultantProfile, UserRole } from '../../types';
import { parseMicroworkAliasesInput } from '../../utils/consultantScope';

interface StaffAccessPanelProps {
  onToast: (type: 'success' | 'error', msg: string) => void;
  onProfilesUpdated?: (profiles: StaffProfileDoc[]) => void;
  currentAppUser?: {
    uid?: string;
    email?: string;
    name?: string;
    avatar_url?: string;
    role?: UserRole | string;
  } | null;
  legacyConsultants?: ConsultantProfile[];
}

type EditableEntry =
  | {
      kind: 'invite';
      email: string;
      professionalEmail: string;
      secondaryEmail: string;
      firstName: string;
      lastName: string;
      whatsapp: string;
      username: string;
      microworkAliasesText: string;
      photoDataUrl: string;
      role: StaffRole;
      unidades: UnitId[];
      active: boolean;
      invite: StaffInviteDoc;
    }
  | {
      kind: 'profile';
      uid: string;
      email: string;
      professionalEmail: string;
      secondaryEmail: string;
      firstName: string;
      lastName: string;
      whatsapp: string;
      username: string;
      microworkAliasesText: string;
      photoDataUrl: string;
      role: StaffRole;
      unidades: UnitId[];
      active: boolean;
      profile: StaffProfileDoc;
    };

type DeleteTarget =
  | { kind: 'invite'; invite: StaffInviteDoc; label: string; email: string }
  | { kind: 'profile'; profile: StaffProfileDoc; label: string; email: string };

const ROLE_LABELS: Record<StaffRole, string> = {
  superadmin: 'Super Admin',
  admin: 'Administrador',
  gestor: 'Gestor',
  consultant: 'Consultor',
  mecanico: 'Mecânico/Técnico',
};

const ROLE_BADGE_CLASSES: Record<StaffRole, string> = {
  superadmin: 'border border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  admin: 'border border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  gestor: 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  consultant: 'bg-surface text-ink-muted',
  mecanico: 'border border-sky-500/35 bg-sky-500/12 text-sky-800 dark:text-sky-200',
};

const MECANICO_ROLE_OPTION_LABEL =
  'Mecânico/Técnico (relatório — todos os técnicos e consultores)';

function formatProviderLabel(providerId: string): string {
  if (providerId === 'google.com') return 'Google';
  if (providerId === 'password') return 'E-mail/Senha';
  return providerId;
}

function getInitials(name?: string, email?: string): string {
  const parts = String(name || email || 'RL').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return (parts[0] || 'RL').slice(0, 2).toUpperCase();
}

function collectPendingTeamIds(): Set<string> {
  const pending = listOfflineMutations({ entityTypes: ['staff_invite', 'staff_profile'] });
  return new Set(pending.map((m) => m.entityId));
}

export function StaffAccessPanel({
  onToast,
  onProfilesUpdated,
  currentAppUser,
  legacyConsultants = [],
}: StaffAccessPanelProps) {
  const [fbReady, setFbReady] = useState(false);
  const [fbSignedIn, setFbSignedIn] = useState(() => hasFirebaseStaffSession(auth.currentUser));
  const [fbEmail, setFbEmail] = useState<string>(() => auth.currentUser?.email || '');
  const [callerProfile, setCallerProfile] = useState<StaffProfileDoc | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncingPending, setSyncingPending] = useState(false);
  const [backfillRunning, setBackfillRunning] = useState(false);
  const [backfillResult, setBackfillResult] = useState<StaffBackfillResult | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [sendingResetFor, setSendingResetFor] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [offlineWarning, setOfflineWarning] = useState<string | null>(null);
  const [pendingSyncIds, setPendingSyncIds] = useState<Set<string>>(() => collectPendingTeamIds());
  const [manualActivateTarget, setManualActivateTarget] = useState<{
    invite: StaffInviteDoc;
    uid: string;
    error: string | null;
  } | null>(null);
  const seededCloudOnceRef = useRef(false);
  const autoBackfillKeyRef = useRef<string>('');

  const initialMerged = useMemo(
    () =>
      mergeTeamWithLegacyMigration({
        legacyConsultants,
        invites: loadCachedStaffInvites(),
        profiles: loadCachedStaffProfiles(),
        currentAdmin: currentAppUser,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [invites, setInvites] = useState<StaffInviteDoc[]>(initialMerged.invites);
  const [profiles, setProfiles] = useState<StaffProfileDoc[]>(initialMerged.profiles);

  // Novo cadastro completo (2 e-mails: profissional/Microwork e Gmail/pessoal)
  const [newProfessionalEmail, setNewProfessionalEmail] = useState('');
  const [newSecondaryEmail, setNewSecondaryEmail] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newWhatsapp, setNewWhatsapp] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newMicroworkAliasesText, setNewMicroworkAliasesText] = useState('');
  const [newPhotoDataUrl, setNewPhotoDataUrl] = useState('');
  const [newRole, setNewRole] = useState<StaffRole>('consultant');
  const [newUnidades, setNewUnidades] = useState<UnitId[]>([DEFAULT_UNIT_ID]);
  const [newActive, setNewActive] = useState(true);
  const newPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Modal de edição
  const [editing, setEditing] = useState<EditableEntry | null>(null);
  const [editErrorMsg, setEditErrorMsg] = useState<string | null>(null);
  const editPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Modal de exclusão com confirmação forte
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  const effectiveCallerRole: StaffRole | UserRole | null =
    callerProfile?.role ||
    (currentAppUser?.role ? (currentAppUser.role as StaffRole | UserRole) : null);
  const callerUid = auth.currentUser?.uid || callerProfile?.uid || currentAppUser?.uid || '';
  const callerEmailNorm = normalizeStaffEmail(
    fbEmail || callerProfile?.email || currentAppUser?.email
  );
  const callerIsAdmin = Boolean(isAdminRole(effectiveCallerRole));
  const callerCanManageTeam = Boolean(isGestorOrAdminRole(effectiveCallerRole));
  const canUsePanel = fbSignedIn || callerCanManageTeam;

  const canonicalInvites = useMemo(
    () => filterCanonicalStaffInvites(invites),
    [invites]
  );

  const activeAdminEmails = useMemo(() => {
    const set = new Set<string>();
    for (const p of profiles) {
      if (p.active && isAdminRole(p.role)) set.add(normalizeStaffEmail(p.email));
    }
    for (const inv of canonicalInvites) {
      if (inv.active && isAdminRole(inv.role)) set.add(normalizeStaffEmail(inv.email));
    }
    return set;
  }, [canonicalInvites, profiles]);

  useEffect(() => {
    saveCachedStaffInvites(initialMerged.invites);
    saveCachedStaffProfiles(initialMerged.profiles);
    onProfilesUpdated?.(initialMerged.combinedProfiles);
  }, [initialMerged, onProfilesUpdated]);

  useEffect(() => {
    if (!auth) {
      setFbReady(true);
      setFbSignedIn(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbReady(true);
      const valid = hasFirebaseStaffSession(user);
      setFbSignedIn(valid);
      setFbEmail(valid ? user?.email || '' : '');
      if (valid) {
        void resolveCurrentFirebaseStaffProfile()
          .then((prof) => {
            setCallerProfile(prof);
          })
          .catch(() => {
            // Mantém reconhecimento via perfil em cache/sessão em caso de cota 429
          });
      } else {
        setCallerProfile(null);
      }
    });
    return () => unsub();
  }, []);

  const applyLocalCachedTeamState = useCallback(() => {
    const merged = mergeTeamWithLegacyMigration({
      legacyConsultants,
      invites: loadCachedStaffInvites(),
      profiles: loadCachedStaffProfiles(),
      currentAdmin: currentAppUser,
    });
    saveCachedStaffInvites(merged.invites);
    saveCachedStaffProfiles(merged.profiles);
    setInvites(merged.invites);
    setProfiles(merged.profiles);
    setPendingSyncIds(collectPendingTeamIds());
    onProfilesUpdated?.(merged.combinedProfiles);
    return merged;
  }, [currentAppUser, legacyConsultants, onProfilesUpdated]);

  const runPreAuthBackfill = useCallback(
    async (
      invitesSource: StaffInviteDoc[],
      profilesSource: StaffProfileDoc[],
      resolvedRole: StaffRole | UserRole | null,
      options?: { isManual?: boolean }
    ) => {
      if (!hasFirebaseStaffSession(auth.currentUser) || !isGestorOrAdminRole(resolvedRole)) {
        return;
      }
      setBackfillRunning(true);
      try {
        const res = await backfillExistingStaffProfilesFromInvites({
          invites: invitesSource,
          profiles: profilesSource,
          callerRole: resolvedRole,
        });
        setBackfillResult(res);
        if (res.activated.length > 0 || res.updated.length > 0) {
          const [freshInvites, freshProfiles] = await Promise.all([
            listStaffInvites().catch(() => invitesSource),
            listStaffProfiles().catch(() => loadCachedStaffProfiles()),
          ]);
          const mergedNext = mergeTeamWithLegacyMigration({
            legacyConsultants,
            invites: freshInvites,
            profiles: freshProfiles,
            currentAdmin: currentAppUser,
          });
          saveCachedStaffInvites(mergedNext.invites);
          saveCachedStaffProfiles(mergedNext.profiles);
          setInvites(mergedNext.invites);
          setProfiles(mergedNext.profiles);
          setPendingSyncIds(collectPendingTeamIds());
          onProfilesUpdated?.(mergedNext.combinedProfiles);
          const { syncStaffLoginIndexFromTeam } = await import('../../lib/staffProfiles');
          void syncStaffLoginIndexFromTeam(mergedNext.invites, mergedNext.profiles, resolvedRole).catch(() => {});

          const changedCount = res.activated.length + res.updated.length;
          const names = [...res.activated, ...res.updated].map((item) => item.name).join(', ');
          onToast(
            'success',
            `${changedCount} perfil(is) ativo(s) sincronizado(s) em /staff_profiles: ${names}.`
          );
        } else if (options?.isManual && res.errors.length === 0) {
          onToast(
            'success',
            `Pré-autorizações verificadas (${res.alreadyActive} perfil(is) já ativos em /staff_profiles).`
          );
        }
        if (res.errors.length > 0 && options?.isManual) {
          const firstErr = res.errors[0];
          onToast(
            'error',
            `Falha ao ativar ${firstErr.name || firstErr.email} (${firstErr.code}): ${firstErr.message}`
          );
        }
      } finally {
        setBackfillRunning(false);
      }
    },
    [currentAppUser, legacyConsultants, onProfilesUpdated, onToast]
  );

  const refreshLists = useCallback(async () => {
    if (!hasFirebaseStaffSession(auth.currentUser)) {
      applyLocalCachedTeamState();
      setOfflineWarning(
        'Modo local ativo (sem sessão Firebase neste momento). Edições serão salvas no cache local como Pendente de sincronização.'
      );
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setOfflineWarning(null);
    try {
      const [profResolved, invList, profList] = await Promise.all([
        resolveCurrentFirebaseStaffProfile().catch(() => null),
        listStaffInvites(),
        listStaffProfiles(),
      ]);
      const resolvedRole = profResolved?.role || effectiveCallerRole;
      if (profResolved) {
        setCallerProfile(profResolved);
      }
      const merged = mergeTeamWithLegacyMigration({
        legacyConsultants,
        invites: invList,
        profiles: profList,
        currentAdmin: currentAppUser,
      });
      saveCachedStaffInvites(merged.invites);
      saveCachedStaffProfiles(merged.profiles);
      setInvites(merged.invites);
      setProfiles(merged.profiles);
      setPendingSyncIds(collectPendingTeamIds());
      onProfilesUpdated?.(merged.combinedProfiles);

      if (isGestorOrAdminRole(resolvedRole)) {
        const { repairMissingDualEmailInviteMirrors, syncStaffLoginIndexFromTeam } = await import('../../lib/staffProfiles');
        void repairMissingDualEmailInviteMirrors(invList, resolvedRole)
          .then(({ repaired }) => {
            if (repaired > 0) {
              void syncStaffLoginIndexFromTeam(loadCachedStaffInvites(), merged.profiles, resolvedRole).catch(() => {});
            }
          })
          .catch(() => {});
        void syncStaffLoginIndexFromTeam(merged.invites, merged.profiles, resolvedRole).catch(() => {});

        const backfillSessionKey = `${auth.currentUser?.uid || ''}:${resolvedRole}:${profList.length}:${invList.length}`;
        if (autoBackfillKeyRef.current !== backfillSessionKey) {
          autoBackfillKeyRef.current = backfillSessionKey;
          void runPreAuthBackfill(invList, profList, resolvedRole, { isManual: false });
        }
      }

      if (
        !seededCloudOnceRef.current &&
        merged.missingInvitesToSeed.length > 0 &&
        isGestorOrAdminRole(resolvedRole)
      ) {
        seededCloudOnceRef.current = true;
        void seedMissingLegacyInvitesToCloud(merged.missingInvitesToSeed, resolvedRole).catch(() => {});
      }
    } catch (err) {
      if (isOfflineOrQuotaError(err)) {
        applyLocalCachedTeamState();
        setOfflineWarning(
          'Firebase/cota temporariamente indisponível — exibindo equipe migrada e salva no cache local.'
        );
      } else {
        applyLocalCachedTeamState();
        const msg =
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar a lista de funcionários do Firestore.';
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [applyLocalCachedTeamState, currentAppUser, effectiveCallerRole, legacyConsultants, onProfilesUpdated, runPreAuthBackfill]);

  useEffect(() => {
    if (fbReady && fbSignedIn) {
      void refreshLists();
    }
  }, [fbReady, fbSignedIn, refreshLists]);

  const handleSyncPendingTeam = async () => {
    if (!hasFirebaseStaffSession(auth.currentUser)) {
      onToast('error', 'Entre com uma conta Google ou E-mail/Senha no Firebase para sincronizar.');
      return;
    }
    setSyncingPending(true);
    try {
      const res = await flushOfflineMutations(createStaffSyncHandlers(), { force: true });
      await refreshLists();
      if (res.synced > 0) {
        onToast('success', `${res.synced} alteração(ões) da equipe sincronizada(s) com o Firebase.`);
      } else if (res.failed > 0) {
        onToast('error', 'A nuvem ainda está sem cota ou indisponível. Alterações seguem salvas no cache local.');
      }
    } finally {
      setSyncingPending(false);
    }
  };

  const handlePhotoFileSelected = async (
    file: File | undefined,
    onLoaded: (dataUrl: string) => void
  ) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const res = await compressStaffPhotoFile(file);
      if (!res.ok) {
        onToast('error', res.error);
        return;
      }
      onLoaded(res.dataUrl);
      onToast('success', 'Foto carregada. Clique em salvar para aplicar na nuvem.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleAddInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const emailCheck = validateAndCheckStaffEmailConflict({
      professionalEmail: newProfessionalEmail,
      secondaryEmail: newSecondaryEmail,
      profiles,
      invites: canonicalInvites,
    });
    if (!emailCheck.ok) {
      const msg = emailCheck.message || 'E-mail inválido ou já cadastrado em outro perfil.';
      setErrorMsg(msg);
      onToast('error', msg);
      return;
    }
    const unitCheck = validateStaffUnitsForRole({
      role: newRole,
      unidades: newUnidades,
    });
    if (!unitCheck.ok) {
      setErrorMsg(unitCheck.message);
      onToast('error', unitCheck.message);
      return;
    }
    const dual = normalizeDualStaffEmails({
      professionalEmail: newProfessionalEmail,
      secondaryEmail: newSecondaryEmail,
    });
    setSaving(true);
    try {
      const fullName = composeStaffFullName(newFirstName, newLastName, dual.email.split('@')[0]);
      const result = await upsertStaffInvite({
        email: dual.email,
        professionalEmail: dual.professionalEmail,
        secondaryEmail: dual.secondaryEmail,
        name: fullName,
        firstName: newFirstName,
        lastName: newLastName,
        whatsapp: newWhatsapp,
        username: newUsername,
        microworkAliases: parseMicroworkAliasesInput(newMicroworkAliasesText),
        photoDataUrl: newPhotoDataUrl,
        role: newRole,
        unidade: derivePrimaryUnit(unitCheck.unidades),
        unidades: unitCheck.unidades,
        active: newActive,
        callerRole: effectiveCallerRole,
        allProfiles: profiles,
        allInvites: canonicalInvites,
      });
      setNewProfessionalEmail('');
      setNewSecondaryEmail('');
      setNewFirstName('');
      setNewLastName('');
      setNewWhatsapp('');
      setNewUsername('');
      setNewMicroworkAliasesText('');
      setNewPhotoDataUrl('');
      setNewRole('consultant');
      setNewUnidades([DEFAULT_UNIT_ID]);
      setNewActive(true);
      applyLocalCachedTeamState();
      if (result.synced) {
        await refreshLists();
        onToast(
          'success',
          'Usuário salvo na nuvem! Ele já pode entrar com Google ou criar a própria senha no 1º acesso com qualquer um dos e-mails vinculados.'
        );
      } else {
        onToast(
          'success',
          `Usuário salvo no cache local (Pendente de sincronização): ${result.pendingReason || 'cota/conexão indisponível'}`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao cadastrar usuário.';
      setErrorMsg(msg);
      onToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditErrorMsg(null);
    const trimmedFirst = editing.firstName.trim();
    if (!trimmedFirst) {
      setEditErrorMsg('Informe o nome.');
      onToast('error', 'Informe o nome.');
      return;
    }

    const excludeEmails =
      editing.kind === 'invite'
        ? getAllStaffEmails(editing.invite)
        : getAllStaffEmails(editing.profile);
    const emailCheck = validateAndCheckStaffEmailConflict({
      professionalEmail: editing.professionalEmail,
      secondaryEmail: editing.secondaryEmail,
      profiles,
      invites: canonicalInvites,
      excludeUid: editing.kind === 'profile' ? editing.uid : undefined,
      excludeEmails,
    });
    if (!emailCheck.ok) {
      const msg = emailCheck.message || 'E-mail inválido ou já vinculado a outro perfil.';
      setEditErrorMsg(msg);
      onToast('error', msg);
      return;
    }

    const unitCheck = validateStaffUnitsForRole({
      role: editing.role,
      unidades: editing.unidades,
    });
    if (!unitCheck.ok) {
      setEditErrorMsg(unitCheck.message);
      onToast('error', unitCheck.message);
      return;
    }

    const dual = normalizeDualStaffEmails({
      professionalEmail: editing.professionalEmail,
      secondaryEmail: editing.secondaryEmail,
    });

    setSaving(true);
    try {
      const fullName = composeStaffFullName(trimmedFirst, editing.lastName, dual.email.split('@')[0]);
      let synced = false;
      let pendingReason: string | undefined;
      if (editing.kind === 'invite') {
        const res = await upsertStaffInvite({
          email: dual.email,
          professionalEmail: dual.professionalEmail,
          secondaryEmail: dual.secondaryEmail,
          previousCanonicalEmail: editing.invite.email,
          name: fullName,
          firstName: trimmedFirst,
          lastName: editing.lastName.trim(),
          whatsapp: editing.whatsapp.trim(),
          username: sanitizeStaffUsername(editing.username),
          microworkAliases: parseMicroworkAliasesInput(editing.microworkAliasesText),
          photoDataUrl: editing.photoDataUrl,
          role: editing.role,
          unidade: derivePrimaryUnit(unitCheck.unidades, editing.invite.unidade),
          unidades: unitCheck.unidades,
          active: editing.active,
          callerRole: effectiveCallerRole,
          allProfiles: profiles,
          allInvites: canonicalInvites,
        });
        synced = res.synced;
        pendingReason = res.pendingReason;
      } else {
        const res = await updateStaffProfileRoleOrStatus(
          editing.uid,
          {
            name: fullName,
            firstName: trimmedFirst,
            lastName: editing.lastName.trim(),
            whatsapp: editing.whatsapp.trim(),
            username: sanitizeStaffUsername(editing.username),
            microworkAliases: parseMicroworkAliasesInput(editing.microworkAliasesText),
            photoDataUrl: editing.photoDataUrl,
            ...(callerCanManageTeam
              ? {
                  professionalEmail: dual.professionalEmail,
                  secondaryEmail: dual.secondaryEmail,
                  unidade: derivePrimaryUnit(unitCheck.unidades, editing.profile.unidade),
                  unidades: unitCheck.unidades,
                }
              : {}),
            role: editing.role,
            active: editing.active,
          },
          {
            email: dual.email,
            callerUid,
            callerRole: effectiveCallerRole,
            allProfiles: profiles,
            targetProfile: editing.profile,
          }
        );
        synced = res.synced;
        pendingReason = res.pendingReason;
      }
      setEditing(null);
      setEditErrorMsg(null);
      applyLocalCachedTeamState();
      if (synced) {
        await refreshLists();
        onToast('success', 'Perfil e e-mails atualizados e compartilhados na nuvem.');
      } else {
        onToast(
          'success',
          `Perfil salvo no cache local (Pendente de sincronização): ${pendingReason || 'aguardando nuvem.'}`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar perfil.';
      setEditErrorMsg(msg);
      onToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleInvite = async (invite: StaffInviteDoc) => {
    setSaving(true);
    try {
      const isLastAdmin =
        invite.active &&
        isAdminRole(invite.role) &&
        activeAdminEmails.size <= 1 &&
        activeAdminEmails.has(normalizeStaffEmail(invite.email));
      if (isLastAdmin) {
        throw new Error('Não é possível desativar o último Administrador ativo.');
      }
      const dual = normalizeDualStaffEmails({
        email: invite.email,
        professionalEmail: invite.professionalEmail,
        secondaryEmail: invite.secondaryEmail,
      });
      const res = await upsertStaffInvite({
        email: dual.email,
        professionalEmail: dual.professionalEmail,
        secondaryEmail: dual.secondaryEmail,
        previousCanonicalEmail: invite.email,
        name: invite.name,
        firstName: invite.firstName,
        lastName: invite.lastName,
        whatsapp: invite.whatsapp,
        username: invite.username,
        photoDataUrl: invite.photoDataUrl,
        microworkAliases: invite.microworkAliases,
        role: invite.role,
        unidade: normalizeUnitId(invite.unidade),
        unidades: deriveStaffUnits({
          unidades: invite.unidades,
          unidade: invite.unidade,
          preserveEmpty: Array.isArray(invite.unidades),
        }),
        active: !invite.active,
        callerRole: effectiveCallerRole,
        allProfiles: profiles,
        allInvites: canonicalInvites,
      });
      applyLocalCachedTeamState();
      if (res.synced) {
        await refreshLists();
        onToast('success', invite.active ? 'Acesso suspenso.' : 'Acesso reativado.');
      } else {
        onToast('success', `${invite.active ? 'Acesso suspenso' : 'Acesso reativado'} localmente (Pendente de sincronização).`);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao atualizar acesso.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleProfileActive = async (profile: StaffProfileDoc) => {
    setSaving(true);
    try {
      const res = await updateStaffProfileRoleOrStatus(
        profile.uid,
        { active: !profile.active },
        {
          email: profile.email,
          callerUid,
          callerRole: effectiveCallerRole,
          allProfiles: profiles,
          targetProfile: profile,
        }
      );
      applyLocalCachedTeamState();
      if (res.synced) {
        await refreshLists();
        onToast('success', profile.active ? 'Usuário desativado.' : 'Usuário reativado.');
      } else {
        onToast('success', `${profile.active ? 'Usuário desativado' : 'Usuário reativado'} localmente (Pendente de sincronização).`);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao alterar status.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const expectedToken = deleteTarget.email.toLowerCase();
    const typed = deleteConfirmText.trim().toLowerCase();
    if (typed !== 'excluir' && typed !== expectedToken) {
      onToast('error', `Digite EXCLUIR ou ${deleteTarget.email} para confirmar.`);
      return;
    }

    setSaving(true);
    try {
      let synced = false;
      if (deleteTarget.kind === 'invite') {
        const res = await deleteStaffInviteGuarded({
          invite: deleteTarget.invite,
          callerEmail: callerEmailNorm,
          callerRole: effectiveCallerRole,
          allProfiles: profiles,
          allInvites: invites,
        });
        synced = res.synced;
      } else {
        const res = await deleteStaffProfileGuarded({
          profile: deleteTarget.profile,
          callerUid,
          callerRole: effectiveCallerRole,
          allProfiles: profiles,
        });
        synced = res.synced;
      }
      const deletedLabel = deleteTarget.label;
      setDeleteTarget(null);
      setDeleteConfirmText('');
      applyLocalCachedTeamState();
      if (synced) {
        await refreshLists();
        onToast('success', `Usuário ${deletedLabel} excluído com segurança.`);
      } else {
        onToast('success', `Exclusão de ${deletedLabel} salva localmente (Pendente de sincronização).`);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao excluir usuário.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendPasswordReset = async (email: string) => {
    if (email.toLowerCase().endsWith('.local')) {
      onToast(
        'error',
        'Edite o e-mail deste membro pelo lápis para informar um e-mail real antes de enviar o link de senha.'
      );
      return;
    }
    setSendingResetFor(email);
    try {
      await sendStaffPasswordReset(email);
      onToast(
        'success',
        `E-mail seguro de redefinição de senha enviado para ${email} (nenhuma senha é exibida na tela).`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Não foi possível enviar o link de senha.'
      );
    } finally {
      setSendingResetFor(null);
    }
  };

  const handleConfirmManualActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualActivateTarget) return;
    setSaving(true);
    setManualActivateTarget((prev) => (prev ? { ...prev, error: null } : prev));
    try {
      const res = await activatePreAuthorizedInviteWithUid({
        uid: manualActivateTarget.uid,
        invite: manualActivateTarget.invite,
        authProviders: ['password'],
        callerRole: effectiveCallerRole,
      });
      const targetName = manualActivateTarget.invite.name || manualActivateTarget.invite.email;
      setManualActivateTarget(null);
      await refreshLists();
      onToast(
        'success',
        res.status === 'already_active'
          ? `Perfil de ${targetName} já estava ativo e sincronizado em /staff_profiles.`
          : `Perfil de ${targetName} ativado em /staff_profiles (${res.profile.uid}).`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível ativar o perfil em /staff_profiles.';
      setManualActivateTarget((prev) => (prev ? { ...prev, error: msg } : prev));
      onToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  if (canUsePanel && !callerCanManageTeam) {
    return null;
  }

  return (
    <div className="glass-card lg:col-span-2 space-y-4 rounded-2xl border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand-text" />
            <h3 className="font-display text-sm font-bold text-ink">
              Equipe Autorizada &amp; Perfis na Nuvem
            </h3>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Cadastre, edite, desative ou exclua consultores, gestores e administradores. Fotos e nomes
            ficam salvos no Firestore + cache local e refletem no cabeçalho, checklists e assinatura do Termo de Liberação.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pendingSyncIds.size > 0 && fbSignedIn && (
            <button
              type="button"
              disabled={syncingPending}
              onClick={() => void handleSyncPendingTeam()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-200"
            >
              {syncingPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              Sincronizar pendentes ({pendingSyncIds.size})
            </button>
          )}
          {fbSignedIn ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {fbEmail}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Cache local ativo
            </span>
          )}
          {fbSignedIn && callerCanManageTeam && (
            <button
              type="button"
              disabled={backfillRunning || loading}
              onClick={() => void runPreAuthBackfill(invites, profiles, effectiveCallerRole, { isManual: true })}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-200"
              title="Vincular e ativar em /staff_profiles as pré-autorizações cuja conta Firebase Auth já exista"
            >
              {backfillRunning ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
              {backfillRunning ? 'Ativando contas...' : 'Ativar pré-autorizações'}
            </button>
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

      {!canUsePanel ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
          Para gerenciar usuários e perfis compartilhados na nuvem, conecte-se com uma conta{' '}
          <strong>Google</strong> ou <strong>E-mail/Senha</strong> de Gestor ou Administrador.
        </div>
      ) : (
        <>
          {offlineWarning && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
              {offlineWarning}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-brand/30 bg-brand-soft p-3 text-xs text-brand-text">
              {errorMsg}
            </div>
          )}
          {backfillResult && backfillResult.errors.length > 0 && (
            <div
              role="alert"
              className="space-y-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">
                  Falha ao ativar {backfillResult.errors.length} perfil(is) em /staff_profiles (não sincronizado):
                </p>
                <button
                  type="button"
                  disabled={backfillRunning}
                  onClick={() => void runPreAuthBackfill(invites, profiles, effectiveCallerRole, { isManual: true })}
                  className="cursor-pointer rounded-lg border border-red-500/40 bg-card px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-500/15 disabled:opacity-50 dark:text-red-200"
                >
                  {backfillRunning ? 'Tentando...' : 'Tentar ativar novamente'}
                </button>
              </div>
              <ul className="list-disc space-y-1 pl-4 text-[11px]">
                {backfillResult.errors.map((errItem) => (
                  <li key={`${errItem.uid}:${errItem.email}`}>
                    <strong>{errItem.name}</strong> ({errItem.email} · UID <code className="font-mono">{errItem.uid}</code>):{' '}
                    [{errItem.code}] {errItem.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {backfillResult &&
            backfillResult.errors.length === 0 &&
            (backfillResult.activated.length > 0 || backfillResult.updated.length > 0) && (
              <div
                role="status"
                className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200"
              >
                <strong className="font-bold">Sincronização automática concluída:</strong>{' '}
                {[...backfillResult.activated, ...backfillResult.updated]
                  .map((item) => `${item.name} (${item.email})`)
                  .join(' · ')}{' '}
                agora possui perfil ativo em <code className="font-mono">/staff_profiles</code>.
              </div>
            )}

          {callerCanManageTeam && (
            <form
              onSubmit={handleAddInvite}
              className="glass-soft space-y-3 rounded-xl border p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">
                  Incluir Novo Consultor, Gestor ou Administrador
                </span>
                <div className="flex items-center gap-2">
                  <input
                    ref={newPhotoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handlePhotoFileSelected(file, setNewPhotoDataUrl);
                    }}
                  />
                  {newPhotoDataUrl && (
                    <img
                      src={newPhotoDataUrl}
                      alt="Prévia da foto"
                      className="h-8 w-8 rounded-full border border-border object-cover"
                    />
                  )}
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => newPhotoInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-brand/50"
                  >
                    {uploadingPhoto ? <Loader2 className="h-3 w-3 animate-spin" /> : <Camera className="h-3 w-3" />}
                    {newPhotoDataUrl ? 'Alterar foto' : 'Enviar foto'}
                  </button>
                  {newPhotoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setNewPhotoDataUrl('')}
                      className="cursor-pointer rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-semibold text-ink-muted hover:text-brand-text"
                    >
                      Remover
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    Nome *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={newFirstName}
                    onChange={(e) => setNewFirstName(e.target.value)}
                    placeholder="Ex.: Ana"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    Sobrenome
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={newLastName}
                    onChange={(e) => setNewLastName(e.target.value)}
                    placeholder="Ex.: Caroline"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    E-mail profissional / Microwork
                  </label>
                  <input
                    type="email"
                    value={newProfessionalEmail}
                    onChange={(e) => setNewProfessionalEmail(e.target.value)}
                    placeholder="nome@empresa.com.br"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    2º E-mail (Gmail / pessoal)
                  </label>
                  <input
                    type="email"
                    value={newSecondaryEmail}
                    onChange={(e) => setNewSecondaryEmail(e.target.value)}
                    placeholder="usuario@gmail.com"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    WhatsApp
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={newWhatsapp}
                    onChange={(e) => setNewWhatsapp(e.target.value)}
                    placeholder="(77) 99999-9999"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    Usuário
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={newUsername}
                    onChange={(e) => setNewUsername(sanitizeStaffUsername(e.target.value))}
                    placeholder="ex: anacaroline"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    Perfil de Permissão
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as StaffRole)}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="consultant">Consultor (leitura, checklist e termo)</option>
                    <option value="mecanico">{MECANICO_ROLE_OPTION_LABEL}</option>
                    <option value="gestor">Gestor (importação, logos e consultores)</option>
                    {callerIsAdmin && <option value="admin">Administrador (acesso total)</option>}
                  </select>
                </div>
                <div className="md:col-span-6">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    UNIDADES DOS RELATÓRIOS QUE PODE VER
                  </span>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <label
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                        areAllUnitsSelected(newUnidades)
                          ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-900 dark:text-emerald-100'
                          : 'border-border bg-card text-ink-muted hover:text-ink'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={areAllUnitsSelected(newUnidades)}
                        onChange={() => {
                          setErrorMsg(null);
                          setNewUnidades((prev) => toggleAllStaffUnits(prev));
                        }}
                        className="h-3.5 w-3.5 rounded accent-[#C8102E]"
                      />
                      <span>Ver todas as unidades</span>
                    </label>
                    {UNIT_OPTIONS.map((opt) => {
                      const checked = newUnidades.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            checked
                              ? opt.id === 'guanambi'
                                ? 'border-amber-500/40 bg-amber-500/12 text-amber-900 dark:text-amber-100'
                                : 'border-brand/40 bg-brand/10 text-ink'
                              : 'border-border bg-card text-ink-muted hover:text-ink'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setErrorMsg(null);
                              setNewUnidades((prev) => toggleSingleStaffUnit(prev, opt.id));
                            }}
                            className="h-3.5 w-3.5 rounded accent-[#C8102E]"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  {canAccessAllUnits(newRole) ? (
                    <p className="mt-1 text-[10px] text-ink-muted">
                      Gestor/Admin veem todas as unidades, independente da marcação
                    </p>
                  ) : newUnidades.length === 0 ? (
                    <p className="mt-1 text-[10px] font-semibold text-red-600 dark:text-red-400">
                      Selecione pelo menos uma unidade para salvar Consultor ou Mecânico/Técnico.
                    </p>
                  ) : null}
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    Status
                  </label>
                  <select
                    value={newActive ? 'active' : 'inactive'}
                    onChange={(e) => setNewActive(e.target.value === 'active')}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="active">Ativo</option>
                    <option value="inactive">Inativo</option>
                  </select>
                </div>
                <div className="md:col-span-9">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    {newRole === 'mecanico'
                      ? 'Nome(s) no Microwork (opcional — não obrigatório para Mecânico/Técnico)'
                      : 'Nome(s) no Microwork (separados por vírgula — obrigatório p/ Consultor ver seus dados)'}
                  </label>
                  <input
                    type="text"
                    value={newMicroworkAliasesText}
                    onChange={(e) => setNewMicroworkAliasesText(e.target.value)}
                    placeholder={
                      newRole === 'mecanico'
                        ? 'Opcional — vê todos os técnicos e consultores em modo somente leitura'
                        : 'Ex.: CAROL, ANA CAROLINA SILVA'
                    }
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  {newRole === 'mecanico' && (
                    <p className="mt-1 text-[10px] font-medium text-sky-700 dark:text-sky-300">
                      Não obrigatório para Mecânico/Técnico — este perfil acessa o /relatorio em modo somente leitura com todos os técnicos e consultores.
                    </p>
                  )}
                </div>
                <div className="flex items-end md:col-span-3">
                  <button
                    type="submit"
                    disabled={saving || uploadingPhoto}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Incluir Usuário
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 px-3.5 py-2.5 text-[11px] text-ink-muted">
            <strong className="text-ink">Segurança de senha:</strong> nenhuma senha padrão ou valor
            de reset é exibido na tela. Após cadastrar o e-mail, o funcionário entra com{' '}
            <strong className="text-ink">Google</strong>, cria sua própria senha no{' '}
            <strong className="text-ink">1º acesso</strong> ou recebe um link seguro por e-mail pelo
            botão de envelope.
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {/* Pré-autorizações */}
            <div className="rounded-xl border border-border bg-surface/60 p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <h4 className="text-xs font-bold text-ink">
                  Pré-Autorizações (/staff_invites) · {canonicalInvites.length}
                </h4>
              </div>
              {canonicalInvites.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Nenhum convite pendente. Use o formulário acima para autorizar um novo membro.
                </p>
              ) : (
                <div className="space-y-2">
                  {canonicalInvites.map((inv) => {
                    const invDual = normalizeDualStaffEmails({
                      email: inv.email,
                      professionalEmail: inv.professionalEmail,
                      secondaryEmail: inv.secondaryEmail,
                    });
                    const invEmailNorm = normalizeStaffEmail(inv.email);
                    const isSelf = Boolean(callerEmailNorm && doesStaffItemHaveEmail(inv, callerEmailNorm));
                    const isBootstrapped = getAllStaffEmails(inv).some(isBootstrappedAdminEmail);
                    const rowIsAdmin = isAdminRole(inv.role);
                    const isLastAdmin =
                      inv.active && rowIsAdmin && activeAdminEmails.size <= 1 && activeAdminEmails.has(invEmailNorm);
                    const canEditRow = callerIsAdmin || !rowIsAdmin;
                    const canDeleteRow =
                      !isSelf &&
                      !isBootstrapped &&
                      !isLastAdmin &&
                      (callerIsAdmin || inv.role === 'consultant' || inv.role === 'mecanico');
                    const split = splitStaffNameParts(inv.name);
                    const invEmails = getAllStaffEmails(inv);
                    const matchedActiveProfile = profiles.find(
                      (p) =>
                        p.active &&
                        (getAllStaffEmails(p).some((em) => invEmails.includes(em)) ||
                          (inv.linkedUids || []).some((u) => p.uid === u || (p.linkedUids || []).includes(u)))
                    );
                    const knownSpec = PREAUTHORIZED_EXISTING_AUTH_UID_BACKFILL.find(
                      (spec) =>
                        spec.emails.some((em) => invEmails.includes(normalizeStaffEmail(em))) ||
                        (inv.username &&
                          sanitizeStaffUsername(inv.username) === sanitizeStaffUsername(spec.username))
                    );
                    const prefillUid =
                      (inv.linkedUids && inv.linkedUids[0]) || knownSpec?.uid || '';

                    return (
                      <div
                        key={inv.email}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {inv.photoDataUrl ? (
                            <img
                              src={inv.photoDataUrl}
                              alt={inv.name || inv.email}
                              className="h-9 w-9 shrink-0 rounded-full border border-border object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-extrabold text-brand-text">
                              {getInitials(inv.name, inv.email)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate font-semibold text-ink">{inv.name || inv.email}</p>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${ROLE_BADGE_CLASSES[inv.role]}`}
                                title={inv.role === 'mecanico' ? MECANICO_ROLE_OPTION_LABEL : ROLE_LABELS[inv.role]}
                              >
                                {ROLE_LABELS[inv.role]}
                              </span>
                              {(() => {
                                const unitBadgeLabel = formatStaffUnitsBadgeLabel({
                                  role: inv.role,
                                  unidades: inv.unidades,
                                  unidade: inv.unidade,
                                });
                                const isMultiBadge =
                                  unitBadgeLabel === 'Todas as unidades' ||
                                  unitBadgeLabel === 'Todas (gestor/admin)';
                                const isGbiBadge = unitBadgeLabel === 'Guanambi';
                                return (
                                  <span
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                      isMultiBadge
                                        ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                                        : isGbiBadge
                                          ? 'border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                                          : 'border-border bg-surface text-ink-muted'
                                    }`}
                                    title={
                                      canAccessAllUnits(inv.role)
                                        ? 'Gestor/Admin veem todas as unidades, independente da marcação'
                                        : `Unidades dos relatórios: ${unitBadgeLabel}`
                                    }
                                  >
                                    {unitBadgeLabel}
                                  </span>
                                );
                              })()}
                              {inv.username && (
                                <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                  @{inv.username}
                                </span>
                              )}
                              {matchedActiveProfile ? (
                                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                  Perfil ativo
                                </span>
                              ) : inv.active ? (
                                <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:text-sky-200">
                                  Aguardando ativação
                                </span>
                              ) : null}
                              {pendingSyncIds.has(invEmailNorm) && (
                                <span className="rounded border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                                  Pendente de sincronização
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 space-y-0.5 text-[11px] text-ink-muted">
                              <p className="truncate">
                                <span className="font-semibold text-ink/80">Profissional/Microwork:</span>{' '}
                                <span className="font-mono">
                                  {invDual.professionalEmail || 'Não informado'}
                                </span>
                              </p>
                              <p className="truncate">
                                <span className="font-semibold text-ink/80">Gmail/pessoal:</span>{' '}
                                <span className="font-mono">
                                  {invDual.secondaryEmail || 'Não informado'}
                                </span>
                              </p>
                            </div>
                            {inv.whatsapp && (
                              <p className="inline-flex items-center gap-1 text-[10px] text-ink-muted">
                                <Phone className="h-2.5 w-2.5" /> {inv.whatsapp}
                              </p>
                            )}
                            {inv.role === 'consultant' && (
                              <p className={`text-[10px] font-medium ${(inv.microworkAliases || []).length > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                                {(inv.microworkAliases || []).length > 0
                                  ? `Microwork: ${(inv.microworkAliases || []).join(', ')}`
                                  : 'Sem vínculo Microwork — Consultor verá 0 registros até vincular'}
                              </p>
                            )}
                            {inv.role === 'mecanico' && (
                              <p className="text-[10px] font-medium text-sky-700 dark:text-sky-300">
                                {MECANICO_ROLE_OPTION_LABEL} · somente leitura
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={saving || !canEditRow || isLastAdmin}
                            onClick={() => void handleToggleInvite(inv)}
                            className={`cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold disabled:opacity-50 ${
                              inv.active
                                ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {inv.active ? 'Ativo' : 'Inativo'}
                          </button>
                          {!matchedActiveProfile && inv.active && canEditRow && fbSignedIn && (
                            <button
                              type="button"
                              disabled={saving}
                              title="Vincular UID do Firebase Auth e ativar em /staff_profiles"
                              aria-label={`Ativar perfil para ${inv.email}`}
                              onClick={() =>
                                setManualActivateTarget({
                                  invite: inv,
                                  uid: prefillUid,
                                  error: null,
                                })
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-200"
                            >
                              <ShieldCheck className="h-3 w-3" />
                              Ativar UID
                            </button>
                          )}
                          {canEditRow && (
                            <button
                              type="button"
                              disabled={saving}
                              title="Editar perfil e e-mails"
                              aria-label={`Editar ${inv.email}`}
                              onClick={() => {
                                setEditErrorMsg(null);
                                setEditing({
                                  kind: 'invite',
                                  email: inv.email,
                                  professionalEmail: invDual.professionalEmail,
                                  secondaryEmail: invDual.secondaryEmail,
                                  firstName: inv.firstName || split.firstName,
                                  lastName: inv.lastName || split.lastName,
                                  whatsapp: inv.whatsapp || '',
                                  username: inv.username || '',
                                  microworkAliasesText: (inv.microworkAliases || []).join(', '),
                                  photoDataUrl: inv.photoDataUrl || '',
                                  role: inv.role,
                                  unidades: deriveStaffUnits({
                                    unidades: inv.unidades,
                                    unidade: inv.unidade,
                                    preserveEmpty: Array.isArray(inv.unidades),
                                  }),
                                  active: inv.active,
                                  invite: inv,
                                });
                              }}
                              className="cursor-pointer rounded-lg border border-border p-1 text-ink-muted hover:border-brand hover:text-ink"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={saving || sendingResetFor === (invDual.professionalEmail || invDual.secondaryEmail || inv.email)}
                            title="Enviar link seguro de redefinição de senha ou 1º acesso"
                            aria-label={`Criar ou redefinir senha para ${inv.email}`}
                            onClick={() =>
                              void handleSendPasswordReset(
                                invDual.professionalEmail || invDual.secondaryEmail || inv.email
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-ink hover:border-brand hover:text-brand-text disabled:opacity-50"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-brand-text" />
                            <span>{sendingResetFor === (invDual.professionalEmail || invDual.secondaryEmail || inv.email) ? 'Enviando...' : 'Criar/redefinir senha'}</span>
                          </button>
                          {canDeleteRow && (
                            <button
                              type="button"
                              disabled={saving}
                              title="Excluir acesso"
                              aria-label={`Excluir ${inv.email}`}
                              onClick={() => {
                                setDeleteConfirmText('');
                                setDeleteTarget({
                                  kind: 'invite',
                                  invite: inv,
                                  label: inv.name || inv.email,
                                  email: inv.email,
                                });
                              }}
                              className="cursor-pointer rounded-lg border border-border p-1 text-ink-muted hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Contas Ativas */}
            <div className="rounded-xl border border-border bg-surface/60 p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Contas Ativas (/staff_profiles) · {profiles.length}
                </h4>
              </div>
              {profiles.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Nenhuma conta vinculada ainda. Assim que o funcionário entrar com Google ou
                  E-mail/Senha, o perfil aparece aqui.
                </p>
              ) : (
                <div className="space-y-2">
                  {profiles.map((prof) => {
                    const profDual = normalizeDualStaffEmails({
                      email: prof.email,
                      professionalEmail: prof.professionalEmail,
                      secondaryEmail: prof.secondaryEmail,
                    });
                    const isSelf = Boolean(callerUid && prof.uid === callerUid);
                    const isBootstrapped = getAllStaffEmails(prof).some(isBootstrappedAdminEmail);
                    const rowIsAdmin = isAdminRole(prof.role);
                    const isLastAdmin =
                      prof.active &&
                      rowIsAdmin &&
                      activeAdminEmails.size <= 1 &&
                      activeAdminEmails.has(normalizeStaffEmail(prof.email));
                    const canEditRow = callerIsAdmin || !rowIsAdmin;
                    const canToggleActive = !isBootstrapped && !isSelf && !isLastAdmin && canEditRow;
                    const canDeleteRow =
                      !isSelf &&
                      !isBootstrapped &&
                      !isLastAdmin &&
                      (callerIsAdmin || prof.role === 'consultant' || prof.role === 'mecanico');
                    const split = splitStaffNameParts(prof.name);

                    return (
                      <div
                        key={prof.uid}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {prof.photoDataUrl ? (
                            <img
                              src={prof.photoDataUrl}
                              alt={prof.name || prof.email}
                              className="h-9 w-9 shrink-0 rounded-full border border-border object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-extrabold text-brand-text">
                              {getInitials(prof.name, prof.email)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate font-semibold text-ink">{prof.name || prof.email}</p>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${ROLE_BADGE_CLASSES[prof.role]}`}
                                title={prof.role === 'mecanico' ? MECANICO_ROLE_OPTION_LABEL : ROLE_LABELS[prof.role]}
                              >
                                {ROLE_LABELS[prof.role]}
                              </span>
                              {(() => {
                                const unitBadgeLabel = formatStaffUnitsBadgeLabel({
                                  role: prof.role,
                                  unidades: prof.unidades,
                                  unidade: prof.unidade,
                                });
                                const isMultiBadge =
                                  unitBadgeLabel === 'Todas as unidades' ||
                                  unitBadgeLabel === 'Todas (gestor/admin)';
                                const isGbiBadge = unitBadgeLabel === 'Guanambi';
                                return (
                                  <span
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                      isMultiBadge
                                        ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                                        : isGbiBadge
                                          ? 'border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                                          : 'border-border bg-surface text-ink-muted'
                                    }`}
                                    title={
                                      canAccessAllUnits(prof.role)
                                        ? 'Gestor/Admin veem todas as unidades, independente da marcação'
                                        : `Unidades dos relatórios: ${unitBadgeLabel}`
                                    }
                                  >
                                    {unitBadgeLabel}
                                  </span>
                                );
                              })()}
                              {prof.username && (
                                <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                  @{prof.username}
                                </span>
                              )}
                              {prof.authProviders && prof.authProviders.length > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-surface px-1.5 py-0.5 text-[10px] text-ink-muted">
                                  <KeyRound className="h-2.5 w-2.5" />
                                  {prof.authProviders.map(formatProviderLabel).join(' + ')}
                                </span>
                              )}
                              {pendingSyncIds.has(prof.uid) && (
                                <span className="rounded border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                                  Pendente de sincronização
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 space-y-0.5 text-[11px] text-ink-muted">
                              <p className="truncate">
                                <span className="font-semibold text-ink/80">Profissional/Microwork:</span>{' '}
                                <span className="font-mono">
                                  {profDual.professionalEmail || 'Não informado'}
                                </span>
                              </p>
                              <p className="truncate">
                                <span className="font-semibold text-ink/80">Gmail/pessoal:</span>{' '}
                                <span className="font-mono">
                                  {profDual.secondaryEmail || 'Não informado'}
                                </span>
                              </p>
                            </div>
                            {prof.whatsapp && (
                              <p className="inline-flex items-center gap-1 text-[10px] text-ink-muted">
                                <Phone className="h-2.5 w-2.5" /> {prof.whatsapp}
                              </p>
                            )}
                            {prof.role === 'consultant' && (
                              <p className={`text-[10px] font-medium ${(prof.microworkAliases || []).length > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                                {(prof.microworkAliases || []).length > 0
                                  ? `Microwork: ${(prof.microworkAliases || []).join(', ')}`
                                  : 'Sem vínculo Microwork — Consultor verá 0 registros até vincular'}
                              </p>
                            )}
                            {prof.role === 'mecanico' && (
                              <p className="text-[10px] font-medium text-sky-700 dark:text-sky-300">
                                {MECANICO_ROLE_OPTION_LABEL} · somente leitura
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={saving || !canToggleActive}
                            onClick={() => void handleToggleProfileActive(prof)}
                            className={`cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold disabled:opacity-50 ${
                              prof.active
                                ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border border-brand/30 bg-brand-soft text-brand-text'
                            }`}
                          >
                            {prof.active ? 'Ativo' : 'Inativo'}
                          </button>
                          {(canEditRow || isSelf) && (
                            <button
                              type="button"
                              disabled={saving}
                              title="Editar perfil, e-mails e foto"
                              aria-label={`Editar ${prof.email}`}
                              onClick={() => {
                                setEditErrorMsg(null);
                                setEditing({
                                  kind: 'profile',
                                  uid: prof.uid,
                                  email: prof.email,
                                  professionalEmail: profDual.professionalEmail,
                                  secondaryEmail: profDual.secondaryEmail,
                                  firstName: prof.firstName || split.firstName,
                                  lastName: prof.lastName || split.lastName,
                                  whatsapp: prof.whatsapp || '',
                                  username: prof.username || '',
                                  microworkAliasesText: (prof.microworkAliases || []).join(', '),
                                  photoDataUrl: prof.photoDataUrl || '',
                                  role: prof.role,
                                  unidades: deriveStaffUnits({
                                    unidades: prof.unidades,
                                    unidade: prof.unidade,
                                    preserveEmpty: Array.isArray(prof.unidades),
                                  }),
                                  active: prof.active,
                                  profile: prof,
                                });
                              }}
                              className="cursor-pointer rounded-lg border border-border p-1 text-ink-muted hover:border-brand hover:text-ink"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {(profDual.professionalEmail || profDual.secondaryEmail || prof.email) && (
                            <button
                              type="button"
                              disabled={saving || sendingResetFor === (profDual.professionalEmail || profDual.secondaryEmail || prof.email)}
                              title="Enviar link seguro de redefinição de senha ou 1º acesso"
                              aria-label={`Criar ou redefinir senha para ${prof.email}`}
                              onClick={() =>
                                void handleSendPasswordReset(
                                  profDual.professionalEmail || profDual.secondaryEmail || prof.email
                                )
                              }
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-ink hover:border-brand hover:text-brand-text disabled:opacity-50"
                            >
                              <KeyRound className="h-3.5 w-3.5 text-brand-text" />
                              <span>{sendingResetFor === (profDual.professionalEmail || profDual.secondaryEmail || prof.email) ? 'Enviando...' : 'Criar/redefinir senha'}</span>
                            </button>
                          )}
                          {canDeleteRow && (
                            <button
                              type="button"
                              disabled={saving}
                              title="Excluir conta"
                              aria-label={`Excluir ${prof.email}`}
                              onClick={() => {
                                setDeleteConfirmText('');
                                setDeleteTarget({
                                  kind: 'profile',
                                  profile: prof,
                                  label: prof.name || prof.email,
                                  email: prof.email,
                                });
                              }}
                              className="cursor-pointer rounded-lg border border-border p-1 text-ink-muted hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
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

      {/* Modal de Edição de Perfil */}
      {editing && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 p-4 backdrop-blur-xs"
          onClick={() => setEditing(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-lg space-y-4 rounded-2xl border p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <div>
                <h4 className="font-display text-sm font-bold text-ink">Editar Perfil &amp; E-mails</h4>
                <p className="text-[11px] text-ink-muted">
                  Vincule até dois e-mails ao mesmo perfil (login por qualquer um deles).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditErrorMsg(null);
                  setEditing(null);
                }}
                className="cursor-pointer rounded-lg p-1 text-ink-muted hover:bg-surface-neutral hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editErrorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-brand/40 bg-brand-soft px-3 py-2 text-xs font-semibold text-brand-text"
              >
                {editErrorMsg}
              </div>
            )}

            <div className="flex items-center gap-4 rounded-xl border border-border bg-surface/60 p-3">
              {editing.photoDataUrl ? (
                <img
                  src={editing.photoDataUrl}
                  alt={editing.firstName}
                  className="h-14 w-14 shrink-0 rounded-full border border-border object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-soft text-base font-extrabold text-brand-text">
                  {getInitials(`${editing.firstName} ${editing.lastName}`, editing.email)}
                </div>
              )}
              <div className="space-y-1.5">
                <input
                  ref={editPhotoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void handlePhotoFileSelected(file, (dataUrl) =>
                      setEditing((prev) => (prev ? { ...prev, photoDataUrl: dataUrl } : prev))
                    );
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => editPhotoInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-brand/50"
                  >
                    <Camera className="h-3 w-3" />
                    {editing.photoDataUrl ? 'Alterar foto' : 'Enviar foto'}
                  </button>
                  {editing.photoDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditing((prev) => (prev ? { ...prev, photoDataUrl: '' } : prev))
                      }
                      className="cursor-pointer rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-semibold text-ink-muted hover:text-brand-text"
                    >
                      Remover foto
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2 grid grid-cols-1 gap-3 rounded-xl border border-border/80 bg-surface/50 p-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    E-mail profissional / Microwork
                  </label>
                  <input
                    type="email"
                    disabled={!callerCanManageTeam}
                    value={editing.professionalEmail}
                    onChange={(e) => {
                      setEditErrorMsg(null);
                      setEditing((prev) =>
                        prev ? { ...prev, professionalEmail: e.target.value } : prev
                      );
                    }}
                    placeholder="nome@empresa.com.br"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    2º E-mail (Gmail / pessoal)
                  </label>
                  <input
                    type="email"
                    disabled={!callerCanManageTeam}
                    value={editing.secondaryEmail}
                    onChange={(e) => {
                      setEditErrorMsg(null);
                      setEditing((prev) =>
                        prev ? { ...prev, secondaryEmail: e.target.value } : prev
                      );
                    }}
                    placeholder="usuario@gmail.com"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  Nome *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editing.firstName}
                  onChange={(e) =>
                    setEditing((prev) => (prev ? { ...prev, firstName: e.target.value } : prev))
                  }
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  Sobrenome
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={editing.lastName}
                  onChange={(e) =>
                    setEditing((prev) => (prev ? { ...prev, lastName: e.target.value } : prev))
                  }
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  WhatsApp
                </label>
                <input
                  type="tel"
                  maxLength={40}
                  value={editing.whatsapp}
                  onChange={(e) =>
                    setEditing((prev) => (prev ? { ...prev, whatsapp: e.target.value } : prev))
                  }
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  Usuário
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={editing.username}
                  onChange={(e) =>
                    setEditing((prev) =>
                      prev ? { ...prev, username: sanitizeStaffUsername(e.target.value) } : prev
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  {editing.role === 'mecanico'
                    ? 'Nome(s) no Microwork (opcional — não obrigatório para Mecânico/Técnico)'
                    : 'Nome(s) no Microwork (separados por vírgula)'}
                </label>
                <input
                  type="text"
                  disabled={!callerCanManageTeam}
                  value={editing.microworkAliasesText}
                  onChange={(e) =>
                    setEditing((prev) =>
                      prev ? { ...prev, microworkAliasesText: e.target.value } : prev
                    )
                  }
                  placeholder={
                    editing.role === 'mecanico'
                      ? 'Opcional — vê todos os técnicos e consultores em modo somente leitura'
                      : 'Ex.: CAROL, ANA CAROLINA SILVA'
                  }
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none disabled:opacity-60"
                />
                {editing.role === 'mecanico' && (
                  <p className="mt-1 text-[10px] font-medium text-sky-700 dark:text-sky-300">
                    Não obrigatório para Mecânico/Técnico — acesso somente leitura ao /relatorio com todos os técnicos e consultores.
                  </p>
                )}
              </div>
              {!isBootstrappedAdminEmail(editing.email) &&
                !(editing.kind === 'profile' && editing.uid === callerUid) && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                        Perfil
                      </label>
                      <select
                        value={editing.role}
                        onChange={(e) =>
                          setEditing((prev) =>
                            prev ? { ...prev, role: e.target.value as StaffRole } : prev
                          )
                        }
                        className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                      >
                        <option value="consultant">Consultor</option>
                        <option value="mecanico">{MECANICO_ROLE_OPTION_LABEL}</option>
                        <option value="gestor">Gestor</option>
                        {callerIsAdmin && <option value="admin">Administrador</option>}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                        UNIDADES DOS RELATÓRIOS QUE PODE VER
                      </span>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <label
                          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                            !callerCanManageTeam ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                          } ${
                            areAllUnitsSelected(editing.unidades)
                              ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-900 dark:text-emerald-100'
                              : 'border-border bg-card text-ink-muted hover:text-ink'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={!callerCanManageTeam}
                            checked={areAllUnitsSelected(editing.unidades)}
                            onChange={() => {
                              setEditErrorMsg(null);
                              setEditing((prev) =>
                                prev
                                  ? { ...prev, unidades: toggleAllStaffUnits(prev.unidades) }
                                  : prev
                              );
                            }}
                            className="h-3.5 w-3.5 rounded accent-[#C8102E]"
                          />
                          <span>Ver todas as unidades</span>
                        </label>
                        {UNIT_OPTIONS.map((opt) => {
                          const checked = editing.unidades.includes(opt.id);
                          return (
                            <label
                              key={opt.id}
                              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                                !callerCanManageTeam ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                              } ${
                                checked
                                  ? opt.id === 'guanambi'
                                    ? 'border-amber-500/40 bg-amber-500/12 text-amber-900 dark:text-amber-100'
                                    : 'border-brand/40 bg-brand/10 text-ink'
                                  : 'border-border bg-card text-ink-muted hover:text-ink'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={!callerCanManageTeam}
                                checked={checked}
                                onChange={() => {
                                  setEditErrorMsg(null);
                                  setEditing((prev) =>
                                    prev
                                      ? { ...prev, unidades: toggleSingleStaffUnit(prev.unidades, opt.id) }
                                      : prev
                                  );
                                }}
                                className="h-3.5 w-3.5 rounded accent-[#C8102E]"
                              />
                              <span>{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                      {canAccessAllUnits(editing.role) ? (
                        <p className="mt-1 text-[10px] text-ink-muted">
                          Gestor/Admin veem todas as unidades, independente da marcação
                        </p>
                      ) : editing.unidades.length === 0 ? (
                        <p className="mt-1 text-[10px] font-semibold text-red-600 dark:text-red-400">
                          Selecione pelo menos uma unidade para salvar Consultor ou Mecânico/Técnico.
                        </p>
                      ) : null}
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                        Status
                      </label>
                      <select
                        value={editing.active ? 'active' : 'inactive'}
                        onChange={(e) =>
                          setEditing((prev) =>
                            prev ? { ...prev, active: e.target.value === 'active' } : prev
                          )
                        }
                        className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                      >
                        <option value="active">Ativo</option>
                        <option value="inactive">Inativo</option>
                      </select>
                    </div>
                  </>
                )}
            </div>

            <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
              <button
                type="button"
                onClick={() => {
                  setEditErrorMsg(null);
                  setEditing(null);
                }}
                className="cursor-pointer rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || uploadingPhoto}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Salvar Alterações
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de Confirmação Forte para Exclusão */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 p-4 backdrop-blur-xs"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-md space-y-4 rounded-2xl border p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-700 dark:text-red-300">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-display text-sm font-bold text-ink">Confirmar exclusão</h4>
                <p className="mt-1 text-xs text-ink-muted">
                  Você está prestes a excluir permanentemente <strong className="text-ink">{deleteTarget.label}</strong> ({deleteTarget.email}). Esta ação remove o acesso do usuário à nuvem.
                </p>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink-muted">
                Digite <strong className="text-ink">EXCLUIR</strong> ou o e-mail do usuário para confirmar:
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="EXCLUIR"
                className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="cursor-pointer rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  saving ||
                  (deleteConfirmText.trim().toLowerCase() !== 'excluir' &&
                    deleteConfirmText.trim().toLowerCase() !== deleteTarget.email.toLowerCase())
                }
                onClick={() => void handleConfirmDelete()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-45"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Excluir definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Ativação Direta por UID do Firebase Auth (sem senha hardcoded) */}
      {manualActivateTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 p-4 backdrop-blur-xs"
          onClick={() => setManualActivateTarget(null)}
        >
          <form
            onSubmit={handleConfirmManualActivate}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-md space-y-4 rounded-2xl border p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3">
              <div>
                <h4 className="font-display text-sm font-bold text-ink">
                  Ativar Perfil na Nuvem por UID
                </h4>
                <p className="mt-1 text-[11px] text-ink-muted">
                  Cria/atualiza <code className="font-mono">/staff_profiles/{'{uid}'}</code> para{' '}
                  <strong className="text-ink">{manualActivateTarget.invite.name}</strong> sem alterar nem exigir senha.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualActivateTarget(null)}
                className="cursor-pointer rounded-lg p-1 text-ink-muted hover:bg-surface-neutral hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {manualActivateTarget.error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-800 dark:text-red-200"
              >
                {manualActivateTarget.error}
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                UID do usuário no Firebase Auth *
              </label>
              <input
                type="text"
                required
                value={manualActivateTarget.uid}
                onChange={(e) =>
                  setManualActivateTarget((prev) =>
                    prev ? { ...prev, uid: e.target.value.trim(), error: null } : prev
                  )
                }
                placeholder="Ex.: Kzhjoa9NujZnyV9LL1Wy6SAbUaI3"
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
              />
              <p className="mt-1 text-[10px] text-ink-muted">
                Perfil: <strong>{ROLE_LABELS[manualActivateTarget.invite.role]}</strong> · Unidade(s):{' '}
                <strong>
                  {formatStaffUnitsBadgeLabel({
                    role: manualActivateTarget.invite.role,
                    unidades: manualActivateTarget.invite.unidades,
                    unidade: manualActivateTarget.invite.unidade,
                  })}
                </strong>
              </p>
            </div>

            <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
              <button
                type="button"
                onClick={() => setManualActivateTarget(null)}
                className="cursor-pointer rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !manualActivateTarget.uid.trim()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Vincular e Ativar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
