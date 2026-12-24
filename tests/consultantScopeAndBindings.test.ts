import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildConsultantScope,
  filterOrdersByConsultantScope,
  filterRowsByConsultantScope,
  parseMicroworkAliasesInput,
} from '../src/utils/consultantScope.ts';
import {
  detectRemoteTimestampConflict,
  QUOTA_COOLDOWN_MS,
} from '../src/lib/offlineMutationQueue.ts';
import { DEFAULT_SEGURADORAS_SEO_CONFIG } from '../src/utils/panelModuleConfig.ts';

test('parseMicroworkAliasesInput cleans, splits, and deduplicates aliases', () => {
  const parsed = parseMicroworkAliasesInput('Carol Silva; carol silva, ANA CAROL\nCarol Silva');
  assert.deepEqual(parsed, ['Carol Silva', 'ANA CAROL']);
});

test('consultant scope isolates Carol even when report contains multiple consultants', () => {
  const carolScope = buildConsultantScope({
    role: 'consultant',
    name: 'Carol',
    microworkAliases: ['Carol Silva'],
  });
  assert.equal(carolScope.isRestricted, true);
  assert.equal(carolScope.hasLink, true);

  const importedRows = [
    { os: '1001', consultor: 'CAROL SILVA' },
    { os: '1002', consultor: 'Lázaro Victor' },
    { os: '1003', consultor: 'Kailane Souza' },
    { os: '1004', consultor: 'CAROL SILVA NETO' },
  ];
  const visible = filterRowsByConsultantScope(importedRows, carolScope);
  assert.deepEqual(
    visible.map((r) => r.os),
    ['1001', '1004'],
  );

  const sheetRows = [
    { id: 'r1', dedupKey: 'k1', cells: { os: '2001', consultor: 'CAROL SILVA' } },
    { id: 'r2', dedupKey: 'k2', cells: { os: '2002', consultor: 'Lázaro Victor' } },
    { id: 'r3', dedupKey: 'k3', cells: { os: '2003', consultor: 'Kailane Souza' } },
  ];
  const visibleSheet = filterRowsByConsultantScope(sheetRows, carolScope);
  assert.deepEqual(
    visibleSheet.map((r) => r.id),
    ['r1'],
  );

  const orders = [
    { os_number: '10', consultant_name: 'Lázaro Victor', consultant_username: 'lazaro' },
    { os_number: '11', consultant_name: 'Carol Silva', consultant_username: 'carol' },
  ];
  const visibleOrders = filterOrdersByConsultantScope(orders, carolScope);
  assert.deepEqual(
    visibleOrders.map((o) => o.os_number),
    ['11'],
  );
});

test('unlinked consultant sees zero records and gets clear warning', () => {
  const unlinkedScope = buildConsultantScope({
    role: 'consultant',
    name: 'Novo Consultor',
    microworkAliases: [],
  });
  assert.equal(unlinkedScope.isRestricted, true);
  assert.equal(unlinkedScope.hasLink, false);
  assert.ok(unlinkedScope.warningMessage?.includes('Nome no Microwork'));

  const rows = [
    { os: '1', consultor: 'Novo Consultor' },
    { os: '2', consultor: 'Lázaro' },
  ];
  assert.equal(filterRowsByConsultantScope(rows, unlinkedScope).length, 0);
  assert.equal(
    filterOrdersByConsultantScope(
      [{ os_number: '1', consultant_name: 'Novo Consultor' }],
      unlinkedScope,
    ).length,
    0,
  );
});

test('gestor and admin are unrestricted across all records', () => {
  for (const role of ['gestor', 'admin', 'superadmin']) {
    const scope = buildConsultantScope({ role, microworkAliases: [] });
    assert.equal(scope.isRestricted, false);
    assert.equal(scope.hasLink, true);
    const rows = [{ os: '1', consultor: 'Carol' }, { os: '2', consultor: 'Lázaro' }];
    assert.equal(filterRowsByConsultantScope(rows, scope).length, 2);
  }
});

