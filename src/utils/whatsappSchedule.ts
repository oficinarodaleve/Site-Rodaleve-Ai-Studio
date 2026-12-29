import { CalculatorContextForWhatsApp, MotoModel, UnitLocation } from '../types';
import { getUnitWhatsAppNumber, sanitizeWhatsAppDigits } from '../components/WhatsAppIcon';
import {
  ComputedRevisionSummary,
  comparePartNamesPT,
  computeRevisionTotalWithSelectedOptionals,
  formatBRL,
  formatExactOilQuantity,
  formatKitAlternativeText,
  formatLitersPT,
  formatPartQuantity,
  formatTmoHours,
  defaultFreeFirstTwoLaborForModel,
  getLaborPolicyTexts,
  isFreeLaborRevision,
  isInspectionOnlyRevision,
  isPartPricePending,
  NO_PARTS_INSPECTION_NOTICE,
} from './pricing';
import { formatKmPT } from './revisionCalculator';

export interface BuildWhatsAppMessageParams {
  model: MotoModel;
  revisionNumber: number;
  revisionLabel: string;
  revisionSubtitle?: string;
  summary: ComputedRevisionSummary;
  includeOptionals: boolean;
  selectedOptionalCodes?: string[];
  unit?: UnitLocation;
  includeDownloadedImageNote?: boolean;
  calculatorContext?: CalculatorContextForWhatsApp;
  siteUrl?: string;
}

function formatUnitAddress(unit?: UnitLocation): string {
  if (!unit) return '';
  const streetPart = unit.street
    ? `${unit.street}${unit.number ? `, ${unit.number}` : ''}`
    : '';
  const cityState =
    unit.city && unit.state ? `${unit.city} - ${unit.state}` : unit.city || '';
  return [streetPart, unit.neighborhood || '', cityState].filter(Boolean).join(', ');
}

