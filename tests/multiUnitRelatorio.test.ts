import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  canAccessAllUnits,
  DEFAULT_UNIT_ID,
  detectRecordUnit,
  filterProductMatrixByTargetUnit,
  filterRecordsByUnit,
  getLocalImportStorageKey,
  getLocalProductStorageKey,
  getUnitLabel,
  normalizeUnitId,
  parseImportDocId,
  parseRequestedUnitId,
  partitionRowsByTargetUnit,
  resolveEffectiveUnit,
  resolveImportDocId,
  resolveProductDocId,
} from '../src/utils/units.ts';
import {
  createDefaultRelatorioFilters,
  createEmptyRelatorioPayload,
} from '../src/utils/relatorioSync.ts';
import { resolveUnitMicroWorkCompanyId } from '../src/server/relatorio.ts';
import {
  getSnapshotStorageKey,
  ingestMwSnapshot,
  queryMicroWorkViaAgent,
  resetMwAgentMemoryForTests,
} from '../src/server/mwAgent.ts';

test('legacy records and users without unit/unidade default to vitoria-conquista', () => {
  assert.equal(DEFAULT_UNIT_ID, 'vitoria-conquista');
  assert.equal(normalizeUnitId(undefined), 'vitoria-conquista');
  assert.equal(normalizeUnitId(null), 'vitoria-conquista');
  assert.equal(normalizeUnitId(''), 'vitoria-conquista');
  assert.equal(normalizeUnitId('   '), 'vitoria-conquista');
  assert.equal(normalizeUnitId('Vitória da Conquista'), 'vitoria-conquista');
  assert.equal(normalizeUnitId('vca'), 'vitoria-conquista');
  assert.equal(normalizeUnitId('guanambi'), 'guanambi');
  assert.equal(normalizeUnitId('GBI'), 'guanambi');
  assert.equal(normalizeUnitId('Guanambi'), 'guanambi');

  assert.equal(parseRequestedUnitId(undefined), null);
  assert.equal(parseRequestedUnitId(''), null);
  assert.equal(parseRequestedUnitId('salvador'), null);
  assert.equal(parseRequestedUnitId('guanambi'), 'guanambi');
  assert.equal(parseRequestedUnitId('vitoria-conquista'), 'vitoria-conquista');

  assert.equal(getUnitLabel('vitoria-conquista'), 'Vitória da Conquista');
  assert.equal(getUnitLabel('guanambi'), 'Guanambi');
  assert.equal(getUnitLabel(undefined), 'Vitória da Conquista');
});

test('doc IDs and local storage keys preserve Vitória legacy IDs and isolate Guanambi', () => {
  const tabs = ['box', 'relatorio', 'seguradoras', 'osAberto'] as const;
  for (const tab of tabs) {
    assert.equal(resolveImportDocId(tab, 'vitoria-conquista'), tab);
    assert.equal(resolveImportDocId(tab, undefined), tab);
    assert.equal(resolveImportDocId(tab, 'guanambi'), `guanambi__${tab}`);
    assert.equal(getLocalImportStorageKey(tab, 'vitoria-conquista'), tab);
    assert.equal(getLocalImportStorageKey(tab, 'guanambi'), `guanambi__${tab}`);
    assert.deepEqual(parseImportDocId(tab), { unit: 'vitoria-conquista', baseKey: tab });
    assert.deepEqual(parseImportDocId(`guanambi__${tab}`), { unit: 'guanambi', baseKey: tab });
  }

  const categories = ['staff', 'pneus', 'pro_honda', 'acessorios_honda_store'] as const;
  for (const cat of categories) {
    assert.equal(resolveProductDocId(cat, 'vitoria-conquista'), cat);
    assert.equal(resolveProductDocId(cat, 'guanambi'), `guanambi__${cat}`);
    assert.equal(getLocalProductStorageKey(cat, 'vitoria-conquista'), cat);
    assert.equal(getLocalProductStorageKey(cat, 'guanambi'), `guanambi__${cat}`);
    assert.equal(resolveProductDocId(`guanambi__${cat}`, 'vitoria-conquista'), cat);
    assert.equal(resolveProductDocId(`guanambi__${cat}`, 'guanambi'), `guanambi__${cat}`);
  }
});

