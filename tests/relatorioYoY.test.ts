import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeYoYComparison,
  deriveYoYComparisonMonths,
} from '../src/utils/relatorioYoY.ts';
import {
  upsertRowsWithReport,
  type ImportedSpreadsheetRow,
} from '../src/utils/localSpreadsheetImport.ts';
import { mergeMwRelatorioRowsIdempotent } from '../src/server/mwAgent.ts';

function makeImportedRow(
  id: string,
  cells: {
    dataEmissao?: string;
    dataConclusao?: string;
    numeroOs: string;
    consultor: string;
    tecnico?: string;
    tipoOs?: string;
    valorMercadoria: string;
    valorServico: string;
    valorTotal: string;
  }
): ImportedSpreadsheetRow {
  const normalizedCells = {
    dataEmissao: cells.dataEmissao || '',
    dataConclusao: cells.dataConclusao || '',
    numeroOs: cells.numeroOs,
    consultor: cells.consultor,
    tecnico: cells.tecnico || 'TECNICO A',
    tipoOs: cells.tipoOs || 'REVISÃO',
    valorMercadoria: cells.valorMercadoria,
    valorServico: cells.valorServico,
    valorTotal: cells.valorTotal,
  };
  return {
    id,
    dedupKey: Object.values(normalizedCells).join('|'),
    cells: normalizedCells,
  };
}

test('YoY December 2026 x December 2025 computes revenue, distinct O.S. passages, ticket, parts vs labor, consultants, diff and %', () => {
  const rows = [
    // Dezembro/2025 — multi-line O.S. 1001 counts as 1 passage, sums both lines
    makeImportedRow('r1', {
      dataEmissao: '28/11/2025',
      dataConclusao: '02/12/2025',
      numeroOs: '1001',
      consultor: 'ANA CAROLINE',
      valorMercadoria: '300,00',
      valorServico: '100,00',
      valorTotal: '400,00',
    }),
    makeImportedRow('r2', {
      dataEmissao: '28/11/2025',
      dataConclusao: '02/12/2025',
      numeroOs: '1001',
      consultor: 'ANA CAROLINE',
      valorMercadoria: '200,00',
      valorServico: '50,00',
      valorTotal: '250,00',
    }),
    makeImportedRow('r3', {
      dataEmissao: '10/12/2025',
      dataConclusao: '15/12/2025',
      numeroOs: '1002',
      consultor: 'RAFAEL SERTAO',
      valorMercadoria: '200,00',
      valorServico: '150,00',
      valorTotal: '350,00',
    }),
    // Dezembro/2026
    makeImportedRow('r4', {
      dataEmissao: '29/11/2026',
      dataConclusao: '03/12/2026',
      numeroOs: '2001',
      consultor: 'ANA CAROLINE',
      valorMercadoria: '500,00',
      valorServico: '200,00',
      valorTotal: '700,00',
    }),
    makeImportedRow('r5', {
      dataEmissao: '05/12/2026',
      dataConclusao: '08/12/2026',
      numeroOs: '2002',
      consultor: 'ANA CAROLINE',
      valorMercadoria: '100,00',
      valorServico: '100,00',
      valorTotal: '200,00',
    }),
    makeImportedRow('r6', {
      dataEmissao: '12/12/2026',
      dataConclusao: '18/12/2026',
      numeroOs: '2003',
      consultor: 'RAFAEL SERTAO',
      valorMercadoria: '300,00',
      valorServico: '300,00',
      valorTotal: '600,00',
    }),
  ];

  const result = computeYoYComparison(rows, {
    currentMonth: '2026-12',
    coveredRanges: [
      { start: '2025-12-01', end: '2025-12-31' },
      { start: '2026-12-01', end: '2026-12-31' },
    ],
  });

  assert.equal(result.isDecemberComparison, true);
  assert.equal(result.currentMonth, '2026-12');
  assert.equal(result.previousMonth, '2026-11');
  assert.equal(result.currentCoverage.status, 'complete');
  assert.equal(result.previousCoverage.status, 'complete');

  // Totals: 2025 = 400 + 250 + 350 = 1000 (2 OS); 2026 = 700 + 200 + 600 = 1500 (3 OS)
  assert.equal(result.totals.current.total, 1500);
  assert.equal(result.totals.previous?.total, 1000);
  assert.equal(result.totals.total.diffAbs, 500);
  assert.equal(result.totals.total.diffPct, 50);

  assert.equal(result.totals.current.passagens, 3);
  assert.equal(result.totals.previous?.passagens, 2);
  assert.equal(result.totals.passagens.diffAbs, 1);
  assert.equal(result.totals.passagens.diffPct, 50);

  assert.equal(result.totals.current.ticketMedio, 500);
  assert.equal(result.totals.previous?.ticketMedio, 500);
  assert.equal(result.totals.ticketMedio.diffAbs, 0);
  assert.equal(result.totals.ticketMedio.diffPct, 0);

  assert.equal(result.totals.current.pecas, 900);
  assert.equal(result.totals.previous?.pecas, 700);
  assert.equal(result.totals.pecas.diffAbs, 200);

  assert.equal(result.totals.current.maoObra, 600);
  assert.equal(result.totals.previous?.maoObra, 300);
  assert.equal(result.totals.maoObra.diffAbs, 300);
  assert.equal(result.totals.maoObra.diffPct, 100);

  // Consultants ranking
  const ana = result.consultores.find((c) => c.nome === 'ANA CAROLINE');
  const rafael = result.consultores.find((c) => c.nome === 'RAFAEL SERTAO');
  assert.ok(ana && rafael);
  assert.equal(ana.rankCurrent, 1);
  assert.equal(ana.current.total, 900);
  assert.equal(ana.current.passagens, 2);
  assert.equal(ana.previous?.total, 650);
  assert.equal(ana.previous?.passagens, 1);
  assert.equal(ana.diffTotal, 250);
  assert.equal(rafael.rankCurrent, 2);
  assert.equal(rafael.current.total, 600);
  assert.equal(rafael.previous?.total, 350);
  assert.equal(rafael.diffTotal, 250);

  // deriveYoYComparisonMonths defaults to latest December when mes === 'ALL'
  const pair = deriveYoYComparisonMonths({ mes: 'ALL' }, ['2025-11', '2025-12', '2026-01', '2026-12']);
  assert.deepEqual(pair, { currentMonth: '2026-12', previousMonth: '2025-12' });

  // Also works for non-December months (e.g. Nov/2026 vs Nov/2025)
  const novPair = deriveYoYComparisonMonths({ mes: '2026-11' });
  assert.deepEqual(novPair, { currentMonth: '2026-11', previousMonth: '2025-11' });
});

