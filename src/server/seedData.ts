import {
  CSV_MODELS_CATALOG,
  CSV_PARTS_CATALOG,
  type CsvModelCatalogEntry,
} from './csvCatalogData.ts';

export const SEED_IMAGES = {
  cub: '/src/assets/images/moto_cub_street_1795147026311.jpg',
  scooter: '/src/assets/images/moto_scooter_pcx_1795147026469.jpg',
  street: '/src/assets/images/moto_street_cg_1795147025649.jpg',
  naked: '/src/assets/images/moto_naked_hornet_1795147026272.jpg',
  trail: '/src/assets/images/moto_trail_adventure_1795147025806.jpg',
  touring: '/src/assets/images/moto_touring_africa_1795147026835.jpg',
  offroad: '/src/assets/images/moto_offroad_crf_1795147026744.jpg',
  forza350: '/images/motos/forza-350.webp',
  cbr650r: '/images/motos/cbr-650r.webp',
  xadv: '/images/motos/x-adv.webp',
  cb1000r: '/images/motos/cb-1000r-black-edition.webp',
  cbr1000rrr: '/images/motos/cbr-1000-rr-r-fireblade-sp.webp',
  goldwing1800: '/images/motos/gl-1800-gold-wing.webp',
  ogBanner: '/assets/aistudio/open-graph_0af5280d.webp',
};

export const INITIAL_SEGMENTS = [
  { slug: 'cub_scooter', name: 'Street', visible: 1, sort_order: 1 },
  { slug: 'street_trail', name: 'Adventure', visible: 1, sort_order: 2 },
  { slug: 'off_road', name: 'Off Road', visible: 1, sort_order: 3 },
];

export const INITIAL_REVISION_TABS = [
  { revision_number: 1, label: '1ª Revisão', subtitle: '1.000 km ou 6 meses', visible: 1, sort_order: 1 },
  { revision_number: 2, label: '2ª Revisão', subtitle: '6.000 km ou 12 meses', visible: 1, sort_order: 2 },
  { revision_number: 3, label: '3ª Revisão', subtitle: '12.000 km ou 18 meses', visible: 1, sort_order: 3 },
  { revision_number: 4, label: '4ª Revisão', subtitle: '18.000 km ou 24 meses', visible: 1, sort_order: 4 },
  { revision_number: 5, label: '5ª Revisão', subtitle: '24.000 km ou 30 meses', visible:1, sort_order: 5 },
  { revision_number: 6, label: '6ª Revisão', subtitle: '30.000 km ou 36 meses', visible: 1, sort_order: 6 },
  { revision_number: 7, label: '7ª Revisão', subtitle: '36.000 km ou 42 meses', visible: 1, sort_order: 7 },
];

export interface SeedPartItem {
  code: string;
  description: string;
  unit: string;
  default_qty: number;
  price: number;
  mode: string;
  is_optional: number;
  is_kit?: boolean;
  price_pending?: boolean;
  descricao_recomendacao?: string;
  microwork_price: number | null;
  sync_status: string;
}

export function normalizeCanonicalPartCode(code: string): string {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[-\s]+/g, '');
}

