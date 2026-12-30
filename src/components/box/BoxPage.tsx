import { resolveLocalMotoImageByName } from '../../utils/mediaUrl';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"; import PremiumDashboardSummary from "../dashboard/PremiumDashboardSummary"; import InternalThemeToggle from "../internal/InternalThemeToggle";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, Filter, X } from "lucide-react";
import {
  BoxConsultorItem,
  BoxSyncError,
  BoxSyncTriggerType,
  fetchBoxConsultores,
  fetchBoxOrderDetail,
  getFallbackConsultoresList,
  getTodayBahiaIsoDate,
  normalizeForSearch,
  OrdemServico,
  StatusOS,
  syncBoxFromMicroWork,
} from "../../utils/boxSync";
import {
  type BoxDateFilterMode,
  buildConsultorPeopleMap,
  computeDynamicBoxStatus,
  type ExtraPersonLookupEntry,
  formatIsoDateToBR,
  formatPrevisaoDrawerDateTime,
  getBoxTipoFilterOptions,
  getConsultorSearchTokens,
  getCurrentMonthRangeIso,
  getCurrentWeekRangeIso,
  getTecnicoSearchTokens,
  isGarantiaOrder,
  isHiddenBoxSpecialOrder,
  isOrderInBoxPeriod,
  isValidIsoDateString,
  matchesConsultorFilter,
  matchesTecnicoFilter,
  matchesTipoFilter,
  parsePrevisaoSortMinutes,
  parseTmoToMinutes,
  splitUniqueTecnicoNames,
} from "../../utils/boxNormalize";
import type { AdminUser, MotoModel, PanelPageSeoConfig } from "../../types";
import { matchCatalogModelForVehicle } from "../../utils/modelOrder";
import { resolveOffRoadModelLocalImage } from "../../utils/mediaUrl";
import { LocalExcelImportSection } from "../internal/LocalExcelImportSection";
import { StaffFirebaseAuthCard } from "../internal/StaffFirebaseAuthCard";
import { StaffAvatar } from "../internal/StaffAvatar";
import { useBrandLogo } from "../../utils/brandLogo";
import {
  adaptImportedRowsToBoxOrders,
  sumFinancialTotals,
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
  isDateBeforeHistoryWindow,
  type HistoryAccessRequestDoc,
} from "../../utils/historyWindow";
import {
  buildConsultantScope,
  doesValueMatchConsultantAliases,
  filterRowsByConsultantScope,
  resolveLockedConsultantLabel,
} from "../../utils/consultantScope";
import {
  DEFAULT_UNIT_ID,
  getUnitLabel,
  normalizeUnitId,
  type UnitId,
} from "../../utils/units";

export type { OrdemServico, StatusOS };

export interface BoxPageProps {
  unit?: UnitId;
  logoUrl?: string;
  authUser?: AdminUser | null;
  seoConfig?: PanelPageSeoConfig | null;
  catalogModels?: MotoModel[];
  onNavigate?: (path: string) => void;
  onPanelAuthExpired?: () => void;
  onLogoutPanel?: () => void;
}

export type TableColumnKey =
  | "status"
  | "previsao"
  | "os"
  | "tipo"
  | "cliente"
  | "veiculo"
  | "placa"
  | "consultor"
  | "solicitacao"
  | "tecnico"
  | "tmo";

export type FilterColumnKey = "ALL" | TableColumnKey;

interface ColumnFilterState {
  text: string;
  selected: string[];
}

interface SortConfig {
  key: TableColumnKey;
  direction: "asc" | "desc";
}

interface FilterPopoverPosition {
  column: TableColumnKey;
  top: number;
  left: number;
}

const TABLE_COLUMNS: Array<{
  key: TableColumnKey;
  label: string;
  alignRight?: boolean;
  thClassName?: string;
}> = [
  { key: "status", label: "STATUS", thClassName: "py-3 px-4" },
  { key: "previsao", label: "PREVISÃO", thClassName: "py-3 px-3" },
  { key: "os", label: "O.S.", thClassName: "py-3 px-3" },
  { key: "tipo", label: "TIPO", thClassName: "py-3 px-3" },
  { key: "cliente", label: "CLIENTE", thClassName: "py-3 px-3" },
  { key: "veiculo", label: "VEÍCULO", thClassName: "py-3 px-3" },
  { key: "placa", label: "PLACA", thClassName: "py-3 px-3" },
  { key: "consultor", label: "CONSULTOR", thClassName: "py-3 px-3" },
  { key: "solicitacao", label: "SOLICITAÇÃO CLIENTE", thClassName: "py-3 px-3" },
  { key: "tecnico", label: "TÉCNICO", thClassName: "py-3 px-3" },
  { key: "tmo", label: "TMO", alignRight: true, thClassName: "py-3 px-4 text-right" },
];

const FILTER_COLUMN_OPTIONS: Array<{ value: FilterColumnKey; label: string }> = [
  { value: "ALL", label: "Todas as colunas" },
  ...TABLE_COLUMNS.map((c) => ({ value: c.key, label: c.label })),
];

const STATUS_SORT_ORDER: Record<StatusOS, number> = {
  ATRASADA: 1,
  "ENTREGA PRÓXIMA": 2,
  "EM ANDAMENTO": 3,
  PROGRAMADO: 4,
  PRONTA: 5,
};

const DEFAULT_RODALEVE_LOGO_SRC = "/rodaleve-gestor-logo.svg";
const AUTO_SYNC_INTERVAL_MS = 120_000;
const BOX_TIMEZONE = "America/Bahia";

const BRL_FORMATTER = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMoneyBRL(val?: number): string {
  return BRL_FORMATTER.format(typeof val === "number" && Number.isFinite(val) ? val : 0);
}

function mergeEnrichedOrder(base: OrdemServico, enriched: OrdemServico): OrdemServico {
  const hasReal = (val?: string, emptyMarkers: string[] = ["—"]) => {
    const trimmed = (val || "").trim();
    return Boolean(trimmed) && !emptyMarkers.includes(trimmed);
  };

  return {
    ...base,
    ...(enriched.rawId && !base.rawId ? { rawId: enriched.rawId } : {}),
    ...(enriched.isFinalizada ? { isFinalizada: true, status: "PRONTA" as StatusOS } : {}),
    situacaoApontamento: hasReal(base.situacaoApontamento, ["—", "Não informada"])
      ? base.situacaoApontamento
      : hasReal(enriched.situacaoApontamento, ["—", "Não informada"])
        ? enriched.situacaoApontamento
        : base.situacaoApontamento || "Não informada",
    tecnico: hasReal(base.tecnico, ["—", "SEM TÉCNICO"])
      ? base.tecnico
      : hasReal(enriched.tecnico, ["—", "SEM TÉCNICO"])
        ? enriched.tecnico
        : base.tecnico,
    tecnicoId: base.tecnicoId || enriched.tecnicoId,
    consultor: hasReal(base.consultor)
      ? base.consultor
      : hasReal(enriched.consultor)
        ? enriched.consultor
        : base.consultor,
    consultorId: base.consultorId || enriched.consultorId,
    consultorCpf: base.consultorCpf || enriched.consultorCpf,
    consultorApelido: base.consultorApelido || enriched.consultorApelido,
    solicitacao: hasReal(base.solicitacao)
      ? base.solicitacao
      : hasReal(enriched.solicitacao)
        ? enriched.solicitacao
        : base.solicitacao,
    tmo: hasReal(base.tmo) ? base.tmo : hasReal(enriched.tmo) ? enriched.tmo : base.tmo,
    tipo: hasReal(base.tipo) ? base.tipo : hasReal(enriched.tipo) ? enriched.tipo : base.tipo,
    totalServico:
      typeof base.totalServico === "number" && base.totalServico > 0
        ? base.totalServico
        : (enriched.totalServico ?? base.totalServico),
    totalMercadoria:
      typeof base.totalMercadoria === "number" && base.totalMercadoria > 0
        ? base.totalMercadoria
        : (enriched.totalMercadoria ?? base.totalMercadoria),
    valorTotal:
      typeof base.valorTotal === "number" && base.valorTotal > 0
        ? base.valorTotal
        : (enriched.valorTotal ?? base.valorTotal),
    chassi: base.chassi || enriched.chassi,
    status:
      enriched.status === "EM ANDAMENTO" && base.status === "PROGRAMADO"
        ? "EM ANDAMENTO"
        : base.status,
    apontamentosDetalhes:
      enriched.apontamentosDetalhes && enriched.apontamentosDetalhes.length > 0
        ? enriched.apontamentosDetalhes
        : base.apontamentosDetalhes,
  };
}

function formatApontamentoDateTime(raw?: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (/^\d{2}\/\d{2}\/\d{4}/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: BOX_TIMEZONE,
  });
}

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
    // Fallback para logo padrão do projeto
  }
  return DEFAULT_RODALEVE_LOGO_SRC;
}

function RodaleveLogoFallback() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        aria-hidden="true"
        className="h-9 w-9 rounded-lg bg-[#C8102E] flex items-center justify-center shadow-2xs shrink-0"
      >
        <span className="text-white font-black text-lg leading-none tracking-tight">R</span>
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-xl font-black tracking-tight text-red-600">RODALEVE</span>
        <span className="text-[8px] font-bold uppercase tracking-widest text-slate-400 mt-0.5">
          ESPECIALISTA EM CONSÓRCIO
        </span>
      </div>
    </div>
  );
}

function obterDataHoraFormatada() {
  const agora = new Date();
  const hora = agora.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: BOX_TIMEZONE,
  });
  const segundos = agora.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: BOX_TIMEZONE,
  });
  const data = agora.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: BOX_TIMEZONE,
  });
  return {
    nowMs: agora.getTime(),
    hora,
    segundos,
    data,
    dataHora: `${data} ${segundos}`,
  };
}

function getColumnDisplayValue(item: OrdemServico, column: TableColumnKey): string {
  switch (column) {
    case "status":
      return item.status;
    case "previsao":
      return item.previsao || "--:--";
    case "os":
      return item.os || "—";
    case "tipo":
      return item.tipo || "—";
    case "cliente":
      return item.cliente || "—";
    case "veiculo":
      return item.veiculo || "—";
    case "placa":
      return item.placa || "—";
    case "consultor":
      return item.consultor || "—";
    case "solicitacao":
      return item.solicitacao || "—";
    case "tecnico":
      return item.tecnico && item.tecnico !== "—" ? item.tecnico : "SEM TÉCNICO";
    case "tmo":
      return item.tmo || "—";
  }
}

function isEmptySortDisplayValue(val: string): boolean {
  const trimmed = val.trim();
  return (
    !trimmed ||
    trimmed === "—" ||
    trimmed === "-" ||
    trimmed === "--:--" ||
    trimmed === "SEM TÉCNICO"
  );
}

function compareOsTieBreak(a: OrdemServico, b: OrdemServico): number {
  const aNum = Number(a.os);
  const bNum = Number(b.os);
  if (Number.isFinite(aNum) && Number.isFinite(bNum) && aNum !== bNum) {
    return aNum - bNum;
  }
  const osCmp = (a.os || "").localeCompare(b.os || "", "pt-BR", { numeric: true });
  if (osCmp !== 0) return osCmp;
  return a.id.localeCompare(b.id, "pt-BR");
}

