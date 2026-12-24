import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Link2,
  Loader2,
  Printer,
  Search,
  Share2,
  X,
} from 'lucide-react';
import type {
  InsurerCompany,
  InsurerOrder,
  ReleaseTermPartyType,
  SeguradoraLogoRecord,
} from '../../types';
import {
  DEFAULT_INSURERS_SEED,
  formatDatePtBr,
  getTodayIsoDateLocal,
  sanitizeInsurerEntityType,
} from '../../utils/seguradoras';
import { formatCurrencyBRL } from '../../utils/localSpreadsheetImport';
import {
  detectLogoNeedsDarkBackdropAsync,
  findLogoForInsurerName,
  hintLogoNeedsDarkBackdrop,
  mergeSeededOfficialLogos,
  type LogosCloudStatus,
} from '../../lib/seguradorasLogosSync';
import {
  loadCachedRodaleveLogo,
  loadCachedRodaleveLogoSync,
  saveCachedRodaleveLogo,
} from '../../lib/seguradorasLogosCache';
import {
  findLogoUsingBindings,
  linkMicroworkNameToInsurer,
  normalizeBindingText,
  normalizeCnpj,
  resolveInsurerByBinding,
  type InsurerBindingDoc,
} from '../../lib/insurerBindings';
import { RELEASE_TERM_CITY } from '../../lib/seguradorasReleaseTermsSync';
import {
  buildReleaseTermConsultantSignatureHtml,
  ensureSvgLogoDimensions,
  resolveReleaseTermCustomerName,
  resolveReleaseTermVehicleInfo,
} from '../../utils/releaseTermHelpers';
import { generateReleaseTermImage } from '../../utils/releaseTermImage';

