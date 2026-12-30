import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_VISITOR_APPEARANCE_PREFERENCES,
  loadAppearancePreferences,
  loadVisitorAppearancePreferences,
  resetVisitorAppearancePreferences,
  resolveVisitorIsDark,
  saveAppearancePreferences,
  saveVisitorAppearancePreferences,
  setActiveAppearanceUser,
} from '../src/utils/appearancePreferences.ts';
import {
  formatSpreadsheetDateBR,
  getTabDisplayName,
} from '../src/utils/localSpreadsheetImport.ts';
import { adaptImportedRowsToBoxOrders } from '../src/utils/localSpreadsheetAdapters.ts';
import { buildConsultorAndTecnicoRankings } from '../src/utils/relatorioRankings.ts';
import {
  defaultFreeFirstTwoLaborForModel,
  getLaborBadgeText,
  isFreeLaborRevision,
} from '../src/utils/pricing.ts';
import {
  getLocalWebpSiblingUrl,
  resolvePublicMediaUrl,
  toRemoteOfficialMediaUrl,
} from '../src/utils/mediaUrl.ts';
import { SEED_IMAGES } from '../src/server/seedData.ts';

function installMemoryStorage() {
  const store = new Map<string, string>();
  (globalThis as unknown as { window?: unknown }).window = {
    location: { pathname: '/' },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    dispatchEvent: () => true,
  };
}

test('Item 1: O.S. em Aberto separada do Box, formatação dd/mm/aaaa e chassi preenchido', () => {
  assert.equal(getTabDisplayName('osAberto'), 'O.S. em Aberto');
  assert.equal(formatSpreadsheetDateBR('2026-12-26'), '26/12/2026');
  assert.equal(formatSpreadsheetDateBR('26/12/2026 09:15').split(' ')[0], '26/12/2026');

  const orders = adaptImportedRowsToBoxOrders([
    {
      id: 'row-synthetic-1',
      dedupKey: 'k-syn-1',
      cells: {
        situacaoApontamento: 'Aberta',
        emissao: '2026-12-20',
        dataEntrega: '2026-12-24',
        numeroOs: '88001',
        tipoOs: 'Revisão',
        pessoa: 'Titular Exemplo 01',
        modelo: 'CG 160 TITAN',
        placa: 'SYN1A23',
        chassi: '9C2SYNTHETIC00001',
        solicitacaoCliente: 'Revisão programada',
        consultor: 'Consultor Exemplo A',
        tecnico: 'Tecnico Exemplo A',
        tmoServico: '01:00',
        valorServico: '120,00',
        valorMercadoria: '80,00',
        valorTotal: '200,00',
      },
    },
  ]);

  assert.equal(orders.length, 1);
  assert.equal(orders[0].os, '88001');
  assert.equal(orders[0].chassi, '9C2SYNTHETIC00001');
  assert.equal(orders[0].cliente, 'Titular Exemplo 01');
  assert.equal(orders[0].veiculo, 'CG 160 TITAN');

  const osSectionSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/relatorio/OsEmAbertoSection.tsx'),
    'utf8'
  );
  assert.doesNotMatch(osSectionSrc, /Nenhum relatório de O\.S\.\/Box/);
  assert.match(osSectionSrc, /NºOS/);
  assert.match(osSectionSrc, /Chassi/);
  assert.match(osSectionSrc, /formatDateOnlyBR/);
});

test('Item 2: Login preserva layout sem espremer placeholder, logos claro/escuro centralizadas e G Google oficial', () => {
  const loginSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminLogin.tsx'),
    'utf8'
  );
  const logoSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/brandLogo.ts'),
    'utf8'
  );
  assert.match(loginSrc, /image-93c0c412\.png/);
  assert.match(loginSrc, /resolveBrandLogoSrc/);
  assert.match(logoSrc, /1001238866_1_xwkq\.png/);
  assert.match(logoSrc, /1001238874_3_uqxf\.png/);
  assert.match(loginSrc, /login-glass-input--with-icon/);
});

test('Item 3: Mão de obra 1ª/2ª gratuita desativada por padrão apenas para CRF 250F/300F/450 e TRX 420', () => {
  for (const paidFromFirst of ['CRF 250F', 'CRF 300F', 'CRF 450', 'TRX 420']) {
    assert.equal(defaultFreeFirstTwoLaborForModel(paidFromFirst), false);
    assert.equal(isFreeLaborRevision(1, paidFromFirst), false);
    assert.equal(isFreeLaborRevision(2, paidFromFirst), false);
    assert.match(
      getLaborBadgeText(1, 'pt', paidFromFirst),
      /desde a 1\.ª revisão/i
    );
  }

  for (const freeFirstTwo of ['CG 160', 'POP 110i', 'CRF 1100 Africa Twin', 'FORZA 350']) {
    assert.equal(defaultFreeFirstTwoLaborForModel(freeFirstTwo), true);
    assert.equal(isFreeLaborRevision(1, freeFirstTwo), true);
    assert.equal(isFreeLaborRevision(2, freeFirstTwo), true);
    assert.equal(isFreeLaborRevision(3, freeFirstTwo), false);
  }

  // Override explícito salvo no Gestor prevalece sobre o default pelo nome
  assert.equal(isFreeLaborRevision(1, 'CRF 300F', true), true);
  assert.equal(isFreeLaborRevision(1, 'CG 160', false), false);
});