function compareOrdersByColumn(a: OrdemServico, b: OrdemServico, sort: SortConfig): number {
  const dir = sort.direction === "asc" ? 1 : -1;

  if (sort.key === "previsao") {
    const aMin = parsePrevisaoSortMinutes(a.previsao);
    const bMin = parsePrevisaoSortMinutes(b.previsao);
    const aEmpty = !Number.isFinite(aMin);
    const bEmpty = !Number.isFinite(bMin);
    if (aEmpty && bEmpty) return compareOsTieBreak(a, b);
    if (aEmpty) return 1;
    if (bEmpty) return -1;
    if (aMin !== bMin) return (aMin - bMin) * dir;
    return compareOsTieBreak(a, b);
  }

  if (sort.key === "status") {
    const diff = (STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status]) * dir;
    if (diff !== 0) return diff;
    const prevCmp = parsePrevisaoSortMinutes(a.previsao) - parsePrevisaoSortMinutes(b.previsao);
    if (Number.isFinite(prevCmp) && prevCmp !== 0) return prevCmp;
    return compareOsTieBreak(a, b);
  }

  if (sort.key === "os") {
    const aVal = getColumnDisplayValue(a, "os");
    const bVal = getColumnDisplayValue(b, "os");
    const aEmpty = isEmptySortDisplayValue(aVal);
    const bEmpty = isEmptySortDisplayValue(bVal);
    if (aEmpty && bEmpty) return a.id.localeCompare(b.id);
    if (aEmpty) return 1;
    if (bEmpty) return -1;
    const aNum = Number(aVal);
    const bNum = Number(bVal);
    if (Number.isFinite(aNum) && Number.isFinite(bNum) && aNum !== bNum) {
      return (aNum - bNum) * dir;
    }
    return aVal.localeCompare(bVal, "pt-BR", { numeric: true }) * dir;
  }

  if (sort.key === "tmo") {
    const aMin = parseTmoToMinutes(a.tmo);
    const bMin = parseTmoToMinutes(b.tmo);
    const aEmpty = aMin <= 0;
    const bEmpty = bMin <= 0;
    if (aEmpty && bEmpty) return compareOsTieBreak(a, b);
    if (aEmpty) return 1;
    if (bEmpty) return -1;
    if (aMin !== bMin) return (aMin - bMin) * dir;
    return compareOsTieBreak(a, b);
  }

  const aVal = getColumnDisplayValue(a, sort.key);
  const bVal = getColumnDisplayValue(b, sort.key);
  const aEmpty = isEmptySortDisplayValue(aVal);
  const bEmpty = isEmptySortDisplayValue(bVal);
  if (aEmpty && bEmpty) return compareOsTieBreak(a, b);
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  const cmp = aVal.localeCompare(bVal, "pt-BR", { sensitivity: "base", numeric: true });
  if (cmp !== 0) return cmp * dir;
  return compareOsTieBreak(a, b);
}

function getColumnSearchText(
  item: OrdemServico,
  column: FilterColumnKey,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): string {
  switch (column) {
    case "status":
      return `${item.status} ${item.statusDetalhe || ""}`;
    case "previsao":
      return item.previsao;
    case "os":
      return `${item.os} ${item.itensQtd || ""}`;
    case "tipo":
      return item.tipo;
    case "cliente":
      return item.cliente;
    case "veiculo":
      return item.veiculo;
    case "placa":
      return item.placa;
    case "consultor":
      return getConsultorSearchTokens(
        item.consultor || "—",
        item.consultorId,
        item.consultorCpf,
        item.consultorApelido,
        extraPeopleMap
      ).join(" ");
    case "solicitacao":
      return item.solicitacao;
    case "tecnico":
      return item.tecnico
        ? getTecnicoSearchTokens(item.tecnico, item.tecnicoId).join(" ")
        : "SEM TÉCNICO";
    case "tmo":
      return item.tmo;
    default:
      return [
        item.status,
        item.statusDetalhe || "",
        item.situacaoApontamento || "",
        item.emissao || "",
        item.previsao,
        item.os,
        item.itensQtd || "",
        item.tipo,
        item.cliente,
        item.veiculo,
        item.placa,
        ...getConsultorSearchTokens(
          item.consultor || "—",
          item.consultorId,
          item.consultorCpf,
          item.consultorApelido,
          extraPeopleMap
        ),
        item.solicitacao,
        item.tmo,
        item.tecnico ? "" : "SEM TÉCNICO",
        ...getTecnicoSearchTokens(item.tecnico, item.tecnicoId),
        ...(item.apontamentosDetalhes || []).flatMap((ap) => [
          ap.servico,
          ...ap.tecnicos.flatMap((t) => [t.nome, t.situacao || "", t.tipoPausa || ""]),
        ]),
      ].join(" ");
  }
}

