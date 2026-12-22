import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_DATA_SOURCES_CONFIG,
  DATA_SOURCES_CHANGED_EVENT,
  DATA_SOURCES_STORAGE_KEY,
  readLocalDataSourcesConfig,
  sanitizeDataSourceMode,
  saveLocalDataSourcesConfig,
} from '../src/utils/dataSourcesConfig.ts';
import {
  CHUNK_SIZE,
  isFirebaseAuthConnected,
  loadSharedTabImportState,
} from '../src/utils/sharedSpreadsheetStore.ts';
import {
  computeImportedSummary,
  mergeAndDeduplicateRows,
  type ImportedSpreadsheetRow,
} from '../src/utils/localSpreadsheetImport.ts';
import {
  buildSyncedRobotsTxt,
  ensureInternalRobotsDisallows,
} from '../src/utils/seoSchema.ts';

test('dataSourcesConfig: padrão é "import" para Box, Relatório e Seguradoras', () => {
  assert.deepEqual(DEFAULT_DATA_SOURCES_CONFIG, {
    box: 'import',
    relatorio: 'import',
    seguradoras: 'import',
  });
  assert.equal(sanitizeDataSourceMode('api'), 'api');
  assert.equal(sanitizeDataSourceMode('import'), 'import');
  assert.equal(sanitizeDataSourceMode('qualquer-coisa'), 'import');
  assert.equal(sanitizeDataSourceMode(undefined), 'import');
});

test('dataSourcesConfig: persiste e dispara evento local ao salvar configuração', () => {
  const store = new Map<string, string>();
  const dispatched: unknown[] = [];

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevCustomEvent = (globalThis as Record<string, unknown>).CustomEvent;

  class MockCustomEvent<T = unknown> {
    type: string;
    detail: T;
    constructor(type: string, init?: { detail?: T }) {
      this.type = type;
      this.detail = init?.detail as T;
    }
  }

  (globalThis as Record<string, unknown>).CustomEvent = MockCustomEvent;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    dispatchEvent: (ev: unknown) => {
      dispatched.push(ev);
      return true;
    },
  };

  try {
    const initial = readLocalDataSourcesConfig();
    assert.deepEqual(initial, DEFAULT_DATA_SOURCES_CONFIG);

    saveLocalDataSourcesConfig({
      box: 'api',
      relatorio: 'import',
      seguradoras: 'api',
      updatedByUid: 'staff-1',
      updatedByName: 'Lázaro',
      updatedAt: '2026-12-21T20:00:00.000Z',
    });

    const loaded = readLocalDataSourcesConfig();
    assert.equal(loaded.box, 'api');
    assert.equal(loaded.relatorio, 'import');
    assert.equal(loaded.seguradoras, 'api');
    assert.equal(loaded.updatedByName, 'Lázaro');
    assert.ok(store.has(DATA_SOURCES_STORAGE_KEY));
    assert.equal(dispatched.length, 1);
    assert.equal((dispatched[0] as { type: string }).type, DATA_SOURCES_CHANGED_EVENT);
  } finally {
    (globalThis as Record<string, unknown>).window = prevWindow;
    (globalThis as Record<string, unknown>).CustomEvent = prevCustomEvent;
  }
});

test('sharedSpreadsheetStore: chunking de 100 linhas e fallback seguro sem sessão Firebase', async () => {
  assert.equal(CHUNK_SIZE, 100);
  assert.equal(isFirebaseAuthConnected(), false);

  const loaded = await loadSharedTabImportState('box', { skipLocalCache: true });
  assert.equal(loaded.tabKey, 'box');
  assert.equal(loaded.rows.length, 0);
  assert.equal(loaded.cloudSyncStatus, 'local_only');
});

