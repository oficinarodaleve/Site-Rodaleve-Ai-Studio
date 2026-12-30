import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildStaffLoginIndexEntries,
  normalizeStaffLoginIdentifier,
  resolveStaffIdentifierFromRecords,
  type StaffInviteDoc,
  type StaffProfileDoc,
} from '../src/lib/staffProfiles.ts';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

test('firestore.rules garante lookup canônico via staff_login_index, unidades sem exigir ordem e leituras de /relatorio para consultor e mecânico', () => {
  const rules = readProjectFile('firestore.rules');

  // Lookup canônico para quem entra pelo e-mail secundário/pessoal sem espelho imediato em staff_invites
  assert.match(rules, /function loginIndexEmailPath\(\)/);
  assert.match(rules, /function resolvedStaffInviteEmail\(\)/);
  assert.match(rules, /normalizedAuthEmail\(\) == emailId \|\| resolvedStaffInviteEmail\(\) == emailId/);
  assert.match(rules, /incoming\(\)\.email\.lower\(\) in \[normalizedAuthEmail\(\), resolvedStaffInviteEmail\(\)\]/);

  // Comparação de unidades[] independente de ordem no provisionamento/sincronização de /staff_profiles/{uid}
  assert.match(
    rules,
    /incoming\(\)\.unidades\.size\(\) == get\(staffInvitePath\(\)\)\.data\.unidades\.size\(\)\s*&& incoming\(\)\.unidades\.hasAll\(get\(staffInvitePath\(\)\)\.data\.unidades\)/
  );

  // history_access_requests & relatorioConfig acessíveis em leitura para consultor e mecânico (isReportViewer)
  // enquanto criação em history_access_requests e escrita em relatorioConfig permanecem protegidas
  assert.match(
    rules,
    /match \/history_access_requests\/\{requestId\}[\s\S]*?allow get:\s*if isValidId\(requestId\)\s*&& isReportViewer\(\)/
  );
  assert.match(
    rules,
    /match \/history_access_requests\/\{requestId\}[\s\S]*?allow list:\s*if isGestorOrAdmin\(\)\s*\|\|\s*\(isReportViewer\(\) && resource\.data\.requesterUid == request\.auth\.uid\)/
  );
  assert.match(
    rules,
    /match \/history_access_requests\/\{requestId\}[\s\S]*?allow create:\s*if isValidId\(requestId\)\s*&& isAuthorizedStaff\(\)/
  );

  assert.match(
    rules,
    /match \/relatorioConfig\/\{configId\}[\s\S]*?allow get:\s*if isValidId\(configId\) && isReportViewer\(\);[\s\S]*?allow list:\s*if isReportViewer\(\);[\s\S]*?allow create, update:\s*if isValidId\(configId\)\s*&& isGestorOrAdmin\(\)/
  );

  // Multi-unidade e modo somente leitura de mecânico preservados em internal_imports e relatorio_product_imports
  assert.match(
    rules,
    /match \/internal_imports\/\{docId\}[\s\S]*?allow get:[\s\S]*?canReadUnit\(importDocUnit\(docId\)\)[\s\S]*?\(isReportViewer\(\) && importDocBaseTab\(docId\) in \['relatorio', 'osAberto'\]\)/
  );
  assert.match(rules, /function canWriteUnit\(unitId\)[\s\S]*?isAuthorizedStaff\(\) && staffHasUnit\(unitId\)/);
  assert.match(
    rules,
    /match \/relatorio_product_imports\/\{docId\}[\s\S]*?allow get:\s*if isValidProductDocId\(docId\)\s*&& canReadUnit\(importDocUnit\(docId\)\)\s*&& isReportViewer\(\)/
  );
});

