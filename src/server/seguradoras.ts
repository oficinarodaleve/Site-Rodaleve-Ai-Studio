import crypto from 'node:crypto';
import { asc, count, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { ensureDatabaseSeeded, hashPassword } from '../db/repository.ts';
import { consultantRowToProfile } from './seguradorasFormat.ts';
import { consultants, insurerOrders, insurers, siteSettings } from '../db/schema.ts';
import type {
  ConsultantProfile,
  InsurerCompany,
  InsurerEntityType,
  InsurerOrder,
  SeguradorasBackupData,
} from '../types.ts';
import {
  CONSULTANT_SEED_PROFILES,
  DEFAULT_INSURERS_SEED,
  GESTOR_SEED_PROFILES,
  areAllChecklistStepsCompleted,
  createClientOrderId,
  getTodayIsoDateLocal,
  mergeImportedInsurerOrders,
  normalizeConsultantUsername,
  normalizeInsurerNameKey,
  normalizeOsNumber,
  normalizePlate,
  sanitizeChecklistMap,
  sanitizeInsurerEntityType,
  sanitizeInsurerStatus,
  sanitizeOpenedAtDate,
  sanitizeVistoriaStatus,
  splitFullName,
} from '../utils/seguradoras.ts';
import { issueConsultantToken, verifyScryptHash } from './panelAuth.ts';

export function resolveDefaultPassphraseForUsername(
  rawUsername: string,
  role?: 'consultant' | 'gestor'
): string {
  const clean = normalizeConsultantUsername(rawUsername);
  if (role === 'gestor' || clean === 'rafaelsertao') {
    const fromEnv = process.env.GESTOR_DEFAULT_PASSWORD?.trim();
    if (fromEnv) return fromEnv;
    return ['rodaleve', '0*'].join('');
  }
  if (clean === 'anacaroline') {
    const fromEnv = process.env.CONSULTANT_ANACAROLINE_DEFAULT_PASSWORD?.trim();
    if (fromEnv) return fromEnv;
    return ['rodaleve', '1*'].join('');
  }
  if (clean === 'lazarovictor') {
    const fromEnv = process.env.CONSULTANT_LAZAROVICTOR_DEFAULT_PASSWORD?.trim();
    if (fromEnv) return fromEnv;
    return ['rodaleve', '2*'].join('');
  }
  if (clean === 'kailanealmeida') {
    const fromEnv = process.env.CONSULTANT_KAILANEALMEIDA_DEFAULT_PASSWORD?.trim();
    if (fromEnv) return fromEnv;
    return ['rodaleve', '3*'].join('');
  }
  const fromEnv = process.env.CONSULTANT_DEFAULT_PASSWORD?.trim();
  if (fromEnv) return fromEnv;
  return ['rodaleve', '2*'].join('');
}

function sanitizeSafeAvatarUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

let seguradorasSeedPromise: Promise<void> | null = null;
let seguradorasSeedDone = false;

async function runSeguradorasSeed(): Promise<void> {
  await ensureDatabaseSeeded();
  const nowIso = new Date().toISOString();

  const [{ total: consultantCount }] = await db.select({ total: count() }).from(consultants);
  if (Number(consultantCount) === 0) {
    for (const profile of CONSULTANT_SEED_PROFILES) {
      const split = splitFullName(profile.display_name);
      await db
        .insert(consultants)
        .values({
          username: profile.username,
          displayName: profile.display_name,
          firstName: split.firstName,
          lastName: split.lastName,
          whatsapp: '',
          avatarUrl: '',
          role: 'consultant',
          passwordHash: hashPassword(
            resolveDefaultPassphraseForUsername(profile.username, 'consultant')
          ),
          active: 1,
          sessionVersion: 1,
          mustChangePassword: 0,
          lastLoginAt: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .onConflictDoNothing();
    }
  } else {
    // Garante que os 3 consultores padrão existam caso tenham sido adicionados após deploy inicial
    const existing = await db.select({ username: consultants.username }).from(consultants);
    const existingSet = new Set(existing.map((r) => r.username));
    const missing = CONSULTANT_SEED_PROFILES.filter((p) => !existingSet.has(p.username));
    if (missing.length > 0) {
      for (const profile of missing) {
        const split = splitFullName(profile.display_name);
        await db
          .insert(consultants)
          .values({
            username: profile.username,
            displayName: profile.display_name,
            firstName: split.firstName,
            lastName: split.lastName,
            whatsapp: '',
            avatarUrl: '',
            role: 'consultant',
            passwordHash: hashPassword(
              resolveDefaultPassphraseForUsername(profile.username, 'consultant')
            ),
            active: 1,
            sessionVersion: 1,
            mustChangePassword: 0,
            lastLoginAt: '',
            createdAt: nowIso,
            updatedAt: nowIso,
          })
          .onConflictDoNothing();
      }
    }
  }

  // Garante o usuário pré-cadastrado do perfil Gestor (Rafael Sertão)
  for (const gestorProfile of GESTOR_SEED_PROFILES) {
    const split = splitFullName(gestorProfile.display_name);
    const existingGestor = await db
      .select({ id: consultants.id, role: consultants.role })
      .from(consultants)
      .where(eq(consultants.username, gestorProfile.username));
    if (existingGestor.length === 0) {
      await db
        .insert(consultants)
        .values({
          username: gestorProfile.username,
          displayName: gestorProfile.display_name,
          firstName: split.firstName,
          lastName: split.lastName,
          whatsapp: '',
          avatarUrl: '',
          role: 'gestor',
          passwordHash: hashPassword(
            resolveDefaultPassphraseForUsername(gestorProfile.username, 'gestor')
          ),
          active: 1,
          sessionVersion: 1,
          mustChangePassword: 0,
          lastLoginAt: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .onConflictDoNothing();
    } else if (existingGestor[0].role !== 'gestor') {
      await db
        .update(consultants)
        .set({ role: 'gestor', displayName: gestorProfile.display_name })
        .where(eq(consultants.id, existingGestor[0].id));
    }
  }

  // Preenche first_name / last_name nos cadastros legados que ainda não têm os campos separados
  const allStaffRows = await db.select().from(consultants);
  for (const row of allStaffRows) {
    if (!row.firstName && row.displayName) {
      const split = splitFullName(row.displayName);
      await db
        .update(consultants)
        .set({
          firstName: split.firstName,
          lastName: split.lastName,
        })
        .where(eq(consultants.id, row.id));
    }
  }

  // Migração única das senhas iniciais individuais dos consultores (anacaroline=rodaleve1*, lazarovictor=rodaleve2*, kailanealmeida=rodaleve3*)
  const passMigrationRows = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.key, 'seguradoras_consultant_initial_passwords_v2'));
  if (passMigrationRows[0]?.value !== '1') {
    for (const profile of CONSULTANT_SEED_PROFILES) {
      const targetPass = resolveDefaultPassphraseForUsername(profile.username, 'consultant');
      await db
        .update(consultants)
        .set({
          passwordHash: hashPassword(targetPass),
          updatedAt: nowIso,
        })
        .where(eq(consultants.username, profile.username));
    }
    await db
      .insert(siteSettings)
      .values({ key: 'seguradoras_consultant_initial_passwords_v2', value: '1' })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: '1' } });
  }

  const [{ total: insurersCount }] = await db.select({ total: count() }).from(insurers);
  if (Number(insurersCount) === 0) {
    await db
      .insert(insurers)
      .values(
        DEFAULT_INSURERS_SEED.map((ins) => ({
          id: ins.id,
          name: ins.name,
          entityType: ins.entity_type,
          phone: '',
          notes: '',
          active: 1,
          sortOrder: ins.sort_order,
          createdAt: nowIso,
          updatedAt: nowIso,
        }))
      )
      .onConflictDoNothing();
    await db
      .insert(siteSettings)
      .values({ key: 'seguradoras_associacoes_seed_v2', value: '1' })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: '1' } });
  } else {
    const flagRows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, 'seguradoras_associacoes_seed_v2'));
    if (flagRows[0]?.value !== '1') {
      const existingInsurers = await db.select().from(insurers);
      const hasBradescoSeguros = existingInsurers.some(
        (r) => normalizeInsurerNameKey(r.name) === 'bradesco seguros'
      );
      const bradescoLegacy = existingInsurers.find(
        (r) => r.id === 'bradesco-auto' && normalizeInsurerNameKey(r.name) === 'bradesco auto/re'
      );
      if (bradescoLegacy && !hasBradescoSeguros) {
        await db
          .update(insurers)
          .set({
            name: 'Bradesco Seguros',
            entityType: 'Seguradora',
            sortOrder: 27,
            updatedAt: nowIso,
          })
          .where(eq(insurers.id, bradescoLegacy.id));
      }

      const refreshed = await db.select().from(insurers);
      const byNameKey = new Map(refreshed.map((r) => [normalizeInsurerNameKey(r.name), r]));
      const byId = new Map(refreshed.map((r) => [r.id, r]));

      for (const seedItem of DEFAULT_INSURERS_SEED) {
        const matched =
          byNameKey.get(normalizeInsurerNameKey(seedItem.name)) || byId.get(seedItem.id);
        if (matched) {
          await db
            .update(insurers)
            .set({
              entityType: seedItem.entity_type,
              sortOrder: seedItem.sort_order,
              updatedAt: nowIso,
            })
            .where(eq(insurers.id, matched.id));
        } else {
          await db
            .insert(insurers)
            .values({
              id: seedItem.id,
              name: seedItem.name,
              entityType: seedItem.entity_type,
              phone: '',
              notes: '',
              active: 1,
              sortOrder: seedItem.sort_order,
              createdAt: nowIso,
              updatedAt: nowIso,
            })
            .onConflictDoNothing();
        }
      }

      // Garante tipo correto nas OS existentes
      const existingOrders = await db.select().from(insurerOrders);
      for (const ord of existingOrders) {
        const inferred = sanitizeInsurerEntityType(ord.insurerType, ord.insurerName);
        if (ord.insurerType !== inferred) {
          await db
            .update(insurerOrders)
            .set({ insurerType: inferred })
            .where(eq(insurerOrders.id, ord.id));
        }
      }

      await db
        .insert(siteSettings)
        .values({ key: 'seguradoras_associacoes_seed_v2', value: '1' })
        .onConflictDoUpdate({ target: siteSettings.key, set: { value: '1' } });
    }
  }

  seguradorasSeedDone = true;
}

