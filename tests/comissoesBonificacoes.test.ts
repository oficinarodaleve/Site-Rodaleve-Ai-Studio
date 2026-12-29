import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BATERIA_HONDA_CODIGOS,
  buildCanonicalConsultants,
  buildCanonicalTecnicos,
  calcularBonificacaoBateriaHonda,
  calcularBonificacoesProdutosConsultor,
  calcularBonificacoesProdutosTecnico,
  calcularLinha,
  calcularLinhaTecnico,
  calcularTaxaBateriaHonda,
  defaultComissoesConfig,
  deriveTecnicoPhotoId,
  faixaDaMeta,
  getBonificacaoRowKey,
  getMetasDoConsultor,
  getMetasDoTecnico,
  isLimpezaCapaceteText,
  isPersonExcluded,
  mergeComissoesConfig,
  metaTotalConsultor,
  rankingExtra,
  seedBonificacoes,
  seedBonificacoesTecnico,
} from '../src/utils/comissoesBonificacoes.ts';

test('faixas sem bater, batendo e 10% acima', () => {
  assert.equal(faixaDaMeta(999, 1000), 'semBater');
  assert.equal(faixaDaMeta(1000, 1000), 'batendo');
  assert.equal(faixaDaMeta(1100, 1000), 'acima10');
  assert.equal(faixaDaMeta(10, null), 'semMeta');
  assert.equal(faixaDaMeta(10, 0), 'semMeta');
});

test('defaults: salário 1621, DSR 16, extras apenas Pneus e Acessórios, técnico começando em branco', () => {
  const c = defaultComissoesConfig();
  assert.equal(c.salarioAtual, 1621);
  assert.equal(c.dsrPercentual, 16);
  assert.deepEqual(c.metasPorConsultor, {});
  assert.deepEqual(c.metasPorTecnico, {});
  assert.deepEqual(c.percentuaisPecasTecnico, { semBater: null, batendo: null, acima10: null });
  assert.deepEqual(c.percentuaisMaoObraTecnico, { semBater: null, batendo: null, acima10: null });
  assert.deepEqual(c.bonificacoesProdutosTecnico, []);
  assert.equal(c.extraPneus.meta, 2500);
  assert.equal(c.extraPneus.premio, null);
  assert.equal(c.extraAcessorios.meta, 2500);
  assert.equal(c.extraAcessorios.premio, null);
  assert.equal(c.percentuaisPecas.batendo, null);
  assert.equal('extraStaff' in c, false);
  assert.equal('extraProHonda' in c, false);
  assert.equal('salariosPorConsultor' in c, false);
  assert.equal('metaPecas' in c, false);
  assert.equal('metaMaoObra' in c, false);
});

test('mergeComissoesConfig ignora campos legados e sanitiza metas/salário por consultor e técnico', () => {
  const merged = mergeComissoesConfig({
    salarioAtual: 1800,
    salariosPorConsultor: { 'CONSULTOR A': 5000 },
    metaPecas: 99999,
    metaMaoObra: 88888,
    extraStaff: { meta: 2500, premio: 300 },
    extraProHonda: { meta: 2500, premio: 400 },
    metasPorConsultor: {
      'consultor a': { salario: 2100, metaPecas: 10000, metaMaoObra: 5000 },
      'consultor b': { salario: -10, metaPecas: 'invalido', metaMaoObra: -50 },
    },
    metasPorTecnico: {
      'tecnico 1': { salario: 1950, metaPecas: 4000, metaMaoObra: 3000 },
    },
  });
  assert.equal(merged.salarioAtual, 1800);
  assert.deepEqual(merged.metasPorConsultor['CONSULTOR A'], {
    salario: 2100,
    metaPecas: 10000,
    metaMaoObra: 5000,
  });
  assert.deepEqual(merged.metasPorConsultor['CONSULTOR B'], {
    salario: null,
    metaPecas: null,
    metaMaoObra: null,
  });
  assert.deepEqual(merged.metasPorTecnico['TECNICO 1'], {
    salario: 1950,
    metaPecas: 4000,
    metaMaoObra: 3000,
  });
  assert.equal('extraStaff' in merged, false);
  assert.equal('extraProHonda' in merged, false);
  assert.equal('salariosPorConsultor' in merged, false);
  assert.equal('metaPecas' in merged, false);
  assert.equal('metaMaoObra' in merged, false);
});

