import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  adaptImportedRowsToBoxOrders,
  adaptImportedRowsToInsurerOrders,
  adaptImportedRowsToRelatorioPayload,
  deriveBoxStatusFromImport,
  getImportedRelatorioDateBounds,
  sumFinancialTotals,
} from '../src/utils/localSpreadsheetAdapters.ts';
import type { ImportedSpreadsheetRow } from '../src/utils/localSpreadsheetImport.ts';
import { computeInsurerKpis, filterInsurerOrders } from '../src/utils/seguradoras.ts';

const SAMPLE_BOX_RELATORIO_ROWS: ImportedSpreadsheetRow[] = [
  {
    id: 'r1',
    dedupKey: 'k1',
    cells: {
      emissao: '18/12/2026 08:30',
      situacaoApontamento: 'Pronta para entrega',
      dataEntrega: '20/12/2026 10:00',
      numeroOs: '1001',
      tipoOs: 'Revisão 6000km',
      pessoa: 'Cliente Alfa',
      modelo: 'CG 160 Fan',
      placa: 'ABC-1D23',
      consultor: 'Consultor Um',
      solicitacaoCliente: 'Troca de óleo e revisão geral',
      tecnico: 'Técnico Externo Novo',
      tmoServico: '01:30',
      valorServico: '150,00',
      valorMercadoria: '250,50',
      valorTotal: '400,50',
    },
  },
  {
    id: 'r2',
    dedupKey: 'k2',
    cells: {
      emissao: '19/12/2026 09:00',
      situacaoApontamento: 'Em execução no box',
      dataEntrega: '19/12/2026 11:00',
      numeroOs: '1002',
      tipoOs: 'Manutenção',
      pessoa: 'Cliente Beta',
      modelo: 'NXR 160 Bros',
      placa: 'DEF2E45',
      consultor: 'Consultor Dois',
      solicitacaoCliente: 'Ajuste de freio',
      tecnico: '',
      tmoServico: '00:45',
      valorServico: '100,00',
      valorMercadoria: '50,25',
      valorTotal: '150,25',
    },
  },
  {
    id: 'r3',
    dedupKey: 'k3',
    cells: {
      emissao: '20/12/2026 10:00',
      situacaoApontamento: 'Aguardando peça',
      dataEntrega: '20/12/2026 16:15',
      numeroOs: '1001',
      tipoOs: 'Revisão 6000km',
      pessoa: 'Cliente Alfa',
      modelo: 'CG 160 Fan',
      placa: 'ABC-1D23',
      consultor: 'Consultor Um',
      solicitacaoCliente: 'Item complementar',
      tecnico: 'Técnico Beta',
      tmoServico: '00:30',
      valorServico: '49,50',
      valorMercadoria: '0,00',
      valorTotal: '49,50',
    },
  },
];

const SAMPLE_SEGURADORAS_ROWS: ImportedSpreadsheetRow[] = [
  {
    id: 's1',
    dedupKey: 'sk1',
    cells: {
      emissao: '15/12/2026',
      numeroOs: '9001',
      pessoa: 'Cliente Seguro A',
      seguradora: 'Porto Seguro',
      modelo: 'XRE 300',
      placa: 'GHI-3F67',
      chassi: '9C2ND12345R000001',
      totalServico: '1.200,00',
      totalMercadoria: '2.350,40',
      valorTotal: '3.550,40',
    },
  },
  {
    id: 's2',
    dedupKey: 'sk2',
    cells: {
      emissao: '18/12/2026',
      numeroOs: '9002',
      pessoa: 'Cliente Associacao B',
      seguradora: 'Associação Proteção Sul',
      modelo: 'Biz 125',
      placa: 'JKL4G89',
      chassi: '9C2JC56789S000002',
      totalServico: '300,00',
      totalMercadoria: '450,10',
      valorTotal: '750,10',
    },
  },
];

