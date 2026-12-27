import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  clearStaticSession,
  getStaticSessionUser,
  isStaticPanelUnlocked,
  setStaticPanelUnlocked,
  setStaticSessionUser,
} from '../src/utils/staticFallback.ts';
import {
  DARK_BRAND_LOGO_PATH,
  LIGHT_BRAND_LOGO_PATH,
  detectDocumentIsDarkTheme,
  resolveBrandLogoSrc,
} from '../src/utils/brandLogo.ts';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

function installMockWindow() {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage,
    sessionStorage,
  };
  return {
    localStorage,
    sessionStorage,
    restore() {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    },
  };
}

test('Sessão: Firebase Auth configura persistência local explícita e chama antes do login', () => {
  const firebaseSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf8');
  const staffSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/staffProfiles.ts'), 'utf8');
  const loginSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/admin/AdminLogin.tsx'), 'utf8');

  assert.match(firebaseSrc, /initializeAuth\(app,\s*\{[\s\S]*browserLocalPersistence[\s\S]*browserSessionPersistence[\s\S]*inMemoryPersistence/);
  assert.match(firebaseSrc, /export async function ensureAuthLocalPersistence/);
  assert.match(firebaseSrc, /setPersistence\(auth,\s*browserLocalPersistence\)/);
  assert.match(staffSrc, /await ensureAuthLocalPersistence\(\);\s*await signInWithEmailAndPassword/);
  assert.match(staffSrc, /await ensureAuthLocalPersistence\(\);\s*const cred = await createUserWithEmailAndPassword/);
  assert.match(loginSrc, /await ensureAuthLocalPersistence\(\);\s*await signInWithPopup/);
});

test('Sessão: staticFallback persiste em localStorage com expiração, migra sessionStorage antigo e limpa tudo no Sair', () => {
  const env = installMockWindow();
  try {
    clearStaticSession();

    const sampleUser = {
      id: 99,
      email: 'equipe@exemplo.local',
      name: 'Equipe Teste',
      role: 'admin' as const,
    };

    // 1. Grava em localStorage e sessionStorage com expiração
    setStaticSessionUser(sampleUser, 60_000);
    setStaticPanelUnlocked(true, 60_000);
    const localRaw = env.localStorage.getItem('rodaleve_static_session_v1');
    assert.ok(localRaw, 'Sessão deve existir em localStorage');
    const parsed = JSON.parse(localRaw) as { user: typeof sampleUser; expiresAt: number };
    assert.equal(parsed.user.email, sampleUser.email);
    assert.ok(parsed.expiresAt > Date.now());

    // 2. Restaura após simular reload / perda de sessionStorage
    env.sessionStorage.clear();
    const restored = getStaticSessionUser();
    assert.equal(restored?.email, sampleUser.email);
    assert.equal(isStaticPanelUnlocked(), true);

    // 3. Migra formato legado gravado apenas em sessionStorage
    clearStaticSession();
    env.sessionStorage.setItem('rodaleve_static_session_v1', JSON.stringify(sampleUser));
    env.sessionStorage.setItem('rodaleve_static_panel_unlocked_v1', '1');
    const migrated = getStaticSessionUser();
    assert.equal(migrated?.email, sampleUser.email);
    assert.ok(env.localStorage.getItem('rodaleve_static_session_v1'), 'Deve migrar sessão para localStorage');
    assert.equal(isStaticPanelUnlocked(), true);

    // 4. Sessão expirada é descartada automaticamente
    clearStaticSession();
    env.localStorage.setItem(
      'rodaleve_static_session_v1',
      JSON.stringify({ user: sampleUser, expiresAt: Date.now() - 1000 })
    );
    assert.equal(getStaticSessionUser(), null);
    assert.equal(env.localStorage.getItem('rodaleve_static_session_v1'), null);

    // 5. Sair explícito limpa memória, localStorage e sessionStorage
    setStaticSessionUser(sampleUser, 60_000);
    setStaticPanelUnlocked(true, 60_000);
    clearStaticSession();
    assert.equal(getStaticSessionUser(), null);
    assert.equal(isStaticPanelUnlocked(), false);
    assert.equal(env.localStorage.getItem('rodaleve_static_session_v1'), null);
    assert.equal(env.sessionStorage.getItem('rodaleve_static_session_v1'), null);
    assert.equal(env.localStorage.getItem('rodaleve_static_panel_unlocked_v1'), null);
    assert.equal(env.sessionStorage.getItem('rodaleve_static_panel_unlocked_v1'), null);
  } finally {
    env.restore();
  }
});

test('Sessão: 401/403 de /api/auth/me ou /api/admin/bootstrap não desloga usuário Firebase nem sessão local válida', () => {
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const adminSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/admin/AdminPanel.tsx'), 'utf8');
  const panelAuthSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/panelAuth.ts'), 'utf8');

  assert.match(appSrc, /if \(!hasValidFirebaseUser && !hasValidStaticSession\)/);
  assert.match(appSrc, /normalizedRoute === '\/relatorio' \|\| normalizedRoute === '\/relatorios'/);
  assert.match(appSrc, /await waitForAuthReadySafe\(2500\)/);
  assert.match(adminSrc, /if \(!hasValidFirebaseUser && !hasValidStaticSession\)/);
  assert.match(adminSrc, /if \(staticFallback \|\| auth\.currentUser\)/);
  assert.match(adminSrc, /await waitForAuthReadySafe\(2500\)/);
  assert.match(panelAuthSrc, /else if \(!getStaticSessionUser\(\)\)\s*\{\s*clearPanelToken\(\);/);
  // Logout explícito continua limpando tudo
  assert.match(appSrc, /signOut\(auth\)/);
  assert.match(appSrc, /clearStaticSession\(\)/);
  assert.match(adminSrc, /clearStaticSession\(\)/);
});

test('Mobile 360-430px: CSS e shells BOX/Relatórios/Seguradoras/Gestor garantem largura total sem faixa lateral vazia', () => {
  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(cssSrc, /box-sizing:\s*border-box/);
  assert.match(cssSrc, /overflow-x:\s*clip/);
  assert.match(cssSrc, /@media \(max-width:\s*640px\)/);

  for (const [file, shellClass] of [
    ['src/components/box/BoxPage.tsx', 'box-shell'],
    ['src/components/relatorio/RelatorioPage.tsx', 'relatorio-shell'],
    ['src/components/seguradoras/SeguradorasPage.tsx', 'seguradoras-shell'],
    ['src/components/admin/AdminPanel.tsx', 'gestor-shell'],
  ] as const) {
    const src = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    assert.ok(src.includes(shellClass), `${file} deve conter ${shellClass}`);
    assert.match(src, /max-w-none/, `${file} deve usar max-w-none no mobile`);
    assert.match(cssSrc, new RegExp(`\\.${shellClass}`), `index.css deve estilizar .${shellClass}`);
  }

  for (const tableFile of [
    'src/components/relatorio/OsEmAbertoSection.tsx',
    'src/components/relatorio/ComissoesBonificacoesSection.tsx',
    'src/components/box/BoxPage.tsx',
    'src/components/relatorio/RelatorioPage.tsx',
  ]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), tableFile), 'utf8');
    assert.match(src, /overflow-x-auto/, `${tableFile} deve conter overflow-x-auto para tabelas`);
  }
});

