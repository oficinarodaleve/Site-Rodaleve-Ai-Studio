import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  combineProfilesWithInvites,
  filterCanonicalStaffInvites,
  findMatchingStaffProfile,
  isGmailAddress,
  loadCachedStaffInvites,
  loadCachedStaffProfiles,
  mergeTeamWithLegacyMigration,
  normalizeDualStaffEmails,
  saveCachedStaffInvites,
  saveCachedStaffProfiles,
  STAFF_INVITES_CACHE_KEY,
  STAFF_PROFILES_CACHE_KEY,
  validateAndCheckStaffEmailConflict,
  type StaffInviteDoc,
  type StaffProfileDoc,
} from '../src/lib/staffProfiles.ts';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

test('normalizeDualStaffEmails normalizes case/whitespace, classifies corporate vs Gmail, and deduplicates identical pair', () => {
  assert.equal(isGmailAddress('User.Test@GMAIL.com '), true);
  assert.equal(isGmailAddress('consultor@example.com'), false);

  const fromCorporate = normalizeDualStaffEmails({
    email: '  Consultor.Um@Example.COM  ',
  });
  assert.equal(fromCorporate.professionalEmail, 'consultor.um@example.com');
  assert.equal(fromCorporate.secondaryEmail, '');
  assert.equal(fromCorporate.email, 'consultor.um@example.com');

  const fromGmail = normalizeDualStaffEmails({
    email: '  Pessoa.Sintetica@GMAIL.com ',
  });
  assert.equal(fromGmail.professionalEmail, '');
  assert.equal(fromGmail.secondaryEmail, 'pessoa.sintetica@gmail.com');
  assert.equal(fromGmail.email, 'pessoa.sintetica@gmail.com');

  const bothDistinct = normalizeDualStaffEmails({
    professionalEmail: '  Vendedor@Example.com ',
    secondaryEmail: '  Vendedor.Pessoal@Gmail.COM ',
  });
  assert.equal(bothDistinct.professionalEmail, 'vendedor@example.com');
  assert.equal(bothDistinct.secondaryEmail, 'vendedor.pessoal@gmail.com');
  assert.equal(bothDistinct.email, 'vendedor@example.com');

  const sameEmailBothSlots = normalizeDualStaffEmails({
    professionalEmail: 'igual@example.com',
    secondaryEmail: ' IGUAL@EXAMPLE.COM ',
  });
  assert.equal(sameEmailBothSlots.professionalEmail, 'igual@example.com');
  assert.equal(sameEmailBothSlots.secondaryEmail, '');
  assert.equal(sameEmailBothSlots.email, 'igual@example.com');
});

test('validateAndCheckStaffEmailConflict rejects invalid formats, empty pair, duplicate pair, and cross-profile conflicts', () => {
  const existingProfiles: StaffProfileDoc[] = [
    {
      uid: 'uid-alpha',
      email: 'alpha@example.com',
      professionalEmail: 'alpha@example.com',
      secondaryEmail: 'alpha.sintetico@gmail.com',
      name: 'Consultor Alpha',
      username: 'alpha',
      role: 'consultant',
      active: true,
    },
  ];
  const existingInvites: StaffInviteDoc[] = [
    {
      email: 'beta@example.com',
      professionalEmail: 'beta@example.com',
      secondaryEmail: 'beta.sintetico@gmail.com',
      name: 'Consultor Beta',
      username: 'beta',
      role: 'consultant',
      active: true,
      createdByUid: 'uid-admin',
    },
  ];

  // Empty both
  assert.equal(
    validateAndCheckStaffEmailConflict({
      professionalEmail: '',
      secondaryEmail: '   ',
      profiles: existingProfiles,
      invites: existingInvites,
    }).ok,
    false
  );

  // Invalid format
  assert.equal(
    validateAndCheckStaffEmailConflict({
      professionalEmail: 'nao-e-email',
      secondaryEmail: '',
      profiles: existingProfiles,
      invites: existingInvites,
    }).ok,
    false
  );

  assert.equal(
    validateAndCheckStaffEmailConflict({
      professionalEmail: 'novo@example.com',
      secondaryEmail: 'gmail-invalido@',
      profiles: existingProfiles,
      invites: existingInvites,
    }).ok,
    false
  );

  // Identical in both slots on same user
  assert.equal(
    validateAndCheckStaffEmailConflict({
      professionalEmail: 'unico@example.com',
      secondaryEmail: 'UNICO@EXAMPLE.COM',
      profiles: existingProfiles,
      invites: existingInvites,
    }).ok,
    false
  );

  // Conflict against another profile's secondary email
  const profConflict = validateAndCheckStaffEmailConflict({
    professionalEmail: 'gamma@example.com',
    secondaryEmail: 'ALPHA.SINTETICO@GMAIL.COM',
    profiles: existingProfiles,
    invites: existingInvites,
  });
  assert.equal(profConflict.ok, false);
  assert.equal(profConflict.field, 'secondaryEmail');

  // Conflict against another invite's professional email
  const invConflict = validateAndCheckStaffEmailConflict({
    professionalEmail: 'beta@example.com',
    secondaryEmail: 'gamma.sintetico@gmail.com',
    profiles: existingProfiles,
    invites: existingInvites,
  });
  assert.equal(invConflict.ok, false);
  assert.equal(invConflict.field, 'professionalEmail');

  // Allowed when editing the same profile (excludeUid / excludeEmails)
  assert.equal(
    validateAndCheckStaffEmailConflict({
      professionalEmail: 'alpha@example.com',
      secondaryEmail: 'alpha.sintetico@gmail.com',
      profiles: existingProfiles,
      invites: existingInvites,
      excludeUid: 'uid-alpha',
      excludeEmails: ['alpha@example.com', 'alpha.sintetico@gmail.com'],
    }).ok,
    true
  );

  // Allowed when distinct from all others
  assert.equal(
    validateAndCheckStaffEmailConflict({
      professionalEmail: 'gamma@example.com',
      secondaryEmail: 'gamma.sintetico@gmail.com',
      profiles: existingProfiles,
      invites: existingInvites,
    }).ok,
    true
  );
});