test('metaTotalConsultor soma metas e retorna null quando ambas em branco', () => {
  assert.equal(metaTotalConsultor({ metaPecas: null, metaMaoObra: null }), null);
  assert.equal(metaTotalConsultor({ metaPecas: 10000, metaMaoObra: null }), 10000);
  assert.equal(metaTotalConsultor({ metaPecas: null, metaMaoObra: 5000 }), 5000);
  assert.equal(metaTotalConsultor({ metaPecas: 10000, metaMaoObra: 5000 }), 15000);
});

test('consultor usa salário integrado no card (ou padrão 1621), metas individuais e bonificações fora do DSR', () => {
  const c = mergeComissoesConfig({
    salarioAtual: 1621,
    salariosPorConsultor: { 'CONSULTOR A': 9999 },
    metaPecas: 500,
    metaMaoObra: 500,
    percentuaisPecas: { semBater: 1, batendo: 2, acima10: 3 },
    percentuaisMaoObra: { semBater: 2, batendo: 4, acima10: 5 },
    dsrPercentual: 16,
    metasPorConsultor: {
      'CONSULTOR A': { metaPecas: 10000, metaMaoObra: 5000 },
      'CONSULTOR COM SALARIO': { salario: 2200, metaPecas: 10000, metaMaoObra: 5000 },
    },
  });

  const l = calcularLinha(
    {
      consultor: 'CONSULTOR A',
      pecas: 11000,
      maoObra: 4000,
      bonificacaoProdutos: 100,
      bonificacaoExtra: 50,
    },
    c
  );
  assert.equal(l.salario, 1621);
  assert.equal(l.salarioIndividual, null);
  assert.equal(l.metaPecas, 10000);
  assert.equal(l.metaMaoObra, 5000);
  assert.equal(l.metaTotal, 15000);
  assert.equal(l.comissoes, 330 + 80);
  assert.equal(Math.round(l.dsr! * 100) / 100, 65.6);
  assert.equal(l.total, 1621 + 410 + 150 + 65.6);
  assert.equal(l.semMeta, false);
  assert.equal(l.incompleto, false);

  const comSal = calcularLinha(
    {
      consultor: 'CONSULTOR COM SALARIO',
      pecas: 11000,
      maoObra: 4000,
      bonificacaoProdutos: 100,
      bonificacaoExtra: 50,
    },
    c
  );
  assert.equal(comSal.salario, 2200);
  assert.equal(comSal.salarioIndividual, 2200);
  assert.equal(comSal.total, 2200 + 410 + 150 + 65.6);

  // Sem meta individual: NÃO usa meta global antiga; fica semMeta / pendente.
  const semMeta = calcularLinha(
    {
      consultor: 'CONSULTOR SEM META',
      pecas: 11000,
      maoObra: 4000,
      bonificacaoProdutos: 50,
      bonificacaoExtra: 0,
    },
    c
  );
  assert.equal(semMeta.metaPecas, null);
  assert.equal(semMeta.metaMaoObra, null);
  assert.equal(semMeta.metaTotal, null);
  assert.equal(semMeta.pecasCalc.faixa, 'semMeta');
  assert.equal(semMeta.maoObraCalc.faixa, 'semMeta');
  assert.equal(semMeta.semMeta, true);
  assert.equal(semMeta.incompleto, true);
  assert.equal(semMeta.total, 1621 + 50);
});

