import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  getBoxTipoFilterOptions,
  getCurrentMonthRangeIso,
  getCurrentWeekRangeIso,
  isHiddenBoxSpecialOrder,
  isInternaOrder,
  isOrderInBoxPeriod,
  isSeminovoOrder,
} from '../src/utils/boxNormalize.ts';
import { buildConsultantScope } from '../src/utils/consultantScope.ts';
import {
  PRODUCT_MISSING_SELLER_LABEL,
  buildProductCategoryDetailItems,
  computeProductCategorySummaries,
  createEmptyAllProductStates,
  parseProductSalesMatrix,
} from '../src/utils/relatorioProductSales.ts';

const ROOT = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Ajustes consolidados do Gestor (dados sintéticos)', () => {
  it('1) painel compartilhado de importação vem recolhido por padrão em Box, Seguradoras e Relatórios com Expandir/Recolher, aria-expanded e resumo compacto', () => {
    const importPanel = readSrc('src/components/internal/LocalExcelImportSection.tsx');
    assert.match(importPanel, /defaultExpanded\s*=\s*false/);
    assert.match(importPanel, /useState\(defaultExpanded\)/);
    assert.match(importPanel, /setPanelExpanded\(defaultExpanded\)/);
    assert.match(importPanel, /aria-expanded=\{panelExpanded\}/);
    assert.match(importPanel, /Expandir/);
    assert.match(importPanel, /Recolher/);

    // Selo de nuvem e resumo compacto ficam FORA do bloco {panelExpanded && (...)}
    const expandedIdx = importPanel.indexOf('{panelExpanded && (\n        <div id={panelContentId}');
    assert.ok(expandedIdx > 0, 'Deve existir bloco condicional panelExpanded');
    const beforeExpanded = importPanel.slice(0, expandedIdx);
    assert.match(beforeExpanded, /renderCloudBadge\(\)/);
    assert.match(beforeExpanded, /compactCoverageSummary/);
    assert.match(beforeExpanded, /Cobertura:/);

    // Controles pesados de importação ficam DENTRO do bloco expandido
    const afterExpanded = importPanel.slice(expandedIdx);
    assert.match(afterExpanded, /Confirmar período coberto/);

    // As 3 abas usam defaultExpanded={false}
    for (const file of [
      'src/components/box/BoxPage.tsx',
      'src/components/admin/TabSeguradoras.tsx',
      'src/components/relatorio/RelatorioPage.tsx',
    ]) {
      const code = readSrc(file);
      assert.match(code, /<LocalExcelImportSection[\s\S]*?defaultExpanded=\{false\}/);
    }
  });

  it('2a) Box inicia em Hoje e Semana (seg-dom) / Mês filtram corretamente', () => {
    // 2026-12-24 é quinta-feira -> semana seg 21/12 a dom 27/12
    assert.deepEqual(getCurrentWeekRangeIso('2026-12-24'), {
      start: '2026-12-21',
      end: '2026-12-27',
    });
    // Domingo 2026-12-27 continua na mesma semana seg 21/12 a dom 27/12
    assert.deepEqual(getCurrentWeekRangeIso('2026-12-27'), {
      start: '2026-12-21',
      end: '2026-12-27',
    });
    // Segunda 2026-12-28 inicia próxima semana seg 28/12 a dom 03/01/2027
    assert.deepEqual(getCurrentWeekRangeIso('2026-12-28'), {
      start: '2026-12-28',
      end: '2027-01-03',
    });

    // Mês corrente (inclusive ano bissexto e não bissexto)
    assert.deepEqual(getCurrentMonthRangeIso('2026-12-24'), {
      start: '2026-12-01',
      end: '2026-12-31',
    });
    assert.deepEqual(getCurrentMonthRangeIso('2024-02-10'), {
      start: '2024-02-01',
      end: '2024-02-29',
    });
    assert.deepEqual(getCurrentMonthRangeIso('2026-02-10'), {
      start: '2026-02-01',
      end: '2026-02-28',
    });

    const today = '2026-12-24';
    assert.equal(isOrderInBoxPeriod('2026-12-24', 'single', today, today), true);
    assert.equal(isOrderInBoxPeriod('2026-12-23', 'single', today, today), false);

    assert.equal(isOrderInBoxPeriod('2026-12-21', 'week', today, today), true);
    assert.equal(isOrderInBoxPeriod('2026-12-27', 'week', today, today), true);
    assert.equal(isOrderInBoxPeriod('2026-12-20', 'week', today, today), false);
    assert.equal(isOrderInBoxPeriod('2026-12-28', 'week', today, today), false);

    assert.equal(isOrderInBoxPeriod('2026-12-01', 'month', today, today), true);
    assert.equal(isOrderInBoxPeriod('2026-12-31', 'month', today, today), true);
    assert.equal(isOrderInBoxPeriod('2026-11-30', 'month', today, today), false);
    assert.equal(isOrderInBoxPeriod('2027-01-01', 'month', today, today), false);

    assert.equal(isOrderInBoxPeriod('2026-08-01', 'all', today, today), true);

    // Contrato de UI do BoxPage
    const boxCode = readSrc('src/components/box/BoxPage.tsx');
    assert.match(boxCode, /useState<BoxDateFilterMode>\("single"\)/);
    assert.match(boxCode, />\s*Hoje\s*</);
    assert.match(boxCode, />\s*Semana\s*</);
    assert.match(boxCode, />\s*Mês\s*</);
    assert.match(boxCode, /activePeriodLabel/);
  });

  it('2b) Box oculta revisões de garantia, internas e manutenção de seminovos por padrão até marcar a caixa', () => {
    const revisaoNormal = { tipo: 'Revisão 1000km', solicitacao: 'Primeira revisão' };
    const servicoNormal = { tipo: 'Serviço Oficina', solicitacao: 'Troca de alternador' };
    const garantiaTipo = { tipo: 'Revisão de Garantia', solicitacao: '' };
    const garantiaMaiuscula = { tipo: 'GARANTIA HONDA', solicitacao: '' };
    const internaTipo = { tipo: 'O.S. Interna', solicitacao: '' };
    const internoVariacao = { tipo: 'SERVIÇO INTERNO', solicitacao: '' };
    const seminovoTipo = { tipo: 'Manutenção de Seminovos', solicitacao: '' };
    const seminovoHifen = { tipo: 'Semi-novo', solicitacao: '' };
    const seminovoSolicSemTipo = { tipo: '—', solicitacao: 'Preparação de seminovos' };
    const internaSolicSemTipo = { tipo: '', solicitacao: 'OS Interna loja' };

    assert.equal(isHiddenBoxSpecialOrder(revisaoNormal), false);
    assert.equal(isHiddenBoxSpecialOrder(servicoNormal), false);

    assert.equal(isHiddenBoxSpecialOrder(garantiaTipo), true);
    assert.equal(isHiddenBoxSpecialOrder(garantiaMaiuscula), true);
    assert.equal(isInternaOrder(internaTipo), true);
    assert.equal(isInternaOrder(internoVariacao), true);
    assert.equal(isInternaOrder(internaSolicSemTipo), true);
    assert.equal(isSeminovoOrder(seminovoTipo), true);
    assert.equal(isSeminovoOrder(seminovoHifen), true);
    assert.equal(isSeminovoOrder(seminovoSolicSemTipo), true);
    assert.equal(isHiddenBoxSpecialOrder(seminovoHifen), true);

    // Sem falso positivo em "alternador" ou "internet"
    assert.equal(isInternaOrder({ tipo: 'Serviço Internet', solicitacao: 'Teste' }), false);

    // Quando ocultos, Garantia (0) não aparece no dropdown ao passar includeZeroGarantia: false
    const hiddenOpts = getBoxTipoFilterOptions([revisaoNormal, servicoNormal], {
      includeZeroGarantia: false,
    });
    assert.ok(!hiddenOpts.some((opt) => opt.value === 'GARANTIA'));
    assert.equal(hiddenOpts.length, 2);

    // Contrato de UI do checkbox
    const boxCode = readSrc('src/components/box/BoxPage.tsx');
    assert.match(boxCode, /useState\(false\)/);
    assert.match(
      boxCode,
      /Mostrar revisões de garantia, internas e manutenção de seminovos/
    );
  });

  it('3) Relatórios / Vendas de Produtos — detalhe por categoria agrupa código+descrição, confere com card e respeita período/consultor/permissões', () => {
    const allStates = createEmptyAllProductStates();

    const staffParsed = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Descrição', 'Qtd', 'Valor Total'],
        ['05/12/2026', 'Ana Caroline', 'ST-10', 'Jaqueta Teste Preto', 1, '300,00'],
        ['08/12/2026', 'Ana Caroline', 'st-10', 'JAQUETA TESTE PRETO', 2, '600,00'],
        ['09/12/2026', 'Bruno Lima', 'ST-20', 'Capacete Teste', 1, '500,00'],
        ['10/12/2026', 'null', 'ST-30', 'Luva Sem Vendedor', 1, '120,00'],
        // Fora do período 01/12 a 15/12
        ['22/12/2026', 'Ana Caroline', 'ST-10', 'Jaqueta Teste Preto', 1, '300,00'],
      ],
      category: 'staff',
      fileName: 'staff-sintetico.xlsx',
    });

    const pneusParsed = parseProductSalesMatrix({
      matrix: [
        ['Data', 'Vendedor', 'Código', 'Descrição', 'Qtd', 'Valor Total'],
        ['06/12/2026', 'Ana Caroline', 'PN-01', 'Pneu 90/90-19 Sintético', 2, '520,00'],
        ['07/12/2026', 'Bruno Lima', 'PN-01', 'Pneu 90/90-19 Sintético', 1, '260,00'],
        ['11/12/2026', '-', 'PN-02', 'Pneu Traseiro Sem Vendedor', 1, '340,00'],
      ],
      category: 'pneus',
      fileName: 'pneus-sintetico.xlsx',
    });

    allStates.staff.records = staffParsed.parsedRecords;
    allStates.pneus.records = pneusParsed.parsedRecords;

    const allRecords = [...staffParsed.parsedRecords, ...pneusParsed.parsedRecords];
    const gestorScope = buildConsultantScope({ role: 'gestor', name: 'Gestor Teste' });
    const anaScope = buildConsultantScope({
      role: 'consultant',
      name: 'Ana Caroline',
      microworkAliases: ['Ana Caroline'],
    });
    const unlinkedScope = buildConsultantScope({
      role: 'consultant',
      name: 'Consultor Sem Vínculo',
      microworkAliases: [],
    });

    // Gestor — Staff no período 01/12 a 15/12 bate EXATO com card (900 + 500 + 120 = 1520, 5 un.)
    const gestorCards = computeProductCategorySummaries(allStates, {
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-15',
      consultantScope: gestorScope,
    });
    const staffCardGestor = gestorCards.find((c) => c.category === 'staff')!;
    const staffDetailGestor = buildProductCategoryDetailItems(allRecords, {
      category: 'staff',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-15',
      consultantScope: gestorScope,
    });
    assert.equal(staffDetailGestor.totalValue, staffCardGestor.totalValue);
    assert.equal(staffDetailGestor.totalQuantity, staffCardGestor.totalUnits);
    assert.equal(staffDetailGestor.items.length, 3);
    assert.equal(staffDetailGestor.items[0].productCode, 'ST-10');
    assert.equal(staffDetailGestor.items[0].quantity, 3);
    assert.equal(staffDetailGestor.items[0].totalValue, 900);

    // Gestor — filtrando apenas "Sem vendedor" em Staff vê só ST-30
    const staffSemVendedor = buildProductCategoryDetailItems(allRecords, {
      category: 'staff',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-15',
      consultor: PRODUCT_MISSING_SELLER_LABEL,
      consultantScope: gestorScope,
    });
    assert.equal(staffSemVendedor.items.length, 1);
    assert.equal(staffSemVendedor.items[0].productCode, 'ST-30');
    assert.equal(staffSemVendedor.totalValue, 120);

    // Gestor — Pneus no período 01/12 a 15/12 (agrupou Ana + Bruno em PN-01: 3 un. / 780)
    const pneusCardGestor = gestorCards.find((c) => c.category === 'pneus')!;
    const pneusDetailGestor = buildProductCategoryDetailItems(allRecords, {
      category: 'pneus',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-15',
      consultantScope: gestorScope,
    });
    assert.equal(pneusDetailGestor.totalValue, pneusCardGestor.totalValue);
    assert.equal(pneusDetailGestor.totalQuantity, pneusCardGestor.totalUnits);
    assert.equal(pneusDetailGestor.items.length, 2);
    const pn01 = pneusDetailGestor.items.find((i) => i.productCode === 'PN-01')!;
    assert.equal(pn01.quantity, 3);
    assert.equal(pn01.totalValue, 780);

    // Consultora Ana Caroline — vê APENAS seus próprios itens (sem Bruno e sem "Sem vendedor")
    const anaCards = computeProductCategorySummaries(allStates, {
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-15',
      consultantScope: anaScope,
    });
    const anaStaffCard = anaCards.find((c) => c.category === 'staff')!;
    const anaStaffDetail = buildProductCategoryDetailItems(allRecords, {
      category: 'staff',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-15',
      consultantScope: anaScope,
    });
    assert.equal(anaStaffDetail.totalValue, anaStaffCard.totalValue);
    assert.equal(anaStaffDetail.totalQuantity, 3);
    assert.equal(anaStaffDetail.totalValue, 900);
    assert.equal(anaStaffDetail.items.length, 1);
    assert.equal(anaStaffDetail.items[0].productCode, 'ST-10');

    const anaPneusDetail = buildProductCategoryDetailItems(allRecords, {
      category: 'pneus',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-15',
      consultantScope: anaScope,
    });
    assert.equal(anaPneusDetail.items.length, 1);
    assert.equal(anaPneusDetail.totalQuantity, 2);
    assert.equal(anaPneusDetail.totalValue, 520);

    // Consultor tentando filtrar "Sem vendedor" -> 0 itens
    const anaMissingAttempt = buildProductCategoryDetailItems(allRecords, {
      category: 'staff',
      consultor: PRODUCT_MISSING_SELLER_LABEL,
      consultantScope: anaScope,
    });
    assert.equal(anaMissingAttempt.items.length, 0);
    assert.equal(anaMissingAttempt.totalValue, 0);

    // Consultor sem vínculo -> vazio
    const unlinkedDetail = buildProductCategoryDetailItems(allRecords, {
      category: 'staff',
      consultantScope: unlinkedScope,
    });
    assert.equal(unlinkedDetail.items.length, 0);
    assert.equal(unlinkedDetail.totalValue, 0);

    // Categoria sem vendas no período -> estado vazio
    const proHondaEmpty = buildProductCategoryDetailItems(allRecords, {
      category: 'pro_honda',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-15',
      consultantScope: gestorScope,
    });
    assert.equal(proHondaEmpty.items.length, 0);
    assert.equal(proHondaEmpty.totalValue, 0);

    // Contrato de UI do RelatorioPage
    const relCode = readSrc('src/components/relatorio/RelatorioPage.tsx');
    assert.match(relCode, /id="vendas-produtos-detalhe"/);
    assert.match(relCode, /Fechar detalhe/);
    assert.match(relCode, /Itens vendidos — \{activeCategoryDetail\.label\}/);
  });
});
