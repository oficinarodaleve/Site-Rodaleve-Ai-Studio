import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_APPEARANCE_PREFERENCES,
  loadAppearancePreferences,
  normalizeAppearancePreferences,
  resetAppearancePreferences,
  resolveAccentTokens,
  saveAppearancePreferences,
  setActiveAppearanceUser,
} from '../src/utils/appearancePreferences.ts';
import {
  isBrokenHondaHotlink,
  resolveOffRoadModelLocalImage,
} from '../src/utils/mediaUrl.ts';
import { INITIAL_MODELS } from '../src/server/seedData.ts';
import { compareModelsByDisplacement } from '../src/utils/modelOrder.ts';
import type { MotoModel } from '../src/types.ts';

function installMemoryStorage() {
  const store = new Map<string, string>();
  (globalThis as unknown as { window?: unknown }).window = {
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

test('Aviso de óleo/filtro foi removido do PublicPage antes da calculadora', () => {
  const pubSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PublicPage.tsx'),
    'utf8'
  );
  assert.doesNotMatch(pubSrc, /noticeOil/);
  assert.doesNotMatch(
    pubSrc,
    /O óleo e o filtro são cobrados conforme a tabela vigente da revisão\./
  );
  assert.doesNotMatch(pubSrc, /textKey="notice_oil_condition"/);
});

test('X-ADV 750 está nomeado e ordenado entre NC 750X DCT e XL 750 Transalp', () => {
  const xadvSeed = INITIAL_MODELS.find((m) => m.name === 'X-ADV 750');
  assert.ok(xadvSeed, 'INITIAL_MODELS deve conter X-ADV 750');
  assert.equal(INITIAL_MODELS.some((m) => m.name === 'X-ADV'), false);

  const mock = (name: string): MotoModel => ({
    id: 1,
    name,
    segment_slug: 'street_trail',
    image_url: '',
    hidden: false,
    sort_order: 1,
  });
  const sorted = [
    mock('XL 750 Transalp'),
    mock('X-ADV 750'),
    mock('NC 750X DCT'),
  ].sort(compareModelsByDisplacement);
  assert.deepEqual(
    sorted.map((m) => m.name),
    ['NC 750X DCT', 'X-ADV 750', 'XL 750 Transalp']
  );
});

test('resolveOffRoadModelLocalImage aponta para /api/model-image/<slug> apenas quando vazia, hotlink Honda ou /models legado', () => {
  assert.equal(
    isBrokenHondaHotlink(
      'https://www.honda.com.br/motos/sites/hda/files/styles/product_112x72/public/2025-08/Imagem-Home-Honda-CRF-300F-Vermelho-Extreme-Red_0.webp'
    ),
    true
  );
  assert.equal(isBrokenHondaHotlink('/models/crf-250f.png'), true);
  assert.equal(isBrokenHondaHotlink('/uploads/minha-foto.webp'), false);
  assert.equal(isBrokenHondaHotlink('/api/model-image/crf-250f'), false);

  assert.equal(resolveOffRoadModelLocalImage('CRF 250F', ''), '/api/model-image/crf-250f');
  assert.equal(
    resolveOffRoadModelLocalImage('CRF 250F', '/models/crf-250f.png'),
    '/api/model-image/crf-250f'
  );
  assert.equal(
    resolveOffRoadModelLocalImage(
      'CRF 300F',
      'https://www.honda.com.br/motos/sites/hda/files/2025-09/CRF-300F-vermelha-1.webp'
    ),
    '/api/model-image/crf-300f'
  );
  assert.equal(resolveOffRoadModelLocalImage('TRX 420', ''), '/api/model-image/trx-420');
  assert.equal(resolveOffRoadModelLocalImage('CRF 450', ''), '/api/model-image/crf-450');
  assert.equal(
    resolveOffRoadModelLocalImage('CRF 250F', '/uploads/foto-manual-usuario.png'),
    null
  );
  assert.equal(
    resolveOffRoadModelLocalImage('CRF 250F', '/api/model-image/crf-250f'),
    null
  );

  for (const [name, expectedUrl] of [
    ['CRF 250F', '/api/model-image/crf-250f'],
    ['CRF 300F', '/api/model-image/crf-300f'],
    ['TRX 420', '/api/model-image/trx-420'],
    ['CRF 450', '/api/model-image/crf-450'],
  ] as const) {
    const seed = INITIAL_MODELS.find((m) => m.name === name);
    assert.equal(seed?.image_url, expectedUrl, `${name} deve apontar para ${expectedUrl}`);
  }
});

test('Preferências de Aparência persistem, derivam tokens e restauram padrão claro Honda', () => {
  installMemoryStorage();
  setActiveAppearanceUser(null);
  assert.deepEqual(loadAppearancePreferences(), DEFAULT_APPEARANCE_PREFERENCES);
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.gestorTheme, 'light');
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.accentColor, '#C8102E');
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.tableDensity, 'comfortable');
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.glassEnabled, true);

  const saved = saveAppearancePreferences({
    gestorTheme: 'dark',
    accentColor: '#1D4ED8',
    fontSize: 'large',
    animationsEnabled: false,
    customCursorEnabled: false,
  });
  assert.deepEqual(loadAppearancePreferences(), saved);

  const tokens = resolveAccentTokens('#C8102E', true);
  assert.equal(tokens.brand, '#C8102E');
  assert.equal(tokens.text, '#FF6B81');

  const bad = normalizeAppearancePreferences({ accentColor: 'not-a-hex' });
  assert.equal(bad.accentColor, '#C8102E');

  resetAppearancePreferences();
  assert.deepEqual(loadAppearancePreferences(), DEFAULT_APPEARANCE_PREFERENCES);
});