test('técnico usa metas, salários e percentuais próprios sem assumir valores do consultor', () => {
  const c = mergeComissoesConfig({
    salarioAtual: 1621,
    dsrPercentual: 16,
    percentuaisPecas: { semBater: 1, batendo: 2, acima10: 3 },
    percentuaisMaoObra: { semBater: 2, batendo: 4, acima10: 5 },
    metasPorConsultor: {
      'TECNICO UM': { salario: 3000, metaPecas: 1000, metaMaoObra: 1000 },
    },
    metasPorTecnico: {
      'TECNICO UM': { salario: 1850, metaPecas: 5000, metaMaoObra: 4000 },
    },
  });

  // Percentuais do técnico em branco: pendente claro, NÃO assume percentual do consultor.
  const pendente = calcularLinhaTecnico(
    {
      consultor: 'TECNICO UM',
      pecas: 5500,
      maoObra: 4000,
      bonificacaoProdutos: 40,
      bonificacaoExtra: 0,
    },
    c
  );
  assert.equal(pendente.salario, 1850);
  assert.equal(pendente.metaTotal, 9000);
  assert.equal(pendente.pecasCalc.percentual, null);
  assert.equal(pendente.maoObraCalc.percentual, null);
  assert.equal(pendente.semPercentual, true);
  assert.equal(pendente.incompleto, true);
  assert.equal(pendente.comissoes, 0);
  assert.equal(pendente.dsr, 0);
  assert.equal(pendente.total, 1850 + 40);

  // Com percentuais próprios do técnico configurados: calcula normalmente e bonificação fica fora do DSR.
  const cTec = {
    ...c,
    percentuaisPecasTecnico: { semBater: 0.5, batendo: 1, acima10: 1.5 },
    percentuaisMaoObraTecnico: { semBater: 1, batendo: 2, acima10: 3 },
  };
  const calc = calcularLinhaTecnico(
    {
      consultor: 'TECNICO UM',
      pecas: 5500, // 10% acima de 5000 -> 1.5% = 82.5
      maoObra: 4000, // batendo 4000 -> 2% = 80
      bonificacaoProdutos: 100,
      bonificacaoExtra: 0,
    },
    cTec
  );
  assert.equal(calc.incompleto, false);
  assert.equal(calc.comissoes, 82.5 + 80);
  assert.equal(Math.round(calc.dsr! * 100) / 100, 26);
  assert.equal(calc.total, 1850 + 162.5 + 100 + 26);
});

test('buildCanonicalConsultants deduplica apelido e nome completo vinculados sem misturar homônimos', () => {
  const list = buildCanonicalConsultants(
    [
      { name: 'Consultor Alfa', role: 'consultant', active: true, microworkAliases: ['ALFA'] },
      { name: 'Consultor Beta', role: 'consultant', active: true, microworkAliases: ['BETA'] },
    ],
    ['ALFA', 'Consultor Alfa', 'BETA', 'Consultor Gama', 'Consultor Delta']
  );
  assert.equal(list.length, 4);
  const alfa = list.find((x) => x.label === 'Consultor Alfa');
  assert.ok(alfa);
  assert.ok(alfa!.aliases.includes('ALFA'));
  assert.ok(alfa!.aliases.includes('CONSULTOR ALFA'));

  const cfg = mergeComissoesConfig({
    metasPorConsultor: {
      ALFA: { metaPecas: 12000, metaMaoObra: 6000 },
    },
  });
  assert.deepEqual(getMetasDoConsultor(cfg, 'Consultor Alfa', alfa!.aliases), {
    salario: null,
    metaPecas: 12000,
    metaMaoObra: 6000,
  });
});

