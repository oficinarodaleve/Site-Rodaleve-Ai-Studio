import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOX_EXPRESS_ONLY_FIRST_NAMES,
  isBoxExpressOnlyTecnico,
  rankProdutivosFromOs,
  type ProdutivoOsRow,
} from '../src/components/relatorio/ReuniaoSection.tsx';

test('BOX_EXPRESS_ONLY_FIRST_NAMES casa somente primeiro nome normalizado', () => {
  assert.deepEqual(
    Array.from(BOX_EXPRESS_ONLY_FIRST_NAMES).sort(),
    ['ERIC', 'WALLAS', 'WANDERLEY']
  );

  assert.equal(isBoxExpressOnlyTecnico('Wanderley'), true);
  assert.equal(isBoxExpressOnlyTecnico('WANDERLEY SILVA'), true);
  assert.equal(isBoxExpressOnlyTecnico('eric souza'), true);
  assert.equal(isBoxExpressOnlyTecnico('Éric Almeida'), true);
  assert.equal(isBoxExpressOnlyTecnico('  Wallas  Santos '), true);

  assert.equal(isBoxExpressOnlyTecnico('Marcos'), false);
  assert.equal(isBoxExpressOnlyTecnico('Danilo'), false);
  assert.equal(isBoxExpressOnlyTecnico('Welbes'), false);
  assert.equal(isBoxExpressOnlyTecnico('Danilho'), false);
  // Exact first-name match, never substring match
  assert.equal(isBoxExpressOnlyTecnico('Ericson Silva'), false);
  assert.equal(isBoxExpressOnlyTecnico('Wallasson Costa'), false);
});

test('rankProdutivosFromOs remove Wanderley, Eric e Wallas somente da Equipe Interna e mantém no Box Express', () => {
  const sampleOs: ProdutivoOsRow[] = [
    // O.S. internas com mecânicos Box Express misturados
    { tecnico: 'Wanderley Silva', tipoOs: 'INTERNA', total: 1000 },
    { tecnico: 'Wanderley Silva', tipoOs: 'INTERNA', total: 1200 },
    { tecnico: 'Wanderley Silva', tipoOs: 'INTERNA', total: 900 },
    { tecnico: 'Wanderley Silva', tipoOs: 'INTERNA', total: 800 },
    { tecnico: 'Wanderley Silva', tipoOs: 'INTERNA', total: 700 },
    { tecnico: 'Éric Almeida', tipoOs: 'REVISAO INTERNA', total: 500 },
    { tecnico: 'Éric Almeida', tipoOs: 'REVISAO INTERNA', total: 600 },
    { tecnico: 'Éric Almeida', tipoOs: 'REVISAO INTERNA', total: 400 },
    { tecnico: 'Éric Almeida', tipoOs: 'REVISAO INTERNA', total: 300 },
    { tecnico: 'Wallas Souza', tipoOs: 'GARANTIA INTERNA', total: 1500 },
    { tecnico: 'Wallas Souza', tipoOs: 'GARANTIA INTERNA', total: 1000 },
    // Restantes internos (ordem esperada: 1 Marcos, 2 Danilo, 3 Welbes, 4 Danilho)
    { tecnico: 'Marcos', tipoOs: 'INTERNA', total: 400 },
    { tecnico: 'Marcos', tipoOs: 'INTERNA', total: 500 },
    { tecnico: 'Marcos', tipoOs: 'INTERNA', total: 600 },
    { tecnico: 'Marcos', tipoOs: 'INTERNA', total: 700 },
    { tecnico: 'Danilo', tipoOs: 'INTERNA', total: 500 },
    { tecnico: 'Danilo', tipoOs: 'INTERNA', total: 400 },
    { tecnico: 'Danilo', tipoOs: 'INTERNA', total: 300 },
    { tecnico: 'Welbes', tipoOs: 'INTERNA', total: 800 },
    { tecnico: 'Welbes', tipoOs: 'INTERNA', total: 200 },
    // O.S. compartilhada entre Danilho e Wanderley: Danilho deve manter metade (share=2)
    { tecnico: 'Danilho, Wanderley Silva', tipoOs: 'INTERNA', total: 600 },
    // O.S. Box Express: Wanderley, Eric e Wallas permanecem inalterados
    { tecnico: 'Wanderley Silva', tipoOs: 'BOX EXPRESS', total: 350 },
    { tecnico: 'Wanderley Silva', tipoOs: 'BOX EXPRESS', total: 450 },
    { tecnico: 'Éric Almeida', tipoOs: 'EXPRESS', total: 250 },
    { tecnico: 'Wallas Souza', tipoOs: 'BOX EXPRESS', total: 500 },
  ];

  const interna = rankProdutivosFromOs(sampleOs, false);
  assert.deepEqual(
    interna.map((i) => i.nome),
    ['Marcos', 'Danilo', 'Welbes', 'Danilho']
  );
  assert.deepEqual(
    interna.map((i) => ({ nome: i.nome, qtd: i.qtd, valor: i.valor })),
    [
      { nome: 'Marcos', qtd: 4, valor: 2200 },
      { nome: 'Danilo', qtd: 3, valor: 1200 },
      { nome: 'Welbes', qtd: 2, valor: 1000 },
      { nome: 'Danilho', qtd: 1, valor: 300 },
    ]
  );

  const boxExpress = rankProdutivosFromOs(sampleOs, true);
  assert.deepEqual(
    boxExpress.map((i) => ({ nome: i.nome, qtd: i.qtd, valor: i.valor })),
    [
      { nome: 'Wanderley Silva', qtd: 2, valor: 800 },
      { nome: 'Wallas Souza', qtd: 1, valor: 500 },
      { nome: 'Éric Almeida', qtd: 1, valor: 250 },
    ]
  );
});