// Insumos da concessionária, óleos genuínos HOP e códigos legados preservados para compatibilidade
const WORKSHOP_AND_OIL_SEED_PARTS: SeedPartItem[] = [
  {
    code: '91302PA9003',
    description: 'Anel de Vedação',
    unit: 'UN',
    default_qty: 1,
    price: 40.49,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 40.49,
    sync_status: 'Sincronizado',
  },
  {
    code: '91302KF0003',
    description: 'Anel de Vedação',
    unit: 'UN',
    default_qty: 1,
    price: 63.95,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 63.95,
    sync_status: 'Sincronizado',
  },
  {
    code: '15410MFJD01',
    description: 'Filtro de Óleo Cartucho',
    unit: 'UN',
    default_qty: 1,
    price: 276.84,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 276.84,
    sync_status: 'Sincronizado',
  },
  {
    code: '15412MGSD21',
    description: 'Filtro de Óleo Embreagem',
    unit: 'UN',
    default_qty: 1,
    price: 177.25,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 177.25,
    sync_status: 'Sincronizado',
  },
  {
    code: '06155LUB015',
    description: 'Kit Limpeza e Lubrificação',
    unit: 'UN',
    default_qty: 1,
    price: 70.00,
    mode: 'manual',
    is_optional: 1,
    descricao_recomendacao:
      'Mantém a transmissão e os componentes móveis limpos e lubrificados, prevenindo corrosão e desgaste prematuro.',
    microwork_price: null,
    sync_status: 'Manual',
  },
  {
    code: '1000 000',
    description: 'Limpa Bico',
    unit: 'UN',
    default_qty: 1,
    price: 59.00,
    mode: 'manual',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Manual',
  },
  {
    code: '1000 040 100',
    description: 'Redutor de Atrito [Opcional]',
    unit: 'UN',
    default_qty: 1,
    price: 59.50,
    mode: 'manual',
    is_optional: 1,
    descricao_recomendacao:
      'Reduz o atrito interno do motor, melhora a proteção térmica do lubrificante e aumenta a durabilidade das peças.',
    microwork_price: null,
    sync_status: 'Manual',
  },
  {
    code: '08233M99200',
    description: 'Óleo Motor',
    unit: 'ML',
    default_qty: 1000,
    price: 7.00,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 7.00,
    sync_status: 'Sincronizado',
  },
  {
    code: '082342MAK1LD1',
    description: 'Óleo Motor 4,2L Full Synthetic',
    unit: 'UN',
    default_qty: 1,
    price: 475.00,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 475.00,
    sync_status: 'Sincronizado',
  },
  {
    code: '082332MB024',
    description: 'Óleo Scooter 1L',
    unit: 'UN',
    default_qty: 1,
    price: 72.00,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 72.00,
    sync_status: 'Sincronizado',
  },
];

function buildMergedInitialParts(): SeedPartItem[] {
  const byCanonical = new Map<string, SeedPartItem>();

  for (const basePart of WORKSHOP_AND_OIL_SEED_PARTS) {
    const canon = normalizeCanonicalPartCode(basePart.code);
    if (canon) byCanonical.set(canon, basePart);
  }

  for (const csvPart of CSV_PARTS_CATALOG) {
    const canon = normalizeCanonicalPartCode(csvPart.code);
    if (!canon) continue;
    byCanonical.set(canon, {
      code: csvPart.code,
      description: csvPart.description,
      unit: csvPart.unit,
      default_qty: csvPart.default_qty,
      price: csvPart.price,
      mode: csvPart.mode,
      is_optional: csvPart.is_optional,
      is_kit: csvPart.is_kit,
      price_pending: csvPart.price_pending,
      microwork_price: csvPart.microwork_price,
      sync_status: csvPart.sync_status,
    });
  }

  return Array.from(byCanonical.values());
}

export const INITIAL_PARTS: SeedPartItem[] = buildMergedInitialParts();

export interface InitialSeedModel {
  name: string;
  segment_slug: string;
  image_url: string;
  hidden: number;
  sort_order: number;
  profile: string;
  oil_liters?: number | null;
  oil_sale_mode?: 'exact' | 'closed_bottle_1l';
}

