import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeChunkDateBounds,
  doesChunkOverlapDateRange,
  filterRowsByHistoryWindow,
  findCoveringApprovedHistoryRequest,
  getOldestAllowedApprovedStart,
  getRollingSixMonthWindowSaoPaulo,
  getRowDateForTab,
  isDateBeforeHistoryWindow,
  isHistoryRequestCurrentlyApproved,
  isRangeBeforeHistoryWindow,
  type HistoryAccessRequestDoc,
} from '../src/utils/historyWindow.ts';
import type { ImportedSpreadsheetRow } from '../src/utils/localSpreadsheetImport.ts';

function makeRow(id: string, cells: Record<string, string>): ImportedSpreadsheetRow {
  return {
    id,
    stableKey: id,
    dedupKey: id,
    cells,
  };
}

test('getRollingSixMonthWindowSaoPaulo calcula janela de 6 meses corridos com clamp de fim de mês', () => {
  const dec = getRollingSixMonthWindowSaoPaulo(new Date('2026-12-23T15:00:00Z'));
  assert.deepEqual(dec, { minDate: '2026-06-23', maxDate: '2026-12-23' });

  const aug31 = getRollingSixMonthWindowSaoPaulo(new Date('2026-08-31T15:00:00Z'));
  assert.deepEqual(aug31, { minDate: '2026-02-28', maxDate: '2026-08-31' });
});

test('getRowDateForTab respeita emissão (Box/Seguradoras) e conclusão (Relatórios)', () => {
  const row = makeRow('1', {
    emissao: '10/06/2026',
    dataEntrega: '25/06/2026',
  });
  assert.equal(getRowDateForTab(row, 'box'), '2026-06-10');
  assert.equal(getRowDateForTab(row, 'seguradoras'), '2026-06-10');
  assert.equal(getRowDateForTab(row, 'relatorio'), '2026-06-25');

  const fallbackRow = makeRow('2', {
    emissao: '12/06/2026',
    dataEntrega: '',
  });
  assert.equal(getRowDateForTab(fallbackRow, 'relatorio'), '2026-06-12');
});

test('computeChunkDateBounds e doesChunkOverlapDateRange evitam baixar chunks antigos', () => {
  const oldChunkRows = [
    makeRow('a', { emissao: '01/01/2024' }),
    makeRow('b', { emissao: '15/03/2024' }),
  ];
  const recentChunkRows = [
    makeRow('c', { emissao: '20/06/2026' }),
    makeRow('d', { emissao: '23/12/2026' }),
  ];

  const oldBounds = computeChunkDateBounds(oldChunkRows, 'box');
  const recentBounds = computeChunkDateBounds(recentChunkRows, 'box');

  assert.deepEqual(oldBounds, { min: '2024-01-01', max: '2024-03-15' });
  assert.deepEqual(recentBounds, { min: '2026-06-20', max: '2026-12-23' });

  assert.equal(doesChunkOverlapDateRange(oldBounds, '2026-06-23'), false);
  assert.equal(doesChunkOverlapDateRange(recentBounds, '2026-06-23'), true);
  assert.equal(doesChunkOverlapDateRange(oldBounds, '2024-02-01', '2024-02-28'), true);
  assert.equal(doesChunkOverlapDateRange({ min: '', max: '' }, '2026-06-23'), true);
});

test('filterRowsByHistoryWindow bloqueia histórico antigo antes da aprovação e libera somente o intervalo aprovado', () => {
  const rows = [
    makeRow('old-2023', { emissao: '10/05/2023' }),
    makeRow('old-2025', { emissao: '15/01/2025' }),
    makeRow('edge-in', { emissao: '23/06/2026' }),
    makeRow('today', { emissao: '23/12/2026' }),
  ];

  const blocked = filterRowsByHistoryWindow(rows, 'box', {
    minDate: '2026-06-23',
  });
  assert.equal(blocked.hiddenOlderCount, 2);
  assert.deepEqual(
    blocked.visibleRows.map((r) => r.id),
    ['edge-in', 'today']
  );

  const partialApproved = filterRowsByHistoryWindow(rows, 'box', {
    minDate: '2026-06-23',
    approvedStart: '2025-01-01',
    approvedEnd: '2025-01-31',
  });
  assert.equal(partialApproved.hiddenOlderCount, 1);
  assert.deepEqual(
    partialApproved.visibleRows.map((r) => r.id),
    ['old-2025', 'edge-in', 'today']
  );
});

