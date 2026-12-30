import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fetchAddressSuggestionsWithFallback,
  normalizeNominatimPayload,
  normalizePhotonPayload,
} from '../src/utils/addressAutocomplete.ts';
import {
  OFFICIAL_GESTOR_URL,
  isExternalPublicHost,
  isInternalOnlyRoute,
  shouldRedirectPublicHostRoute,
} from '../src/utils/publicHostGuard.ts';

test('publicHostGuard bloqueia rotas internas apenas em domínios públicos externos', () => {
  assert.equal(OFFICIAL_GESTOR_URL, 'https://oficinarodaleve.ai.studio/gestor');

  // Hosts externos / Pages / domínio próprio
  for (const host of [
    'site-oficina-rodaleve.pages.dev',
    'abc123.site-oficina-rodaleve.pages.dev',
    'oficina.rodaleve.com.br',
    'www.oficina.rodaleve.com.br',
    'oficina.oficinarodaleve.workers.dev',
  ]) {
    assert.equal(isExternalPublicHost(host), true);
    assert.equal(shouldRedirectPublicHostRoute('/', host), false);
    assert.equal(shouldRedirectPublicHostRoute('/gestor', host), true);
    assert.equal(shouldRedirectPublicHostRoute('/gestor/', host), true);
    assert.equal(shouldRedirectPublicHostRoute('/box', host), true);
    assert.equal(shouldRedirectPublicHostRoute('/seguradoras', host), true);
    assert.equal(shouldRedirectPublicHostRoute('/relatorio', host), true);
    assert.equal(shouldRedirectPublicHostRoute('/box/123', host), true);
  }

  // Origem oficial e ambientes de desenvolvimento
  for (const host of [
    'oficinarodaleve.ai.studio',
    'localhost',
    '127.0.0.1',
    'ais-dev-preview.run.app',
  ]) {
    assert.equal(isExternalPublicHost(host), false);
    assert.equal(shouldRedirectPublicHostRoute('/gestor', host), false);
    assert.equal(shouldRedirectPublicHostRoute('/box', host), false);
    assert.equal(shouldRedirectPublicHostRoute('/seguradoras', host), false);
    assert.equal(shouldRedirectPublicHostRoute('/relatorio', host), false);
  }

  assert.equal(isInternalOnlyRoute('/'), false);
  assert.equal(isInternalOnlyRoute('/gestor'), true);
});

test('Normalizadores Photon e Nominatim filtram Brasil e preservam coordenadas', () => {
  const photon = normalizePhotonPayload({
    features: [
      {
        geometry: { coordinates: [-40.841, -14.862] },
        properties: {
          osm_id: 101,
          countrycode: 'BR',
          street: 'Avenida Brumado',
          housenumber: '1200',
          district: 'Brasil',
          city: 'Vitória da Conquista',
          state: 'Bahia',
        },
      },
      {
        geometry: { coordinates: [-9.14, 38.72] }, // Lisboa - fora do Brasil
        properties: {
          osm_id: 202,
          countrycode: 'PT',
          street: 'Avenida da Liberdade',
          city: 'Lisboa',
        },
      },
    ],
  });
  assert.equal(photon.length, 1);
  assert.equal(photon[0].mainText, 'Avenida Brumado, 1200');
  assert.deepEqual(photon[0].coords, { lat: -14.862, lng: -40.841 });

  const nominatim = normalizeNominatimPayload([
    {
      place_id: 303,
      lat: '-14.2233',
      lon: '-42.7814',
      display_name: 'Avenida Santos Dumont, Guanambi, Bahia, Brasil',
      address: {
        road: 'Avenida Santos Dumont',
        suburb: 'Aeroporto Velho',
        city: 'Guanambi',
        state: 'Bahia',
      },
    },
  ]);
  assert.equal(nominatim.length, 1);
  assert.equal(nominatim[0].mainText, 'Avenida Santos Dumont');
  assert.deepEqual(nominatim[0].coords, { lat: -14.2233, lng: -42.7814 });
});

test('fetchAddressSuggestionsWithFallback usa fallback quando ponte falha e informa erro claro quando tudo falha', async () => {
  // Caso 1: Ponte retorna 403 -> cai para Photon com sugestões válidas
  const fallbackPhotonResult = await fetchAddressSuggestionsWithFallback({
    query: 'Avenida Brumado',
    biasCenter: { lat: -14.8522614, lng: -40.8484967 },
    proxyBaseUrl: 'https://oficinarodaleve.ai.studio',
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.includes('/api/places/autocomplete')) {
        return new Response(JSON.stringify({ ok: false }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('photon.komoot.io')) {
        return new Response(
          JSON.stringify({
            features: [
              {
                geometry: { coordinates: [-40.841, -14.862] },
                properties: {
                  osm_id: 55,
                  countrycode: 'BR',
                  street: 'Avenida Brumado',
                  city: 'Vitória da Conquista',
                  state: 'Bahia',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error('Unexpected URL');
    },
  });
  assert.equal(fallbackPhotonResult.error, null);
  assert.equal(fallbackPhotonResult.provider, 'photon');
  assert.equal(fallbackPhotonResult.suggestions.length, 1);
  assert.deepEqual(fallbackPhotonResult.suggestions[0].coords, { lat: -14.862, lng: -40.841 });

  // Caso 2: Ponte + Photon + Nominatim falham -> retorna erro amigável claro
  const allFailResult = await fetchAddressSuggestionsWithFallback({
    query: 'Rua Qualquer',
    biasCenter: { lat: -14.8522614, lng: -40.8484967 },
    proxyBaseUrl: 'https://oficinarodaleve.ai.studio',
    fetchImpl: async () => {
      throw new Error('Network unreachable');
    },
  });
  assert.equal(allFailResult.suggestions.length, 0);
  assert.equal(allFailResult.provider, null);
  assert.ok(allFailResult.error && allFailResult.error.includes('Não foi possível buscar sugestões'));
});