export const INITIAL_MODELS: readonly InitialSeedModel[] = [
  { name: 'POP 110i', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.cub, hidden: 0, sort_order: 1, profile: 'cub800', oil_liters: 0.8, oil_sale_mode: 'exact' },
  { name: 'BIZ 125', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.cub, hidden: 0, sort_order: 2, profile: 'cub800', oil_liters: 0.8, oil_sale_mode: 'exact' },
  { name: 'ELITE 125', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.scooter, hidden: 0, sort_order: 3, profile: 'scooter', oil_liters: 0.8, oil_sale_mode: 'closed_bottle_1l' },
  { name: 'CG 160', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.street, hidden: 0, sort_order: 4, profile: 'street1000', oil_liters: 1.0, oil_sale_mode: 'exact' },
  { name: 'PCX 160', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.scooter, hidden: 0, sort_order: 5, profile: 'scooter', oil_liters: 0.8, oil_sale_mode: 'closed_bottle_1l' },
  { name: 'ADV 160', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 6, profile: 'scooter', oil_liters: 0.8, oil_sale_mode: 'closed_bottle_1l' },
  { name: 'NXR Bros 160', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 7, profile: 'street1000', oil_liters: 1.0, oil_sale_mode: 'exact' },
  { name: 'XRE 190', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 8, profile: 'trail190', oil_liters: 1.0, oil_sale_mode: 'exact' },
  { name: 'CB 300F Twister', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 9, profile: 'trail300', oil_liters: 1.5, oil_sale_mode: 'exact' },
  { name: 'Sahara 300', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 10, profile: 'trail300', oil_liters: 1.5, oil_sale_mode: 'exact' },
  { name: 'XR 300L Tornado', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 11, profile: 'trail300', oil_liters: 1.5, oil_sale_mode: 'exact' },
  { name: 'FORZA 350', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.forza350, hidden: 0, sort_order: 12, profile: 'forza350', oil_liters: 1.5, oil_sale_mode: 'closed_bottle_1l' },
  { name: 'CB 500X', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 13, profile: 'mid500', oil_liters: 2.7, oil_sale_mode: 'exact' },
  { name: 'CB Hornet 500', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 14, profile: 'mid500', oil_liters: 2.7, oil_sale_mode: 'exact' },
  { name: 'NX 500', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 15, profile: 'mid500', oil_liters: 2.7, oil_sale_mode: 'exact' },
  { name: 'CB 650R', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 16, profile: 'sport650', oil_liters: 3.0, oil_sale_mode: 'closed_bottle_1l' },
  { name: 'CBR 650R', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.cbr650r, hidden: 0, sort_order: 17, profile: 'sport650', oil_liters: 3.0, oil_sale_mode: 'closed_bottle_1l' },
  { name: 'CB Hornet 750', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 18, profile: 'twin750', oil_liters: 3.4, oil_sale_mode: 'exact' },
  { name: 'NC 750X', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 19, profile: 'twin750', oil_liters: 3.4, oil_sale_mode: 'exact' },
  { name: 'NC 750X DCT', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 20, profile: 'twin750dct', oil_liters: 3.6, oil_sale_mode: 'exact' },
  { name: 'X-ADV 750', segment_slug: 'street_trail', image_url: SEED_IMAGES.xadv, hidden: 0, sort_order: 21, profile: 'xadv', oil_liters: 3.6, oil_sale_mode: 'closed_bottle_1l' },
  { name: 'XL 750 Transalp', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 22, profile: 'twin750', oil_liters: 3.4, oil_sale_mode: 'exact' },
  { name: 'CB 1000R/Black Edition', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.cb1000r, hidden: 0, sort_order: 23, profile: 'cb1000r', oil_liters: 3.5, oil_sale_mode: 'closed_bottle_1l' },
  { name: 'CB Hornet 1000', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 24, profile: 'hornet1000', oil_liters: 3.5, oil_sale_mode: 'exact' },
  { name: 'CRF 1100 Africa Twin', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 25, profile: 'africa', oil_liters: 4.2, oil_sale_mode: 'exact' },
  { name: 'CRF 1100 Africa Twin DCT', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 26, profile: 'africadct', oil_liters: 4.2, oil_sale_mode: 'exact' },
  { name: 'CBR 1000 RR-R Fireblade SP', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.cbr1000rrr, hidden: 0, sort_order: 27, profile: 'cbr1000rrr', oil_liters: 3.5, oil_sale_mode: 'exact' },
  { name: 'GL 1800 Gold Wing', segment_slug: 'street_trail', image_url: SEED_IMAGES.goldwing1800, hidden: 0, sort_order: 28, profile: 'goldwing1800', oil_liters: 4.4, oil_sale_mode: 'exact' },
  { name: 'CRF 250F', segment_slug: 'off_road', image_url: '/api/model-image/crf-250f', hidden: 0, sort_order: 29, profile: 'offroad', oil_liters: null },
  { name: 'CRF 300F', segment_slug: 'off_road', image_url: '/api/model-image/crf-300f', hidden: 0, sort_order: 30, profile: 'offroad', oil_liters: null },
  { name: 'TRX 420', segment_slug: 'off_road', image_url: '/api/model-image/trx-420', hidden: 0, sort_order: 31, profile: 'offroad', oil_liters: null },
  { name: 'CRF 450', segment_slug: 'off_road', image_url: '/api/model-image/crf-450', hidden: 0, sort_order: 32, profile: 'offroad', oil_liters: null },
];

const CSV_BY_CATALOG_KEY = new Map<string, CsvModelCatalogEntry>(
  CSV_MODELS_CATALOG.map((entry) => [entry.catalog_key, entry])
);

