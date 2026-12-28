import type { OilSaleMode, Part, RevisionPart } from '../types.ts';

export function formatBRL(value: number): string {
  const safeValue = Number.isFinite(Number(value)) ? Number(value) : 0;
  return safeValue.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDateTimeBR(isoOrText: string): string {
  if (!isoOrText) return '—';
  const d = new Date(isoOrText);
  if (Number.isNaN(d.getTime())) return isoOrText;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function normalizeOilLiters(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Number(num.toFixed(3));
}

export function normalizeOilSaleMode(raw: unknown): OilSaleMode {
  return raw === 'closed_bottle_1l' ? 'closed_bottle_1l' : 'exact';
}

export function formatLitersPT(liters: number): string {
  const clean = Number.isFinite(liters) ? Number(liters.toFixed(3)) : 0;
  return clean.toLocaleString('pt-BR', {
    minimumFractionDigits: clean % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 3,
  });
}

export function isEngineOilPart(part: Part | undefined | null): boolean {
  if (!part) return false;
  const normalized = (part.description || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!/\boleo\b/.test(normalized)) return false;
  if (/\b(filtro|anel|or[ -]?ring|arruela|vedacao|junta|bujao)\b/.test(normalized)) {
    return false;
  }
  return true;
}

function getMultiLiterPackVolume(part: Part): number | null {
  if (part.unit !== 'UN') return null;
  const match = /(\d+(?:[.,]\d+)?)\s*l\b/i.exec(part.description || '');
  if (!match) return null;
  const parsed = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 1.05) return null;
  return parsed;
}

export interface OilCalculationMeta {
  isEngineOil: boolean;
  saleMode: OilSaleMode;
  oilLiters: number;
  bottles: number;
  surplusMl: number;
  isPackItem: boolean;
}

export function calculateOilItemLine(
  part: Part,
  revisionQuantity: number,
  modelOilLiters?: number | null,
  modelOilSaleMode?: OilSaleMode | null
): { lineTotal: number; oilMeta?: OilCalculationMeta } {
  if (!isEngineOilPart(part)) {
    return { lineTotal: computeLineTotal(part, revisionQuantity) };
  }

  const configuredLiters = normalizeOilLiters(modelOilLiters);
  const saleMode = normalizeOilSaleMode(modelOilSaleMode);
  const packVolume = getMultiLiterPackVolume(part);

  let effectiveLiters = configuredLiters;
  if (effectiveLiters === null) {
    if (part.unit === 'ML') {
      effectiveLiters = Number((Number(revisionQuantity) / 1000).toFixed(3));
    } else if (packVolume !== null) {
      effectiveLiters = Number((packVolume * Number(revisionQuantity || 1)).toFixed(3));
    } else {
      effectiveLiters = Number(revisionQuantity) || 1;
    }
  }

  if (!Number.isFinite(effectiveLiters) || effectiveLiters <= 0) {
    return { lineTotal: computeLineTotal(part, revisionQuantity) };
  }

  if (packVolume !== null) {
    const baseLine = computeLineTotal(part, revisionQuantity);
    const bottles =
      saleMode === 'closed_bottle_1l'
        ? Math.max(1, Math.ceil(Number((effectiveLiters - 1e-9).toFixed(6))))
        : effectiveLiters;
    const surplusMl =
      saleMode === 'closed_bottle_1l'
        ? Math.max(0, Math.round((bottles - effectiveLiters) * 1000))
        : 0;
    return {
      lineTotal: baseLine,
      oilMeta: {
        isEngineOil: true,
        saleMode,
        oilLiters: effectiveLiters,
        bottles,
        surplusMl,
        isPackItem: true,
      },
    };
  }

  const price = Number(part.price);
  const literUnitPrice =
    part.unit === 'ML' ? (Number.isFinite(price) ? price * 10 : 0) : Number.isFinite(price) ? price : 0;

  if (saleMode === 'closed_bottle_1l') {
    const bottles = Math.max(1, Math.ceil(Number((effectiveLiters - 1e-9).toFixed(6))));
    const surplusMl = Math.max(0, Math.round((bottles - effectiveLiters) * 1000));
    return {
      lineTotal: Number((bottles * literUnitPrice).toFixed(2)),
      oilMeta: {
        isEngineOil: true,
        saleMode,
        oilLiters: effectiveLiters,
        bottles,
        surplusMl,
        isPackItem: false,
      },
    };
  }

  return {
    lineTotal: Number((effectiveLiters * literUnitPrice).toFixed(2)),
    oilMeta: {
      isEngineOil: true,
      saleMode: 'exact',
      oilLiters: effectiveLiters,
      bottles: effectiveLiters,
      surplusMl: 0,
      isPackItem: false,
    },
  };
}

export function formatExactOilQuantity(oilLiters: number): string {
  const ml = Math.round(oilLiters * 1000);
  if (ml < 1000) {
    return `${ml} ml`;
  }
  return `${formatLitersPT(oilLiters)}L (${ml} ml)`;
}

/**
 * Computes line item price.
 * For unit === 'ML' (e.g. 08233M99200 Óleo Motor), part.price is per 100 ml,
 * and quantity is stored in ml (e.g. 1000 ml -> (1000 / 100) * 7.00 = R$ 70,00).
 * For all other units (UN, L, JG, PAR, KIT, G, SRV, or custom), line total is quantity * part.price.
 */
export function computeLineTotal(part: Part, quantity: number): number {
  const qty = Number(quantity);
  const price = Number(part?.price);
  if (!part || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price)) return 0;
  if (part.unit === 'ML') {
    return Number(((qty / 100) * price).toFixed(2));
  }
  return Number((qty * price).toFixed(2));
}

