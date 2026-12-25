import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmbeddedAdminBootstrapData,
  buildEmbeddedInsurersList,
  buildEmbeddedPublicBootstrapData,
  claimStaticAdminPassword,
  isJsonResponse,
  safeParseJsonResponse,
  verifyStaticAdminPassword,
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
  assert.ok(adm.models.length >= pub.models.length, 'admin contém ao menos todos os modelos públicos');
  for (const name of ['CRF 250F', 'CRF 300F', 'TRX 420', 'CRF 450']) {
    const model = pub.models.find((m) => m.name === name);
    assert.ok(model, `modelo sob consulta ${name} deve estar visível no catálogo público`);
    assert.equal(model.segment_slug, 'off_road', `${name} deve estar em off_road`);
    assert.equal(Boolean(model.hidden), false, `${name} deve estar visível`);
    assert.equal(model.oil_liters ?? null, null, `${name} não deve ter quantidade de óleo`);
  }
  assert.ok(adm.revision_tabs.length === 7, 'admin inclui todas as 7 revisões');
});

test('buildEmbeddedInsurersList inclui as 24 associações e 15 seguradoras (total 39)', () => {
  const list = buildEmbeddedInsurersList();
  const associations = list.filter((i) => i.entity_type === 'Associação');
  const insurers = list.filter((i) => i.entity_type === 'Seguradora');
  assert.equal(associations.length, 24);
  assert.equal(insurers.length, 15);
  assert.equal(list.length, 39);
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
