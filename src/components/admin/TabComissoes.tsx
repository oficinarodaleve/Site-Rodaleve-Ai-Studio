import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeDollarSign, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, firestore as db } from '../../lib/firebase';
import {
  buildCanonicalConsultants,
  buildCanonicalTecnicos,
  COMISSOES_CONFIG_DOC_ID,
  defaultComissoesConfig,
  getMetasDoConsultor,
  getMetasDoTecnico,
  mergeComissoesConfig,
  metaTotalConsultor,
  normalizeKey,
  SALARIO_PADRAO_DEFAULT,
  sanitizeMetasPorConsultor,
  seedBonificacoes,
  seedBonificacoesTecnico,
  type BonificacaoProduto,
  type CanonicalConsultant,
  type ComissoesConfig,
  type MetaConsultor,
  type ProdutoMinimo,
  type StaffAliasSource,
} from '../../utils/comissoesBonificacoes';
import { subscribeStaffProfiles } from '../../lib/staffProfiles';
import { syncStaffTeamPhotosToCacheSync } from '../../lib/staffPhotoCache';
import {
  loadAllLocalProductStates,
  loadAllSharedProductStates,
} from '../../utils/relatorioProductSalesStore';
import { PRODUCT_SALE_CATEGORY_KEYS } from '../../utils/relatorioProductSales';
import { loadSharedTabImportState } from '../../utils/sharedSpreadsheetStore';
import { splitUniqueTecnicoNames } from '../../utils/boxNormalize';
import { StaffAvatar } from '../internal/StaffAvatar';

interface TabComissoesProps {
  currentUser?: { uid: string; name: string; email?: string };
  onSaved?: () => Promise<void> | void;
  onToast: (type: 'success' | 'error', msg: string) => void;
  autoSaveEnabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onAutoSaveStart?: () => void;
  onAutoSaveComplete?: () => void;
  onAutoSaveError?: (msg: string) => void;
}

const FAIXA_LABELS: Record<'semBater' | 'batendo' | 'acima10', string> = {
  semBater: 'Sem bater a meta',
  batendo: 'Batendo a meta',
  acima10: '10% acima da meta',
};

