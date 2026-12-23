import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmbeddedAdminBootstrapData,
  buildEmbeddedInsurersList,
  buildEmbeddedPublicBootstrapData,
  buildEmbeddedStaffProfiles,
  changeStaticStaffPassword,
  claimStaticAdminPassword,
  isJsonResponse,
  resetStaticStaffPassword,
  safeParseJsonResponse,
  updateStaticStaffProfile,
  verifyStaticAdminPassword,
  verifyStaticStaffLogin,
} from '../src/utils/staticFallback.ts';

function installMemoryWebStorage() {
  const localMap = new Map<string, string>();
  const sessionMap = new Map<string, string>();
  const makeStorage = (map: Map<string, string>) => ({
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  });
  (globalThis as unknown as { window?: unknown }).window = {
    localStorage: makeStorage(localMap),
    sessionStorage: makeStorage(sessionMap),
  };
}

test('isJsonResponse e safeParseJsonResponse bloqueiam HTML 200 (Cloudflare SPA fallback) sem lançar erro', async () => {
  const htmlRes = new Response('<!doctype html><html><body>SPA</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
  assert.equal(isJsonResponse(htmlRes), false);
  const parsedHtml = await safeParseJsonResponse(htmlRes);
  assert.equal(parsedHtml.isJson, false);
  assert.equal(parsedHtml.ok, false);
  assert.equal(parsedHtml.data, null);

  const jsonRes = new Response(JSON.stringify({ ok: true, count: 42 }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
  assert.equal(isJsonResponse(jsonRes), true);
  const parsedJson = await safeParseJsonResponse<{ ok: boolean; count: number }>(jsonRes);
  assert.equal(parsedJson.isJson, true);
  assert.equal(parsedJson.ok, true);
  assert.deepEqual(parsedJson.data, { ok: true, count: 42 });
});

test('buildEmbeddedPublicBootstrapData e buildEmbeddedAdminBootstrapData retornam catálogo completo', () => {
  installMemoryWebStorage();
  const pub = buildEmbeddedPublicBootstrapData();
  assert.ok(pub.models.length >= 20, 'deve conter modelos visíveis embutidos');
  assert.ok(pub.segments.length >= 2, 'deve conter segmentos visíveis');
  assert.ok(pub.revision_tabs.length >= 2, 'deve conter abas de revisão visíveis');
  assert.ok(pub.parts.length >= 30, 'deve conter peças genuínas Honda');
  assert.ok(pub.revision_parts.length >= 100, 'deve conter peças vinculadas às revisões');
  assert.ok((pub.revision_tmo?.length ?? 0) >= 50, 'deve conter tempos de mão de obra (TMO)');
  assert.ok(pub.faqs.length >= 5, 'deve conter perguntas frequentes');
  assert.ok(pub.seo.units.length >= 2, 'deve conter unidades Rodaleve');

  const adm = buildEmbeddedAdminBootstrapData();
  assert.ok(adm.models.length > pub.models.length, 'admin inclui modelos ocultos (CRF/TRX)');
  assert.ok(adm.revision_tabs.length === 7, 'admin inclui todas as 7 revisões');
});

test('buildEmbeddedInsurersList inclui as 20 associações (incl. Pro Motos) e 14 seguradoras (total 34)', () => {
  const list = buildEmbeddedInsurersList();
  const associations = list.filter((i) => i.entity_type === 'Associação');
  const insurers = list.filter((i) => i.entity_type === 'Seguradora');
  assert.equal(associations.length, 20);
  assert.equal(insurers.length, 14);
  assert.equal(list.length, 34);
  for (const name of [
    'Zeus Proteção Veicular',
    'Força Car',
    'Atlas',
    'Bem Car',
    'Auto 7',
    'Pro Motos',
    'Ituran',
    'Youse',
    'Outras Seguradoras',
    'Porto Seguro',
  ]) {
    assert.ok(
      list.some((item) => item.name === name),
      `deve conter ${name}`
    );
  }
});

test('Autenticação local estática valida os 3 consultores, o gestor e alterações/redefinições de senha', async () => {
  installMemoryWebStorage();

  const staff = buildEmbeddedStaffProfiles();
  assert.equal(staff.length, 4);

  const ana = await verifyStaticStaffLogin('consultant', 'anacaroline', 'rodaleve1*');
  assert.equal(ana.ok, true);
  assert.equal(ana.user?.role, 'consultant');
  assert.equal(ana.user?.username, 'anacaroline');

  const lazaro = await verifyStaticStaffLogin('consultant', 'lazarovictor', 'rodaleve2*');
  assert.equal(lazaro.ok, true);

  const kailane = await verifyStaticStaffLogin('consultant', 'kailanealmeida', 'rodaleve3*');
  assert.equal(kailane.ok, true);

  const rafael = await verifyStaticStaffLogin('gestor', 'rafaelsertao', 'rodaleve0*');
  assert.equal(rafael.ok, true);
  assert.equal(rafael.user?.role, 'gestor');

  // Rejeita senha errada e papel incorreto
  const wrongPass = await verifyStaticStaffLogin('consultant', 'anacaroline', 'errada123');
  assert.equal(wrongPass.ok, false);
  const wrongRole = await verifyStaticStaffLogin('gestor', 'anacaroline', 'rodaleve1*');
  assert.equal(wrongRole.ok, false);

  // Alterar própria senha e validar novo login
  const changed = await changeStaticStaffPassword('anacaroline', 'rodaleve1*', 'NovaSenha2026!');
  assert.equal(changed.ok, true);
  assert.equal((await verifyStaticStaffLogin('consultant', 'anacaroline', 'rodaleve1*')).ok, false);
  assert.equal((await verifyStaticStaffLogin('consultant', 'anacaroline', 'NovaSenha2026!')).ok, true);

  // Reset pelo Gestor/Admin para senha padrão
  const reset = await resetStaticStaffPassword('anacaroline', { resetToDefault: true });
  assert.equal(reset.ok, true);
  assert.equal((await verifyStaticStaffLogin('consultant', 'anacaroline', 'rodaleve1*')).ok, true);

  // Edição de perfil
  const prof = updateStaticStaffProfile('lazarovictor', {
    first_name: 'Lazaro',
    last_name: 'Victor Silva',
    whatsapp: '(77) 99999-8888',
  });
  assert.equal(prof?.user.name, 'Lazaro Victor Silva');
  assert.equal(prof?.user.whatsapp, '(77) 99999-8888');
});

test('Senha única do Administrador/Painel no modo estático usa hash SHA-256 com salt', async () => {
  installMemoryWebStorage();

  const beforeClaim = await verifyStaticAdminPassword('minhaSenha123');
  assert.equal(beforeClaim.ok, false);
  assert.equal(beforeClaim.needsSetup, true);

  const claimed = await claimStaticAdminPassword('minhaSenha123');
  assert.equal(claimed.ok, true);
  assert.equal(claimed.user?.role, 'admin');

  const okLogin = await verifyStaticAdminPassword('minhaSenha123');
  assert.equal(okLogin.ok, true);

  const badLogin = await verifyStaticAdminPassword('senhaErrada');
  assert.equal(badLogin.ok, false);
});
