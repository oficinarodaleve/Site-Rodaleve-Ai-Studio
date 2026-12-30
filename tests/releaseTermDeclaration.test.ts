import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  RELEASE_TERM_QUITTANCE_CLAUSE,
  buildReleaseTermDeclaration,
  resolveReleaseTermVehicleInfo,
} from '../src/utils/releaseTermHelpers.ts';

const countOccurrences = (text: string, sub: string) =>
  text.split(sub).length - 1;

test('Termo de Liberação mescla cláusula de quitação e sub-rogação exatamente uma vez sem redundância', () => {
  const vehicle = resolveReleaseTermVehicleInfo({
    bike_model: 'HONDA CG 160 FAN',
    plate: 'RDL1A23',
    chassi: '9C2KC2200MR012345',
  });

  const { p1, p2 } = buildReleaseTermDeclaration({
    customerName: 'Maria Souza',
    partyType: 'Associado',
    vehicle,
    osNumber: '12345',
    claimNumber: 'SIN-98765',
    insurerType: 'Seguradora',
    insurerName: 'Porto Seguro',
  });

  const fullText = `${p1}\n\n${p2}`;

  // Nova cláusula integral presente exatamente uma vez (com "acima identificado")
  const expectedClause =
    'Tendo recebido o veículo acima identificado devidamente reparado dos danos do sinistro com o mesmo ocorrido, dou (amos) plena, rasa, geral e irrevogável quitação, para mais nada reclamar, em juízo ou fora dele, ficando ainda a Seguradora sob-rogada em todos os direitos e ações relativos ao referido sinistro.';
  assert.equal(RELEASE_TERM_QUITTANCE_CLAUSE, expectedClause);
  assert.equal(countOccurrences(fullText, expectedClause), 1);
  assert.equal(fullText.includes('veículo abaixo identificado'), false);

  // Dados dinâmicos preservados
  assert.match(p1, /Maria Souza/);
  assert.match(p1, /na condição de Associado/);
  assert.match(p1, /HONDA CG 160 FAN, placa RDL1A23, chassi 9C2KC2200MR012345/);
  assert.match(p1, /Ordem de Serviço nº 12345/);
  assert.match(p1, /oficina Rodaleve/);
  assert.match(p1, /regularização do sinistro nº SIN-98765 junto à seguradora Porto Seguro/);
  assert.match(p1, /autorizando expressamente o repasse dos valores correspondentes/);

  // Sem duplicação de recebimento, liberação ou regularização
  assert.equal(countOccurrences(fullText.toLowerCase(), 'receb'), 1);
  assert.equal(countOccurrences(fullText.toLowerCase(), 'liberação'), 1);
  assert.equal(countOccurrences(fullText.toLowerCase(), 'regularização do sinistro'), 1);
});

test('ReleaseTermModal e releaseTermImage usam o texto mesclado e preservam tabela e assinaturas', () => {
  const modalSrc = fs.readFileSync(
    path.resolve('src/components/seguradoras/ReleaseTermModal.tsx'),
    'utf8'
  );
  const imageSrc = fs.readFileSync(
    path.resolve('src/utils/releaseTermImage.ts'),
    'utf8'
  );

  // Modal usa buildReleaseTermDeclaration / RELEASE_TERM_QUITTANCE_CLAUSE nas 3 saídas (texto, PDF e preview)
  assert.match(modalSrc, /buildReleaseTermDeclaration\(/);
  assert.match(modalSrc, /escapeHtml\(RELEASE_TERM_QUITTANCE_CLAUSE\)/);
  assert.match(modalSrc, /<p>\{RELEASE_TERM_QUITTANCE_CLAUSE\}<\/p>/);
  assert.equal(modalSrc.includes('Declaro ainda estar de pleno acordo'), false);
  assert.equal(modalSrc.includes('recebi da oficina <strong>Rodaleve</strong>'), false);

  // Tabela de dados, assinaturas e botões de exportação intactos
  assert.match(modalSrc, /Assinatura do cliente/);
  assert.match(modalSrc, /Assinatura do consultor/);
  assert.match(modalSrc, /Número do sinistro/);
  assert.match(modalSrc, /Franquia/);
  assert.match(modalSrc, /Condição/);
  assert.match(modalSrc, /Compartilhar\/Copiar|Copiar Imagem/);
  assert.match(modalSrc, /Baixar Imagem/);
  assert.match(modalSrc, /WhatsApp/);
  assert.match(modalSrc, /Imprimir\s*\/\s*Baixar PDF/);

  // Imagem PNG / WhatsApp usa o mesmo helper compartilhado
  assert.match(imageSrc, /buildReleaseTermDeclaration\(/);
  assert.equal(imageSrc.includes('Declaro ainda estar de pleno acordo'), false);
});
