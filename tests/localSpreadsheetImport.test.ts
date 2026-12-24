import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOX_RELATORIO_COLUMNS,
  SEGURADORAS_COLUMNS,
  computeImportedSummary,
  decodeCsvBytes,
  filterImportedRows,
  formatCurrencyBRL,
  formatSpreadsheetDateBR,
  mergeAndDeduplicateRows,
  normalizeHeaderKey,
  normalizeSpreadsheetDate,
  parseBrazilianNumber,
  parseCsvText,
  parseRowsMatrixForTab,
} from '../src/utils/localSpreadsheetImport.ts';

test('normalizeHeaderKey reconhece variações de Nº O.S., acentos e pontuação', () => {
  assert.equal(normalizeHeaderKey('Nº O.S.'), 'n os');
  assert.equal(normalizeHeaderKey('No OS'), 'no os');
  assert.equal(normalizeHeaderKey('N O.S.'), 'n os');
  assert.equal(normalizeHeaderKey('Situação Apontamento'), 'situacao apontamento');
  assert.equal(normalizeHeaderKey('  Emissão  '), 'emissao');
});

test('parseBrazilianNumber converte formatos BR, R$, negativos e números nativos', () => {
  assert.equal(parseBrazilianNumber('1.234,56'), 1234.56);
  assert.equal(parseBrazilianNumber('R$ 2.345,67'), 2345.67);
  assert.equal(parseBrazilianNumber('-100,50'), -100.5);
  assert.equal(parseBrazilianNumber('(50,25)'), -50.25);
  assert.equal(parseBrazilianNumber('1.200'), 1200);
  assert.equal(parseBrazilianNumber(450.5), 450.5);
  assert.equal(parseBrazilianNumber(''), 0);
});

test('normalizeSpreadsheetDate e formatSpreadsheetDateBR tratam datas BR, ISO e serial Excel', () => {
  assert.equal(normalizeSpreadsheetDate('05/03/2026'), '2026-03-05');
  assert.equal(normalizeSpreadsheetDate('05/03/2026 14:30'), '2026-03-05 14:30');
  assert.equal(normalizeSpreadsheetDate('2026-03-05T00:00:00Z'), '2026-03-05');
  // Excel serial 46086 = 2026-03-05 (1899-12-30 + 46086 days)
  assert.equal(normalizeSpreadsheetDate(46086), '2026-03-05');
  assert.equal(formatSpreadsheetDateBR('2026-03-05'), '05/03/2026');
  assert.equal(formatSpreadsheetDateBR('2026-03-05 14:30'), '05/03/2026 14:30');
});

test('decodeCsvBytes suporta BOM UTF-8 e fallback Latin-1/Windows-1252', () => {
  const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, ...Buffer.from('Emissão;Situação', 'utf8')]);
  assert.equal(decodeCsvBytes(utf8Bom), 'Emissão;Situação');

  // "Emissão" em Latin-1 (0xE3 = 'ã')
  const latin1 = new Uint8Array([0x45, 0x6d, 0x69, 0x73, 0x73, 0xe3, 0x6f]);
  assert.equal(decodeCsvBytes(latin1), 'Emissão');
});

test('parseCsvText suporta delimitadores ";" e ",", aspas e delimitador interno', () => {
  const semi = 'A;B;C\n"Item; 1";"Texto ""citado""";1.234,56';
  const rSemi = parseCsvText(semi);
  assert.equal(rSemi.length, 2);
  assert.deepEqual(rSemi[1], ['Item; 1', 'Texto "citado"', '1.234,56']);

  const comma = 'A,B,C\n"Item, 1",Valor,100';
  const rComma = parseCsvText(comma);
  assert.equal(rComma.length, 2);
  assert.deepEqual(rComma[1], ['Item, 1', 'Valor', '100']);
});

test('Box/Relatórios aceita 15 colunas com variações de cabeçalho e linha de título antes', () => {
  const matrix = [
    ['Relatório MicroWork Exportado'],
    [
      'emissao',
      'situacao do apontamento',
      'Data de Entrega',
      'No OS',
      'Tipo OS',
      'Pessoa',
      'Modelo',
      'Placa',
      'Consultor',
      'Solicitacao Cliente',
      'Tecnico',
      'TMO Servico',
      'Valor Servico',
      'Valor Mercadoria',
      'Valor Total',
    ],
    [
      '10/01/2026',
      'Em andamento',
      '11/01/2026',
      '900001',
      'Revisão',
      'Cliente Exemplo A',
      'Modelo Teste X',
      'AAA-0A01',
      'Consultor Um',
      'Revisão periódica',
      'Técnico Um',
      '1,0',
      '150,00',
      '80,50',
      '230,50',
    ],
  ];

  const parsed = parseRowsMatrixForTab(matrix, 'box', 'teste_box.csv');
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.detectedColumns.length, BOX_RELATORIO_COLUMNS.length);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].cells.numeroOs, '900001');
  assert.equal(parsed.rows[0].cells.valorTotal, 230.5);
  assert.equal(formatCurrencyBRL(parsed.rows[0].cells.valorTotal), 'R$\u00a0230,50');
});