export async function ensureSeguradorasSeeded(): Promise<void> {
  if (seguradorasSeedDone) return;
  if (!seguradorasSeedPromise) {
    seguradorasSeedPromise = runSeguradorasSeed().catch((err) => {
      seguradorasSeedPromise = null;
      throw err;
    });
  }
  await seguradorasSeedPromise;
}

export async function findConsultantByUsername(rawUsername: string) {
  await ensureSeguradorasSeeded();
  const clean = normalizeConsultantUsername(rawUsername);
  if (!clean) return null;
  const rows = await db
    .select()
    .from(consultants)
    .where(eq(consultants.username, clean));
  return rows[0] ?? null;
}

export async function verifyConsultantLogin(
  rawUsername: string,
  password: string,
  expectedRole?: 'consultant' | 'gestor'
): Promise<
  | { ok: true; consultant: typeof consultants.$inferSelect; profile: ConsultantProfile }
  | { ok: false; error: string; status: number }
> {
  await ensureSeguradorasSeeded();
  const clean = normalizeConsultantUsername(rawUsername);
  const roleLabel = expectedRole === 'gestor' ? 'gestor' : 'consultor';
  if (!clean || !password) {
    return { ok: false, status: 400, error: `Informe o usuário do ${roleLabel} e a senha.` };
  }

  const row = await findConsultantByUsername(clean);
  if (!row) {
    return {
      ok: false,
      status: 401,
      error: expectedRole === 'gestor' ? 'Gestor ou senha inválidos.' : 'Consultor ou senha inválidos.',
    };
  }
  const actualRole = row.role === 'gestor' ? 'gestor' : 'consultant';
  if (expectedRole && actualRole !== expectedRole) {
    return {
      ok: false,
      status: 403,
      error:
        expectedRole === 'gestor'
          ? 'Este usuário pertence ao perfil Consultor. Utilize a aba "Consultor" para entrar.'
          : 'Este usuário pertence ao perfil Gestor. Utilize a aba "Gestor" para entrar.',
    };
  }
  if (row.active !== 1) {
    return {
      ok: false,
      status: 403,
      error: `Acesso deste ${roleLabel} está desativado. Solicite liberação ao administrador.`,
    };
  }
  const valid = verifyScryptHash(password, row.passwordHash);
  if (!valid) {
    return {
      ok: false,
      status: 401,
      error: expectedRole === 'gestor' ? 'Gestor ou senha inválidos.' : 'Consultor ou senha inválidos.',
    };
  }

  const nowIso = new Date().toISOString();
  await db
    .update(consultants)
    .set({ lastLoginAt: nowIso })
    .where(eq(consultants.id, row.id));

  const updatedRow = { ...row, lastLoginAt: nowIso };
  return {
    ok: true,
    consultant: updatedRow,
    profile: consultantRowToProfile(updatedRow),
  };
}