test('Cursor Pigmeu respeita pointer fine, reduced-motion, pointer-events: none e inputs nativos', () => {
  const cursorSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PigmeuCursor.tsx'),
    'utf8'
  );
  assert.match(cursorSrc, /\(pointer: fine\) and \(hover: hover\)/);
  assert.match(cursorSrc, /\(prefers-reduced-motion: reduce\)/);
  assert.match(cursorSrc, /pointer-events-none/);
  assert.match(cursorSrc, /TEXT_INPUT_SELECTOR/);

  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(cssSrc, /@media \(pointer: fine\) and \(hover: hover\)/);
  assert.match(cssSrc, /html\.pigmeu-cursor-active/);
  assert.match(cssSrc, /data-animations='off'/);
});

test('Abas e sidebar do Gestor usam efeito glassmorphism flutuante em pill com ponto indicador, foco visível e sem transição com animações desligadas', () => {
  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(cssSrc, /\.glass-sidebar\s*\{[\s\S]*?backdrop-filter:\s*blur\(22px\)/);
  assert.match(cssSrc, /\.glass-sidebar::before\s*\{/);
  assert.match(cssSrc, /\.dark \.glass-sidebar\s*\{/);
  assert.match(cssSrc, /\.gestor-tab\s*\{[\s\S]*?border-radius:\s*9999px/);
  assert.match(cssSrc, /\.gestor-tab--active\s*\{/);
  assert.match(cssSrc, /\.dark \.gestor-tab--active\s*\{/);
  assert.match(cssSrc, /\.gestor-tab-dot\s*\{/);
  assert.match(cssSrc, /\.dark \.gestor-tab-dot\s*\{/);
  assert.match(cssSrc, /backdrop-filter:\s*blur\(18px\)/);
  assert.match(cssSrc, /\.gestor-tab:focus-visible\s*\{/);
  assert.match(cssSrc, /html\[data-animations='off'\]\s+\.glass-sidebar/);
  assert.match(cssSrc, /html\[data-animations='off'\]\s+\.gestor-tab/);
  assert.match(cssSrc, /html\[data-animations='off'\]\s+\.gestor-tab-dot/);

  const adminSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminPanel.tsx'),
    'utf8'
  );
  const activeMatches = adminSrc.match(/gestor-tab--active/g) ?? [];
  assert.equal(activeMatches.length, 2, 'Deve aplicar nas abas mobile e desktop');
  const dotMatches = adminSrc.match(/gestor-tab-dot/g) ?? [];
  assert.equal(dotMatches.length, 2, 'Deve exibir ponto indicador nas abas mobile e desktop');
  assert.match(adminSrc, /aria-current=\{active \? 'page' : undefined\}/);
});

test('Som de clique das abas usa WebAudio suave com 5 modos, padrão Suave, teste de som e independe de animações', () => {
  installMemoryStorage();
  setActiveAppearanceUser(null);
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.tabClickSoundEnabled, true);
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.tabClickSoundStyle, 'soft');

  const offPrefs = saveAppearancePreferences({
    animationsEnabled: false,
    tabClickSoundStyle: 'off',
  });
  assert.equal(offPrefs.tabClickSoundStyle, 'off');
  assert.equal(offPrefs.tabClickSoundEnabled, false);
  assert.equal(loadAppearancePreferences().tabClickSoundEnabled, false);
  assert.equal(loadAppearancePreferences().tabClickSoundStyle, 'off');

  // Mesmo com animações desligadas, outros modos de som permanecem ativos
  const mechNoAnim = saveAppearancePreferences({
    animationsEnabled: false,
    tabClickSoundStyle: 'mechanical',
  });
  assert.equal(mechNoAnim.animationsEnabled, false);
  assert.equal(mechNoAnim.tabClickSoundStyle, 'mechanical');
  assert.equal(mechNoAnim.tabClickSoundEnabled, true);

  // Compatibilidade com preferência legada apenas booleana
  const legacyOff = normalizeAppearancePreferences({
    tabClickSoundEnabled: false,
  });
  assert.equal(legacyOff.tabClickSoundStyle, 'off');
  assert.equal(legacyOff.tabClickSoundEnabled, false);

  const fallback = normalizeAppearancePreferences({
    tabClickSoundEnabled: 'invalid' as unknown as boolean,
    tabClickSoundStyle: 'boom' as unknown as 'soft',
  });
  assert.equal(fallback.tabClickSoundEnabled, true);
  assert.equal(fallback.tabClickSoundStyle, 'soft');

  const soundSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/tabClickSound.ts'),
    'utf8'
  );
  assert.match(soundSrc, /AudioContext/);
  assert.match(soundSrc, /createOscillator/);
  assert.match(soundSrc, /TAB_CLICK_SOUND_VOLUME\s*=\s*0\.045/);
  assert.match(soundSrc, /playSoftClick/);
  assert.match(soundSrc, /playGlassClick/);
  assert.match(soundSrc, /playMechanicalClick/);
  assert.match(soundSrc, /playPopClick/);
  assert.doesNotMatch(soundSrc, /new Audio\(|\.mp3|\.wav|\.ogg/);
  assert.doesNotMatch(soundSrc, /prefers-reduced-motion|animationsEnabled/);

  const appearanceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/TabAppearance.tsx'),
    'utf8'
  );
  assert.match(appearanceSrc, /Som de clique/);
  assert.match(appearanceSrc, /Testar som/);
  assert.match(appearanceSrc, /Suave/);
  assert.match(appearanceSrc, /Glass/);
  assert.match(appearanceSrc, /Mecânico/);
  assert.match(appearanceSrc, /Pop/);
  assert.match(appearanceSrc, /Desativado/);

  const adminSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminPanel.tsx'),
    'utf8'
  );
  const calls = adminSrc.match(/playTabClickSound\(\)/g) ?? [];
  assert.equal(calls.length, 2, 'Deve tocar apenas na troca de aba (handleSelectTab e confirmação)');
});

test('Opções de cursor do mouse (Pigmeu, Anel glass, Ponto vermelho, Seta clássica Rodaleve, Desativado) com prévia ao vivo e segurança', () => {
  installMemoryStorage();
  setActiveAppearanceUser(null);
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.cursorStyle, 'pigmeu');
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.customCursorEnabled, true);

  for (const style of ['pigmeu', 'glass-ring', 'red-dot', 'classic-rodaleve'] as const) {
    const saved = saveAppearancePreferences({ cursorStyle: style }, 'cursor-user@rodaleve.com');
    assert.equal(saved.cursorStyle, style);
    assert.equal(saved.customCursorEnabled, true);
    assert.equal(loadAppearancePreferences('cursor-user@rodaleve.com').cursorStyle, style);
  }

  const disabled = saveAppearancePreferences({ cursorStyle: 'off' }, 'cursor-user@rodaleve.com');
  assert.equal(disabled.cursorStyle, 'off');
  assert.equal(disabled.customCursorEnabled, false);

  const legacyDisabled = normalizeAppearancePreferences({ customCursorEnabled: false });
  assert.equal(legacyDisabled.cursorStyle, 'off');

  const invalidCursor = normalizeAppearancePreferences({
    cursorStyle: 'unknown' as unknown as 'pigmeu',
  });
  assert.equal(invalidCursor.cursorStyle, 'pigmeu');

  // Restaurar padrão volta para Pigmeu + Suave sem afetar outro usuário
  saveAppearancePreferences(
    { cursorStyle: 'glass-ring', tabClickSoundStyle: 'pop', gestorTheme: 'dark' },
    'user-x@rodaleve.com'
  );
  saveAppearancePreferences(
    { cursorStyle: 'red-dot', tabClickSoundStyle: 'glass', gestorTheme: 'dark' },
    'user-y@rodaleve.com'
  );
  const resetX = resetAppearancePreferences('user-x@rodaleve.com');
  assert.equal(resetX.cursorStyle, 'pigmeu');
  assert.equal(resetX.tabClickSoundStyle, 'soft');
  assert.equal(loadAppearancePreferences('user-y@rodaleve.com').cursorStyle, 'red-dot');
  assert.equal(loadAppearancePreferences('user-y@rodaleve.com').tabClickSoundStyle, 'glass');

  const cursorSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PigmeuCursor.tsx'),
    'utf8'
  );
  assert.match(cursorSrc, /export function CursorPreviewGraphic/);
  assert.match(cursorSrc, /'glass-ring'/);
  assert.match(cursorSrc, /'red-dot'/);
  assert.match(cursorSrc, /'classic-rodaleve'/);
  assert.match(cursorSrc, /'pigmeu'/);

  const appearanceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/TabAppearance.tsx'),
    'utf8'
  );
  assert.match(appearanceSrc, /CursorPreviewGraphic/);
  assert.match(appearanceSrc, /Anel glass/);
  assert.match(appearanceSrc, /Ponto vermelho/);
  assert.match(appearanceSrc, /Seta clássica Rodaleve/);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /cursorStyle=\{isGestor \? appearancePrefs\.cursorStyle : visitorPrefs\.cursorStyle\}/);
});