test('Item 4: Ranking de Consultor e Técnico combina passagens O.S., mão de obra, mercadoria e categorias de produtos', () => {
  const { consultores, tecnicos } = buildConsultorAndTecnicoRankings({
    performanceConsultor: [
      { nome: 'Consultor Alfa', passagens: 10, vendas: 1000, maoDeObra: 400, mercadorias: 600 },
      { nome: 'Consultor Beta', passagens: 15, vendas: 800, maoDeObra: 300, mercadorias: 500 },
    ],
    performanceTecnico: [
      { nome: 'Tecnico One', passagens: 8, vendas: 700, maoDeObra: 300, mercadorias: 400 },
    ],
    osRows: [
      {
        id: 'os-syn-500',
        dedupKey: 'os-syn-500',
        cells: {
          numeroOs: 'OS-500',
          consultor: 'Consultor Alfa',
          tecnico: 'Tecnico One',
        },
      },
    ],
    productRecords: [
      {
        id: 'p-1',
        dedupKey: 'p-1',
        documentNumber: 'OS-500',
        productCode: 'STF1',
        description: 'Staff',
        consultant: 'Consultor Alfa',
        dateIso: '2026-12-20',
        quantity: 1,
        unitPrice: 250,
        totalValue: 250,
        costValue: 100,
        profitValue: 150,
        discountValue: 0,
        taxValue: 0,
        movementType: 'Venda',
        category: 'staff',
      },
      {
        id: 'p-2',
        dedupKey: 'p-2',
        documentNumber: 'OS-500',
        productCode: 'PN1',
        description: 'Pneu Traseiro',
        consultant: 'Consultor Beta',
        dateIso: '2026-12-20',
        quantity: 1,
        unitPrice: 600,
        totalValue: 600,
        costValue: 400,
        profitValue: 200,
        discountValue: 0,
        taxValue: 0,
        movementType: 'Venda',
        category: 'pneus',
      },
    ],
  });

  // Ordenação padrão por passagens O.S. desc
  assert.equal(consultores[0].nome, 'Consultor Beta');
  assert.equal(consultores[0].passagens, 15);
  assert.equal(consultores[0].pneus, 600);
  assert.equal(consultores[1].nome, 'Consultor Alfa');
  assert.equal(consultores[1].staff, 250);

  // O.S.-500 atribui Staff e Pneu ao Técnico One
  assert.equal(tecnicos[0].nome, 'Tecnico One');
  assert.equal(tecnicos[0].staff, 250);
  assert.equal(tecnicos[0].pneus, 600);
});

test('Item 5: Relatório Comissões e Bonificações é somente leitura e configuração fica exclusiva do Gestor', () => {
  const comissoesRelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/relatorio/ComissoesBonificacoesSection.tsx'),
    'utf8'
  );
  assert.doesNotMatch(comissoesRelSrc, /setDoc|updateDoc|Salvar/i);
  assert.match(comissoesRelSrc, /Total Geral/);
  assert.match(comissoesRelSrc, /StaffAvatar/);

  const adminSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminPanel.tsx'),
    'utf8'
  );
  assert.match(adminSrc, /TabComissoes/);
});

test('Item 6: Preferências do visitante (tema claro/escuro/sistema, cursor, som) ficam isoladas e somente no rodapé', () => {
  installMemoryStorage();
  setActiveAppearanceUser('gestor@rodaleve.com');
  saveAppearancePreferences(
    { gestorTheme: 'dark', cursorStyle: 'red-dot', tabClickSoundStyle: 'pop' },
    'gestor@rodaleve.com'
  );

  assert.deepEqual(loadVisitorAppearancePreferences(), DEFAULT_VISITOR_APPEARANCE_PREFERENCES);
  const updated = saveVisitorAppearancePreferences({
    theme: 'system',
    cursorStyle: 'glass-ring',
    tabClickSoundStyle: 'mechanical',
  });
  assert.equal(updated.theme, 'system');
  assert.equal(resolveVisitorIsDark(updated.theme, true), true);
  assert.equal(resolveVisitorIsDark(updated.theme, false), false);
  assert.equal(loadAppearancePreferences('gestor@rodaleve.com').cursorStyle, 'red-dot');

  const reset = resetVisitorAppearancePreferences();
  assert.deepEqual(reset, DEFAULT_VISITOR_APPEARANCE_PREFERENCES);

  const pubSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PublicPage.tsx'),
    'utf8'
  );
  const footerIdx = pubSrc.indexOf("case 'footer':");
  const visitorIdx = pubSrc.indexOf('Aparência do visitante');
  assert.ok(footerIdx > 0 && visitorIdx > footerIdx, 'Aparência do visitante deve renderizar apenas no footer final');
});