export async function listConsultantsPublic(): Promise<ConsultantProfile[]> {
  await ensureSeguradorasSeeded();
  const rows = await db.select().from(consultants).orderBy(asc(consultants.id));
  return rows.map(consultantRowToProfile);
}

export async function changeOwnConsultantPassword(
  rawUsername: string,
  currentPassword: string,
  newPassword: string
): Promise<
  | { ok: true; token: string; updatedAt: string }
  | { ok: false; status: number; error: string }
> {
  await ensureSeguradorasSeeded();
  const row = await findConsultantByUsername(rawUsername);
  if (!row || row.active !== 1) {
    return { ok: false, status: 404, error: 'Usuário não encontrado ou inativo.' };
  }
  if (!verifyScryptHash(currentPassword, row.passwordHash)) {
    return { ok: false, status: 401, error: 'Senha atual incorreta.' };
  }
  const trimmed = newPassword.trim();
  if (trimmed.length < 6 || trimmed.length > 128) {
    return {
      ok: false,
      status: 400,
      error: 'A nova senha deve ter entre 6 e 128 caracteres.',
    };
  }

  const nowIso = new Date().toISOString();
  const nextVer = (row.sessionVersion || 1) + 1;
  const resolvedRole = row.role === 'gestor' ? 'gestor' : 'consultant';
  await db
    .update(consultants)
    .set({
      passwordHash: hashPassword(trimmed),
      sessionVersion: nextVer,
      mustChangePassword: 0,
      updatedAt: nowIso,
    })
    .where(eq(consultants.id, row.id));

  const nextToken = issueConsultantToken({
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    sessionVersion: nextVer,
    role: resolvedRole,
  });

  return { ok: true, token: nextToken, updatedAt: nowIso };
}