export function formatPartQuantity(part: Part, quantity: number): string {
  const qty = Number.isFinite(Number(quantity)) ? Number(quantity) : 0;
  if (part?.unit === 'ML') {
    const liters = qty / 1000;
    if (qty >= 1000 && qty % 100 === 0) {
      return `${liters.toLocaleString('pt-BR', { minimumFractionDigits: liters % 1 === 0 ? 0 : 1, maximumFractionDigits: 1 })}L (${qty} ml)`;
    }
    return `${qty} ml`;
  }
  const unitLabel = (part?.unit || 'UN').toLowerCase();
  return `${qty} ${unitLabel}`;
}

export const FREE_LABOR_MAX_REVISION = 2;

export const LABOR_POLICY_TEXTS = {
  pt: {
    freeBadge: 'Mão de obra gratuita: 1.ª e 2.ª revisão (conforme manual)',
    paidBadge: 'Mão de obra cobrada conforme tabela / manual',
    laborItemLabel: 'Mão de obra (a partir da 3.ª revisão)',
    laborShortLabel: 'Mão de obra',
  },
  en: {
    freeBadge: 'Free labor: 1st & 2nd service (per manual)',
    paidBadge: 'Labor charged per price table / manual',
    laborItemLabel: 'Labor (3rd service onward)',
    laborShortLabel: 'Labor',
  },
  es: {
    freeBadge: 'Mano de obra gratuita: 1.ª y 2.ª revisión (según manual)',
    paidBadge: 'Mano de obra cobrada según tabla / manual',
    laborItemLabel: 'Mano de obra (a partir de la 3.ª revisión)',
    laborShortLabel: 'Mano de obra',
  },
} as const;

export function defaultFreeFirstTwoLaborForModel(modelName?: string | null): boolean {
  if (!modelName) return true;
  return !/\b(?:CRF\s*(?:250|300|450)\w*|TRX\s*420\w*)\b/i.test(modelName);
}

export function getLaborPolicyTexts(
  lang: 'pt' | 'en' | 'es' = 'pt',
  freeFirstTwoLabor = true
) {
  if (!freeFirstTwoLabor) {
    if (lang === 'en') {
      return {
        freeBadge: 'Labor charged from 1st service (per price table / manual)',
        paidBadge: 'Labor charged from 1st service (per price table / manual)',
        laborItemLabel: 'Labor (from 1st service)',
        laborShortLabel: 'Labor',
      } as const;
    }
    if (lang === 'es') {
      return {
        freeBadge: 'Mano de obra cobrada desde la 1.ª revisión (según tabla)',
        paidBadge: 'Mano de obra cobrada desde la 1.ª revisión (según tabla)',
        laborItemLabel: 'Mano de obra (desde la 1.ª revisión)',
        laborShortLabel: 'Mano de obra',
      } as const;
    }
    return {
      freeBadge: 'Mão de obra cobrada desde a 1.ª revisão (conforme tabela / manual)',
      paidBadge: 'Mão de obra cobrada desde a 1.ª revisão (conforme tabela / manual)',
      laborItemLabel: 'Mão de obra (desde a 1.ª revisão)',
      laborShortLabel: 'Mão de obra',
    } as const;
  }
  return LABOR_POLICY_TEXTS[lang] || LABOR_POLICY_TEXTS.pt;
}