test('offline queue conflict detection respects 2s tolerance and 10m quota cooldown', () => {
  assert.equal(QUOTA_COOLDOWN_MS, 10 * 60_000);
  assert.equal(
    detectRemoteTimestampConflict('2026-12-23T12:00:00.000Z', '2026-12-23T12:00:01.000Z'),
    false,
  );
  assert.equal(
    detectRemoteTimestampConflict('2026-12-23T12:00:00.000Z', '2026-12-23T12:00:10.000Z'),
    true,
  );
  assert.equal(detectRemoteTimestampConflict(null, '2026-12-23T12:00:10.000Z'), false);
});

test('seguradoras SEO defaults match requested title, description, and noindex policy', () => {
  assert.equal(DEFAULT_SEGURADORAS_SEO_CONFIG.meta_title, 'Painel Seguradoras | Rodaleve');
  assert.equal(
    DEFAULT_SEGURADORAS_SEO_CONFIG.meta_description,
    'Seguradoras e Associações — Controle de O.S., vistorias complementares, peças e liberação da oficina Rodaleve.',
  );
  assert.equal(DEFAULT_SEGURADORAS_SEO_CONFIG.robots_policy, 'noindex, nofollow');
});

test('insurer bindings seed mappings, CNPJ matching, and WhatsApp helper', async () => {
  const {
    SEEDED_INSURER_BINDINGS,
    buildSeededBindingsList,
    resolveInsurerByBinding,
    findUnlinkedMicroworkNames,
    normalizeCnpj,
  } = await import('../src/lib/insurerBindings.ts');
  const {
    DEFAULT_MANAGER_WHATSAPP,
    buildHistoryRequestWhatsAppUrl,
    getReportLabelForTab,
  } = await import('../src/lib/internalHistorySettings.ts');

  assert.equal(SEEDED_INSURER_BINDINGS.length, 23);
  for (const seed of SEEDED_INSURER_BINDINGS) {
    assert.deepEqual(seed.cnpjs, [], `Seed ${seed.insurerId} must not invent CNPJs`);
  }

  const bindings = buildSeededBindingsList();
  const ative = resolveInsurerByBinding(
    'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
    undefined,
    bindings,
  );
  assert.equal(ative?.insurerId, 'ative-motos');
  assert.equal(
    resolveInsurerByBinding('ATLAS BRASIL CLUBE DE BENEIFICOS', undefined, bindings)?.insurerId,
    'atlas',
  );
  assert.equal(
    resolveInsurerByBinding('YELUM SEGUROS S.A', undefined, bindings)?.insurerId,
    'liberty-yelum',
  );

  // Explicit CNPJ lookup
  const withCnpj = bindings.map((b) =>
    b.insurerId === 'allianz' ? { ...b, cnpjs: [normalizeCnpj('61.573.796/0001-66')] } : b,
  );
  assert.equal(
    resolveInsurerByBinding('NOME DIFERENTE', '61.573.796/0001-66', withCnpj)?.insurerId,
    'allianz',
  );

  const unlinked = findUnlinkedMicroworkNames(
    [
      { insurer_name: 'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE', os_number: '1' },
      { insurer_name: 'SEGURADORA DESCONHECIDA LTDA', os_number: '2' },
      { insurer_name: 'SEGURADORA DESCONHECIDA LTDA', os_number: '2' },
      { insurer_name: 'SEGURADORA DESCONHECIDA LTDA', os_number: '3' },
    ],
    bindings,
    [],
  );
  assert.equal(unlinked.length, 1);
  assert.equal(unlinked[0].rawName, 'SEGURADORA DESCONHECIDA LTDA');
  assert.equal(unlinked[0].orderCount, 2);
  assert.equal(unlinked[0].rowCount, 3);

  assert.equal(DEFAULT_MANAGER_WHATSAPP, '5577998769932');
  assert.equal(getReportLabelForTab('box'), 'relatório do Box');
  assert.equal(getReportLabelForTab('relatorio'), 'relatório de Vendas');
  assert.equal(getReportLabelForTab('seguradoras'), 'relatório de Seguradoras');

  const url = buildHistoryRequestWhatsAppUrl({
    tabKey: 'seguradoras',
    periodStart: '2025-01-01',
    periodEnd: '2025-01-31',
    consultantName: 'Carol',
    reason: 'Auditoria',
  });
  assert.ok(url.startsWith('https://wa.me/5577998769932?text='));
  const decoded = decodeURIComponent(url.split('?text=')[1]);
  assert.ok(decoded.includes('relatório de Seguradoras'));
  assert.ok(decoded.includes('01/01/2025 a 31/01/2025'));
  assert.ok(decoded.includes('Carol'));
  assert.ok(decoded.includes('Auditoria'));
});

