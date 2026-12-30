import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  buildConsultantScope,
  filterRowsByConsultantScope,
  isConsultantRestrictedRole,
  scopeRelatorioPayloadForConsultant,
} from '../src/utils/consultantScope.ts';
import type { RelatorioPayload } from '../src/types/relatorio.ts';

const read = (relPath: string) => readFileSync(relPath, 'utf8');

test('mecanico is unrestricted and sees all consultants and technicians without Microwork aliases', () => {
  assert.equal(isConsultantRestrictedRole('mecanico'), false);
  assert.equal(isConsultantRestrictedRole('gestor'), false);
  assert.equal(isConsultantRestrictedRole('admin'), false);
  assert.equal(isConsultantRestrictedRole('superadmin'), false);
  assert.equal(isConsultantRestrictedRole('consultant'), true);

  const mecanicoScope = buildConsultantScope({
    role: 'mecanico',
    name: 'Conta Oficina',
    email: 'oficina@rodaleve.com.br',
    microworkAliases: [],
  });
  assert.deepEqual(mecanicoScope, {
    isRestricted: false,
    hasLink: true,
    aliases: [],
    normalizedAliases: [],
    warningMessage: null,
  });

  const rows = [
    { consultor: 'Lázaro Victor', tecnico: 'Marcos', valor: 100 },
    { consultor: 'Kailane Almeida', tecnico: 'Danilo', valor: 200 },
    { consultor: 'Ana Caroline', tecnico: 'Welbes', valor: 300 },
    { consultor: 'Rafael Sertão', tecnico: 'Danilho', valor: 400 },
  ];
  assert.equal(filterRowsByConsultantScope(rows, mecanicoScope, (r) => r.consultor).length, 4);

  // Ensure consultant without aliases stays restricted (existing behavior preserved)
  const unlinkedConsultant = buildConsultantScope({
    role: 'consultant',
    name: 'Consultor Sem Vínculo',
    microworkAliases: [],
  });
  assert.equal(unlinkedConsultant.isRestricted, true);
  assert.equal(unlinkedConsultant.hasLink, false);
  assert.ok(unlinkedConsultant.warningMessage);
  assert.equal(filterRowsByConsultantScope(rows, unlinkedConsultant, (r) => r.consultor).length, 0);

  const linkedConsultant = buildConsultantScope({
    role: 'consultant',
    name: 'Kailane Almeida',
    microworkAliases: ['Kailane Almeida'],
  });
  assert.equal(linkedConsultant.isRestricted, true);
  assert.equal(linkedConsultant.hasLink, true);
  assert.equal(filterRowsByConsultantScope(rows, linkedConsultant, (r) => r.consultor).length, 1);

  // Verify scopeRelatorioPayloadForConsultant preserves every consultant & technician for mecanico
  const payload = {
    source: 'import',
    lastUpdatedAt: '2026-12-01T12:00:00Z',
    filters: {
      mes: '2026-12',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-31',
      consultor: 'TODOS',
      tecnico: 'TODOS',
      tipoOs: 'TODOS',
    },
    summary: {
      pecas: 1000,
      maoDeObra: 500,
      totalOficina: 1500,
      passagens: 4,
      ticketMedio: 375,
      faturamentoDia: 50,
    },
    mixMercadorias: [],
    serieDiaria: [],
    performanceConsultor: [
      { nome: 'Lázaro Victor', passagens: 1, pecas: 250, maoDeObra: 125, total: 375 },
      { nome: 'Kailane Almeida', passagens: 1, pecas: 250, maoDeObra: 125, total: 375 },
      { nome: 'Ana Caroline', passagens: 1, pecas: 250, maoDeObra: 125, total: 375 },
      { nome: 'Rafael Sertão', passagens: 1, pecas: 250, maoDeObra: 125, total: 375 },
    ],
    performanceTecnico: [
      { nome: 'Marcos', passagens: 2, pecas: 500, maoDeObra: 250, total: 750 },
      { nome: 'Danilo', passagens: 2, pecas: 500, maoDeObra: 250, total: 750 },
    ],
    topProdutos: [],
    rentabilidadePecas: { custo: 0, venda: 0, lucro: 0, margemPercent: 0 },
    filterOptions: {
      consultores: ['Lázaro Victor', 'Kailane Almeida', 'Ana Caroline', 'Rafael Sertão'],
      tecnicos: ['Marcos', 'Danilo'],
      tiposOs: ['EXTERNA'],
    },
  } as unknown as RelatorioPayload;

  const scopedMecanico = scopeRelatorioPayloadForConsultant(payload, mecanicoScope);
  assert.equal(scopedMecanico.performanceConsultor.length, 4);
  assert.equal(scopedMecanico.performanceTecnico.length, 2);
  assert.equal(scopedMecanico.filterOptions.consultores.length, 4);
  assert.equal(scopedMecanico.filterOptions.tecnicos.length, 2);
});

