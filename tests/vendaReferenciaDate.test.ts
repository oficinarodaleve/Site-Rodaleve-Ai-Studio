import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  getVendaReferenciaDate,
  getVendaReferenciaDateTime,
  getVendaReferenciaMonth,
  getVendaReferenciaRaw,
} from '../src/utils/vendaDate.ts';
import {
  computeImportedSummary,
  parseRowsMatrixForTab,
  upsertRowsWithReport,
  type ImportedSpreadsheetRow,
} from '../src/utils/localSpreadsheetImport.ts';
import {
  adaptImportedRowsToBoxOrders,
  adaptImportedRowsToRelatorioPayload,
  getImportedRelatorioDateBounds,
} from '../src/utils/localSpreadsheetAdapters.ts';
import { detectCoverageRangeFromRows } from '../src/utils/importCoverage.ts';
import { getRowDateForTab } from '../src/utils/historyWindow.ts';
import { buildRelatorioPayloadFromObterDados } from '../src/utils/relatorioSync.ts';

test('getVendaReferenciaDate respeita prioridade: dataConclusao > conclusao > fechamento > faturamento > dataEntrega > emissao', () => {
  assert.deepEqual(
    getVendaReferenciaRaw({
      cells: {
        emissao: '15/11/2026',
        dataEntrega: '28/11/2026',
        faturamento: '01/12/2026',
        fechamento: '02/12/2026',
        conclusao: '03/12/2026',
        dataConclusao: '04/12/2026',
      },
    }),
    { raw: '04/12/2026', source: 'conclusao' }
  );

  assert.equal(
    getVendaReferenciaDate({
      cells: { emissao: '15/11/2026', dataEntrega: '28/11/2026', fechamento: '02/12/2026' },
    }),
    '2026-12-02'
  );

  assert.equal(
    getVendaReferenciaDate({
      cells: { emissao: '15/11/2026', dataEntrega: '28/11/2026', faturamento: '01/12/2026' },
    }),
    '2026-12-01'
  );

  assert.deepEqual(
    getVendaReferenciaRaw({
      cells: { emissao: '15/11/2026', dataEntrega: '03/12/2026' },
    }),
    { raw: '03/12/2026', source: 'entrega' }
  );

  assert.deepEqual(
    getVendaReferenciaRaw({
      cells: { emissao: '15/11/2026' },
    }),
    { raw: '15/11/2026', source: 'emissao' }
  );

  // Não empresta hora da emissão quando a conclusão não tem horário
  assert.equal(
    getVendaReferenciaDateTime({
      cells: { emissao: '15/11/2026 09:30', dataConclusao: '03/12/2026' },
    }),
    null
  );

  assert.deepEqual(
    getVendaReferenciaDateTime({
      cells: { emissao: '15/11/2026 09:30', dataConclusao: '03/12/2026 14:45' },
    }),
    { dateIso: '2026-12-03', hour: 14, minute: 45, source: 'conclusao' }
  );
});

