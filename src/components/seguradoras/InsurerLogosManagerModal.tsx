import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import type { InsurerCompany, InsurerEntityType, SeguradoraLogoRecord } from '../../types';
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
} from '../../lib/seguradorasLogosSync';

interface InsurerLogosManagerModalProps {
  open: boolean;
  onClose: () => void;
  insurers: InsurerCompany[];
  logosById: Record<string, SeguradoraLogoRecord>;
  linkedInsurerKeys?: Set<string>;
  actorName?: string | null;
  onLogosChanged: (nextMap: Record<string, SeguradoraLogoRecord>) => void;
  onToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function LogoPreviewThumb({
  logo,
  name,
  isGeneric,
}: {
  logo: SeguradoraLogoRecord | null;
  name: string;
  isGeneric: boolean;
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
          {isGeneric ? 'Opção genérica (logo opcional)' : 'Sem logo cadastrada'}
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
  linkedInsurerKeys,
  actorName,
  onLogosChanged,
  onToast,
}: InsurerLogosManagerModalProps) {
  const [filterType, setFilterType] = useState<'ALL' | InsurerEntityType>('ALL');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{
    name: string;
    entityType: InsurerEntityType;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    for (const logoRec of Object.values(logosById)) {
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
  }, [insurers, logosById]);

  const counts = useMemo(() => {
    let assoc = 0;
    let seg = 0;
    let withLogo = 0;
    for (const item of catalogItems) {
      if (item.entity_type === 'Associação') assoc += 1;
      else seg += 1;
      if (findLogoForInsurerName(logosById, item.name)) withLogo += 1;
    }
    return { assoc, seg, total: catalogItems.length, withLogo };
  }, [catalogItems, logosById]);

  const visibleItems = useMemo(() => {
    if (filterType === 'ALL') return catalogItems;
    return catalogItems.filter((item) => item.entity_type === filterType);
  }, [catalogItems, filterType]);

  if (!open) return null;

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
        actorName,
      });
      if (!res.ok || !res.record) {
        onToast?.(res.error || 'Falha ao enviar logo.', 'error');
        return;
      }
      onLogosChanged({
        ...logosById,
        [res.record.logoId]: res.record,
      });
      onToast?.(`Logo de ${target.name} salva na nuvem!`, 'success');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveLogo = async (name: string) => {
    const existing = findLogoForInsurerName(logosById, name);
    if (!existing) return;
    setBusyKey(name);
    try {
      const res = await removeSeguradoraLogo(name);
      if (!res.ok) {
        onToast?.(res.error || 'Falha ao remover logo.', 'error');
        return;
      }
      const next = { ...logosById };
      delete next[existing.logoId];
      onLogosChanged(next);
      onToast?.(`Logo de ${name} removida.`, 'info');
    } finally {
      setBusyKey(null);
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
            {counts.withLogo} de {counts.total} com logo cadastrada
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => {
            const logo = findLogoForInsurerName(logosById, item.name);
            const isBusy = busyKey === item.name;
            const isGeneric =
              normalizeInsurerNameKey(item.name) === 'outras seguradoras';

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
      </div>
    </div>
  );
}