test('record filtering keeps legacy data in Vitória and leaves Guanambi completely empty', () => {
  const sample = [
    { id: 'legacy-1', valor: 100 },
    { id: 'vca-1', unidade: 'vitoria-conquista', valor: 200 },
    { id: 'gbi-1', unit: 'guanambi', valor: 300 },
  ];

  assert.deepEqual(
    filterRecordsByUnit(sample, 'vitoria-conquista').map((r) => r.id),
    ['legacy-1', 'vca-1']
  );
  assert.deepEqual(
    filterRecordsByUnit(sample, 'guanambi').map((r) => r.id),
    ['gbi-1']
  );

  // Only legacy Vitória records -> Guanambi starts empty
  const legacyOnly: Array<{ id: string; unit?: string; unidade?: string }> = [
    { id: 'legacy-a' },
    { id: 'legacy-b' },
  ];
  assert.equal(filterRecordsByUnit(legacyOnly, 'vitoria-conquista').length, 2);
  assert.equal(filterRecordsByUnit(legacyOnly, 'guanambi').length, 0);
});

test('empty relatorio payload does not leak Vitória catalogs into Guanambi', () => {
  const filters = createDefaultRelatorioFilters();
  const emptyVca = createEmptyRelatorioPayload(filters, 'vitoria-conquista');
  const emptyGbi = createEmptyRelatorioPayload(filters, 'guanambi');

  assert.ok(emptyVca.filterOptions.consultores.length > 0);
  assert.ok(emptyVca.filterOptions.tecnicos.length > 0);
  assert.deepEqual(emptyGbi.filterOptions.consultores, []);
  assert.deepEqual(emptyGbi.filterOptions.tecnicos, []);
  assert.deepEqual(emptyGbi.filterOptions.tiposOs, []);
  assert.equal(emptyGbi.summary.vendasGerais, 0);
  assert.equal(emptyGbi.summary.passagens, 0);
});

test('admin/superadmin/gestor access both units while consultant/mecanico stay locked even if tampered', () => {
  for (const role of ['superadmin', 'admin', 'gestor']) {
    assert.equal(canAccessAllUnits(role), true);
    assert.equal(
      resolveEffectiveUnit({ role, userUnit: 'vitoria-conquista', requestedUnit: 'guanambi' }),
      'guanambi'
    );
    assert.equal(
      resolveEffectiveUnit({ role, userUnit: 'guanambi', requestedUnit: 'vitoria-conquista' }),
      'vitoria-conquista'
    );
    assert.equal(
      resolveEffectiveUnit({ role, userUnit: 'guanambi', requestedUnit: undefined }),
      'vitoria-conquista'
    );
  }

  for (const role of ['consultant', 'mecanico', 'viewer']) {
    assert.equal(canAccessAllUnits(role), false);
    // Legacy user without unidade stays locked to Vitória even when ?unidade=guanambi
    assert.equal(
      resolveEffectiveUnit({ role, userUnit: undefined, requestedUnit: 'guanambi' }),
      'vitoria-conquista'
    );
    // Guanambi user stays locked to Guanambi even when ?unidade=vitoria-conquista
    assert.equal(
      resolveEffectiveUnit({ role, userUnit: 'guanambi', requestedUnit: 'vitoria-conquista' }),
      'guanambi'
    );
  }
});

test('resolveUnitMicroWorkCompanyId uses the same shared API config for Vitória and Guanambi', () => {
  const vca = resolveUnitMicroWorkCompanyId({
    unit: 'vitoria-conquista',
    vitoriaCompanyId: '3',
    envCompanyId: '9',
    legacyConfigCompanyId: 12,
  });
  assert.equal(vca.ok, true);
  assert.equal(vca.unit, 'vitoria-conquista');
  assert.equal(vca.companyIdNum, 3);
  assert.equal(vca.companyIdStr, '3');

  const gbi = resolveUnitMicroWorkCompanyId({
    unit: 'guanambi',
    vitoriaCompanyId: '3',
    envCompanyId: '9',
    legacyConfigCompanyId: 12,
  });
  assert.equal(gbi.ok, true);
  assert.equal(gbi.unit, 'guanambi');
  assert.equal(gbi.companyIdNum, 3);
  assert.equal(gbi.companyIdStr, '3');

  const gbiEnvFallback = resolveUnitMicroWorkCompanyId({
    unit: 'guanambi',
    vitoriaCompanyId: '',
    envCompanyId: '7',
  });
  assert.equal(gbiEnvFallback.ok, true);
  assert.equal(gbiEnvFallback.companyIdNum, 7);
});