test('O.S. issued in Nov/2025 and completed in Dec/2025 counts in Dec/2025 and is excluded from Nov/2025', () => {
  const rows = [
    makeImportedRow('os-nov-dec', {
      dataEmissao: '15/11/2025',
      dataConclusao: '04/12/2025',
      numeroOs: '5555',
      consultor: 'KAILANE ALMEIDA',
      valorMercadoria: '400,00',
      valorServico: '200,00',
      valorTotal: '600,00',
    }),
  ];

  const decCheck = computeYoYComparison(rows, { currentMonth: '2026-12' });
  assert.equal(decCheck.previousCoverage.status, 'partial');
  assert.equal(decCheck.totals.previous?.total, 600);
  assert.equal(decCheck.totals.previous?.passagens, 1);

  const novCheck = computeYoYComparison(rows, { currentMonth: '2026-11' });
  assert.equal(novCheck.previousCoverage.status, 'missing');
  assert.equal(novCheck.totals.previous, null);
  assert.equal(novCheck.totals.total.previous, null);
});

test('Reimporting the same month twice is additive and idempotent across spreadsheet and API merge without dropping other months or multi-line O.S.', () => {
  const dec2025 = [
    makeImportedRow('d25-1', {
      dataEmissao: '25/11/2025',
      dataConclusao: '02/12/2025',
      numeroOs: '9001',
      consultor: 'LAZARO VICTOR',
      valorMercadoria: '100,00',
      valorServico: '50,00',
      valorTotal: '150,00',
    }),
    // Second legitimate line of same O.S. 9001
    makeImportedRow('d25-2', {
      dataEmissao: '25/11/2025',
      dataConclusao: '02/12/2025',
      numeroOs: '9001',
      consultor: 'LAZARO VICTOR',
      valorMercadoria: '200,00',
      valorServico: '80,00',
      valorTotal: '280,00',
    }),
  ];
  const dec2026 = [
    makeImportedRow('d26-1', {
      dataEmissao: '01/12/2026',
      dataConclusao: '05/12/2026',
      numeroOs: '9901',
      consultor: 'LAZARO VICTOR',
      valorMercadoria: '300,00',
      valorServico: '120,00',
      valorTotal: '420,00',
    }),
  ];

  // Spreadsheet path: Dec/2025 -> Dec/2026 -> reimport Dec/2025
  const step1 = upsertRowsWithReport([], dec2025, 'relatorio');
  assert.equal(step1.mergedRows.length, 2);
  assert.equal(step1.addedCount, 2);

  const step2 = upsertRowsWithReport(step1.mergedRows, dec2026, 'relatorio');
  assert.equal(step2.mergedRows.length, 3);
  assert.equal(step2.addedCount, 1);

  const step3 = upsertRowsWithReport(step2.mergedRows, dec2025, 'relatorio');
  assert.equal(step3.mergedRows.length, 3);
  assert.equal(step3.addedCount, 0);
  assert.equal(step3.duplicateCount, 2);

  // Confirm multi-line O.S. 9001 counts as 1 passage and sums both lines
  const cmp = computeYoYComparison(step3.mergedRows, { currentMonth: '2026-12' });
  assert.equal(cmp.totals.previous?.passagens, 1);
  assert.equal(cmp.totals.previous?.total, 430);
  assert.equal(cmp.totals.current.passagens, 1);
  assert.equal(cmp.totals.current.total, 420);

  // API/JSON snapshot path: Dec/2025 -> Dec/2026 -> reimport Dec/2025
  const mwDec2025 = [
    { NumeroOS: '9001', DataConclusao: '2025-12-02', Consultor: 'LAZARO', ValorTotal: 150 },
    { NumeroOS: '9001', DataConclusao: '2025-12-02', Consultor: 'LAZARO', ValorTotal: 280 },
  ];
  const mwDec2026 = [
    { NumeroOS: '9901', DataConclusao: '2026-12-05', Consultor: 'LAZARO', ValorTotal: 420 },
  ];
  const m1 = mergeMwRelatorioRowsIdempotent([], mwDec2025);
  assert.equal(m1.rows.length, 2);
  const m2 = mergeMwRelatorioRowsIdempotent(m1.rows, mwDec2026);
  assert.equal(m2.rows.length, 3);
  assert.equal(m2.addedCount, 1);
  const m3 = mergeMwRelatorioRowsIdempotent(m2.rows, mwDec2025);
  assert.equal(m3.rows.length, 3);
  assert.equal(m3.addedCount, 0);
  assert.equal(m3.duplicateCount, 2);
});

