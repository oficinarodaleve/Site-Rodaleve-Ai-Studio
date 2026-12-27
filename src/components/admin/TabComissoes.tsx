import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeDollarSign, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, firestore as db } from '../../lib/firebase';
import {
  buildCanonicalConsultants,
  COMISSOES_CONFIG_DOC_ID,
  defaultComissoesConfig,
  getMetasDoConsultor,
  mergeComissoesConfig,
  metaTotalConsultor,
  normalizeKey,
  sanitizeMetasPorConsultor,
  seedBonificacoes,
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
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') {
            onChange(null);
            return;
          }
          const n = Number(raw);
          onChange(Number.isFinite(n) ? n : null);
        }}
        className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink placeholder:text-ink-muted/60 focus:border-brand focus:outline-none tabular-nums"
      />
    </label>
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
  const [staffProfiles, setStaffProfiles] = useState<StaffAliasSource[]>([]);
  const [seededProducts, setSeededProducts] = useState<ProdutoMinimo[]>([]);
  const [newConsultorInput, setNewConsultorInput] = useState('');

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
          }
        }

        if (!cancelled) {
          setSeededProducts(productList);
          setKnownConsultants((prev) =>
            Array.from(new Set([...prev, ...consultantSet])).sort((a, b) =>
              a.localeCompare(b, 'pt-BR')
            )
          );
          const mergedBonificacoes = seedBonificacoes(loadedCfg.bonificacoesProdutos, productList);
          setCfg({ ...loadedCfg, bonificacoesProdutos: mergedBonificacoes });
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
        const msg = 'Conecte o login Firebase (Gestor/Admin) para salvar comissões na nuvem.';
        setStatusMsg(msg);
        if (isAuto) onAutoSaveError?.(msg);
        else onToast('error', msg);
        return;
      }
      setSaving(true);
      if (isAuto) onAutoSaveStart?.();
      try {
        const cleanedBonificacoes = targetCfg.bonificacoesProdutos
          .map((b) => ({
            codigo: String(b.codigo || '').trim().slice(0, 60),
            descricao: String(b.descricao || '').trim().slice(0, 200),
            valor: b.valor == null || !Number.isFinite(b.valor) ? null : b.valor,
          }))
          .filter((b) => b.codigo || b.descricao || b.valor != null);

        const cleanedMetas = sanitizeMetasPorConsultor(targetCfg.metasPorConsultor);
        const metasToPersist: Record<string, MetaConsultor> = {};
        for (const [k, v] of Object.entries(cleanedMetas)) {
          if (v.metaPecas != null || v.metaMaoObra != null) {
            metasToPersist[k] = {
              metaPecas: v.metaPecas ?? null,
              metaMaoObra: v.metaMaoObra ?? null,
            };
          }
        }

        const payload = {
          configId: COMISSOES_CONFIG_DOC_ID,
          salarioAtual: targetCfg.salarioAtual,
          metasPorConsultor: metasToPersist,
          percentuaisPecas: targetCfg.percentuaisPecas,
          percentuaisMaoObra: targetCfg.percentuaisMaoObra,
          dsrPercentual: targetCfg.dsrPercentual ?? 16,
          bonificacoesProdutos: cleanedBonificacoes,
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
        setStatusMsg('Configurações de comissões e bonificações salvas com sucesso.');
        if (isAuto) {
          onAutoSaveComplete?.();
        } else {
          onToast('success', 'Comissões e bonificações salvas com sucesso!');
        }
        await onSaved?.();
      } catch (err) {
        const msg =
          err instanceof Error
            ? `Erro ao salvar comissões: ${err.message}`
            : 'Não foi possível salvar comissões no Firebase.';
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
      buildCanonicalConsultants(staffProfiles, [
        ...knownConsultants,
        ...Object.keys(cfg.metasPorConsultor || {}),
      ]),
    [staffProfiles, knownConsultants, cfg.metasPorConsultor]
  );

  const handleAddConsultant = () => {
    const clean = newConsultorInput.trim();
    const norm = normalizeKey(clean);
    if (!norm) return;
    setKnownConsultants((prev) =>
      prev.some((p) => normalizeKey(p) === norm) ? prev : [...prev, clean]
    );
    setNewConsultorInput('');
  };

  const handleUpdateMeta = (
    canonicalKey: string,
    aliasKeys: string[],
    field: 'metaPecas' | 'metaMaoObra',
    raw: string
  ) => {
    const parsed =
      raw === '' ? null : Number.isFinite(Number(raw)) && Number(raw) >= 0 ? Number(raw) : null;
    updateCfg((prev) => {
      const nextMap: Record<string, MetaConsultor> = { ...(prev.metasPorConsultor || {}) };
      const current = getMetasDoConsultor(prev, canonicalKey, aliasKeys);
      for (const alias of aliasKeys) {
        if (alias !== canonicalKey && alias in nextMap) {
          delete nextMap[alias];
        }
      }
      const updated: MetaConsultor = {
        metaPecas: field === 'metaPecas' ? parsed : current.metaPecas,
        metaMaoObra: field === 'metaMaoObra' ? parsed : current.metaMaoObra,
      };
      if (updated.metaPecas == null && updated.metaMaoObra == null) {
        delete nextMap[canonicalKey];
      } else {
        nextMap[canonicalKey] = updated;
      }
      return { ...prev, metasPorConsultor: nextMap };
    });
  };

  if (loading) {
    return (
      <div className="glass-card rounded-2xl border p-8 text-center text-xs text-ink-muted">
        Carregando configurações de comissões e bonificações...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho e fórmula */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <BadgeDollarSign className="h-5 w-5 text-brand-text" />
              <h2 className="font-display text-base font-bold text-ink">
                Comissões e Bonificações
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Defina o salário padrão, as metas individuais por consultor, os percentuais por faixa, o DSR e as bonificações por produto/categoria (Pneus e Acessórios). Os consultores e gestores visualizam o resultado calculado em tempo real na aba{' '}
              <strong className="text-ink">Relatórios &rarr; Comissões e Bonificações</strong> (somente leitura lá).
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
                const seeded = seedBonificacoes([], seededProducts);
                updateCfg(() => ({
                  ...defaultComissoesConfig(),
                  bonificacoesProdutos: seeded,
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

        {statusMsg && (
          <p className="mt-3 text-xs font-medium text-ink-muted">{statusMsg}</p>
        )}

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

        {/* Percentuais por faixa */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(['percentuaisPecas', 'percentuaisMaoObra'] as const).map((group) => (
            <div key={group} className="glass-soft rounded-xl border p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                {group === 'percentuaisPecas'
                  ? 'Percentuais — Peças'
                  : 'Percentuais — Mão de Obra'}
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
      </div>

      {/* Metas por consultor */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">
              Metas por consultor
            </h3>
            <p className="text-xs text-ink-muted">
              Cada consultor tem sua própria meta de peças e mão de obra. Campos em branco ficam marcados como sem meta / pendente nos relatórios.
            </p>
          </div>
          <div className="flex items-center gap-2">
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

        {canonicalConsultants.length === 0 ? (
          <p className="mt-3 text-xs text-ink-muted">
            Nenhum consultor encontrado ainda nas importações ou Equipe. Adicione manualmente acima caso deseje.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] font-semibold text-ink-muted">
                  <th className="py-2 pr-4">Consultor</th>
                  <th className="py-2 pr-3">Meta de peças (R$)</th>
                  <th className="py-2 pr-3">Meta de mão de obra (R$)</th>
                  <th className="py-2 text-right">Meta total (R$)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {canonicalConsultants.map((c) => {
                  const metas = getMetasDoConsultor(cfg, c.key, c.aliases);
                  const total = metaTotalConsultor(metas);
                  const extraAliases = c.rawNames.filter(
                    (name) => normalizeKey(name) !== c.key
                  );
                  return (
                    <tr key={c.key}>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2.5">
                          <StaffAvatar name={c.label} roleLabel="Consultor" size="xs" />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-ink">{c.label}</div>
                            {extraAliases.length > 0 && (
                              <div className="truncate text-[10px] text-ink-muted">
                                Vínculos: {extraAliases.join(', ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          aria-label={`Meta de peças de ${c.label}`}
                          value={metas.metaPecas ?? ''}
                          placeholder="em branco"
                          onChange={(e) =>
                            handleUpdateMeta(c.key, c.aliases, 'metaPecas', e.target.value)
                          }
                          className="w-40 rounded-lg border border-border bg-card px-2.5 py-1.5 text-right text-xs font-semibold text-ink placeholder:text-ink-muted/60 tabular-nums focus:border-brand focus:outline-none"
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          aria-label={`Meta de mão de obra de ${c.label}`}
                          value={metas.metaMaoObra ?? ''}
                          placeholder="em branco"
                          onChange={(e) =>
                            handleUpdateMeta(c.key, c.aliases, 'metaMaoObra', e.target.value)
                          }
                          className="w-40 rounded-lg border border-border bg-card px-2.5 py-1.5 text-right text-xs font-semibold text-ink placeholder:text-ink-muted/60 tabular-nums focus:border-brand focus:outline-none"
                        />
                      </td>
                      <td className="py-2.5 text-right font-bold text-ink tabular-nums">
                        {fmtBRL(total)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bonificação extra Pneus e Acessórios */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card rounded-2xl border p-5">
          <h3 className="font-display text-sm font-bold text-ink">
            Bonificação extra — Pneus
          </h3>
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

      {/* Bonificações por produto */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">
              Bonificações por produto (fora do DSR)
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
              {cfg.bonificacoesProdutos.map((b, idx) => (
                <tr key={`${b.codigo}-${idx}`}>
                  <td className="py-2 pr-3">
                    <input
                      type="text"
                      value={b.codigo}
                      onChange={(e) =>
                        updateCfg((p) => ({
                          ...p,
                          bonificacoesProdutos: p.bonificacoesProdutos.map((x, j) =>
                            j === idx ? { ...x, codigo: e.target.value } : x
                          ),
                        }))
                      }
                      className="w-36 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-mono text-ink focus:border-brand focus:outline-none"
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      type="text"
                      value={b.descricao}
                      placeholder="—"
                      onChange={(e) =>
                        updateCfg((p) => ({
                          ...p,
                          bonificacoesProdutos: p.bonificacoesProdutos.map((x, j) =>
                            j === idx ? { ...x, descricao: e.target.value } : x
                          ),
                        }))
                      }
                      className="w-full min-w-[200px] rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={b.valor ?? ''}
                      placeholder="em branco"
                      onChange={(e) =>
                        updateCfg((p) => ({
                          ...p,
                          bonificacoesProdutos: p.bonificacoesProdutos.map((x, j) =>
                            j === idx
                              ? { ...x, valor: e.target.value === '' ? null : Number(e.target.value) }
                              : x
                          ),
                        }))
                      }
                      className="w-32 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
                    />
                  </td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        updateCfg((p) => ({
                          ...p,
                          bonificacoesProdutos: p.bonificacoesProdutos.filter((_, j) => j !== idx),
                        }))
                      }
                      aria-label={`Remover produto ${b.codigo || idx + 1}`}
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
      </div>
    </div>
  );
}

export default TabComissoes;
