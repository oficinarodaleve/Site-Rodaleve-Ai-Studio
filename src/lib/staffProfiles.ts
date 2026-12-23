import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { UserRole } from '../types.ts';
import { auth, firestore } from './firebase.ts';

export const BOOTSTRAPPED_ADMIN_EMAILS: readonly string[] = [
  'lazarovictor.rodaleve@gmail.com',
  'admin@rodaleve.com.br',
];

export type StaffRole = 'superadmin' | 'admin' | 'gestor' | 'consultant';

export interface StaffProfileDoc {
  uid: string;
  email: string;
  name: string;
  role: StaffRole;
  active: boolean;
  linkedUids?: string[];
  authProviders?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface StaffInviteDoc {
  email: string;
  name: string;
  role: StaffRole;
  active: boolean;
  linkedUids?: string[];
  authProviders?: string[];
  createdByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export function normalizeStaffEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

export function isValidStaffEmail(email?: string | null): boolean {
  const norm = normalizeStaffEmail(email);
  return Boolean(norm && norm.length <= 180 && /^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/.test(norm));
}

export function hasFirebaseStaffSession(user: FirebaseUser | null | undefined = auth.currentUser): boolean {
  return Boolean(user && user.uid && user.email && user.email.trim().length >= 3);
}

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  const norm = normalizeStaffEmail(email);
  return Boolean(norm && BOOTSTRAPPED_ADMIN_EMAILS.includes(norm));
}

export function isGestorOrAdminRole(role?: UserRole | string | null): boolean {
  const norm = String(role || '').trim().toLowerCase();
  return norm === 'superadmin' || norm === 'admin' || norm === 'gestor';
}

export function isAdminRole(role?: UserRole | string | null): boolean {
  const norm = String(role || '').trim().toLowerCase();
  return norm === 'superadmin' || norm === 'admin';
}

export function isAuthorizedStaffRole(role?: UserRole | string | null): boolean {
  const norm = String(role || '').trim().toLowerCase();
  return norm === 'superadmin' || norm === 'admin' || norm === 'gestor' || norm === 'consultant';
}

function sanitizeRole(raw: unknown): StaffRole {
  if (raw === 'superadmin' || raw === 'admin' || raw === 'gestor' || raw === 'consultant') {
    return raw;
  }
  return 'consultant';
}

function toStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .map((v) => String(v || '').trim())
        .filter(Boolean)
        .slice(0, 10)
    )
  );
}

function extractUserProviderIds(fbUser: FirebaseUser): string[] {
  const raw = Array.isArray(fbUser.providerData)
    ? fbUser.providerData.map((p) => p?.providerId || '').filter(Boolean)
    : [];
  if (raw.length === 0 && fbUser.emailVerified) {
    return ['google.com'];
  }
  return Array.from(new Set(raw)).slice(0, 10);
}

function mergeLimitedUnique(existing: string[], additions: string[]): string[] {
  return Array.from(new Set([...existing, ...additions].filter(Boolean))).slice(0, 10);
}

function toIso(val: unknown): string | undefined {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate?: unknown }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function formatFirebaseAuthErrorPtBr(err: unknown, fallbackMessage: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').toLowerCase()
      : '';
  const message = err instanceof Error ? err.message : '';

  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'E-mail ou senha incorretos. Se for seu 1º acesso, clique em "1º acesso — Criar minha senha" ou use "Esqueci minha senha".';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Este e-mail já possui conta vinculada (por exemplo via Google). Entre com Google ou clique em "Esqueci minha senha" para definir sua senha neste mesmo e-mail.';
  }
  if (code === 'auth/weak-password') {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (code === 'auth/invalid-email') {
    return 'Informe um e-mail válido.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas em sequência. Aguarde alguns minutos ou use "Esqueci minha senha".';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Login por E-mail e Senha ainda não está habilitado no Firebase Console (Authentication → Sign-in method → E-mail/senha).';
  }
  if (code === 'auth/user-disabled') {
    return 'Esta conta foi desativada no Firebase Authentication.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Sem conexão com o Firebase Auth no momento. Verifique sua internet e tente novamente.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Login cancelado. Selecione sua conta Google autorizada para continuar.';
  }
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou o pop-up do Google. Permita pop-ups para este site ou entre com E-mail e Senha.';
  }
  return message || fallbackMessage;
}

/**
 * Resolve o perfil RBAC do usuário atualmente autenticado no Firebase Auth (Google ou E-mail/Senha).
 * - E-mails de bootstrap (com emailVerified == true) recebem role 'admin' e garantem /staff_profiles/{uid}.
 * - Demais contas (Google ou E-mail/Senha) precisam estar ativas em /staff_invites/{email} ou /staff_profiles/{uid}.
 * - Unifica vínculo por e-mail normalizado (`linkedUids` e `authProviders`) sem duplicar contas na equipe.
 */