test('filterCanonicalStaffInvites and combineProfilesWithInvites collapse alias mirror invites into a single card', () => {
  const canonicalInvite: StaffInviteDoc = {
    email: 'vendedor@example.com',
    professionalEmail: 'vendedor@example.com',
    secondaryEmail: 'vendedor.sintetico@gmail.com',
    name: 'Vendedor Exemplo',
    username: 'vendedorexemplo',
    role: 'consultant',
    active: true,
    microworkAliases: ['VENDEDOR EX'],
    createdByUid: 'uid-admin',
  };
  const aliasMirror: StaffInviteDoc = {
    ...canonicalInvite,
    email: 'vendedor.sintetico@gmail.com',
    primaryEmail: 'vendedor@example.com',
    isAliasInvite: true,
  };

  const canonicalOnly = filterCanonicalStaffInvites([canonicalInvite, aliasMirror]);
  assert.equal(canonicalOnly.length, 1);
  assert.equal(canonicalOnly[0].professionalEmail, 'vendedor@example.com');
  assert.equal(canonicalOnly[0].secondaryEmail, 'vendedor.sintetico@gmail.com');

  const combined = combineProfilesWithInvites([], [canonicalInvite, aliasMirror]);
  assert.equal(combined.length, 1);
  assert.equal(combined[0].professionalEmail, 'vendedor@example.com');
  assert.equal(combined[0].secondaryEmail, 'vendedor.sintetico@gmail.com');
  assert.equal(combined[0].role, 'consultant');
});

test('mergeTeamWithLegacyMigration does not duplicate Rafael Sertão when his existing profile has Gmail and consultant/gestor role', () => {
  const syntheticGmailProfile: StaffProfileDoc = {
    uid: 'uid-rafael-synth',
    email: 'rafael.sintetico@gmail.com',
    secondaryEmail: 'rafael.sintetico@gmail.com',
    name: 'Rafael Sertão',
    username: 'rafaelsertao',
    role: 'consultant',
    active: true,
    microworkAliases: ['RAFAEL SERTAO'],
  };

  const merged = mergeTeamWithLegacyMigration({
    profiles: [syntheticGmailProfile],
    invites: [],
    currentAdmin: { uid: 'uid-admin-synth', email: 'admin.sintetico@example.com', name: 'Admin Sintetico' },
  });

  const rafaelEntries = merged.combinedProfiles.filter((p) =>
    p.name.toLowerCase().includes('rafael sert')
  );
  assert.equal(rafaelEntries.length, 1);
  assert.equal(rafaelEntries[0].role, 'consultant');
  assert.equal(rafaelEntries[0].secondaryEmail, 'rafael.sintetico@gmail.com');
  // Must NOT invent a professional email when the existing doc only has Gmail
  assert.equal(rafaelEntries[0].professionalEmail, '');
  // Must NOT queue a duplicate legacy invite seed for Rafael Sertão
  assert.equal(
    merged.missingInvitesToSeed.some((inv) => inv.username === 'rafaelsertao'),
    false
  );
});

