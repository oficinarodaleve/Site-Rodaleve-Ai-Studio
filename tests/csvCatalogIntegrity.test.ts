import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CSV_MODELS_CATALOG,
  CSV_PARTS_CATALOG,
} from '../src/server/csvCatalogData.ts';
import {
  INITIAL_MODELS,
  INITIAL_PARTS,
  getDefaultTmoByModelName,
  getOfficialRevisionPartsByModelName,
  normalizeCanonicalPartCode,
  normalizeModelCatalogKey,
} from '../src/server/seedData.ts';
import {
  computeModelRevision,
  isKitPart,
  isPartPricePending,
} from '../src/utils/pricing.ts';
import { buildEmbeddedAdminBootstrapData } from '../src/utils/staticFallback.ts';
import {
  computeSummaryForModelVariant,
  getClientVariantsForModel,
} from '../src/utils/modelVariants.ts';

test('Todas as 27 motos do CSV resolvem sem duplicação e preservam equivalências', () => {
  assert.equal(CSV_MODELS_CATALOG.length, 27);
  assert.equal(CSV_PARTS_CATALOG.length, 96);

  // Equivalências confirmadas: Hornet 500 == CB 500F == CB Hornet 500; CG 160; POP 110i
  assert.equal(normalizeModelCatalogKey('CB Hornet 500'), 'cbhornet500');
  assert.equal(normalizeModelCatalogKey('Hornet 500'), 'cbhornet500');
  assert.equal(normalizeModelCatalogKey('CB 500F (2020~2024)'), 'cbhornet500');
  assert.equal(normalizeModelCatalogKey('CB 500 Hornet (2026)'), 'cbhornet500');

  assert.equal(normalizeModelCatalogKey('CG 160'), 'cg160');
  assert.equal(normalizeModelCatalogKey('CG 160 TITAN (2025~2026)'), 'cg160');
  assert.equal(normalizeModelCatalogKey('CG 160 FAN/START/CARGO (2025~2026)'), 'cg160');

  assert.equal(normalizeModelCatalogKey('POP 110i'), 'pop110i');
  assert.equal(normalizeModelCatalogKey('POP110i (2025~2026)'), 'pop110i');
  assert.equal(normalizeModelCatalogKey('POP110i ES (2027)'), 'pop110i');

  // CB 1000R/Black Edition não colide com CB Hornet 1000 existente
  assert.equal(normalizeModelCatalogKey('CB 1000R/Black Edition'), 'cb1000r');
  assert.equal(normalizeModelCatalogKey('CB Hornet 1000'), '');

  // Sem chaves de catálogo duplicadas dentro de INITIAL_MODELS
  const seenKeys = new Set<string>();
  for (const model of INITIAL_MODELS) {
    const key = normalizeModelCatalogKey(model.name);
    if (!key) continue;
    assert.equal(seenKeys.has(key), false, `Chave duplicada para modelo ${model.name}: ${key}`);
    seenKeys.add(key);
  }
  assert.equal(seenKeys.size, 27, 'Todos os 27 modelos do CSV devem estar exatamente uma vez em INITIAL_MODELS');
});

