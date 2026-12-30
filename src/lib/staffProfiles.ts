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
import type { ConsultantProfile, UserRole } from '../types.ts';
import { auth, ensureAuthLocalPersistence, firestore } from './firebase.ts';
import { parseMicroworkAliasesInput } from '../utils/consultantScope.ts';
import {
  derivePrimaryUnit,
  deriveStaffUnits,
  normalizeUnitId,
  validateStaffUnitsForRole,
  type UnitId,
} from '../utils/units.ts';
import {
  enqueueOfflineMutation,
  isOfflineOrQuotaError,
  removeOfflineMutation,
  type OfflineMutationItem,
  type OfflineSyncHandler,
} from './offlineMutationQueue.ts';
import {
  deleteStaffPhotoFromCacheSync,
  findCachedStaffPhoto,
  loadAllCachedStaffPhotos,
  loadAllCachedStaffPhotosSync,
  sanitizeStaffPhotoSourceUrl,
  saveStaffPhotoToCacheSync,
  syncStaffTeamPhotosToCacheSync,
} from './staffPhotoCache.ts';

export const BOOTSTRAPPED_ADMIN_EMAILS: readonly string[] = [
  'lazarovictor.rodaleve@gmail.com',
  'admin@rodaleve.com.br',
];

export type StaffRole = 'superadmin' | 'admin' | 'gestor' | 'consultant' | 'mecanico';