test('4 principais: ordem fixa, deduplicação por aliases (inclui gerente/admin) e demais marcados como não principais', () => {
  const list = buildCanonicalConsultants(
    [
      { name: 'Rafael Souza Sertão', role: 'admin', active: true, microworkAliases: ['RAFAEL'] },
      { name: 'Outro Consultor', role: 'consultant', active: true },
    ],
    [
      'Lázaro Victor Santos Sousa',
      'Lázaro Victor',
      'Kailane Soares de Almeida',
      'Kailane Almeida',
      'Carol',
      'Ana Caroline',
      'Rafael Sertão',
      'Rafael Souza Sertão',
      'Outro Consultor',
    ],
    { includePrimaryDefaults: true }
  );

  const primaries = list.filter((x) => x.isPrimary);
  const others = list.filter((x) => !x.isPrimary);

  assert.deepEqual(
    primaries.map((x) => x.label),
    ['Lázaro Victor', 'Kailane Almeida', 'Ana Caroline', 'Rafael Sertão']
  );
  assert.deepEqual(
    others.map((x) => x.label),
    ['Outro Consultor']
  );

  const cfg = mergeComissoesConfig({
    metasPorConsultor: {
      CAROL: { metaPecas: 8000, metaMaoObra: 4000 },
      'RAFAEL SOUZA SERTAO': { metaPecas: 9000, metaMaoObra: 3000 },
      'OUTRO CONSULTOR': { metaPecas: 5000, metaMaoObra: 2000 },
    },
  });
  assert.deepEqual(getMetasDoConsultor(cfg, 'Ana Caroline'), {
    salario: null,
    metaPecas: 8000,
    metaMaoObra: 4000,
  });
  assert.deepEqual(getMetasDoConsultor(cfg, 'Rafael Sertão'), {
    salario: null,
    metaPecas: 9000,
    metaMaoObra: 3000,
  });
  assert.deepEqual(getMetasDoConsultor(cfg, 'Outro Consultor'), {
    salario: null,
    metaPecas: 5000,
    metaMaoObra: 2000,
  });
});

test('buildCanonicalTecnicos deduplica técnicos e reconhece cargos técnicos da equipe', () => {
  const list = buildCanonicalTecnicos(
    [{ name: 'Técnico Alfa', jobTitle: 'Mecânico', active: true, microworkAliases: ['TECALFA'] }],
    ['TECALFA', 'Técnico Alfa', 'Técnico Beta']
  );
  assert.equal(list.length, 2);
  const cfg = mergeComissoesConfig({
    metasPorTecnico: {
      TECALFA: { salario: 1900, metaPecas: 2000, metaMaoObra: 3000 },
    },
  });
  assert.deepEqual(getMetasDoTecnico(cfg, 'Técnico Alfa', list[0].aliases), {
    salario: 1900,
    metaPecas: 2000,
    metaMaoObra: 3000,
  });
});

test('extra só maior apto; abaixo da meta não ganha; empate não atribui', () => {
  const r = rankingExtra(
    [
      { consultor: 'A', valor: 3000 },
      { consultor: 'B', valor: 2600 },
      { consultor: 'C', valor: 2499 },
    ],
    { meta: 2500, premio: null }
  );
  assert.equal(r.vencedor, 'A');
  assert.equal(r.aptos.length, 2);
  const e = rankingExtra(
    [
      { consultor: 'A', valor: 3000 },
      { consultor: 'B', valor: 3000 },
    ],
    { meta: 2500, premio: 100 }
  );
  assert.equal(e.vencedor, null);
  assert.equal(e.empate, true);
});