interface ReleaseTermModalProps {
  order: InsurerOrder | null;
  rodaleveLogoUrl?: string | null;
  insurers?: InsurerCompany[];
  bindings?: InsurerBindingDoc[];
  logosById: Record<string, SeguradoraLogoRecord>;
  logosCloudStatus?: LogosCloudStatus;
  actor: {
    uid?: string | null;
    name?: string | null;
    email?: string | null;
  };
  consultantProfile?: {
    name?: string | null;
    photoDataUrl?: string | null;
  } | null;
  onClose: () => void;
  onBindingSaved?: (binding: InsurerBindingDoc) => void;
  onToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const RODALEVE_LOGO_SVG_INLINE = `<svg xmlns="http://www.w3.org/2000/svg" width="264" height="56" viewBox="0 0 264 56" fill="none" role="img" aria-label="Rodaleve — Especialista em Consórcio"><g transform="translate(4, 6)"><rect x="0" y="0" width="44" height="44" rx="11" fill="#C8102E"/><path d="M12 31V13h10.2c4.4 0 7.3 2.3 7.3 6.1 0 2.8-1.6 4.8-4.2 5.5L30.5 31h-5.3l-4.5-5.7H16.8V31H12Zm4.8-9.3h4.9c2 0 3.2-1 3.2-2.5 0-1.6-1.2-2.5-3.2-2.5h-4.9v5Z" fill="#FFFFFF"/><path d="M32 34.5c-4.5 2-12 2.4-20 1.2" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity="0.85"/></g><text x="58" y="28" font-family="Arial, sans-serif" font-size="22" font-weight="800" letter-spacing="-0.6" fill="#111827">RODALEVE</text><rect x="58" y="33" width="22" height="2.2" rx="1.1" fill="#C8102E"/><text x="85" y="40.5" font-family="Arial, sans-serif" font-size="11" font-weight="600" letter-spacing="0.15" fill="#6B7280">Especialista em Consórcio</text></svg>`;

const RODALEVE_LOGO_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  RODALEVE_LOGO_SVG_INLINE
)}`;

function resolveAbsoluteRodaleveLogoUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) {
    return ensureSvgLogoDimensions(trimmed);
  }
  if (trimmed.startsWith('/')) {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return new URL(trimmed, window.location.origin).toString();
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback para padrão
  }
  return '';
}

async function preloadImageUrlAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) return ensureSvgLogoDimensions(url);
  if (typeof fetch !== 'function' || typeof FileReader === 'undefined') return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    return dataUrl ? ensureSvgLogoDimensions(dataUrl) : null;
  } catch {
    return null;
  }
}

function parseCurrencyInput(raw: string): number {
  const cleaned = String(raw || '')
    .replace(/[^\d.,-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
}

function formatIsoDateLongPtBr(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  if (!match) return formatDatePtBr(isoDate);
  const months = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ];
  const monthIdx = Number(match[2]) - 1;
  const monthName = months[monthIdx] || match[2];
  return `${Number(match[3])} de ${monthName} de ${match[1]}`;
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ReleaseTermModal({
  order,
  rodaleveLogoUrl,
  insurers,
  bindings = [],
  logosById: rawLogosById,
  logosCloudStatus = 'cloud',
  actor,
  consultantProfile,
  onClose,
  onBindingSaved,
  onToast,
}: ReleaseTermModalProps) {
  const logosById = useMemo(
    () => mergeSeededOfficialLogos(rawLogosById),
    [rawLogosById]
  );
  const [claimNumber, setClaimNumber] = useState('');
  const [partyType, setPartyType] = useState<ReleaseTermPartyType>('Associado');
  const [hasDeductible, setHasDeductible] = useState(false);
  const [deductibleInput, setDeductibleInput] = useState('');
  const [termDate, setTermDate] = useState(() => getTodayIsoDateLocal());
  const [manualLogoId, setManualLogoId] = useState<string>('');
  const [logoSearchQuery, setLogoSearchQuery] = useState('');
  const [logoPickerOpen, setLogoPickerOpen] = useState(false);
  const [rememberBinding, setRememberBinding] = useState(true);
  const [savingBinding, setSavingBinding] = useState(false);
  const [insurerNeedsDarkBg, setInsurerNeedsDarkBg] = useState(false);
  const [rodalevePreloadedDataUrl, setRodalevePreloadedDataUrl] = useState<string | null>(() =>
    loadCachedRodaleveLogoSync(rodaleveLogoUrl)
  );
  const [rodaleveImgFailed, setRodaleveImgFailed] = useState(false);
  const [consultantImgFailed, setConsultantImgFailed] = useState(false);
  const [rodaleveNeedsDarkBg, setRodaleveNeedsDarkBg] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [generatingImageAction, setGeneratingImageAction] = useState<
    'share' | 'whatsapp' | 'download' | null
  >(null);
  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!order) return;
    setClaimNumber('');
    setPartyType('Associado');
    setHasDeductible(false);
    setDeductibleInput('');
    setTermDate(getTodayIsoDateLocal());
    setManualLogoId('');
    setLogoSearchQuery('');
    setLogoPickerOpen(false);
    setRememberBinding(true);
    setValidationError(null);
    setCopied(false);
    setConsultantImgFailed(false);
  }, [order]);

  useEffect(() => {
    setConsultantImgFailed(false);
  }, [consultantProfile?.photoDataUrl]);

  const resolvedRodaleveCandidateUrl = useMemo(
    () => resolveAbsoluteRodaleveLogoUrl(rodaleveLogoUrl),
    [rodaleveLogoUrl]
  );

  useEffect(() => {
    setRodaleveImgFailed(false);
    let cancelled = false;

    const cachedSync = loadCachedRodaleveLogoSync(resolvedRodaleveCandidateUrl);
    if (cachedSync) {
      setRodalevePreloadedDataUrl(cachedSync);
      void detectLogoNeedsDarkBackdropAsync(cachedSync, 'Rodaleve').then((needsDark) => {
        if (!cancelled) setRodaleveNeedsDarkBg(needsDark);
      });
    }

    void loadCachedRodaleveLogo(resolvedRodaleveCandidateUrl).then((entry) => {
      if (cancelled || !entry?.dataUrl) return;
      setRodalevePreloadedDataUrl((prev) => prev || entry.dataUrl);
      void detectLogoNeedsDarkBackdropAsync(entry.dataUrl, 'Rodaleve').then((needsDark) => {
        if (!cancelled) setRodaleveNeedsDarkBg(needsDark);
      });
    });

    if (resolvedRodaleveCandidateUrl) {
      void preloadImageUrlAsDataUrl(resolvedRodaleveCandidateUrl).then((dataUrl) => {
        if (cancelled || !dataUrl) return;
        setRodalevePreloadedDataUrl(dataUrl);
        void saveCachedRodaleveLogo(resolvedRodaleveCandidateUrl, dataUrl);
        void detectLogoNeedsDarkBackdropAsync(dataUrl, 'Rodaleve').then((needsDark) => {
          if (!cancelled) setRodaleveNeedsDarkBg(needsDark);
        });
      });
    }

    return () => {
      cancelled = true;
    };
  }, [resolvedRodaleveCandidateUrl]);

  const activeRodaleveLogoSrc = rodaleveImgFailed
    ? RODALEVE_LOGO_DATA_URL
    : rodalevePreloadedDataUrl ||
      loadCachedRodaleveLogoSync(resolvedRodaleveCandidateUrl) ||
      resolvedRodaleveCandidateUrl ||
      RODALEVE_LOGO_DATA_URL;

  const insurerName = order?.insurer_name || 'Não informada';
  const orderCnpj = (order as unknown as { cnpj?: string } | null)?.cnpj || '';
  const insurerType = order
    ? sanitizeInsurerEntityType(order.insurer_type, order.insurer_name)
    : 'Seguradora';

  const autoMatchedBinding = useMemo(
    () => (order ? resolveInsurerByBinding(insurerName, orderCnpj, bindings) : null),
    [bindings, insurerName, order, orderCnpj]
  );

  const autoMatchedLogo = useMemo(() => {
    if (!order) return null;
    const byBinding = findLogoUsingBindings(insurerName, orderCnpj, bindings, logosById);
    if (byBinding) return byBinding;
    if (autoMatchedBinding) {
      const byBindingName = findLogoForInsurerName(logosById, autoMatchedBinding.insurerName);
      if (byBindingName) return byBindingName;
    }
    return findLogoForInsurerName(logosById, insurerName);
  }, [autoMatchedBinding, bindings, insurerName, logosById, order, orderCnpj]);

  const cloudUnavailable =
    logosCloudStatus === 'quota' ||
    logosCloudStatus === 'offline' ||
    logosCloudStatus === 'error';

  const manualLogoOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{
      id: string;
      insurerId: string;
      name: string;
      entityType: string;
      hasLogo: boolean;
      thumbDataUrl: string | null;
      needsDarkBg: boolean;
      logoStatus: 'pending' | 'cloud' | 'local_cache' | 'cloud_unavailable' | 'none';
      logoStatusLabel: string;
      searchBlob: string;
    }> = [];
    const catalog =
      insurers && insurers.length > 0
        ? insurers
        : DEFAULT_INSURERS_SEED.map((s) => ({
            id: s.id,
            name: s.name,
            entity_type: s.entity_type,
            active: true,
            sort_order: s.sort_order,
          }));

    const buildStatusInfo = (logo: SeguradoraLogoRecord | null) => {
      if (logo?.pendingSync) {
        return {
          logoStatus: 'pending' as const,
          logoStatusLabel: 'Pendente de sincronização',
        };
      }
      if (logo && !cloudUnavailable && logo.cacheSource !== 'local') {
        return {
          logoStatus: 'cloud' as const,
          logoStatusLabel: 'Logo na nuvem',
        };
      }
      if (logo) {
        return {
          logoStatus: 'local_cache' as const,
          logoStatusLabel: 'Logo em cache local',
        };
      }
      if (cloudUnavailable) {
        return {
          logoStatus: 'cloud_unavailable' as const,
          logoStatusLabel: 'Nuvem indisponível (sem cache)',
        };
      }
      return {
        logoStatus: 'none' as const,
        logoStatusLabel: 'Sem logo',
      };
    };

    for (const item of catalog) {
      if (item.active === false) continue;
      const logo = findLogoForInsurerName(logosById, item.name);
      if (logo) {
        seen.add(logo.logoId);
      }
      const binding = bindings.find(
        (b) =>
          b.insurerId === item.id ||
          normalizeBindingText(b.insurerName) === normalizeBindingText(item.name)
      );
      const searchBlob = normalizeBindingText(
        [
          item.name,
          item.entity_type,
          ...(binding?.aliases || []),
          ...(binding?.legalNames || []),
          ...(binding?.tradeNames || []),
          ...(binding?.cnpjs || []),
          ...(logo?.linkedAliases || []),
          ...(logo?.linkedLegalNames || []),
          ...(logo?.linkedCnpjs || []),
        ].join(' ')
      );
      const statusInfo = buildStatusInfo(logo);
      options.push({
        id: logo ? logo.logoId : item.id,
        insurerId: item.id,
        name: item.name,
        entityType: sanitizeInsurerEntityType(item.entity_type, item.name),
        hasLogo: Boolean(logo?.data_url),
        thumbDataUrl: logo?.data_url ? ensureSvgLogoDimensions(logo.data_url) : null,
        needsDarkBg: hintLogoNeedsDarkBackdrop(item.name),
        logoStatus: statusInfo.logoStatus,
        logoStatusLabel: statusInfo.logoStatusLabel,
        searchBlob,
      });
    }
    for (const rec of Object.values(logosById)) {
      if (seen.has(rec.logoId)) continue;
      const statusInfo = buildStatusInfo(rec);
      options.push({
        id: rec.logoId,
        insurerId: rec.logoId,
        name: rec.insurer_name,
        entityType: rec.entity_type,
        hasLogo: Boolean(rec.data_url),
        thumbDataUrl: rec.data_url ? ensureSvgLogoDimensions(rec.data_url) : null,
        needsDarkBg: hintLogoNeedsDarkBackdrop(rec.insurer_name),
        logoStatus: statusInfo.logoStatus,
        logoStatusLabel: statusInfo.logoStatusLabel,
        searchBlob: normalizeBindingText(
          [
            rec.insurer_name,
            rec.entity_type,
            ...(rec.linkedAliases || []),
            ...(rec.linkedLegalNames || []),
            ...(rec.linkedCnpjs || []),
          ].join(' ')
        ),
      });
    }
    return options.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [bindings, cloudUnavailable, insurers, logosById]);

  const filteredLogoOptions = useMemo(() => {
    const q = normalizeBindingText(logoSearchQuery);
    const digits = normalizeCnpj(logoSearchQuery) || logoSearchQuery.replace(/\D/g, '');
    if (!q && !digits) return manualLogoOptions;
    return manualLogoOptions.filter((opt) => {
      if (q && opt.searchBlob.includes(q)) return true;
      if (digits && digits.length >= 3 && opt.searchBlob.replace(/\D/g, '').includes(digits)) {
        return true;
      }
      return false;
    });
  }, [logoSearchQuery, manualLogoOptions]);

  const selectedOption = useMemo(
    () => manualLogoOptions.find((o) => o.id === manualLogoId) || null,
    [manualLogoId, manualLogoOptions]
  );

  const activeInsurerLogo = useMemo(() => {
    if (manualLogoId === '__NONE__') return null;
    if (manualLogoId) {
      if (logosById[manualLogoId]) return logosById[manualLogoId];
      const matchItem =
        insurers?.find((s) => s.id === manualLogoId) ||
        DEFAULT_INSURERS_SEED.find((s) => s.id === manualLogoId);
      if (matchItem) return findLogoForInsurerName(logosById, matchItem.name);
    }
    return autoMatchedLogo;
  }, [autoMatchedLogo, insurers, logosById, manualLogoId]);

  const handleSelectManualEntity = async (opt: (typeof manualLogoOptions)[number]) => {
    setManualLogoId(opt.id);
    setLogoPickerOpen(false);
    setLogoSearchQuery('');
    if (rememberBinding && order && insurerName && insurerName !== 'Não informada') {
      setSavingBinding(true);
      try {
        const res = await linkMicroworkNameToInsurer({
          insurerId: opt.insurerId,
          insurerName: opt.name,
          rawName: insurerName,
          cnpj: orderCnpj || undefined,
          source: 'term',
          actor: {
            uid: actor.uid || 'staff',
            name: actor.name || 'Equipe Rodaleve',
            email: actor.email || '',
          },
        });
        onBindingSaved?.(res.binding);
        onToast?.(
          res.synced
            ? `Vínculo salvo: "${insurerName}" → ${opt.name}. Próximas O.S. usarão esta logo automaticamente.`
            : `Vínculo salvo localmente: "${insurerName}" → ${opt.name} (pendente de sincronização).`,
          res.synced ? 'success' : 'info'
        );
      } catch (err) {
        onToast?.(
          err instanceof Error ? err.message : 'Não foi possível salvar o vínculo automático.',
          'error'
        );
      } finally {
        setSavingBinding(false);
      }
    }
  };

  const safeInsurerLogoDataUrl = useMemo(
    () => (activeInsurerLogo?.data_url ? ensureSvgLogoDimensions(activeInsurerLogo.data_url) : ''),
    [activeInsurerLogo?.data_url]
  );

  const activeLogoLabel = activeInsurerLogo?.insurer_name || insurerName;

  useEffect(() => {
    if (!activeInsurerLogo?.data_url) {
      setInsurerNeedsDarkBg(false);
      return;
    }
    let cancelled = false;
    setInsurerNeedsDarkBg(hintLogoNeedsDarkBackdrop(activeLogoLabel));
    void detectLogoNeedsDarkBackdropAsync(activeInsurerLogo.data_url, activeLogoLabel).then(
      (needsDark) => {
        if (!cancelled) setInsurerNeedsDarkBg(needsDark);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [activeInsurerLogo?.data_url, activeLogoLabel]);

  const deductibleNumeric = hasDeductible ? parseCurrencyInput(deductibleInput) : 0;

  const resolvedCustomerName = useMemo(
    () => resolveReleaseTermCustomerName(order, insurers, bindings),
    [bindings, insurers, order]
  );

  const vehicleInfo = useMemo(
    () => resolveReleaseTermVehicleInfo(order),
    [order]
  );

  if (!order) return null;

  const resolvedConsultantName =
    consultantProfile?.name?.trim() ||
    order.consultant_name?.trim() ||
    order.consultant_username?.trim() ||
    actor.name?.trim() ||
    'Rodaleve';
  const resolvedConsultantPhoto = String(consultantProfile?.photoDataUrl || '').trim() || null;

  const deductibleSummaryText = hasDeductible
    ? `Sim — ${formatCurrencyBRL(deductibleNumeric)}`
    : 'Não se aplica';

  const sharePlainText = [
    'TERMO DE LIBERAÇÃO DE VEÍCULO E REGULARIZAÇÃO DE SINISTRO',
    '',
    `Cliente: ${resolvedCustomerName || '—'}`,
    `Motocicleta/Modelo: ${vehicleInfo.bikeModel}`,
    `Placa: ${vehicleInfo.plateFieldText}`,
    `Chassi: ${vehicleInfo.chassiFieldText}`,
    `Nº da O.S.: ${order.os_number || 'S/N'}`,
    `Consultor: ${resolvedConsultantName}`,
    `${insurerType}: ${insurerName}`,
    `Número do sinistro: ${claimNumber.trim() || '—'}`,
    `Condição: ${partyType}`,
    `Franquia: ${deductibleSummaryText}`,
    '',
    `Eu, ${resolvedCustomerName || '________________________________'}, na condição de ${partyType}, declaro que recebi da Rodaleve a motocicleta acima identificada (${vehicleInfo.declarationParentheticalText}), tendo conferido o veículo e os serviços realizados, concordando com a liberação do veículo e com a regularização do sinistro junto à ${insurerType.toLowerCase()} ${insurerName}, autorizando a liberação e o repasse dos valores referentes aos serviços executados.`,
    '',
    `${RELEASE_TERM_CITY}, ${formatIsoDateLongPtBr(termDate)}.`,
  ].join('\n');

  const handlePrintPdf = async () => {
    setValidationError(null);
    if (hasDeductible && deductibleNumeric <= 0) {
      setValidationError('Informe um valor válido em R$ para a franquia ou selecione "Não se aplica".');
      return;
    }

    const [needsDark, preloadedConsultantPhoto] = await Promise.all([
      safeInsurerLogoDataUrl
        ? detectLogoNeedsDarkBackdropAsync(safeInsurerLogoDataUrl, activeLogoLabel)
        : Promise.resolve(false),
      resolvedConsultantPhoto
        ? preloadImageUrlAsDataUrl(resolvedConsultantPhoto).then(
            (res) => res || resolvedConsultantPhoto
          )
        : Promise.resolve(null),
    ]);

    const insurerHeaderHtml = safeInsurerLogoDataUrl
      ? `<div class="logo-box ${needsDark ? 'logo-box-dark' : 'logo-box-light'}">
           <img src="${escapeHtml(safeInsurerLogoDataUrl)}" alt="${escapeHtml(insurerName)}" class="insurer-img" />
         </div>`
      : `<div class="logo-text-fallback">
           <div class="logo-fallback-title">${escapeHtml(insurerName)}</div>
           <div class="logo-fallback-sub">${escapeHtml(insurerType)}</div>
         </div>`;

    const consultantSignatureHtml = buildReleaseTermConsultantSignatureHtml({
      consultantName: resolvedConsultantName,
      consultantPhotoUrl: preloadedConsultantPhoto,
    });

    const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Termo de Liberação — OS ${escapeHtml(order.os_number || 'SN')}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #111827;
      margin: 0;
      padding: 0;
      line-height: 1.5;
      font-size: 12px;
      background: #ffffff;
    }
    .sheet { max-width: 720px; margin: 0 auto; }
    .header-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      border-bottom: 2px solid #C8102E;
      margin-bottom: 18px;
    }
    .header-table td {
      width: 50%;
      padding: 0 0 14px 0;
      vertical-align: middle;
    }
    .header-left { text-align: left; padding-right: 12px !important; }
    .header-right { text-align: right; padding-left: 12px !important; }
    .logo-box {
      display: inline-block;
      border-radius: 10px;
      padding: 8px 14px;
      vertical-align: middle;
      text-align: center;
    }
    .logo-box-light {
      background: #ffffff;
      border: 1px solid #cbd5e1;
    }
    .logo-box-dark {
      background: #0f172a;
      border: 1px solid #0f172a;
    }
    .insurer-img {
      display: block;
      height: 48px;
      width: auto;
      min-width: 72px;
      max-width: 220px;
      object-fit: contain;
    }
    .rodaleve-img {
      display: block;
      height: 48px;
      width: auto;
      min-width: 72px;
      max-width: 220px;
      object-fit: contain;
    }
    .logo-text-fallback { display: inline-block; text-align: left; }
    .logo-fallback-title { font-size: 15px; font-weight: 800; color: #111827; text-transform: uppercase; letter-spacing: 0.03em; }
    .logo-fallback-sub { font-size: 10px; font-weight: 600; color: #64748b; text-transform: uppercase; margin-top: 2px; }
    .title {
      text-align: center;
      font-size: 16px;
      font-weight: 800;
      letter-spacing: 0.03em;
      margin: 10px 0 18px;
      text-transform: uppercase;
      color: #0f172a;
    }
    .grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 18px;
    }
    .grid td {
      border: 1px solid #cbd5e1;
      padding: 8px 10px;
      vertical-align: top;
      width: 50%;
    }
    .label {
      display: block;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748b;
      margin-bottom: 2px;
    }
    .value {
      font-size: 12px;
      font-weight: 700;
      color: #0f172a;
    }
    .declaration {
      font-size: 12.5px;
      text-align: justify;
      margin: 14px 0 16px;
      color: #1e293b;
    }
    .meta-line {
      font-size: 12px;
      margin: 6px 0;
      color: #1e293b;
    }
    .date-line {
      margin-top: 28px;
      text-align: right;
      font-size: 12.5px;
      font-weight: 600;
    }
    .signatures {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      margin-top: 64px;
    }
    .signatures td {
      width: 46%;
      text-align: center;
      vertical-align: top;
    }
    .signatures .sig-spacer { width: 8%; }
    .sig-box {
      border-top: 1px solid #334155;
      padding-top: 8px;
      font-size: 11.5px;
      font-weight: 700;
      color: #0f172a;
    }
    .sig-sub {
      font-size: 10.5px;
      font-weight: 400;
      color: #475569;
      margin-top: 3px;
    }
    .sig-consultant-row {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
    }
    .sig-avatar {
      width: 26px;
      height: 26px;
      border-radius: 9999px;
      object-fit: cover;
      border: 1px solid #cbd5e1;
      vertical-align: middle;
      flex-shrink: 0;
    }
    .sig-initials {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border-radius: 9999px;
      background: #e2e8f0;
      color: #334155;
      font-size: 9.5px;
      font-weight: 800;
      vertical-align: middle;
      flex-shrink: 0;
    }
    .footer-note {
      margin-top: 32px;
      padding-top: 10px;
      border-top: 1px dashed #cbd5e1;
      font-size: 9.5px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <table class="header-table">
      <tr>
        <td class="header-left">${insurerHeaderHtml}</td>
        <td class="header-right">
          <div class="logo-box ${rodaleveNeedsDarkBg ? 'logo-box-dark' : 'logo-box-light'}">
            <img src="${escapeHtml(activeRodaleveLogoSrc)}" alt="Rodaleve" class="rodaleve-img" />
          </div>
        </td>
      </tr>
    </table>

    <div class="title">TERMO DE LIBERAÇÃO DE VEÍCULO E REGULARIZAÇÃO DE SINISTRO</div>

    <table class="grid">
      <tr>
        <td><span class="label">Cliente</span><span class="value">${escapeHtml(resolvedCustomerName || '—')}</span></td>
        <td><span class="label">Nº da O.S.</span><span class="value">${escapeHtml(order.os_number || 'S/N')}</span></td>
      </tr>
      <tr>
        <td><span class="label">Motocicleta / Modelo</span><span class="value">${escapeHtml(vehicleInfo.bikeModel)}</span></td>
        <td><span class="label">Placa</span><span class="value">${escapeHtml(vehicleInfo.plateFieldText)}</span></td>
      </tr>
      <tr>
        <td><span class="label">Chassi</span><span class="value">${escapeHtml(vehicleInfo.chassiFieldText)}</span></td>
        <td><span class="label">Consultor</span><span class="value">${escapeHtml(resolvedConsultantName)}</span></td>
      </tr>
      <tr>
        <td><span class="label">${escapeHtml(insurerType)}</span><span class="value">${escapeHtml(insurerName)}</span></td>
        <td><span class="label">Número do sinistro</span><span class="value">${escapeHtml(claimNumber.trim() || '—')}</span></td>
      </tr>
      <tr>
        <td><span class="label">Condição</span><span class="value">${escapeHtml(partyType)}</span></td>
        <td><span class="label">Franquia</span><span class="value">${escapeHtml(deductibleSummaryText)}</span></td>
      </tr>
    </table>

    <p class="declaration">
      Eu, <strong>${escapeHtml(resolvedCustomerName || '________________________________')}</strong>, na condição de <strong>${escapeHtml(partyType)}</strong>,
      declaro para os devidos fins que recebi da oficina <strong>Rodaleve</strong> a motocicleta acima identificada
      (<strong>${escapeHtml(vehicleInfo.bikeModel)}</strong>${vehicleInfo.hasPlate ? `, placa <strong>${escapeHtml(vehicleInfo.plate)}</strong>` : ''}${vehicleInfo.hasChassi ? `, chassi <strong>${escapeHtml(vehicleInfo.chassi)}</strong>` : ''}),
      tendo realizado a conferência do veículo e dos serviços executados na Ordem de Serviço nº <strong>${escapeHtml(order.os_number || 'S/N')}</strong>.
    </p>

    <p class="declaration">
      Declaro ainda estar de pleno acordo com a liberação do veículo e com a regularização do sinistro
      nº <strong>${escapeHtml(claimNumber.trim() || '____________')}</strong> junto à ${escapeHtml(insurerType.toLowerCase())} <strong>${escapeHtml(insurerName)}</strong>,
      autorizando expressamente a liberação e o repasse dos valores correspondentes aos serviços executados pela Rodaleve.
    </p>

    <p class="meta-line"><strong>Condição:</strong> ${escapeHtml(partyType)}</p>
    <p class="meta-line"><strong>Franquia:</strong> ${escapeHtml(deductibleSummaryText)}</p>

    <p class="date-line">${escapeHtml(RELEASE_TERM_CITY)}, ${escapeHtml(formatIsoDateLongPtBr(termDate))}.</p>

    <table class="signatures">
      <tr>
        <td>
          <div class="sig-box">
            Assinatura do cliente
            <div class="sig-sub">${escapeHtml(resolvedCustomerName || '')}</div>
          </div>
        </td>
        <td class="sig-spacer"></td>
        <td>
          ${consultantSignatureHtml}
        </td>
      </tr>
    </table>

    <div class="footer-note">
      <span>Rodaleve · ${escapeHtml(RELEASE_TERM_CITY)} — BA</span>
      <span>Emitido em ${escapeHtml(formatDatePtBr(termDate))}</span>
    </div>
  </div>
</body>
</html>`;

    const printFrame = document.createElement('iframe');
    printFrame.style.position = 'fixed';
    printFrame.style.right = '0';
    printFrame.style.bottom = '0';
    printFrame.style.width = '820px';
    printFrame.style.height = '1120px';
    printFrame.style.opacity = '0';
    printFrame.style.pointerEvents = 'none';
    printFrame.style.border = '0';
    printFrame.setAttribute('aria-hidden', 'true');
    document.body.appendChild(printFrame);

    const frameDoc = printFrame.contentWindow?.document;
    if (!frameDoc || !printFrame.contentWindow) {
      document.body.removeChild(printFrame);
      onToast?.('Não foi possível preparar a visualização de impressão neste navegador.', 'error');
      return;
    }

    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    const waitImages = async () => {
      const imgs = Array.from(frameDoc.querySelectorAll('img'));
      if (imgs.length === 0) return;
      await Promise.race([
        Promise.all(
          imgs.map(
            (img) =>
              new Promise<void>((resolve) => {
                if (img.complete && img.naturalWidth > 0) {
                  resolve();
                  return;
                }
                const done = () => resolve();
                img.addEventListener('load', done, { once: true });
                img.addEventListener('error', done, { once: true });
              })
          )
        ),
        new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
      ]);
    };

    await waitImages();
    await new Promise<void>((resolve) => window.setTimeout(resolve, 120));

    try {
      printFrame.contentWindow?.focus();
      printFrame.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (printFrame.parentNode) {
          printFrame.parentNode.removeChild(printFrame);
        }
      }, 2000);
    }
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  };

  const openExternalWhatsAppSafe = (url: string) => {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const buildRenderedTermImage = async () => {
    setValidationError(null);
    if (hasDeductible && deductibleNumeric <= 0) {
      setValidationError('Informe um valor válido em R$ para a franquia ou selecione "Não se aplica".');
      return null;
    }

    const [needsInsurerDark, needsRodaleveDark, preloadedConsultantPhoto, preloadedRodaleveLogo] =
      await Promise.all([
        safeInsurerLogoDataUrl
          ? detectLogoNeedsDarkBackdropAsync(safeInsurerLogoDataUrl, activeLogoLabel)
          : Promise.resolve(false),
        activeRodaleveLogoSrc
          ? detectLogoNeedsDarkBackdropAsync(activeRodaleveLogoSrc, 'Rodaleve')
          : Promise.resolve(false),
        resolvedConsultantPhoto
          ? preloadImageUrlAsDataUrl(resolvedConsultantPhoto).then(
              (res) => res || resolvedConsultantPhoto
            )
          : Promise.resolve(null),
        activeRodaleveLogoSrc.startsWith('data:image/')
          ? Promise.resolve(activeRodaleveLogoSrc)
          : preloadImageUrlAsDataUrl(activeRodaleveLogoSrc).then(
              (res) => res || activeRodaleveLogoSrc
            ),
      ]);

    return generateReleaseTermImage({
      osNumber: order.os_number || 'S/N',
      customerName: resolvedCustomerName,
      bikeModel: vehicleInfo.bikeModel,
      plate: vehicleInfo.plate,
      chassi: vehicleInfo.chassi,
      consultantName: resolvedConsultantName,
      consultantPhotoUrl: preloadedConsultantPhoto,
      insurerName,
      insurerType,
      insurerLogoDataUrl: safeInsurerLogoDataUrl || null,
      insurerNeedsDarkBg: needsInsurerDark,
      rodaleveLogoSrc: preloadedRodaleveLogo || RODALEVE_LOGO_DATA_URL,
      rodaleveNeedsDarkBg: needsRodaleveDark,
      claimNumber: claimNumber.trim(),
      partyType,
      deductibleSummary: deductibleSummaryText,
      city: RELEASE_TERM_CITY,
      termDateIso: termDate,
      termDateLongPtBr: formatIsoDateLongPtBr(termDate),
      termDateShortPtBr: formatDatePtBr(termDate),
      format: 'image/png',
    });
  };

  const tryCopyImageToClipboard = async (blob: Blob): Promise<boolean> => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard ||
      typeof navigator.clipboard.write !== 'function' ||
      typeof ClipboardItem === 'undefined'
    ) {
      return false;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  };

  const handleDownloadImage = async () => {
    setGeneratingImageAction('download');
    try {
      const rendered = await buildRenderedTermImage();
      if (!rendered) return;
      triggerBlobDownload(rendered.blob, rendered.filename);
      onToast?.('Imagem PNG do Termo baixada com sucesso.', 'success');
    } catch (err) {
      onToast?.(
        err instanceof Error ? err.message : 'Não foi possível gerar a imagem do termo.',
        'error'
      );
    } finally {
      setGeneratingImageAction(null);
    }
  };

  const handleShare = async () => {
    setGeneratingImageAction('share');
    try {
      const rendered = await buildRenderedTermImage();
      if (!rendered) return;

      const shortCaption = `Termo de Liberação — OS ${order.os_number || 'S/N'} (${resolvedCustomerName || 'Cliente'})`;
      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [rendered.file] }));

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [rendered.file],
            title: `Termo de Liberação — OS ${order.os_number || 'S/N'}`,
            text: shortCaption,
          });
          onToast?.('Imagem do Termo compartilhada!', 'success');
          return;
        } catch (shareErr) {
          if (shareErr instanceof Error && shareErr.name === 'AbortError') {
            return;
          }
          // Cai para cópia/download da imagem no desktop
        }
      }

      const copiedImg = await tryCopyImageToClipboard(rendered.blob);
      triggerBlobDownload(rendered.blob, rendered.filename);
      if (copiedImg) {
        setCopied(true);
        onToast?.(
          'Imagem PNG do Termo copiada para a área de transferência e baixada! Cole (Ctrl+V) ou envie o arquivo.',
          'success'
        );
        window.setTimeout(() => setCopied(false), 2600);
      } else {
        onToast?.(
          'Imagem PNG do Termo baixada! Use o arquivo gerado para enviar ao cliente ou seguradora.',
          'success'
        );
      }
    } catch (err) {
      onToast?.(
        err instanceof Error ? err.message : 'Não foi possível gerar a imagem do termo.',
        'error'
      );
    } finally {
      setGeneratingImageAction(null);
    }
  };

  const handleShareWhatsApp = async () => {
    setGeneratingImageAction('whatsapp');
    try {
      const rendered = await buildRenderedTermImage();
      if (!rendered) return;

      const shortWhatsAppCaption = `Segue o Termo de Liberação — OS ${order.os_number || 'S/N'}${
        resolvedCustomerName ? ` (${resolvedCustomerName})` : ''
      }.`;

      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [rendered.file] }));

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [rendered.file],
            title: `Termo de Liberação — OS ${order.os_number || 'S/N'}`,
            text: shortWhatsAppCaption,
          });
          return;
        } catch (shareErr) {
          if (shareErr instanceof Error && shareErr.name === 'AbortError') {
            return;
          }
        }
      }

      const copiedImg = await tryCopyImageToClipboard(rendered.blob);
      triggerBlobDownload(rendered.blob, rendered.filename);
      openExternalWhatsAppSafe(
        `https://wa.me/?text=${encodeURIComponent(shortWhatsAppCaption)}`
      );
      onToast?.(
        copiedImg
          ? 'Imagem PNG do Termo copiada e baixada! No WhatsApp, cole (Ctrl+V) ou anexe a imagem.'
          : 'Imagem PNG do Termo baixada! Anexe o arquivo gerado na conversa do WhatsApp.',
        'success'
      );
    } catch (err) {
      onToast?.(
        err instanceof Error ? err.message : 'Não foi possível preparar a imagem para WhatsApp.',
        'error'
      );
    } finally {
      setGeneratingImageAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/60 p-3 sm:p-5 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="glass-card my-2 w-full max-w-4xl rounded-2xl border p-4 sm:p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho do modal */}
        <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3">
          <div>
            <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
              <FileText className="h-5 w-5 text-brand-text" />
              Termo de Liberação — OS {order.os_number || 'S/N'}
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Os dados da O.S. são preenchidos automaticamente. Informe apenas sinistro, condição e franquia.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Termo de Liberação"
            className="cursor-pointer rounded-lg p-1.5 text-ink-muted hover:bg-surface-neutral hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Campos manuais (sem apólice) */}
        <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-border bg-surface/80 p-4 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Número do sinistro
            </label>
            <input
              type="text"
              value={claimNumber}
              onChange={(e) => setClaimNumber(e.target.value)}
              placeholder="Ex.: 2026-001234"
              maxLength={80}
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Condição
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['Associado', 'Terceiro'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setPartyType(option)}
                  className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                    partyType === option
                      ? 'border-brand bg-brand-soft text-brand-text'
                      : 'border-border bg-card text-ink-muted hover:text-ink'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Franquia
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setHasDeductible(false);
                  setDeductibleInput('');
                }}
                className={`cursor-pointer rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${
                  !hasDeductible
                    ? 'border-brand bg-brand-soft text-brand-text'
                    : 'border-border bg-card text-ink-muted hover:text-ink'
                }`}
              >
                Não se aplica
              </button>
              <button
                type="button"
                onClick={() => setHasDeductible(true)}
                className={`cursor-pointer rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${
                  hasDeductible
                    ? 'border-brand bg-brand-soft text-brand-text'
                    : 'border-border bg-card text-ink-muted hover:text-ink'
                }`}
              >
                Sim (R$)
              </button>
            </div>
          </div>

          {hasDeductible && (
            <div className="space-y-1 sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                Valor da franquia (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={deductibleInput}
                onChange={(e) => setDeductibleInput(e.target.value)}
                placeholder="Ex.: 850,00"
                className="w-full max-w-xs rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink tabular-nums focus:border-brand focus:outline-none"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Data do termo
            </label>
            <input
              type="date"
              value={termDate}
              onChange={(e) => setTermDate(e.target.value)}
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2 relative">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                Logo / Seguradora vinculada no termo
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                <input
                  type="checkbox"
                  checked={rememberBinding}
                  onChange={(e) => setRememberBinding(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-brand"
                />
                Salvar vínculo para futuras O.S.
              </label>
            </div>

            <button
              type="button"
              onClick={() => setLogoPickerOpen((prev) => !prev)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left text-xs font-medium text-ink hover:border-brand/60 focus:border-brand focus:outline-none"
            >
              <span className="flex min-w-0 items-center gap-2">
                {manualLogoId !== '__NONE__' && safeInsurerLogoDataUrl && (
                  <span
                    className={`inline-flex h-6 w-10 shrink-0 items-center justify-center rounded border px-1 ${
                      insurerNeedsDarkBg
                        ? 'border-slate-900 bg-slate-900'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <img
                      src={safeInsurerLogoDataUrl}
                      alt=""
                      className="max-h-4 max-w-full object-contain"
                    />
                  </span>
                )}
                <span className="truncate">
                  {savingBinding ? (
                    'Salvando vínculo...'
                  ) : manualLogoId === '__NONE__' ? (
                    'Apenas nome em texto (sem logo)'
                  ) : selectedOption ? (
                    `${selectedOption.name} (${selectedOption.entityType}) — ${selectedOption.logoStatusLabel}`
                  ) : autoMatchedLogo ? (
                    `Automática: ${autoMatchedLogo.insurer_name} — ${
                      autoMatchedLogo.pendingSync
                        ? 'Pendente de sincronização'
                        : !cloudUnavailable && autoMatchedLogo.cacheSource !== 'local'
                          ? 'Logo na nuvem'
                          : 'Logo em cache local'
                    }${autoMatchedBinding ? ' (vínculo salvo)' : ''}`
                  ) : (
                    'Selecionar seguradora/logo com busca...'
                  )}
                </span>
              </span>
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
            </button>

            {logoPickerOpen && (
              <div className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-border bg-card p-2 shadow-xl space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="text"
                    autoFocus
                    value={logoSearchQuery}
                    onChange={(e) => setLogoSearchQuery(e.target.value)}
                    placeholder="Buscar por nome, razão social ou CNPJ..."
                    className="w-full rounded-lg border border-border bg-surface pl-8 pr-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-border/50 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setManualLogoId('');
                      setLogoPickerOpen(false);
                      setLogoSearchQuery('');
                    }}
                    className="w-full cursor-pointer px-2.5 py-2 text-left hover:bg-surface font-medium text-ink"
                  >
                    Automática{' '}
                    {autoMatchedLogo
                      ? `(${autoMatchedLogo.insurer_name} · ${
                          autoMatchedLogo.pendingSync
                            ? 'Pendente de sincronização'
                            : !cloudUnavailable && autoMatchedLogo.cacheSource !== 'local'
                              ? 'Logo na nuvem'
                              : 'Logo em cache local'
                        })`
                      : cloudUnavailable
                        ? '(nenhuma encontrada no cache local)'
                        : '(nenhuma encontrada)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualLogoId('__NONE__');
                      setLogoPickerOpen(false);
                      setLogoSearchQuery('');
                    }}
                    className="w-full cursor-pointer px-2.5 py-2 text-left hover:bg-surface text-ink-muted"
                  >
                    Exibir apenas o nome em texto (sem logo)
                  </button>
                  {filteredLogoOptions.length === 0 ? (
                    <p className="px-2.5 py-3 text-center text-[11px] text-ink-muted">
                      Nenhuma seguradora encontrada para &ldquo;{logoSearchQuery}&rdquo;.
                    </p>
                  ) : (
                    filteredLogoOptions.map((opt) => (
                      <button
                        key={`${opt.id}-${opt.insurerId}`}
                        type="button"
                        onClick={() => void handleSelectManualEntity(opt)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2.5 px-2.5 py-2 text-left hover:bg-surface"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            className={`flex h-8 w-12 shrink-0 items-center justify-center rounded border px-1 ${
                              opt.thumbDataUrl && opt.needsDarkBg
                                ? 'border-slate-900 bg-slate-900'
                                : 'border-border bg-white'
                            }`}
                          >
                            {opt.thumbDataUrl ? (
                              <img
                                src={opt.thumbDataUrl}
                                alt={`Logo ${opt.name}`}
                                className="max-h-6 max-w-full object-contain"
                              />
                            ) : (
                              <span className="text-[9px] font-bold text-slate-400">
                                {getInitials(opt.name)}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink">{opt.name}</p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                              <span className="text-ink-muted">{opt.entityType}</span>
                              <span
                                className={`inline-block rounded-full border px-1.5 py-0.2 font-semibold ${
                                  opt.logoStatus === 'pending'
                                    ? 'border-amber-300 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                                    : opt.logoStatus === 'cloud'
                                      ? 'border-emerald-300 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                      : opt.logoStatus === 'local_cache'
                                        ? 'border-sky-300 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                                        : opt.logoStatus === 'cloud_unavailable'
                                          ? 'border-amber-300/70 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                                          : 'border-border bg-surface-neutral text-ink-muted'
                                }`}
                              >
                                {opt.logoStatusLabel}
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                          <Link2 className="h-2.5 w-2.5" />
                          Vincular
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {validationError && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
            {validationError}
          </div>
        )}

        {/* Pré-visualização imprimível */}
        <div
          ref={previewRef}
          className="rounded-xl border border-slate-300 bg-white p-5 sm:p-7 text-slate-900 shadow-inner space-y-5"
        >
          {/* Logos lado a lado em grade fixa (sempre ambas visíveis, sem colapsar) */}
          <div className="grid grid-cols-2 items-center gap-4 border-b-2 border-[#C8102E] pb-4">
            <div className="flex min-h-[68px] items-center justify-start">
              {safeInsurerLogoDataUrl ? (
                <div
                  className={`inline-flex h-[64px] max-w-full items-center justify-center rounded-xl border px-3.5 py-2 ${
                    insurerNeedsDarkBg
                      ? 'border-slate-900 bg-slate-900'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <img
                    src={safeInsurerLogoDataUrl}
                    alt={`Logo ${insurerName}`}
                    className="block h-[46px] w-auto min-w-[68px] max-w-[215px] object-contain"
                  />
                </div>
              ) : (
                <div>
                  <p className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
                    {insurerName}
                  </p>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {insurerType}
                  </p>
                </div>
              )}
            </div>
            <div className="flex min-h-[68px] items-center justify-end">
              <div
                className={`inline-flex h-[64px] max-w-full items-center justify-center rounded-xl border px-3.5 py-2 ${
                  rodaleveNeedsDarkBg
                    ? 'border-slate-900 bg-slate-900'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <img
                  src={activeRodaleveLogoSrc}
                  alt="Rodaleve"
                  onError={() => setRodaleveImgFailed(true)}
                  className="block h-[46px] w-auto min-w-[72px] max-w-[215px] object-contain"
                />
              </div>
            </div>
          </div>

          <h4 className="text-center font-display text-sm sm:text-base font-extrabold uppercase tracking-wide text-slate-900">
            TERMO DE LIBERAÇÃO DE VEÍCULO E REGULARIZAÇÃO DE SINISTRO
          </h4>

          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-slate-300 bg-slate-300 sm:grid-cols-2">
            {[
              ['Cliente', resolvedCustomerName || '—'],
              ['Nº da O.S.', order.os_number || 'S/N'],
              ['Motocicleta / Modelo', vehicleInfo.bikeModel],
              ['Placa', vehicleInfo.plateFieldText],
              ['Chassi', vehicleInfo.chassiFieldText],
              ['Consultor', resolvedConsultantName],
              [insurerType, insurerName],
              ['Número do sinistro', claimNumber.trim() || '—'],
              ['Condição', partyType],
              ['Franquia', deductibleSummaryText],
            ].map(([label, val]) => (
              <div key={label} className="bg-white px-3 py-2">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  {label}
                </span>
                <span className="text-xs font-bold text-slate-900">{val}</span>
              </div>
            ))}
          </div>

          <div className="space-y-3 text-justify text-xs leading-relaxed text-slate-800">
            <p>
              Eu, <strong>{resolvedCustomerName || '________________________________'}</strong>, na
              condição de <strong>{partyType}</strong>, declaro para os devidos fins que recebi da
              oficina <strong>Rodaleve</strong> a motocicleta acima identificada (
              <strong>{vehicleInfo.bikeModel}</strong>
              {vehicleInfo.hasPlate && (
                <>
                  , placa <strong>{vehicleInfo.plate}</strong>
                </>
              )}
              {vehicleInfo.hasChassi && (
                <>
                  , chassi <strong>{vehicleInfo.chassi}</strong>
                </>
              )}
              ), tendo realizado a conferência do veículo e dos serviços executados na Ordem de
              Serviço nº <strong>{order.os_number || 'S/N'}</strong>.
            </p>
            <p>
              Declaro ainda estar de pleno acordo com a liberação do veículo e com a regularização
              do sinistro nº <strong>{claimNumber.trim() || '____________'}</strong> junto à{' '}
              {insurerType.toLowerCase()} <strong>{insurerName}</strong>, autorizando expressamente
              a liberação e o repasse dos valores correspondentes aos serviços executados pela
              Rodaleve.
            </p>
          </div>

          <p className="text-right text-xs font-semibold text-slate-800">
            {RELEASE_TERM_CITY}, {formatIsoDateLongPtBr(termDate)}.
          </p>

          <div className="grid grid-cols-1 gap-8 pt-10 sm:grid-cols-2">
            <div className="border-t border-slate-600 pt-2 text-center">
              <p className="text-xs font-bold text-slate-900">Assinatura do cliente</p>
              <p className="text-[11px] text-slate-500">{resolvedCustomerName || ' '}</p>
            </div>
            <div className="border-t border-slate-600 pt-2 text-center">
              <div className="flex items-center justify-center gap-2">
                {resolvedConsultantPhoto && !consultantImgFailed ? (
                  <img
                    src={resolvedConsultantPhoto}
                    alt={resolvedConsultantName}
                    onError={() => setConsultantImgFailed(true)}
                    className="h-6 w-6 rounded-full border border-slate-300 object-cover"
                  />
                ) : (
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-[9px] font-bold text-slate-700">
                    {getInitials(resolvedConsultantName)}
                  </span>
                )}
                <p className="text-xs font-bold text-slate-900">Assinatura do consultor</p>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">{resolvedConsultantName}</p>
            </div>
          </div>
        </div>

        {/* Barra de ações */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={generatingImageAction !== null}
              onClick={() => void handleShare()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-neutral disabled:opacity-60"
            >
              {generatingImageAction === 'share' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? 'Imagem Copiada!' : 'Compartilhar / Copiar Imagem'}
            </button>
            <button
              type="button"
              disabled={generatingImageAction !== null}
              onClick={() => void handleDownloadImage()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-neutral disabled:opacity-60"
            >
              {generatingImageAction === 'download' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Baixar Imagem (PNG)
            </button>
            <button
              type="button"
              disabled={generatingImageAction !== null}
              onClick={() => void handleShareWhatsApp()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-300/70 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-500/20 disabled:opacity-60 dark:text-emerald-300"
            >
              {generatingImageAction === 'whatsapp' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              WhatsApp (Imagem)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePrintPdf()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand shadow-sm hover:bg-brand-hover"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir / Baixar PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
