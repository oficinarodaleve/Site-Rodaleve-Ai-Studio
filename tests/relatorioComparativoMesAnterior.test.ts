import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeTecnicoMoMComparison,
  computeYoYComparison,
  deriveYoYComparisonMonths,
  getPreviousYearMonth,
} from '../src/utils/relatorioYoY.ts';
import { resolvePrimaryConsultant } from '../src/utils/comissoesBonificacoes.ts';
import { filterRowsByConsultantScope } from '../src/utils/consultantScope.ts';

function makeRow(cells: Record<string, string | number>) {
  return { id: Math.random().toString(36).slice(2), dedupKey: '', cells };
}

test('comparativo mês anterior compara mês selecionado vs mês imediatamente anterior (não anual)', () => {
  assert.equal(getPreviousYearMonth('2026-12'), '2026-11');
  assert.equal(getPreviousYearMonth('2026-01'), '2025-12');
  assert.deepEqual(deriveYoYComparisonMonths({ mes: '2026-12' }), {
    currentMonth: '2026-12',
    previousMonth: '2026-11',
  });
});

test('consultores: somente os 4 padrão (Lázaro, Kailane, Ana Caroline, Rafael), MO=Serviço+Revisão e Passagens=soma Qtde Passagem', () => {
  const rows = [
    // Novembro/2026 (emitida em outubro, concluída em novembro -> pertence a novembro)
    makeRow({
      emissao: '25/10/2026',
      dataConclusao: '05/11/2026',
      numeroOs: '100',
      consultor: 'Lázaro Victor Santos Sousa',
      valorMercadoria: '300,00',
      valorServico: '100,00',
      totalRevisao: '50,00',
      valorTotal: '450,00',
      qtdePassagem: '2,00',
    }),
    makeRow({
      emissao: '08/11/2026',
      dataConclusao: '10/11/2026',
      numeroOs: '101',
      consultor: 'Kailane Soares de Almeida',
      valorMercadoria: '200,00',
      valorServico: '100,00',
      totalRevisao: '0,00',
      valorTotal: '300,00',
      qtdePassagem: 1,
    }),
    // Consultor fora dos 4 padrão — NÃO deve entrar
    makeRow({
      emissao: '12/11/2026',
      dataConclusao: '12/11/2026',
      numeroOs: '102',
      consultor: 'Carlos Outro',
      valorMercadoria: '999,00',
      valorServico: '999,00',
      totalRevisao: '0,00',
      valorTotal: '1.998,00',
      qtdePassagem: 5,
    }),
    // Dezembro/2026 (emitida em novembro, concluída em dezembro -> pertence a dezembro)
    makeRow({
      emissao: '28/11/2026',
      dataConclusao: '03/12/2026',
      numeroOs: '200',
      consultor: 'Carol',
      valorMercadoria: '400,00',
      valorServico: '120,00',
      totalRevisao: '80,00',
      valorTotal: '600,00',
      qtdePassagem: 2,
    }),
    makeRow({
      emissao: '04/12/2026',
      dataConclusao: '06/12/2026',
      numeroOs: '201',
      consultor: 'Rafael Souza Sertão',
      valorMercadoria: '500,00',
      valorServico: '200,00',
      totalRevisao: '100,00',
      valorTotal: '800,00',
      qtdePassagem: '1',
    }),
    // Dezembro/2025 (ano anterior — NÃO deve entrar no comparativo mensal)
    makeRow({
      emissao: '05/12/2025',
      dataConclusao: '05/12/2025',
      numeroOs: '50',
      consultor: 'Ana Caroline',
      valorMercadoria: '1000,00',
      valorServico: '500,00',
      totalRevisao: '0,00',
      valorTotal: '1.500,00',
      qtdePassagem: 10,
    }),
  ];

  const result = computeYoYComparison(rows, {
    currentMonth: '2026-12',
    consultantAllowMatcher: (rawName) => {
      const matched = resolvePrimaryConsultant(rawName);
      return matched ? { key: matched.key, label: matched.label } : null;
    },
  });

  assert.equal(result.currentMonth, '2026-12');
  assert.equal(result.previousMonth, '2026-11');

  // Apenas os 4 consultores padrão (Carlos Outro excluído)
  assert.deepEqual(
    result.consultores.map((c) => c.nome).sort(),
    ['Ana Caroline', 'Kailane Almeida', 'Lázaro Victor', 'Rafael Sertão'].sort()
  );

  // Dezembro/2026: total = 600 + 800 = 1400; MO = (120+80) + (200+100) = 500; passagens = 2 + 1 = 3
  assert.equal(result.totals.current.total, 1400);
  assert.equal(result.totals.current.maoObra, 500);
  assert.equal(result.totals.current.pecas, 900);
  assert.equal(result.totals.current.passagens, 3);
  assert.equal(result.totals.current.ticketMedio, 466.67);

  // Novembro/2026: total = 450 + 300 = 750; MO = (100+50) + 100 = 250; passagens = 2 + 1 = 3
  assert.equal(result.totals.previous?.total, 750);
  assert.equal(result.totals.previous?.maoObra, 250);
  assert.equal(result.totals.previous?.pecas, 500);
  assert.equal(result.totals.previous?.passagens, 3);
  assert.equal(result.totals.total.diffAbs, 650);

  // Consultor restrito (Kailane) só enxerga o próprio resultado
  const kailaneScope = {
    isRestricted: true,
    hasLink: true,
    aliases: ['Kailane', 'Kailane Almeida', 'Kailane Soares de Almeida'],
    normalizedAliases: ['KAILANE', 'KAILANE ALMEIDA', 'KAILANE SOARES DE ALMEIDA'],
    warningMessage: null,
  };
  const scopedRows = filterRowsByConsultantScope(rows as any, kailaneScope as any);
  const restrictedResult = computeYoYComparison(scopedRows as any, {
    currentMonth: '2026-12',
    consultantAllowMatcher: (rawName) => {
      const matched = resolvePrimaryConsultant(rawName);
      return matched ? { key: matched.key, label: matched.label } : null;
    },
  });
  assert.deepEqual(restrictedResult.consultores.map((c) => c.nome), ['Kailane Almeida']);
  assert.equal(restrictedResult.totals.current.total, 0);
  assert.equal(restrictedResult.totals.previous?.total, 300);
  assert.equal(restrictedResult.totals.previous?.passagens, 1);
});