test('seed Staff + padrões da reunião (consultor e técnico) sem sobrescrever valores salvos', () => {
  const produtos = [
    { category: 'staff', productCode: 'STAFF1', description: 'Linha Staff' },
    { category: 'pneus', productCode: '06155LUB015', description: 'Desc existente' },
    { category: 'staff', productCode: '10000050051', description: 'Graxa Silicone Sache 5G' },
  ];
  const s = seedBonificacoes([], produtos);
  const byCode = (code: string) => s.find((x) => x.codigo === code);

  // Padrões da reunião — consultor
  assert.equal(byCode('1000040100')?.valor, 4); // Redutor de Atrito
  assert.equal(byCode('1000034100')?.valor, 4); // Limpa Bico
  assert.equal(byCode('1000019824')?.valor, 3.5); // Kit Revisão
  assert.equal(byCode('1000019131')?.valor, 5); // Kit Cristalizador
  assert.equal(byCode('1000029101')?.valor, 5); // Neutralizador
  assert.equal(byCode('1000107110')?.valor, 3); // Repara Pneu (era 5)
  assert.equal(byCode('06155LUB015')?.valor, 3); // Kit Limpeza e Lubrificação
  assert.equal(byCode('06155LUB015')?.descricao, 'Desc existente');

  // Limpeza Capacete (sem código) — R$ 2 só para consultor
  const limpeza = s.find((x) => !x.codigo && isLimpezaCapaceteText(x.descricao));
  assert.ok(limpeza, 'Limpeza Capacete sem código deve existir nos padrões do consultor');
  assert.equal(limpeza?.valor, 2);

  // 3 códigos de Bateria Honda presentes com valor null (sem dupla contagem)
  for (const batCode of BATERIA_HONDA_CODIGOS) {
    assert.equal(byCode(batCode)?.valor, null);
  }

  // Produtos sem padrão da reunião (STAFF1 e Graxa de Silicone) ficam em branco (null)
  assert.equal(byCode('STAFF1')?.valor, null);
  assert.equal(byCode('10000050051')?.valor, null);

  // Mesclar sem sobrescrever valores já salvos na nuvem
  const sSalvo = seedBonificacoes(
    [
      { codigo: '1000107110', descricao: 'Repara Pneu Moto 110ML', valor: 5 },
      { codigo: '10000050051', descricao: 'Graxa Silicone Sache 5G', valor: 7 },
      { codigo: '', descricao: 'Limpeza de Capacete', valor: 4 },
    ],
    produtos
  );
  assert.equal(sSalvo.find((x) => x.codigo === '1000107110')?.valor, 5);
  assert.equal(sSalvo.find((x) => x.codigo === '10000050051')?.valor, 7);
  const limpezasSalvas = sSalvo.filter((x) => !x.codigo && isLimpezaCapaceteText(x.descricao));
  assert.equal(limpezasSalvas.length, 1, 'Não deve duplicar Limpeza Capacete sem código');
  assert.equal(limpezasSalvas[0]?.valor, 4);

  // Tabela do técnico: padrões próprios (Redutor 2, Limpa Bico 2, Kit Revisão 1,50); demais em branco
  // Sem copiar valores do consultor, sem Bateria Honda e sem Limpeza Capacete.
  const consultorComValores = [
    { codigo: 'STAFF1', descricao: 'Linha Staff', valor: 25 },
    { codigo: '06155LUB015', descricao: 'Desc existente', valor: 10 },
    { codigo: '1000019131', descricao: 'Kit Cristalizador Viseira', valor: 5 },
    { codigo: '', descricao: 'Limpeza Capacete', valor: 2 },
  ];
  const tecSeed = seedBonificacoesTecnico(
    [
      { codigo: 'STAFF1', descricao: 'Linha Staff', valor: 8 },
      { codigo: '1000040100', descricao: 'Redutor Atrito Moto 10ML', valor: 9 },
    ],
    produtos,
    consultorComValores
  );
  assert.equal(tecSeed.find((x) => x.codigo === 'STAFF1')?.valor, 8);
  assert.equal(tecSeed.find((x) => x.codigo === '1000040100')?.valor, 9); // salvo não sobrescrito
  assert.equal(tecSeed.find((x) => x.codigo === '1000034100')?.valor, 2); // padrão técnico
  assert.equal(tecSeed.find((x) => x.codigo === '1000019824')?.valor, 1.5); // padrão técnico
  assert.equal(tecSeed.find((x) => x.codigo === '06155LUB015')?.valor, null); // não copia consultor
  assert.equal(tecSeed.find((x) => x.codigo === '1000019131')?.valor, null); // não copia consultor
  for (const batCode of BATERIA_HONDA_CODIGOS) {
    assert.equal(tecSeed.find((x) => x.codigo === batCode), undefined);
  }
  assert.equal(
    tecSeed.find((x) => !x.codigo && isLimpezaCapaceteText(x.descricao)),
    undefined
  );
});

