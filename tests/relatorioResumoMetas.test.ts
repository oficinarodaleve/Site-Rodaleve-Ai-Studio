import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { somaMetasOficina } from '../src/components/relatorio/MetaProgresso.tsx';

test('somaMetasOficina sums MO, peças, and total across configured consultants and ignores empty entries', () => {
  const result = somaMetasOficina({
    'ANA CAROLINE': { metaMaoObra: 10000, metaPecas: 20000 },
    'KAILANE ALMEIDA': { metaMaoObra: 8000, metaPecas: 15000 },
    'RAFAEL SERTAO': { metaMaoObra: 12000, metaPecas: 25000 },
    'LAZARO VICTOR': { metaMaoObra: 0, metaPecas: 0 },
  });

  assert.equal(result.consultores, 3);
  assert.equal(result.metaMaoObra, 30000);
  assert.equal(result.metaPecas, 60000);
  assert.equal(result.metaTotal, 90000);
});

test('RelatorioPage renders 4+3 summary blocks with MetaProgresso, removes sales bars and duplicate Meta da oficina block', () => {
  const relatorioSrc = fs.readFileSync(
    path.resolve('src/components/relatorio/RelatorioPage.tsx'),
    'utf8'
  );
  const summarySrc = fs.readFileSync(
    path.resolve('src/components/dashboard/PremiumDashboardSummary.tsx'),
    'utf8'
  );

  // 4+3 layout via cardRows in exact order
  assert.match(relatorioSrc, /cardRows=\{\[/);
  const passagensIdx = relatorioSrc.indexOf('label: "Passagens"');
  const ticketIdx = relatorioSrc.indexOf('label: "Ticket por Passagem"');
  const servicoIdx = relatorioSrc.indexOf('label: "Serviço"');
  const revisoesIdx = relatorioSrc.indexOf('label: "Revisões"');
  const moIdx = relatorioSrc.indexOf('label: "Mão de Obra"');
  const mercadoriaIdx = relatorioSrc.indexOf('label: "Mercadoria"');
  const vendasGeraisIdx = relatorioSrc.indexOf('label: "Vendas Gerais"');

  assert.ok(passagensIdx > 0);
  assert.ok(passagensIdx < ticketIdx);
  assert.ok(ticketIdx < servicoIdx);
  assert.ok(servicoIdx < revisoesIdx);
  assert.ok(revisoesIdx < moIdx);
  assert.ok(moIdx < mercadoriaIdx);
  assert.ok(mercadoriaIdx < vendasGeraisIdx);

  // Removed 'De onde veio a venda' bars and standalone duplicate Meta da oficina card
  assert.doesNotMatch(relatorioSrc, /De onde veio a venda/);
  assert.doesNotMatch(relatorioSrc, /Meta da oficina \(soma dos/);

  // MetaProgresso embedded in Mão de Obra, Mercadoria, and Vendas Gerais + monthly resolver
  assert.match(relatorioSrc, /resolverMetasDoMes\(metasCfg, targetMetaMonth\)/);
  assert.match(relatorioSrc, /getMetasDoConsultor\(/);
  assert.match(relatorioSrc, /meta=\{resumoMetas\.metaMaoObra\}/);
  assert.match(relatorioSrc, /meta=\{resumoMetas\.metaPecas\}/);
  assert.match(relatorioSrc, /meta=\{resumoMetas\.metaTotal\}/);

  // Responsive nowrap clamp value in PremiumDashboardSummary
  assert.match(summarySrc, /whitespace-nowrap text-\[clamp\(/);
  assert.match(summarySrc, /grid-cols-1 md:grid-cols-3/);
  assert.match(summarySrc, /card\.footer/);
});

test('isHiddenTecnicoExibicao hides Ruan, Emerson, Natã, and Oscar without false positives', async () => {
  const { isHiddenTecnicoExibicao, getMetaStatusInfo } = await import(
    '../src/components/relatorio/MetaProgresso.tsx'
  );

  assert.equal(isHiddenTecnicoExibicao('RUAN'), true);
  assert.equal(isHiddenTecnicoExibicao('Ruan Silva'), true);
  assert.equal(isHiddenTecnicoExibicao('EMERSON'), true);
  assert.equal(isHiddenTecnicoExibicao('NATÃ DA CONCEIÇÃO'), true);
  assert.equal(isHiddenTecnicoExibicao('Nata Souza'), true);
  assert.equal(isHiddenTecnicoExibicao('OSCAR'), true);
  assert.equal(isHiddenTecnicoExibicao('Oscar Mendes'), true);

  assert.equal(isHiddenTecnicoExibicao('WANDERLEY'), false);
  assert.equal(isHiddenTecnicoExibicao('ERIC'), false);
  assert.equal(isHiddenTecnicoExibicao('RENATA'), false);
  assert.equal(isHiddenTecnicoExibicao('LUANA'), false);

  const above10 = getMetaStatusInfo(11500, 10000);
  assert.equal(above10.badgeLabel, '10% acima');
  assert.equal(above10.acima, 1500);
  assert.equal(above10.faltam, 0);

  const hit = getMetaStatusInfo(10500, 10000);
  assert.equal(hit.badgeLabel, 'Meta batida');
  assert.equal(hit.acima, 500);

  const miss = getMetaStatusInfo(8000, 10000);
  assert.equal(miss.badgeLabel, 'Sem bater');
  assert.equal(miss.tone, 'amber');
  assert.equal(miss.faltam, 2000);

  const none = getMetaStatusInfo(5000, 0);
  assert.equal(none.hasMeta, false);
  assert.equal(none.badgeLabel, 'Sem meta');
});

test('RelatorioPage and ReuniaoSection wire RankingListCard with consultant/technician metas and shared hidden filter', () => {
  const relatorioSrc = fs.readFileSync(
    path.resolve('src/components/relatorio/RelatorioPage.tsx'),
    'utf8'
  );
  const reuniaoSrc = fs.readFileSync(
    path.resolve('src/components/relatorio/ReuniaoSection.tsx'),
    'utf8'
  );
  const rankingSrc = fs.readFileSync(
    path.resolve('src/components/relatorio/RankingListCard.tsx'),
    'utf8'
  );

  assert.match(relatorioSrc, /<RankingListCard[\s\S]*title="Ranking de Consultores"/);
  assert.match(relatorioSrc, /<RankingListCard[\s\S]*title="Ranking de Técnicos"/);
  assert.match(relatorioSrc, /getMetasDoTecnico\(metasCfg, nome, \[\], targetMetaMonth\)/);
  assert.match(relatorioSrc, /!isHiddenTecnicoExibicao\(row\.nome\)/);
  assert.match(relatorioSrc, /!isHiddenTecnicoExibicao\(t\)/);

  assert.match(reuniaoSrc, /isHiddenTecnicoExibicao\(nome\)/);
  assert.match(reuniaoSrc, /isHiddenTecnicoExibicao\(t\.key\)/);
  assert.match(reuniaoSrc, /isHiddenTecnicoExibicao\(t\.label\)/);

  assert.match(rankingSrc, /StaffAvatar/);
  assert.match(rankingSrc, /MetaStatusBadge/);
  assert.match(rankingSrc, /MetaProgresso/);
  assert.match(rankingSrc, /Peças \/ Mercadoria/);
  assert.match(rankingSrc, /Mão de Obra \(Serv\. \+ Rev\.\)/);
  assert.match(rankingSrc, /whitespace-nowrap/);
});
