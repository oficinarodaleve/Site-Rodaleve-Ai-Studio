import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  DEFAULT_BASELINE_COVERED_THROUGH,
  MAX_IMPORT_HISTORY_ENTRIES,
  computeImportCoverageSummary,
  detectCoverageRangeFromRows,
  formatCoverageRangeBR,
  groupMissingBusinessDaysIntoRanges,
  isBusinessDay5x2,
  mergeCoverageRanges,
  sanitizeImportHistoryList,
} from '../src/utils/importCoverage.ts';
import type { ImportedSpreadsheetRow } from '../src/utils/localSpreadsheetImport.ts';

function makeRow(id: string, cells: Record<string, string | number>): ImportedSpreadsheetRow {
  return {
    id,
    dedupKey: id,
    stableKey: id,
    cells,
  };
}

test('1) Base histórica padrão considerada coberta até 21/12/2026 nas três abas', () => {
  assert.equal(DEFAULT_BASELINE_COVERED_THROUGH, '2026-12-21');
  for (const tabKey of ['box', 'relatorio', 'seguradoras'] as const) {
    const summary = computeImportCoverageSummary({
      tabKey,
      todayIso: '2026-12-23',
    });
    assert.equal(summary.baselineCoveredThrough, '2026-12-21');
    assert.equal(summary.lastCoveredDate, '2026-12-21');
    assert.equal(summary.isUpToDate, false);
    assert.deepEqual(summary.missingBusinessDays, ['2026-12-22', '2026-12-23']);
    assert.deepEqual(summary.missingRanges, [{ start: '2026-12-22', end: '2026-12-23' }]);
    assert.equal(formatCoverageRangeBR(summary.missingRanges[0]), '22/12/2026 a 23/12/2026');
  }
});

test('2) Escala 5x2 exclui sábados e domingos sem inventar feriados', () => {
  assert.equal(isBusinessDay5x2('2026-12-18'), true); // sexta
  assert.equal(isBusinessDay5x2('2026-12-19'), false); // sábado
  assert.equal(isBusinessDay5x2('2026-12-20'), false); // domingo
  assert.equal(isBusinessDay5x2('2026-12-21'), true); // segunda
  assert.equal(isBusinessDay5x2('2026-12-25'), true); // sem feriados inventados

  const summaryMon = computeImportCoverageSummary({
    tabKey: 'box',
    baselineCoveredThrough: '2026-12-18',
    todayIso: '2026-12-21',
  });
  assert.deepEqual(summaryMon.missingBusinessDays, ['2026-12-21']);
  assert.deepEqual(summaryMon.missingRanges, [{ start: '2026-12-21', end: '2026-12-21' }]);
  assert.equal(formatCoverageRangeBR(summaryMon.missingRanges[0]), '21/12/2026');
});

test('3) Agrupa dias úteis contínuos mesmo cruzando fim de semana e separa lacunas reais', () => {
  const acrossWeekend = groupMissingBusinessDaysIntoRanges([
    '2026-12-18', // sexta
    '2026-12-21', // segunda
    '2026-12-22', // terça
  ]);
  assert.deepEqual(acrossWeekend, [{ start: '2026-12-18', end: '2026-12-22' }]);

  const withGap = computeImportCoverageSummary({
    tabKey: 'seguradoras',
    baselineCoveredThrough: '2026-12-18',
    coveredRanges: [{ start: '2026-12-22', end: '2026-12-22' }],
    todayIso: '2026-12-24',
  });
  assert.deepEqual(withGap.missingRanges, [
    { start: '2026-12-21', end: '2026-12-21' },
    { start: '2026-12-23', end: '2026-12-24' },
  ]);
});

