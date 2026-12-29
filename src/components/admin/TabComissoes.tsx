import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeDollarSign, Camera, Plus, RotateCcw, Save, Trash2, UserPlus, X } from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, firestore as db } from '../../lib/firebase';
import {
  BATERIA_HONDA_CODIGOS,
  buildCanonicalConsultants,
  buildCanonicalTecnicos,
  COMISSOES_CONFIG_DOC_ID,
  defaultComissoesConfig,
  getMetasDoConsultor,
  getMetasDoTecnico,
  isBateriaHondaCode,
  isLimpezaCapaceteText,
  isPersonExcluded,
  mergeComissoesConfig,
  mesAtualKey,
  resolverMetasDoMes,
  sanitizeMetasPorMes,
  metaTotalConsultor,
  normalizeCode,
  normalizeKey,
  SALARIO_PADRAO_DEFAULT,
  sanitizeExcludedKeyList,
  sanitizeMetasPorConsultor,
  sanitizeNameList,
  seedBonificacoes,
  seedBonificacoesTecnico,
  type BonificacaoProduto,
  type CanonicalConsultant,
  type ComissoesConfig,
  type ExtraCategoria,
  type MetaConsultor,
  type PercentuaisFaixa,
  type ProdutoMinimo,
  type StaffAliasSource,
} from '../../utils/comissoesBonificacoes';
import { hasFirebaseStaffSession, subscribeStaffProfiles } from '../../lib/staffProfiles';
import { syncStaffTeamPhotosToCacheSync } from '../../lib/staffPhotoCache';
import {
  compressTecnicoPhotoFile,
  deleteTecnicoPhoto,
  findTecnicoPhoto,
  saveTecnicoPhoto,
  subscribeTecnicoPhotos,
  type TecnicoPhotoMimeType,
  type TecnicoPhotoRecord,
} from '../../lib/tecnicoPhotos';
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

const clampNullableNumber = (v: number | null | undefined, max: number): number | null => {
  if (v == null || !Number.isFinite(v) || v < 0) return null;
  return Math.min(v, max);
};

function cleanPercentuaisPayload(p: PercentuaisFaixa | null | undefined): PercentuaisFaixa {
  return {
    semBater: clampNullableNumber(p?.semBater, 100),
    batendo: clampNullableNumber(p?.batendo, 100),
    acima10: clampNullableNumber(p?.acima10, 100),
  };
}

function cleanExtraPayload(e: ExtraCategoria | null | undefined): ExtraCategoria {
  return {
    meta: clampNullableNumber(e?.meta, 100_000_000),
    premio: clampNullableNumber(e?.premio, 1_000_000),
  };
}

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
  return (list || [])
    .map((b) => ({
      codigo: String(b.codigo || '').trim().slice(0, 60),
      descricao: String(b.descricao || '').trim().slice(0, 200),
      valor: clampNullableNumber(b.valor, 1_000_000),
    }))
    .filter((b) => b.codigo || b.descricao || b.valor != null)
    .slice(0, 1000);
}

