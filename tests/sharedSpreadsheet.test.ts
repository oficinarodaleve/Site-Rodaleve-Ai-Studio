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
  BATCH_TIMEOUT_MS,
  CHUNK_FORMAT_VERSION,
  MAX_BATCH_BYTES,
  MAX_BATCH_OPS,
  MAX_BATCH_RETRIES,
  MAX_CHUNK_BYTES,
  MAX_CHUNK_ROWS,
  MAX_DOC_SAFE_BYTES,
  READ_TIMEOUT_MS,
  REPACK_OVERSIZED_CHUNK_BYTES,
  canUserManageImport,
  compactRowForFirestore,
  computeChunkHash,
  computeDirtyChunkIndexes,
  computeRetryBackoffMs,
  computeStatusCounts,
  decodeCompactRowTuple,
  encodeCompactRowTuple,
  estimateJsonBytes,
  filterDirtyChunksByHash,
  formatFirestoreErrorDetails,
  getActiveFirestoreTargetInfo,
  getChunkDocId,
  hydrateChunkFromFirestore,
  hydrateRowFromFirestore,
  isFirebaseAuthConnected,
  loadSharedTabImportState,
  packRowsIntoCompactChunks,
  planSequentialBatches,
  saveSharedTabImportState,
  withTimeout,
} from '../src/utils/sharedSpreadsheetStore.ts';
import {
  clearPendingUploadQueue,
  loadPendingUploadQueue,
  savePendingUploadQueue,
} from '../src/utils/localSpreadsheetStore.ts';
import {
  buildStableRowKey,
  computeImportedSummary,
  getColumnsForTab,
  mergeAndDeduplicateRows,
  parseRowsMatrixForTab,
  upsertRowsWithReport,
  type ImportedSpreadsheetRow,
} from '../src/utils/localSpreadsheetImport.ts';
import {
  adaptImportedRowsToInsurerOrders,
  buildSeguradoraChecklistDocId,
  deriveOrderStatusWithChecklist,
  mapSpreadsheetStatusToInsurerStatus,
} from '../src/utils/localSpreadsheetAdapters.ts';
import {
  hasFirebaseStaffSession,
  isAdminRole,
  isAuthorizedStaffRole,
  isGestorOrAdminRole,
  isValidStaffEmail,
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

test('sharedSpreadsheetStore: chunks compactos v2 (<=1 op, <=30KB / <=100 linhas), timeout 15s e bloqueio sem Firebase Auth', async () => {
  assert.equal(CHUNK_FORMAT_VERSION, 2);
  assert.equal(MAX_CHUNK_ROWS, 100);
  assert.equal(MAX_CHUNK_BYTES, 30_000);
  assert.equal(REPACK_OVERSIZED_CHUNK_BYTES, 40_000);
  assert.equal(MAX_BATCH_OPS, 1);
  assert.equal(MAX_BATCH_BYTES, 280_000);
  assert.equal(BATCH_TIMEOUT_MS, 15_000);
  assert.equal(MAX_BATCH_RETRIES, 4);
  assert.ok(READ_TIMEOUT_MS >= 10_000 && READ_TIMEOUT_MS <= 30_000);
  assert.equal(isFirebaseAuthConnected(), false);

  const target = getActiveFirestoreTargetInfo();
  assert.equal(target.projectId, 'oval-nectar-h3rp2');
  assert.equal(
    target.databaseId,
    'ai-studio-tabeladerevisoho-2e53c013-4854-4e5f-9058-29a0bc47bde9'
  );
  assert.equal(getChunkDocId(0), 'chunk_00000');
  assert.equal(getChunkDocId(25), 'chunk_00025');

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

test('sharedSpreadsheetStore: empacotamento v2 reduz 41.243 linhas para dezenas de chunks (<1 MiB, sem arrays aninhados) e mantém compatibilidade v1', async () => {
  const boxCols = getColumnsForTab('box');
  const colKeys = boxCols.map((c) => c.key);

  const fullRow: ImportedSpreadsheetRow = {
    id: 'row-test-1',
    stableKey: 'box\u001f12345\u001f2026-12-21\u001fREVISAO\u001fCAROL\u001fJOAO\u001fTROCA OLEO E REVISAO',
    dedupKey: '2026-12-21|ABERTA|12345|REVISAO|CAROL|CLIENTE TESTE|BIZ 125|ABC1D23|JOAO|TROCA OLEO E REVISAO|250|150|400|2026-12-22|2026-12-21',
    cells: {
      emissao: '2026-12-21',
      situacaoApontamento: 'ABERTA',
      dataEntrega: '2026-12-22',
      numeroOs: '12345',
      tipoOs: 'REVISAO',
      pessoa: 'CLIENTE TESTE',
      modelo: 'BIZ 125',
      placa: 'ABC1D23',
      consultor: 'CAROL',
      solicitacaoCliente: 'TROCA OLEO E REVISAO',
      tecnico: 'JOAO',
      tmoServico: '1,0',
      valorServico: 250,
      valorMercadoria: 150,
      valorTotal: 400,
    },
  };

  // Tupla v2 é string plana (zero arrays aninhados) e menor que objeto v1
  const tupleStr = encodeCompactRowTuple(fullRow, colKeys);
  assert.equal(typeof tupleStr, 'string');
  const decoded = decodeCompactRowTuple(tupleStr, colKeys, 'box', boxCols, 0);
  assert.equal(decoded.id, fullRow.id);
  assert.equal(decoded.cells.numeroOs, '12345');
  assert.equal(decoded.cells.valorTotal, 400);

  const compactV1 = compactRowForFirestore(fullRow);
  const fullBytes = estimateJsonBytes(fullRow);
  assert.ok(estimateJsonBytes(tupleStr) < fullBytes, 'tupla v2 deve reduzir bytes por linha');
  const hydratedV1 = hydrateRowFromFirestore(compactV1, 'box', boxCols, 0);
  assert.equal(hydratedV1.id, fullRow.id);

  // Compatibilidade regressiva ao ler chunk legado v1
  const legacyChunkHydrated = hydrateChunkFromFirestore(
    { chunkIndex: 0, rows: [compactV1] },
    'box',
    boxCols,
    0
  );
  assert.equal(legacyChunkHydrated.length, 1);
  assert.equal(legacyChunkHydrated[0].cells.numeroOs, '12345');

  // Simulação real de 41.243 linhas do Box -> chunks <= 35 KB e <= 100 linhas
  const rows41k: ImportedSpreadsheetRow[] = Array.from({ length: 41243 }, (_, idx) => ({
    id: `r${idx}`,
    dedupKey: `dk-${idx}`,
    cells: {
      emissao: '2026-12-21',
      situacaoApontamento: idx % 3 === 0 ? 'CONCLUIDA' : 'ABERTA',
      dataEntrega: '2026-12-22',
      numeroOs: String(10000 + idx),
      tipoOs: 'REVISAO PERIODICA',
      pessoa: `CLIENTE MODELO ${idx % 500}`,
      modelo: 'CG 160 TITAN',
      placa: `ABC${String(idx % 9000 + 1000)}`,
      consultor: 'MARIA CONSULTORA',
      solicitacaoCliente: 'REVISAO DE 4000 KM COM TROCA DE OLEO E FILTRO',
      tecnico: 'JOAO MECANICO',
      tmoServico: '1,2',
      valorServico: 180,
      valorMercadoria: 120,
      valorTotal: 300,
    },
  }));

  const packed = packRowsIntoCompactChunks(rows41k, boxCols);
  assert.ok(
    packed.chunks.length >= 413 && packed.chunks.length <= 800,
    `esperado 413..800 chunks compactos (<=100 linhas / <=30KB) para 41.243 linhas, obtido ${packed.chunks.length}`
  );
  let totalPackedRows = 0;
  for (const ch of packed.chunks) {
    assert.equal(ch.v, CHUNK_FORMAT_VERSION);
    assert.ok(Array.isArray(ch.cols) && ch.cols.length === colKeys.length);
    assert.ok(ch.rows.every((item) => typeof item === 'string'), 'Firestore exige string[] plano sem arrays aninhados');
    assert.ok(ch.rowCount <= MAX_CHUNK_ROWS, `chunk excedeu MAX_CHUNK_ROWS: ${ch.rowCount}`);
    assert.ok(ch.estimatedBytes <= 35_000, `chunk excedeu ~35 KB: ${ch.estimatedBytes}`);
    assert.ok(ch.estimatedBytes <= MAX_DOC_SAFE_BYTES, `chunk excedeu limite seguro: ${ch.estimatedBytes}`);
    totalPackedRows += ch.rowCount;
  }
  assert.equal(totalPackedRows, 41243);

  // Hidratação v2 recupera todas as linhas corretamente
  const hydratedFirst = hydrateChunkFromFirestore(
    packed.chunks[0] as unknown as Record<string, unknown>,
    'box',
    boxCols,
    0
  );
  assert.equal(hydratedFirst[0].cells.numeroOs, '10000');
  assert.equal(hydratedFirst[0].cells.valorTotal, 300);

  // Atualização incremental de 2 linhas em 41.243 regrava apenas 1 chunk (não todo o histórico!)
  const incremental = packRowsIntoCompactChunks(rows41k, boxCols, {
    existingChunkRowCounts: packed.chunkRowCounts,
    changedIndexes: [41240, 41242],
  });
  assert.deepEqual(incremental.dirtyChunkIndexes, [packed.chunks.length - 1]);

  // Planejador de batches respeita limites pequenos (<=2 ops / <=600KB)
  const fakeOps = packed.chunks.map((ch) => ({
    type: 'set' as const,
    ref: {} as never,
    chunkIndex: ch.chunkIndex,
    estimatedBytes: ch.estimatedBytes,
  }));
  const batches = planSequentialBatches(fakeOps, MAX_BATCH_OPS, MAX_BATCH_BYTES);
  assert.ok(batches.length <= packed.chunks.length && batches.length >= packed.chunks.length);
  for (const b of batches) {
    assert.ok(b.ops.length <= MAX_BATCH_OPS, 'batch excedeu MAX_BATCH_OPS');
    assert.ok(b.estimatedBytes <= MAX_BATCH_BYTES, 'batch excedeu MAX_BATCH_BYTES');
  }

  // Timeout explícito nunca trava indefinidamente
  await assert.rejects(
    () => withTimeout(new Promise(() => {}), 40, 'teste-timeout'),
    /Tempo limite/i
  );

  // Erros objetivos com código + HTTP status
  const perm = formatFirestoreErrorDetails(
    Object.assign(new Error('Missing permissions'), { code: 'permission-denied' }),
    'gravação'
  );
  assert.equal(perm.httpStatus, 403);
  assert.match(perm.message, /permission-denied/);
  assert.match(perm.message, /HTTP 403/);

  const quota = formatFirestoreErrorDetails(
    Object.assign(new Error('Quota exceeded'), { code: 'resource-exhausted' }),
    'gravação'
  );
  assert.equal(quota.httpStatus, 429);
  assert.match(quota.message, /resource-exhausted/);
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

test('Seguradoras parser agrupado: reconhece Situação abreviada/mesclada, exclui linha S/N e total (1.161 OS)', () => {
  const matrix: unknown[][] = [
    [
      'Nº O.S.',
      'Emissão',
      'Sit.',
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

  // Linha espúria de total S/N que não pode contaminar contagem nem totais
  matrix.push(['S/N', '', '', '', '', '', '', '', '999999,00', '999999,00', '1999998,00', '']);
  matrix.push(['Total Geral', '', '', '', '', '', '', '', '182150,00', '242450,00', '424600,00', '']);

  const parsed = parseRowsMatrixForTab(matrix, 'seguradoras', 'historico_seguradoras.xlsx');
  assert.equal(parsed.ok, true, parsed.ok ? '' : parsed.error);
  if (!parsed.ok) return;

  assert.equal(parsed.rows.length, 1161, 'deve importar exatamente 1.161 OS sem contar grupos/S/N/rodapé');
  assert.equal(parsed.skippedGroupHeaders, 4, 'deve reconhecer e pular 4 cabeçalhos de grupo');
  assert.ok((parsed.skippedSummaryRows || 0) >= 2, 'deve ignorar linha S/N e Total Geral');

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

  // ID de checklist determinístico sobrevive à reimportação
  const docId1 = buildSeguradoraChecklistDocId({ os_number: '11161', plate: 'CCC0001', id: 'imp-seg-abc' });
  const docId2 = buildSeguradoraChecklistDocId({ os_number: '11161', plate: 'CCC0001', id: 'imp-seg-xyz' });
  assert.equal(docId1, 'os_11161');
  assert.equal(docId1, docId2);

  // Deriva status Fechado / Concluída com base no checklist salvo
  assert.equal(
    deriveOrderStatusWithChecklist('Em Aberto', {
      cliente_avisado_pagamento_retirada: {
        completed: true,
        completed_by: 'Ana',
        completed_at: '2026-12-22T12:00:00Z',
      },
    }),
    'Fechado'
  );
  assert.equal(
    deriveOrderStatusWithChecklist('Em Aberto', {
      veiculo_entregue: {
        completed: true,
        completed_by: 'Ana',
        completed_at: '2026-12-22T12:00:00Z',
      },
    }),
    'Concluída'
  );
});

test('Escala 50k: dirty chunks incremental com limite configurável', () => {
  const dirty = computeDirtyChunkIndexes(50000, MAX_CHUNK_ROWS, [0, 99, 100, 49999], 500);
  assert.deepEqual(dirty, [0, 1, 499]);
});

test('SEO & robots.txt: garante Disallow para /gestor, /login, /box, /relatorio, /seguradoras e /api', () => {
  const synced = buildSyncedRobotsTxt('https://oficinarodaleve.com.br', '');
  assert.match(synced, /Disallow:\s*\/gestor/);
  assert.match(synced, /Disallow:\s*\/login/);
  assert.match(synced, /Disallow:\s*\/box/);
  assert.match(synced, /Disallow:\s*\/relatorio/);
  assert.match(synced, /Disallow:\s*\/seguradoras/);
  assert.match(synced, /Disallow:\s*\/api/);

  const legacyRobots = 'User-agent: *\nAllow: /\nDisallow: /gestor\n\nSitemap: https://old.example/sitemap.xml';
  const hardened = ensureInternalRobotsDisallows(legacyRobots);
  assert.match(hardened, /Disallow:\s*\/login/);
  assert.match(hardened, /Disallow:\s*\/box/);
  assert.match(hardened, /Disallow:\s*\/relatorio/);
  assert.match(hardened, /Disallow:\s*\/seguradoras/);
  assert.match(hardened, /Disallow:\s*\/api/);

  const staticRobots = fs.readFileSync(path.resolve(process.cwd(), 'public/robots.txt'), 'utf8');
  assert.match(staticRobots, /Disallow:\s*\/gestor/);
  assert.match(staticRobots, /Disallow:\s*\/login/);
  assert.match(staticRobots, /Disallow:\s*\/box/);
  assert.match(staticRobots, /Disallow:\s*\/relatorio/);
  assert.match(staticRobots, /Disallow:\s*\/seguradoras/);
  assert.match(staticRobots, /Disallow:\s*\/api/);

  const headersFile = fs.readFileSync(path.resolve(process.cwd(), 'public/_headers'), 'utf8');
  for (const route of ['/gestor', '/login', '/box', '/relatorio', '/seguradoras', '/api/*']) {
    assert.ok(
      headersFile.includes(`${route}\n  X-Robots-Tag: noindex, nofollow, noarchive`),
      `public/_headers deve ter X-Robots-Tag para ${route}`
    );
  }
});

test('Segurança e rotas internas: Firestore rules RBAC, checklists de Seguradoras, server headers e App guard', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/internal_imports\/\{docId\}/);
  assert.match(rules, /match \/internal_config\/\{configId\}/);
  assert.match(rules, /match \/staff_profiles\/\{uid\}/);
  assert.match(rules, /match \/staff_invites\/\{emailId\}/);
  assert.match(rules, /match \/seguradoras_checklists\/\{checklistId\}/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\[\s*'checklist',\s*'vistoria_status',\s*'updatedByUid',\s*'updatedByName',\s*'updatedByEmail',\s*'updatedAt'\s*\]\)/);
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
  assert.match(publicPageSrc, /<div className="mt-2\.5 flex items-center">\s*<a\s+href=\{OFFICIAL_GESTOR_URL\}[\s\S]*?<Lock\b/);
  assert.doesNotMatch(
    publicPageSrc,
    /\{isStaffLoggedIn && \(\s*<div className="mt-2\.5 flex items-center">\s*<a\s+href=/
  );
});

test('Resiliência Firestore: computeChunkHash, filterDirtyChunksByHash, backoff 429/504 e fila persistente', async () => {
  const boxCols = getColumnsForTab('box');
  const sampleRows: ImportedSpreadsheetRow[] = Array.from({ length: 1500 }, (_, i) => ({
    id: `h-${i}`,
    dedupKey: `dk-${i}`,
    cells: {
      emissao: '2026-12-22',
      situacaoApontamento: 'ABERTA',
      dataEntrega: '2026-12-22',
      numeroOs: String(30000 + i),
      tipoOs: 'REVISAO',
      pessoa: `Cliente ${i}`,
      modelo: 'POP 110I',
      placa: `RDV${1000 + i}`,
      consultor: 'Ana',
      solicitacaoCliente: 'Revisão 1000km',
      tecnico: 'Carlos',
      tmoServico: '0,5',
      valorServico: 100,
      valorMercadoria: 50,
      valorTotal: 150,
    },
  }));

  const packedA = packRowsIntoCompactChunks(sampleRows, boxCols);
  const packedB = packRowsIntoCompactChunks(sampleRows, boxCols);
  assert.equal(packedA.chunkHashes.length, packedA.chunks.length);
  assert.deepEqual(packedA.chunkHashes, packedB.chunkHashes);
  assert.equal(
    computeChunkHash(packedA.chunks[0]),
    packedA.chunks[0].contentHash
  );

  // Hash diff pula 100% dos chunks idênticos e seleciona apenas os alterados
  const skippedAll = filterDirtyChunksByHash(
    packedA.chunks,
    packedA.dirtyChunkIndexes,
    packedA.chunkHashes
  );
  assert.deepEqual(skippedAll, []);

  const modifiedRows = [...sampleRows];
  modifiedRows[0] = {
    ...modifiedRows[0],
    cells: { ...modifiedRows[0].cells, valorServico: 200, valorTotal: 250 },
  };
  const packedModified = packRowsIntoCompactChunks(modifiedRows, boxCols);
  const onlyChanged = filterDirtyChunksByHash(
    packedModified.chunks,
    packedModified.dirtyChunkIndexes,
    packedA.chunkHashes
  );
  assert.deepEqual(onlyChanged, [0]);

  // Backoff exponencial com jitter para 429 e 504
  assert.equal(computeRetryBackoffMs(0, 'resource-exhausted', () => 0), 4000);
  assert.equal(computeRetryBackoffMs(1, 'resource-exhausted', () => 1), 11500);
  assert.equal(computeRetryBackoffMs(0, 'deadline-exceeded', () => 0), 1200);
  assert.equal(computeRetryBackoffMs(2, 'deadline-exceeded', () => 0.5), 5400);

  // Fila persistente sobrevive e limpa após conclusão
  await clearPendingUploadQueue('box');
  await savePendingUploadQueue({
    tabKey: 'box',
    fileName: 'box_50k.xlsx',
    candidateState: {
      tabKey: 'box',
      rows: sampleRows.slice(0, 2),
      lastImportedAt: null,
      lastFileName: 'box_50k.xlsx',
      updatedAt: null,
    },
    changedIndexes: [0, 1],
    confirmedChunkIndexes: [0, 2],
    chunksTotal: 5,
    chunkHashes: ['abc', 'def'],
    lastReport: { addedCount: 2, updatedCount: 0, duplicateCount: 0, errorCount: 0 },
    attemptCount: 1,
    nextRetryAt: null,
    lastError: 'HTTP 429',
    lastErrorCode: 'resource-exhausted',
    lastHttpStatus: 429,
    updatedAt: new Date().toISOString(),
  });
  const loadedQueue = await loadPendingUploadQueue('box');
  assert.ok(loadedQueue);
  assert.equal(loadedQueue.fileName, 'box_50k.xlsx');
  assert.deepEqual(loadedQueue.confirmedChunkIndexes, [0, 2]);
  assert.equal(loadedQueue.lastHttpStatus, 429);
  await clearPendingUploadQueue('box');
  assert.equal(await loadPendingUploadQueue('box'), null);
});

test('Regras Firestore e validação de equipe: Gestor autorizado sem promoção para Admin e allow list sem erro 403', () => {
  assert.equal(isValidStaffEmail('consultora@empresa.com.br'), true);
  assert.equal(isValidStaffEmail('  Rafael@RodaLeve.com.br '), true);
  assert.equal(isValidStaffEmail('invalido'), false);
  assert.equal(hasFirebaseStaffSession(null), false);
  assert.equal(
    hasFirebaseStaffSession({ uid: 'u1', email: 'gestor@empresa.com.br', emailVerified: false } as never),
    true
  );

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  // Listagem sem filtro resource.data.* nas coleções internas (previne HTTP 403 no listener/query)
  assert.match(rules, /match \/seguradoras_checklists\/\{checklistId\}[\s\S]*?allow list:\s*if isAuthorizedStaff\(\);/);
  assert.match(rules, /match \/internal_imports\/\{docId\}[\s\S]*?allow list:\s*if isGestorOrAdmin\(\);/);
  // Gestor gerencia convites/perfis sem poder criar/editar Admin ou Superadmin
  assert.match(rules, /isGestorOrAdmin\(\)[\s\S]*?incoming\(\)\.role in \['gestor', 'consultant', 'mecanico'\]/);
  assert.match(rules, /isGestorOrAdmin\(\)[\s\S]*?!\(existing\(\)\.role in \['admin', 'superadmin'\]\)/);
  // Staff pode autenticar por E-mail/Senha quando convidado em /staff_invites
  assert.match(rules, /function hasActiveStaffInvite\(\)/);
});

test('Escala real BOX (50.668 linhas) e Relatórios (49.791 linhas): resumo de O.S. distintas consistente', () => {
  const mkRows = (count: number, distinctOs: number): ImportedSpreadsheetRow[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `s-${i}`,
      dedupKey: `dk-${i}`,
      cells: {
        emissao: '2026-12-22',
        situacaoApontamento: 'FECHADA',
        dataEntrega: '2026-12-22',
        numeroOs: String(100000 + (i % distinctOs)),
        tipoOs: 'REVISAO',
        pessoa: `Cliente ${i % 200}`,
        modelo: 'CG 160 FAN',
        placa: 'ABC1D23',
        consultor: 'Carol',
        solicitacaoCliente: 'Revisão',
        tecnico: 'Lucas',
        tmoServico: '1,0',
        valorServico: 100,
        valorMercadoria: 50,
        valorTotal: 150,
      },
    }));

  const boxSample = mkRows(50668, 38328);
  const boxSummary = computeImportedSummary(boxSample, boxSample.length, 'box');
  assert.equal(boxSummary.totalRows, 50668);
  assert.equal(boxSummary.distinctOsCount, 38328);

  const relSample = mkRows(49791, 37576);
  const relSummary = computeImportedSummary(relSample, relSample.length, 'relatorio');
  assert.equal(relSummary.totalRows, 49791);
  assert.equal(relSummary.distinctOsCount, 37576);
});

test('Reempacotamento de fronteiras antigas grandes (~180KB/441 linhas) para chunks <=35KB e leitura/limpeza rows..rows8', () => {
  const relCols = getColumnsForTab('relatorio');
  const colKeys = relCols.map((c) => c.key);

  const rows1766: ImportedSpreadsheetRow[] = Array.from({ length: 1766 }, (_, i) => ({
    id: `dec-${i}`,
    dedupKey: `dk-dec-${i}`,
    cells: {
      emissao: '2026-12-10 08:30',
      situacaoApontamento: 'FECHADA',
      dataConclusao: '2026-12-12',
      dataEntrega: '2026-12-12',
      numeroOs: String(50000 + i),
      tipoOs: 'REVISAO',
      pessoa: `CLIENTE DEZEMBRO ${i}`,
      modelo: 'CG 160 TITAN',
      placa: `RDV${1000 + (i % 9000)}`,
      consultor: 'ANA CAROLINE',
      solicitacaoCliente: 'REVISAO PERIODICA COMPLETA COM TROCA DE OLEO E FILTRO',
      tecnico: 'JOAO SILVA',
      tmoServico: '1,5',
      valorServico: 180,
      valorMercadoria: 220,
      valorTotal: 400,
    },
  }));

  // 1) Empacotamento limpo de 1.766 linhas deve gerar somente chunks <= 35 KB e <= 100 linhas
  const freshPack = packRowsIntoCompactChunks(rows1766, relCols);
  assert.ok(freshPack.chunks.length >= 18, `esperado >= 18 chunks para 1.766 linhas, obtido ${freshPack.chunks.length}`);
  for (const ch of freshPack.chunks) {
    assert.ok(ch.rowCount <= MAX_CHUNK_ROWS, `rowCount ${ch.rowCount} excedeu ${MAX_CHUNK_ROWS}`);
    assert.ok(ch.estimatedBytes <= 35_000, `chunk ${ch.chunkIndex} excedeu 35 KB: ${ch.estimatedBytes}`);
    const serializedPayloadBytes = estimateJsonBytes({
      tabKey: 'relatorio',
      unit: 'vitoria-conquista',
      v: ch.v,
      chunkIndex: ch.chunkIndex,
      cols: ch.cols,
      rows: ch.rows,
      rowCount: ch.rowCount,
      contentHash: ch.contentHash,
      updatedAt: new Date().toISOString(),
    });
    assert.ok(serializedPayloadBytes <= 35_000, `payload serializado excedeu 35 KB: ${serializedPayloadBytes}`);
  }

  // 2) Simula fronteiras antigas gigantes [441, 441, 441, 443] mesmo com 1 linha dirty no fim -> DEVE ignorar existingChunkRowCounts e reempacotar tudo!
  const repacked = packRowsIntoCompactChunks(rows1766, relCols, {
    existingChunkRowCounts: [441, 441, 441, 443],
    changedIndexes: [1765],
  });
  assert.equal(repacked.chunks.length, freshPack.chunks.length);
  assert.deepEqual(repacked.chunkRowCounts, freshPack.chunkRowCounts);
  assert.equal(repacked.dirtyChunkIndexes.length, freshPack.chunks.length);
  for (const ch of repacked.chunks) {
    assert.ok(ch.estimatedBytes <= 35_000, `chunk reempacotado ${ch.chunkIndex} excedeu 35 KB: ${ch.estimatedBytes}`);
    assert.ok(ch.rowCount <= MAX_CHUNK_ROWS);
  }

  // 3) Se um chunk existente dentro de <=100 linhas crescer > 40KB em edição, também deve forçar reempacotamento
  const smallRows = rows1766.slice(0, 120).map((r) => ({ ...r, cells: { ...r.cells } }));
  const initialSmallPack = packRowsIntoCompactChunks(smallRows, relCols);
  const inflatedRows = smallRows.map((r, idx) =>
    idx < 25
      ? {
          ...r,
          cells: {
            ...r.cells,
            solicitacaoCliente: 'SOLICITACAO MUITO LONGA '.repeat(90),
          },
        }
      : r
  );
  const repackedAfterInflation = packRowsIntoCompactChunks(inflatedRows, relCols, {
    existingChunkRowCounts: initialSmallPack.chunkRowCounts,
    changedIndexes: [0],
  });
  assert.ok(
    repackedAfterInflation.chunks.length > initialSmallPack.chunks.length,
    'chunk que ultrapassa 40 KB deve forçar reempacotamento em mais chunks'
  );
  assert.equal(
    repackedAfterInflation.dirtyChunkIndexes.length,
    repackedAfterInflation.chunks.length
  );

  // 4) Leitor mantém compatibilidade completa com rows..rows8 legado
  const tuples = rows1766.slice(0, 16).map((r) => encodeCompactRowTuple(r, colKeys));
  const legacyMultiPartChunk: Record<string, unknown> = {
    v: 2,
    cols: colKeys,
    rows: tuples.slice(0, 2),
    rows2: tuples.slice(2, 4),
    rows3: tuples.slice(4, 6),
    rows4: tuples.slice(6, 8),
    rows5: tuples.slice(8, 10),
    rows6: tuples.slice(10, 12),
    rows7: tuples.slice(12, 14),
    rows8: tuples.slice(14, 16),
  };
  const hydratedMulti = hydrateChunkFromFirestore(legacyMultiPartChunk, 'relatorio', relCols, 0);
  assert.equal(hydratedMulti.length, 16);
  assert.equal(hydratedMulti[0].cells.numeroOs, '50000');
  assert.equal(hydratedMulti[15].cells.numeroOs, '50015');

  // 5) Contrato de gravação: sem split rows2..rows8, usando setDoc individual integral e commit de metadados só após chunks
  const storeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/sharedSpreadsheetStore.ts'),
    'utf8'
  );
  assert.doesNotMatch(storeSrc, /merge:\s*true/);
  assert.doesNotMatch(storeSrc, /rows2:\s*\[\]/);
  assert.match(storeSrc, /setDoc\(single\.ref,\s*single\.data\)/);
  assert.match(storeSrc, /deleteDoc\(single\.ref\)/);
  const metaCommitIdx = storeSrc.indexOf('setDoc(metaRef, metaPayload)');
  const batchesCallIdx = storeSrc.indexOf('await commitFirestoreOpsInBatches(');
  assert.ok(batchesCallIdx > 0 && metaCommitIdx > batchesCallIdx);
});

test('Transporte Firestore (setDoc + long polling), progresso por chunk/retry na UI e modais de confirmação sticky bottom', () => {
  const firebaseSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf8');
  assert.match(firebaseSrc, /experimentalAutoDetectLongPolling:\s*true/);

  const storeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/sharedSpreadsheetStore.ts'),
    'utf8'
  );
  assert.match(storeSrc, /onBatchStart\?:/);
  assert.match(storeSrc, /onBatchRetry\?:/);
  assert.match(storeSrc, /confirmedChunks:/);
  assert.match(storeSrc, /lastHttpStatus:/);

  const productStoreSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/relatorioProductSalesStore.ts'),
    'utf8'
  );
  assert.match(productStoreSrc, /setDoc\(chunkRef/);
  assert.match(productStoreSrc, /setDoc\(metaRef,\s*metaPayload\)/);

  const importSectionSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/internal/LocalExcelImportSection.tsx'),
    'utf8'
  );
  assert.match(importSectionSrc, /chunks confirmados/);
  assert.match(importSectionSrc, /progress\.lastError/);
  assert.match(importSectionSrc, /progress\.lastHttpStatus/);
  assert.match(importSectionSrc, /createPortal\(/);
  assert.match(importSectionSrc, /max-h-\[90dvh\] flex flex-col overflow-hidden/);
  assert.match(importSectionSrc, /shrink-0 sticky bottom-0/);

  const productSectionSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/relatorio/ProductSalesSection.tsx'),
    'utf8'
  );
  assert.match(productSectionSrc, /createPortal\(/);
  assert.match(productSectionSrc, /z-\[9995\]/);
  assert.match(productSectionSrc, /max-h-\[90dvh\] flex flex-col overflow-hidden/);
  assert.match(productSectionSrc, /min-h-0 flex-1 overflow-y-auto/);
  assert.match(productSectionSrc, /shrink-0 sticky bottom-0/);
  assert.match(productSectionSrc, /Confirmar Importação/);
});