test('Colunas faltantes retornam erro amigável listando exatamente o que falta', () => {
  const incomplete = [
    ['Emissão', 'Nº O.S.', 'Pessoa'],
    ['10/01/2026', '900001', 'Cliente Teste'],
  ];
  const parsed = parseRowsMatrixForTab(incomplete, 'seguradoras', 'incompleto.csv');
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.ok(parsed.missingColumns.includes('Seguradora'));
  assert.ok(parsed.missingColumns.includes('Chassi'));
  assert.ok(parsed.missingColumns.includes('Valor Total'));
  assert.ok(parsed.error.includes('Seguradora'));
});

test('Mesclagem por chave estável ignora duplicadas exatas e atualiza OS com valor alterado sem duplicar', () => {
  const headers = SEGURADORAS_COLUMNS.map((c) => c.label);
  const matrix1 = [
    headers,
    ['01/02/2026', '5001', 'Cliente A', 'Seg Alpha', 'Moto 1', 'BBB-1B11', 'CHASSI0001', '200,00', '300,00', '500,00'],
    [' 01/02/2026 ', '5001', 'cliente   a', 'SEG ALPHA', 'Moto 1', 'bbb-1b11', 'chassi0001', '200.00', 'R$ 300,00', '500'],
    // Mesma chave estável (OS 5001), valor alterado -> ATUALIZA no lugar (sem duplicar)
    ['01/02/2026', '5001', 'Cliente A', 'Seg Alpha', 'Moto 1', 'BBB-1B11', 'CHASSI0001', '200,00', '310,00', '510,00'],
  ];

  const first = parseRowsMatrixForTab(matrix1, 'seguradoras', 'lote1.csv');
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.rows.length, 1);
  assert.equal(first.rows[0].cells.totalMercadoria, 310);
  assert.equal(first.rows[0].cells.valorTotal, 510);

  // Importação sucessiva com 1 existente (mesma OS 5001), 2 novas (OS 5002 e 5003) e linhas de total/S/N (excluídas em Seguradoras)
  const matrix2 = [
    headers,
    ['01/02/2026', '5001', 'Cliente A', 'Seg Alpha', 'Moto 1', 'BBB-1B11', 'CHASSI0001', '200,00', '310,00', '510,00'],
    ['02/02/2026', '5002', 'Cliente B', 'Seg Beta', 'Moto 2', 'CCC-2C22', 'CHASSI0002', '100,00', '50,00', '150,00'],
    ['02/02/2026', '5003', 'Cliente C', 'Seg Beta', 'Moto 3', 'DDD-3D33', 'CHASSI0003', '40,00', '10,00', '50,00'],
    ['', 'S/N', 'Total S/N', '', '', '', '', '9999,00', '9999,00', '19998,00'],
    ['Total Geral', '', '', '', '', '', '', '340,00', '370,00', '710,00'],
  ];
  const second = parseRowsMatrixForTab(matrix2, 'seguradoras', 'lote2.csv');
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.rows.length, 3, 'linhas S/N e Total Geral não podem entrar nos dados');

  const merged = mergeAndDeduplicateRows(first.rows, second.rows, 'seguradoras');
  assert.equal(merged.addedCount, 2);
  assert.equal(merged.duplicateCount, 1);
  assert.equal(merged.mergedRows.length, 3);

  // Resumo total (OS 5001, 5002 e 5003 = 3) sem somar linhas S/N/Total
  const allStats = computeImportedSummary(merged.mergedRows, merged.mergedRows.length, 'seguradoras');
  assert.equal(allStats.displayedRows, 3);
  assert.equal(allStats.totalRows, 3);
  assert.equal(allStats.distinctOsCount, 3);
  assert.equal(allStats.totalServico, 340);
  assert.equal(allStats.totalMercadoria, 370);
  assert.equal(allStats.valorTotal, 710);

  // Filtro sem acento/maiúscula recalcula totais e O.S. distintas
  const filtered = filterImportedRows(merged.mergedRows, 'seg beta', 'seguradoras');
  const filteredStats = computeImportedSummary(filtered, merged.mergedRows.length, 'seguradoras');
  assert.equal(filteredStats.displayedRows, 2);
  assert.equal(filteredStats.totalRows, 3);
  assert.equal(filteredStats.distinctOsCount, 2);
  assert.equal(filteredStats.totalServico, 140);
  assert.equal(filteredStats.totalMercadoria, 60);
  assert.equal(filteredStats.valorTotal, 200);
});