export function buildWhatsAppScheduleMessage({
  model,
  revisionNumber,
  revisionLabel,
  revisionSubtitle,
  summary,
  includeOptionals,
  selectedOptionalCodes,
  unit,
  includeDownloadedImageNote = false,
  calculatorContext,
  siteUrl,
}: BuildWhatsAppMessageParams): string {
  const unitCity = unit?.city || unit?.name || 'Vitória da Conquista';
  const unitAddress = formatUnitAddress(unit);
  const revDisplay = revisionSubtitle
    ? `${revisionLabel} (${revisionSubtitle})`
    : revisionLabel;
  const displayModelName = calculatorContext?.modelLabel || model.name;

  const hasExplicitSelection = selectedOptionalCodes !== undefined;
  const selectedOptionalSet = new Set(selectedOptionalCodes || []);
  const isPartIncluded = (part: ComputedRevisionSummary['items'][number]['part']) => {
    if (!part.is_optional) return true;
    return hasExplicitSelection ? selectedOptionalSet.has(part.code) : includeOptionals;
  };

  const isInspectionOnly = isInspectionOnlyRevision(summary);
  const activeItems = isInspectionOnly
    ? []
    : [...summary.items]
        .filter(({ part }) => isPartIncluded(part))
        .sort((a, b) => {
          const byName = comparePartNamesPT(a.part.description, b.part.description);
          if (byName !== 0) return byName;
          return comparePartNamesPT(a.part.code, b.part.code);
        });

  const hasOptionals = !isInspectionOnly && summary.items.some(({ part }) => part.is_optional);
  const anyOptionalIncluded =
    !isInspectionOnly &&
    summary.items.some(({ part }) => part.is_optional && isPartIncluded(part));
  const estimatedTotal = isInspectionOnly
    ? summary.laborCost
    : hasExplicitSelection
      ? computeRevisionTotalWithSelectedOptionals(summary, selectedOptionalSet)
      : includeOptionals
        ? summary.totalWithOptionals
        : summary.totalWithoutOptionals;
  const freeFirstTwo =
    model.free_first_two_labor ?? defaultFreeFirstTwoLaborForModel(model.name);
  const isFreeLabor = isFreeLaborRevision(revisionNumber, model.name, freeFirstTwo);
  const laborTexts = getLaborPolicyTexts('pt', freeFirstTwo);

  const lines: string[] = [
    `Olá, Rodaleve! Gostaria de agendar a *${revDisplay}* da minha *${displayModelName.toUpperCase()}* na unidade de *${unitCity}*.`,
  ];

  if (unitAddress) {
    lines.push(`📍 *Endereço:* ${unitAddress}`);
  }

  if (calculatorContext) {
    lines.push('');
    lines.push('*Dados da Calculadora de Revisões:*');
    lines.push(`• *Modelo:* ${calculatorContext.modelLabel}`);
    lines.push(`• *Quilometragem atual:* ${formatKmPT(calculatorContext.currentKm)} km`);
    lines.push(`• *Data de venda (manual/NF):* ${calculatorContext.saleDateBR}`);
    lines.push(
      `• *Revisão identificada:* ${revisionLabel} (${calculatorContext.revisionSubtitle})`
    );
    lines.push(`• *Critério principal:* ${calculatorContext.criterionLabel}`);
    lines.push(`• *Limite por tempo:* ${calculatorContext.targetDateBR}`);
    lines.push(`• *Status prazo/garantia:* ${calculatorContext.warrantyStatusTitle}`);
  }

  lines.push('');

  if (activeItems.length > 0) {
    lines.push('*Resumo estimado das peças:*');
    for (const { revisionPart, part, lineTotal, pendingPrice, oilMeta } of activeItems) {
      let qtySuffix = '';
      if (oilMeta?.isEngineOil) {
        if (oilMeta.saleMode === 'closed_bottle_1l') {
          const bottleWord = oilMeta.bottles === 1 ? 'frasco' : 'frascos';
          qtySuffix =
            oilMeta.surplusMl > 0
              ? ` (${oilMeta.bottles} ${bottleWord} de 1L — ${formatLitersPT(oilMeta.oilLiters)}L no motor + ${oilMeta.surplusMl}ml de sobra entregue ao cliente)`
              : ` (${oilMeta.bottles} ${bottleWord} de 1L — ${formatLitersPT(oilMeta.oilLiters)}L)`;
        } else {
          qtySuffix = ` (${formatExactOilQuantity(oilMeta.oilLiters)})`;
        }
      } else if (part.unit === 'ML' || revisionPart.quantity > 1) {
        qtySuffix = ` (${formatPartQuantity(part, revisionPart.quantity)})`;
      }

      const rawDescription = (part.description || '').trim();
      const alreadyTaggedOptional = /\[opcional\]|\[optional\]/i.test(rawDescription);
      const optTag = part.is_optional && !alreadyTaggedOptional ? ' [Opcional]' : '';
      const isPending = Boolean(pendingPrice || isPartPricePending(part));

      lines.push(
        `• ${rawDescription}${optTag}${qtySuffix}: ${isPending ? 'Preço pendente' : formatBRL(lineTotal)}`
      );
    }
    lines.push('');
  } else if (calculatorContext && !calculatorContext.hasCatalogEstimate) {
    lines.push(
      '_Solicito orçamento personalizado de peças e mão de obra para esta revisão._'
    );
    lines.push('');
  } else if (isInspectionOnly) {
    lines.push(NO_PARTS_INSPECTION_NOTICE);
    lines.push('');
  }

  if (summary.kitItems && summary.kitItems.length > 0) {
    for (const kit of summary.kitItems) {
      lines.push(`• ${formatKitAlternativeText(kit.part.code)}`);
    }
    lines.push('');
  }

  if (!isFreeLabor && summary.laborCost > 0) {
    lines.push(`• ${laborTexts.laborItemLabel}: ${formatBRL(summary.laborCost)}`);
    lines.push('');
  }

  if (hasOptionals) {
    lines.push(
      anyOptionalIncluded
        ? '_Inclui itens opcionais selecionados no simulador._'
        : '_Orçamento somente com peças obrigatórias (sem itens opcionais)._'
    );
  }

  if (summary.tmoHours !== null && summary.tmoHours > 0) {
    lines.push(`• *TMO previsto (tempo de serviço):* ${formatTmoHours(summary.tmoHours)}`);
  }

  if (estimatedTotal > 0) {
    lines.push(
      `*Valor total estimado:* ${formatBRL(estimatedTotal)}${summary.hasPendingPrices ? ' + itens com preço pendente' : ''}`
    );
  } else if (summary.hasPendingPrices) {
    lines.push(`*Valor total estimado:* Sob consulta (itens com preço pendente)`);
  } else {
    lines.push(`*Valor total estimado:* Sob consulta`);
  }
  lines.push(
    isFreeLabor
      ? `_${laborTexts.freeBadge}._`
      : `_${laborTexts.paidBadge}. Solicito confirmação de horário para agendamento prévio._`
  );

  const cleanSiteUrl = (siteUrl || '').trim().replace(/\/+$/, '');
  if (cleanSiteUrl) {
    const shareTarget =
      model.id > 0 ? `${cleanSiteUrl}/#model-card-${model.id}` : `${cleanSiteUrl}/`;
    lines.push(`🔗 *Tabela oficial:* ${shareTarget}`);
  }

  if (includeDownloadedImageNote) {
    lines.push(
      '_Imagem do resumo salva como "revisao-rodaleve.png" caso deseje anexar na conversa._'
    );
  }

  return lines.join('\n');
}