export function normalizeModelCatalogKey(modelName: string): string {
  const clean = String(modelName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (!clean) return '';
  if (clean.includes('pop 110') || clean.includes('pop110')) return 'pop110i';
  if (clean.includes('biz 125') || clean.includes('biz125')) return 'biz125';
  if (clean.includes('elite 125') || clean.includes('elite125')) return 'elite125';
  if (clean.includes('pcx 160') || clean.includes('pcx160')) return 'pcx160';
  if (clean.includes('x-adv') || clean.includes('x adv') || clean.includes('xadv')) return 'xadv';
  if (clean.includes('adv 160') || clean.includes('adv160')) return 'adv160';
  if (clean.includes('bros 160') || clean.includes('nxr 160')) return 'nxrbros160';
  if (clean.includes('cg 160') || clean.includes('cg160')) return 'cg160';
  if (clean.includes('xre 190') || clean.includes('xre190')) return 'xre190';
  if (
    clean.includes('crf 250') ||
    clean.includes('crf250') ||
    clean.includes('crf 300') ||
    clean.includes('crf300') ||
    clean.includes('crf 450') ||
    clean.includes('crf450') ||
    clean.includes('trx 420') ||
    clean.includes('trx420') ||
    clean === 'trx'
  ) {
    return '';
  }
  if (clean.includes('300f') || clean.includes('twister')) return 'cb300ftwister';
  if (clean.includes('sahara 300') || clean.includes('sahara300')) return 'sahara300';
  if (clean.includes('tornado') || clean.includes('xr 300l')) return 'xr300ltornado';
  if (clean.includes('forza 350') || clean.includes('forza350')) return 'forza350';
  if (clean.includes('cb 500x') || clean.includes('cb500x')) return 'cb500x';
  if (
    clean.includes('hornet 500') ||
    clean.includes('cb 500 hornet') ||
    clean.includes('cb 500f') ||
    clean.includes('cb500f')
  ) {
    return 'cbhornet500';
  }
  if (clean.includes('nx 500') || clean.includes('nx500')) return 'nx500';
  if (clean.includes('cbr 650') || clean.includes('cbr650')) return 'cbr650r';
  if (clean.includes('cb 650') || clean.includes('cb650')) return 'cb650r';
  if (clean.includes('hornet 750') || clean.includes('cb 750') || clean.includes('cb750')) {
    return 'cbhornet750';
  }
  if (clean.includes('nc 750x dct') || clean.includes('nc750x dct')) return 'nc750xdct';
  if (clean.includes('nc 750x') || clean.includes('nc750x')) return 'nc750x';
  if (clean.includes('transalp')) return 'xl750transalp';
  if (
    clean.includes('cbr 1000') ||
    clean.includes('cbr1000') ||
    clean.includes('fireblade')
  ) {
    return 'cbr1000rrr';
  }
  if (clean.includes('cb 1000r') || clean.includes('cb1000r') || clean.includes('black edition')) {
    return 'cb1000r';
  }
  if (
    (clean.includes('africa twin') || clean.includes('crf 1100') || clean.includes('crf1100')) &&
    clean.includes('dct')
  ) {
    return 'crf1100africatwindct';
  }
  if (clean.includes('africa twin') || clean.includes('crf 1100') || clean.includes('crf1100')) {
    return 'crf1100africatwin';
  }
  if (clean.includes('gold wing') || clean.includes('gl 1800') || clean.includes('gl1800')) {
    return 'gl1800goldwing';
  }
  return '';
}

export function getCsvModelEntryByName(modelName: string): CsvModelCatalogEntry | null {
  const key = normalizeModelCatalogKey(modelName);
  return key ? CSV_BY_CATALOG_KEY.get(key) ?? null : null;
}

export const DEFAULT_TMO_BY_MODEL_KEY: Record<string, number[]> = Object.fromEntries(
  CSV_MODELS_CATALOG.map((entry) => [entry.catalog_key, [...entry.tmo_by_revision]])
);

export function getDefaultTmoByModelName(modelName: string): number[] | null { if (modelName.toUpperCase().includes('TRX 420')) return [2, 2, 2, 2, 2, 2, 2];
  const key = normalizeModelCatalogKey(modelName);
  if (key && DEFAULT_TMO_BY_MODEL_KEY[key]) {
    return [...DEFAULT_TMO_BY_MODEL_KEY[key]];
  }
  const tpl = UPCOMING_APRIL_2026_MODEL_TEMPLATES.find(
    (item) =>
      item.name.trim().toLowerCase() === modelName.trim().toLowerCase() ||
      item.key.trim().toLowerCase() === modelName.trim().toLowerCase()
  );
  return tpl ? [...tpl.tmo_by_revision] : null;
}

export function getOfficialRevisionPartsByModelName(
  modelName: string,
  revisionNumber: number
): Array<{ part_code: string; quantity: number; is_kit?: boolean }> {
  const entry = getCsvModelEntryByName(modelName);
  if (!entry) return [];
  const rev = Math.min(7, Math.max(1, Math.round(revisionNumber)));
  const revData = entry.revisions[rev];
  if (!revData) return [];

  const result: Array<{ part_code: string; quantity: number; is_kit?: boolean }> = [];
  for (const item of revData.individual_parts) {
    result.push({ part_code: item.part_code, quantity: item.quantity, is_kit: false });
  }
  for (const kit of revData.kit_parts) {
    result.push({ part_code: kit.part_code, quantity: kit.quantity, is_kit: true });
  }
  return result;
}

export interface UpcomingModelTemplate {
  key: string;
  name: string;
  segment_slug: string;
  image_url: string;
  modelo_3d_url?: string;
  imagens_360?: string[];
  oil_liters: number;
  oil_sale_mode: 'FRACIONADO' | 'LITRO';
  tmo_by_revision: number[];
  notes: string;
}

export const UPCOMING_APRIL_2026_MODEL_TEMPLATES: UpcomingModelTemplate[] = [
  {
    key: 'pop_110i_es_2027',
    name: 'POP 110i ES (2027)',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.cub,
    oil_liters: 0.8,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: DEFAULT_TMO_BY_MODEL_KEY.pop110i || [0.5, 0.8, 2.8, 0.7, 3.7, 0.6, 2.9],
    notes: 'Manual Abril/2026 — base mecânica POP 110i ES',
  },
  {
    key: 'forza_350_2022_2024',
    name: 'FORZA 350',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.forza350,
    oil_liters: 1.5,
    oil_sale_mode: 'LITRO',
    tmo_by_revision: DEFAULT_TMO_BY_MODEL_KEY.forza350 || [0.4, 0.2, 2.8, 0.4, 5.3, 0.2, 3.0],
    notes: 'Manual Abril/2026 — Scooter média cilindrada',
  },
  {
    key: 'cb_500f_2020_2024',
    name: 'CB 500F (2020~2024)',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.naked,
    oil_liters: 2.7,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: DEFAULT_TMO_BY_MODEL_KEY.cbhornet500 || [0.3, 0.2, 1.5, 0.5, 3.8, 0.2, 1.6],
    notes: 'Manual Abril/2026 — Linha 500 Naked',
  },
  {
    key: 'cbr_650r_2020_2024',
    name: 'CBR 650R',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.cbr650r,
    oil_liters: 3.0,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: DEFAULT_TMO_BY_MODEL_KEY.cbr650r || [0.5, 0.1, 1.1, 0.6, 4.8, 0.5, 5.8],
    notes: 'Manual Abril/2026 — Sport 4 cilindros 650cc',
  },
  {
    key: 'x_adv_2022_2026',
    name: 'X-ADV 750',
    segment_slug: 'street_trail',
    image_url: SEED_IMAGES.xadv,
    oil_liters: 3.6,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: DEFAULT_TMO_BY_MODEL_KEY.xadv || [0.7, 0.4, 3.7, 0.7, 4.6, 0.4, 4.0],
    notes: 'Manual Abril/2026 — Scooter Adventure 750cc DCT',
  },
  {
    key: 'cb_1000r_black_edition',
    name: 'CB 1000R/Black Edition',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.cb1000r,
    oil_liters: 3.5,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: DEFAULT_TMO_BY_MODEL_KEY.cb1000r || [0.6, 0.5, 1.9, 0.7, 4.1, 0.4, 4.5],
    notes: 'Manual Abril/2026 — Neo Sports Café 1000cc',
  },
  {
    key: 'cbr_1000_rr_r_fireblade_sp',
    name: 'CBR 1000 RR-R Fireblade SP',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.cbr1000rrr,
    oil_liters: 3.5,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: DEFAULT_TMO_BY_MODEL_KEY.cbr1000rrr || [1.0, 0.3, 1.8, 1.5, 9.5, 0.2, 3.1],
    notes: 'Manual Abril/2026 — Superbike 1000cc',
  },
  {
    key: 'gl1800da_gold_wing_2019_2025',
    name: 'GL 1800 Gold Wing',
    segment_slug: 'street_trail',
    image_url: SEED_IMAGES.goldwing1800,
    oil_liters: 4.4,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: DEFAULT_TMO_BY_MODEL_KEY.gl1800goldwing || [0.8, 0.6, 4.5, 1.8, 10.2, 0.8, 6.8],
    notes: 'Manual Abril/2026 — Touring 1800cc DCT',
  },
];

export function buildRevisionPartsForProfile(profile: string, revisionNumber: number): Array<{ part_code: string; quantity: number }> {
  const isEvenOrHigher = revisionNumber >= 2;
  const isOilDrainRevLargeBike = revisionNumber === 1 || revisionNumber === 3 || revisionNumber === 5 || revisionNumber === 7;
  const items: Array<{ part_code: string; quantity: number }> = [];

  switch (profile) {
    case 'cub800':
      items.push({ part_code: '08233M99200', quantity: 800 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'scooter':
      items.push({ part_code: '082332MB024', quantity: 1 });
      items.push({ part_code: '90401KWPF00', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'forza350':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '082332MB024', quantity: 2 });
        items.push({ part_code: '9410912000', quantity: 1 });
      }
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'street1000':
      items.push({ part_code: '08233M99200', quantity: 1000 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'trail190':
      items.push({ part_code: '08233M99200', quantity: 1000 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '91302PA9003', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'trail300':
      items.push({ part_code: '08233M99200', quantity: 1500 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '15412HM5A10', quantity: 1 });
      items.push({ part_code: '91302KF0003', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'mid500':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '08233M99200', quantity: 2700 });
        items.push({ part_code: '9410912000', quantity: 1 });
        items.push({ part_code: '15410MFJD02', quantity: 1 });
      }
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'sport650':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '08233M99200', quantity: 3000 });
        items.push({ part_code: '9410912000', quantity: 1 });
        items.push({ part_code: '15410MFJD02', quantity: 1 });
      }
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'twin750':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '08233M99200', quantity: 3400 });
        items.push({ part_code: '9410912000', quantity: 1 });
        items.push({ part_code: '15410MFJD02', quantity: 1 });
      }
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'twin750dct':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '08233M99200', quantity: 3600 });
        items.push({ part_code: '9410912000', quantity: 1 });
        items.push({ part_code: '15410MFJD02', quantity: 1 });
      }
      if (revisionNumber === 1 || revisionNumber === 5) {
        items.push({ part_code: '15412MGSD21', quantity: 1 });
      }
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'xadv':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '08233M99200', quantity: 3600 });
        items.push({ part_code: '9410912000', quantity: 1 });
        items.push({ part_code: '15410MFJD02', quantity: 1 });
      }
      if (revisionNumber === 1 || revisionNumber === 5) {
        items.push({ part_code: '15412MGSD01', quantity: 1 });
      }
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'cb1000r':
    case 'cbr1000rrr':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '08233M99200', quantity: 3500 });
        items.push({ part_code: '9410912000', quantity: 1 });
        items.push({ part_code: '15410MFJD02', quantity: 1 });
      }
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'hornet1000':
      items.push({ part_code: '08233M99200', quantity: 3500 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '15410MFJD01', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'africa':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '082342MAK1LD1', quantity: 1 });
        items.push({ part_code: '9410912000', quantity: 2 });
        items.push({ part_code: '15410MFJD02', quantity: 1 });
      }
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'africadct':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '082342MAK1LD1', quantity: 1 });
        items.push({ part_code: '9410912000', quantity: 2 });
        items.push({ part_code: '15410MFJD02', quantity: 1 });
      }
      if (revisionNumber === 1 || revisionNumber === 5) {
        items.push({ part_code: '15412MGSD21', quantity: 1 });
      }
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'goldwing1800':
      if (isOilDrainRevLargeBike) {
        items.push({ part_code: '08233M99200', quantity: 4400 });
        items.push({ part_code: '9410912000', quantity: 3 });
        items.push({ part_code: '15410MFJD02', quantity: 1 });
      }
      if (revisionNumber === 1 || revisionNumber === 5) {
        items.push({ part_code: '15412MGSD21', quantity: 1 });
      }
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'offroad':
    default:
      break;
  }

  return items;
}