test('detectRecordUnit and partitionRowsByTargetUnit separate explicit unit/company fields safely', () => {
  assert.equal(detectRecordUnit({ empresa: 'Honda Rodaleve - Guanambi' }), 'guanambi');
  assert.equal(detectRecordUnit({ Filial: 'GBI' }), 'guanambi');
  assert.equal(detectRecordUnit({ cells: { cidade: 'Vitória da Conquista' } }), 'vitoria-conquista');
  assert.equal(detectRecordUnit({ Loja: 'VCA Centro' }), 'vitoria-conquista');
  // Numeric quantity in "unidade" column must NEVER trigger a unit match
  assert.equal(detectRecordUnit({ unidade: 3, produto: 'Oleo Pro Honda' }), null);
  assert.equal(detectRecordUnit({ unidade: 'UN', produto: 'Pneu' }), null);
  assert.equal(detectRecordUnit({ numeroOS: '1001', valor: 500 }), null);
  // Ambiguous row mentioning both units returns null (inherits active destination unit)
  assert.equal(detectRecordUnit({ empresa: 'Guanambi / VCA' }), null);

  const mixedRows = [
    { id: '1', empresa: 'Rodaleve Vitória da Conquista' },
    { id: '2', empresa: 'Rodaleve Guanambi' },
    { id: '3', numeroOS: '9001' }, // no explicit unit -> goes to active unit
  ];

  const forGbi = partitionRowsByTargetUnit(mixedRows, 'guanambi');
  assert.deepEqual(forGbi.accepted.map((r) => r.id), ['2', '3']);
  assert.equal(forGbi.skippedOtherUnit, 1);
  assert.equal(forGbi.skippedOtherUnitLabel, 'Vitória da Conquista');

  const forVca = partitionRowsByTargetUnit(mixedRows, 'vitoria-conquista');
  assert.deepEqual(forVca.accepted.map((r) => r.id), ['1', '3']);
  assert.equal(forVca.skippedOtherUnit, 1);
  assert.equal(forVca.skippedOtherUnitLabel, 'Guanambi');

  // Product matrix filter excludes rows tagged for the other unit and keeps headers + blank/numeric unit rows
  const matrix = [
    ['Data', 'Vendedor', 'Unidade', 'Produto', 'Qtd', 'Total'],
    ['2026-12-01', 'Ana', 'Guanambi', 'Pneu A', 2, 400],
    ['2026-12-02', 'Beto', 'Vitória da Conquista', 'Pneu B', 1, 200],
    ['2026-12-03', 'Caio', '', 'Pneu C', 1, 250],
  ];
  const gbiMatrix = filterProductMatrixByTargetUnit(matrix, 'guanambi');
  assert.equal(gbiMatrix.skippedOtherUnit, 1);
  assert.equal(gbiMatrix.skippedOtherUnitLabel, 'Vitória da Conquista');
  assert.equal(gbiMatrix.matrix.length, 3);
  assert.equal(gbiMatrix.matrix[1][1], 'Ana');
  assert.equal(gbiMatrix.matrix[2][1], 'Caio');

  // Numeric "Unidade" (quantity) column leaves all rows untouched
  const qtyMatrix = [
    ['Data', 'Vendedor', 'Unidade', 'Produto', 'Total'],
    ['2026-12-01', 'Ana', 5, 'Oleo', 150],
  ];
  const untouched = filterProductMatrixByTargetUnit(qtyMatrix, 'guanambi');
  assert.equal(untouched.skippedOtherUnit, 0);
  assert.equal(untouched.matrix.length, 2);
});

