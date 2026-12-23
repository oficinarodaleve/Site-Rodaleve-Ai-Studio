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
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { UserRole } from '../types.ts';
import { auth, firestore } from './firebase.ts';
import { parseMicroworkAliasesInput } from '../utils/consultantScope.ts';
import {
  enqueueOfflineMutation,
  isOfflineOrQuotaError,
} from './offlineMutationQueue.ts';

export const BOOTSTRAPPED_ADMIN_EMAILS: readonly string[] = [
  'lazarovictor.rodaleve@gmail.com',
  'admin@rodaleve.com.br',
];

export type StaffRole = 'superadmin' | 'admin' | 'gestor' | 'consultant';

export interface StaffProfileDoc {
  uid: string;
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  whatsapp?: string;
  username?: string;
  photoDataUrl?: string;
  role: StaffRole;
  active: boolean;
  linkedUids?: string[];
  authProviders?: string[];
  microworkAliases?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface StaffInviteDoc {
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  whatsapp?: string;
  username?: string;
  photoDataUrl?: string;
  role: StaffRole;
  active: boolean;
  linkedUids?: string[];
  authProviders?: string[];
  microworkAliases?: string[];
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

const MAX_PROFILE_PHOTO_SIDE_PX = 256;
const MAX_PROFILE_PHOTO_DATA_URL_BYTES = 180_000;

export function sanitizeStaffUsername(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 80);
}

export function composeStaffFullName(firstName?: string, lastName?: string, fallback?: string): string {
  const full = [String(firstName || '').trim(), String(lastName || '').trim()].filter(Boolean).join(' ');
  return (full || String(fallback || '').trim() || 'Funcionário').slice(0, 120);
}

export function splitStaffNameParts(fullName?: string): { firstName: string; lastName: string } {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0].slice(0, 80), lastName: '' };
  return { firstName: parts[0].slice(0, 80), lastName: parts.slice(1).join(' ').slice(0, 80) };
}

function sanitizeSafePhotoDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed) &&
    trimmed.length <= MAX_PROFILE_PHOTO_DATA_URL_BYTES
  ) {
    return trimmed;
  }
  return '';
}

export function compressStaffPhotoFile(file: File): Promise<
  | { ok: true; dataUrl: string }
  | { ok: false; error: string }