export const INITIAL_FAQS = [
  {
    question: 'Quando devo fazer a primeira revisão?',
    answer: 'A 1ª revisão programada deve ser realizada ao atingir 1.000 km rodados ou 6 meses após a data da compra da motocicleta (o que ocorrer primeiro), garantindo a preservação da garantia Honda.',
  },
  {
    question: 'Qual é o prazo das revisões para manter a garantia?',
    answer: 'Sim. Conforme o manual do proprietário de cada modelo, há uma tolerância padrão de ±10% na quilometragem (por exemplo, entre 900 km e 1.100 km na 1ª revisão). Consulte sempre os prazos específicos do seu manual.',
  },
  {
    question: 'Posso fazer a revisão em outra oficina?',
    answer: 'Para manter a garantia de fábrica da sua Honda válida, todas as revisões periódicas obrigatórias devem ser realizadas exclusivamente em uma concessionária autorizada Honda, como a Rodaleve.',
  },
  {
    question: 'Perco a garantia se atrasar uma revisão?',
    answer: 'Realizar a revisão fora do prazo ou fora do prazo previsto no manual do proprietário pode acarretar a perda da garantia contratual. Recomendamos acompanhar o odômetro e as datas regularmente.',
  },
  {
    question: 'Qual o prazo da garantia da minha moto?',
    answer: 'A garantia padrão Honda é de 3 anos sem limite de quilometragem para a maioria dos modelos de rua e alta cilindrada, condicionada ao cumprimento integral do plano de manutenção periódica na rede autorizada.',
  },
  {
    question: 'A revisão é gratuita?',
    answer:
      'Na 1ª e na 2ª revisão, a mão de obra é gratuita (custeada pela Honda) para a maioria dos modelos, sendo cobrado do cliente apenas o valor das peças e insumos substituídos. Exceção: nos modelos CRF 250F, CRF 300F, CRF 450 e TRX 420, a mão de obra é cobrada desde a 1ª revisão. A partir da 3ª revisão, aplicam-se peças e mão de obra.',
  },
  {
    question: 'Quanto custa a revisão da minha moto?',
    answer: 'Você pode consultar nesta página os valores estimados de peças genuínas e insumos para cada modelo e faixa de revisão, incluindo opções com e sem itens opcionais de limpeza e proteção.',
  },
  {
    question: 'O que é feito na revisão?',
    answer: 'Nossa oficina autorizada executa todos os itens do checklist oficial Honda: troca de óleo e filtros, reaperto geral de parafusos, verificação e lubrificação da transmissão, freios, suspensão, sistema elétrico e diagnóstico eletrônico.',
  },
  {
    question: 'Por que o óleo e as peças variam de um modelo para outro?',
    answer: 'Cada motorização possui especificações técnicas próprias de capacidade de óleo (em ml ou litros), tipo de filtro de óleo (tela, cartucho ou embreagem DCT) e anéis de vedação específicos do projeto Honda.',
  },
  {
    question: 'Como agendo a revisão?',
    answer: 'O agendamento pode ser feito diretamente pelo nosso WhatsApp (77) 2888-0003 ou telefone da unidade. O agendamento prévio se aplica a partir da 3ª revisão; a 1ª e a 2ª revisão são atendidas por ordem de chegada.',
  },
  {
    question: 'Preciso levar o manual ou o certificado de garantia?',
    answer: 'Sim, recomendamos trazer o Manual do Proprietário com o Certificado de Garantia para registro oficial da revisão, além do documento da motocicleta.',
  },
  {
    question: 'Posso passar na loja sem agendar?',
    answer: 'Sim! A 1ª e a 2ª revisão são realizadas por ordem de chegada durante nosso horário comercial. Para revisões a partir da 3ª ou serviços específicos, recomendamos agendar pelo WhatsApp.',
  },
  {
    question: 'Qual o horário de atendimento?',
    answer: 'Atendemos de segunda a sexta-feira das 07h36 às 18h24. Aos sábados e domingos estamos fechados. Unidades em Vitória da Conquista e Guanambi.',
  },
];