test('Item 7: Fotos WebP de motos resolvem corretamente em subdiretórios /images/motos/ e SEED_IMAGES', () => {
  assert.equal(
    getLocalWebpSiblingUrl('/images/motos/forza-350.png'),
    '/images/motos/forza-350.webp'
  );
  assert.equal(
    resolvePublicMediaUrl('/images/motos/forza-350.webp'),
    '/images/motos/forza-350.webp'
  );
  assert.match(
    toRemoteOfficialMediaUrl('/images/motos/forza-350.webp'),
    /\/images\/motos\/forza-350\.webp$/
  );
  for (const key of ['forza350', 'cbr650r', 'xadv', 'cb1000r', 'cbr1000rrr', 'goldwing1800'] as const) {
    assert.match(SEED_IMAGES[key], /\.webp$/);
  }
});

test('Ajuste final 1: O.S. em Aberto nunca exibe mensagem de relatório vazio quando houver O.S. carregadas', () => {
  const osSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/relatorio/OsEmAbertoSection.tsx'),
    'utf8'
  );
  assert.match(osSrc, /st\?\.lastFileName\s*\|\|\s*st\?\.fileName/);
  assert.match(osSrc, /all\.length\s*>\s*0/);
  assert.match(
    osSrc,
    /orders\.length\s*>\s*0\s*&&\s*info\s*===\s*'Nenhum relatório de O\.S\. em Aberto importado ainda\.'/
  );
});

test('Ajuste final 2: Login garante padding >= 3.5rem com !important, isola premium.css e alterna logos /1001238874_3_uqxf.png e /1001238866_1_xwkq.png via helper único', () => {
  const premiumSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/premium.css'), 'utf8');
  const indexSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  const loginSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminLogin.tsx'),
    'utf8'
  );
  const logoSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/brandLogo.ts'),
    'utf8'
  );

  assert.match(premiumSrc, /:not\(\.login-glass-form\)/);
  assert.match(premiumSrc, /\.login-glass-card input\.login-glass-input--with-icon\{[^}]*padding-left:3\.625rem!important;padding-right:3\.625rem!important/);
  assert.match(indexSrc, /\.login-glass-card input\.login-glass-input--with-icon\s*\{[\s\S]*padding-left:\s*3\.625rem\s*!important;[\s\S]*padding-right:\s*3\.625rem\s*!important;/);
  assert.match(loginSrc, /login-glass-form/);
  assert.match(loginSrc, /login-glass-input--with-icon/);
  assert.match(loginSrc, /placeholder=\{\s*emailAuthMode === 'reset'\s*\?\s*'Seu e-mail profissional ou pessoal'\s*:\s*'Usuário, e-mail profissional ou pessoal'\s*\}/);
  assert.match(loginSrc, /'Senha de acesso'/);
  assert.match(loginSrc, /src:\s*resolveBrandLogoSrc\(darkTheme\),\s*isDarkBrandLogo:\s*darkTheme/);
  assert.match(logoSrc, /isDark\s*\?\s*DARK_BRAND_LOGO_PATH\s*:\s*LIGHT_BRAND_LOGO_PATH/);
});

test('Ajuste final 3: Banner público e FAQ indicam exceção CRF 250F/300F/450 e TRX 420 cobrada desde a 1ª revisão', () => {
  const pubSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PublicPage.tsx'), 'utf8');
  const vbSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/visualBuilder.ts'), 'utf8');
  const seedSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/server/seedData.ts'), 'utf8');

  assert.match(vbSrc, /exceto CRF 250F, CRF 300F, CRF 450 e TRX 420 — cobrada desde a 1ª/);
  assert.match(seedSrc, /CRF 250F, CRF 300F, CRF 450 e TRX 420, a mão de obra é cobrada desde a 1ª revisão/);
  assert.match(pubSrc, /activeModelHasPaidLaborFromFirst/);
  assert.match(pubSrc, /mão de obra cobrada desde a 1ª revisão \(exceção para CRF 250F, CRF 300F, CRF 450 e TRX 420\)/);
  assert.match(pubSrc, /shouldBypassStaleFreeFaq/);
});