function cleanMetasPayload(map: Record<string, MetaConsultor>) {
  const cleaned = sanitizeMetasPorConsultor(map);
  const out: Record<string, MetaConsultor> = {};
  let count = 0;
  for (const [k, v] of Object.entries(cleaned)) {
    if (count >= 500) break;
    const safeKey = String(k || '').trim().slice(0, 120);
    if (!safeKey) continue;
    if (v.salario != null || v.metaPecas != null || v.metaMaoObra != null) {
      out[safeKey] = {
        salario: clampNullableNumber(v.salario, 1_000_000),
        metaPecas: clampNullableNumber(v.metaPecas, 100_000_000),
        metaMaoObra: clampNullableNumber(v.metaMaoObra, 100_000_000),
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
  isTecnico = false,
  tecnicoPhotos = [],
  uploadingPhotoKey = null,
  onUploadPhoto,
  onRemovePhoto,
  onRequestRemovePerson,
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
  isTecnico?: boolean;
  tecnicoPhotos?: TecnicoPhotoRecord[];
  uploadingPhotoKey?: string | null;
  onUploadPhoto?: (c: CanonicalConsultant, file: File) => void;
  onRemovePhoto?: (c: CanonicalConsultant) => void;
  onRequestRemovePerson: (c: CanonicalConsultant) => void;
}) {
  const [confirmRemoveKey, setConfirmRemoveKey] = useState<string | null>(null);
  const salaryPlaceholder =
    defaultSalary != null ? `Padrão ${defaultSalary}` : `Padrão ${SALARIO_PADRAO_DEFAULT}`;

  return (
    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
      {items.map((c) => {
        const metas = getMeta(c);
        const total = metaTotalConsultor(metas);
        const extraAliases = c.rawNames.filter((name) => normalizeKey(name) !== c.key);
        const photoRecord = isTecnico ? findTecnicoPhoto(tecnicoPhotos, c) : null;
        const isUploading = uploadingPhotoKey === c.key;
        const isConfirmingRemove = confirmRemoveKey === c.key;
        const inputId = `tec-photo-${c.key.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

        return (
          <div
            key={c.key}
            className="glass-soft rounded-xl border border-border/80 bg-surface p-3.5"
          >
            <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <StaffAvatar
                  name={c.label}
                  roleLabel={roleLabel}
                  size={isTecnico ? 'sm' : 'xs'}
                  photoUrl={photoRecord?.dataUrl}
                />
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-ink">{c.label}</div>
                  {extraAliases.length > 0 && (
                    <div className="truncate text-[10px] text-ink-muted">
                      Vínculos: {extraAliases.join(', ')}
                    </div>
                  )}
                  {isTecnico && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <input
                        id={inputId}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        disabled={isUploading}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file && onUploadPhoto) onUploadPhoto(c, file);
                        }}
                      />
                      <label
                        htmlFor={inputId}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2 py-0.5 text-[10px] font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text ${
                          isUploading ? 'pointer-events-none opacity-60' : ''
                        }`}
                      >
                        <Camera className="h-3 w-3 text-brand-text" />
                        {isUploading
                          ? 'Salvando foto...'
                          : photoRecord
                            ? 'Trocar foto'
                            : 'Cadastrar foto'}
                      </label>
                      {photoRecord && onRemovePhoto && (
                        <button
                          type="button"
                          disabled={isUploading}
                          onClick={() => onRemovePhoto(c)}
                          className="inline-flex cursor-pointer items-center gap-0.5 rounded-lg px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted hover:bg-surface-neutral hover:text-brand-text disabled:opacity-60"
                        >
                          <X className="h-3 w-3" />
                          Remover foto
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                <div className="text-right">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    Meta total (R$)
                  </div>
                  <div className="text-xs font-black text-ink tabular-nums">{fmtBRL(total)}</div>
                </div>

                {!isConfirmingRemove ? (
                  <button
                    type="button"
                    aria-label={`Excluir ${roleLabel.toLowerCase()} ${c.label}`}
                    onClick={() => setConfirmRemoveKey(c.key)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted transition-colors hover:bg-brand-soft hover:text-brand-text"
                  >
                    <Trash2 className="h-3 w-3" />
                    Excluir
                  </button>
                ) : (
                  <div className="flex items-center gap-1 rounded-lg border border-brand/40 bg-brand-soft/60 px-1.5 py-1">
                    <span className="text-[10px] font-semibold text-ink">Remover?</span>
                    <button
                      type="button"
                      aria-label={`Confirmar exclusão de ${c.label}`}
                      onClick={() => {
                        setConfirmRemoveKey(null);
                        onRequestRemovePerson(c);
                      }}
                      className="cursor-pointer rounded bg-brand px-1.5 py-0.5 text-[10px] font-bold text-on-brand hover:bg-brand-hover"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveKey(null)}
                      className="cursor-pointer rounded bg-card px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted hover:text-ink"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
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
  showBatteryTierNote = false,
}: {
  items: BonificacaoProduto[];
  labelPrefix: string;
  onChangeRow: (idx: number, patch: Partial<BonificacaoProduto>) => void;
  onRemoveRow: (idx: number) => void;
  showBatteryTierNote?: boolean;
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
          {items.map((b, idx) => {
            const isBatteryRow = showBatteryTierNote && isBateriaHondaCode(b.codigo);
            const isCodeLessLimpeza =
              showBatteryTierNote && !normalizeCode(b.codigo) && isLimpezaCapaceteText(b.descricao);
            return (
              <tr key={`${labelPrefix}-${b.codigo || normalizeKey(b.descricao) || 'novo'}-${idx}`}>
                <td className="py-2 pr-3">
                  <input
                    type="text"
                    value={b.codigo}
                    placeholder="sem código"
                    onChange={(e) => onChangeRow(idx, { codigo: e.target.value })}
                    className="w-36 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-mono text-ink placeholder:font-sans placeholder:text-ink-muted/60 focus:border-brand focus:outline-none"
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
                  {isCodeLessLimpeza && (
                    <span className="mt-0.5 block text-[10px] text-ink-muted">
                      Sem código — vincula pela descrição contendo “limpeza” e “capacete” (só consultor).
                    </span>
                  )}
                </td>
                <td className="py-2 pr-3">
                  {isBatteryRow ? (
                    <div className="w-40 rounded-lg border border-border/80 bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink-muted">
                      Faixa mensal (ver acima)
                    </div>
                  ) : (
                    <input
                      type="number"
                      step="any"
                      min="0"
                      aria-label={`Valor ${labelPrefix} ${b.codigo || b.descricao || idx + 1}`}
                      value={b.valor ?? ''}
                      placeholder="em branco"
                      onChange={(e) => onChangeRow(idx, { valor: parseNullableNonNeg(e.target.value) })}
                      className="w-32 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-ink tabular-nums placeholder:text-ink-muted/60 focus:border-brand focus:outline-none"
                    />
                  )}
                </td>
                <td className="py-2 text-right">
                  <button
                    type="button"
                    onClick={() => onRemoveRow(idx)}
                    aria-label={`Remover produto ${labelPrefix} ${b.codigo || b.descricao || idx + 1}`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-text hover:bg-brand-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remover
                  </button>
                </td>
              </tr>
            );
          })}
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
  const [mesMetas, setMesMetas] = useState(mesAtualKey());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [knownConsultants, setKnownConsultants] = useState<string[]>([]);
  const [knownTecnicos, setKnownTecnicos] = useState<string[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffAliasSource[]>([]);
  const [seededProducts, setSeededProducts] = useState<ProdutoMinimo[]>([]);
  const [newConsultorOpen, setNewConsultorOpen] = useState(false);
  const [newConsultorInput, setNewConsultorInput] = useState('');
  const [newConsultorSalario, setNewConsultorSalario] = useState('');
  const [newConsultorMetaPecas, setNewConsultorMetaPecas] = useState('');
  const [newConsultorMetaMO, setNewConsultorMetaMO] = useState('');

  const [newTecnicoOpen, setNewTecnicoOpen] = useState(false);
  const [newTecnicoInput, setNewTecnicoInput] = useState('');
  const [newTecnicoSalario, setNewTecnicoSalario] = useState('');
  const [newTecnicoMetaPecas, setNewTecnicoMetaPecas] = useState('');
  const [newTecnicoMetaMO, setNewTecnicoMetaMO] = useState('');
  const [newTecnicoPhoto, setNewTecnicoPhoto] = useState<{
    mimeType: TecnicoPhotoMimeType;
    dataUrl: string;
  } | null>(null);
  const [newTecnicoPhotoBusy, setNewTecnicoPhotoBusy] = useState(false);

  const [tecnicoPhotos, setTecnicoPhotos] = useState<TecnicoPhotoRecord[]>([]);
  const [uploadingPhotoKey, setUploadingPhotoKey] = useState<string | null>(null);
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
    const unsubTecPhotos = subscribeTecnicoPhotos((photos) => {
      if (cancelled) return;
      setTecnicoPhotos(photos);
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
      } catch (err) {
        if (!cancelled) {
          const code = (err as { code?: string })?.code;
          setStatusMsg(
            code === 'permission-denied'
              ? 'Sem permissão para ler as configurações no Firebase. Confirme que você entrou com uma conta Gestor/Admin verificada.'
              : 'Não foi possível carregar as configurações do Firebase. Confira sua sessão.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
      unsubProfiles();
      unsubTecPhotos();
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

  const persistConfig = useCallback(
    async (targetCfg: ComissoesConfig, isAuto = false) => {
      const fbUser = auth.currentUser;
      if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
        const msg =
          'Conecte o login Firebase (Gestor/Admin com e-mail verificado) para salvar comissões, bonificações e metas na nuvem.';
        setStatusMsg(msg);
        if (isAuto) onAutoSaveError?.(msg);
        else onToast('error', msg);
        return;
      }
      setSaving(true);
      if (isAuto) onAutoSaveStart?.();
      const payload = {
        configId: COMISSOES_CONFIG_DOC_ID,
        salarioAtual: clampNullableNumber(targetCfg.salarioAtual, 1_000_000),
        metasPorConsultor: cleanMetasPayload(targetCfg.metasPorConsultor),
        metasPorTecnico: cleanMetasPayload(targetCfg.metasPorTecnico),
        metasPorMes: sanitizeMetasPorMes(targetCfg.metasPorMes),
        consultoresAdicionados: sanitizeNameList(targetCfg.consultoresAdicionados, 200),
        tecnicosAdicionados: sanitizeNameList(targetCfg.tecnicosAdicionados, 200),
        consultoresExcluidos: sanitizeExcludedKeyList(targetCfg.consultoresExcluidos, 200),
        tecnicosExcluidos: sanitizeExcludedKeyList(targetCfg.tecnicosExcluidos, 200),
        percentuaisPecas: cleanPercentuaisPayload(targetCfg.percentuaisPecas),
        percentuaisMaoObra: cleanPercentuaisPayload(targetCfg.percentuaisMaoObra),
        percentuaisPecasTecnico: cleanPercentuaisPayload(targetCfg.percentuaisPecasTecnico),
        percentuaisMaoObraTecnico: cleanPercentuaisPayload(targetCfg.percentuaisMaoObraTecnico),
        dsrPercentual: clampNullableNumber(targetCfg.dsrPercentual ?? 16, 200),
        bonificacoesProdutos: cleanBonificacoesPayload(targetCfg.bonificacoesProdutos),
        bonificacoesProdutosTecnico: cleanBonificacoesPayload(
          targetCfg.bonificacoesProdutosTecnico
        ),
        extraPneus: cleanExtraPayload(targetCfg.extraPneus),
        extraAcessorios: cleanExtraPayload(targetCfg.extraAcessorios),
        updatedByUid: String(fbUser.uid).slice(0, 128),
        updatedByName: String(
          currentUser?.name || fbUser.displayName || fbUser.email || 'Gestor'
        )
          .trim()
          .slice(0, 120) || 'Gestor',
        updatedAt: new Date().toISOString(),
      };

      try {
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
        const code = String((err as { code?: string })?.code || '');
        const approxBytes = (() => {
          try {
            return new Blob([JSON.stringify(payload)]).size;
          } catch {
            return JSON.stringify(payload).length;
          }
        })();
        console.error('[TabComissoes] Falha ao salvar internal_config/comissoes_bonificacoes', {
          code,
          approxBytes,
          keys: Object.keys(payload),
          metasConsultorCount: Object.keys(payload.metasPorConsultor).length,
          metasTecnicoCount: Object.keys(payload.metasPorTecnico).length,
          bonifCount: payload.bonificacoesProdutos.length,
          bonifTecCount: payload.bonificacoesProdutosTecnico.length,
          emailVerified: Boolean(fbUser.emailVerified),
          hasEmail: Boolean(fbUser.email),
        });

        let msg: string;
        if (code === 'permission-denied') {
          msg = fbUser.emailVerified
            ? `Permissão negada ao salvar comissões (${approxBytes} bytes). Confirme se sua conta está ativa como Gestor/Admin na Equipe Autorizada e se as regras foram publicadas.`
            : 'Permissão negada ao salvar comissões: sua sessão Firebase não está com e-mail verificado. Saia e entre novamente pelo login Google autorizado (Gestor/Admin).';
        } else if (err instanceof Error) {
          msg = `Erro ao salvar comissões, bonificações e metas: ${err.message}`;
        } else {
          msg = 'Não foi possível salvar comissões, bonificações e metas no Firebase.';
        }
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

  const allCanonicalConsultants = useMemo(
    () =>
      buildCanonicalConsultants(
        staffProfiles,
        [
          ...knownConsultants,
          ...(cfg.consultoresAdicionados || []),
          ...Object.keys(cfg.metasPorConsultor || {}),
        ],
        { includePrimaryDefaults: true }
      ),
    [staffProfiles, knownConsultants, cfg.consultoresAdicionados, cfg.metasPorConsultor]
  );

  const canonicalConsultants = useMemo(
    () => allCanonicalConsultants.filter((c) => !isPersonExcluded(c, cfg.consultoresExcluidos)),
    [allCanonicalConsultants, cfg.consultoresExcluidos]
  );

  const excludedConsultants = useMemo(
    () => allCanonicalConsultants.filter((c) => isPersonExcluded(c, cfg.consultoresExcluidos)),
    [allCanonicalConsultants, cfg.consultoresExcluidos]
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

  const allCanonicalTecnicos = useMemo(
    () =>
      buildCanonicalTecnicos(staffProfiles, [
        ...knownTecnicos,
        ...(cfg.tecnicosAdicionados || []),
        ...Object.keys(cfg.metasPorTecnico || {}),
      ]),
    [staffProfiles, knownTecnicos, cfg.tecnicosAdicionados, cfg.metasPorTecnico]
  );

  const canonicalTecnicos = useMemo(
    () => allCanonicalTecnicos.filter((t) => !isPersonExcluded(t, cfg.tecnicosExcluidos)),
    [allCanonicalTecnicos, cfg.tecnicosExcluidos]
  );

  const excludedTecnicos = useMemo(
    () => allCanonicalTecnicos.filter((t) => isPersonExcluded(t, cfg.tecnicosExcluidos)),
    [allCanonicalTecnicos, cfg.tecnicosExcluidos]
  );

  const handleAddConsultant = () => {
    const clean = newConsultorInput.trim().slice(0, 120);
    const norm = normalizeKey(clean);
    if (!norm) {
      onToast('error', 'Informe o nome do consultor.');
      return;
    }
    const matched = allCanonicalConsultants.find(
      (c) => c.key === norm || c.aliases.includes(norm)
    );
    const targetKey = matched ? matched.key : norm;
    const targetAliases = new Set([norm, targetKey, ...(matched?.aliases || [])]);
    const salario = parseNullableNonNeg(newConsultorSalario);
    const metaPecas = parseNullableNonNeg(newConsultorMetaPecas);
    const metaMaoObra = parseNullableNonNeg(newConsultorMetaMO);

    setKnownConsultants((prev) =>
      prev.some((p) => normalizeKey(p) === norm) ? prev : [...prev, clean]
    );
    updateCfg((prev) => {
      const nextAdded = sanitizeNameList([...(prev.consultoresAdicionados || []), clean]);
      const nextExcluded = sanitizeExcludedKeyList(prev.consultoresExcluidos).filter(
        (k) => !targetAliases.has(k)
      );
      const nextMetas = { ...resolverMetasDoMes(prev, mesMetas).metasPorConsultor };
      if (salario != null || metaPecas != null || metaMaoObra != null) {
        nextMetas[targetKey] = {
          salario: salario ?? nextMetas[targetKey]?.salario ?? null,
          metaPecas: metaPecas ?? nextMetas[targetKey]?.metaPecas ?? null,
          metaMaoObra: metaMaoObra ?? nextMetas[targetKey]?.metaMaoObra ?? null,
        };
      }
      return {
        ...prev,
        consultoresAdicionados: nextAdded,
        consultoresExcluidos: nextExcluded,
        metasPorConsultor: nextMetas, metasPorMes: { ...(prev.metasPorMes || {}), [mesMetas]: { metasPorConsultor: nextMetas, metasPorTecnico: resolverMetasDoMes(prev, mesMetas).metasPorTecnico, extraPneus: resolverMetasDoMes(prev, mesMetas).extraPneus, extraAcessorios: resolverMetasDoMes(prev, mesMetas).extraAcessorios } },
      };
    });
    if (!matched?.isPrimary) setShowOtherConsultants(true);
    setNewConsultorInput('');
    setNewConsultorSalario('');
    setNewConsultorMetaPecas('');
    setNewConsultorMetaMO('');
    setNewConsultorOpen(false);
    onToast('success', `Consultor "${matched?.label || clean}" adicionado à lista ativa.`);
  };

  const handleRemoveConsultant = (c: CanonicalConsultant) => {
    const aliasSet = new Set([c.key, ...c.aliases]);
    updateCfg((prev) => ({
      ...prev,
      consultoresAdicionados: sanitizeNameList(prev.consultoresAdicionados).filter(
        (n) => !aliasSet.has(normalizeKey(n))
      ),
      consultoresExcluidos: sanitizeExcludedKeyList([...(prev.consultoresExcluidos || []), c.key]),
    }));
    onToast(
      'success',
      `"${c.label}" saiu da lista ativa de comissões. Histórico e vendas importadas foram mantidos — clique em Adicionar consultor para readicionar.`
    );
  };

  const handlePickNewTecnicoPhoto = async (file: File) => {
    setNewTecnicoPhotoBusy(true);
    try {
      const res = await compressTecnicoPhotoFile(file);
      if (!res.ok) {
        onToast('error', res.error);
        return;
      }
      setNewTecnicoPhoto({ mimeType: res.mimeType, dataUrl: res.dataUrl });
    } finally {
      setNewTecnicoPhotoBusy(false);
    }
  };

  const handleAddTecnico = async () => {
    const clean = newTecnicoInput.trim().slice(0, 120);
    const norm = normalizeKey(clean);
    if (!norm) {
      onToast('error', 'Informe o nome do técnico.');
      return;
    }
    const matched = allCanonicalTecnicos.find((t) => t.key === norm || t.aliases.includes(norm));
    const targetKey = matched ? matched.key : norm;
    const targetLabel = matched ? matched.label : clean;
    const targetAliases = new Set([norm, targetKey, ...(matched?.aliases || [])]);
    const salario = parseNullableNonNeg(newTecnicoSalario);
    const metaPecas = parseNullableNonNeg(newTecnicoMetaPecas);
    const metaMaoObra = parseNullableNonNeg(newTecnicoMetaMO);

    setKnownTecnicos((prev) =>
      prev.some((p) => normalizeKey(p) === norm) ? prev : [...prev, clean]
    );
    updateCfg((prev) => {
      const nextAdded = sanitizeNameList([...(prev.tecnicosAdicionados || []), clean]);
      const nextExcluded = sanitizeExcludedKeyList(prev.tecnicosExcluidos).filter(
        (k) => !targetAliases.has(k)
      );
      const nextMetas = { ...resolverMetasDoMes(prev, mesMetas).metasPorTecnico };
      if (salario != null || metaPecas != null || metaMaoObra != null) {
        nextMetas[targetKey] = {
          salario: salario ?? nextMetas[targetKey]?.salario ?? null,
          metaPecas: metaPecas ?? nextMetas[targetKey]?.metaPecas ?? null,
          metaMaoObra: metaMaoObra ?? nextMetas[targetKey]?.metaMaoObra ?? null,
        };
      }
      return {
        ...prev,
        tecnicosAdicionados: nextAdded,
        tecnicosExcluidos: nextExcluded,
        metasPorTecnico: nextMetas, metasPorMes: { ...(prev.metasPorMes || {}), [mesMetas]: { metasPorConsultor: resolverMetasDoMes(prev, mesMetas).metasPorConsultor, metasPorTecnico: nextMetas, extraPneus: resolverMetasDoMes(prev, mesMetas).extraPneus, extraAcessorios: resolverMetasDoMes(prev, mesMetas).extraAcessorios } },
      };
    });

    if (newTecnicoPhoto) {
      try {
        const saved = await saveTecnicoPhoto({
          techKey: targetKey,
          name: targetLabel,
          mimeType: newTecnicoPhoto.mimeType,
          dataUrl: newTecnicoPhoto.dataUrl,
          currentUserName: currentUser?.name,
        });
        setTecnicoPhotos((prev) => [
          ...prev.filter((p) => p.photoId !== saved.photoId),
          saved,
        ]);
      } catch (err) {
        onToast(
          'error',
          err instanceof Error
            ? `Técnico adicionado, mas não foi possível salvar a foto: ${err.message}`
            : 'Técnico adicionado, mas não foi possível salvar a foto.'
        );
      }
    }

    setNewTecnicoInput('');
    setNewTecnicoSalario('');
    setNewTecnicoMetaPecas('');
    setNewTecnicoMetaMO('');
    setNewTecnicoPhoto(null);
    setNewTecnicoOpen(false);
    onToast('success', `Técnico "${targetLabel}" adicionado à lista ativa.`);
  };

  const handleRemoveTecnico = (t: CanonicalConsultant) => {
    const aliasSet = new Set([t.key, ...t.aliases]);
    updateCfg((prev) => ({
      ...prev,
      tecnicosAdicionados: sanitizeNameList(prev.tecnicosAdicionados).filter(
        (n) => !aliasSet.has(normalizeKey(n))
      ),
      tecnicosExcluidos: sanitizeExcludedKeyList([...(prev.tecnicosExcluidos || []), t.key]),
    }));
    onToast(
      'success',
      `"${t.label}" saiu da lista ativa de comissões. Histórico e vendas importadas foram mantidos — clique em Adicionar técnico para readicionar.`
    );
  };

  const handleUploadTecnicoPhoto = async (c: CanonicalConsultant, file: File) => {
    if (!hasFirebaseStaffSession(auth.currentUser)) {
      onToast(
        'error',
        'Conecte o login Firebase (Gestor/Admin) para salvar fotos de técnicos.'
      );
      return;
    }
    setUploadingPhotoKey(c.key);
    try {
      const compressed = await compressTecnicoPhotoFile(file);
      if (!compressed.ok) {
        onToast('error', compressed.error);
        return;
      }
      const saved = await saveTecnicoPhoto({
        techKey: c.key,
        name: c.label,
        mimeType: compressed.mimeType,
        dataUrl: compressed.dataUrl,
        currentUserName: currentUser?.name,
      });
      setTecnicoPhotos((prev) => [...prev.filter((p) => p.photoId !== saved.photoId), saved]);
      onToast('success', `Foto interna de "${c.label}" atualizada.`);
    } catch (err) {
      const code = String((err as { code?: string })?.code || '');
      onToast(
        'error',
        code === 'permission-denied'
          ? 'Sem permissão para salvar foto do técnico. Confirme login Google (Gestor/Admin) e regras publicadas.'
          : err instanceof Error
            ? `Erro ao salvar foto de "${c.label}": ${err.message}`
            : `Não foi possível salvar a foto de "${c.label}".`
      );
    } finally {
      setUploadingPhotoKey(null);
    }
  };

  const handleRemoveTecnicoPhoto = async (c: CanonicalConsultant) => {
    setUploadingPhotoKey(c.key);
    try {
      await deleteTecnicoPhoto({ techKey: c.key, name: c.label, aliases: c.aliases });
      setTecnicoPhotos((prev) =>
        prev.filter((p) => normalizeKey(p.techKey) !== c.key && normalizeKey(p.name) !== c.key)
      );
      onToast('success', `Foto interna de "${c.label}" removida.`);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error
          ? `Erro ao remover foto: ${err.message}`
          : 'Não foi possível remover a foto do técnico.'
      );
    } finally {
      setUploadingPhotoKey(null);
    }
  };

  const metasDoMesAtual = resolverMetasDoMes(cfg, mesMetas);
  const updateExtraMes = (campo: 'extraPneus' | 'extraAcessorios', chave: 'meta' | 'premio', v: number) => updateCfg((p) => { const r = resolverMetasDoMes(p, mesMetas); const extra = { ...r[campo], [chave]: v }; return { ...p, metasPorMes: { ...(p.metasPorMes || {}), [mesMetas]: { metasPorConsultor: r.metasPorConsultor, metasPorTecnico: r.metasPorTecnico, extraPneus: campo === 'extraPneus' ? extra : r.extraPneus, extraAcessorios: campo === 'extraAcessorios' ? extra : r.extraAcessorios } } }; });
  const updatePersonMeta = (
    target: 'metasPorConsultor' | 'metasPorTecnico',
    canonicalKey: string,
    aliasKeys: string[],
    field: 'salario' | 'metaPecas' | 'metaMaoObra',
    raw: string
  ) => {
    const parsed = parseNullableNonNeg(raw);
    updateCfg((prev) => {
      const resolvidas = resolverMetasDoMes(prev, mesMetas);
      const nextMap: Record<string, MetaConsultor> = { ...(resolvidas[target] || {}) };
      const current =
        target === 'metasPorConsultor'
          ? getMetasDoConsultor(prev, canonicalKey, aliasKeys, mesMetas)
          : getMetasDoTecnico(prev, canonicalKey, aliasKeys, mesMetas);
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
      return { ...prev, metasPorMes: { ...(prev.metasPorMes || {}), [mesMetas]: { metasPorConsultor: target === 'metasPorConsultor' ? nextMap : resolvidas.metasPorConsultor, metasPorTecnico: target === 'metasPorTecnico' ? nextMap : resolvidas.metasPorTecnico, extraPneus: resolvidas.extraPneus, extraAcessorios: resolvidas.extraAcessorios } } };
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
              <span>Total = salário + comissões + bonificações + DSR</span></p><div className="mt-3 flex flex-wrap items-center gap-2"><label className="text-xs font-semibold text-ink" htmlFor="mes-metas">Mês das metas</label><input id="mes-metas" type="month" value={mesMetas} onChange={(e) => e.target.value && setMesMetas(e.target.value)} className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink" /><span className="text-xs text-ink-muted">{metasDoMesAtual.propria ? 'Meta própria deste mês.' : metasDoMesAtual.mesOrigem ? 'Herdada de ' + metasDoMesAtual.mesOrigem + ' — edite para criar a meta deste mês.' : 'Herdada da meta atual — edite para criar a meta deste mês.'} Meses seguintes herdam esta meta até serem alterados.</span></div><p className="hidden">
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
              Salário (em branco usa o padrão {fmtBRL(cfg.salarioAtual ?? SALARIO_PADRAO_DEFAULT)}), meta de peças, meta de mão de obra e meta total no mesmo card. Fotos vêm da Equipe Autorizada.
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
            <button
              type="button"
              onClick={() => setNewConsultorOpen((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text"
            >
              <UserPlus className="h-3.5 w-3.5 text-brand-text" />
              {newConsultorOpen ? 'Fechar' : 'Adicionar consultor'}
            </button>
          </div>
        </div>

        {newConsultorOpen && (
          <div className="mt-3 rounded-xl border border-brand/30 bg-surface p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="block text-[11px] font-semibold text-ink-muted sm:col-span-2">
                <span>Nome do consultor *</span>
                <input
                  type="text"
                  value={newConsultorInput}
                  onChange={(e) => setNewConsultorInput(e.target.value)}
                  placeholder="Ex.: Maria Souza"
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </label>
              <label className="block text-[11px] font-semibold text-ink-muted">
                <span>Salário (R$)</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newConsultorSalario}
                  onChange={(e) => setNewConsultorSalario(e.target.value)}
                  placeholder={`Padrão ${cfg.salarioAtual ?? SALARIO_PADRAO_DEFAULT}`}
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
                />
              </label>
              <div className="hidden sm:block" />
              <label className="block text-[11px] font-semibold text-ink-muted">
                <span>Meta de peças (R$)</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newConsultorMetaPecas}
                  onChange={(e) => setNewConsultorMetaPecas(e.target.value)}
                  placeholder="em branco"
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
                />
              </label>
              <label className="block text-[11px] font-semibold text-ink-muted">
                <span>Meta de mão de obra (R$)</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newConsultorMetaMO}
                  onChange={(e) => setNewConsultorMetaMO(e.target.value)}
                  placeholder="em branco"
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
                />
              </label>
              <div className="flex items-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddConsultant}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-on-brand hover:bg-brand-hover"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Confirmar inclusão
                </button>
                <button
                  type="button"
                  onClick={() => setNewConsultorOpen(false)}
                  className="cursor-pointer rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}

        {excludedConsultants.length > 0 && (
          <p className="mt-2.5 text-[11px] text-ink-muted">
            Removido(s) da lista ativa (histórico preservado):{' '}
            <strong className="text-ink">
              {excludedConsultants.map((c) => c.label).join(', ')}
            </strong>
            . Use &ldquo;Adicionar consultor&rdquo; para readicionar.
          </p>
        )}

        {visibleConsultants.length === 0 ? (
          <p className="mt-3 text-xs text-ink-muted">
            Nenhum consultor ativo no momento. Clique em &ldquo;Adicionar consultor&rdquo; acima para incluir.
          </p>
        ) : (
          <MetaCardsGrid
            items={visibleConsultants}
            roleLabel="Consultor"
            defaultSalary={cfg.salarioAtual}
            getMeta={(c) => getMetasDoConsultor(cfg, c.key, c.aliases, mesMetas)}
            onUpdateField={(key, aliases, field, raw) =>
              updatePersonMeta('metasPorConsultor', key, aliases, field, raw)
            }
            onRequestRemovePerson={handleRemoveConsultant}
          />
        )}
      </div>

      {/* Metas e salário integrados por técnico */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">Metas por técnico</h3>
            <p className="text-xs text-ink-muted">
              Técnicos carregados dos relatórios e da Equipe. Cadastre ou troque a foto interna direto no card (sem criar login) — ela aparece em Relatórios e telas internas. Salário em branco usa o padrão {fmtBRL(cfg.salarioAtual ?? SALARIO_PADRAO_DEFAULT)}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setNewTecnicoOpen((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text"
            >
              <UserPlus className="h-3.5 w-3.5 text-brand-text" />
              {newTecnicoOpen ? 'Fechar' : 'Adicionar técnico'}
            </button>
          </div>
        </div>

        {newTecnicoOpen && (
          <div className="mt-3 rounded-xl border border-brand/30 bg-surface p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="block text-[11px] font-semibold text-ink-muted sm:col-span-2">
                <span>Nome do técnico *</span>
                <input
                  type="text"
                  value={newTecnicoInput}
                  onChange={(e) => setNewTecnicoInput(e.target.value)}
                  placeholder="Ex.: João da Oficina"
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </label>
              <label className="block text-[11px] font-semibold text-ink-muted">
                <span>Salário (R$)</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newTecnicoSalario}
                  onChange={(e) => setNewTecnicoSalario(e.target.value)}
                  placeholder={`Padrão ${cfg.salarioAtual ?? SALARIO_PADRAO_DEFAULT}`}
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
                />
              </label>
              <div className="flex flex-col justify-end">
                <span className="text-[11px] font-semibold text-ink-muted">Foto interna (opcional)</span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id="new-tecnico-photo-input"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={newTecnicoPhotoBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void handlePickNewTecnicoPhoto(file);
                    }}
                  />
                  {newTecnicoPhoto && (
                    <img
                      src={newTecnicoPhoto.dataUrl}
                      alt="Prévia da foto do técnico"
                      className="h-8 w-8 rounded-full border border-border object-cover"
                    />
                  )}
                  <label
                    htmlFor="new-tecnico-photo-input"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:border-brand hover:text-brand-text ${
                      newTecnicoPhotoBusy ? 'pointer-events-none opacity-60' : ''
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5 text-brand-text" />
                    {newTecnicoPhotoBusy
                      ? 'Processando...'
                      : newTecnicoPhoto
                        ? 'Trocar'
                        : 'Escolher foto'}
                  </label>
                  {newTecnicoPhoto && (
                    <button
                      type="button"
                      onClick={() => setNewTecnicoPhoto(null)}
                      className="cursor-pointer rounded-lg p-1 text-ink-muted hover:text-brand-text"
                      aria-label="Limpar foto selecionada"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <label className="block text-[11px] font-semibold text-ink-muted">
                <span>Meta de peças (R$)</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newTecnicoMetaPecas}
                  onChange={(e) => setNewTecnicoMetaPecas(e.target.value)}
                  placeholder="em branco"
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
                />
              </label>
              <label className="block text-[11px] font-semibold text-ink-muted">
                <span>Meta de mão de obra (R$)</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newTecnicoMetaMO}
                  onChange={(e) => setNewTecnicoMetaMO(e.target.value)}
                  placeholder="em branco"
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
                />
              </label>
              <div className="flex items-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => void handleAddTecnico()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-on-brand hover:bg-brand-hover"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Confirmar inclusão
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewTecnicoOpen(false);
                    setNewTecnicoPhoto(null);
                  }}
                  className="cursor-pointer rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}

        {excludedTecnicos.length > 0 && (
          <p className="mt-2.5 text-[11px] text-ink-muted">
            Removido(s) da lista ativa (histórico preservado):{' '}
            <strong className="text-ink">
              {excludedTecnicos.map((t) => t.label).join(', ')}
            </strong>
            . Use &ldquo;Adicionar técnico&rdquo; para readicionar.
          </p>
        )}

        {canonicalTecnicos.length === 0 ? (
          <p className="mt-3 text-xs text-ink-muted">
            Nenhum técnico ativo encontrado ainda nos relatórios ou Equipe. Clique em &ldquo;Adicionar técnico&rdquo; acima para incluir.
          </p>
        ) : (
          <MetaCardsGrid
            items={canonicalTecnicos}
            roleLabel="Técnico"
            defaultSalary={cfg.salarioAtual}
            getMeta={(c) => getMetasDoTecnico(cfg, c.key, c.aliases, mesMetas)}
            onUpdateField={(key, aliases, field, raw) =>
              updatePersonMeta('metasPorTecnico', key, aliases, field, raw)
            }
            isTecnico
            tecnicoPhotos={tecnicoPhotos}
            uploadingPhotoKey={uploadingPhotoKey}
            onUploadPhoto={(c, file) => void handleUploadTecnicoPhoto(c, file)}
            onRemovePhoto={(c) => void handleRemoveTecnicoPhoto(c)}
            onRequestRemovePerson={handleRemoveTecnico}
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
              value={metasDoMesAtual.extraPneus.meta}
              onChange={(v) => updateExtraMes('extraPneus', 'meta', v)}
            />
            <NumField
              label="Valor do prêmio"
              suffix="R$"
              value={metasDoMesAtual.extraPneus.premio}
              onChange={(v) =>
                updateExtraMes('extraPneus', 'premio', v)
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
              value={metasDoMesAtual.extraAcessorios.meta}
              onChange={(v) =>
                updateExtraMes('extraAcessorios', 'meta', v)
              }
            />
            <NumField
              label="Valor do prêmio"
              suffix="R$"
              value={metasDoMesAtual.extraAcessorios.premio}
              onChange={(v) =>
                updateExtraMes('extraAcessorios', 'premio', v)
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
              Pré-cadastrados: códigos Staff dos relatórios, padrões da reunião, {BATERIA_HONDA_CODIGOS.join(', ')} e Limpeza Capacete (sem código). Valor em branco não soma.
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

        <div className="mt-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs text-ink-muted">
          <strong className="text-ink">Bateria Honda — faixa mensal (somente consultor):</strong>{' '}
          soma as unidades vendidas no mês dos 3 códigos juntos ({BATERIA_HONDA_CODIGOS.join(', ')}).{' '}
          Abaixo de 10 un. = <strong className="text-ink">R$ 0</strong> · 10 a 15 un. ={' '}
          <strong className="text-ink">R$ 3</strong> por todas as unidades · Acima de 15 un. ={' '}
          <strong className="text-ink">R$ 5</strong> por todas as unidades. Não soma também pelo valor fixo da tabela (sem dupla contagem). Técnico não recebe bateria.
        </div>

        <BonificacoesTable
          items={cfg.bonificacoesProdutos}
          labelPrefix="Consultor"
          showBatteryTierNote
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
