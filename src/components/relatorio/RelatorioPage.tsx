import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"; import PremiumDashboardSummary from "../dashboard/PremiumDashboardSummary"; import InternalThemeToggle from "../internal/InternalThemeToggle";
import { ChevronDown, RefreshCw, Upload, X } from "lucide-react";
import type {
  DailyMetricPoint,
  ProductCategoryFilter,
  ProductSaleCategoryKey,
  ProductSalesCategoryState,
  RelatorioFilters,
  RelatorioPayload,
} from "../../types/relatorio";
import {
  createDefaultRelatorioFilters,
  createEmptyRelatorioPayload,
  fetchRelatorioSnapshotPayload,
  formatCurrencyBRL,
  formatRelatorioLastUpdated,
  getMonthRangeBahia,
  RelatorioSyncError,
  syncRelatorioFromServer,
  uploadRelatorioObterDadosSnapshot,
} from "../../utils/relatorioSync";
import { getTodayBahiaIsoDate, isAllowedTecnico, isValidIsoDateString } from "../../utils/boxNormalize";
import type { AdminUser, PanelPageSeoConfig } from "../../types";
import { LocalExcelImportSection } from "../internal/LocalExcelImportSection";
import { ProductSalesSection } from "./ProductSalesSection";
import { StaffFirebaseAuthCard } from "../internal/StaffFirebaseAuthCard";
import ComissoesBonificacoesSection from "./ComissoesBonificacoesSection";
import OsEmAbertoSection from "./OsEmAbertoSection";import { ReuniaoSection } from "./ReuniaoSection";
import { isDefaultConsultantName } from "../../utils/consultantScope"; import { isMecanicoRole } from "../../lib/staffProfiles"; import { StaffAvatar } from "../internal/StaffAvatar";
import { useBrandLogo } from "../../utils/brandLogo";
import { getVendaEmissaoDate, getVendaEmissaoDateTime, getVendaReferenciaDateTime, getVendaReferenciaMonth } from "../../utils/vendaDate"; import { MetaProgresso, somaMetasOficina } from "./MetaProgresso";
import {
  computeYoYComparison,
  deriveYoYComparisonMonths,
  formatMonthLabelPtBR,
} from "../../utils/relatorioYoY";
import { YoYComparisonCard } from "./YoYComparisonCard"; import { loadComissoesConfig } from "./ComissoesBonificacoesSection";
import {
  getMetasDoConsultor,
  metaTotalConsultor,
  resolverMetasDoMes,
} from "../../utils/comissoesBonificacoes";
import {
  buildConsultorAndTecnicoRankings,
  type RankingSortMetric,
} from "../../utils/relatorioRankings";
import {
  loadAllCachedStaffPhotos,
  syncStaffTeamPhotosToCacheSync,
} from "../../lib/staffPhotoCache";
import {
  buildConsolidatedMixMercadorias,
  buildConsolidatedTopProdutos,
  buildProductCategoryDetailItems,
  computeProductCategoryProfitability,
  computeProductCategorySummaries,
  createEmptyAllProductStates,
  extractDistinctProductConsultores,
  filterProductSaleRecords,
  formatProductIsoDateBR,
  getMixCategoryDisplayLabel,
  isMissingProductSellerValue,
  PRODUCT_CATEGORY_META,
  PRODUCT_MISSING_SELLER_LABEL,
  PRODUCT_SALE_CATEGORY_KEYS,
} from "../../utils/relatorioProductSales";
import {
  loadAllLocalProductStates,
  loadAllSharedProductStates,
} from "../../utils/relatorioProductSalesStore";
import {
  adaptImportedRowsToRelatorioPayload,
  getImportedRelatorioDateBounds,
} from "../../utils/localSpreadsheetAdapters";
import {
  createEmptyTabImportState,
  type TabImportState,
} from "../../utils/localSpreadsheetImport";
import { loadTabImportState } from "../../utils/localSpreadsheetStore";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../../lib/firebase";
import {
  findMatchingStaffProfile,
  hasFirebaseStaffSession,
  resolveCurrentFirebaseStaffProfile,
  subscribeStaffProfiles,
} from "../../lib/staffProfiles";
import { subscribeTecnicoPhotos } from "../../lib/tecnicoPhotos";
import {
  loadSharedTabImportState,
  migrateLocalImportsToFirestore,
  subscribeSharedTabImport,
} from "../../utils/sharedSpreadsheetStore";
import {
  loadDataSourcesConfig,
  subscribeDataSourcesConfig,
} from "../../utils/dataSourcesConfig";
import { HistoryWindowBanner } from "../internal/HistoryWindowBanner";
import { OfflineSyncQueueBanner } from "../internal/OfflineSyncQueueBanner";
import { subscribeHistoryAccessRequests } from "../../lib/historyAccessRequests";
import {
  filterRowsByHistoryWindow,
  findCoveringApprovedHistoryRequest,
  getRollingSixMonthWindowSaoPaulo,
  isRangeBeforeHistoryWindow,
  type HistoryAccessRequestDoc,
} from "../../utils/historyWindow";
import {
  buildConsultantScope,
  filterRowsByConsultantScope,
  resolveLockedConsultantLabel,
  scopeRelatorioPayloadForConsultant,
} from "../../utils/consultantScope";
import {
  DEFAULT_UNIT_ID,
  enforceUnitQueryParam,
  getUnitLabel,
  persistUnitSelection,
  readPersistedUnitSelection,
  resolveAllowedUnitsForUser,
  resolveEffectiveUnit,
  UNIT_OPTIONS,
  type UnitId,
} from "../../utils/units";

export interface RelatorioPageProps {
  logoUrl?: string;
  authUser?: AdminUser | null;
  isAdminLoggedIn?: boolean;
  seoConfig?: PanelPageSeoConfig | null;
  onNavigate: (path: string) => void;
  onPanelAuthExpired?: () => void;
  onLogoutPanel?: () => void;
  onActiveUnitChange?: (unit: UnitId) => void;
  boxContent?: any;
  seguradorasContent?: any;
  initialTab?: 'relatorios' | 'reuniao' | 'comissoes' | 'os-aberto' | 'box' | 'seguradoras';
}

const DEFAULT_RODALEVE_LOGO_SRC = "/rodaleve-gestor-logo.svg";

function resolveSafeLogoSrc(rawUrl?: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return DEFAULT_RODALEVE_LOGO_SRC;
  if (trimmed.startsWith("/") || trimmed.startsWith("data:image/")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Fallback para logo padrão
  }
  return DEFAULT_RODALEVE_LOGO_SRC;
}

function RodaleveLogoFallback() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        aria-hidden="true"
        className="h-9 w-9 rounded-lg bg-[#C8102E] flex items-center justify-center shrink-0"
      >
        <span className="text-white font-black text-lg leading-none tracking-tight">R</span>
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-xl font-black tracking-tight text-[#C8102E]">RODALEVE</span>
        <span className="text-[8px] font-bold uppercase tracking-widest text-slate-400 mt-0.5">
          ESPECIALISTA EM CONSÓRCIO
        </span>
      </div>
    </div>
  );
}

function buildMonthOptions(): Array<{ value: string; label: string }> {
  const today = getTodayBahiaIsoDate();
  const [currYear, currMonth] = today.split("-").map(Number);
  const formatter = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
  const options: Array<{ value: string; label: string }> = [{ value: "ALL", label: "Todos" }];

  for (let i = 0; i < 18; i += 1) {
    const d = new Date(Date.UTC(currYear, currMonth - 1 - i, 15));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const rawLabel = formatter.format(d);
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    options.push({ value: `${y}-${m}`, label });
  }
  return options;
}

interface DailyBarChartProps {
  title: string;
  subtitle: string;
  data: DailyMetricPoint[];
  mode: "currency" | "integer";
  accentColor: string;
}