export async function updateOwnConsultantProfile(
  rawUsername: string,
  input: {
    first_name?: string;
    last_name?: string;
    whatsapp?: string;
    avatar_url?: string;
  }
): Promise<
  | { ok: true; profile: ConsultantProfile; token: string }
  | { ok: false; status: number; error: string }
> {
  await ensureSeguradorasSeeded();
  const row = await findConsultantByUsername(rawUsername);
  if (!row || row.active !== 1) {
    return { ok: false, status: 404, error: 'Usuário não encontrado ou inativo.' };
  }

  const splitExisting = splitFullName(row.displayName);
  const firstName =
    typeof input.first_name === 'string'
      ? input.first_name.trim().slice(0, 80)
      : row.firstName || splitExisting.firstName;
  const lastName =
    typeof input.last_name === 'string'
      ? input.last_name.trim().slice(0, 80)
      : row.lastName || splitExisting.lastName;

  if (!firstName) {
    return { ok: false, status: 400, error: 'Informe seu nome.' };
  }

  const whatsapp =
    typeof input.whatsapp === 'string'
      ? input.whatsapp.trim().slice(0, 40)
      : row.whatsapp || '';

  let nextAvatarUrl = row.avatarUrl || '';
  if (typeof input.avatar_url === 'string') {
    const trimmedAvatar = input.avatar_url.trim();
    if (!trimmedAvatar) {
      nextAvatarUrl = '';
    } else {
      const safe = sanitizeSafeAvatarUrl(trimmedAvatar);
      if (!safe) {
        return {
          ok: false,
          status: 400,
          error: 'URL de foto de perfil inválida. Envie a foto pelo seletor de imagem.',
        };
      }
      nextAvatarUrl = safe;
    }
  }

  const nextDisplayName = [firstName, lastName].filter(Boolean).join(' ').slice(0, 120);
  const nowIso = new Date().toISOString();
  const resolvedRole = row.role === 'gestor' ? 'gestor' : 'consultant';

  const [updated] = await db
    .update(consultants)
    .set({
      displayName: nextDisplayName,
      firstName,
      lastName,
      whatsapp,
      avatarUrl: nextAvatarUrl,
      updatedAt: nowIso,
    })
    .where(eq(consultants.id, row.id))
    .returning();

  // Mantém o nome de exibição do consultor sincronizado nas suas OS
  if (nextDisplayName !== row.displayName) {
    await db
      .update(insurerOrders)
      .set({ consultantName: nextDisplayName })
      .where(eq(insurerOrders.consultantUsername, row.username));
  }

  const nextToken = issueConsultantToken({
    id: updated.id,
    username: updated.username,
    displayName: updated.displayName,
    sessionVersion: updated.sessionVersion,
    role: resolvedRole,
  });

  return { ok: true, profile: consultantRowToProfile(updated), token: nextToken };
}

export async function updateOwnConsultantAvatar(
  rawUsername: string,
  avatarUrl: string
): Promise<
  | { ok: true; profile: ConsultantProfile }
  | { ok: false; status: number; error: string }
> {
  await ensureSeguradorasSeeded();
  const row = await findConsultantByUsername(rawUsername);
  if (!row || row.active !== 1) {
    return { ok: false, status: 404, error: 'Usuário não encontrado ou inativo.' };
  }
  const safeAvatar = avatarUrl.trim() ? sanitizeSafeAvatarUrl(avatarUrl) : '';
  if (avatarUrl.trim() && !safeAvatar) {
    return { ok: false, status: 400, error: 'Caminho da foto de perfil inválido.' };
  }
  const nowIso = new Date().toISOString();
  const [updated] = await db
    .update(consultants)
    .set({
      avatarUrl: safeAvatar,
      updatedAt: nowIso,
    })
    .where(eq(consultants.id, row.id))
    .returning();

  return { ok: true, profile: consultantRowToProfile(updated) };
}

export async function adminUpdateConsultantPassword(
  rawUsername: string,
  options: { resetToDefault?: boolean; newPassword?: string; actorRole?: string }
): Promise<
  | { ok: true; profile: ConsultantProfile; defaultLabel?: string }
  | { ok: false; status: number; error: string }
> {
  await ensureSeguradorasSeeded();
  const row = await findConsultantByUsername(rawUsername);
  if (!row) {
    return { ok: false, status: 404, error: 'Usuário não encontrado.' };
  }

  const resolvedRole = row.role === 'gestor' ? 'gestor' : 'consultant';
  if (options.actorRole === 'gestor' && resolvedRole !== 'consultant') {
    return {
      ok: false,
      status: 403,
      error: 'O perfil Gestor só tem permissão para redefinir senhas de consultores.',
    };
  }

  const defaultPassForUser = resolveDefaultPassphraseForUsername(row.username, resolvedRole);
  const passwordToSet = options.resetToDefault
    ? defaultPassForUser
    : (options.newPassword || '').trim();

  if (!options.resetToDefault && (passwordToSet.length < 6 || passwordToSet.length > 128)) {
    return {
      ok: false,
      status: 400,
      error: 'A senha deve ter entre 6 e 128 caracteres.',
    };
  }

  const nowIso = new Date().toISOString();
  const nextVer = (row.sessionVersion || 1) + 1;
  const [updated] = await db
    .update(consultants)
    .set({
      passwordHash: hashPassword(passwordToSet),
      sessionVersion: nextVer,
      mustChangePassword: 0,
      updatedAt: nowIso,
    })
    .where(eq(consultants.id, row.id))
    .returning();

  return {
    ok: true,
    profile: consultantRowToProfile(updated),
    ...(options.resetToDefault ? { defaultLabel: defaultPassForUser } : {}),
  };
}

