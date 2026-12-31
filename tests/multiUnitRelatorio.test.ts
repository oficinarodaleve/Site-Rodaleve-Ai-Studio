import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  areAllUnitsSelected,
  canAccessAllUnits,
  canAccessMultipleUnits,
  DEFAULT_UNIT_ID,
  derivePrimaryUnit,
  deriveStaffUnits,
  detectRecordUnit,
  filterProductMatrixByTargetUnit,
  filterRecordsByUnit,
  formatStaffUnitsBadgeLabel,
  getLocalImportStorageKey,
  getLocalProductStorageKey,
  getUnitLabel,
  isUnitAllowedForUser,
  normalizeUnitId,
  parseImportDocId,
  parseRequestedUnitId,
  partitionRowsByTargetUnit,
  resolveAllowedUnitsForUser,
  resolveEffectiveUnit,
  resolveImportDocId,
  resolveProductDocId,
  toggleAllStaffUnits,
  toggleSingleStaffUnit,
  UNIT_IDS,
  validateStaffUnitsForRole,
} from '../src/utils/units.ts';
import { upsertStaffInvite } from '../src/lib/staffProfiles.ts';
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

test('admin/superadmin/gestor access both units while consultant/mecanico follow checked unidades and legacy defaults', () => {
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
    // Gestor/Admin with only 1 unit or 0 units checked STILL access BOTH units freely
    assert.deepEqual(
      resolveAllowedUnitsForUser({ role, userUnits: ['guanambi'], userUnit: 'guanambi' }),
      ['vitoria-conquista', 'guanambi']
    );
    assert.deepEqual(
      resolveAllowedUnitsForUser({ role, userUnits: [], userUnit: 'vitoria-conquista' }),
      ['vitoria-conquista', 'guanambi']
    );
    assert.equal(
      canAccessMultipleUnits({ role, userUnits: ['vitoria-conquista'] }),
      true
    );
    assert.equal(
      isUnitAllowedForUser({ role, userUnits: ['vitoria-conquista'], targetUnit: 'guanambi' }),
      true
    );
    assert.equal(
      resolveEffectiveUnit({ role, userUnits: ['vitoria-conquista'], requestedUnit: 'guanambi' }),
      'guanambi'
    );
    assert.equal(
      resolveEffectiveUnit({ role, userUnits: ['guanambi'], requestedUnit: 'vitoria-conquista' }),
      'vitoria-conquista'
    );
  }

  for (const role of ['consultant', 'mecanico', 'viewer']) {
    assert.equal(canAccessAllUnits(role), false);
    // Legacy user without unidades/unidade stays locked to Vitória even when ?unidade=guanambi
    assert.deepEqual(resolveAllowedUnitsForUser({ role, userUnit: undefined }), ['vitoria-conquista']);
    assert.equal(canAccessMultipleUnits({ role, userUnit: undefined }), false);
    assert.equal(isUnitAllowedForUser({ role, userUnit: undefined, targetUnit: 'guanambi' }), false);
    assert.equal(
      resolveEffectiveUnit({ role, userUnit: undefined, requestedUnit: 'guanambi' }),
      'vitoria-conquista'
    );
    // Only Guanambi checked -> blocked from Vitória even when tampered
    assert.deepEqual(
      resolveAllowedUnitsForUser({ role, userUnits: ['guanambi'], userUnit: 'vitoria-conquista' }),
      ['guanambi']
    );
    assert.equal(canAccessMultipleUnits({ role, userUnits: ['guanambi'] }), false);
    assert.equal(
      isUnitAllowedForUser({ role, userUnits: ['guanambi'], targetUnit: 'vitoria-conquista' }),
      false
    );
    assert.equal(
      isUnitAllowedForUser({ role, userUnits: ['guanambi'], targetUnit: 'guanambi' }),
      true
    );
    assert.equal(
      resolveEffectiveUnit({ role, userUnits: ['guanambi'], requestedUnit: 'vitoria-conquista' }),
      'guanambi'
    );
    // Both units checked -> free to switch between Vitória da Conquista and Guanambi
    assert.deepEqual(
      resolveAllowedUnitsForUser({
        role,
        userUnits: ['guanambi', 'vitoria-conquista'],
        userUnit: 'vitoria-conquista',
      }),
      ['vitoria-conquista', 'guanambi']
    );
    assert.equal(
      canAccessMultipleUnits({ role, userUnits: ['vitoria-conquista', 'guanambi'] }),
      true
    );
    assert.equal(
      isUnitAllowedForUser({
        role,
        userUnits: ['vitoria-conquista', 'guanambi'],
        targetUnit: 'guanambi',
      }),
      true
    );
    assert.equal(
      resolveEffectiveUnit({
        role,
        userUnits: ['vitoria-conquista', 'guanambi'],
        requestedUnit: 'guanambi',
      }),
      'guanambi'
    );
    assert.equal(
      resolveEffectiveUnit({
        role,
        userUnits: ['vitoria-conquista', 'guanambi'],
        requestedUnit: 'vitoria-conquista',
      }),
      'vitoria-conquista'
    );
  }
});