test('Modelos faltantes + FORZA 350 possuem segmento válido, foto WebP real em public/images/motos e óleo apenas em [1,3,5,7]', () => {
  const expectedNewOrCompleted: Array<{ name: string; segment: string; webp: string }> = [
    { name: 'FORZA 350', segment: 'cub_scooter', webp: '/images/motos/forza-350.webp' },
    { name: 'CBR 650R', segment: 'cub_scooter', webp: '/images/motos/cbr-650r.webp' },
    { name: 'CB 1000R/Black Edition', segment: 'cub_scooter', webp: '/images/motos/cb-1000r-black-edition.webp' },
    { name: 'CBR 1000 RR-R Fireblade SP', segment: 'cub_scooter', webp: '/images/motos/cbr-1000-rr-r-fireblade-sp.webp' },
    { name: 'X-ADV 750', segment: 'street_trail', webp: '/images/motos/x-adv.webp' },
    { name: 'GL 1800 Gold Wing', segment: 'street_trail', webp: '/images/motos/gl-1800-gold-wing.webp' },
  ];

  const adm = buildEmbeddedAdminBootstrapData();
  const partsMap = Object.fromEntries(adm.parts.map((p) => [p.code, p]));

  for (const spec of expectedNewOrCompleted) {
    const seedModel = INITIAL_MODELS.find((m) => m.name === spec.name);
    assert.ok(seedModel, `Modelo ausente em INITIAL_MODELS: ${spec.name}`);
    assert.equal(seedModel.segment_slug, spec.segment);
    assert.equal(seedModel.image_url, spec.webp);

    const diskPath = path.join(process.cwd(), 'public', spec.webp);
    assert.equal(fs.existsSync(diskPath), true, `Arquivo WebP ausente no disco: ${diskPath}`);
    const header = fs.readFileSync(diskPath).subarray(0, 12);
    assert.equal(header.subarray(0, 4).toString('ascii'), 'RIFF', `Arquivo não é WebP RIFF: ${diskPath}`);
    assert.equal(header.subarray(8, 12).toString('ascii'), 'WEBP', `Arquivo não é WebP válido: ${diskPath}`);

    const modelRow = adm.models.find((m) => m.name === spec.name);
    assert.ok(modelRow, `Modelo ausente no bootstrap admin: ${spec.name}`);
    assert.equal(modelRow.hidden, false);

    // Óleo genuíno apenas em [1, 3, 5, 7], nunca em [2, 4, 6]
    for (const rev of [1, 3, 5, 7]) {
      const summary = computeModelRevision(modelRow.id, rev, adm.revision_parts, partsMap, null, {
        oilLiters: modelRow.oil_liters,
        oilSaleMode: modelRow.oil_sale_mode,
      });
      const hasOil = summary.items.some((item) => item.part.description.toLowerCase().includes('óleo'));
      assert.equal(hasOil, true, `${spec.name} rev ${rev} deve incluir óleo HOP`);
    }
    for (const rev of [2, 4, 6]) {
      const summary = computeModelRevision(modelRow.id, rev, adm.revision_parts, partsMap, null, {
        oilLiters: modelRow.oil_liters,
        oilSaleMode: modelRow.oil_sale_mode,
      });
      const hasOil = summary.items.some((item) => item.part.description.toLowerCase().includes('óleo'));
      assert.equal(hasOil, false, `${spec.name} rev ${rev} (350cc+) NÃO deve ter troca de óleo`);
    }
  }
});

test('Peças pendentes do CSV e regra estrita de exclusão de Kits dos totais avulsos', () => {
  const adm = buildEmbeddedAdminBootstrapData();
  const partsMap = Object.fromEntries(adm.parts.map((p) => [p.code, p]));

  // Apenas 15412MGSD01 e 91303KK3930 são pendentes sem inventar preço
  const pendingFromCsv = INITIAL_PARTS.filter((p) => p.price_pending).map((p) => p.code).sort();
  assert.deepEqual(pendingFromCsv, ['15412MGSD01', '91303KK3930']);
  assert.equal(isPartPricePending(partsMap['15412MGSD01']), true);
  assert.equal(isPartPricePending(partsMap['91303KK3930']), true);
  assert.equal(partsMap['15412MGSD01']?.price, 0);
  assert.equal(partsMap['15412MGSD01']?.microwork_price, null);

  // Kits devem ter is_kit = true e nunca entrar em items/totais avulsos
  const kitCodes = ['0123BK62305', '0123BK1H305', '0904BK0R305', '0123BKRE305', '0123DKRE305', '0904BK2K305'];
  for (const code of kitCodes) {
    assert.ok(partsMap[code], `Kit ausente: ${code}`);
    assert.equal(isKitPart(partsMap[code]), true, `${code} deve ser reconhecido como kit`);
  }

  // Verificar modelo com kit (POP 110i na 3ª revisão)
  const pop = adm.models.find((m) => m.name === 'POP 110i');
  assert.ok(pop);
  const popRev3 = computeModelRevision(pop.id, 3, adm.revision_parts, partsMap, null, {
    oilLiters: pop.oil_liters,
    oilSaleMode: pop.oil_sale_mode,
  });
  assert.ok(popRev3.kitItems.length >= 1, 'POP 110i 3ª revisão deve listar kit alternativo');
  assert.equal(
    popRev3.items.some((item) => isKitPart(item.part)),
    false,
    'Kit de revisão NÃO pode aparecer dentro de items individuais nem ser somado ao total'
  );
  const manualIndividualSum = popRev3.items.reduce((acc, item) => acc + item.lineTotal, 0);
  assert.equal(popRev3.partsTotalWithOptionals, Number(manualIndividualSum.toFixed(2)));
});