function DailyBarChart({ title, subtitle, data, mode, accentColor }: DailyBarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const values = useMemo(
    () => data.map((d) => (mode === "currency" ? d.faturamento : d.passagens)),
    [data, mode]
  );
  const maxVal = useMemo(() => {
    const rawMax = Math.max(0, ...values);
    if (rawMax <= 0) return mode === "currency" ? 1000 : 10;
    return rawMax * 1.12;
  }, [values, mode]);

  const hasNonZero = useMemo(() => values.some((v) => v > 0), [values]);
  const hoveredPoint = hoveredIdx !== null ? data[hoveredIdx] : null;

  const formatAxisTick = (val: number) => {
    if (mode === "integer") return String(Math.round(val));
    if (val >= 1000) return `R$ ${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
    return `R$ ${Math.round(val)}`;
  };

  const chartHeight = 200;
  const chartWidth = Math.max(560, data.length * 24);
  const barWidth = data.length > 0 ? Math.max(8, Math.min(24, (chartWidth - 24) / data.length - 6)) : 16;

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-2xl p-5 flex flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-bold text-zinc-900 dark:text-white">{title}</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{subtitle}</p>
        </div>
        {hoveredPoint ? (
          <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 tabular-nums">
            {hoveredPoint.label} ·{" "}
            {mode === "currency"
              ? formatCurrencyBRL(hoveredPoint.faturamento)
              : `${hoveredPoint.passagens} ${hoveredPoint.passagens === 1 ? "passagem" : "passagens"}`}
          </div>
        ) : (
          <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {data.length > 0 ? `${data.length} dia(s)` : "Sem período"}
          </div>
        )}
      </div>

      {!hasNonZero ? (
        <div className="h-[220px] flex items-center justify-center rounded-md border border-dashed border-zinc-200 dark:border-white/10 bg-zinc-50/50 dark:bg-zinc-800/40 text-xs text-zinc-400 dark:text-zinc-500">
          Nenhum dado diário registrado para o período e filtros selecionados.
        </div>
      ) : (
        <div className="flex gap-3 items-stretch">
          <div className="flex flex-col justify-between text-[10px] text-slate-400 tabular-nums py-1 text-right shrink-0 w-14">
            <span>{formatAxisTick(maxVal)}</span>
            <span>{formatAxisTick(maxVal * 0.5)}</span>
            <span>{mode === "currency" ? "R$ 0" : "0"}</span>
          </div>

          <div className="flex-1 overflow-x-auto pb-1">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight + 28}`}
              className="w-full min-w-[440px] h-[228px] overflow-visible"
              role="img"
              aria-label={title}
            >
              {[0, 0.5, 1].map((ratio) => {
                const y = Math.round(chartHeight - chartHeight * ratio) + 0.5;
                return (
                  <line
                    key={ratio}
                    x1={0}
                    y1={y}
                    x2={chartWidth}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray={ratio === 0 ? undefined : "3 3"}
                  />
                );
              })}

              {data.map((point, idx) => {
                const val = mode === "currency" ? point.faturamento : point.passagens;
                const slotW = chartWidth / data.length;
                const x = idx * slotW + (slotW - barWidth) / 2;
                const barH = val > 0 ? Math.max(3, (val / maxVal) * chartHeight) : 0;
                const y = chartHeight - barH;
                const isHovered = hoveredIdx === idx;
                const showLabel =
                  data.length <= 16 || idx === 0 || idx === data.length - 1 || idx % 3 === 0;

                return (
                  <g
                    key={point.dateIso}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={idx * slotW}
                      y={0}
                      width={slotW}
                      height={chartHeight}
                      fill="transparent"
                    />
                    {barH > 0 && (
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={barH}
                        rx={3}
                        fill={accentColor}
                        opacity={hoveredIdx === null || isHovered ? 1 : 0.45}
                      />
                    )}
                    {showLabel && (
                      <text
                        x={idx * slotW + slotW / 2}
                        y={chartHeight + 18}
                        textAnchor="middle"
                        fontSize="10"
                        fill={isHovered ? "#0f172a" : "#64748b"}
                        fontWeight={isHovered ? "600" : "400"}
                      >
                        {point.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}

export function RelatorioPage({
  logoUrl,
  authUser,
  seoConfig,
  onNavigate,
  onLogoutPanel,
  onActiveUnitChange,
  boxContent,
  seguradorasContent,
  initialTab,
}: RelatorioPageProps) {
  const [effectiveAuthUser, setEffectiveAuthUser] = useState<AdminUser | null>(authUser ?? null);
  useEffect(() => {
    if (!authUser) {
      setEffectiveAuthUser(null);
      return;
    }
    setEffectiveAuthUser((prev) => {
      if (!prev) return authUser;
      const prevEmails = [prev.email, prev.professionalEmail, prev.secondaryEmail]
        .map((e) => String(e || '').trim().toLowerCase())
        .filter(Boolean);
      const nextEmail = String(authUser.email || '').trim().toLowerCase();
      const sameAccount = Boolean(nextEmail && prevEmails.includes(nextEmail));
      if (!sameAccount) return authUser;
      return {
        ...prev,
        ...authUser,
        role: authUser.role || prev.role,
        unidade: authUser.unidade ?? prev.unidade,
        unidades:
          Array.isArray(authUser.unidades) && authUser.unidades.length > 0
            ? authUser.unidades
            : prev.unidades,
        microworkAliases:
          Array.isArray(authUser.microworkAliases) && authUser.microworkAliases.length > 0
            ? authUser.microworkAliases
            : prev.microworkAliases,
        professionalEmail: authUser.professionalEmail || prev.professionalEmail || '',
        secondaryEmail: authUser.secondaryEmail || prev.secondaryEmail || '',
        username: authUser.username || prev.username || '',
      };
    });
  }, [authUser]);

  const isMecanico = isMecanicoRole(effectiveAuthUser?.role);
  const allowedUnits = useMemo<UnitId[]>(
    () =>
      resolveAllowedUnitsForUser({
        role: effectiveAuthUser?.role,
        userUnits: effectiveAuthUser?.unidades,
        userUnit: effectiveAuthUser?.unidade,
      }),
    [effectiveAuthUser?.role, effectiveAuthUser?.unidades, effectiveAuthUser?.unidade]
  );
  const canSwitchUnits = allowedUnits.length > 1;
  const [requestedUnit, setRequestedUnit] = useState<UnitId>(
    () => readPersistedUnitSelection() ?? DEFAULT_UNIT_ID
  );
  const effectiveUnit = useMemo<UnitId>(
    () =>
      resolveEffectiveUnit({
        role: effectiveAuthUser?.role,
        userUnits: effectiveAuthUser?.unidades,
        userUnit: effectiveAuthUser?.unidade,
        requestedUnit,
      }),
    [effectiveAuthUser?.role, effectiveAuthUser?.unidades, effectiveAuthUser?.unidade, requestedUnit]
  );
  const activeUnitLabel = getUnitLabel(effectiveUnit);
  const effectiveUnitRef = useRef<UnitId>(effectiveUnit);
  effectiveUnitRef.current = effectiveUnit;
  const previousUnitRef = useRef<UnitId>(effectiveUnit);

  useEffect(() => {
    enforceUnitQueryParam(effectiveUnit);
    if (canSwitchUnits) {
      persistUnitSelection(effectiveUnit, true);
    }
    onActiveUnitChange?.(effectiveUnit);
  }, [canSwitchUnits, effectiveUnit, onActiveUnitChange]);

  const handleSelectUnit = useCallback(
    (nextUnit: UnitId) => {
      if (!canSwitchUnits || nextUnit === effectiveUnitRef.current) return;
      setRequestedUnit(nextUnit);
      persistUnitSelection(nextUnit, true);
    },
    [canSwitchUnits]
  );

  const hideGestorNav =
    effectiveAuthUser?.role === "consultant" ||
    effectiveAuthUser?.role === "gestor" ||
    isMecanico;
  const canManageImport =
    effectiveAuthUser?.role === "admin" ||
    effectiveAuthUser?.role === "superadmin" ||
    effectiveAuthUser?.role === "gestor";
  const canImportRelatorio = !isMecanico;
  const consultantScope = useMemo(
    () => buildConsultantScope(effectiveAuthUser),
    [effectiveAuthUser]
  );
  const [firebaseSignedIn, setFirebaseSignedIn] = useState<boolean>(() =>
    hasFirebaseStaffSession(auth.currentUser)
  );
  const [staffProfileReady, setStaffProfileReady] = useState<boolean>(
    () => !hasFirebaseStaffSession(auth.currentUser)
  );
  const [dataSource, setDataSource] = useState<"import" | "api">("import");
  const [importState, setImportState] = useState<TabImportState>(() =>
    createEmptyTabImportState("relatorio")
  );
  const [importHydrated, setImportHydrated] = useState(false);
  const [productStates, setProductStates] = useState<
    Record<ProductSaleCategoryKey, ProductSalesCategoryState>
  >(() => createEmptyAllProductStates());
  const [productHydrated, setProductHydrated] = useState(false);
  const [productCategoryFilter, setProductCategoryFilter] =
    useState<ProductCategoryFilter>("TODAS");
  const [historyRequests, setHistoryRequests] = useState<HistoryAccessRequestDoc[]>([]);
  const [filters, setFilters] = useState<RelatorioFilters>(() => createDefaultRelatorioFilters());
  const [draftFilters, setDraftFilters] = useState<RelatorioFilters>(() => createDefaultRelatorioFilters());
  const [apiReportData, setApiReportData] = useState<RelatorioPayload>(() =>
    createEmptyRelatorioPayload(createDefaultRelatorioFilters())
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    kind: "warning" | "error";
    title: string;
    message: string;
  } | null>(null);
  const [activeRelatorioTab, setActiveRelatorioTab] = useState<'relatorios' | 'reuniao' | 'comissoes' | 'os-aberto' | 'box' | 'seguradoras'>(initialTab && !isMecanico && ((initialTab !== 'box' || boxContent) && (initialTab !== 'seguradoras' || seguradorasContent)) ? initialTab : 'relatorios');
  useEffect(() => {
    if (isMecanico && (activeRelatorioTab === 'box' || activeRelatorioTab === 'seguradoras')) {
      setActiveRelatorioTab('relatorios');
    }
  }, [activeRelatorioTab, isMecanico]);
  const [consultorRankSort, setConsultorRankSort] = useState<RankingSortMetric>('passagens'); const [showAllConsultantsRanking, setShowAllConsultantsRanking] = useState(false);
  const [tecnicoRankSort, setTecnicoRankSort] = useState<RankingSortMetric>('passagens');
  const [topProdutosExpanded, setTopProdutosExpanded] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  const mountedRef = useRef(true);
  const dataSourceRef = useRef<"import" | "api">(dataSource);
  dataSourceRef.current = dataSource;
  const snapshotImportRef = useRef<HTMLInputElement | null>(null);
  const [uploadingSnapshot, setUploadingSnapshot] = useState(false);
  const syncInFlightRef = useRef(false);
  const pendingFiltersRef = useRef<RelatorioFilters | null>(null);
  const filtersRef = useRef<RelatorioFilters>(filters);
  filtersRef.current = filters;
  const draftFiltersRef = useRef<RelatorioFilters>(draftFilters);
  draftFiltersRef.current = draftFilters;

  const { src: brandLogoSrc } = useBrandLogo();
  const resolvedLogoSrc = useMemo(() => {
    void logoUrl;
    return brandLogoSrc;
  }, [brandLogoSrc, logoUrl]);

  useEffect(() => {
    setLogoImgFailed(false);
  }, [resolvedLogoSrc]);

  const executarSync = useCallback(async (targetFilters?: RelatorioFilters) => {
    if (isMecanico) {
      return;
    }
    const rawActiveFilters = targetFilters || filtersRef.current;
    const activeFilters = consultantScope.isRestricted
      ? {
          ...rawActiveFilters,
          consultor: consultantScope.hasLink ? consultantScope.aliases[0] || "TODOS" : "TODOS",
        }
      : rawActiveFilters;

    if (consultantScope.isRestricted && !consultantScope.hasLink) {
      setApiReportData(
        scopeRelatorioPayloadForConsultant(
          createEmptyRelatorioPayload(activeFilters, effectiveUnit),
          consultantScope
        )
      );
      setSyncNotice(null);
      return;
    }

    if (syncInFlightRef.current) {
      pendingFiltersRef.current = activeFilters;
      return;
    }

    const requestUnit = effectiveUnit;
    syncInFlightRef.current = true;
    setIsSyncing(true);

    try {
      const payload = await syncRelatorioFromServer(activeFilters, requestUnit);
      if (!mountedRef.current || effectiveUnitRef.current !== requestUnit) return;
      setApiReportData(scopeRelatorioPayloadForConsultant(payload, consultantScope));
      setSyncNotice(null);
    } catch (err) {
      if (!mountedRef.current || effectiveUnitRef.current !== requestUnit) return;

      if (err instanceof RelatorioSyncError && err.isPanelAuthRequired) {
        setSyncNotice({
          kind: "warning",
          title: "Sessão do painel expirada: ",
          message:
            "Os indicadores exibidos foram mantidos. Recarregue a página ou clique em Sair para autenticar novamente.",
        });
        return;
      }

      if (err instanceof RelatorioSyncError && err.partialFilterOptions) {
        const partial = err.partialFilterOptions;
        setApiReportData((prev) => ({
          ...prev,
          filterOptions: {
            consultores: partial.consultores?.length
              ? Array.from(new Set([...prev.filterOptions.consultores, ...partial.consultores])).sort(
                  (a, b) => a.localeCompare(b, "pt-BR")
                )
              : prev.filterOptions.consultores,
            tecnicos: partial.tecnicos?.length
              ? Array.from(new Set([...prev.filterOptions.tecnicos, ...partial.tecnicos])).sort(
                  (a, b) => a.localeCompare(b, "pt-BR")
                )
              : prev.filterOptions.tecnicos,
            tiposOs: partial.tiposOs?.length
              ? Array.from(new Set([...prev.filterOptions.tiposOs, ...partial.tiposOs])).sort(
                  (a, b) => a.localeCompare(b, "pt-BR")
                )
              : prev.filterOptions.tiposOs,
          },
        }));
      }

      const isTokenLocked =
        (err instanceof RelatorioSyncError && err.isTokenLocked) ||
        (err instanceof Error && /409|locked/i.test(err.message));
      const isAuthOrConfig =
        (err instanceof RelatorioSyncError &&
          (err.isAuthError || err.isForbidden || err.isTokenMissing || err.isConfigMissing)) ||
        (err instanceof Error && /\b401\b|\b403\b|expirad|não configurad/i.test(err.message));

      // Tenta exibir o último snapshot válido salvo em /api/mw/relatorio (GET)
      const fallbackSnapshot = await fetchRelatorioSnapshotPayload(activeFilters, requestUnit);
      if (!mountedRef.current || effectiveUnitRef.current !== requestUnit) return;
      if (fallbackSnapshot) {
        setApiReportData(scopeRelatorioPayloadForConsultant(fallbackSnapshot.payload, consultantScope));
        setSyncNotice({
          kind: "warning",
          title: "Exibindo último snapshot válido: ",
          message: `Servidor sem sessão ativa da MicroWork (${fallbackSnapshot.rowCount} registro(s) carregado(s) do snapshot de ${formatRelatorioLastUpdated(fallbackSnapshot.fetchedAt)}). Você também pode importar um JSON ObterDados.`,
        });
        return;
      }

      if (isTokenLocked) {
        setSyncNotice({
          kind: "warning",
          title: "Sincronização ocupada (HTTP 409): ",
          message:
            "Uma atualização já está em andamento no MicroWork. Os indicadores exibidos foram mantidos — tente novamente em instantes.",
        });
      } else if (isAuthOrConfig) {
        const errMsg = err instanceof Error ? err.message : "Falha de autenticação no MicroWork.";
        const stagePrefix =
          err instanceof RelatorioSyncError && err.stage ? `[Etapa: ${err.stage}] ` : "";
        setSyncNotice({
          kind: "warning",
          title: "Integração MicroWork requer atenção: ",
          message: `${stagePrefix}${errMsg} Os dados exibidos permanecem preservados.`,
        });
      } else {
        const stagePrefix =
          err instanceof RelatorioSyncError && err.stage ? `[Etapa: ${err.stage}] ` : "";
        const errMsg =
          err instanceof Error && err.message
            ? err.message
            : "Não foi possível atualizar os dados da oficina no momento.";
        setSyncNotice({
          kind: "error",
          title: "Erro ao atualizar relatório: ",
          message: `${stagePrefix}${errMsg} Os dados anteriores na tela foram preservados.`,
        });
      }
    } finally {
      syncInFlightRef.current = false;
      if (mountedRef.current) {
        setIsSyncing(false);
        const queued = pendingFiltersRef.current;
        pendingFiltersRef.current = null;
        if (queued) {
          void executarSync(queued);
        }
      }
    }
  }, [consultantScope, effectiveUnit, isMecanico]);

  const sixMonthWindow = useMemo(() => getRollingSixMonthWindowSaoPaulo(), []);

  const buildFiltersForImportedRows = useCallback(
    (_rows: TabImportState["rows"]): RelatorioFilters => createDefaultRelatorioFilters(),
    []
  );

  useEffect(() => {
    mountedRef.current = true;
    const baseTitle = seoConfig?.meta_title?.trim() || "Oficina — Relatório | Rodaleve";
    document.title = `${baseTitle} (${activeUnitLabel})`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        "content",
        seoConfig?.meta_description?.trim() ||
          `Oficina Rodaleve (${activeUnitLabel}) — Performance da oficina, serviços, mercadorias e rentabilidade de peças.`
      );
    }
    const metaRobots = document.querySelector('meta[name="robots"]');
    if (metaRobots) {
      metaRobots.setAttribute("content", seoConfig?.robots_policy || "noindex, nofollow");
    }

    // 1. Sincronização da configuração de fonte de dados (Firestore / Cache)
    void loadDataSourcesConfig().then((cfg) => {
      if (!mountedRef.current) return;
      if (isMecanico) {
        setDataSource("import");
        dataSourceRef.current = "import";
        return;
      }
      setDataSource(cfg.relatorio);
      dataSourceRef.current = cfg.relatorio;
      if (cfg.relatorio === "api") {
        void executarSync(draftFiltersRef.current);
      }
    });

    const unsubDataSources = subscribeDataSourcesConfig((cfg) => {
      if (!mountedRef.current) return;
      if (isMecanico) {
        setDataSource("import");
        dataSourceRef.current = "import";
        setSyncNotice(null);
        return;
      }
      const prev = dataSourceRef.current;
      setDataSource(cfg.relatorio);
      dataSourceRef.current = cfg.relatorio;
      if (cfg.relatorio === "import") {
        setSyncNotice(null);
      } else if (prev !== "api") {
        void executarSync(draftFiltersRef.current);
      }
    });

    return () => {
      mountedRef.current = false;
      unsubDataSources();
    };
  }, [activeUnitLabel, executarSync, isMecanico, seoConfig]);

  // 2. Listener de Firebase Auth + provisionamento idempotente de /staff_profiles/{uid}
  useEffect(() => {
    if (!auth) return;
    let active = true;
    const syncFirebaseProfile = async () => {
      try {
        const profile = await resolveCurrentFirebaseStaffProfile();
        if (!active) return;
        if (profile) {
          setEffectiveAuthUser((prev) => ({
            id: prev?.id || 0,
            email: profile.email || prev?.email || "",
            professionalEmail: profile.professionalEmail || prev?.professionalEmail || "",
            secondaryEmail: profile.secondaryEmail || prev?.secondaryEmail || "",
            username: profile.username || prev?.username || "",
            name: profile.name || prev?.name || profile.email,
            role: profile.role || prev?.role || "consultant",
            unidade: profile.unidade ?? prev?.unidade,
            unidades: profile.unidades ?? prev?.unidades,
            microworkAliases: profile.microworkAliases ?? prev?.microworkAliases,
            avatar_url: auth.currentUser?.photoURL || prev?.avatar_url || "",
          }));
        }
      } catch {
        // Falha transitória não bloqueia fallback local
      } finally {
        if (active) setStaffProfileReady(true);
      }
    };

    if (hasFirebaseStaffSession(auth.currentUser)) {
      setStaffProfileReady(false);
      void syncFirebaseProfile();
    } else {
      setStaffProfileReady(true);
    }

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      const signed = hasFirebaseStaffSession(fbUser);
      setFirebaseSignedIn(signed);
      if (signed && fbUser) {
        setStaffProfileReady(false);
        void syncFirebaseProfile();
      } else {
        setStaffProfileReady(true);
      }
    });
    return () => {
      active = false;
      unsubAuth();
    };
  }, []);

  // Hidrata cache local de fotos e mantém aliases/fotos reais da Equipe/Microwork e técnicos (somente leitura por nome)
  useEffect(() => {
    void loadAllCachedStaffPhotos().catch(() => undefined);
    if (!firebaseSignedIn || !staffProfileReady) return;
    const unsubTecPhotos = subscribeTecnicoPhotos(() => undefined);
    const unsubProfiles = subscribeStaffProfiles(
      (profiles) => {
        syncStaffTeamPhotosToCacheSync(profiles);
        if (!effectiveAuthUser) return;
        const myMatch = findMatchingStaffProfile(profiles, {
          uid: auth.currentUser?.uid || undefined,
          email: auth.currentUser?.email || effectiveAuthUser.email,
          username: effectiveAuthUser.username,
          name: effectiveAuthUser.name,
        });
        if (!myMatch) return;
        const nextAliases = Array.isArray(myMatch.microworkAliases)
          ? myMatch.microworkAliases
          : [];
        const prevAliases = Array.isArray(effectiveAuthUser.microworkAliases)
          ? effectiveAuthUser.microworkAliases
          : [];
        const nextUnitsKey = Array.isArray(myMatch.unidades) ? myMatch.unidades.join("|") : "";
        const prevUnitsKey = Array.isArray(effectiveAuthUser.unidades)
          ? effectiveAuthUser.unidades.join("|")
          : "";
        if (
          nextAliases.join("|") !== prevAliases.join("|") ||
          (myMatch.name && myMatch.name !== effectiveAuthUser.name) ||
          (myMatch.unidade && myMatch.unidade !== effectiveAuthUser.unidade) ||
          (Array.isArray(myMatch.unidades) && nextUnitsKey !== prevUnitsKey)
        ) {
          setEffectiveAuthUser((prev) =>
            prev
              ? {
                  ...prev,
                  name: myMatch.name || prev.name,
                  microworkAliases: nextAliases,
                  unidade: myMatch.unidade || prev.unidade,
                  unidades: Array.isArray(myMatch.unidades) ? myMatch.unidades : prev.unidades,
                }
              : prev
          );
        }
      },
      undefined,
      { callerRole: effectiveAuthUser?.role }
    );
    return () => {
      unsubProfiles();
      unsubTecPhotos();
    };
  }, [
    firebaseSignedIn,
    staffProfileReady,
    effectiveAuthUser?.email,
    effectiveAuthUser?.role,
    effectiveAuthUser?.username,
    effectiveAuthUser?.unidade,
    effectiveAuthUser?.unidades,
  ]);

  // 3. Migração automática + carregamento inicial + listener em tempo real no Firestore
  const authUserId = effectiveAuthUser ? String(effectiveAuthUser.id) : null;
  const authUserName = effectiveAuthUser?.name;
  const authUserEmail = effectiveAuthUser?.email;
  const authUserRole = effectiveAuthUser?.role;

  useEffect(() => {
    if (!firebaseSignedIn || !staffProfileReady) {
      if (!firebaseSignedIn) setHistoryRequests([]);
      return;
    }
    return subscribeHistoryAccessRequests({
      tabKey: "relatorio",
      isGestorOrAdmin: canManageImport,
      currentUid: auth.currentUser?.uid || authUserId,
      onUpdate: (list) => {
        if (!mountedRef.current) return;
        setHistoryRequests(list);
      },
    });
  }, [authUserId, canManageImport, firebaseSignedIn, staffProfileReady]);

  // Limpa filtros, caches em memória e estado de tela ao alternar unidade
  useEffect(() => {
    if (previousUnitRef.current === effectiveUnit) return;
    previousUnitRef.current = effectiveUnit;
    const defaults = createDefaultRelatorioFilters();
    setFilters(defaults);
    setDraftFilters(defaults);
    filtersRef.current = defaults;
    draftFiltersRef.current = defaults;
    setProductCategoryFilter("TODAS");
    setImportState(createEmptyTabImportState("relatorio"));
    setImportHydrated(false);
    setProductStates(createEmptyAllProductStates());
    setProductHydrated(false);
    setApiReportData(createEmptyRelatorioPayload(defaults, effectiveUnit));
    setSyncNotice(null);
    pendingFiltersRef.current = null;
  }, [effectiveUnit]);

  useEffect(() => {
    let cancelled = false;
    const targetUnit = effectiveUnit;

    if (firebaseSignedIn && !staffProfileReady) {
      return () => {
        cancelled = true;
      };
    }

    const loadCloudRelatorio = async () => {
      // Migração automática de cache legado roda EXCLUSIVAMENTE para Vitória da Conquista
      if (firebaseSignedIn && canManageImport && targetUnit === DEFAULT_UNIT_ID) {
        await migrateLocalImportsToFirestore(
          "relatorio",
          {
            uid: auth.currentUser?.uid || authUserId,
            name: authUserName,
            email: authUserEmail,
            role: authUserRole,
            unidade: effectiveAuthUser?.unidade,
            unidades: effectiveAuthUser?.unidades,
          },
          undefined,
          targetUnit
        );
      }
      if (cancelled) return;
      try {
        const loaded = await loadSharedTabImportState("relatorio", {
          fullHistory: true,
          unit: targetUnit,
        });
        if (cancelled) return;
        setImportState(loaded);
        setImportHydrated(true);
        setSyncNotice(null);
      } catch {
        if (cancelled) return;
        setImportHydrated(true);
      }
    };

    void loadCloudRelatorio();

    const unsubRemoteImport = subscribeSharedTabImport(
      "relatorio",
      (remote) => {
        if (cancelled) return;
        setImportState(remote);
        setImportHydrated(true);
        if (dataSourceRef.current === "import") {
          setSyncNotice(null);
        }
      },
      { fullHistory: true, unit: targetUnit }
    );

    return () => {
      cancelled = true;
      unsubRemoteImport();
    };
  }, [
    authUserEmail,
    authUserId,
    authUserName,
    authUserRole,
    canManageImport,
    effectiveAuthUser?.unidade,
    effectiveAuthUser?.unidades,
    effectiveUnit,
    firebaseSignedIn,
    staffProfileReady,
  ]);

  // Carrega cache local imediatamente e sincroniza vendas de produtos em segundo plano
  useEffect(() => {
    let cancelled = false;
    const targetUnit = effectiveUnit;
    const hydrateProducts = async () => {
      try {
        const localAll = await loadAllLocalProductStates(targetUnit);
        if (!cancelled) {
          setProductStates(localAll);
        }
      } catch {
        // segue para sync
      }

      if (!firebaseSignedIn) {
        if (!cancelled) setProductHydrated(true);
        return;
      }
      if (!staffProfileReady) {
        return;
      }

      try {
        const remoteAll = await loadAllSharedProductStates(targetUnit);
        if (!cancelled) {
          setProductStates(remoteAll);
          setProductHydrated(true);
        }
      } catch {
        if (!cancelled) setProductHydrated(true);
      }
    };

    void hydrateProducts();
    return () => {
      cancelled = true;
    };
  }, [effectiveUnit, firebaseSignedIn, staffProfileReady]);

  const handleProductCategoryStateChange = useCallback(
    (category: ProductSaleCategoryKey, next: ProductSalesCategoryState) => {
      setProductStates((prev) => ({
        ...prev,
        [category]: next,
      }));
    },
    []
  );

  const handleImportStateChange = useCallback(
    (next: TabImportState, _meta: { action: "import" | "clear" }) => {
      setDataSource("import");
      dataSourceRef.current = "import";
      setImportState(next);
      setImportHydrated(true);
      setSyncNotice(null);
      const nextFilters = createDefaultRelatorioFilters();
      setFilters(nextFilters);
      setDraftFilters(nextFilters);
      filtersRef.current = nextFilters;
      draftFiltersRef.current = nextFilters;
    },
    []
  );

  // Relatórios carregam e exibem o histórico completo armazenado (sem janela de 6 meses)
  // para viabilizar comparativos ano contra ano (ex.: Dezembro/2026 × Dezembro/2025).
  const isBlockedOlderRange = false;

  const coveringApprovedRelatorio = useMemo(
    () =>
      isBlockedOlderRange
        ? findCoveringApprovedHistoryRequest(
            historyRequests,
            "relatorio",
            filters.dataInicial,
            filters.dataFinal,
            auth.currentUser?.uid || authUserId,
            canManageImport
          )
        : null,
    [
      authUserId,
      canManageImport,
      filters.dataFinal,
      filters.dataInicial,
      historyRequests,
      isBlockedOlderRange,
    ]
  );

  const reportData = useMemo(() => {
    if (consultantScope.isRestricted && !consultantScope.hasLink) {
      return scopeRelatorioPayloadForConsultant(
        createEmptyRelatorioPayload(filters, effectiveUnit),
        consultantScope
      );
    }
    const effectiveFilters: RelatorioFilters = consultantScope.isRestricted
      ? { ...filters, consultor: "TODOS" }
      : filters;
    if (dataSource === "import") {
      const visibleRows = importState.rows;
      const scopedRows = consultantScope.isRestricted
        ? filterRowsByConsultantScope(visibleRows, consultantScope)
        : visibleRows;
      // Regra de exceção: consultor vinculado vê todos os técnicos e Performance por Técnico
      const payload = adaptImportedRowsToRelatorioPayload(scopedRows, effectiveFilters, {
        lastImportedAt: importState.lastImportedAt,
        unscopedRowsForTecnicos: consultantScope.isRestricted ? visibleRows : undefined,
      });
      return scopeRelatorioPayloadForConsultant(payload, consultantScope);
    }
    return scopeRelatorioPayloadForConsultant(apiReportData, consultantScope);
  }, [
    apiReportData,
    consultantScope,
    dataSource,
    effectiveUnit,
    filters,
    importState.lastImportedAt,
    importState.rows,
  ]);

  const applyFiltersAndSync = (nextFilters: RelatorioFilters) => {
    const safeFilters: RelatorioFilters = consultantScope.isRestricted
      ? { ...nextFilters, consultor: "TODOS" }
      : nextFilters;
    setFilters(safeFilters);
    setDraftFilters(safeFilters);
    filtersRef.current = safeFilters;
    draftFiltersRef.current = safeFilters;
    if (dataSourceRef.current === "import") {
      return;
    }
    void executarSync(safeFilters);
  };

  const handleMonthChange = (nextMes: string) => {
    if (nextMes === "ALL") {
      const bounds =
        dataSourceRef.current === "import" && importState.rows.length > 0
          ? getImportedRelatorioDateBounds(importState.rows)
          : null;
      const next: RelatorioFilters = {
        ...draftFiltersRef.current,
        mes: "ALL",
        dataInicial: bounds?.minDate || sixMonthWindow.minDate,
        dataFinal: bounds?.maxDate || sixMonthWindow.maxDate,
      };
      applyFiltersAndSync(next);
      return;
    }
    const { dataInicial, dataFinal } = getMonthRangeBahia(nextMes);
    applyFiltersAndSync({
      ...draftFiltersRef.current,
      mes: nextMes,
      dataInicial,
      dataFinal,
    });
  };

  const handleDataInicialChange = (nextStart: string) => {
    if (!isValidIsoDateString(nextStart)) return;
    const prev = draftFiltersRef.current;
    applyFiltersAndSync({
      ...prev,
      mes: "ALL",
      dataInicial: nextStart,
      dataFinal: nextStart > prev.dataFinal ? nextStart : prev.dataFinal,
    });
  };

  const handleDataFinalChange = (nextEnd: string) => {
    if (!isValidIsoDateString(nextEnd)) return;
    const prev = draftFiltersRef.current;
    applyFiltersAndSync({
      ...prev,
      mes: "ALL",
      dataInicial: nextEnd < prev.dataInicial ? nextEnd : prev.dataInicial,
      dataFinal: nextEnd,
    });
  };

  const handleResetFilters = () => {
    const defaults = createDefaultRelatorioFilters();
    applyFiltersAndSync(defaults);
  };

  const defaultFilters = useMemo(() => createDefaultRelatorioFilters(), []);
  const hasCustomFilters =
    draftFilters.mes !== defaultFilters.mes ||
    draftFilters.dataInicial !== defaultFilters.dataInicial ||
    draftFilters.dataFinal !== defaultFilters.dataFinal ||
    (!consultantScope.isRestricted && draftFilters.consultor !== "TODOS") ||
    draftFilters.tecnico !== "TODOS" ||
    draftFilters.tipoOs !== "TODOS";

  const handleAtualizarDados = () => {
    if (isMecanico || syncInFlightRef.current || isSyncing) return;
    // Busca via API somente por ação manual explícita do usuário
    setDataSource("api");
    dataSourceRef.current = "api";
    void executarSync(draftFiltersRef.current);
  };

  const handleUseImportSource = () => {
    setDataSource("import");
    dataSourceRef.current = "import";
    setSyncNotice(null);
    const nextFilters =
      importState.rows.length > 0
        ? buildFiltersForImportedRows(importState.rows)
        : createDefaultRelatorioFilters();
    setFilters(nextFilters);
    setDraftFilters(nextFilters);
    filtersRef.current = nextFilters;
    draftFiltersRef.current = nextFilters;
  };

  const handleImportObterDadosSnapshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canImportRelatorio) {
      e.target.value = "";
      return;
    }
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingSnapshot(true);
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as unknown;
      const result = await uploadRelatorioObterDadosSnapshot(parsed, filtersRef.current, effectiveUnit);
      if (!mountedRef.current) return;
      setDataSource("api");
      dataSourceRef.current = "api";
      setApiReportData(scopeRelatorioPayloadForConsultant(result.payload, consultantScope));
      setSyncNotice({
        kind: "warning",
        title: `Snapshot ObterDados importado (${activeUnitLabel}): `,
        message: `${result.rowCount} registro(s) sincronizado(s) com sucesso em /api/mw/relatorio (contagem sem duplicar OS).`,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      setSyncNotice({
        kind: "error",
        title: "Falha ao importar snapshot ObterDados: ",
        message:
          err instanceof Error
            ? err.message
            : "Verifique se o arquivo JSON contém o formato { Data: [...] } válido.",
      });
    } finally {
      if (mountedRef.current) {
        setUploadingSnapshot(false);
      }
    }
  };

  const { summary, mixMercadorias, serieDiaria, performanceConsultor, performanceTecnico, topProdutos, rentabilidadePecas, filterOptions } =
    reportData;

  const effectiveProductConsultorFilter = consultantScope.isRestricted
    ? "TODOS"
    : filters.consultor;

  const productCategoryCards = useMemo(
    () =>
      computeProductCategorySummaries(productStates, {
        dataInicial: filters.dataInicial,
        dataFinal: filters.dataFinal,
        consultor: effectiveProductConsultorFilter,
        consultantScope,
      }),
    [consultantScope, effectiveProductConsultorFilter, filters.dataFinal, filters.dataInicial, productStates]
  );

  const allProductRecords = useMemo(
    () =>
      PRODUCT_SALE_CATEGORY_KEYS.flatMap((key) => productStates[key]?.records || []),
    [productStates]
  );

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    for (const row of importState.rows || []) {
      const m = getVendaReferenciaMonth(row as unknown as Record<string, unknown>);
      if (/^\d{4}-\d{2}$/.test(m)) months.add(m);
    }
    for (const rec of allProductRecords || []) {
      const m = String(rec.dateIso || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) months.add(m);
    }
    return Array.from(months).sort();
  }, [allProductRecords, importState.rows]);

  const monthOptions = useMemo(() => {
    const base = buildMonthOptions();
    const map = new Map<string, string>();
    for (const opt of base) {
      if (opt.value !== "ALL") map.set(opt.value, opt.label);
    }
    for (const m of availableMonths) {
      if (!map.has(m)) map.set(m, formatMonthLabelPtBR(m));
    }
    const sorted = Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([value, label]) => ({ value, label }));
    return [{ value: "ALL", label: "Todos" }, ...sorted];
  }, [availableMonths]);

  const yoyComparison = useMemo(() => {
    const pair = deriveYoYComparisonMonths(filters, availableMonths);
    const todayIso = getTodayBahiaIsoDate();
    const fallbackMonth = todayIso.slice(0, 7);
    const currentMonth = pair?.currentMonth || fallbackMonth;
    const previousMonth = pair?.previousMonth;
    const scopedRows =
      consultantScope.isRestricted && !consultantScope.hasLink
        ? []
        : consultantScope.isRestricted
          ? filterRowsByConsultantScope(importState.rows, consultantScope)
          : importState.rows;
    return computeYoYComparison(scopedRows as unknown as Array<Record<string, unknown>>, {
      currentMonth,
      previousMonth,
      coveredRanges: importState.coveredRanges,
      totalMode: "valorTotal",
      filters: {
        consultor: consultantScope.isRestricted ? "TODOS" : filters.consultor,
        tecnico: filters.tecnico,
        tipoOs: filters.tipoOs,
      },
    });
  }, [
    availableMonths,
    consultantScope,
    filters,
    importState.coveredRanges,
    importState.rows,
  ]);

  const filteredProductRecords = useMemo(
    () =>
      filterProductSaleRecords(allProductRecords, {
        category: productCategoryFilter,
        dataInicial: filters.dataInicial,
        dataFinal: filters.dataFinal,
        consultor: effectiveProductConsultorFilter,
        consultantScope,
      }),
    [
      allProductRecords,
      consultantScope,
      effectiveProductConsultorFilter,
      filters.dataFinal,
      filters.dataInicial,
      productCategoryFilter,
    ]
  );

  const hasAnyProductData = useMemo(
    () =>
      consultantScope.isRestricted
        ? filterProductSaleRecords(allProductRecords, { consultantScope }).length > 0
        : allProductRecords.length > 0,
    [allProductRecords, consultantScope]
  );

  const productTotals = useMemo(() => {
    const relevantCards =
      productCategoryFilter === "TODAS"
        ? productCategoryCards
        : productCategoryCards.filter((c) => c.category === productCategoryFilter);
    return relevantCards.reduce(
      (acc, card) => ({
        totalValue: Math.round((acc.totalValue + card.totalValue + Number.EPSILON) * 100) / 100,
        totalUnits: Math.round((acc.totalUnits + card.totalUnits + Number.EPSILON) * 1000) / 1000,
        rowCount: acc.rowCount + card.rowCount,
      }),
      { totalValue: 0, totalUnits: 0, rowCount: 0 }
    );
  }, [productCategoryCards, productCategoryFilter]);

  const activeCategoryDetail = useMemo(() => {
    if (productCategoryFilter === "TODAS") return null;
    return buildProductCategoryDetailItems(allProductRecords, {
      category: productCategoryFilter,
      dataInicial: filters.dataInicial,
      dataFinal: filters.dataFinal,
      consultor: effectiveProductConsultorFilter,
      consultantScope,
    });
  }, [
    allProductRecords,
    consultantScope,
    effectiveProductConsultorFilter,
    filters.dataFinal,
    filters.dataInicial,
    productCategoryFilter,
  ]);

  const handleOpenCategoryDetail = useCallback((category: ProductSaleCategoryKey) => {
    setProductCategoryFilter(category);
    if (typeof document !== "undefined") {
      window.setTimeout(() => {
        const el = document.getElementById("vendas-produtos-detalhe");
        el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 40);
    }
  }, []);

  const mergedConsultorOptions = useMemo(() => {
    const productConsultores = extractDistinctProductConsultores(productStates, consultantScope);
    const osConsultores = filterOptions.consultores.filter(
      (c) => !isMissingProductSellerValue(c)
    );
    const combined = Array.from(new Set([...osConsultores, ...productConsultores]));
    const hasSemVendedor =
      !consultantScope.isRestricted && combined.includes(PRODUCT_MISSING_SELLER_LABEL);
    const namedOnly = combined
      .filter((c) => c !== PRODUCT_MISSING_SELLER_LABEL)
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
    return hasSemVendedor ? [...namedOnly, PRODUCT_MISSING_SELLER_LABEL] : namedOnly;
  }, [consultantScope, filterOptions.consultores, productStates]);

  const displayedMixMercadorias = useMemo(
    () =>
      buildConsolidatedMixMercadorias({
        productRecords: filteredProductRecords,
        osMixMercadorias: mixMercadorias,
        selectedCategory: productCategoryFilter,
      }),
    [filteredProductRecords, mixMercadorias, productCategoryFilter]
  );

  const consolidatedTopResult = useMemo(
    () =>
      buildConsolidatedTopProdutos({
        productRecords: filteredProductRecords,
        osTopProdutos: topProdutos,
        selectedCategory: productCategoryFilter,
        limitCount: 30,
      }),
    [filteredProductRecords, productCategoryFilter, topProdutos]
  );
  const displayedTopProdutos = consolidatedTopResult.rows;

  const productProfitabilityRows = useMemo(
    () => computeProductCategoryProfitability(filteredProductRecords, productCategoryFilter),
    [filteredProductRecords, productCategoryFilter]
  );

  const historicGrossMinusCmv = useMemo(
    () =>
      Math.round((rentabilidadePecas.faturamentoPecas - rentabilidadePecas.cmvPecas + Number.EPSILON) * 100) /
      100,
    [rentabilidadePecas.cmvPecas, rentabilidadePecas.faturamentoPecas]
  );

  const historicProfitGap = useMemo(
    () =>
      Math.round((historicGrossMinusCmv - rentabilidadePecas.lucroPecas + Number.EPSILON) * 100) /
      100,
    [historicGrossMinusCmv, rentabilidadePecas.lucroPecas]
  );

  const hasHistoricProfitGap =
    rentabilidadePecas.faturamentoPecas > 0 && Math.abs(historicProfitGap) >= 0.01;

  const scopedImportRows = consultantScope.isRestricted ? (consultantScope.hasLink ? filterRowsByConsultantScope(importState.rows, consultantScope) : []) : importState.rows;
  const [metasCfg, setMetasCfg] = useState<any>(null);
  useEffect(() => {
    let vivo = true;
    loadComissoesConfig()
      .then((c: any) => {
        if (vivo) setMetasCfg(c);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);
  const targetMetaMonth = useMemo(() => {
    if (filters.mes && /^\d{4}-\d{2}$/.test(filters.mes)) return filters.mes;
    if (
      filters.dataInicial &&
      filters.dataFinal &&
      filters.dataInicial.slice(0, 7) === filters.dataFinal.slice(0, 7) &&
      /^\d{4}-\d{2}$/.test(filters.dataInicial.slice(0, 7))
    ) {
      return filters.dataInicial.slice(0, 7);
    }
    return undefined;
  }, [filters.dataFinal, filters.dataInicial, filters.mes]);
  const resolvedMetasMes = useMemo(
    () => (metasCfg ? resolverMetasDoMes(metasCfg, targetMetaMonth) : null),
    [metasCfg, targetMetaMonth]
  );
  const metaOficina = useMemo(
    () => somaMetasOficina(resolvedMetasMes?.metasPorConsultor),
    [resolvedMetasMes]
  );
  const resumoMetas = useMemo(() => {
    if (!metasCfg) {
      return { metaMaoObra: 0, metaPecas: 0, metaTotal: 0, labelPrefix: 'Meta' };
    }
    if (consultantScope.isRestricted) {
      if (!consultantScope.hasLink) {
        return { metaMaoObra: 0, metaPecas: 0, metaTotal: 0, labelPrefix: 'Sua meta' };
      }
      const primaryName =
        effectiveAuthUser?.name || consultantScope.aliases[0] || '';
      const individual = getMetasDoConsultor(
        metasCfg,
        primaryName,
        consultantScope.aliases,
        targetMetaMonth
      );
      const mo = Number(individual.metaMaoObra) || 0;
      const pecas = Number(individual.metaPecas) || 0;
      const total = metaTotalConsultor(individual) ?? mo + pecas;
      return { metaMaoObra: mo, metaPecas: pecas, metaTotal: total, labelPrefix: 'Sua meta' };
    }
    const labelPrefix =
      metaOficina.consultores > 0
        ? `Meta oficina (${metaOficina.consultores} consult.)`
        : 'Meta oficina';
    return {
      metaMaoObra: metaOficina.metaMaoObra,
      metaPecas: metaOficina.metaPecas,
      metaTotal: metaOficina.metaTotal,
      labelPrefix,
    };
  }, [consultantScope, effectiveAuthUser?.name, metaOficina, metasCfg, targetMetaMonth]);
  const { consultores: consultorRankings, tecnicos: tecnicoRankings } = useMemo(
    () =>
      buildConsultorAndTecnicoRankings({
        performanceConsultor,
        performanceTecnico,
        productRecords: filteredProductRecords,
        osRows: scopedImportRows,
        sortConsultorBy: consultorRankSort,
        sortTecnicoBy: tecnicoRankSort,
        includeConsultorFromProducts: !consultantScope.isRestricted,
      }),
    [
      consultantScope.isRestricted,
      consultorRankSort,
      filteredProductRecords,
      importState.rows,
      performanceConsultor,
      performanceTecnico,
      tecnicoRankSort,
    ]
  );

  const consultorTableTotals = useMemo(
    () =>
      consultorRankings.reduce(
        (acc, row) => ({
          passagens: acc.passagens + row.passagens,
          vendas: acc.vendas + row.vendas,
          servico: (acc.servico || 0) + (row.servico || 0), revisao: (acc.revisao || 0) + (row.revisao || 0), maoDeObra: acc.maoDeObra + row.maoDeObra,
          mercadorias: acc.mercadorias + row.mercadorias,
          staff: acc.staff + row.staff,
          pneus: acc.pneus + row.pneus,
          acessorios: acc.acessorios + row.acessorios,
          proHonda: acc.proHonda + row.proHonda,
        }),
        {
          passagens: 0,
          vendas: 0,
          maoDeObra: 0,
          mercadorias: 0,
          staff: 0,
          pneus: 0,
          acessorios: 0,
          proHonda: 0,
        }
      ),
    [consultorRankings]
  );

  const tecnicoTableTotals = useMemo(
    () =>
      tecnicoRankings.reduce(
        (acc, row) => ({
          passagens: acc.passagens + row.passagens,
          vendas: acc.vendas + row.vendas,
          servico: (acc.servico || 0) + (row.servico || 0), revisao: (acc.revisao || 0) + (row.revisao || 0), maoDeObra: acc.maoDeObra + row.maoDeObra,
          mercadorias: acc.mercadorias + row.mercadorias,
          staff: acc.staff + row.staff,
          pneus: acc.pneus + row.pneus,
          acessorios: acc.acessorios + row.acessorios,
          proHonda: acc.proHonda + row.proHonda,
        }),
        {
          passagens: 0,
          vendas: 0,
          maoDeObra: 0,
          mercadorias: 0,
          staff: 0,
          pneus: 0,
          acessorios: 0,
          proHonda: 0,
        }
      ),
    [tecnicoRankings]
  );

  const passagensHeatmap = useMemo(() => {
    const bands: Array<[number, number, string]> = [
      [7, 8, "07–08h"], [8, 9, "08–09h"], [9, 10, "09–10h"],
      [10, 11, "10–11h"], [11, 12, "11–12h"], [12, 13, "12–13h"],
      [13, 14, "13–14h"], [14, 15, "14–15h"], [15, 16, "15–16h"],
      [16, 17, "16–17h"], [17, 18, "17–18h"], [18, 19, "18–19h"],
    ];
    const grid = Array.from({ length: 7 }, () => bands.map(() => 0));
    let timed = 0; let semHoraCount = 0;
    const rows = scopedImportRows || [];
    for (const row of rows as unknown as Array<Record<string, unknown>>) {
      const dt = getVendaEmissaoDateTime(row); if (!dt) { const emissaoIso = getVendaEmissaoDate(row); if (emissaoIso && emissaoIso >= from && emissaoIso <= to) semHoraCount += 1; continue; }
      if (!dt) continue;
      const { dateIso, hour, minute } = dt;
      if (filters.dataInicial && dateIso < filters.dataInicial) continue;
      if (filters.dataFinal && dateIso > filters.dataFinal) continue;
      const [y, mo, da] = dateIso.split("-").map(Number);
      const dateObj = new Date(y, mo - 1, da, hour, minute);
      if (Number.isNaN(dateObj.getTime())) continue;
      const bandIdx = bands.findIndex(([start, end]) => hour >= start && hour < end);
      if (bandIdx < 0) continue;
      grid[(dateObj.getDay() + 6) % 7][bandIdx] += 1;
      timed += 1;
    }
    return {
      grid,
      timed,
      bands,
      max: Math.max(1, ...grid.flat()), semHoraCount,
    };
  }, [importState.rows, filters.dataInicial, filters.dataFinal]);

  return (
    <div className="relatorio-shell min-h-screen w-full max-w-full overflow-x-clip bg-[#f4f5f7] text-zinc-900 dark:bg-zinc-950 dark:text-white flex flex-col font-sans antialiased">
      {/* Cabeçalho Top Bar */}
      <header className="bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-white/10 w-full px-2.5 sm:px-6 py-3">
        <div className="w-full max-w-none lg:max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3 sm:gap-6">
          {/* Zona 1: Marca Rodaleve + Título Oficina */}
          <div className="flex items-center gap-4 min-w-0">
            <a
              href="https://oficina.rodaleve.com.br/"
              onClick={(e) => {
                e.preventDefault();
                window.location.assign('https://oficina.rodaleve.com.br/');
              }}
              className="flex items-center shrink-0"
            >
              {resolvedLogoSrc && !logoImgFailed ? (
                <img
                  src={resolvedLogoSrc}
                  alt="Rodaleve"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="h-10 w-auto max-w-[180px] object-contain select-none"
                />
              ) : (
                <RodaleveLogoFallback />
              )}
            </a>
            <div className="h-8 w-px bg-zinc-200 dark:bg-white/15 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white leading-tight whitespace-nowrap">
                Oficina · {activeUnitLabel}
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                Performance da oficina, serviços e mercadorias · {activeUnitLabel}
              </p>
            </div>
          </div>

          {/* Zona 2: Navegação limpa */}
          <nav className="flex w-full sm:w-auto items-center gap-4 sm:gap-5 text-sm font-medium text-slate-600 overflow-x-auto no-scrollbar">
            <a
              href="https://oficina.rodaleve.com.br/"
              onClick={(e) => {
                e.preventDefault();
                window.location.assign('https://oficina.rodaleve.com.br/');
              }}
              className="hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent"
            >
              Voltar para o Site
            </a>
            <a
              href="/relatorio"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/relatorio");
              }}
              className="text-zinc-900 dark:text-white font-semibold whitespace-nowrap shrink-0 py-1 border-b-2 border-[#C8102E]"
            >
              Relatório
            </a>
            {!hideGestorNav && (
              <a
                href="/gestor"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate("/gestor");
                }}
                className="hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent"
              >
                Ir para o Gestor
              </a>
            )}
          </nav>

          {/* Zona 3: Última atualização + Botão Atualizar Dados */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto justify-start sm:justify-end min-w-0">
            <div className="text-right leading-tight">
              <div className="text-[11px] text-slate-400">
                {dataSource === "import"
                  ? `Última atualização · ${activeUnitLabel}`
                  : `Última atualização · ${activeUnitLabel}`}
              </div>
              <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-200 tabular-nums">
                {dataSource === "import" && !importState.lastImportedAt
                  ? `Nenhuma importação (${activeUnitLabel})`
                  : `${formatRelatorioLastUpdated(reportData.lastUpdatedAt)}${
                      dataSource === "import" && importState.importedByName && importState.lastImportedAt
                        ? ` · ${importState.importedByName}`
                        : ""
                    }`}
              </div>
            </div>

            {canImportRelatorio && (
              <>
                <input
                  ref={snapshotImportRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => void handleImportObterDadosSnapshot(e)}
                />
                <button
                  type="button"
                  onClick={() => snapshotImportRef.current?.click()}
                  disabled={uploadingSnapshot}
                  title="Importar JSON real de ObterDados ({ Data: [...] }) para atualizar o snapshot de /api/mw/relatorio"
                  className="h-9 px-3 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-60 text-zinc-700 dark:text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingSnapshot ? "Importando..." : "Importar JSON"}
                </button>

                {dataSource === "api" && (
                  <button
                    type="button"
                    onClick={handleUseImportSource}
                    className="h-9 px-3 rounded-md border border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    Voltar p/ Importação
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAtualizarDados}
                  disabled={isSyncing}
                  aria-busy={isSyncing}
                  title="Ação manual opcional: consulta diretamente a API do MicroWork"
                  className={`h-9 px-3.5 rounded-md disabled:opacity-60 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    dataSource === "import"
                      ? "border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-200"
                      : "bg-[#C8102E] hover:bg-[#A50D25] text-white"
                  }`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                  {isSyncing
                    ? "Consultando API..."
                    : dataSource === "import"
                      ? "Buscar via API MicroWork"
                      : "Atualizar Dados"}
                </button>
              </>
            )}
            <InternalThemeToggle />
            {effectiveAuthUser?.name && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 dark:border-white/15 dark:bg-zinc-800 py-1 pl-1.5 pr-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-100 whitespace-nowrap">
                {effectiveAuthUser.avatar_url && (
                  <img
                    src={effectiveAuthUser.avatar_url}
                    alt={effectiveAuthUser.name}
                    className="h-5 w-5 rounded-full object-cover border border-zinc-200 dark:border-white/20"
                  />
                )}
                <span>{effectiveAuthUser.name}</span>
              </span>
            )}
            {onLogoutPanel && (
              <button
                type="button"
                onClick={onLogoutPanel}
                title="Encerrar sessão do painel Relatório"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 hover:text-zinc-900 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Sair
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="flex-1 w-full max-w-none lg:max-w-[1440px] mx-auto px-2 sm:px-6 py-3 sm:py-6 space-y-4 sm:space-y-6 min-w-0">
        {/* Seletor de unidade no topo do painel */}
        <div
          role="region"
          aria-label="Seleção de unidade"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Unidade
            </span>
            {canSwitchUnits ? (
              <div
                role="group"
                aria-label="Alternar unidade do relatório"
                className="inline-flex flex-wrap items-center gap-1.5"
              >
                {UNIT_OPTIONS.filter((opt) => allowedUnits.includes(opt.id)).map((opt) => {
                  const isActive = opt.id === effectiveUnit;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectUnit(opt.id)}
                      aria-pressed={isActive}
                      className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer border ${
                        isActive
                          ? opt.id === "guanambi"
                            ? "bg-amber-600 text-white border-amber-600"
                            : "bg-[#C8102E] text-white border-[#C8102E]"
                          : "bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-zinc-700"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span
                className={`inline-flex items-center rounded-xl px-3.5 py-1.5 text-xs font-bold border ${
                  effectiveUnit === "guanambi"
                    ? "bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-500/30"
                    : "bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 border-zinc-200 dark:border-white/10"
                }`}
              >
                {activeUnitLabel}
              </span>
            )}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
            {importHydrated && dataSource === "import" && importState.rows.length > 0
              ? `Exibindo ${activeUnitLabel} · ${importState.rows.length.toLocaleString("pt-BR")} registro(s)`
              : dataSource === "import" &&
                  importHydrated &&
                  (importState.cloudSyncStatus === "error" || importState.cloudSyncStatus === "not_authenticated")
                ? `Exibindo ${activeUnitLabel} · ${
                    importState.cloudSyncStatus === "not_authenticated"
                      ? "Sessão Firebase pendente para ler a nuvem"
                      : "Erro ao carregar dados no Firestore"
                  }`
                : dataSource === "import" && importHydrated
                  ? `Exibindo ${activeUnitLabel} · Nenhum dado importado ainda`
                  : `Exibindo ${activeUnitLabel}`}
          </div>
        </div>

        <nav aria-label="Relatórios" className="flex flex-wrap gap-2 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 p-2">
          {([
            ['relatorios', 'Relatórios'],
            ['reuniao', 'Relatório da Reunião'],
            ['comissoes', 'Comissões, Bonificações e Metas'],
            ['os-aberto', 'O.S. em Aberto'],
            ...(!isMecanico && boxContent ? [['box', 'Box'] as const] : []),
            ...(!isMecanico && seguradorasContent ? [['seguradoras', 'Seguradoras'] as const] : []),
          ] as Array<readonly ['relatorios' | 'reuniao' | 'comissoes' | 'os-aberto' | 'box' | 'seguradoras', string]>).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setActiveRelatorioTab(key)} aria-pressed={activeRelatorioTab === key} className={activeRelatorioTab === key ? 'rounded-xl bg-[#C8102E] px-4 py-2.5 font-bold text-white' : 'rounded-xl px-4 py-2.5 font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'}>{label}</button>
          ))}
        </nav>
        {!isMecanico && ((activeRelatorioTab === 'box' && boxContent) || (activeRelatorioTab === 'seguradoras' && seguradorasContent)) ? (<div className="relatorio-embedded-tab"><style>{".relatorio-embedded-tab>div{min-height:0!important}.relatorio-embedded-tab>div>header{display:none!important}.relatorio-embedded-tab~*{display:none!important}"}</style>{activeRelatorioTab === 'box' ? boxContent : seguradorasContent}</div>) : null}<StaffFirebaseAuthCard
          variant="slate"
          currentUser={effectiveAuthUser}
          onAuthResolved={(resolvedUser) => {
            setEffectiveAuthUser(resolvedUser);
            setFirebaseSignedIn(true);
          }}
        />

        <OfflineSyncQueueBanner
          entityTypes={["internal_import", "internal_config", "staff_profile"]}
          isGestorOrAdmin={canManageImport}
        />

        {consultantScope.isRestricted && !consultantScope.hasLink && (
          <div
            role="alert"
            className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950"
          >
            {consultantScope.warningMessage}
          </div>
        )}

        {dataSource === "import" &&
          importHydrated &&
          importState.rows.length === 0 &&
          (importState.cloudSyncStatus === "error" || importState.cloudSyncStatus === "not_authenticated") &&
          importState.cloudSyncError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs text-red-900 dark:text-red-200"
          >
            <div>
              <span className="font-bold">
                Erro ao carregar dados de {activeUnitLabel} no Firestore:
              </span>{" "}
              {importState.cloudSyncError}
            </div>
            {firebaseSignedIn && (
              <button
                type="button"
                onClick={() => {
                  void loadSharedTabImportState("relatorio", {
                    skipLocalCache: true,
                    fullHistory: true,
                    unit: effectiveUnit,
                  }).then((loaded) => {
                    if (!mountedRef.current) return;
                    setImportState(loaded);
                    setImportHydrated(true);
                  });
                }}
                className="cursor-pointer rounded-lg border border-red-300 dark:border-red-500/40 bg-white dark:bg-zinc-900 px-3 py-1.5 text-[11px] font-bold text-red-800 dark:text-red-200 hover:bg-red-100/60"
              >
                Tentar carregar novamente
              </button>
            )}
          </div>
        ) : dataSource === "import" && importHydrated && importState.rows.length === 0 && !hasAnyProductData ? (
          <div
            role="status"
            className="rounded-xl border border-dashed border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900/60 px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300"
          >
            <span className="font-bold text-zinc-900 dark:text-white">
              Nenhum dado importado para {activeUnitLabel} ainda.
            </span>{" "}
            {canImportRelatorio
              ? "Os dados de outras unidades nunca são misturados. Importe as planilhas MicroWork desta unidade abaixo para alimentar os relatórios."
              : "Aguarde a importação das planilhas MicroWork desta unidade."}
          </div>
        ) : null}

        {activeRelatorioTab === 'relatorios' && (<>        <LocalExcelImportSection
          tabKey="relatorio"
          unit={effectiveUnit}
          variant="slate"
          externalState={importState}
          externalHydrated={importHydrated}
          defaultExpanded={false}
          defaultTableExpanded={false}
          canImport={canImportRelatorio}
          canManageImport={canManageImport}
          canClearBase={canManageImport}
          firebaseAuthenticated={firebaseSignedIn}
          onGoogleLoginSuccess={() => {
            void loadSharedTabImportState("relatorio", {
              fullHistory: true,
              unit: effectiveUnit,
            }).then((loaded) => {
              if (!mountedRef.current) return;
              setImportState(loaded);
              setImportHydrated(true);
            });
          }}
          currentUser={
            effectiveAuthUser
              ? {
                  uid: auth.currentUser?.uid || String(effectiveAuthUser.id),
                  name: effectiveAuthUser.name,
                  email: effectiveAuthUser.email,
                  role: effectiveAuthUser.role,
                  unidade: effectiveAuthUser.unidade,
                  unidades: effectiveAuthUser.unidades,
                }
              : undefined
          }
          onStateChange={handleImportStateChange}
        >
        <ProductSalesSection
          unit={effectiveUnit}
          allStates={productStates}
          hydrated={productHydrated}
          canImport={canImportRelatorio}
          canClearBase={canManageImport}
          firebaseSignedIn={firebaseSignedIn}
          consultantScope={consultantScope}
          currentUser={
            effectiveAuthUser
              ? {
                  uid: auth.currentUser?.uid || String(effectiveAuthUser.id),
                  name: effectiveAuthUser.name,
                  email: effectiveAuthUser.email,
                  role: effectiveAuthUser.role,
                  unidade: effectiveAuthUser.unidade,
                  unidades: effectiveAuthUser.unidades,
                }
              : undefined
          }
          onCategoryStateChange={handleProductCategoryStateChange}
          onOpenCategoryDetail={handleOpenCategoryDetail}
        />
        </LocalExcelImportSection>

        {/* Barra de Filtros (aplicação automática, sem botão Filtrar) */}
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div className="flex flex-col gap-1">
              <label htmlFor="relatorio-mes" className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                MÊS
              </label>
              <select
                id="relatorio-mes"
                value={draftFilters.mes}
                onChange={(e) => handleMonthChange(e.target.value)}
                className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30"
              >
                {monthOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{Array.from(new Set([...(importState.rows || []).map((o: any) => getVendaReferenciaMonth(o)), ...(allProductRecords || []).map((p: any) => String(p.dateIso || '').slice(0, 7))])).includes(opt.value) ? '' : '(sem dado) '}
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="relatorio-inicio" className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                DATA INICIAL
              </label>
              <input
                id="relatorio-inicio"
                type="date"
                value={draftFilters.dataInicial}
                onChange={(e) => handleDataInicialChange(e.target.value)}
                className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-400 dark:focus:border-white/30"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="relatorio-fim" className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                DATA FINAL
              </label>
              <input
                id="relatorio-fim"
                type="date"
                value={draftFilters.dataFinal}
                onChange={(e) => handleDataFinalChange(e.target.value)}
                className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-400 dark:focus:border-white/30"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="relatorio-consultor" className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                CONSULTOR
              </label>
              {consultantScope.isRestricted ? (
                <select
                  id="relatorio-consultor"
                  value="LOCKED"
                  disabled
                  title="Consultor travado no seu próprio usuário"
                  className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-zinc-100 dark:bg-zinc-800/60 px-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-not-allowed opacity-90 focus:outline-none"
                >
                  <option value="LOCKED">
                    {resolveLockedConsultantLabel(
                      consultantScope,
                      mergedConsultorOptions,
                      effectiveAuthUser?.name
                    )}
                  </option>
                </select>
              ) : (
                <select
                  id="relatorio-consultor"
                  value={draftFilters.consultor}
                  onChange={(e) =>
                    applyFiltersAndSync({
                      ...draftFiltersRef.current,
                      consultor: e.target.value,
                    })
                  }
                  className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30"
                >
                  <option value="TODOS">Todos</option>
                  {mergedConsultorOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="relatorio-tecnico" className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                TÉCNICO
              </label>
              <select
                id="relatorio-tecnico"
                value={draftFilters.tecnico}
                onChange={(e) =>
                  applyFiltersAndSync({
                    ...draftFiltersRef.current,
                    tecnico: e.target.value,
                  })
                }
                className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30"
              >
                <option value="TODOS">Todos</option>
                {filterOptions.tecnicos
                  .filter((t) => (dataSource === "import" ? true : isAllowedTecnico(t)))
                  .map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label htmlFor="relatorio-tipo-os" className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  TIPO DE O.S.
                </label>
                {hasCustomFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                  >
                    Restaurar
                  </button>
                )}
              </div>
              <select
                id="relatorio-tipo-os"
                value={draftFilters.tipoOs}
                onChange={(e) =>
                  applyFiltersAndSync({
                    ...draftFiltersRef.current,
                    tipoOs: e.target.value,
                  })
                }
                className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30"
              >
                <option value="TODOS">Todos</option>
                {filterOptions.tiposOs.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {isSyncing && dataSource === "api" && (
            <p className="text-[11px] font-medium text-slate-500">
              Consultando API MicroWork...
            </p>
          )}
        </section>

        {dataSource === "import" && importState.loadedWindowOnly && (
          <div
            role="status"
            className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200"
          >
            Exibindo recorte parcial em cache. Recarregue a página ou conecte-se ao Firestore para carregar o histórico completo desta unidade.
          </div>
        )}

        {dataSource === "api" && syncNotice && (
          <section
            role={syncNotice.kind === "warning" ? "status" : "alert"}
            className={`rounded-lg px-4 py-3 flex items-center justify-between gap-4 text-xs border ${
              syncNotice.kind === "warning"
                ? "bg-amber-50 border-amber-200 text-amber-800"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            <div>
              <span className="font-bold">{syncNotice.title}</span>
              <span>{syncNotice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="font-semibold shrink-0 cursor-pointer hover:underline"
            >
              Fechar
            </button>
          </section>
        )}

        <PremiumDashboardSummary
          eyebrow={`Relatórios · Oficina · ${activeUnitLabel}`}
          title={`Resumo do período — ${activeUnitLabel}`}
          subtitle={`Vendas, passagens, ticket, serviços, revisões e acompanhamento de metas em ${activeUnitLabel}.`}
          cardRows={[
            [
              {
                label: "Passagens",
                value: summary.passagens.toLocaleString("pt-BR"),
                detail: "Soma Qtde Passagem",
                tone: "sky",
              },
              {
                label: "Ticket por Passagem",
                value: formatCurrencyBRL(summary.ticketPorPassagem),
                detail: "vendas gerais ÷ passagens",
                tone: "amber",
              },
              {
                label: "Serviço",
                value: formatCurrencyBRL(
                  summary.servicos ?? Math.max(0, summary.vendasMaoDeObra - summary.revisoes)
                ),
                detail: "Total Serviço",
                tone: "sky",
              },
              {
                label: "Revisões",
                value: formatCurrencyBRL(summary.revisoes),
                detail: "Total Revisão",
                tone: "violet",
              },
            ],
            [
              {
                label: "Mão de Obra",
                value: formatCurrencyBRL(summary.vendasMaoDeObra),
                detail: "Total Serviço + Total Revisão",
                tone: "emerald",
                footer: (
                  <MetaProgresso
                    label={resumoMetas.labelPrefix}
                    atual={summary.vendasMaoDeObra}
                    meta={resumoMetas.metaMaoObra}
                  />
                ),
              },
              {
                label: "Mercadoria",
                value: formatCurrencyBRL(summary.vendasMercadorias),
                detail: "Total Mercadoria",
                tone: "emerald",
                footer: (
                  <MetaProgresso
                    label={resumoMetas.labelPrefix}
                    atual={summary.vendasMercadorias}
                    meta={resumoMetas.metaPecas}
                  />
                ),
              },
              {
                label: "Vendas Gerais",
                value: formatCurrencyBRL(summary.vendasGerais),
                detail: "total faturado no período",
                tone: "emerald",
                footer: (
                  <MetaProgresso
                    label={resumoMetas.labelPrefix}
                    atual={summary.vendasGerais}
                    meta={resumoMetas.metaTotal}
                  />
                ),
              },
            ],
          ]}
          emptyText={`Sem vendas registradas neste período para ${activeUnitLabel}. Confira o período ou importe os dados desta unidade para atualizar o resumo.`}
        />

        {/* Vendas de Produtos (sem O.S.) — Categorias Separadas */}
        <section
          aria-label="Vendas de produtos sem O.S. por categoria"
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-2xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Vendas de Produtos (sem O.S.) por Categoria
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Totais independentes das O.S. — não contam como passagens e não duplicam o card
                Vendas Gerais acima.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por categoria de produto">
              <button
                type="button"
                onClick={() => setProductCategoryFilter("TODAS")}
                className={`h-8 px-3 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                  productCategoryFilter === "TODAS"
                    ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white"
                    : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-200 border-zinc-200 dark:border-white/15 hover:bg-zinc-50 dark:hover:bg-zinc-700"
                }`}
              >
                Todas
              </button>
              {PRODUCT_SALE_CATEGORY_KEYS.map((key) => {
                const active = productCategoryFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setProductCategoryFilter(key)}
                    className={`h-8 px-3 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? "bg-[#C8102E] text-white border-[#C8102E]"
                        : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-200 border-zinc-200 dark:border-white/15 hover:bg-zinc-50 dark:hover:bg-zinc-700"
                    }`}
                  >
                    {PRODUCT_CATEGORY_META[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {productCategoryCards.map((card) => {
              const isFocused = productCategoryFilter === card.category;
              return (
                <button
                  key={card.category}
                  type="button"
                  onClick={() =>
                    setProductCategoryFilter((prev) =>
                      prev === card.category ? "TODAS" : card.category
                    )
                  }
                  className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                    isFocused
                      ? "border-[#C8102E] bg-red-50/40 dark:bg-[#C8102E]/15"
                      : productCategoryFilter !== "TODAS"
                        ? "border-zinc-200 dark:border-white/10 bg-zinc-50/60 dark:bg-zinc-800/40 opacity-65 hover:opacity-100"
                        : "border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-800/50 hover:border-zinc-300 dark:hover:border-white/20"
                  }`}
                >
                  <div className="text-[11px] font-semibold tracking-wide text-zinc-500 dark:text-zinc-400">
                    {card.label.toUpperCase()}
                  </div>
                  <div className="text-lg font-bold text-zinc-900 dark:text-white tabular-nums mt-1.5">
                    {formatCurrencyBRL(card.totalValue)}
                  </div>
                  <div className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums mt-1">
                    {card.totalUnits.toLocaleString("pt-BR")} un. · {card.rowCount}{" "}
                    {card.rowCount === 1 ? "item" : "itens"}
                  </div>
                </button>
              );
            })}

            <div className="rounded-xl border border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-zinc-800 p-3.5">
              <div className="text-[11px] font-semibold tracking-wide text-zinc-600 dark:text-zinc-300">
                {productCategoryFilter === "TODAS"
                  ? "TOTAL PRODUTOS (SEM O.S.)"
                  : `TOTAL ${getMixCategoryDisplayLabel(productCategoryFilter).toUpperCase()}`}
              </div>
              <div className="text-lg font-bold text-zinc-900 dark:text-white tabular-nums mt-1.5">
                {formatCurrencyBRL(productTotals.totalValue)}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums mt-1">
                {productTotals.totalUnits.toLocaleString("pt-BR")} un. · {productTotals.rowCount}{" "}
                {productTotals.rowCount === 1 ? "registro" : "registros"}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Regra de deduplicação: quando há relatório de produtos importado para a categoria no
            período/consultor selecionado, os totais usam exclusivamente esse relatório (sem somar
            valores da O.S.). Caso não exista importação da categoria, exibe fallback da O.S. (em{" "}
            <strong>Acessórios</strong>, soma originais + não originais).
          </p>
          {activeCategoryDetail && (
            <div
              id="vendas-produtos-detalhe"
              aria-label={`Itens vendidos da categoria ${activeCategoryDetail.label}`}
              className="rounded-xl border border-zinc-300 dark:border-white/15 bg-zinc-50/70 dark:bg-zinc-800/40 overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                      Itens vendidos — {activeCategoryDetail.label}
                    </h3>
                    <span className="rounded border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 tabular-nums">
                      {filters.dataInicial && filters.dataFinal
                        ? `${formatProductIsoDateBR(filters.dataInicial)} a ${formatProductIsoDateBR(
                            filters.dataFinal
                          )}`
                        : "Todo o período"}
                    </span>
                    <span className="rounded border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      {consultantScope.isRestricted
                        ? `Consultor: ${resolveLockedConsultantLabel(
                            consultantScope,
                            mergedConsultorOptions,
                            effectiveAuthUser?.name
                          )}`
                        : filters.consultor === "TODOS"
                          ? "Consultor: Todos"
                          : `Consultor: ${filters.consultor}`}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                    Agrupado por código + descrição · {activeCategoryDetail.items.length}{" "}
                    {activeCategoryDetail.items.length === 1 ? "item único" : "itens únicos"} (
                    {activeCategoryDetail.totalRows}{" "}
                    {activeCategoryDetail.totalRows === 1 ? "registro" : "registros"})
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {PRODUCT_SALE_CATEGORY_KEYS.map((key) => {
                    const isCurrent = key === activeCategoryDetail.category;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setProductCategoryFilter(key)}
                        className={`h-8 px-2.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          isCurrent
                            ? "border-[#C8102E] bg-red-50 dark:bg-[#C8102E]/20 text-[#C8102E] dark:text-red-300"
                            : "border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700"
                        }`}
                      >
                        {PRODUCT_CATEGORY_META[key].shortLabel}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setProductCategoryFilter("TODAS")}
                    className="h-8 px-3 rounded-md border border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <X className="h-3.5 w-3.5" />
                    Fechar detalhe
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto bg-white dark:bg-zinc-900">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-white/10 bg-zinc-50/80 dark:bg-zinc-800/60 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                      <th className="py-2.5 px-4 w-36">Código</th>
                      <th className="py-2.5 px-4">Descrição</th>
                      <th className="py-2.5 px-4 text-right w-32">Quantidade</th>
                      <th className="py-2.5 px-4 text-right w-36">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
                    {activeCategoryDetail.items.map((item) => (
                      <tr key={item.key} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors">
                        <td className="py-2.5 px-4 font-mono text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                          {item.productCode || "—"}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-zinc-800 dark:text-zinc-100">
                          {item.description}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                          {item.quantity.toLocaleString("pt-BR")}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-zinc-900 dark:text-white">
                          {formatCurrencyBRL(item.totalValue)}
                        </td>
                      </tr>
                    ))}
                    {activeCategoryDetail.items.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 px-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                          {consultantScope.isRestricted && !consultantScope.hasLink
                            ? "Vínculo de consultor não encontrado para exibir itens desta categoria."
                            : `Nenhum item vendido em ${activeCategoryDetail.label} para o período e consultor selecionados.`}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {activeCategoryDetail.items.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-900 dark:text-white">
                        <td colSpan={2} className="py-2.5 px-4">
                          Total {activeCategoryDetail.label}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          {activeCategoryDetail.totalQuantity.toLocaleString("pt-BR")}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-[#C8102E] dark:text-red-400">
                          {formatCurrencyBRL(activeCategoryDetail.totalValue)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {hasAnyProductData && summary.vendasGerais > 0 && (
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 border-t border-zinc-100 dark:border-white/10 pt-2.5 flex flex-wrap items-center justify-end gap-2 tabular-nums">
              <span className="font-semibold text-zinc-900 dark:text-white">
                Soma combinada: {formatCurrencyBRL(summary.vendasGerais + productTotals.totalValue)}
              </span>
            </div>
          )}
        </section>

        {dataSource === "import" && (
          <YoYComparisonCard
            comparison={yoyComparison}
            unitLabel={activeUnitLabel}
            hideConsultantTable={consultantScope.isRestricted && !consultantScope.hasLink}
          />
        )}

        {/* Gráficos Diários + Mapa de calor (dia × hora quando houver horário real na planilha) */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <DailyBarChart
            title="Faturamento por dia"
            subtitle="Valores consolidados por dia em moeda (R$)"
            data={serieDiaria}
            mode="currency"
            accentColor="#C8102E"
          />
          <DailyBarChart
            title="Passagens por dia"
            subtitle="Contagem diária de passagens na oficina"
            data={serieDiaria}
            mode="integer"
            accentColor="#0284c7"
          />
        </section>

        {(passagensHeatmap.timed > 0 || passagensHeatmap.semHoraCount > 0) && (
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-zinc-900">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                  Mapa de calor de passagens (dia × hora)
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Data/hora de emissão, faixas de 1h (07–08h a 18–19h).{passagensHeatmap.semHoraCount > 0 ? ` Atenção: ${passagensHeatmap.semHoraCount} O.S. sem hora de emissão no CSV/planilha excluídas do mapa (hora não inventada).` : ''}
                </p>
              </div>
              <span className="text-xs font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
                {passagensHeatmap.timed} registros com horário
              </span>
            </div>
            <div className="mt-4 grid grid-cols-[40px_repeat(12,minmax(44px,1fr))] gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              <span />
              {passagensHeatmap.bands.map(([, , label]) => (
                <span key={label} className="text-center">
                  {label}
                </span>
              ))}
              {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((dayLabel, di) => (
                <React.Fragment key={dayLabel}>
                  <span className="flex items-center">{dayLabel}</span>
                  {passagensHeatmap.grid[di].map((val, bi) => {
                    const intensity = val / passagensHeatmap.max;
                    return (
                      <span
                        key={`${dayLabel}-${bi}`}
                        title={`${dayLabel} ${passagensHeatmap.bands[bi][2]}: ${val}`}
                        className="flex h-8 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums"
                        style={{
                          background:
                            val > 0
                              ? `rgba(200, 16, 46, ${(0.18 + intensity * 0.82).toFixed(2)})`
                              : "rgba(120, 120, 130, 0.12)",
                          color: intensity > 0.45 ? "#ffffff" : undefined,
                        }}
                      >
                        {val > 0 ? val : "·"}
                      </span>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </section>
        )}

        {/* Rankings de Consultor e Técnico (antes de Top Produtos) */}
        <section className="space-y-5">
          {/* Ranking por Consultor — gestor/admin todos; consultor só o dele */}
          {true && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Ranking de Consultores</h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Mais passagens O.S., mão de obra, mercadoria, Staff, Pneus, Acessórios e Pro Honda · fotos da Equipe/Microwork
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 mr-1">Ordenar por:</span>
                  {(
                    [
                      ['passagens', 'Passagens O.S.'],
                      ['maoDeObra', 'Mão de Obra'],
                      ['mercadorias', 'Mercadoria'],
                      ['staff', 'Staff'],
                      ['pneus', 'Pneus'],
                      ['acessorios', 'Acessórios'],
                      ['proHonda', 'Pro Honda'],
                    ] as const
                  ).map(([metric, label]) => (
                    <button
                      key={metric}
                      type="button"
                      onClick={() => setConsultorRankSort(metric)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                        consultorRankSort === metric
                          ? 'bg-[#C8102E] text-white'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <span className="ml-1 text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
                    {consultorRankings.length} registro(s)
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-zinc-800/60 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                      <th className="py-2.5 px-3 w-12 text-center">#</th>
                      <th className="py-2.5 px-3">Consultor</th>
                      <th className="py-2.5 px-3 text-right">Passagens O.S.</th>
                      <th className="py-2.5 px-3 text-right">Serviço</th><th className="px-4 py-3 text-right">Revisão</th><th className="px-4 py-3 text-right">Mão de Obra (Serviço+Revisão)</th>
                      <th className="py-2.5 px-3 text-right">Mercadoria</th>
                      <th className="py-2.5 px-3 text-right">Staff</th>
                      <th className="py-2.5 px-3 text-right">Pneus</th>
                      <th className="py-2.5 px-3 text-right">Acessórios</th>
                      <th className="py-2.5 px-3 text-right">Pro Honda</th>
                      <th className="py-2.5 px-4 text-right">Vendas O.S.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-white/5 text-xs">
                    {consultorRankings.some((r) => !isDefaultConsultantName(r.nome)) ? (<tr><td colSpan={12} className="px-4 py-2"><button type="button" onClick={() => setShowAllConsultantsRanking((v) => !v)} className="rounded-full border border-red-600/40 px-3 py-1 text-xs font-semibold text-red-700 dark:text-red-300">{showAllConsultantsRanking ? "Mostrar só os 4 consultores padrão" : "Mostrar todos os consultores"}</button></td></tr>) : null}{(showAllConsultantsRanking ? consultorRankings : consultorRankings.filter((r) => isDefaultConsultantName(r.nome))).map((row, idx) => (
                      <tr key={row.nome} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors">
                        <td className="py-2.5 px-3 text-center tabular-nums font-bold text-zinc-500 dark:text-zinc-400">
                          {idx + 1}º
                        </td>
                        <td className="py-2.5 px-3 font-medium text-zinc-800 dark:text-zinc-100">
                          {(() => {
                            const rowMeta = metasCfg
                              ? getMetasDoConsultor(metasCfg, row.nome, [], targetMetaMonth)
                              : null;
                            const rowMetaMo = Number(rowMeta?.metaMaoObra) || 0;
                            const rowMetaPecas = Number(rowMeta?.metaPecas) || 0;
                            const rowMetaTotal = rowMeta
                              ? (metaTotalConsultor(rowMeta) ?? rowMetaMo + rowMetaPecas)
                              : 0;
                            return (
                              <div className="min-w-[210px] space-y-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <StaffAvatar name={row.nome} roleLabel="Consultor" size="xs" />
                                  <span className="min-w-0 truncate">{row.nome}</span>
                                </div>
                                {(rowMetaMo > 0 || rowMetaPecas > 0 || rowMetaTotal > 0) && (
                                  <div className="space-y-1.5">
                                    <MetaProgresso label="Meta MO" atual={row.maoDeObra} meta={rowMetaMo} />
                                    <MetaProgresso label="Meta peças" atual={row.mercadorias} meta={rowMetaPecas} />
                                    <MetaProgresso label="Meta total" atual={row.vendas} meta={rowMetaTotal} />
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-zinc-900 dark:text-white">
                          {row.passagens.toLocaleString("pt-BR")}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                          {formatCurrencyBRL(row.servico || 0)}</td><td className="py-2.5 px-3 text-right font-semibold">{formatCurrencyBRL(row.revisao || 0)}</td><td className="py-2.5 px-3 text-right font-semibold">{formatCurrencyBRL(row.maoDeObra)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                          {formatCurrencyBRL(row.mercadorias)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                          {formatCurrencyBRL(row.staff)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                          {formatCurrencyBRL(row.pneus)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                          {formatCurrencyBRL(row.acessorios)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                          {formatCurrencyBRL(row.proHonda)}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-zinc-900 dark:text-white">
                          {formatCurrencyBRL(row.vendas)}
                        </td>
                      </tr>
                    ))}
                    {consultorRankings.length === 0 && (
                      <tr>
                        <td colSpan={12} className="py-8 text-center text-zinc-400 dark:text-zinc-500 text-xs">
                          {!importHydrated && dataSource === "import"
                            ? "Carregando dados importados localmente..."
                            : dataSource === "import" && importState.rows.length === 0
                              ? 'Nenhuma planilha importada ainda. Clique em "Importar Excel/CSV" acima para alimentar todos os indicadores.'
                              : isSyncing
                                ? "Carregando ranking por consultor..."
                                : "Nenhum registro por consultor encontrado no período."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {consultorRankings.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-900 dark:text-white">
                        <td className="py-2.5 px-3" />
                        <td className="py-2.5 px-3">Total</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {consultorTableTotals.passagens.toLocaleString("pt-BR")}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatCurrencyBRL(consultorTableTotals.servico || 0)}</td><td className="py-2.5 px-3 text-right">{formatCurrencyBRL(consultorTableTotals.revisao || 0)}</td><td className="py-2.5 px-3 text-right">{formatCurrencyBRL(consultorTableTotals.maoDeObra)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatCurrencyBRL(consultorTableTotals.mercadorias)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatCurrencyBRL(consultorTableTotals.staff)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatCurrencyBRL(consultorTableTotals.pneus)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatCurrencyBRL(consultorTableTotals.acessorios)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatCurrencyBRL(consultorTableTotals.proHonda)}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          {formatCurrencyBRL(consultorTableTotals.vendas)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {/* Ranking por Técnico */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Ranking de Técnicos</h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Mais passagens O.S., mão de obra, mercadoria, Staff, Pneus, Acessórios e Pro Honda · fotos da Equipe/Microwork
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 mr-1">Ordenar por:</span>
                {(
                  [
                    ['passagens', 'Passagens O.S.'],
                    ['maoDeObra', 'Mão de Obra'],
                    ['mercadorias', 'Mercadoria'],
                    ['staff', 'Staff'],
                    ['pneus', 'Pneus'],
                    ['acessorios', 'Acessórios'],
                    ['proHonda', 'Pro Honda'],
                  ] as const
                ).map(([metric, label]) => (
                  <button
                    key={metric}
                    type="button"
                    onClick={() => setTecnicoRankSort(metric)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                      tecnicoRankSort === metric
                        ? 'bg-[#C8102E] text-white'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <span className="ml-1 text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
                  {tecnicoRankings.length} registro(s)
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-zinc-800/60 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    <th className="py-2.5 px-3 w-12 text-center">#</th>
                    <th className="py-2.5 px-3">Técnico</th>
                    <th className="py-2.5 px-3 text-right">Passagens O.S.</th>
                    <th className="py-2.5 px-3 text-right">Serviço</th><th className="px-4 py-3 text-right">Revisão</th><th className="px-4 py-3 text-right">Mão de Obra (Serviço+Revisão)</th>
                    <th className="py-2.5 px-3 text-right">Mercadoria</th>
                    <th className="py-2.5 px-3 text-right">Staff</th>
                    <th className="py-2.5 px-3 text-right">Pneus</th>
                    <th className="py-2.5 px-3 text-right">Acessórios</th>
                    <th className="py-2.5 px-3 text-right">Pro Honda</th>
                    <th className="py-2.5 px-4 text-right">Vendas O.S.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-white/5 text-xs">
                  {tecnicoRankings.filter((row) => !['ruan', 'emerson', 'nata', 'oscar'].includes(row.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().split(' ')[0])).map((row, idx) => (
                    <tr key={row.nome} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors">
                      <td className="py-2.5 px-3 text-center tabular-nums font-bold text-zinc-500 dark:text-zinc-400">
                        {idx + 1}º
                      </td>
                      <td className="py-2.5 px-3 font-medium text-zinc-800 dark:text-zinc-100">
                        <div className="flex min-w-0 items-center gap-2">
                          <StaffAvatar name={row.nome} roleLabel="Técnico" size="xs" />
                          <span className="min-w-0 truncate">{row.nome}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-zinc-900 dark:text-white">
                        {row.passagens.toLocaleString("pt-BR")}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                        {formatCurrencyBRL(row.servico || 0)}</td><td className="py-2.5 px-3 text-right font-semibold">{formatCurrencyBRL(row.revisao || 0)}</td><td className="py-2.5 px-3 text-right font-semibold">{formatCurrencyBRL(row.maoDeObra)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                        {formatCurrencyBRL(row.mercadorias)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                        {formatCurrencyBRL(row.staff)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                        {formatCurrencyBRL(row.pneus)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                        {formatCurrencyBRL(row.acessorios)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                        {formatCurrencyBRL(row.proHonda)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-zinc-900 dark:text-white">
                        {formatCurrencyBRL(row.vendas)}
                      </td>
                    </tr>
                  ))}
                  {tecnicoRankings.length === 0 && (
                    <tr>
                      <td colSpan={12} className="py-8 text-center text-zinc-400 dark:text-zinc-500 text-xs">
                        {!importHydrated && dataSource === "import"
                          ? "Carregando dados importados localmente..."
                          : dataSource === "import" && importState.rows.length === 0
                            ? 'Nenhuma planilha importada ainda. Clique em "Importar Excel/CSV" acima para alimentar todos os indicadores.'
                            : isSyncing
                              ? "Carregando ranking por técnico..."
                              : "Nenhum registro por técnico encontrado no período."}
                      </td>
                    </tr>
                  )}
                </tbody>
                {tecnicoRankings.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-900 dark:text-white">
                      <td className="py-2.5 px-3" />
                      <td className="py-2.5 px-3">Total</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {tecnicoTableTotals.passagens.toLocaleString("pt-BR")}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatCurrencyBRL(tecnicoTableTotals.servico || 0)}</td><td className="py-2.5 px-3 text-right">{formatCurrencyBRL(tecnicoTableTotals.revisao || 0)}</td><td className="py-2.5 px-3 text-right">{formatCurrencyBRL(tecnicoTableTotals.maoDeObra)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatCurrencyBRL(tecnicoTableTotals.mercadorias)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatCurrencyBRL(tecnicoTableTotals.staff)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatCurrencyBRL(tecnicoTableTotals.pneus)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatCurrencyBRL(tecnicoTableTotals.acessorios)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatCurrencyBRL(tecnicoTableTotals.proHonda)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        {formatCurrencyBRL(tecnicoTableTotals.vendas)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </section>

        {/* Top Produtos (4 categorias: Acessórios, Staff, Pro Honda, Pneus) */}
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Top Produtos</h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                {productCategoryFilter !== "TODAS"
                  ? `Categoria selecionada: ${getMixCategoryDisplayLabel(productCategoryFilter)} · período e consultor aplicados`
                  : consolidatedTopResult.source === "produtos_importados"
                    ? "Alimentado pelos 4 relatórios importados (Acessórios, Staff, Pro Honda, Pneus) · sem dupla contagem com O.S."
                    : consolidatedTopResult.source === "misto"
                      ? "Relatórios importados (prioritários) + fallback O.S. apenas para categorias sem importação · sem dados de clientes"
                      : "Categorias permitidas: Acessórios, Staff, Pro Honda e Pneus · sem dados de clientes"}
              </p>
            </div>
            <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
              {displayedTopProdutos.length} produto(s) <button type="button" onClick={() => setTopProdutosExpanded((value) => !value)} aria-expanded={topProdutosExpanded} aria-controls="top-produtos-conteudo" className="ml-3 inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-white/10 px-3 py-1.5 text-xs font-bold text-zinc-600 dark:text-zinc-300 transition hover:border-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"><ChevronDown className={topProdutosExpanded ? "h-4 w-4 transition-transform rotate-180" : "h-4 w-4 transition-transform"} />{topProdutosExpanded ? "Recolher" : "Expandir"}</button>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table id="top-produtos-conteudo" className="w-full text-left border-collapse" style={topProdutosExpanded ? undefined : { display: "none" }}>
              <thead>
                <tr className="border-b border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-zinc-800/60 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4">Produto</th>
                  <th className="py-2.5 px-3">Categoria</th>
                  <th className="py-2.5 px-3 text-right">Quantidade</th>
                  <th className="py-2.5 px-4 text-right">Faturamento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-white/5 text-xs">
                {displayedTopProdutos.map((prod, idx) => (
                  <tr
                    key={`${prod.produto}-${prod.categoria}-${idx}`}
                    className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium text-zinc-800 dark:text-zinc-100">{prod.produto}</td>
                    <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">{prod.categoria}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                      {prod.quantidade.toLocaleString("pt-BR")}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-zinc-900 dark:text-white">
                      {formatCurrencyBRL(prod.faturamento)}
                    </td>
                  </tr>
                ))}
                {displayedTopProdutos.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-zinc-400 dark:text-zinc-500 text-xs">
                      {isSyncing
                        ? "Carregando Top Produtos..."
                        : productCategoryFilter !== "TODAS"
                          ? `Nenhum produto encontrado para ${getMixCategoryDisplayLabel(productCategoryFilter)} no período/consultor selecionado.`
                          : "Nenhum produto importado nas categorias Acessórios, Staff, Pro Honda ou Pneus no período selecionado."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

      </>)}
        {activeRelatorioTab === 'reuniao' ? <ReuniaoSection rows={reportData.performanceConsultor} tecnicoRows={reportData.performanceTecnico} osRows={scopedImportRows} productRecords={allProductRecords} filters={filters} canManage={canManageImport} onMonthChange={handleMonthChange} coveredRanges={importState.coveredRanges} unitLabel={activeUnitLabel} /> : null}
          {activeRelatorioTab === 'comissoes' && (<ComissoesBonificacoesSection
            rows={reportData.performanceConsultor}
            tecnicoRows={reportData.performanceTecnico}
            osRows={scopedImportRows}
            productRecords={allProductRecords}
            filters={filters}
            consultantScope={consultantScope}
            canManage={canManageImport} onMonthChange={handleMonthChange} rowsPorMes={Object.fromEntries(Array.from({ length: 6 }, (_, i) => { const base = filters.mes && /^\d{4}-\d{2}$/.test(filters.mes) ? filters.mes : new Date().toISOString().slice(0, 7); const [yy, mm] = base.split('-').map(Number); const d = new Date(yy, mm - 1 - (5 - i), 1); const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; const range = getMonthRangeBahia(mes); const payload: any = adaptImportedRowsToRelatorioPayload(importState.rows, { ...filters, mes, dataInicial: range.dataInicial, dataFinal: range.dataFinal } as any, { lastImportedAt: importState.lastImportedAt }); return [mes, payload.performanceConsultor || []]; }))} monthOptions={monthOptions} mesesComDado={Array.from(new Set([...(importState.rows || []).map((o: any) => getVendaReferenciaMonth(o)), ...(allProductRecords || []).map((p: any) => String(p.dateIso || '').slice(0, 7))].filter((m: string) => /^\d{4}-\d{2}$/.test(m))))}
          />
        )}
        {activeRelatorioTab === 'os-aberto' && <OsEmAbertoSection unit={effectiveUnit} rows={reportData.performanceConsultor} consultantScope={consultantScope} canManage={canManageImport} currentUser={effectiveAuthUser} firebaseAuthenticated={firebaseSignedIn} />}
      </main>

      {/* Rodapé discreto */}
      <footer className="border-t border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 w-full px-2.5 sm:px-6 py-3 text-[11px] text-zinc-500 dark:text-zinc-400">
        <div className="w-full max-w-none lg:max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>Rodaleve Honda · Relatório de Performance da Oficina · {activeUnitLabel}</span>
          <span className="tabular-nums">
            Período: {filters.dataInicial} a {filters.dataFinal}
          </span>
        </div>
      </footer>
    </div>
  );
}

export default RelatorioPage;