export function buildRodaleveApiWhatsAppUrl(message: string, rawPhone?: string): string {
  const digits = sanitizeWhatsAppDigits(rawPhone || '557728880003');
  return `https://api.whatsapp.com/send/?phone=${digits}&text=${encodeURIComponent(message)}&type=phone_number&app_absent=0`;
}

export function openExternalLink(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function preloadHtml2Canvas(): void {
  void import('html2canvas').catch(() => {});
}

function normalizeColorForHtml2Canvas(
  ctx: CanvasRenderingContext2D | null,
  value: string,
  fallback: string
): string {
  if (!value) return value;
  const lower = value.toLowerCase();
  if (!lower.includes('oklab') && !lower.includes('oklch') && !lower.includes('color-mix') && !lower.includes('lab(') && !lower.includes('lch(')) {
    return value;
  }
  if (ctx) {
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      const alpha = Number((data[3] / 255).toFixed(3));
      return `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${alpha})`;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

async function waitForImagesInElement(element: HTMLElement): Promise<void> {
  const imgs = Array.from(element.querySelectorAll('img'));
  if (imgs.length === 0) return;
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.loading === 'lazy') {
            img.loading = 'eager';
          }
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          const timer = window.setTimeout(resolve, 1200);
          const done = () => {
            window.clearTimeout(timer);
            resolve();
          };
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        })
    )
  );
}

function triggerFileDownload(href: string, filename: string, revokeAfterMs?: number): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  if (revokeAfterMs && href.startsWith('blob:')) {
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(href);
      } catch {
        // Ignora erro de revoke
      }
    }, revokeAfterMs);
  }
}