export function BoxPage({
  unit,
  logoUrl,
  authUser,
  seoConfig,
  catalogModels = [],
  onNavigate,
  onLogoutPanel,
}: BoxPageProps) {
  const [effectiveAuthUser, setEffectiveAuthUser] = useState<AdminUser | null>(authUser ?? null);
  useEffect(() => {
    setEffectiveAuthUser(authUser ?? null);
  }, [authUser]);

  const resolvedUnit = normalizeUnitId(unit);
  const activeUnitLabel = getUnitLabel(resolvedUnit);
  const previousBoxUnitRef = useRef<UnitId>(resolvedUnit);

  const hideGestorNav =
    effectiveAuthUser?.role === "consultant" || effectiveAuthUser?.role === "gestor";
  const canManageImport =
    effectiveAuthUser?.role === "admin" ||
    effectiveAuthUser?.role === "superadmin" ||
    effectiveAuthUser?.role === "gestor";
  const consultantScope = useMemo(
    () => buildConsultantScope(effectiveAuthUser),
    [effectiveAuthUser]
  );
  const [firebaseSignedIn, setFirebaseSignedIn] = useState<boolean>(() =>
    hasFirebaseStaffSession(auth.currentUser)
  );
  const [dataSource, setDataSource] = useState<"import" | "api">("import");
  const [importState, setImportState] = useState<TabImportState>(() =>
    createEmptyTabImportState("box")
  );
  const [importHydrated, setImportHydrated] = useState(false);
  const [dateFilterMode, setDateFilterMode] = useState<BoxDateFilterMode>("single");
  const [showSpecialOrderTypes, setShowSpecialOrderTypes] = useState(false);
  const [historyRequests, setHistoryRequests] = useState<HistoryAccessRequestDoc[]>([]);
  const [ordens, setOrdens] = useState<OrdemServico[]>([]);
  const [consultoresCatalog, setConsultoresCatalog] = useState<BoxConsultorItem[]>(() =>
    getFallbackConsultoresList()
  );
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayBahiaIsoDate());
  const [filtroColuna, setFiltroColuna] = useState<FilterColumnKey>("ALL");
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<string>("TODOS");
  const [filtroTipo, setFiltroTipo] = useState<string>("TODOS");
  const [filtroConsultores, setFiltroConsultores] = useState<string[]>([]);
  const [consultorMenuOpen, setConsultorMenuOpen] = useState(false);
  const [consultorMenuBusca, setConsultorMenuBusca] = useState("");
  const [filtroTecnico, setFiltroTecnico] = useState<string>("TODOS");
  const [columnFilters, setColumnFilters] = useState<
    Partial<Record<TableColumnKey, ColumnFilterState>>
  >({});
  const [filterPopover, setFilterPopover] = useState<FilterPopoverPosition | null>(null);
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    key: "previsao",
    direction: "asc",
  });
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [relogio, setRelogio] = useState(obterDataHoraFormatada);
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<string>("—");
  const [snapshotDate, setSnapshotDate] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [carregandoInicial, setCarregandoInicial] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    kind: "info" | "warning" | "error";
    title: string;
    message: string;
  } | null>(null);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [failedVehicleImgIds, setFailedVehicleImgIds] = useState<Record<string, boolean>>({});

  const mountedRef = useRef(true);
  const dataSourceRef = useRef<"import" | "api">(dataSource);
  dataSourceRef.current = dataSource;
  const syncInFlightRef = useRef(false);
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retrySleepCancelRef = useRef<(() => void) | null>(null);
  const selectedDateRef = useRef<string>(selectedDate);
  const pendingDateSyncRef = useRef<string | null>(null);
  const filterPopoverRef = useRef<HTMLDivElement | null>(null);
  const consultorDropdownRef = useRef<HTMLDivElement | null>(null);
  const fetchedDetailKeysRef = useRef<Set<string>>(new Set());

  selectedDateRef.current = selectedDate;

  const { src: brandLogoSrc } = useBrandLogo();
  const resolvedLogoSrc = useMemo(() => {
    void logoUrl;
    return brandLogoSrc;
  }, [brandLogoSrc, logoUrl]);
  const extraPeopleMap = useMemo(
    () => buildConsultorPeopleMap(consultoresCatalog),
    [consultoresCatalog]
  );
  const todayIso = useMemo(() => getTodayBahiaIsoDate(relogio.nowMs), [relogio.data]);
  const prevTodayIsoRef = useRef<string>(todayIso);
  const isTodaySelected = dateFilterMode === "single" && selectedDate === todayIso;
  const currentWeekRange = useMemo(() => getCurrentWeekRangeIso(todayIso), [todayIso]);
  const currentMonthRange = useMemo(() => getCurrentMonthRangeIso(todayIso), [todayIso]);
  const activePeriodLabel = useMemo(() => {
    if (dataSource === "import" && dateFilterMode === "all") {
      return "Últimos 6 meses";
    }
    if (dateFilterMode === "week") {
      return `Semana corrente (${formatIsoDateToBR(currentWeekRange.start)} a ${formatIsoDateToBR(
        currentWeekRange.end
      )})`;
    }
    if (dateFilterMode === "month") {
      return `Mês corrente (${formatIsoDateToBR(currentMonthRange.start)} a ${formatIsoDateToBR(
        currentMonthRange.end
      )})`;
    }
    if (selectedDate === todayIso) {
      return `Hoje · ${formatIsoDateToBR(selectedDate)}`;
    }
    return formatIsoDateToBR(selectedDate);
  }, [currentMonthRange, currentWeekRange, dataSource, dateFilterMode, selectedDate, todayIso]);
  const dynamicClockBucket = Math.floor(relogio.nowMs / 30_000);

  useEffect(() => {
    setLogoImgFailed(false);
  }, [resolvedLogoSrc]);

  // Fecha popover de filtro por coluna, menu de consultores e gaveta lateral ao clicar fora / pressionar Esc
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (consultorMenuOpen) {
          setConsultorMenuOpen(false);
          return;
        }
        if (filterPopover) {
          setFilterPopover(null);
          return;
        }
        if (selectedOrderId) {
          setSelectedOrderId(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [consultorMenuOpen, filterPopover, selectedOrderId]);

  useEffect(() => {
    if (!consultorMenuOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (consultorDropdownRef.current && consultorDropdownRef.current.contains(target)) {
        return;
      }
      setConsultorMenuOpen(false);
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [consultorMenuOpen]);

  useEffect(() => {
    if (!filterPopover) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (filterPopoverRef.current && filterPopoverRef.current.contains(target)) {
        return;
      }
      if (target.closest("[data-col-filter-trigger='true']")) {
        return;
      }
      setFilterPopover(null);
    };
    const handleScroll = () => setFilterPopover(null);
    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("resize", handleScroll);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("resize", handleScroll);
    };
  }, [filterPopover]);

  const loadDynamicConsultores = useCallback(async (forceRefresh = false) => {
    try {
      const lista = await fetchBoxConsultores(forceRefresh);
      if (mountedRef.current && lista.length > 0) {
        setConsultoresCatalog(lista);
      }
    } catch {
      // Falha em chamada auxiliar nunca encerra sessão nem limpa a tela
    }
  }, []);

  const clearScheduledAutoSync = useCallback(() => {
    if (autoSyncTimerRef.current !== null) {
      clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
  }, []);

  const cancelRetrySleep = useCallback(() => {
    if (retrySleepCancelRef.current) {
      retrySleepCancelRef.current();
      retrySleepCancelRef.current = null;
    }
  }, []);

  const waitRetrySeconds = useCallback((seconds: number): Promise<boolean> => {
    return new Promise((resolve) => {
      const ms = Math.max(1000, Math.round(seconds * 1000));
      let settled = false;
      const finish = (completed: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (retrySleepCancelRef.current === cancel) {
          retrySleepCancelRef.current = null;
        }
        resolve(completed);
      };
      const cancel = () => finish(false);
      const timer = setTimeout(() => finish(true), ms);
      retrySleepCancelRef.current = cancel;
    });
  }, []);

  const scheduleNextAutoSync = useCallback(
    (runner: () => void) => {
      clearScheduledAutoSync();
      if (!mountedRef.current) return;
      autoSyncTimerRef.current = setTimeout(() => {
        autoSyncTimerRef.current = null;
        if (!mountedRef.current || syncInFlightRef.current) return;
        runner();
      }, AUTO_SYNC_INTERVAL_MS);
    },
    [clearScheduledAutoSync]
  );

  const executarSincronizacao = useCallback(
    async (triggerType: BoxSyncTriggerType, targetDateOverride?: string) => {
      const targetDate = isValidIsoDateString(targetDateOverride)
        ? targetDateOverride
        : selectedDateRef.current;

      if (syncInFlightRef.current) {
        if (targetDateOverride && targetDateOverride !== selectedDateRef.current) {
          pendingDateSyncRef.current = targetDate;
          cancelRetrySleep();
        } else if (triggerType === "manual") {
          pendingDateSyncRef.current = targetDate;
        }
        return;
      }

      clearScheduledAutoSync();

      syncInFlightRef.current = true;
      setIsSyncing(true);
      setSyncNotice(null);

      const MAX_409_RETRIES = 5;

      try {
        for (let attempt = 0; attempt <= MAX_409_RETRIES; attempt += 1) {
          try {
            const resultado = await syncBoxFromMicroWork(triggerType, targetDate);
            if (!mountedRef.current) return;

            if (targetDate !== selectedDateRef.current) {
              pendingDateSyncRef.current = selectedDateRef.current;
              return;
            }

            if (resultado.consultores && resultado.consultores.length > 0) {
              setConsultoresCatalog(resultado.consultores);
            } else if (triggerType === "manual") {
              void loadDynamicConsultores(false);
            }

            const agora = obterDataHoraFormatada();
            fetchedDetailKeysRef.current.clear();
            setOrdens(resultado.ordens);
            setRelogio(agora);
            setUltimaAtualizacao(resultado.lastSuccessAt || agora.dataHora);
            setSnapshotDate(resultado.referenceDay || formatIsoDateToBR(targetDate));
            setSyncNotice(null);
            return;
          } catch (err) {
            if (!mountedRef.current) return;

            if (err instanceof BoxSyncError && err.isPanelAuthRequired) {
              setSyncNotice({
                kind: "warning",
                title: "Sessão do painel expirada: ",
                message:
                  "Os dados exibidos na tela foram mantidos. Recarregue a página ou clique em Sair para renovar a senha do painel.",
              });
              return;
            }

            const isUpstreamTokenLock =
              err instanceof Error &&
              /token\s+locked\s+due\s+to\s+concurrent\s+access|renove\s+o\s+token\s+bearer/i.test(
                err.message
              );

            const isLockConflict =
              (err instanceof BoxSyncError && (err.isTokenLocked || err.status === 409)) ||
              (err instanceof Error &&
                /token\s+locked\s+due\s+to\s+concurrent\s+access|HTTP\s+409/i.test(err.message));

            if (isUpstreamTokenLock) {
              setSyncNotice({
                kind: "warning",
                title: "Token do MicroWork bloqueado ou expirado (HTTP 409): ",
                message:
                  "O MicroWork recusou o token atual (Token locked due to concurrent access). Acesse Gestor → BOX & Relatório → Acesso, Senha & Credenciais, cole um novo Token Bearer (ou Token API) e evite manter o mesmo usuário logado em outra aba.",
              });
              return;
            }

            if (isLockConflict) {
              if (attempt < MAX_409_RETRIES) {
                const retrySec =
                  err instanceof BoxSyncError && err.retryAfterSeconds && err.retryAfterSeconds > 0
                    ? err.retryAfterSeconds
                    : 5;
                setSyncNotice({
                  kind: "info",
                  title: "Sincronização em andamento...",
                  message: ` Tentando novamente automaticamente em ${retrySec}s (tentativa ${attempt + 1} de ${MAX_409_RETRIES}).`,
                });
                const completedWait = await waitRetrySeconds(retrySec);
                if (!mountedRef.current) return;
                if (!completedWait || targetDate !== selectedDateRef.current) {
                  pendingDateSyncRef.current = selectedDateRef.current;
                  return;
                }
                continue;
              }

              setSyncNotice({
                kind: "warning",
                title: "Sincronização ocupada (HTTP 409): ",
                message:
                  "Uma sincronização já está em andamento no momento. Os dados atuais foram mantidos — tente novamente em alguns instantes.",
              });
              return;
            }

            const isForbidden =
              (err instanceof BoxSyncError && (err.isForbidden || err.status === 403)) ||
              (err instanceof Error && /\b403\b|forbidden|acesso restrito/i.test(err.message));

            const isAuthError =
              (err instanceof BoxSyncError && (err.isAuthError || err.status === 401)) ||
              (err instanceof Error && /\b401\b|expirad|unauthorized/i.test(err.message));

            const isCorsOrNetwork =
              (err instanceof BoxSyncError && err.isCorsOrNetwork) ||
              (err instanceof Error && /cors|bloqueio de origem|failed to fetch/i.test(err.message));

            if (isForbidden || isAuthError || isCorsOrNetwork) {
              const reasonLabel = isForbidden
                ? "Acesso restrito no MicroWork (HTTP 403)."
                : isAuthError
                  ? "Sessão ou token do MicroWork expirado/inválido (HTTP 401)."
                  : "Bloqueio de origem (CORS) ou falha de conexão com o endpoint.";
              setSyncNotice({
                kind: "warning",
                title: `${reasonLabel} `,
                message:
                  "Os dados exibidos na tela foram mantidos. Para renovar a integração, atualize o Token Bearer (ou Token API) e o Cookie em Gestor → BOX & Relatório → Acesso, Senha & Credenciais (ou nas variáveis do servidor).",
              });
            } else {
              const msg =
                err instanceof Error && err.message
                  ? err.message
                  : "Não foi possível sincronizar os dados do BOX no momento.";
              setSyncNotice({
                kind: "error",
                title: "Erro ao sincronizar BOX: ",
                message: `${msg} Os dados exibidos na tela foram mantidos.`,
              });
            }
            return;
          }
        }
      } finally {
        cancelRetrySleep();
        syncInFlightRef.current = false;
        if (mountedRef.current) {
          setIsSyncing(false);
          setCarregandoInicial(false);

          const queuedDate = pendingDateSyncRef.current;
          pendingDateSyncRef.current = null;
          if (queuedDate) {
            void executarSincronizacao("manual", queuedDate);
          } else {
            scheduleNextAutoSync(() => {
              void executarSincronizacao("automatic", selectedDateRef.current);
            });
          }
        }
      }
    },
    [
      cancelRetrySleep,
      clearScheduledAutoSync,
      loadDynamicConsultores,
      scheduleNextAutoSync,
      waitRetrySeconds,
    ]
  );

  useEffect(() => {
    const previousToday = prevTodayIsoRef.current;
    if (previousToday !== todayIso) {
      prevTodayIsoRef.current = todayIso;
      if (dataSourceRef.current === "import") return;
      if (selectedDateRef.current === previousToday) {
        setSelectedDate(todayIso);
        selectedDateRef.current = todayIso;
        setSnapshotDate(formatIsoDateToBR(todayIso));
        if (syncInFlightRef.current) {
          pendingDateSyncRef.current = todayIso;
          cancelRetrySleep();
        } else {
          void executarSincronizacao("automatic", todayIso);
        }
      }
    }
  }, [cancelRetrySleep, executarSincronizacao, todayIso]);

  useEffect(() => {
    mountedRef.current = true;
    document.title = seoConfig?.meta_title?.trim() || "BOX | Rodaleve";
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        "content",
        seoConfig?.meta_description?.trim() || "BOX — Previsão e acompanhamento da oficina Rodaleve."
      );
    }
    const metaRobots = document.querySelector('meta[name="robots"]');
    if (metaRobots) {
      metaRobots.setAttribute("content", seoConfig?.robots_policy || "noindex, nofollow");
    }

    const intervalo = setInterval(() => {
      setRelogio(obterDataHoraFormatada());
    }, 1000);

    // 1. Sincronização da configuração de fonte de dados (Firestore / Cache)
    void loadDataSourcesConfig().then((cfg) => {
      if (!mountedRef.current) return;
      setDataSource(cfg.box);
      dataSourceRef.current = cfg.box;
      if (cfg.box === "api") {
        void executarSincronizacao("automatic");
      }
    });

    const unsubDataSources = subscribeDataSourcesConfig((cfg) => {
      if (!mountedRef.current) return;
      const prev = dataSourceRef.current;
      setDataSource(cfg.box);
      dataSourceRef.current = cfg.box;
      if (cfg.box === "import") {
        clearScheduledAutoSync();
        setSyncNotice(null);
      } else if (prev !== "api") {
        void executarSincronizacao("manual");
      }
    });

    return () => {
      mountedRef.current = false;
      clearInterval(intervalo);
      clearScheduledAutoSync();
      cancelRetrySleep();
      unsubDataSources();
    };
  }, [cancelRetrySleep, clearScheduledAutoSync, executarSincronizacao, seoConfig]);

  // 2. Listener de Firebase Auth (isolado para não reiniciar relógio/API)
  useEffect(() => {
    if (!auth) return;
    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseSignedIn(hasFirebaseStaffSession(fbUser));
    });
    return () => unsubAuth();
  }, []);

  // Mantém aliases do Microwork e fotos internas dos técnicos sincronizados ao vivo
  useEffect(() => {
    if (!firebaseSignedIn) return;
    const unsubTecPhotos = subscribeTecnicoPhotos(() => undefined);
    if (!effectiveAuthUser) {
      return () => unsubTecPhotos();
    }
    const unsubProfiles = subscribeStaffProfiles((profiles) => {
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
    });
    return () => {
      unsubProfiles();
      unsubTecPhotos();
    };
  }, [
    firebaseSignedIn,
    effectiveAuthUser?.email,
    effectiveAuthUser?.username,
    effectiveAuthUser?.unidade,
    effectiveAuthUser?.unidades,
  ]);

  // 3. Migração automática + carregamento inicial + listener em tempo real no Firestore
  const authUserId = effectiveAuthUser ? String(effectiveAuthUser.id) : null;
  const authUserName = effectiveAuthUser?.name;
  const authUserEmail = effectiveAuthUser?.email;
  const authUserRole = effectiveAuthUser?.role;

  const sixMonthWindow = useMemo(() => getRollingSixMonthWindowSaoPaulo(), [todayIso]);

  useEffect(() => {
    if (!firebaseSignedIn) {
      setHistoryRequests([]);
      return;
    }
    return subscribeHistoryAccessRequests({
      tabKey: "box",
      isGestorOrAdmin: canManageImport,
      currentUid: auth.currentUser?.uid || authUserId,
      onUpdate: (list) => {
        if (!mountedRef.current) return;
        setHistoryRequests(list);
      },
    });
  }, [authUserId, canManageImport, firebaseSignedIn]);

  useEffect(() => {
    if (previousBoxUnitRef.current === resolvedUnit) return;
    previousBoxUnitRef.current = resolvedUnit;
    setImportState(createEmptyTabImportState("box"));
    setImportHydrated(false);
    setUltimaAtualizacao("");
    setFiltroConsultores([]);
    setFiltroTecnico("TODOS");
    setFiltroTipo("TODOS");
    setFiltroStatus("TODOS");
  }, [resolvedUnit]);

  useEffect(() => {
    let cancelled = false;
    const targetUnit = resolvedUnit;

    const loadCloudBox = async () => {
      // Migração automática de cache legado roda apenas para Vitória da Conquista
      if (firebaseSignedIn && canManageImport && targetUnit === DEFAULT_UNIT_ID) {
        await migrateLocalImportsToFirestore(
          "box",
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
        const loaded = await loadSharedTabImportState("box", {
          windowMinDate: sixMonthWindow.minDate,
          unit: targetUnit,
        });
        if (cancelled) return;
        setImportState(loaded);
        setImportHydrated(true);
        setSyncNotice(null);
        setCarregandoInicial(false);
        if (loaded.rows.length > 0 && loaded.lastImportedAt) {
          const dt = new Date(loaded.lastImportedAt);
          if (!Number.isNaN(dt.getTime())) {
            setUltimaAtualizacao(
              dt.toLocaleString("pt-BR", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                timeZone: BOX_TIMEZONE,
              })
            );
          }
        }
      } catch {
        if (cancelled) return;
        setImportHydrated(true);
        setCarregandoInicial(false);
      }
    };

    void loadCloudBox();

    const unsubRemoteImport = subscribeSharedTabImport(
      "box",
      (remote) => {
        if (cancelled) return;
        setImportState(remote);
        setImportHydrated(true);
        if (dataSourceRef.current === "import") {
          setSyncNotice(null);
        }
        if (remote.rows.length > 0 && remote.lastImportedAt) {
          const dt = new Date(remote.lastImportedAt);
          if (!Number.isNaN(dt.getTime())) {
            setUltimaAtualizacao(
              dt.toLocaleString("pt-BR", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                timeZone: BOX_TIMEZONE,
              })
            );
          }
        }
      },
      { windowMinDate: sixMonthWindow.minDate, unit: targetUnit }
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
    firebaseSignedIn,
    resolvedUnit,
    sixMonthWindow.minDate,
  ]);

  const handleImportStateChange = useCallback(
    (next: TabImportState, meta: { action: "import" | "clear" }) => {
      clearScheduledAutoSync();
      cancelRetrySleep();
      setDataSource("import");
      dataSourceRef.current = "import";
      setImportState(next);
      setImportHydrated(true);
      setSyncNotice(null);
      setSelectedOrderId(null);
      setFiltroStatus("TODOS");
      setFiltroTipo("TODOS");
      setFiltroConsultores([]);
      setConsultorMenuOpen(false);
      setConsultorMenuBusca("");
      setFiltroTecnico("TODOS");
      setColumnFilters({});
      setFilterPopover(null);
      setDateFilterMode("single");

      if (meta.action === "clear" || next.rows.length === 0) {
        setUltimaAtualizacao("—");
        setSnapshotDate(null);
      } else if (next.lastImportedAt) {
        const dt = new Date(next.lastImportedAt);
        setUltimaAtualizacao(
          Number.isNaN(dt.getTime())
            ? "—"
            : dt.toLocaleString("pt-BR", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                timeZone: BOX_TIMEZONE,
              })
        );
      }
    },
    [cancelRetrySleep, clearScheduledAutoSync]
  );

  const isBlockedOlderDate =
    dataSource === "import" &&
    dateFilterMode === "single" &&
    isDateBeforeHistoryWindow(selectedDate, sixMonthWindow.minDate);

  const coveringApprovedBox = useMemo(
    () =>
      isBlockedOlderDate
        ? findCoveringApprovedHistoryRequest(
            historyRequests,
            "box",
            selectedDate,
            selectedDate,
            auth.currentUser?.uid || authUserId,
            canManageImport
          )
        : null,
    [authUserId, canManageImport, historyRequests, isBlockedOlderDate, selectedDate]
  );

  // Quando uma solicitação for aprovada, busca sob demanda o trecho liberado no Firestore
  useEffect(() => {
    if (!coveringApprovedBox || !firebaseSignedIn) return;
    let cancelled = false;
    void loadSharedTabImportState("box", {
      windowMinDate: coveringApprovedBox.periodStart,
      windowMaxDate: coveringApprovedBox.periodEnd,
      unit: resolvedUnit,
    }).then((loaded) => {
      if (cancelled || loaded.rows.length === 0) return;
      setImportState(loaded);
      setImportHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [coveringApprovedBox, firebaseSignedIn, resolvedUnit]);

  const ordensComStatusDinamico = useMemo(() => {
    const refNowMs = dynamicClockBucket * 30_000 + 15_000;
    if (consultantScope.isRestricted && !consultantScope.hasLink) {
      return [];
    }
    if (dataSource === "import") {
      if (isBlockedOlderDate && !coveringApprovedBox) {
        return [];
      }
      const { visibleRows } = filterRowsByHistoryWindow(importState.rows, "box", {
        minDate: sixMonthWindow.minDate,
        approvedStart: coveringApprovedBox?.periodStart,
        approvedEnd: coveringApprovedBox?.periodEnd,
      });
      const scopedRows = consultantScope.isRestricted
        ? filterRowsByConsultantScope(visibleRows, consultantScope)
        : visibleRows;
      return adaptImportedRowsToBoxOrders(scopedRows, {
        todayIso,
        nowMs: refNowMs,
      });
    }
    const baseList = ordens.map((item) =>
      computeDynamicBoxStatus(item, todayIso, selectedDate, refNowMs)
    );
    if (!consultantScope.isRestricted) return baseList;
    return baseList.filter((item) =>
      doesValueMatchConsultantAliases(item.consultor, consultantScope.normalizedAliases)
    );
  }, [
    consultantScope,
    coveringApprovedBox,
    dataSource,
    dynamicClockBucket,
    importState.rows,
    isBlockedOlderDate,
    ordens,
    selectedDate,
    sixMonthWindow.minDate,
    todayIso,
  ]);

  const ordensBaseVisiveis = useMemo(() => {
    if (showSpecialOrderTypes) return ordensComStatusDinamico;
    return ordensComStatusDinamico.filter((item) => !isHiddenBoxSpecialOrder(item));
  }, [ordensComStatusDinamico, showSpecialOrderTypes]);

  const hiddenSpecialInPeriodCount = useMemo(() => {
    if (showSpecialOrderTypes) return 0;
    let count = 0;
    for (const item of ordensComStatusDinamico) {
      if (!isHiddenBoxSpecialOrder(item)) continue;
      if (
        dataSource === "import" ||
        dateFilterMode === "week" ||
        dateFilterMode === "month"
      ) {
        if (!isOrderInBoxPeriod(item.dataReferencia, dateFilterMode, selectedDate, todayIso)) {
          continue;
        }
      }
      count += 1;
    }
    return count;
  }, [
    dataSource,
    dateFilterMode,
    ordensComStatusDinamico,
    selectedDate,
    showSpecialOrderTypes,
    todayIso,
  ]);

  const consultoresComContagem = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of ordensBaseVisiveis) {
      const nome = (o.consultor || "").trim();
      if (!nome || nome === "—") continue;
      counts.set(nome, (counts.get(nome) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([nome, count]) => ({ nome, count }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [ordensBaseVisiveis]);

  const tecnicosComContagem = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of ordensBaseVisiveis) {
      const nomes = splitUniqueTecnicoNames(o.tecnico);
      for (const nome of nomes) {
        counts.set(nome, (counts.get(nome) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([nome, count]) => ({ nome, count }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [ordensBaseVisiveis]);

  const distinctValuesByColumn = useMemo(() => {
    const map: Record<TableColumnKey, Array<{ value: string; count: number }>> = {
      status: [],
      previsao: [],
      os: [],
      tipo: [],
      cliente: [],
      veiculo: [],
      placa: [],
      consultor: [],
      solicitacao: [],
      tecnico: [],
      tmo: [],
    };
    for (const col of TABLE_COLUMNS) {
      const counts = new Map<string, number>();
      for (const item of ordensBaseVisiveis) {
        const val = getColumnDisplayValue(item, col.key);
        counts.set(val, (counts.get(val) || 0) + 1);
      }
      map[col.key] = Array.from(counts.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value, "pt-BR", { numeric: true }));
    }
    return map;
  }, [ordensBaseVisiveis]);

  const consultorOptionsFiltered = useMemo(() => {
    const q = normalizeForSearch(consultorMenuBusca);
    if (!q) return consultoresComContagem;
    return consultoresComContagem.filter((c) => normalizeForSearch(c.nome).includes(q));
  }, [consultoresComContagem, consultorMenuBusca]);

  const tipoOptions = useMemo(
    () =>
      getBoxTipoFilterOptions(ordensBaseVisiveis, {
        includeZeroGarantia: showSpecialOrderTypes,
      }),
    [ordensBaseVisiveis, showSpecialOrderTypes]
  );

  useEffect(() => {
    if (showSpecialOrderTypes || filtroTipo === "TODOS") return;
    if (filtroTipo === "GARANTIA") {
      setFiltroTipo("TODOS");
      return;
    }
    if (filtroTipo.startsWith("TIPO:")) {
      const tipoNorm = filtroTipo.slice(5);
      if (isHiddenBoxSpecialOrder({ tipo: tipoNorm })) {
        setFiltroTipo("TODOS");
      }
    }
  }, [filtroTipo, showSpecialOrderTypes]);

  const ordensFiltradas = useMemo(() => {
    const termoNormalizado = normalizeForSearch(busca);
    const hasConsultorSelectFilter = filtroConsultores.length > 0;
    const hasTecnicoSelectFilter = filtroTecnico !== "TODOS";
    const activeColumnEntries = (
      Object.entries(columnFilters) as Array<[TableColumnKey, ColumnFilterState | undefined]>
    ).filter(
      ([, state]) => Boolean(state && (state.text.trim().length > 0 || state.selected.length > 0))
    );

    const filtered = ordensBaseVisiveis.filter((item) => {
      if (
        dataSource === "import" ||
        dateFilterMode === "week" ||
        dateFilterMode === "month"
      ) {
        if (!isOrderInBoxPeriod(item.dataReferencia, dateFilterMode, selectedDate, todayIso)) {
          return false;
        }
      }
      if (filtroStatus !== "TODOS" && item.status !== filtroStatus) return false;
      if (filtroTipo !== "TODOS" && !matchesTipoFilter(item, filtroTipo)) return false;
      if (
        hasConsultorSelectFilter &&
        !filtroConsultores.some((selectedConsultor) =>
          matchesConsultorFilter(
            item.consultor || "—",
            selectedConsultor,
            item.consultorId,
            item.consultorCpf,
            extraPeopleMap
          )
        )
      ) {
        return false;
      }
      if (
        hasTecnicoSelectFilter &&
        !matchesTecnicoFilter(item.tecnico, filtroTecnico, item.tecnicoId)
      ) {
        return false;
      }

      if (termoNormalizado) {
        const textoAlvo = normalizeForSearch(
          getColumnSearchText(item, filtroColuna, extraPeopleMap)
        );
        if (!textoAlvo.includes(termoNormalizado)) return false;
      }

      for (const [colKey, state] of activeColumnEntries) {
        if (!state) continue;
        if (state.selected.length > 0) {
          const displayVal = getColumnDisplayValue(item, colKey);
          if (!state.selected.includes(displayVal)) return false;
        }
        const colText = normalizeForSearch(state.text);
        if (colText) {
          const alvoCol = normalizeForSearch(getColumnSearchText(item, colKey, extraPeopleMap));
          if (!alvoCol.includes(colText)) return false;
        }
      }

      return true;
    });

    return [...filtered].sort((a, b) => compareOrdersByColumn(a, b, sortConfig));
  }, [
    ordensBaseVisiveis,
    dataSource,
    dateFilterMode,
    selectedDate,
    todayIso,
    busca,
    filtroColuna,
    filtroStatus,
    filtroTipo,
    filtroConsultores,
    filtroTecnico,
    columnFilters,
    extraPeopleMap,
    sortConfig,
  ]);

  const kpis = useMemo(() => {
    return {
      total: ordensFiltradas.length,
      atrasadas: ordensFiltradas.filter((o) => o.status === "ATRASADA").length,
      entregaProxima: ordensFiltradas.filter((o) => o.status === "ENTREGA PRÓXIMA").length,
      emAndamento: ordensFiltradas.filter((o) => o.status === "EM ANDAMENTO").length,
      prontas: ordensFiltradas.filter((o) => o.status === "PRONTA").length,
      semTecnico: ordensFiltradas.filter(
        (o) => !o.tecnico || o.tecnico === "—" || o.tecnico === "SEM TÉCNICO"
      ).length,
      semPrevisao: ordensFiltradas.filter((o) => {
        const hora = String(o.previsao || "").trim();
        const entrega = String(o.previsaoEntrega || "").trim();
        return (!hora || hora === "—" || hora === "--:--") && !entrega;
      }).length,
    };
  }, [ordensFiltradas]);

  const tableFinancialTotals = useMemo(
    () => sumFinancialTotals(ordensFiltradas),
    [ordensFiltradas]
  );

  const selectedOrder = useMemo(
    () => ordensComStatusDinamico.find((o) => o.id === selectedOrderId) || null,
    [ordensComStatusDinamico, selectedOrderId]
  );

  // Hidratação sob demanda dos detalhes da O.S. somente quando a fonte ativa for a API
  useEffect(() => {
    if (!selectedOrder || dataSource === "import" || selectedOrder.dataSource === "import") return;
    const needsApontamento =
      !selectedOrder.situacaoApontamento || selectedOrder.situacaoApontamento === "Não informada";
    const needsTecnico =
      !selectedOrder.tecnico ||
      selectedOrder.tecnico === "—" ||
      selectedOrder.tecnico === "SEM TÉCNICO";
    const needsSolicitacao = !selectedOrder.solicitacao || selectedOrder.solicitacao === "—";
    const needsTmo = !selectedOrder.tmo || selectedOrder.tmo === "—";
    const needsApontamentosDetalhes =
      !selectedOrder.apontamentosDetalhes || selectedOrder.apontamentosDetalhes.length === 0;

    if (
      !needsApontamento &&
      !needsTecnico &&
      !needsSolicitacao &&
      !needsTmo &&
      !needsApontamentosDetalhes
    ) {
      return;
    }

    const detailKey = (selectedOrder.rawId || selectedOrder.os || selectedOrder.id || "").trim();
    if (!detailKey || fetchedDetailKeysRef.current.has(detailKey)) {
      return;
    }
    fetchedDetailKeysRef.current.add(detailKey);

    let cancelled = false;
    void fetchBoxOrderDetail(detailKey, selectedOrder.os)
      .then((detailedOrder) => {
        if (cancelled || !mountedRef.current || !detailedOrder) return;
        setOrdens((prev) =>
          prev.map((item) =>
            item.id === selectedOrder.id ? mergeEnrichedOrder(item, detailedOrder) : item
          )
        );
      })
      .catch(() => {
        // Ignora erro na hidratação sob demanda sem afetar a sessão atual
      });

    return () => {
      cancelled = true;
    };
  }, [selectedOrder]);

  const hasActiveColumnFilters = useMemo(
    () =>
      Object.values(columnFilters).some(
        (cf) => Boolean(cf && (cf.text.trim().length > 0 || cf.selected.length > 0))
      ),
    [columnFilters]
  );

  const hasActiveTextOrSelectFilters =
    busca.trim().length > 0 ||
    filtroColuna !== "ALL" ||
    filtroStatus !== "TODOS" ||
    filtroTipo !== "TODOS" ||
    filtroConsultores.length > 0 ||
    filtroTecnico !== "TODOS" ||
    hasActiveColumnFilters;

  const selectedColumnLabel = useMemo(() => {
    return (
      FILTER_COLUMN_OPTIONS.find((opt) => opt.value === filtroColuna)?.label || "Todas as colunas"
    );
  }, [filtroColuna]);

  const toggleConsultorSelection = (nome: string) => {
    setFiltroConsultores((prev) =>
      prev.includes(nome) ? prev.filter((item) => item !== nome) : [...prev, nome]
    );
  };

  const consultorFilterButtonLabel = useMemo(() => {
    if (filtroConsultores.length === 0) return "Consultor: Todos";
    if (filtroConsultores.length === 1) return filtroConsultores[0];
    return `Consultores (${filtroConsultores.length})`;
  }, [filtroConsultores]);

  const handleDateChange = (nextDate: string) => {
    if (!isValidIsoDateString(nextDate)) return;
    setSelectedDate(nextDate);
    selectedDateRef.current = nextDate;
    setDateFilterMode("single");
    setSnapshotDate(formatIsoDateToBR(nextDate));
    setFiltroConsultores([]);
    setConsultorMenuOpen(false);
    setConsultorMenuBusca("");
    setFiltroTecnico("TODOS");
    setSelectedOrderId(null);
    if (dataSourceRef.current === "import") {
      return;
    }
    if (syncInFlightRef.current) {
      pendingDateSyncRef.current = nextDate;
      cancelRetrySleep();
      return;
    }
    void executarSincronizacao("manual", nextDate);
  };

  const handleShowAllDates = () => {
    setDateFilterMode("all");
    setSelectedOrderId(null);
  };

  const handleSelectYesterday = () => { const d = new Date(`${getTodayBahiaIsoDate()}T12:00:00`); d.setDate(d.getDate() - 1); const ontem = d.toISOString().slice(0, 10); setSelectedDate(ontem); selectedDateRef.current = ontem; setDateFilterMode("single"); setSnapshotDate(formatIsoDateToBR(ontem)); setSelectedOrderId(null); }; const handleSelectCurrentWeek = () => {
    setDateFilterMode("week");
    setSelectedOrderId(null);
  };

  const handleSelectCurrentMonth = () => {
    setDateFilterMode("month");
    setSelectedOrderId(null);
  };

  const handleResetToToday = () => {
    const hoje = getTodayBahiaIsoDate();
    setSelectedDate(hoje);
    selectedDateRef.current = hoje;
    setDateFilterMode("single");
    setSnapshotDate(formatIsoDateToBR(hoje));
    setFiltroConsultores([]);
    setConsultorMenuOpen(false);
    setConsultorMenuBusca("");
    setFiltroTecnico("TODOS");
    setSelectedOrderId(null);
    if (dataSourceRef.current === "import") {
      return;
    }
    if (syncInFlightRef.current) {
      pendingDateSyncRef.current = hoje;
      cancelRetrySleep();
      return;
    }
    void executarSincronizacao("manual", hoje);
  };

  const handleClearFilters = () => {
    setBusca("");
    setFiltroColuna("ALL");
    setFiltroStatus("TODOS");
    setFiltroTipo("TODOS");
    setFiltroConsultores([]);
    setConsultorMenuOpen(false);
    setConsultorMenuBusca("");
    setFiltroTecnico("TODOS");
    setColumnFilters({});
    setFilterPopover(null);
  };

  const handleToggleSort = (colKey: TableColumnKey) => {
    setSortConfig((prev) =>
      prev.key === colKey
        ? { key: colKey, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { key: colKey, direction: "asc" }
    );
  };

  const handleOpenColumnFilterPopover = (
    e: React.MouseEvent<HTMLButtonElement>,
    colKey: TableColumnKey
  ) => {
    e.stopPropagation();
    if (filterPopover?.column === colKey) {
      setFilterPopover(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const POPOVER_WIDTH = 264;
    const rawLeft = colKey === "tmo" ? rect.right - POPOVER_WIDTH : rect.left;
    const clampedLeft = Math.max(
      12,
      Math.min(rawLeft, (typeof window !== "undefined" ? window.innerWidth : 1200) - POPOVER_WIDTH - 12)
    );
    const rawTop = rect.bottom + 6;
    const maxTop = (typeof window !== "undefined" ? window.innerHeight : 800) - 320;
    const clampedTop = Math.max(12, Math.min(rawTop, maxTop));
    setFilterPopover({ column: colKey, top: clampedTop, left: clampedLeft });
  };

  const updateColumnFilter = (
    colKey: TableColumnKey,
    updater: (prev: ColumnFilterState) => ColumnFilterState
  ) => {
    setColumnFilters((prev) => {
      const current = prev[colKey] || { text: "", selected: [] };
      const next = updater(current);
      if (!next.text.trim() && next.selected.length === 0) {
        const copy = { ...prev };
        delete copy[colKey];
        return copy;
      }
      return { ...prev, [colKey]: next };
    });
  };

  const clearSingleColumnFilter = (colKey: TableColumnKey) => {
    setColumnFilters((prev) => {
      const copy = { ...prev };
      delete copy[colKey];
      return copy;
    });
  };

  const handleAtualizarAgora = () => {
    if (syncInFlightRef.current || isSyncing) return;
    // Busca via API somente por ação manual explícita do usuário
    setDataSource("api");
    dataSourceRef.current = "api";
    void executarSincronizacao("manual", selectedDateRef.current);
  };

  const handleUseImportSource = () => {
    clearScheduledAutoSync();
    cancelRetrySleep();
    setDataSource("import");
    dataSourceRef.current = "import";
    setSyncNotice(null);
    setDateFilterMode("single");
  };

  const handleTelaCheia = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const renderStatus = (item: OrdemServico) => {
    const showApontamentoSub =
      Boolean(item.situacaoApontamento) &&
      item.situacaoApontamento !== "Não informada" &&
      normalizeForSearch(item.situacaoApontamento!) !== normalizeForSearch(item.status);

    const apontamentoSubEl = showApontamentoSub ? (
      <div className="text-[10px] font-medium text-slate-500 mt-0.5">
        {item.situacaoApontamento}
      </div>
    ) : null;

    switch (item.status) {
      case "ATRASADA":
        return (
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-red-600">
              <span className="h-1.5 w-1.5 rounded-full bg-red-600 inline-block shrink-0" />
              ATRASADA
            </div>
            {item.statusDetalhe && (
              <div className="text-[11px] font-medium text-red-500 mt-0.5">
                {item.statusDetalhe}
              </div>
            )}
            {apontamentoSubEl}
          </div>
        );
      case "ENTREGA PRÓXIMA":
        return (
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-600">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 inline-block shrink-0" />
              ENTREGA PRÓXIMA
            </div>
            {item.statusDetalhe && (
              <div className="text-[11px] font-medium text-amber-600 mt-0.5">
                {item.statusDetalhe}
              </div>
            )}
            {apontamentoSubEl}
          </div>
        );
      case "EM ANDAMENTO":
        return (
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-600">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600 inline-block shrink-0" />
              EM ANDAMENTO
            </div>
            {apontamentoSubEl}
          </div>
        );
      case "PRONTA":
        return (
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-600">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 inline-block shrink-0" />
              PRONTA
            </div>
            {apontamentoSubEl}
          </div>
        );
      default:
        return (
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-400 inline-block shrink-0" />
              PROGRAMADO
            </div>
            {apontamentoSubEl}
          </div>
        );
    }
  };

  const activePopoverColDef = filterPopover
    ? TABLE_COLUMNS.find((c) => c.key === filterPopover.column)
    : null;
  const activePopoverState = filterPopover
    ? columnFilters[filterPopover.column] || { text: "", selected: [] }
    : null;
  const activePopoverOptions = filterPopover
    ? distinctValuesByColumn[filterPopover.column] || []
    : [];
  const filteredPopoverOptions =
    filterPopover && activePopoverState
      ? activePopoverOptions.filter((opt) =>
          !activePopoverState.text.trim()
            ? true
            : normalizeForSearch(opt.value).includes(normalizeForSearch(activePopoverState.text))
        )
      : [];

  return (
    <div className="box-shell min-h-screen w-full max-w-full overflow-x-clip bg-[#f4f5f7] text-zinc-900 dark:bg-zinc-950 dark:text-white flex flex-col font-sans antialiased">
      {/* Cabeçalho Superior */}
      <header className="bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-white/10 w-full px-2.5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 min-w-0">
          <a
            href="https://oficina.rodaleve.com.br/"
            onClick={(e) => {
              if (!onNavigate) return;
              e.preventDefault();
              window.location.assign('https://oficina.rodaleve.com.br/');
            }}
            className="flex items-center shrink-0"
          >
            {resolvedLogoSrc && !logoImgFailed ? (
              <img
                src={resolvedLogoSrc}
                alt="Rodaleve"
                onError={() => setLogoImgFailed(true)}
                className="h-10 w-auto max-w-[190px] object-contain select-none"
              />
            ) : (
              <RodaleveLogoFallback />
            )}
          </a>
          <div className="h-8 w-px bg-zinc-200 dark:bg-white/15 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white leading-tight">BOX</h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Previsão e acompanhamento da oficina</p>
          </div>
        </div>

        <nav className="flex w-full sm:w-auto items-center gap-4 sm:gap-5 text-sm font-medium text-slate-600 overflow-x-auto no-scrollbar">
          <a
            href="https://oficina.rodaleve.com.br/"
            onClick={(e) => {
              if (!onNavigate) return;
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
              if (!onNavigate) return;
              e.preventDefault();
              onNavigate("/relatorio");
            }}
            className="hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent"
          >
            Relatório
          </a>
          {!hideGestorNav && (
            <a
              href="/gestor"
              onClick={(e) => {
                if (!onNavigate) return;
                e.preventDefault();
                onNavigate("/gestor");
              }}
              className="hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent"
            >
              Ir para o Gestor
            </a>
          )}
        </nav>

        <div className="flex flex-wrap items-center gap-2 sm:gap-4 w-full sm:w-auto justify-between sm:justify-end min-w-0">
          <div className="text-right leading-tight">
            <div className="text-[11px] text-slate-400">
              {dataSource === "import" ? "Última atualização na nuvem" : "Última atualização"}
            </div>
            <div className="text-xs font-bold text-zinc-700 dark:text-zinc-200 tabular-nums">
              {ultimaAtualizacao}
              {dataSource === "import" && importState.importedByName && importState.lastImportedAt
                ? ` · ${importState.importedByName}`
                : ""}
            </div>
          </div>
          <div className="text-right leading-tight">
            <div className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white tabular-nums">
              {relogio.hora}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">{relogio.data}</div>
          </div>
          <InternalThemeToggle />
          <button
            type="button"
            onClick={handleTelaCheia}
            title="Alternar tela cheia"
            className="h-9 w-9 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 flex items-center justify-center text-zinc-600 text-xs cursor-pointer transition dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            ⤢
          </button>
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
              title="Encerrar sessão do painel BOX"
              className="h-9 px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 hover:text-zinc-900 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white text-xs font-semibold cursor-pointer transition"
            >
              Sair
            </button>
          )}
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="flex-1 w-full max-w-none px-2 sm:px-6 py-3 sm:py-5 space-y-4 sm:space-y-5 min-w-0">
        <StaffFirebaseAuthCard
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

        <LocalExcelImportSection
          tabKey="box"
          unit={resolvedUnit}
          variant="slate"
          externalState={importState}
          externalHydrated={importHydrated}
          defaultExpanded={false}
          defaultTableExpanded={false}
          canImport={true}
          canManageImport={canManageImport}
          canClearBase={canManageImport}
          firebaseAuthenticated={firebaseSignedIn}
          onGoogleLoginSuccess={() => {
            void loadSharedTabImportState("box", {
              windowMinDate: sixMonthWindow.minDate,
              unit: resolvedUnit,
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
        />

        {dataSource === "import" && (
          <HistoryWindowBanner
            tabKey="box"
            tabLabel="Box"
            dateBasisLabel="Emissão"
            windowMinDate={sixMonthWindow.minDate}
            windowMaxDate={sixMonthWindow.maxDate}
            requestedStart={isBlockedOlderDate ? selectedDate : null}
            requestedEnd={isBlockedOlderDate ? selectedDate : null}
            isBlockedOlderRequest={isBlockedOlderDate}
            isGestorOrAdmin={canManageImport}
            currentUser={
              effectiveAuthUser
                ? {
                    uid: auth.currentUser?.uid || String(effectiveAuthUser.id),
                    name: effectiveAuthUser.name,
                    email: effectiveAuthUser.email,
                    role: effectiveAuthUser.role,
                  }
                : undefined
            }
            requests={historyRequests}
            variant="slate"
            onResetToSixMonths={handleResetToToday}
            onApprovedRangeSelected={(start, end) => {
              void loadSharedTabImportState("box", {
                windowMinDate: start,
                windowMaxDate: end,
                unit: resolvedUnit,
              }).then((loaded) => {
                if (!mountedRef.current) return;
                setImportState(loaded);
                setImportHydrated(true);
              });
            }}
          />
        )}

        <PremiumDashboardSummary
          eyebrow={`Box · Oficina · ${activeUnitLabel}`}
          title={`Resumo do Box — ${activeUnitLabel}`}
          subtitle={`O.S. em acompanhamento, pendências e valor aberto em ${activeUnitLabel} no período selecionado.`}
          periodLabel={activePeriodLabel}
          cards={[
            { label: "O.S. em acompanhamento", value: kpis.total, detail: "ordens no período", tone: "sky" },
            { label: "Atrasadas", value: kpis.atrasadas, detail: "precisam de atenção", tone: "red" },
            { label: "Prontas", value: kpis.prontas, detail: "liberadas para entrega", tone: "emerald" },
            { label: "Sem previsão de entrega", value: kpis.semPrevisao, detail: "aguardando definição", tone: "violet" },
            { label: "Valor total aberto", value: formatMoneyBRL(tableFinancialTotals.valorTotal), detail: "total exibido na tabela", tone: "amber" },
          ]}
          chartTitle="O.S. por situação"
          bars={[
            { label: "Em andamento", value: kpis.emAndamento, tone: "sky" },
            { label: "Entrega próxima", value: kpis.entregaProxima, tone: "amber" },
            { label: "Sem técnico", value: kpis.semTecnico, tone: "violet" },
          ]}
          emptyText="Nenhuma O.S. neste período. Ajuste o período ou os filtros para ver os dados."
        />

        {/* Barra de Filtros, Seletor de Coluna e Data */}
        <section className="flex flex-wrap items-center gap-2.5">
          {/* Seletor de coluna + Busca textual */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-[280px]">
            <div className="flex items-center gap-1.5 shrink-0">
              <label
                htmlFor="box-filter-column"
                className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap"
              >
                Filtrar em
              </label>
              <select
                id="box-filter-column"
                aria-label="Filtrar em"
                value={filtroColuna}
                onChange={(e) => setFiltroColuna(e.target.value as FilterColumnKey)}
                className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
              >
                {FILTER_COLUMN_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative flex-1 min-w-[210px] max-w-sm">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none">
                🔍
              </span>
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={
                  filtroColuna === "ALL"
                    ? "Buscar em todas as colunas..."
                    : `Buscar em ${selectedColumnLabel}...`
                }
                className="w-full h-9 rounded-md border border-slate-200 bg-white pl-8 pr-8 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca("")}
                  title="Limpar texto da busca"
                  aria-label="Limpar texto da busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Filtros rápidos de Status, Tipo, Consultor e Técnico */}
          <select
            aria-label="Filtrar por status"
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
            className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30"
          >
            <option value="TODOS">Status: Todos</option>
            <option value="ATRASADA">Atrasada</option>
            <option value="ENTREGA PRÓXIMA">Entrega próxima</option>
            <option value="EM ANDAMENTO">Em andamento</option>
            <option value="PROGRAMADO">Programado</option>
            <option value="PRONTA">Pronta</option>
          </select>

          <select
            aria-label="Filtrar por tipo de O.S."
            title="Filtrar por Tipo de O.S."
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value)}
            className={`h-9 rounded-md border px-3 text-xs font-medium focus:outline-none max-w-[230px] ${
              filtroTipo === "GARANTIA"
                ? "border-violet-300 dark:border-violet-500/40 bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-200"
                : filtroTipo !== "TODOS"
                  ? "border-zinc-400 dark:border-white/30 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-white"
                  : "border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-100 focus:border-zinc-400 dark:focus:border-white/30"
            }`}
          >
            <option value="TODOS">Tipo de O.S.: Todos</option>
            {tipoOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({opt.count})
              </option>
            ))}
          </select>

          <label
            htmlFor="box-show-special-types"
            className={`inline-flex items-center gap-2 h-9 px-3 rounded-md border text-xs font-medium cursor-pointer select-none transition-colors ${
              showSpecialOrderTypes
                ? "border-zinc-400 dark:border-white/30 bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white"
                : "border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            }`}
          >
            <input
              id="box-show-special-types"
              type="checkbox"
              checked={showSpecialOrderTypes}
              onChange={(e) => {
                const checked = e.target.checked;
                setShowSpecialOrderTypes(checked);
                if (!checked) {
                  setSelectedOrderId(null);
                }
              }}
              className="h-3.5 w-3.5 rounded border-zinc-300 dark:border-white/20 accent-[#C8102E] cursor-pointer"
            />
            <span className="leading-tight">
              Mostrar revisões de garantia, internas e manutenção de seminovos
            </span>
            {!showSpecialOrderTypes && hiddenSpecialInPeriodCount > 0 && (
              <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                ({hiddenSpecialInPeriodCount} oculta{hiddenSpecialInPeriodCount === 1 ? "" : "s"})
              </span>
            )}
          </label>

          {consultantScope.isRestricted ? (
            <button
              type="button"
              disabled
              aria-label="Consultor vinculado"
              title="Exibindo somente as O.S. do seu próprio usuário"
              className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-zinc-100 dark:bg-zinc-800/60 px-3 text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-2 max-w-[240px] cursor-not-allowed opacity-90"
            >
              <span className="truncate">
                {resolveLockedConsultantLabel(
                  consultantScope,
                  consultoresComContagem.map((c) => c.nome),
                  effectiveAuthUser?.name
                )}
              </span>
            </button>
          ) : (
            <div ref={consultorDropdownRef} className="relative">
              <button
                type="button"
                aria-label="Filtrar por consultor"
                aria-expanded={consultorMenuOpen}
                aria-haspopup="listbox"
                onClick={() => setConsultorMenuOpen((prev) => !prev)}
                className={`h-9 rounded-md border px-3 text-xs font-medium flex items-center justify-between gap-2 max-w-[240px] cursor-pointer transition focus:outline-none ${
                  filtroConsultores.length > 0
                    ? "border-zinc-400 dark:border-white/30 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-white"
                    : "border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-100 hover:border-zinc-300 dark:hover:border-white/25"
                }`}
              >
                <span className="truncate">{consultorFilterButtonLabel}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform ${
                    consultorMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {consultorMenuOpen && (
              <div
                role="listbox"
                aria-multiselectable="true"
                aria-label="Selecionar um ou mais consultores"
                className="absolute left-0 top-full mt-1.5 z-40 w-72 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 shadow-xl p-2 space-y-2"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Consultores ({consultoresComContagem.length})
                  </span>
                  {filtroConsultores.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setFiltroConsultores([])}
                      className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:text-red-700 cursor-pointer"
                    >
                      Todos ({filtroConsultores.length})
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={consultorMenuBusca}
                  onChange={(e) => setConsultorMenuBusca(e.target.value)}
                  placeholder="Buscar consultor..."
                  className="w-full h-8 rounded border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-800 px-2.5 text-xs text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-400"
                />

                <div className="max-h-56 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/5">
                  <button
                    type="button"
                    onClick={() => setFiltroConsultores([])}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2 font-medium text-zinc-700 dark:text-zinc-200">
                      <span
                        className={`h-3.5 w-3.5 rounded border flex items-center justify-center ${
                          filtroConsultores.length === 0
                            ? "border-zinc-800 dark:border-white bg-zinc-800 dark:bg-white text-white dark:text-zinc-900"
                            : "border-zinc-300 dark:border-white/25 bg-white dark:bg-zinc-800"
                        }`}
                      >
                        {filtroConsultores.length === 0 && <Check className="h-2.5 w-2.5" />}
                      </span>
                      Todos os consultores
                    </span>
                  </button>

                  {consultorOptionsFiltered.length === 0 ? (
                    <div className="px-2 py-3 text-[11px] text-zinc-400 text-center">
                      Nenhum consultor encontrado.
                    </div>
                  ) : (
                    consultorOptionsFiltered.map((c) => {
                      const isChecked = filtroConsultores.includes(c.nome);
                      return (
                        <button
                          key={c.nome}
                          type="button"
                          role="option"
                          aria-selected={isChecked}
                          onClick={() => toggleConsultorSelection(c.nome)}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded cursor-pointer text-left"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={`h-3.5 w-3.5 rounded border shrink-0 flex items-center justify-center ${
                                isChecked
                                  ? "border-red-600 bg-red-600 text-white"
                                  : "border-zinc-300 dark:border-white/25 bg-white dark:bg-zinc-800"
                              }`}
                            >
                              {isChecked && <Check className="h-2.5 w-2.5" />}
                            </span>
                            <span
                              className={`truncate ${
                                isChecked ? "font-semibold text-zinc-900 dark:text-white" : "text-zinc-700 dark:text-zinc-200"
                              }`}
                            >
                              {c.nome}
                            </span>
                          </span>
                          <span className="text-[11px] text-zinc-400 tabular-nums shrink-0">
                            ({c.count})
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
              )}
            </div>
          )}

          <select
            aria-label="Filtrar por técnico"
            value={filtroTecnico}
            onChange={(e) => setFiltroTecnico(e.target.value)}
            className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30 max-w-[230px]"
          >
            <option value="TODOS">Técnico: Todos</option>
            {tecnicosComContagem.map((t) => (
              <option key={t.nome} value={t.nome}>
                {t.nome} ({t.count})
              </option>
            ))}
          </select>

          {/* Filtro por Data / Período: Hoje (padrão), Semana, Mês e Últimos 6 meses */}
          <div className="flex flex-wrap items-center gap-1.5">
            <label
              htmlFor="box-date-filter"
              className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 whitespace-nowrap"
            >
              Data
            </label>
            <input
              id="box-date-filter"
              type="date"
              aria-label="Data das O.S."
              value={dateFilterMode === "single" ? selectedDate : ""}
              onChange={(e) => {
                if (!e.target.value) {
                  if (dataSource === "import") {
                    handleShowAllDates();
                  } else {
                    handleResetToToday();
                  }
                  return;
                }
                handleDateChange(e.target.value);
              }}
              className="h-9 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-400 dark:focus:border-white/30"
            />
            <div
              className="inline-flex items-center gap-1"
              role="group"
              aria-label="Atalhos de período do Box"
            >
              <button
                type="button"
                aria-pressed={isTodaySelected}
                onClick={handleResetToToday}
                className={`h-9 px-3 rounded-md border text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  isTodaySelected
                    ? "border-[#C8102E] bg-[#C8102E] text-white"
                    : "border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
                }`}
              >
                Hoje
              </button>
              <button
                type="button"
                aria-pressed={dateFilterMode === "single" && selectedDate !== getTodayBahiaIsoDate()}
                onClick={handleSelectYesterday} title="Ontem" className="h-9 px-3 rounded-md border text-xs font-semibold transition cursor-pointer whitespace-nowrap border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200">Ontem</button><button type="button" aria-pressed={dateFilterMode === "week"} onClick={handleSelectCurrentWeek}
                title={`Semana corrente: ${formatIsoDateToBR(
                  currentWeekRange.start
                )} a ${formatIsoDateToBR(currentWeekRange.end)}`}
                className={`h-9 px-3 rounded-md border text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  dateFilterMode === "week"
                    ? "border-[#C8102E] bg-[#C8102E] text-white"
                    : "border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
                }`}
              >
                Semana
              </button>
              <button
                type="button"
                aria-pressed={dateFilterMode === "month"}
                onClick={handleSelectCurrentMonth}
                title={`Mês corrente: ${formatIsoDateToBR(
                  currentMonthRange.start
                )} a ${formatIsoDateToBR(currentMonthRange.end)}`}
                className={`h-9 px-3 rounded-md border text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  dateFilterMode === "month"
                    ? "border-[#C8102E] bg-[#C8102E] text-white"
                    : "border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
                }`}
              >
                Mês
              </button>
            </div>
            {dataSource === "import" && (
              <button
                type="button"
                aria-pressed={dateFilterMode === "all"}
                onClick={handleShowAllDates}
                className={`h-9 px-3 rounded-md border text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  dateFilterMode === "all"
                    ? "border-[#C8102E] bg-[#C8102E] text-white"
                    : "border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
                }`}
              >
                Últimos 6 meses
              </button>
            )}
          </div>

          {hasActiveTextOrSelectFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="h-9 px-3 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-200 text-xs font-medium cursor-pointer transition"
            >
              Limpar filtros
            </button>
          )}

          {dataSource === "api" && (
            <button
              type="button"
              onClick={handleUseImportSource}
              className="h-9 px-3 rounded-md border border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold cursor-pointer transition"
            >
              Voltar p/ Importação
            </button>
          )}

          <button
            type="button"
            onClick={handleAtualizarAgora}
            disabled={isSyncing}
            aria-busy={isSyncing}
            title="Ação manual opcional: busca dados diretamente da API do MicroWork"
            className={`h-9 px-3.5 rounded-md disabled:opacity-60 disabled:cursor-not-allowed text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
              dataSource === "import"
                ? "border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-200"
                : "bg-red-600 hover:bg-red-700 text-white"
            }`}
          >
            <span className={isSyncing ? "inline-block animate-spin" : "inline-block"}>↻</span>
            {isSyncing
              ? "Consultando API..."
              : dataSource === "import"
                ? "Buscar via API MicroWork"
                : "Atualizar agora"}
          </button>
        </section>

        {dataSource === "api" && syncNotice && (
          <section
            role={syncNotice.kind === "error" ? "alert" : "status"}
            className={`rounded-lg px-4 py-3 flex items-center justify-between gap-4 text-xs border ${
              syncNotice.kind === "info"
                ? "bg-slate-50 border-slate-200 text-slate-700"
                : syncNotice.kind === "warning"
                  ? "bg-amber-50 border-amber-200 text-amber-800"
                  : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            <div className="flex items-center gap-2">
              {syncNotice.kind === "info" && (
                <span className="inline-block animate-spin text-slate-500">↻</span>
              )}
              <div>
                <span className="font-bold">{syncNotice.title}</span>
                <span>{syncNotice.message}</span>
              </div>
            </div>
            {syncNotice.kind !== "info" && (
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className={`font-semibold shrink-0 cursor-pointer ${
                  syncNotice.kind === "warning"
                    ? "text-amber-700 hover:text-amber-900"
                    : "text-red-600 hover:text-red-800"
                }`}
              >
                Fechar
              </button>
            )}
          </section>
        )}

        {/* Tabela de Ordens de Serviço */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Ordens de serviço</h2>
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                {activePeriodLabel}
              </span>
            </div>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {ordensFiltradas.length} de {ordensBaseVisiveis.length} O.S.
            </span>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-2xl overflow-x-auto shadow-xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-white/10 text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-zinc-800/60">
                  {TABLE_COLUMNS.map((col) => {
                    const isSorted = sortConfig.key === col.key;
                    const colState = columnFilters[col.key];
                    const isColFiltered = Boolean(
                      colState && (colState.text.trim().length > 0 || colState.selected.length > 0)
                    );
                    const isPopoverOpen = filterPopover?.column === col.key;

                    return (
                      <th key={col.key} className={col.thClassName}>
                        <div
                          className={`inline-flex items-center gap-1 ${
                            col.alignRight ? "justify-end w-full" : ""
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleSort(col.key)}
                            title={`Ordenar por ${col.label}`}
                            className={`inline-flex items-center gap-1 uppercase tracking-wider cursor-pointer transition select-none ${
                              isSorted ? "text-zinc-900 dark:text-white" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100"
                            }`}
                          >
                            <span>{col.label}</span>
                            {isSorted ? (
                              sortConfig.direction === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-red-600 shrink-0" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-red-600 shrink-0" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-35 shrink-0" />
                            )}
                          </button>
                          <button
                            type="button"
                            data-col-filter-trigger="true"
                            onClick={(e) => handleOpenColumnFilterPopover(e, col.key)}
                            title={`Filtrar coluna ${col.label}`}
                            aria-label={`Filtrar coluna ${col.label}`}
                            className={`p-1 rounded border transition cursor-pointer ${
                              isColFiltered || isPopoverOpen
                                ? "border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-300"
                                : "border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60"
                            }`}
                          >
                            <Filter className="h-3 w-3" />
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-white/5 text-xs">
                {ordensFiltradas.map((item) => {
                  const isSelected = selectedOrderId === item.id;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedOrderId(item.id)}
                      className={`cursor-pointer transition ${
                        isSelected ? "bg-red-50/50 dark:bg-[#C8102E]/15 hover:bg-red-50/70 dark:hover:bg-[#C8102E]/20" : "hover:bg-zinc-50/90 dark:hover:bg-zinc-800/40"
                      }`}
                    >
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        {renderStatus(item)}
                      </td>
                      <td className="py-3.5 px-3 align-top font-bold text-zinc-900 dark:text-white tabular-nums whitespace-nowrap">
                        {item.previsao}
                      </td>
                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className="font-bold text-zinc-900 dark:text-white tabular-nums">{item.os}</div>
                        {item.itensQtd && (
                          <div className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">{item.itensQtd}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 align-top font-medium text-zinc-700 dark:text-zinc-300 max-w-[160px] break-words">
                        {isGarantiaOrder(item) ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center rounded border border-violet-200 dark:border-violet-500/40 bg-violet-50 dark:bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-violet-800 dark:text-violet-200 whitespace-nowrap">
                              Garantia
                            </span>
                            {item.tipo &&
                              item.tipo !== "—" &&
                              normalizeForSearch(item.tipo) !== "garantia" && (
                                <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{item.tipo}</div>
                              )}
                          </div>
                        ) : (
                          item.tipo || "—"
                        )}
                      </td>
                      <td className="py-3.5 px-3 align-top font-medium text-zinc-800 dark:text-zinc-100 max-w-[180px] break-words">
                        {item.cliente || "—"}
                      </td>
                      <td className="py-3.5 px-3 align-top font-medium text-zinc-700 dark:text-zinc-200 max-w-[190px] break-words">
                        {(() => {
                          const matchedModel = matchCatalogModelForVehicle(
                            item.veiculo,
                            catalogModels
                          );
                          const modelImgUrl =
                            matchedModel && !failedVehicleImgIds[matchedModel.id]
                              ? resolveLocalMotoImageByName(matchedModel.name) ||
                                ""
                              : "";
                          return (
                            <div className="flex items-center gap-2">
                              {modelImgUrl && (
                                <img
                                  src={modelImgUrl}
                                  alt={matchedModel?.name || item.veiculo || "Modelo"}
                                  className="h-7 w-10 shrink-0 rounded border border-zinc-200 dark:border-white/15 bg-white object-contain p-0.5 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]"
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  onError={() => {
                                    if (!matchedModel) return;
                                    setFailedVehicleImgIds((prev) =>
                                      prev[matchedModel.id]
                                        ? prev
                                        : { ...prev, [matchedModel.id]: true }
                                    );
                                  }}
                                />
                              )}
                              <span>{item.veiculo || "—"}</span>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3.5 px-3 align-top font-medium text-zinc-700 dark:text-zinc-200 tabular-nums whitespace-nowrap">
                        {item.placa || "—"}
                      </td>
                      <td className="py-3.5 px-3 align-top text-zinc-700 dark:text-zinc-200 max-w-[170px] break-words">
                        {item.consultor && item.consultor !== "—" ? (
                          <div className="flex min-w-0 items-center gap-1.5">
                            <StaffAvatar
                              name={item.consultor}
                              username={item.consultorApelido}
                              roleLabel="Consultor"
                              size="xs"
                            />
                            <span className="min-w-0 break-words">{item.consultor}</span>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3.5 px-3 align-top text-zinc-600 dark:text-zinc-300 min-w-[260px] max-w-[480px] whitespace-pre-line break-words leading-relaxed">
                        {item.solicitacao || "—"}
                      </td>
                      <td className="py-3.5 px-3 align-top max-w-[190px] break-words">
                        {item.tecnico && item.tecnico !== "—" && item.tecnico !== "SEM TÉCNICO" ? (
                          <div className="flex min-w-0 items-center gap-1.5">
                            <StaffAvatar
                              name={item.tecnico}
                              roleLabel="Técnico"
                              size="xs"
                            />
                            <span className="min-w-0 break-words font-medium text-zinc-700 dark:text-zinc-200">
                              {item.tecnico}
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex items-center rounded bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/35 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                            SEM TÉCNICO
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top text-right font-medium text-zinc-700 dark:text-zinc-200 tabular-nums whitespace-nowrap">
                        {item.tmo || "—"}
                      </td>
                    </tr>
                  );
                })}

                {ordensFiltradas.length === 0 && (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-zinc-500 dark:text-zinc-400 text-xs">
                      {!importHydrated && dataSource === "import"
                        ? "Carregando dados importados localmente..."
                        : dataSource === "import" && importState.rows.length === 0
                          ? 'Nenhuma planilha importada ainda. Clique em "Importar Excel/CSV" acima para alimentar todos os cards, filtros e esta tabela.'
                          : carregandoInicial && isSyncing
                            ? "Sincronizando ordens de serviço..."
                            : dataSource === "import" && dateFilterMode === "all"
                              ? "Nenhuma ordem de serviço encontrada com os filtros atuais."
                              : `Nenhuma ordem de serviço encontrada para ${activePeriodLabel} com os filtros atuais.`}
                    </td>
                  </tr>
                )}
              </tbody>
              {ordensFiltradas.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-800 dark:text-zinc-100">
                    <td colSpan={11} className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 tabular-nums">
                          Totais ({ordensFiltradas.length} O.S. exibida(s))
                        </span>
                        <div className="flex flex-wrap items-center gap-5 tabular-nums">
                          <span>
                            <span className="text-[10px] font-semibold uppercase text-zinc-500 dark:text-zinc-400 mr-1.5">
                              Serviço
                            </span>
                            {formatMoneyBRL(tableFinancialTotals.totalServico)}
                          </span>
                          <span>
                            <span className="text-[10px] font-semibold uppercase text-zinc-500 dark:text-zinc-400 mr-1.5">
                              Mercadoria
                            </span>
                            {formatMoneyBRL(tableFinancialTotals.totalMercadoria)}
                          </span>
                        </div>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      </main>

      {/* Popover Flutuante de Filtro por Coluna */}
      {filterPopover && activePopoverColDef && activePopoverState && (
        <div
          ref={filterPopoverRef}
          style={{ top: `${filterPopover.top}px`, left: `${filterPopover.left}px` }}
          className="fixed z-40 w-[264px] rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 shadow-xl p-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-100 dark:border-white/10">
            <span className="font-bold text-zinc-800 dark:text-zinc-100 uppercase tracking-wide text-[10px]">
              Filtrar: {activePopoverColDef.label}
            </span>
            <div className="flex items-center gap-2">
              {(activePopoverState.text.trim() || activePopoverState.selected.length > 0) && (
                <button
                  type="button"
                  onClick={() => clearSingleColumnFilter(filterPopover.column)}
                  className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:text-red-700 cursor-pointer"
                >
                  Limpar
                </button>
              )}
              <button
                type="button"
                onClick={() => setFilterPopover(null)}
                aria-label="Fechar filtro da coluna"
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-2">
            <input
              type="text"
              autoFocus
              value={activePopoverState.text}
              onChange={(e) =>
                updateColumnFilter(filterPopover.column, (prev) => ({
                  ...prev,
                  text: e.target.value,
                }))
              }
              placeholder={`Buscar em ${activePopoverColDef.label}...`}
              className="w-full h-8 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 px-2.5 text-xs text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-400"
            />
          </div>

          <div className="mt-2 max-h-48 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/5 border border-zinc-100 dark:border-white/10 rounded-md">
            {filteredPopoverOptions.length === 0 ? (
              <div className="py-3 px-2 text-center text-zinc-400 text-[11px]">
                Nenhum valor encontrado.
              </div>
            ) : (
              filteredPopoverOptions.map((opt) => {
                const checked = activePopoverState.selected.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800 ${
                      checked ? "bg-red-50/40 dark:bg-[#C8102E]/15" : ""
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          updateColumnFilter(filterPopover.column, (prev) => {
                            const exists = prev.selected.includes(opt.value);
                            return {
                              ...prev,
                              selected: exists
                                ? prev.selected.filter((v) => v !== opt.value)
                                : [...prev.selected, opt.value],
                            };
                          })
                        }
                        className="rounded border-zinc-300 dark:border-white/25 text-red-600 focus:ring-red-500 shrink-0"
                      />
                      <span className="truncate text-zinc-700 dark:text-zinc-200 font-medium">{opt.value}</span>
                    </span>
                    <span className="text-[10px] font-semibold text-zinc-400 tabular-nums shrink-0">
                      {opt.count}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Gaveta Lateral Direita de Detalhes da O.S. */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes da O.S. ${selectedOrder.os}`}
          onClick={() => setSelectedOrderId(null)}
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] h-full bg-white dark:bg-zinc-900 shadow-2xl border-l border-zinc-200 dark:border-white/10 flex flex-col overflow-hidden"
          >
            {/* Cabeçalho da Gaveta */}
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-white/10 flex items-start justify-between gap-4 bg-white dark:bg-zinc-900">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-zinc-900 dark:text-white tabular-nums leading-tight">
                  O.S. {selectedOrder.os}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  {selectedOrder.status} · Previsão {selectedOrder.previsao}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                aria-label="Fechar detalhes da O.S."
                className="h-8 w-8 rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-500 dark:text-zinc-300 hover:text-zinc-800 dark:hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Corpo da Gaveta */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="grid grid-cols-2 gap-x-5 gap-y-4">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Previsão
                  </div>
                  <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 mt-1 tabular-nums">
                    {formatPrevisaoDrawerDateTime(selectedOrder, selectedDate)}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Status BOX
                  </div>
                  <div className="mt-1">{renderStatus(selectedOrder)}</div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Situação Apontamento
                  </div>
                  <div className="text-xs font-medium text-zinc-700 dark:text-zinc-200 mt-1">
                    {selectedOrder.situacaoApontamento || "Não informada"}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Tipo O.S.
                  </div>
                  <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 mt-1 break-words flex flex-wrap items-center gap-1.5">
                    {isGarantiaOrder(selectedOrder) && (
                      <span className="inline-flex items-center rounded border border-violet-200 dark:border-violet-500/40 bg-violet-50 dark:bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-violet-800 dark:text-violet-200">
                        Garantia
                      </span>
                    )}
                    {(!isGarantiaOrder(selectedOrder) ||
                      (selectedOrder.tipo &&
                        selectedOrder.tipo !== "—" &&
                        normalizeForSearch(selectedOrder.tipo) !== "garantia")) && (
                      <span>{selectedOrder.tipo || "—"}</span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Consultor
                  </div>
                  <div className="mt-1 flex min-w-0 items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-100 break-words">
                    {selectedOrder.consultor && selectedOrder.consultor !== "—" && (
                      <StaffAvatar
                        name={selectedOrder.consultor}
                        username={selectedOrder.consultorApelido}
                        roleLabel="Consultor"
                        size="sm"
                      />
                    )}
                    <span className="min-w-0 break-words">{selectedOrder.consultor || "—"}</span>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Cliente
                  </div>
                  <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 mt-1 break-words">
                    {selectedOrder.cliente || "—"}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Modelo
                  </div>
                  {(() => {
                    const matchedModel = matchCatalogModelForVehicle(
                      selectedOrder.veiculo,
                      catalogModels
                    );
                    const modelImgUrl =
                      matchedModel && !failedVehicleImgIds[matchedModel.id]
                        ? resolveLocalMotoImageByName(matchedModel.name) ||
                          ""
                        : "";
                    return (
                      <div className="mt-1 flex items-center gap-2.5">
                        {modelImgUrl && (
                          <img
                            src={modelImgUrl}
                            alt={matchedModel?.name || selectedOrder.veiculo || "Modelo"}
                            className="h-14 w-20 shrink-0 rounded-lg border border-zinc-200 dark:border-white/15 bg-white object-contain p-1 drop-shadow-[0_6px_8px_rgba(15,23,42,0.18)]"
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() => {
                              if (!matchedModel) return;
                              setFailedVehicleImgIds((prev) =>
                                prev[matchedModel.id]
                                  ? prev
                                  : { ...prev, [matchedModel.id]: true }
                              );
                            }}
                          />
                        )}
                        <div className="text-xs font-medium text-zinc-800 dark:text-zinc-100 break-words">
                          {selectedOrder.veiculo || "—"}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Placa
                  </div>
                  <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 mt-1 tabular-nums">
                    {selectedOrder.placa || "—"}
                  </div>
                </div>

                {selectedOrder.chassi && (
                  <div className="col-span-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Chassi
                    </div>
                    <div className="text-xs font-medium text-zinc-700 dark:text-zinc-200 mt-1 tabular-nums">
                      {selectedOrder.chassi}
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Técnico
                  </div>
                  <div
                    className={`mt-1 flex min-w-0 items-center gap-2 text-xs font-semibold break-words ${
                      selectedOrder.tecnico && selectedOrder.tecnico !== "—"
                        ? "text-zinc-800 dark:text-zinc-100"
                        : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {selectedOrder.tecnico && selectedOrder.tecnico !== "—" && (
                      <StaffAvatar
                        name={selectedOrder.tecnico}
                        roleLabel="Técnico"
                        size="sm"
                      />
                    )}
                    <span className="min-w-0 break-words">
                      {selectedOrder.tecnico && selectedOrder.tecnico !== "—"
                        ? selectedOrder.tecnico
                        : "SEM TÉCNICO"}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    TMO
                  </div>
                  <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 mt-1 tabular-nums">
                    {selectedOrder.tmo || "—"}
                  </div>
                </div>
              </div>

              {/* Bloco Largura Total: Solicitação Cliente */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                  Solicitação Cliente
                </div>
                <div className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-zinc-800/50 p-3.5 text-xs text-zinc-700 dark:text-zinc-200 whitespace-pre-line break-words leading-relaxed">
                  {selectedOrder.solicitacao || "—"}
                </div>
              </div>

              {/* Bloco Largura Total: Serviços e Apontamentos */}
              {selectedOrder.apontamentosDetalhes &&
                selectedOrder.apontamentosDetalhes.length > 0 && (
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                      Serviços e Apontamentos ({selectedOrder.apontamentosDetalhes.length})
                    </div>
                    <div className="space-y-2.5">
                      {selectedOrder.apontamentosDetalhes.map((ap, idx) => (
                        <div
                          key={ap.idOSItem || `${ap.servico}-${idx}`}
                          className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-800/40 p-3 text-xs space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="font-semibold text-zinc-800 dark:text-zinc-100 break-words leading-snug">
                              {ap.servico || "—"}
                            </div>
                            {ap.tmo && (
                              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-white/10 rounded px-1.5 py-0.5 tabular-nums shrink-0">
                                TMO {ap.tmo}
                              </span>
                            )}
                          </div>

                          {(ap.tempoGasto || ap.programacao) && (
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                              {ap.tempoGasto && (
                                <span className="tabular-nums">Tempo gasto: {ap.tempoGasto}</span>
                              )}
                              {ap.programacao && (
                                <span className="tabular-nums">
                                  Programação: {formatApontamentoDateTime(ap.programacao)}
                                </span>
                              )}
                            </div>
                          )}

                          {ap.tecnicos && ap.tecnicos.length > 0 && (
                            <div className="pt-1.5 border-t border-zinc-100 dark:border-white/10 space-y-1.5">
                              {ap.tecnicos.map((tec, tIdx) => {
                                const sitNorm = normalizeForSearch(tec.situacao || "");
                                const isActive =
                                  sitNorm.includes("andamento") ||
                                  sitNorm.includes("execuc") ||
                                  sitNorm.includes("trabalh");
                                const isPaused =
                                  sitNorm.includes("pausa") ||
                                  sitNorm.includes("aguard") ||
                                  sitNorm.includes("parado");
                                return (
                                  <div
                                    key={`${tec.id || tec.nome}-${tIdx}`}
                                    className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                  >
                                    <span
                                      className={`font-medium ${
                                        tec.nome === "SEM TÉCNICO"
                                          ? "text-amber-700 dark:text-amber-300"
                                          : "text-zinc-700 dark:text-zinc-200"
                                      }`}
                                    >
                                      {tec.nome}
                                    </span>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {tec.situacao && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                            isActive
                                              ? "bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/35"
                                              : isPaused
                                                ? "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/35"
                                                : "bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/10"
                                          }`}
                                        >
                                          {tec.situacao}
                                        </span>
                                      )}
                                      {tec.inicio && (
                                        <span className="text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                                          Início {formatApontamentoDateTime(tec.inicio)}
                                        </span>
                                      )}
                                      {tec.tipoPausa && (
                                        <span className="text-[10px] text-amber-700 dark:text-amber-300">
                                          · {tec.tipoPausa}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {/* Rodapé Financeiro da Gaveta */}
            <div className="border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-zinc-800/60 px-6 py-4 space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Total Serviço
                  </div>
                  <div className="text-sm font-semibold text-zinc-800 dark:text-zinc-100 tabular-nums mt-0.5">
                    {formatMoneyBRL(selectedOrder.totalServico)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Total Mercadoria
                  </div>
                  <div className="text-sm font-semibold text-zinc-800 dark:text-zinc-100 tabular-nums mt-0.5">
                    {formatMoneyBRL(selectedOrder.totalMercadoria)}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-200 dark:border-white/10 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Valor Total
                </span>
                <span className="text-base font-bold text-zinc-900 dark:text-white tabular-nums">
                  {formatMoneyBRL(
                    selectedOrder.valorTotal ??
                      (selectedOrder.totalServico || 0) + (selectedOrder.totalMercadoria || 0)
                  )}
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Rodapé */}
      <footer className="border-t border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 w-full px-4 sm:px-6 py-2.5 text-[11px] text-zinc-600 dark:text-zinc-400 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-emerald-600 font-bold">✓</span>
          <span>
            {dataSource === "import"
              ? `Importação local Excel/CSV${
                  importState.lastFileName ? ` · ${importState.lastFileName}` : ""
                }${ultimaAtualizacao !== "—" ? ` · ${ultimaAtualizacao}` : ""}`
              : `Snapshot MicroWork · ${snapshotDate || formatIsoDateToBR(selectedDate)}`}
          </span>
        </div>
        <span>BOX · VCA</span>
      </footer>
    </div>
  );
}

export default BoxPage;
