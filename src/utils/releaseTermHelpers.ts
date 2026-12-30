import type { InsurerCompany, InsurerOrder } from '../types.ts';
import type { InsurerBindingDoc } from '../lib/insurerBindings.ts';
import { normalizeBindingText } from '../lib/insurerBindings.ts';
import { resolveCanonicalInsurerId } from '../lib/seguradorasLogosSync.ts';
import { DEFAULT_INSURERS_SEED, sanitizePlateAndChassi } from './seguradoras.ts';

export interface ReleaseTermVehicleInfo {
  bikeModel: string;
  plate: string;
  hasPlate: boolean;
  plateFieldText: string;
  chassi: string;
  hasChassi: boolean;
  chassiFieldText: string;
  declarationParentheticalText: string;
}

/**
 * Resolve placa, chassi e texto da declaração do Termo de Liberação:
 * - Nunca trata chassi (mesmo truncado) como placa;
 * - Quando não há placa válida, retorna "Placa não informada" no campo e omite ", placa —" da declaração.
 */
export function resolveReleaseTermVehicleInfo(
  order: Pick<InsurerOrder, 'bike_model' | 'plate' | 'chassi'> | null | undefined
): ReleaseTermVehicleInfo {
  const bikeModel = String(order?.bike_model || '').replace(/\s+/g, ' ').trim();
  const { plate, chassi } = sanitizePlateAndChassi(order?.plate, order?.chassi);
  const hasPlate = Boolean(plate);
  const hasChassi = Boolean(chassi);

  const parts: string[] = [bikeModel || '—'];
  if (hasPlate) {
    parts.push(`placa ${plate}`);
  }
  if (hasChassi) {
    parts.push(`chassi ${chassi}`);
  }

  return {
    bikeModel: bikeModel || '—',
    plate,
    hasPlate,
    plateFieldText: hasPlate ? plate : 'Placa não informada',
    chassi,
    hasChassi,
    chassiFieldText: hasChassi ? chassi : '—',
    declarationParentheticalText: parts.join(', '),
  };
}

const INSURER_CORPORATE_HINT_REGEX =
  /\b(associacao|seguradora|seguros|protecao\s+veicular|benef(?:\.|icios)?|mutuos|m[uú]tuos|clube|cooperativa)\b/;

/**
 * Resolve o nome do cliente para o Termo de Liberação garantindo que o nome da
 * seguradora/associação NUNCA seja exibido no campo Cliente, na declaração ou na assinatura.
 */