test('Todos os 27 modelos do bootstrap possuem peças oficiais 1-7 e TMO exato do CSV', () => {
  const adm = buildEmbeddedAdminBootstrapData();
  const tmoLookup = new Map(
    adm.revision_tmo.map((t) => [`${t.model_id}:${t.revision_number}`, t.tmo_hours])
  );

  for (const csvEntry of CSV_MODELS_CATALOG) {
    const modelRow = adm.models.find(
      (m) => normalizeModelCatalogKey(m.name) === csvEntry.catalog_key
    );
    assert.ok(modelRow, `Modelo CSV ausente no bootstrap: ${csvEntry.csv_name}`);

    const modelId = modelRow.id;
    const defaultTmos = getDefaultTmoByModelName(modelRow.name);
    assert.deepEqual(defaultTmos, csvEntry.tmo_by_revision);

    for (let rev = 1; rev <= 7; rev++) {
      assert.equal(
        tmoLookup.get(`${modelId}:${rev}`),
        csvEntry.tmo_by_revision[rev - 1],
        `TMO divergente em ${modelRow.name} rev ${rev}`
      );

      const revRows = adm.revision_parts.filter(
        (rp) => rp.model_id === modelId && rp.revision_number === rev
      );
      const revCanonQty = new Map<string, number>(
        revRows.map((rp) => [normalizeCanonicalPartCode(rp.part_code), rp.quantity])
      );

      for (const expectedPart of getOfficialRevisionPartsByModelName(modelRow.name, rev)) {
        const canon = normalizeCanonicalPartCode(expectedPart.part_code);
        assert.equal(
          revCanonQty.get(canon),
          expectedPart.quantity,
          `Peça/qtd oficial divergente em ${modelRow.name} rev ${rev}: ${expectedPart.part_code}`
        );
      }
    }
  }
});

test('Seletor de variantes (ex.: X-ADV 2022~2025 vs 2026) aplica peças e pendências reais sem duplicar card', () => {
  const adm = buildEmbeddedAdminBootstrapData();
  const partsMap = Object.fromEntries(adm.parts.map((p) => [p.code, p]));
  const xadv = adm.models.find((m) => m.name === 'X-ADV 750');
  assert.ok(xadv);

  const variants = getClientVariantsForModel(xadv.name);
  assert.ok(variants && variants.variants.length === 2);

  const vOld = variants.variants.find((v) => v.modelo_pdf.includes('2022~2025'));
  assert.ok(vOld);

  const summaryOld = computeSummaryForModelVariant(xadv, 1, vOld, adm.revision_parts, partsMap);
  assert.equal(summaryOld.tmoHours, 0.7);
  assert.equal(summaryOld.hasPendingPrices, true);
  assert.deepEqual(summaryOld.pendingPriceCodes, ['15412MGSD01']);
});