test('subscribeStaffProfiles, App.tsx e RelatorioPage provisionam /staff_profiles/{uid} de forma idempotente e evitam listagem proibida em staff_invites', () => {
  const staffSrc = readProjectFile('src/lib/staffProfiles.ts');
  const appSrc = readProjectFile('src/App.tsx');
  const relSrc = readProjectFile('src/components/relatorio/RelatorioPage.tsx');
  const panelSrc = readProjectFile('src/components/admin/StaffAccessPanel.tsx');

  // subscribeStaffProfiles só abre listener de coleção staff_invites para Gestor/Admin
  const subStart = staffSrc.indexOf('export function subscribeStaffProfiles(');
  const subEnd = staffSrc.indexOf('export class StaffAuthValidationError', subStart);
  const subSlice = staffSrc.slice(subStart, subEnd > subStart ? subEnd : subStart + 8000);
  assert.match(subSlice, /resolveCurrentFirebaseStaffProfile\(\)/);
  assert.match(subSlice, /if \(effectiveRole && isGestorOrAdminRole\(effectiveRole\)\)\s*\{\s*attachInvitesCollectionListener\(\);/);
  assert.match(subSlice, /else\s*\{\s*void fetchSelfInvite\(\);/);

  // Deduplicação em voo de resolveCurrentFirebaseStaffProfile evita escritas concorrentes
  assert.match(staffSrc, /let inFlightResolveStaffProfile:/);
  // Sincronização de perfis busca por email, professionalEmail e secondaryEmail
  assert.match(staffSrc, /where\('professionalEmail', '==', normEmail\)/);
  assert.match(staffSrc, /where\('secondaryEmail', '==', normEmail\)/);

  // App.tsx e RelatorioPage.tsx chamam resolveCurrentFirebaseStaffProfile na restauração e sincronização
  assert.match(appSrc, /hydrateFromFirebaseProfile/);
  assert.match(appSrc, /resolveCurrentFirebaseStaffProfile/);
  assert.match(relSrc, /staffProfileReady/);
  assert.match(relSrc, /resolveCurrentFirebaseStaffProfile/);
  assert.match(relSrc, /if \(!firebaseSignedIn \|\| !staffProfileReady\)/);

  // StaffAccessPanel repara espelhos e sincroniza índice de login sem alterar cadastros reais
  assert.match(panelSrc, /repairMissingDualEmailInviteMirrors/);
  assert.match(panelSrc, /syncStaffLoginIndexFromTeam/);
});

test('Login por usuário, e-mail profissional ou e-mail pessoal resolve o mesmo cadastro e bloqueia ambiguidade', () => {
  const kailaneInvite: StaffInviteDoc = {
    email: 'consultora.vca@example.com',
    professionalEmail: 'consultora.vca@example.com',
    secondaryEmail: 'consultora.pessoal@gmail.com',
    name: 'Consultora VCA',
    username: 'consultora.vca',
    role: 'consultant',
    unidade: 'vitoria-conquista',
    unidades: ['vitoria-conquista'],
    microworkAliases: ['CONSULTORA'],
    active: true,
    createdByUid: 'admin-1',
  };

  const mecanicosInvite: StaffInviteDoc = {
    email: 'mecanicosvca@example.com',
    professionalEmail: 'mecanicosvca@example.com',
    secondaryEmail: 'mecanicos.pessoal@gmail.com',
    name: 'Mecânicos VCA',
    username: 'mecanicosvca',
    role: 'mecanico',
    unidade: 'vitoria-conquista',
    unidades: ['vitoria-conquista'],
    active: true,
    createdByUid: 'admin-1',
  };

  const lazaroConsultor: StaffProfileDoc = {
    uid: 'uid-laz-consultor',
    email: 'lazaro.consultor@example.com',
    professionalEmail: 'lazaro.consultor@example.com',
    secondaryEmail: '',
    name: 'Lázaro Consultor',
    username: 'lazaroduplicado',
    role: 'consultant',
    active: true,
  };

  const lazaroAdmin: StaffProfileDoc = {
    uid: 'uid-laz-admin',
    email: 'lazaro.admin@example.com',
    professionalEmail: 'lazaro.admin@example.com',
    secondaryEmail: '',
    name: 'Lázaro Admin',
    username: 'lazaroduplicado',
    role: 'admin',
    active: true,
  };

  const inactiveInvite: StaffInviteDoc = {
    email: 'inativo@example.com',
    professionalEmail: 'inativo@example.com',
    name: 'Inativo',
    username: 'inativo',
    role: 'consultant',
    active: false,
    createdByUid: 'admin-1',
  };

  const profiles = [lazaroConsultor, lazaroAdmin];
  const invites = [kailaneInvite, mecanicosInvite, inactiveInvite];

  // Normalização de identificador
  assert.deepEqual(normalizeStaffLoginIdentifier('  CONSULTORA.VCA  '), {
    raw: 'CONSULTORA.VCA',
    kind: 'username',
    value: 'consultora.vca',
    indexKey: 'user:consultora.vca',
  });
  assert.equal(normalizeStaffLoginIdentifier(' Consultora.Pessoal@GMAIL.com ').kind, 'email');

  // Usuário registrado, e-mail profissional e e-mail pessoal resolvem para o MESMO cadastro
  const resByUser = resolveStaffIdentifierFromRecords('CONSULTORA.VCA', profiles, invites);
  const resByProf = resolveStaffIdentifierFromRecords('consultora.vca@example.com', profiles, invites);
  const resBySec = resolveStaffIdentifierFromRecords('consultora.pessoal@gmail.com', profiles, invites);

  assert.equal(resByUser.status, 'resolved');
  assert.equal(resByProf.status, 'resolved');
  assert.equal(resBySec.status, 'resolved');
  assert.equal(resByUser.canonicalEmail, 'consultora.vca@example.com');
  assert.equal(resByProf.canonicalEmail, 'consultora.vca@example.com');
  assert.equal(resBySec.canonicalEmail, 'consultora.vca@example.com');
  assert.deepEqual(resByUser.candidateEmails, [
    'consultora.vca@example.com',
    'consultora.pessoal@gmail.com',
  ]);
  assert.deepEqual(resBySec.candidateEmails, [
    'consultora.pessoal@gmail.com',
    'consultora.vca@example.com',
  ]);

  // Índice gerado mantém cadastros distintos separados e marca username compartilhado como ambíguo
  const indexEntries = buildStaffLoginIndexEntries(profiles, invites);
  const dupUserEntry = indexEntries.find((e) => e.key === 'user:lazaroduplicado');
  assert.ok(dupUserEntry);
  assert.equal(dupUserEntry.ambiguous, true);
  assert.equal(dupUserEntry.loginEmail, '');

  const ambRes = resolveStaffIdentifierFromRecords('lazaroduplicado', profiles, invites);
  assert.equal(ambRes.status, 'ambiguous');

  // E-mails distintos de Lázaro continuam funcionando normalmente sem mesclar
  const lazConsRes = resolveStaffIdentifierFromRecords('lazaro.consultor@example.com', profiles, invites);
  const lazAdmRes = resolveStaffIdentifierFromRecords('lazaro.admin@example.com', profiles, invites);
  assert.equal(lazConsRes.status, 'resolved');
  assert.equal(lazAdmRes.status, 'resolved');
  assert.equal(lazConsRes.canonicalEmail, 'lazaro.consultor@example.com');
  assert.equal(lazAdmRes.canonicalEmail, 'lazaro.admin@example.com');

  // Usuário inativo bloqueado
  const inactRes = resolveStaffIdentifierFromRecords('inativo', profiles, invites);
  assert.equal(inactRes.status, 'inactive');
});
