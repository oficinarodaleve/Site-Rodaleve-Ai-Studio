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

test('resolveOffRoadModelLocalImage substitui apenas foto vazia ou hotlink Honda quebrado', () => {
  assert.equal(
    isBrokenHondaHotlink(
      'https://www.honda.com.br/motos/sites/hda/files/2025-09/CRF-300F-vermelha-1.webp'
    ),
    true
  );
  assert.equal(isBrokenHondaHotlink('/uploads/minha-foto.webp'), false);

  assert.equal(resolveOffRoadModelLocalImage('CRF 250F', ''), '/models/crf-250f.png');
  assert.equal(
    resolveOffRoadModelLocalImage(
      'CRF 300F',
      'https://www.honda.com.br/motos/sites/hda/files/2025-09/CRF-300F-vermelha-1.webp'
    ),
    '/models/crf-300f.webp'
  );
  assert.equal(resolveOffRoadModelLocalImage('TRX 420', ''), '/models/trx-420.webp');
  assert.equal(resolveOffRoadModelLocalImage('CRF 450', ''), '/models/crf-450.webp');
  assert.equal(
    resolveOffRoadModelLocalImage('CRF 250F', '/uploads/foto-manual-usuario.png'),
    null
  );
});

test('Preferências de Aparência persistem, derivam tokens e restauram padrão claro Honda', () => {
  installMemoryStorage();
  assert.deepEqual(loadAppearancePreferences(), DEFAULT_APPEARANCE_PREFERENCES);
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.gestorTheme, 'light');
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.accentColor, '#C8102E');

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

test('Som de clique das abas usa WebAudio suave, padrão ligado, toggle salvo e independe de animações', () => {
  installMemoryStorage();
  assert.equal(DEFAULT_APPEARANCE_PREFERENCES.tabClickSoundEnabled, true);

  const offPrefs = saveAppearancePreferences({
    animationsEnabled: false,
    tabClickSoundEnabled: false,
  });
  assert.equal(offPrefs.tabClickSoundEnabled, false);
  assert.equal(loadAppearancePreferences().tabClickSoundEnabled, false);

  // Mesmo com animações desligadas, tabClickSoundEnabled pode estar ligado
  const onNoAnim = saveAppearancePreferences({
    animationsEnabled: false,
    tabClickSoundEnabled: true,
  });
  assert.equal(onNoAnim.animationsEnabled, false);
  assert.equal(onNoAnim.tabClickSoundEnabled, true);

  const fallback = normalizeAppearancePreferences({
    tabClickSoundEnabled: 'invalid' as unknown as boolean,
  });
  assert.equal(fallback.tabClickSoundEnabled, true);

  const soundSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/tabClickSound.ts'),
    'utf8'
  );
  assert.match(soundSrc, /AudioContext/);
  assert.match(soundSrc, /createOscillator/);
  assert.match(soundSrc, /TAB_CLICK_SOUND_VOLUME\s*=\s*0\.045/);
  assert.doesNotMatch(soundSrc, /new Audio\(|\.mp3|\.wav|\.ogg/);
  assert.doesNotMatch(soundSrc, /prefers-reduced-motion|animationsEnabled/);

  const appearanceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/TabAppearance.tsx'),
    'utf8'
  );
  assert.match(appearanceSrc, /Som de clique/);
  assert.match(appearanceSrc, /aria-checked=\{prefs\.tabClickSoundEnabled\}/);

  const adminSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminPanel.tsx'),
    'utf8'
  );
  const calls = adminSrc.match(/playTabClickSound\(\)/g) ?? [];
  assert.equal(calls.length, 2, 'Deve tocar apenas na troca de aba (handleSelectTab e confirmação)');
});