test('Trava contra dois óleos somados, aviso de revisão sem peças (TMO) e kit sem preço', async () => {
  const {
    NO_PARTS_INSPECTION_NOTICE,
    formatKitAlternativeText,
    isInspectionOnlyRevision,
    isEngineOilPart,
  } = await import('../src/utils/pricing.ts');
  const { buildWhatsAppScheduleMessage } = await import('../src/utils/whatsappSchedule.ts');

  const adm = buildEmbeddedAdminBootstrapData();
  const partsMap = Object.fromEntries(adm.parts.map((p) => [p.code, p]));

  // 1) Injetando dois óleos obrigatórios no mesmo (model, rev), apenas um entra no total
  const testRevParts = [
    { id: 1, model_id: 999, revision_number: 1, part_code: '08233M99200', quantity: 2700 },
    { id: 2, model_id: 999, revision_number: 1, part_code: '082342MAK1LD1', quantity: 1 },
  ];
  const dupOilSummary = computeModelRevision(999, 1, testRevParts, partsMap, null, {
    oilLiters: 2.7,
    oilSaleMode: 'closed_bottle_1l',
  });
  const oilItems = dupOilSummary.items.filter((i) => !i.part.is_optional && isEngineOilPart(i.part));
  assert.equal(oilItems.length, 1, 'Nunca deve somar dois óleos de motor diferentes');

  // 2) Nenhum modelo/revisão do bootstrap pode ter >1 óleo obrigatório
  for (const m of adm.models) {
    for (let rev = 1; rev <= 7; rev++) {
      const s = computeModelRevision(m.id, rev, adm.revision_parts, partsMap, m.labor_price, {
        oilLiters: m.oil_liters,
        oilSaleMode: m.oil_sale_mode,
      });
      const oils = s.items.filter((i) => !i.part.is_optional && isEngineOilPart(i.part));
      assert.ok(oils.length <= 1, `${m.name} rev ${rev} tem mais de 1 óleo`);
    }
  }

  // 3) Revisão sem troca de peças (ex.: CB 500X rev 6) usa aviso exato e total = somente mão de obra
  const cb500x = adm.models.find((m) => m.name === 'CB 500X');
  assert.ok(cb500x);
  const cbRev6 = computeModelRevision(cb500x.id, 6, adm.revision_parts, partsMap, 440, {
    oilLiters: cb500x.oil_liters,
    oilSaleMode: cb500x.oil_sale_mode,
    tmoHours: 0.7,
  });
  assert.equal(isInspectionOnlyRevision(cbRev6), true);
  const msgRev6 = buildWhatsAppScheduleMessage({
    model: cb500x,
    revisionNumber: 6,
    revisionLabel: '6ª Revisão',
    summary: cbRev6,
    includeOptionals: true,
  });
  assert.ok(msgRev6.includes(NO_PARTS_INSPECTION_NOTICE));
  assert.ok(msgRev6.includes('440,00'));
  assert.equal(msgRev6.includes('Kit Limpeza'), false);

  // 4) Kit Revisão sempre no formato 'ou Kit Revisão código X, consultar valor' sem preço do kit
  assert.equal(
    formatKitAlternativeText('0123BK62305'),
    'ou Kit Revisão código 0123BK62305, consultar valor'
  );
  const pop = adm.models.find((m) => m.name === 'POP 110i');
  assert.ok(pop);
  const popRev3 = computeModelRevision(pop.id, 3, adm.revision_parts, partsMap, null, {
    oilLiters: pop.oil_liters,
    oilSaleMode: pop.oil_sale_mode,
  });
  const msgPop3 = buildWhatsAppScheduleMessage({
    model: pop,
    revisionNumber: 3,
    revisionLabel: '3ª Revisão',
    summary: popRev3,
    includeOptionals: false,
  });
  assert.ok(msgPop3.includes('ou Kit Revisão código 0123BK62305, consultar valor'));
  assert.equal(msgPop3.includes('157,37'), false, 'Preço do kit não deve ser exibido');
});