test('mergeTeamWithLegacyMigration preserves existing professional email for Rafael Sertão without inventing a Gmail', () => {
  const merged = mergeTeamWithLegacyMigration({
    profiles: [],
    invites: [],
    currentAdmin: { uid: 'uid-admin-synth', email: 'admin.sintetico@example.com', name: 'Admin Sintetico' },
  });

  const rafaelEntries = merged.combinedProfiles.filter((p) =>
    p.name.toLowerCase().includes('rafael sert')
  );
  assert.equal(rafaelEntries.length, 1);
  assert.ok(rafaelEntries[0].professionalEmail?.endsWith('@rodaleve.com.br'));
  assert.equal(rafaelEntries[0].secondaryEmail, '');
});

test('findMatchingStaffProfile resolves both professional and Gmail emails to the same profile and blocks unlinked emails', () => {
  const profiles: StaffProfileDoc[] = [
    {
      uid: 'uid-consultor-1',
      email: 'consultor1@example.com',
      professionalEmail: 'consultor1@example.com',
      secondaryEmail: 'consultor1.sintetico@gmail.com',
      name: 'Consultor Um',
      username: 'consultor1',
      role: 'consultant',
      active: true,
      microworkAliases: ['CONS UM'],
    },
  ];

  const byProf = findMatchingStaffProfile(profiles, { email: 'CONSULTOR1@example.com' });
  const bySec = findMatchingStaffProfile(profiles, { email: '  consultor1.sintetico@GMAIL.com ' });
  const byUnknown = findMatchingStaffProfile(profiles, { email: 'desconhecido@example.com' });

  assert.ok(byProf);
  assert.ok(bySec);
  assert.equal(byProf.uid, bySec.uid);
  assert.equal(byProf.role, 'consultant');
  assert.equal(bySec.role, 'consultant');
  assert.deepEqual(bySec.microworkAliases, ['CONS UM']);
  assert.equal(byUnknown, null);
});

test('local cache round-trip retains both emails across simulated reload', () => {
  const originalStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const mockStorage = createMemoryStorage();
  (globalThis as { localStorage?: unknown }).localStorage = mockStorage;

  try {
    const profile: StaffProfileDoc = {
      uid: 'uid-cache-test',
      email: 'cache@example.com',
      professionalEmail: 'cache@example.com',
      secondaryEmail: 'cache.sintetico@gmail.com',
      name: 'Teste Cache',
      username: 'testecache',
      role: 'consultant',
      active: true,
    };
    const invite: StaffInviteDoc = {
      email: 'cache@example.com',
      professionalEmail: 'cache@example.com',
      secondaryEmail: 'cache.sintetico@gmail.com',
      name: 'Teste Cache',
      username: 'testecache',
      role: 'consultant',
      active: true,
      createdByUid: 'uid-admin',
    };

    saveCachedStaffProfiles([profile]);
    saveCachedStaffInvites([invite]);

    assert.ok(mockStorage.getItem(STAFF_PROFILES_CACHE_KEY));
    assert.ok(mockStorage.getItem(STAFF_INVITES_CACHE_KEY));

    const reloadedProfiles = loadCachedStaffProfiles();
    const reloadedInvites = loadCachedStaffInvites();

    assert.equal(reloadedProfiles.length, 1);
    assert.equal(reloadedProfiles[0].professionalEmail, 'cache@example.com');
    assert.equal(reloadedProfiles[0].secondaryEmail, 'cache.sintetico@gmail.com');

    assert.equal(reloadedInvites.length, 1);
    assert.equal(reloadedInvites[0].professionalEmail, 'cache@example.com');
    assert.equal(reloadedInvites[0].secondaryEmail, 'cache.sintetico@gmail.com');
  } finally {
    (globalThis as { localStorage?: unknown }).localStorage = originalStorage;
  }
});

test('StaffAccessPanel contains no password input fields or visible password handling', () => {
  const panelPath = path.resolve('src/components/admin/StaffAccessPanel.tsx');
  const content = fs.readFileSync(panelPath, 'utf8');
  assert.equal(/type\s*=\s*["'{]\s*password/i.test(content), false);
  assert.equal(/\b(password|senha)\s*:\s*(?!<|\/\/|['"]E-mail\/Senha)/i.test(content), false);
  assert.equal(/nenhuma senha padrão/i.test(content), true);
  assert.equal(content.includes('E-mail profissional / Microwork'), true);
  assert.equal(content.includes('Gmail / pessoal'), true);
});