test('adaptImportedRowsToBoxOrders maps all 15 columns, preserves situacaoApontamento and derives statuses', () => {
  const fixedNowMs = Date.parse('2026-12-20T18:30:00.000Z'); // 15:30 America/Bahia
  const orders = adaptImportedRowsToBoxOrders(SAMPLE_BOX_RELATORIO_ROWS, {
    todayIso: '2026-12-20',
    nowMs: fixedNowMs,
  });

  assert.equal(orders.length, 3);
  assert.equal(orders[0].os, '1001');
  assert.equal(orders[0].tipo, 'Revisão 6000km');
  assert.equal(orders[0].cliente, 'Cliente Alfa');
  assert.equal(orders[0].veiculo, 'CG 160 Fan');
  assert.equal(orders[0].placa, 'ABC-1D23');
  assert.equal(orders[0].consultor, 'Consultor Um');
  assert.equal(orders[0].solicitacao, 'Troca de óleo e revisão geral');
  assert.equal(orders[0].tecnico, 'Técnico Externo Novo');
  assert.equal(orders[0].tmo, '01:30');
  assert.equal(orders[0].emissao, '18/12/2026 08:30');
  assert.equal(orders[0].situacaoApontamento, 'Pronta para entrega');
  assert.equal(orders[0].status, 'PRONTA');
  assert.equal(orders[0].isFinalizada, true);
  assert.equal(orders[0].dataSource, 'import');

  assert.equal(orders[1].tecnico, undefined);
  assert.equal(orders[1].status, 'ATRASADA');
  assert.equal(orders[2].status, 'ENTREGA PRÓXIMA');

  const totals = sumFinancialTotals(orders);
  assert.equal(totals.totalServico, 299.5);
  assert.equal(totals.totalMercadoria, 300.75);
  assert.equal(totals.valorTotal, 600.25);
});

test('deriveBoxStatusFromImport covers EM ANDAMENTO and PROGRAMADO states', () => {
  const fixedNowMs = Date.parse('2026-12-20T15:00:00.000Z'); // 12:00 America/Bahia
  const emAndamento = deriveBoxStatusFromImport(
    'Em execução',
    '22/12/2026 10:00',
    'Mecânico X',
    '2026-12-20',
    fixedNowMs
  );
  assert.equal(emAndamento.status, 'EM ANDAMENTO');

  const programado = deriveBoxStatusFromImport(
    'Agendada',
    '25/12/2026 10:00',
    '',
    '2026-12-20',
    fixedNowMs
  );
  assert.equal(programado.status, 'PROGRAMADO');
});

test('adaptImportedRowsToRelatorioPayload derives distinct filters (including unlisted tech), date bounds, passagens and totals', () => {
  const bounds = getImportedRelatorioDateBounds(SAMPLE_BOX_RELATORIO_ROWS);
  assert.equal(bounds.hasDates, true);
  assert.equal(bounds.minDate, '2026-12-18');
  assert.equal(bounds.maxDate, '2026-12-20');

  const payload = adaptImportedRowsToRelatorioPayload(
    SAMPLE_BOX_RELATORIO_ROWS,
    {
      mes: 'ALL',
      dataInicial: bounds.minDate,
      dataFinal: bounds.maxDate,
      consultor: 'TODOS',
      tecnico: 'TODOS',
      tipoOs: 'TODOS',
    },
    { lastImportedAt: '2026-12-20T12:00:00.000Z' }
  );

  assert.equal(payload.summary.passagens, 2); // OS 1001 duplicada + OS 1002
  assert.equal(payload.summary.vendasMaoDeObra, 299.5);
  assert.equal(payload.summary.vendasMercadorias, 300.75);
  assert.equal(payload.summary.vendasGerais, 600.25);
  assert.equal(payload.summary.revisoes, 450);

  assert.ok(payload.filterOptions.tecnicos.includes('Técnico Externo Novo'));
  assert.ok(payload.filterOptions.consultores.includes('Consultor Um'));
  assert.ok(payload.filterOptions.tiposOs.includes('Revisão 6000km'));

  const sumConsultores = payload.performanceConsultor.reduce(
    (acc, row) => ({
      vendas: acc.vendas + row.vendas,
      maoDeObra: acc.maoDeObra + row.maoDeObra,
      mercadorias: acc.mercadorias + row.mercadorias,
    }),
    { vendas: 0, maoDeObra: 0, mercadorias: 0 }
  );
  assert.equal(Math.round(sumConsultores.vendas * 100) / 100, payload.summary.vendasGerais);
  assert.equal(Math.round(sumConsultores.maoDeObra * 100) / 100, payload.summary.vendasMaoDeObra);
  assert.equal(Math.round(sumConsultores.mercadorias * 100) / 100, payload.summary.vendasMercadorias);

  const sumConsultorPassagens = payload.performanceConsultor.reduce((acc, row) => acc + row.passagens, 0);
  const sumTecnicoPassagens = payload.performanceTecnico.reduce((acc, row) => acc + row.passagens, 0);
  assert.equal(sumConsultorPassagens, payload.summary.passagens);
  assert.equal(sumTecnicoPassagens, payload.summary.passagens);

  const filtered = adaptImportedRowsToRelatorioPayload(SAMPLE_BOX_RELATORIO_ROWS, {
    mes: 'ALL',
    dataInicial: '2026-12-19',
    dataFinal: '2026-12-19',
    consultor: 'Consultor Dois',
    tecnico: 'TODOS',
    tipoOs: 'TODOS',
  });
  assert.equal(filtered.summary.passagens, 1);
  assert.equal(filtered.summary.vendasGerais, 150.25);
});

