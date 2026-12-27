import { resolveBundledMotoAsset } from './bundledMotoAssets.ts';

export function withBasePath(path: string): string { const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/'; return base.replace(/\/$/, '') + '/' + path.replace(/^\//, ''); }

export const OFFICIAL_PUBLIC_ORIGIN = 'https://oficinarodaleve.github.io/Site-Rodaleve-Ai-Studio';
export const DEFAULT_OFFICIAL_LOGO_LOCAL_PATH = '/uploads/1796435002485-4842f2d31830.png';
export const DEFAULT_OFFICIAL_LOGO_WEBP_LOCAL_PATH = '/uploads/1796435002485-4842f2d31830.webp';
export const DEFAULT_OFFICIAL_LOGO_REMOTE_URL = `${OFFICIAL_PUBLIC_ORIGIN}${DEFAULT_OFFICIAL_LOGO_LOCAL_PATH}`;
export const DEFAULT_HERO_FACADE_LOCAL_PATH =
  '/assets/aistudio/WhatsApp_Image_2026-12-03_at_11.54.27_df3bc791.jpeg';
export const DEFAULT_HERO_FACADE_WEBP_LOCAL_PATH =
  '/assets/aistudio/WhatsApp_Image_2026-12-03_at_11.54.27_df3bc791.webp';
export const DEFAULT_HERO_FACADE_REMOTE_URL = `${OFFICIAL_PUBLIC_ORIGIN}${DEFAULT_HERO_FACADE_LOCAL_PATH}`;

export const DEFAULT_UNIT_HOURS_SCHEMA = 'Mo-Fr 07:36-18:24';

export function getLocalWebpSiblingUrl(rawUrl?: string | null): string | undefined {
  const clean = String(rawUrl || '').trim();
  if (!clean) return undefined;
  const noHashOrQuery = clean.split(/[?#]/)[0];
  if (/^\/(uploads|images)\/.+\.(png|jpe?g)$/i.test(noHashOrQuery)) {
    return noHashOrQuery.replace(/\.(png|jpe?g)$/i, '.webp');
  }
  if (/^\/assets\/aistudio\/WhatsApp_Image_2026-12-03_at_11\.54\.27_df3bc791\.jpe?g$/i.test(noHashOrQuery)) {
    return noHashOrQuery.replace(/\.jpe?g$/i, '.webp');
  }
  const bundled = resolveBundledMotoAsset(noHashOrQuery);
  if (bundled) {
    return bundled;
  }
  return undefined;
}

export function isOfficialOrDevOrigin(origin?: string): boolean {
  const candidate = (
    origin !== undefined
      ? origin
      : typeof window !== 'undefined'
        ? window.location.origin
        : ''
  )
    .trim()
    .toLowerCase();

  if (!candidate) return true;
  try {
    const { hostname } = new URL(candidate);
    if (
      hostname === 'oficinarodaleve.ai.studio' ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.endsWith('.run.app')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Converte caminhos relativos de mídia (`/uploads/...`, `/images/...` ou `/assets/aistudio/...`)
 * para a URL absoluta da origem oficial do AI Studio (`https://oficinarodaleve.ai.studio/...`).
 */
export function toRemoteOfficialMediaUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  const bundled = resolveBundledMotoAsset(trimmed);
  if (bundled) return bundled;
  if (/^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed)) {
    return trimmed;
  }
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/images/') ||
    trimmed.startsWith('/assets/aistudio/')
  ) {
    return `${OFFICIAL_PUBLIC_ORIGIN}${trimmed}`;
  }
  return trimmed;
}

/**
 * Resolve caminhos `/uploads/...`, `/images/...` e `/assets/aistudio/...` respeitando `BASE_URL`
 * em builds estáticos (ex.: GitHub Pages) ou convertendo para `OFFICIAL_PUBLIC_ORIGIN` com `forceRemote`.
 */
export function resolvePublicMediaUrl(
  rawUrl?: string | null,
  options?: { forceRemote?: boolean; fallbackOrigin?: string }
): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  const bundled = resolveBundledMotoAsset(trimmed);
  if (bundled) return bundled;
  if (/^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed)) {
    return trimmed;
  }
  const baseOrigin = (options?.fallbackOrigin || OFFICIAL_PUBLIC_ORIGIN).replace(/\/+$/, '');
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/images/') ||
    trimmed.startsWith('/assets/aistudio/')
  ) {
    return options?.forceRemote ? `${baseOrigin}${trimmed}` : withBasePath(trimmed);
  }
  return trimmed;
}

