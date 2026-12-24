import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSeededBindingsList,
  findLogoUsingBindings,
  findUnlinkedMicroworkNames,
  mergeBindingsWithSeeds,
  resolveInsurerByBinding,
  type InsurerBindingDoc,
} from '../src/lib/insurerBindings.ts';
import {
  isSeededOfficialLogoRecord,
  mergeSeededOfficialLogos,
  SEEDED_OFFICIAL_INSURER_LOGOS,
} from '../src/lib/officialInsurerLogosSeed.ts';
import { mergeCloudInsurerCatalogWithSeed } from '../src/lib/firestoreSync.ts';
import {
  findLogoForInsurerName,
  hintLogoNeedsDarkBackdrop,
  resolveCanonicalInsurerId,
} from '../src/lib/seguradorasLogosSync.ts';
import { DEFAULT_INSURERS_SEED } from '../src/utils/seguradoras.ts';
import { resolveReleaseTermCustomerName } from '../src/utils/releaseTermHelpers.ts';
import type { InsurerCompany, SeguradoraLogoRecord } from '../src/types.ts';

test('8 nomes exatos do Microwork: vínculos, cadastros, logos oficiais, pendências e não-duplicidade', () => {
  const bindings = buildSeededBindingsList();
  const insurers: InsurerCompany[] = mergeCloudInsurerCatalogWithSeed([], DEFAULT_INSURERS_SEED);

  // Protecar deve aparecer apenas 1 vez (sem duplicar ao vincular AAPVC PROTEÇÃO VEÍCULAR)
  const protecarMatches = insurers.filter((i) => i.id === 'protecar' || i.name.toLowerCase().includes('protecar'));
  assert.equal(protecarMatches.length, 1);

  // Nenhum seed inventa CNPJ
  for (const b of bindings) {
    assert.deepEqual(b.cnpjs, [], `Vínculo ${b.bindingId} não deve inventar CNPJ`);
  }

  // Logos oficiais seed + logo manual simulada da Protecar
  const manualProtecarLogo: SeguradoraLogoRecord = {
    logoId: 'protecar',
    insurer_name: 'Protecar',
    entity_type: 'Associação',
    mime_type: 'image/png',
    data_url: 'data:image/png;base64,AAAA',
    updatedByUid: 'uid-gestor-manual',
    updatedByName: 'Gestor Teste',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    cacheSource: 'cloud',
    pendingSync: false,
  };
  const manualSompoOverride: SeguradoraLogoRecord = {
    logoId: 'sompo-seguros',
    insurer_name: 'Sompo Seguros',
    entity_type: 'Seguradora',
    mime_type: 'image/png',
    data_url: 'data:image/png;base64,MANUALOVERRIDE',
    updatedByUid: 'uid-gestor-manual',
    updatedByName: 'Gestor Teste',
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    cacheSource: 'cloud',
    pendingSync: false,
  };

  const mergedLogos = mergeSeededOfficialLogos({
    protecar: manualProtecarLogo,
  });

  // 1) AAPVC PROTEÇÃO VEÍCULAR -> existente Protecar (reaproveita logo já cadastrada)
  const b1 = resolveInsurerByBinding('AAPVC PROTEÇÃO VEÍCULAR', undefined, bindings);
  assert.equal(b1?.insurerId, 'protecar');
  assert.equal(resolveCanonicalInsurerId('AAPVC PROTEÇÃO VEÍCULAR'), 'protecar');
  const logo1 = findLogoUsingBindings('AAPVC PROTEÇÃO VEÍCULAR', undefined, bindings, mergedLogos);
  assert.equal(logo1?.logoId, 'protecar');
  assert.equal(logo1?.data_url, manualProtecarLogo.data_url);

  // 2) Não informada -> PENDENTE (sem cadastro, não vincula a Outras Seguradoras)
  assert.equal(resolveInsurerByBinding('Não informada', undefined, bindings), null);
  assert.equal(resolveCanonicalInsurerId('Não informada'), null);
  assert.equal(
    insurers.some((i) => i.name.toLowerCase() === 'não informada' || i.name.toLowerCase() === 'nao informada'),
    false
  );

  // 3) COOPERATIVA DE CONSUMO DOS TRANSPORTADORES -> PENDENTE (ambíguo e sem CNPJ)
  assert.equal(resolveInsurerByBinding('COOPERATIVA DE CONSUMO DOS TRANSPORTADORES', undefined, bindings), null);
  assert.equal(resolveCanonicalInsurerId('COOPERATIVA DE CONSUMO DOS TRANSPORTADORES'), null);
  assert.equal(
    insurers.some((i) => i.name.toLowerCase().includes('cooperativa de consumo')),
    false
  );

  // 4) PROTEGE MAIS AUTO CLUBE BENEFICIOS -> nova Associação + logo oficial (light wordmark)
  const b4 = resolveInsurerByBinding('PROTEGE MAIS AUTO CLUBE BENEFICIOS', undefined, bindings);
  assert.equal(b4?.insurerId, 'protege-mais-auto-clube');
  assert.equal(insurers.find((i) => i.id === 'protege-mais-auto-clube')?.entity_type, 'Associação');
  const logo4 = findLogoUsingBindings('PROTEGE MAIS AUTO CLUBE BENEFICIOS', undefined, bindings, mergedLogos);
  assert.equal(logo4?.logoId, 'protege-mais-auto-clube');
  assert.ok(logo4?.data_url.startsWith('data:image/png;base64,'));
  assert.equal(hintLogoNeedsDarkBackdrop('Protege Mais Auto Clube'), true);

  // 5) ASSOCI DE BENEFI AUTOMOTIVOS PROTEMAX -> nova Associação + logo PENDENTE
  const b5 = resolveInsurerByBinding('ASSOCI DE BENEFI AUTOMOTIVOS PROTEMAX', undefined, bindings);
  assert.equal(b5?.insurerId, 'protemax');
  assert.equal(insurers.find((i) => i.id === 'protemax')?.entity_type, 'Associação');
  assert.equal(
    findLogoUsingBindings('ASSOCI DE BENEFI AUTOMOTIVOS PROTEMAX', undefined, bindings, mergedLogos),
    null
  );

  // 6) ALAMO ASSOCIACAO DE ASSISTENCIA E BENEFICIOS -> nova Associação + logo oficial
  const b6 = resolveInsurerByBinding('ALAMO ASSOCIACAO DE ASSISTENCIA E BENEFICIOS', undefined, bindings);
  assert.equal(b6?.insurerId, 'alamo-beneficios');
  assert.equal(insurers.find((i) => i.id === 'alamo-beneficios')?.entity_type, 'Associação');
  const logo6 = findLogoUsingBindings('ALAMO ASSOCIACAO DE ASSISTENCIA E BENEFICIOS', undefined, bindings, mergedLogos);
  assert.equal(logo6?.logoId, 'alamo-beneficios');
  assert.ok(logo6?.data_url.startsWith('data:image/png;base64,'));

  // 7) SOMPO SEGUROS S.A (e variação com ponto final) -> nova Seguradora + logo oficial
  const b7 = resolveInsurerByBinding('SOMPO SEGUROS S.A', undefined, bindings);
  const b7Dot = resolveInsurerByBinding('SOMPO SEGUROS S.A.', undefined, bindings);
  assert.equal(b7?.insurerId, 'sompo-seguros');
  assert.equal(b7Dot?.insurerId, 'sompo-seguros');
  assert.equal(insurers.find((i) => i.id === 'sompo-seguros')?.entity_type, 'Seguradora');
  const logo7 = findLogoUsingBindings('SOMPO SEGUROS S.A', undefined, bindings, mergedLogos);
  assert.equal(logo7?.logoId, 'sompo-seguros');
  assert.ok(logo7?.data_url.startsWith('data:image/png;base64,'));

  // 8) TOTTALMOTOS ASSOCIACAO DE BENEFICIOS MUTUOS -> nova Associação + logo oficial do app Tottal Motos
  const b8 = resolveInsurerByBinding('TOTTALMOTOS ASSOCIACAO DE BENEFICIOS MUTUOS', undefined, bindings);
  assert.equal(b8?.insurerId, 'tottal-motos');
  assert.equal(insurers.find((i) => i.id === 'tottal-motos')?.entity_type, 'Associação');
  const logo8 = findLogoUsingBindings('TOTTALMOTOS ASSOCIACAO DE BENEFICIOS MUTUOS', undefined, bindings, mergedLogos);
  assert.equal(logo8?.logoId, 'tottal-motos');
  assert.ok(logo8?.data_url.startsWith('data:image/jpeg;base64,'));

  // Garantir que Tottal Car / Total Motos Car NÃO batem com Tottal Motos!
  assert.equal(resolveInsurerByBinding('TOTTAL CAR PROTECAO VEICULAR', undefined, bindings), null);
  assert.equal(resolveInsurerByBinding('TOTAL MOTOS CAR', undefined, bindings), null);
  assert.equal(resolveCanonicalInsurerId('TOTTAL CAR'), null);
  assert.equal(resolveCanonicalInsurerId('TOTAL MOTOS'), null);

  // Garantir que mergeSeededOfficialLogos NUNCA sobrescreve logo manual da nuvem
  const mergedWithOverride = mergeSeededOfficialLogos({
    'sompo-seguros': manualSompoOverride,
  });
  assert.equal(mergedWithOverride['sompo-seguros'].data_url, manualSompoOverride.data_url);
  assert.equal(isSeededOfficialLogoRecord(mergedWithOverride['sompo-seguros']), false);
  assert.equal(isSeededOfficialLogoRecord(SEEDED_OFFICIAL_INSURER_LOGOS['alamo-beneficios']), true);

  // Garantir que findUnlinkedMicroworkNames retorna apenas os 2 pendentes com motivo claro
  const unlinked = findUnlinkedMicroworkNames(
    [
      { insurer_name: 'AAPVC PROTEÇÃO VEÍCULAR', os_number: '1' },
      { insurer_name: 'Não informada', os_number: '2' },
      { insurer_name: 'COOPERATIVA DE CONSUMO DOS TRANSPORTADORES', os_number: '3' },
      { insurer_name: 'PROTEGE MAIS AUTO CLUBE BENEFICIOS', os_number: '4' },
      { insurer_name: 'ASSOCI DE BENEFI AUTOMOTIVOS PROTEMAX', os_number: '5' },
      { insurer_name: 'ALAMO ASSOCIACAO DE ASSISTENCIA E BENEFICIOS', os_number: '6' },
      { insurer_name: 'SOMPO SEGUROS S.A', os_number: '7' },
      { insurer_name: 'TOTTALMOTOS ASSOCIACAO DE BENEFICIOS MUTUOS', os_number: '8' },
    ],
    bindings,
    insurers
  );
  assert.equal(unlinked.length, 2);
  const naoInf = unlinked.find((u) => u.rawName === 'Não informada');
  const coop = unlinked.find((u) => u.rawName === 'COOPERATIVA DE CONSUMO DOS TRANSPORTADORES');
  assert.ok(naoInf?.pendingReason?.includes('Microwork'));
  assert.ok(coop?.pendingReason?.includes('CNPJ'));

  // Garantir que nomes vinculados não vazam como cliente no Termo de Liberação
  assert.equal(
    resolveReleaseTermCustomerName(
      { customer_name: 'AAPVC PROTEÇÃO VEÍCULAR', insurer_name: 'AAPVC PROTEÇÃO VEÍCULAR' },
      insurers,
      bindings
    ),
    ''
  );
  assert.equal(
    resolveReleaseTermCustomerName(
      { customer_name: 'SOMPO SEGUROS S.A', insurer_name: 'SOMPO SEGUROS S.A' },
      insurers,
      bindings
    ),
    ''
  );

  // Fallback de busca direta por nome (usado no Termo de Liberação) também resolve
  assert.equal(findLogoForInsurerName(mergedLogos, 'SOMPO SEGUROS S.A')?.logoId, 'sompo-seguros');
  assert.equal(findLogoForInsurerName(mergedLogos, 'AAPVC PROTEÇÃO VEÍCULAR')?.logoId, 'protecar');
});

