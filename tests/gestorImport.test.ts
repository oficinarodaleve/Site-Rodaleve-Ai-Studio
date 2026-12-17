import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRodaleveConfigDocument,
  validateAndSummarizePayload,
} from '../src/utils/gestorBackup.ts';
import {
  mergeWithDefaultVisualConfig,
  stripUnsafeKeys,
} from '../src/utils/visualBuilder.ts';
import {
  BOOTSTRAP_CACHE_KEY,
  EXTRA_CONFIG_STORAGE_KEY,
  applyImportedPayloadToLocalCaches,
  readLocalExtraConfig,
} from '../src/utils/staticFallback.ts';
import {
  fetchSupabaseRodaleveConfig,
  upsertSupabaseRodaleveConfig,
} from '../src/utils/cloudSync.ts';

function installMemoryStorage() {
  const localMap = new Map<string, string>();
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
  };
  return localMap;
}

test('validateAndSummarizePayload preserva layout, aparência, logo, banners, cores, tipografia, cabeçalho, rodapé, SEO, domínio, categorias, modelos, preços e chaves extras', () => {
  const legacySiteJson = JSON.parse(`{
    "layout": { "gridColumns": 3, "heroStyle": "full-bleed", "sidebar": false },
    "appearance": { "glassIntensity": "high", "borderRadius": "20px" },
    "logo": "https://cdn.rodalevehonda.com.br/logo-oficial.png",
    "banners": [
      { "id": "hero-1", "desktop": "https://cdn.rodalevehonda.com.br/banner-principal.jpg", "alt": "Revisão Honda" }
    ],
    "colors": { "primary": "#C8102E", "background": "#F8F7F4", "accent": "#111827" },
    "typography": { "headingFont": "Plus Jakarta Sans", "bodyFont": "Inter" },
    "header": { "sticky": true, "ctaLabel": "Agendar Revisão" },
    "footer": { "copyright": "Rodaleve Honda 2026", "showClock": true },
    "seo": {
      "meta_title": "Rodaleve Honda · Tabela Oficial",
      "meta_description": "Revisões programadas Honda"
    },
    "domain": "revisao.rodalevehonda.com.br",
    "categories": [
      { "id": 1, "slug": "street", "name": "Street", "visible": true, "sort_order": 1 }
    ],
    "models": [
      { "id": 10, "name": "CG 160 Titan", "segment_slug": "street", "image_url": "/uploads/cg160.png", "hidden": false, "sort_order": 1 }
    ],
    "parts": [
      { "code": "08232M99K1LHE", "description": "Óleo Pro Honda 10W30", "unit": "LT", "default_qty": 1, "price": 59.9, "mode": "manual", "is_optional": false }
    ],
    "custom_legacy_widget": { "enabled": true, "badge": "Site Anterior" },
    "__proto__": { "polluted": true }
  }`) as Record<string, unknown>;

  const result = validateAndSummarizePayload(legacySiteJson, 'site-anterior.json', 'json');
  const { payload, summary } = result;

  // Verifica mapeamentos principais
  assert.equal(payload.segments?.length, 1);
  assert.equal(payload.models?.length, 1);
  assert.equal(payload.models?.[0]?.image_url, '/uploads/cg160.png');
  assert.equal(payload.parts?.[0]?.price, 59.9);
  assert.equal(payload.seo?.logo_url, 'https://cdn.rodalevehonda.com.br/logo-oficial.png');
  assert.equal(payload.seo?.domain_config?.custom_domain, 'revisao.rodalevehonda.com.br');
  assert.equal(payload.seo?.domain_config?.enabled, true);

  // Verifica preservação de visual_builder + aparência + banners + cores + tipografia + header + footer
  assert.equal(
    payload.visual_builder?.imageOverrides?.site_logo,
    'https://cdn.rodalevehonda.com.br/logo-oficial.png'
  );
  assert.equal(
    payload.visual_builder?.imageOverrides?.hero_banner,
    'https://cdn.rodalevehonda.com.br/banner-principal.jpg'
  );
  assert.deepEqual(payload.visual_builder?.colors, {
    primary: '#C8102E',
    background: '#F8F7F4',
    accent: '#111827',
  });
  assert.deepEqual(payload.visual_builder?.typography, {
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
  });
  assert.deepEqual(payload.visual_builder?.header, { sticky: true, ctaLabel: 'Agendar Revisão' });
  assert.deepEqual(payload.visual_builder?.footer, {
    copyright: 'Rodaleve Honda 2026',
    showClock: true,
  });

  // Verifica preservação de campos extras e ausência de prototype pollution
  assert.deepEqual(payload.extra_fields?.custom_legacy_widget, {
    enabled: true,
    badge: 'Site Anterior',
  });
  assert.equal(Object.prototype.hasOwnProperty.call(payload, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.ok(summary.sections.some((s) => s.includes('Campos Extras Preservados')));

  // Verifica documento completo montado para Supabase `rodaleve_config`
  const rodaleveDoc = buildRodaleveConfigDocument(payload);
  assert.deepEqual(rodaleveDoc.layout, { gridColumns: 3, heroStyle: 'full-bleed', sidebar: false });
  assert.deepEqual(rodaleveDoc.appearance, { glassIntensity: 'high', borderRadius: '20px' });
  assert.equal(rodaleveDoc.logo, 'https://cdn.rodalevehonda.com.br/logo-oficial.png');
  assert.equal(rodaleveDoc.domain, 'revisao.rodalevehonda.com.br');
  assert.deepEqual(rodaleveDoc.custom_legacy_widget, { enabled: true, badge: 'Site Anterior' });
  assert.ok(Array.isArray(rodaleveDoc.models));
  assert.ok(Array.isArray(rodaleveDoc.parts));
});

test('validateAndSummarizePayload aceita JSON contendo apenas chaves de aparência, cores, tipografia e domínio e bloqueia URL javascript:', () => {
  const appearanceOnly = {
    logo: 'javascript:alert(1)',
    colors: { primary: '#E11D48' },
    typography: { display: 'Outfit' },
    domain: 'oficina.rodaleve.com.br',
    custom_flag: 'ok',
  };
  const { payload } = validateAndSummarizePayload(appearanceOnly, 'aparencia.json', 'json');
  assert.equal(payload.seo?.logo_url, undefined);
  assert.equal(payload.seo?.domain_config?.custom_domain, 'oficina.rodaleve.com.br');
  assert.deepEqual(payload.visual_builder?.colors, { primary: '#E11D48' });
  assert.equal(payload.extra_fields?.custom_flag, 'ok');
});

test('mergeWithDefaultVisualConfig e applyImportedPayloadToLocalCaches preservam chaves extras e caches', () => {
  const storage = installMemoryStorage();
  const parsed = validateAndSummarizePayload(
    {
      colors: { brand: '#C8102E' },
      typography: { bodyFont: 'Inter' },
      banners: { hero: 'https://cdn.example.com/hero.webp' },
      header: { transparent: true },
      footer: { note: 'Concessionária Honda' },
      extra_site_flag: { active: true },
    },
    'backup.json',
    'json'
  );

  const mergedVb = mergeWithDefaultVisualConfig(parsed.payload.visual_builder, [1, 2]);
  assert.deepEqual(mergedVb.colors, { brand: '#C8102E' });
  assert.deepEqual(mergedVb.typography, { bodyFont: 'Inter' });
  assert.deepEqual(mergedVb.header, { transparent: true });
  assert.deepEqual(mergedVb.footer, { note: 'Concessionária Honda' });

  const applied = applyImportedPayloadToLocalCaches(parsed.payload);
  assert.deepEqual(applied.extraConfig?.extra_site_flag, { active: true });
  assert.ok(storage.has(BOOTSTRAP_CACHE_KEY));
  assert.ok(storage.has(EXTRA_CONFIG_STORAGE_KEY));
  assert.deepEqual(readLocalExtraConfig()?.extra_site_flag, { active: true });
});

test('upsertSupabaseRodaleveConfig e fetchSupabaseRodaleveConfig salvam e leem todas as chaves em tabela chave-valor rodaleve_config', async () => {
  const storedRows: Array<Record<string, unknown>> = [
    { key: 'site_config', value: {}, updated_at: '2026-01-01T00:00:00Z' },
  ];

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; body?: unknown }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    const parsedBody = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ url, method, body: parsedBody });

    if (method === 'GET' && url.includes('/rest/v1/rodaleve_config')) {
      return new Response(JSON.stringify(storedRows), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (method === 'POST' && url.includes('/rest/v1/rodaleve_config?on_conflict=key')) {
      const incoming = Array.isArray(parsedBody) ? parsedBody : [parsedBody];
      for (const row of incoming) {
        const idx = storedRows.findIndex((r) => r.key === row.key);
        if (idx >= 0) storedRows[idx] = row;
        else storedRows.push(row);
      }
      return new Response('', { status: 201 });
    }
    return new Response('Not found', { status: 404 });
  }) as typeof fetch;

  try {
    const fullDoc = {
      layout: { cols: 4 },
      appearance: { rounded: true },
      logo: 'https://cdn.example.com/logo.png',
      banners: [{ url: 'https://cdn.example.com/b1.jpg' }],
      colors: { brand: '#C8102E' },
      typography: { heading: 'Plus Jakarta Sans' },
      header: { showSearch: true },
      footer: { text: 'Rodaleve' },
      seo: { meta_title: 'Rodaleve' },
      domain: 'revisao.rodalevehonda.com.br',
      segments: [{ id: 1, slug: 'street', name: 'Street' }],
      models: [{ id: 1, name: 'CG 160', image_url: '/cg.png' }],
      parts: [{ code: 'P1', price: 45.5 }],
      extra_custom_block: { foo: 'bar' },
    };

    const syncRes = await upsertSupabaseRodaleveConfig(fullDoc, {
      fallbackCredentials: {
        url: 'https://demo-project.supabase.co',
        anon_key: 'anon-test-key',
      },
      updatedBy: 'Admin Teste',
    });

    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.table, 'rodaleve_config');
    assert.equal(syncRes.keysSaved, Object.keys(fullDoc).length);

    // Confirma que tanto o snapshot completo quanto as chaves individuais foram gravados
    const savedKeys = new Set(storedRows.map((r) => String(r.key)));
    for (const expectedKey of Object.keys(fullDoc)) {
      assert.ok(savedKeys.has(expectedKey), `Chave ausente em rodaleve_config: ${expectedKey}`);
    }
    assert.ok(savedKeys.has('site_config'));

    // Confirma leitura de volta reconstruindo todas as chaves
    const loaded = await fetchSupabaseRodaleveConfig({
      fallbackCredentials: {
        url: 'https://demo-project.supabase.co',
        anon_key: 'anon-test-key',
      },
    });
    assert.ok(loaded);
    assert.deepEqual(loaded.layout, { cols: 4 });
    assert.deepEqual(loaded.colors, { brand: '#C8102E' });
    assert.deepEqual(loaded.extra_custom_block, { foo: 'bar' });
    assert.equal(loaded.domain, 'revisao.rodalevehonda.com.br');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('upsertSupabaseRodaleveConfig adapta-se a tabela rodaleve_config de linha única (id + data) e rejeita URLs inseguras', async () => {
  const unsafeRes = await upsertSupabaseRodaleveConfig(
    { layout: { ok: true } },
    {
      fallbackCredentials: {
        url: 'http://127.0.0.1:54321',
        anon_key: 'anon-key',
      },
    }
  );
  assert.equal(unsafeRes.ok, false);

  let savedPayload: Record<string, unknown> | null = null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    if (method === 'GET' && url.includes('/rest/v1/rodaleve_config')) {
      return new Response(
        JSON.stringify([{ id: 'main', data: {}, updated_at: '2026-01-01T00:00:00Z' }]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (method === 'POST' && url.includes('/rest/v1/rodaleve_config?on_conflict=id')) {
      const body = JSON.parse(String(init?.body)) as Array<Record<string, unknown>>;
      savedPayload = body[0] || null;
      return new Response('', { status: 201 });
    }
    return new Response('Not found', { status: 404 });
  }) as typeof fetch;

  try {
    const res = await upsertSupabaseRodaleveConfig(
      stripUnsafeKeys({ colors: { primary: '#C8102E' }, extra_legacy: 123 }),
      {
        fallbackCredentials: {
          url: 'https://demo-project.supabase.co',
          anon_key: 'anon-test-key',
        },
      }
    );
    assert.equal(res.ok, true);
    assert.equal(res.strategy, 'id-container:data');
    const captured = savedPayload as Record<string, unknown> | null;
    assert.ok(captured);
    assert.equal(captured.id, 'main');
    assert.deepEqual(captured.data, { colors: { primary: '#C8102E' }, extra_legacy: 123 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
