import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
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
  createdAt?: string;
  updatedAt?: string;
}

export interface StaffInviteDoc {
  email: string;
  name: string;
  role: StaffRole;
  active: boolean;
  createdByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export function normalizeStaffEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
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

/**
 * Resolve o perfil RBAC do usuário atualmente autenticado no Firebase Auth.
 * - E-mails de bootstrap recebem role 'admin' e garantem /staff_profiles/{uid}.
 * - Demais contas Google precisam existir em /staff_profiles/{uid} ou /staff_invites/{email} (criado por um Admin).
 */
export async function resolveCurrentFirebaseStaffProfile(): Promise<StaffProfileDoc | null> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !fbUser.email) {
    return null;
  }

  const email = normalizeStaffEmail(fbUser.email);
  const uid = fbUser.uid;
  const fallbackName = String(fbUser.displayName || email.split('@')[0] || 'Funcionário')
    .trim()
    .slice(0, 120);

  // 1. Admin de bootstrap
  if (isBootstrappedAdminEmail(email)) {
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const data = snap.data();
        if (data.active !== true || !isAdminRole(data.role)) {
          await updateDoc(profileRef, {
            email,
            name: fallbackName,
            role: data.role === 'superadmin' ? 'superadmin' : 'admin',
            active: true,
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
    };
  }

  // 2. Perfil já provisionado em /staff_profiles/{uid}
  try {
    const profileRef = doc(firestore, 'staff_profiles', uid);
    const snap = await getDoc(profileRef);
    if (snap.exists()) {
      const data = snap.data();
      if (data.active === true) {
        return {
          uid,
          email: normalizeStaffEmail(data.email || email),
          name: String(data.name || fallbackName),
          role: sanitizeRole(data.role),
          active: true,
          createdAt: toIso(data.createdAt),
          updatedAt: toIso(data.updatedAt),
        };
      }
      return null;
    }
  } catch {
    // Segue para tentativa de convite
  }

  // 3. Verifica convite autorizado em /staff_invites/{email} e provisiona /staff_profiles/{uid}
  try {
    const inviteRef = doc(firestore, 'staff_invites', email);
    const inviteSnap = await getDoc(inviteRef);
    if (!inviteSnap.exists()) {
      return null;
    }
    const invite = inviteSnap.data();
    if (invite.active !== true) {
      return null;
    }
    const role = sanitizeRole(invite.role);
    const name = String(invite.name || fallbackName).trim().slice(0, 120) || fallbackName;
    const profileRef = doc(firestore, 'staff_profiles', uid);
    await setDoc(profileRef, {
      uid,
      email,
      name,
      role,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      uid,
      email,
      name,
      role,
      active: true,
    };
  } catch {
    return null;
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
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    });
  });
  return items.sort((a, b) => a.email.localeCompare(b.email));
}

export async function upsertStaffInvite(input: {
  email: string;
  name: string;
  role: StaffRole;
  active?: boolean;
}): Promise<StaffInviteDoc> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    throw new Error('Entre com uma conta Google de Administrador para gerenciar funcionários.');
  }
  const email = normalizeStaffEmail(input.email);
  if (!email || !/^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/.test(email)) {
    throw new Error('Informe um e-mail Google válido.');
  }
  const name = String(input.name || email.split('@')[0]).trim().slice(0, 120);
  const role = sanitizeRole(input.role);
  const active = input.active !== false;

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
  patch: { role?: StaffRole; active?: boolean; name?: string }
): Promise<void> {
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
}