test('/api/mw/relatorio snapshots are isolated per unit and reject all-other-unit payloads', async () => {
  resetMwAgentMemoryForTests();

  assert.equal(getSnapshotStorageKey('relatorio', 'vitoria-conquista'), 'relatorio');
  assert.equal(getSnapshotStorageKey('relatorio', undefined), 'relatorio');
  assert.equal(getSnapshotStorageKey('relatorio', 'guanambi'), 'relatorio__guanambi');
  assert.equal(getSnapshotStorageKey('box', 'guanambi'), 'box');

  const ingestVca = await ingestMwSnapshot({
    context: 'relatorio',
    unit: 'vitoria-conquista',
    rawPayload: [
      { NumeroOS: '100', Empresa: 'Vitória da Conquista', ValorTotal: 1000 },
      { NumeroOS: '101', Empresa: 'Guanambi', ValorTotal: 500 },
    ],
  });
  assert.equal(ingestVca.ok, true);
  assert.equal(ingestVca.rowCount, 1);
  assert.equal(ingestVca.skippedOtherUnit, 1);
  assert.equal(ingestVca.unit, 'vitoria-conquista');

  // Guanambi starts completely empty (does NOT inherit Vitória snapshot)
  const emptyGbi = await queryMicroWorkViaAgent({
    context: 'relatorio',
    unit: 'guanambi',
    snapshotOnly: true,
  });
  assert.equal(emptyGbi.ok, false);
  assert.equal(emptyGbi.status, 404);
  assert.equal(emptyGbi.unit, 'guanambi');

  // Submitting only Vitória-tagged rows to Guanambi is rejected with 422
  const rejectedGbi = await ingestMwSnapshot({
    context: 'relatorio',
    unit: 'guanambi',
    rawPayload: [{ NumeroOS: '200', Empresa: 'VCA' }],
  });
  assert.equal(rejectedGbi.ok, false);
  assert.equal(rejectedGbi.status, 422);
  assert.equal(rejectedGbi.skippedOtherUnit, 1);

  // Valid Guanambi ingest saves only to Guanambi and never overwrites Vitória
  const ingestGbi = await ingestMwSnapshot({
    context: 'relatorio',
    unit: 'guanambi',
    rawPayload: [{ NumeroOS: '300', Empresa: 'Guanambi', ValorTotal: 750 }],
  });
  assert.equal(ingestGbi.ok, true);
  assert.equal(ingestGbi.rowCount, 1);
  assert.equal(ingestGbi.unit, 'guanambi');

  const readVca = await queryMicroWorkViaAgent({
    context: 'relatorio',
    unit: 'vitoria-conquista',
    snapshotOnly: true,
  });
  const readGbi = await queryMicroWorkViaAgent({
    context: 'relatorio',
    unit: 'guanambi',
    snapshotOnly: true,
  });
  assert.equal(readVca.ok, true);
  assert.equal(readGbi.ok, true);
  assert.equal(readVca.rows[0]?.NumeroOS, '100');
  assert.equal(readGbi.rows[0]?.NumeroOS, '300');
});

test('firestore.rules enforces unit-level RBAC, unidade field validation and guanambi__ isolation', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rules, /function isValidUnitId\(unitId\)/);
  assert.match(rules, /function staffUnit\(\)/);
  assert.match(rules, /function canReadUnit\(unitId\)/);
  assert.match(rules, /function canWriteUnit\(unitId\)/);
  assert.match(rules, /function importDocUnit\(docId\)/);
  assert.match(rules, /function isValidImportDocId\(docId\)/);
  assert.match(rules, /function isValidProductDocId\(docId\)/);
  assert.match(rules, /'guanambi__box'/);
  assert.match(rules, /'guanambi__relatorio'/);
  assert.match(rules, /'guanambi__seguradoras'/);
  assert.match(rules, /'guanambi__osAberto'/);
  assert.match(rules, /'guanambi__staff'/);
  assert.match(rules, /'guanambi__pneus'/);
  assert.match(rules, /'guanambi__pro_honda'/);
  assert.match(rules, /'guanambi__acessorios_honda_store'/);
  assert.match(rules, /'unidade'/);
  assert.match(rules, /match \/internal_imports\/\{docId\}/);
  assert.match(rules, /match \/relatorio_product_imports\/\{docId\}/);
  assert.match(rules, /allow list: if isGestorOrAdmin\(\);/);
  assert.match(rules, /canReadUnit\(importDocUnit\(docId\)\)/);
  assert.match(rules, /canWriteUnit\(importDocUnit\(docId\)\)/);
});

test('server.ts enforces UNIT_FORBIDDEN and passes unit to /api/mw/relatorio snapshots', () => {
  const serverPath = path.resolve(process.cwd(), 'server.ts');
  const serverSrc = fs.readFileSync(serverPath, 'utf8');

  assert.match(serverSrc, /UNIT_FORBIDDEN/);
  assert.match(serverSrc, /unit:\s*context === 'relatorio' \? effectiveMwUnit : undefined/);
  assert.doesNotMatch(serverSrc, /source:\s*'snapshot-empty'/);
  assert.match(serverSrc, /unit:\s*effectiveUnit/);
});
