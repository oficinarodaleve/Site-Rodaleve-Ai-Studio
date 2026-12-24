import { resolveReleaseTermVehicleInfo } from './releaseTermHelpers.ts';

export interface ReleaseTermImageInput {
  osNumber: string;
  customerName: string;
  bikeModel: string;
  plate: string;
  chassi: string;
  consultantName: string;
  consultantPhotoUrl?: string | null;
  insurerName: string;
  insurerType: string;
  insurerLogoDataUrl?: string | null;
  insurerNeedsDarkBg?: boolean;
  rodaleveLogoSrc?: string | null;
  rodaleveNeedsDarkBg?: boolean;
  claimNumber: string;
  partyType: 'Associado' | 'Terceiro';
  deductibleSummary: string;
  city: string;
  termDateIso: string;
  termDateLongPtBr: string;
  termDateShortPtBr: string;
  format?: 'image/png' | 'image/jpeg';
}

export interface GeneratedReleaseTermImage {
  blob: Blob;
  file: File;
  dataUrl: string;
  filename: string;
}

function getInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function loadCanvasImage(src?: string | null): Promise<HTMLImageElement | null> {
  const clean = String(src || '').trim();
  if (!clean) return Promise.resolve(null);
  if (typeof Image === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    const img = new Image();
    if (!clean.startsWith('data:') && !clean.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = setTimeout(() => resolve(null), 2600);
    img.onload = () => {
      clearTimeout(timer);
      if ((img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0) {
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = clean;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['—'];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawLogoBox(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxH: number,
  maxBoxW: number,
  alignRight: boolean,
  needsDarkBg: boolean
): void {
  const padX = 22;
  const padY = 14;
  const maxImgH = boxH - padY * 2;
  const maxImgW = maxBoxW - padX * 2;
  const natW = img.naturalWidth || img.width || 180;
  const natH = img.naturalHeight || img.height || 64;
  const scale = Math.min(maxImgW / natW, maxImgH / natH);
  const drawW = Math.max(48, Math.round(natW * scale));
  const drawH = Math.max(28, Math.round(natH * scale));
  const pillW = Math.min(maxBoxW, Math.max(150, drawW + padX * 2));
  const finalX = alignRight ? boxX + maxBoxW - pillW : boxX;

  drawRoundedRectPath(ctx, finalX, boxY, pillW, boxH, 16);
  ctx.fillStyle = needsDarkBg ? '#0F172A' : '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = needsDarkBg ? '#0F172A' : '#CBD5E1';
  ctx.stroke();

  const imgX = finalX + (pillW - drawW) / 2;
  const imgY = boxY + (boxH - drawH) / 2;
  try {
    ctx.drawImage(img, imgX, imgY, drawW, drawH);
  } catch {
    // fallback silencioso caso drawImage falhe
  }
}

export async function generateReleaseTermImage(
  input: ReleaseTermImageInput
): Promise<GeneratedReleaseTermImage> {
  if (typeof document === 'undefined') {
    throw new Error('Geração de imagem indisponível fora do navegador.');
  }

  const width = 1240;
  const marginX = 76;
  const contentW = width - marginX * 2;
  const fontStack = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';

  const [insurerImg, rodaleveImg, consultantImg] = await Promise.all([
    loadCanvasImage(input.insurerLogoDataUrl),
    loadCanvasImage(input.rodaleveLogoSrc),
    loadCanvasImage(input.consultantPhotoUrl),
  ]);

  // Canvas de medição de texto
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = width;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Não foi possível inicializar o canvas para gerar a imagem do termo.');
  }

  const vehicle = resolveReleaseTermVehicleInfo({
    bike_model: input.bikeModel,
    plate: input.plate,
    chassi: input.chassi,
  });

  const rows: Array<[string, string, string, string]> = [
    ['CLIENTE', input.customerName || '—', 'Nº DA O.S.', input.osNumber || 'S/N'],
    ['MOTOCICLETA / MODELO', vehicle.bikeModel, 'PLACA', vehicle.plateFieldText],
    ['CHASSI', vehicle.chassiFieldText, 'CONSULTOR', input.consultantName || 'Rodaleve'],
    [
      (input.insurerType || 'SEGURADORA').toUpperCase(),
      input.insurerName || 'Não informada',
      'NÚMERO DO SINISTRO',
      input.claimNumber.trim() || '—',
    ],
    ['CONDIÇÃO', input.partyType, 'FRANQUIA', input.deductibleSummary],
  ];

  const colW = contentW / 2;
  const cellPadX = 18;
  const cellPadY = 14;
  mCtx.font = `700 22px ${fontStack}`;

  const measuredRows = rows.map(([l1, v1, l2, v2]) => {
    const lines1 = wrapTextLines(mCtx, v1, colW - cellPadX * 2);
    const lines2 = wrapTextLines(mCtx, v2, colW - cellPadX * 2);
    const lineCount = Math.max(lines1.length, lines2.length, 1);
    const rowH = cellPadY * 2 + 24 + lineCount * 28;
    return { l1, lines1, l2, lines2, rowH };
  });

  const tableH = measuredRows.reduce((acc, r) => acc + r.rowH, 0);

  const p1 = `Eu, ${input.customerName || '________________________________'}, na condição de ${input.partyType}, declaro para os devidos fins que recebi da oficina Rodaleve a motocicleta acima identificada (${vehicle.declarationParentheticalText}), tendo realizado a conferência do veículo e dos serviços executados na Ordem de Serviço nº ${input.osNumber || 'S/N'}.`;
  const p2 = `Declaro ainda estar de pleno acordo com a liberação do veículo e com a regularização do sinistro nº ${input.claimNumber.trim() || '____________'} junto à ${(input.insurerType || 'seguradora').toLowerCase()} ${input.insurerName || 'Não informada'}, autorizando expressamente a liberação e o repasse dos valores correspondentes aos serviços executados pela Rodaleve.`;

  mCtx.font = `400 22px ${fontStack}`;
  const p1Lines = wrapTextLines(mCtx, p1, contentW);
  const p2Lines = wrapTextLines(mCtx, p2, contentW);

  const headerTopY = 58;
  const headerBoxH = 104;
  const dividerY = headerTopY + headerBoxH + 22;
  const titleY = dividerY + 56;
  const tableTopY = titleY + 46;
  const p1StartY = tableTopY + tableH + 46;
  const declLineH = 34;
  const p2StartY = p1StartY + p1Lines.length * declLineH + 24;
  const metaStartY = p2StartY + p2Lines.length * declLineH + 34;
  const dateY = metaStartY + 86;
  const sigLineY = dateY + 126;
  const footerY = sigLineY + 128;
  const totalHeight = Math.max(1520, footerY + 66);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto gráfico indisponível neste navegador.');
  }

  // Fundo branco limpo de documento oficial
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);

  // Cabeçalho lado a lado: Seguradora/Associação à esquerda + Rodaleve à direita
  const halfBoxMaxW = Math.floor(contentW * 0.46);
  if (insurerImg) {
    drawLogoBox(
      ctx,
      insurerImg,
      marginX,
      headerTopY,
      headerBoxH,
      halfBoxMaxW,
      false,
      Boolean(input.insurerNeedsDarkBg)
    );
  } else {
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 26px ${fontStack}`;
    ctx.textBaseline = 'top';
    const titleLines = wrapTextLines(ctx, (input.insurerName || 'Não informada').toUpperCase(), halfBoxMaxW);
    titleLines.slice(0, 2).forEach((line, idx) => {
      ctx.fillText(line, marginX, headerTopY + 16 + idx * 30);
    });
    ctx.fillStyle = '#64748B';
    ctx.font = `700 16px ${fontStack}`;
    ctx.fillText(
      (input.insurerType || 'Seguradora').toUpperCase(),
      marginX,
      headerTopY + 16 + Math.min(2, titleLines.length) * 30 + 6
    );
  }

  if (rodaleveImg) {
    drawLogoBox(
      ctx,
      rodaleveImg,
      width - marginX - halfBoxMaxW,
      headerTopY,
      headerBoxH,
      halfBoxMaxW,
      true,
      Boolean(input.rodaleveNeedsDarkBg)
    );
  } else {
    ctx.fillStyle = '#111827';
    ctx.font = `800 32px ${fontStack}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('RODALEVE', width - marginX, headerTopY + headerBoxH / 2);
    ctx.textAlign = 'left';
  }

  // Linha divisória vermelha Rodaleve
  ctx.fillStyle = '#C8102E';
  ctx.fillRect(marginX, dividerY, contentW, 4);

  // Título centralizado
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 27px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('TERMO DE LIBERAÇÃO DE VEÍCULO E REGULARIZAÇÃO DE SINISTRO', width / 2, titleY);
  ctx.textAlign = 'left';

  // Tabela 2 colunas
  let curY = tableTopY;
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;

  for (const row of measuredRows) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(marginX, curY, colW, row.rowH);
    ctx.fillRect(marginX + colW, curY, colW, row.rowH);
    ctx.strokeRect(marginX, curY, colW, row.rowH);
    ctx.strokeRect(marginX + colW, curY, colW, row.rowH);

    // Coluna 1
    ctx.fillStyle = '#64748B';
    ctx.font = `700 15px ${fontStack}`;
    ctx.textBaseline = 'top';
    ctx.fillText(row.l1, marginX + cellPadX, curY + cellPadY);

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 22px ${fontStack}`;
    row.lines1.forEach((line, idx) => {
      ctx.fillText(line, marginX + cellPadX, curY + cellPadY + 24 + idx * 28);
    });

    // Coluna 2
    ctx.fillStyle = '#64748B';
    ctx.font = `700 15px ${fontStack}`;
    ctx.fillText(row.l2, marginX + colW + cellPadX, curY + cellPadY);

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 22px ${fontStack}`;
    row.lines2.forEach((line, idx) => {
      ctx.fillText(line, marginX + colW + cellPadX, curY + cellPadY + 24 + idx * 28);
    });

    curY += row.rowH;
  }

  // Parágrafos legais
  ctx.fillStyle = '#1E293B';
  ctx.font = `400 22px ${fontStack}`;
  ctx.textBaseline = 'top';
  p1Lines.forEach((line, idx) => {
    ctx.fillText(line, marginX, p1StartY + idx * declLineH);
  });
  p2Lines.forEach((line, idx) => {
    ctx.fillText(line, marginX, p2StartY + idx * declLineH);
  });

  // Resumo Condição / Franquia
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 21px ${fontStack}`;
  ctx.fillText(`Condição: ${input.partyType}`, marginX, metaStartY);
  ctx.fillText(`Franquia: ${input.deductibleSummary}`, marginX, metaStartY + 34);

  // Cidade e data à direita
  ctx.fillStyle = '#1E293B';
  ctx.font = `600 22px ${fontStack}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${input.city}, ${input.termDateLongPtBr}.`, width - marginX, dateY);
  ctx.textAlign = 'left';

  // Assinaturas (Cliente à esquerda, Consultor + Foto à direita)
  const sigW = Math.floor(contentW * 0.45);
  const leftSigX = marginX;
  const rightSigX = width - marginX - sigW;

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(leftSigX, sigLineY);
  ctx.lineTo(leftSigX + sigW, sigLineY);
  ctx.moveTo(rightSigX, sigLineY);
  ctx.lineTo(rightSigX + sigW, sigLineY);
  ctx.stroke();

  // Assinatura cliente
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 21px ${fontStack}`;
  ctx.fillText('Assinatura do cliente', leftSigX + sigW / 2, sigLineY + 20);
  ctx.fillStyle = '#475569';
  ctx.font = `400 18px ${fontStack}`;
  ctx.fillText(input.customerName || '', leftSigX + sigW / 2, sigLineY + 52);

  // Assinatura consultor com foto circular ao lado
  const labelText = 'Assinatura do consultor';
  ctx.font = `700 21px ${fontStack}`;
  const labelW = ctx.measureText(labelText).width;
  const avatarDiameter = 42;
  const gap = 12;
  const groupW = avatarDiameter + gap + labelW;
  const groupStartX = rightSigX + (sigW - groupW) / 2;
  const avatarCx = groupStartX + avatarDiameter / 2;
  const avatarCy = sigLineY + 14 + avatarDiameter / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, avatarDiameter / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (consultantImg) {
    const imgW = consultantImg.naturalWidth || consultantImg.width;
    const imgH = consultantImg.naturalHeight || consultantImg.height;
    const coverScale = Math.max(avatarDiameter / imgW, avatarDiameter / imgH);
    const drawW = imgW * coverScale;
    const drawH = imgH * coverScale;
    try {
      ctx.drawImage(
        consultantImg,
        avatarCx - drawW / 2,
        avatarCy - drawH / 2,
        drawW,
        drawH
      );
    } catch {
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(groupStartX, avatarCy - avatarDiameter / 2, avatarDiameter, avatarDiameter);
    }
  } else {
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(groupStartX, avatarCy - avatarDiameter / 2, avatarDiameter, avatarDiameter);
    ctx.fillStyle = '#334155';
    ctx.font = `800 15px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(input.consultantName || 'RL'), avatarCx, avatarCy);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, avatarDiameter / 2, 0, Math.PI * 2);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 21px ${fontStack}`;
  ctx.fillText(labelText, groupStartX + avatarDiameter + gap, avatarCy);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#475569';
  ctx.font = `400 18px ${fontStack}`;
  ctx.fillText(input.consultantName || 'Rodaleve', rightSigX + sigW / 2, sigLineY + 62);
  ctx.textAlign = 'left';

  // Rodapé
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(marginX, footerY);
  ctx.lineTo(width - marginX, footerY);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#64748B';
  ctx.font = `500 16px ${fontStack}`;
  ctx.textBaseline = 'top';
  ctx.fillText(`Rodaleve · ${input.city} — BA`, marginX, footerY + 14);
  ctx.textAlign = 'right';
  ctx.fillText(`Emitido em ${input.termDateShortPtBr}`, width - marginX, footerY + 14);
  ctx.textAlign = 'left';

  const mimeType = input.format || 'image/png';
  const ext = mimeType === 'image/jpeg' ? 'jpg' : 'png';
  const safeOs = String(input.osNumber || 'sn')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'sn';
  const filename = `termo-liberacao-os-${safeOs}.${ext}`;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Falha ao exportar a imagem do termo.'));
      },
      mimeType,
      0.94
    );
  });

  const dataUrl = canvas.toDataURL(mimeType, 0.94);
  const file = new File([blob], filename, { type: mimeType });
  return { blob, file, dataUrl, filename };
}