/**
 * Detecta strings de horário antigas (07:30–18:00 / sáb 07:30–12:00) e substitui pelo
 * novo horário oficial: segunda a sexta 07:36–18:24; sábado e domingo FECHADO.
 */
export function isLegacyBusinessHoursString(raw?: string | null): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  return /07[:h]30|7[:h]30|18[:h]00|12[:h]00/i.test(trimmed);
}

export function normalizeUnitHoursValue(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || isLegacyBusinessHoursString(trimmed)) {
    return DEFAULT_UNIT_HOURS_SCHEMA;
  }
  return trimmed;
}

export function normalizeLegacyHoursInFaqAnswer(answer: string): string {
  const trimmed = String(answer || '');
  if (!isLegacyBusinessHoursString(trimmed)) return trimmed;
  if (/segunda\s+a\s+sexta/i.test(trimmed) && /s[aá]bado/i.test(trimmed)) {
    return 'Atendemos de segunda a sexta-feira das 07h36 às 18h24. Aos sábados e domingos estamos fechados. Unidades em Vitória da Conquista e Guanambi.';
  }
  return trimmed;
}

/**
 * Reescreve caminhos relativos `/uploads/...` dentro de um payload JSON bruto de bootstrap
 * vindo da origem remota oficial para garantir que imagens ainda não copiadas no build estático
 * carreguem diretamente de `https://oficinarodaleve.ai.studio`.
 */