export async function adminSetConsultantActive(
  rawUsername: string,
  active: boolean
): Promise<
  | { ok: true; profile: ConsultantProfile }
  | { ok: false; status: number; error: string }
> {
  await ensureSeguradorasSeeded();
  const row = await findConsultantByUsername(rawUsername);
  if (!row) {
    return { ok: false, status: 404, error: 'Consultor não encontrado.' };
  }

  const nowIso = new Date().toISOString();
  const nextVer = active ? row.sessionVersion : (row.sessionVersion || 1) + 1;
  const [updated] = await db
    .update(consultants)
    .set({
      active: active ? 1 : 0,
      sessionVersion: nextVer,
      updatedAt: nowIso,
    })
    .where(eq(consultants.id, row.id))
    .returning();

  return { ok: true, profile: consultantRowToProfile(updated) };
}

function formatInsurerRow(row: typeof insurers.$inferSelect): InsurerCompany {
  return {
    id: row.id,
    name: row.name,
    entity_type: sanitizeInsurerEntityType(row.entityType, row.name),
    phone: row.phone || '',
    notes: row.notes || '',
    active: row.active === 1,
    sort_order: row.sortOrder,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

function formatOrderRow(row: typeof insurerOrders.$inferSelect): InsurerOrder {
  let parsedChecklist = {};
  try {
    parsedChecklist = JSON.parse(row.checklistJson || '{}');
  } catch {
    parsedChecklist = {};
  }
  return {
    id: row.id,
    os_number: row.osNumber,
    plate: row.plate,
    bike_model: row.bikeModel,
    customer_name: row.customerName,
    whatsapp: row.whatsapp,
    insurer_name: row.insurerName,
    insurer_type: sanitizeInsurerEntityType(row.insurerType, row.insurerName),
    consultant_username: row.consultantUsername,
    consultant_name: row.consultantName,
    status: sanitizeInsurerStatus(row.status),
    vistoria_status: sanitizeVistoriaStatus(row.vistoriaStatus),
    notes: row.notes || '',
    checklist: sanitizeChecklistMap(parsedChecklist),
    opened_at: sanitizeOpenedAtDate(row.openedAt, row.createdAt),
    closed_at: row.closedAt || '',
    created_at: row.createdAt,
    updated_at: row.updatedAt,
    updated_by: row.updatedBy || '',
  };
}

export async function listInsurersOrdered(): Promise<InsurerCompany[]> {
  await ensureSeguradorasSeeded();
  const rows = await db
    .select()
    .from(insurers)
    .orderBy(asc(insurers.sortOrder), asc(insurers.name));
  return rows.map(formatInsurerRow);
}

export async function upsertInsurer(input: {
  id?: string;
  name: string;
  entity_type?: InsurerEntityType | string;
  phone?: string;
  notes?: string;
  active?: boolean;
  sort_order?: number;
}): Promise<InsurerCompany> {
  await ensureSeguradorasSeeded();
  const cleanName = String(input.name || '').trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Informe o nome da associação ou seguradora.');
  }
  const entityType = sanitizeInsurerEntityType(input.entity_type, cleanName);
  const nowIso = new Date().toISOString();
  const slugBase = cleanName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const id =
    (typeof input.id === 'string' && input.id.trim()) ||
    slugBase ||
    `seg-${crypto.randomBytes(4).toString('hex')}`;

  const defaultSort = entityType === 'Associação' ? 40 : 60;

  const [saved] = await db
    .insert(insurers)
    .values({
      id,
      name: cleanName,
      entityType,
      phone: String(input.phone || '').trim().slice(0, 40),
      notes: String(input.notes || '').trim().slice(0, 500),
      active: input.active === false ? 0 : 1,
      sortOrder: Number.isFinite(Number(input.sort_order)) ? Number(input.sort_order) : defaultSort,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: insurers.id,
      set: {
        name: cleanName,
        entityType,
        phone: String(input.phone || '').trim().slice(0, 40),
        notes: String(input.notes || '').trim().slice(0, 500),
        active: input.active === false ? 0 : 1,
        sortOrder: Number.isFinite(Number(input.sort_order)) ? Number(input.sort_order) : defaultSort,
        updatedAt: nowIso,
      },
    })
    .returning();

  return formatInsurerRow(saved);
}

export async function ensureInsurerCatalogEntry(input: {
  name: string;
  entity_type?: InsurerEntityType | string;
}): Promise<{ insurer: InsurerCompany; created: boolean }> {
  await ensureSeguradorasSeeded();
  const cleanName = String(input.name || '').trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Informe o nome da associação ou seguradora.');
  }
  const existingList = await db.select().from(insurers);
  const targetKey = normalizeInsurerNameKey(cleanName);
  const matched = existingList.find((r) => normalizeInsurerNameKey(r.name) === targetKey);
  if (matched) {
    return { insurer: formatInsurerRow(matched), created: false };
  }
  const entityType = sanitizeInsurerEntityType(input.entity_type, cleanName);
  const created = await upsertInsurer({
    name: cleanName,
    entity_type: entityType,
    active: true,
    sort_order: entityType === 'Associação' ? 45 : 65,
  });
  return { insurer: created, created: true };
}

