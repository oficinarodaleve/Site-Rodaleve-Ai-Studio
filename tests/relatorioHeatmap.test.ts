import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractVendaDateTimeParts,
  getVendaEmissaoDateTime,
  getVendaEmissaoDate,
} from '../src/utils/vendaDate.ts';
import { normalizeSpreadsheetDate } from '../src/utils/localSpreadsheetImport.ts';

test('extractVendaDateTimeParts e getVendaEmissaoDateTime excluem datas sem hora e horários sintéticos 12:00 / 00:00', () => {
  const syntheticValues: unknown[] = [
    '',
    null,
    undefined,
    '03/12/2026',
    '2026-12-03',
    '2026-12-03T00:00:00',
    '2026-12-03T00:00:00.000Z',
    '03/12/2026 00:00',
    '2026-12-03T12:00',
    '2026-12-03T12:00:00',
    '2026-12-03T12:00:00.000Z',
    '2026-12-03 12:00',
    '2026-12-03T12:00:00-03:00',
    '03/12/2026 12:00',
    '03/12/2026 12:00:00',
    46359, // Excel serial date-only
    46359.5, // Excel serial synthetic noon (12:00:00)
  ];

  for (const val of syntheticValues) {
    assert.equal(
      extractVendaDateTimeParts(val),
      null,
      `Esperava null para valor sem hora ou sintético: ${String(val)}`
    );
    assert.equal(
      getVendaEmissaoDateTime({ cells: { emissao: val } }),
      null,
      `Esperava null em getVendaEmissaoDateTime para: ${String(val)}`
    );
  }

  // Ainda deve extrair a data ISO para contabilizar como "sem horário" no período
  assert.equal(getVendaEmissaoDate({ cells: { emissao: '2026-12-03T12:00:00.000Z' } }), '2026-12-03');
  assert.equal(getVendaEmissaoDate({ cells: { emissao: '03/12/2026 12:00' } }), '2026-12-03');
  assert.equal(getVendaEmissaoDate({ cells: { emissao: 46359.5 } }), '2026-12-03');
});

test('extractVendaDateTimeParts e getVendaEmissaoDateTime preservam horários reais (07:36 até 18:24 e 12:01+)', () => {
  const realCases: Array<{ input: unknown; expected: { dateIso: string; hour: number; minute: number } }> = [
    { input: '03/12/2026 07:36', expected: { dateIso: '2026-12-03', hour: 7, minute: 36 } },
    { input: '2026-12-03T08:00:00', expected: { dateIso: '2026-12-03', hour: 8, minute: 0 } },
    { input: '2026-12-03T12:01:00', expected: { dateIso: '2026-12-03', hour: 12, minute: 1 } },
    { input: '2026-12-03T12:00:15', expected: { dateIso: '2026-12-03', hour: 12, minute: 0 } },
    { input: '2026-12-03T12:15', expected: { dateIso: '2026-12-03', hour: 12, minute: 15 } },
    { input: '03/12/2026 18:24', expected: { dateIso: '2026-12-03', hour: 18, minute: 24 } },
    { input: '2026-12-03T18:24:10-03:00', expected: { dateIso: '2026-12-03', hour: 18, minute: 24 } },
    {
      input: 46359 + (7 * 60 + 36) / 1440,
      expected: { dateIso: '2026-12-03', hour: 7, minute: 36 },
    },
    {
      input: 46359 + (18 * 60 + 24) / 1440,
      expected: { dateIso: '2026-12-03', hour: 18, minute: 24 },
    },
  ];

  for (const { input, expected } of realCases) {
    assert.deepEqual(extractVendaDateTimeParts(input), expected, `Falhou para ${String(input)}`);
    assert.deepEqual(
      getVendaEmissaoDateTime({ cells: { emissao: input } }),
      expected,
      `Falhou em getVendaEmissaoDateTime para ${String(input)}`
    );
  }
});

