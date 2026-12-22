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
  MAX_BATCH_OPS,
  canUserManageImport,
  computeDirtyChunkIndexes,
  computeStatusCounts,
  isFirebaseAuthConnected,
  loadSharedTabImportState,
  saveSharedTabImportState,
} from '../src/utils/sharedSpreadsheetStore.ts';
import {
  buildStableRowKey,
  computeImportedSummary,
  mergeAndDeduplicateRows,
  parseRowsMatrixForTab,
  upsertRowsWithReport,
  type ImportedSpreadsheetRow,
} from '../src/utils/localSpreadsheetImport.ts';
import {
  adaptImportedRowsToInsurerOrders,
  mapSpreadsheetStatusToInsurerStatus,
} from '../src/utils/localSpreadsheetAdapters.ts';
import {
  isAdminRole,
  isAuthorizedStaffRole,
  isGestorOrAdminRole,
} from '../src/lib/staffProfiles.ts';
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

test('sharedSpreadsheetStore: chunking de 250 linhas, lotes seguros e bloqueio sem Firebase Auth', async () => {
  assert.equal(CHUNK_SIZE, 250);
  assert.equal(MAX_BATCH_OPS, 400);
  assert.equal(isFirebaseAuthConnected(), false);

  const loaded = await loadSharedTabImportState('box', { skipLocalCache: true });
  assert.equal(loaded.tabKey, 'box');
  assert.equal(loaded.rows.length, 0);
  assert.notEqual(loaded.cloudSyncStatus, 'synced');

  const blocked = await saveSharedTabImportState(
    'box',
    {
      tabKey: 'box',
      rows: [],
      lastFileName: 'teste.xlsx',
      lastImportedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    { uid: 'u1', name: 'Teste', email: 'teste@example.com', role: 'admin' },
    'teste.xlsx'
  );
  assert.equal(blocked.cloudSync, 'not_authenticated');
  assert.match(blocked.error || '', /Google/i);
});

test('RBAC: apenas Gestor/Administrador gerenciam importação; Consultor é somente leitura', () => {
  assert.equal(isAdminRole('superadmin'), true);
  assert.equal(isAdminRole('admin'), true);
  assert.equal(isAdminRole('gestor'), false);
  assert.equal(isAdminRole('consultant'), false);

  assert.equal(isGestorOrAdminRole('superadmin'), true);
  assert.equal(isGestorOrAdminRole('admin'), true);
  assert.equal(isGestorOrAdminRole('gestor'), true);
  assert.equal(isGestorOrAdminRole('consultant'), false);

  assert.equal(isAuthorizedStaffRole('consultant'), true);
  assert.equal(isAuthorizedStaffRole('gestor'), true);
  assert.equal(isAuthorizedStaffRole('admin'), true);
  assert.equal(isAuthorizedStaffRole('guest'), false);

  assert.equal(canUserManageImport('admin'), true);
  assert.equal(canUserManageImport('gestor'), true);
  assert.equal(canUserManageImport('consultant'), false);
  assert.equal(canUserManageImport(undefined), false);
});

test('buildStableRowKey & upsertRowsWithReport: insere novas, atualiza alteradas, ignora duplicadas e preserva histórico', () => {
  const baseRowA: ImportedSpreadsheetRow = {
    id: 'row-1001',
    dedupKey: 'old-key-1001',
    stableKey: buildStableRowKey(
      {
        numeroOs: '1001',
        emissao: '2026-12-20',
        seguradora: 'Seg Alpha',
        modelo: 'CB 300F',
        placa: 'ABC1D23',
        pessoa: 'Cliente Teste 1',
        situacao: 'Aberta',
        consultor: 'Carol',
        tipoOs: 'SEGURADORA',
        valorTotal: 400,
      },
      'seguradoras'
    ),
    cells: {
      numeroOs: '1001',
      emissao: '2026-12-20',
      situacao: 'Aberta',
      seguradora: 'Seg Alpha',
      consultor: 'Carol',
      tipoOs: 'SEGURADORA',
      modelo: 'CB 300F',
      placa: 'ABC1D23',
      chassi: '9C2TEST1',
      pessoa: 'Cliente Teste 1',
      totalServico: 150,
      totalMercadoria: 250,
      valorTotal: 400,
      diasOficina: 2,
    },
  };

  // Mesmo registro, mas status/valor alterados (deve ATUALIZAR no lugar sem duplicar)
  const updatedRowA: ImportedSpreadsheetRow = {
    ...baseRowA,
    id: 'row-1001-reimport',
    dedupKey: '',
    cells: {
      ...baseRowA.cells,
      situacao: 'Concluída',
      totalServico: 200,
      valorTotal: 450,
      diasOficina: 5,
    },
  };

  const rowB: ImportedSpreadsheetRow = {
    id: 'row-1002',
    dedupKey: 'old-key-1002',
    stableKey: buildStableRowKey(
      {
        numeroOs: '1002',
        emissao: '2026-12-21',
        seguradora: 'Seg Beta',
        modelo: 'BIZ 125',
        placa: 'XYZ9K88',
        pessoa: 'Cliente Teste 2',
        consultor: 'Carol',
        tipoOs: 'SEGURADORA',
      },
      'seguradoras'
    ),
    cells: {
      ...baseRowA.cells,
      numeroOs: '1002',
      emissao: '2026-12-21',
      seguradora: 'Seg Beta',
      pessoa: 'Cliente Teste 2',
      modelo: 'BIZ 125',
      placa: 'XYZ9K88',
      chassi: '9C2TEST2',
      totalServico: 200,
      totalMercadoria: 300,
      valorTotal: 500,
    },
  };

  const rowHistoricalOutsidePeriod: ImportedSpreadsheetRow = {
    id: 'row-0900',
    dedupKey: 'old-key-0900',
    stableKey: buildStableRowKey(
      {
        numeroOs: '0900',
        emissao: '2025-11-10',
        seguradora: 'Seg Antiga',
        modelo: 'CG 160',
        placa: 'OLD1A11',
        pessoa: 'Cliente Histórico',
        consultor: 'Carol',
        tipoOs: 'SEGURADORA',
      },
      'seguradoras'
    ),
    cells: {
      ...baseRowA.cells,
      numeroOs: '0900',
      emissao: '2025-11-10',
      seguradora: 'Seg Antiga',
      pessoa: 'Cliente Histórico',
      modelo: 'CG 160',
      placa: 'OLD1A11',
      totalServico: 100,
      totalMercadoria: 100,
      valorTotal: 200,
    },
  };

  const stableKey1 = buildStableRowKey(baseRowA.cells, 'seguradoras');
  const stableKey2 = buildStableRowKey(updatedRowA.cells, 'seguradoras');
  assert.equal(stableKey1, stableKey2, 'stableKey não pode mudar quando status/valor mudam');

  // 1a importação: histórico + rowA
  const imp1 = upsertRowsWithReport([], [rowHistoricalOutsidePeriod, baseRowA], 'seguradoras');
  assert.equal(imp1.addedCount, 2);
  assert.equal(imp1.updatedCount, 0);
  assert.equal(imp1.duplicateCount, 0);
  assert.equal(imp1.mergedRows.length, 2);

  // 2a importação parcial: rowA atualizada + rowB nova (histórico DEVE permanecer!)
  const imp2 = upsertRowsWithReport(imp1.mergedRows, [updatedRowA, rowB], 'seguradoras');
  assert.equal(imp2.addedCount, 1);
  assert.equal(imp2.updatedCount, 1);
  assert.equal(imp2.duplicateCount, 0);
  assert.equal(imp2.mergedRows.length, 3);
  assert.ok(imp2.changedIndexes.includes(1));
  assert.ok(imp2.changedIndexes.includes(2));

  // Verifica atualização in-place
  const mergedA = imp2.mergedRows.find((r) => String(r.cells.numeroOs) === '1001');
  assert.equal(mergedA?.cells.situacao, 'Concluída');
  assert.equal(mergedA?.cells.valorTotal, 450);

  // 3a importação idêntica: 0 novas, 0 atualizadas, 2 duplicadas ignoradas
  const imp3 = upsertRowsWithReport(imp2.mergedRows, [updatedRowA, rowB], 'seguradoras');
  assert.equal(imp3.addedCount, 0);
  assert.equal(imp3.updatedCount, 0);
  assert.equal(imp3.duplicateCount, 2);
  assert.equal(imp3.mergedRows.length, 3);
  assert.equal(imp3.changedIndexes.length, 0);

  // Wrapper de compatibilidade
  const compat = mergeAndDeduplicateRows(imp2.mergedRows, [rowB], 'seguradoras');
  assert.equal(compat.duplicateCount, 1);

  const summary = computeImportedSummary(imp2.mergedRows, imp2.mergedRows.length, 'seguradoras');
  assert.equal(summary.totalRows, 3);
  assert.equal(summary.distinctOsCount, 3);
  assert.equal(summary.valorTotal, 1150);
});

test('Seguradoras parser agrupado: propaga Tipo O.S. e Consultor e ignora cabeçalhos/rodapés (1.161 OS)', () => {
  const matrix: unknown[][] = [
    [
      'Nº O.S.',
      'Emissão',
      'Situação',
      'Pessoa',
      'Seguradora',
      'Modelo',
      'Placa',
      'Chassi',
      'Total Serviço',
      'Total Mercadoria',
      'Valor Total',
      'Dias Oficina',
    ],
    ['Tipo O.S.: SEGURADORA'],
    ['Consultor: MARIA SILVA'],
  ];

  // 1.109 concluídas + 51 abertas + 1 pendente = 1.161 OS reais
  let osSeq = 10000;
  for (let i = 0; i < 1109; i += 1) {
    osSeq += 1;
    matrix.push([
      String(osSeq),
      '10/11/2026',
      'CONCLUÍDA',
      `Cliente C${i}`,
      'Porto Seguro',
      'CG 160 TITAN',
      `AAA${String(i).padStart(4, '0')}`,
      `9C2C${String(i).padStart(6, '0')}`,
      '150,00',
      '200,00',
      '350,00',
      3,
    ]);
  }

  matrix.push(['Consultor: JOAO SOUZA']);
  for (let i = 0; i < 51; i += 1) {
    osSeq += 1;
    matrix.push([
      String(osSeq),
      '15/12/2026',
      'ABERTA',
      `Cliente A${i}`,
      'Bradesco Seguros',
      'BIZ 125',
      `BBB${String(i).padStart(4, '0')}`,
      `9C2A${String(i).padStart(6, '0')}`,
      '300,00',
      '400,00',
      '700,00',
      2,
    ]);
  }

  matrix.push(['Tipo O.S.: ASSOCIACAO']);
  osSeq += 1;
  matrix.push([
    String(osSeq),
    '18/12/2026',
    'PENDENTE',
    'Cliente P1',
    'Força Car',
    'NXR 160 BROS',
    'CCC0001',
    '9C2P000001',
    '500,00',
    '250,00',
    '750,00',
    4,
  ]);

  matrix.push(['Total Geral', '', '', '', '', '', '', '', '182150,00', '242450,00', '424600,00', '']);

  const parsed = parseRowsMatrixForTab(matrix, 'seguradoras', 'historico_seguradoras.xlsx');
  assert.equal(parsed.ok, true, parsed.ok ? '' : parsed.error);
  if (!parsed.ok) return;

  assert.equal(parsed.rows.length, 1161, 'deve importar exatamente 1.161 OS sem contar grupos/rodapé');
  assert.equal(parsed.skippedGroupHeaders, 4, 'deve reconhecer e pular 4 cabeçalhos de grupo');
  assert.ok((parsed.skippedSummaryRows || 0) >= 1, 'deve ignorar linha de Total Geral');

  // Verifica propagação de grupo
  const firstRow = parsed.rows[0];
  assert.equal(firstRow.cells.tipoOs, 'SEGURADORA');
  assert.equal(firstRow.cells.consultor, 'MARIA SILVA');

  const lastRow = parsed.rows[parsed.rows.length - 1];
  assert.equal(lastRow.cells.tipoOs, 'ASSOCIACAO');
  assert.equal(lastRow.cells.consultor, 'JOAO SOUZA');

  // Verifica mapeamento de status e contagem padrão (ocultando Concluída)
  assert.equal(mapSpreadsheetStatusToInsurerStatus('CONCLUÍDA'), 'Concluída');
  assert.equal(mapSpreadsheetStatusToInsurerStatus('ABERTA'), 'Em Aberto');
  assert.equal(mapSpreadsheetStatusToInsurerStatus('PENDENTE'), 'Pendente');
  assert.equal(mapSpreadsheetStatusToInsurerStatus('FECHADA'), 'Fechado');

  const statusCounts = computeStatusCounts(parsed.rows, 'seguradoras');
  assert.equal(statusCounts['CONCLUÍDA'], 1109);
  assert.equal(statusCounts['ABERTA'], 51);
  assert.equal(statusCounts['PENDENTE'], 1);

  const insurerOrders = adaptImportedRowsToInsurerOrders(parsed.rows);
  assert.equal(insurerOrders.length, 1161);
  const visibleDefault = insurerOrders.filter((o) => o.status !== 'Concluída');
  assert.equal(visibleDefault.length, 52, 'visão padrão sem concluídas deve exibir 52 OS (51 abertas + 1 pendente)');
  assert.equal(lastRow.cells.consultor, insurerOrders[insurerOrders.length - 1].consultant_name);
});

test('Escala 50k: dirty chunks incremental e dimensionamento de 200 chunks', () => {
  const dirty = computeDirtyChunkIndexes(50000, 250, [0, 249, 250, 49999], 200);
  assert.deepEqual(dirty, [0, 1, 199]);

  const totalChunksFor50k = Math.ceil(50000 / CHUNK_SIZE);
  assert.equal(totalChunksFor50k, 200);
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

test('Segurança e rotas internas: Firestore rules RBAC, server headers, App guard e footer público', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/internal_imports\/\{tabKey\}/);
  assert.match(rules, /match \/internal_config\/\{configId\}/);
  assert.match(rules, /match \/staff_profiles\/\{uid\}/);
  assert.match(rules, /match \/staff_invites\/\{emailId\}/);
  assert.match(rules, /allow get: if isAuthorizedStaff\(\)/);
  assert.match(rules, /allow create, update: if isGestorOrAdmin\(\)/);
  assert.match(rules, /allow delete: if isGestorOrAdmin\(\)/);
  assert.doesNotMatch(rules, /allow\s+(read|write)\s*:\s*if\s+true/);

  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  assert.match(serverSrc, /X-Robots-Tag',\s*'noindex, nofollow, noarchive'/);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const adminLoginMatches = appSrc.match(/<AdminLogin/g) || [];
  assert.ok(adminLoginMatches.length >= 3);

  const publicPageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PublicPage.tsx'),
    'utf8'
  );
  assert.match(publicPageSrc, /\{isStaffLoggedIn && \(\s*<div className="mt-2\.5 flex items-center">\s*<a\s+href="\/gestor"/);
});
