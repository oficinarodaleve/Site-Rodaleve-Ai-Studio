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
  void import('html-to-image').catch(() => {});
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
  filename = 'revisao-rodaleve.png', layout: 'desktop' | 'portrait' = 'desktop'
): Promise<boolean> {
  // html-to-image renderiza no proprio navegador (SVG/foreignObject), que
  // entende oklab/oklch/color-mix do Tailwind v4. O html2canvas quebrava com
  // Attempting to parse an unsupported color function oklab.
  try {
    await waitForImagesInElement(element);
    const { toCanvas } = await import('html-to-image');
    const clone = element.cloneNode(true) as HTMLElement;
    const origControls = Array.from(element.querySelectorAll('select, input, textarea'));
    const cloneControls = Array.from(clone.querySelectorAll('select, input, textarea'));
    origControls.forEach((orig, idx) => {
      const target = cloneControls[idx] as HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement | undefined;
      if (!target) return;
      if (orig instanceof HTMLSelectElement && target instanceof HTMLSelectElement) target.selectedIndex = orig.selectedIndex;
      else if (orig instanceof HTMLInputElement && target instanceof HTMLInputElement) { target.value = orig.value; target.checked = orig.checked; }
      else target.value = (orig as HTMLTextAreaElement).value;
    });
    const origImgs = Array.from(element.querySelectorAll('img'));
    Array.from(clone.querySelectorAll('img')).forEach((img, idx) => {
      const ss = origImgs[idx]?.getAttribute('srcset'); const largest = ss ? ss.split(',').map((p) => p.trim().split(/\s+/)).filter((p) => p[0]).sort((a, b) => (parseFloat(b[1]) || 0) - (parseFloat(a[1]) || 0))[0]?.[0] : undefined; const resolved = largest || origImgs[idx]?.currentSrc || origImgs[idx]?.src;
      if (resolved) { img.src = resolved; img.removeAttribute('srcset'); }
      img.loading = 'eager';
    });
    clone.querySelectorAll('[data-html2canvas-ignore=true], canvas').forEach((node) => node.remove());
    clone.querySelectorAll<HTMLElement>('h1, h2, h3').forEach((heading) => { heading.style.overflow = 'visible'; heading.style.textOverflow = 'clip'; heading.style.whiteSpace = 'nowrap'; heading.style.maxWidth = 'none'; heading.style.width = 'auto'; }); clone.querySelectorAll<HTMLElement>('[data-capture-scroll-list=true]').forEach((listEl) => {
      listEl.style.height = 'auto'; listEl.style.maxHeight = 'none';
      listEl.style.overflow = 'visible'; listEl.style.flex = 'none';
    });
    /* PNG: drop Anterior/Proxima, expand list+ancestors, embed local photo as data URL. */ clone.querySelectorAll('button, a, [role="button"]').forEach((node) => { const label = ((node.getAttribute('aria-label') || '') + ' ' + (node.textContent || '')).toLowerCase(); if (label.includes('anterior') || label.includes('próxima') || label.includes('proxima')) node.remove(); }); clone.querySelectorAll<HTMLElement>('h1, h2, h3').forEach((heading) => { heading.style.overflow = 'visible'; heading.style.textOverflow = 'clip'; heading.style.whiteSpace = 'nowrap'; heading.style.maxWidth = 'none'; heading.style.width = 'auto'; }); clone.querySelectorAll<HTMLElement>('[data-capture-scroll-list=true]').forEach((listEl) => { let node: HTMLElement | null = listEl; while (node) { node.style.height = 'auto'; node.style.maxHeight = 'none'; node.style.minHeight = '0'; node.style.overflow = 'visible'; node.style.flex = 'none'; if (node === clone) break; node = node.parentElement; } listEl.style.display = 'block'; Array.from(listEl.children).forEach((child) => { (child as HTMLElement).style.position = 'static'; (child as HTMLElement).style.maxHeight = 'none'; }); listEl.querySelectorAll<HTMLElement>('*').forEach((child) => { child.style.minHeight = '0'; child.style.lineHeight = '1.35'; child.style.height = 'auto'; child.style.whiteSpace = child.tagName === 'P' ? 'nowrap' : 'normal'; child.style.width = 'auto'; child.style.overflow = 'visible'; child.style.maxHeight = 'none'; child.style.setProperty('-webkit-line-clamp', 'unset'); }); const listParent = listEl.parentElement; if (listParent) { listParent.style.display = 'block'; listParent.style.height = 'auto'; listParent.style.maxHeight = 'none'; listParent.style.overflow = 'visible'; Array.from(listParent.children).forEach((sibling) => { const siblingEl = sibling as HTMLElement; siblingEl.style.position = 'static'; siblingEl.style.maxHeight = 'none'; siblingEl.style.height = siblingEl === listEl ? 'auto' : siblingEl.style.height; }); } }); clone.querySelectorAll<HTMLElement>('*').forEach((node) => { node.style.animation = 'none'; node.style.transition = 'none'; }); await Promise.all(Array.from(clone.querySelectorAll('img')).map(async (img) => { const src = img.getAttribute('src') || ''; if (!src || src.startsWith('data:')) return; try { const url = new URL(src, window.location.href); if (url.origin !== window.location.origin) return; const response = await fetch(url.href, { credentials: 'same-origin' }); if (!response.ok) return; const blob = await response.blob(); if (!blob.type.startsWith('image/')) return; const bitmap = await createImageBitmap(blob).catch(() => null); if (bitmap) { const origImg = origImgs.find((candidate) => (candidate.currentSrc || candidate.src) === src) || origImgs[0]; const boxW = Math.max(320, Math.round(origImg?.clientWidth || 520)); const boxH = Math.max(240, Math.round(origImg?.clientHeight || 360)); const photoCanvas = document.createElement('canvas'); photoCanvas.width = boxW * 2; photoCanvas.height = boxH * 2; photoCanvas.className = img.className; photoCanvas.style.cssText = img.style.cssText; photoCanvas.style.width = '100%'; photoCanvas.style.height = '100%'; photoCanvas.style.display = 'block'; const photoCtx = photoCanvas.getContext('2d'); if (photoCtx) { photoCtx.fillStyle = '#ffffff'; photoCtx.fillRect(0, 0, photoCanvas.width, photoCanvas.height); const scale = Math.min(photoCanvas.width / bitmap.width, photoCanvas.height / bitmap.height); const drawW = bitmap.width * scale; const drawH = bitmap.height * scale; photoCtx.drawImage(bitmap, (photoCanvas.width - drawW) / 2, (photoCanvas.height - drawH) / 2, drawW, drawH); img.replaceWith(photoCanvas); } bitmap.close(); } } catch { /* keep resolved src */ } })); clone.style.position = 'static'; clone.style.left = 'auto'; clone.style.top = 'auto';
    clone.style.transform = 'none'; clone.style.transition = 'none'; clone.style.opacity = '1';
    clone.style.filter = 'none'; clone.style.margin = '0';
    /* PNG sempre como no computador: card horizontal desktop em alta resolucao, mesmo no celular. Forca largura desktop no clone e reaplica, so dentro do clone, as regras responsivas de telas largas (sm/md/lg/xl), que no celular nao valeriam pela viewport. */ const EXPORT_WIDTH = layout === 'portrait' ? 794 : 1280; clone.id = 'png-export-clone'; clone.style.width = EXPORT_WIDTH + 'px'; clone.style.minWidth = EXPORT_WIDTH + 'px'; clone.style.maxWidth = 'none'; const desktopCss: string[] = []; const collectDesktopCss = (rules: CSSRuleList, active: boolean): void => { for (const rule of Array.from(rules)) { if (rule instanceof CSSMediaRule) { const cond = rule.conditionText; const m = cond.match(/(?:min-width:|width\s*>=)\s*([\d.]+)(px|rem|em)/); const minPx = m ? parseFloat(m[1]) * (m[2] === 'px' ? 1 : 16) : null; collectDesktopCss(rule.cssRules, active && minPx !== null && minPx <= EXPORT_WIDTH && !/max-width|width\s*</.test(cond)); } else if (rule instanceof CSSStyleRule) { if (active && rule.selectorText && rule.style.cssText) { const scoped = rule.selectorText.split(',').map((s) => { const sel = s.trim(); return !/[\s>+~]/.test(sel) ? '#png-export-clone' + sel + ', #png-export-clone ' + sel : '#png-export-clone ' + sel; }).join(', '); desktopCss.push(scoped + ' { ' + rule.style.cssText + ' }'); } } else if ((rule as CSSGroupingRule).cssRules && !(rule instanceof CSSKeyframesRule)) { collectDesktopCss((rule as CSSGroupingRule).cssRules, active); } } }; for (const sheet of layout === 'portrait' ? [] : Array.from(document.styleSheets)) { try { collectDesktopCss(sheet.cssRules, false); } catch { /* folha externa */ } } if (desktopCss.length) { const styleEl = document.createElement('style'); styleEl.textContent = desktopCss.join(String.fromCharCode(10)); clone.appendChild(styleEl); } /* Layout desktop forcado inline no clone: foto esquerda (38%) + detalhes direita (62%), igual computador, mesmo baixando do celular. */ if (layout === 'desktop' && element.id.startsWith('model-card-')) { const inner = clone.querySelector(':scope > div') as HTMLElement | null; if (inner && inner.children.length >= 2) { inner.style.display = 'flex'; inner.style.flexDirection = 'row'; inner.style.alignItems = 'stretch'; inner.style.height = 'auto'; const photo = inner.children[0] as HTMLElement; photo.style.width = '38%'; photo.style.flex = '0 0 38%'; photo.style.borderBottom = 'none'; photo.style.justifyContent = 'center'; const details = inner.children[1] as HTMLElement; details.style.width = '62%'; details.style.flex = '1 1 auto'; details.style.minWidth = '0'; } clone.querySelectorAll('[class*="sm:grid-cols-2"]').forEach((el) => { const h = el as HTMLElement; h.style.display = 'grid'; h.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))'; }); clone.querySelectorAll('[class*="sm:flex-row"]').forEach((el) => { const h = el as HTMLElement; h.style.display = 'flex'; h.style.flexDirection = 'row'; h.style.alignItems = 'stretch'; }); } /* Imagens na maior resolucao disponivel, nao a versao do celular. */ clone.querySelectorAll('img').forEach((img) => { const srcset = img.getAttribute('srcset'); if (srcset) { const candidates = srcset.split(',').map((p) => p.trim().split(/\s+/)).filter((p) => p[0]); candidates.sort((a, b) => (parseFloat(b[1]) || 0) - (parseFloat(a[1]) || 0)); if (candidates[0]) img.src = candidates[0][0]; img.removeAttribute('srcset'); img.removeAttribute('sizes'); } img.loading = 'eager'; }); clone.style.maxWidth = 'none';
    clone.style.height = 'auto'; clone.style.maxHeight = 'none'; clone.style.overflow = 'visible';
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'position:fixed;left:-100000px;top:0;pointer-events:none;z-index:-1;';
    wrapper.appendChild(clone); document.body.appendChild(wrapper);
    try {
      await waitForImagesInElement(clone); await Promise.all(Array.from(clone.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined))); await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      clone.style.height = Math.ceil(clone.scrollHeight) + 'px'; const width = Math.ceil(clone.scrollWidth || clone.clientWidth || element.clientWidth);
      const height = Math.ceil(clone.scrollHeight || clone.clientHeight);
      const canvas = await Promise.race([
        toCanvas(clone, { cacheBust: false, pixelRatio: 2,
          backgroundColor: darkMode ? '#171A21' : '#FFFFFF', width, height,
          style: { margin: '0', transform: 'none' },
          filter: (node) => !(node instanceof HTMLElement && node.getAttribute('data-html2canvas-ignore') === 'true'), }),
        new Promise<never>((_, reject) => { window.setTimeout(() => reject(new Error('Tempo limite na captura da imagem.')), 25000); }),
      ]);
      try { const finalCtx = canvas.getContext('2d'); const cloneRect = clone.getBoundingClientRect(); const photoEls = Array.from(clone.querySelectorAll('img, canvas')); if (finalCtx && cloneRect.width > 0) { const scaleX = canvas.width / cloneRect.width; const scaleY = canvas.height / cloneRect.height; origImgs.forEach((origImg, idx) => { const photoEl = photoEls[idx]; if (!photoEl || !origImg.complete || origImg.naturalWidth === 0) return; const photoRect = photoEl.getBoundingClientRect(); if (photoRect.width === 0 || photoRect.height === 0) return; const boxX = (photoRect.left - cloneRect.left) * scaleX; const boxY = (photoRect.top - cloneRect.top) * scaleY; const boxW = photoRect.width * scaleX; const boxH = photoRect.height * scaleY; finalCtx.fillStyle = '#ffffff'; finalCtx.fillRect(boxX, boxY, boxW, boxH); const fit = Math.min(boxW / origImg.naturalWidth, boxH / origImg.naturalHeight); const drawW = origImg.naturalWidth * fit; const drawH = origImg.naturalHeight * fit; finalCtx.drawImage(origImg, boxX + (boxW - drawW) / 2, boxY + (boxH - drawH) / 2, drawW, drawH); }); } } catch { /* keep html-to-image result */ } const blob = await new Promise<Blob | null>((resolve) => { try { canvas.toBlob((b) => resolve(b), 'image/png'); } catch { resolve(null); } });
      if (blob) {
        const objectUrl = URL.createObjectURL(blob);
        const file = new File([blob], filename, { type: 'image/png' });
        const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean; share?: (d: ShareData) => Promise<void> };
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        if (isMobile && nav.canShare && nav.share && nav.canShare({ files: [file] })) {
          try { await nav.share({ files: [file], title: filename }); URL.revokeObjectURL(objectUrl); return true; }
          catch (shareError) { if ((shareError as Error)?.name === 'AbortError') { URL.revokeObjectURL(objectUrl); return false; } }
        }
        triggerFileDownload(objectUrl, filename, 4000); const previewUrl = URL.createObjectURL(blob); const overlay = document.createElement('div'); overlay.setAttribute('data-png-preview', 'true'); overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.72);overflow:auto;padding:24px;text-align:center;'; const closeBtn = document.createElement('button'); closeBtn.textContent = 'Fechar imagem'; closeBtn.style.cssText = 'display:block;margin:0 auto 16px;padding:10px 22px;background:#c8102e;color:#fff;border:0;border-radius:999px;font-weight:700;cursor:pointer;'; closeBtn.onclick = () => { overlay.remove(); URL.revokeObjectURL(previewUrl); }; const previewImg = document.createElement('img'); previewImg.src = previewUrl; previewImg.alt = 'Imagem gerada'; previewImg.style.cssText = 'max-width:min(1100px,96vw);height:auto;background:#fff;'; overlay.appendChild(closeBtn); overlay.appendChild(previewImg); document.body.appendChild(overlay); return true;
      }
      const dataUrl = canvas.toDataURL('image/png');
      if (dataUrl.startsWith('data:image/png')) { triggerFileDownload(dataUrl, filename); return true; }
      return false;
    } finally { wrapper.remove(); }
  } catch (error) {
    alert('Erro ao gerar imagem: ' + ((error as Error)?.message || String(error)));
    return false;
  }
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