export interface StaffProfileDoc {
  uid: string;
  email: string;
  professionalEmail?: string;
  secondaryEmail?: string;
  name: string;
  firstName?: string;
  lastName?: string;
  whatsapp?: string;
  username?: string;
  photoDataUrl?: string;
  jobTitle?: string;
  department?: string;
  role: StaffRole;
  unidade?: UnitId;
  unidades?: UnitId[];
  active: boolean;
  linkedUids?: string[];
  authProviders?: string[];
  microworkAliases?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface StaffInviteDoc {
  email: string;
  professionalEmail?: string;
  secondaryEmail?: string;
  primaryEmail?: string;
  isAliasInvite?: boolean;
  name: string;
  firstName?: string;
  lastName?: string;
  whatsapp?: string;
  username?: string;
  photoDataUrl?: string;
  jobTitle?: string;
  department?: string;
  role: StaffRole;
  unidade?: UnitId;
  unidades?: UnitId[];
  active: boolean;
  linkedUids?: string[];
  authProviders?: string[];
  microworkAliases?: string[];
  createdByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export function normalizeStaffEmail(email?: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function isValidStaffEmail(email?: unknown): boolean {
  const norm = normalizeStaffEmail(email);
  return Boolean(norm && norm.length <= 180 && /^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/.test(norm));
}

export function isGmailAddress(email?: string | null): boolean {
  const norm = normalizeStaffEmail(email);
  return norm.endsWith('@gmail.com') || norm.endsWith('@googlemail.com');
}

export function normalizeDualStaffEmails(input: {
  email?: string | null;
  professionalEmail?: string | null;
  secondaryEmail?: string | null;
}): {
  email: string;
  professionalEmail: string;
  secondaryEmail: string;
} {
  const hasExplicitProf = input.professionalEmail !== undefined && input.professionalEmail !== null;
  const hasExplicitSec = input.secondaryEmail !== undefined && input.secondaryEmail !== null;
  const legacyEmail = normalizeStaffEmail(input.email);

  let professionalEmail = hasExplicitProf ? normalizeStaffEmail(input.professionalEmail) : '';
  let secondaryEmail = hasExplicitSec ? normalizeStaffEmail(input.secondaryEmail) : '';

  if (!hasExplicitProf && !hasExplicitSec && legacyEmail) {
    if (isGmailAddress(legacyEmail)) {
      secondaryEmail = legacyEmail;
    } else {
      professionalEmail = legacyEmail;
    }
  } else if (legacyEmail) {
    // Se apenas um dos campos veio preenchido explicitamente vazio no carregamento antigo,
    // preserva o e-mail legado no slot compatível sem inventar endereço.
    if (!professionalEmail && !secondaryEmail) {
      if (isGmailAddress(legacyEmail)) {
        secondaryEmail = legacyEmail;
      } else {
        professionalEmail = legacyEmail;
      }
    }
  }

  // Evita repetir o mesmo e-mail nos dois slots
  if (professionalEmail && secondaryEmail && professionalEmail === secondaryEmail) {
    secondaryEmail = '';
  }

  const canonical = professionalEmail || secondaryEmail || legacyEmail;
  return {
    email: canonical,
    professionalEmail,
    secondaryEmail,
  };
}

export function getAllStaffEmails(item: {
  email?: string | null;
  professionalEmail?: string | null;
  secondaryEmail?: string | null;
}): string[] {
  return Array.from(
    new Set(
      [
        normalizeStaffEmail(item.email),
        normalizeStaffEmail(item.professionalEmail),
        normalizeStaffEmail(item.secondaryEmail),
      ].filter(Boolean)
    )
  );
}

export function doesStaffItemHaveEmail(
  item: {
    email?: string | null;
    professionalEmail?: string | null;
    secondaryEmail?: string | null;
  },
  emailRaw?: string | null
): boolean {
  const target = normalizeStaffEmail(emailRaw);
  if (!target) return false;
  return getAllStaffEmails(item).includes(target);
}

export function isAliasStaffInvite(invite: {
  email?: string | null;
  primaryEmail?: string | null;
  isAliasInvite?: boolean;
}): boolean {
  if (invite.isAliasInvite !== true) return false;
  const primary = normalizeStaffEmail(invite.primaryEmail);
  const current = normalizeStaffEmail(invite.email);
  return Boolean(primary && current && primary !== current);
}

export function filterCanonicalStaffInvites(invites: StaffInviteDoc[]): StaffInviteDoc[] {
  const byEmail = new Map<string, StaffInviteDoc>();
  const aliases: StaffInviteDoc[] = [];

  for (const inv of invites) {
    const emailNorm = normalizeStaffEmail(inv.email);
    if (!emailNorm) continue;
    if (isAliasStaffInvite(inv)) {
      aliases.push(inv);
    } else {
      byEmail.set(emailNorm, inv);
    }
  }

  // Garante que se um alias apontar para um convite canônico já existente,
  // os 2 e-mails fiquem visíveis no registro canônico sem duplicar card.
  for (const alias of aliases) {
    const primaryKey = normalizeStaffEmail(alias.primaryEmail);
    const canonical = byEmail.get(primaryKey);
    if (canonical) {
      const mergedEmails = normalizeDualStaffEmails({
        email: canonical.email,
        professionalEmail:
          canonical.professionalEmail || alias.professionalEmail || (isGmailAddress(canonical.email) ? '' : canonical.email),
        secondaryEmail:
          canonical.secondaryEmail || alias.secondaryEmail || (isGmailAddress(alias.email) ? alias.email : ''),
      });
      byEmail.set(primaryKey, {
        ...canonical,
        professionalEmail: mergedEmails.professionalEmail,
        secondaryEmail: mergedEmails.secondaryEmail,
        photoDataUrl: sanitizeSafePhotoDataUrl(canonical.photoDataUrl) || sanitizeSafePhotoDataUrl(alias.photoDataUrl),
        linkedUids: mergeLimitedUnique(canonical.linkedUids || [], alias.linkedUids || []),
        authProviders: mergeLimitedUnique(canonical.authProviders || [], alias.authProviders || []),
        microworkAliases:
          (canonical.microworkAliases || []).length > 0
            ? canonical.microworkAliases
            : alias.microworkAliases || [],
      });
    } else {
      // Alias órfão (ex.: cache parcial de consultor que logou com 2º e-mail): promove para exibição única
      const dual = normalizeDualStaffEmails({
        email: primaryKey || alias.email,
        professionalEmail: alias.professionalEmail,
        secondaryEmail: alias.secondaryEmail,
      });
      const fallbackKey = dual.email || normalizeStaffEmail(alias.email);
      if (!byEmail.has(fallbackKey)) {
        byEmail.set(fallbackKey, {
          ...alias,
          email: fallbackKey,
          professionalEmail: dual.professionalEmail,
          secondaryEmail: dual.secondaryEmail,
          isAliasInvite: false,
          primaryEmail: '',
        });
      }
    }
  }

  return Array.from(byEmail.values());
}

export interface StaffEmailConflictResult {
  ok: boolean;
  field?: 'professionalEmail' | 'secondaryEmail' | 'both';
  conflictingEmail?: string;
  conflictingName?: string;
  message?: string;
}

export function validateAndCheckStaffEmailConflict(params: {
  professionalEmail?: string | null;
  secondaryEmail?: string | null;
  profiles: StaffProfileDoc[];
  invites: StaffInviteDoc[];
  excludeUid?: string | null;
  excludeEmails?: Array<string | null | undefined>;
}): StaffEmailConflictResult {
  const profRaw = normalizeStaffEmail(params.professionalEmail);
  const secRaw = normalizeStaffEmail(params.secondaryEmail);

  if (!profRaw && !secRaw) {
    return {
      ok: false,
      field: 'both',
      message: 'Informe pelo menos um e-mail válido (profissional/Microwork ou Gmail/pessoal).',
    };
  }
  if (profRaw && !isValidStaffEmail(profRaw)) {
    return {
      ok: false,
      field: 'professionalEmail',
      conflictingEmail: profRaw,
      message: 'O e-mail profissional/Microwork informado não possui um formato válido.',
    };
  }
  if (secRaw && !isValidStaffEmail(secRaw)) {
    return {
      ok: false,
      field: 'secondaryEmail',
      conflictingEmail: secRaw,
      message: 'O segundo e-mail (Gmail/pessoal) informado não possui um formato válido.',
    };
  }
  if (profRaw && secRaw && profRaw === secRaw) {
    return {
      ok: false,
      field: 'secondaryEmail',
      conflictingEmail: secRaw,
      message: 'Os dois e-mails não podem ser iguais. Informe um e-mail Gmail/pessoal diferente ou deixe o segundo campo vazio.',
    };
  }

  const excludedEmails = new Set(
    (params.excludeEmails || []).map((e) => normalizeStaffEmail(e)).filter(Boolean)
  );
  const excludeUid = String(params.excludeUid || '').trim();

  const candidates: Array<{ field: 'professionalEmail' | 'secondaryEmail'; email: string }> = [];
  if (profRaw) candidates.push({ field: 'professionalEmail', email: profRaw });
  if (secRaw) candidates.push({ field: 'secondaryEmail', email: secRaw });

  for (const prof of params.profiles) {
    if (excludeUid && prof.uid === excludeUid) continue;
    const profEmails = getAllStaffEmails(prof);
    if (profEmails.some((e) => excludedEmails.has(e))) continue;
    for (const c of candidates) {
      if (profEmails.includes(c.email)) {
        return {
          ok: false,
          field: c.field,
          conflictingEmail: c.email,
          conflictingName: prof.name || prof.email,
          message: `O e-mail "${c.email}" já está vinculado a outro usuário (${prof.name || prof.email}). Não é permitido duplicar e-mail entre perfis diferentes.`,
        };
      }
    }
  }

  for (const inv of filterCanonicalStaffInvites(params.invites)) {
    const invEmails = getAllStaffEmails(inv);
    if (invEmails.some((e) => excludedEmails.has(e))) continue;
    for (const c of candidates) {
      if (invEmails.includes(c.email)) {
        return {
          ok: false,
          field: c.field,
          conflictingEmail: c.email,
          conflictingName: inv.name || inv.email,
          message: `O e-mail "${c.email}" já está cadastrado em outro perfil (${inv.name || inv.email}). Não é permitido duplicar e-mail entre perfis diferentes.`,
        };
      }
    }
  }

  return { ok: true };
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

export function isMecanicoRole(role?: UserRole | string | null): boolean {
  const norm = String(role || '').trim().toLowerCase();
  return norm === 'mecanico';
}

export function isAuthorizedStaffRole(role?: UserRole | string | null): boolean {
  const norm = String(role || '').trim().toLowerCase();
  return norm === 'superadmin' || norm === 'admin' || norm === 'gestor' || norm === 'consultant';
}

export function isReportViewerRole(role?: UserRole | string | null): boolean {
  return isAuthorizedStaffRole(role) || isMecanicoRole(role);
}

function sanitizeRole(raw: unknown): StaffRole {
  if (
    raw === 'superadmin' ||
    raw === 'admin' ||
    raw === 'gestor' ||
    raw === 'consultant' ||
    raw === 'mecanico'
  ) {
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
  return sanitizeStaffPhotoSourceUrl(raw);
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
  const rawEmail = normalizeStaffEmail(typeof d.email === 'string' ? d.email : '');
  const dual = normalizeDualStaffEmails({
    email: rawEmail,
    professionalEmail: typeof d.professionalEmail === 'string' ? d.professionalEmail : undefined,
    secondaryEmail: typeof d.secondaryEmail === 'string' ? d.secondaryEmail : undefined,
  });
  const email = rawEmail || dual.email;
  const rawName = String(d.name || email.split('@')[0] || 'Funcionário').trim().slice(0, 120);
  const split = splitStaffNameParts(rawName);
  const firstName = typeof d.firstName === 'string' && d.firstName.trim() ? d.firstName.trim().slice(0, 80) : split.firstName;
  const lastName = typeof d.lastName === 'string' ? d.lastName.trim().slice(0, 80) : split.lastName;
  const jobTitle =
    typeof d.jobTitle === 'string'
      ? d.jobTitle.trim().slice(0, 80)
      : typeof d.cargo === 'string'
        ? d.cargo.trim().slice(0, 80)
        : '';
  const department =
    typeof d.department === 'string'
      ? d.department.trim().slice(0, 80)
      : typeof d.area === 'string'
        ? d.area.trim().slice(0, 80)
        : typeof d.setor === 'string'
          ? d.setor.trim().slice(0, 80)
          : '';
  return {
    uid: String(d.uid || uidFallback),
    email,
    professionalEmail: dual.professionalEmail,
    secondaryEmail: dual.secondaryEmail,
    name: composeStaffFullName(firstName, lastName, rawName),
    firstName,
    lastName,
    whatsapp: typeof d.whatsapp === 'string' ? d.whatsapp.trim().slice(0, 40) : '',
    username: typeof d.username === 'string' ? sanitizeStaffUsername(d.username) : '',
    photoDataUrl: sanitizeSafePhotoDataUrl(d.photoDataUrl),
    jobTitle,
    department,
    role: sanitizeRole(d.role),
    unidade: normalizeUnitId(d.unidade ?? d.unit),
    unidades: deriveStaffUnits({
      unidades: d.unidades,
      unidade: d.unidade,
      unit: d.unit,
      preserveEmpty: Array.isArray(d.unidades),
    }),
    active: d.active === true,
    linkedUids: toStringArray(d.linkedUids),
    authProviders: toStringArray(d.authProviders),
    microworkAliases: parseMicroworkAliasesInput(Array.isArray(d.microworkAliases) ? d.microworkAliases.map(String) : []),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

function decodeStaffInviteDoc(emailFallback: string, d: Record<string, unknown>): StaffInviteDoc {
  const rawEmail = normalizeStaffEmail(typeof d.email === 'string' ? d.email : emailFallback);
  const primaryEmail = normalizeStaffEmail(typeof d.primaryEmail === 'string' ? d.primaryEmail : '');
  const isAliasInvite = d.isAliasInvite === true && Boolean(primaryEmail && primaryEmail !== rawEmail);
  const dual = normalizeDualStaffEmails({
    email: isAliasInvite ? primaryEmail : rawEmail,
    professionalEmail: typeof d.professionalEmail === 'string' ? d.professionalEmail : undefined,
    secondaryEmail: typeof d.secondaryEmail === 'string' ? d.secondaryEmail : undefined,
  });
  const rawName = String(d.name || rawEmail.split('@')[0] || 'Funcionário').trim().slice(0, 120);
  const split = splitStaffNameParts(rawName);
  const firstName = typeof d.firstName === 'string' && d.firstName.trim() ? d.firstName.trim().slice(0, 80) : split.firstName;
  const lastName = typeof d.lastName === 'string' ? d.lastName.trim().slice(0, 80) : split.lastName;
  const jobTitle =
    typeof d.jobTitle === 'string'
      ? d.jobTitle.trim().slice(0, 80)
      : typeof d.cargo === 'string'
        ? d.cargo.trim().slice(0, 80)
        : '';
  const department =
    typeof d.department === 'string'
      ? d.department.trim().slice(0, 80)
      : typeof d.area === 'string'
        ? d.area.trim().slice(0, 80)
        : typeof d.setor === 'string'
          ? d.setor.trim().slice(0, 80)
          : '';
  return {
    email: rawEmail,
    professionalEmail: dual.professionalEmail,
    secondaryEmail: dual.secondaryEmail,
    ...(primaryEmail ? { primaryEmail } : {}),
    ...(isAliasInvite ? { isAliasInvite: true } : {}),
    name: composeStaffFullName(firstName, lastName, rawName),
    firstName,
    lastName,
    whatsapp: typeof d.whatsapp === 'string' ? d.whatsapp.trim().slice(0, 40) : '',
    username: typeof d.username === 'string' ? sanitizeStaffUsername(d.username) : '',
    photoDataUrl: sanitizeSafePhotoDataUrl(d.photoDataUrl),
    jobTitle,
    department,
    role: sanitizeRole(d.role),
    unidade: normalizeUnitId(d.unidade ?? d.unit),
    unidades: deriveStaffUnits({
      unidades: d.unidades,
      unidade: d.unidade,
      unit: d.unit,
      preserveEmpty: Array.isArray(d.unidades),
    }),
    active: d.active === true,
    linkedUids: toStringArray(d.linkedUids),
    authProviders: toStringArray(d.authProviders),
    microworkAliases: parseMicroworkAliasesInput(Array.isArray(d.microworkAliases) ? d.microworkAliases.map(String) : []),
    createdByUid: String(d.createdByUid || ''),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export const STAFF_PROFILES_CACHE_KEY = 'rodaleve_team_profiles_cache_v1';
export const STAFF_INVITES_CACHE_KEY = 'rodaleve_team_invites_cache_v1';
export const STAFF_LEGACY_MIGRATED_KEY = 'rodaleve_team_legacy_migrated_v1';

function normalizePersonKey(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export interface LegacyTeamSeedEntry {
  username: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  role: StaffRole;
  microworkAliases: string[];
}

export const LEGACY_TEAM_SEED_ENTRIES: readonly LegacyTeamSeedEntry[] = [
  {
    username: 'anacaroline',
    firstName: 'Ana',
    lastName: 'Caroline',
    name: 'Ana Caroline',
    email: 'anacaroline@rodaleve.com.br',
    role: 'consultant',
    microworkAliases: ['CAROL', 'ANA CAROLINE'],
  },
  {
    username: 'kailanealmeida',
    firstName: 'Kailane',
    lastName: 'Almeida',
    name: 'Kailane Almeida',
    email: 'kailanealmeida@rodaleve.com.br',
    role: 'consultant',
    microworkAliases: ['KAILANE', 'KAILANE ALMEIDA'],
  },
  {
    username: 'lazarovictor',
    firstName: 'Lazaro',
    lastName: 'Victor',
    name: 'Lazaro Victor',
    email: 'lazarovictor@rodaleve.com.br',
    role: 'consultant',
    microworkAliases: ['LAZARO', 'LAZARO VICTOR'],
  },
  {
    username: 'rafaelsertao',
    firstName: 'Rafael',
    lastName: 'Sertão',
    name: 'Rafael Sertão',
    email: 'rafaelsertao@rodaleve.com.br',
    role: 'gestor',
    microworkAliases: [],
  },
];

export function loadCachedStaffProfiles(): StaffProfileDoc[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STAFF_PROFILES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const photoCache = loadAllCachedStaffPhotosSync();
    return (parsed as StaffProfileDoc[]).map((p) => {
      if (sanitizeSafePhotoDataUrl(p.photoDataUrl)) return p;
      const hit = findCachedStaffPhoto(
        { uid: p.uid, email: p.email, username: p.username, name: p.name },
        photoCache
      );
      return hit?.photoDataUrl ? { ...p, photoDataUrl: hit.photoDataUrl } : p;
    });
  } catch {
    return [];
  }
}

export function saveCachedStaffProfiles(list: StaffProfileDoc[]): void {
  syncStaffTeamPhotosToCacheSync(list);
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STAFF_PROFILES_CACHE_KEY, JSON.stringify(list));
  } catch {
    // Se exceder cota do localStorage com fotos, IndexedDB + staffPhotoCache preservam as fotos
    try {
      const stripped = list.map((p) => ({ ...p, photoDataUrl: '' }));
      localStorage.setItem(STAFF_PROFILES_CACHE_KEY, JSON.stringify(stripped));
    } catch {
      // ignore
    }
  }
}

export function loadCachedStaffInvites(): StaffInviteDoc[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STAFF_INVITES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const photoCache = loadAllCachedStaffPhotosSync();
    return (parsed as StaffInviteDoc[]).map((inv) => {
      if (sanitizeSafePhotoDataUrl(inv.photoDataUrl)) return inv;
      const hit = findCachedStaffPhoto(
        { email: inv.email, username: inv.username, name: inv.name },
        photoCache
      );
      return hit?.photoDataUrl ? { ...inv, photoDataUrl: hit.photoDataUrl } : inv;
    });
  } catch {
    return [];
  }
}

export function saveCachedStaffInvites(list: StaffInviteDoc[]): void {
  syncStaffTeamPhotosToCacheSync(list);
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STAFF_INVITES_CACHE_KEY, JSON.stringify(list));
  } catch {
    try {
      const stripped = list.map((inv) => ({ ...inv, photoDataUrl: '' }));
      localStorage.setItem(STAFF_INVITES_CACHE_KEY, JSON.stringify(stripped));
    } catch {
      // ignore
    }
  }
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
    const byEmail = profiles.find((p) => doesStaffItemHaveEmail(p, emailNorm));
    if (byEmail) return byEmail;
  }
  const usernameNorm = sanitizeStaffUsername(ref.username);
  if (usernameNorm) {
    const byUsername = profiles.find(
      (p) =>
        sanitizeStaffUsername(p.username) === usernameNorm ||
        getAllStaffEmails(p).some((em) => sanitizeStaffUsername(em.split('@')[0]) === usernameNorm) ||
        (p.microworkAliases || []).some((a) => sanitizeStaffUsername(a) === usernameNorm)
    );
    if (byUsername) return byUsername;
  }
  const nameNorm = normalizePersonKey(ref.name);
  if (nameNorm) {
    const byAlias = profiles.find((p) =>
      (p.microworkAliases || []).some((alias) => normalizePersonKey(alias) === nameNorm)
    );
    if (byAlias) return byAlias;

    const byExactName = profiles.find((p) => normalizePersonKey(p.name) === nameNorm);
    if (byExactName) return byExactName;

    if (nameNorm.length >= 4) {
      const byPrefix = profiles.filter((p) => {
        const pName = normalizePersonKey(p.name);
        if (!pName) return false;
        if (pName.startsWith(nameNorm) || nameNorm.startsWith(pName)) return true;
        const tokens = pName.split(' ').filter((t) => t.length >= 4);
        return tokens.some((t) => t === nameNorm || t.startsWith(nameNorm));
      });
      if (byPrefix.length === 1) return byPrefix[0];
      const withPhoto = byPrefix.find((p) => Boolean(sanitizeSafePhotoDataUrl(p.photoDataUrl)));
      if (withPhoto) return withPhoto;
      if (byPrefix.length > 0) return byPrefix[0];
    }
  }
  return null;
}

/**
 * Converte convites (/staff_invites) em perfis virtuais quando o membro ainda não vinculou UID,
 * deduplicando aliases de 2º e-mail para que cada pessoa apareça em UM único card/perfil.
 */
export function combineProfilesWithInvites(
  profiles: StaffProfileDoc[],
  invites: StaffInviteDoc[]
): StaffProfileDoc[] {
  const photoCache = loadAllCachedStaffPhotosSync();
  const resolvePhoto = (item: {
    uid?: string;
    email?: string;
    username?: string;
    name?: string;
    photoDataUrl?: string;
  }) => {
    const direct = sanitizeSafePhotoDataUrl(item.photoDataUrl);
    if (direct) return direct;
    const hit = findCachedStaffPhoto(
      {
        uid: item.uid,
        email: item.email,
        username: item.username,
        name: item.name,
      },
      photoCache
    );
    return hit?.photoDataUrl || '';
  };

  const results: StaffProfileDoc[] = [];
  const emailToIndex = new Map<string, number>();

  const registerEmails = (idx: number, item: { email?: string; professionalEmail?: string; secondaryEmail?: string }) => {
    for (const em of getAllStaffEmails(item)) {
      emailToIndex.set(em, idx);
    }
  };

  for (const p of profiles) {
    const dual = normalizeDualStaffEmails({
      email: p.email,
      professionalEmail: p.professionalEmail,
      secondaryEmail: p.secondaryEmail,
    });
    const normalizedProf: StaffProfileDoc = {
      ...p,
      email: p.email || dual.email,
      professionalEmail: dual.professionalEmail,
      secondaryEmail: dual.secondaryEmail,
      photoDataUrl: resolvePhoto(p),
    };
    const existingIdx = getAllStaffEmails(normalizedProf)
      .map((em) => emailToIndex.get(em))
      .find((idx): idx is number => idx !== undefined);
    if (existingIdx !== undefined) {
      const prev = results[existingIdx];
      const mergedDual = normalizeDualStaffEmails({
        email: prev.email || normalizedProf.email,
        professionalEmail: prev.professionalEmail || normalizedProf.professionalEmail,
        secondaryEmail: prev.secondaryEmail || normalizedProf.secondaryEmail,
      });
      const merged: StaffProfileDoc = {
        ...prev,
        professionalEmail: mergedDual.professionalEmail,
        secondaryEmail: mergedDual.secondaryEmail,
        photoDataUrl: sanitizeSafePhotoDataUrl(prev.photoDataUrl) || normalizedProf.photoDataUrl || '',
        whatsapp: prev.whatsapp || normalizedProf.whatsapp || '',
        username: prev.username || normalizedProf.username || '',
        unidade: prev.unidade || normalizedProf.unidade,
        unidades: Array.isArray(prev.unidades) ? prev.unidades : normalizedProf.unidades,
        linkedUids: mergeLimitedUnique(prev.linkedUids || [], normalizedProf.linkedUids || []),
        authProviders: mergeLimitedUnique(prev.authProviders || [], normalizedProf.authProviders || []),
        microworkAliases:
          (prev.microworkAliases || []).length > 0
            ? prev.microworkAliases
            : normalizedProf.microworkAliases || [],
      };
      results[existingIdx] = merged;
      registerEmails(existingIdx, merged);
    } else {
      const idx = results.push(normalizedProf) - 1;
      registerEmails(idx, normalizedProf);
    }
  }

  for (const inv of filterCanonicalStaffInvites(invites)) {
    const invDual = normalizeDualStaffEmails({
      email: inv.email,
      professionalEmail: inv.professionalEmail,
      secondaryEmail: inv.secondaryEmail,
    });
    const invEmails = getAllStaffEmails({
      email: inv.email,
      professionalEmail: invDual.professionalEmail,
      secondaryEmail: invDual.secondaryEmail,
    });
    const invPhoto = resolvePhoto(inv);
    let existingIdx = invEmails
      .map((em) => emailToIndex.get(em))
      .find((idx): idx is number => idx !== undefined);

    if (existingIdx === undefined && inv.username) {
      const invUser = sanitizeStaffUsername(inv.username);
      const foundByUser = results.findIndex(
        (r) =>
          invUser &&
          sanitizeStaffUsername(r.username) === invUser &&
          !(isAdminRole(r.role) && !isAdminRole(inv.role))
      );
      if (foundByUser >= 0) existingIdx = foundByUser;
    }

    if (existingIdx === undefined) {
      const virtualProfile: StaffProfileDoc = {
        uid: `invite:${inv.username || inv.email}`,
        email: inv.email,
        professionalEmail: invDual.professionalEmail,
        secondaryEmail: invDual.secondaryEmail,
        name: inv.name,
        firstName: inv.firstName,
        lastName: inv.lastName,
        whatsapp: inv.whatsapp,
        username: inv.username,
        photoDataUrl: invPhoto,
        role: inv.role,
        unidade: normalizeUnitId(inv.unidade),
        unidades: deriveStaffUnits({
          unidades: inv.unidades,
          unidade: inv.unidade,
          preserveEmpty: Array.isArray(inv.unidades),
        }),
        active: inv.active,
        linkedUids: inv.linkedUids,
        authProviders: inv.authProviders,
        microworkAliases: inv.microworkAliases,
        createdAt: inv.createdAt,
        updatedAt: inv.updatedAt,
      };
      const idx = results.push(virtualProfile) - 1;
      registerEmails(idx, virtualProfile);
    } else {
      const existing = results[existingIdx];
      const mergedDual = normalizeDualStaffEmails({
        email: existing.email || inv.email,
        professionalEmail: existing.professionalEmail || invDual.professionalEmail,
        secondaryEmail: existing.secondaryEmail || invDual.secondaryEmail,
      });
      const merged: StaffProfileDoc = {
        ...existing,
        professionalEmail: mergedDual.professionalEmail,
        secondaryEmail: mergedDual.secondaryEmail,
        photoDataUrl: sanitizeSafePhotoDataUrl(existing.photoDataUrl) || invPhoto || '',
        whatsapp: existing.whatsapp || inv.whatsapp || '',
        username: existing.username || inv.username || '',
        unidade: existing.unidade || normalizeUnitId(inv.unidade),
        unidades: Array.isArray(inv.unidades)
          ? inv.unidades
          : Array.isArray(existing.unidades)
            ? existing.unidades
            : deriveStaffUnits({ unidade: existing.unidade ?? inv.unidade }),
        linkedUids: mergeLimitedUnique(existing.linkedUids || [], inv.linkedUids || []),
        authProviders: mergeLimitedUnique(existing.authProviders || [], inv.authProviders || []),
        microworkAliases:
          (existing.microworkAliases || []).length > 0
            ? existing.microworkAliases
            : inv.microworkAliases || [],
      };
      results[existingIdx] = merged;
      registerEmails(existingIdx, merged);
    }
  }

  return results.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/**
 * Migra de forma idempotente os consultores/gestores locais (anacaroline, kailanealmeida,
 * lazarovictor, rafaelsertao) e o administrador atual para a lista de Equipe Autorizada,
 * preservando edições existentes, ambos os e-mails e evitando duplicidades.
 */
export function mergeTeamWithLegacyMigration(params: {
  legacyConsultants?: ConsultantProfile[];
  invites: StaffInviteDoc[];
  profiles: StaffProfileDoc[];
  currentAdmin?: { uid?: string; email?: string; name?: string; avatar_url?: string } | null;
}): {
  invites: StaffInviteDoc[];
  profiles: StaffProfileDoc[];
  combinedProfiles: StaffProfileDoc[];
  missingInvitesToSeed: StaffInviteDoc[];
} {
  const nextInvites: StaffInviteDoc[] = filterCanonicalStaffInvites([...params.invites]).map((inv) => {
    const dual = normalizeDualStaffEmails({
      email: inv.email,
      professionalEmail: inv.professionalEmail,
      secondaryEmail: inv.secondaryEmail,
    });
    return {
      ...inv,
      professionalEmail: dual.professionalEmail,
      secondaryEmail: dual.secondaryEmail,
    };
  });
  const nextProfiles: StaffProfileDoc[] = [...params.profiles].map((p) => {
    const dual = normalizeDualStaffEmails({
      email: p.email,
      professionalEmail: p.professionalEmail,
      secondaryEmail: p.secondaryEmail,
    });
    return {
      ...p,
      professionalEmail: dual.professionalEmail,
      secondaryEmail: dual.secondaryEmail,
    };
  });
  const legacyList = params.legacyConsultants || [];
  const missingInvitesToSeed: StaffInviteDoc[] = [];

  const matchesSeed = (
    item: {
      email?: string;
      professionalEmail?: string;
      secondaryEmail?: string;
      username?: string;
      name?: string;
      role?: StaffRole;
    },
    seed: LegacyTeamSeedEntry
  ) => {
    if (doesStaffItemHaveEmail(item, seed.email)) return true;
    const usernameNorm = sanitizeStaffUsername(item.username);
    if (usernameNorm && usernameNorm === seed.username) return true;
    const nameNorm = normalizePersonKey(item.name);
    if (nameNorm && nameNorm === normalizePersonKey(seed.name)) {
      // Evita colisão entre consultor local "lazarovictor" e o Admin "lazarovictor.rodaleve@gmail.com"
      if (seed.username === 'lazarovictor' && isAdminRole(item.role)) {
        return false;
      }
      // Para Rafael Sertão e demais membros, casa mesmo se o perfil foi ajustado para consultor/gestor
      return true;
    }
    return false;
  };

  for (const seed of LEGACY_TEAM_SEED_ENTRIES) {
    const legacyMatch = legacyList.find(
      (c) => sanitizeStaffUsername(c.username) === seed.username
    );
    const splitLegacy = legacyMatch?.display_name
      ? splitStaffNameParts(legacyMatch.display_name)
      : null;
    const firstName =
      legacyMatch?.first_name?.trim() || splitLegacy?.firstName || seed.firstName;
    const lastName =
      legacyMatch?.last_name?.trim() || splitLegacy?.lastName || seed.lastName;
    const fullName = composeStaffFullName(firstName, lastName, seed.name);
    const legacyPhoto = sanitizeSafePhotoDataUrl(legacyMatch?.avatar_url || '');
    const legacyWhatsapp = String(legacyMatch?.whatsapp || '').trim().slice(0, 40);
    const legacyActive = legacyMatch ? legacyMatch.active !== false : true;

    const existingInvIdx = nextInvites.findIndex((inv) => matchesSeed(inv, seed));
    const existingProf = nextProfiles.find((prof) => matchesSeed(prof, seed));

    if (existingInvIdx < 0 && !existingProf) {
      const seedDual = normalizeDualStaffEmails({ email: seed.email });
      const seededInvite: StaffInviteDoc = {
        email: seed.email,
        professionalEmail: seedDual.professionalEmail,
        secondaryEmail: seedDual.secondaryEmail,
        name: fullName,
        firstName,
        lastName,
        whatsapp: legacyWhatsapp,
        username: seed.username,
        photoDataUrl: legacyPhoto,
        role: seed.role,
        active: legacyActive,
        microworkAliases: seed.microworkAliases,
        createdByUid: 'legacy-migration',
      };
      nextInvites.push(seededInvite);
      missingInvitesToSeed.push(seededInvite);
    } else if (existingInvIdx >= 0) {
      const existingInv = nextInvites[existingInvIdx];
      nextInvites[existingInvIdx] = {
        ...existingInv,
        username: existingInv.username || seed.username,
        firstName: existingInv.firstName || firstName,
        lastName: existingInv.lastName || lastName,
        whatsapp: existingInv.whatsapp || legacyWhatsapp,
        photoDataUrl: existingInv.photoDataUrl || legacyPhoto,
        microworkAliases:
          (existingInv.microworkAliases || []).length > 0
            ? existingInv.microworkAliases
            : seed.microworkAliases,
      };
    }
  }

  // Preserva o Administrador atual na visualização mesmo quando offline/429
  const adminEmail = normalizeStaffEmail(
    params.currentAdmin?.email || 'lazarovictor.rodaleve@gmail.com'
  );
  if (
    adminEmail &&
    isValidStaffEmail(adminEmail) &&
    !nextProfiles.some((p) => doesStaffItemHaveEmail(p, adminEmail))
  ) {
    const adminName = String(params.currentAdmin?.name || 'Administrador Rodaleve').trim();
    const parts = splitStaffNameParts(adminName);
    const adminDual = normalizeDualStaffEmails({ email: adminEmail });
    nextProfiles.push({
      uid: params.currentAdmin?.uid || 'admin-local',
      email: adminEmail,
      professionalEmail: adminDual.professionalEmail,
      secondaryEmail: adminDual.secondaryEmail,
      name: adminName,
      firstName: parts.firstName,
      lastName: parts.lastName,
      photoDataUrl: sanitizeSafePhotoDataUrl(params.currentAdmin?.avatar_url || ''),
      role: 'admin',
      active: true,
    });
  }

  const sortedInvites = [...nextInvites].sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR')
  );
  const sortedProfiles = [...nextProfiles].sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR')
  );

  return {
    invites: sortedInvites,
    profiles: sortedProfiles,
    combinedProfiles: combineProfilesWithInvites(sortedProfiles, sortedInvites),
    missingInvitesToSeed,
  };
}

export function subscribeStaffProfiles(
  onData: (profiles: StaffProfileDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  let disposed = false;
  const cachedProfiles = loadCachedStaffProfiles();
  const cachedInvites = loadCachedStaffInvites();
  const initialCombined = combineProfilesWithInvites(cachedProfiles, cachedInvites);
  if (initialCombined.length > 0) {
    onData(initialCombined);
  }

  // Reidrata fotos persistidas em IndexedDB antes mesmo de o Firestore responder
  void loadAllCachedStaffPhotos().then((photoMap) => {
    if (disposed || Object.keys(photoMap).length === 0) return;
    onData(combineProfilesWithInvites(loadCachedStaffProfiles(), loadCachedStaffInvites()));
  });

  if (!hasFirebaseStaffSession(auth.currentUser)) {
    return () => {
      disposed = true;
    };
  }

  const profilesQuery = query(collection(firestore, 'staff_profiles'), limit(200));
  const unsubProfiles = onSnapshot(
    profilesQuery,
    (snapshot) => {
      const fromCache = Boolean(snapshot.metadata?.fromCache);
      const list: StaffProfileDoc[] = [];
      snapshot.forEach((docSnap) => {
        list.push(decodeStaffProfileDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
      });

      const prevCached = loadCachedStaffProfiles();
      if (fromCache && list.length === 0 && prevCached.length > 0) {
        onData(combineProfilesWithInvites(prevCached, loadCachedStaffInvites()));
        return;
      }

      const photoCache = loadAllCachedStaffPhotosSync();
      const hydratedList = list.map((prof) => {
        if (sanitizeSafePhotoDataUrl(prof.photoDataUrl)) return prof;
        const prev = prevCached.find((p) => p.uid === prof.uid);
        if (prev && sanitizeSafePhotoDataUrl(prev.photoDataUrl)) {
          return { ...prof, photoDataUrl: prev.photoDataUrl };
        }
        const hit = findCachedStaffPhoto(
          { uid: prof.uid, email: prof.email, username: prof.username, name: prof.name },
          photoCache
        );
        return hit?.photoDataUrl ? { ...prof, photoDataUrl: hit.photoDataUrl } : prof;
      });

      saveCachedStaffProfiles(hydratedList);
      onData(combineProfilesWithInvites(hydratedList, loadCachedStaffInvites()));
    },
    (error) => {
      onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  );

  // Sincroniza também /staff_invites (fotos e aliases cadastrados em Equipe Autorizada antes do 1º login)
  let unsubInvites: () => void = () => {};
  const invitesQuery = query(collection(firestore, 'staff_invites'), limit(200));
  unsubInvites = onSnapshot(
    invitesQuery,
    (snapshot) => {
      const fromCache = Boolean(snapshot.metadata?.fromCache);
      const invList: StaffInviteDoc[] = [];
      snapshot.forEach((docSnap) => {
        invList.push(decodeStaffInviteDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
      });
      const prevInvites = loadCachedStaffInvites();
      if (fromCache && invList.length === 0 && prevInvites.length > 0) {
        return;
      }
      if (invList.length > 0 || !fromCache) {
        const photoCache = loadAllCachedStaffPhotosSync();
        const hydratedInvites = invList.map((inv) => {
          if (sanitizeSafePhotoDataUrl(inv.photoDataUrl)) return inv;
          const prev = prevInvites.find(
            (i) => normalizeStaffEmail(i.email) === normalizeStaffEmail(inv.email)
          );
          if (prev && sanitizeSafePhotoDataUrl(prev.photoDataUrl)) {
            return { ...inv, photoDataUrl: prev.photoDataUrl };
          }
          const hit = findCachedStaffPhoto(
            { email: inv.email, username: inv.username, name: inv.name },
            photoCache
          );
          return hit?.photoDataUrl ? { ...inv, photoDataUrl: hit.photoDataUrl } : inv;
        });
        saveCachedStaffInvites(hydratedInvites);
        onData(combineProfilesWithInvites(loadCachedStaffProfiles(), hydratedInvites));
      }
    },
    () => {
      // Consultores não têm list em staff_invites; busca apenas o próprio documento /staff_invites/{email}
      const myEmail = normalizeStaffEmail(auth.currentUser?.email);
      if (myEmail && isValidStaffEmail(myEmail)) {
        void getDoc(doc(firestore, 'staff_invites', myEmail))
          .then((docSnap) => {
            if (disposed || !docSnap.exists()) return;
            const decoded = decodeStaffInviteDoc(
              docSnap.id,
              docSnap.data() as Record<string, unknown>
            );
            const prevInvites = loadCachedStaffInvites();
            const mergedInvites = [
              ...prevInvites.filter((i) => normalizeStaffEmail(i.email) !== myEmail),
              decoded,
            ];
            saveCachedStaffInvites(mergedInvites);
            onData(combineProfilesWithInvites(loadCachedStaffProfiles(), mergedInvites));
          })
          .catch(() => {
            // Cota 429 ou offline: preserva cache local intacto
          });
      }
    }
  );

  return () => {
    disposed = true;
    unsubProfiles();
    unsubInvites();
  };
}

export class StaffAuthValidationError extends Error {
  readonly isUserFacingValidation = true;
  constructor(message: string) {
    super(message);
    this.name = 'StaffAuthValidationError';
  }
}

const RAW_FIREBASE_ERROR_PATTERN = /firebase\s*:|auth\/[a-z0-9-]+|\(auth\//i;

function extractFirebaseAuthCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const rawCode = (err as { code?: unknown }).code;
    if (typeof rawCode === 'string' && rawCode.trim()) {
      return rawCode.trim().toLowerCase();
    }
  }
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const match = msg.match(/\b(auth\/[a-z0-9-]+)\b/i);
  return match ? match[1].toLowerCase() : '';
}

export function formatFirebaseAuthErrorPtBr(
  err: unknown,
  fallbackMessage = 'Não foi possível concluir a autenticação. Tente novamente.'
): string {
  const safeFallback =
    typeof fallbackMessage === 'string' &&
    fallbackMessage.trim() &&
    !RAW_FIREBASE_ERROR_PATTERN.test(fallbackMessage)
      ? fallbackMessage.trim()
      : 'Não foi possível concluir a autenticação. Tente novamente.';

  if (
    err instanceof StaffAuthValidationError &&
    typeof err.message === 'string' &&
    err.message.trim() &&
    !RAW_FIREBASE_ERROR_PATTERN.test(err.message)
  ) {
    return err.message.trim();
  }

  const code = extractFirebaseAuthCode(err);

  if (code === 'auth/argument-error') {
    console.error('[FirebaseAuth] Erro de configuração/argumento na autenticação:', { code });
    return 'Não foi possível iniciar a autenticação com segurança. Recarregue a página e tente novamente.';
  }
  if (code === 'auth/missing-email') {
    return 'Informe seu e-mail de acesso para continuar.';
  }
  if (code === 'auth/missing-password') {
    return 'Digite sua senha para continuar.';
  }
  if (code === 'auth/invalid-email') {
    return 'Informe um e-mail válido.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'E-mail ou senha incorretos. Se for seu 1º acesso, clique em "1º acesso — Criar minha senha" ou use "Esqueci minha senha".';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Este e-mail já possui conta vinculada (por exemplo via Google). Entre com Google ou clique em "Esqueci minha senha" para definir sua senha neste mesmo e-mail.';
  }
  if (code === 'auth/weak-password') {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas em sequência. Aguarde alguns minutos ou use "Esqueci minha senha".';
  }
  if (code === 'auth/unauthorized-domain') {
    console.error('[FirebaseAuth] Domínio não autorizado:', { code });
    return 'Este endereço ainda não está autorizado para login. Avise o administrador para liberar o domínio.';
  }
  if (code === 'auth/invalid-api-key') {
    console.error('[FirebaseAuth] Chave de API inválida:', { code });
    return 'A configuração de autenticação está temporariamente indisponível. Avise o administrador.';
  }
  if (code === 'auth/app-not-authorized') {
    console.error('[FirebaseAuth] Aplicativo não autorizado:', { code });
    return 'Este aplicativo não está autorizado para autenticação no momento. Avise o administrador.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Este método de login não está habilitado no momento. Avise o Gestor ou Administrador.';
  }
  if (code === 'auth/user-disabled') {
    return 'Esta conta foi desativada. Entre em contato com o Gestor ou Administrador.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Sem conexão com o serviço de login no momento. Verifique sua internet e tente novamente.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Login cancelado. Selecione sua conta Google autorizada para continuar.';
  }
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou a janela do Google. Permita pop-ups para este site ou entre com E-mail e Senha.';
  }
  if (code === 'auth/internal-error') {
    console.error('[FirebaseAuth] Erro interno do provedor:', { code });
    return 'Ocorreu uma falha interna temporária ao autenticar. Tente novamente em instantes.';
  }

  console.error('[FirebaseAuth] Erro não mapeado na autenticação:', {
    code: code || 'unknown',
  });
  return safeFallback;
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
    const isAlias =
      inviteData.isAliasInvite === true &&
      typeof inviteData.primaryEmail === 'string' &&
      normalizeStaffEmail(inviteData.primaryEmail) !== email;
    const primaryInviteEmail = isAlias
      ? normalizeStaffEmail(inviteData.primaryEmail as string)
      : email;
    const mergedEmails = normalizeDualStaffEmails({
      email: primaryInviteEmail || String(profileData?.email || email),
      professionalEmail:
        (typeof inviteData.professionalEmail === 'string' && inviteData.professionalEmail.trim()
          ? inviteData.professionalEmail
          : typeof profileData?.professionalEmail === 'string'
            ? profileData.professionalEmail
            : undefined),
      secondaryEmail:
        (typeof inviteData.secondaryEmail === 'string' && inviteData.secondaryEmail.trim()
          ? inviteData.secondaryEmail
          : typeof profileData?.secondaryEmail === 'string'
            ? profileData.secondaryEmail
            : undefined),
    });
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
    const mergedUnidades = deriveStaffUnits({
      unidades: Array.isArray(inviteData.unidades) ? inviteData.unidades : profileData?.unidades,
      unidade: inviteData.unidade ?? inviteData.unit ?? profileData?.unidade ?? profileData?.unit,
      preserveEmpty: Array.isArray(inviteData.unidades) || Array.isArray(profileData?.unidades),
    });
    const mergedUnidade = derivePrimaryUnit(
      mergedUnidades,
      inviteData.unidade ?? inviteData.unit ?? profileData?.unidade ?? profileData?.unit
    );
    const canonicalProfileEmail = mergedEmails.email || primaryInviteEmail || email;

    if (!profileExists) {
      await setDoc(profileRef, {
        uid,
        email: email,
        professionalEmail: mergedEmails.professionalEmail,
        secondaryEmail: mergedEmails.secondaryEmail,
        name: composeStaffFullName(mergedFirstName, mergedLastName, inviteName),
        firstName: mergedFirstName,
        lastName: mergedLastName,
        whatsapp: mergedWhatsapp,
        username: mergedUsername,
        photoDataUrl: mergedPhoto,
        role: inviteRole,
        unidade: mergedUnidade,
        unidades: mergedUnidades,
        active: true,
        linkedUids: mergedLinkedUids,
        authProviders: mergedProviders,
        microworkAliases: mergedAliases,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(async () => {
        // Compatibilidade caso regras publicadas ainda não incluam professionalEmail/secondaryEmail/unidade/unidades
        await setDoc(profileRef, {
          uid,
          email: email,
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
      });
    } else if (profileData) {
      const existingProfilePhoto = sanitizeSafePhotoDataUrl(profileData.photoDataUrl);
      const needsPhotoBackfill = Boolean(!existingProfilePhoto && mergedPhoto);
      const existingProfileAliases = parseMicroworkAliasesInput(
        Array.isArray(profileData.microworkAliases) ? profileData.microworkAliases.map(String) : []
      );
      const needsAliasesBackfill = existingProfileAliases.length === 0 && mergedAliases.length > 0;
      const needsUnidadeSync =
        Boolean(inviteData.unidade || inviteData.unit) &&
        normalizeUnitId(profileData.unidade ?? profileData.unit) !== mergedUnidade;
      const existingProfileUnidades = Array.isArray(profileData.unidades)
        ? deriveStaffUnits({ unidades: profileData.unidades, preserveEmpty: true })
        : null;
      const needsUnidadesSync =
        Array.isArray(inviteData.unidades) &&
        (existingProfileUnidades === null ||
          existingProfileUnidades.join('|') !== mergedUnidades.join('|'));
      const needsProfileSync =
        profileData.role !== inviteRole ||
        profileData.active !== true ||
        mergedLinkedUids.length !== toStringArray(profileData.linkedUids).length ||
        mergedProviders.length !== toStringArray(profileData.authProviders).length ||
        needsPhotoBackfill ||
        needsAliasesBackfill ||
        needsUnidadeSync ||
        needsUnidadesSync;
      if (needsProfileSync) {
        const profileUpdatePayload: Record<string, unknown> = {
          role: inviteRole,
          active: true,
          linkedUids: mergedLinkedUids,
          authProviders: mergedProviders,
          updatedAt: serverTimestamp(),
        };
        if (needsPhotoBackfill) profileUpdatePayload.photoDataUrl = mergedPhoto;
        if (needsAliasesBackfill) profileUpdatePayload.microworkAliases = mergedAliases;
        if (needsUnidadeSync) profileUpdatePayload.unidade = mergedUnidade;
        if (needsUnidadesSync) profileUpdatePayload.unidades = mergedUnidades;
        await updateDoc(profileRef, profileUpdatePayload).catch(() => {});
      }
    }

    if (mergedPhoto) {
      saveStaffPhotoToCacheSync({
        uid,
        email: canonicalProfileEmail,
        username: mergedUsername,
        name: composeStaffFullName(mergedFirstName, mergedLastName, inviteName),
        microworkAliases: mergedAliases,
        photoDataUrl: mergedPhoto,
        pendingSync: false,
      });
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
      email: String(profileData?.email || canonicalProfileEmail),
      professionalEmail: mergedEmails.professionalEmail,
      secondaryEmail: mergedEmails.secondaryEmail,
      name: composeStaffFullName(mergedFirstName, mergedLastName, inviteName),
      firstName: mergedFirstName,
      lastName: mergedLastName,
      whatsapp: mergedWhatsapp,
      username: mergedUsername,
      photoDataUrl: mergedPhoto,
      role: inviteRole,
      unidade: mergedUnidade,
      unidades: mergedUnidades,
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
  emailRaw?: unknown,
  passwordRaw?: unknown
): Promise<StaffProfileDoc> {
  const email = normalizeStaffEmail(emailRaw);
  const password = typeof passwordRaw === 'string' ? passwordRaw : '';

  if (!email) {
    throw new StaffAuthValidationError('Informe seu e-mail de acesso.');
  }
  if (!isValidStaffEmail(email)) {
    throw new StaffAuthValidationError('Informe um e-mail válido.');
  }
  if (!password) {
    throw new StaffAuthValidationError('Digite sua senha.');
  }
  if (!auth) {
    throw new StaffAuthValidationError(
      'O serviço de autenticação está indisponível no momento. Recarregue a página e tente novamente.'
    );
  }

  try {
    await ensureAuthLocalPersistence();
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    throw new StaffAuthValidationError(
      formatFirebaseAuthErrorPtBr(err, 'Erro ao entrar com E-mail e Senha.')
    );
  }

  const profile = await resolveCurrentFirebaseStaffProfile();
  if (!profile) {
    await signOut(auth).catch(() => {});
    throw new StaffAuthValidationError(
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
  emailRaw?: unknown,
  passwordRaw?: unknown,
  displayNameRaw?: unknown
): Promise<StaffProfileDoc> {
  const email = normalizeStaffEmail(emailRaw);
  const password = typeof passwordRaw === 'string' ? passwordRaw : '';
  const displayName = typeof displayNameRaw === 'string' ? displayNameRaw.trim().slice(0, 120) : '';

  if (!email) {
    throw new StaffAuthValidationError('Informe seu e-mail de acesso.');
  }
  if (!isValidStaffEmail(email)) {
    throw new StaffAuthValidationError('Informe um e-mail válido.');
  }
  if (!password) {
    throw new StaffAuthValidationError('Crie uma senha com pelo menos 6 caracteres.');
  }
  if (password.length < 6) {
    throw new StaffAuthValidationError('A senha deve ter pelo menos 6 caracteres.');
  }
  if (!auth) {
    throw new StaffAuthValidationError(
      'O serviço de autenticação está indisponível no momento. Recarregue a página e tente novamente.'
    );
  }

  let createdUser: FirebaseUser;
  try {
    await ensureAuthLocalPersistence();
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    createdUser = cred.user;
  } catch (err) {
    throw new StaffAuthValidationError(
      formatFirebaseAuthErrorPtBr(err, 'Não foi possível criar sua senha de acesso.')
    );
  }

  if (createdUser && displayName) {
    await updateProfile(createdUser, { displayName }).catch(() => {});
  }

  const profile = await resolveCurrentFirebaseStaffProfile();
  if (!profile) {
    // Limpeza imediata caso alguém tente ativar um e-mail que não está convidado em /staff_invites
    await createdUser?.delete?.().catch(() => {});
    await signOut(auth).catch(() => {});
    throw new StaffAuthValidationError(
      'E-mail não encontrado ou suspenso na Equipe Autorizada. Peça ao Gestor ou Administrador para cadastrar seu e-mail antes do 1º acesso.'
    );
  }

  return profile;
}

/**
 * Envia link de redefinição de senha do Firebase Auth para o e-mail informado.
 * Também permite que quem já entrou com Google crie/redefina senha para entrar por E-mail/Senha.
 */
export async function sendStaffPasswordReset(emailRaw?: unknown): Promise<void> {
  const email = normalizeStaffEmail(emailRaw);
  if (!email) {
    throw new StaffAuthValidationError(
      'Informe seu e-mail para receber o link de redefinição de senha.'
    );
  }
  if (!isValidStaffEmail(email)) {
    throw new StaffAuthValidationError(
      'Informe um e-mail válido para receber o link de redefinição de senha.'
    );
  }
  if (!auth) {
    throw new StaffAuthValidationError(
      'O serviço de autenticação está indisponível no momento. Recarregue a página e tente novamente.'
    );
  }
  try {
    auth.languageCode = 'pt-BR';
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    throw new StaffAuthValidationError(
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
  const sorted = items.sort((a, b) => a.email.localeCompare(b.email));
  saveCachedStaffInvites(sorted);
  return sorted;
}

export async function listStaffProfiles(): Promise<StaffProfileDoc[]> {
  const snap = await getDocs(collection(firestore, 'staff_profiles'));
  const items: StaffProfileDoc[] = [];
  snap.forEach((docSnap) => {
    items.push(decodeStaffProfileDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
  });
  const sorted = items.sort((a, b) => a.email.localeCompare(b.email));
  saveCachedStaffProfiles(sorted);
  return sorted;
}

export interface StaffDetailsPatch {
  name?: string;
  firstName?: string;
  lastName?: string;
  whatsapp?: string;
  username?: string;
  photoDataUrl?: string;
  microworkAliases?: string[];
  professionalEmail?: string;
  secondaryEmail?: string;
  role?: StaffRole;
  unidade?: UnitId;
  unidades?: UnitId[];
  active?: boolean;
}

async function syncAliasInviteMirrors(params: {
  canonicalEmail: string;
  professionalEmail: string;
  secondaryEmail: string;
  inviteFields: {
    name: string;
    firstName: string;
    lastName: string;
    whatsapp: string;
    username: string;
    photoDataUrl: string;
    microworkAliases: string[];
    role: StaffRole;
    unidade?: UnitId;
    unidades?: UnitId[];
    active: boolean;
    linkedUids?: string[];
    authProviders?: string[];
    createdByUid: string;
  };
  previousEmails?: string[];
  callerEmail?: string;
}): Promise<void> {
  const canonical = normalizeStaffEmail(params.canonicalEmail);
  const allTargets = getAllStaffEmails({
    email: canonical,
    professionalEmail: params.professionalEmail,
    secondaryEmail: params.secondaryEmail,
  });
  const aliasEmail = allTargets.find((em) => em !== canonical && isValidStaffEmail(em)) || '';
  const callerEmailNorm = normalizeStaffEmail(params.callerEmail);
  const resolvedUnidade = derivePrimaryUnit(
    params.inviteFields.unidades,
    params.inviteFields.unidade
  );
  const resolvedUnidades = deriveStaffUnits({
    unidades: params.inviteFields.unidades,
    unidade: resolvedUnidade,
    preserveEmpty: Array.isArray(params.inviteFields.unidades),
  });

  if (aliasEmail) {
    const aliasRef = doc(firestore, 'staff_invites', aliasEmail);
    const aliasSnap = await getDoc(aliasRef).catch(() => null);
    if (aliasSnap?.exists()) {
      await updateDoc(aliasRef, {
        professionalEmail: params.professionalEmail,
        secondaryEmail: params.secondaryEmail,
        primaryEmail: canonical,
        isAliasInvite: true,
        name: params.inviteFields.name,
        firstName: params.inviteFields.firstName,
        lastName: params.inviteFields.lastName,
        whatsapp: params.inviteFields.whatsapp,
        username: params.inviteFields.username,
        photoDataUrl: params.inviteFields.photoDataUrl,
        microworkAliases: params.inviteFields.microworkAliases,
        role: params.inviteFields.role,
        unidade: resolvedUnidade,
        unidades: resolvedUnidades,
        active: params.inviteFields.active,
        linkedUids: params.inviteFields.linkedUids || [],
        authProviders: params.inviteFields.authProviders || [],
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(aliasRef, {
        email: aliasEmail,
        professionalEmail: params.professionalEmail,
        secondaryEmail: params.secondaryEmail,
        primaryEmail: canonical,
        isAliasInvite: true,
        name: params.inviteFields.name,
        firstName: params.inviteFields.firstName,
        lastName: params.inviteFields.lastName,
        whatsapp: params.inviteFields.whatsapp,
        username: params.inviteFields.username,
        photoDataUrl: params.inviteFields.photoDataUrl,
        microworkAliases: params.inviteFields.microworkAliases,
        role: params.inviteFields.role,
        unidade: resolvedUnidade,
        unidades: resolvedUnidades,
        active: params.inviteFields.active,
        linkedUids: params.inviteFields.linkedUids || [],
        authProviders: params.inviteFields.authProviders || [],
        createdByUid: params.inviteFields.createdByUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  // Remove convites antigos (ex.: e-mail substituído/removido), exceto o próprio chamador ou admin de bootstrap
  const prevSet = new Set((params.previousEmails || []).map(normalizeStaffEmail).filter(Boolean));
  for (const oldEm of prevSet) {
    if (
      oldEm === canonical ||
      oldEm === aliasEmail ||
      oldEm === callerEmailNorm ||
      isBootstrappedAdminEmail(oldEm) ||
      !isValidStaffEmail(oldEm)
    ) {
      continue;
    }
    await deleteDoc(doc(firestore, 'staff_invites', oldEm)).catch(() => {});
  }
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
      if (patch.professionalEmail !== undefined) {
        payload.professionalEmail = normalizeStaffEmail(patch.professionalEmail);
      }
      if (patch.secondaryEmail !== undefined) {
        payload.secondaryEmail = normalizeStaffEmail(patch.secondaryEmail);
      }
      if (patch.unidades !== undefined) {
        const normalizedUnits = deriveStaffUnits({ unidades: patch.unidades, preserveEmpty: true });
        payload.unidades = normalizedUnits;
        payload.unidade = derivePrimaryUnit(normalizedUnits, patch.unidade ?? data.unidade);
      } else if (patch.unidade !== undefined) {
        payload.unidade = normalizeUnitId(patch.unidade);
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

export interface UpsertStaffInviteResult {
  invite: StaffInviteDoc;
  synced: boolean;
  pendingSync: boolean;
  pendingReason?: string;
}

export async function upsertStaffInvite(input: {
  email: string;
  professionalEmail?: string;
  secondaryEmail?: string;
  previousCanonicalEmail?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  whatsapp?: string;
  username?: string;
  photoDataUrl?: string;
  microworkAliases?: string[];
  role: StaffRole;
  unidade?: UnitId;
  unidades?: UnitId[];
  active?: boolean;
  callerRole?: StaffRole | UserRole | null;
  allProfiles?: StaffProfileDoc[];
  allInvites?: StaffInviteDoc[];
}): Promise<UpsertStaffInviteResult> {
  const fbUser = auth.currentUser;
  const signedIn = hasFirebaseStaffSession(fbUser) && Boolean(fbUser);
  const authorizedCaller = isGestorOrAdminRole(input.callerRole);
  if (!signedIn && !authorizedCaller) {
    throw new Error('Entre com uma conta Firebase autorizada (Google ou E-mail/Senha) para gerenciar funcionários.');
  }

  const cachedInvites = loadCachedStaffInvites();
  const cachedProfiles = loadCachedStaffProfiles();
  const prevKey = normalizeStaffEmail(input.previousCanonicalEmail || input.email);
  const previousInvite = cachedInvites.find(
    (i) => normalizeStaffEmail(i.email) === prevKey || doesStaffItemHaveEmail(i, prevKey)
  );
  const prevEmails = previousInvite
    ? getAllStaffEmails(previousInvite)
    : prevKey
      ? [prevKey]
      : [];

  const dual = normalizeDualStaffEmails({
    email: input.email,
    professionalEmail: input.professionalEmail,
    secondaryEmail: input.secondaryEmail,
  });
  if (!dual.email || !isValidStaffEmail(dual.email)) {
    throw new Error('Informe pelo menos um e-mail válido.');
  }

  if (input.professionalEmail !== undefined || input.secondaryEmail !== undefined) {
    const check = validateAndCheckStaffEmailConflict({
      professionalEmail: dual.professionalEmail,
      secondaryEmail: dual.secondaryEmail,
      profiles: input.allProfiles || cachedProfiles,
      invites: input.allInvites || cachedInvites,
      excludeEmails: prevEmails,
    });
    if (!check.ok) {
      throw new Error(check.message || 'E-mail inválido ou duplicado.');
    }
  }

  const email = dual.email;
  const rawFallback = String(input.name || email.split('@')[0]).trim().slice(0, 120);
  const split = splitStaffNameParts(rawFallback);
  const firstName = (input.firstName !== undefined ? input.firstName.trim() : split.firstName).slice(0, 80);
  const lastName = (input.lastName !== undefined ? input.lastName.trim() : split.lastName).slice(0, 80);
  const name = composeStaffFullName(firstName, lastName, rawFallback);
  const whatsapp = String(input.whatsapp || '').trim().slice(0, 40);
  const username = sanitizeStaffUsername(input.username);
  const photoDataUrl =
    input.photoDataUrl !== undefined
      ? sanitizeSafePhotoDataUrl(input.photoDataUrl)
      : previousInvite?.photoDataUrl || '';
  const microworkAliases =
    input.microworkAliases !== undefined
      ? parseMicroworkAliasesInput(input.microworkAliases)
      : previousInvite?.microworkAliases || [];
  const role = sanitizeRole(input.role);
  const candidateUnidades =
    input.unidades !== undefined
      ? input.unidades
      : input.unidade !== undefined
        ? [normalizeUnitId(input.unidade)]
        : deriveStaffUnits({
            unidades: previousInvite?.unidades,
            unidade: previousInvite?.unidade,
            preserveEmpty: Array.isArray(previousInvite?.unidades),
          });
  const unitValidation = validateStaffUnitsForRole({ role, unidades: candidateUnidades });
  if (!unitValidation.ok) {
    throw new Error(unitValidation.message);
  }
  const unidades = unitValidation.unidades;
  const unidade = derivePrimaryUnit(unidades, input.unidade ?? previousInvite?.unidade);
  const active = input.active !== false;

  if (input.callerRole && !isAdminRole(input.callerRole) && isAdminRole(role)) {
    throw new Error('Apenas Administradores podem conceder perfil de Administrador.');
  }

  const nowIso = new Date().toISOString();
  const nextInvite: StaffInviteDoc = {
    email,
    professionalEmail: dual.professionalEmail,
    secondaryEmail: dual.secondaryEmail,
    isAliasInvite: false,
    primaryEmail: '',
    name,
    firstName,
    lastName,
    whatsapp,
    username,
    photoDataUrl,
    microworkAliases,
    role,
    unidade,
    unidades,
    active,
    linkedUids: previousInvite?.linkedUids || [],
    authProviders: previousInvite?.authProviders || [],
    createdByUid: fbUser?.uid || previousInvite?.createdByUid || 'local',
    createdAt: previousInvite?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (input.photoDataUrl === '') {
    deleteStaffPhotoFromCacheSync({ email, username, name });
  } else if (photoDataUrl) {
    saveStaffPhotoToCacheSync({
      email,
      username,
      name,
      microworkAliases,
      photoDataUrl,
      pendingSync: !signedIn,
    });
  }

  // Salva imediatamente no cache local de equipe (remove aliases obsoletos deste usuário)
  const removeSet = new Set([
    ...prevEmails,
    ...getAllStaffEmails(nextInvite),
  ]);
  const nextAliasEmail =
    getAllStaffEmails(nextInvite).find((em) => em !== email) || '';
  const nextCachedInvites = cachedInvites.filter(
    (i) => !removeSet.has(normalizeStaffEmail(i.email)) && (!i.primaryEmail || !removeSet.has(normalizeStaffEmail(i.primaryEmail)))
  );
  nextCachedInvites.push(nextInvite);
  if (nextAliasEmail) {
    nextCachedInvites.push({
      ...nextInvite,
      email: nextAliasEmail,
      primaryEmail: email,
      isAliasInvite: true,
    });
  }
  saveCachedStaffInvites(nextCachedInvites);

  const enqueueInvitePending = (reason: string) => {
    enqueueOfflineMutation({
      entityType: 'staff_invite',
      entityId: email,
      label: `Convite/Perfil: ${name} (${email})`,
      action: 'upsert',
      payload: {
        email,
        professionalEmail: dual.professionalEmail,
        secondaryEmail: dual.secondaryEmail,
        previousEmails: prevEmails,
        name,
        firstName,
        lastName,
        whatsapp,
        username,
        hasPhotoUpdate: input.photoDataUrl !== undefined,
        microworkAliases,
        role,
        unidade,
        unidades,
        active,
        createdByUid: nextInvite.createdByUid,
      },
      baseUpdatedAt: null,
      actor: {
        uid: fbUser?.uid || 'local',
        name: fbUser?.displayName || fbUser?.email || 'Gestor Rodaleve',
        email: fbUser?.email || '',
      },
      lastError: reason,
    });
  };

  if (!signedIn || !fbUser) {
    const reason = 'Firebase desconectado — alteração salva no cache local como Pendente de sincronização.';
    enqueueInvitePending(reason);
    return {
      invite: nextInvite,
      synced: false,
      pendingSync: true,
      pendingReason: reason,
    };
  }

  try {
    const ref = doc(firestore, 'staff_invites', email);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const patchPayload: Record<string, unknown> = {
        professionalEmail: dual.professionalEmail,
        secondaryEmail: dual.secondaryEmail,
        primaryEmail: '',
        isAliasInvite: false,
        name,
        firstName,
        lastName,
        whatsapp,
        username,
        role,
        unidade,
        unidades,
        active,
        updatedAt: serverTimestamp(),
      };
      if (input.photoDataUrl !== undefined) {
        patchPayload.photoDataUrl = photoDataUrl;
      }
      if (input.microworkAliases !== undefined) {
        patchPayload.microworkAliases = microworkAliases;
      }
      await updateDoc(ref, patchPayload);
    } else {
      await setDoc(ref, {
        email,
        professionalEmail: dual.professionalEmail,
        secondaryEmail: dual.secondaryEmail,
        primaryEmail: '',
        isAliasInvite: false,
        name,
        firstName,
        lastName,
        whatsapp,
        username,
        photoDataUrl,
        microworkAliases,
        role,
        unidade,
        unidades,
        active,
        linkedUids: previousInvite?.linkedUids || [],
        authProviders: previousInvite?.authProviders || [],
        createdByUid: fbUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await syncAliasInviteMirrors({
      canonicalEmail: email,
      professionalEmail: dual.professionalEmail,
      secondaryEmail: dual.secondaryEmail,
      inviteFields: {
        name,
        firstName,
        lastName,
        whatsapp,
        username,
        photoDataUrl,
        microworkAliases,
        role,
        unidade,
        unidades,
        active,
        linkedUids: previousInvite?.linkedUids || [],
        authProviders: previousInvite?.authProviders || [],
        createdByUid: fbUser.uid,
      },
      previousEmails: prevEmails,
      callerEmail: fbUser.email || '',
    });

    for (const prevEm of prevEmails) {
      await syncMatchingProfilesForEmail(prevEm, {
        name,
        firstName,
        lastName,
        whatsapp,
        username,
        professionalEmail: dual.professionalEmail,
        secondaryEmail: dual.secondaryEmail,
        ...(input.photoDataUrl !== undefined ? { photoDataUrl } : {}),
        ...(input.microworkAliases !== undefined ? { microworkAliases } : {}),
        role,
        unidade,
        unidades,
        active,
      });
    }
    if (!prevEmails.includes(email)) {
      await syncMatchingProfilesForEmail(email, {
        name,
        firstName,
        lastName,
        whatsapp,
        username,
        professionalEmail: dual.professionalEmail,
        secondaryEmail: dual.secondaryEmail,
        ...(input.photoDataUrl !== undefined ? { photoDataUrl } : {}),
        ...(input.microworkAliases !== undefined ? { microworkAliases } : {}),
        role,
        unidade,
        unidades,
        active,
      });
    }
    removeOfflineMutation(`staff_invite:${email}`);
    return {
      invite: nextInvite,
      synced: true,
      pendingSync: false,
    };
  } catch (err) {
    const code = String((err as { code?: string })?.code || '').toLowerCase();
    if (isOfflineOrQuotaError(err) || (authorizedCaller && code.includes('permission-denied'))) {
      const reason = code.includes('permission-denied')
        ? 'Permissão Firebase pendente — alteração salva no cache local como Pendente de sincronização.'
        : 'Firebase/cota indisponível no momento — salvo no cache local como Pendente de sincronização.';
      enqueueInvitePending(err instanceof Error ? err.message : String(err));
      return {
        invite: nextInvite,
        synced: false,
        pendingSync: true,
        pendingReason: reason,
      };
    }
    throw err;
  }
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
}): Promise<{ synced: boolean; pendingSync: boolean }> {
  const targetEmail = normalizeStaffEmail(params.invite.email);
  const callerEmail = normalizeStaffEmail(params.callerEmail);
  if (callerEmail && targetEmail === callerEmail) {
    throw new Error('Você não pode excluir seu próprio acesso.');
  }
  if (isBootstrappedAdminEmail(targetEmail)) {
    throw new Error('Este Administrador principal não pode ser excluído.');
  }
  if (
    !isAdminRole(params.callerRole) &&
    params.invite.role !== 'consultant' &&
    params.invite.role !== 'mecanico'
  ) {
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

  const targetEmails = getAllStaffEmails(params.invite);
  saveCachedStaffInvites(
    loadCachedStaffInvites().filter(
      (i) =>
        !targetEmails.includes(normalizeStaffEmail(i.email)) &&
        (!i.primaryEmail || !targetEmails.includes(normalizeStaffEmail(i.primaryEmail)))
    )
  );

  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser)) {
    enqueueOfflineMutation({
      entityType: 'staff_invite',
      entityId: targetEmail,
      label: `Remoção de convite: ${targetEmail}`,
      action: 'delete',
      payload: { email: targetEmail, allEmails: targetEmails },
      baseUpdatedAt: null,
      actor: { uid: 'local', name: 'Gestor Rodaleve', email: callerEmail || '' },
      lastError: 'Firebase desconectado.',
    });
    return { synced: false, pendingSync: true };
  }

  try {
    for (const em of targetEmails) {
      if (isValidStaffEmail(em) && em !== callerEmail && !isBootstrappedAdminEmail(em)) {
        await deleteDoc(doc(firestore, 'staff_invites', em)).catch(() => {});
      }
    }
    removeOfflineMutation(`staff_invite:${targetEmail}`);
    return { synced: true, pendingSync: false };
  } catch (err) {
    if (isOfflineOrQuotaError(err)) {
      enqueueOfflineMutation({
        entityType: 'staff_invite',
        entityId: targetEmail,
        label: `Remoção de convite: ${targetEmail}`,
        action: 'delete',
        payload: { email: targetEmail, allEmails: targetEmails },
        baseUpdatedAt: null,
        actor: {
          uid: fbUser?.uid || 'local',
          name: fbUser?.displayName || 'Gestor Rodaleve',
          email: fbUser?.email || '',
        },
        lastError: err instanceof Error ? err.message : String(err),
      });
      return { synced: false, pendingSync: true };
    }
    throw err;
  }
}

export async function deleteStaffProfileGuarded(params: {
  profile: StaffProfileDoc;
  callerUid?: string | null;
  callerRole?: StaffRole | UserRole | null;
  allProfiles: StaffProfileDoc[];
}): Promise<{ synced: boolean; pendingSync: boolean }> {
  if (params.callerUid && params.profile.uid === params.callerUid) {
    throw new Error('Você não pode excluir a si mesmo.');
  }
  if (isBootstrappedAdminEmail(params.profile.email)) {
    throw new Error('Este Administrador principal não pode ser excluído.');
  }
  if (
    !isAdminRole(params.callerRole) &&
    params.profile.role !== 'consultant' &&
    params.profile.role !== 'mecanico'
  ) {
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

  saveCachedStaffProfiles(
    loadCachedStaffProfiles().filter((p) => p.uid !== params.profile.uid)
  );
  const normEmail = normalizeStaffEmail(params.profile.email);
  const targetEmails = getAllStaffEmails(params.profile);
  if (targetEmails.length > 0) {
    saveCachedStaffInvites(
      loadCachedStaffInvites().filter(
        (i) =>
          !targetEmails.includes(normalizeStaffEmail(i.email)) &&
          (!i.primaryEmail || !targetEmails.includes(normalizeStaffEmail(i.primaryEmail)))
      )
    );
  }

  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser)) {
    enqueueOfflineMutation({
      entityType: 'staff_profile',
      entityId: params.profile.uid,
      label: `Remoção de conta: ${params.profile.name}`,
      action: 'delete',
      payload: { uid: params.profile.uid, email: normEmail, allEmails: targetEmails },
      baseUpdatedAt: null,
      actor: { uid: 'local', name: 'Gestor Rodaleve', email: '' },
      lastError: 'Firebase desconectado.',
    });
    return { synced: false, pendingSync: true };
  }

  try {
    await deleteDoc(doc(firestore, 'staff_profiles', params.profile.uid));
    for (const em of targetEmails) {
      if (isValidStaffEmail(em) && !isBootstrappedAdminEmail(em)) {
        await deleteDoc(doc(firestore, 'staff_invites', em)).catch(() => {});
      }
    }
    removeOfflineMutation(`staff_profile:${params.profile.uid}`);
    return { synced: true, pendingSync: false };
  } catch (err) {
    if (isOfflineOrQuotaError(err)) {
      enqueueOfflineMutation({
        entityType: 'staff_profile',
        entityId: params.profile.uid,
        label: `Remoção de conta: ${params.profile.name}`,
        action: 'delete',
        payload: { uid: params.profile.uid, email: normEmail, allEmails: targetEmails },
        baseUpdatedAt: null,
        actor: {
          uid: fbUser?.uid || 'local',
          name: fbUser?.displayName || 'Gestor Rodaleve',
          email: fbUser?.email || '',
        },
        lastError: err instanceof Error ? err.message : String(err),
      });
      return { synced: false, pendingSync: true };
    }
    throw err;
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
): Promise<{ synced: boolean; pendingSync: boolean; pendingReason?: string }> {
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

  // Atualiza cache local imediatamente (preservando edição com foto offline/sob cota)
  const cachedProfiles = loadCachedStaffProfiles();
  const baseProf =
    cachedProfiles.find((p) => p.uid === uid) ||
    options?.targetProfile || {
      uid,
      email: options?.email || '',
      name: String(patch.name || options?.email || uid),
      role: sanitizeRole(patch.role),
      active: true,
    };

  const effectiveRoleForUnitCheck = patch.role ? sanitizeRole(patch.role) : baseProf.role;
  const candidateUnidades =
    patch.unidades !== undefined
      ? patch.unidades
      : patch.unidade !== undefined
        ? [normalizeUnitId(patch.unidade)]
        : deriveStaffUnits({
            unidades: baseProf.unidades,
            unidade: baseProf.unidade,
            preserveEmpty: Array.isArray(baseProf.unidades),
          });
  if (patch.unidades !== undefined || patch.unidade !== undefined || patch.role !== undefined) {
    const unitValidation = validateStaffUnitsForRole({
      role: effectiveRoleForUnitCheck,
      unidades: candidateUnidades,
    });
    if (!unitValidation.ok) {
      throw new Error(unitValidation.message);
    }
  }

  const ref = doc(firestore, 'staff_profiles', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.role) payload.role = sanitizeRole(patch.role);
  if (patch.unidades !== undefined) {
    const normalizedUnits = deriveStaffUnits({ unidades: patch.unidades, preserveEmpty: true });
    payload.unidades = normalizedUnits;
    payload.unidade = derivePrimaryUnit(normalizedUnits, patch.unidade ?? baseProf.unidade);
  } else if (patch.unidade !== undefined) {
    payload.unidade = normalizeUnitId(patch.unidade);
  }
  if (typeof patch.active === 'boolean') payload.active = patch.active;
  if (typeof patch.firstName === 'string') payload.firstName = patch.firstName.trim().slice(0, 80);
  if (typeof patch.lastName === 'string') payload.lastName = patch.lastName.trim().slice(0, 80);
  if (typeof patch.whatsapp === 'string') payload.whatsapp = patch.whatsapp.trim().slice(0, 40);
  if (typeof patch.username === 'string') payload.username = sanitizeStaffUsername(patch.username);
  if (typeof patch.photoDataUrl === 'string') payload.photoDataUrl = sanitizeSafePhotoDataUrl(patch.photoDataUrl);
  if (patch.microworkAliases !== undefined) {
    payload.microworkAliases = parseMicroworkAliasesInput(patch.microworkAliases);
  }
  if (patch.professionalEmail !== undefined) {
    payload.professionalEmail = normalizeStaffEmail(patch.professionalEmail);
  }
  if (patch.secondaryEmail !== undefined) {
    payload.secondaryEmail = normalizeStaffEmail(patch.secondaryEmail);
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
  const prevEmails = getAllStaffEmails(baseProf);
  const hasEmailEdit =
    patch.professionalEmail !== undefined || patch.secondaryEmail !== undefined;
  const dualEmails = hasEmailEdit
    ? normalizeDualStaffEmails({
        email: baseProf.email,
        professionalEmail: patch.professionalEmail ?? baseProf.professionalEmail,
        secondaryEmail: patch.secondaryEmail ?? baseProf.secondaryEmail,
      })
    : normalizeDualStaffEmails({
        email: baseProf.email,
        professionalEmail: baseProf.professionalEmail,
        secondaryEmail: baseProf.secondaryEmail,
      });

  if (hasEmailEdit) {
    const check = validateAndCheckStaffEmailConflict({
      professionalEmail: dualEmails.professionalEmail,
      secondaryEmail: dualEmails.secondaryEmail,
      profiles: options?.allProfiles || cachedProfiles,
      invites: loadCachedStaffInvites(),
      excludeUid: uid,
      excludeEmails: prevEmails,
    });
    if (!check.ok) {
      throw new Error(check.message || 'E-mail inválido ou já vinculado a outro usuário.');
    }
    payload.professionalEmail = dualEmails.professionalEmail;
    payload.secondaryEmail = dualEmails.secondaryEmail;
    payload.email = dualEmails.email;
  }

  const updatedCachedProf: StaffProfileDoc = {
    ...baseProf,
    email: typeof payload.email === 'string' ? payload.email : baseProf.email,
    professionalEmail: dualEmails.professionalEmail,
    secondaryEmail: dualEmails.secondaryEmail,
    ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
    ...(typeof payload.firstName === 'string' ? { firstName: payload.firstName } : {}),
    ...(typeof payload.lastName === 'string' ? { lastName: payload.lastName } : {}),
    ...(typeof payload.whatsapp === 'string' ? { whatsapp: payload.whatsapp } : {}),
    ...(typeof payload.username === 'string' ? { username: payload.username } : {}),
    ...(typeof payload.photoDataUrl === 'string' ? { photoDataUrl: payload.photoDataUrl } : {}),
    ...(Array.isArray(payload.microworkAliases)
      ? { microworkAliases: payload.microworkAliases as string[] }
      : {}),
    ...(payload.role ? { role: sanitizeRole(payload.role) } : {}),
    ...(payload.unidade ? { unidade: normalizeUnitId(payload.unidade) } : {}),
    ...(Array.isArray(payload.unidades) ? { unidades: payload.unidades as UnitId[] } : {}),
    ...(typeof payload.active === 'boolean' ? { active: payload.active } : {}),
    updatedAt: new Date().toISOString(),
  };
  if (patch.photoDataUrl === '') {
    deleteStaffPhotoFromCacheSync({
      uid,
      email: updatedCachedProf.email,
      username: updatedCachedProf.username,
      name: updatedCachedProf.name,
    });
  } else if (updatedCachedProf.photoDataUrl) {
    saveStaffPhotoToCacheSync({
      uid,
      email: updatedCachedProf.email,
      username: updatedCachedProf.username,
      name: updatedCachedProf.name,
      microworkAliases: updatedCachedProf.microworkAliases,
      photoDataUrl: updatedCachedProf.photoDataUrl,
      pendingSync: !hasFirebaseStaffSession(auth.currentUser),
    });
  }

  saveCachedStaffProfiles([
    ...cachedProfiles.filter((p) => p.uid !== uid),
    updatedCachedProf,
  ]);

  const syncedUnits = deriveStaffUnits({
    unidades: updatedCachedProf.unidades,
    unidade: updatedCachedProf.unidade,
    preserveEmpty: Array.isArray(updatedCachedProf.unidades),
  });
  const syncedPrimaryUnit = derivePrimaryUnit(syncedUnits, updatedCachedProf.unidade);

  // Espelha imediatamente ambos os e-mails e unidades no cache local de /staff_invites
  if (
    hasEmailEdit ||
    patch.role ||
    typeof patch.active === 'boolean' ||
    payload.name ||
    patch.unidades !== undefined ||
    patch.unidade !== undefined
  ) {
    const cachedInvites = loadCachedStaffInvites();
    const removeSet = new Set([...prevEmails, ...getAllStaffEmails(updatedCachedProf)]);
    const prevCanon = cachedInvites.find(
      (i) => !isAliasStaffInvite(i) && prevEmails.includes(normalizeStaffEmail(i.email))
    );
    const nextCanonEmail = normalizeStaffEmail(updatedCachedProf.email);
    const nextAliasEmail =
      getAllStaffEmails(updatedCachedProf).find((em) => em !== nextCanonEmail) || '';
    const nextInvites = cachedInvites.filter(
      (i) =>
        !removeSet.has(normalizeStaffEmail(i.email)) &&
        (!i.primaryEmail || !removeSet.has(normalizeStaffEmail(i.primaryEmail)))
    );
    if (nextCanonEmail) {
      const baseInv: StaffInviteDoc = {
        email: nextCanonEmail,
        professionalEmail: updatedCachedProf.professionalEmail,
        secondaryEmail: updatedCachedProf.secondaryEmail,
        isAliasInvite: false,
        primaryEmail: '',
        name: updatedCachedProf.name,
        firstName: updatedCachedProf.firstName || '',
        lastName: updatedCachedProf.lastName || '',
        whatsapp: updatedCachedProf.whatsapp || '',
        username: updatedCachedProf.username || '',
        photoDataUrl: updatedCachedProf.photoDataUrl || '',
        microworkAliases: updatedCachedProf.microworkAliases || [],
        role: updatedCachedProf.role,
        unidade: syncedPrimaryUnit,
        unidades: syncedUnits,
        active: updatedCachedProf.active !== false,
        linkedUids: updatedCachedProf.linkedUids || [uid],
        authProviders: updatedCachedProf.authProviders || [],
        createdByUid: prevCanon?.createdByUid || auth.currentUser?.uid || 'local',
        createdAt: prevCanon?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      nextInvites.push(baseInv);
      if (nextAliasEmail) {
        nextInvites.push({
          ...baseInv,
          email: nextAliasEmail,
          primaryEmail: nextCanonEmail,
          isAliasInvite: true,
        });
      }
      saveCachedStaffInvites(nextInvites);
    }
  }

  const fbUser = auth.currentUser;
  const authorizedCaller = isGestorOrAdminRole(options?.callerRole) || options?.callerUid === uid;
  const enqueueProfilePending = (reason: string) => {
    const serializablePayload: Record<string, unknown> = { ...payload };
    delete serializablePayload.updatedAt;
    delete serializablePayload.photoDataUrl;
    enqueueOfflineMutation({
      entityType: 'staff_profile',
      entityId: uid,
      label: `Perfil: ${updatedCachedProf.name}`,
      action: 'upsert',
      payload: {
        uid,
        email: updatedCachedProf.email,
        professionalEmail: updatedCachedProf.professionalEmail,
        secondaryEmail: updatedCachedProf.secondaryEmail,
        previousEmails: prevEmails,
        hasPhotoUpdate: typeof payload.photoDataUrl === 'string',
        ...serializablePayload,
      },
      baseUpdatedAt: options?.targetProfile?.updatedAt || null,
      actor: {
        uid: fbUser?.uid || options?.callerUid || 'local',
        name: fbUser?.displayName || fbUser?.email || 'Equipe',
        email: fbUser?.email || '',
      },
      lastError: reason,
    });
  };

  if (!hasFirebaseStaffSession(fbUser) && authorizedCaller) {
    const reason = 'Firebase desconectado — edição salva no cache local como Pendente de sincronização.';
    enqueueProfilePending(reason);
    return { synced: false, pendingSync: true, pendingReason: reason };
  }

  try {
    try {
      await updateDoc(ref, payload);
    } catch (updateErr) {
      const uCode = String((updateErr as { code?: string })?.code || '').toLowerCase();
      if (uCode.includes('not-found') && updatedCachedProf.email) {
        await setDoc(
          ref,
          {
            uid,
            email: normalizeStaffEmail(updatedCachedProf.email),
            professionalEmail: updatedCachedProf.professionalEmail || '',
            secondaryEmail: updatedCachedProf.secondaryEmail || '',
            name: updatedCachedProf.name,
            firstName: updatedCachedProf.firstName || '',
            lastName: updatedCachedProf.lastName || '',
            whatsapp: updatedCachedProf.whatsapp || '',
            username: updatedCachedProf.username || '',
            photoDataUrl: updatedCachedProf.photoDataUrl || '',
            microworkAliases: updatedCachedProf.microworkAliases || [],
            role: updatedCachedProf.role,
            unidade: syncedPrimaryUnit,
            unidades: syncedUnits,
            active: updatedCachedProf.active !== false,
            linkedUids: [uid],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } else {
        throw updateErr;
      }
    }
    if (updatedCachedProf.photoDataUrl) {
      saveStaffPhotoToCacheSync({
        uid,
        email: updatedCachedProf.email,
        username: updatedCachedProf.username,
        name: updatedCachedProf.name,
        microworkAliases: updatedCachedProf.microworkAliases,
        photoDataUrl: updatedCachedProf.photoDataUrl,
        pendingSync: false,
      });
    }
    removeOfflineMutation(`staff_profile:${uid}`);
  } catch (err) {
    const code = String((err as { code?: string })?.code || '').toLowerCase();
    if (isOfflineOrQuotaError(err) || (authorizedCaller && code.includes('permission-denied'))) {
      const reason =
        'Firebase/cota indisponível — edição do perfil salva no cache local como Pendente de sincronização.';
      enqueueProfilePending(err instanceof Error ? err.message : String(err));
      return { synced: false, pendingSync: true, pendingReason: reason };
    }
    throw err;
  }

  const canonicalEmail = normalizeStaffEmail(updatedCachedProf.email || options?.email);
  if (canonicalEmail && isValidStaffEmail(canonicalEmail)) {
    const inviteRef = doc(firestore, 'staff_invites', canonicalEmail);
    const inviteSnap = await getDoc(inviteRef).catch(() => null);
    if (inviteSnap?.exists()) {
      const invPatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
        isAliasInvite: false,
        primaryEmail: '',
      };
      if (patch.role) invPatch.role = sanitizeRole(patch.role);
      if (patch.unidades !== undefined) {
        invPatch.unidades = syncedUnits;
        invPatch.unidade = syncedPrimaryUnit;
      } else if (patch.unidade !== undefined) {
        invPatch.unidade = syncedPrimaryUnit;
      }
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
      if (hasEmailEdit) {
        invPatch.professionalEmail = updatedCachedProf.professionalEmail || '';
        invPatch.secondaryEmail = updatedCachedProf.secondaryEmail || '';
      }
      await updateDoc(inviteRef, invPatch).catch(() => {});
    } else if (hasEmailEdit && fbUser) {
      await setDoc(inviteRef, {
        email: canonicalEmail,
        professionalEmail: updatedCachedProf.professionalEmail || '',
        secondaryEmail: updatedCachedProf.secondaryEmail || '',
        primaryEmail: '',
        isAliasInvite: false,
        name: updatedCachedProf.name,
        firstName: updatedCachedProf.firstName || '',
        lastName: updatedCachedProf.lastName || '',
        whatsapp: updatedCachedProf.whatsapp || '',
        username: updatedCachedProf.username || '',
        photoDataUrl: updatedCachedProf.photoDataUrl || '',
        microworkAliases: updatedCachedProf.microworkAliases || [],
        role: updatedCachedProf.role,
        unidade: syncedPrimaryUnit,
        unidades: syncedUnits,
        active: updatedCachedProf.active !== false,
        linkedUids: updatedCachedProf.linkedUids || [uid],
        authProviders: updatedCachedProf.authProviders || [],
        createdByUid: fbUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    if ((hasEmailEdit || patch.unidades !== undefined || patch.unidade !== undefined || patch.role !== undefined) && fbUser) {
      await syncAliasInviteMirrors({
        canonicalEmail,
        professionalEmail: updatedCachedProf.professionalEmail || '',
        secondaryEmail: updatedCachedProf.secondaryEmail || '',
        inviteFields: {
          name: updatedCachedProf.name,
          firstName: updatedCachedProf.firstName || '',
          lastName: updatedCachedProf.lastName || '',
          whatsapp: updatedCachedProf.whatsapp || '',
          username: updatedCachedProf.username || '',
          photoDataUrl: updatedCachedProf.photoDataUrl || '',
          microworkAliases: updatedCachedProf.microworkAliases || [],
          role: updatedCachedProf.role,
          unidade: syncedPrimaryUnit,
          unidades: syncedUnits,
          active: updatedCachedProf.active !== false,
          linkedUids: updatedCachedProf.linkedUids || [uid],
          authProviders: updatedCachedProf.authProviders || [],
          createdByUid: fbUser.uid,
        },
        previousEmails: prevEmails,
        callerEmail: fbUser.email || '',
      }).catch(() => {});
    }
  }
  return { synced: true, pendingSync: false };
}

export async function seedMissingLegacyInvitesToCloud(
  missingInvites: StaffInviteDoc[],
  callerRole?: StaffRole | UserRole | null
): Promise<number> {
  if (!missingInvites.length) return 0;
  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser || !isGestorOrAdminRole(callerRole)) {
    return 0;
  }
  let created = 0;
  for (const inv of missingInvites) {
    try {
      const dual = normalizeDualStaffEmails({
        email: inv.email,
        professionalEmail: inv.professionalEmail,
        secondaryEmail: inv.secondaryEmail,
      });
      const ref = doc(firestore, 'staff_invites', inv.email);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          email: inv.email,
          professionalEmail: dual.professionalEmail,
          secondaryEmail: dual.secondaryEmail,
          primaryEmail: '',
          isAliasInvite: false,
          name: inv.name,
          firstName: inv.firstName || '',
          lastName: inv.lastName || '',
          whatsapp: inv.whatsapp || '',
          username: inv.username || '',
          photoDataUrl: inv.photoDataUrl || '',
          microworkAliases: inv.microworkAliases || [],
          role: inv.role,
          active: inv.active,
          createdByUid: fbUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created += 1;
      }
    } catch (err) {
      if (isOfflineOrQuotaError(err)) break;
    }
  }
  return created;
}

export function createStaffSyncHandlers(): {
  staff_invite: OfflineSyncHandler;
  staff_profile: OfflineSyncHandler;
} {
  return {
    staff_invite: {
      applyMutation: async (item: OfflineMutationItem) => {
        const fbUser = auth.currentUser;
        if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
          const err = new Error('Sessão Firebase indisponível.') as Error & { code?: string };
          err.code = 'unavailable';
          throw err;
        }
        const email = normalizeStaffEmail(item.entityId);
        const p = item.payload || {};
        if (item.action === 'delete') {
          const allEmails = Array.isArray(p.allEmails)
            ? p.allEmails.map((x) => normalizeStaffEmail(String(x))).filter(Boolean)
            : [email];
          for (const em of allEmails) {
            if (isValidStaffEmail(em) && !isBootstrappedAdminEmail(em)) {
              await deleteDoc(doc(firestore, 'staff_invites', em)).catch(() => {});
            }
          }
          return;
        }
        const cachedInv = loadCachedStaffInvites().find(
          (i) => !isAliasStaffInvite(i) && normalizeStaffEmail(i.email) === email
        );
        const dual = normalizeDualStaffEmails({
          email,
          professionalEmail:
            cachedInv?.professionalEmail ?? (typeof p.professionalEmail === 'string' ? p.professionalEmail : undefined),
          secondaryEmail:
            cachedInv?.secondaryEmail ?? (typeof p.secondaryEmail === 'string' ? p.secondaryEmail : undefined),
        });
        const photoDataUrl =
          cachedInv?.photoDataUrl !== undefined ? cachedInv.photoDataUrl : '';
        const ref = doc(firestore, 'staff_invites', email);
        const snap = await getDoc(ref);
        const syncedUnits = deriveStaffUnits({
          unidades: cachedInv?.unidades ?? p.unidades,
          unidade: cachedInv?.unidade ?? p.unidade,
          preserveEmpty: Array.isArray(cachedInv?.unidades ?? p.unidades),
        });
        const baseFields = {
          professionalEmail: dual.professionalEmail,
          secondaryEmail: dual.secondaryEmail,
          primaryEmail: '',
          isAliasInvite: false,
          name: String(cachedInv?.name || p.name || email),
          firstName: String(cachedInv?.firstName || p.firstName || ''),
          lastName: String(cachedInv?.lastName || p.lastName || ''),
          whatsapp: String(cachedInv?.whatsapp || p.whatsapp || ''),
          username: sanitizeStaffUsername(String(cachedInv?.username || p.username || '')),
          microworkAliases:
            cachedInv?.microworkAliases ||
            (Array.isArray(p.microworkAliases) ? p.microworkAliases.map(String) : []),
          photoDataUrl,
          role: sanitizeRole(cachedInv?.role || p.role),
          unidade: derivePrimaryUnit(syncedUnits, cachedInv?.unidade ?? p.unidade),
          unidades: syncedUnits,
          active: cachedInv ? cachedInv.active !== false : p.active !== false,
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) {
          await updateDoc(ref, baseFields);
        } else {
          await setDoc(ref, {
            email,
            ...baseFields,
            createdByUid: fbUser.uid,
            createdAt: serverTimestamp(),
          });
        }
        await syncAliasInviteMirrors({
          canonicalEmail: email,
          professionalEmail: dual.professionalEmail,
          secondaryEmail: dual.secondaryEmail,
          inviteFields: {
            name: baseFields.name,
            firstName: baseFields.firstName,
            lastName: baseFields.lastName,
            whatsapp: baseFields.whatsapp,
            username: baseFields.username,
            photoDataUrl: baseFields.photoDataUrl,
            microworkAliases: baseFields.microworkAliases,
            role: baseFields.role,
            unidade: baseFields.unidade,
            unidades: baseFields.unidades,
            active: baseFields.active,
            linkedUids: cachedInv?.linkedUids || [],
            authProviders: cachedInv?.authProviders || [],
            createdByUid: fbUser.uid,
          },
          previousEmails: Array.isArray(p.previousEmails) ? p.previousEmails.map(String) : [],
          callerEmail: fbUser.email || '',
        }).catch(() => {});
      },
    },
    staff_profile: {
      applyMutation: async (item: OfflineMutationItem) => {
        const fbUser = auth.currentUser;
        if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
          const err = new Error('Sessão Firebase indisponível.') as Error & { code?: string };
          err.code = 'unavailable';
          throw err;
        }
        const uid = item.entityId;
        const p = item.payload || {};
        if (item.action === 'delete') {
          await deleteDoc(doc(firestore, 'staff_profiles', uid));
          const allEmails = Array.isArray(p.allEmails)
            ? p.allEmails.map((x) => normalizeStaffEmail(String(x))).filter(Boolean)
            : [];
          for (const em of allEmails) {
            if (isValidStaffEmail(em) && !isBootstrappedAdminEmail(em)) {
              await deleteDoc(doc(firestore, 'staff_invites', em)).catch(() => {});
            }
          }
          return;
        }
        const cachedProf = loadCachedStaffProfiles().find((pr) => pr.uid === uid);
        const patchPayload: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (cachedProf?.email || p.email) {
          patchPayload.email = normalizeStaffEmail(String(cachedProf?.email || p.email));
        }
        if (cachedProf?.professionalEmail !== undefined || p.professionalEmail !== undefined) {
          patchPayload.professionalEmail = normalizeStaffEmail(
            String(cachedProf?.professionalEmail ?? p.professionalEmail ?? '')
          );
        }
        if (cachedProf?.secondaryEmail !== undefined || p.secondaryEmail !== undefined) {
          patchPayload.secondaryEmail = normalizeStaffEmail(
            String(cachedProf?.secondaryEmail ?? p.secondaryEmail ?? '')
          );
        }
        if (cachedProf?.name || p.name) patchPayload.name = String(cachedProf?.name || p.name);
        if (cachedProf?.firstName !== undefined || p.firstName !== undefined) {
          patchPayload.firstName = String(cachedProf?.firstName ?? p.firstName ?? '');
        }
        if (cachedProf?.lastName !== undefined || p.lastName !== undefined) {
          patchPayload.lastName = String(cachedProf?.lastName ?? p.lastName ?? '');
        }
        if (cachedProf?.whatsapp !== undefined || p.whatsapp !== undefined) {
          patchPayload.whatsapp = String(cachedProf?.whatsapp ?? p.whatsapp ?? '');
        }
        if (cachedProf?.username !== undefined || p.username !== undefined) {
          patchPayload.username = sanitizeStaffUsername(
            String(cachedProf?.username ?? p.username ?? '')
          );
        }
        if (p.hasPhotoUpdate && cachedProf) {
          patchPayload.photoDataUrl = cachedProf.photoDataUrl || '';
        }
        if (cachedProf?.microworkAliases || p.microworkAliases) {
          patchPayload.microworkAliases =
            cachedProf?.microworkAliases ||
            (Array.isArray(p.microworkAliases) ? p.microworkAliases.map(String) : []);
        }
        if (cachedProf?.role || p.role) patchPayload.role = sanitizeRole(cachedProf?.role || p.role);
        const rawSyncedUnits = cachedProf?.unidades ?? p.unidades;
        const syncedUnits =
          rawSyncedUnits !== undefined
            ? deriveStaffUnits({
                unidades: rawSyncedUnits,
                unidade: cachedProf?.unidade ?? p.unidade,
                preserveEmpty: Array.isArray(rawSyncedUnits),
              })
            : undefined;
        if (syncedUnits !== undefined) {
          patchPayload.unidades = syncedUnits;
          patchPayload.unidade = derivePrimaryUnit(syncedUnits, cachedProf?.unidade ?? p.unidade);
        } else if (cachedProf?.unidade || p.unidade) {
          patchPayload.unidade = normalizeUnitId(cachedProf?.unidade ?? p.unidade);
        }
        if (typeof cachedProf?.active === 'boolean') patchPayload.active = cachedProf.active;
        await updateDoc(doc(firestore, 'staff_profiles', uid), patchPayload);
        if (
          typeof patchPayload.email === 'string' &&
          (patchPayload.professionalEmail !== undefined ||
            patchPayload.secondaryEmail !== undefined ||
            patchPayload.unidades !== undefined)
        ) {
          await syncAliasInviteMirrors({
            canonicalEmail: patchPayload.email,
            professionalEmail: String(patchPayload.professionalEmail || ''),
            secondaryEmail: String(patchPayload.secondaryEmail || ''),
            inviteFields: {
              name: String(patchPayload.name || cachedProf?.name || patchPayload.email),
              firstName: String(patchPayload.firstName || cachedProf?.firstName || ''),
              lastName: String(patchPayload.lastName || cachedProf?.lastName || ''),
              whatsapp: String(patchPayload.whatsapp || cachedProf?.whatsapp || ''),
              username: String(patchPayload.username || cachedProf?.username || ''),
              photoDataUrl: String(cachedProf?.photoDataUrl || ''),
              microworkAliases: cachedProf?.microworkAliases || [],
              role: sanitizeRole(cachedProf?.role || p.role),
              unidade: derivePrimaryUnit(syncedUnits, cachedProf?.unidade ?? p.unidade),
              unidades: syncedUnits,
              active: cachedProf ? cachedProf.active !== false : true,
              linkedUids: cachedProf?.linkedUids || [uid],
              authProviders: cachedProf?.authProviders || [],
              createdByUid: fbUser.uid,
            },
            previousEmails: Array.isArray(p.previousEmails) ? p.previousEmails.map(String) : [],
            callerEmail: fbUser.email || '',
          }).catch(() => {});
        }
      },
    },
  };
}