test('O.S. emitida em 15/11/2026 e concluída em 03/12/2026 entra em Dezembro e sai de Novembro em relatórios, ranking, cobertura e API', async () => {
  const rows: ImportedSpreadsheetRow[] = [
    {
      id: 'os-nov-dez',
      dedupKey: 'dk-nov-dez',
      cells: {
        emissao: '2026-11-15',
        dataConclusao: '2026-12-03',
        dataEntrega: '2026-11-29',
        numeroOs: '70001',
        tipoOs: 'Revisão 6000km',
        pessoa: 'Cliente Dezembro',
        modelo: 'CG 160 Titan',
        placa: 'ABC1D23',
        consultor: 'Ana Consultora',
        solicitacaoCliente: 'Revisão e peças',
        tecnico: 'Marcos Técnico',
        tmoServico: '01:00',
        valorServico: 200,
        valorMercadoria: 350,
        valorTotal: 550,
      },
    },
    {
      id: 'os-nov-only',
      dedupKey: 'dk-nov-only',
      cells: {
        emissao: '2026-11-10',
        dataConclusao: '2026-11-20',
        dataEntrega: '2026-11-20',
        numeroOs: '70002',
        tipoOs: 'Manutenção',
        pessoa: 'Cliente Novembro',
        modelo: 'Biz 125',
        placa: 'DEF2E45',
        consultor: 'Ana Consultora',
        solicitacaoCliente: 'Troca de óleo',
        tecnico: 'Marcos Técnico',
        tmoServico: '00:30',
        valorServico: 80,
        valorMercadoria: 70,
        valorTotal: 150,
      },
    },
  ];

  // Month helper & history window & coverage
  assert.equal(getVendaReferenciaMonth(rows[0]), '2026-12');
  assert.equal(getRowDateForTab(rows[0], 'relatorio'), '2026-12-03');
  // Operational Box date logic remains on emissao!
  assert.equal(getRowDateForTab(rows[0], 'box'), '2026-11-15');
  const boxOrders = adaptImportedRowsToBoxOrders([rows[0]], { todayIso: '2026-12-03' });
  assert.equal(boxOrders[0].emissao, '15/11/2026');

  const bounds = getImportedRelatorioDateBounds([rows[0]]);
  assert.equal(bounds.minDate, '2026-12-03');
  assert.equal(bounds.maxDate, '2026-12-03');

  const cov = detectCoverageRangeFromRows([rows[0]], 'relatorio', '2026-12-31');
  assert.equal(cov.start, '2026-12-03');
  assert.equal(cov.end, '2026-12-03');
  assert.equal(cov.usedFallbackColumn, false);

  const nov = adaptImportedRowsToRelatorioPayload(rows, {
    mes: '2026-11',
    dataInicial: '2026-11-01',
    dataFinal: '2026-11-30',
    consultor: 'TODOS',
    tecnico: 'TODOS',
    tipoOs: 'TODOS',
  });
  assert.equal(nov.summary.passagens, 1);
  assert.equal(nov.summary.vendasGerais, 150);

  const dez = adaptImportedRowsToRelatorioPayload(rows, {
    mes: '2026-12',
    dataInicial: '2026-12-01',
    dataFinal: '2026-12-31',
    consultor: 'TODOS',
    tecnico: 'TODOS',
    tipoOs: 'TODOS',
  });
  assert.equal(dez.summary.passagens, 1);
  assert.equal(dez.summary.vendasGerais, 550);
  assert.equal(dez.serieDiaria.length, 1);
  assert.equal(dez.serieDiaria[0].dateIso, '2026-12-03');
  assert.equal(dez.performanceConsultor[0].passagens, 1);
  assert.equal(dez.performanceConsultor[0].vendas, 550);
  assert.equal(dez.performanceTecnico[0].passagens, 1);
  assert.equal(dez.performanceTecnico[0].vendas, 550);

  // unscopedRowsForTecnicos também usa data de conclusão
  const dezUnscopedTec = adaptImportedRowsToRelatorioPayload(
    rows,
    {
      mes: '2026-12',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-31',
      consultor: 'Outro Consultor',
      tecnico: 'TODOS',
      tipoOs: 'TODOS',
    },
    { unscopedRowsForTecnicos: rows }
  );
  assert.equal(dezUnscopedTec.summary.passagens, 0);
  assert.equal(dezUnscopedTec.performanceTecnico[0].passagens, 1);
  assert.equal(dezUnscopedTec.performanceTecnico[0].vendas, 550);

  // API ObterDados path
  const apiDez = await buildRelatorioPayloadFromObterDados(
    [
      {
        NumeroOS: '70001',
        DataEmissao: '15/11/2026',
        DataConclusao: '03/12/2026',
        Consultor: 'Ana Consultora',
        TipoOS: 'Revisão 6000km',
        TotalServico: '200,00',
        TotalMercadoria: '350,00',
        ValorTotal: '550,00',
      },
    ],
    {
      mes: '2026-12',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-31',
      consultor: 'TODOS',
      tecnico: 'TODOS',
      tipoOs: 'TODOS',
    },
    new Date().toISOString()
  );
  assert.ok(apiDez);
  assert.equal(apiDez.summary.passagens, 1);
  assert.equal(apiDez.summary.vendasGerais, 550);
  assert.equal(apiDez.serieDiaria[0].dateIso, '2026-12-03');

  // Contract checks across React components and server aggregation
  const relPageSrc = fs.readFileSync(path.resolve('src/components/relatorio/RelatorioPage.tsx'), 'utf8');
  const reuniaoSrc = fs.readFileSync(path.resolve('src/components/relatorio/ReuniaoSection.tsx'), 'utf8');
  const comissoesSrc = fs.readFileSync(path.resolve('src/components/relatorio/ComissoesBonificacoesSection.tsx'), 'utf8');
  const serverRelSrc = fs.readFileSync(path.resolve('src/server/relatorio.ts'), 'utf8');

  assert.match(relPageSrc, /getVendaReferenciaDateTime\(row\)/);
  assert.match(relPageSrc, /getVendaReferenciaMonth\(o\)/);
  assert.doesNotMatch(relPageSrc, /row\?\.emissao \?\? row\?\.conclusao/);
  assert.match(reuniaoSrc, /getVendaReferenciaDate\(r\)/);
  assert.doesNotMatch(reuniaoSrc, /r\.cells\?\.emissao \?\?\s*r\.cells\?\.dataEntrega/);
  assert.match(comissoesSrc, /getVendaReferenciaMonth\(o\)/);
  assert.match(serverRelSrc, /getVendaReferenciaDate\(row\)/);
});