test('Logo modo claro/escuro centralizada usa public/1001238866_1_xwkq.png no claro e public/1001238874_3_uqxf.png no escuro', () => {
  assert.match(LIGHT_BRAND_LOGO_PATH, /^\/1001238866_1_xwkq\.png(\?.*)?$/);
  assert.match(DARK_BRAND_LOGO_PATH, /^\/1001238874_3_uqxf\.png(\?.*)?$/);
  assert.match(resolveBrandLogoSrc(false), /\/1001238866_1_xwkq\.png(\?.*)?$/);
  assert.match(resolveBrandLogoSrc(true), /\/1001238874_3_uqxf\.png(\?.*)?$/);

  const lightLogoDisk = path.resolve(process.cwd(), 'public/1001238866_1_xwkq.png');
  const darkLogoDisk = path.resolve(process.cwd(), 'public/1001238874_3_uqxf.png');
  assert.ok(fs.existsSync(lightLogoDisk) && fs.statSync(lightLogoDisk).size > 0);
  assert.ok(fs.existsSync(darkLogoDisk) && fs.statSync(darkLogoDisk).size > 0);

  for (const file of [
    'src/components/PublicPage.tsx',
    'src/components/admin/AdminLogin.tsx',
    'src/components/admin/AdminPanel.tsx',
    'src/components/box/BoxPage.tsx',
    'src/components/relatorio/RelatorioPage.tsx',
    'src/components/seguradoras/SeguradorasPage.tsx',
    'src/components/PanelLockScreen.tsx',
  ]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    assert.match(src, /brandLogo/, `${file} deve usar o helper centralizado brandLogo`);
    assert.match(src, /object-contain/, `${file} deve preservar object-contain sem distorcer logo`);
  }
});

