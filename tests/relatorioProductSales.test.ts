import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildConsultantScope,
  filterRowsByConsultantScope,
  resolveLockedConsultantLabel,
  scopeRelatorioPayloadForConsultant,
} from '../src/utils/consultantScope.ts';
import { adaptImportedRowsToRelatorioPayload } from '../src/utils/localSpreadsheetAdapters.ts';
import {
  PRODUCT_MISSING_SELLER_LABEL,
  buildConsolidatedMixMercadorias,
  buildConsolidatedTopProdutos,
  buildProductMixMercadorias,
  buildProductSaleDedupKey,
  buildProductTopProdutos,
  computeProductCategoryCoverage,
  computeProductCategoryProfitability,
  computeProductCategorySummaries,
  createEmptyAllProductStates,
  decodeProductRecordTuple,
  detectReportKindFromMatrix,
  extractDistinctProductConsultores,
  filterProductSaleRecords,
  formatProductSellerDisplay,
  mergeProductSalesRecords,
  normalizeProductSellerValue,
  packProductRecordsIntoChunks,
  parseProductSalesMatrix,
} from '../src/utils/relatorioProductSales.ts';
import { clearProductCategoryBase } from '../src/utils/relatorioProductSalesStore.ts';
import { createDefaultRelatorioFilters } from '../src/utils/relatorioSync.ts';