test('sharedSpreadsheetStore: deduplicação em importações sucessivas e cálculo de totais para metadados', () => {
  const rowA: ImportedSpreadsheetRow = {
    id: 'row-1001',
    dedupKey: '1001|2026-12-20|cb 300f|001',
    cells: {
      numeroOs: '1001',
      emissao: '2026-12-20',
      situacao: 'Aberta',
      consultor: 'Carol',
      modelo: 'CB 300F',
      placa: 'ABC1D23',
      chassi: '9C2...',
      pessoa: 'Cliente Teste 1',
      totalServico: 150,
      totalMercadoria: 250,
      valorTotal: 400,
      diasOficina: 2,
    },
  };

  const rowB: ImportedSpreadsheetRow = {
    id: 'row-1002',
    dedupKey: '1002|2026-12-21|biz 125|002',
    cells: {
      ...rowA.cells,
      numeroOs: '1002',
      emissao: '2026-12-21',
      pessoa: 'Cliente Teste 2',
      totalServico: 200,
      totalMercadoria: 300,
      valorTotal: 500,
    },
  };

  const firstImport = mergeAndDeduplicateRows([], [rowA], 'seguradoras');
  assert.equal(firstImport.addedCount, 1);
  assert.equal(firstImport.mergedRows.length, 1);

  const secondImport = mergeAndDeduplicateRows(firstImport.mergedRows, [rowA, rowB], 'seguradoras');
  assert.equal(secondImport.addedCount, 1);
  assert.equal(secondImport.duplicateCount, 1);
  assert.equal(secondImport.mergedRows.length, 2);

  const summary = computeImportedSummary(
    secondImport.mergedRows,
    secondImport.mergedRows.length,
    'seguradoras'
  );
  assert.equal(summary.totalRows, 2);
  assert.equal(summary.distinctOsCount, 2);
  assert.equal(summary.totalServico, 350);
  assert.equal(summary.totalMercadoria, 550);
  assert.equal(summary.valorTotal, 900);
});

test('SEO & robots.txt: garante Disallow para /gestor, /box, /relatorio e /seguradoras', () => {
  const synced = buildSyncedRobotsTxt('https://oficinarodaleve.com.br', '');
  assert.match(synced, /Disallow:\s*\/gestor/);
  assert.match(synced, /Disallow:\s*\/box/);
  assert.match(synced, /Disallow:\s*\/relatorio/);
  assert.match(synced, /Disallow:\s*\/seguradoras/);

  const legacyRobots = 'User-agent: *\nAllow: /\nDisallow: /gestor\n\nSitemap: https://old.example/sitemap.xml';
  const hardened = ensureInternalRobotsDisallows(legacyRobots);
  assert.match(hardened, /Disallow:\s*\/box/);
  assert.match(hardened, /Disallow:\s*\/relatorio/);
  assert.match(hardened, /Disallow:\s*\/seguradoras/);

  const staticRobots = fs.readFileSync(path.resolve(process.cwd(), 'public/robots.txt'), 'utf8');
  assert.match(staticRobots, /Disallow:\s*\/gestor/);
  assert.match(staticRobots, /Disallow:\s*\/box/);
  assert.match(staticRobots, /Disallow:\s*\/relatorio/);
  assert.match(staticRobots, /Disallow:\s*\/seguradoras/);
});

test('Segurança e rotas internas: Firestore rules, server headers, App guard e footer público', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/internal_imports\/\{tabKey\}/);
  assert.match(rules, /match \/internal_config\/\{configId\}/);
  assert.match(rules, /allow get: if isVerifiedUser\(\)/);

  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  assert.match(serverSrc, /X-Robots-Tag',\s*'noindex, nofollow, noarchive'/);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  // Garante que /box, /relatorio e /seguradoras exigem authUser -> AdminLogin
  const adminLoginMatches = appSrc.match(/<AdminLogin/g) || [];
  assert.ok(adminLoginMatches.length >= 3);

  const publicPageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PublicPage.tsx'),
    'utf8'
  );
  // Link /gestor no rodapé fica protegido por isStaffLoggedIn
  assert.match(publicPageSrc, /\{isStaffLoggedIn && \(\s*<div className="mt-2\.5 flex items-center">\s*<a\s+href="\/gestor"/);
});
