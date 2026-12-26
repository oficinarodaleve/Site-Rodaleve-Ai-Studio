import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Droplets,
  Info,
  Save,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  MotoModel,
  OilSaleMode,
  Part,
  RevisionPart,
  RevisionTab,
  RevisionTmo,
} from '../../types';
import { adminFetch } from '../../utils/adminAuth';
import { resolveOffRoadModelLocalImage } from '../../utils/mediaUrl';
import { sortModelsByDisplacement } from '../../utils/modelOrder';
import {
  FREE_LABOR_MAX_REVISION,
  calculateOilItemLine,
  defaultFreeFirstTwoLaborForModel,
  formatBRL,
  formatLitersPT,
  formatPartCodeDisplay,
  isEngineOilPart,
  isFreeLaborRevision,
  isUnderConsultation,
  normalizeLaborPrice,
  normalizeOilLiters,
  normalizeOilSaleMode,
  normalizeTmoHours,
} from '../../utils/pricing';

interface TabLaborProps {
  models: MotoModel[];
  revisionTabs?: RevisionTab[];
  revisionTmo?: RevisionTmo[];
  parts?: Part[];
  revisionParts?: RevisionPart[];
  onSaved: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
  autoSaveEnabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onAutoSaveStart?: () => void;
  onAutoSaveComplete?: () => void;
  onAutoSaveError?: (msg?: string) => void;
}

function formatMoneyInput(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '';
  return Number(value).toFixed(2).replace('.', ',');
}

function parseMoneyInput(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  const cleaned = trimmed.replace(/[R$\s]/gi, '');
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return { valid: false, value: null };
  return { valid: true, value: Number(num.toFixed(2)) };
}

function formatLitersInput(value: number | null | undefined): string {
  const norm = normalizeOilLiters(value);
  if (norm === null) return '';
  return norm.toString().replace('.', ',');
}

function parseLitersInput(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  const num = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0 || num > 50) return { valid: false, value: null };
  return { valid: true, value: Number(num.toFixed(3)) };
}

function formatTmoInput(hours: number | null | undefined): string {
  const norm = normalizeTmoHours(hours);
  if (norm === null) return '';
  return norm.toString().replace('.', ',');
}

function parseTmoInput(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  const cleaned = trimmed.replace(/\s*h$/i, '').replace(',', '.');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return { valid: false, value: null };
  return { valid: true, value: Number(Math.min(999, num).toFixed(2)) };
}