export async function downloadElementAsPng(
  element: HTMLElement,
  darkMode: boolean,
  filename = 'revisao-rodaleve.png'
): Promise<boolean> {
  try {
    await waitForImagesInElement(element);
    const { default: html2canvas } = await import('html2canvas');

    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = 1;
    tmpCanvas.height = 1;
    const colorCtx = tmpCanvas.getContext('2d');

    const origImgs = Array.from(element.querySelectorAll('img'));

    const renderPromise = html2canvas(element, {
      useCORS: true,
      scale: element.clientWidth > 900 ? 1.5 : 2,
      backgroundColor: darkMode ? '#171A21' : '#FFFFFF',
      logging: false,
      ignoreElements: (el) => el.getAttribute('data-html2canvas-ignore') === 'true',
      onclone: (clonedDoc, clonedEl) => { clonedEl.querySelectorAll('canvas').forEach((cv) => cv.remove()); clonedEl.querySelectorAll('img').forEach((im) => { const src = im.getAttribute('src') || ''; if (src.includes('/images/motos/')) { im.style.mixBlendMode = 'normal'; im.style.opacity = '1'; im.style.filter = 'none'; im.style.transform = 'none'; im.style.objectFit = 'contain'; im.style.display = 'block'; im.style.visibility = 'visible'; } });
        clonedEl.style.position = 'static';
        clonedEl.style.left = 'auto';
        clonedEl.style.top = 'auto';
        clonedEl.style.transform = 'none';
        clonedEl.style.transition = 'none';
        clonedEl.style.boxShadow = '0 4px 16px rgba(17, 24, 39, 0.08)';
        clonedEl.style.opacity = '1';
        clonedEl.style.filter = 'none';
        clonedEl.style.maxHeight = 'none';
        clonedEl.style.height = 'auto';
        clonedEl.style.overflow = 'visible';

        /* Card público: PNG só da moto/revisão selecionadas, com foto e texto sem distorção */ if (clonedEl.querySelector('button[aria-label="Moto anterior"]')) { clonedEl.querySelectorAll('button[aria-label="Moto anterior"], button[aria-label="Próxima moto"]').forEach((b) => b.parentElement?.remove()); clonedEl.querySelectorAll('select').forEach((sel) => { const opt = sel.options[sel.selectedIndex]; const div = clonedDoc.createElement('div'); div.className = sel.className; div.textContent = opt ? opt.text : sel.value; div.style.display = 'flex'; div.style.alignItems = 'center'; div.style.whiteSpace = 'normal'; div.style.lineHeight = '1.25'; div.style.paddingRight = '1rem'; sel.parentElement?.querySelectorAll('svg').forEach((s) => s.remove()); sel.replaceWith(div); }); clonedEl.querySelectorAll('label').forEach((l) => { const t = (l.textContent || '').trim(); if (t.includes('ESCOLHA A MOTO')) l.textContent = 'MOTO'; if (t.includes('ESCOLHA A REVISÃO')) l.textContent = 'REVISÃO'; }); clonedEl.querySelectorAll('picture source').forEach((s) => s.remove()); clonedEl.querySelectorAll('img').forEach((img, i) => { const orig = origImgs[i]; img.removeAttribute('srcset'); img.removeAttribute('sizes'); img.removeAttribute('loading'); if (orig && (orig.currentSrc || orig.src)) img.src = orig.currentSrc || orig.src; img.crossOrigin = 'anonymous'; img.style.opacity = '1'; img.style.visibility = 'visible'; img.style.transform = 'none'; }); const origCanvases = Array.from(element.querySelectorAll('canvas')); clonedEl.querySelectorAll('canvas').forEach((cv, i) => { try { const orig = origCanvases[i]; if (orig) { const im = clonedDoc.createElement('img'); im.src = orig.toDataURL('image/png'); im.className = cv.className; im.style.cssText = cv.style.cssText; cv.replaceWith(im); } } catch { /* mantém canvas */ } }); clonedEl.querySelectorAll('[data-html2canvas-ignore="true"]').forEach((n) => { if (n.querySelector('img, canvas')) n.removeAttribute('data-html2canvas-ignore'); }); } // Remove action buttons and close button from captured quote
        clonedEl.querySelectorAll('[data-html2canvas-ignore="true"]').forEach((node) => {
          node.remove();
        });

        // Expand scrollable items list so all items are visible in the image
        clonedEl
          .querySelectorAll<HTMLElement>('[data-capture-scroll-list="true"]')
          .forEach((listEl) => {
            listEl.style.height = 'auto';
            listEl.style.maxHeight = 'none';
            listEl.style.overflow = 'visible';
            listEl.style.flex = 'none';
          });

        // Standard RGB linear gradient if footer uses Tailwind v4 `in oklab`
        clonedEl
          .querySelectorAll<HTMLElement>('[data-capture-footer-gradient="true"]')
          .forEach((footerEl) => {
            footerEl.style.backgroundImage = 'linear-gradient(to right, #C8102E, #A50D25)';
            footerEl.style.backgroundColor = '#C8102E';
          });

        const clonedImgs = Array.from(clonedEl.querySelectorAll('img'));
        clonedImgs.forEach((clonedImg, idx) => {
          const origImg = origImgs[idx];
          const resolvedSrc = origImg?.currentSrc || origImg?.src;
          if (resolvedSrc) {
            clonedImg.src = resolvedSrc;
          }
          clonedImg.loading = 'eager';
        });

        const defaultView = clonedDoc.defaultView || window;
        clonedDoc.querySelectorAll('style').forEach((s) => { s.textContent = (s.textContent || '').replace(/(?:lab|lch|oklch|oklab)\([^)]*\)/gi, (m) => normalizeColorForHtml2Canvas(colorCtx, m, '#111827')); }); const pseudoStyle = clonedDoc.createElement('style'); pseudoStyle.textContent = '*::before,*::after{color:inherit!important;background-color:transparent!important;border-color:transparent!important;box-shadow:none!important;outline-color:transparent!important}'; clonedDoc.head.appendChild(pseudoStyle); const allNodes = [clonedEl, ...Array.from(clonedEl.querySelectorAll<HTMLElement>('*'))]; for (const el of allNodes) {
          if (el.style.cssText && /lab\(|lch\(|oklch|oklab/i.test(el.style.cssText)) el.style.cssText = el.style.cssText.replace(/(?:lab|lch|oklch|oklab)\([^)]*\)/gi, (m) => normalizeColorForHtml2Canvas(colorCtx, m, '#111827')); const cs = defaultView.getComputedStyle(el);
          const colorProps: Array<
            [
              | 'color'
              | 'backgroundColor'
              | 'borderTopColor'
              | 'borderRightColor'
              | 'borderBottomColor'
              | 'borderLeftColor',
              string,
            ]
          > = [
            ['color', darkMode ? '#F3F4F6' : '#111827'],
            ['backgroundColor', 'transparent'],
            ['borderTopColor', darkMode ? '#2A2F3A' : '#E5E7EB'],
            ['borderRightColor', darkMode ? '#2A2F3A' : '#E5E7EB'],
            ['borderBottomColor', darkMode ? '#2A2F3A' : '#E5E7EB'],
            ['borderLeftColor', darkMode ? '#2A2F3A' : '#E5E7EB'],
          ];
          for (const [prop, fallback] of colorProps) {
            const val = cs[prop];
            if (val && /oklab|oklch|color-mix|lab\(|lch\(/i.test(val)) {
              el.style[prop] = normalizeColorForHtml2Canvas(colorCtx, val, fallback);
            }
          }
          for (const prop of Array.from(cs)) { const v = cs.getPropertyValue(prop); if (v && /lab\(|lch\(|oklch|oklab|color-mix/i.test(v)) { try { el.style.setProperty(prop, v.replace(/(?:lab|lch|oklch|oklab)\([^)]*\)/gi, (m) => normalizeColorForHtml2Canvas(colorCtx, m, '#111827'))); } catch { /* ignora */ } } } if (cs.backgroundImage && /oklab|oklch|color-mix|lab\(|lch\(/i.test(cs.backgroundImage)) {
            if (!el.hasAttribute('data-capture-footer-gradient')) {
              el.style.backgroundImage = 'none';
            }
          }
          if (cs.boxShadow && /oklab|oklch|color-mix|lab\(|lch\(/i.test(cs.boxShadow)) {
            el.style.boxShadow = 'none';
          }
        }
      },
    });

    const canvas = await Promise.race([
      renderPromise,
      new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error('Tempo limite na captura da imagem.')), 25000);
      }),
    ]);

    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/png');
      } catch {
        resolve(null);
      }
    });

    if (blob) {
      const objectUrl = URL.createObjectURL(blob);
      const file = new File([blob], filename, { type: 'image/png' }); const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean; share?: (d: ShareData) => Promise<void> }; if (/Android|iPhone|iPad/i.test(navigator.userAgent) && nav.canShare?.({ files: [file] })) { try { await nav.share?.({ files: [file], title: filename }); return true; } catch { /* cai para download */ } } triggerFileDownload(objectUrl, filename, 2500);
      return true;
    }

    const dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.startsWith('data:image/png')) {
      triggerFileDownload(dataUrl, filename);
      return true;
    }
  } catch (error) { alert('Erro ao gerar imagem: ' + ((error as Error)?.message || String(error)));
  }

  return false;
}

export async function downloadAndOpenWhatsApp(
  params: BuildWhatsAppMessageParams & {
    captureElement: HTMLElement | null;
    darkMode: boolean;
  }
): Promise<void> {
  const { captureElement, darkMode, ...msgParams } = params;

  const downloaded = captureElement
    ? await downloadElementAsPng(captureElement, darkMode, 'revisao-rodaleve.png')
    : false;

  const message = buildWhatsAppScheduleMessage({
    ...msgParams,
    includeDownloadedImageNote: downloaded,
  });

  const targetUrl = buildRodaleveApiWhatsAppUrl(
    message,
    getUnitWhatsAppNumber(msgParams.unit)
  );

  openExternalLink(targetUrl);
}