export function isFreeLaborRevision(
  revisionNumber: number,
  modelName?: string | null,
  freeFirstTwoLabor?: boolean | null
): boolean {
  const hasFreeFirstTwo =
    freeFirstTwoLabor === false
      ? false
      : freeFirstTwoLabor === true
        ? true
        : defaultFreeFirstTwoLaborForModel(modelName);
  if (!hasFreeFirstTwo) return false;
  return !Number.isFinite(revisionNumber) || revisionNumber <= FREE_LABOR_MAX_REVISION;
}

export function normalizeLaborPrice(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return Number(num.toFixed(2));
}

export function normalizeTmoHours(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(num) || num < 0) return null;
  return Number(Math.min(999, num).toFixed(2));
}

export function formatTmoHours(hours: number): string {
  const safe = Number.isFinite(hours) && hours >= 0 ? Number(hours.toFixed(2)) : 0;
  return `${safe.toLocaleString('pt-BR', {
    minimumFractionDigits: safe % 1 === 0 ? 1 : 1,
    maximumFractionDigits: 2,
  })} h`;
}

export function getLaborBadgeText(
  revisionNumber: number,
  lang: 'pt' | 'en' | 'es' = 'pt',
  modelName?: string | null,
  freeFirstTwoLabor?: boolean | null
): string {
  const hasFreeFirstTwo =
    freeFirstTwoLabor === false
      ? false
      : freeFirstTwoLabor === true
        ? true
        : defaultFreeFirstTwoLaborForModel(modelName);
  const texts = getLaborPolicyTexts(lang, hasFreeFirstTwo);
  return isFreeLaborRevision(revisionNumber, modelName, hasFreeFirstTwo)
    ? texts.freeBadge
    : texts.paidBadge;
}

export function comparePartNamesPT(a: string, b: string): number {
  return (a || '').localeCompare(b || '', 'pt-BR', { sensitivity: 'base' });
}

export function comparePartCodes(a: string, b: string): number {
  return (a || '').trim().localeCompare((b || '').trim(), 'pt-BR', { sensitivity: 'base' });
}

export const DUPLICATE_REVISION_PART_MESSAGE =
  'Esta peça já foi adicionada nesta revisão. Caso precise de mais unidades, altere a quantidade na linha já existente.';

export function formatPartCodeDisplay(code: string | null | undefined): string {
  return String(code ?? '').replace(/-/g, '');
}

export function normalizeRevisionPartCodeKey(code: string): string {
  const trimmed = String(code || '').trim().toUpperCase();
  const compact = trimmed.replace(/[\s-]+/g, '');
  return compact || trimmed;
}

export function findRevisionPartIndexByCode<T extends { part_code: string }>(
  items: T[],
  candidateCode: string
): number {
  const targetKey = normalizeRevisionPartCodeKey(candidateCode);
  if (!targetKey) return -1;
  return items.findIndex((item) => normalizeRevisionPartCodeKey(item.part_code) === targetKey);
}

export function hasRevisionPartCode<T extends { part_code: string }>(
  items: T[],
  candidateCode: string
): boolean {
  return findRevisionPartIndexByCode(items, candidateCode) >= 0;
}

export function deduplicateRevisionItems<T extends { part_code: string; quantity: number }>(
  items: T[]
): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = normalizeRevisionPartCodeKey(item.part_code);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function mergeCopiedRevisionParts<T extends { part_code: string; quantity: number }>(
  existingItems: T[],
  sourceItems: T[]
): { merged: T[]; addedCount: number; skippedCodes: string[] } {
  const merged = deduplicateRevisionItems(existingItems);
  const seen = new Set(merged.map((item) => normalizeRevisionPartCodeKey(item.part_code)));
  const skippedCodes: string[] = [];
  let addedCount = 0;

  for (const src of sourceItems) {
    const key = normalizeRevisionPartCodeKey(src.part_code);
    if (!key) continue;
    if (seen.has(key)) {
      skippedCodes.push(src.part_code);
      continue;
    }
    seen.add(key);
    merged.push(src);
    addedCount += 1;
  }

  return { merged, addedCount, skippedCodes };
}

