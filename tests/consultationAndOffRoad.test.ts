import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isConsultationOnlyModel,
  isUnderConsultation,
} from '../src/utils/pricing.ts';
import { modelCategoryLabel } from '../src/utils/modelOrder.ts';
import type { Part, RevisionPart } from '../src/types.ts';

const EMPTY_TEMPLATE_REVISIONS = [1, 2, 3, 4, 5, 6, 7].map(() => ({
  items: [],
  parts: [],
  labor_price: 0,
  total: 0,
}));

const ZERO_TMO_ROWS = [1, 2, 3, 4, 5, 6, 7].map((rev) => ({
  model_id: 29,
  revision_number: rev,
  tmo_hours: 0,
}));

test('isUnderConsultation detecta CRF 250F/300F/TRX 420/CRF 450 com revisões-template vazias ou TMO 0h', () => {
  for (const [id, name] of [
    [29, 'CRF 250F'],
    [30, 'CRF 300F'],
    [31, 'TRX 420'],
    [32, 'CRF 450'],
  ] as const) {
    assert.equal(
      isUnderConsultation(
        {
          id,
          name,
          segment_slug: 'off_road',
          labor_price: 0,
          oil_liters: null,
          revisions: EMPTY_TEMPLATE_REVISIONS,
        },
        [],
        ZERO_TMO_ROWS.map((r) => ({ ...r, model_id: id })),
        {}
      ),
      true,
      `${name} com revisões vazias e TMO 0h deve ser sob consulta`
    );

    // Mesmo se houver labor_price residual no cadastro sem nenhum item de peça
    assert.equal(
      isUnderConsultation(
        {
          id,
          name,
          segment_slug: 'off_road',
          labor_price: 150,
          oil_liters: null,
          revisions: EMPTY_TEMPLATE_REVISIONS,
        },
        [],
        [],
        {}
      ),
      true,
      `${name} sem itens deve continuar sob consulta`
    );
  }
});

test('isUnderConsultation detecta qualquer modelo cujas revisões-template têm zero itens e zero preço', () => {
  assert.equal(
    isUnderConsultation(
      {
        id: 99,
        name: 'Modelo Teste',
        segment_slug: 'street_trail',
        labor_price: 0,
        revisions: EMPTY_TEMPLATE_REVISIONS,
      },
      [],
      [{ model_id: 99, tmo_hours: 0 }],
      {}
    ),
    true
  );

  // Alias mantido sincronizado
  assert.equal(isConsultationOnlyModel, isUnderConsultation);
});

test('isUnderConsultation retorna false quando há peça obrigatória com preço > 0', () => {
  const partsMap: Record<string, Part> = {
    '082342MAK1LD1': {
      code: '082342MAK1LD1',
      description: 'Óleo Genuine 10W30',
      unit: 'L',
      default_qty: 1,
      price: 55,
      mode: 'manual',
      microwork_price: null,
      sync_status: 'ok',
      is_optional: false,
      updated_at: '2026-12-25T00:00:00.000Z',
    },
  };
  const revisionParts: RevisionPart[] = [
    {
      id: 1,
      model_id: 29,
      revision_number: 1,
      part_code: '082342MAK1LD1',
      quantity: 1,
    },
  ];
  assert.equal(
    isUnderConsultation(
      { id: 29, name: 'CRF 250F', segment_slug: 'off_road', labor_price: 0 },
      revisionParts,
      [{ model_id: 29, tmo_hours: 0.5 }],
      partsMap
    ),
    false
  );
  assert.equal(
    isUnderConsultation(
      { id: 4, name: 'CG 160', segment_slug: 'cub_scooter', labor_price: 150 },
      revisionParts,
      [{ model_id: 4, tmo_hours: 0.8 }],
      partsMap
    ),
    false
  );
});

test('Rótulo de off_road é sempre Off Road no simulador e no card público', () => {
  assert.equal(modelCategoryLabel({ segment_slug: 'off_road' }), 'Off Road');

  const calcSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/RevisionCalculatorSection.tsx'),
    'utf8'
  );
  assert.match(calcSrc, /\/\^off\[_\\s-\]\*road\$\/i\.test\(slug\)/);
  assert.match(calcSrc, /Sob consulta · Honda/);

  const pubSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PublicPage.tsx'),
    'utf8'
  );
  assert.match(pubSrc, /!isConsultationOnly && \(\s*<label className="block text-left">\s*<span[^>]*>2 · Escolha a revisão<\/span>/);
  assert.match(pubSrc, /!isConsultationOnly && \(\s*<div className="mt-2\.5 flex flex-wrap items-center gap-1\.5">/);
  assert.match(pubSrc, /Consultar no WhatsApp/);
});