test('mesma O.S. com múltiplas linhas preserva todas as linhas legítimas, ignora só duplicata exata e conta 1 passagem', () => {
  const matrix = [
    [
      'Emissão',
      'Data Conclusão',
      'Situação Apontamento',
      'Data Entrega',
      'Nº O.S.',
      'Tipo O.S.',
      'Pessoa',
      'Modelo',
      'Placa',
      'Consultor',
      'Solicitação Cliente',
      'Técnico',
      'TMO Serviço',
      'Total Serviço',
      'Total Mercadoria',
      'Valor Total',
    ],
    // Linha 1 da OS 80001 (emitida em nov, concluída em dez)
    [
      '15/11/2026',
      '03/12/2026',
      'Concluída',
      '03/12/2026',
      '80001',
      'Revisão',
      'Cliente Multi',
      'CG 160',
      'AAA1A11',
      'Kailane Almeida',
      'Geral',
      'Marcos',
      '01:00',
      '120,00',
      '80,00',
      '200,00',
    ],
    // Linha 2 LEGÍTIMA da MESMA OS 80001 (mesma emissao/tipo/consultor/tecnico/solicitacao, valor diferente!)
    [
      '15/11/2026',
      '03/12/2026',
      'Concluída',
      '03/12/2026',
      '80001',
      'Revisão',
      'Cliente Multi',
      'CG 160',
      'AAA1A11',
      'Kailane Almeida',
      'Geral',
      'Marcos',
      '00:30',
      '50,00',
      '150,00',
      '200,00',
    ],
    // Duplicata EXATA da linha 1 -> DEVE ser ignorada
    [
      '15/11/2026',
      '03/12/2026',
      'Concluída',
      '03/12/2026',
      '80001',
      'Revisão',
      'Cliente Multi',
      'CG 160',
      'AAA1A11',
      'Kailane Almeida',
      'Geral',
      'Marcos',
      '01:00',
      '120,00',
      '80,00',
      '200,00',
    ],
    // Linha válida cuja primeira coluna texto poderia começar com "Geral" (não pode ser descartada como resumo!)
    [
      '',
      '05/12/2026',
      'Geral - Concluída',
      '05/12/2026',
      '80002',
      'Manutenção',
      'Cliente Segunda',
      'NXR 160',
      'BBB2B22',
      'Kailane Almeida',
      'Revisão elétrica',
      'Lucas',
      '00:45',
      '90,00',
      '60,00',
      '150,00',
    ],
  ];

  const parsed = parseRowsMatrixForTab(matrix, 'relatorio', 'VENDAS CONSULTORES (1).xlsx');
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.hasCompletionDateColumn, true);
  assert.equal(parsed.totalParsed, 4); // 4 linhas válidas lidas
  assert.equal(parsed.rows.length, 3); // 3 mantidas (2 da OS 80001 + 1 da OS 80002)
  assert.equal(parsed.internalDuplicates, 1); // somente 1 duplicata exata ignorada
  assert.equal(parsed.rows[0].cells.dataConclusao, '2026-12-03');
  assert.equal(parsed.rows[0].cells.emissao, '2026-11-15');

  const summary = computeImportedSummary(parsed.rows, parsed.rows.length, 'relatorio');
  assert.equal(summary.displayedRows, 3);
  assert.equal(summary.distinctOsCount, 2); // 80001 e 80002
  assert.equal(summary.valorTotal, 550); // 200 + 200 + 150

  // Reconciliação exata no RelatorioPayload de Dezembro
  const dez = adaptImportedRowsToRelatorioPayload(parsed.rows, {
    mes: '2026-12',
    dataInicial: '2026-12-01',
    dataFinal: '2026-12-31',
    consultor: 'TODOS',
    tecnico: 'TODOS',
    tipoOs: 'TODOS',
  });
  assert.equal(dez.summary.passagens, 2);
  assert.equal(dez.summary.vendasMaoDeObra, 260); // 120 + 50 + 90
  assert.equal(dez.summary.vendasMercadorias, 290); // 80 + 150 + 60
  assert.equal(dez.summary.vendasGerais, 550);

  // Upsert com linha legada sem dataConclusao: atualiza no lugar SEM duplicar valor
  const legacyExisting: ImportedSpreadsheetRow[] = [
    {
      ...parsed.rows[0],
      id: 'legacy-80001',
      cells: { ...parsed.rows[0].cells, dataConclusao: '' },
    },
  ];
  const merged = upsertRowsWithReport(legacyExisting, parsed.rows, 'relatorio');
  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.addedCount, 2);
  assert.equal(merged.duplicateCount, 0);
  assert.equal(merged.mergedRows.length, 3);

  const mergedSummary = computeImportedSummary(
    merged.mergedRows,
    merged.mergedRows.length,
    'relatorio'
  );
  assert.equal(mergedSummary.distinctOsCount, 2);
  assert.equal(mergedSummary.valorTotal, 550);
  assert.equal(
    merged.mergedRows.find((r) => r.id === 'legacy-80001')?.cells.dataConclusao,
    '2026-12-03'
  );
});
