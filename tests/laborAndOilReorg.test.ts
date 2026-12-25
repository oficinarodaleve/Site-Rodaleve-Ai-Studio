import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateOilItemLine,
  computeModelRevision,
  isFreeLaborRevision,
  isUnderConsultation,
} from '../src/utils/pricing.ts';
import type { Part, RevisionPart } from '../src/types.ts';

test('TabModelsPhotos remove controles de óleo e omite oil_liters/oil_sale_mode ao salvar para preservar dados', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/TabModelsPhotos.tsx'),
    'utf8'
  );
  assert.doesNotMatch(src, /Quantidade de óleo no motor/);
  assert.doesNotMatch(src, /Modo de venda do óleo/);
  assert.doesNotMatch(src, /Óleo do Motor:/);
  assert.doesNotMatch(src, /newOilLiters/);
  assert.doesNotMatch(src, /newOilSaleMode/);
  assert.doesNotMatch(src, /oilLitersTextById/);

  // Payload de edição omite oil_liters e oil_sale_mode
  const payloadMatch = src.match(/const buildModelSavePayload = [\s\S]*?\}\);/);
  assert.ok(payloadMatch, 'Deve definir buildModelSavePayload');
  assert.doesNotMatch(payloadMatch[0], /oil_liters|oil_sale_mode/);
});

test('AdminPanel conecta parts e revisionParts ao TabLabor sem duplicar cadastro', () => {
  const adminSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminPanel.tsx'),
    'utf8'
  );
  assert.match(adminSrc, /<TabLabor[\s\S]*?parts=\{adminData\.parts\}/);
  assert.match(adminSrc, /<TabLabor[\s\S]*?revisionParts=\{adminData\.revision_parts\}/);
});

test('TabLabor concentra óleo, preço, modo, tipo, TMO 1ª–7ª e mão de obra (1ª e 2ª gratuitas/desabilitadas) em painel compacto', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/TabLabor.tsx'),
    'utf8'
  );
  assert.match(src, /sortModelsByDisplacement\(models\)/);
  assert.match(src, /Quantidade de óleo \(L\)/);
  assert.match(src, /Tipo do óleo \(cadastro único\)/);
  assert.match(src, /Preço do óleo/);
  assert.match(src, /Modo de venda do óleo/);
  assert.match(src, /value="exact"/);
  assert.match(src, /value="closed_bottle_1l"/);
  assert.match(src, /isEngineOilPart/);
  assert.match(src, /calculateOilItemLine/);
  assert.match(src, /formatPartCodeDisplay/);
  assert.match(src, /1ª e 2ª revisão: gratuita \(desabilitada/);
  assert.match(src, /Gratuita \(R\$ 0,00\)/);
  assert.match(src, /disabled\s+readOnly/);
  assert.match(src, /Óleo desta revisão/);
  assert.match(src, /\/api\/admin\/parts\/batch/);
  assert.match(src, /\/api\/admin\/revisions\/\$\{selectedModel\.id\}\/\$\{revNum\}/);
  assert.match(src, /\/api\/admin\/tmo\/batch/);
  assert.match(src, /\/api\/admin\/models\/\$\{selectedModel\.id\}\/labor/);
  assert.match(src, /Modelo sob consulta sem óleo cadastrado — continua sem óleo no simulador público\./);
  assert.match(src, /useState\(false\)/, 'Visão geral começa recolhida para manter layout compacto');
});

test('Cálculo de óleo e regra de mão de obra continuam consistentes com o simulador público', () => {
  const oilMlPart: Part = {
    code: '08233M99200',
    description: 'Óleo Motor',
    unit: 'ML',
    default_qty: 1000,
    price: 7.0,
    mode: 'auto',
    is_optional: false,
    microwork_price: 7.0,
    sync_status: 'Sincronizado',
    updated_at: '',
  };
  const oil1lPart: Part = {
    code: '082332MB024',
    description: 'Óleo Scooter 1L',
    unit: 'UN',
    default_qty: 1,
    price: 72.0,
    mode: 'auto',
    is_optional: false,
    microwork_price: 72.0,
    sync_status: 'Sincronizado',
    updated_at: '',
  };

  // ML exato: 1.5L * R$70/L = R$105,00
  const exactRes = calculateOilItemLine(oilMlPart, 1500, 1.5, 'exact');
  assert.equal(exactRes.lineTotal, 105);

  // Frasco fechado 1L: 1.5L -> 2 frascos de R$72 = R$144,00 com 500ml de sobra
  const bottleRes = calculateOilItemLine(oil1lPart, 2, 1.5, 'closed_bottle_1l');
  assert.equal(bottleRes.lineTotal, 144);
  assert.equal(bottleRes.oilMeta?.bottles, 2);
  assert.equal(bottleRes.oilMeta?.surplusMl, 500);

  // Mão de obra: 1ª e 2ª gratuita, 3ª+ cobrada
  assert.equal(isFreeLaborRevision(1), true);
  assert.equal(isFreeLaborRevision(2), true);
  assert.equal(isFreeLaborRevision(3), false);

  const partsMap: Record<string, Part> = {
    [oilMlPart.code]: oilMlPart,
  };
  const revParts: RevisionPart[] = [
    { id: 1, model_id: 10, revision_number: 1, part_code: oilMlPart.code, quantity: 1000 },
    { id: 2, model_id: 10, revision_number: 2, part_code: oilMlPart.code, quantity: 1000 },
    { id: 3, model_id: 10, revision_number: 3, part_code: oilMlPart.code, quantity: 1000 },
  ];

  const rev1 = computeModelRevision(10, 1, revParts, partsMap, 180, {
    oilLiters: 1.0,
    oilSaleMode: 'exact',
  });
  const rev2 = computeModelRevision(10, 2, revParts, partsMap, 180, {
    oilLiters: 1.0,
    oilSaleMode: 'exact',
  });
  const rev3 = computeModelRevision(10, 3, revParts, partsMap, 180, {
    oilLiters: 1.0,
    oilSaleMode: 'exact',
  });
  assert.equal(rev1.laborCost, 0);
  assert.equal(rev2.laborCost, 0);
  assert.equal(rev3.laborCost, 180);

  // Modelo sob consulta sem óleo continua sob consulta
  assert.equal(
    isUnderConsultation(
      { id: 99, name: 'CRF 250F', segment_slug: 'off_road', oil_liters: null, labor_price: null },
      [],
      [],
      partsMap
    ),
    true
  );
});