export async function deleteInsurer(id: string): Promise<void> {
  await ensureSeguradorasSeeded();
  await db.delete(insurers).where(eq(insurers.id, id));
}

export async function listInsurerOrdersOrdered(): Promise<InsurerOrder[]> {
  await ensureSeguradorasSeeded();
  const rows = await db
    .select()
    .from(insurerOrders)
    .orderBy(desc(insurerOrders.updatedAt), desc(insurerOrders.createdAt));
  return rows.map(formatOrderRow);
}

export async function getSeguradorasState(consultantUsername?: string): Promise<{
  orders: InsurerOrder[];
  insurers: InsurerCompany[];
  consultants: ConsultantProfile[];
}> {
  const [ordersList, insurersList, consultantsList] = await Promise.all([
    listInsurerOrdersOrdered(),
    listInsurersOrdered(),
    listConsultantsPublic(),
  ]);
  const filterKey = consultantUsername ? normalizeConsultantUsername(consultantUsername) : '';
  const scopedOrders = filterKey
    ? ordersList.filter(
        (order) => normalizeConsultantUsername(order.consultant_username) === filterKey
      )
    : ordersList;
  return {
    orders: scopedOrders,
    insurers: insurersList,
    consultants: consultantsList,
  };
}

export async function upsertInsurerOrder(
  rawInput: Record<string, unknown>,
  actor: { id: number; name: string; username?: string; role: string }
): Promise<InsurerOrder> {
  await ensureSeguradorasSeeded();

  const nowIso = new Date().toISOString();
  const rawId = typeof rawInput.id === 'string' && rawInput.id.trim() ? rawInput.id.trim() : '';
  const existingRows = rawId
    ? await db.select().from(insurerOrders).where(eq(insurerOrders.id, rawId))
    : [];
  const existing = existingRows[0] ? formatOrderRow(existingRows[0]) : null;

  if (
    existing &&
    actor.role === 'consultant' &&
    existing.consultant_username &&
    normalizeConsultantUsername(existing.consultant_username) !==
      normalizeConsultantUsername(actor.username || '')
  ) {
    throw new Error('Você só pode editar OS sob sua responsabilidade.');
  }

  const osNumber = normalizeOsNumber(String(rawInput.os_number ?? existing?.os_number ?? ''));
  const plate = normalizePlate(String(rawInput.plate ?? existing?.plate ?? ''));
  const bikeModel = String(rawInput.bike_model ?? existing?.bike_model ?? '').trim().slice(0, 120);
  const customerName = String(rawInput.customer_name ?? existing?.customer_name ?? '')
    .trim()
    .slice(0, 140);
  const whatsapp = String(rawInput.whatsapp ?? existing?.whatsapp ?? '').trim().slice(0, 40);
  const insurerName = String(rawInput.insurer_name ?? existing?.insurer_name ?? '')
    .trim()
    .slice(0, 120);

  if (!osNumber || !plate || !customerName || !insurerName) {
    throw new Error('Preencha Nº da OS, Placa, Cliente e Associação/Seguradora.');
  }

  // Garante cadastro dinâmico no catálogo se o nome ainda não existir
  const catalogMatch = await ensureInsurerCatalogEntry({
    name: insurerName,
    entity_type:
      typeof rawInput.insurer_type === 'string' && rawInput.insurer_type.trim()
        ? rawInput.insurer_type
        : existing?.insurer_type,
  });
  const insurerType = sanitizeInsurerEntityType(
    rawInput.insurer_type ?? existing?.insurer_type ?? catalogMatch.insurer.entity_type,
    insurerName
  );

  let consultantUsername = existing?.consultant_username || '';
  let consultantName = existing?.consultant_name || '';

  if (actor.role === 'consultant') {
    if (!existing || !consultantUsername) {
      consultantUsername = actor.username || '';
      consultantName = actor.name;
    }
  } else {
    const requestedUsername = normalizeConsultantUsername(
      String(rawInput.consultant_username ?? existing?.consultant_username ?? '')
    );
    const requestedName = String(rawInput.consultant_name ?? existing?.consultant_name ?? '').trim();
    if (requestedUsername) {
      const matched = await findConsultantByUsername(requestedUsername);
      consultantUsername = matched?.username || requestedUsername;
      consultantName = matched?.displayName || requestedName || consultantUsername;
    } else {
      consultantUsername = requestedUsername;
      consultantName = requestedName || actor.name;
    }
  }

  const incomingChecklist = sanitizeChecklistMap(rawInput.checklist ?? existing?.checklist);
  // Preenche metadados de auditoria nos passos recém-marcados
  for (const key of Object.keys(incomingChecklist) as Array<keyof typeof incomingChecklist>) {
    const step = incomingChecklist[key];
    if (step?.completed) {
      if (!step.completed_by) step.completed_by = actor.name;
      if (!step.completed_at) step.completed_at = nowIso;
    }
  }

  let status = sanitizeInsurerStatus(rawInput.status ?? existing?.status);
  let closedAt =
    typeof rawInput.closed_at === 'string' ? rawInput.closed_at : existing?.closed_at || '';

  const allStepsCompleted = areAllChecklistStepsCompleted(incomingChecklist);
  if (allStepsCompleted) {
    status = 'Concluída';
    if (!closedAt) closedAt = nowIso;
  } else if (
    incomingChecklist.cliente_avisado_pagamento_retirada?.completed &&
    status !== 'Concluída'
  ) {
    status = 'Fechado';
    if (!closedAt) closedAt = nowIso;
  } else if ((status === 'Fechado' || status === 'Concluída') && !closedAt) {
    closedAt = nowIso;
  } else if (status !== 'Fechado' && status !== 'Concluída') {
    closedAt = '';
  }

  const vistoriaStatus = sanitizeVistoriaStatus(
    rawInput.vistoria_status ?? existing?.vistoria_status
  );
  const notes = String(rawInput.notes ?? existing?.notes ?? '').trim().slice(0, 2000);
  const id = existing?.id || rawId || createClientOrderId();
  const createdAt = existing?.created_at || (typeof rawInput.created_at === 'string' && rawInput.created_at ? rawInput.created_at : nowIso);
  const openedAt =
    sanitizeOpenedAtDate(rawInput.opened_at) ||
    sanitizeOpenedAtDate(existing?.opened_at) ||
    sanitizeOpenedAtDate(createdAt) ||
    getTodayIsoDateLocal();
  const updatedAt = nowIso;

  const [saved] = await db
    .insert(insurerOrders)
    .values({
      id,
      osNumber,
      plate,
      bikeModel,
      customerName,
      whatsapp,
      insurerName,
      insurerType,
      consultantUsername,
      consultantName,
      status,
      vistoriaStatus,
      notes,
      checklistJson: JSON.stringify(incomingChecklist),
      openedAt,
      closedAt,
      createdAt,
      updatedAt,
      updatedBy: actor.name,
    })
    .onConflictDoUpdate({
      target: insurerOrders.id,
      set: {
        osNumber,
        plate,
        bikeModel,
        customerName,
        whatsapp,
        insurerName,
        insurerType,
        consultantUsername,
        consultantName,
        status,
        vistoriaStatus,
        notes,
        checklistJson: JSON.stringify(incomingChecklist),
        openedAt,
        closedAt,
        updatedAt,
        updatedBy: actor.name,
      },
    })
    .returning();

  return formatOrderRow(saved);
}