test('isDateBeforeHistoryWindow e isRangeBeforeHistoryWindow detectam consultas antigas', () => {
  assert.equal(isDateBeforeHistoryWindow('2026-06-22', '2026-06-23'), true);
  assert.equal(isDateBeforeHistoryWindow('2026-06-23', '2026-06-23'), false);
  assert.equal(isRangeBeforeHistoryWindow('2025-12-01', '2026-12-23', '2026-06-23'), true);
  assert.equal(isRangeBeforeHistoryWindow('2026-07-01', '2026-12-23', '2026-06-23'), false);
});

test('findCoveringApprovedHistoryRequest valida expiração e dono da solicitação para consultores', () => {
  const nowIso = '2026-12-23T12:00:00.000Z';
  const requests: HistoryAccessRequestDoc[] = [
    {
      requestId: 'expired-1',
      tabKey: 'box',
      periodStart: '2024-01-01',
      periodEnd: '2024-12-31',
      requesterUid: 'u1',
      requesterName: 'Consultora A',
      requesterEmail: 'a@rodaleve.test',
      requesterRole: 'consultant',
      status: 'approved',
      expiresAt: '2026-12-22T12:00:00.000Z',
    },
    {
      requestId: 'active-other',
      tabKey: 'box',
      periodStart: '2025-01-01',
      periodEnd: '2025-03-31',
      requesterUid: 'u2',
      requesterName: 'Consultora B',
      requesterEmail: 'b@rodaleve.test',
      requesterRole: 'consultant',
      status: 'approved',
      expiresAt: '2026-12-24T12:00:00.000Z',
    },
  ];

  assert.equal(isHistoryRequestCurrentlyApproved(requests[0], nowIso), false);
  assert.equal(isHistoryRequestCurrentlyApproved(requests[1], nowIso), true);

  // Consultora A não pode aproveitar aprovação da Consultora B nem aprovação expirada
  assert.equal(
    findCoveringApprovedHistoryRequest(requests, 'box', '2025-02-01', '2025-02-10', 'u1', false, nowIso),
    null
  );
  // Consultora B acessa o próprio intervalo aprovado
  assert.equal(
    findCoveringApprovedHistoryRequest(requests, 'box', '2025-02-01', '2025-02-10', 'u2', false, nowIso)?.requestId,
    'active-other'
  );
  // Gestor/Admin pode visualizar intervalo aprovado ativo
  assert.equal(
    findCoveringApprovedHistoryRequest(requests, 'box', '2025-02-01', '2025-02-10', 'mgr', true, nowIso)?.requestId,
    'active-other'
  );
  assert.equal(
    getOldestAllowedApprovedStart(requests, 'box', '2026-06-23', 'u1', false, nowIso),
    '2026-06-23'
  );
  assert.equal(
    getOldestAllowedApprovedStart(requests, 'box', '2026-06-23', 'u2', false, nowIso),
    '2025-01-01'
  );
});

test('firestore.rules protege /history_access_requests e aceita chunkDateBounds', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rules, /chunkDateBounds/);
  assert.match(rules, /match \/history_access_requests\/\{requestId\}/);
  assert.match(rules, /incoming\(\)\.status == 'pending'/);
  assert.match(rules, /allow update: if isValidId\(requestId\)\s*&& isGestorOrAdmin\(\)/);
  assert.match(rules, /resource\.data\.requesterUid == request\.auth\.uid/);
});