test('legacy derivation, zero-unit blocking for consultant/mecanico, and Equipe Autorizada badges', async () => {
  // Legacy derivation: missing unidades falls back to unidade/unit, default vitoria-conquista
  assert.deepEqual(deriveStaffUnits({}), ['vitoria-conquista']);
  assert.deepEqual(deriveStaffUnits({ unidade: 'guanambi' }), ['guanambi']);
  assert.deepEqual(deriveStaffUnits({ unit: 'GBI' }), ['guanambi']);
  assert.deepEqual(
    deriveStaffUnits({ unidades: ['guanambi', 'vitoria-conquista'], unidade: 'guanambi' }),
    ['vitoria-conquista', 'guanambi']
  );
  assert.deepEqual(deriveStaffUnits({ unidades: [], preserveEmpty: true }), []);
  assert.equal(derivePrimaryUnit(['guanambi']), 'guanambi');
  assert.equal(derivePrimaryUnit([], 'vitoria-conquista'), 'vitoria-conquista');

  // Validation: 0 units blocked for consultant & mecanico, allowed for gestor & admin
  assert.equal(validateStaffUnitsForRole({ role: 'consultant', unidades: [] }).ok, false);
  assert.equal(validateStaffUnitsForRole({ role: 'mecanico', unidades: [] }).ok, false);
  assert.equal(validateStaffUnitsForRole({ role: 'consultant', unidades: ['guanambi'] }).ok, true);
  assert.equal(
    validateStaffUnitsForRole({ role: 'mecanico', unidades: ['vitoria-conquista', 'guanambi'] }).ok,
    true
  );
  assert.equal(validateStaffUnitsForRole({ role: 'gestor', unidades: [] }).ok, true);
  assert.equal(validateStaffUnitsForRole({ role: 'admin', unidades: [] }).ok, true);

  // Also ensure upsertStaffInvite rejects saving 0 units for consultant and mecanico
  await assert.rejects(
    upsertStaffInvite({
      email: 'consultor-teste@rodaleve.com.br',
      name: 'Consultor Teste',
      role: 'consultant',
      unidades: [],
      callerRole: 'admin',
    }),
    /Selecione pelo menos uma unidade/i
  );
  await assert.rejects(
    upsertStaffInvite({
      email: 'mecanico-teste@rodaleve.com.br',
      name: 'Mecânico Teste',
      role: 'mecanico',
      unidades: [],
      callerRole: 'admin',
    }),
    /Selecione pelo menos uma unidade/i
  );

  // Master checkbox ('Ver todas as unidades') behavior synced purely via unidades[]
  let selectedUnits = ['vitoria-conquista'] as ReturnType<typeof toggleAllStaffUnits>;
  assert.equal(areAllUnitsSelected(selectedUnits), false);

  // 1) Checking master marks ALL individual units
  selectedUnits = toggleAllStaffUnits(selectedUnits);
  assert.deepEqual(selectedUnits, [...UNIT_IDS]);
  assert.equal(areAllUnitsSelected(selectedUnits), true);

  // 2) For consultant/mecanico with 'Ver todas' (= all checked), unit selector is free across all units
  assert.equal(canAccessMultipleUnits({ role: 'consultant', userUnits: selectedUnits }), true);
  assert.deepEqual(
    resolveAllowedUnitsForUser({ role: 'consultant', userUnits: selectedUnits }),
    [...UNIT_IDS]
  );
  assert.equal(
    resolveEffectiveUnit({ role: 'consultant', userUnits: selectedUnits, requestedUnit: 'guanambi' }),
    'guanambi'
  );
  assert.equal(
    resolveEffectiveUnit({
      role: 'mecanico',
      userUnits: selectedUnits,
      requestedUnit: 'vitoria-conquista',
    }),
    'vitoria-conquista'
  );

  // 3) Unchecking one individual clears master automatically
  selectedUnits = toggleSingleStaffUnit(selectedUnits, 'guanambi');
  assert.deepEqual(selectedUnits, ['vitoria-conquista']);
  assert.equal(areAllUnitsSelected(selectedUnits), false);

  // 4) Checking all individuals manually turns master ON automatically
  selectedUnits = toggleSingleStaffUnit(selectedUnits, 'guanambi');
  assert.deepEqual(selectedUnits, [...UNIT_IDS]);
  assert.equal(areAllUnitsSelected(selectedUnits), true);

  // 5) Unchecking master clears all and remains blocked from saving for consultant/mecanico
  selectedUnits = toggleAllStaffUnits(selectedUnits);
  assert.deepEqual(selectedUnits, []);
  assert.equal(areAllUnitsSelected(selectedUnits), false);
  assert.equal(validateStaffUnitsForRole({ role: 'consultant', unidades: selectedUnits }).ok, false);
  assert.equal(validateStaffUnitsForRole({ role: 'mecanico', unidades: selectedUnits }).ok, false);

  // Badge formatting
  assert.equal(
    formatStaffUnitsBadgeLabel({ role: 'consultant', unidade: 'vitoria-conquista' }),
    'Vitória da Conquista'
  );
  assert.equal(
    formatStaffUnitsBadgeLabel({ role: 'consultant', unidades: ['guanambi'] }),
    'Guanambi'
  );
  assert.equal(
    formatStaffUnitsBadgeLabel({
      role: 'mecanico',
      unidades: ['vitoria-conquista', 'guanambi'],
    }),
    'Todas as unidades'
  );
  assert.equal(
    formatStaffUnitsBadgeLabel({ role: 'gestor', unidades: ['guanambi'] }),
    'Todas (gestor/admin)'
  );
  assert.equal(
    formatStaffUnitsBadgeLabel({ role: 'admin', unidades: ['vitoria-conquista'] }),
    'Todas (gestor/admin)'
  );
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

  const prevVca = await queryMicroWorkViaAgent({
    context: 'relatorio',
    unit: 'vitoria-conquista',
    snapshotOnly: true,
  });
  const hadOs100 = prevVca.ok && prevVca.rows.some((r) => String(r.NumeroOS) === '100');
  const prevVcaCount = prevVca.ok ? prevVca.rows.length : 0;

  const ingestVca = await ingestMwSnapshot({
    context: 'relatorio',
    unit: 'vitoria-conquista',
    rawPayload: [
      { NumeroOS: '100', Empresa: 'Vitória da Conquista', ValorTotal: 1000 },
      { NumeroOS: '101', Empresa: 'Guanambi', ValorTotal: 500 },
    ],
  });
  assert.equal(ingestVca.ok, true);
  assert.equal(ingestVca.rowCount, hadOs100 ? prevVcaCount : prevVcaCount + 1);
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
  assert.ok(readVca.rows.some((r) => String(r.NumeroOS) === '100'));
  assert.ok(!readVca.rows.some((r) => String(r.NumeroOS) === '101'));
  assert.ok(!readVca.rows.some((r) => String(r.NumeroOS) === '300'));
  assert.equal(readGbi.rows[0]?.NumeroOS, '300');
});

