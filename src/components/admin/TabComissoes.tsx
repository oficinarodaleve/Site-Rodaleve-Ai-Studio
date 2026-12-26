import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeDollarSign, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, firestore as db } from '../../lib/firebase';
import {
  COMISSOES_CONFIG_DOC_ID,
  defaultComissoesConfig,
  mergeComissoesConfig,
  normalizeKey,
  seedBonificacoes,
  type ComissoesConfig,
  type ProdutoMinimo,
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
      const fromStaff = profiles
        .filter((p) => p.active !== false && (p.role === 'consultant' || p.role === 'gestor'))
        .map((p) => (p.microworkAliases?.[0] || p.name || '').trim())
        .filter(Boolean);
      if (fromStaff.length > 0) {
        setKnownConsultants((prev) =>
          Array.from(new Set([...prev, ...fromStaff])).sort((a, b) => a.localeCompare(b, 'pt-BR'))
        );
      }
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
        const consultantSet = new Set<string>(Object.keys(loadedCfg.salariosPorConsultor || {}));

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

        const payload = {
          configId: COMISSOES_CONFIG_DOC_ID,
          salarioAtual: targetCfg.salarioAtual,
          salariosPorConsultor: targetCfg.salariosPorConsultor || {},
          metaPecas: targetCfg.metaPecas,
          metaMaoObra: targetCfg.metaMaoObra,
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

  const consultantKeys = useMemo(() => {
    const map = new Map<string, string>();
    for (const key of Object.keys(cfg.salariosPorConsultor || {})) {
      const k = normalizeKey(key);
      if (k && !map.has(k)) map.set(k, key);
    }
    for (const c of knownConsultants) {
      const k = normalizeKey(c);
      if (k && !map.has(k)) map.set(k, c);
    }
    return Array.from(map.entries())
      .map(([normKey, label]) => ({ normKey, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [cfg.salariosPorConsultor, knownConsultants]);

  const handleAddConsultantSalary = () => {
    const clean = newConsultorInput.trim();
    const norm = normalizeKey(clean);
    if (!norm) return;
    setKnownConsultants((prev) =>
      prev.some((p) => normalizeKey(p) === norm) ? prev : [...prev, clean]
    );
    updateCfg((prev) => ({
      ...prev,
      salariosPorConsultor: {
        ...prev.salariosPorConsultor,
        [norm]: prev.salariosPorConsultor[norm] ?? prev.salarioAtual ?? null,
      },
    }));
    setNewConsultorInput('');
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
              Defina salários, metas, percentuais por faixa, DSR e bonificações por produto/categoria. Os consultores e gestores visualizam o resultado calculado em tempo real na aba{' '}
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
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <NumField
            label="Salário padrão"
            suffix="R$"
            value={cfg.salarioAtual}
            onChange={(v) => updateCfg((p) => ({ ...p, salarioAtual: v }))}
          />
          <NumField
            label="Meta peças"
            suffix="R$"
            value={cfg.metaPecas}
            onChange={(v) => updateCfg((p) => ({ ...p, metaPecas: v }))}
          />
          <NumField
            label="Meta mão de obra"
            suffix="R$"
            value={cfg.metaMaoObra}
            onChange={(v) => updateCfg((p) => ({ ...p, metaMaoObra: v }))}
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

      {/* Salários por Consultor */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">
              Salário individual por Consultor (opcional)
            </h3>
            <p className="text-xs text-ink-muted">
              Quando em branco, utiliza o salário padrão configurado acima.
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
                  handleAddConsultantSalary();
                }
              }}
              placeholder="Adicionar consultor..."
              className="w-44 rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddConsultantSalary}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-neutral"
            >
              <Plus className="h-3.5 w-3.5 text-brand-text" />
              Incluir
            </button>
          </div>
        </div>

        {consultantKeys.length === 0 ? (
          <p className="mt-3 text-xs text-ink-muted">
            Nenhum consultor encontrado ainda nas importações ou Equipe. Adicione manualmente acima caso deseje.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {consultantKeys.map(({ normKey, label }) => {
              const currentSalary = cfg.salariosPorConsultor?.[normKey] ?? null;
              return (
                <div
                  key={normKey}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <StaffAvatar name={label} roleLabel="Consultor" size="xs" />
                    <span className="min-w-0 truncate text-xs font-semibold text-ink">
                      {label}
                    </span>
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={currentSalary ?? ''}
                    placeholder={cfg.salarioAtual != null ? `Padrão ${cfg.salarioAtual}` : 'Padrão'}
                    onChange={(e) => {
                      const raw = e.target.value;
                      updateCfg((p) => {
                        const nextMap = { ...(p.salariosPorConsultor || {}) };
                        if (raw === '') {
                          delete nextMap[normKey];
                        } else {
                          const num = Number(raw);
                          if (Number.isFinite(num)) nextMap[normKey] = num;
                        }
                        return { ...p, salariosPorConsultor: nextMap };
                      });
                    }}
                    className="w-28 rounded-lg border border-border bg-card px-2.5 py-1.5 text-right text-xs font-semibold text-ink tabular-nums focus:border-brand focus:outline-none"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bonificação extra Pneus, Acessórios, Staff e Pro Honda */}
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
        <div className="glass-card rounded-2xl border p-5">
          <h3 className="font-display text-sm font-bold text-ink">
            Bonificação extra — Staff
          </h3>
          <p className="mt-1 text-xs text-ink-muted">
            Apto quem vender pelo menos a meta. Ganha somente o maior vendedor apto (empate não atribui). Bonificação não entra no cálculo de DSR.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <NumField
              label="Meta de venda"
              suffix="R$"
              value={cfg.extraStaff.meta}
              onChange={(v) =>
                updateCfg((p) => ({ ...p, extraStaff: { ...p.extraStaff, meta: v } }))
              }
            />
            <NumField
              label="Valor do prêmio"
              suffix="R$"
              value={cfg.extraStaff.premio}
              onChange={(v) =>
                updateCfg((p) => ({ ...p, extraStaff: { ...p.extraStaff, premio: v } }))
              }
            />
          </div>
      </div>
        <div className="glass-card rounded-2xl border p-5">
          <h3 className="font-display text-sm font-bold text-ink">
            Bonificação extra — Pro Honda
          </h3>
          <p className="mt-1 text-xs text-ink-muted">
            Apto quem vender pelo menos a meta. Ganha somente o maior vendedor apto (empate não atribui). Bonificação não entra no cálculo de DSR.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <NumField
              label="Meta de venda"
              suffix="R$"
              value={cfg.extraProHonda.meta}
              onChange={(v) =>
                updateCfg((p) => ({ ...p, extraProHonda: { ...p.extraProHonda, meta: v } }))
              }
            />
            <NumField
              label="Valor do prêmio"
              suffix="R$"
              value={cfg.extraProHonda.premio}
              onChange={(v) =>
                updateCfg((p) => ({ ...p, extraProHonda: { ...p.extraProHonda, premio: v } }))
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