export function resolveRemoteBootstrapUploadUrls(raw: unknown, origin = OFFICIAL_PUBLIC_ORIGIN): unknown {
  const base = origin.replace(/\/+$/, '');
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('/uploads/')) {
      return `${base}${trimmed}`;
    }
    return raw;
  }
  if (Array.isArray(raw)) {
    return raw.map((item) => resolveRemoteBootstrapUploadUrls(item, base));
  }
  if (raw && typeof raw === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (k === 'image_url' || k === 'logo_url' || k === 'gestor_logo_url' || k === 'favicon_url' || k === 'og_image' || k === 'modelo_3d_url' || k === 'hero_banner' || k === 'site_logo' || k === 'site_favicon') {
        out[k] = typeof v === 'string' && v.trim().startsWith('/uploads/') ? `${base}${v.trim()}` : v;
      } else if (k === 'imagens_360' && Array.isArray(v)) {
        out[k] = v.map((item) =>
          typeof item === 'string' && item.trim().startsWith('/uploads/')
            ? `${base}${item.trim()}`
            : item
        );
      } else if (k === 'models' || k === 'seo' || k === 'visual_builder' || k === 'imageOverrides') {
        out[k] = resolveRemoteBootstrapUploadUrls(v, base);
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return raw;
}

export const HERO_FACADE_SRCSET = [640, 1156].map((w) => withBasePath("images/hero-fachada-" + w + ".webp") + " " + w + "w").join(", ");
export const HERO_FACADE_SRC = withBasePath("images/hero-fachada-1156.webp");
export function isHeroFacadeUrl(url?: string | null): boolean { return Boolean(url) && /fachada|WhatsApp_Image_2026-12-03/i.test(url as string); }
export function getResponsiveUploadImage(url?: string | null): { src: string; srcSet?: string } {
  if (url == null || url === "") return { src: "" };
  if (isHeroFacadeUrl(url)) return { src: HERO_FACADE_SRC, srcSet: HERO_FACADE_SRCSET };
  const bundled = resolveBundledMotoAsset(url);
  if (bundled) return { src: bundled };
  const motoMatch = url.match(/\/images\/motos\/([a-z0-9-]+)\.(?:png|jpe?g|webp)(?:[?#].*)?$/i);
  if (motoMatch != null) {
    const slug = motoMatch[1].replace(/-600$/i, '');
    if (RESPONSIVE_MOTO_SLUGS.has(slug)) {
      const src600 = withBasePath(`images/motos/${slug}-600.webp`);
      const src1200 = withBasePath(`images/motos/${slug}.webp`);
      return { src: src1200, srcSet: `${src600} 600w, ${src1200} 1200w` };
    }
  }
  const match = url.match(/uploads\/([^/?#]+)\.(png|jpe?g)(?:[?#].*)?$/i);
  if (match == null) return { src: resolvePublicMediaUrl(url) };
  const stem = match[1];
  const src480 = withBasePath("uploads/" + stem + "-480.webp");
  const src860 = withBasePath("uploads/" + stem + "-860.webp");
  return { src: src860, srcSet: src480 + " 480w, " + src860 + " 860w" };
}

const RESPONSIVE_MOTO_SLUGS = new Set([
  'forza-350',
  'cbr-650r',
  'x-adv',
  'cb-1000r-black-edition',
  'cbr-1000-rr-r-fireblade-sp',
  'gl-1800-gold-wing',
]);

export const OFF_ROAD_LOCAL_MODEL_IMAGES: Record<string, string> = {
  crf250f: '/api/model-image/crf-250f',
  crf300f: '/api/model-image/crf-300f',
  trx420: '/api/model-image/trx-420',
  crf450: '/api/model-image/crf-450',
};

export function isBrokenHondaHotlink(url?: string | null): boolean {
  const clean = String(url || '').trim().toLowerCase();
  if (!clean) return false;
  if (/^https?:\/\/(?:www\.)?honda\.com\.br\/motos\/sites\/hda\/files\//.test(clean)) {
    return true;
  }
  if (/^\/models\/(?:crf-250f|crf-300f|trx-420|crf-450)\.(?:png|webp)(?:[?#].*)?$/.test(clean)) {
    return true;
  }
  return false;
}

export function resolveOffRoadModelLocalImage(
  modelName?: string | null,
  currentImageUrl?: string | null
): string | null {
  const current = String(currentImageUrl || '').trim();
  // Never overwrite a manual upload or custom non-Honda URL already saved by the user.
  if (current && !isBrokenHondaHotlink(current) && !current.includes('moto_')) return null;
  const compact = String(modelName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (compact.includes('crf250')) return OFF_ROAD_LOCAL_MODEL_IMAGES.crf250f;
  if (compact.includes('crf300')) return OFF_ROAD_LOCAL_MODEL_IMAGES.crf300f;
  if (compact.includes('trx420') || compact === 'trx') return OFF_ROAD_LOCAL_MODEL_IMAGES.trx420;
  if (compact.includes('crf450')) return OFF_ROAD_LOCAL_MODEL_IMAGES.crf450;
    return OFF_ROAD_LOCAL_MODEL_IMAGES[compact] || null;
}

// Foto oficial Honda (proxy /api/model-image) por modelo do Gestor, chave = nome compacto.
// CB 500X: foto oficial Honda BR transparente, mesmo container/tamanho das demais.
Object.assign(OFF_ROAD_LOCAL_MODEL_IMAGES, {
  pop110i: '/api/model-image/pop-110i', biz125: '/api/model-image/biz-125',
  elite125: '/api/model-image/elite-125', adv160: '/api/model-image/adv-160',
  cg160: '/api/model-image/cg-160', nxrbros160: '/api/model-image/bros-160',
  pcx160: '/api/model-image/pcx-160', xre190: '/api/model-image/xre-190',
  cb300ftwister: '/api/model-image/cb-300f', sahara300: '/api/model-image/sahara-300',
  xr300ltornado: '/api/model-image/tornado-300', trx420fourtrax: '/api/model-image/trx-420',
  crf450r: '/api/model-image/crf-450', cbhornet500: '/api/model-image/hornet-500',
  nx500: '/api/model-image/nx-500', cb500x: '/api/model-image/cb-500x', cb650r: '/api/model-image/cb-650r',
  cbhornet750: '/api/model-image/hornet-750', nc750x: '/api/model-image/nc-750x',
  nc750xdct: '/api/model-image/nc-750x', xadv750: '/api/model-image/x-adv-750',
  xl750transalp: '/api/model-image/transalp-750', cbhornet1000: '/api/model-image/hornet-1000',
  cbr1000rrrfirebladesp: '/api/model-image/fireblade',
  crf1100africatwin: '/api/model-image/africa-twin',
  crf1100africatwindct: '/api/model-image/africa-twin',
  gl1800goldwing: '/api/model-image/gold-wing',
});

// Cloudflare Pages/GitHub Pages nao tem /api: proxy de fotos sempre na origem ai.studio.
for (const key of Object.keys(OFF_ROAD_LOCAL_MODEL_IMAGES)) {
  const value = OFF_ROAD_LOCAL_MODEL_IMAGES[key];
  if (value.startsWith('/api/')) OFF_ROAD_LOCAL_MODEL_IMAGES[key] = 'https://oficinarodaleve.ai.studio' + value;
}