test('Missing and partial previous-year data are flagged explicitly instead of pretending zeros are real', () => {
  const only2026 = [
    makeImportedRow('only-26', {
      dataConclusao: '10/12/2026',
      numeroOs: '3001',
      consultor: 'ANA CAROLINE',
      valorMercadoria: '500,00',
      valorServico: '200,00',
      valorTotal: '700,00',
    }),
  ];

  const missingResult = computeYoYComparison(only2026, { currentMonth: '2026-12' });
  assert.equal(missingResult.previousCoverage.status, 'missing');
  assert.equal(missingResult.previousCoverage.statusLabel, 'Sem dado');
  assert.equal(missingResult.totals.previous, null);
  assert.equal(missingResult.totals.total.previous, null);
  assert.equal(missingResult.totals.total.diffAbs, null);
  assert.equal(missingResult.totals.total.diffPct, null);
  assert.equal(missingResult.hasAnyPreviousData, false);

  const partialRows = [
    ...only2026,
    makeImportedRow('part-25', {
      dataConclusao: '05/12/2025',
      numeroOs: '2501',
      consultor: 'ANA CAROLINE',
      valorMercadoria: '200,00',
      valorServico: '100,00',
      valorTotal: '300,00',
    }),
  ];
  const partialResult = computeYoYComparison(partialRows, {
    currentMonth: '2026-12',
    coveredRanges: [{ start: '2025-12-01', end: '2025-12-10' }],
  });
  assert.equal(partialResult.previousCoverage.status, 'partial');
  assert.equal(partialResult.previousCoverage.statusLabel, 'Cobertura parcial');
  assert.match(partialResult.previousCoverage.detail, /01\/12\/2025 a 10\/12\/2025|05\/12\/2025/);
  assert.equal(partialResult.hasAnyPreviousData, true);
});

test('RelatorioPage loads full history without 6-month block and both Relatórios and Reunião render YoYComparisonCard', () => {
  const relatorioSrc = fs.readFileSync(
    path.resolve('src/components/relatorio/RelatorioPage.tsx'),
    'utf8'
  );
  const reuniaoSrc = fs.readFileSync(
    path.resolve('src/components/relatorio/ReuniaoSection.tsx'),
    'utf8'
  );

  assert.match(relatorioSrc, /fullHistory:\s*true/);
  assert.match(relatorioSrc, /const isBlockedOlderRange = false;/);
  assert.match(relatorioSrc, /<YoYComparisonCard/);
  assert.match(reuniaoSrc, /<YoYComparisonCard/);
  assert.match(reuniaoSrc, /sem dado/);
  assert.match(reuniaoSrc, /cobertura parcial/);
});