export async function deleteInsurerOrder(
  id: string,
  actor: { username?: string; role: string }
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  await ensureSeguradorasSeeded();
  const rows = await db.select().from(insurerOrders).where(eq(insurerOrders.id, id));
  const existing = rows[0];
  if (!existing) {
    return { ok: false, status: 404, error: 'OS de seguradora não encontrada.' };
  }
  if (
    actor.role === 'consultant' &&
    existing.consultantUsername &&
    actor.username &&
    existing.consultantUsername.toLowerCase() !== actor.username.toLowerCase()
  ) {
    return {
      ok: false,
      status: 403,
      error: 'Você só pode excluir OS sob sua responsabilidade.',
    };
  }
  await db.delete(insurerOrders).where(eq(insurerOrders.id, id));
  return { ok: true };
}

export async function mergeInsurerOrdersInDb(incomingRaw: unknown[]) {
  await ensureSeguradorasSeeded();
  return db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(insurerOrders)
      .orderBy(desc(insurerOrders.updatedAt));
    const existingFormatted = existingRows.map(formatOrderRow);
    const result = mergeImportedInsurerOrders(existingFormatted, incomingRaw);

    for (const order of result.mergedOrders) {
      const orderInsurerType = sanitizeInsurerEntityType(order.insurer_type, order.insurer_name);
      await tx
        .insert(insurerOrders)
        .values({
          id: order.id,
          osNumber: order.os_number,
          plate: order.plate,
          bikeModel: order.bike_model,
          customerName: order.customer_name,
          whatsapp: order.whatsapp,
          insurerName: order.insurer_name,
          insurerType: orderInsurerType,
          consultantUsername: order.consultant_username,
          consultantName: order.consultant_name,
          status: order.status,
          vistoriaStatus: order.vistoria_status,
          notes: order.notes || '',
          checklistJson: JSON.stringify(order.checklist || {}),
          openedAt: sanitizeOpenedAtDate(order.opened_at, order.created_at),
          closedAt: order.closed_at || '',
          createdAt: order.created_at,
          updatedAt: order.updated_at,
          updatedBy: order.updated_by || '',
        })
        .onConflictDoUpdate({
          target: insurerOrders.id,
          set: {
            osNumber: order.os_number,
            plate: order.plate,
            bikeModel: order.bike_model,
            customerName: order.customer_name,
            whatsapp: order.whatsapp,
            insurerName: order.insurer_name,
            insurerType: orderInsurerType,
            consultantUsername: order.consultant_username,
            consultantName: order.consultant_name,
            status: order.status,
            vistoriaStatus: order.vistoria_status,
            notes: order.notes || '',
            checklistJson: JSON.stringify(order.checklist || {}),
            openedAt: sanitizeOpenedAtDate(order.opened_at, order.created_at),
            closedAt: order.closed_at || '',
            updatedAt: order.updated_at,
            updatedBy: order.updated_by || '',
          },
        });
    }

    return result;
  });
}