test('mergeBindingsWithSeeds preserva aliases novos quando existe seed remoto antigo e preserva cadastros customizados', () => {
  const oldSeedProtecar: InsurerBindingDoc = {
    bindingId: 'protecar',
    insurerId: 'protecar',
    insurerName: 'Protecar',
    aliases: ['PROTECAR'],
    legalNames: ['PROTECAR'],
    tradeNames: ['Protecar'],
    cnpjs: [],
    source: 'seed',
    updatedByUid: 'system-seed',
    updatedByName: 'Catálogo Inicial Rodaleve',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  };
  const customBinding: InsurerBindingDoc = {
    bindingId: 'empresa-personalizada',
    insurerId: 'empresa-personalizada',
    insurerName: 'Empresa Personalizada',
    aliases: ['EMPRESA CUSTOM LTDA'],
    legalNames: ['EMPRESA CUSTOM LTDA'],
    tradeNames: ['Empresa Personalizada'],
    cnpjs: [],
    source: 'manual',
    updatedByUid: 'uid-gestor',
    updatedByName: 'Gestor',
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  };

  const merged = mergeBindingsWithSeeds([oldSeedProtecar, customBinding]);
  assert.equal(
    resolveInsurerByBinding('AAPVC PROTEÇÃO VEÍCULAR', undefined, merged)?.insurerId,
    'protecar'
  );
  assert.equal(
    resolveInsurerByBinding('EMPRESA CUSTOM LTDA', undefined, merged)?.insurerId,
    'empresa-personalizada'
  );
});