test('firestore.rules enforces unit-level RBAC, unidades array validation and guanambi__ isolation', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rules, /function isValidUnitId\(unitId\)/);
  assert.match(rules, /function isValidUnitList\(listVal\)/);
  assert.match(rules, /function staffUnit\(\)/);
  assert.match(rules, /function staffHasUnit\(unitId\)/);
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
  assert.match(rules, /'unidades'/);
  assert.match(rules, /match \/internal_imports\/\{docId\}/);
  assert.match(rules, /match \/relatorio_product_imports\/\{docId\}/);
  assert.match(rules, /allow list: if isGestorOrAdmin\(\);/);
  assert.match(rules, /canReadUnit\(importDocUnit\(docId\)\)/);
  assert.match(rules, /canWriteUnit\(importDocUnit\(docId\)\)/);
});

test('server.ts, StaffAccessPanel.tsx, and RelatorioPage.tsx wire multi-unit checkboxes and unit enforcement', () => {
  const serverPath = path.resolve(process.cwd(), 'server.ts');
  const serverSrc = fs.readFileSync(serverPath, 'utf8');

  assert.match(serverSrc, /UNIT_FORBIDDEN/);
  assert.match(serverSrc, /isUnitAllowedForUser/);
  assert.match(serverSrc, /unit:\s*context === 'relatorio' \? effectiveMwUnit : undefined/);
  assert.doesNotMatch(serverSrc, /source:\s*'snapshot-empty'/);
  assert.match(serverSrc, /unit:\s*effectiveUnit/);

  const staffPanelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/StaffAccessPanel.tsx'),
    'utf8'
  );
  assert.ok(staffPanelSrc.includes('UNIDADES DOS RELATÓRIOS QUE PODE VER'));
  assert.ok(staffPanelSrc.includes('Ver todas as unidades'));
  assert.ok(staffPanelSrc.includes('areAllUnitsSelected'));
  assert.ok(staffPanelSrc.includes('toggleAllStaffUnits'));
  assert.ok(staffPanelSrc.includes('toggleSingleStaffUnit'));
  assert.ok(staffPanelSrc.includes('Gestor/Admin veem todas as unidades, independente da marcação'));
  assert.ok(staffPanelSrc.includes('type="checkbox"'));

  const relatorioSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/relatorio/RelatorioPage.tsx'),
    'utf8'
  );
  assert.match(relatorioSrc, /resolveAllowedUnitsForUser/);
  assert.match(relatorioSrc, /UNIT_OPTIONS\.filter\(\(opt\) => allowedUnits\.includes\(opt\.id\)\)/);
});