test('Rodapé modo claro/escuro: fundo claro e texto escuro no claro, dark mode preservado e logo acompanha troca de tema sem reload', () => {
  const premiumSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/premium.css'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const pubSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PublicPage.tsx'), 'utf8');
  const boxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/box/BoxPage.tsx'), 'utf8');
  const relSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/relatorio/RelatorioPage.tsx'), 'utf8');

  // 1. premium.css NÃO força fundo escuro (#111827/#030712) em <footer> no modo claro
  const mobileFooterMatch = premiumSrc.match(/@media\(max-width:767px\)\{([^\n]+)\}/);
  assert.ok(mobileFooterMatch, 'Regra mobile do rodapé deve existir em premium.css');
  const mobileFooterRule = mobileFooterMatch[1];
  assert.match(mobileFooterRule, /footer\{[^}]*background:#ffffff!important/);
  assert.match(mobileFooterRule, /footer\{[^}]*color:#334155/);
  assert.match(mobileFooterRule, /html\.dark footer,\.dark footer\{[^}]*background:linear-gradient\(180deg,#111827,#030712\)!important/);
  assert.doesNotMatch(
    mobileFooterRule.replace(/html\.dark footer,\.dark footer\{[^}]*\}/g, ''),
    /#111827|#030712/,
    'Gradiente escuro mobile deve valer apenas dentro de .dark'
  );

  // 2. PublicPage.tsx: rodapé com classes claro/escuro corretas e sem hover:text-slate-900 dark:text-white
  const footerStart = pubSrc.indexOf("case 'footer':");
  const footerEnd = pubSrc.indexOf('</footer>', footerStart);
  assert.ok(footerStart > 0 && footerEnd > footerStart);
  const footerSection = pubSrc.slice(footerStart, footerEnd + '</footer>'.length);
  assert.match(footerSection, /<footer className="[^"]*bg-white[^"]*text-slate-700[^"]*dark:bg-white\/5[^"]*dark:text-slate-300"/);
  assert.match(footerSection, /border-slate-200 bg-slate-50[\s\S]*dark:border-white\/10 dark:bg-white\/\[0\.04\]/);
  assert.doesNotMatch(footerSection, /hover:text-slate-900\s+dark:text-white/);
  assert.match(footerSection, /src=\{effectiveLogoUrl\}/);
  assert.match(footerSection, /object-contain/);
  assert.match(pubSrc, /function FooterClock[\s\S]*?text-slate-600 dark:text-slate-300/);

  // 3. BoxPage e RelatorioPage: rodapés claros com contraste AA (text-slate-600, não slate-400)
  assert.match(boxSrc, /<footer[^>]*bg-white[^>]*text-slate-600/);
  assert.match(relSrc, /<footer[^>]*bg-white[^>]*text-slate-600/);

  // 4. App.tsx sincroniza data-theme com .dark para troca de logo ao vivo
  assert.match(appSrc, /root\.classList\.add\('dark'\);\s*root\.dataset\.theme = 'dark';/);
  assert.match(appSrc, /root\.classList\.remove\('dark'\);\s*root\.dataset\.theme = 'light';/);

  // 5. detectDocumentIsDarkTheme respeita data-theme='light' mesmo com localStorage/sistema escuro
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevDocument = (globalThis as { document?: unknown }).document;
  const localStorage = new MemoryStorage();
  localStorage.setItem('rodaleve_visitor_appearance_v1', JSON.stringify({ theme: 'dark' }));
  const classSet = new Set<string>();
  const dataset: { theme?: string } = { theme: 'light' };
  (globalThis as { window?: unknown }).window = {
    localStorage,
    matchMedia: () => ({ matches: true }),
  };
  (globalThis as { document?: unknown }).document = {
    documentElement: {
      dataset,
      classList: { contains: (cls: string) => classSet.has(cls) },
    },
  };
  try {
    assert.equal(detectDocumentIsDarkTheme(), false, 'Modo claro explícito deve retornar false e usar logo clara');
    assert.match(resolveBrandLogoSrc(detectDocumentIsDarkTheme()), /1001238866_1_xwkq\.png/);

    classSet.add('dark');
    dataset.theme = 'dark';
    assert.equal(detectDocumentIsDarkTheme(), true, 'Modo escuro deve retornar true e usar logo escura');
    assert.match(resolveBrandLogoSrc(detectDocumentIsDarkTheme()), /1001238874_3_uqxf\.png/);

    classSet.delete('dark');
    dataset.theme = 'light';
    assert.equal(detectDocumentIsDarkTheme(), false, 'Voltar para claro sem recarregar deve voltar logo clara');
    assert.match(resolveBrandLogoSrc(detectDocumentIsDarkTheme()), /1001238866_1_xwkq\.png/);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
    if (prevDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  }
});