export const INITIAL_UNITS = [
  {
    id: 'vitoria-da-conquista',
    name: 'Rodaleve Honda – Vitória da Conquista',
    cnpj: '13.681.912/0001-25',
    phone: '(77) 3427-8000',
    whatsapp: '(77) 2888-0003',
    hours: 'Mo-Fr 07:36-18:24',
    gmb_url:
      'https://www.google.com/maps/search/?api=1&query=Rodaleve%20Honda%2C%20Av.%20Pres.%20Dutra%2C%202879%20-%20Centro%2C%20Vit%C3%B3ria%20da%20Conquista%20-%20BA%2C%2045065-075',
    street: 'Av. Pres. Dutra',
    number: '2879',
    neighborhood: 'Centro',
    city: 'Vitória da Conquista',
    state: 'BA',
    zip: '45065-075',
    rating: 4.8,
    lat: -14.8655,
    lng: -40.8385,
  },
  {
    id: 'guanambi',
    name: 'Rodaleve Guanambi',
    cnpj: '13.681.912/0002-06',
    phone: '(77) 3451-8000',
    whatsapp: '(77) 2888-0003',
    hours: 'Mo-Fr 07:36-18:24',
    gmb_url: 'https://www.google.com/maps/search/?api=1&query=Av.+Santos+Dumont,+1837+-+Aeroporto+Velho,+Guanambi+-+BA,+46430-000',
    street: 'Av. Santos Dumont',
    number: '1837',
    neighborhood: 'Aeroporto Velho',
    city: 'Guanambi',
    state: 'BA',
    zip: '46430-000',
    rating: 4.8,
    lat: -14.2156,
    lng: -42.7758,
  },
];