test('adaptImportedRowsToInsurerOrders maps all 10 columns and integrates with filters and KPIs', () => {
  const orders = adaptImportedRowsToInsurerOrders(SAMPLE_SEGURADORAS_ROWS, {
    lastImportedAt: '2026-12-20T12:00:00.000Z',
  });

  assert.equal(orders.length, 2);
  assert.equal(orders[0].os_number, '9001');
  assert.equal(orders[0].opened_at, '2026-12-15');
  assert.equal(orders[0].customer_name, 'Cliente Seguro A');
  assert.equal(orders[0].insurer_name, 'Porto Seguro');
  assert.equal(orders[0].insurer_type, 'Seguradora');
  assert.equal(orders[0].bike_model, 'XRE 300');
  assert.equal(orders[0].plate, 'GHI-3F67');
  assert.equal(orders[0].chassi, '9C2ND12345R000001');
  assert.equal(orders[0].total_servico, 1200);
  assert.equal(orders[0].total_mercadoria, 2350.4);
  assert.equal(orders[0].valor_total, 3550.4);
  assert.equal(orders[0].data_source, 'import');

  assert.equal(orders[1].insurer_type, 'Associação');

  const kpis = computeInsurerKpis(orders);
  assert.equal(kpis.total, 2);
  assert.equal(kpis.openCount, 2);

  const byChassi = filterInsurerOrders(orders, { search: 'r000001' });
  assert.equal(byChassi.length, 1);
  assert.equal(byChassi[0].os_number, '9001');

  const byDate = filterInsurerOrders(orders, { openedDate: '2026-12-18' });
  assert.equal(byDate.length, 1);
  assert.equal(byDate[0].os_number, '9002');

  const totals = sumFinancialTotals(
    orders.map((o) => ({
      totalServico: o.total_servico,
      totalMercadoria: o.total_mercadoria,
      valorTotal: o.valor_total,
    }))
  );
  assert.equal(totals.totalServico, 1500);
  assert.equal(totals.totalMercadoria, 2800.5);
  assert.equal(totals.valorTotal, 4300.5);
});