test('Bateria Honda — R$ 5,00 fixo (9→45, 10→50, 15→75, 16→80) sem dupla contagem e técnico não recebe', () => {
  assert.equal(calcularTaxaBateriaHonda(0), 0);
  assert.equal(calcularTaxaBateriaHonda(9), 5);
  assert.equal(calcularTaxaBateriaHonda(10), 5);
  assert.equal(calcularTaxaBateriaHonda(15), 5);
  assert.equal(calcularTaxaBateriaHonda(16), 5);

  assert.equal(calcularBonificacaoBateriaHonda(9).total, 45);
  assert.equal(calcularBonificacaoBateriaHonda(10).total, 50);
  assert.equal(calcularBonificacaoBateriaHonda(15).total, 75);
  assert.equal(calcularBonificacaoBateriaHonda(16).total, 80);

  // Soma os 3 códigos juntos no mês, mesmo se houver valor fixo na tabela (sem dupla contagem).
  const tabelaComValorFixoIncorreto = [
    { codigo: '31500KRMB26', descricao: 'Bateria 1', valor: 10 },
    { codigo: 'R315AKRMM10', descricao: 'Bateria 2', valor: 10 },
    { codigo: '31500GFP906', descricao: 'Bateria 3', valor: 10 },
  ];
  const vendas15 = [
    { consultant: 'Rafael', productCode: '31500KRMB26', quantity: 5 },
    { consultant: 'Rafael', productCode: 'R315AKRMM10', quantity: 6 },
    { consultant: 'Rafael', productCode: '31500GFP906', quantity: 4 },
  ];
  const res15 = calcularBonificacoesProdutosConsultor(
    tabelaComValorFixoIncorreto,
    vendas15,
    () => true
  );
  assert.equal(res15.reduce((s, x) => s + x.total, 0), 75);
  const linhaBat15 = res15.find((x) => x.isFaixaBateria);
  assert.equal(linhaBat15?.qtd, 15);
  assert.equal(linhaBat15?.valor, 5);
  assert.equal(linhaBat15?.total, 75);

  const vendas16 = [...vendas15, { consultant: 'Rafael', productCode: '31500GFP906', quantity: 1 }];
  const res16 = calcularBonificacoesProdutosConsultor(
    tabelaComValorFixoIncorreto,
    vendas16,
    () => true
  );
  assert.equal(res16.reduce((s, x) => s + x.total, 0), 80);

  // Técnico nunca recebe bonificação de bateria mesmo se a linha existir com valor.
  const resTec = calcularBonificacoesProdutosTecnico(
    tabelaComValorFixoIncorreto,
    vendas16,
    () => 1
  );
  assert.equal(resTec.reduce((s, x) => s + x.total, 0), 0);
});

test('Limpeza Capacete sem código persiste, deduplica por descrição e casa ignorando acentos/caixa', () => {
  const merged = mergeComissoesConfig({
    bonificacoesProdutos: [
      { codigo: '', descricao: '  Limpeza Capacete  ', valor: 2 },
    ],
  });
  assert.equal(merged.bonificacoesProdutos.length, 1);
  assert.equal(merged.bonificacoesProdutos[0].codigo, '');
  assert.equal(merged.bonificacoesProdutos[0].descricao, 'Limpeza Capacete');
  assert.equal(merged.bonificacoesProdutos[0].valor, 2);

  assert.equal(
    getBonificacaoRowKey({ codigo: '', descricao: 'Limpeza de Capacéte' }),
    getBonificacaoRowKey({ codigo: '', descricao: 'LIMPEZA DE CAPACETE' })
  );

  const seeded = seedBonificacoes(
    [
      { codigo: '', descricao: 'Limpeza Capacete', valor: 2 },
      { codigo: '', descricao: 'LIMPEZA CAPACETE', valor: 2 },
    ],
    []
  );
  assert.equal(
    seeded.filter((x) => !x.codigo && isLimpezaCapaceteText(x.descricao)).length,
    1
  );

  const vendas = [
    { consultant: 'Ana', productCode: '9999', description: 'Limpeza de Capacéte Premium', quantity: 3 },
    { consultant: 'Ana', productCode: '8888', description: 'LIMPEZA CAPACETE', quantity: 2 },
    { consultant: 'Ana', productCode: '7777', description: 'Limpeza de Motor', quantity: 4 },
  ];
  const resCons = calcularBonificacoesProdutosConsultor(seeded, vendas, () => true);
  const itemLimpeza = resCons.find((x) => !x.codigo && isLimpezaCapaceteText(x.descricao));
  assert.equal(itemLimpeza?.qtd, 5);
  assert.equal(itemLimpeza?.total, 10);

  // Técnico não recebe Limpeza Capacete
  const resTec = calcularBonificacoesProdutosTecnico(
    [{ codigo: '', descricao: 'Limpeza Capacete', valor: 2 }],
    vendas,
    () => 1
  );
  assert.equal(resTec.reduce((s, x) => s + x.total, 0), 0);
});