> {
  return new Promise((resolve) => {
    const lowerType = (file.type || '').toLowerCase();
    const lowerName = file.name.toLowerCase();
    const validExt = /\.(png|jpe?g|webp|gif)$/i.test(lowerName);
    if ((lowerType && !/^image\/(png|jpeg|jpg|webp|gif)$/.test(lowerType)) || (!lowerType && !validExt)) {
      resolve({ ok: false, error: 'Escolha uma foto em PNG, JPG, WebP ou GIF.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      resolve({ ok: false, error: 'A imagem original deve ter no máximo 5 MB.' });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => resolve({ ok: false, error: 'Não foi possível ler o arquivo de foto.' });
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        resolve({ ok: false, error: 'Arquivo de imagem vazio.' });
        return;
      }
      const img = new Image();
      img.onerror = () => resolve({ ok: false, error: 'Formato de imagem não suportado pelo navegador.' });
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve({ ok: false, error: 'Dimensões inválidas da imagem.' });
          return;
        }
        const scale = Math.min(1, MAX_PROFILE_PHOTO_SIDE_PX / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ ok: false, error: 'Não foi possível processar a imagem neste navegador.' });
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let dataUrl = canvas.toDataURL('image/webp', 0.85);
        if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > MAX_PROFILE_PHOTO_DATA_URL_BYTES) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (dataUrl.length > MAX_PROFILE_PHOTO_DATA_URL_BYTES) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        }
        if (dataUrl.length > MAX_PROFILE_PHOTO_DATA_URL_BYTES) {
          resolve({ ok: false, error: 'Foto muito grande após compressão. Escolha uma imagem menor.' });
          return;
        }
        resolve({ ok: true, dataUrl });
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function decodeStaffProfileDoc(uidFallback: string, d: Record<string, unknown>): StaffProfileDoc {
  const email = normalizeStaffEmail(typeof d.email === 'string' ? d.email : '');
  const rawName = String(d.name || email.split('@')[0] || 'Funcionário').trim().slice(0, 120);
  const split = splitStaffNameParts(rawName);
  const firstName = typeof d.firstName === 'string' && d.firstName.trim() ? d.firstName.trim().slice(0, 80) : split.firstName;
  const lastName = typeof d.lastName === 'string' ? d.lastName.trim().slice(0, 80) : split.lastName;
  return {
    uid: String(d.uid || uidFallback),
    email,
    name: composeStaffFullName(firstName, lastName, rawName),
    firstName,
    lastName,
    whatsapp: typeof d.whatsapp === 'string' ? d.whatsapp.trim().slice(0, 40) : '',
    username: typeof d.username === 'string' ? sanitizeStaffUsername(d.username) : '',
    photoDataUrl: sanitizeSafePhotoDataUrl(d.photoDataUrl),
    role: sanitizeRole(d.role),
    active: d.active === true,
    linkedUids: toStringArray(d.linkedUids),
    authProviders: toStringArray(d.authProviders),
    microworkAliases: parseMicroworkAliasesInput(Array.isArray(d.microworkAliases) ? d.microworkAliases.map(String) : []),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

function decodeStaffInviteDoc(emailFallback: string, d: Record<string, unknown>): StaffInviteDoc {
  const email = normalizeStaffEmail(typeof d.email === 'string' ? d.email : emailFallback);
  const rawName = String(d.name || email.split('@')[0] || 'Funcionário').trim().slice(0, 120);
  const split = splitStaffNameParts(rawName);
  const firstName = typeof d.firstName === 'string' && d.firstName.trim() ? d.firstName.trim().slice(0, 80) : split.firstName;
  const lastName = typeof d.lastName === 'string' ? d.lastName.trim().slice(0, 80) : split.lastName;
  return {
    email,
    name: composeStaffFullName(firstName, lastName, rawName),
    firstName,
    lastName,
    whatsapp: typeof d.whatsapp === 'string' ? d.whatsapp.trim().slice(0, 40) : '',
    username: typeof d.username === 'string' ? sanitizeStaffUsername(d.username) : '',
    photoDataUrl: sanitizeSafePhotoDataUrl(d.photoDataUrl),
    role: sanitizeRole(d.role),
    active: d.active === true,
    linkedUids: toStringArray(d.linkedUids),
    authProviders: toStringArray(d.authProviders),
    microworkAliases: parseMicroworkAliasesInput(Array.isArray(d.microworkAliases) ? d.microworkAliases.map(String) : []),
    createdByUid: String(d.createdByUid || ''),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export function findMatchingStaffProfile(
  profiles: StaffProfileDoc[],
  ref: { uid?: string | null; email?: string | null; username?: string | null; name?: string | null }
): StaffProfileDoc | null {
  if (!profiles.length) return null;
  if (ref.uid) {
    const byUid = profiles.find((p) => p.uid === ref.uid || p.linkedUids?.includes(ref.uid!));
    if (byUid) return byUid;
  }
  const emailNorm = normalizeStaffEmail(ref.email);
  if (emailNorm) {
    const byEmail = profiles.find((p) => normalizeStaffEmail(p.email) === emailNorm);
    if (byEmail) return byEmail;
  }
  const usernameNorm = sanitizeStaffUsername(ref.username);
  if (usernameNorm) {
    const byUsername = profiles.find(
      (p) =>
        sanitizeStaffUsername(p.username) === usernameNorm ||
        sanitizeStaffUsername(p.email.split('@')[0]) === usernameNorm
    );
    if (byUsername) return byUsername;
  }
  const nameNorm = String(ref.name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (nameNorm) {
    const byName = profiles.find((p) => {
      const pName = p.name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return pName === nameNorm || (nameNorm.length >= 5 && (pName.startsWith(nameNorm) || nameNorm.startsWith(pName)));
    });
    if (byName) return byName;
  }
  return null;
}

export function subscribeStaffProfiles(
  onData: (profiles: StaffProfileDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!hasFirebaseStaffSession(auth.currentUser)) {
    return () => {};
  }
  const q = query(collection(firestore, 'staff_profiles'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: StaffProfileDoc[] = [];
      snapshot.forEach((docSnap) => {
        list.push(decodeStaffProfileDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
      });
      onData(list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
    },
    (error) => {
      onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  );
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
    let resolvedDoc: StaffProfileDoc | null = null;
    try {
      const snap = await getDoc(profileRef);
      if (!snap.exists()) {
        const split = splitStaffNameParts(fallbackName);
        await setDoc(profileRef, {
          uid,
          email,
          name: fallbackName,
          firstName: split.firstName,
          lastName: split.lastName,
          role: 'admin',
          active: true,
          linkedUids: [uid],
          authProviders: currentProviders,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const data = snap.data() as Record<string, unknown>;
        resolvedDoc = decodeStaffProfileDoc(uid, data);
        const nextLinkedUids = mergeLimitedUnique(toStringArray(data.linkedUids), [uid]);
        const nextProviders = mergeLimitedUnique(toStringArray(data.authProviders), currentProviders);
        if (
          data.active !== true ||
          !isAdminRole(typeof data.role === 'string' ? data.role : undefined) ||
          nextLinkedUids.length !== toStringArray(data.linkedUids).length ||
          nextProviders.length !== toStringArray(data.authProviders).length
        ) {
          await updateDoc(profileRef, {
            email,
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
    return resolvedDoc || {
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

    const mergedFirstName = String(profileData?.firstName || inviteData.firstName || splitStaffNameParts(inviteName).firstName).trim().slice(0, 80);
    const mergedLastName = String(profileData?.lastName || inviteData.lastName || splitStaffNameParts(inviteName).lastName).trim().slice(0, 80);
    const mergedWhatsapp = String(profileData?.whatsapp || inviteData.whatsapp || '').trim().slice(0, 40);
    const mergedUsername = sanitizeStaffUsername(String(profileData?.username || inviteData.username || ''));
    const mergedPhoto = sanitizeSafePhotoDataUrl(profileData?.photoDataUrl || inviteData.photoDataUrl || '');
    const mergedAliases = parseMicroworkAliasesInput([
      ...(Array.isArray(inviteData.microworkAliases) ? inviteData.microworkAliases.map(String) : []),
      ...(Array.isArray(profileData?.microworkAliases) ? profileData.microworkAliases.map(String) : []),
    ]);

    if (!profileExists) {
      await setDoc(profileRef, {
        uid,
        email,
        name: composeStaffFullName(mergedFirstName, mergedLastName, inviteName),
        firstName: mergedFirstName,
        lastName: mergedLastName,
        whatsapp: mergedWhatsapp,
        username: mergedUsername,
        photoDataUrl: mergedPhoto,
        role: inviteRole,
        active: true,
        linkedUids: mergedLinkedUids,
        authProviders: mergedProviders,
        microworkAliases: mergedAliases,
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
      name: composeStaffFullName(mergedFirstName, mergedLastName, inviteName),
      firstName: mergedFirstName,
      lastName: mergedLastName,
      whatsapp: mergedWhatsapp,
      username: mergedUsername,
      photoDataUrl: mergedPhoto,
      role: inviteRole,
      active: true,
      linkedUids: mergedLinkedUids,
      authProviders: mergedProviders,
      microworkAliases: mergedAliases,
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
    const decoded = decodeStaffProfileDoc(uid, profileData as Record<string, unknown>);
    return {
      ...decoded,
      email: decoded.email || email,
      linkedUids: mergedLinkedUids,
      authProviders: mergedProviders,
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
    items.push(decodeStaffInviteDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
  });
  return items.sort((a, b) => a.email.localeCompare(b.email));
}

export async function listStaffProfiles(): Promise<StaffProfileDoc[]> {
  const snap = await getDocs(collection(firestore, 'staff_profiles'));
  const items: StaffProfileDoc[] = [];
  snap.forEach((docSnap) => {
    items.push(decodeStaffProfileDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
  });
  return items.sort((a, b) => a.email.localeCompare(b.email));
}

export interface StaffDetailsPatch {
  name?: string;
  firstName?: string;
  lastName?: string;
  whatsapp?: string;
  username?: string;
  photoDataUrl?: string;
  microworkAliases?: string[];
  role?: StaffRole;
  active?: boolean;
}

async function syncMatchingProfilesForEmail(
  email: string,
  patch: StaffDetailsPatch
): Promise<void> {
  try {
    const q = query(collection(firestore, 'staff_profiles'), where('email', '==', email));
    const snap = await getDocs(q);
    const updates: Promise<unknown>[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (!isBootstrappedAdminEmail(email) && !isAdminRole(data.role)) {
        if (patch.role) payload.role = sanitizeRole(patch.role);
        if (typeof patch.active === 'boolean') payload.active = patch.active;
      }
      if (typeof patch.name === 'string' && patch.name.trim()) {
        payload.name = patch.name.trim().slice(0, 120);
      }
      if (typeof patch.firstName === 'string') payload.firstName = patch.firstName.trim().slice(0, 80);
      if (typeof patch.lastName === 'string') payload.lastName = patch.lastName.trim().slice(0, 80);
      if (typeof patch.whatsapp === 'string') payload.whatsapp = patch.whatsapp.trim().slice(0, 40);
      if (typeof patch.username === 'string') payload.username = sanitizeStaffUsername(patch.username);
      if (typeof patch.photoDataUrl === 'string') payload.photoDataUrl = sanitizeSafePhotoDataUrl(patch.photoDataUrl);
      if (patch.microworkAliases !== undefined) {
        payload.microworkAliases = parseMicroworkAliasesInput(patch.microworkAliases);
      }
      if (Object.keys(payload).length > 1) {
        updates.push(updateDoc(docSnap.ref, payload).catch(() => {}));
      }
    });
    await Promise.all(updates);
  } catch {
    // Fallback silencioso caso não haja índice ou permissão para algum perfil admin
  }
}

export async function upsertStaffInvite(input: {
  email: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  whatsapp?: string;
  username?: string;
  photoDataUrl?: string;
  microworkAliases?: string[];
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
  const rawFallback = String(input.name || email.split('@')[0]).trim().slice(0, 120);
  const split = splitStaffNameParts(rawFallback);
  const firstName = (input.firstName !== undefined ? input.firstName.trim() : split.firstName).slice(0, 80);
  const lastName = (input.lastName !== undefined ? input.lastName.trim() : split.lastName).slice(0, 80);
  const name = composeStaffFullName(firstName, lastName, rawFallback);
  const whatsapp = String(input.whatsapp || '').trim().slice(0, 40);
  const username = sanitizeStaffUsername(input.username);
  const photoDataUrl = sanitizeSafePhotoDataUrl(input.photoDataUrl);
  const microworkAliases =
    input.microworkAliases !== undefined
      ? parseMicroworkAliasesInput(input.microworkAliases)
      : undefined;
  const role = sanitizeRole(input.role);
  const active = input.active !== false;

  if (input.callerRole && !isAdminRole(input.callerRole) && isAdminRole(role)) {
    throw new Error('Apenas Administradores podem conceder perfil de Administrador.');
  }

  try {
    const ref = doc(firestore, 'staff_invites', email);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const patchPayload: Record<string, unknown> = {
        name,
        firstName,
        lastName,
        whatsapp,
        username,
        role,
        active,
        updatedAt: serverTimestamp(),
      };
      if (input.photoDataUrl !== undefined) {
        patchPayload.photoDataUrl = photoDataUrl;
      }
      if (microworkAliases !== undefined) {
        patchPayload.microworkAliases = microworkAliases;
      }
      await updateDoc(ref, patchPayload);
    } else {
      await setDoc(ref, {
        email,
        name,
        firstName,
        lastName,
        whatsapp,
        username,
        photoDataUrl,
        microworkAliases: microworkAliases || [],
        role,
        active,
        createdByUid: fbUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await syncMatchingProfilesForEmail(email, {
      name,
      firstName,
      lastName,
      whatsapp,
      username,
      ...(input.photoDataUrl !== undefined ? { photoDataUrl } : {}),
      ...(microworkAliases !== undefined ? { microworkAliases } : {}),
      role,
      active,
    });
  } catch (err) {
    if (isOfflineOrQuotaError(err)) {
      enqueueOfflineMutation({
        entityType: 'staff_invite',
        entityId: email,
        label: `Convite/Perfil: ${name} (${email})`,
        action: 'upsert',
        payload: {
          email,
          name,
          firstName,
          lastName,
          whatsapp,
          username,
          ...(input.photoDataUrl !== undefined ? { photoDataUrl } : {}),
          ...(microworkAliases !== undefined ? { microworkAliases } : {}),
          role,
          active,
          createdByUid: fbUser.uid,
        },
        baseUpdatedAt: null,
        actor: {
          uid: fbUser.uid,
          name: fbUser.displayName || fbUser.email || 'Equipe',
          email: fbUser.email || '',
        },
        lastError: err instanceof Error ? err.message : String(err),
      });
      throw new Error(
        'Firebase/cota indisponível no momento. A alteração foi colocada na fila "Pendente de sincronização" para envio automático.'
      );
    }
    throw err;
  }

  return {
    email,
    name,
    firstName,
    lastName,
    whatsapp,
    username,
    photoDataUrl,
    microworkAliases: microworkAliases || [],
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

export async function deleteStaffInviteGuarded(params: {
  invite: StaffInviteDoc;
  callerEmail?: string | null;
  callerRole?: StaffRole | UserRole | null;
  allProfiles: StaffProfileDoc[];
  allInvites: StaffInviteDoc[];
}): Promise<void> {
  const targetEmail = normalizeStaffEmail(params.invite.email);
  const callerEmail = normalizeStaffEmail(params.callerEmail);
  if (callerEmail && targetEmail === callerEmail) {
    throw new Error('Você não pode excluir seu próprio acesso.');
  }
  if (isBootstrappedAdminEmail(targetEmail)) {
    throw new Error('Este Administrador principal não pode ser excluído.');
  }
  if (!isAdminRole(params.callerRole) && params.invite.role !== 'consultant') {
    throw new Error('Somente Administradores podem excluir Gestores ou Administradores.');
  }
  if (isAdminRole(params.invite.role) && params.invite.active) {
    const activeAdmins = new Set<string>();
    for (const p of params.allProfiles) {
      if (p.active && isAdminRole(p.role)) activeAdmins.add(normalizeStaffEmail(p.email));
    }
    for (const inv of params.allInvites) {
      if (inv.active && isAdminRole(inv.role)) activeAdmins.add(normalizeStaffEmail(inv.email));
    }
    activeAdmins.delete(targetEmail);
    if (activeAdmins.size === 0) {
      throw new Error('Não é possível excluir o último Administrador ativo do sistema.');
    }
  }
  await deleteDoc(doc(firestore, 'staff_invites', targetEmail));
}

export async function deleteStaffProfileGuarded(params: {
  profile: StaffProfileDoc;
  callerUid?: string | null;
  callerRole?: StaffRole | UserRole | null;
  allProfiles: StaffProfileDoc[];
}): Promise<void> {
  if (params.callerUid && params.profile.uid === params.callerUid) {
    throw new Error('Você não pode excluir a si mesmo.');
  }
  if (isBootstrappedAdminEmail(params.profile.email)) {
    throw new Error('Este Administrador principal não pode ser excluído.');
  }
  if (!isAdminRole(params.callerRole) && params.profile.role !== 'consultant') {
    throw new Error('Somente Administradores podem excluir Gestores ou Administradores.');
  }
  if (isAdminRole(params.profile.role) && params.profile.active) {
    const remainingActiveAdmins = params.allProfiles.filter(
      (p) => p.uid !== params.profile.uid && p.active && isAdminRole(p.role)
    );
    if (remainingActiveAdmins.length === 0) {
      throw new Error('Não é possível excluir o último Administrador ativo do sistema.');
    }
  }
  await deleteDoc(doc(firestore, 'staff_profiles', params.profile.uid));
  const normEmail = normalizeStaffEmail(params.profile.email);
  if (normEmail && isValidStaffEmail(normEmail)) {
    await deleteDoc(doc(firestore, 'staff_invites', normEmail)).catch(() => {});
  }
}

export async function updateStaffProfileRoleOrStatus(
  uid: string,
  patch: StaffDetailsPatch,
  options?: {
    email?: string;
    callerUid?: string | null;
    callerRole?: StaffRole | UserRole | null;
    allProfiles?: StaffProfileDoc[];
    targetProfile?: StaffProfileDoc;
  }
): Promise<void> {
  if (options?.callerRole && !isAdminRole(options.callerRole) && patch.role && isAdminRole(patch.role)) {
    throw new Error('Apenas Administradores podem promover um usuário para Administrador.');
  }
  if (patch.active === false && options?.targetProfile && options?.allProfiles) {
    if (isAdminRole(options.targetProfile.role)) {
      const remainingAdmins = options.allProfiles.filter(
        (p) => p.uid !== uid && p.active && isAdminRole(p.role)
      );
      if (remainingAdmins.length === 0) {
        throw new Error('Não é possível desativar o último Administrador ativo.');
      }
    }
    if (options.callerUid && options.callerUid === uid) {
      throw new Error('Você não pode desativar sua própria conta.');
    }
  }

  const ref = doc(firestore, 'staff_profiles', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.role) payload.role = sanitizeRole(patch.role);
  if (typeof patch.active === 'boolean') payload.active = patch.active;
  if (typeof patch.firstName === 'string') payload.firstName = patch.firstName.trim().slice(0, 80);
  if (typeof patch.lastName === 'string') payload.lastName = patch.lastName.trim().slice(0, 80);
  if (typeof patch.whatsapp === 'string') payload.whatsapp = patch.whatsapp.trim().slice(0, 40);
  if (typeof patch.username === 'string') payload.username = sanitizeStaffUsername(patch.username);
  if (typeof patch.photoDataUrl === 'string') payload.photoDataUrl = sanitizeSafePhotoDataUrl(patch.photoDataUrl);
  if (patch.microworkAliases !== undefined) {
    payload.microworkAliases = parseMicroworkAliasesInput(patch.microworkAliases);
  }
  if (typeof patch.name === 'string' && patch.name.trim()) {
    payload.name = patch.name.trim().slice(0, 120);
  } else if (patch.firstName !== undefined || patch.lastName !== undefined) {
    payload.name = composeStaffFullName(
      patch.firstName ?? options?.targetProfile?.firstName,
      patch.lastName ?? options?.targetProfile?.lastName,
      options?.targetProfile?.name
    );
  }
  try {
    await updateDoc(ref, payload);
  } catch (err) {
    if (isOfflineOrQuotaError(err)) {
      const fbUser = auth.currentUser;
      const serializablePayload: Record<string, unknown> = { ...payload };
      delete serializablePayload.updatedAt;
      enqueueOfflineMutation({
        entityType: 'staff_profile',
        entityId: uid,
        label: `Perfil: ${String(payload.name || options?.targetProfile?.name || options?.email || uid)}`,
        action: 'upsert',
        payload: {
          uid,
          email: options?.email || options?.targetProfile?.email || '',
          ...serializablePayload,
        },
        baseUpdatedAt: options?.targetProfile?.updatedAt || null,
        actor: {
          uid: fbUser?.uid || options?.callerUid || 'local',
          name: fbUser?.displayName || fbUser?.email || 'Equipe',
          email: fbUser?.email || '',
        },
        lastError: err instanceof Error ? err.message : String(err),
      });
      throw new Error(
        'Firebase/cota indisponível. A edição do perfil ficou em "Pendente de sincronização" para envio automático.'
      );
    }
    throw err;
  }

  const normEmail = normalizeStaffEmail(options?.email);
  if (normEmail && isValidStaffEmail(normEmail)) {
    const inviteRef = doc(firestore, 'staff_invites', normEmail);
    const inviteSnap = await getDoc(inviteRef).catch(() => null);
    if (inviteSnap?.exists()) {
      const invPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.role) invPatch.role = sanitizeRole(patch.role);
      if (typeof patch.active === 'boolean') invPatch.active = patch.active;
      if (typeof payload.name === 'string') invPatch.name = payload.name;
      if (typeof patch.firstName === 'string') invPatch.firstName = patch.firstName.trim().slice(0, 80);
      if (typeof patch.lastName === 'string') invPatch.lastName = patch.lastName.trim().slice(0, 80);
      if (typeof patch.whatsapp === 'string') invPatch.whatsapp = patch.whatsapp.trim().slice(0, 40);
      if (typeof patch.username === 'string') invPatch.username = sanitizeStaffUsername(patch.username);
      if (typeof patch.photoDataUrl === 'string') invPatch.photoDataUrl = sanitizeSafePhotoDataUrl(patch.photoDataUrl);
      if (patch.microworkAliases !== undefined) {
        invPatch.microworkAliases = parseMicroworkAliasesInput(patch.microworkAliases);
      }
      await updateDoc(inviteRef, invPatch).catch(() => {});
    }
  }
}
