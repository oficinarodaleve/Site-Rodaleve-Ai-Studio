import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DARK_BRAND_LOGO_PATH,
  DARK_BRAND_LOGO_WEBP_PATH,
  LIGHT_BRAND_LOGO_PATH,
  LIGHT_BRAND_LOGO_WEBP_PATH,
  resolveBrandLogoSrc,
  resolveBrandLogoWebpSrc,
} from '../src/utils/brandLogo.ts';
import {
  HERO_FACADE_SRC,
  HERO_FACADE_SRCSET,
  getResponsiveUploadImage,
  resolvePublicMediaUrl,
} from '../src/utils/mediaUrl.ts';
import { SEED_IMAGES } from '../src/server/seedData.ts';

test('Imagens: nenhuma string literal /src/assets/ permanece em src/ e todos os arquivos referenciados existem', () => {
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx|js|jsx|css)$/.test(entry.name)) out.push(full);
    }
    return out;
  };

  for (const file of walk(path.resolve(process.cwd(), 'src'))) {
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      content,
      /\/src\/assets\//,
      `Literal /src/assets/ encontrado em ${path.relative(process.cwd(), file)}`
    );
  }

  // Todos os assets referenciados em SEED_IMAGES existem no disco
  for (const [key, val] of Object.entries(SEED_IMAGES)) {
    if (key === 'ogBanner') {
      assert.ok(fs.existsSync(path.resolve(process.cwd(), 'public', val.replace(/^\//, ''))));
    } else if (val.startsWith('/images/')) {
      assert.ok(
        fs.existsSync(path.resolve(process.cwd(), 'public', val.replace(/^\//, ''))),
        `${key} -> ${val} deve existir em public/`
      );
    } else {
      assert.ok(
        fs.existsSync(path.resolve(process.cwd(), 'src/assets/images', val)),
        `${key} -> ${val} deve existir em src/assets/images/`
      );
    }
  }
});

test('Imagens: logos sem cache-busting desnecessário, com variantes WebP otimizadas e srcset para motos', () => {
  assert.equal(LIGHT_BRAND_LOGO_PATH, '/1001238866_1_xwkq.png');
  assert.equal(DARK_BRAND_LOGO_PATH, '/1001238874_3_uqxf.png');
  assert.equal(LIGHT_BRAND_LOGO_WEBP_PATH, '/1001238866_1_xwkq.webp');
  assert.equal(DARK_BRAND_LOGO_WEBP_PATH, '/1001238874_3_uqxf.webp');
  assert.doesNotMatch(resolveBrandLogoSrc(false), /\?/);
  assert.doesNotMatch(resolveBrandLogoSrc(true), /\?/);
  assert.equal(resolveBrandLogoWebpSrc(false), '/1001238866_1_xwkq.webp');
  assert.equal(resolveBrandLogoWebpSrc(true), '/1001238874_3_uqxf.webp');

  for (const rel of [
    'public/1001238866_1_xwkq.png',
    'public/1001238866_1_xwkq.webp',
    'public/1001238874_3_uqxf.png',
    'public/1001238874_3_uqxf.webp',
    'public/images/hero-fachada-640.webp',
    'public/images/hero-fachada-1156.webp',
  ]) {
    assert.ok(fs.existsSync(path.resolve(process.cwd(), rel)), `${rel} deve existir`);
  }

  for (const slug of [
    'forza-350',
    'cbr-650r',
    'x-adv',
    'cb-1000r-black-edition',
    'cbr-1000-rr-r-fireblade-sp',
    'gl-1800-gold-wing',
  ]) {
    const resp = getResponsiveUploadImage(`/images/motos/${slug}.webp`);
    assert.ok(resp.srcSet && resp.srcSet.includes(`${slug}-600.webp 600w`), `${slug} deve expor srcset 600w`);
    assert.ok(fs.existsSync(path.resolve(process.cwd(), `public/images/motos/${slug}-600.webp`)));
    assert.ok(fs.existsSync(path.resolve(process.cwd(), `public/images/motos/${slug}.webp`)));
  }

  assert.equal(HERO_FACADE_SRC, '/images/hero-fachada-1156.webp');
  assert.match(HERO_FACADE_SRCSET, /hero-fachada-640\.webp 640w/);
  assert.equal(resolvePublicMediaUrl('/images/motos/forza-350.webp'), '/images/motos/forza-350.webp');
});

test('Carregamento sem tela em branco e motion leve com prefers-reduced-motion', () => {
  const pubSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PublicPage.tsx'), 'utf8');
  const viewerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Viewer360Moto.tsx'), 'utf8');
  const motionSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/HeroMotion.tsx'), 'utf8');
  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/premium.css'), 'utf8');
  const indexSrc = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

  // Preload do hero casa com a <img> (sem <source> override)
  assert.match(indexSrc, /rel="preload"[\s\S]*hero-fachada-1156\.webp/);
  assert.doesNotMatch(pubSrc, /<source[^>]*DEFAULT_HERO_FACADE_WEBP_LOCAL_PATH/);

  // Viewer360Moto: eager, priority, skeleton, mantém imagem anterior até nova carregar, transição íris
  assert.match(viewerSrc, /loading="eager"/);
  assert.match(viewerSrc, /fetchPriority=\{priority \? 'high' : 'auto'\}/);
  assert.match(viewerSrc, /rl-img-skeleton/);
  assert.match(viewerSrc, /rl-moto-iris/);
  assert.match(viewerSrc, /displayed\.key !== targetKey/);

  // Pré-carregamento da moto anterior e próxima no carrossel
  assert.match(pubSrc, /neighborIndices/);

  // Motion leve no hero (revelação por linha, selo SVG textPath, count-up via IntersectionObserver)
  assert.match(motionSrc, /RODALEVE • REVISÃO HONDA • VCA E GBI •/);
  assert.match(motionSrc, /textPath/);
  assert.match(motionSrc, /IntersectionObserver/);
  assert.doesNotMatch(motionSrc, /rl-hero-accent/);
  assert.match(pubSrc, /HeroAnimatedTitle/);
  assert.match(pubSrc, /HeroCircularSeal/);
  assert.match(pubSrc, /CountUpStat/);

  // prefers-reduced-motion desliga todas as novas animações sem esconder conteúdo
  assert.match(cssSrc, /@media\(prefers-reduced-motion:reduce\)\{[\s\S]*\.rl-hero-line[\s\S]*\.rl-hero-wipe[\s\S]*\.rl-seal-spin[\s\S]*\.rl-moto-iris/);
});