function isMultiLiterPackPart(part: Part): boolean {
  if (part.unit !== 'UN') return false;
  const match = /(\d+(?:[.,]\d+)?)\s*l\b/i.exec(part.description || '');
  if (!match) return false;
  const parsed = Number(match[1].replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 1.05;
}

function getOilUnitLabel(part: Part | undefined): string {
  if (!part) return 'R$';
  if (part.unit === 'ML') return 'R$ / 100 ml';
  if (isMultiLiterPackPart(part)) return 'R$ / embalagem';
  if (part.unit === 'L') return 'R$ / litro';
  return 'R$ / frasco 1L';
}

function getOilRevisionQuantity(
  part: Part,
  oilLiters: number | null,
  oilSaleMode: OilSaleMode
): number {
  const effective = oilLiters !== null && oilLiters > 0 ? oilLiters : 1;
  if (part.unit === 'ML') {
    return Math.max(1, Math.round(effective * 1000));
  }
  if (isMultiLiterPackPart(part)) {
    return 1;
  }
  if (oilSaleMode === 'closed_bottle_1l') {
    return Math.max(1, Math.ceil(Number((effective - 1e-9).toFixed(6))));
  }
  return Number(effective.toFixed(3));
}

export function TabLabor({
  models,
  revisionTabs = [],
  revisionTmo = [],
  parts = [],
  revisionParts = [],
  onSaved,
  onToast,
  onDirtyChange,
  onAutoSaveStart,
  onAutoSaveComplete,
  onAutoSaveError,
}: TabLaborProps) {
  const orderedModels = useMemo(() => sortModelsByDisplacement(models), [models]);

  const orderedRevisionNumbers = useMemo(() => {
    if (revisionTabs.length > 0) {
      return [...revisionTabs]
        .sort((a, b) => a.revision_number - b.revision_number)
        .map((t) => t.revision_number);
    }
    return [1, 2, 3, 4, 5, 6, 7];
  }, [revisionTabs]);

  const partsMap = useMemo(() => {
    const map: Record<string, Part> = {};
    for (const p of parts) {
      map[p.code] = p;
    }
    return map;
  }, [parts]);

  const engineOilParts = useMemo(
    () =>
      parts
        .filter((p) => isEngineOilPart(p))
        .sort((a, b) => a.description.localeCompare(b.description, 'pt-BR')),
    [parts]
  );

  const savedTmoMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of revisionTmo) {
      map[`${row.model_id}_${row.revision_number}`] = Number(row.tmo_hours);
    }
    return map;
  }, [revisionTmo]);

  // Selected model state
  const [selectedModelId, setSelectedModelId] = useState<number>(
    () => orderedModels[0]?.id ?? 0
  );
  const [manualOilEnabledByModel, setManualOilEnabledByModel] = useState<
    Record<number, boolean>
  >({});

  // Drafts for selected model
  const [laborDraft, setLaborDraft] = useState('');
  const [freeFirstTwoDraft, setFreeFirstTwoDraft] = useState(true);
  const [oilLitersDraft, setOilLitersDraft] = useState('');
  const [oilSaleModeDraft, setOilSaleModeDraft] = useState<OilSaleMode>('exact');
  const [primaryOilCodeDraft, setPrimaryOilCodeDraft] = useState('');
  const [oilPriceDraft, setOilPriceDraft] = useState('');
  const [revOilCodeDrafts, setRevOilCodeDrafts] = useState<Record<number, string>>({});
  const [tmoDrafts, setTmoDrafts] = useState<Record<number, string>>({});

  const [saving, setSaving] = useState(false);
  const [clearingLabor, setClearingLabor] = useState(false);
  const [isOverviewOpen, setIsOverviewOpen] = useState(false);
  const [overviewSearch, setOverviewSearch] = useState('');

  // Keep selected model valid when list updates
  useEffect(() => {
    if (orderedModels.length === 0) return;
    if (!orderedModels.some((m) => m.id === selectedModelId)) {
      setSelectedModelId(orderedModels[0].id);
    }
  }, [orderedModels, selectedModelId]);

  const selectedModel = useMemo(
    () => orderedModels.find((m) => m.id === selectedModelId) ?? orderedModels[0] ?? null,
    [orderedModels, selectedModelId]
  );

  // Saved oil part link per revision for selected model
  const savedModelOilByRev = useMemo(() => {
    const map: Record<number, RevisionPart | null> = {};
    if (!selectedModel) return map;
    for (const revNum of orderedRevisionNumbers) {
      const matching = revisionParts.filter(
        (rp) => rp.model_id === selectedModel.id && rp.revision_number === revNum
      );
      const oilRow =
        matching.find((rp) => {
          const part = partsMap[rp.part_code];
          return part && !part.is_optional && isEngineOilPart(part);
        }) ||
        matching.find((rp) => isEngineOilPart(partsMap[rp.part_code])) ||
        null;
      map[revNum] = oilRow;
    }
    return map;
  }, [selectedModel, orderedRevisionNumbers, revisionParts, partsMap]);

  const savedPrimaryOilCode = useMemo(() => {
    const counts = new Map<string, number>();
    for (const revNum of orderedRevisionNumbers) {
      const row = savedModelOilByRev[revNum];
      if (!row?.part_code) continue;
      counts.set(row.part_code, (counts.get(row.part_code) ?? 0) + 1);
    }
    let bestCode = '';
    let bestCount = 0;
    for (const [code, count] of counts.entries()) {
      if (count > bestCount) {
        bestCode = code;
        bestCount = count;
      }
    }
    return bestCode;
  }, [orderedRevisionNumbers, savedModelOilByRev]);

  const hasSavedOilLink = Boolean(savedPrimaryOilCode);

  const isSelectedConsultationWithoutOil = useMemo(() => {
    if (!selectedModel) return false;
    const savedLiters = normalizeOilLiters(selectedModel.oil_liters);
    if (hasSavedOilLink || savedLiters !== null) return false;
    return (
      selectedModel.segment_slug === 'off_road' ||
      isUnderConsultation(selectedModel, revisionParts, revisionTmo, partsMap)
    );
  }, [selectedModel, hasSavedOilLink, revisionParts, revisionTmo, partsMap]);

  const showOilFields =
    !isSelectedConsultationWithoutOil ||
    Boolean(selectedModel && manualOilEnabledByModel[selectedModel.id]);

  // Reset drafts whenever the selected model or persisted data changes
  useEffect(() => {
    if (!selectedModel) return;
    setLaborDraft(formatMoneyInput(normalizeLaborPrice(selectedModel.labor_price)));
    setFreeFirstTwoDraft(
      selectedModel.free_first_two_labor !== undefined
        ? Boolean(selectedModel.free_first_two_labor)
        : defaultFreeFirstTwoLaborForModel(selectedModel.name)
    );
    setOilLitersDraft(formatLitersInput(selectedModel.oil_liters));
    setOilSaleModeDraft(normalizeOilSaleMode(selectedModel.oil_sale_mode));
    setPrimaryOilCodeDraft(savedPrimaryOilCode);

    const nextRevOil: Record<number, string> = {};
    const nextTmo: Record<number, string> = {};
    for (const revNum of orderedRevisionNumbers) {
      nextRevOil[revNum] = savedModelOilByRev[revNum]?.part_code || '';
      nextTmo[revNum] = formatTmoInput(savedTmoMap[`${selectedModel.id}_${revNum}`]);
    }
    setRevOilCodeDrafts(nextRevOil);
    setTmoDrafts(nextTmo);
  }, [
    selectedModel,
    orderedRevisionNumbers,
    savedPrimaryOilCode,
    savedModelOilByRev,
    savedTmoMap,
  ]);

  // Keep oil price input synced with the currently selected primary oil part
  const selectedOilPart = primaryOilCodeDraft ? partsMap[primaryOilCodeDraft] : undefined;
  useEffect(() => {
    if (!selectedOilPart) {
      setOilPriceDraft('');
      return;
    }
    setOilPriceDraft(formatMoneyInput(selectedOilPart.price));
  }, [selectedOilPart]);

  // Validations
  const parsedLabor = useMemo(() => parseMoneyInput(laborDraft), [laborDraft]);
  const parsedOilLiters = useMemo(() => parseLitersInput(oilLitersDraft), [oilLitersDraft]);
  const parsedOilPrice = useMemo(() => parseMoneyInput(oilPriceDraft), [oilPriceDraft]);

  // Dirty checks
  const modelOilDirty = useMemo(() => {
    if (!selectedModel) return false;
    const savedLiters = normalizeOilLiters(selectedModel.oil_liters);
    const savedMode = normalizeOilSaleMode(selectedModel.oil_sale_mode);
    return (
      !parsedOilLiters.valid ||
      parsedOilLiters.value !== savedLiters ||
      oilSaleModeDraft !== savedMode
    );
  }, [selectedModel, parsedOilLiters, oilSaleModeDraft]);

  const laborDirty = useMemo(() => {
    if (!selectedModel) return false;
    const savedLabor = normalizeLaborPrice(selectedModel.labor_price);
    return !parsedLabor.valid || parsedLabor.value !== savedLabor;
  }, [selectedModel, parsedLabor]);

  const savedFreeFirstTwo = useMemo(() => {
    if (!selectedModel) return true;
    return selectedModel.free_first_two_labor !== undefined
      ? Boolean(selectedModel.free_first_two_labor)
      : defaultFreeFirstTwoLaborForModel(selectedModel.name);
  }, [selectedModel]);

  const freeFirstTwoDirty = useMemo(() => {
    if (!selectedModel) return false;
    return freeFirstTwoDraft !== savedFreeFirstTwo;
  }, [selectedModel, freeFirstTwoDraft, savedFreeFirstTwo]);

  const oilPriceDirty = useMemo(() => {
    if (!selectedOilPart) return false;
    if (!parsedOilPrice.valid) return true;
    if (parsedOilPrice.value === null) return false;
    return Math.abs(parsedOilPrice.value - Number(selectedOilPart.price)) > 0.0001;
  }, [selectedOilPart, parsedOilPrice]);

  const dirtyOilRevNumbers = useMemo(() => {
    if (!selectedModel) return [];
    const dirty: number[] = [];
    for (const revNum of orderedRevisionNumbers) {
      const origCode = savedModelOilByRev[revNum]?.part_code || '';
      const nextCode = revOilCodeDrafts[revNum] || '';
      if (origCode !== nextCode) {
        dirty.push(revNum);
        continue;
      }
      // If oil liters or sale mode changed on a revision with linked oil, sync its revision_parts qty
      if (nextCode && modelOilDirty && parsedOilLiters.valid) {
        const part = partsMap[nextCode];
        const origQty = savedModelOilByRev[revNum]?.quantity;
        if (part && origQty !== undefined) {
          const nextQty = getOilRevisionQuantity(
            part,
            parsedOilLiters.value,
            oilSaleModeDraft
          );
          if (Math.abs(nextQty - Number(origQty)) > 0.0001) {
            dirty.push(revNum);
          }
        }
      }
    }
    return dirty;
  }, [
    selectedModel,
    orderedRevisionNumbers,
    savedModelOilByRev,
    revOilCodeDrafts,
    modelOilDirty,
    parsedOilLiters,
    oilSaleModeDraft,
    partsMap,
  ]);

  const dirtyTmoRevNumbers = useMemo(() => {
    if (!selectedModel) return [];
    const dirty: number[] = [];
    for (const revNum of orderedRevisionNumbers) {
      const savedVal = normalizeTmoHours(savedTmoMap[`${selectedModel.id}_${revNum}`]);
      const parsed = parseTmoInput(tmoDrafts[revNum] ?? '');
      if (!parsed.valid || parsed.value !== savedVal) {
        dirty.push(revNum);
      }
    }
    return dirty;
  }, [selectedModel, orderedRevisionNumbers, savedTmoMap, tmoDrafts]);

  const hasUnsavedChanges =
    modelOilDirty ||
    laborDirty ||
    freeFirstTwoDirty ||
    oilPriceDirty ||
    dirtyOilRevNumbers.length > 0 ||
    dirtyTmoRevNumbers.length > 0;

  useEffect(() => {
    onDirtyChange?.(hasUnsavedChanges);
  }, [hasUnsavedChanges, onDirtyChange]);

  const handlePrimaryOilTypeChange = (nextCode: string) => {
    setPrimaryOilCodeDraft(nextCode);
    setRevOilCodeDrafts((prev) => {
      const next = { ...prev };
      let updatedAny = false;
      for (const revNum of orderedRevisionNumbers) {
        if (prev[revNum] || savedModelOilByRev[revNum]) {
          next[revNum] = nextCode;
          updatedAny = true;
        }
      }
      // If model had no oil row yet and admin explicitly picked an oil, apply to all revisions
      if (!updatedAny && nextCode) {
        for (const revNum of orderedRevisionNumbers) {
          next[revNum] = nextCode;
        }
      }
      return next;
    });
  };

  // Preview oil calculation matching public simulator (exact or closed_bottle_1l)
  const effectivePreviewPart = useMemo(() => {
    if (!selectedOilPart) return undefined;
    const price =
      parsedOilPrice.valid && parsedOilPrice.value !== null
        ? parsedOilPrice.value
        : Number(selectedOilPart.price);
    return { ...selectedOilPart, price };
  }, [selectedOilPart, parsedOilPrice]);

  const oilPreview = useMemo(() => {
    if (!effectivePreviewPart) return null;
    const liters = parsedOilLiters.valid ? parsedOilLiters.value : null;
    const qty = getOilRevisionQuantity(effectivePreviewPart, liters, oilSaleModeDraft);
    return calculateOilItemLine(effectivePreviewPart, qty, liters, oilSaleModeDraft);
  }, [effectivePreviewPart, parsedOilLiters, oilSaleModeDraft]);

  const handleSaveSelectedModel = async () => {
    if (!selectedModel) return;
    if (!parsedLabor.valid) {
      onToast('error', 'Informe um valor de mão de obra válido (ex.: 180,00).');
      return;
    }
    if (!parsedOilLiters.valid) {
      onToast('error', 'Informe uma quantidade de óleo em litros válida (ex.: 1,5).');
      return;
    }
    if (selectedOilPart && oilPriceDirty && (!parsedOilPrice.valid || parsedOilPrice.value === null)) {
      onToast('error', 'Informe um preço válido para o óleo selecionado.');
      return;
    }
    for (const revNum of orderedRevisionNumbers) {
      if (!parseTmoInput(tmoDrafts[revNum] ?? '').valid) {
        onToast('error', `TMO inválido na ${revNum}ª revisão.`);
        return;
      }
    }

    setSaving(true);
    onAutoSaveStart?.();
    try {
      // 1) Update oil_liters & oil_sale_mode on model (preserving all other model fields)
      if (modelOilDirty) {
        const res = await adminFetch(`/api/admin/models/${selectedModel.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: selectedModel.name,
            segment_slug: selectedModel.segment_slug,
            image_url: selectedModel.image_url,
            modelo_3d_url: selectedModel.modelo_3d_url || '',
            imagens_360: selectedModel.imagens_360 || [],
            hidden: Boolean(selectedModel.hidden),
            oil_liters: parsedOilLiters.value,
            oil_sale_mode: oilSaleModeDraft,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erro ao salvar óleo do modelo.');
      }

      // 2) Update labor_price and free_first_two_labor on model
      if (laborDirty || freeFirstTwoDirty) {
        const res =
          parsedLabor.value === null && !freeFirstTwoDirty
            ? await adminFetch(`/api/admin/models/${selectedModel.id}/labor`, {
                method: 'DELETE',
              })
            : await adminFetch(`/api/admin/models/${selectedModel.id}/labor`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...(laborDirty ? { labor_price: parsedLabor.value } : {}),
                  free_first_two_labor: freeFirstTwoDraft,
                }),
              });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erro ao salvar mão de obra.');
      }

      // 3) Update real oil Part price in catalog (without duplicating part)
      if (selectedOilPart && oilPriceDirty && parsedOilPrice.value !== null) {
        const res = await adminFetch('/api/admin/parts/batch', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            changes: [
              {
                original_code: selectedOilPart.code,
                code: selectedOilPart.code,
                description: selectedOilPart.description,
                unit: selectedOilPart.unit,
                price: parsedOilPrice.value,
                mode: selectedOilPart.mode,
                is_optional: Boolean(selectedOilPart.is_optional),
                descricao_recomendacao: selectedOilPart.descricao_recomendacao || '',
              },
            ],
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erro ao atualizar preço do óleo.');
      }

      // 4) Update per-revision oil links / quantities (preserving all non-oil parts & TMO)
      for (const revNum of dirtyOilRevNumbers) {
        const nextOilCode = revOilCodeDrafts[revNum] || '';
        const existingRevRows = revisionParts.filter(
          (rp) => rp.model_id === selectedModel.id && rp.revision_number === revNum
        );
        const nonOilItems = existingRevRows
          .filter((rp) => !isEngineOilPart(partsMap[rp.part_code]))
          .map((rp) => ({ part_code: rp.part_code, quantity: rp.quantity }));

        const nextItems = [...nonOilItems];
        if (nextOilCode && partsMap[nextOilCode]) {
          const nextQty = getOilRevisionQuantity(
            partsMap[nextOilCode],
            parsedOilLiters.value,
            oilSaleModeDraft
          );
          nextItems.push({ part_code: nextOilCode, quantity: nextQty });
        }

        const parsedTmoForRev = parseTmoInput(tmoDrafts[revNum] ?? '');
        const res = await adminFetch(
          `/api/admin/revisions/${selectedModel.id}/${revNum}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              items: nextItems,
              tmo_hours: parsedTmoForRev.valid ? parsedTmoForRev.value : null,
            }),
          }
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || `Erro ao atualizar óleo da ${revNum}ª revisão.`);
        }
      }

      // 5) Save remaining dirty TMOs not already sent in step 4
      const tmoEntries = dirtyTmoRevNumbers
        .filter((revNum) => !dirtyOilRevNumbers.includes(revNum))
        .map((revNum) => ({
          model_id: selectedModel.id,
          revision_number: revNum,
          tmo_hours: parseTmoInput(tmoDrafts[revNum] ?? '').value,
        }));
      if (tmoEntries.length > 0) {
        const res = await adminFetch('/api/admin/tmo/batch', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entries: tmoEntries }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erro ao salvar TMOs.');
      }

      await onSaved();
      onAutoSaveComplete?.();
      onToast(
        'success',
        `Configurações de mão de obra, TMO e óleo de ${selectedModel.name} salvas.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar alterações.';
      onAutoSaveError?.(msg);
      onToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleClearLabor = async () => {
    if (!selectedModel) return;
    setClearingLabor(true);
    try {
      const res = await adminFetch(`/api/admin/models/${selectedModel.id}/labor`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Erro ao remover mão de obra.');
      setLaborDraft('');
      await onSaved();
      onToast('success', `Mão de obra removida de ${selectedModel.name}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao remover mão de obra.');
    } finally {
      setClearingLabor(false);
    }
  };

  const activeLaborCount = useMemo(
    () => models.filter((m) => normalizeLaborPrice(m.labor_price) !== null).length,
    [models]
  );

  const overviewModels = useMemo(() => {
    const q = overviewSearch.trim().toLowerCase();
    if (!q) return orderedModels;
    return orderedModels.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.segment_slug || '').toLowerCase().includes(q)
    );
  }, [orderedModels, overviewSearch]);

  const previewImgUrl = selectedModel
    ? resolveOffRoadModelLocalImage(selectedModel.name, selectedModel.image_url) ||
      selectedModel.image_url
    : '';

  const modelUsageCountForOil = useMemo(() => {
    if (!selectedOilPart) return 0;
    const modelIds = new Set<number>();
    for (const rp of revisionParts) {
      if (rp.part_code === selectedOilPart.code) {
        modelIds.add(rp.model_id);
      }
    }
    return modelIds.size;
  }, [selectedOilPart, revisionParts]);

  const activeLaborNumber =
    parsedLabor.valid && parsedLabor.value !== null ? parsedLabor.value : null;

  return (
    <div className="space-y-4">
      {/* Cabeçalho compacto + Seletor de moto (ordem de cilindrada) */}
      <div className="glass-card rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <Wrench className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold leading-tight text-ink sm:text-xl">
                Mão de Obra, TMO e Óleo
              </h1>
              <p className="text-xs text-ink-muted">
                Selecione a moto para ajustar óleo, TMO (1ª a 7ª) e mão de obra em um único painel.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-xl border border-border bg-surface-neutral px-3 py-1.5 text-[11px] font-bold text-ink tabular-nums">
              M.O.: {activeLaborCount}/{models.length}
            </span>
            <button
              type="button"
              disabled={saving || !hasUnsavedChanges || !selectedModel}
              onClick={() => void handleSaveSelectedModel()}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors disabled:opacity-45 ${
                hasUnsavedChanges
                  ? 'bg-brand text-on-brand hover:bg-brand-hover'
                  : 'bg-ink text-on-ink'
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              {saving
                ? 'Salvando...'
                : hasUnsavedChanges
                  ? 'Salvar alterações'
                  : 'Salvo'}
            </button>
          </div>
        </div>

        {/* Seletor da motocicleta */}
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface/70 p-3">
          <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white p-1">
            {previewImgUrl ? (
              <img
                src={previewImgUrl}
                alt={selectedModel?.name || 'Moto'}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain drop-shadow-[0_4px_6px_rgba(15,23,42,0.18)]"
              />
            ) : (
              <span className="text-[10px] font-bold text-ink-muted">Moto</span>
            )}
          </div>

          <label className="min-w-[200px] flex-1">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
              Motocicleta (ordem de cilindrada)
            </span>
            <select
              aria-label="Selecionar motocicleta"
              value={selectedModel?.id ?? 0}
              onChange={(e) => setSelectedModelId(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-ink focus:border-brand focus:outline-none"
            >
              {orderedModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.segment_slug === 'off_road' ? ' (Off Road)' : ''}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-wrap items-center gap-1.5">
            {isSelectedConsultationWithoutOil && (
              <span className="rounded-lg border border-border bg-surface-neutral px-2.5 py-1 text-[11px] font-bold text-ink-muted">
                Sob consulta · sem óleo
              </span>
            )}
            {hasUnsavedChanges && (
              <span className="rounded-lg border border-brand/30 bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand-text">
                Alterações pendentes
              </span>
            )}
          </div>
        </div>

        {/* Painel compacto: Óleo do motor + Mão de obra */}
        {selectedModel && (
          <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-12">
            {/* Bloco Óleo */}
            <div className="rounded-xl border border-border bg-surface/60 p-3.5 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-ink">
                  <Droplets className="h-4 w-4 text-brand-text" />
                  <span>Óleo do motor</span>
                </div>
                {oilPreview && showOilFields && (
                  <span className="rounded-lg bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand-text tabular-nums">
                    Prévia: {formatBRL(oilPreview.lineTotal)}
                    {oilPreview.oilMeta?.saleMode === 'closed_bottle_1l' &&
                      oilPreview.oilMeta.bottles > 0 &&
                      ` (${oilPreview.oilMeta.bottles} frasco${oilPreview.oilMeta.bottles > 1 ? 's' : ''} 1L${
                        oilPreview.oilMeta.surplusMl > 0
                          ? ` · +${oilPreview.oilMeta.surplusMl}ml sobra`
                          : ''
                      })`}
                  </span>
                )}
              </div>

              {!showOilFields ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-xs text-ink-muted">
                  <div className="flex items-center gap-2">
                    <Info className="h-4 w-4 shrink-0 text-brand-text" />
                    <span>
                      Modelo sob consulta sem óleo cadastrado — continua sem óleo no simulador público.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setManualOilEnabledByModel((prev) => ({
                        ...prev,
                        [selectedModel.id]: true,
                      }))
                    }
                    className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-brand hover:text-brand-text"
                  >
                    Configurar óleo
                  </button>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block">
                    <span className="block text-[11px] font-semibold text-ink-muted">
                      Quantidade de óleo (L)
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label="Quantidade de óleo em litros"
                      value={oilLitersDraft}
                      onChange={(e) => setOilLitersDraft(e.target.value)}
                      placeholder="Ex.: 0,8 · 1,5 · 2,7"
                      className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 text-xs font-bold text-ink tabular-nums focus:outline-none ${
                        parsedOilLiters.valid
                          ? 'border-border bg-card focus:border-brand'
                          : 'border-brand bg-brand-soft'
                      }`}
                    />
                  </label>

                  <label className="block">
                    <span className="block text-[11px] font-semibold text-ink-muted">
                      Modo de venda do óleo
                    </span>
                    <select
                      aria-label="Modo de venda do óleo"
                      value={oilSaleModeDraft}
                      onChange={(e) =>
                        setOilSaleModeDraft(
                          e.target.value === 'closed_bottle_1l' ? 'closed_bottle_1l' : 'exact'
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                    >
                      <option value="exact">Exato (por litro/ml utilizado)</option>
                      <option value="closed_bottle_1l">Frasco fechado de 1L</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-[11px] font-semibold text-ink-muted">
                      Tipo do óleo (cadastro único)
                    </span>
                    <select
                      aria-label="Tipo do óleo"
                      value={primaryOilCodeDraft}
                      onChange={(e) => handlePrimaryOilTypeChange(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                    >
                      <option value="">Sem óleo vinculado</option>
                      {engineOilParts.map((part) => (
                        <option key={part.code} value={part.code}>
                          {part.description} ({formatPartCodeDisplay(part.code)})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="flex items-center justify-between gap-1 text-[11px] font-semibold text-ink-muted">
                      <span>Preço do óleo ({getOilUnitLabel(selectedOilPart)})</span>
                      {selectedOilPart?.unit === 'ML' &&
                        parsedOilPrice.valid &&
                        parsedOilPrice.value !== null && (
                          <span className="text-[10px] font-bold text-brand-text tabular-nums">
                            = {formatBRL(parsedOilPrice.value * 10)}/L
                          </span>
                        )}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label="Preço do óleo"
                      disabled={!selectedOilPart}
                      value={oilPriceDraft}
                      onChange={(e) => setOilPriceDraft(e.target.value)}
                      placeholder={selectedOilPart ? '0,00' : 'Selecione o tipo'}
                      className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 text-xs font-bold text-ink tabular-nums focus:outline-none disabled:opacity-50 ${
                        parsedOilPrice.valid
                          ? 'border-border bg-card focus:border-brand'
                          : 'border-brand bg-brand-soft'
                      }`}
                    />
                  </label>

                  {selectedOilPart && (
                    <p className="text-[10px] leading-snug text-ink-muted sm:col-span-2">
                      Peça <span className="font-mono font-semibold text-ink">{formatPartCodeDisplay(selectedOilPart.code)}</span>
                      {modelUsageCountForOil > 1
                        ? ` — compartilhada com ${modelUsageCountForOil} modelos (alterar o preço atualiza todos, sem duplicar cadastro).`
                        : ' — alterar o preço atualiza diretamente a tabela de peças.'}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Bloco Mão de obra */}
            <div className="flex flex-col justify-between rounded-xl border border-border bg-surface/60 p-3.5 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-ink">
                    <Wrench className="h-4 w-4 text-brand-text" />
                    <span>Valor da mão de obra</span>
                  </div>
                  {normalizeLaborPrice(selectedModel.labor_price) !== null && (
                    <button
                      type="button"
                      disabled={clearingLabor || saving}
                      onClick={() => void handleClearLabor()}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[10px] font-semibold text-ink-muted hover:border-brand/40 hover:bg-brand-soft hover:text-brand-text disabled:opacity-45"
                    >
                      <Trash2 className="h-3 w-3" />
                      {clearingLabor ? 'Removendo...' : 'Limpar'}
                    </button>
                  )}
                </div>

                <label className="mt-3 block">
                  <span className="block text-[11px] font-semibold text-ink-muted">
                    {freeFirstTwoDraft
                      ? 'Valor cobrado a partir da 3ª revisão (R$)'
                      : 'Valor cobrado desde a 1ª revisão (R$)'}
                  </span>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-xs font-bold text-ink-muted">R$</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Valor de mão de obra para ${selectedModel.name}`}
                      value={laborDraft}
                      onChange={(e) => setLaborDraft(e.target.value)}
                      placeholder="Ex.: 180,00"
                      className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-bold text-ink tabular-nums focus:outline-none ${
                        parsedLabor.valid
                          ? 'border-border bg-card focus:border-brand'
                          : 'border-brand bg-brand-soft'
                      }`}
                    />
                  </div>
                </label>

                <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <span className="block font-bold text-ink">1ª/2ª gratuita</span>
                    <span className="block text-[10px] text-ink-muted">
                      {freeFirstTwoDraft
                        ? 'Ativada: mão de obra cobrada a partir da 3ª revisão'
                        : 'Desativada: cobra mão de obra desde a 1ª revisão'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="1ª/2ª gratuita"
                    checked={freeFirstTwoDraft}
                    onChange={(e) => setFreeFirstTwoDraft(e.target.checked)}
                    className="h-4 w-4 shrink-0 cursor-pointer accent-[#C8102E]"
                  />
                </label>
              </div>

              <div className="mt-3 rounded-lg border border-border bg-card px-3 py-2 text-[11px] leading-snug text-ink-muted">
                {freeFirstTwoDraft ? (
                  <>
                    <strong className="text-ink">
                      1ª e 2ª revisão: gratuita (desabilitada / R$ 0,00).
                    </strong>{' '}
                    O valor acima é somado automaticamente{' '}
                    <strong className="text-brand-text">somente da 3ª revisão em diante</strong>.
                  </>
                ) : (
                  <>
                    <strong className="text-brand-text">
                      1ª/2ª gratuita desativada para este modelo:
                    </strong>{' '}
                    o valor acima é cobrado desde a <strong className="text-ink">1ª revisão</strong>.
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tabela compacta 1ª a 7ª revisão (TMO + Mão de obra + Óleo por revisão) */}
        {selectedModel && (
          <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <Clock className="h-3.5 w-3.5 text-brand-text" />
                <span>Revisões 1ª a 7ª — TMO, mão de obra e óleo por revisão</span>
              </div>
              <span className="text-[11px] text-ink-muted">
                Sincroniza com Revisões, site público e WhatsApp
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="px-3 py-2 whitespace-nowrap">Revisão</th>
                    <th className="px-3 py-2 whitespace-nowrap">Mão de obra</th>
                    <th className="px-3 py-2 text-center whitespace-nowrap">TMO (h)</th>
                    {showOilFields && (
                      <>
                        <th className="px-3 py-2 whitespace-nowrap">Óleo desta revisão</th>
                        <th className="px-3 py-2 text-right whitespace-nowrap">Prévia óleo</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {orderedRevisionNumbers.map((revNum) => {
                    const isFree = isFreeLaborRevision(
                      revNum,
                      selectedModel.name,
                      freeFirstTwoDraft
                    );
                    const tmoVal = tmoDrafts[revNum] ?? '';
                    const parsedTmo = parseTmoInput(tmoVal);
                    const revOilCode = revOilCodeDrafts[revNum] || '';
                    const revOilPartRaw = revOilCode ? partsMap[revOilCode] : undefined;
                    const revOilPart =
                      revOilPartRaw &&
                      selectedOilPart &&
                      revOilPartRaw.code === selectedOilPart.code &&
                      parsedOilPrice.valid &&
                      parsedOilPrice.value !== null
                        ? { ...revOilPartRaw, price: parsedOilPrice.value }
                        : revOilPartRaw;
                    const revOilLiters = parsedOilLiters.valid ? parsedOilLiters.value : null;
                    const revOilLine = revOilPart
                      ? calculateOilItemLine(
                          revOilPart,
                          getOilRevisionQuantity(revOilPart, revOilLiters, oilSaleModeDraft),
                          revOilLiters,
                          oilSaleModeDraft
                        )
                      : null;

                    return (
                      <tr key={`rev-grid-${revNum}`} className="hover:bg-surface/50">
                        <td className="px-3 py-2 font-bold text-ink whitespace-nowrap">
                          {revNum}ª revisão
                        </td>

                        <td className="px-3 py-2 whitespace-nowrap">
                          {isFree ? (
                            <input
                              type="text"
                              disabled
                              readOnly
                              value="Gratuita (R$ 0,00)"
                              aria-label={`Mão de obra da ${revNum}ª revisão gratuita e desabilitada`}
                              className="w-36 cursor-not-allowed rounded-lg border border-border bg-surface-neutral px-2.5 py-1 text-[11px] font-semibold text-ink-muted opacity-80"
                            />
                          ) : (
                            <span className="inline-flex w-36 items-center rounded-lg border border-brand/25 bg-brand-soft/60 px-2.5 py-1 text-[11px] font-bold text-brand-text tabular-nums">
                              {activeLaborNumber !== null
                                ? `${formatBRL(activeLaborNumber)} (${freeFirstTwoDraft ? '3ª+' : '1ª+'})`
                                : 'Não definido'}
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-2 text-center">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={tmoVal}
                            onChange={(e) =>
                              setTmoDrafts((prev) => ({
                                ...prev,
                                [revNum]: e.target.value,
                              }))
                            }
                            placeholder="—"
                            aria-label={`TMO ${selectedModel.name} ${revNum}ª revisão`}
                            className={`w-16 rounded-lg border px-2 py-1 text-center text-xs font-bold text-ink tabular-nums focus:outline-none ${
                              !parsedTmo.valid
                                ? 'border-brand bg-brand-soft'
                                : 'border-border bg-card focus:border-brand'
                            }`}
                          />
                        </td>

                        {showOilFields && (
                          <>
                            <td className="px-3 py-2 min-w-[210px]">
                              <select
                                aria-label={`Óleo da ${revNum}ª revisão para ${selectedModel.name}`}
                                value={revOilCode}
                                onChange={(e) =>
                                  setRevOilCodeDrafts((prev) => ({
                                    ...prev,
                                    [revNum]: e.target.value,
                                  }))
                                }
                                className="w-full rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-semibold text-ink focus:border-brand focus:outline-none"
                              >
                                <option value="">Sem óleo nesta revisão</option>
                                {engineOilParts.map((part) => (
                                  <option key={part.code} value={part.code}>
                                    {part.description} ({formatPartCodeDisplay(part.code)})
                                  </option>
                                ))}
                              </select>
                            </td>

                            <td className="px-3 py-2 text-right font-semibold text-ink tabular-nums whitespace-nowrap">
                              {revOilLine ? formatBRL(revOilLine.lineTotal) : '—'}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-border/70 bg-surface/40 px-3.5 py-2 text-[10px] text-ink-muted">
              {freeFirstTwoDraft
                ? `Atenção: a 1ª e a 2ª revisão mantêm mão de obra gratuita (desabilitada) conforme regra de ${FREE_LABOR_MAX_REVISION} revisões gratuitas do manual Honda.`
                : 'Atenção: 1ª/2ª gratuita desativada para este modelo — mão de obra cobrada desde a 1ª revisão.'}
            </div>
          </div>
        )}
      </div>

      {/* Visão geral recolhível de todos os modelos */}
      <div className="glass-card overflow-hidden rounded-2xl border border-border bg-card">
        <button
          type="button"
          onClick={() => setIsOverviewOpen((prev) => !prev)}
          aria-expanded={isOverviewOpen}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface/60"
        >
          <div className="min-w-0">
            <span className="block text-sm font-bold text-ink">
              Visão geral de todos os modelos ({orderedModels.length})
            </span>
            <span className="block text-xs text-ink-muted">
              {isOverviewOpen
                ? 'Clique em um modelo para editá-lo no painel acima'
                : 'Expandir resumo rápido de óleo, mão de obra e TMO'}
            </span>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-150 ${
              isOverviewOpen ? 'rotate-180 text-brand-text' : ''
            }`}
          />
        </button>

        {isOverviewOpen && (
          <div className="border-t border-border">
            <div className="p-3">
              <div className="relative max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <input
                  type="text"
                  value={overviewSearch}
                  onChange={(e) => setOverviewSearch(e.target.value)}
                  placeholder="Filtrar modelo..."
                  className="w-full rounded-xl border border-border bg-card py-1.5 pl-8 pr-3 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-y border-border text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-2">Modelo</th>
                    <th className="px-3 py-2 whitespace-nowrap">Óleo</th>
                    <th className="px-3 py-2 whitespace-nowrap">Modo</th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">M.O.</th>
                    <th className="px-3 py-2 text-center whitespace-nowrap">1ª/2ª Grátis</th>
                    <th className="px-3 py-2 text-center whitespace-nowrap">TMOs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {overviewModels.map((m) => {
                    const labor = normalizeLaborPrice(m.labor_price);
                    const liters = normalizeOilLiters(m.oil_liters);
                    const mode = normalizeOilSaleMode(m.oil_sale_mode);
                    const modelFreeFirstTwo =
                      m.free_first_two_labor !== undefined
                        ? Boolean(m.free_first_two_labor)
                        : defaultFreeFirstTwoLaborForModel(m.name);
                    const tmoCount = orderedRevisionNumbers.filter(
                      (rev) => normalizeTmoHours(savedTmoMap[`${m.id}_${rev}`]) !== null
                    ).length;
                    const active = selectedModel?.id === m.id;
                    return (
                      <tr
                        key={`overview-${m.id}`}
                        onClick={() => {
                          setSelectedModelId(m.id);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-brand-soft/45' : 'hover:bg-surface/60'
                        }`}
                      >
                        <td className="px-4 py-2 font-bold text-ink whitespace-nowrap">
                          {m.name}
                        </td>
                        <td className="px-3 py-2 text-ink-muted tabular-nums whitespace-nowrap">
                          {liters !== null ? `${formatLitersPT(liters)}L` : 'Sem óleo'}
                        </td>
                        <td className="px-3 py-2 text-ink-muted whitespace-nowrap">
                          {liters === null
                            ? '—'
                            : mode === 'closed_bottle_1l'
                              ? 'Frasco 1L'
                              : 'Exato'}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-ink tabular-nums whitespace-nowrap">
                          {labor !== null ? formatBRL(labor) : '—'}
                        </td>
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              modelFreeFirstTwo
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-brand-soft text-brand-text'
                            }`}
                          >
                            {modelFreeFirstTwo ? 'Gratuita' : 'Desde 1ª'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center text-ink-muted tabular-nums whitespace-nowrap">
                          {tmoCount}/{orderedRevisionNumbers.length}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