const fmtBRL = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v)
    ? '—'
    : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const parseNullableNonNeg = (raw: string): number | null => {
  if (raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : null;
};

function NumField({
  label,
  value,
  onChange,
  suffix,
  min = 0,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  suffix?: string;
  min?: number;
}) {
  return (
    <label className="block text-xs font-semibold text-ink-muted">
      <span>
        {label}
        {suffix ? ` (${suffix})` : ''}
      </span>
      <input
        type="number"
        step="any"
        min={min}
        value={value ?? ''}
        placeholder="em branco"
        onChange={(e) => onChange(parseNullableNonNeg(e.target.value))}
        className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink placeholder:text-ink-muted/60 focus:border-brand focus:outline-none tabular-nums"
      />
    </label>
  );
}

function cleanBonificacoesPayload(list: BonificacaoProduto[]) {
  return list
    .map((b) => ({
      codigo: String(b.codigo || '').trim().slice(0, 60),
      descricao: String(b.descricao || '').trim().slice(0, 200),
      valor: b.valor == null || !Number.isFinite(b.valor) ? null : b.valor,
    }))
    .filter((b) => b.codigo || b.descricao || b.valor != null)
    .slice(0, 500);
}

function cleanMetasPayload(map: Record<string, MetaConsultor>) {
  const cleaned = sanitizeMetasPorConsultor(map);
  const out: Record<string, MetaConsultor> = {};
  let count = 0;
  for (const [k, v] of Object.entries(cleaned)) {
    if (count >= 200) break;
    if (v.salario != null || v.metaPecas != null || v.metaMaoObra != null) {
      out[k] = {
        salario: v.salario ?? null,
        metaPecas: v.metaPecas ?? null,
        metaMaoObra: v.metaMaoObra ?? null,
      };
      count++;
    }
  }
  return out;
}

function MetaCardsGrid({
  items,
  roleLabel,
  defaultSalary,
  getMeta,
  onUpdateField,
}: {
  items: CanonicalConsultant[];
  roleLabel: string;
  defaultSalary: number | null;
  getMeta: (c: CanonicalConsultant) => MetaConsultor;
  onUpdateField: (
    canonicalKey: string,
    aliasKeys: string[],
    field: 'salario' | 'metaPecas' | 'metaMaoObra',
    raw: string
  ) => void;
}) {
  const salaryPlaceholder =
    defaultSalary != null ? `Padrão ${defaultSalary}` : `Padrão ${SALARIO_PADRAO_DEFAULT}`;

  return (
    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
      {items.map((c) => {
        const metas = getMeta(c);
        const total = metaTotalConsultor(metas);
        const extraAliases = c.rawNames.filter((name) => normalizeKey(name) !== c.key);
        return (
          <div
            key={c.key}
            className="glass-soft rounded-xl border border-border/80 bg-surface p-3.5"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-border/60">
              <div className="flex min-w-0 items-center gap-2.5">
                <StaffAvatar name={c.label} roleLabel={roleLabel} size="xs" />
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-ink">{c.label}</div>
                  {extraAliases.length > 0 && (
                    <div className="truncate text-[10px] text-ink-muted">
                      Vínculos: {extraAliases.join(', ')}
                    </div>
                  )}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                  Meta total (R$)
                </div>
                <div className="text-xs font-black text-ink tabular-nums">{fmtBRL(total)}</div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="block text-[11px] font-semibold text-ink-muted">
                <span>Salário (R$)</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  aria-label={`Salário de ${c.label}`}
                  value={metas.salario ?? ''}
                  placeholder={salaryPlaceholder}
                  onChange={(e) => onUpdateField(c.key, c.aliases, 'salario', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-right text-xs font-semibold text-ink placeholder:text-ink-muted/60 tabular-nums focus:border-brand focus:outline-none"
                />
              </label>

              <label className="block text-[11px] font-semibold text-ink-muted">
                <span>Meta de peças (R$)</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  aria-label={`Meta de peças de ${c.label}`}
                  value={metas.metaPecas ?? ''}
                  placeholder="em branco"
                  onChange={(e) => onUpdateField(c.key, c.aliases, 'metaPecas', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-right text-xs font-semibold text-ink placeholder:text-ink-muted/60 tabular-nums focus:border-brand focus:outline-none"
                />
              </label>

              <label className="block text-[11px] font-semibold text-ink-muted">
                <span>Meta de mão de obra (R$)</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  aria-label={`Meta de mão de obra de ${c.label}`}
                  value={metas.metaMaoObra ?? ''}
                  placeholder="em branco"
                  onChange={(e) => onUpdateField(c.key, c.aliases, 'metaMaoObra', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-right text-xs font-semibold text-ink placeholder:text-ink-muted/60 tabular-nums focus:border-brand focus:outline-none"
                />
              </label>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BonificacoesTable({
  items,
  labelPrefix,
  onChangeRow,
  onRemoveRow,
}: {
  items: BonificacaoProduto[];
  labelPrefix: string;
  onChangeRow: (idx: number, patch: Partial<BonificacaoProduto>) => void;
  onRemoveRow: (idx: number) => void;
}) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-border text-[11px] font-semibold text-ink-muted">
            <th className="py-2 pr-3">Código</th>
            <th className="py-2 pr-3">Descrição</th>
            <th className="py-2 pr-3">Valor por unidade (R$)</th>
            <th className="py-2 text-right">Ação</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {items.map((b, idx) => (
            <tr key={`${labelPrefix}-${b.codigo}-${idx}`}>
              <td className="py-2 pr-3">
                <input
                  type="text"
                  value={b.codigo}
                  onChange={(e) => onChangeRow(idx, { codigo: e.target.value })}
                  className="w-36 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-mono text-ink focus:border-brand focus:outline-none"
                />
              </td>
              <td className="py-2 pr-3">
                <input
                  type="text"
                  value={b.descricao}
                  placeholder="—"
                  onChange={(e) => onChangeRow(idx, { descricao: e.target.value })}
                  className="w-full min-w-[200px] rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </td>
              <td className="py-2 pr-3">
                <input
                  type="number"
                  step="any"
                  min="0"
                  aria-label={`Valor ${labelPrefix} ${b.codigo || idx + 1}`}
                  value={b.valor ?? ''}
                  placeholder="em branco"
                  onChange={(e) => onChangeRow(idx, { valor: parseNullableNonNeg(e.target.value) })}
                  className="w-32 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-ink tabular-nums placeholder:text-ink-muted/60 focus:border-brand focus:outline-none"
                />
              </td>
              <td className="py-2 text-right">
                <button
                  type="button"
                  onClick={() => onRemoveRow(idx)}
                  aria-label={`Remover produto ${labelPrefix} ${b.codigo || idx + 1}`}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-text hover:bg-brand-soft"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remover
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TabComissoes({
  currentUser,
  onSaved,
  onToast,
  autoSaveEnabled,
  onDirtyChange,
  onAutoSaveStart,
  onAutoSaveComplete,
  onAutoSaveError,
}: TabComissoesProps) {
  const [cfg, setCfg] = useState<ComissoesConfig>(defaultComissoesConfig);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [knownConsultants, setKnownConsultants] = useState<string[]>([]);
  const [knownTecnicos, setKnownTecnicos] = useState<string[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffAliasSource[]>([]);
  const [seededProducts, setSeededProducts] = useState<ProdutoMinimo[]>([]);
  const [newConsultorInput, setNewConsultorInput] = useState('');
  const [newTecnicoInput, setNewTecnicoInput] = useState('');
  const [showOtherConsultants, setShowOtherConsultants] = useState(false);

  const autoSaveTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    dirtyRef.current = dirty;
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    let cancelled = false;
    const unsubProfiles = subscribeStaffProfiles((profiles) => {
      syncStaffTeamPhotosToCacheSync(profiles);
      if (cancelled) return;
      setStaffProfiles(profiles);
    });

    const loadAll = async () => {
      setLoading(true);
      try {
        const snap = await getDoc(doc(db, 'internal_config', COMISSOES_CONFIG_DOC_ID));
        const loadedCfg = mergeComissoesConfig(snap.exists() ? snap.data() : null);

        const [localProds, sharedRel] = await Promise.all([
          loadAllLocalProductStates().catch(() => null),
          loadSharedTabImportState('relatorio').catch(() => null),
        ]);
        const sharedProds = auth.currentUser
          ? await loadAllSharedProductStates().catch(() => localProds)
          : localProds;

        const productList: ProdutoMinimo[] = [];
        const consultantSet = new Set<string>(Object.keys(loadedCfg.metasPorConsultor || {}));
        const tecnicoSet = new Set<string>(Object.keys(loadedCfg.metasPorTecnico || {}));

        if (sharedProds) {
          for (const key of PRODUCT_SALE_CATEGORY_KEYS) {
            for (const rec of sharedProds[key]?.records || []) {
              productList.push({
                consultant: rec.consultant,
                productCode: rec.productCode,
                description: rec.description,
                quantity: rec.quantity,
                totalValue: rec.totalValue,
                category: rec.category,
                dateIso: rec.dateIso,
              });
              if (rec.consultant) consultantSet.add(rec.consultant);
            }
          }
        }

        if (sharedRel?.rows?.length) {
          for (const row of sharedRel.rows) {
            const c = String(row.cells?.consultor || '').trim();
            if (c) consultantSet.add(c);
            const tecs = splitUniqueTecnicoNames(String(row.cells?.tecnico || ''));
            for (const t of tecs) tecnicoSet.add(t);
          }
        }

        if (!cancelled) {
          setSeededProducts(productList);
          setKnownConsultants((prev) =>
            Array.from(new Set([...prev, ...consultantSet])).sort((a, b) =>
              a.localeCompare(b, 'pt-BR')
            )
          );
          setKnownTecnicos((prev) =>
            Array.from(new Set([...prev, ...tecnicoSet])).sort((a, b) =>
              a.localeCompare(b, 'pt-BR')
            )
          );
          const mergedBonificacoes = seedBonificacoes(loadedCfg.bonificacoesProdutos, productList);
          const mergedBonificacoesTecnico = seedBonificacoesTecnico(
            loadedCfg.bonificacoesProdutosTecnico,
            productList,
            mergedBonificacoes
          );
          setCfg({
            ...loadedCfg,
            bonificacoesProdutos: mergedBonificacoes,
            bonificacoesProdutosTecnico: mergedBonificacoesTecnico,
          });
          setDirty(false);
          setStatusMsg('');
        }
      } catch {
        if (!cancelled) {
          setStatusMsg('Não foi possível carregar as configurações do Firebase. Confira sua sessão.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
      unsubProfiles();
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

  const persistConfig = useCallback(
    async (targetCfg: ComissoesConfig, isAuto = false) => {
      if (!auth.currentUser) {
        const msg =
          'Conecte o login Firebase (Gestor/Admin) para salvar comissões, bonificações e metas na nuvem.';
        setStatusMsg(msg);
        if (isAuto) onAutoSaveError?.(msg);
        else onToast('error', msg);
        return;
      }
      setSaving(true);
      if (isAuto) onAutoSaveStart?.();
      try {
        const payload = {
          configId: COMISSOES_CONFIG_DOC_ID,
          salarioAtual: targetCfg.salarioAtual,
          metasPorConsultor: cleanMetasPayload(targetCfg.metasPorConsultor),
          metasPorTecnico: cleanMetasPayload(targetCfg.metasPorTecnico),
          percentuaisPecas: targetCfg.percentuaisPecas,
          percentuaisMaoObra: targetCfg.percentuaisMaoObra,
          percentuaisPecasTecnico: targetCfg.percentuaisPecasTecnico,
          percentuaisMaoObraTecnico: targetCfg.percentuaisMaoObraTecnico,
          dsrPercentual: targetCfg.dsrPercentual ?? 16,
          bonificacoesProdutos: cleanBonificacoesPayload(targetCfg.bonificacoesProdutos),
          bonificacoesProdutosTecnico: cleanBonificacoesPayload(
            targetCfg.bonificacoesProdutosTecnico
          ),
          extraPneus: targetCfg.extraPneus,
          extraAcessorios: targetCfg.extraAcessorios,
          updatedByUid: auth.currentUser.uid,
          updatedByName: String(
            currentUser?.name || auth.currentUser.displayName || auth.currentUser.email || 'Gestor'
          ).slice(0, 120),
          updatedAt: new Date().toISOString(),
        };

        await setDoc(doc(db, 'internal_config', COMISSOES_CONFIG_DOC_ID), payload);
        setDirty(false);
        setStatusMsg('Configurações de comissões, bonificações e metas salvas com sucesso.');
        if (isAuto) {
          onAutoSaveComplete?.();
        } else {
          onToast('success', 'Comissões, bonificações e metas salvas com sucesso!');
        }
        await onSaved?.();
      } catch (err) {
        const msg =
          err instanceof Error
            ? `Erro ao salvar comissões, bonificações e metas: ${err.message}`
            : 'Não foi possível salvar comissões, bonificações e metas no Firebase.';
        setStatusMsg(msg);
        if (isAuto) onAutoSaveError?.(msg);
        else onToast('error', msg);
      } finally {
        setSaving(false);
      }
    },
    [currentUser?.name, onAutoSaveComplete, onAutoSaveError, onAutoSaveStart, onSaved, onToast]
  );

  const updateCfg = useCallback(
    (updater: (prev: ComissoesConfig) => ComissoesConfig) => {
      setCfg((prev) => {
        const next = updater(prev);
        setDirty(true);
        if (autoSaveEnabled) {
          if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = window.setTimeout(() => {
            void persistConfig(next, true);
          }, 900);
        }
        return next;
      });
    },
    [autoSaveEnabled, persistConfig]
  );

  const canonicalConsultants = useMemo(
    () =>
      buildCanonicalConsultants(
        staffProfiles,
        [...knownConsultants, ...Object.keys(cfg.metasPorConsultor || {})],
        { includePrimaryDefaults: true }
      ),
    [staffProfiles, knownConsultants, cfg.metasPorConsultor]
  );

  const otherConsultants = useMemo(
    () => canonicalConsultants.filter((c) => !c.isPrimary),
    [canonicalConsultants]
  );

  const visibleConsultants = useMemo(
    () =>
      showOtherConsultants
        ? canonicalConsultants
        : canonicalConsultants.filter((c) => c.isPrimary),
    [canonicalConsultants, showOtherConsultants]
  );

  const canonicalTecnicos = useMemo(
    () =>
      buildCanonicalTecnicos(staffProfiles, [
        ...knownTecnicos,
        ...Object.keys(cfg.metasPorTecnico || {}),
      ]),
    [staffProfiles, knownTecnicos, cfg.metasPorTecnico]
  );

  const handleAddConsultant = () => {
    const clean = newConsultorInput.trim();
    const norm = normalizeKey(clean);
    if (!norm) return;
    setKnownConsultants((prev) =>
      prev.some((p) => normalizeKey(p) === norm) ? prev : [...prev, clean]
    );
    setShowOtherConsultants(true);
    setNewConsultorInput('');
  };

  const handleAddTecnico = () => {
    const clean = newTecnicoInput.trim();
    const norm = normalizeKey(clean);
    if (!norm) return;
    setKnownTecnicos((prev) =>
      prev.some((p) => normalizeKey(p) === norm) ? prev : [...prev, clean]
    );
    setNewTecnicoInput('');
  };

  const updatePersonMeta = (
    target: 'metasPorConsultor' | 'metasPorTecnico',
    canonicalKey: string,
    aliasKeys: string[],
    field: 'salario' | 'metaPecas' | 'metaMaoObra',
    raw: string
  ) => {
    const parsed = parseNullableNonNeg(raw);
    updateCfg((prev) => {
      const nextMap: Record<string, MetaConsultor> = { ...(prev[target] || {}) };
      const current =
        target === 'metasPorConsultor'
          ? getMetasDoConsultor(prev, canonicalKey, aliasKeys)
          : getMetasDoTecnico(prev, canonicalKey, aliasKeys);
      for (const alias of aliasKeys) {
        if (alias !== canonicalKey && alias in nextMap) {
          delete nextMap[alias];
        }
      }
      const updated: MetaConsultor = {
        salario: field === 'salario' ? parsed : current.salario ?? null,
        metaPecas: field === 'metaPecas' ? parsed : current.metaPecas,
        metaMaoObra: field === 'metaMaoObra' ? parsed : current.metaMaoObra,
      };
      if (updated.salario == null && updated.metaPecas == null && updated.metaMaoObra == null) {
        delete nextMap[canonicalKey];
      } else {
        nextMap[canonicalKey] = updated;
      }
      return { ...prev, [target]: nextMap };
    });
  };

  if (loading) {
    return (
      <div className="glass-card rounded-2xl border p-8 text-center text-xs text-ink-muted">
        Carregando configurações de comissões, bonificações e metas...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho e parâmetros gerais */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <BadgeDollarSign className="h-5 w-5 text-brand-text" />
              <h2 className="font-display text-base font-bold text-ink">
                Comissões, Bonificações e Metas
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Defina o salário padrão, as metas/salários individuais por consultor e por técnico, os percentuais próprios de cada função, o DSR e as bonificações (Pneus, Acessórios e Staff separadas por função). O resultado é exibido em{' '}
              <strong className="text-ink">Relatórios &rarr; Comissões, Bonificações e Metas</strong> (somente leitura lá).
            </p>
            <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-border/80 bg-surface px-3 py-1.5 text-[11px] font-medium text-ink">
              <strong>Fórmula:</strong>
              <span>DSR = (comissão peças + mão de obra) &times; {cfg.dsrPercentual ?? 16}%</span>
              <span className="text-ink-muted">&middot;</span>
              <span>Bonificações ficam fora do DSR</span>
              <span className="text-ink-muted">&middot;</span>
              <span>Total = salário + comissões + bonificações + DSR</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const seededCons = seedBonificacoes([], seededProducts);
                const seededTec = seedBonificacoesTecnico([], seededProducts, seededCons);
                updateCfg(() => ({
                  ...defaultComissoesConfig(),
                  bonificacoesProdutos: seededCons,
                  bonificacoesProdutosTecnico: seededTec,
                }));
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-neutral hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Limpar valores
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void persistConfig(cfg, false)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand shadow-sm transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Salvando...' : 'Salvar configurações'}
            </button>
          </div>
        </div>

        {statusMsg && <p className="mt-3 text-xs font-medium text-ink-muted">{statusMsg}</p>}

        {/* Parâmetros gerais */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <NumField
            label="Salário padrão"
            suffix="R$"
            value={cfg.salarioAtual}
            onChange={(v) => updateCfg((p) => ({ ...p, salarioAtual: v }))}
          />
          <NumField
            label="DSR"
            suffix="%"
            value={cfg.dsrPercentual}
            onChange={(v) => updateCfg((p) => ({ ...p, dsrPercentual: v }))}
          />
        </div>

        {/* Percentuais por faixa — Consultor */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(['percentuaisPecas', 'percentuaisMaoObra'] as const).map((group) => (
            <div key={group} className="glass-soft rounded-xl border p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                {group === 'percentuaisPecas'
                  ? 'Percentuais — Peças (Consultor)'
                  : 'Percentuais — Mão de Obra (Consultor)'}
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(['semBater', 'batendo', 'acima10'] as const).map((faixa) => (
                  <NumField
                    key={faixa}
                    label={FAIXA_LABELS[faixa]}
                    suffix="%"
                    value={cfg[group][faixa]}
                    onChange={(v) =>
                      updateCfg((p) => ({
                        ...p,
                        [group]: { ...p[group], [faixa]: v },
                      }))
                    }
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Percentuais por faixa — Técnico (independente do consultor) */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(['percentuaisPecasTecnico', 'percentuaisMaoObraTecnico'] as const).map((group) => (
            <div key={group} className="glass-soft rounded-xl border p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                {group === 'percentuaisPecasTecnico'
                  ? 'Percentuais — Peças (Técnico)'
                  : 'Percentuais — Mão de Obra (Técnico)'}
              </h3>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Próprios do técnico (em branco fica pendente, não assume percentual do consultor).
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(['semBater', 'batendo', 'acima10'] as const).map((faixa) => (
                  <NumField
                    key={faixa}
                    label={FAIXA_LABELS[faixa]}
                    suffix="%"
                    value={cfg[group][faixa]}
                    onChange={(v) =>
                      updateCfg((p) => ({
                        ...p,
                        [group]: { ...p[group], [faixa]: v },
                      }))
                    }
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Metas e salário integrados por consultor */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">Metas por consultor</h3>
            <p className="text-xs text-ink-muted">
              Salário (em branco usa o padrão {fmtBRL(cfg.salarioAtual ?? SALARIO_PADRAO_DEFAULT)}), meta de peças, meta de mão de obra e meta total no mesmo card.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {otherConsultants.length > 0 && (
              <button
                type="button"
                aria-expanded={showOtherConsultants}
                onClick={() => setShowOtherConsultants((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-neutral"
              >
                {showOtherConsultants
                  ? 'Ocultar outros consultores'
                  : 'Mostrar outros consultores'}
              </button>
            )}
            <input
              type="text"
              value={newConsultorInput}
              onChange={(e) => setNewConsultorInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddConsultant();
                }
              }}
              placeholder="Adicionar consultor..."
              className="w-44 rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddConsultant}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-neutral"
            >
              <Plus className="h-3.5 w-3.5 text-brand-text" />
              Incluir
            </button>
          </div>
        </div>

        {visibleConsultants.length === 0 ? (
          <p className="mt-3 text-xs text-ink-muted">
            Nenhum consultor encontrado ainda nas importações ou Equipe. Adicione manualmente acima caso deseje.
          </p>
        ) : (
          <MetaCardsGrid
            items={visibleConsultants}
            roleLabel="Consultor"
            defaultSalary={cfg.salarioAtual}
            getMeta={(c) => getMetasDoConsultor(cfg, c.key, c.aliases)}
            onUpdateField={(key, aliases, field, raw) =>
              updatePersonMeta('metasPorConsultor', key, aliases, field, raw)
            }
          />
        )}
      </div>

      {/* Metas e salário integrados por técnico */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">Metas por técnico</h3>
            <p className="text-xs text-ink-muted">
              Técnicos carregados dos relatórios e da Equipe. Salário (em branco usa o padrão {fmtBRL(cfg.salarioAtual ?? SALARIO_PADRAO_DEFAULT)}) e metas individuais começando em branco.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newTecnicoInput}
              onChange={(e) => setNewTecnicoInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddTecnico();
                }
              }}
              placeholder="Adicionar técnico..."
              className="w-44 rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddTecnico}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-neutral"
            >
              <Plus className="h-3.5 w-3.5 text-brand-text" />
              Incluir
            </button>
          </div>
        </div>

        {canonicalTecnicos.length === 0 ? (
          <p className="mt-3 text-xs text-ink-muted">
            Nenhum técnico encontrado ainda nos relatórios ou Equipe. Adicione manualmente acima caso deseje.
          </p>
        ) : (
          <MetaCardsGrid
            items={canonicalTecnicos}
            roleLabel="Técnico"
            defaultSalary={cfg.salarioAtual}
            getMeta={(c) => getMetasDoTecnico(cfg, c.key, c.aliases)}
            onUpdateField={(key, aliases, field, raw) =>
              updatePersonMeta('metasPorTecnico', key, aliases, field, raw)
            }
          />
        )}
      </div>

      {/* Bonificação extra Pneus e Acessórios */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card rounded-2xl border p-5">
          <h3 className="font-display text-sm font-bold text-ink">Bonificação extra — Pneus</h3>
          <p className="mt-1 text-xs text-ink-muted">
            Apto quem vender pelo menos a meta. Ganha somente o maior vendedor apto (empate não atribui). Bonificação não entra no cálculo de DSR.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <NumField
              label="Meta de venda"
              suffix="R$"
              value={cfg.extraPneus.meta}
              onChange={(v) => updateCfg((p) => ({ ...p, extraPneus: { ...p.extraPneus, meta: v } }))}
            />
            <NumField
              label="Valor do prêmio"
              suffix="R$"
              value={cfg.extraPneus.premio}
              onChange={(v) =>
                updateCfg((p) => ({ ...p, extraPneus: { ...p.extraPneus, premio: v } }))
              }
            />
          </div>
        </div>

        <div className="glass-card rounded-2xl border p-5">
          <h3 className="font-display text-sm font-bold text-ink">
            Bonificação extra — Acessórios
          </h3>
          <p className="mt-1 text-xs text-ink-muted">
            Apto quem vender pelo menos a meta. Ganha somente o maior vendedor apto (empate não atribui). Bonificação não entra no cálculo de DSR.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <NumField
              label="Meta de venda"
              suffix="R$"
              value={cfg.extraAcessorios.meta}
              onChange={(v) =>
                updateCfg((p) => ({ ...p, extraAcessorios: { ...p.extraAcessorios, meta: v } }))
              }
            />
            <NumField
              label="Valor do prêmio"
              suffix="R$"
              value={cfg.extraAcessorios.premio}
              onChange={(v) =>
                updateCfg((p) => ({ ...p, extraAcessorios: { ...p.extraAcessorios, premio: v } }))
              }
            />
          </div>
        </div>
      </div>

      {/* Bonificações por produto — Consultor */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">
              Bonificações por produto — Consultor (fora do DSR)
            </h3>
            <p className="text-xs text-ink-muted">
              Pré-cadastrados: códigos Staff existentes nos relatórios + 06155LUB015 e 31500KRMB26. Valor em branco não soma.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              updateCfg((p) => ({
                ...p,
                bonificacoesProdutos: [
                  ...p.bonificacoesProdutos,
                  { codigo: '', descricao: '', valor: null },
                ],
              }))
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-ink hover:border-brand hover:text-brand-text"
          >
            <Plus className="h-3.5 w-3.5 text-brand-text" />
            Adicionar produto
          </button>
        </div>

        <BonificacoesTable
          items={cfg.bonificacoesProdutos}
          labelPrefix="Consultor"
          onChangeRow={(idx, patch) =>
            updateCfg((p) => ({
              ...p,
              bonificacoesProdutos: p.bonificacoesProdutos.map((x, j) =>
                j === idx ? { ...x, ...patch } : x
              ),
            }))
          }
          onRemoveRow={(idx) =>
            updateCfg((p) => ({
              ...p,
              bonificacoesProdutos: p.bonificacoesProdutos.filter((_, j) => j !== idx),
            }))
          }
        />
      </div>

      {/* Bonificação Staff — Técnico (tabela independente) */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">
              Bonificação Staff — Técnico (fora do DSR)
            </h3>
            <p className="text-xs text-ink-muted">
              Mesmos produtos Staff da tabela do consultor, com valores editáveis próprios começando em branco (não copia valores do consultor).
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              updateCfg((p) => ({
                ...p,
                bonificacoesProdutosTecnico: [
                  ...p.bonificacoesProdutosTecnico,
                  { codigo: '', descricao: '', valor: null },
                ],
              }))
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-ink hover:border-brand hover:text-brand-text"
          >
            <Plus className="h-3.5 w-3.5 text-brand-text" />
            Adicionar produto
          </button>
        </div>

        <BonificacoesTable
          items={cfg.bonificacoesProdutosTecnico}
          labelPrefix="Técnico"
          onChangeRow={(idx, patch) =>
            updateCfg((p) => ({
              ...p,
              bonificacoesProdutosTecnico: p.bonificacoesProdutosTecnico.map((x, j) =>
                j === idx ? { ...x, ...patch } : x
              ),
            }))
          }
          onRemoveRow={(idx) =>
            updateCfg((p) => ({
              ...p,
              bonificacoesProdutosTecnico: p.bonificacoesProdutosTecnico.filter((_, j) => j !== idx),
            }))
          }
        />
      </div>
    </div>
  );
}

export default TabComissoes;