test('normalizeSpreadsheetDate preserva hora real e nunca inventa 12:00 (descarta 12:00 / 00:00 sintéticos)', () => {
  // Date-only permanece YYYY-MM-DD
  assert.equal(normalizeSpreadsheetDate('03/12/2026'), '2026-12-03');
  assert.equal(normalizeSpreadsheetDate('2026-12-03'), '2026-12-03');
  assert.equal(normalizeSpreadsheetDate(46359), '2026-12-03');

  // Horários sintéticos 12:00 / 00:00 são limpos para YYYY-MM-DD
  assert.equal(normalizeSpreadsheetDate('2026-12-03T12:00'), '2026-12-03');
  assert.equal(normalizeSpreadsheetDate('2026-12-03T12:00:00.000Z'), '2026-12-03');
  assert.equal(normalizeSpreadsheetDate('03/12/2026 12:00'), '2026-12-03');
  assert.equal(normalizeSpreadsheetDate('2026-12-03T00:00:00'), '2026-12-03');
  assert.equal(normalizeSpreadsheetDate('03/12/2026 00:00'), '2026-12-03');
  assert.equal(normalizeSpreadsheetDate(46359.5), '2026-12-03');
  assert.equal(normalizeSpreadsheetDate(new Date(2026, 11, 3, 12, 0, 0)), '2026-12-03');
  assert.equal(normalizeSpreadsheetDate(new Date(2026, 11, 3, 0, 0, 0)), '2026-12-03');

  // Horários reais são preservados em YYYY-MM-DD HH:mm
  assert.equal(normalizeSpreadsheetDate('03/12/2026 07:36'), '2026-12-03 07:36');
  assert.equal(normalizeSpreadsheetDate('2026-12-03T18:24:10-03:00'), '2026-12-03 18:24');
  assert.equal(normalizeSpreadsheetDate(new Date(2026, 11, 3, 9, 45, 0)), '2026-12-03 09:45');
  assert.equal(normalizeSpreadsheetDate(46359 + (7 * 60 + 36) / 1440), '2026-12-03 07:36');
  assert.equal(normalizeSpreadsheetDate(46359 + (18 * 60 + 24) / 1440), '2026-12-03 18:24');
});

test('RelatorioPage configura mapa de calor com escopo do consultor, faixas 07-08h..18-19h e aviso de excluídos', () => {
  const filePath = path.resolve(process.cwd(), 'src/components/relatorio/RelatorioPage.tsx');
  const source = fs.readFileSync(filePath, 'utf8');

  const heatmapStart = source.indexOf('const passagensHeatmap = useMemo(');
  assert.ok(heatmapStart >= 0, 'passagensHeatmap não encontrado em RelatorioPage.tsx');
  const heatmapBlock = source.slice(heatmapStart, heatmapStart + 2200);

  // Usa scopedImportRows e inclui nas dependências do useMemo
  assert.match(heatmapBlock, /const rows = scopedImportRows \|\| \[\];/);
  assert.match(heatmapBlock, /\[scopedImportRows, filters\.dataInicial, filters\.dataFinal\]/);

  // Usa filters.dataInicial / filters.dataFinal (sem from/to indefinidos)
  assert.match(heatmapBlock, /const startFilter = filters\.dataInicial \|\| "";/);
  assert.match(heatmapBlock, /const endFilter = filters\.dataFinal \|\| "";/);
  assert.doesNotMatch(heatmapBlock, /\b(if\s*\(\s*from\b|if\s*\(\s*to\b)/);

  // Faixas de 1h cobrindo 07–08h até 18–19h
  const expectedBands = [
    '07–08h',
    '08–09h',
    '09–10h',
    '10–11h',
    '11–12h',
    '12–13h',
    '13–14h',
    '14–15h',
    '15–16h',
    '16–17h',
    '17–18h',
    '18–19h',
  ];
  for (const band of expectedBands) {
    assert.ok(heatmapBlock.includes(`"${band}"`), `Faixa ${band} ausente no mapa de calor`);
  }

  // Aviso de excluídos sem hora / sintético 12:00 / 00:00 e container responsivo com scroll horizontal
  const jsxStart = source.indexOf('Mapa de calor de passagens (dia × hora)');
  assert.ok(jsxStart >= 0, 'Seção JSX do mapa de calor não encontrada');
  const jsxBlock = source.slice(jsxStart, jsxStart + 2600);
  assert.match(jsxBlock, /sem horário real de emissão/);
  assert.match(jsxBlock, /12:00 \/ 00:00/);
  assert.match(jsxBlock, /overflow-x-auto/);
  assert.match(jsxBlock, /consultantScope\.isRestricted/);
});