test('staffProfiles keeps isAuthorizedStaffRole/isGestorOrAdminRole/isAdminRole false for mecanico', () => {
  const src = read('src/lib/staffProfiles.ts');
  assert.match(src, /export type StaffRole = 'superadmin' \| 'admin' \| 'gestor' \| 'consultant' \| 'mecanico';/);
  assert.match(src, /export function isMecanicoRole\([\s\S]*?return norm === 'mecanico';/);
  assert.match(
    src,
    /export function isAuthorizedStaffRole\([\s\S]*?return norm === 'superadmin' \|\| norm === 'admin' \|\| norm === 'gestor' \|\| norm === 'consultant';/
  );
  assert.match(
    src,
    /export function isGestorOrAdminRole\([\s\S]*?return norm === 'superadmin' \|\| norm === 'admin' \|\| norm === 'gestor';/
  );
  assert.match(
    src,
    /export function isAdminRole\([\s\S]*?return norm === 'superadmin' \|\| norm === 'admin';/
  );
  assert.match(
    src,
    /export function isReportViewerRole\([\s\S]*?return isAuthorizedStaffRole\(role\) \|\| isMecanicoRole\(role\);/
  );
  assert.match(src, /raw === 'mecanico'/);
});

test('Equipe Autorizada UI includes exact Mecânico/Técnico label, badge, and optional Microwork text', () => {
  const src = read('src/components/admin/StaffAccessPanel.tsx');
  assert.ok(
    src.includes("'Mecânico/Técnico (relatório — todos os técnicos e consultores)'"),
    'Missing exact dropdown option label for mecanico'
  );
  assert.match(src, /mecanico: 'Mecânico\/Técnico'/);
  assert.match(src, /<option value="mecanico">\{MECANICO_ROLE_OPTION_LABEL\}<\/option>/g);
  assert.match(src, /ROLE_BADGE_CLASSES\[inv\.role\]/);
  assert.match(src, /ROLE_BADGE_CLASSES\[prof\.role\]/);
  assert.match(src, /inv\.role === 'consultant' \|\| inv\.role === 'mecanico'/);
  assert.match(src, /prof\.role === 'consultant' \|\| prof\.role === 'mecanico'/);
  assert.match(src, /Não obrigatório para Mecânico\/Técnico/);
});

test('RelatorioPage and ProductSalesSection enforce read-only UI for mecanico', () => {
  const relatorioSrc = read('src/components/relatorio/RelatorioPage.tsx');
  assert.match(relatorioSrc, /const isMecanico = isMecanicoRole\(effectiveAuthUser\?\.role\);/);
  assert.match(relatorioSrc, /const canImportRelatorio = !isMecanico;/);
  assert.match(relatorioSrc, /canImport=\{canImportRelatorio\}/);
  assert.ok(
    !relatorioSrc.includes('canImport={true}'),
    'RelatorioPage must not hardcode canImport={true}'
  );
  assert.match(relatorioSrc, /if \(isMecanico\) \{\s*return;\s*\}/);
  assert.match(relatorioSrc, /if \(isMecanico \|\| syncInFlightRef\.current \|\| isSyncing\) return;/);
  assert.match(relatorioSrc, /!isMecanico && boxContent/);
  assert.match(relatorioSrc, /!isMecanico && seguradorasContent/);
  assert.match(relatorioSrc, /\{canImportRelatorio && \(/);

  const productSrc = read('src/components/relatorio/ProductSalesSection.tsx');
  assert.match(productSrc, /canImport\?: boolean;/);
  assert.match(productSrc, /if \(!canImport\)/);
  assert.match(productSrc, /\{\(canImport \|\| canClearBase\) && \(/);
});

test('routing keeps isAdminLoggedIn false and redirects mecanico to /relatorio', () => {
  const appSrc = read('src/App.tsx');
  assert.match(appSrc, /loggedUser\.role !== 'mecanico'/);
  assert.match(appSrc, /navigate\(loggedUser\.role === 'mecanico' \? '\/relatorio' : '\/gestor'\)/);
  assert.match(appSrc, /authUser\.role === 'mecanico'/);

  const adminPanelSrc = read('src/components/admin/AdminPanel.tsx');
  assert.match(adminPanelSrc, /if \(user\.role === 'mecanico'\) \{\s*onNavigate\('\/relatorio'\);/);
  assert.match(adminPanelSrc, /onNavigateRef\.current\('\/relatorio'\)/);
});

test('server middleware, routes, and firestore.rules restrict mecanico to read-only report access', () => {
  const authSrc = read('src/middleware/auth.ts');
  assert.match(authSrc, /req\.adminUser\.role === 'mecanico'/);
  assert.match(authSrc, /export const requireNotMecanicoWrite/);
  assert.match(authSrc, /code: 'READ_ONLY_ROLE'/);

  const serverSrc = read('server.ts');
  for (const routeSnippet of [
    "app.post('/api/box/sync', requirePanelOrStaffAuth, requireNotMecanicoWrite",
    "app.post('/api/relatorio/sync', requirePanelOrStaffAuth, requireNotMecanicoWrite",
    "app.post('/api/microwork/terceiro', requirePanelOrStaffAuth, requireNotMecanicoWrite",
    "app.post('/api/mw/box', requireGestorAgentAuth, requireNotMecanicoWrite",
    "app.post('/api/mw/relatorio', requireGestorAgentAuth, requireNotMecanicoWrite",
    "app.post('/api/mw/seguradoras', requireGestorAgentAuth, requireNotMecanicoWrite",
    "app.post('/api/box/sync-fallback', requirePanelOrStaffAuth, requireNotMecanicoWrite",
    "app.post('/api/seguradoras/insurers', requireAuth, requireNotMecanicoWrite",
    "app.post('/api/seguradoras/orders', requireAuth, requireNotMecanicoWrite",
    "app.put('/api/seguradoras/orders/:id', requireAuth, requireNotMecanicoWrite",
    "app.delete('/api/seguradoras/orders/:id', requireAuth, requireNotMecanicoWrite",
    "app.post('/api/seguradoras/orders/merge', requireAuth, requireNotMecanicoWrite",
  ]) {
    assert.ok(serverSrc.includes(routeSnippet), `Missing requireNotMecanicoWrite on ${routeSnippet}`);
  }

  const rulesSrc = read('firestore.rules');
  // isAuthorizedStaff must NOT include mecanico
  const authStaffBlock = rulesSrc.match(/function isAuthorizedStaff\(\) \{[\s\S]*?\}/)?.[0] || '';
  assert.ok(authStaffBlock && !authStaffBlock.includes("'mecanico'"), 'isAuthorizedStaff must exclude mecanico');

  // isReportViewer MUST include mecanico
  const viewerBlock = rulesSrc.match(/function isReportViewer\(\) \{[\s\S]*?\}/)?.[0] || '';
  assert.ok(viewerBlock && viewerBlock.includes("'mecanico'"), 'isReportViewer must include mecanico');

  // internal_imports allows get only for relatorio/osAberto for mecanico (unit-scoped), list stays isGestorOrAdmin
  assert.match(rulesSrc, /isReportViewer\(\) && importDocBaseTab\(docId\) in \['relatorio', 'osAberto'\]/);
  assert.match(
    rulesSrc,
    /match \/internal_imports\/\{docId\} \{[\s\S]*?allow list: if isGestorOrAdmin\(\);/
  );
  // Writes remain restricted to canWriteUnit (isGestorOrAdmin / isAuthorizedStaff of same unit) / isGestorOrAdmin
  assert.match(rulesSrc, /match \/relatorio_product_imports\/\{docId\} \{[\s\S]*?allow create, update: if isValidProductDocId\(docId\)[\s\S]*?canWriteUnit\(importDocUnit\(docId\)\)/);
  assert.match(rulesSrc, /match \/internal_config\/\{configId\} \{[\s\S]*?allow create, update: if isGestorOrAdmin\(\)/);
  assert.match(rulesSrc, /match \/internal_tecnico_photos\/\{photoId\} \{[\s\S]*?allow create, update: if isGestorOrAdmin\(\)/);
});