describe('Vendas de Produtos sem O.S. (Relatórios)', () => {
  it('detecta automaticamente layout de produtos vs layout de O.S.', () => {
    const productMatrix = [
      ['Relatório de Vendas de Produtos — Sintético'],
      ['Data de Emissão', 'Documento', 'Vendedor', 'Cód. Produto', 'Descrição', 'Qtde', 'Vlr Unitário', 'Vlr Total', 'Tipo Movimento'],
      ['02/12/2026', 'NF-1001', 'Ana Costa', 'ST-01', 'Jaqueta Teste', '1', 'R$ 350,00', 'R$ 350,00', 'Venda'],
    ];
    const prodDetect = detectReportKindFromMatrix(productMatrix);
    assert.equal(prodDetect.kind, 'produtos');

    const osMatrix = [
      ['Emissão', 'Situação Apontamento', 'Data Entrega', 'Nº O.S.', 'Tipo O.S.', 'Pessoa', 'Modelo', 'Placa', 'Consultor', 'Técnico', 'TMO Serviço', 'Valor Serviço', 'Valor Mercadoria', 'Valor Total'],
      ['02/12/2026', 'Concluída', '03/12/2026', '12345', 'Revisão', 'Cliente X', 'CG 160', 'ABC1D23', 'Ana', 'João', '1.0', '100,00', '50,00', '150,00'],
    ];
    const osDetect = detectReportKindFromMatrix(osMatrix);
    assert.equal(osDetect.kind, 'os');
  });

  it('suporta agrupamento por vendedor, ignora títulos/subtotais/totais/cliente e lê formatos BR/Excel', () => {
    // 46357 = 2026-12-01 no serial do Excel (epoch 1899-12-30)
    const matrix = [
      ['Rodaleve — Relatório Sintético Staff'],
      ['Período: 01/12/2026 a 31/12/2026'],
      [''],
      ['Emissão', 'Doc', 'Cliente', 'Código', 'Produto', 'Qtd', 'Valor Unit.', 'Valor Total', 'Movimento'],
      ['Consultor: 0012 - Ana Costa'],
      [46357, 'NF-501', 'CLIENTE CONFIDENCIAL 1', 'CAP-01', 'Capacete Sintético Preto', '2', 'R$ 250,00', 'R$ 500,00', 'Venda Balcão'],
      ['05/12/2026', 'NF-502', 'CLIENTE CONFIDENCIAL 2', 'LUV-02', 'Luva Sintética', '1', '120,50', '120,50', 'Venda Balcão'],
      ['Subtotal Vendedor', '', '', '', '', '3', '', 'R$ 620,50', ''],
      ['Vendedor:', 'Bruno Lima'],
      ['2026-12-10', 'NF-503', 'CLIENTE CONFIDENCIAL 3', 'BOT-03', 'Bota Sintética', 1, 'R$ 400,00', 'R$ 400,00', 'Venda'],
      ['11/12/2026', 'NF-504', 'CLIENTE CONFIDENCIAL 4', 'LUV-02', 'Luva Sintética', 1, '120,50', '120,50', 'Devolução'],
      ['Total do Vendedor', '', '', '', '', '2', '', 'R$ 279,50', ''],
      ['Total Geral', '', '', '', '', '4', '', 'R$ 900,00', ''],
    ];

    const preview = parseProductSalesMatrix({
      matrix,
      category: 'staff',
      fileName: 'staff-dez-2026.xlsx',
      existingRecords: [],
    });

    assert.equal(preview.category, 'staff');
    assert.equal(preview.detectedKind, 'produtos');
    assert.equal(preview.validCount, 4);
    assert.equal(preview.newCount, 4);
    assert.equal(preview.duplicateCount, 0);
    assert.equal(preview.skippedGroupRows, 2);
    assert.ok(preview.skippedSummaryRows >= 3);
    assert.equal(preview.ignoredClientColumn, true);
    assert.equal(preview.periodStart, '2026-12-01');
    assert.equal(preview.periodEnd, '2026-12-11');
    // 500 + 120.50 + 400 - 120.50 = 900.00
    assert.equal(preview.totalValue, 900);
    assert.equal(preview.totalUnits, 5);

    // Herança de vendedor dos cabeçalhos de agrupamento
    assert.equal(preview.parsedRecords[0].consultant, 'Ana Costa');
    assert.equal(preview.parsedRecords[0].dateIso, '2026-12-01');
    assert.equal(preview.parsedRecords[1].consultant, 'Ana Costa');
    assert.equal(preview.parsedRecords[2].consultant, 'Bruno Lima');
    assert.equal(preview.parsedRecords[3].consultant, 'Bruno Lima');
    assert.equal(preview.parsedRecords[3].totalValue, -120.5);

    // Garante que nenhum dado de cliente foi gravado nos registros
    const serialized = JSON.stringify(preview.parsedRecords);
    assert.ok(!serialized.includes('CONFIDENCIAL'));
  });

  it('funciona sem colunas opcionais (unitário, documento, movimento) nas 4 categorias', () => {
    const minimalPneus = [
      ['Data', 'Vendedor', 'Produto', 'Quantidade', 'Total'],
      ['03/12/2026', 'Carlos Souza', 'Pneu Traseiro 100/90-18 Sintético', 2, 'R$ 640,00'],
    ];
    const pPneus = parseProductSalesMatrix({
      matrix: minimalPneus,
      category: 'pneus',
      fileName: 'pneus-dez-2026.xlsx',
    });
    assert.equal(pPneus.validCount, 1);
    assert.equal(pPneus.parsedRecords[0].unitPrice, null);
    assert.equal(pPneus.parsedRecords[0].documentNumber, '');
    assert.equal(pPneus.parsedRecords[0].totalValue, 640);

    const minimalProHonda = [
      ['Emissão', 'Consultor', 'Cód.', 'Descrição', 'Qtd', 'Valor Líquido'],
      ['04/12/2026', 'Ana Costa', '08234-SYN', 'Óleo Sintético 1L', 4, '196,00'],
    ];
    const pProHonda = parseProductSalesMatrix({
      matrix: minimalProHonda,
      category: 'pro_honda',
      fileName: 'pro-honda-dez-2026.xlsx',
    });
    assert.equal(pProHonda.validCount, 1);
    assert.equal(pProHonda.parsedRecords[0].category, 'pro_honda');
    assert.equal(pProHonda.parsedRecords[0].totalValue, 196);

    const minimalAcessorios = [
      ['Dt Emissão', 'Atendente', 'SKU', 'Mercadoria', 'Qtde', 'Preço Unit', 'Faturamento'],
      ['05/12/2026', 'Bruno Lima', 'AC-900', 'Bauleto Sintético 45L', 1, 'R$ 550,00', ''],
    ];
    const pAcessorios = parseProductSalesMatrix({
      matrix: minimalAcessorios,
      category: 'acessorios_honda_store',
      fileName: 'acessorios-store-dez-2026.xlsx',
    });
    assert.equal(pAcessorios.validCount, 1);
    assert.equal(pAcessorios.parsedRecords[0].totalValue, 550);
  });

  it('garante reimportação idempotente (0 novos na segunda importação, inclusive com linhas repetidas no mesmo arquivo)', () => {
    const matrix = [
      ['Data Emissão', 'Documento', 'Vendedor', 'Código', 'Descrição', 'Qtd', 'Total'],
      ['08/12/2026', 'PED-10', 'Ana Costa', 'P-01', 'Item Repetido Sintético', 1, '100,00'],
      ['08/12/2026', 'PED-10', 'Ana Costa', 'P-01', 'Item Repetido Sintético', 1, '100,00'],
      ['09/12/2026', 'PED-11', 'Bruno Lima', 'P-02', 'Item Único Sintético', 2, '250,00'],
    ];

    const first = parseProductSalesMatrix({
      matrix,
      category: 'staff',
      fileName: 'staff-a.xlsx',
      existingRecords: [],
    });
    assert.equal(first.validCount, 3);
    assert.equal(first.newCount, 3);
    assert.equal(first.internalDuplicateCount, 1);
    assert.equal(first.duplicateCount, 0);

    // Reimportando o mesmo arquivo contra o resultado mesclado -> 0 novos!
    const second = parseProductSalesMatrix({
      matrix,
      category: 'staff',
      fileName: 'staff-a.xlsx',
      existingRecords: first.mergedRecords,
    });
    assert.equal(second.validCount, 3);
    assert.equal(second.newCount, 0);
    assert.equal(second.duplicateCount, 3);

    const mergedAgain = mergeProductSalesRecords(first.mergedRecords, second.parsedRecords);
    assert.equal(mergedAgain.addedCount, 0);
    assert.equal(mergedAgain.duplicateCount, 3);
    assert.equal(mergedAgain.mergedRecords.length, 3);
  });

  it('mantém cobertura independente por categoria, respeita filtros/Mix/Top Produtos e não infla O.S./Passagens', () => {
    const allStates = createEmptyAllProductStates();
    const staffPrev = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Produto', 'Qtd', 'Total'],
        ['01/12/2026', 'Ana Costa', 'S1', 'Camisa Staff', 2, '200,00'],
        ['15/12/2026', 'Bruno Lima', 'S2', 'Boné Staff', 1, '80,00'],
      ],
      category: 'staff',
      fileName: 'staff.xlsx',
    });
    const pneusPrev = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Produto', 'Qtd', 'Total'],
        ['02/12/2026', 'Ana Costa', 'PN1', 'Pneu 90/90-19', 2, '500,00'],
      ],
      category: 'pneus',
      fileName: 'pneus.xlsx',
    });
    const proHondaPrev = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Produto', 'Qtd', 'Total'],
        ['03/12/2026', 'Bruno Lima', 'PH1', 'Pro Honda 10W30', 10, '450,00'],
      ],
      category: 'pro_honda',
      fileName: 'pro-honda.xlsx',
    });
    const acessPrev = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Produto', 'Qtd', 'Total'],
        ['04/12/2026', 'Ana Costa', 'AC1', 'Protetor Motor', 1, '320,00'],
      ],
      category: 'acessorios_honda_store',
      fileName: 'acessorios.xlsx',
    });

    allStates.staff = {
      ...allStates.staff,
      records: staffPrev.parsedRecords,
      coveredRanges: [{ start: '2026-12-01', end: '2026-12-04' }],
      lastFileName: 'staff.xlsx',
    };
    allStates.pneus = {
      ...allStates.pneus,
      records: pneusPrev.parsedRecords,
      coveredRanges: [{ start: '2026-12-01', end: '2026-12-10' }],
      lastFileName: 'pneus.xlsx',
    };
    allStates.pro_honda = {
      ...allStates.pro_honda,
      records: proHondaPrev.parsedRecords,
      coveredRanges: [{ start: '2026-12-01', end: '2026-12-10' }],
      lastFileName: 'pro-honda.xlsx',
    };
    allStates.acessorios_honda_store = {
      ...allStates.acessorios_honda_store,
      records: acessPrev.parsedRecords,
      coveredRanges: [{ start: '2026-12-01', end: '2026-12-10' }],
      lastFileName: 'acessorios.xlsx',
    };

    // Cobertura independente
    const covStaff = computeProductCategoryCoverage(allStates.staff, '2026-12-10');
    const covPneus = computeProductCategoryCoverage(allStates.pneus, '2026-12-10');
    assert.ok(covStaff.missingBusinessDays.length > 0);
    assert.equal(covPneus.missingBusinessDays.length, 0);
    assert.equal(covPneus.isUpToDate, true);

    // Cards por categoria filtrando período 01/12 a 10/12 (exclui S2 de 15/12)
    const cards = computeProductCategorySummaries(allStates, {
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-10',
    });
    assert.equal(cards.find((c) => c.category === 'staff')?.totalValue, 200);
    assert.equal(cards.find((c) => c.category === 'pneus')?.totalValue, 500);
    assert.equal(cards.find((c) => c.category === 'pro_honda')?.totalValue, 450);
    assert.equal(cards.find((c) => c.category === 'acessorios_honda_store')?.totalValue, 320);

    // Mix e Top Produtos filtrando apenas Pneus
    const allRecs = [
      ...staffPrev.parsedRecords,
      ...pneusPrev.parsedRecords,
      ...proHondaPrev.parsedRecords,
      ...acessPrev.parsedRecords,
    ];
    const pneusOnly = filterProductSaleRecords(allRecs, {
      category: 'pneus',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-31',
    });
    const mixPneus = buildProductMixMercadorias(pneusOnly, 'pneus');
    assert.equal(mixPneus.length, 1);
    assert.equal(mixPneus[0].label, 'Pneus');
    assert.equal(mixPneus[0].valor, 500);

    const topPneus = buildProductTopProdutos(pneusOnly);
    assert.equal(topPneus.length, 1);
    assert.equal(topPneus[0].categoria, 'Pneus');
    assert.equal(topPneus[0].faturamento, 500);

    // Verifica que o payload de OS permanece intacto (0 passagens, 0 vendas OS)
    const osPayload = adaptImportedRowsToRelatorioPayload([], createDefaultRelatorioFilters());
    assert.equal(osPayload.summary.passagens, 0);
    assert.equal(osPayload.summary.vendasGerais, 0);
  });

  it('aplica escopo de permissão de Consultor (aliases Microwork) e bloqueia limpeza para Consultor', async () => {
    const allStates = createEmptyAllProductStates();
    const mixed = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Produto', 'Qtd', 'Total'],
        ['02/12/2026', 'ANA COSTA SILVA', 'S1', 'Produto Ana', 1, '150,00'],
        ['02/12/2026', 'BRUNO LIMA', 'S2', 'Produto Bruno', 1, '300,00'],
      ],
      category: 'staff',
      fileName: 'staff-scope.xlsx',
    });
    allStates.staff.records = mixed.parsedRecords;

    const anaScope = buildConsultantScope({
      role: 'consultant',
      name: 'Ana Costa',
      microworkAliases: ['ANA COSTA'],
    });
    const anaCards = computeProductCategorySummaries(allStates, { consultantScope: anaScope });
    assert.equal(anaCards.find((c) => c.category === 'staff')?.totalValue, 150);
    assert.deepEqual(extractDistinctProductConsultores(allStates, anaScope), ['ANA COSTA SILVA']);

    const unlinkedScope = buildConsultantScope({
      role: 'consultant',
      name: 'Sem Vínculo',
      microworkAliases: [],
    });
    const unlinkedCards = computeProductCategorySummaries(allStates, {
      consultantScope: unlinkedScope,
    });
    assert.equal(unlinkedCards.find((c) => c.category === 'staff')?.totalValue, 0);

    const gestorScope = buildConsultantScope({ role: 'gestor', name: 'Gestor' });
    const gestorCards = computeProductCategorySummaries(allStates, {
      consultantScope: gestorScope,
    });
    assert.equal(gestorCards.find((c) => c.category === 'staff')?.totalValue, 450);

    // Consultor NÃO pode limpar base
    const clearAttempt = await clearProductCategoryBase('staff', {
      role: 'consultant',
      name: 'Ana Costa',
    });
    assert.equal(clearAttempt.ok, false);
    assert.match(clearAttempt.error || '', /Permissão negada/i);
  });

  it('compacta e decodifica chunks Firestore preservando todos os campos', () => {
    const parsed = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Doc', 'Vendedor', 'Código', 'Descrição', 'Qtd', 'Unitário', 'Total', 'Movimento'],
        ['06/12/2026', 'NF-99', 'Ana Costa', 'PH-10', 'Fluido Sintético', 3, '', '90,00', 'Venda'],
      ],
      category: 'pro_honda',
      fileName: 'pro.xlsx',
    });

    const chunks = packProductRecordsIntoChunks(parsed.parsedRecords);
    assert.equal(chunks.length, 1);
    const decoded = decodeProductRecordTuple(chunks[0].rows[0], 'pro_honda');
    assert.ok(decoded);
    assert.equal(decoded.category, 'pro_honda');
    assert.equal(decoded.dateIso, '2026-12-06');
    assert.equal(decoded.documentNumber, 'NF-99');
    assert.equal(decoded.unitPrice, null);
    assert.equal(decoded.totalValue, 90);
    assert.equal(decoded.costValue, null);
    assert.equal(decoded.profitValue, null);
  });

  it('Mix mostra apenas 4 categorias (Acessórios, Staff, Pro Honda, Pneus) e não duplica O.S.', () => {
    const osMix = [
      { key: 'pecas' as const, label: 'PEÇAS', valor: 44366.87, unidades: 120 },
      { key: 'boutique' as const, label: 'BOUTIQUE', valor: 1500, unidades: 10 },
      { key: 'acessorios_originais' as const, label: 'ACESSÓRIOS ORIGINAIS', valor: 800, unidades: 4 },
      { key: 'acessorios_nao_originais' as const, label: 'ACESSÓRIOS NÃO ORIGINAIS', valor: 250, unidades: 2 },
      { key: 'pneus' as const, label: 'PNEUS', valor: 600, unidades: 2 },
      { key: 'staff' as const, label: 'STAFF', valor: 400, unidades: 3 },
      { key: 'lubrificantes' as const, label: 'LUBRIFICANTES', valor: 900, unidades: 20 },
      { key: 'nao_classificado' as const, label: 'NÃO CLASSIFICADO', valor: 100, unidades: 1 },
    ];

    // Sem nenhum relatório de produtos importado -> fallback O.S. apenas para as 4 categorias
    // Acessórios junta originais (800) + não originais (250) = 1050
    // Lubrificantes, Peças, Boutique e Não Classificado ficam FORA
    const mixFallback = buildConsolidatedMixMercadorias({
      productRecords: [],
      osMixMercadorias: osMix,
    });
    assert.deepEqual(
      mixFallback.map((i) => i.label),
      ['Acessórios', 'Staff', 'Pro Honda', 'Pneus']
    );
    assert.equal(mixFallback.find((i) => i.label === 'Acessórios')?.valor, 1050);
    assert.equal(mixFallback.find((i) => i.label === 'Acessórios')?.unidades, 6);
    assert.equal(mixFallback.find((i) => i.label === 'Acessórios')?.source, 'os_fallback');
    assert.equal(mixFallback.find((i) => i.label === 'Pro Honda')?.valor, 0);
    assert.equal(mixFallback.find((i) => i.label === 'Pro Honda')?.source, 'sem_dados');

    // Com relatório Acessórios/Honda Store e Pro Honda importados:
    // Acessórios usa EXCLUSIVAMENTE o relatório importado (não soma 1050 da O.S. em cima!)
    const acParsed = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Descrição', 'Qtd', 'Total'],
        ['02/12/2026', 'Ana Costa', 'AC-01', 'Bauleto Honda Store', 1, '700,00'],
      ],
      category: 'acessorios_honda_store',
      fileName: 'acessorios.xlsx',
    });
    const phParsed = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Descrição', 'Qtd', 'Total'],
        ['02/12/2026', 'Bruno Lima', 'PH-01', 'Óleo Pro Honda 10W30', 5, '250,00'],
      ],
      category: 'pro_honda',
      fileName: 'pro-honda.xlsx',
    });

    const mixConsolidated = buildConsolidatedMixMercadorias({
      productRecords: [...acParsed.parsedRecords, ...phParsed.parsedRecords],
      osMixMercadorias: osMix,
    });
    assert.deepEqual(
      mixConsolidated.map((i) => i.label),
      ['Acessórios', 'Staff', 'Pro Honda', 'Pneus']
    );
    const acRow = mixConsolidated.find((i) => i.label === 'Acessórios')!;
    assert.equal(acRow.valor, 700);
    assert.equal(acRow.source, 'produtos_importados');
    const stRow = mixConsolidated.find((i) => i.label === 'Staff')!;
    assert.equal(stRow.valor, 400);
    assert.equal(stRow.source, 'os_fallback');
    const phRow = mixConsolidated.find((i) => i.label === 'Pro Honda')!;
    assert.equal(phRow.valor, 250);
    assert.equal(phRow.source, 'produtos_importados');
    const pnRow = mixConsolidated.find((i) => i.label === 'Pneus')!;
    assert.equal(pnRow.valor, 600);
    assert.equal(pnRow.source, 'os_fallback');

    // Top Produtos exclui Peças/Boutique/Lubrificantes/Não Classificado e não duplica Acessórios da O.S.
    const osTop = [
      { produto: 'Pastilha Freio', categoria: 'PEÇAS', quantidade: 10, faturamento: 900 },
      { produto: 'Jaqueta Boutique', categoria: 'BOUTIQUE', quantidade: 2, faturamento: 800 },
      { produto: 'Antena O.S.', categoria: 'ACESSÓRIOS ORIGINAIS', quantidade: 1, faturamento: 300 },
      { produto: 'Pneu O.S.', categoria: 'PNEUS', quantidade: 1, faturamento: 350 },
      { produto: 'Óleo Genérico', categoria: 'LUBRIFICANTES', quantidade: 4, faturamento: 200 },
    ];
    const topRes = buildConsolidatedTopProdutos({
      productRecords: [...acParsed.parsedRecords, ...phParsed.parsedRecords],
      osTopProdutos: osTop,
    });
    assert.equal(topRes.source, 'misto');
    assert.deepEqual(
      topRes.rows.map((r) => r.produto),
      ['AC-01 — Bauleto Honda Store', 'Pneu O.S.', 'PH-01 — Óleo Pro Honda 10W30']
    );
    assert.equal(topRes.rows[0].categoria, 'Acessórios');
  });

  it('mapeia custo/lucro/desconto/imposto (ignorando %) e marca rentabilidade Indisponível sem custo/lucro', () => {
    // 1) Staff SEM colunas de custo/lucro -> indisponível
    const staffNoCost = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Produto', 'Qtd', 'Valor Total'],
        ['02/12/2026', 'Ana Costa', 'ST-1', 'Camisa Staff', 2, '200,00'],
      ],
      category: 'staff',
      fileName: 'staff-sem-custo.xlsx',
    });
    assert.equal(staffNoCost.hasCostColumn, false);
    assert.equal(staffNoCost.hasProfitColumn, false);

    // 2) Pneus COM Custo/CMV total, Desconto e Imposto (e coluna % Margem ignorada!)
    const pneusWithCost = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Produto', 'Qtd', 'Valor Total', 'CMV', 'Desconto', 'Imposto', 'Margem %'],
        ['03/12/2026', 'Ana Costa', 'PN-1', 'Pneu 90/90-19', 2, '500,00', '350,00', '20,00', '40,00', '30,0%'],
      ],
      category: 'pneus',
      fileName: 'pneus-cmv.xlsx',
    });
    assert.equal(pneusWithCost.hasCostColumn, true);
    assert.equal(pneusWithCost.hasProfitColumn, false);
    assert.equal(pneusWithCost.totalCost, 350);
    assert.equal(pneusWithCost.totalDiscount, 20);
    assert.equal(pneusWithCost.totalTax, 40);

    // 3) Pro Honda COM Custo Unitário e Lucro explícito (diferente de Fat - CMV, como no Microwork)
    const proWithProfit = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Produto', 'Qtd', 'Valor Total', 'Custo Unitário', 'Lucro Bruto'],
        ['04/12/2026', 'Bruno Lima', 'PH-1', 'Óleo 10W30', 4, '200,00', '30,00', '60,00'],
      ],
      category: 'pro_honda',
      fileName: 'pro-lucro.xlsx',
    });
    assert.equal(proWithProfit.parsedRecords[0].costValue, 120);
    assert.equal(proWithProfit.parsedRecords[0].profitValue, 60);

    const prof = computeProductCategoryProfitability([
      ...staffNoCost.parsedRecords,
      ...pneusWithCost.parsedRecords,
      ...proWithProfit.parsedRecords,
    ]);

    const staffProf = prof.find((p) => p.label === 'Staff')!;
    assert.equal(staffProf.status, 'indisponivel');
    assert.equal(staffProf.cmv, null);
    assert.equal(staffProf.lucro, null);
    assert.equal(staffProf.rentabilidadePercent, null);

    const pneusProf = prof.find((p) => p.label === 'Pneus')!;
    assert.equal(pneusProf.status, 'calculado_cmv');
    assert.equal(pneusProf.cmv, 350);
    assert.equal(pneusProf.lucro, 150);
    assert.equal(pneusProf.desconto, 20);
    assert.equal(pneusProf.imposto, 40);
    assert.equal(pneusProf.rentabilidadePercent, 30);

    const proProf = prof.find((p) => p.label === 'Pro Honda')!;
    assert.equal(proProf.status, 'lucro_informado');
    assert.equal(proProf.cmv, 120);
    assert.equal(proProf.lucro, 60);
    assert.equal(proProf.rentabilidadePercent, 30);

    // Round-trip v2 no chunk Firestore + compatibilidade retroativa v1
    const chunksV2 = packProductRecordsIntoChunks(pneusWithCost.parsedRecords);
    const decodedV2 = decodeProductRecordTuple(chunksV2[0].rows[0], 'pneus');
    assert.ok(decodedV2);
    assert.equal(decodedV2.costValue, 350);
    assert.equal(decodedV2.discountValue, 20);
    assert.equal(decodedV2.taxValue, 40);
    assert.equal(decodedV2.profitValue, null);

    const legacyV1 = JSON.stringify([
      'prd-legacy',
      'staff||2026-12-01|ana|x|item|100.00|1.000',
      '2026-12-01',
      'Ana',
      'X',
      'Item legado',
      1,
      100,
      100,
      'Venda',
      'NF-1',
      'legado.xlsx',
    ]);
    const decodedV1 = decodeProductRecordTuple(legacyV1, 'staff');
    assert.ok(decodedV1);
    assert.equal(decodedV1.costValue, null);
    assert.equal(decodedV1.profitValue, null);
    assert.equal(decodedV1.discountValue, null);
    assert.equal(decodedV1.taxValue, null);
  });

  it('aplica regra de permissão por consultor em O.S., Mix, Top Produtos, 4 categorias, exceção de técnicos e bloqueio de ranking', () => {
    const scopeAna = buildConsultantScope({
      role: 'consultant',
      name: 'Ana Caroline',
      microworkAliases: ['Ana Caroline'],
    });
    const scopeUnlinked = buildConsultantScope({
      role: 'consultant',
      name: 'Novo Consultor',
      microworkAliases: [],
    });
    const scopeGestor = buildConsultantScope({ role: 'gestor', name: 'Gestor Teste' });
    const scopeAdmin = buildConsultantScope({ role: 'admin', name: 'Admin Teste' });

    const osRows = [
      {
        id: 'os-1',
        rowNumber: 1,
        emissao: '2026-12-05',
        numeroOs: '9001',
        tipoOs: 'REVISÃO',
        consultor: 'Ana Caroline',
        tecnico: 'Téc. Alpha',
        valorServico: 200,
        valorMercadoria: 100,
        valorTotal: 300,
        situacao: 'Concluída',
        dataEntrega: '2026-12-05',
        placa: '',
        modelo: 'CG 160',
        cliente: '',
        tmo: '1.0',
        cells: {
          consultor: 'Ana Caroline',
          tecnico: 'Téc. Alpha',
          valorServico: '200,00',
          valorMercadoria: '100,00',
          valorTotal: '300,00',
        },
      },
      {
        id: 'os-2',
        rowNumber: 2,
        emissao: '2026-12-06',
        numeroOs: '9002',
        tipoOs: 'SERVIÇO',
        consultor: 'Bruno Lima',
        tecnico: 'Téc. Beta Exclusivo',
        valorServico: 800,
        valorMercadoria: 400,
        valorTotal: 1200,
        situacao: 'Concluída',
        dataEntrega: '2026-12-06',
        placa: '',
        modelo: 'CB 500F',
        cliente: '',
        tmo: '2.0',
        cells: {
          consultor: 'Bruno Lima',
          tecnico: 'Téc. Beta Exclusivo',
          valorServico: '800,00',
          valorMercadoria: '400,00',
          valorTotal: '1200,00',
        },
      },
    ] as any[];

    const filters = {
      ...createDefaultRelatorioFilters(),
      mes: 'ALL',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-31',
      consultor: 'TODOS',
    };

    // 1) Ana Caroline (consultora vinculada) vê somente seus dados de O.S., sem ranking de consultores, mas vê TODOS os técnicos
    const anaOsRows = filterRowsByConsultantScope(osRows, scopeAna);
    const anaPayloadRaw = adaptImportedRowsToRelatorioPayload(anaOsRows, filters, {
      unscopedRowsForTecnicos: osRows,
    });
    const anaPayload = scopeRelatorioPayloadForConsultant(anaPayloadRaw, scopeAna);

    assert.equal(anaPayload.summary.passagens, 1);
    assert.equal(anaPayload.summary.vendasGerais, 300);
    assert.equal(anaPayload.summary.vendasMaoDeObra, 200);
    assert.equal(anaPayload.summary.vendasMercadorias, 100);
    assert.deepEqual(anaPayload.performanceConsultor, []);
    assert.deepEqual(anaPayload.filterOptions.consultores, ['Ana Caroline']);
    // Exceção autorizada: vê todos os técnicos (inclusive Téc. Beta Exclusivo da O.S. do Bruno)
    const tecNamesForAna = anaPayload.performanceTecnico.map((t) => t.nome).sort();
    assert.deepEqual(tecNamesForAna, ['Téc. Alpha', 'Téc. Beta Exclusivo']);
    assert.equal(resolveLockedConsultantLabel(scopeAna, ['Ana Caroline', 'Bruno Lima']), 'Ana Caroline');

    // 2) Consultor sem vínculo recebe estado vazio seguro (nunca a base toda)
    const unlinkedPayload = scopeRelatorioPayloadForConsultant(
      adaptImportedRowsToRelatorioPayload(osRows, filters),
      scopeUnlinked
    );
    assert.equal(unlinkedPayload.summary.passagens, 0);
    assert.equal(unlinkedPayload.summary.vendasGerais, 0);
    assert.deepEqual(unlinkedPayload.performanceConsultor, []);
    assert.deepEqual(unlinkedPayload.performanceTecnico, []);
    assert.deepEqual(unlinkedPayload.topProdutos, []);
    assert.deepEqual(unlinkedPayload.filterOptions.consultores, []);
    assert.equal(resolveLockedConsultantLabel(scopeUnlinked, ['Ana Caroline']), 'Sem vínculo no Microwork');

    // 3) Gestor e Admin veem tudo + Performance por Consultor completa
    for (const privScope of [scopeGestor, scopeAdmin]) {
      const privPayload = scopeRelatorioPayloadForConsultant(
        adaptImportedRowsToRelatorioPayload(osRows, filters),
        privScope
      );
      assert.equal(privPayload.summary.passagens, 2);
      assert.equal(privPayload.summary.vendasGerais, 1500);
      assert.equal(privPayload.performanceConsultor.length, 2);
      assert.equal(privPayload.performanceTecnico.length, 2);
    }

    // 4) Todas as 4 categorias de produtos (Staff, Pneus, Pro Honda, Acessórios): Ana não recebe NENHUM item de Bruno
    const allStates = createEmptyAllProductStates();
    const catInputs: Array<{ key: 'staff' | 'pneus' | 'pro_honda' | 'acessorios_honda_store'; codeA: string; codeB: string; valA: string; valB: string }> = [
      { key: 'staff', codeA: 'ST-A', codeB: 'ST-B', valA: '100,00', valB: '900,00' },
      { key: 'pneus', codeA: 'PN-A', codeB: 'PN-B', valA: '250,00', valB: '750,00' },
      { key: 'pro_honda', codeA: 'PH-A', codeB: 'PH-B', valA: '80,00', valB: '420,00' },
      { key: 'acessorios_honda_store', codeA: 'AC-A', codeB: 'AC-B', valA: '150,00', valB: '650,00' },
    ];
    for (const item of catInputs) {
      const parsed = parseProductSalesMatrix({
        matrix: [
          ['Data', 'Vendedor', 'Código', 'Produto', 'Qtd', 'Valor Total'],
          ['10/12/2026', 'Ana Caroline', item.codeA, `Item Ana ${item.key}`, 1, item.valA],
          ['10/12/2026', 'Bruno Lima', item.codeB, `Item Bruno ${item.key}`, 1, item.valB],
        ],
        category: item.key,
        fileName: `${item.key}.xlsx`,
      });
      allStates[item.key].records = parsed.parsedRecords;
    }

    // Consultor A vê exatamente os próprios totais por categoria (580,00 total)
    const anaCards = computeProductCategorySummaries(allStates, {
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-31',
      consultantScope: scopeAna,
    });
    assert.equal(anaCards.find((c) => c.category === 'staff')?.totalValue, 100);
    assert.equal(anaCards.find((c) => c.category === 'pneus')?.totalValue, 250);
    assert.equal(anaCards.find((c) => c.category === 'pro_honda')?.totalValue, 80);
    assert.equal(anaCards.find((c) => c.category === 'acessorios_honda_store')?.totalValue, 150);
    assert.deepEqual(extractDistinctProductConsultores(allStates, scopeAna), ['Ana Caroline']);

    const anaProductRecords = filterProductSaleRecords(
      Object.values(allStates).flatMap((st) => st.records),
      { dataInicial: '2026-12-01', dataFinal: '2026-12-31', consultantScope: scopeAna }
    );
    assert.equal(anaProductRecords.length, 4);
    assert.ok(anaProductRecords.every((r) => r.consultant === 'Ana Caroline'));

    const anaMix = buildConsolidatedMixMercadorias({
      productRecords: anaProductRecords,
      osMixMercadorias: anaPayload.mixMercadorias,
      selectedCategory: 'TODAS',
    });
    assert.deepEqual(
      anaMix.map((m) => m.label),
      ['Acessórios', 'Staff', 'Pro Honda', 'Pneus']
    );
    assert.equal(anaMix.find((m) => m.label === 'Acessórios')?.valor, 150);
    assert.equal(anaMix.find((m) => m.label === 'Staff')?.valor, 100);
    assert.equal(anaMix.find((m) => m.label === 'Pro Honda')?.valor, 80);
    assert.equal(anaMix.find((m) => m.label === 'Pneus')?.valor, 250);

    const anaTop = buildConsolidatedTopProdutos({
      productRecords: anaProductRecords,
      osTopProdutos: anaPayload.topProdutos,
      selectedCategory: 'TODAS',
    });
    assert.equal(anaTop.rows.length, 4);
    assert.ok(anaTop.rows.every((row) => !row.produto.includes('Bruno')));

    // Consultor sem vínculo vê ZERO em todas as 4 categorias
    const unlinkedCards = computeProductCategorySummaries(allStates, {
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-31',
      consultantScope: scopeUnlinked,
    });
    assert.ok(unlinkedCards.every((c) => c.rowCount === 0 && c.totalValue === 0));
    assert.deepEqual(extractDistinctProductConsultores(allStates, scopeUnlinked), []);

    // Gestor vê a soma completa (Ana + Bruno)
    const gestorCards = computeProductCategorySummaries(allStates, {
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-31',
      consultantScope: scopeGestor,
    });
    assert.equal(gestorCards.find((c) => c.category === 'staff')?.totalValue, 1000);
    assert.equal(gestorCards.find((c) => c.category === 'pneus')?.totalValue, 1000);
    assert.equal(gestorCards.find((c) => c.category === 'pro_honda')?.totalValue, 500);
    assert.equal(gestorCards.find((c) => c.category === 'acessorios_honda_store')?.totalValue, 800);
  });

  it('normaliza grupo "null"/vazio/"undefined"/"-" para ausência de vendedor, exibe "Sem vendedor", mantém idempotência e restringe a Gestor/Admin', () => {
    const matrixWithNullAndNamedGroups = [
      ['Rodaleve — Vendas de Produtos (Teste Sintético)'],
      ['Emissão', 'Documento', 'Vendedor', 'Código', 'Descrição', 'Qtde', 'Vlr Total', 'Movimento'],
      // Grupo sem vendedor literal "null" (formato agrupado)
      ['Vendedor: null'],
      ['02/12/2026', 'NF-701', '', 'P-NULL-1', 'Item Grupo Null 1', 1, '100,00', 'Venda'],
      ['null'],
      ['03/12/2026', 'NF-702', '', 'P-NULL-2', 'Item Grupo Bare Null 2', 2, '200,00', 'Venda'],
      // Grupo nomeado — deve resetar ao encontrar novo grupo/linha "null" ou "-"
      ['Vendedor: Ana Caroline'],
      ['04/12/2026', 'NF-703', '', 'P-ANA-1', 'Item Ana 1', 1, '350,00', 'Venda'],
      // Coluna explícita com variações de ausência (não herda Ana Caroline!)
      ['05/12/2026', 'NF-704', 'NULL', 'P-NULL-3', 'Item Coluna NULL', 1, '50,00', 'Venda'],
      ['06/12/2026', 'NF-705', 'undefined', 'P-NULL-4', 'Item Coluna Undefined', 1, '60,00', 'Venda'],
      ['07/12/2026', 'NF-706', '-', 'P-NULL-5', 'Item Coluna Hífen', 1, '40,00', 'Venda'],
    ];

    const preview = parseProductSalesMatrix({
      matrix: matrixWithNullAndNamedGroups,
      category: 'staff',
      fileName: 'staff-null-group.xlsx',
      existingRecords: [],
    });

    assert.equal(preview.validCount, 6);
    assert.equal(preview.missingSellerCount, 5);
    assert.equal(preview.newCount, 6);

    // Nenhum registro grava literal "null", "undefined" ou "-"
    const serialized = JSON.stringify(preview.parsedRecords);
    assert.ok(!/"(null|undefined|-)"/i.test(serialized));

    const nullGroupRecs = preview.parsedRecords.filter((r) => r.productCode !== 'P-ANA-1');
    assert.equal(nullGroupRecs.length, 5);
    for (const r of nullGroupRecs) {
      assert.equal(r.consultant, '');
      assert.equal(formatProductSellerDisplay(r.consultant), PRODUCT_MISSING_SELLER_LABEL);
    }

    const anaRec = preview.parsedRecords.find((r) => r.productCode === 'P-ANA-1')!;
    assert.equal(anaRec.consultant, 'Ana Caroline');
    assert.equal(formatProductSellerDisplay(anaRec.consultant), 'Ana Caroline');

    // Pack + decode Firestore e normalização de legado que tivesse 'null' gravado
    const chunks = packProductRecordsIntoChunks(preview.parsedRecords);
    const decodedNull = decodeProductRecordTuple(chunks[0].rows[0], 'staff');
    assert.ok(decodedNull);
    assert.equal(decodedNull.consultant, '');
    assert.equal(normalizeProductSellerValue('  NuLl '), '');
    assert.equal(normalizeProductSellerValue('0000 - null'), '');

    const legacyNullTuple = JSON.stringify([
      'prd-legacy-null',
      'k1',
      '2026-12-02',
      'null',
      'P-NULL-1',
      'Item Legado Null',
      1,
      100,
      100,
      'Venda',
      'NF-701',
      'old.xlsx',
    ]);
    const decodedLegacyNull = decodeProductRecordTuple(legacyNullTuple, 'staff');
    assert.equal(decodedLegacyNull?.consultant, '');

    // Chave idempotente trata 'null', 'NULL', 'undefined', '-', '' e undefined como o MESMO valor
    const baseKeyInput = {
      category: 'staff' as const,
      dateIso: '2026-12-02',
      productCode: 'P-NULL-1',
      description: 'Item Grupo Null 1',
      totalValue: 100,
      quantity: 1,
      documentNumber: 'NF-701',
    };
    const keyEmpty = buildProductSaleDedupKey({ ...baseKeyInput, consultant: '' });
    assert.equal(buildProductSaleDedupKey({ ...baseKeyInput, consultant: 'null' }), keyEmpty);
    assert.equal(buildProductSaleDedupKey({ ...baseKeyInput, consultant: 'NULL' }), keyEmpty);
    assert.equal(buildProductSaleDedupKey({ ...baseKeyInput, consultant: 'undefined' }), keyEmpty);
    assert.equal(buildProductSaleDedupKey({ ...baseKeyInput, consultant: '-' }), keyEmpty);
    assert.equal(buildProductSaleDedupKey({ ...baseKeyInput, consultant: undefined }), keyEmpty);
    assert.equal(buildProductSaleDedupKey({ ...baseKeyInput, consultant: PRODUCT_MISSING_SELLER_LABEL }), keyEmpty);

    // Reimportação substituindo grupo "null" por ausência / "-" não gera duplicidade
    const reimportMatrix = [
      ['Emissão', 'Documento', 'Vendedor', 'Código', 'Descrição', 'Qtde', 'Vlr Total', 'Movimento'],
      ['Vendedor: -'],
      ['02/12/2026', 'NF-701', '', 'P-NULL-1', 'Item Grupo Null 1', 1, '100,00', 'Venda'],
      ['03/12/2026', 'NF-702', '', 'P-NULL-2', 'Item Grupo Bare Null 2', 2, '200,00', 'Venda'],
      ['04/12/2026', 'NF-703', 'Ana Caroline', 'P-ANA-1', 'Item Ana 1', 1, '350,00', 'Venda'],
      ['05/12/2026', 'NF-704', '', 'P-NULL-3', 'Item Coluna NULL', 1, '50,00', 'Venda'],
      ['06/12/2026', 'NF-705', '', 'P-NULL-4', 'Item Coluna Undefined', 1, '60,00', 'Venda'],
      ['07/12/2026', 'NF-706', 'null', 'P-NULL-5', 'Item Coluna Hífen', 1, '40,00', 'Venda'],
    ];
    const reimportPreview = parseProductSalesMatrix({
      matrix: reimportMatrix,
      category: 'staff',
      fileName: 'staff-reimport.xlsx',
      existingRecords: preview.mergedRecords,
    });
    assert.equal(reimportPreview.newCount, 0);
    assert.equal(reimportPreview.duplicateCount, 6);

    // Permissões & opções de filtro:
    const allStates = createEmptyAllProductStates();
    allStates.staff.records = preview.mergedRecords;

    const gestorScope = buildConsultantScope({ role: 'gestor', name: 'Gestor Teste' });
    const anaScope = buildConsultantScope({
      role: 'consultant',
      name: 'Ana Caroline',
      microworkAliases: ['Ana Caroline'],
    });

    // Gestor vê "Ana Caroline" e "Sem vendedor" (nunca "null")
    const gestorOpts = extractDistinctProductConsultores(allStates, gestorScope);
    assert.deepEqual(gestorOpts, ['Ana Caroline', PRODUCT_MISSING_SELLER_LABEL]);
    assert.ok(!gestorOpts.some((opt) => opt.toLowerCase() === 'null'));

    const gestorAll = filterProductSaleRecords(preview.mergedRecords, {
      consultantScope: gestorScope,
    });
    assert.equal(gestorAll.length, 6);

    const gestorSemVendedor = filterProductSaleRecords(preview.mergedRecords, {
      consultor: PRODUCT_MISSING_SELLER_LABEL,
      consultantScope: gestorScope,
    });
    assert.equal(gestorSemVendedor.length, 5);
    assert.ok(gestorSemVendedor.every((r) => r.consultant === ''));

    // Consultor logado vê APENAS os próprios registros e NUNCA os sem vendedor / "Sem vendedor"
    const anaOpts = extractDistinctProductConsultores(allStates, anaScope);
    assert.deepEqual(anaOpts, ['Ana Caroline']);
    const anaFiltered = filterProductSaleRecords(preview.mergedRecords, {
      consultantScope: anaScope,
    });
    assert.equal(anaFiltered.length, 1);
    assert.equal(anaFiltered[0].productCode, 'P-ANA-1');

    const anaTryingMissing = filterProductSaleRecords(preview.mergedRecords, {
      consultor: PRODUCT_MISSING_SELLER_LABEL,
      consultantScope: anaScope,
    });
    assert.equal(anaTryingMissing.length, 0);
  });
});