test('4) Importar período faltante remove o aviso; dia sem movimento confirmado não vira pendência', () => {
  const updated = computeImportCoverageSummary({
    tabKey: 'box',
    coveredRanges: [{ start: '2026-12-22', end: '2026-12-23' }],
    todayIso: '2026-12-23',
  });
  assert.equal(updated.isUpToDate, true);
  assert.equal(updated.missingBusinessDays.length, 0);
  assert.equal(updated.lastCoveredDate, '2026-12-23');

  // Base explicitamente limpa não ressuscita 21/12/2026
  const cleared = computeImportCoverageSummary({
    tabKey: 'box',
    baselineCoveredThrough: '',
    coveredRanges: [],
    todayIso: '2026-12-23',
  });
  assert.equal(cleared.hasAnyCoverage, false);
  assert.equal(cleared.lastCoveredDate, null);
  assert.equal(cleared.missingBusinessDays.length, 0);
});

test('5) Semântica de detecção por aba: Box/Seguradoras por emissão; Relatórios por conclusão', () => {
  const boxRows = [
    makeRow('b1', { emissao: '2026-12-22', dataEntrega: '2026-12-28' }),
    makeRow('b2', { emissao: '2026-12-23', dataEntrega: '2026-12-29' }),
  ];
  const boxDetected = detectCoverageRangeFromRows(boxRows, 'box', '2026-12-23');
  assert.equal(boxDetected.dateBasis, 'emissao');
  assert.equal(boxDetected.usedFallbackColumn, false);
  assert.equal(boxDetected.start, '2026-12-22');
  assert.equal(boxDetected.end, '2026-12-23');

  const segDetected = detectCoverageRangeFromRows(boxRows, 'seguradoras', '2026-12-23');
  assert.equal(segDetected.dateBasis, 'emissao');
  assert.equal(segDetected.start, '2026-12-22');
  assert.equal(segDetected.end, '2026-12-23');

  const relRows = [
    makeRow('r1', { emissao: '2026-12-10', dataEntrega: '2026-12-22' }),
    makeRow('r2', { emissao: '2026-12-15', dataEntrega: '2026-12-23' }),
  ];
  const relDetected = detectCoverageRangeFromRows(relRows, 'relatorio', '2026-12-23');
  assert.equal(relDetected.dateBasis, 'conclusao');
  assert.equal(relDetected.usedFallbackColumn, false);
  assert.equal(relDetected.start, '2026-12-22');
  assert.equal(relDetected.end, '2026-12-23');

  const relFallback = detectCoverageRangeFromRows(
    [makeRow('rf1', { emissao: '2026-12-22', dataEntrega: '' })],
    'relatorio',
    '2026-12-23'
  );
  assert.equal(relFallback.dateBasis, 'conclusao');
  assert.equal(relFallback.usedFallbackColumn, true);
  assert.equal(relFallback.start, '2026-12-22');
  assert.equal(relFallback.end, '2026-12-22');
});

test('6) Mesclagem de intervalos, limite de histórico e validação nas regras Firestore', () => {
  const merged = mergeCoverageRanges([
    { start: '2026-12-22', end: '2026-12-22' },
    { start: '2026-12-23', end: '2026-12-24' },
    { start: '2026-12-24', end: '2026-12-25' },
  ]);
  assert.deepEqual(merged, [{ start: '2026-12-22', end: '2026-12-25' }]);

  const manyHistory = Array.from({ length: 45 }, (_, i) => ({
    id: `h-${i}`,
    tabKey: 'box' as const,
    periodStart: '2026-12-22',
    periodEnd: '2026-12-22',
    importedAt: `2026-12-23T10:${String(i % 60).padStart(2, '0')}:00.000Z`,
    fileName: `box-${i}.xlsx`,
    rowCount: 100 + i,
    distinctOsCount: 25 + i,
    importedByName: 'Gestor',
    dateBasis: 'emissao' as const,
  }));
  const cleanHistory = sanitizeImportHistoryList(manyHistory);
  assert.equal(cleanHistory.length, MAX_IMPORT_HISTORY_ENTRIES);
  assert.equal(cleanHistory[0].importedAt >= cleanHistory[1].importedAt, true);

  const rules = fs.readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /baselineCoveredThrough/);
  assert.match(rules, /coveredRanges/);
  assert.match(rules, /importHistory/);
  assert.match(rules, /match \/internal_imports\/\{tabKey\}[\s\S]*allow create, update: if isGestorOrAdmin\(\)/);
});
