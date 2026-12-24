import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Cloud,
  CloudOff,
  HardDrive,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { InsurerCompany, InsurerEntityType, SeguradoraLogoRecord, UserRole } from '../../types';
import {
  DEFAULT_INSURERS_SEED,
  normalizeInsurerNameKey,
  sanitizeInsurerEntityType,
} from '../../utils/seguradoras';
import {
  detectLogoNeedsDarkBackdropAsync,
  findLogoForInsurerName,
  hintLogoNeedsDarkBackdrop,
  removeSeguradoraLogo,
  resolveCanonicalInsurerId,
  saveSeguradoraLogo,
  type LogosCloudStatus,
} from '../../lib/seguradorasLogosSync';
import { isSeededOfficialLogoRecord, mergeSeededOfficialLogos } from '../../lib/officialInsurerLogosSeed';
import { listOfflineMutations } from '../../lib/offlineMutationQueue';
import {
  findUnlinkedMicroworkNames,
  formatCnpj,
  linkMicroworkNameToInsurer,
  normalizeCnpj,
  sanitizeBindingId,
  upsertInsurerBinding,
  type InsurerBindingDoc,
} from '../../lib/insurerBindings';

interface InsurerLogosManagerModalProps {
  open: boolean;
  onClose: () => void;
  insurers: InsurerCompany[];
  logosById: Record<string, SeguradoraLogoRecord>;
  logosCloudStatus?: LogosCloudStatus;
  logosLastSyncedAt?: string | null;
  logosSyncError?: string | null;
  bindings?: InsurerBindingDoc[];
  orders?: Array<{ insurer_name?: string; cnpj?: string; os_number?: string }>;
  linkedInsurerKeys?: Set<string>;
  actorUid?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  actorRole?: UserRole | string | null;
  onLogosChanged: (nextMap: Record<string, SeguradoraLogoRecord>) => void;
  onSyncPendingLogos?: () => Promise<void> | void;
  onBindingChanged?: (binding: InsurerBindingDoc) => void;
  onCreateInsurer?: (name: string, entityType: InsurerEntityType) => Promise<void> | void;
  onToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function LogoPreviewThumb({
  logo,
  name,
  isGeneric,
  isPendingOfficial,
  cloudUnavailable,
}: {
  logo: SeguradoraLogoRecord | null;
  name: string;
  isGeneric: boolean;
  isPendingOfficial?: boolean;
  cloudUnavailable: boolean;
}) {
  const [darkBg, setDarkBg] = useState(() =>
    logo ? hintLogoNeedsDarkBackdrop(name) : false
  );

  useEffect(() => {
    if (!logo?.data_url) {
      setDarkBg(false);
      return;
    }
    let cancelled = false;
    setDarkBg(hintLogoNeedsDarkBackdrop(name));
    void detectLogoNeedsDarkBackdropAsync(logo.data_url, name).then((needsDark) => {
      if (!cancelled) setDarkBg(needsDark);
    });
    return () => {
      cancelled = true;
    };
  }, [logo?.data_url, name]);

  return (
    <div
      className={`flex h-16 items-center justify-center rounded-lg border p-2 transition-colors ${
        logo && darkBg
          ? 'border-slate-800 bg-slate-900'
          : 'border-dashed border-border bg-white'
      }`}
    >
      {logo ? (
        <img
          src={logo.data_url}
          alt={`Logo ${name}`}
          className="max-h-12 max-w-full object-contain"
        />
      ) : (
        <span className="px-2 text-center text-[11px] font-medium text-slate-400">
          {isGeneric
            ? 'Opção genérica (logo opcional)'
            : isPendingOfficial
              ? 'Logo oficial pendente'
              : cloudUnavailable
                ? 'Sem logo no cache local (nuvem indisponível)'
                : 'Sem logo'}
        </span>
      )}
    </div>
  );
}

export function InsurerLogosManagerModal({
  open,
  onClose,
  insurers,
  logosById,
  logosCloudStatus = 'cloud',
  logosLastSyncedAt,
  logosSyncError,
  bindings = [],
  orders = [],
  linkedInsurerKeys,
  actorUid,
  actorName,
  actorEmail,
  actorRole,
  onLogosChanged,
  onSyncPendingLogos,
  onBindingChanged,
  onCreateInsurer,
  onToast,
}: InsurerLogosManagerModalProps) {
  const [activeTab, setActiveTab] = useState<'logos' | 'vinculos'>('logos');
  const [syncingPending, setSyncingPending] = useState(false);
  const [filterType, setFilterType] = useState<'ALL' | InsurerEntityType>('ALL');
  const [bindingSearch, setBindingSearch] = useState('');
  const [editingBindingId, setEditingBindingId] = useState<string | null>(null);
  const [draftLegalNames, setDraftLegalNames] = useState('');
  const [draftAliases, setDraftAliases] = useState('');
  const [draftTradeNames, setDraftTradeNames] = useState('');
  const [draftCnpjs, setDraftCnpjs] = useState('');
  const [linkingRawName, setLinkingRawName] = useState<string | null>(null);
  const [linkingTargetId, setLinkingTargetId] = useState<string>('');
  const [savingBinding, setSavingBinding] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{
    name: string;
    entityType: InsurerEntityType;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveLogosById = useMemo(
    () => mergeSeededOfficialLogos(logosById),
    [logosById]
  );

  const catalogItems = useMemo(() => {
    const byKey = new Map<
      string,
      {
        id: string;
        name: string;
        entity_type: InsurerEntityType;
        sort_order: number;
        active: boolean;
      }
    >();

    // Fonte única de verdade: catálogo unificado salvo em Configurações / Firestore
    const sourceList =
      insurers.length > 0
        ? insurers
        : DEFAULT_INSURERS_SEED.map((s) => ({
            id: s.id,
            name: s.name,
            entity_type: s.entity_type,
            phone: '',
            notes: '',
            active: true,
            sort_order: s.sort_order,
          }));

    for (const ins of sourceList) {
      if (!ins.name?.trim()) continue;
      const key = normalizeInsurerNameKey(ins.name);
      if (byKey.has(key)) continue;
      byKey.set(key, {
        id: ins.id,
        name: ins.name.trim(),
        entity_type: sanitizeInsurerEntityType(ins.entity_type, ins.name),
        sort_order: ins.sort_order ?? 999,
        active: ins.active !== false,
      });
    }

    // Preserva visibilidade de qualquer logo já salva na nuvem mesmo se o nome mudou
    for (const logoRec of Object.values(effectiveLogosById)) {
      const key = normalizeInsurerNameKey(logoRec.insurer_name);
      if (!key || byKey.has(key)) continue;
      const canonical = resolveCanonicalInsurerId(logoRec.insurer_name);
      const alreadyMatched = Array.from(byKey.values()).some(
        (existing) =>
          (canonical && resolveCanonicalInsurerId(existing.name) === canonical) ||
          findLogoForInsurerName({ [logoRec.logoId]: logoRec }, existing.name) !== null
      );
      if (alreadyMatched) continue;
      byKey.set(key, {
        id: logoRec.logoId,
        name: logoRec.insurer_name,
        entity_type: sanitizeInsurerEntityType(logoRec.entity_type, logoRec.insurer_name),
        sort_order: 999,
        active: true,
      });
    }

    return Array.from(byKey.values()).sort((a, b) => {
      if (a.entity_type !== b.entity_type) {
        return a.entity_type === 'Associação' ? -1 : 1;
      }
      return a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR');
    });
  }, [insurers, effectiveLogosById]);

  const counts = useMemo(() => {
    let assoc = 0;
    let seg = 0;
    let withLogo = 0;
    for (const item of catalogItems) {
      if (item.entity_type === 'Associação') assoc += 1;
      else seg += 1;
      if (findLogoForInsurerName(effectiveLogosById, item.name)) withLogo += 1;
    }
    return { assoc, seg, total: catalogItems.length, withLogo };
  }, [catalogItems, effectiveLogosById]);

  const visibleItems = useMemo(() => {
    if (filterType === 'ALL') return catalogItems;
    return catalogItems.filter((item) => item.entity_type === filterType);
  }, [catalogItems, filterType]);

  const unlinkedNames = useMemo(
    () => findUnlinkedMicroworkNames(orders, bindings, insurers),
    [bindings, insurers, orders]
  );

  const visibleBindingItems = useMemo(() => {
    const q = bindingSearch.trim().toLowerCase();
    if (!q) return catalogItems;
    return catalogItems.filter((item) => {
      const b = bindings.find(
        (x) =>
          x.insurerId === item.id ||
          x.bindingId === sanitizeBindingId(item.id) ||
          x.insurerName.toLowerCase() === item.name.toLowerCase()
      );
      const haystack = [
        item.name,
        ...(b?.legalNames || []),
        ...(b?.aliases || []),
        ...(b?.tradeNames || []),
        ...(b?.cnpjs || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [bindingSearch, bindings, catalogItems]);

  if (!open) return null;

  const actorObj = {
    uid: actorUid || 'gestor',
    name: actorName || 'Gestor',
    email: actorEmail || '',
  };

  const openBindingEditor = (item: { id: string; name: string }) => {
    const existing = bindings.find(
      (b) =>
        b.insurerId === item.id ||
        b.bindingId === sanitizeBindingId(item.id) ||
        b.insurerName.toLowerCase() === item.name.toLowerCase()
    );
    setEditingBindingId(item.id);
    setDraftLegalNames((existing?.legalNames || []).join('\n'));
    setDraftAliases((existing?.aliases || []).join('\n'));
    setDraftTradeNames((existing?.tradeNames || [item.name]).join('\n'));
    setDraftCnpjs((existing?.cnpjs || []).map((c) => formatCnpj(c)).join('\n'));
  };

  const handleSaveBindingEditor = async (item: { id: string; name: string }) => {
    setSavingBinding(true);
    try {
      const splitLines = (raw: string) =>
        raw
          .split(/[\n;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
      const cnpjs = draftCnpjs
        .split(/[\n;,]+/)
        .map((s) => normalizeCnpj(s))
        .filter(Boolean);
      const res = await upsertInsurerBinding({
        insurerId: item.id,
        insurerName: item.name,
        legalNames: splitLines(draftLegalNames),
        aliases: splitLines(draftAliases),
        tradeNames: splitLines(draftTradeNames),
        cnpjs,
        source: 'manual',
        actor: actorObj,
      });
      onBindingChanged?.(res.binding);
      setEditingBindingId(null);
      onToast?.(
        res.synced
          ? `Vínculos de ${item.name} salvos na nuvem!`
          : `Vínculos de ${item.name} salvos localmente (pendente de sincronização).`,
        res.synced ? 'success' : 'info'
      );
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Erro ao salvar vínculos.', 'error');
    } finally {
      setSavingBinding(false);
    }
  };

  const handleQuickLinkUnlinked = async (rawName: string, sampleCnpj?: string) => {
    const target = catalogItems.find((i) => i.id === linkingTargetId);
    if (!target) {
      onToast?.('Escolha uma seguradora ou associação existente.', 'error');
      return;
    }
    setSavingBinding(true);
    try {
      const res = await linkMicroworkNameToInsurer({
        insurerId: target.id,
        insurerName: target.name,
        rawName,
        cnpj: sampleCnpj,
        source: 'manual',
        actor: actorObj,
      });
      onBindingChanged?.(res.binding);
      setLinkingRawName(null);
      setLinkingTargetId('');
      onToast?.(
        res.synced
          ? `"${rawName}" vinculado a ${target.name} na nuvem.`
          : `"${rawName}" vinculado localmente a ${target.name} (pendente de sincronização).`,
        res.synced ? 'success' : 'info'
      );
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Erro ao vincular nome.', 'error');
    } finally {
      setSavingBinding(false);
    }
  };

  const triggerUpload = (name: string, entityType: InsurerEntityType) => {
    setPendingUpload({ name, entityType });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = pendingUpload;
    setPendingUpload(null);
    if (!file || !target) return;

    setBusyKey(target.name);
    try {
      const res = await saveSeguradoraLogo({
        insurerName: target.name,
        entityType: target.entityType,
        file,
        actorUid,
        actorName,
        actorEmail,
        actorRole,
      });
      if (!res.ok || !res.record) {
        onToast?.(res.error || 'Falha ao enviar logo.', 'error');
        return;
      }
      onLogosChanged({
        ...logosById,
        [res.record.logoId]: res.record,
      });
      if (res.pendingSync) {
        onToast?.(
          res.pendingReason ||
            `Logo de ${target.name} salva no cache local (pendente de sincronização).`,
          'info'
        );
      } else {
        onToast?.(`Logo de ${target.name} salva na nuvem e no cache local!`, 'success');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveLogo = async (name: string) => {
    const existing = findLogoForInsurerName(logosById, name);
    if (!existing) return;
    setBusyKey(name);
    try {
      const res = await removeSeguradoraLogo(name, {
        actorUid,
        actorName,
        actorEmail,
        actorRole,
        existingRecord: existing,
      });
      if (!res.ok) {
        onToast?.(res.error || 'Falha ao remover logo.', 'error');
        return;
      }
      const next = { ...logosById };
      delete next[existing.logoId];
      onLogosChanged(next);
      if (res.pendingSync) {
        onToast?.(
          res.pendingReason ||
            `Remoção de ${name} salva no cache local (pendente de sincronização).`,
          'info'
        );
      } else {
        onToast?.(`Logo de ${name} removida.`, 'info');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const cloudUnavailable =
    logosCloudStatus === 'quota' ||
    logosCloudStatus === 'offline' ||
    logosCloudStatus === 'error';

  const queuedLogoMutations = listOfflineMutations({ entityTypes: ['seguradora_logo'] });
  const pendingLocalLogosCount = Math.max(
    queuedLogoMutations.length,
    Object.values(logosById).filter((rec) => rec.pendingSync).length
  );

  const handleSyncNow = async () => {
    if (!onSyncPendingLogos) return;
    setSyncingPending(true);
    try {
      await onSyncPendingLogos();
    } finally {
      setSyncingPending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="glass-card max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border p-5 sm:p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />

        <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3">
          <div>
            <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
              <Building2 className="h-5 w-5 text-brand-text" />
              Logos de Associações e Seguradoras
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Envie logos oficiais (PNG, JPG, WebP ou SVG) salvas no Firebase e usadas automaticamente no Termo de Liberação.
              Empresas sem logo exibem o nome de forma limpa no termo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar logos"
            className="cursor-pointer rounded-lg p-1.5 text-ink-muted hover:bg-surface-neutral hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('logos')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 transition-colors ${
                activeTab === 'logos'
                  ? 'border-brand/40 bg-brand-soft text-brand-text'
                  : 'border-border bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Logos ({counts.withLogo}/{counts.total})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('vinculos')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 transition-colors ${
                activeTab === 'vinculos'
                  ? 'border-brand/40 bg-brand-soft text-brand-text'
                  : 'border-border bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              Vínculos Razão Social &amp; CNPJ
              {unlinkedNames.length > 0 && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                  {unlinkedNames.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {activeTab === 'logos' && (
          <>
            {(cloudUnavailable || pendingLocalLogosCount > 0 || logosLastSyncedAt) && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  cloudUnavailable || pendingLocalLogosCount > 0
                    ? 'border-amber-300 bg-amber-50/85 text-amber-950'
                    : 'border-emerald-300/70 bg-emerald-50/75 text-emerald-950'
                }`}
              >
                <div className="flex items-center gap-2">
                  {cloudUnavailable ? (
                    <CloudOff className="h-4 w-4 shrink-0 text-amber-700" />
                  ) : pendingLocalLogosCount > 0 ? (
                    <HardDrive className="h-4 w-4 shrink-0 text-amber-700" />
                  ) : (
                    <Cloud className="h-4 w-4 shrink-0 text-emerald-700" />
                  )}
                  <div>
                    <p className="font-bold">
                      {logosCloudStatus === 'quota'
                        ? 'Cota do Firestore indisponível — exibindo logos do cache local deste navegador'
                        : logosCloudStatus === 'offline'
                          ? 'Firebase desconectado/offline — exibindo logos do cache local deste navegador'
                          : logosCloudStatus === 'error'
                            ? 'Falha temporária na nuvem — exibindo logos do cache local'
                            : pendingLocalLogosCount > 0
                              ? `${pendingLocalLogosCount} alteração(ões) de logo pendente(s) de sincronização`
                              : 'Logos sincronizadas com a nuvem e armazenadas em cache local'}
                    </p>
                    {(pendingLocalLogosCount > 0 || logosSyncError) && (
                      <p className="text-[11px] opacity-85">
                        {pendingLocalLogosCount > 0
                          ? 'As alterações já estão salvas no cache local deste computador e serão enviadas assim que o Firebase estiver disponível.'
                          : logosSyncError}
                      </p>
                    )}
                  </div>
                </div>
                {pendingLocalLogosCount > 0 && onSyncPendingLogos && (
                  <button
                    type="button"
                    disabled={syncingPending}
                    onClick={() => void handleSyncNow()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncingPending ? 'animate-spin' : ''}`} />
                    {syncingPending ? 'Sincronizando...' : 'Sincronizar agora'}
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setFilterType('ALL')}
              className={`cursor-pointer rounded-full border px-3 py-1 transition-colors ${
                filterType === 'ALL'
                  ? 'border-brand/40 bg-brand-soft text-brand-text'
                  : 'border-border bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              Todas ({counts.total})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('Associação')}
              className={`cursor-pointer rounded-full border px-3 py-1 transition-colors ${
                filterType === 'Associação'
                  ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-border bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              Associações ({counts.assoc})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('Seguradora')}
              className={`cursor-pointer rounded-full border px-3 py-1 transition-colors ${
                filterType === 'Seguradora'
                  ? 'border-violet-400 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                  : 'border-border bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              Seguradoras ({counts.seg})
            </button>
          </div>
          <span className="text-[11px] font-semibold text-ink-muted tabular-nums">
            {counts.withLogo} de {counts.total} com logo disponível
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => {
            const logo = findLogoForInsurerName(effectiveLogosById, item.name);
            const isBusy = busyKey === item.name;
            const isGeneric =
              normalizeInsurerNameKey(item.name) === 'outras seguradoras';
            const isPendingOfficial =
              item.id === 'protemax' || item.id === 'sompo-seguros';

            const isOfficialSeed = isSeededOfficialLogoRecord(logo);
            const statusBadge = logo?.pendingSync
              ? {
                  label: 'Pendente de sincronização',
                  cls: 'border-amber-300 bg-amber-500/15 text-amber-800 dark:text-amber-200',
                }
              : isOfficialSeed
                ? {
                    label: 'Logo oficial (padrão)',
                    cls: 'border-emerald-300 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                  }
                : logo && !cloudUnavailable && logo.cacheSource !== 'local'
                  ? {
                      label: 'Logo na nuvem',
                      cls: 'border-emerald-300 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                    }
                  : logo
                    ? {
                        label: 'Logo em cache local',
                        cls: 'border-sky-300 bg-sky-500/10 text-sky-700 dark:text-sky-300',
                      }
                    : isPendingOfficial
                      ? {
                          label: 'Logo oficial pendente',
                          cls: 'border-amber-300 bg-amber-500/10 text-amber-800 dark:text-amber-200',
                        }
                      : cloudUnavailable
                        ? {
                            label: 'Nuvem indisponível',
                            cls: 'border-amber-300/70 bg-amber-500/10 text-amber-800 dark:text-amber-200',
                          }
                        : {
                            label: 'Sem logo',
                            cls: 'border-border bg-surface-neutral text-ink-muted',
                          };

            return (
              <div
                key={`${item.entity_type}-${item.id}`}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-ink">{item.name}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            item.entity_type === 'Associação'
                              ? 'border-sky-300/70 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                              : 'border-violet-300/70 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                          }`}
                        >
                          {item.entity_type}
                        </span>
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadge.cls}`}
                        >
                          {statusBadge.label}
                        </span>
                        {!item.active && (
                          <span className="inline-block rounded-full border border-border bg-surface-neutral px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                            Inativa
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <LogoPreviewThumb
                    logo={logo}
                    name={item.name}
                    isGeneric={isGeneric}
                    isPendingOfficial={isPendingOfficial}
                    cloudUnavailable={cloudUnavailable}
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => triggerUpload(item.name, item.entity_type)}
                    className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] font-bold text-ink transition-colors hover:border-brand/50 hover:text-brand-text disabled:opacity-50"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5" />
                    )}
                    {logo ? 'Alterar logo' : 'Enviar logo'}
                  </button>
                  {logo && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRemoveLogo(item.name)}
                      title={`Remover logo de ${item.name}`}
                      aria-label={`Remover logo de ${item.name}`}
                      className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-border bg-surface p-1.5 text-ink-muted hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
          </>
        )}

        {activeTab === 'vinculos' && (
          <div className="space-y-4">
            {unlinkedNames.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/75 p-4 space-y-2.5 text-amber-950">
                <div>
                  <h4 className="text-xs font-bold">
                    Nomes do Microwork sem vínculo ({unlinkedNames.length})
                  </h4>
                  <p className="text-[11px] text-amber-900">
                    Vincule estes nomes a uma seguradora/associação existente ou crie um novo cadastro para que o Termo de Liberação encontre a logo automaticamente.
                  </p>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {unlinkedNames.map((entry) => (
                    <div
                      key={entry.normalizedName}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 break-words">{entry.rawName}</p>
                        <p className="text-[11px] text-slate-600 tabular-nums">
                          {entry.orderCount} O.S. ({entry.rowCount} linha{entry.rowCount > 1 ? 's' : ''})
                          {entry.sampleCnpj
                            ? ` • CNPJ: ${formatCnpj(entry.sampleCnpj)}`
                            : ' • CNPJ não disponível na tela/arquivo'}
                        </p>
                        {entry.pendingReason && (
                          <p className="mt-1 text-[11px] font-medium text-amber-800">
                            {entry.pendingReason}
                          </p>
                        )}
                      </div>
                      {linkingRawName === entry.rawName ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={linkingTargetId}
                            onChange={(e) => setLinkingTargetId(e.target.value)}
                            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                          >
                            <option value="">Selecionar entidade...</option>
                            {catalogItems.map((ci) => (
                              <option key={ci.id} value={ci.id}>
                                {ci.name} ({ci.entity_type})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={savingBinding || !linkingTargetId}
                            onClick={() => void handleQuickLinkUnlinked(entry.rawName, entry.sampleCnpj)}
                            className="h-8 cursor-pointer rounded-lg bg-slate-900 px-3 text-[11px] font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            Salvar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setLinkingRawName(null);
                              setLinkingTargetId('');
                            }}
                            className="h-8 cursor-pointer rounded-lg border border-slate-300 px-2.5 text-[11px] font-semibold text-slate-700"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setLinkingRawName(entry.rawName);
                              setLinkingTargetId('');
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-200"
                          >
                            <Link2 className="h-3 w-3" />
                            Vincular existente
                          </button>
                          {onCreateInsurer && (
                            <button
                              type="button"
                              onClick={() => void onCreateInsurer(entry.rawName, 'Associação')}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                            >
                              <Plus className="h-3 w-3" />
                              Criar cadastro
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={bindingSearch}
                onChange={(e) => setBindingSearch(e.target.value)}
                placeholder="Filtrar vínculos por nome fantasia, razão social ou CNPJ..."
                className="w-full rounded-xl border border-border bg-card pl-8 pr-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
              />
            </div>

            <div className="space-y-2.5">
              {visibleBindingItems.map((item) => {
                const binding = bindings.find(
                  (b) =>
                    b.insurerId === item.id ||
                    b.bindingId === sanitizeBindingId(item.id) ||
                    b.insurerName.toLowerCase() === item.name.toLowerCase()
                );
                const isEditing = editingBindingId === item.id;
                return (
                  <div
                    key={`binding-${item.id}`}
                    className="rounded-xl border border-border bg-card p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-ink">
                          {item.name}{' '}
                          <span className="font-normal text-ink-muted">({item.entity_type})</span>
                        </p>
                        {!isEditing && (
                          <div className="mt-1 space-y-0.5 text-[11px] text-ink-muted">
                            <p>
                              <strong>Razão social:</strong>{' '}
                              {(binding?.legalNames || []).join(' • ') || '—'}
                            </p>
                            <p>
                              <strong>Nomes Microwork:</strong>{' '}
                              {(binding?.aliases || []).join(' • ') || '—'}
                            </p>
                            <p>
                              <strong>CNPJ(s):</strong>{' '}
                              {(binding?.cnpjs || []).map((c) => formatCnpj(c)).join(' • ') || '—'}
                            </p>
                          </div>
                        )}
                      </div>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => openBindingEditor(item)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-bold text-ink hover:border-brand/50"
                        >
                          <Link2 className="h-3 w-3" />
                          Editar vínculos
                        </button>
                      )}
                    </div>

                    {isEditing && (
                      <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-border/60 sm:grid-cols-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-ink-muted">
                            Razão Social (1 por linha)
                          </label>
                          <textarea
                            rows={2}
                            value={draftLegalNames}
                            onChange={(e) => setDraftLegalNames(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-border bg-surface p-2 text-xs text-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-ink-muted">
                            Nomes no Microwork / Aliases (1 por linha)
                          </label>
                          <textarea
                            rows={2}
                            value={draftAliases}
                            onChange={(e) => setDraftAliases(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-border bg-surface p-2 text-xs text-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-ink-muted">
                            Nome Fantasia (1 por linha)
                          </label>
                          <textarea
                            rows={2}
                            value={draftTradeNames}
                            onChange={(e) => setDraftTradeNames(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-border bg-surface p-2 text-xs text-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-ink-muted">
                            CNPJ(s) (1 por linha, opcional)
                          </label>
                          <textarea
                            rows={2}
                            value={draftCnpjs}
                            onChange={(e) => setDraftCnpjs(e.target.value)}
                            placeholder="00.000.000/0000-00"
                            className="mt-1 w-full rounded-lg border border-border bg-surface p-2 font-mono text-xs text-ink"
                          />
                        </div>
                        <div className="sm:col-span-2 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingBindingId(null)}
                            className="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={savingBinding}
                            onClick={() => void handleSaveBindingEditor(item)}
                            className="cursor-pointer rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-50"
                          >
                            {savingBinding ? 'Salvando...' : 'Salvar vínculos'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