test('adapters perform zero network calls and all three internal tabs default to import mode without 401 banners', () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = 0;
  globalThis.fetch = (async () => {
    fetchCalled += 1;
    throw new Error('Unexpected network call in import mode');
  }) as typeof fetch;

  try {
    adaptImportedRowsToBoxOrders(SAMPLE_BOX_RELATORIO_ROWS);
    adaptImportedRowsToRelatorioPayload(SAMPLE_BOX_RELATORIO_ROWS, {
      mes: 'ALL',
      dataInicial: '2026-12-18',
      dataFinal: '2026-12-20',
      consultor: 'TODOS',
      tecnico: 'TODOS',
      tipoOs: 'TODOS',
    });
    const segOrders = adaptImportedRowsToInsurerOrders(SAMPLE_SEGURADORAS_ROWS);
    filterInsurerOrders(segOrders, { openedDate: 'ALL' });
    computeInsurerKpis(segOrders);
    assert.equal(fetchCalled, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const boxSrc = fs.readFileSync(path.resolve('src/components/box/BoxPage.tsx'), 'utf8');
  const relSrc = fs.readFileSync(
    path.resolve('src/components/relatorio/RelatorioPage.tsx'),
    'utf8'
  );
  const segSrc = fs.readFileSync(
    path.resolve('src/components/admin/TabSeguradoras.tsx'),
    'utf8'
  );

  assert.match(boxSrc, /useState<"import"\s*\|\s*"api">\("import"\)/);
  assert.match(boxSrc, /dataSource === "api" && syncNotice/);
  assert.match(boxSrc, /Buscar via API MicroWork/);

  assert.match(relSrc, /useState<"import"\s*\|\s*"api">\("import"\)/);
  assert.match(relSrc, /dataSource === "api" && syncNotice/);
  assert.match(relSrc, /Buscar via API MicroWork/);

  assert.match(segSrc, /useState<'import'\s*\|\s*'cloud'>\('import'\)/);
  assert.match(segSrc, /if \(dataSource === 'cloud'\)\s*\{\s*void fetchServerState\(\);/);
  assert.match(segSrc, /Buscar via API MicroWork/);
  assert.match(segSrc, /dataSource === 'import' \? \(/);
});

test('adaptImportedRowsToInsurerOrders lê aliases legados (Placa, placaVeiculo) e limpa chassi gravado como placa', () => {
  const legacyRows: ImportedSpreadsheetRow[] = [
    {
      id: 'leg-1',
      dedupKey: 'k-leg-1',
      cells: {
        emissao: '20/12/2026',
        numeroOs: '9901',
        pessoa: 'Ana Paula',
        seguradora: 'Ative Motos',
        modelo: 'CG 160 Start',
        placaVeiculo: 'OKL-2E45',
        chassi: '9C2KC2200MR099901',
        valorTotal: 400,
      },
    },
    {
      id: 'leg-2',
      dedupKey: 'k-leg-2',
      cells: {
        emissao: '20/12/2026',
        numeroOs: '9902',
        pessoa: 'Bruno Costa',
        seguradora: 'Pro Motos',
        modelo: 'Biz 125',
        Placa: '9C2JC56789S0', // chassi truncado vindo de cache antigo
        chassi: '9C2JC56789S000002',
        valorTotal: 250,
      },
    },
  ];

  const orders = adaptImportedRowsToInsurerOrders(legacyRows);
  assert.equal(orders.length, 2);
  assert.equal(orders[0].plate, 'OKL-2E45');
  assert.equal(orders[0].chassi, '9C2KC2200MR099901');
  assert.equal(orders[1].plate, '');
  assert.equal(orders[1].chassi, '9C2JC56789S000002');
});

test('adaptImportedRowsToRelatorioPayload conta 1 passagem por O.S. no total, consultores e técnicos mesmo com múltiplas linhas/pessoas', () => {
  const multiRows: ImportedSpreadsheetRow[] = [
    {
      id: 'm1',
      dedupKey: 'mk1',
      cells: {
        emissao: '18/12/2026 08:00',
        numeroOs: '5001',
        tipoOs: 'Revisão 1000km',
        pessoa: 'Cliente X',
        modelo: 'CG 160',
        consultor: 'Consultor Primeiro',
        tecnico: 'Técnico Primeiro, Técnico Segundo',
        valorServico: '100,00',
        valorMercadoria: '50,00',
        valorTotal: '150,00',
      },
    },
    {
      id: 'm2',
      dedupKey: 'mk2',
      cells: {
        emissao: '19/12/2026 09:00',
        numeroOs: '5001',
        tipoOs: 'Revisão 1000km',
        pessoa: 'Cliente X',
        modelo: 'CG 160',
        consultor: 'Consultor Segundo',
        tecnico: 'Técnico Terceiro',
        valorServico: '40,00',
        valorMercadoria: '10,00',
        valorTotal: '50,00',
      },
    },
  ];

  const payload = adaptImportedRowsToRelatorioPayload(multiRows, {
    mes: 'ALL',
    dataInicial: '2026-12-18',
    dataFinal: '2026-12-19',
    consultor: 'TODOS',
    tecnico: 'TODOS',
    tipoOs: 'TODOS',
  });

  assert.equal(payload.summary.passagens, 1);
  assert.equal(payload.summary.vendasMaoDeObra, 140);
  assert.equal(payload.summary.vendasMercadorias, 60);
  assert.equal(payload.summary.vendasGerais, 200);

  const sumConsultorPassagens = payload.performanceConsultor.reduce((acc, r) => acc + r.passagens, 0);
  const sumTecnicoPassagens = payload.performanceTecnico.reduce((acc, r) => acc + r.passagens, 0);
  assert.equal(sumConsultorPassagens, 1);
  assert.equal(sumTecnicoPassagens, 1);

  assert.equal(
    payload.performanceConsultor.find((r) => r.nome === 'Consultor Primeiro')?.passagens,
    1
  );
  assert.equal(
    payload.performanceConsultor.find((r) => r.nome === 'Consultor Segundo')?.passagens ?? 0,
    0
  );
  assert.equal(
    payload.performanceTecnico.find((r) => r.nome === 'Técnico Primeiro')?.passagens,
    1
  );
  assert.equal(
    payload.performanceTecnico.find((r) => r.nome === 'Técnico Segundo')?.passagens ?? 0,
    0
  );
  assert.equal(
    payload.performanceTecnico.find((r) => r.nome === 'Técnico Terceiro')?.passagens ?? 0,
    0
  );
});