export const INITIAL_SEO_SETTINGS = {
  favicon_url: '',
  logo_url: '/uploads/1796435002485-4842f2d31830.png',
  logo_alt: 'Rodaleve Honda – Concessionária Autorizada',
  short_name: 'Rodaleve',
  gestor_logo_url: '/rodaleve-gestor-logo.svg',
  gestor_title: 'Gestor Rodaleve',
  gestor_subtitle: 'Tabela de manutenção e revisões',
  meta_title: 'Rodaleve Honda – Tabela de Manutenção e Revisões',
  meta_description: 'Consulte peças genuínas e valores estimados por modelo de cada revisão programada Honda na concessionária autorizada Rodaleve.',
  meta_keywords: 'revisão honda, tabela de revisão honda, rodaleve honda, vitória da conquista, guanambi, manutenção moto honda',
  author_brand: 'Rodaleve Honda',
  canonical_url: 'https://oficinarodaleve.ai.studio',
  domain_config: {
    custom_domain: '',
    domain_type: 'subdomain' as const,
    enabled: false,
  },
  og_same_title: true,
  og_title: 'Rodaleve Honda – Tabela de Manutenção e Revisões',
  og_same_description: true,
  og_description: 'Consulte peças genuínas e valores estimados por modelo de cada revisão programada Honda na concessionária autorizada Rodaleve.',
  og_image: SEED_IMAGES.ogBanner,
  og_type: 'website' as const,
  twitter_card: 'summary_large_image' as const,
  business_type: 'MotorcycleDealer',
  company_name: 'Rodaleve Honda',
  instagram_url: 'https://instagram.com/rodalevehonda',
  youtube_url: 'https://youtube.com/@rodalevehonda',
  facebook_url: 'https://www.facebook.com/concessionariarodaleve/',
  robots_policy: 'index, follow' as const,
  robots_txt: `User-agent: *\nAllow: /\nDisallow: /gestor\nDisallow: /login\nDisallow: /box\nDisallow: /relatorio\nDisallow: /seguradoras\nDisallow: /api\n\nSitemap: https://oficinarodaleve.ai.studio/sitemap.xml`,
  sitemap_xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>https://oficinarodaleve.ai.studio/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>`,
  head_scripts: '',
  body_scripts: '',
  meta_pixel: {
    enabled: false,
    pixel_id: '',
    events: {
      page_view: true,
      view_content: true,
      lead_contact: true,
    },
    custom_code: '',
  },
  google_tag: {
    enabled: false,
    ga4_id: '',
    ads_id: '',
    conversion_label: '',
    events: {
      page_view: true,
      view_content: true,
      lead_contact: true,
    },
    custom_code: '',
  },
  tiktok_pixel: {
    enabled: false,
    pixel_id: '',
    events: {
      page_view: true,
      view_content: true,
      lead_contact: true,
    },
    custom_code: '',
  },
  units: INITIAL_UNITS,
};
