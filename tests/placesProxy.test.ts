import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALLOWED_PLACES_PROXY_ORIGINS,
  buildPlacesCorsHeaders,
  clearPlacesProxyCachesForTests,
  handlePlacesAutocompleteRequest,
  handlePlacesDetailsRequest,
  normalizeGoogleAutocompletePayload,
  normalizeGooglePlaceDetailsPayload,
  resolveAllowedCorsOrigin,
  sanitizeAutocompleteInput,
  sanitizeBrazilCoords,
  sanitizePlaceId,
} from '../src/server/placesProxy.ts';

test('CORS allowlist libera apenas origens autorizadas e recusa demais sem wildcard', () => {
  for (const allowed of ALLOWED_PLACES_PROXY_ORIGINS) {
    const res = resolveAllowedCorsOrigin(allowed, 'oficinarodaleve.ai.studio');
    assert.equal(res.allowed, true);
    assert.equal(res.originHeader, allowed);
    const headers = buildPlacesCorsHeaders(res.originHeader);
    assert.equal(headers['Access-Control-Allow-Origin'], allowed);
    assert.notEqual(headers['Access-Control-Allow-Origin'], '*');
    assert.equal(headers.Vary, 'Origin');
  }

  // Subdomínio de preview oficial do Cloudflare Pages
  const pagesPreview = resolveAllowedCorsOrigin(
    'https://a1b2c3d4.site-oficina-rodaleve.pages.dev',
    'oficinarodaleve.ai.studio'
  );
  assert.equal(pagesPreview.allowed, true);
  assert.equal(pagesPreview.originHeader, 'https://a1b2c3d4.site-oficina-rodaleve.pages.dev');

  // Própria origem do preview
  const preview = resolveAllowedCorsOrigin(
    'https://ais-dev-preview.run.app',
    'ais-dev-preview.run.app'
  );
  assert.equal(preview.allowed, true);
  assert.equal(preview.originHeader, 'https://ais-dev-preview.run.app');

  // Origens não autorizadas e lookalikes
  for (const badOrigin of [
    'https://evil.example.com',
    'https://other-project.pages.dev',
    'https://evil.site-oficina-rodaleve.pages.dev.attacker.com',
    'http://a1b2c3.site-oficina-rodaleve.pages.dev',
  ]) {
    const blocked = resolveAllowedCorsOrigin(badOrigin, 'oficinarodaleve.ai.studio');
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.originHeader, null);
  }
});

test('Validação sanitiza query, coordenadas do Brasil e placeId', () => {
  assert.equal(sanitizeAutocompleteInput('ab').ok, false);
  assert.equal(sanitizeAutocompleteInput('a'.repeat(121)).ok, false);
  const ok = sanitizeAutocompleteInput('  duo   jardim\n');
  assert.deepEqual(ok, { ok: true, query: 'duo jardim' });

  // Coordenadas inválidas caem no padrão Vitória da Conquista
  assert.deepEqual(sanitizeBrazilCoords(90, 90), { lat: -14.8522614, lng: -40.8484967 });
  assert.deepEqual(sanitizeBrazilCoords(-14.2233, -42.7814), { lat: -14.2233, lng: -42.7814 });

  // Place ID bloqueia traversal/injeção
  assert.equal(sanitizePlaceId('../../secret'), null);
  assert.equal(sanitizePlaceId('ChIJabc_123-XYZ'), 'ChIJabc_123-XYZ');
});

test('Normalizadores formatam sugestões e detalhes da API Places (New)', () => {
  const suggestions = normalizeGoogleAutocompletePayload({
    suggestions: [
      {
        placePrediction: {
          placeId: 'ChIJtest12345',
          text: { text: 'Duo Jardim, Vitória da Conquista - BA, Brasil' },
          structuredFormat: {
            mainText: { text: 'Duo Jardim' },
            secondaryText: { text: 'Vitória da Conquista - BA, Brasil' },
          },
        },
      },
    ],
  });
  assert.equal(suggestions.length, 1);
  assert.deepEqual(suggestions[0], {
    id: 'ChIJtest12345',
    placeId: 'ChIJtest12345',
    description: 'Duo Jardim, Vitória da Conquista - BA, Brasil',
    mainText: 'Duo Jardim',
    secondaryText: 'Vitória da Conquista - BA, Brasil',
  });

  const details = normalizeGooglePlaceDetailsPayload(
    {
      id: 'ChIJtest12345',
      formattedAddress: 'Av. Exemplo, 100 - Vitória da Conquista, BA',
      displayName: { text: 'Duo Jardim' },
      location: { latitude: -14.8651, longitude: -40.8382 },
    },
    'fallbackId'
  );
  assert.deepEqual(details, {
    placeId: 'ChIJtest12345',
    formattedAddress: 'Av. Exemplo, 100 - Vitória da Conquista, BA',
    displayName: 'Duo Jardim',
    location: { lat: -14.8651, lng: -40.8382 },
  });
});

