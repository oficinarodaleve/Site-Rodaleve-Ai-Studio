/**
 * Assets de motos em src/assets/images empacotados pelo Vite com hash em /assets/.
 * Protegido para testes Node.js/tsx onde import.meta.glob não é transformado.
 */
const bundledMotoModules: Record<string, string> =
  typeof (import.meta as unknown as { glob?: unknown }).glob === 'function'
    ? (import.meta.glob('../assets/images/moto_*.webp', {
        eager: true,
        query: '?url',
        import: 'default',
      }) as Record<string, string>)
    : {};

function withBasePath(url: string): string { const base = String((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/'); if (base === '/' || base === './' || url.startsWith(base)) return url; if (url.startsWith('/')) return `${base.replace(/\/$/, '')}${url}`; if (url.startsWith('assets/')) return `${base.replace(/\/$/, '')}/${url}`; return url; }
const byFilename: Record<string, string> = {}; const byCategoryPrefix: Record<string, string> = {};

for (const [assetPath, bundledUrl] of Object.entries(bundledMotoModules)) {
  const filename = assetPath.split('/').pop()?.toLowerCase();
  if (!filename || !bundledUrl) continue;
  byFilename[filename] = withBasePath('/' + 'src/assets/images/' + filename);
  const prefixMatch = filename.match(/^(moto_[a-z]+_[a-z]+)_/);
  if (prefixMatch) {
    byCategoryPrefix[prefixMatch[1]] = withBasePath('/' + 'src/assets/images/' + filename);
  }
}

export const BUNDLED_MOTO_CATEGORY_FILES = {
  cub: 'moto_cub_street_1795147026311.webp',
  scooter: 'moto_scooter_pcx_1795147026469.webp',
  street: 'moto_street_cg_1795147025649.webp',
  naked: 'moto_naked_hornet_1795147026272.webp',
  trail: 'moto_trail_adventure_1795147025806.webp',
  touring: 'moto_touring_africa_1795147026835.webp',
  offroad: 'moto_offroad_crf_1795147026744.webp',
} as const;

export function resolveBundledMotoAsset(rawUrl?: string | null): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  const rawName = trimmed.split('/').pop()?.split(/[?#]/)[0]?.toLowerCase() || '';
  if (!rawName.startsWith('moto_')) return undefined;
  const webpName = rawName.replace(/\.jpe?g$/i, '.webp');
  if (byFilename[webpName]) return byFilename[webpName];
  const prefixMatch = webpName.match(/^(moto_[a-z]+_[a-z]+)_/);
  if (prefixMatch && byCategoryPrefix[prefixMatch[1]]) {
    return byCategoryPrefix[prefixMatch[1]];
  }
  return withBasePath('/' + 'src/assets/images/' + webpName);
}

export const resolveBundledMotoImageUrl = resolveBundledMotoAsset;

export function getBundledFallbackMotoImage(segmentSlug?: string | null): string {
  const key =
    segmentSlug === 'street_trail'
      ? BUNDLED_MOTO_CATEGORY_FILES.trail
      : segmentSlug === 'off_road'
        ? BUNDLED_MOTO_CATEGORY_FILES.offroad
        : BUNDLED_MOTO_CATEGORY_FILES.street;
  return resolveBundledMotoAsset(key) || '';
}