test('Página de login usa visual dark glass Rodaleve, foco visível, reduced-motion e preserva auth/SEO noindex', () => {
  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(cssSrc, /\.login-glass-bg\s*\{/);
  assert.match(cssSrc, /\.login-glass-card\s*\{[\s\S]*?backdrop-filter:\s*blur\(26px\)/);
  assert.match(cssSrc, /\.login-glass-input\s*\{/);
  assert.match(cssSrc, /\.login-glass-primary-btn\s*\{/);
  assert.match(cssSrc, /\.login-glass-focus:focus-visible\s*\{/);
  assert.match(cssSrc, /html\[data-animations='off'\]\s+\.login-glass-bg \*/);

  const loginSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminLogin.tsx'),
    'utf8'
  );
  assert.match(loginSrc, /login-glass-bg/);
  assert.match(loginSrc, /login-glass-card/);
  assert.match(loginSrc, /autoComplete=\{emailAuthMode === 'reset' \? 'email' : 'username'\}/);
  assert.match(loginSrc, /autoComplete=\{emailAuthMode === 'first_access' \? 'new-password' : 'current-password'\}/);
  assert.match(loginSrc, /aria-label="Mostrar ou ocultar senha"/);
  assert.match(loginSrc, /role="alert"/);
  assert.match(loginSrc, /Rodaleve Honda/);

  const seoSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/seoSchema.ts'),
    'utf8'
  );
  assert.match(seoSrc, /'\/login'/);
});

test('Aparência por usuário, densidade de tabela, toggle glass, prévia ao vivo e correção do modo escuro', () => {
  installMemoryStorage();
  setActiveAppearanceUser(null);

  // Persistência e normalização de tableDensity e glassEnabled
  const normalizedBad = normalizeAppearancePreferences({
    tableDensity: 'huge' as 'comfortable',
    glassEnabled: 'nope' as unknown as boolean,
  });
  assert.equal(normalizedBad.tableDensity, 'comfortable');
  assert.equal(normalizedBad.glassEnabled, true);

  // Isolamento por usuário e restauração sem apagar outro usuário
  saveAppearancePreferences(
    {
      gestorTheme: 'dark',
      accentColor: '#1D4ED8',
      tableDensity: 'compact',
      glassEnabled: false,
    },
    'user-a@rodaleve.com'
  );
  saveAppearancePreferences(
    {
      gestorTheme: 'light',
      accentColor: '#15803D',
      tableDensity: 'comfortable',
      glassEnabled: true,
    },
    'user-b@rodaleve.com'
  );

  // Usuário sem preferência salva recebe o padrão (sem vazar de outro usuário)
  assert.deepEqual(
    loadAppearancePreferences('user-c@rodaleve.com'),
    DEFAULT_APPEARANCE_PREFERENCES
  );

  // Restaurar A preserva B
  const resetA = resetAppearancePreferences('user-a@rodaleve.com');
  assert.deepEqual(resetA, DEFAULT_APPEARANCE_PREFERENCES);
  assert.deepEqual(
    loadAppearancePreferences('user-a@rodaleve.com'),
    DEFAULT_APPEARANCE_PREFERENCES
  );
  const stillB = loadAppearancePreferences('user-b@rodaleve.com');
  assert.equal(stillB.accentColor, '#15803D');
  assert.equal(stillB.tableDensity, 'comfortable');
  assert.equal(stillB.glassEnabled, true);

  // CSS: modo escuro sem thead branco vazando, sidebar escura glass legível, shell escuro coerente, glass off sólido e densidade compacta
  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(cssSrc, /\.dark table thead,\s*\.dark table thead tr,\s*\.dark table thead th\s*\{/);
  assert.match(cssSrc, /\.dark \.gestor-shell\s*\{[\s\S]*?--surface:\s*#0b0d13/);
  assert.match(cssSrc, /\.dark \.gestor-shell \.glass-sidebar\s*\{/);
  assert.match(cssSrc, /\.dark \.gestor-shell \.gestor-tab svg\s*\{/);
  assert.match(cssSrc, /\.dark \.gestor-shell select option\s*\{/);
  assert.match(cssSrc, /\.dark \.gestor-shell \.gestor-header-subnav\s*\{/);
  assert.match(cssSrc, /html\[data-glass='off'\]/);
  assert.match(cssSrc, /html\[data-table-density='compact'\] \.gestor-shell table th/);

  // App.tsx e appearancePreferences.ts não deixam tokens claros do Visual Builder sobrescreverem .dark
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /if\s*\(!isDarkActive\)\s*\{[\s\S]*?applyVisualAppearanceTokens/);
  const prefsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/appearancePreferences.ts'),
    'utf8'
  );
  assert.match(prefsSrc, /NEUTRAL_THEME_VARS[\s\S]*?'--surface'/);
  assert.match(prefsSrc, /removeProperty\(cssVar\)/);

  // TabAppearance: prévia ao vivo, densidade, glass e confirmação inline sem window.confirm
  const appearanceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/TabAppearance.tsx'),
    'utf8'
  );
  assert.match(appearanceSrc, /Prévia ao vivo/);
  assert.match(appearanceSrc, /Densidade das tabelas/);
  assert.match(appearanceSrc, /Efeito Glass/);
  assert.match(appearanceSrc, /aria-checked=\{prefs\.glassEnabled\}/);
  assert.match(appearanceSrc, /role="alertdialog"/);
  assert.doesNotMatch(appearanceSrc, /window\.confirm\s*\(/);

  // AdminPanel: conecta gestor-shell, subnav escuro, usuário ativo e userKey
  const adminSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminPanel.tsx'),
    'utf8'
  );
  assert.match(adminSrc, /setActiveAppearanceUser/);
  assert.match(adminSrc, /gestor-shell/);
  assert.match(adminSrc, /gestor-header-subnav/);
  assert.match(adminSrc, /<TabAppearance[\s\S]*?userKey=\{appearanceUserKey\}/);
});