test('ReleaseTerm customer resolution rejects insurer names and SVG percentage logos get pixel dimensions', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolveReleaseTermCustomerName, ensureSvgLogoDimensions } = await import(
    '../src/utils/releaseTermHelpers.ts'
  );
  const { buildSeededBindingsList, findLogoUsingBindings } = await import(
    '../src/lib/insurerBindings.ts'
  );

  const bindings = buildSeededBindingsList();

  // Caso normal: cliente real permanece intacto
  assert.equal(
    resolveReleaseTermCustomerName(
      {
        customer_name: 'MARIA SILVA SANTOS',
        insurer_name: 'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
      },
      [],
      bindings,
    ),
    'MARIA SILVA SANTOS',
  );

  // Caso corrompido: se o nome da seguradora/associação vier no campo customer_name, não pode sair como cliente
  assert.equal(
    resolveReleaseTermCustomerName(
      {
        customer_name: 'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
        insurer_name: 'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
      },
      [],
      bindings,
    ),
    '',
  );

  assert.equal(
    resolveReleaseTermCustomerName(
      {
        customer_name: 'Ative Motos',
        insurer_name: 'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
      },
      [],
      bindings,
    ),
    '',
  );

  // Logo vinculada da Ative Motos encontra automaticamente mesmo com chave alias no mapa
  const ativeLogo = findLogoUsingBindings(
    'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
    undefined,
    bindings,
    {
      'ative-custom': {
        logoId: 'ative-custom',
        insurer_name: 'Ative Motos',
        entity_type: 'Associação',
        mime_type: 'image/png',
        data_url: 'data:image/png;base64,AAA=',
        updatedByUid: 'admin',
        updatedByName: 'Admin',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    },
  );
  assert.equal(ativeLogo?.insurer_name, 'Ative Motos');

  // SVG com width="100%" / height="100%" ganha dimensões em px para não colapsar
  const pctSvg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 200 100"><rect width="200" height="100"/></svg>',
  )}`;
  const fixedSvg = ensureSvgLogoDimensions(pctSvg);
  const decodedSvg = decodeURIComponent(fixedSvg.split(',')[1]);
  assert.match(decodedSvg, /\bwidth="160"/);
  assert.match(decodedSvg, /\bheight="80"/);

  // Termo de Liberação não salva na nuvem e não possui botão Salvar dados
  const modalSrc = readFileSync('src/components/seguradoras/ReleaseTermModal.tsx', 'utf8');
  assert.equal(modalSrc.includes('saveSeguradoraReleaseTerm'), false);
  assert.equal(modalSrc.includes('Salvar dados'), false);

  const tabSrc = readFileSync('src/components/admin/TabSeguradoras.tsx', 'utf8');
  assert.equal(tabSrc.includes('subscribeSeguradoraReleaseTerms'), false);
  assert.ok(tabSrc.includes('saveSeguradoraChecklistUpdate'));

  // Assinatura do consultor no PDF inclui foto circular quando cadastrada e iniciais no fallback
  const { buildReleaseTermConsultantSignatureHtml } = await import(
    '../src/utils/releaseTermHelpers.ts'
  );
  const withPhotoHtml = buildReleaseTermConsultantSignatureHtml({
    consultantName: 'Ana Caroline',
    consultantPhotoUrl: 'data:image/jpeg;base64,/9j/4AAQ',
  });
  assert.match(withPhotoHtml, /<img src="data:image\/jpeg;base64,\/9j\/4AAQ"/);
  assert.match(withPhotoHtml, /class="sig-avatar"/);
  assert.match(withPhotoHtml, />Ana Caroline</);

  const fallbackHtml = buildReleaseTermConsultantSignatureHtml({
    consultantName: 'Kailane Almeida',
    consultantPhotoUrl: '',
  });
  assert.match(fallbackHtml, /class="sig-initials">KA</);
});