export function resolveReleaseTermCustomerName(
  order: Pick<InsurerOrder, 'customer_name' | 'insurer_name'> | null | undefined,
  insurers: InsurerCompany[] = [],
  bindings: InsurerBindingDoc[] = []
): string {
  if (!order) return '';
  const raw = String(order.customer_name || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';

  const norm = normalizeBindingText(raw);
  if (
    !norm ||
    norm === 'cliente nao informado' ||
    norm === 'nao informado' ||
    norm === 'nao informada' ||
    raw === '—' ||
    raw === '-'
  ) {
    return '';
  }

  const insurerNorm = normalizeBindingText(order.insurer_name || '');
  if (insurerNorm && norm === insurerNorm) {
    return '';
  }

  const catalogNames = new Set<string>();
  for (const item of insurers.length > 0 ? insurers : DEFAULT_INSURERS_SEED) {
    const n = normalizeBindingText(item.name);
    if (n) catalogNames.add(n);
  }
  for (const b of bindings) {
    const names = [
      b.insurerName,
      ...(b.legalNames || []),
      ...(b.tradeNames || []),
      ...(b.aliases || []),
    ];
    for (const candidate of names) {
      const n = normalizeBindingText(candidate);
      if (n) catalogNames.add(n);
    }
  }

  if (catalogNames.has(norm)) {
    return '';
  }

  if (INSURER_CORPORATE_HINT_REGEX.test(norm) && resolveCanonicalInsurerId(raw)) {
    return '';
  }

  return raw;
}

/**
 * Garante dimensões explícitas em pixels em data URLs SVG (incluindo remoção de width="100%" / height="100%")
 * para evitar colapso de logos em containers flex e iframe de impressão/PDF.
 */
export function ensureSvgLogoDimensions(dataUrl: string): string {
  if (!dataUrl || !dataUrl.startsWith('data:image/svg+xml')) return dataUrl;
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return dataUrl;
    const prefix = dataUrl.slice(0, commaIdx + 1);
    const payload = dataUrl.slice(commaIdx + 1);
    const isBase64 = prefix.includes(';base64');
    const rawSvg = isBase64 ? atob(payload) : decodeURIComponent(payload);
    if (!/<svg\b/i.test(rawSvg)) return dataUrl;
    const openMatch = rawSvg.match(/<svg\b[^>]*>/i);
    if (!openMatch) return dataUrl;
    const tag = openMatch[0];

    const hasPixelWidth = /\bwidth\s*=\s*["']\s*[\d.]+(?:px)?\s*["']/i.test(tag);
    const hasPixelHeight = /\bheight\s*=\s*["']\s*[\d.]+(?:px)?\s*["']/i.test(tag);
    if (hasPixelWidth && hasPixelHeight) return dataUrl;

    let width = 220;
    let height = 80;
    const vbMatch = tag.match(
      /viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i
    );
    if (vbMatch) {
      const vw = Number(vbMatch[1]);
      const vh = Number(vbMatch[2]);
      if (vw > 0 && vh > 0) {
        height = 80;
        width = Math.max(40, Math.round((vw / vh) * height));
      }
    }

    let nextTag = tag;
    if (/\bwidth\s*=/i.test(nextTag)) {
      if (!hasPixelWidth) {
        nextTag = nextTag.replace(/\bwidth\s*=\s*["'][^"']*["']/i, `width="${width}"`);
      }
    } else {
      nextTag = nextTag.replace(/^<svg\b/i, `<svg width="${width}"`);
    }

    if (/\bheight\s*=/i.test(nextTag)) {
      if (!hasPixelHeight) {
        nextTag = nextTag.replace(/\bheight\s*=\s*["'][^"']*["']/i, `height="${height}"`);
      }
    } else {
      nextTag = nextTag.replace(/^<svg\b/i, `<svg height="${height}"`);
    }

    const patched = rawSvg.replace(tag, nextTag);
    return isBase64
      ? `${prefix}${btoa(patched)}`
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(patched)}`;
  } catch {
    return dataUrl;
  }
}

function escapeHtmlAttrAndText(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getConsultantInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function buildReleaseTermConsultantSignatureHtml(params: {
  consultantName: string;
  consultantPhotoUrl?: string | null;
}): string {
  const safeName = escapeHtmlAttrAndText(params.consultantName || 'Rodaleve');
  const photo = String(params.consultantPhotoUrl || '').trim();
  const avatarHtml = photo
    ? `<img src="${escapeHtmlAttrAndText(photo)}" alt="${safeName}" class="sig-avatar" />`
    : `<span class="sig-initials">${escapeHtmlAttrAndText(getConsultantInitials(params.consultantName || 'RL'))}</span>`;

  return `<div class="sig-box">
            <div class="sig-consultant-row">
              ${avatarHtml}
              <span>Assinatura do consultor</span>
            </div>
            <div class="sig-sub">${safeName}</div>
          </div>`;
}

export const RELEASE_TERM_QUITTANCE_CLAUSE =
  'Tendo recebido o veículo acima identificado devidamente reparado dos danos do sinistro com o mesmo ocorrido, dou (amos) plena, rasa, geral e irrevogável quitação, para mais nada reclamar, em juízo ou fora dele, ficando ainda a Seguradora sob-rogada em todos os direitos e ações relativos ao referido sinistro.';

export interface ReleaseTermDeclarationInput {
  customerName: string;
  partyType: string;
  vehicle: Pick<ReleaseTermVehicleInfo, 'declarationParentheticalText'>;
  osNumber: string;
  claimNumber: string;
  insurerType: string;
  insurerName: string;
}

/**
 * Monta os dois parágrafos legais do Termo de Liberação sem redundância entre
 * identificação/conferência/acordo/repasse e a cláusula de quitação e sub-rogação.
 */
export function buildReleaseTermDeclaration(input: ReleaseTermDeclarationInput): {
  p1: string;
  p2: string;
} {
  const customer = input.customerName.trim() || '________________________________';
  const osNum = input.osNumber.trim() || 'S/N';
  const claimNum = input.claimNumber.trim() || '____________';
  const insurerTypeLower = (input.insurerType || 'seguradora').toLowerCase();
  const insurerName = input.insurerName.trim() || 'Não informada';

  const p1 = `Eu, ${customer}, na condição de ${input.partyType}, declaro para os devidos fins que conferi a motocicleta (${input.vehicle.declarationParentheticalText}) e os serviços executados pela oficina Rodaleve na Ordem de Serviço nº ${osNum}, estando de pleno acordo com a liberação do veículo e com a regularização do sinistro nº ${claimNum} junto à ${insurerTypeLower} ${insurerName}, autorizando expressamente o repasse dos valores correspondentes.`;

  return {
    p1,
    p2: RELEASE_TERM_QUITTANCE_CLAUSE,
  };
}