export function isKitPart(part: Part | undefined | null): boolean {
  if (!part) return false;
  if (part.is_kit) return true;
  if (String(part.unit || '').trim().toUpperCase() === 'KIT') return true;
  const compactCode = normalizeRevisionPartCodeKey(part.code);
  if (/^(?:0123|0904)[BD]K/.test(compactCode)) return true;
  const desc = String(part.description || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return /^kit\s+(?:de\s+)?revisao\b/.test(desc);
}

export function isPartPricePending(part: Part | undefined | null): boolean {
  if (!part) return false;
  if (Number(part.price) > 0) return false;
  if (part.price_pending) return true;
  if (part.mode === 'auto' && part.microwork_price == null) {
    return /pendente|aguardando|n[aã]o encontrado/i.test(part.sync_status || '');
  }
  return false;
}

export interface ComputedRevisionSummary {
  items: Array<{
    revisionPart: RevisionPart;
    part: Part;
    lineTotal: number;
    pendingPrice?: boolean;
    oilMeta?: OilCalculationMeta;
  }>;
  kitItems: Array<{
    revisionPart: RevisionPart;
    part: Part;
    lineTotal: number;
    pendingPrice?: boolean;
  }>;
  partsTotalWithOptionals: number;
  partsTotalWithoutOptionals: number;
  laborCost: number;
  hasDefinedLabor: boolean;
  tmoHours: number | null;
  totalWithOptionals: number;
  totalWithoutOptionals: number;
  hasPendingPrices: boolean;
  pendingPriceCount: number;
  pendingPriceCodes: string[];
  oilSurplusNotice: {
    bottles: number;
    oilLiters: number;
    surplusMl: number;
  } | null;
}

export const NO_PARTS_INSPECTION_NOTICE =
  'Nesta revisão não há troca de peças, apenas verificações. Se nas verificações for necessário completar óleo, líquido de arrefecimento ou outro fluido, esse complemento é cobrado à parte conforme a quantidade, com autorização do cliente.';

export function formatKitAlternativeText(kitCode: string): string {
  return `ou Kit Revisão código ${String(kitCode || '').trim()}, consultar valor`;
}

export function isInspectionOnlyRevision(
  summary: Pick<ComputedRevisionSummary, 'items' | 'kitItems'>
): boolean {
  const hasMandatory = summary.items.some(({ part }) => !part.is_optional);
  return !hasMandatory && summary.kitItems.length === 0;
}

const CONSULTATION_OFF_ROAD_NAME_RE =
  /\b(?:crf\s*250\s*f?|crf\s*300\s*f?|trx\s*420|crf\s*450)\b/i;

export interface ConsultationCheckModel {
  id: number;
  name?: string | null;
  segment_slug?: string | null;
  labor_price?: number | null;
  oil_liters?: number | null;
  revisions?: readonly {
    items?: readonly { price?: number | null; total?: number | null }[] | null;
    parts?: readonly unknown[] | null;
    labor_price?: number | null;
    total?: number | null;
    price?: number | null;
  }[] | null;
}

export function isUnderConsultation(
  model: ConsultationCheckModel,
  revisionParts: readonly RevisionPart[] | null | undefined,
  revisionTmo?: readonly { model_id: number; tmo_hours: number }[] | null,
  partsMap?: Record<string, Part>
): boolean {
  if (!model) return false;

  const isOffRoadConsultationName = CONSULTATION_OFF_ROAD_NAME_RE.test(
    String(model.name || '')
  );

  // If the model carries template revision objects, check whether every revision is empty/zero-priced.
  const hasTemplateRevisions =
    Array.isArray(model.revisions) && model.revisions.length > 0;
  const allTemplateRevisionsEmpty =
    hasTemplateRevisions &&
    model.revisions!.every((rev) => {
      if (!rev) return true;
      const itemCount =
        (Array.isArray(rev.items) ? rev.items.length : 0) +
        (Array.isArray(rev.parts) ? rev.parts.length : 0);
      const revPrice = Number(rev.total ?? rev.price ?? 0);
      const revLabor = Number(rev.labor_price ?? 0);
      const itemsWithPrice = Array.isArray(rev.items)
        ? rev.items.some((it) => Number(it?.total ?? it?.price ?? 0) > 0)
        : false;
      return itemCount === 0 && revPrice <= 0 && revLabor <= 0 && !itemsWithPrice;
    });

  const modelParts = (revisionParts || []).filter((rp) => rp && rp.model_id === model.id);
  const hasPositiveTmo = (revisionTmo || []).some(
    (row) => row && row.model_id === model.id && Number(row.tmo_hours) > 0
  );
  const hasPositiveLabor =
    model.labor_price !== null &&
    model.labor_price !== undefined &&
    Number(model.labor_price) > 0;

  let hasMandatoryOrKit = false;
  let hasPositiveMandatoryOrKitPrice = false;

  if (modelParts.length > 0) {
    if (partsMap) {
      for (const rp of modelParts) {
        const part = partsMap[rp.part_code];
        if (!part) continue;
        if (isKitPart(part) || !part.is_optional) {
          hasMandatoryOrKit = true;
          if (Number(part.price) > 0) {
            hasPositiveMandatoryOrKitPrice = true;
          }
        }
      }
    } else {
      hasMandatoryOrKit = true;
    }
  }

  // CRF 250F / CRF 300F / TRX 420 / CRF 450 without real mandatory/kit items stay under consultation,
  // even when empty template revisions, TMO 0h rows, or placeholder labor exist.
  if (isOffRoadConsultationName) {
    if (!hasMandatoryOrKit) return true;
    if (partsMap && !hasPositiveMandatoryOrKitPrice && !hasPositiveTmo) return true;
    return false;
  }

  // Any model whose revisions array exists and has zero items/prices across every revision
  // and no real linked revision_parts/TMO is under consultation.
  if (allTemplateRevisionsEmpty && !hasMandatoryOrKit && !hasPositiveTmo) {
    return true;
  }

  if (hasMandatoryOrKit) {
    if (
      partsMap &&
      !hasPositiveMandatoryOrKitPrice &&
      !hasPositiveTmo &&
      !hasPositiveLabor &&
      allTemplateRevisionsEmpty
    ) {
      return true;
    }
    return false;
  }

  // No mandatory/kit items in revision_parts: only show pricing if there is real positive labor or TMO.
  return !hasPositiveLabor && !hasPositiveTmo;
}

export const isConsultationOnlyModel = isUnderConsultation;

const PUBLIC_HIDDEN_OPTIONAL = /(neutralizador|odores|cristalizador|viseira|repara\s*pneu)/;
export function isScooterModelName(name?: string | null): boolean { const n = (name || '').toLowerCase(); return /(pcx|elite|adv\s*160|forza|x-adv|sh\s*150|lead)/.test(n); }
function isPublicOptionalAllowed(description: string, code: string, revisionNumber: number, modelName?: string | null): boolean { const d = (description || '').toLowerCase(); const c = (code || '').toLowerCase(); const m = (modelName || '').toLowerCase(); if (PUBLIC_HIDDEN_OPTIONAL.test(d) || PUBLIC_HIDDEN_OPTIONAL.test(c)) return false; const isRedutor = /redutor/.test(d); const isKitRevisao = c === '1000019824' || /kit revis/.test(d); const isKitLimpeza = !isKitRevisao && /(kit.*(limpeza|lubrifica)|limpeza.*corrente)/.test(d); if (isKitLimpeza && (isScooterModelName(m) && !/x-adv/.test(m) || /(gold wing|trx)/.test(m))) return false; if (revisionNumber <= 2) return isRedutor || isKitLimpeza; if (/graxa/.test(d) && /(pop|start|tambor|drum)/.test(m)) return false; return true; }
export function computeModelRevision(
  modelId: number,
  revisionNumber: number,
  revisionParts: RevisionPart[],
  partsMap: Record<string, Part>,
  laborPrice?: number | null,
  oilConfig?: {
    oilLiters?: number | null;
    oilSaleMode?: OilSaleMode | null;
    tmoHours?: number | null;
    modelName?: string | null;
    freeFirstTwoLabor?: boolean | null;
    publicDisplay?: boolean | null;
  },
  tmoHoursArg?: number | null
): ComputedRevisionSummary {
  const safeRevisionParts = Array.isArray(revisionParts) ? revisionParts : [];
  const safePartsMap = partsMap && typeof partsMap === 'object' ? partsMap : {};
  const matching = safeRevisionParts.filter(
    (rp) => rp && rp.model_id === modelId && rp.revision_number === revisionNumber
  );

  let partsTotalWithOptionals = 0;
  let partsTotalWithoutOptionals = 0;
  const items: ComputedRevisionSummary['items'] = [];
  const kitItems: ComputedRevisionSummary['kitItems'] = [];
  const pendingPriceCodes: string[] = [];
  let oilSurplusNotice: ComputedRevisionSummary['oilSurplusNotice'] = null;
  let includedMandatoryOil = false;

  for (const rp of matching) {
    const rawPart = safePartsMap[rp.part_code]; const part = rawPart ? normalizeStaffPart(rawPart) : rawPart;
    if (!part) continue;
    if (oilConfig?.publicDisplay && (part.is_optional || /(neutralizador|cristalizador|repara\s*pneu|redutor|graxa|limpa\s*bico|kit\s*(revis|limpeza|lubrifica))/.test((part.description || '').toLowerCase()) || ['1000019824','06155LUB015'].includes(String(part.code || '').toUpperCase())) && !isPublicOptionalAllowed(part.description, part.code, revisionNumber, oilConfig?.modelName)) continue;

    const pendingPrice = isPartPricePending(part);
    if (isKitPart(part)) {
      const kitTotal = pendingPrice ? 0 : computeLineTotal(part, rp.quantity);
      kitItems.push({ revisionPart: rp, part, lineTotal: kitTotal, pendingPrice });
      continue;
    }

    // Trava defensiva: nunca somar dois óleos de motor diferentes no total obrigatório
    const isMandatoryEngineOil = !part.is_optional && isEngineOilPart(part);
    if (isMandatoryEngineOil) {
      if (includedMandatoryOil) continue;
      includedMandatoryOil = true;
    }

    const { lineTotal, oilMeta } = pendingPrice
      ? { lineTotal: 0, oilMeta: undefined }
      : calculateOilItemLine(
          part,
          rp.quantity,
          oilConfig?.oilLiters,
          oilConfig?.oilSaleMode
        );
    items.push({ revisionPart: rp, part, lineTotal, pendingPrice, oilMeta });
    if (pendingPrice && !part.is_optional) {
      pendingPriceCodes.push(part.code);
    }
    if (oilMeta && oilMeta.saleMode === 'closed_bottle_1l' && oilMeta.surplusMl > 0) {
      oilSurplusNotice = {
        bottles: oilMeta.bottles,
        oilLiters: oilMeta.oilLiters,
        surplusMl: oilMeta.surplusMl,
      };
    }
    partsTotalWithOptionals += lineTotal;
    if (!part.is_optional) {
      partsTotalWithoutOptionals += lineTotal;
    }
  }

  const deduped = new Map(); for (const item of items) { const key = String(item.part.code || item.part.description).replace(/\W/g, "").toLowerCase(); const prev = deduped.get(key); if (prev == null || (item.part.is_optional && prev.part.is_optional == false)) deduped.set(key, item); } items.length = 0; items.push(...deduped.values()); for (const staff of STAFF_OPTIONAL_PARTS) { if (oilConfig?.publicDisplay && !isPublicOptionalAllowed(staff.description, staff.code, revisionNumber, oilConfig?.modelName || '')) continue; if (items.some((i) => String(i.part.code).replace(/\D/g, "") === staff.code) == false) { items.push({ revisionPart: { part_code: staff.code, quantity: 1 } as any, part: { id: staff.code, code: staff.code, description: staff.description, price: staff.price, is_optional: true } as any, lineTotal: staff.price, pendingPrice: false }); } } partsTotalWithOptionals = items.reduce((sum, i) => sum + i.lineTotal, 0); partsTotalWithoutOptionals = items.filter((i) => i.part.is_optional == false).reduce((sum, i) => sum + i.lineTotal, 0); pendingPriceCodes.length = 0; pendingPriceCodes.push(...items.filter((i) => i.pendingPrice && i.part.is_optional == false).map((i) => i.part.code));
  items.sort((a, b) => {
    const byName = comparePartNamesPT(a.part.description, b.part.description);
    if (byName !== 0) return byName;
    return comparePartNamesPT(a.part.code, b.part.code);
  });

  kitItems.sort((a, b) => {
    const byName = comparePartNamesPT(a.part.description, b.part.description);
    if (byName !== 0) return byName;
    return comparePartNamesPT(a.part.code, b.part.code);
  });

  const normalizedLabor = normalizeLaborPrice(laborPrice);
  const freeLabor = isFreeLaborRevision(
    revisionNumber,
    oilConfig?.modelName,
    oilConfig?.freeFirstTwoLabor
  );
  const laborCost = !freeLabor && normalizedLabor !== null ? normalizedLabor : 0;
  const tmoHours = normalizeTmoHours(
    tmoHoursArg !== undefined ? tmoHoursArg : oilConfig?.tmoHours
  );

  return {
    items,
    kitItems,
    partsTotalWithOptionals: Number(partsTotalWithOptionals.toFixed(2)),
    partsTotalWithoutOptionals: Number(partsTotalWithoutOptionals.toFixed(2)),
    laborCost,
    hasDefinedLabor: normalizedLabor !== null,
    tmoHours,
    totalWithOptionals: Number((partsTotalWithOptionals + laborCost).toFixed(2)),
    totalWithoutOptionals: Number((partsTotalWithoutOptionals + laborCost).toFixed(2)),
    hasPendingPrices: pendingPriceCodes.length > 0,
    pendingPriceCount: pendingPriceCodes.length,
    pendingPriceCodes,
    oilSurplusNotice,
  };
}

export function stripOptionalTag(description: string): string {
  return String(description || '')
    .replace(/\s*\[(?:opcional|optional)\]\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function computeRevisionTotalWithSelectedOptionals(
  summary: ComputedRevisionSummary,
  selectedOptionalCodes: Iterable<string>
): number {
  const selectedSet =
    selectedOptionalCodes instanceof Set
      ? selectedOptionalCodes
      : new Set(selectedOptionalCodes);
  let total = summary.totalWithoutOptionals;
  for (const item of summary.items) {
    if (item.part.is_optional && selectedSet.has(item.part.code)) {
      total += item.lineTotal;
    }
  }
  return Number(total.toFixed(2));
}

export interface OptionalPartRecommendation {
  code: string;
  name: string;
  reason: string;
}

export function collectOptionalRecommendations(
  partsList: Part[]
): OptionalPartRecommendation[] {
  const seenNames = new Set<string>();
  const collected: OptionalPartRecommendation[] = [];

  for (const part of Array.isArray(partsList) ? partsList : []) {
    if (!part || !part.is_optional || PUBLIC_HIDDEN_OPTIONAL.test((part.description || '').toLowerCase())) continue;
    const reason = String(part.descricao_recomendacao || '').trim();
    if (!reason) continue;
    const cleanName = stripOptionalTag(part.description) || part.code;
    const dedupKey = cleanName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (seenNames.has(dedupKey)) continue;
    seenNames.add(dedupKey);
    collected.push({
      code: part.code,
      name: cleanName,
      reason,
    });
  }

  return collected.sort((a, b) => comparePartNamesPT(a.name, b.name));
}


export const STAFF_OPTIONAL_PARTS = [
  { code: "10000050051", description: "Graxa Silicone Sache 5G", price: 34.5 },
  { code: "1000019131", description: "Kit Cristalizador Viseira", price: 65.58 },
  { code: "1000019824", description: "Kit Revisao N824", price: 79.9 },
  { code: "1000034100", description: "Limpa Bico Moto 100ML", price: 58.5 },
  { code: "1000029101", description: "Neutralizador Odores 100ML", price: 70.9 },
  { code: "1000040100", description: "Redutor Atrito Moto 10ML", price: 59.5 },
  { code: "1000107110", description: "Repara Pneu Moto 110ML", price: 69.34 },
] as const;
const staffKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
export function staffOptionalFor(part: { code?: string | null; description?: string | null }) {
  const code = String(part.code || "").replace(/\D/g, "");
  const desc = staffKey(String(part.description || ""));
  return STAFF_OPTIONAL_PARTS.find((s) => s.code === code || staffKey(s.description) === desc || (desc.includes("limpabico") && s.code === "1000034100") || (desc.includes("redutoratrito") && s.code === "1000040100"));
}
export function normalizeStaffPart<T extends { code: string; description: string; price: number; is_optional?: boolean }>(part: T): T {
  const staff = staffOptionalFor(part);
  if (staff == null) return part;
  return { ...part, code: staff.code, description: staff.description, price: staff.price, is_optional: true };
}