test('handlePlacesAutocompleteRequest recusa origem externa, usa cache e nunca vaza chave', async () => {
  clearPlacesProxyCachesForTests();
  const fakeKey = 'FAKE_SERVER_KEY_DO_NOT_LEAK_12345';

  // Origem bloqueada -> 403 sem chamar fetch
  let fetchCalls = 0;
  const blockedRes = await handlePlacesAutocompleteRequest({
    origin: 'https://malicious.site',
    requestHost: 'oficinarodaleve.ai.studio',
    clientIp: '1.1.1.1',
    rawQuery: 'duo jardim',
    apiKey: fakeKey,
    fetchImpl: async () => {
      fetchCalls += 1;
      throw new Error('Should not be called');
    },
  });
  assert.equal(blockedRes.status, 403);
  assert.equal(fetchCalls, 0);
  assert.equal(blockedRes.headers['Access-Control-Allow-Origin'], undefined);

  // Origem permitida -> 200 e segunda chamada usa cache
  const allowedOrigin = 'https://oficina.oficinarodaleve.workers.dev';
  const mockFetch: typeof fetch = async (input, init) => {
    fetchCalls += 1;
    assert.equal(String(input), 'https://places.googleapis.com/v1/places:autocomplete');
    assert.equal(init?.method, 'POST');
    const hdrs = init?.headers as Record<string, string>;
    assert.equal(hdrs['X-Goog-Api-Key'], fakeKey);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    assert.equal(body.languageCode, 'pt-BR');
    assert.equal(body.regionCode, 'br');
    assert.deepEqual(body.includedRegionCodes, ['br']);
    return new Response(
      JSON.stringify({
        suggestions: [
          {
            placePrediction: {
              placeId: 'ChIJmock9999',
              text: { text: 'Duo Jardim, Vitória da Conquista - BA' },
              structuredFormat: {
                mainText: { text: 'Duo Jardim' },
                secondaryText: { text: 'Vitória da Conquista - BA' },
              },
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const first = await handlePlacesAutocompleteRequest({
    origin: allowedOrigin,
    requestHost: 'oficinarodaleve.ai.studio',
    clientIp: '2.2.2.2',
    rawQuery: 'duo jardim',
    apiKey: fakeKey,
    fetchImpl: mockFetch,
  });
  assert.equal(first.status, 200);
  assert.equal(first.headers['Access-Control-Allow-Origin'], allowedOrigin);
  assert.equal(first.body.cached, false);
  assert.equal(JSON.stringify(first.body).includes(fakeKey), false);

  const second = await handlePlacesAutocompleteRequest({
    origin: allowedOrigin,
    requestHost: 'oficinarodaleve.ai.studio',
    clientIp: '2.2.2.2',
    rawQuery: 'duo jardim',
    apiKey: fakeKey,
    fetchImpl: mockFetch,
  });
  assert.equal(second.status, 200);
  assert.equal(second.body.cached, true);
  assert.equal(fetchCalls, 1);

  // Erro upstream nunca vaza a chave nem stack
  const errRes = await handlePlacesAutocompleteRequest({
    origin: 'https://site-oficina-rodaleve.vercel.app',
    requestHost: 'oficinarodaleve.ai.studio',
    clientIp: '3.3.3.3',
    rawQuery: 'rua diferente',
    apiKey: fakeKey,
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: { message: `Denied for key ${fakeKey}` } }), {
        status: 403,
      }),
  });
  assert.equal(errRes.status, 502);
  assert.equal(JSON.stringify(errRes.body).includes(fakeKey), false);
});

test('handlePlacesDetailsRequest valida placeId, aplica CORS e mascara erros', async () => {
  clearPlacesProxyCachesForTests();
  const fakeKey = 'FAKE_SERVER_KEY_DETAILS_999';

  const invalid = await handlePlacesDetailsRequest({
    origin: 'https://oficina.rodaleve.com.br',
    requestHost: 'oficinarodaleve.ai.studio',
    clientIp: '4.4.4.4',
    rawPlaceId: '../bad',
    apiKey: fakeKey,
  });
  assert.equal(invalid.status, 400);

  const okRes = await handlePlacesDetailsRequest({
    origin: 'https://oficina.rodaleve.com.br',
    requestHost: 'oficinarodaleve.ai.studio',
    clientIp: '4.4.4.4',
    rawPlaceId: 'ChIJmock9999',
    apiKey: fakeKey,
    fetchImpl: async (input, init) => {
      const url = String(input);
      assert.equal(url.includes(fakeKey), false);
      assert.ok(url.includes('places/ChIJmock9999'));
      const hdrs = init?.headers as Record<string, string>;
      assert.equal(hdrs['X-Goog-Api-Key'], fakeKey);
      return new Response(
        JSON.stringify({
          id: 'ChIJmock9999',
          formattedAddress: 'Rua Teste, 123 - Vitória da Conquista, BA',
          displayName: { text: 'Duo Jardim' },
          location: { latitude: -14.86, longitude: -40.84 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers['Access-Control-Allow-Origin'], 'https://oficina.rodaleve.com.br');
  assert.equal(okRes.body.formattedAddress, 'Rua Teste, 123 - Vitória da Conquista, BA');
  assert.equal(JSON.stringify(okRes.body).includes(fakeKey), false);
});