test('Seguradoras nunca troca Pessoa por Seguradora mesmo quando Seguradora vem antes no cabeçalho', () => {
  const matrix = [
    ['Emissão', 'Nº O.S.', 'Seguradora', 'Nome do Cliente', 'Modelo', 'Placa', 'Chassi', 'Total Serviço', 'Total Mercadoria', 'Valor Total'],
    ['10/03/2026', '77889', 'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE', 'JOÃO CARLOS PEREIRA', 'CG 160 TITAN', 'RDL1A23', '9C2KC2200TR000001', '350,00', '450,00', '800,00'],
  ];

  const parsed = parseRowsMatrixForTab(matrix, 'seguradoras', 'ordem-invertida.csv');
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].cells.pessoa, 'JOÃO CARLOS PEREIRA');
  assert.equal(parsed.rows[0].cells.seguradora, 'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE');

  const matrixAlt = [
    ['Emissão', 'Nº O.S.', 'Seguradora / Associação', 'Proprietário / Cliente', 'Modelo', 'Placa', 'Chassi', 'Total Serviço', 'Total Mercadoria', 'Valor Total'],
    ['11/03/2026', '77890', 'PRO MOTOS PROTEÇÃO VEICULAR', 'MARIA SOUZA LIMA', 'NXR 160 BROS', 'RDL2B34', '9C2KD0810TR000002', '120,00', '80,00', '200,00'],
  ];
  const parsedAlt = parseRowsMatrixForTab(matrixAlt, 'seguradoras', 'seguradora-primeiro.csv');
  assert.equal(parsedAlt.ok, true);
  if (!parsedAlt.ok) return;
  assert.equal(parsedAlt.rows[0].cells.pessoa, 'MARIA SOUZA LIMA');
  assert.equal(parsedAlt.rows[0].cells.seguradora, 'PRO MOTOS PROTEÇÃO VEICULAR');
});

test('Seguradoras reconhece placaVeiculo/PLACA, preserva placa em reimportações e não trata chassi como placa', () => {
  const matrix = [
    ['Emissão', 'Nº O.S.', 'Cliente', 'Seguradora', 'Modelo', 'placaVeiculo', 'Chassi', 'Total Serviço', 'Total Mercadoria', 'Valor Total'],
    // Moto emplacada
    ['12/03/2026', '88101', 'CARLOS SILVA', 'TOKIO MARINE SEGURADORA S/A', 'CG 160 TITAN', 'ABC1D23', '9C2KC2200MR011111', '200,00', '100,00', '300,00'],
    // Moto 0km sem placa onde o Microwork exportou chassi na coluna Placa
    ['12/03/2026', '88102', 'PEDRO SANTOS', 'Ative Motos', 'POP 110I', '9C2JB0100MR022222', '', '100,00', '50,00', '150,00'],
  ];

  const parsed = parseRowsMatrixForTab(matrix, 'seguradoras', 'placas.csv');
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].cells.placa, 'ABC1D23');
  assert.equal(parsed.rows[0].cells.chassi, '9C2KC2200MR011111');
  assert.equal(parsed.rows[1].cells.placa, '');
  assert.equal(parsed.rows[1].cells.chassi, '9C2JB0100MR022222');

  // Reimportação sem placa não pode apagar a placa existente de 88101
  const reimportMatrix = [
    ['Emissão', 'Nº O.S.', 'Cliente', 'Seguradora', 'Modelo', 'Placa do Veículo', 'Chassi', 'Total Serviço', 'Total Mercadoria', 'Valor Total'],
    ['12/03/2026', '88101', 'CARLOS SILVA', 'TOKIO MARINE SEGURADORA S/A', 'CG 160 TITAN', '', '9C2KC2200MR011111', '200,00', '100,00', '300,00'],
  ];
  const reimported = parseRowsMatrixForTab(reimportMatrix, 'seguradoras', 'reimport.csv');
  assert.equal(reimported.ok, true);
  if (!reimported.ok) return;

  const merged = mergeAndDeduplicateRows(parsed.rows, reimported.rows, 'seguradoras');
  const os88101 = merged.mergedRows.find((r) => r.cells.numeroOs === '88101');
  assert.equal(os88101?.cells.placa, 'ABC1D23');
});