test('firestore.rules permite todos os campos atuais de comissoes_bonificacoes apenas para gestor/admin', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const start = rules.indexOf("configId == 'comissoes_bonificacoes'");
  assert.ok(start > -1, 'Bloco comissoes_bonificacoes deve existir em firestore.rules');
  const block = rules.slice(start, rules.indexOf('updatedAt is string)', start) + 30);

  const requiredAllowedKeys = [
    'configId',
    'salarioAtual',
    'metasPorConsultor',
    'metasPorTecnico',
    'consultoresAdicionados',
    'tecnicosAdicionados',
    'consultoresExcluidos',
    'tecnicosExcluidos',
    'percentuaisPecas',
    'percentuaisMaoObra',
    'percentuaisPecasTecnico',
    'percentuaisMaoObraTecnico',
    'dsrPercentual',
    'bonificacoesProdutos',
    'bonificacoesProdutosTecnico',
    'extraPneus',
    'extraAcessorios',
    'extraStaff',
    'extraProHonda',
    'updatedByUid',
    'updatedByName',
    'updatedAt',
  ];
  for (const key of requiredAllowedKeys) {
    assert.ok(block.includes(`'${key}'`), `Chave '${key}' ausente no validator de firestore.rules`);
  }

  const matchStart = rules.indexOf('match /internal_config/{configId}');
  assert.ok(matchStart > -1);
  const matchBlock = rules.slice(matchStart, rules.indexOf('}', matchStart + 40));
  assert.match(matchBlock, /allow create, update: if isGestorOrAdmin\(\)/);

  const photoMatchStart = rules.indexOf('match /internal_tecnico_photos/{photoId}');
  assert.ok(photoMatchStart > -1, 'Bloco internal_tecnico_photos deve existir em firestore.rules');
  const photoMatchBlock = rules.slice(photoMatchStart, rules.indexOf('}', photoMatchStart + 40));
  assert.match(photoMatchBlock, /allow get: if isAuthorizedStaff\(\)/);
  assert.match(photoMatchBlock, /allow list: if isAuthorizedStaff\(\)/);
  assert.match(photoMatchBlock, /allow create, update: if isGestorOrAdmin\(\)/);
  assert.match(photoMatchBlock, /allow delete: if isValidId\(photoId\) && isGestorOrAdmin\(\)/);
});

test('listas de adicionados/excluídos e deriveTecnicoPhotoId funcionam sem apagar histórico', () => {
  const merged = mergeComissoesConfig({
    consultoresAdicionados: ['  Maria Souza ', 'maria souza', ''],
    tecnicosAdicionados: ['João Silva'],
    consultoresExcluidos: ['ana caroline', 'ANA CAROLINE'],
    tecnicosExcluidos: ['tecnico antigo'],
  });
  assert.deepEqual(merged.consultoresAdicionados, ['Maria Souza']);
  assert.deepEqual(merged.tecnicosAdicionados, ['João Silva']);
  assert.deepEqual(merged.consultoresExcluidos, ['ANA CAROLINE']);
  assert.deepEqual(merged.tecnicosExcluidos, ['TECNICO ANTIGO']);

  assert.equal(
    isPersonExcluded({ key: 'ANA CAROLINE', aliases: ['ANA CAROLINE', 'CAROL'] }, merged.consultoresExcluidos),
    true
  );
  assert.equal(
    isPersonExcluded({ key: 'CAROL', aliases: ['ANA CAROLINE', 'CAROL'] }, merged.consultoresExcluidos),
    true
  );
  assert.equal(
    isPersonExcluded({ key: 'LAZARO VICTOR', aliases: ['LAZARO VICTOR'] }, merged.consultoresExcluidos),
    false
  );

  const photoId = deriveTecnicoPhotoId('José Ávila Jr.');
  assert.match(photoId, /^[a-zA-Z0-9_\-]+$/);
  assert.equal(photoId, 'tec_jose_avila_jr');
  assert.equal(deriveTecnicoPhotoId(''), 'tec_sem_nome');
});