test('técnicos: comparativo mês anterior oculta Ruan, Emerson, Natã e Oscar e divide O.S. compartilhada', () => {
  const hiddenRegex = /(^|\s)(ruan|emerson|nata|oscar)(\s|$)/;
  const excludeHidden = (raw: string) => {
    const norm = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    return hiddenRegex.test(norm);
  };

  const rows = [
    // Novembro/2026
    makeRow({
      dataConclusao: '10/11/2026',
      numeroOs: '300',
      consultor: 'Lázaro Victor',
      tecnico: 'JOAO SILVA',
      valorMercadoria: '100,00',
      valorServico: '80,00',
      totalRevisao: '20,00',
      valorTotal: '200,00',
      qtdePassagem: 1,
    }),
    // O.S. compartilhada entre PEDRO e RUAN (Ruan deve ser ocultado sem alterar a cota de Pedro)
    makeRow({
      dataConclusao: '15/11/2026',
      numeroOs: '301',
      consultor: 'Ana Caroline',
      tecnico: 'PEDRO SOUZA, RUAN COSTA',
      valorMercadoria: '200,00',
      valorServico: '100,00',
      totalRevisao: '100,00',
      valorTotal: '400,00',
      qtdePassagem: 2,
    }),
    // Dezembro/2026
    makeRow({
      dataConclusao: '04/12/2026',
      numeroOs: '400',
      consultor: 'Rafael Sertão',
      tecnico: 'JOAO SILVA',
      valorMercadoria: '200,00',
      valorServico: '100,00',
      totalRevisao: '50,00',
      valorTotal: '350,00',
      qtdePassagem: 2,
    }),
    makeRow({
      dataConclusao: '08/12/2026',
      numeroOs: '401',
      consultor: 'Kailane Almeida',
      tecnico: 'Emerson Alves',
      valorMercadoria: '500,00',
      valorServico: '500,00',
      totalRevisao: '0,00',
      valorTotal: '1000,00',
      qtdePassagem: 3,
    }),
    makeRow({
      dataConclusao: '09/12/2026',
      numeroOs: '402',
      consultor: 'Kailane Almeida',
      tecnico: 'Natã Lima',
      valorMercadoria: '100,00',
      valorServico: '100,00',
      totalRevisao: '0,00',
      valorTotal: '200,00',
      qtdePassagem: 1,
    }),
    makeRow({
      dataConclusao: '10/12/2026',
      numeroOs: '403',
      consultor: 'Kailane Almeida',
      tecnico: 'Oscar Mendes',
      valorMercadoria: '100,00',
      valorServico: '100,00',
      totalRevisao: '0,00',
      valorTotal: '200,00',
      qtdePassagem: 1,
    }),
  ];

  const result = computeTecnicoMoMComparison(rows, {
    currentMonth: '2026-12',
    excludeMatcher: excludeHidden,
  });

  assert.equal(result.currentMonth, '2026-12');
  assert.equal(result.previousMonth, '2026-11');
  assert.deepEqual(
    result.consultores.map((t) => t.nome).sort(),
    ['JOAO SILVA', 'PEDRO SOUZA'].sort()
  );

  const joao = result.consultores.find((t) => t.nome === 'JOAO SILVA')!;
  assert.equal(joao.current.total, 350);
  assert.equal(joao.current.maoObra, 150);
  assert.equal(joao.current.passagens, 2);
  assert.equal(joao.previous?.total, 200);
  assert.equal(joao.previous?.maoObra, 100);
  assert.equal(joao.previous?.passagens, 1);

  const pedro = result.consultores.find((t) => t.nome === 'PEDRO SOUZA')!;
  assert.equal(pedro.previous?.total, 200);
  assert.equal(pedro.previous?.maoObra, 100);
  assert.equal(pedro.previous?.pecas, 100);
  assert.equal(pedro.previous?.passagens, 1);
});

test('RelatorioPage e YoYComparisonCard ligam comparativo mês anterior dos 4 consultores e dos técnicos abaixo', () => {
  const relPageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/relatorio/RelatorioPage.tsx'),
    'utf8'
  );
  const cardSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/relatorio/YoYComparisonCard.tsx'),
    'utf8'
  );

  assert.doesNotMatch(cardSrc, /Ano × Ano/);
  assert.match(cardSrc, /MO = Serviço \+ Revisão/);
  assert.match(cardSrc, /Passagens soma Qtde Passagem/);

  assert.match(relPageSrc, /resolvePrimaryConsultant\(rawName\)/);
  assert.match(relPageSrc, /computeTecnicoMoMComparison/);
  assert.match(relPageSrc, /excludeMatcher:\s*isHiddenTecnicoExibicao/);
  assert.match(relPageSrc, /!consultantScope\.isRestricted && tecnicoComparison/);
  assert.match(relPageSrc, /Comparativo mês anterior · Consultores/);
  assert.match(relPageSrc, /Comparativo mês anterior · Técnicos/);
});