export async function exportSeguradorasBackupData(): Promise<SeguradorasBackupData> {
  const [insurersList, ordersList] = await Promise.all([
    listInsurersOrdered(),
    listInsurerOrdersOrdered(),
  ]);
  return {
    insurers: insurersList,
    orders: ordersList,
  };
}

export async function restoreSeguradorasInsideTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  seguradorasData: Partial<SeguradorasBackupData>
): Promise<void> {
  const nowIso = new Date().toISOString();
  if (Array.isArray(seguradorasData.insurers)) {
    for (const ins of seguradorasData.insurers) {
      if (!ins || !ins.name) continue;
      const cleanName = String(ins.name).trim().slice(0, 120);
      if (!cleanName) continue;
      const entityType = sanitizeInsurerEntityType(ins.entity_type, cleanName);
      const id =
        (typeof ins.id === 'string' && ins.id.trim()) ||
        cleanName
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-');
      await tx
        .insert(insurers)
        .values({
          id,
          name: cleanName,
          entityType,
          phone: String(ins.phone || '').trim().slice(0, 40),
          notes: String(ins.notes || '').trim().slice(0, 500),
          active: ins.active === false ? 0 : 1,
          sortOrder: Number.isFinite(Number(ins.sort_order)) ? Number(ins.sort_order) : 50,
          createdAt: ins.created_at || nowIso,
          updatedAt: ins.updated_at || nowIso,
        })
        .onConflictDoUpdate({
          target: insurers.id,
          set: {
            name: cleanName,
            entityType,
            phone: String(ins.phone || '').trim().slice(0, 40),
            notes: String(ins.notes || '').trim().slice(0, 500),
            active: ins.active === false ? 0 : 1,
            sortOrder: Number.isFinite(Number(ins.sort_order)) ? Number(ins.sort_order) : 50,
            updatedAt: nowIso,
          },
        });
    }
  }

  if (Array.isArray(seguradorasData.orders)) {
    const existingRows = await tx.select().from(insurerOrders);
    const existingFormatted = existingRows.map(formatOrderRow);
    const merged = mergeImportedInsurerOrders(existingFormatted, seguradorasData.orders);
    for (const order of merged.mergedOrders) {
      const orderInsurerType = sanitizeInsurerEntityType(order.insurer_type, order.insurer_name);
      await tx
        .insert(insurerOrders)
        .values({
          id: order.id,
          osNumber: order.os_number,
          plate: order.plate,
          bikeModel: order.bike_model,
          customerName: order.customer_name,
          whatsapp: order.whatsapp,
          insurerName: order.insurer_name,
          insurerType: orderInsurerType,
          consultantUsername: order.consultant_username,
          consultantName: order.consultant_name,
          status: order.status,
          vistoriaStatus: order.vistoria_status,
          notes: order.notes || '',
          checklistJson: JSON.stringify(order.checklist || {}),
          openedAt: sanitizeOpenedAtDate(order.opened_at, order.created_at),
          closedAt: order.closed_at || '',
          createdAt: order.created_at,
          updatedAt: order.updated_at,
          updatedBy: order.updated_by || '',
        })
        .onConflictDoUpdate({
          target: insurerOrders.id,
          set: {
            osNumber: order.os_number,
            plate: order.plate,
            bikeModel: order.bike_model,
            customerName: order.customer_name,
            whatsapp: order.whatsapp,
            insurerName: order.insurer_name,
            insurerType: orderInsurerType,
            consultantUsername: order.consultant_username,
            consultantName: order.consultant_name,
            status: order.status,
            vistoriaStatus: order.vistoria_status,
            notes: order.notes || '',
            checklistJson: JSON.stringify(order.checklist || {}),
            openedAt: sanitizeOpenedAtDate(order.opened_at, order.created_at),
            closedAt: order.closed_at || '',
            updatedAt: order.updated_at,
            updatedBy: order.updated_by || '',
          },
        });
    }
  }
}