export async function resolveCurrentFirebaseStaffProfile(): Promise<StaffProfileDoc | null> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    return null;
  }

  const email = normalizeStaffEmail(fbUser.email);
  const uid = fbUser.uid;
  const currentProviders = extractUserProviderIds(fbUser);
  const fallbackName = String(fbUser.displayName || email.split('@')[0] || 'Funcionário')
    .trim()
    .slice(0, 120);

  // 1. Admin de bootstrap exige e-mail verificado (login Google) para evitar spoofing
  if (isBootstrappedAdminEmail(email) && fbUser.emailVerified) {
    const profileRef = doc(firestore, 'staff_profiles', uid);
    try {
      const snap = await getDoc(profileRef);
      if (!snap.exists()) {
        await setDoc(profileRef, {
          uid,
          email,
          name: fallbackName,
          role: 'admin',
          active: true,
          linkedUids: [uid],
          authProviders: currentProviders,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const data = snap.data();
        const nextLinkedUids = mergeLimitedUnique(toStringArray(data.linkedUids), [uid]);
        const nextProviders = mergeLimitedUnique(toStringArray(data.authProviders), currentProviders);
        if (
          data.active !== true ||
          !isAdminRole(data.role) ||
          nextLinkedUids.length !== toStringArray(data.linkedUids).length ||
          nextProviders.length !== toStringArray(data.authProviders).length
        ) {
          await updateDoc(profileRef, {
            email,
            name: fallbackName,
            role: data.role === 'superadmin' ? 'superadmin' : 'admin',
            active: true,
            linkedUids: nextLinkedUids,
            authProviders: nextProviders,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // Se regras ainda não tiverem sido publicadas, ainda retorna admin de bootstrap
    }
    return {
      uid,
      email,
      name: fallbackName,
      role: 'admin',
      active: true,
      linkedUids: [uid],
      authProviders: currentProviders,
    };
  }

  // 2. Consulta paralela em /staff_profiles/{uid} e /staff_invites/{email}
  const profileRef = doc(firestore, 'staff_profiles', uid);
  const inviteRef = doc(firestore, 'staff_invites', email);

  const [profileSnapRes, inviteSnapRes] = await Promise.allSettled([
    getDoc(profileRef),
    getDoc(inviteRef),
  ]);

  const profileSnap = profileSnapRes.status === 'fulfilled' ? profileSnapRes.value : null;
  const inviteSnap = inviteSnapRes.status === 'fulfilled' ? inviteSnapRes.value : null;

  const profileExists = Boolean(profileSnap && profileSnap.exists());
  const profileData = profileExists ? profileSnap!.data() : null;
  if (profileData && profileData.active !== true) {
    return null;
  }

  const inviteExists = Boolean(inviteSnap && inviteSnap.exists());
  const inviteData = inviteExists ? inviteSnap!.data() : null;
  if (inviteData && inviteData.active !== true) {
    return null;
  }

  if (inviteData && inviteData.active === true) {
    const inviteRole = sanitizeRole(inviteData.role);
    const inviteName = String(inviteData.name || profileData?.name || fallbackName)
      .trim()
      .slice(0, 120) || fallbackName;
    const mergedLinkedUids = mergeLimitedUnique(
      mergeLimitedUnique(toStringArray(inviteData.linkedUids), toStringArray(profileData?.linkedUids)),
      [uid]
    );
    const mergedProviders = mergeLimitedUnique(
      mergeLimitedUnique(toStringArray(inviteData.authProviders), toStringArray(profileData?.authProviders)),
      currentProviders
    );

    if (!profileExists) {
      await setDoc(profileRef, {
        uid,
        email,
        name: inviteName,
        role: inviteRole,
        active: true,
        linkedUids: mergedLinkedUids,
        authProviders: mergedProviders,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (profileData) {
      const needsProfileSync =
        profileData.role !== inviteRole ||
        profileData.active !== true ||
        mergedLinkedUids.length !== toStringArray(profileData.linkedUids).length ||
        mergedProviders.length !== toStringArray(profileData.authProviders).length;
      if (needsProfileSync) {
        await updateDoc(profileRef, {
          name: inviteName,
          role: inviteRole,
          active: true,
          linkedUids: mergedLinkedUids,
          authProviders: mergedProviders,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }

    const needsInviteLinkUpdate =
      mergedLinkedUids.length !== toStringArray(inviteData.linkedUids).length ||
      mergedProviders.length !== toStringArray(inviteData.authProviders).length;
    if (needsInviteLinkUpdate) {
      await updateDoc(inviteRef, {
        linkedUids: mergedLinkedUids,
        authProviders: mergedProviders,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    return {
      uid,
      email,
      name: inviteName,
      role: inviteRole,
      active: true,
      linkedUids: mergedLinkedUids,
      authProviders: mergedProviders,
      createdAt: toIso(profileData?.createdAt),
      updatedAt: toIso(profileData?.updatedAt),
    };
  }

  if (profileData && profileData.active === true) {
    const mergedLinkedUids = mergeLimitedUnique(toStringArray(profileData.linkedUids), [uid]);
    const mergedProviders = mergeLimitedUnique(toStringArray(profileData.authProviders), currentProviders);
    if (
      mergedLinkedUids.length !== toStringArray(profileData.linkedUids).length ||
      mergedProviders.length !== toStringArray(profileData.authProviders).length
    ) {
      await updateDoc(profileRef, {
        linkedUids: mergedLinkedUids,
        authProviders: mergedProviders,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    return {
      uid,
      email: normalizeStaffEmail(profileData.email || email),
      name: String(profileData.name || fallbackName),
      role: sanitizeRole(profileData.role),
      active: true,
      linkedUids: mergedLinkedUids,
      authProviders: mergedProviders,
      createdAt: toIso(profileData.createdAt),
      updatedAt: toIso(profileData.updatedAt),
    };
  }

  return null;
}

/**
 * Autentica funcionário por E-mail e Senha no Firebase Auth e valida presença ativa na Equipe Autorizada.
 */
export async function signInWithStaffEmailPassword(
  emailRaw: string,
  password: string
): Promise<StaffProfileDoc> {
  const email = normalizeStaffEmail(emailRaw);
  if (!isValidStaffEmail(email)) {
    throw new Error('Informe um e-mail válido.');
  }
  if (!password) {
    throw new Error('Digite sua senha.');
  }

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    throw new Error(formatFirebaseAuthErrorPtBr(err, 'Erro ao entrar com E-mail e Senha.'));
  }

  const profile = await resolveCurrentFirebaseStaffProfile();
  if (!profile) {
    await signOut(auth).catch(() => {});
    throw new Error(
      'Este e-mail não está ativo na Equipe Autorizada (/staff_invites). Peça ao Gestor ou Administrador para autorizá-lo.'
    );
  }

  return profile;
}

/**
 * 1º acesso com E-mail + Senha escolhida pelo próprio funcionário:
 * - O Admin/Gestor cadastra apenas o e-mail e o perfil na Equipe Autorizada (sem senha padrão no código).
 * - O funcionário cria sua própria senha; se o e-mail não estiver autorizado/ativo, exclui imediatamente a conta recém-criada.
 */
export async function activateStaffInviteWithPassword(
  emailRaw: string,
  password: string,
  displayName?: string
): Promise<StaffProfileDoc> {
  const email = normalizeStaffEmail(emailRaw);
  if (!isValidStaffEmail(email)) {
    throw new Error('Informe um e-mail válido.');
  }
  if (password.length < 6) {
    throw new Error('A senha deve ter pelo menos 6 caracteres.');
  }

  let createdUser: FirebaseUser;
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    createdUser = cred.user;
  } catch (err) {
    throw new Error(formatFirebaseAuthErrorPtBr(err, 'Não foi possível criar sua senha de acesso.'));
  }

  if (displayName && displayName.trim()) {
    await updateProfile(createdUser, { displayName: displayName.trim().slice(0, 120) }).catch(() => {});
  }

  const profile = await resolveCurrentFirebaseStaffProfile();
  if (!profile) {
    // Limpeza imediata caso alguém tente ativar um e-mail que não está convidado em /staff_invites
    await createdUser.delete().catch(() => {});
    await signOut(auth).catch(() => {});
    throw new Error(
      'E-mail não encontrado ou suspenso na Equipe Autorizada. Peça ao Gestor ou Administrador para cadastrar seu e-mail antes do 1º acesso.'
    );
  }

  return profile;
}

/**
 * Envia link de redefinição de senha do Firebase Auth para o e-mail informado.
 * Também permite que quem já entrou com Google crie/redefina senha para entrar por E-mail/Senha.
 */
export async function sendStaffPasswordReset(emailRaw: string): Promise<void> {
  const email = normalizeStaffEmail(emailRaw);
  if (!isValidStaffEmail(email)) {
    throw new Error('Informe um e-mail válido para receber o link de redefinição de senha.');
  }
  try {
    auth.languageCode = 'pt-BR';
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    throw new Error(
      formatFirebaseAuthErrorPtBr(err, 'Não foi possível enviar o e-mail de redefinição de senha.')
    );
  }
}

export async function listStaffInvites(): Promise<StaffInviteDoc[]> {
  const snap = await getDocs(collection(firestore, 'staff_invites'));
  const items: StaffInviteDoc[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data();
    items.push({
      email: normalizeStaffEmail(d.email || docSnap.id),
      name: String(d.name || ''),
      role: sanitizeRole(d.role),
      active: d.active === true,
      linkedUids: toStringArray(d.linkedUids),
      authProviders: toStringArray(d.authProviders),
      createdByUid: String(d.createdByUid || ''),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    });
  });
  return items.sort((a, b) => a.email.localeCompare(b.email));
}

export async function listStaffProfiles(): Promise<StaffProfileDoc[]> {
  const snap = await getDocs(collection(firestore, 'staff_profiles'));
  const items: StaffProfileDoc[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data();
    items.push({
      uid: String(d.uid || docSnap.id),
      email: normalizeStaffEmail(d.email),
      name: String(d.name || ''),
      role: sanitizeRole(d.role),
      active: d.active === true,
      linkedUids: toStringArray(d.linkedUids),
      authProviders: toStringArray(d.authProviders),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    });
  });
  return items.sort((a, b) => a.email.localeCompare(b.email));
}

async function syncMatchingProfilesForEmail(
  email: string,
  patch: { role?: StaffRole; active?: boolean; name?: string }
): Promise<void> {
  try {
    const q = query(collection(firestore, 'staff_profiles'), where('email', '==', email));
    const snap = await getDocs(q);
    const updates: Promise<unknown>[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (isBootstrappedAdminEmail(email) || isAdminRole(data.role)) {
        // Nunca rebaixa ou desativa admin de bootstrap automaticamente sem ação explícita no perfil
        if (!patch.role && typeof patch.active !== 'boolean') return;
      }
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.role) payload.role = sanitizeRole(patch.role);
      if (typeof patch.active === 'boolean') payload.active = patch.active;
      if (typeof patch.name === 'string' && patch.name.trim()) {
        payload.name = patch.name.trim().slice(0, 120);
      }
      updates.push(updateDoc(docSnap.ref, payload).catch(() => {}));
    });
    await Promise.all(updates);
  } catch {
    // Fallback silencioso caso não haja índice ou permissão para algum perfil admin
  }
}

export async function upsertStaffInvite(input: {
  email: string;
  name: string;
  role: StaffRole;
  active?: boolean;
  callerRole?: StaffRole | UserRole | null;
}): Promise<StaffInviteDoc> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    throw new Error('Entre com uma conta Firebase autorizada (Google ou E-mail/Senha) para gerenciar funcionários.');
  }
  const email = normalizeStaffEmail(input.email);
  if (!isValidStaffEmail(email)) {
    throw new Error('Informe um e-mail válido.');
  }
  const name = String(input.name || email.split('@')[0]).trim().slice(0, 120);
  const role = sanitizeRole(input.role);
  const active = input.active !== false;

  if (input.callerRole && !isAdminRole(input.callerRole) && isAdminRole(role)) {
    throw new Error('Apenas Administradores podem conceder perfil de Administrador.');
  }

  const ref = doc(firestore, 'staff_invites', email);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    await updateDoc(ref, {
      name,
      role,
      active,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(ref, {
      email,
      name,
      role,
      active,
      createdByUid: fbUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await syncMatchingProfilesForEmail(email, { name, role, active });

  return {
    email,
    name,
    role,
    active,
    createdByUid: fbUser.uid,
  };
}

export async function deleteStaffInvite(emailRaw: string): Promise<void> {
  const email = normalizeStaffEmail(emailRaw);
  if (!email) return;
  await deleteDoc(doc(firestore, 'staff_invites', email));
}

export async function updateStaffProfileRoleOrStatus(
  uid: string,
  patch: { role?: StaffRole; active?: boolean; name?: string },
  options?: { email?: string; callerRole?: StaffRole | UserRole | null }
): Promise<void> {
  if (options?.callerRole && !isAdminRole(options.callerRole) && patch.role && isAdminRole(patch.role)) {
    throw new Error('Apenas Administradores podem promover um usuário para Administrador.');
  }

  const ref = doc(firestore, 'staff_profiles', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.role) payload.role = sanitizeRole(patch.role);
  if (typeof patch.active === 'boolean') payload.active = patch.active;
  if (typeof patch.name === 'string' && patch.name.trim()) {
    payload.name = patch.name.trim().slice(0, 120);
  }
  await updateDoc(ref, payload);

  const normEmail = normalizeStaffEmail(options?.email);
  if (normEmail && isValidStaffEmail(normEmail)) {
    const inviteRef = doc(firestore, 'staff_invites', normEmail);
    const inviteSnap = await getDoc(inviteRef).catch(() => null);
    if (inviteSnap?.exists()) {
      const invPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.role) invPatch.role = sanitizeRole(patch.role);
      if (typeof patch.active === 'boolean') invPatch.active = patch.active;
      if (typeof patch.name === 'string' && patch.name.trim()) {
        invPatch.name = patch.name.trim().slice(0, 120);
      }
      await updateDoc(inviteRef, invPatch).catch(() => {});
    }
  }
}
