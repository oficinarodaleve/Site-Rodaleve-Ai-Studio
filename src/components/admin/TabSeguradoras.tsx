import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Cloud,
  CloudOff,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSearch,
  KeyRound,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import {
  findMatchingStaffProfile,
  hasFirebaseStaffSession,
  sendStaffPasswordReset,
  subscribeStaffProfiles,
  type StaffProfileDoc,
} from '../../lib/staffProfiles';
import { StaffAccessPanel } from './StaffAccessPanel';
import { StaffFirebaseAuthCard } from '../internal/StaffFirebaseAuthCard';
import { LocalExcelImportSection } from '../internal/LocalExcelImportSection';
import {
  adaptImportedRowsToInsurerOrders,
  buildSeguradoraChecklistDocId,
  deriveOrderStatusWithChecklist,
  sumFinancialTotals,
} from '../../utils/localSpreadsheetAdapters';
import {
  createEmptyTabImportState,
  formatCurrencyBRL,
  type TabImportState,
} from '../../utils/localSpreadsheetImport';
import { loadTabImportState } from '../../utils/localSpreadsheetStore';
import {
  loadSharedTabImportState,
  migrateLocalImportsToFirestore,
  subscribeSharedTabImport,
} from '../../utils/sharedSpreadsheetStore';
import {
  loadDataSourcesConfig,
  subscribeDataSourcesConfig,
} from '../../utils/dataSourcesConfig';
import { HistoryWindowBanner } from '../internal/HistoryWindowBanner';
import { OfflineSyncQueueBanner } from '../internal/OfflineSyncQueueBanner';
import { subscribeHistoryAccessRequests } from '../../lib/historyAccessRequests';
import {
  filterRowsByHistoryWindow,
  findCoveringApprovedHistoryRequest,
  getRollingSixMonthWindowSaoPaulo,
  isRangeBeforeHistoryWindow,
  type HistoryAccessRequestDoc,
} from '../../utils/historyWindow';
import {
  buildConsultantScope,
  filterOrdersByConsultantScope,
} from '../../utils/consultantScope';
import {
  canUseFirestoreClientSync,
  deleteInsurerFromFirestore,
  deleteOrderFromFirestore,
  mergeCloudInsurerCatalogWithSeed,
  subscribeFirestoreInsurers,
  subscribeFirestoreOrders,
  syncInsurerToFirestore,
  syncOrderToFirestore,
} from '../../lib/firestoreSync';
import {
  saveSeguradoraChecklistUpdate,
  subscribeSeguradoraChecklists,
  type SeguradoraChecklistRecord,
} from '../../lib/seguradorasChecklistSync';
import {
  countPendingSeguradoraLogos,
  createSeguradoraLogoSyncHandler,
  findLogoForInsurerName,
  resolveCanonicalInsurerId,
  subscribeSeguradoraLogos,
  type LogosCloudStatus,
} from '../../lib/seguradorasLogosSync';
import {
  loadCachedInsurerLogos,
  loadCachedInsurerLogosSync,
  refreshCachedLogosBindingMetadata,
} from '../../lib/seguradorasLogosCache';
import {
  createInsurerBindingSyncHandler,
  getCachedInsurerBindings,
  subscribeInsurerBindings,
  type InsurerBindingDoc,
} from '../../lib/insurerBindings';
import {
  flushOfflineMutations,
  listOfflineMutations,
} from '../../lib/offlineMutationQueue';
import { ReleaseTermModal } from '../seguradoras/ReleaseTermModal';
import { InsurerLogosManagerModal } from '../seguradoras/InsurerLogosManagerModal';
import {
  deleteRodaleveSeguradorasOsViaSdk,
  fetchRodaleveSeguradorasOsViaSdk,
  fetchRodaleveUsuariosViaSdk,
  upsertRodaleveSeguradorasOsViaSdk,
} from '../../lib/supabaseClient';
import {
  AdminUser,
  CloudSyncConfig,
  ConsultantProfile,
  InsurerChecklistStepKey,
  InsurerCompany,
  InsurerEntityType,
  InsurerOrder,
  InsurerOsGeneralStatus,
  MotoModel,
  SeguradoraLogoRecord,
  VistoriaComplementarStatus,
} from '../../types';
import { adminFetch } from '../../utils/adminAuth';
import {
  CLOUD_SYNC_STORAGE_KEY,
  CLOUD_SYNC_UPDATED_EVENT,
  deleteSupabaseInsurer,
  fetchSupabaseSeguradorasOrders,
  readStoredCloudSyncConfig,
  resolveSeguradorasCloudStatus,
  saveStoredCloudSyncConfig,
  upsertSupabaseInsurers,
  upsertSupabaseSeguradorasOrders,
} from '../../utils/cloudSync';
import {
  DEFAULT_INSURERS_SEED,
  INSURER_CHECKLIST_STEPS,
  INSURER_ENTITY_TYPE_OPTIONS,
  INSURER_STATUS_OPTIONS,
  MergeInsurerOrdersResult,
  SeguradorasOutboxItem,
  VISTORIA_STATUS_OPTIONS,
  applyOutboxToInsurers,
  applyOutboxToOrders,
  areAllChecklistStepsCompleted,
  buildCustomerPickupWhatsAppMessage,
  buildGroupWhatsAppText,
  buildWhatsAppUrl,
  computeInsurerKpis,
  countCompletedSteps,
  createClientOrderId,
  deduplicateInsurerOrdersByOs,
  enqueueSeguradorasOutboxItem,
  filterInsurerOrders,
  formatDatePtBr,
  getCurrentMonthRangeSaoPaulo,
  getTodayIsoDateLocal,
  loadSeguradorasOfflineCache,
  loadSeguradorasOutbox,
  mergeImportedInsurerOrders,
  normalizeConsultantUsername,
  normalizeInsurerNameKey,
  normalizeOsNumber,
  normalizePlate,
  sanitizeInsurerEntityType,
  sanitizeOpenedAtDate,
  saveSeguradorasOfflineCache,
  saveSeguradorasOutbox,
  toggleInsurerChecklistStep,
} from '../../utils/seguradoras';
import {
  buildEmbeddedInsurersList,
  buildEmbeddedStaffProfiles,
  isJsonResponse,
  isStaticHostMode,
  markStaticHostMode,
  resetStaticStaffPassword,
  updateStaticStaffProfile,
} from '../../utils/staticFallback';
import { StaffProfileModal } from '../seguradoras/StaffProfileModal';

interface TabSeguradorasProps {
  user: AdminUser;
  logoUrl?: string;
  models?: MotoModel[];
  cloudSyncConfig?: CloudSyncConfig;
  onToast: (type: 'success' | 'error', msg: string) => void;
  onOpenProfile?: () => void;
  onUserUpdated?: (user: AdminUser) => void;
}

interface SeguradorasStatePayload {
  insurers: InsurerCompany[];
  orders: InsurerOrder[];
  consultants: ConsultantProfile[];
  cloud_sync?: CloudSyncConfig;
}

interface OrderFormState {
  id?: string;
  os_number: string;
  plate: string;
  opened_at: string;
  bike_model: string;
  customer_name: string;
  whatsapp: string;
  insurer_name: string;
  insurer_type: InsurerEntityType;
  consultant_username: string;
  consultant_name: string;
  status: InsurerOsGeneralStatus;
  vistoria_status: VistoriaComplementarStatus;
  notes: string;
}

function getEntityTypeBadgeClass(entityType: InsurerEntityType): string {
  if (entityType === 'Associação') {
    return 'border-sky-300/70 bg-sky-500/10 text-sky-700 dark:border-sky-700/60 dark:text-sky-300';
  }
  return 'border-violet-300/70 bg-violet-500/10 text-violet-700 dark:border-violet-700/60 dark:text-violet-300';
}

function formatDateTimePt(iso: string | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusBadgeClass(status: InsurerOsGeneralStatus): string {
  if (status === 'Concluída') {
    return 'border-sky-300/70 bg-sky-500/15 text-sky-800 dark:border-sky-600/60 dark:text-sky-200';
  }
  if (status === 'Fechado') {
    return 'border-emerald-300/70 bg-emerald-500/10 text-emerald-700 dark:border-emerald-700/60 dark:text-emerald-300';
  }
  if (status === 'Pendente') {
    return 'border-amber-300/70 bg-amber-500/10 text-amber-700 dark:border-amber-700/60 dark:text-amber-300';
  }
  return 'border-brand/30 bg-brand-soft text-brand-text';
}

function getVistoriaBadgeClass(status: VistoriaComplementarStatus): string {
  if (status === 'Autorizada') {
    return 'border-emerald-300/70 bg-emerald-500/10 text-emerald-700 dark:border-emerald-700/60 dark:text-emerald-300';
  }
  if (status === 'Solicitada — Aguardando autorização') {
    return 'border-amber-300/70 bg-amber-500/10 text-amber-700 dark:border-amber-700/60 dark:text-amber-300';
  }
  if (status === 'Aguardando solicitação') {
    return 'border-sky-300/70 bg-sky-500/10 text-sky-700 dark:border-sky-700/60 dark:text-sky-300';
  }
  if (status === 'Negada') {
    return 'border-brand/30 bg-brand-soft text-brand-text';
  }
  return 'border-border bg-surface-neutral text-ink-muted';
}

export function TabSeguradoras({
  user,
  logoUrl,
  models = [],
  cloudSyncConfig,
  onToast,
  onOpenProfile,
  onUserUpdated,
}: TabSeguradorasProps) {
  const isConsultant = user.role === 'consultant';
  const isGestor = user.role === 'gestor';
  const isAdmin = !isConsultant && !isGestor;
  const canEditOwnProfile = isConsultant || isGestor;

  const [orders, setOrders] = useState<InsurerOrder[]>(() => {
    const cached = loadSeguradorasOfflineCache();
    const outbox = loadSeguradorasOutbox();
    return cached ? applyOutboxToOrders(cached.orders, outbox) : [];
  });
  const [insurers, setInsurers] = useState<InsurerCompany[]>(() => {
    const cached = loadSeguradorasOfflineCache();
    const pending = loadSeguradorasOutbox();
    const baseInsurers =
      cached && cached.insurers.length > 0 ? cached.insurers : buildEmbeddedInsurersList();
    return applyOutboxToInsurers(baseInsurers, pending);
  });
  const [consultants, setConsultants] = useState<ConsultantProfile[]>(() => {
    const cached = loadSeguradorasOfflineCache()?.consultants || [];
    if (cached.length === 0) {
      return buildEmbeddedStaffProfiles();
    }
    return cached.map((c, idx) => ({
      id: idx + 1,
      username: c.username,
      display_name: c.display_name,
      role: c.role,
      first_name: c.first_name,
      last_name: c.last_name,
      whatsapp: c.whatsapp,
      avatar_url: c.avatar_url,
      active: c.active,
      updated_at: '',
    }));
  });
  const [serverCloudSync, setServerCloudSync] = useState<CloudSyncConfig | undefined>(
    () => cloudSyncConfig || readStoredCloudSyncConfig() || undefined
  );
  const [firebaseSignedIn, setFirebaseSignedIn] = useState<boolean>(() =>
    hasFirebaseStaffSession(auth.currentUser)
  );
  const [outbox, setOutbox] = useState<SeguradorasOutboxItem[]>(() => loadSeguradorasOutbox());
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [staticMode, setStaticMode] = useState<boolean>(() => isStaticHostMode());
  const [dataSource, setDataSource] = useState<'import' | 'cloud'>('import');
  const [importState, setImportState] = useState<TabImportState>(() =>
    createEmptyTabImportState('seguradoras')
  );
  const [importHydrated, setImportHydrated] = useState<boolean>(false);
  const [historyRequests, setHistoryRequests] = useState<HistoryAccessRequestDoc[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncingMicroWork, setSyncingMicroWork] = useState<boolean>(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>({});
  const [checklistsByDocId, setChecklistsByDocId] = useState<Record<string, SeguradoraChecklistRecord>>({});
  const [logosById, setLogosById] = useState<Record<string, SeguradoraLogoRecord>>(() =>
    loadCachedInsurerLogosSync()
  );
  const [logosCloudStatus, setLogosCloudStatus] = useState<LogosCloudStatus>('loading');
  const [logosLastSyncedAt, setLogosLastSyncedAt] = useState<string | null>(null);
  const [logosSyncError, setLogosSyncError] = useState<string | null>(null);
  const [bindings, setBindings] = useState<InsurerBindingDoc[]>(() => getCachedInsurerBindings());
  const [cloudStaffProfiles, setCloudStaffProfiles] = useState<StaffProfileDoc[]>([]);
  const [savingChecklistId, setSavingChecklistId] = useState<string | null>(null);
  const [releaseTermOrder, setReleaseTermOrder] = useState<InsurerOrder | null>(null);
  const [logosModalOpen, setLogosModalOpen] = useState(false);

  // Filtros e busca (padrão: dia 01 do mês atual até o dia atual em America/Sao_Paulo)
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [showCompleted, setShowCompleted] = useState(false);
  const [filterInsurerType, setFilterInsurerType] = useState('ALL');
  const [filterInsurer, setFilterInsurer] = useState('ALL');
  const [filterVistoria, setFilterVistoria] = useState('ALL');
  const [filterConsultant, setFilterConsultant] = useState('ALL');
  const [filterOpenedDate, setFilterOpenedDate] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState<string>(
    () => getCurrentMonthRangeSaoPaulo().dateFrom
  );
  const [filterDateTo, setFilterDateTo] = useState<string>(
    () => getCurrentMonthRangeSaoPaulo().dateTo
  );
  const [ordersPage, setOrdersPage] = useState(1);

  // Modal Criar / Editar OS
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [insurerPickerOpen, setInsurerPickerOpen] = useState(false);
  const [savingQuickInsurer, setSavingQuickInsurer] = useState(false);
  const insurerPickerRef = useRef<HTMLDivElement | null>(null);
  const [orderForm, setOrderForm] = useState<OrderFormState>({
    os_number: '',
    plate: '',
    opened_at: getTodayIsoDateLocal(),
    bike_model: '',
    customer_name: '',
    whatsapp: '',
    insurer_name: '',
    insurer_type: 'Associação',
    consultant_username: '',
    consultant_name: '',
    status: 'Em Aberto',
    vistoria_status: 'Não necessária',
    notes: '',
  });

  // Modal Confirmar Exclusão de OS
  const [orderToDelete, setOrderToDelete] = useState<InsurerOrder | null>(null);

  // Importar / Mesclar JSON
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingMergePreview, setPendingMergePreview] = useState<{
    fileName: string;
    incomingOrders: unknown[];
    preview: MergeInsurerOrdersResult;
  } | null>(null);
  const [mergingOrders, setMergingOrders] = useState(false);

  // Fallback local do Modal Meu Perfil (caso renderizado fora da SeguradorasPage)
  const [localProfileOpen, setLocalProfileOpen] = useState(false);

  // Modal de Redefinição de Senhas de Consultores (para Gestor) e Equipe Autorizada (Gestor + Admin)
  const [gestorPasswordsOpen, setGestorPasswordsOpen] = useState(false);
  const [equipeOpen, setEquipeOpen] = useState(false);

  // Modal Configurações de Seguradoras & Associações (Somente Admin)
  const [settingsOpen, setSettingsOpen] = useState<boolean>(() => {
    if (!isAdmin || typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('config') === '1';
    } catch {
      return false;
    }
  });
  const [settingsTypeFilter, setSettingsTypeFilter] = useState<'ALL' | InsurerEntityType>('ALL');
  const [editingInsurerId, setEditingInsurerId] = useState<string | null>(null);
  const [insurerName, setInsurerName] = useState('');
  const [insurerEntityType, setInsurerEntityType] = useState<InsurerEntityType>('Associação');
  const [insurerPhone, setInsurerPhone] = useState('');
  const [insurerNotes, setInsurerNotes] = useState('');
  const [savingInsurer, setSavingInsurer] = useState(false);
  const [consultantPasswordDrafts, setConsultantPasswordDrafts] = useState<Record<string, string>>({});
  const [showDraftPasswords, setShowDraftPasswords] = useState<Record<string, boolean>>({});
  const [busyConsultantAction, setBusyConsultantAction] = useState<string | null>(null);

  const effectiveCloudConfig = serverCloudSync || cloudSyncConfig;
  const effectiveCloudConfigRef = useRef<CloudSyncConfig | undefined>(effectiveCloudConfig);
  useEffect(() => {
    effectiveCloudConfigRef.current = effectiveCloudConfig;
  }, [effectiveCloudConfig]);

  useEffect(() => {
    if (cloudSyncConfig) {
      setServerCloudSync(cloudSyncConfig);
    }
  }, [cloudSyncConfig]);

  useEffect(() => {
    const handleCloudUpdated = (event: Event) => {
      const detail = (event as CustomEvent<CloudSyncConfig | undefined>).detail;
      setServerCloudSync(detail || readStoredCloudSyncConfig() || undefined);
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === CLOUD_SYNC_STORAGE_KEY) {
        setServerCloudSync(readStoredCloudSyncConfig() || undefined);
      }
    };
    window.addEventListener(CLOUD_SYNC_UPDATED_EVENT, handleCloudUpdated);
    window.addEventListener('storage', handleStorage);
    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseSignedIn(hasFirebaseStaffSession(fbUser));
    });
    return () => {
      window.removeEventListener(CLOUD_SYNC_UPDATED_EVENT, handleCloudUpdated);
      window.removeEventListener('storage', handleStorage);
      unsubAuth();
    };
  }, []);

  const persistLocalSnapshot = useCallback(
    (
      nextOrders: InsurerOrder[],
      nextInsurers: InsurerCompany[],
      nextConsultants: ConsultantProfile[]
    ) => {
      saveSeguradorasOfflineCache({
        orders: nextOrders,
        insurers: nextInsurers,
        consultants: nextConsultants.map((c) => ({
          username: c.username,
          display_name: c.display_name,
          role: c.role,
          first_name: c.first_name,
          last_name: c.last_name,
          whatsapp: c.whatsapp,
          avatar_url: c.avatar_url,
          active: c.active,
        })),
        cached_at: new Date().toISOString(),
      });
    },
    []
  );

  const fetchServerState = useCallback(
    async (opts?: { quiet?: boolean }) => {
      if (!opts?.quiet) setSyncing(true);
      try {
        const res = await adminFetch('/api/seguradoras/state');
        if (!isJsonResponse(res)) {
          markStaticHostMode();
          setStaticMode(true);
          const cached = loadSeguradorasOfflineCache();
          const currentOutbox = loadSeguradorasOutbox();
          let baseOrders = cached?.orders || [];
          let baseConsultants = buildEmbeddedStaffProfiles();

          // Tenta ler diretamente das tabelas nativas do Supabase (`rodaleve_seguradoras_os` e `rodaleve_usuarios`)
          try {
            const currentCloud = effectiveCloudConfigRef.current;
            const [sbOrdersRes, sbUsersRes] = await Promise.all([
              fetchRodaleveSeguradorasOsViaSdk({ cloudConfig: currentCloud }),
              fetchRodaleveUsuariosViaSdk({ cloudConfig: currentCloud }),
            ]);
            if (sbOrdersRes.ok && sbOrdersRes.orders.length > 0) {
              baseOrders = sbOrdersRes.orders;
            }
            if (sbUsersRes.ok && sbUsersRes.users.length > 0) {
              baseConsultants = baseConsultants.map((c) => {
                const remote = sbUsersRes.users.find((u) => u.username === c.username);
                if (!remote) return c;
                const fullName = `${remote.nome || ''} ${remote.sobrenome || ''}`.trim() || c.display_name;
                return {
                  ...c,
                  first_name: remote.nome || c.first_name,
                  last_name: remote.sobrenome || c.last_name,
                  display_name: fullName,
                  whatsapp: remote.whatsapp || c.whatsapp,
                  avatar_url: remote.foto_url || c.avatar_url,
                };
              });
            }
          } catch {
            // Segue com cache local embutido
          }

          const localOrders = applyOutboxToOrders(baseOrders, currentOutbox);
          const localInsurers = applyOutboxToInsurers(
            cached && cached.insurers.length > 0 ? cached.insurers : buildEmbeddedInsurersList(),
            currentOutbox
          );
          setOrders(localOrders);
          setInsurers(localInsurers);
          setConsultants(baseConsultants);
          setLastSyncError(null);
          persistLocalSnapshot(localOrders, localInsurers, baseConsultants);
          return;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as SeguradorasStatePayload;
        const currentOutbox = loadSeguradorasOutbox();
        const serverOrders = Array.isArray(data.orders) ? data.orders : [];
        const mergedWithOutbox = applyOutboxToOrders(serverOrders, currentOutbox);
        const serverInsurers = Array.isArray(data.insurers) ? data.insurers : [];
        const mergedInsurersWithOutbox = applyOutboxToInsurers(serverInsurers, currentOutbox);
        const nextConsultants = Array.isArray(data.consultants) ? data.consultants : [];

        setOrders(mergedWithOutbox);
        setInsurers(mergedInsurersWithOutbox);
        setConsultants(nextConsultants);
        if (data.cloud_sync) {
          saveStoredCloudSyncConfig(data.cloud_sync);
          setServerCloudSync(data.cloud_sync);
        }
        setLastSyncError(null);
        persistLocalSnapshot(serverOrders, serverInsurers, nextConsultants);
      } catch (err) {
        if (!opts?.quiet) {
          setLastSyncError(
            err instanceof Error
              ? `Servidor indisponível (${err.message}). Operando no modo local.`
              : 'Servidor indisponível. Operando no modo local.'
          );
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [persistLocalSnapshot]
  );

  const flushOutbox = useCallback(async () => {
    const pending = loadSeguradorasOutbox();
    if (pending.length === 0) return;

    const remaining: SeguradorasOutboxItem[] = [];
    for (const item of pending) {
      try {
        if (item.type === 'upsert') {
          const res = await adminFetch(
            `/api/seguradoras/orders/${encodeURIComponent(item.order.id)}`,
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(item.order),
            }
          );
          if (!res.ok) {
            if (res.status >= 400 && res.status < 500) {
              continue;
            }
            remaining.push(item);
          } else if (canUseFirestoreClientSync()) {
            void syncOrderToFirestore(item.order).catch(() => {});
          }
        } else if (item.type === 'delete') {
          const res = await adminFetch(
            `/api/seguradoras/orders/${encodeURIComponent(item.order_id)}`,
            { method: 'DELETE' }
          );
          if (!res.ok && res.status >= 500) {
            remaining.push(item);
          } else if (canUseFirestoreClientSync()) {
            void deleteOrderFromFirestore(item.order_id).catch(() => {});
          }
        } else if (item.type === 'insurer_upsert') {
          const res = await adminFetch('/api/admin/seguradoras/insurers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(item.insurer),
          });
          if (!res.ok) {
            if (res.status >= 400 && res.status < 500) {
              continue;
            }
            remaining.push(item);
          } else if (canUseFirestoreClientSync()) {
            void syncInsurerToFirestore(item.insurer).catch(() => {});
          }
        } else if (item.type === 'insurer_delete') {
          const res = await adminFetch(
            `/api/admin/seguradoras/insurers/${encodeURIComponent(item.insurer_id)}`,
            { method: 'DELETE' }
          );
          if (!res.ok && res.status >= 500) {
            remaining.push(item);
          } else if (
            effectiveCloudConfig?.enabled &&
            effectiveCloudConfig.provider === 'supabase'
          ) {
            void deleteSupabaseInsurer(effectiveCloudConfig, item.insurer_id);
          }
        }
      } catch {
        remaining.push(item);
      }
    }

    saveSeguradorasOutbox(remaining);
    setOutbox(remaining);
    if (remaining.length === 0) {
      setLastSyncError(null);
      await fetchServerState({ quiet: true });
      if (
        effectiveCloudConfig?.enabled &&
        effectiveCloudConfig.provider === 'supabase'
      ) {
        const snapshot = loadSeguradorasOfflineCache();
        if (snapshot?.orders?.length) {
          void upsertSupabaseSeguradorasOrders(effectiveCloudConfig, snapshot.orders);
        }
        if (snapshot?.insurers?.length) {
          void upsertSupabaseInsurers(effectiveCloudConfig, snapshot.insurers);
        }
      }
      onToast('success', 'Alterações offline sincronizadas com sucesso.');
    }
  }, [effectiveCloudConfig, fetchServerState, onToast]);

  const sixMonthWindow = useMemo(() => getRollingSixMonthWindowSaoPaulo(), []);

  useEffect(() => {
    if (!firebaseSignedIn) {
      setHistoryRequests([]);
      return;
    }
    return subscribeHistoryAccessRequests({
      tabKey: 'seguradoras',
      isGestorOrAdmin: isAdmin || isGestor,
      currentUid: auth.currentUser?.uid || String(user.id),
      onUpdate: (list) => {
        setHistoryRequests(list);
      },
    });
  }, [firebaseSignedIn, isAdmin, isGestor, user.id]);

  // Hidratação compartilhada da planilha Excel/CSV (Firestore) + migração automática ao logar com Google
  const reloadSharedImport = useCallback(() => {
    setLoading(true);
    loadSharedTabImportState('seguradoras', {
      windowMinDate: sixMonthWindow.minDate,
    })
      .then((loaded) => {
        setImportState(loaded);
        setImportHydrated(true);
        setLoading(false);
      })
      .catch(() => {
        setImportHydrated(true);
        setLoading(false);
      });
  }, [sixMonthWindow.minDate]);

  useEffect(() => {
    let cancelled = false;

    void loadDataSourcesConfig().then((cfg) => {
      if (cancelled) return;
      if (cfg.seguradoras === 'api') {
        setDataSource('cloud');
      } else {
        setDataSource('import');
      }
    });

    const unsubDataSources = subscribeDataSourcesConfig((cfg) => {
      if (cancelled) return;
      if (cfg.seguradoras === 'api') {
        setDataSource('cloud');
      } else {
        setDataSource('import');
      }
    });

    const init = async () => {
      if (firebaseSignedIn && (isAdmin || isGestor)) {
        const mig = await migrateLocalImportsToFirestore('seguradoras', {
          uid: auth.currentUser?.uid || String(user.id),
          name: user.name,
          email: user.email,
          role: user.role,
        });
        if (!cancelled && mig.migrated) {
          onToast(
            'success',
            `Migração automática concluída: ${mig.addedCount} linha(s) local(is) enviadas ao Firebase.`
          );
        }
      }
      if (cancelled) return;
      try {
        const loaded = await loadSharedTabImportState('seguradoras', {
          windowMinDate: sixMonthWindow.minDate,
        });
        if (cancelled) return;
        setImportState(loaded);
      } finally {
        if (!cancelled) {
          setImportHydrated(true);
          setLoading(false);
        }
      }
    };

    void init();

    const unsubRemote = subscribeSharedTabImport(
      'seguradoras',
      (remote) => {
        if (cancelled) return;
        setImportState(remote);
        setImportHydrated(true);
      },
      { windowMinDate: sixMonthWindow.minDate }
    );

    const unsubChecklists = firebaseSignedIn
      ? subscribeSeguradoraChecklists(
          (records) => {
            if (!cancelled) {
              setChecklistsByDocId(records);
            }
          },
          (err, meta) => {
            console.error('[Seguradoras Checklists Sync ERROR]', {
              code: meta?.code,
              httpStatus: meta?.httpStatus,
              message: err.message,
            });
          }
        )
      : () => {};

    const unsubLogos = subscribeSeguradoraLogos(
      (records) => {
        if (!cancelled) {
          setLogosById(records);
        }
      },
      (err, meta) => {
        console.error('[Seguradoras Logos Sync ERROR]', {
          code: meta?.code,
          httpStatus: meta?.httpStatus,
          status: meta?.status,
          message: err.message,
        });
      },
      (statusMeta) => {
        if (!cancelled) {
          setLogosCloudStatus(statusMeta.status);
          if (statusMeta.lastSyncedAt) {
            setLogosLastSyncedAt(statusMeta.lastSyncedAt);
          }
          setLogosSyncError(statusMeta.errorMessage || null);
        }
      }
    );

    const unsubProfiles = firebaseSignedIn
      ? subscribeStaffProfiles(
          (profiles) => {
            if (!cancelled) {
              setCloudStaffProfiles(profiles);
              const myMatch = findMatchingStaffProfile(profiles, {
                uid: auth.currentUser?.uid || undefined,
                email: auth.currentUser?.email || user.email,
                username: user.username,
                name: user.name,
              });
              if (myMatch && onUserUpdated) {
                const nextName = myMatch.name?.trim() || user.name;
                const nextAvatar = myMatch.photoDataUrl || user.avatar_url;
                const nextAliases = Array.isArray(myMatch.microworkAliases)
                  ? myMatch.microworkAliases
                  : [];
                const prevAliases = Array.isArray(user.microworkAliases)
                  ? user.microworkAliases
                  : [];
                if (
                  nextName !== user.name ||
                  nextAvatar !== user.avatar_url ||
                  nextAliases.join('|') !== prevAliases.join('|')
                ) {
                  onUserUpdated({
                    ...user,
                    name: nextName,
                    avatar_url: nextAvatar,
                    microworkAliases: nextAliases,
                  });
                }
              }
            }
          },
          (err) => {
            console.error('[Seguradoras Staff Profiles Sync ERROR]', {
              message: err.message,
            });
          }
        )
      : () => {};

    const unsubInsurers = firebaseSignedIn
      ? subscribeFirestoreInsurers(
          (cloudDocs) => {
            if (cancelled) return;
            const unified = mergeCloudInsurerCatalogWithSeed(cloudDocs, DEFAULT_INSURERS_SEED);
            setInsurers(unified);
            setOrders((currentOrders) => {
              persistLocalSnapshot(currentOrders, unified, consultants);
              return currentOrders;
            });
          },
          (err) => {
            console.error('[Seguradoras Catalog Sync ERROR]', {
              message: err.message,
            });
          }
        )
      : () => {};

    const unsubBindings = firebaseSignedIn
      ? subscribeInsurerBindings((nextBindings) => {
          if (!cancelled) {
            setBindings(nextBindings);
            void refreshCachedLogosBindingMetadata(nextBindings).then((refreshed) => {
              if (!cancelled && Object.keys(refreshed).length > 0) {
                setLogosById(refreshed);
              }
            });
          }
        })
      : () => {};

    return () => {
      cancelled = true;
      unsubDataSources();
      unsubRemote();
      unsubChecklists();
      unsubLogos();
      unsubProfiles();
      unsubInsurers();
      unsubBindings();
    };
  }, [firebaseSignedIn, isAdmin, isGestor, onToast, onUserUpdated, user.avatar_url, user.email, user.id, user.name, user.role, user.username]);

  const handleImportStateChange = useCallback(
    (next: TabImportState, meta: { action: 'import' | 'clear' }) => {
      setImportState(next);
      setDataSource('import');
      setLastSyncError(null);
      if (meta.action === 'clear') {
        setFilterOpenedDate('');
        setFilterInsurer('ALL');
        setFilterInsurerType('ALL');
        setFilterConsultant('ALL');
      }
    },
    []
  );

  const syncPendingSeguradorasQueue = useCallback(
    async (options?: { force?: boolean; onlyId?: string }) => {
      if (!firebaseSignedIn) return;
      const pendingRelevant = listOfflineMutations({
        entityTypes: ['seguradora_logo', 'insurer_binding'],
      });
      if (pendingRelevant.length === 0) return;

      const res = await flushOfflineMutations(
        {
          seguradora_logo: createSeguradoraLogoSyncHandler(),
          insurer_binding: createInsurerBindingSyncHandler(),
        },
        options
      );
      const nextCachedLogos = await loadCachedInsurerLogos();
      setLogosById(nextCachedLogos);
      if (res.synced > 0) {
        setLogosCloudStatus('cloud');
        setLogosLastSyncedAt(new Date().toISOString());
        setLogosSyncError(null);
        if (options?.force) {
          onToast('success', `${res.synced} pendência(s) de logos/vínculos sincronizada(s) com a nuvem.`);
        }
      } else if (options?.force && res.failed > 0) {
        onToast('error', 'A nuvem ainda está indisponível ou sem cota. As logos seguem salvas no cache local.');
      }
    },
    [firebaseSignedIn, onToast]
  );

  // Listeners online/offline; carga do servidor somente quando usuário ativar fonte nuvem/API
  useEffect(() => {
    if (dataSource === 'cloud') {
      void fetchServerState();
    }
    if (firebaseSignedIn && online && countPendingSeguradoraLogos() > 0) {
      void syncPendingSeguradorasQueue({ force: false });
    }

    const handleOnline = () => {
      setOnline(true);
      if (dataSource === 'cloud') {
        void flushOutbox();
      }
      if (firebaseSignedIn) {
        void syncPendingSeguradorasQueue({ force: false });
      }
    };
    const handleOffline = () => {
      setOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [dataSource, fetchServerState, firebaseSignedIn, flushOutbox, online, syncPendingSeguradorasQueue]);

  // Sincronização em tempo real via SSE do servidor (somente em modo nuvem/API)
  useEffect(() => {
    if (dataSource !== 'cloud' || !online || staticMode || typeof EventSource === 'undefined') {
      return;
    }

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/seguradoras/events', { withCredentials: true });
      es.onmessage = () => {
        void fetchServerState({ quiet: true });
      };
      es.onerror = () => {
        if (isStaticHostMode()) {
          es?.close();
          setStaticMode(true);
        }
      };
    } catch {
      // Ignora em ambientes sem suporte a EventSource
    }

    return () => {
      es?.close();
    };
  }, [dataSource, fetchServerState, online, staticMode]);

  // Sincronização em tempo real via Firebase Firestore (somente em modo nuvem/API)
  useEffect(() => {
    if (
      dataSource !== 'cloud' ||
      !online ||
      !effectiveCloudConfig?.enabled ||
      effectiveCloudConfig.provider !== 'firebase' ||
      !canUseFirestoreClientSync()
    ) {
      return;
    }

    const unsubscribe = subscribeFirestoreOrders(
      (firestoreOrders) => {
        if (firestoreOrders.length === 0) return;
        const currentOutbox = loadSeguradorasOutbox();
        setLastSyncError(null);
        setOrders((prev) => {
          const merged = mergeImportedInsurerOrders(prev, firestoreOrders).mergedOrders;
          return applyOutboxToOrders(merged, currentOutbox);
        });
      },
      (err, meta) => {
        const statusPart = meta?.httpStatus ? `HTTP ${meta.httpStatus}` : 'Erro';
        const codePart = meta?.code ? ` · ${meta.code}` : '';
        const msg = `Falha na sincronização Firestore (${statusPart}${codePart}): ${meta?.rawMessage || err.message}`;
        console.error('[Seguradoras Firestore Sync ERROR]', {
          httpStatus: meta?.httpStatus,
          code: meta?.code,
          message: meta?.rawMessage || err.message,
          projectId: effectiveCloudConfig.firebase.project_id,
          databaseId: effectiveCloudConfig.firebase.firestore_database_id,
        });
        setLastSyncError(msg);
      },
      effectiveCloudConfig.firebase
    );

    return () => unsubscribe();
  }, [dataSource, effectiveCloudConfig, firebaseSignedIn, online]);

  // Sincronização periódica com Supabase (somente em modo nuvem/API)
  useEffect(() => {
    if (
      dataSource !== 'cloud' ||
      !online ||
      !effectiveCloudConfig?.enabled ||
      effectiveCloudConfig.provider !== 'supabase'
    ) {
      return;
    }

    let cancelled = false;
    const pullSupabase = async () => {
      const remoteOrders = await fetchSupabaseSeguradorasOrders(effectiveCloudConfig);
      if (cancelled || !remoteOrders || remoteOrders.length === 0) return;
      const currentOutbox = loadSeguradorasOutbox();
      setOrders((prev) => {
        const merged = mergeImportedInsurerOrders(prev, remoteOrders).mergedOrders;
        return applyOutboxToOrders(merged, currentOutbox);
      });
    };

    void pullSupabase();
    const interval = window.setInterval(() => {
      void pullSupabase();
    }, 18000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [dataSource, effectiveCloudConfig, online]);

  const cloudStatus = useMemo(
    () =>
      resolveSeguradorasCloudStatus({
        cloudConfig: effectiveCloudConfig,
        online,
        outboxCount: outbox.length,
        lastSyncError,
        firebaseClientAuthenticated: firebaseSignedIn,
      }),
    [effectiveCloudConfig, firebaseSignedIn, lastSyncError, online, outbox.length]
  );

  const requestedSegStart = filterOpenedDate || filterDateFrom || sixMonthWindow.minDate;
  const requestedSegEnd = filterOpenedDate || filterDateTo || sixMonthWindow.maxDate;
  const isBlockedOlderSeg =
    dataSource === 'import' &&
    isRangeBeforeHistoryWindow(
      filterOpenedDate || filterDateFrom,
      filterOpenedDate || filterDateTo,
      sixMonthWindow.minDate
    );

  const coveringApprovedSeg = useMemo(
    () =>
      isBlockedOlderSeg
        ? findCoveringApprovedHistoryRequest(
            historyRequests,
            'seguradoras',
            requestedSegStart,
            requestedSegEnd,
            auth.currentUser?.uid || String(user.id),
            isAdmin || isGestor
          )
        : null,
    [
      historyRequests,
      isAdmin,
      isBlockedOlderSeg,
      isGestor,
      requestedSegEnd,
      requestedSegStart,
      user.id,
    ]
  );

  useEffect(() => {
    if (!coveringApprovedSeg || !firebaseSignedIn) return;
    let cancelled = false;
    void loadSharedTabImportState('seguradoras', {
      windowMinDate: coveringApprovedSeg.periodStart,
      windowMaxDate: coveringApprovedSeg.periodEnd,
    }).then((loaded) => {
      if (cancelled || loaded.rows.length === 0) return;
      setImportState(loaded);
      setImportHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [coveringApprovedSeg, firebaseSignedIn]);

  const importedOrders = useMemo(() => {
    if (isBlockedOlderSeg && !coveringApprovedSeg) {
      return [];
    }
    const { visibleRows } = filterRowsByHistoryWindow(importState.rows, 'seguradoras', {
      minDate: sixMonthWindow.minDate,
      approvedStart: coveringApprovedSeg?.periodStart,
      approvedEnd: coveringApprovedSeg?.periodEnd,
    });
    return adaptImportedRowsToInsurerOrders(visibleRows, {
      lastImportedAt: importState.lastImportedAt,
    });
  }, [
    coveringApprovedSeg?.periodEnd,
    coveringApprovedSeg?.periodStart,
    importState.lastImportedAt,
    importState.rows,
    isBlockedOlderSeg,
    sixMonthWindow.minDate,
  ]);

  const baseOrdersForSource = dataSource === 'import' ? importedOrders : orders;

  const activeOrders = useMemo(() => {
    const dedupedBase = deduplicateInsurerOrdersByOs(baseOrdersForSource);
    if (Object.keys(checklistsByDocId).length === 0) {
      return dedupedBase;
    }
    return dedupedBase.map((order) => {
      const checklistId = buildSeguradoraChecklistDocId(order);
      const remote = checklistsByDocId[checklistId];
      if (!remote) return order;
      const mergedChecklist = {
        ...(order.checklist || {}),
        ...(remote.checklist || {}),
      };
      const nextStatus = deriveOrderStatusWithChecklist(order.status, mergedChecklist);
      const nextUpdatedAt =
        remote.updatedAt && (!order.updated_at || remote.updatedAt > order.updated_at)
          ? remote.updatedAt
          : order.updated_at;
      return {
        ...order,
        checklist: mergedChecklist,
        vistoria_status: remote.vistoria_status || order.vistoria_status,
        status: nextStatus,
        updated_at: nextUpdatedAt,
        updated_by: remote.updatedByName || order.updated_by,
      };
    });
  }, [baseOrdersForSource, checklistsByDocId]);

  const loggedConsultantKey = isConsultant
    ? normalizeConsultantUsername(user.username || '')
    : '';

  const consultantScope = useMemo(() => {
    const matchedProfile = findMatchingStaffProfile(cloudStaffProfiles, {
      uid: auth.currentUser?.uid || undefined,
      email: auth.currentUser?.email || user.email,
      username: user.username,
      name: user.name,
    });
    return buildConsultantScope({
      role: user.role,
      microworkAliases: matchedProfile?.microworkAliases ?? user.microworkAliases ?? [],
      name: matchedProfile?.name || user.name,
      username: user.username,
      email: user.email,
    });
  }, [cloudStaffProfiles, user.email, user.microworkAliases, user.name, user.role, user.username]);

  const baseScopeOrders = useMemo(() => {
    if (!consultantScope.isRestricted) return activeOrders;
    if (!consultantScope.hasLink) return [];
    const byAliases = filterOrdersByConsultantScope(activeOrders, consultantScope);
    if (dataSource === 'import') return byAliases;
    if (byAliases.length > 0 || !loggedConsultantKey) return byAliases;
    return activeOrders.filter(
      (order) => normalizeConsultantUsername(order.consultant_username) === loggedConsultantKey
    );
  }, [activeOrders, consultantScope, dataSource, loggedConsultantKey]);

  // Escopo do período selecionado: garante consistência total entre KPIs, totais, filtros e lista
  const periodScopeOrders = useMemo(
    () =>
      filterInsurerOrders(baseScopeOrders, {
        search: '',
        status: 'ALL',
        insurerType: 'ALL',
        insurer: 'ALL',
        vistoriaStatus: 'ALL',
        consultant: 'ALL',
        openedDate: filterOpenedDate || 'ALL',
        openedDateFrom: filterDateFrom || 'ALL',
        openedDateTo: filterDateTo || 'ALL',
      }),
    [baseScopeOrders, filterDateFrom, filterDateTo, filterOpenedDate]
  );

  // Por padrão, NÃO exibe OS com status CONCLUÍDA (exceto quando "Mostrar concluídas" marcado ou filtro explícito = Concluída)
  const visibleScopeOrders = useMemo(() => {
    if (showCompleted || filterStatus === 'Concluída') return periodScopeOrders;
    return periodScopeOrders.filter((order) => order.status !== 'Concluída');
  }, [filterStatus, periodScopeOrders, showCompleted]);

  const effectiveConsultantFilter =
    isConsultant && dataSource !== 'import'
      ? loggedConsultantKey || 'ALL'
      : filterConsultant;

  const filteredWithoutStatusOrders = useMemo(
    () =>
      filterInsurerOrders(periodScopeOrders, {
        search,
        status: 'ALL',
        insurerType: filterInsurerType,
        insurer: filterInsurer,
        vistoriaStatus: filterVistoria,
        consultant: effectiveConsultantFilter,
        openedDate: filterOpenedDate || 'ALL',
        openedDateFrom: filterDateFrom || 'ALL',
        openedDateTo: filterDateTo || 'ALL',
      }),
    [
      effectiveConsultantFilter,
      filterDateFrom,
      filterDateTo,
      filterInsurer,
      filterInsurerType,
      filterOpenedDate,
      filterVistoria,
      periodScopeOrders,
      search,
    ]
  );

  const hiddenCompletedCount = useMemo(() => {
    if (showCompleted || filterStatus === 'Concluída') return 0;
    return filteredWithoutStatusOrders.filter((order) => order.status === 'Concluída').length;
  }, [filterStatus, filteredWithoutStatusOrders, showCompleted]);

  const filteredOrders = useMemo(
    () =>
      filterInsurerOrders(visibleScopeOrders, {
        search,
        status: filterStatus,
        insurerType: filterInsurerType,
        insurer: filterInsurer,
        vistoriaStatus: filterVistoria,
        consultant: effectiveConsultantFilter,
        openedDate: filterOpenedDate || 'ALL',
        openedDateFrom: filterDateFrom || 'ALL',
        openedDateTo: filterDateTo || 'ALL',
      }),
    [
      effectiveConsultantFilter,
      filterDateFrom,
      filterDateTo,
      filterInsurer,
      filterInsurerType,
      filterOpenedDate,
      filterStatus,
      filterVistoria,
      search,
      visibleScopeOrders,
    ]
  );

  // KPIs sempre refletem exatamente o mesmo período e filtros ativos da lista
  const kpis = useMemo(() => computeInsurerKpis(filteredOrders), [filteredOrders]);

  const ORDERS_PAGE_SIZE = 50;
  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PAGE_SIZE));
  const safeOrdersPage = Math.min(ordersPage, totalOrderPages);
  const pagedOrders = useMemo(() => {
    const start = (safeOrdersPage - 1) * ORDERS_PAGE_SIZE;
    return filteredOrders.slice(start, start + ORDERS_PAGE_SIZE);
  }, [filteredOrders, safeOrdersPage]);

  useEffect(() => {
    setOrdersPage(1);
  }, [
    search,
    filterStatus,
    showCompleted,
    filterInsurerType,
    filterInsurer,
    filterVistoria,
    filterConsultant,
    filterOpenedDate,
    filterDateFrom,
    filterDateTo,
    dataSource,
  ]);

  const filteredFinancialTotals = useMemo(
    () =>
      sumFinancialTotals(
        filteredOrders.map((order) => ({
          totalServico: order.total_servico,
          totalMercadoria: order.total_mercadoria,
          valorTotal: order.valor_total,
        }))
      ),
    [filteredOrders]
  );

  const consultantOnlyProfiles = useMemo(
    () => consultants.filter((c) => c.role !== 'gestor' && c.username !== 'rafaelsertao'),
    [consultants]
  );

  const importedConsultantOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const order of periodScopeOrders) {
      const label = (order.consultant_name || order.consultant_username || '').trim();
      if (!label) continue;
      const key = normalizeConsultantUsername(order.consultant_username || label);
      if (key && !map.has(key)) map.set(key, label);
    }
    return Array.from(map.entries())
      .map(([username, display_name]) => ({ username, display_name }))
      .sort((a, b) => a.display_name.localeCompare(b.display_name, 'pt-BR'));
  }, [periodScopeOrders]);

  const statusFilterOptions = useMemo(() => {
    const distinct = new Set<string>(INSURER_STATUS_OPTIONS);
    for (const o of periodScopeOrders) {
      if (o.status) distinct.add(o.status);
    }
    return Array.from(distinct);
  }, [periodScopeOrders]);

  const gestorProfiles = useMemo(
    () => consultants.filter((c) => c.role === 'gestor' || c.username === 'rafaelsertao'),
    [consultants]
  );

  const linkedInsurerKeys = useMemo(() => {
    const set = new Set<string>();
    for (const order of activeOrders) {
      const key = normalizeInsurerNameKey(order.insurer_name || '');
      if (key) set.add(key);
    }
    return set;
  }, [activeOrders]);

  // Fonte única de verdade: catálogo unificado salvo em Configurações / Firestore (34 padrão incl. Pro Motos + adições/edições/exclusões)
  const visibleCatalogInsurers = useMemo(() => {
    return insurers.filter((ins) => Boolean(ins.name && ins.name.trim()));
  }, [insurers]);

  const activeInsurers = useMemo(
    () => visibleCatalogInsurers.filter((i) => i.active),
    [visibleCatalogInsurers]
  );

  const groupedActiveInsurers = useMemo(() => {
    const associations = activeInsurers.filter(
      (i) => sanitizeInsurerEntityType(i.entity_type, i.name) === 'Associação'
    );
    const seguradoras = activeInsurers.filter(
      (i) => sanitizeInsurerEntityType(i.entity_type, i.name) === 'Seguradora'
    );
    return { associations, seguradoras };
  }, [activeInsurers]);

  const groupedFilterInsurers = useMemo(() => {
    if (dataSource === 'import') {
      const map = new Map<string, { id: string; name: string; entity_type: InsurerEntityType }>();
      for (const order of visibleScopeOrders) {
        const name = (order.insurer_name || '').trim();
        if (!name) continue;
        const key = normalizeInsurerNameKey(name);
        if (!key || map.has(key)) continue;
        map.set(key, {
          id: `imp-ins-${key}`,
          name,
          entity_type: sanitizeInsurerEntityType(order.insurer_type, name),
        });
      }
      const list = Array.from(map.values()).sort((a, b) =>
        a.name.localeCompare(b.name, 'pt-BR')
      );
      return {
        associations: list.filter((i) => i.entity_type === 'Associação'),
        seguradoras: list.filter((i) => i.entity_type === 'Seguradora'),
      };
    }

    const associations = visibleCatalogInsurers.filter(
      (i) => sanitizeInsurerEntityType(i.entity_type, i.name) === 'Associação'
    );
    const seguradoras = visibleCatalogInsurers.filter(
      (i) => sanitizeInsurerEntityType(i.entity_type, i.name) === 'Seguradora'
    );
    return { associations, seguradoras };
  }, [dataSource, visibleCatalogInsurers, visibleScopeOrders]);

  useEffect(() => {
    if (!insurerPickerOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (
        insurerPickerRef.current &&
        !insurerPickerRef.current.contains(ev.target as Node)
      ) {
        setInsurerPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [insurerPickerOpen]);

  const persistOrderMutation = useCallback(
    async (candidate: InsurerOrder, isNew: boolean) => {
      if (candidate.data_source === 'import' || candidate.id.startsWith('imp-seg-')) {
        onToast(
          'error',
          'Dados importados localmente (Excel/CSV) são somente leitura e nunca são enviados ao servidor ou nuvem.'
        );
        return { order: candidate, synced: false };
      }

      const nextOrders = [
        candidate,
        ...orders.filter((o) => o.id !== candidate.id),
      ].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));

      setDataSource('cloud');
      setOrders(nextOrders);
      persistLocalSnapshot(nextOrders, insurers, consultants);

      try {
        const endpoint = isNew
          ? '/api/seguradoras/orders'
          : `/api/seguradoras/orders/${encodeURIComponent(candidate.id)}`;
        const method = isNew ? 'POST' : 'PUT';
        const res = await adminFetch(endpoint, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(candidate),
        });
        if (!isJsonResponse(res)) {
          markStaticHostMode();
          setStaticMode(true);
          throw new Error('SERVER_UNAVAILABLE');
        }
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          order?: InsurerOrder;
          insurers?: InsurerCompany[];
          error?: string;
        };
        if (!res.ok || !data.order) {
          if (res.status >= 400 && res.status < 500) {
            throw new Error(data.error || 'Não foi possível salvar a OS.');
          }
          throw new Error('SERVER_UNAVAILABLE');
        }

        const saved = data.order;
        const nextInsurers = Array.isArray(data.insurers) ? data.insurers : insurers;
        if (Array.isArray(data.insurers)) {
          setInsurers(data.insurers);
        }
        setOrders((prev) => {
          const syncedList = [saved, ...prev.filter((o) => o.id !== saved.id)].sort((a, b) =>
            (b.updated_at || '').localeCompare(a.updated_at || '')
          );
          persistLocalSnapshot(syncedList, nextInsurers, consultants);
          return syncedList;
        });
        setLastSyncError(null);

        if (
          effectiveCloudConfig?.enabled &&
          effectiveCloudConfig.provider === 'firebase' &&
          canUseFirestoreClientSync()
        ) {
          void syncOrderToFirestore(saved).catch(() => {});
        }
        void upsertRodaleveSeguradorasOsViaSdk([saved], {
          cloudConfig: effectiveCloudConfig,
        }).catch(() => {});
        return { synced: true, order: saved };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg && msg !== 'SERVER_UNAVAILABLE' && !/fetch|network/i.test(msg)) {
          await fetchServerState({ quiet: true });
          throw err;
        }
        // Mesmo em modo estático, tenta persistir diretamente na tabela nativa `rodaleve_seguradoras_os` via SDK
        const sbDirect = await upsertRodaleveSeguradorasOsViaSdk([candidate], {
          cloudConfig: effectiveCloudConfig,
        }).catch(() => ({ ok: false, count: 0 }));
        if (sbDirect.ok) {
          setLastSyncError(null);
          return { synced: true, order: candidate };
        }
        const nextOutbox = enqueueSeguradorasOutboxItem({
          id: createClientOrderId(),
          type: 'upsert',
          order: candidate,
          queued_at: new Date().toISOString(),
        });
        setOutbox(nextOutbox);
        setLastSyncError('Alteração salva localmente aguardando reconexão.');
        return { synced: false, order: candidate };
      }
    },
    [consultants, effectiveCloudConfig, fetchServerState, insurers, orders, persistLocalSnapshot]
  );

  const openNewOrderModal = () => {
    const firstActiveConsultant = consultantOnlyProfiles.find((c) => c.active);
    const defaultConsultant = isConsultant
      ? { username: user.username || '', name: user.name }
      : firstActiveConsultant
        ? {
            username: firstActiveConsultant.username,
            name: firstActiveConsultant.display_name,
          }
        : { username: '', name: user.name };

    const firstEntity = activeInsurers[0] || insurers[0];
    setOrderForm({
      os_number: '',
      plate: '',
      opened_at: getTodayIsoDateLocal(),
      bike_model: '',
      customer_name: '',
      whatsapp: '',
      insurer_name: firstEntity?.name || 'Zeus Proteção Veicular',
      insurer_type: sanitizeInsurerEntityType(firstEntity?.entity_type, firstEntity?.name),
      consultant_username: defaultConsultant.username,
      consultant_name: defaultConsultant.name,
      status: 'Em Aberto',
      vistoria_status: 'Não necessária',
      notes: '',
    });
    setInsurerPickerOpen(false);
    setOrderModalOpen(true);
  };

  const openEditOrderModal = (order: InsurerOrder) => {
    setOrderForm({
      id: order.id,
      os_number: order.os_number,
      plate: order.plate,
      opened_at:
        sanitizeOpenedAtDate(order.opened_at, order.created_at) || getTodayIsoDateLocal(),
      bike_model: order.bike_model,
      customer_name: order.customer_name,
      whatsapp: order.whatsapp,
      insurer_name: order.insurer_name,
      insurer_type: sanitizeInsurerEntityType(order.insurer_type, order.insurer_name),
      consultant_username: order.consultant_username,
      consultant_name: order.consultant_name,
      status: order.status,
      vistoria_status: order.vistoria_status,
      notes: order.notes || '',
    });
    setInsurerPickerOpen(false);
    setOrderModalOpen(true);
  };

  const handleQuickRegisterInsurer = async (nameRaw: string, entityType: InsurerEntityType) => {
    const cleanName = nameRaw.trim();
    if (!cleanName) {
      onToast('error', 'Digite o nome da associação ou seguradora.');
      return;
    }
    setSavingQuickInsurer(true);
    try {
      const res = await adminFetch('/api/seguradoras/insurers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName, entity_type: entityType }),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticMode(true);
        throw new Error('SERVER_UNAVAILABLE');
      }
      const data = (await res.json().catch(() => ({}))) as {
        insurer?: InsurerCompany;
        insurers?: InsurerCompany[];
        created?: boolean;
        error?: string;
      };
      if (!res.ok || !data.insurer) {
        throw new Error(data.error || 'Falha ao cadastrar item.');
      }
      if (Array.isArray(data.insurers)) {
        setInsurers(data.insurers);
        persistLocalSnapshot(orders, data.insurers, consultants);
      }
      setOrderForm((f) => ({
        ...f,
        insurer_name: data.insurer!.name,
        insurer_type: data.insurer!.entity_type,
      }));
      setInsurerPickerOpen(false);
      onToast(
        'success',
        data.created
          ? `${data.insurer.entity_type} "${data.insurer.name}" cadastrada e selecionada!`
          : `${data.insurer.entity_type} "${data.insurer.name}" selecionada.`
      );
    } catch {
      // Fallback local caso offline
      const localItem: InsurerCompany = {
        id: `local-${Date.now().toString(36)}`,
        name: cleanName,
        entity_type: entityType,
        active: true,
        sort_order: entityType === 'Associação' ? 45 : 65,
      };
      const existsLocal = insurers.find(
        (i) => normalizeInsurerNameKey(i.name) === normalizeInsurerNameKey(cleanName)
      );
      if (!existsLocal) {
        const nextList = [...insurers, localItem];
        setInsurers(nextList);
        persistLocalSnapshot(orders, nextList, consultants);
      }
      setOrderForm((f) => ({
        ...f,
        insurer_name: existsLocal ? existsLocal.name : cleanName,
        insurer_type: existsLocal ? existsLocal.entity_type : entityType,
      }));
      setInsurerPickerOpen(false);
      onToast('success', `${entityType} "${cleanName}" selecionada (será salva ao sincronizar).`);
    } finally {
      setSavingQuickInsurer(false);
    }
  };

  const handleSaveOrderForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const osNum = normalizeOsNumber(orderForm.os_number);
    const plate = normalizePlate(orderForm.plate);
    const customer = orderForm.customer_name.trim();

    if (!osNum && !plate) {
      onToast('error', 'Informe ao menos o Nº da OS ou a Placa da moto.');
      return;
    }
    if (!customer) {
      onToast('error', 'Informe o nome do cliente.');
      return;
    }

    setSavingOrder(true);
    try {
      const nowIso = new Date().toISOString();
      const existing = orderForm.id ? orders.find((o) => o.id === orderForm.id) : undefined;
      const isNew = !existing;
      const resolvedConsultantUsername = isConsultant
        ? user.username || existing?.consultant_username || ''
        : orderForm.consultant_username;
      const matchedConsultant = consultants.find(
        (c) => c.username === resolvedConsultantUsername
      );
      const resolvedConsultantName = isConsultant
        ? user.name
        : matchedConsultant?.display_name || orderForm.consultant_name || user.name;

      const insurerCleanName = orderForm.insurer_name.trim() || 'Porto Seguro';
      const resolvedOpenedAt =
        sanitizeOpenedAtDate(orderForm.opened_at, existing?.created_at) ||
        getTodayIsoDateLocal();
      const candidate: InsurerOrder = {
        id: existing?.id || createClientOrderId(),
        os_number: osNum,
        plate,
        opened_at: resolvedOpenedAt,
        bike_model: orderForm.bike_model.trim(),
        customer_name: customer,
        whatsapp: orderForm.whatsapp.trim(),
        insurer_name: insurerCleanName,
        insurer_type: sanitizeInsurerEntityType(orderForm.insurer_type, insurerCleanName),
        consultant_username: resolvedConsultantUsername,
        consultant_name: resolvedConsultantName,
        status: orderForm.status,
        vistoria_status: orderForm.vistoria_status,
        notes: orderForm.notes.trim(),
        checklist: existing?.checklist || {},
        closed_at:
          orderForm.status === 'Fechado' || orderForm.status === 'Concluída'
            ? existing?.closed_at || nowIso
            : existing?.closed_at || '',
        created_at: existing?.created_at || nowIso,
        updated_at: nowIso,
        updated_by: user.name,
      };

      const result = await persistOrderMutation(candidate, isNew);
      setOrderModalOpen(false);
      setExpandedOrderIds((prev) => ({ ...prev, [result.order.id]: true }));
      onToast(
        'success',
        result.synced
          ? isNew
            ? 'OS de Seguradora criada e sincronizada.'
            : 'OS de Seguradora atualizada.'
          : 'OS salva localmente (será sincronizada ao reconectar).'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao salvar OS.');
    } finally {
      setSavingOrder(false);
    }
  };

  const persistChecklistToCloud = useCallback(
    async (updatedOrder: InsurerOrder): Promise<{ ok: boolean; error?: string }> => {
      if (!firebaseSignedIn || !auth.currentUser?.uid) {
        onToast('error', 'Faça login com Google para salvar o checklist na nuvem compartilhada.');
        return { ok: false, error: 'Login Google necessário.' };
      }

      const checklistId = buildSeguradoraChecklistDocId(updatedOrder);
      const prevRecord = checklistsByDocId[checklistId];
      const actorEmail = (auth.currentUser.email || user.email || '').trim().toLowerCase();
      const optimisticRecord: SeguradoraChecklistRecord = {
        checklistId,
        os_number: updatedOrder.os_number || 'S/N',
        plate: updatedOrder.plate || '',
        checklist: updatedOrder.checklist,
        vistoria_status: updatedOrder.vistoria_status,
        updatedByUid: auth.currentUser.uid,
        updatedByName: user.name,
        updatedByEmail: actorEmail,
        createdAt: prevRecord?.createdAt || updatedOrder.created_at || updatedOrder.updated_at,
        updatedAt: updatedOrder.updated_at,
      };

      setChecklistsByDocId((prev) => ({
        ...prev,
        [checklistId]: optimisticRecord,
      }));
      setSavingChecklistId(checklistId);

      try {
        const res = await saveSeguradoraChecklistUpdate({
          order: updatedOrder,
          checklist: updatedOrder.checklist,
          vistoria_status: updatedOrder.vistoria_status,
          actor: {
            uid: auth.currentUser.uid,
            name: user.name,
            email: actorEmail,
          },
        });

        if (!res.ok) {
          setChecklistsByDocId((prev) => {
            const copy = { ...prev };
            if (prevRecord) copy[checklistId] = prevRecord;
            else delete copy[checklistId];
            return copy;
          });
          onToast('error', res.error || 'Não foi possível salvar o checklist no Firebase.');
          return { ok: false, error: res.error };
        }

        if (res.record) {
          setChecklistsByDocId((prev) => ({
            ...prev,
            [checklistId]: res.record!,
          }));
        }

        if (updatedOrder.data_source !== 'import' && !isConsultant) {
          void persistOrderMutation(updatedOrder, false).catch(() => {});
        }
        return { ok: true };
      } finally {
        setSavingChecklistId((curr) => (curr === checklistId ? null : curr));
      }
    },
    [checklistsByDocId, firebaseSignedIn, isConsultant, onToast, persistOrderMutation, user.email, user.name]
  );

  const handleToggleChecklistStep = async (
    order: InsurerOrder,
    stepKey: InsurerChecklistStepKey,
    nextChecked: boolean
  ) => {
    const actorUid = auth.currentUser?.uid || '';
    const actorEmail = (auth.currentUser?.email || user.email || '').trim().toLowerCase();
    const updatedBase = toggleInsurerChecklistStep(order, stepKey, nextChecked, user.name);
    const updated: InsurerOrder = {
      ...updatedBase,
      checklist: {
        ...updatedBase.checklist,
        [stepKey]: {
          ...updatedBase.checklist[stepKey]!,
          ...(nextChecked && actorUid ? { completed_by_uid: actorUid } : {}),
          ...(nextChecked && actorEmail ? { completed_by_email: actorEmail } : {}),
        },
      },
    };
    try {
      const result = await persistChecklistToCloud(updated);
      if (!result.ok) return;
      if (areAllChecklistStepsCompleted(updated.checklist) && updated.status === 'Concluída') {
        onToast(
          'success',
          'Todas as 8 etapas concluídas! Veículo entregue e OS marcada como Concluída na nuvem.'
        );
      } else if (stepKey === 'cliente_avisado_pagamento_retirada' && nextChecked) {
        onToast(
          'success',
          'Etapa 7 concluída e OS fechada automaticamente no checklist compartilhado!'
        );
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Falha ao atualizar etapa.');
    }
  };

  const handleInlineVistoriaChange = async (
    order: InsurerOrder,
    nextVistoria: VistoriaComplementarStatus
  ) => {
    const updated: InsurerOrder = {
      ...order,
      vistoria_status: nextVistoria,
      updated_at: new Date().toISOString(),
      updated_by: user.name,
    };
    try {
      const result = await persistChecklistToCloud(updated);
      if (!result.ok) return;
      onToast(
        'success',
        `Vistoria complementar atualizada para "${nextVistoria}" e salva na nuvem.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao atualizar vistoria.');
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast('success', `${label} copiado para a área de transferência!`);
    } catch {
      onToast('error', 'Não foi possível copiar automaticamente.');
    }
  };

  const handleTriggerStep7WhatsApp = async (order: InsurerOrder) => {
    const actorUid = auth.currentUser?.uid || '';
    const actorEmail = (auth.currentUser?.email || user.email || '').trim().toLowerCase();
    const updatedBase = toggleInsurerChecklistStep(
      order,
      'cliente_avisado_pagamento_retirada',
      true,
      user.name
    );
    const updated: InsurerOrder = {
      ...updatedBase,
      checklist: {
        ...updatedBase.checklist,
        cliente_avisado_pagamento_retirada: {
          ...updatedBase.checklist.cliente_avisado_pagamento_retirada!,
          ...(actorUid ? { completed_by_uid: actorUid } : {}),
          ...(actorEmail ? { completed_by_email: actorEmail } : {}),
        },
      },
    };
    try {
      const result = await persistChecklistToCloud(updated);
      if (result.ok) {
        onToast('success', 'Etapa 7 marcada como concluída e OS fechada na nuvem.');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Falha ao concluir etapa 7.');
    }
  };

  const handleConfirmDeleteOrder = async () => {
    if (!orderToDelete) return;
    const target = orderToDelete;
    setOrderToDelete(null);

    if (target.data_source === 'import' || target.id.startsWith('imp-seg-')) {
      onToast(
        'error',
        'OS vinda da importação local Excel/CSV. Use o botão "Limpar" na seção de importação para remover os dados importados.'
      );
      return;
    }

    const prevOrders = orders;
    const nextOrders = orders.filter((o) => o.id !== target.id);
    setOrders(nextOrders);
    persistLocalSnapshot(nextOrders, insurers, consultants);

    try {
      const res = await adminFetch(`/api/seguradoras/orders/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticMode(true);
        throw new Error('SERVER_UNAVAILABLE');
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.status >= 400 && res.status < 500) {
          setOrders(prevOrders);
          persistLocalSnapshot(prevOrders, insurers, consultants);
          onToast('error', data.error || 'Sem permissão para excluir esta OS.');
          return;
        }
        throw new Error('SERVER_UNAVAILABLE');
      }
      if (
        effectiveCloudConfig?.enabled &&
        effectiveCloudConfig.provider === 'firebase' &&
        canUseFirestoreClientSync()
      ) {
        void deleteOrderFromFirestore(target.id).catch(() => {});
      }
      void deleteRodaleveSeguradorasOsViaSdk(target.id, {
        cloudConfig: effectiveCloudConfig,
      }).catch(() => {});
      onToast('success', 'OS de seguradora removida.');
    } catch {
      const sbDel = await deleteRodaleveSeguradorasOsViaSdk(target.id, {
        cloudConfig: effectiveCloudConfig,
      }).catch(() => ({ ok: false }));
      if (sbDel.ok) {
        onToast('success', 'OS de seguradora removida no Supabase.');
        return;
      }
      const nextOutbox = enqueueSeguradorasOutboxItem({
        id: createClientOrderId(),
        type: 'delete',
        order_id: target.id,
        queued_at: new Date().toISOString(),
      });
      setOutbox(nextOutbox);
      onToast('success', 'Exclusão registrada localmente (será sincronizada ao reconectar).');
    }
  };

  const handleExportOrdersJson = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      exported_by: user.name,
      insurers,
      orders,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const stamp = new Date().toISOString().slice(0, 10);
    a.download = `rodaleve-seguradoras-os-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast('success', `${orders.length} OS exportadas em JSON com histórico das etapas.`);
  };

  const handleSelectMergeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as unknown;

      const isObterDadosObject = Boolean(
        parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          Array.isArray((parsed as { Data?: unknown[] }).Data)
      );
      const isObterDadosArray =
        Array.isArray(parsed) &&
        parsed.some(
          (row) =>
            row &&
            typeof row === 'object' &&
            ('N_eee__aaa_O_bbb_S_bbb_' in (row as Record<string, unknown>) ||
              'Tipo_aaa_O_bbb_S_bbb_' in (row as Record<string, unknown>) ||
              'Valor_aaa_Total' in (row as Record<string, unknown>))
        );

      if (isObterDadosObject || isObterDadosArray) {
        const rawRows = isObterDadosObject
          ? (parsed as { Data: unknown[] }).Data
          : (parsed as unknown[]);
        if (rawRows.length === 0) {
          onToast(
            'error',
            'Arquivo ObterDados vazio (Data: []). Nenhum dado existente foi sobrescrito.'
          );
          return;
        }

        const { parseObterDadosSeguradoras } = await import('../../utils/microworkObterDados');
        const normalizedRows = parseObterDadosSeguradoras({ Data: rawRows });
        let candidates: unknown[] = normalizedRows
          .map((item) => {
            const osNum = normalizeOsNumber(item.numeroOs);
            const plateNorm = normalizePlate(item.placa);
            if (!osNum && !plateNorm) return null;
            const insurerName = item.seguradora || item.tipo || 'Seguradora (MicroWork)';
            const extraParts: string[] = [];
            if (item.chassi) extraParts.push(`Chassi: ${item.chassi}`);
            if (item.diasOficina > 0) extraParts.push(`Dias oficina: ${item.diasOficina}`);
            if (item.valorTotal > 0) {
              extraParts.push(`Total: R$ ${item.valorTotal.toFixed(2).replace('.', ',')}`);
            }
            const nowIso = new Date().toISOString();
            return {
              id: osNum ? `mw-os-${osNum}` : `mw-pl-${plateNorm}`,
              os_number: osNum,
              plate: plateNorm,
              bike_model: item.modelo,
              customer_name: item.cliente,
              whatsapp: '',
              insurer_name: insurerName,
              insurer_type: sanitizeInsurerEntityType(undefined, insurerName),
              consultant_name: item.consultor,
              status: 'Em Aberto' as const,
              vistoria_status: 'Não necessária' as const,
              notes: extraParts.join(' · '),
              opened_at: sanitizeOpenedAtDate(item.emissao, nowIso.slice(0, 10)),
              created_at: nowIso,
              updated_at: nowIso,
              updated_by: 'MicroWork ObterDados',
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        // Tenta persistir o snapshot no backend (/api/mw/seguradoras POST) sem expor tokens/cookies
        try {
          const snapRes = await adminFetch('/api/mw/seguradoras', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ payload: { Data: rawRows } }),
          });
          if (isJsonResponse(snapRes) && snapRes.ok) {
            const snapJson = (await snapRes.json().catch(() => null)) as {
              seguradorasCandidates?: unknown[];
            } | null;
            if (
              Array.isArray(snapJson?.seguradorasCandidates) &&
              snapJson!.seguradorasCandidates!.length > 0
            ) {
              candidates = snapJson!.seguradorasCandidates!;
            }
          }
        } catch {
          // Segue com normalização local mesmo sem backend
        }

        if (candidates.length === 0) {
          onToast(
            'error',
            'O arquivo ObterDados não possui OS/placas válidas para importar.'
          );
          return;
        }

        const preview = mergeImportedInsurerOrders(orders, candidates);
        setPendingMergePreview({
          fileName: file.name,
          incomingOrders: candidates,
          preview,
        });
        return;
      }

      const incomingOrders = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { orders?: unknown[] }).orders)
          ? (parsed as { orders: unknown[] }).orders
          : null;

      if (!incomingOrders) {
        onToast(
          'error',
          'Arquivo JSON inválido. Esperado uma lista de OS, objeto com "orders" ou retorno ObterDados com "Data".'
        );
        return;
      }

      const preview = mergeImportedInsurerOrders(orders, incomingOrders);
      setPendingMergePreview({
        fileName: file.name,
        incomingOrders,
        preview,
      });
    } catch {
      onToast('error', 'Não foi possível ler o arquivo JSON selecionado.');
    }
  };

  const handleConfirmMergeImport = async () => {
    if (!pendingMergePreview) return;
    setMergingOrders(true);
    try {
      const res = await adminFetch('/api/seguradoras/orders/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orders: pendingMergePreview.incomingOrders }),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticMode(true);
        throw new Error('SERVER_UNAVAILABLE');
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.status >= 400 && res.status < 500) {
          throw new Error(data.error || 'Erro ao mesclar OS.');
        }
        throw new Error('SERVER_UNAVAILABLE');
      }
      const result = (await res.json()) as MergeInsurerOrdersResult;
      setDataSource('cloud');
      setOrders(result.mergedOrders);
      persistLocalSnapshot(result.mergedOrders, insurers, consultants);
      if (effectiveCloudConfig?.enabled) {
        if (effectiveCloudConfig.provider === 'firebase' && canUseFirestoreClientSync()) {
          for (const mergedOrder of result.mergedOrders) {
            void syncOrderToFirestore(mergedOrder).catch(() => {});
          }
        } else if (effectiveCloudConfig.provider === 'supabase') {
          void upsertSupabaseSeguradorasOrders(effectiveCloudConfig, result.mergedOrders);
        }
      }
      void upsertRodaleveSeguradorasOsViaSdk(result.mergedOrders, {
        cloudConfig: effectiveCloudConfig,
      }).catch(() => {});
      setPendingMergePreview(null);
      onToast(
        'success',
        `Mesclagem concluída: ${result.addedCount} nova(s), ${result.updatedCount} atualizada(s)${
          result.skippedOtherConsultants > 0
            ? `, ${result.skippedOtherConsultants} protegida(s) de outro consultor.`
            : '.'
        }`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && msg !== 'SERVER_UNAVAILABLE' && !/fetch|network/i.test(msg)) {
        onToast('error', msg);
      } else {
        // Mesclagem local de contingência caso offline
        const localMerge = pendingMergePreview.preview;
        setDataSource('cloud');
        setOrders(localMerge.mergedOrders);
        persistLocalSnapshot(localMerge.mergedOrders, insurers, consultants);
        let nextOutbox = loadSeguradorasOutbox();
        for (const item of localMerge.mergedOrders) {
          nextOutbox = enqueueSeguradorasOutboxItem({
            id: createClientOrderId(),
            type: 'upsert',
            order: item,
            queued_at: new Date().toISOString(),
          });
        }
        setOutbox(nextOutbox);
        setPendingMergePreview(null);
        onToast(
          'success',
          `Mesclagem aplicada offline (${localMerge.addedCount} novas, ${localMerge.updatedCount} atualizadas). Será sincronizada ao reconectar.`
        );
      }
    } finally {
      setMergingOrders(false);
    }
  };

  // Admin: CRUD de Seguradoras & Associações (com contingência offline)
  const handleSaveInsurer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = insurerName.trim();
    if (!cleanName) {
      onToast('error', 'Informe o nome da associação ou seguradora.');
      return;
    }
    const existingItem = editingInsurerId ? insurers.find((i) => i.id === editingInsurerId) : null;
    const nowIso = new Date().toISOString();
    const slugId =
      editingInsurerId ||
      cleanName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') ||
      `seg-${Date.now().toString(36)}`;
    const localCandidate: InsurerCompany = {
      id: slugId,
      name: cleanName,
      entity_type: insurerEntityType,
      phone: insurerPhone.trim(),
      notes: insurerNotes.trim(),
      active: existingItem ? existingItem.active : true,
      sort_order: existingItem?.sort_order ?? (insurerEntityType === 'Associação' ? 40 : 60),
      created_at: existingItem?.created_at || nowIso,
      updated_at: nowIso,
    };

    setSavingInsurer(true);
    try {
      // Caminho primário: salva diretamente no Firestore para refletir em Configurações, Logos e Termo em qualquer dispositivo
      if (canUseFirestoreClientSync()) {
        await syncInsurerToFirestore(localCandidate, { deleted: false });
        const nextList = [
          ...insurers.filter((i) => i.id !== localCandidate.id),
          localCandidate,
        ].sort((a, b) => {
          if (a.entity_type !== b.entity_type) {
            return a.entity_type === 'Associação' ? -1 : 1;
          }
          return a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR');
        });
        setInsurers(nextList);
        persistLocalSnapshot(orders, nextList, consultants);
        setEditingInsurerId(null);
        setInsurerName('');
        setInsurerPhone('');
        setInsurerNotes('');
        onToast('success', `${insurerEntityType} salva na nuvem (reflete em Logos e Termo)!`);
        return;
      }

      const res = await adminFetch('/api/admin/seguradoras/insurers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingInsurerId || undefined,
          name: cleanName,
          entity_type: insurerEntityType,
          phone: insurerPhone.trim(),
          notes: insurerNotes.trim(),
          active: existingItem ? existingItem.active : true,
        }),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticMode(true);
        throw new Error('SERVER_UNAVAILABLE');
      }
      const data = (await res.json().catch(() => ({}))) as {
        insurer?: InsurerCompany;
        insurers?: InsurerCompany[];
        error?: string;
      };
      if (!res.ok || !data.insurers) {
        if (res.status >= 400 && res.status < 500) {
          throw new Error(data.error || 'Falha ao salvar associação ou seguradora.');
        }
        throw new Error('SERVER_UNAVAILABLE');
      }
      setInsurers(data.insurers);
      persistLocalSnapshot(orders, data.insurers, consultants);
      setEditingInsurerId(null);
      setInsurerName('');
      setInsurerPhone('');
      setInsurerNotes('');
      onToast('success', `${insurerEntityType} salva com sucesso.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && msg !== 'SERVER_UNAVAILABLE' && !/fetch|network/i.test(msg)) {
        onToast('error', msg);
      } else {
        const nextList = [
          ...insurers.filter((i) => i.id !== localCandidate.id),
          localCandidate,
        ].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR'));
        setInsurers(nextList);
        persistLocalSnapshot(orders, nextList, consultants);
        const nextOutbox = enqueueSeguradorasOutboxItem({
          id: createClientOrderId(),
          type: 'insurer_upsert',
          insurer: localCandidate,
          queued_at: nowIso,
        });
        setOutbox(nextOutbox);
        setLastSyncError('Alteração de cadastro salva localmente aguardando reconexão.');
        setEditingInsurerId(null);
        setInsurerName('');
        setInsurerPhone('');
        setInsurerNotes('');
        onToast('success', `${insurerEntityType} salva localmente (faça login com Google para sincronizar na nuvem).`);
      }
    } finally {
      setSavingInsurer(false);
    }
  };

  const handleToggleInsurerActive = async (insurer: InsurerCompany) => {
    const toggled: InsurerCompany = {
      ...insurer,
      active: !insurer.active,
      updated_at: new Date().toISOString(),
    };
    try {
      if (canUseFirestoreClientSync()) {
        await syncInsurerToFirestore(toggled, { deleted: false });
        const nextList = insurers.map((i) => (i.id === insurer.id ? toggled : i));
        setInsurers(nextList);
        persistLocalSnapshot(orders, nextList, consultants);
        onToast('success', `${toggled.name} marcada como ${toggled.active ? 'ativa' : 'inativa'} na nuvem.`);
        return;
      }

      const res = await adminFetch('/api/admin/seguradoras/insurers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toggled),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticMode(true);
        throw new Error('SERVER_UNAVAILABLE');
      }
      const data = (await res.json().catch(() => ({}))) as {
        insurer?: InsurerCompany;
        insurers?: InsurerCompany[];
        error?: string;
      };
      if (!res.ok || !data.insurers) {
        if (res.status >= 400 && res.status < 500) {
          throw new Error(data.error || 'Erro ao alterar status.');
        }
        throw new Error('SERVER_UNAVAILABLE');
      }
      setInsurers(data.insurers);
      persistLocalSnapshot(orders, data.insurers, consultants);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && msg !== 'SERVER_UNAVAILABLE' && !/fetch|network/i.test(msg)) {
        onToast('error', msg);
        return;
      }
      const nextList = insurers.map((i) => (i.id === insurer.id ? toggled : i));
      setInsurers(nextList);
      persistLocalSnapshot(orders, nextList, consultants);
      const nextOutbox = enqueueSeguradorasOutboxItem({
        id: createClientOrderId(),
        type: 'insurer_upsert',
        insurer: toggled,
        queued_at: new Date().toISOString(),
      });
      setOutbox(nextOutbox);
      setLastSyncError('Alteração salva localmente aguardando reconexão.');
      onToast('success', 'Status alterado localmente (faça login com Google para sincronizar na nuvem).');
    }
  };

  const handleDeleteInsurer = async (id: string) => {
    const prevInsurers = insurers;
    const target = insurers.find((i) => i.id === id);
    const isSeedItem = DEFAULT_INSURERS_SEED.some((s) => s.id === id);
    const nextList = insurers.filter((i) => i.id !== id);
    setInsurers(nextList);
    persistLocalSnapshot(orders, nextList, consultants);

    try {
      if (canUseFirestoreClientSync()) {
        await deleteInsurerFromFirestore(
          target || { id, name: id, entity_type: 'Seguradora', sort_order: 999 },
          isSeedItem
        );
        onToast('success', 'Seguradora/Associação removida na nuvem.');
        return;
      }

      const res = await adminFetch(`/api/admin/seguradoras/insurers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticMode(true);
        throw new Error('SERVER_UNAVAILABLE');
      }
      const data = (await res.json().catch(() => ({}))) as {
        insurers?: InsurerCompany[];
        error?: string;
      };
      if (!res.ok || !data.insurers) {
        if (res.status >= 400 && res.status < 500) {
          setInsurers(prevInsurers);
          persistLocalSnapshot(orders, prevInsurers, consultants);
          throw new Error(data.error || 'Erro ao remover seguradora.');
        }
        throw new Error('SERVER_UNAVAILABLE');
      }
      setInsurers(data.insurers);
      persistLocalSnapshot(orders, data.insurers, consultants);
      if (effectiveCloudConfig?.enabled && effectiveCloudConfig.provider === 'supabase') {
        void deleteSupabaseInsurer(effectiveCloudConfig, id);
      }
      onToast('success', 'Seguradora removida.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && msg !== 'SERVER_UNAVAILABLE' && !/fetch|network/i.test(msg)) {
        setInsurers(prevInsurers);
        persistLocalSnapshot(orders, prevInsurers, consultants);
        onToast('error', msg);
        return;
      }
      const nextOutbox = enqueueSeguradorasOutboxItem({
        id: createClientOrderId(),
        type: 'insurer_delete',
        insurer_id: id,
        queued_at: new Date().toISOString(),
      });
      setOutbox(nextOutbox);
      onToast('success', 'Exclusão salva localmente (faça login com Google para sincronizar na nuvem).');
    }
  };

  const handleAdminConsultantPassword = async (
    username: string,
    opts: { resetToDefault?: boolean }
  ) => {
    const newPass = consultantPasswordDrafts[username] || '';
    if (!opts.resetToDefault && newPass.trim().length < 6) {
      onToast('error', 'Digite uma nova senha com pelo menos 6 caracteres para definir.');
      return;
    }
    setBusyConsultantAction(username);
    try {
      const res = await adminFetch(
        `/api/seguradoras/consultants/${encodeURIComponent(username)}/password`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            opts.resetToDefault
              ? { reset_to_default: true }
              : { new_password: newPass.trim() }
          ),
        }
      );
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticMode(true);
        const staticRes = await resetStaticStaffPassword(username, {
          resetToDefault: opts.resetToDefault,
          newPassword: newPass.trim(),
        });
        if (!staticRes.ok || !staticRes.consultant) {
          throw new Error(staticRes.error || 'Falha ao atualizar senha do consultor.');
        }
        const nextConsultants = consultants.map((c) =>
          c.username === username ? staticRes.consultant! : c
        );
        setConsultants(nextConsultants);
        persistLocalSnapshot(orders, insurers, nextConsultants);
        setConsultantPasswordDrafts((prev) => ({ ...prev, [username]: '' }));
        if (opts.resetToDefault) {
          const matchedCloud = findMatchingStaffProfile(cloudStaffProfiles, {
            username: staticRes.consultant.username,
            name: staticRes.consultant.display_name,
          });
          if (matchedCloud?.email) {
            try {
              await sendStaffPasswordReset(matchedCloud.email);
              onToast(
                'success',
                `Link seguro de redefinição enviado para o e-mail de ${staticRes.consultant.display_name}.`
              );
              return;
            } catch {
              // segue com confirmação segura sem expor senha
            }
          }
        }
        onToast(
          'success',
          opts.resetToDefault
            ? `Redefinição de senha solicitada para ${staticRes.consultant.display_name}. Nenhuma senha é exibida na tela por segurança.`
            : `Nova senha de ${staticRes.consultant.display_name} salva localmente! Já vale no próximo login.`
        );
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        consultant?: ConsultantProfile;
        error?: string;
      };
      if (!res.ok || !data.consultant) {
        throw new Error(data.error || 'Falha ao atualizar senha do consultor.');
      }
      const nextConsultants = consultants.map((c) =>
        c.username === username ? data.consultant! : c
      );
      setConsultants(nextConsultants);
      persistLocalSnapshot(orders, insurers, nextConsultants);
      setConsultantPasswordDrafts((prev) => ({ ...prev, [username]: '' }));
      onToast(
        'success',
        opts.resetToDefault
          ? `Senha de ${data.consultant.display_name} redefinida com segurança. Nenhuma senha é exibida na tela.`
          : `Nova senha de ${data.consultant.display_name} salva com sucesso! Já vale no próximo login.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao atualizar consultor.');
    } finally {
      setBusyConsultantAction(null);
    }
  };

  const handleToggleConsultantActive = async (profile: ConsultantProfile) => {
    setBusyConsultantAction(profile.username);
    try {
      const res = await adminFetch(
        `/api/admin/seguradoras/consultants/${encodeURIComponent(profile.username)}/active`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active: !profile.active }),
        }
      );
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticMode(true);
        const updated = updateStaticStaffProfile(profile.username, { active: !profile.active });
        if (!updated) {
          throw new Error('Consultor não encontrado no modo local.');
        }
        const nextConsultants = consultants.map((c) =>
          c.username === profile.username ? updated.consultant : c
        );
        setConsultants(nextConsultants);
        persistLocalSnapshot(orders, insurers, nextConsultants);
        onToast(
          'success',
          `${updated.consultant.display_name} ${updated.consultant.active ? 'ativado(a)' : 'desativado(a)'} localmente.`
        );
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        consultant?: ConsultantProfile;
        error?: string;
      };
      if (!res.ok || !data.consultant) {
        throw new Error(data.error || 'Erro ao alterar acesso do consultor.');
      }
      const nextConsultants = consultants.map((c) =>
        c.username === profile.username ? data.consultant! : c
      );
      setConsultants(nextConsultants);
      persistLocalSnapshot(orders, insurers, nextConsultants);
      onToast(
        'success',
        `${data.consultant.display_name} ${data.consultant.active ? 'ativado(a)' : 'desativado(a)'}.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao alterar status.');
    } finally {
      setBusyConsultantAction(null);
    }
  };

  const handleSyncFromMicroWorkAgent = async () => {
    setDataSource('cloud');
    setSyncingMicroWork(true);
    try {
      const res = await adminFetch('/api/mw/seguradoras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        setStaticMode(true);
        onToast(
          'error',
          'Modo estático ativo (sem servidor backend). A sincronização via agente MicroWork exige o servidor em rede/IP autorizado.'
        );
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        source?: string;
        fetchedAt?: string;
        seguradorasCandidates?: unknown[];
        snapshot?: {
          fetchedAt?: string;
          seguradorasCandidates?: unknown[];
        } | null;
        networkBlocked?: boolean;
        rayId?: string;
        error?: string;
      };

      const liveCandidates = Array.isArray(data.seguradorasCandidates)
        ? data.seguradorasCandidates
        : [];
      const snapshotCandidates = Array.isArray(data.snapshot?.seguradorasCandidates)
        ? data.snapshot!.seguradorasCandidates!
        : [];

      const incoming = data.ok ? liveCandidates : snapshotCandidates;
      const usedSnapshotFallback = !data.ok && snapshotCandidates.length > 0;

      if (!data.ok && !usedSnapshotFallback) {
        if (data.code === 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK' || data.networkBlocked) {
          onToast(
            'error',
            `Bloqueio de rede/IP Cloudflare/WAF na MicroWork${data.rayId ? ` (Ray ID ${data.rayId})` : ''}. Execute o agente em rede autorizada.`
          );
        } else {
          onToast(
            'error',
            data.error || `Falha ao sincronizar OS de Seguradoras via MicroWork (HTTP ${res.status}).`
          );
        }
        return;
      }

      if (incoming.length === 0) {
        onToast('success', 'Agente MicroWork consultado: nenhuma OS nova de seguradora no período.');
        return;
      }

      const mergeRes = await adminFetch('/api/seguradoras/orders/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orders: incoming }),
      });

      let mergedResult: MergeInsurerOrdersResult;
      if (isJsonResponse(mergeRes) && mergeRes.ok) {
        mergedResult = (await mergeRes.json()) as MergeInsurerOrdersResult;
      } else {
        mergedResult = mergeImportedInsurerOrders(orders, incoming);
      }

      setOrders(mergedResult.mergedOrders);
      persistLocalSnapshot(mergedResult.mergedOrders, insurers, consultants);
      void upsertRodaleveSeguradorasOsViaSdk(mergedResult.mergedOrders, {
        cloudConfig: effectiveCloudConfig,
      }).catch(() => {});

      const prefix = usedSnapshotFallback
        ? data.code === 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK'
          ? 'Bloqueio Cloudflare/IP detectado — último snapshot válido aplicado: '
          : data.code === 'MICROWORK_EMPTY_RESULT'
            ? 'MicroWork retornou lista vazia — último snapshot válido aplicado: '
            : 'MicroWork indisponível — último snapshot válido aplicado: '
        : 'MicroWork sincronizado: ';

      onToast(
        'success',
        `${prefix}${mergedResult.addedCount} nova(s) e ${mergedResult.updatedCount} atualizada(s).`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Erro de rede ao consultar agente MicroWork.'
      );
    } finally {
      setSyncingMicroWork(false);
    }
  };

  const hasActiveFilters =
    Boolean(search.trim()) ||
    filterStatus !== 'ALL' ||
    filterInsurerType !== 'ALL' ||
    filterInsurer !== 'ALL' ||
    filterVistoria !== 'ALL' ||
    Boolean(filterOpenedDate) ||
    Boolean(filterDateFrom) ||
    Boolean(filterDateTo) ||
    ((!isConsultant || dataSource === 'import') && filterConsultant !== 'ALL');

  const modelSuggestions = useMemo(
    () => models.map((m) => m.name).filter(Boolean),
    [models]
  );

  const pickerFilteredOptions = useMemo(() => {
    const q = normalizeInsurerNameKey(orderForm.insurer_name);
    const list = activeInsurers.filter((item) => {
      if (!q) return true;
      return normalizeInsurerNameKey(item.name).includes(q);
    });
    return {
      associations: list.filter(
        (i) => sanitizeInsurerEntityType(i.entity_type, i.name) === 'Associação'
      ),
      seguradoras: list.filter(
        (i) => sanitizeInsurerEntityType(i.entity_type, i.name) === 'Seguradora'
      ),
      exactMatch: insurers.some(
        (i) => normalizeInsurerNameKey(i.name) === normalizeInsurerNameKey(orderForm.insurer_name)
      ),
    };
  }, [activeInsurers, insurers, orderForm.insurer_name]);

  const settingsCatalogStats = useMemo(() => {
    const assocCount = visibleCatalogInsurers.filter(
      (i) => sanitizeInsurerEntityType(i.entity_type, i.name) === 'Associação'
    ).length;
    const segCount = visibleCatalogInsurers.filter(
      (i) => sanitizeInsurerEntityType(i.entity_type, i.name) === 'Seguradora'
    ).length;
    const visibleList = visibleCatalogInsurers.filter((i) => {
      if (settingsTypeFilter === 'ALL') return true;
      return sanitizeInsurerEntityType(i.entity_type, i.name) === settingsTypeFilter;
    });
    return { assocCount, segCount, visibleList, totalCount: visibleCatalogInsurers.length };
  }, [visibleCatalogInsurers, settingsTypeFilter]);

  return (
    <div className="space-y-5">
      {/* Cabeçalho Glass Board + Indicador de Nuvem + Ações */}
      <div className="glass-card rounded-2xl border p-5">
        <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold text-ink">
                Seguradoras &amp; Associações · Controle de OS
              </h1>
              <span className="glass-pill inline-flex items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-3 text-xs font-bold text-ink">
                {user.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={user.name}
                    className="h-5 w-5 rounded-full border border-border/80 object-cover"
                  />
                ) : (
                  <UserCheck className="h-3.5 w-3.5 text-brand-text" />
                )}
                {user.name}
                <span className="text-[11px] font-semibold text-ink-muted">
                  ({isGestor ? 'Gestor' : isConsultant ? 'Consultor' : 'Administrador'})
                </span>
              </span>

              {/* Indicador claro e honesto de fonte / nuvem */}
              {dataSource === 'import' ? (
                !firebaseSignedIn || importState.cloudSyncStatus === 'not_authenticated' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/70 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-800 dark:border-amber-700/60 dark:text-amber-300">
                    <CloudOff className="h-3.5 w-3.5" />
                    Login Firebase necessário
                  </span>
                ) : !importHydrated || importState.cloudSyncStatus === 'syncing' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/70 bg-sky-500/10 px-3 py-1 text-xs font-bold text-sky-800 dark:border-sky-700/60 dark:text-sky-300">
                    <Cloud className="h-3.5 w-3.5" />
                    {importState.cloudSyncStatus === 'syncing' ? 'Enviando para o Firebase...' : 'Sincronizando...'}
                  </span>
                ) : importState.cloudSyncStatus === 'pending' ? (
                  <span
                    title={importState.cloudSyncError || undefined}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/70 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-800 dark:border-amber-700/60 dark:text-amber-300"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Pendente de sincronização
                  </span>
                ) : importState.cloudSyncStatus === 'error' ? (
                  <span
                    title={importState.cloudSyncError || undefined}
                    className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft px-3 py-1 text-xs font-bold text-brand-text"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Erro ao sincronizar
                  </span>
                ) : importState.rows.length > 0 || importState.lastImportedAt ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/70 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-700/60 dark:text-emerald-300">
                    <Cloud className="h-3.5 w-3.5" />
                    Salvo no Firebase (Nuvem)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-neutral px-3 py-1 text-xs font-bold text-ink-muted">
                    <Cloud className="h-3.5 w-3.5" />
                    Aguardando importação
                  </span>
                )
              ) : (
                <span
                  title={cloudStatus.detail}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                    cloudStatus.tone === 'connected'
                      ? 'border-emerald-300/70 bg-emerald-500/10 text-emerald-700 dark:border-emerald-700/60 dark:text-emerald-300'
                      : cloudStatus.tone === 'error'
                        ? 'border-brand/40 bg-brand-soft text-brand-text'
                        : 'border-amber-300/70 bg-amber-500/10 text-amber-800 dark:border-amber-700/60 dark:text-amber-300'
                  }`}
                >
                  {cloudStatus.tone === 'connected' ? (
                    <Cloud className="h-3.5 w-3.5" />
                  ) : cloudStatus.tone === 'warning' && cloudStatus.syncedToCloud ? (
                    <Cloud className="h-3.5 w-3.5" />
                  ) : (
                    <CloudOff className="h-3.5 w-3.5" />
                  )}
                  {cloudStatus.label}
                  {outbox.length > 0 && (
                    <span className="ml-1 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] tabular-nums">
                      {outbox.length} pendente(s)
                    </span>
                  )}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-ink-muted">
              {dataSource === 'import' ? (
                isConsultant ? (
                  <>
                    Acompanhamento de Ordens de Serviço de Seguradoras e Associações.
                    {importState.lastImportedAt && (
                      <span className="ml-2 font-mono text-[11px] opacity-80">
                        · Última atualização na nuvem: {formatDateTimePt(importState.lastImportedAt)}
                        {importState.importedByName ? ` (${importState.importedByName})` : ''}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    Fonte: Planilha Excel/CSV compartilhada no Firebase (sem chamadas automáticas à API MicroWork).
                    {importState.lastImportedAt ? (
                      <span className="ml-2 font-mono text-[11px] opacity-80">
                        · Última atualização na nuvem: {formatDateTimePt(importState.lastImportedAt)}
                        {importState.importedByName ? ` (${importState.importedByName})` : ''}
                      </span>
                    ) : firebaseSignedIn ? (
                      <span className="ml-2 text-[11px] opacity-80">
                        · Nenhuma planilha importada na nuvem ainda
                      </span>
                    ) : null}
                  </>
                )
              ) : (
                <>
                  {cloudStatus.detail}
                  {cloudStatus.lastTestedAt ? (
                    <span className="ml-2 font-mono text-[11px] opacity-80">
                      · Verificado: {formatDateTimePt(cloudStatus.lastTestedAt)}
                    </span>
                  ) : null}
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isConsultant && dataSource === 'cloud' && (
              <button
                type="button"
                onClick={() => {
                  setDataSource('import');
                  setLastSyncError(null);
                }}
                className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-300/70 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:border-emerald-700/60 dark:text-emerald-300"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Voltar p/ Importação
              </button>
            )}

            {!isConsultant && (
              <>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => {
                    setDataSource('cloud');
                    void flushOutbox().then(() => fetchServerState());
                  }}
                  className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  Sincronizar
                </button>

                <button
                  type="button"
                  onClick={() => void handleSyncFromMicroWorkAgent()}
                  disabled={syncingMicroWork}
                  title="Buscar OS de seguradoras manualmente via API MicroWork (/api/mw/seguradoras)"
                  className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text disabled:opacity-50"
                >
                  <Cloud className={`h-3.5 w-3.5 text-brand-text ${syncingMicroWork ? 'animate-pulse' : ''}`} />
                  {syncingMicroWork ? 'Buscando API...' : 'Buscar via API MicroWork'}
                </button>

                <button
                  type="button"
                  onClick={handleExportOrdersJson}
                  className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text"
                >
                  <Download className="h-3.5 w-3.5 text-brand-text" />
                  Exportar OS (JSON)
                </button>

                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleSelectMergeFile}
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text"
                >
                  <Upload className="h-3.5 w-3.5 text-ink-muted" />
                  Mesclar / Importar OS
                </button>
              </>
            )}

            {canEditOwnProfile && (
              <button
                type="button"
                onClick={() => (onOpenProfile ? onOpenProfile() : setLocalProfileOpen(true))}
                className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text"
              >
                {user.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={user.name}
                    className="h-4 w-4 rounded-full object-cover"
                  />
                ) : (
                  <User className="h-3.5 w-3.5 text-brand-text" />
                )}
                Meu Perfil
              </button>
            )}

            {isGestor && (
              <button
                type="button"
                onClick={() => setGestorPasswordsOpen(true)}
                className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text"
              >
                <KeyRound className="h-3.5 w-3.5 text-brand-text" />
                Senhas dos Consultores
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text"
              >
                <Settings className="h-3.5 w-3.5 text-brand-text" />
                Config. Seguradoras &amp; Associações
              </button>
            )}

            {!isConsultant && (
              <button
                type="button"
                onClick={() => setLogosModalOpen(true)}
                className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text"
              >
                <Building2 className="h-3.5 w-3.5 text-brand-text" />
                Logos
              </button>
            )}

            {!isConsultant && (
              <button
                type="button"
                onClick={() => setEquipeOpen(true)}
                className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text"
              >
                <Users className="h-3.5 w-3.5 text-brand-text" />
                Equipe Autorizada
              </button>
            )}

            {!isConsultant && (
              <button
                type="button"
                onClick={openNewOrderModal}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand shadow-sm transition-colors hover:bg-brand-hover"
              >
                <Plus className="h-4 w-4" />
                Nova OS (Seg. / Assoc.)
              </button>
            )}
          </div>
        </div>
      </div>

      <StaffFirebaseAuthCard
        variant="glass"
        currentUser={user}
        onAuthResolved={(resolvedUser) => {
          setFirebaseSignedIn(true);
          onUserUpdated?.(resolvedUser);
          reloadSharedImport();
        }}
      />

      <OfflineSyncQueueBanner
        entityTypes={[
          'internal_import',
          'seguradoras_checklist',
          'seguradoras_release_term',
          'seguradora_logo',
          'insurer_binding',
          'internal_config',
          'staff_profile',
          'staff_invite',
        ]}
        isGestorOrAdmin={isAdmin || isGestor}
        onRetryAll={() => syncPendingSeguradorasQueue({ force: true })}
        onRetryItem={(item) => syncPendingSeguradorasQueue({ force: true, onlyId: item.id })}
      />

      {consultantScope.isRestricted && !consultantScope.hasLink && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950"
        >
          {consultantScope.warningMessage}
        </div>
      )}

      <LocalExcelImportSection
        tabKey="seguradoras"
        variant="glass"
        externalState={importState}
        externalHydrated={importHydrated}
        defaultTableExpanded={false}
        canImport={true}
        canManageImport={isAdmin || isGestor}
        canClearBase={isAdmin || isGestor}
        firebaseAuthenticated={firebaseSignedIn}
        onGoogleLoginSuccess={reloadSharedImport}
        currentUser={
          user
            ? {
                uid: auth.currentUser?.uid || String(user.id),
                name: user.name,
                email: user.email,
                role: user.role,
              }
            : undefined
        }
        onStateChange={handleImportStateChange}
      />

      {dataSource === 'import' && (
        <HistoryWindowBanner
          tabKey="seguradoras"
          tabLabel="Seguradoras"
          dateBasisLabel="Emissão"
          windowMinDate={sixMonthWindow.minDate}
          windowMaxDate={sixMonthWindow.maxDate}
          requestedStart={isBlockedOlderSeg ? requestedSegStart : null}
          requestedEnd={isBlockedOlderSeg ? requestedSegEnd : null}
          isBlockedOlderRequest={isBlockedOlderSeg}
          isGestorOrAdmin={isAdmin || isGestor}
          currentUser={{
            uid: auth.currentUser?.uid || String(user.id),
            name: user.name,
            email: user.email,
            role: user.role,
          }}
          requests={historyRequests}
          variant="glass"
          onResetToSixMonths={() => {
            const defaultRange = getCurrentMonthRangeSaoPaulo();
            setFilterOpenedDate('');
            setFilterDateFrom(defaultRange.dateFrom);
            setFilterDateTo(defaultRange.dateTo);
          }}
          onApprovedRangeSelected={(start, end) => {
            void loadSharedTabImportState('seguradoras', {
              windowMinDate: start,
              windowMaxDate: end,
            }).then((loaded) => {
              setImportState(loaded);
              setImportHydrated(true);
            });
          }}
        />
      )}

      {/* 5 Cards de Resumo KPI (tabular-nums) */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <div className="glass-card rounded-2xl border p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              OS em Aberto
            </span>
            <Wrench className="h-4 w-4 text-brand-text" />
          </div>
          <p className="mt-2 font-display text-3xl font-extrabold text-ink tabular-nums">
            {kpis.openCount}
          </p>
          <p className="mt-1 text-[11px] text-ink-muted">
            Em atendimento ou aguardando peças/etapas
          </p>
        </div>

        <div className="glass-card rounded-2xl border p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              OS Pendentes
            </span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 font-display text-3xl font-extrabold text-ink tabular-nums">
            {kpis.pendingCount}
          </p>
          <p className="mt-1 text-[11px] text-ink-muted">
            Aguardando aprovação, resposta ou complemento
          </p>
        </div>

        <div className="glass-card rounded-2xl border p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              Vistoria Complementar
            </span>
            <FileSearch className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <div>
              <span className="font-display text-2xl font-extrabold text-amber-600 dark:text-amber-300 tabular-nums">
                {kpis.vistoriaSolicitadaCount}
              </span>
              <span className="ml-1 text-[11px] font-semibold text-ink-muted">
                Solicitada(s)
              </span>
            </div>
            <span className="text-border">·</span>
            <div>
              <span className="font-display text-2xl font-extrabold text-emerald-600 dark:text-emerald-300 tabular-nums">
                {kpis.vistoriaAutorizadaCount}
              </span>
              <span className="ml-1 text-[11px] font-semibold text-ink-muted">
                Autorizada(s)
              </span>
            </div>
          </div>
          <p className="mt-1 text-[11px] text-ink-muted tabular-nums">
            {kpis.vistoriaAguardandoSolicitacaoCount} aguardando solicitação ·{' '}
            {kpis.vistoriaNegadaCount} negada(s)
          </p>
        </div>

        <div className="glass-card rounded-2xl border p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              OS Fechadas
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 font-display text-3xl font-extrabold text-ink tabular-nums">
            {kpis.closedCount}
          </p>
          <p className="mt-1 text-[11px] text-ink-muted tabular-nums">
            Prontas para pagamento/retirada
          </p>
        </div>

        <div className="glass-card rounded-2xl border p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              OS Concluídas
            </span>
            <ShieldCheck className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2 font-display text-3xl font-extrabold text-sky-700 dark:text-sky-300 tabular-nums">
            {kpis.completedCount}
          </p>
          <p className="mt-1 text-[11px] text-ink-muted tabular-nums">
            {hiddenCompletedCount > 0
              ? `Ocultas por padrão (${hiddenCompletedCount} no histórico)`
              : `8/8 etapas · de ${kpis.total} OS no painel`}
          </p>
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="glass-card rounded-2xl border p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por placa, chassi, nº OS, cliente, moto, seguradora ou consultor..."
              className="w-full rounded-xl border border-border bg-card py-2 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => {
                setFilterOpenedDate('');
                setFilterDateFrom(e.target.value);
              }}
              aria-label="Data inicial"
              title="Data inicial do período"
              className="min-w-0 flex-1 rounded-xl border border-border bg-card px-2.5 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
            />
            <span className="text-[11px] font-semibold text-ink-muted">até</span>
            <input
              type="date"
              value={filterDateTo}
              onChange={(e) => {
                setFilterOpenedDate('');
                setFilterDateTo(e.target.value);
              }}
              aria-label="Data final"
              title="Data final do período"
              className="min-w-0 flex-1 rounded-xl border border-border bg-card px-2.5 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
            />
          </div>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            aria-label="Filtrar por status"
            className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
          >
            <option value="ALL">Todos os status</option>
            {statusFilterOptions.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={filterInsurerType}
            onChange={(e) => {
              setFilterInsurerType(e.target.value);
              setFilterInsurer('ALL');
            }}
            aria-label="Filtrar por tipo Associação ou Seguradora"
            className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
          >
            <option value="ALL">Tipo: Associação / Seguradora</option>
            {INSURER_ENTITY_TYPE_OPTIONS.map((tp) => (
              <option key={tp} value={tp}>
                {tp}
              </option>
            ))}
          </select>

          <select
            value={filterInsurer}
            onChange={(e) => setFilterInsurer(e.target.value)}
            aria-label="Filtrar por associação ou seguradora"
            className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
          >
            <option value="ALL">Todas as empresas</option>
            {(filterInsurerType === 'ALL' || filterInsurerType === 'Associação') &&
              groupedFilterInsurers.associations.length > 0 && (
                <optgroup label="Associações (Vitória da Conquista & Região)">
                  {groupedFilterInsurers.associations.map((ins) => (
                    <option key={ins.id} value={ins.name}>
                      {ins.name}
                    </option>
                  ))}
                </optgroup>
              )}
            {(filterInsurerType === 'ALL' || filterInsurerType === 'Seguradora') &&
              groupedFilterInsurers.seguradoras.length > 0 && (
                <optgroup label="Seguradoras">
                  {groupedFilterInsurers.seguradoras.map((ins) => (
                    <option key={ins.id} value={ins.name}>
                      {ins.name}
                    </option>
                  ))}
                </optgroup>
              )}
          </select>

          <select
            value={filterVistoria}
            onChange={(e) => setFilterVistoria(e.target.value)}
            aria-label="Filtrar por vistoria complementar"
            className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
          >
            <option value="ALL">Vistoria complementar (todas)</option>
            {VISTORIA_STATUS_OPTIONS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          {isConsultant && dataSource !== 'import' ? (
            <select
              value={user.username || ''}
              disabled
              aria-label="Consultor conectado"
              title="Exibindo somente as OS sob sua responsabilidade"
              className="cursor-not-allowed rounded-xl border border-border bg-surface-neutral px-3 py-2 text-xs font-bold text-ink opacity-90 focus:outline-none"
            >
              <option value={user.username || ''}>{user.name}</option>
            </select>
          ) : (
            <select
              value={filterConsultant}
              onChange={(e) => setFilterConsultant(e.target.value)}
              aria-label="Filtrar por consultor"
              className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
            >
              <option value="ALL">Todos os consultores</option>
              {(dataSource === 'import' ? importedConsultantOptions : consultantOnlyProfiles).map(
                (c) => (
                  <option key={c.username} value={c.username}>
                    {c.display_name}
                  </option>
                )
              )}
            </select>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-4">
            <span className="tabular-nums">
              Exibindo <strong>{filteredOrders.length}</strong> de{' '}
              <strong>{visibleScopeOrders.length}</strong> OS
              {filterDateFrom || filterDateTo
                ? ` · Período: ${filterDateFrom ? formatDatePtBr(filterDateFrom) : 'início'} a ${filterDateTo ? formatDatePtBr(filterDateTo) : 'hoje'}`
                : filterOpenedDate
                  ? ` · Emissão: ${formatDatePtBr(filterOpenedDate)}`
                  : ' · Últimos 6 meses'}
              {hiddenCompletedCount > 0
                ? ` (${hiddenCompletedCount} concluída(s) oculta(s))`
                : ''}
            </span>

            <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-ink transition-colors hover:border-brand/40">
              <input
                type="checkbox"
                checked={showCompleted}
                onChange={(e) => setShowCompleted(e.target.checked)}
                className="h-3.5 w-3.5 cursor-pointer accent-[#C8102E]"
              />
              <span>Mostrar concluídas</span>
            </label>
          </div>
          {hasActiveFilters && (
            <div className="flex items-center gap-3">
              {(filterDateFrom || filterDateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterDateFrom(sixMonthWindow.minDate);
                    setFilterDateTo(sixMonthWindow.maxDate);
                    setFilterOpenedDate('');
                  }}
                  className="cursor-pointer font-semibold text-ink-muted hover:text-ink hover:underline"
                >
                  Últimos 6 meses
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const defaultRange = getCurrentMonthRangeSaoPaulo();
                  setSearch('');
                  setFilterOpenedDate('');
                  setFilterDateFrom(defaultRange.dateFrom);
                  setFilterDateTo(defaultRange.dateTo);
                  setFilterStatus('ALL');
                  setFilterInsurerType('ALL');
                  setFilterInsurer('ALL');
                  setFilterVistoria('ALL');
                  if (!isConsultant || dataSource === 'import') {
                    setFilterConsultant('ALL');
                  }
                }}
                className="cursor-pointer font-semibold text-brand-text hover:underline"
              >
                Limpar filtros (Mês atual)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Lista de OS de Seguradoras */}
      {loading && visibleScopeOrders.length === 0 ? (
        <div className="glass-card rounded-2xl border py-12 text-center text-sm text-ink-muted">
          Carregando Ordens de Serviço de Seguradoras...
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="glass-card rounded-2xl border p-10 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-brand-text/70" />
          <h3 className="mt-3 font-display text-base font-bold text-ink">
            {dataSource === 'import' && importState.rows.length === 0
              ? 'Nenhuma planilha importada ainda'
              : 'Nenhuma OS de seguradora encontrada'}
          </h3>
          <p className="mt-1 text-xs text-ink-muted">
            {hasActiveFilters
              ? 'Ajuste os filtros acima para visualizar outros atendimentos.'
              : dataSource === 'import' && importState.rows.length === 0
                ? isConsultant
                  ? 'Nenhuma Ordem de Serviço disponível no momento. Aguarde a atualização pelo Gestor ou Administrador.'
                  : 'Clique em "Importar Excel/CSV" acima para enviar as ordens de seguradoras ao Firebase compartilhado (sem depender da API MicroWork).'
                : `Clique em "+ Nova OS (Seg. / Assoc.)" para iniciar o acompanhamento das ${INSURER_CHECKLIST_STEPS.length} etapas.`}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {pagedOrders.map((order) => {
            const completedCount = countCompletedSteps(order.checklist);
            const isExpanded = Boolean(expandedOrderIds[order.id]);
            const canDelete =
              !isConsultant ||
              !order.consultant_username ||
              order.consultant_username === user.username;
            const groupText = buildGroupWhatsAppText(order);
            const customerMessage = buildCustomerPickupWhatsAppMessage(order);
            const customerWaUrl = buildWhatsAppUrl(order.whatsapp, customerMessage);

            return (
              <div
                key={order.id}
                className="glass-card overflow-hidden rounded-2xl border transition-all"
              >
                {/* Resumo do Card */}
                <div className="p-4 sm:p-5">
                  <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg border border-border bg-surface px-2.5 py-0.5 font-mono text-xs font-extrabold text-ink tabular-nums">
                          OS {order.os_number || 'S/N'}
                        </span>
                        {order.plate && (
                          <span className="rounded-lg border border-border bg-surface-neutral px-2.5 py-0.5 font-mono text-xs font-bold uppercase text-ink">
                            {order.plate}
                          </span>
                        )}
                        {order.chassi && (
                          <span className="rounded-lg border border-border bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-ink-muted">
                            Chassi: {order.chassi}
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getStatusBadgeClass(
                            order.status
                          )}`}
                        >
                          {order.status}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getVistoriaBadgeClass(
                            order.vistoria_status
                          )}`}
                        >
                          Vistoria: {order.vistoria_status}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <span className="font-bold text-ink">{order.customer_name}</span>
                        {order.bike_model && (
                          <span className="text-ink-muted">{order.bike_model}</span>
                        )}
                        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                          <Building2 className="h-3.5 w-3.5 text-brand-text" />
                          <span>{order.insurer_name}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getEntityTypeBadgeClass(
                              sanitizeInsurerEntityType(order.insurer_type, order.insurer_name)
                            )}`}
                          >
                            {sanitizeInsurerEntityType(order.insurer_type, order.insurer_name)}
                          </span>
                        </span>
                        {(() => {
                          const matchedConsultantProfile = consultants.find(
                            (c) =>
                              normalizeConsultantUsername(c.username) ===
                              normalizeConsultantUsername(order.consultant_username)
                          );
                          const consultantAvatar =
                            matchedConsultantProfile?.avatar_url ||
                            (user.username &&
                            normalizeConsultantUsername(user.username) ===
                              normalizeConsultantUsername(order.consultant_username)
                              ? user.avatar_url
                              : '');
                          return (
                            <span className="inline-flex items-center gap-1.5 text-ink-muted">
                              {consultantAvatar ? (
                                <img
                                  src={consultantAvatar}
                                  alt={order.consultant_name || order.consultant_username}
                                  className="h-4 w-4 rounded-full border border-border/80 object-cover"
                                />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5" />
                              )}
                              Consultor:{' '}
                              <strong className="text-ink">
                                {order.consultant_name ||
                                  order.consultant_username ||
                                  'Não definido'}
                              </strong>
                            </span>
                          );
                        })()}
                        {order.whatsapp && (
                          <span className="font-mono text-[11px] text-ink-muted">
                            WhatsApp: {order.whatsapp}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Calendar className="h-3 w-3 text-brand-text" />
                          Abertura:{' '}
                          <strong className="text-ink">
                            {formatDatePtBr(order.opened_at || order.created_at)}
                          </strong>
                        </span>
                        <span className="tabular-nums">
                          Etapas:{' '}
                          <strong className="text-ink">
                            {completedCount}/{INSURER_CHECKLIST_STEPS.length}
                          </strong>
                        </span>
                        <span>
                          Atualizado em {formatDateTimePt(order.updated_at)}
                          {order.updated_by ? ` por ${order.updated_by}` : ''}
                        </span>
                      </div>

                      {(typeof order.total_servico === 'number' ||
                        typeof order.total_mercadoria === 'number' ||
                        typeof order.valor_total === 'number') && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                          {typeof order.total_servico === 'number' && (
                            <span className="rounded-lg border border-border bg-surface px-2 py-0.5 text-ink-muted">
                              Serviço:{' '}
                              <strong className="text-ink">
                                {formatCurrencyBRL(order.total_servico)}
                              </strong>
                            </span>
                          )}
                          {typeof order.total_mercadoria === 'number' && (
                            <span className="rounded-lg border border-border bg-surface px-2 py-0.5 text-ink-muted">
                              Mercadoria:{' '}
                              <strong className="text-ink">
                                {formatCurrencyBRL(order.total_mercadoria)}
                              </strong>
                            </span>
                          )}
                          {typeof order.valor_total === 'number' && (
                            <span className="rounded-lg border border-emerald-300/70 bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-800 dark:border-emerald-700/60 dark:text-emerald-300">
                              Total: {formatCurrencyBRL(order.valor_total)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Barra compacta de 8 etapas */}
                      <div
                        className="mr-1 hidden items-center gap-1 sm:flex"
                        aria-label={`${completedCount} de ${INSURER_CHECKLIST_STEPS.length} etapas concluídas`}
                      >
                        {INSURER_CHECKLIST_STEPS.map((st) => {
                          const done = Boolean(order.checklist?.[st.key]?.completed);
                          return (
                            <span
                              key={st.key}
                              title={`${st.number}. ${st.title}`}
                              className={`h-2.5 w-4 rounded-full transition-colors ${
                                done ? 'bg-emerald-500' : 'bg-border'
                              }`}
                            />
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => setReleaseTermOrder(order)}
                        title="Gerar Termo de Liberação desta O.S."
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-ink transition-colors hover:border-brand/50 hover:text-brand-text"
                      >
                        <FileSearch className="h-3.5 w-3.5" />
                        Termo de Liberação
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOrderIds((prev) => ({
                            ...prev,
                            [order.id]: !prev[order.id],
                          }))
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-ink transition-colors hover:border-brand/50 hover:text-brand-text"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5 text-brand-text" />
                        {isExpanded
                          ? 'Ocultar Checklist'
                          : `Checklist (${completedCount}/${INSURER_CHECKLIST_STEPS.length})`}
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {!isConsultant && order.data_source !== 'import' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditOrderModal(order)}
                            title="Editar dados da OS"
                            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface-neutral"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </button>

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setOrderToDelete(order)}
                              title="Excluir OS"
                              aria-label={`Excluir OS ${order.os_number || order.plate}`}
                              className="inline-flex cursor-pointer items-center rounded-xl border border-border bg-card p-1.5 text-ink-muted hover:border-brand/40 hover:bg-brand-soft hover:text-brand-text"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Checklist Interativo de 8 Etapas */}
                {isExpanded && (
                  <div className="border-t border-border/70 bg-surface/50 p-4 sm:p-5">
                    {order.notes && (
                      <div className="mb-4 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs text-ink-muted">
                        <strong className="text-ink">Observações:</strong> {order.notes}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2.5">
                      {INSURER_CHECKLIST_STEPS.map((step) => {
                        const state = order.checklist?.[step.key];
                        const checked = Boolean(state?.completed);

                        return (
                          <div
                            key={step.key}
                            className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors md:flex-row md:items-center ${
                              checked
                                ? 'border-emerald-300/60 bg-emerald-500/5'
                                : 'border-border bg-card/85'
                            }`}
                          >
                            <label className="flex flex-1 cursor-pointer items-start gap-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={savingChecklistId === buildSeguradoraChecklistDocId(order)}
                                onChange={(e) =>
                                  void handleToggleChecklistStep(order, step.key, e.target.checked)
                                }
                                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-brand disabled:opacity-50"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-ink">
                                    {step.number}. {step.title}
                                  </span>
                                  {checked && state?.completed_by && (() => {
                                    const actorProfile = findMatchingStaffProfile(cloudStaffProfiles, {
                                      name: state.completed_by,
                                      username: state.completed_by,
                                    });
                                    return (
                                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                                        {actorProfile?.photoDataUrl && (
                                          <img
                                            src={actorProfile.photoDataUrl}
                                            alt={actorProfile.name || state.completed_by}
                                            className="h-4 w-4 rounded-full border border-emerald-300/70 object-cover"
                                          />
                                        )}
                                        <span>
                                          Concluído por {actorProfile?.name || state.completed_by} em{' '}
                                          {formatDateTimePt(state.completed_at)}
                                        </span>
                                      </span>
                                    );
                                  })()}
                                </div>
                                <p className="mt-0.5 text-[11px] text-ink-muted">
                                  {step.description}
                                </p>
                              </div>
                            </label>

                            {/* Ações específicas por etapa */}
                            {step.key === 'moto_chegou_foto_grupo' && (
                              <button
                                type="button"
                                onClick={() => void handleCopyText(groupText, 'Texto para o grupo')}
                                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand/50 hover:text-brand-text md:self-center"
                              >
                                <Copy className="h-3.5 w-3.5 text-brand-text" />
                                Copiar texto para grupo WhatsApp
                              </button>
                            )}

                            {step.key === 'conferencia_aprovacao_vistoria' && (
                              <div className="flex shrink-0 flex-col gap-1 sm:flex-row sm:items-center">
                                <span className="text-[11px] font-semibold text-ink-muted">
                                  Vistoria complementar:
                                </span>
                                <select
                                  value={order.vistoria_status}
                                  disabled={savingChecklistId === buildSeguradoraChecklistDocId(order)}
                                  onChange={(e) =>
                                    void handleInlineVistoriaChange(
                                      order,
                                      e.target.value as VistoriaComplementarStatus
                                    )
                                  }
                                  className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink focus:border-brand focus:outline-none disabled:opacity-50"
                                >
                                  {VISTORIA_STATUS_OPTIONS.map((v) => (
                                    <option key={v} value={v}>
                                      {v}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}

                            {step.key === 'cliente_avisado_pagamento_retirada' && (
                              <div className="flex shrink-0 flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyText(
                                      customerMessage,
                                      'Mensagem de pagamento/retirada'
                                    )
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-neutral"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                  Copiar aviso
                                </button>
                                <a
                                  href={customerWaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => void handleTriggerStep7WhatsApp(order)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-700"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  Avisar cliente no WhatsApp
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                            )}

                            {step.key === 'veiculo_entregue' && checked && (
                              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-sky-300/70 bg-sky-500/10 px-3 py-1.5 text-[11px] font-bold text-sky-800 dark:text-sky-200">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Entrega confirmada por {state?.completed_by || user.name} em{' '}
                                {formatDateTimePt(state?.completed_at)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {totalOrderPages > 1 && (
            <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs text-ink-muted">
              <span className="tabular-nums">
                Página <strong>{safeOrdersPage}</strong> de <strong>{totalOrderPages}</strong> ·{' '}
                exibindo {(safeOrdersPage - 1) * ORDERS_PAGE_SIZE + 1}–
                {Math.min(safeOrdersPage * ORDERS_PAGE_SIZE, filteredOrders.length)} de{' '}
                {filteredOrders.length} OS
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeOrdersPage <= 1}
                  onClick={() => setOrdersPage((p) => Math.max(1, p - 1))}
                  className="cursor-pointer rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={safeOrdersPage >= totalOrderPages}
                  onClick={() => setOrdersPage((p) => Math.min(totalOrderPages, p + 1))}
                  className="cursor-pointer rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}

          {(dataSource === 'import' ||
            filteredFinancialTotals.totalServico > 0 ||
            filteredFinancialTotals.totalMercadoria > 0 ||
            filteredFinancialTotals.valorTotal > 0) && (
            <div className="glass-card flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center">
              <div className="text-xs text-ink-muted">
                <strong className="text-ink">Totais financeiros (visão filtrada)</strong>
                <span className="ml-2 tabular-nums">
                  {filteredOrders.length} OS listada(s)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                <span className="text-ink-muted">
                  Total Serviço:{' '}
                  <strong className="text-ink">
                    {formatCurrencyBRL(filteredFinancialTotals.totalServico)}
                  </strong>
                </span>
                <span className="text-ink-muted">
                  Total Mercadoria:{' '}
                  <strong className="text-ink">
                    {formatCurrencyBRL(filteredFinancialTotals.totalMercadoria)}
                  </strong>
                </span>
                <span className="rounded-xl border border-emerald-300/70 bg-emerald-500/10 px-3 py-1 font-bold text-emerald-800 dark:border-emerald-700/60 dark:text-emerald-300">
                  Valor Total: {formatCurrencyBRL(filteredFinancialTotals.valorTotal)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Criar / Editar OS de Seguradora */}
      {orderModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          onClick={() => !savingOrder && setOrderModalOpen(false)}
        >
          <div
            className="glass-card max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <h3 className="font-display text-lg font-bold text-ink">
                {orderForm.id
                  ? 'Editar OS · Seguradora / Associação'
                  : 'Nova OS · Seguradora / Associação'}
              </h3>
              <button
                type="button"
                disabled={savingOrder}
                onClick={() => setOrderModalOpen(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-neutral hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveOrderForm(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-ink">Nº da OS</label>
                  <input
                    type="text"
                    value={orderForm.os_number}
                    onChange={(e) =>
                      setOrderForm((f) => ({ ...f, os_number: e.target.value }))
                    }
                    placeholder="Ex.: 48219"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink">Placa</label>
                  <input
                    type="text"
                    value={orderForm.plate}
                    onChange={(e) =>
                      setOrderForm((f) => ({ ...f, plate: e.target.value.toUpperCase() }))
                    }
                    placeholder="Ex.: ABC1D23"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs uppercase text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink">
                    Data de Abertura da OS *
                  </label>
                  <input
                    type="date"
                    required
                    value={orderForm.opened_at}
                    onChange={(e) =>
                      setOrderForm((f) => ({ ...f, opened_at: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              {/* Seletor com busca rápida + cadastro dinâmico de Associação ou Seguradora */}
              <div ref={insurerPickerRef} className="relative rounded-xl border border-border bg-surface p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-ink">
                    Associação ou Seguradora *
                  </label>
                  <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
                    {INSURER_ENTITY_TYPE_OPTIONS.map((tp) => {
                      const activeType = orderForm.insurer_type === tp;
                      return (
                        <button
                          key={tp}
                          type="button"
                          onClick={() =>
                            setOrderForm((f) => ({ ...f, insurer_type: tp }))
                          }
                          className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                            activeType
                              ? tp === 'Associação'
                                ? 'bg-sky-600 text-white'
                                : 'bg-brand text-on-brand'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {tp}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="relative mt-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="text"
                    value={orderForm.insurer_name}
                    onFocus={() => setInsurerPickerOpen(true)}
                    onChange={(e) => {
                      const val = e.target.value;
                      const exact = insurers.find(
                        (i) => normalizeInsurerNameKey(i.name) === normalizeInsurerNameKey(val)
                      );
                      setOrderForm((f) => ({
                        ...f,
                        insurer_name: val,
                        insurer_type: exact ? exact.entity_type : f.insurer_type,
                      }));
                      setInsurerPickerOpen(true);
                    }}
                    placeholder="Buscar na lista ou digitar nova associação / seguradora..."
                    className="w-full rounded-xl border border-border bg-card py-2 pl-9 pr-24 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setInsurerPickerOpen((o) => !o)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
                  >
                    {insurerPickerOpen ? 'Fechar' : 'Ver lista'}
                  </button>
                </div>

                {orderForm.insurer_name.trim() && !pickerFilteredOptions.exactMatch && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand/30 bg-brand-soft/60 px-3 py-2 text-[11px]">
                    <span className="text-ink">
                      Nova empresa: <strong>{orderForm.insurer_name.trim()}</strong> ({orderForm.insurer_type})
                    </span>
                    <button
                      type="button"
                      disabled={savingQuickInsurer}
                      onClick={() =>
                        void handleQuickRegisterInsurer(
                          orderForm.insurer_name,
                          orderForm.insurer_type
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-[11px] font-bold text-on-brand hover:bg-brand-hover disabled:opacity-60"
                    >
                      <Plus className="h-3 w-3" />
                      {savingQuickInsurer
                        ? 'Salvando...'
                        : `Cadastrar como ${orderForm.insurer_type}`}
                    </button>
                  </div>
                )}

                {insurerPickerOpen && (
                  <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-border bg-card p-2 shadow-lg">
                    {pickerFilteredOptions.associations.length === 0 &&
                    pickerFilteredOptions.seguradoras.length === 0 ? (
                      <p className="px-2 py-2 text-[11px] text-ink-muted">
                        Nenhum cadastro encontrado para "{orderForm.insurer_name}". Use o botão acima ou salve a OS para cadastrar automaticamente.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {pickerFilteredOptions.associations.length > 0 && (
                          <div>
                            <p className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                              Associações (Vitória da Conquista &amp; Região)
                            </p>
                            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                              {pickerFilteredOptions.associations.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => {
                                    setOrderForm((f) => ({
                                      ...f,
                                      insurer_name: item.name,
                                      insurer_type: 'Associação',
                                    }));
                                    setInsurerPickerOpen(false);
                                  }}
                                  className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                    normalizeInsurerNameKey(orderForm.insurer_name) ===
                                    normalizeInsurerNameKey(item.name)
                                      ? 'bg-sky-500/15 font-bold text-sky-700 dark:text-sky-300'
                                      : 'text-ink hover:bg-surface-neutral'
                                  }`}
                                >
                                  <span className="truncate">{item.name}</span>
                                  <span className="ml-2 shrink-0 text-[10px] font-semibold text-sky-600 dark:text-sky-300">
                                    Assoc.
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {pickerFilteredOptions.seguradoras.length > 0 && (
                          <div>
                            <p className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                              Seguradoras
                            </p>
                            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                              {pickerFilteredOptions.seguradoras.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => {
                                    setOrderForm((f) => ({
                                      ...f,
                                      insurer_name: item.name,
                                      insurer_type: 'Seguradora',
                                    }));
                                    setInsurerPickerOpen(false);
                                  }}
                                  className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                    normalizeInsurerNameKey(orderForm.insurer_name) ===
                                    normalizeInsurerNameKey(item.name)
                                      ? 'bg-violet-500/15 font-bold text-violet-700 dark:text-violet-300'
                                      : 'text-ink hover:bg-surface-neutral'
                                  }`}
                                >
                                  <span className="truncate">{item.name}</span>
                                  <span className="ml-2 shrink-0 text-[10px] font-semibold text-violet-600 dark:text-violet-300">
                                    Seg.
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-ink">
                    Modelo da Motocicleta
                  </label>
                  <input
                    type="text"
                    list="rodaleve-moto-models-list"
                    value={orderForm.bike_model}
                    onChange={(e) =>
                      setOrderForm((f) => ({ ...f, bike_model: e.target.value }))
                    }
                    placeholder="Ex.: Honda CG 160 Titan"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <datalist id="rodaleve-moto-models-list">
                    {modelSuggestions.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink">
                    Consultor Responsável
                  </label>
                  {isConsultant ? (
                    <input
                      type="text"
                      value={user.name}
                      disabled
                      className="mt-1 w-full rounded-xl border border-border bg-surface-neutral px-3 py-2 text-xs font-bold text-ink opacity-85"
                    />
                  ) : (
                    <select
                      value={orderForm.consultant_username}
                      onChange={(e) => {
                        const uname = e.target.value;
                        const found = consultants.find((c) => c.username === uname);
                        setOrderForm((f) => ({
                          ...f,
                          consultant_username: uname,
                          consultant_name: found?.display_name || user.name,
                        }));
                      }}
                      className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                    >
                      <option value="">
                        {isGestor ? `Gestor (${user.name})` : `Administrador (${user.name})`}
                      </option>
                      {consultantOnlyProfiles.map((c) => (
                        <option key={c.username} value={c.username}>
                          {c.display_name} ({c.username})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-ink">
                    Nome do Cliente *
                  </label>
                  <input
                    type="text"
                    required
                    value={orderForm.customer_name}
                    onChange={(e) =>
                      setOrderForm((f) => ({ ...f, customer_name: e.target.value }))
                    }
                    placeholder="Nome completo"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink">
                    WhatsApp do Cliente
                  </label>
                  <input
                    type="tel"
                    value={orderForm.whatsapp}
                    onChange={(e) =>
                      setOrderForm((f) => ({ ...f, whatsapp: e.target.value }))
                    }
                    placeholder="(75) 99999-9999"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-ink">Status da OS</label>
                  <select
                    value={orderForm.status}
                    onChange={(e) =>
                      setOrderForm((f) => ({
                        ...f,
                        status: e.target.value as InsurerOsGeneralStatus,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  >
                    {INSURER_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink">
                    Vistoria Complementar
                  </label>
                  <select
                    value={orderForm.vistoria_status}
                    onChange={(e) =>
                      setOrderForm((f) => ({
                        ...f,
                        vistoria_status: e.target.value as VistoriaComplementarStatus,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  >
                    {VISTORIA_STATUS_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">Observações</label>
                <textarea
                  rows={3}
                  value={orderForm.notes}
                  onChange={(e) => setOrderForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Anotações sobre peças pendentes, sinistro, autorização parcial..."
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-border/70 pt-4">
                <button
                  type="button"
                  disabled={savingOrder}
                  onClick={() => setOrderModalOpen(false)}
                  className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-neutral"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingOrder}
                  className="rounded-xl bg-brand px-5 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-60"
                >
                  {savingOrder ? 'Salvando...' : orderForm.id ? 'Salvar Alterações' : 'Criar OS'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Exclusão */}
      {orderToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs">
          <div className="glass-card w-full max-w-md rounded-2xl border p-6 shadow-2xl">
            <h3 className="font-display text-base font-bold text-ink">Excluir OS de Seguradora</h3>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              Tem certeza que deseja remover a OS{' '}
              <strong className="text-ink">
                {orderToDelete.os_number || orderToDelete.plate}
              </strong>{' '}
              ({orderToDelete.customer_name})? Esta ação não pode ser desfeita.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOrderToDelete(null)}
                className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-neutral"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteOrder()}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Prévia de Mesclagem / Importação */}
      {pendingMergePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs">
          <div className="glass-card w-full max-w-lg rounded-2xl border p-6 shadow-2xl">
            <h3 className="font-display text-base font-bold text-ink">
              Mesclar OS Importadas
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              Arquivo: <strong className="text-ink">{pendingMergePreview.fileName}</strong>
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl border border-border bg-surface p-3">
                <p className="font-display text-xl font-extrabold text-emerald-600 tabular-nums">
                  {pendingMergePreview.preview.addedCount}
                </p>
                <p className="text-[11px] font-semibold text-ink-muted">Novas OS</p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3">
                <p className="font-display text-xl font-extrabold text-ink tabular-nums">
                  {pendingMergePreview.preview.updatedCount}
                </p>
                <p className="text-[11px] font-semibold text-ink-muted">Atualizadas</p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3">
                <p className="font-display text-xl font-extrabold text-amber-600 tabular-nums">
                  {pendingMergePreview.preview.skippedOtherConsultants}
                </p>
                <p className="text-[11px] font-semibold text-ink-muted">Protegidas (outro consultor)</p>
              </div>
            </div>

            {pendingMergePreview.preview.skippedRecords.length > 0 && (
              <div className="mt-3 rounded-xl border border-amber-300/60 bg-amber-500/10 p-3 text-[11px] text-amber-900 dark:text-amber-200">
                <p className="font-bold">Registros preservados sem sobrescrever:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {pendingMergePreview.preview.skippedRecords.slice(0, 5).map((r, i) => (
                    <li key={i}>
                      OS {r.os_number || r.plate} — pertencente a {r.owner}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={mergingOrders}
                onClick={() => setPendingMergePreview(null)}
                className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-neutral"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={mergingOrders}
                onClick={() => void handleConfirmMergeImport()}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-60"
              >
                {mergingOrders ? 'Mesclando...' : 'Aplicar Mesclagem'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Meu Perfil (fallback local caso não gerenciado pela SeguradorasPage) */}
      {canEditOwnProfile && !onOpenProfile && (
        <StaffProfileModal
          open={localProfileOpen}
          onClose={() => setLocalProfileOpen(false)}
          user={user}
          onUserUpdated={onUserUpdated}
          onToast={onToast}
        />
      )}

      {/* Modal Redefinição de Senhas de Consultores (Perfil Gestor — sem exigir senha atual) */}
      {gestorPasswordsOpen && isGestor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          onClick={() => setGestorPasswordsOpen(false)}
        >
          <div
            className="glass-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-ink">
                  Redefinir Senhas dos Consultores
                </h3>
                <p className="text-xs text-ink-muted">
                  Defina diretamente uma nova senha para qualquer consultor (sem precisar da senha atual) ou restaure a senha inicial padrão.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGestorPasswordsOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-ink-muted hover:bg-surface-neutral hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/25 bg-brand-soft/40 px-3.5 py-2.5 text-xs">
              <span className="text-ink-muted">
                Para incluir, editar perfil, alterar foto, desativar ou excluir consultores e gestores na nuvem, use <strong className="text-ink">Equipe Autorizada</strong>.
              </span>
              <button
                type="button"
                onClick={() => {
                  setGestorPasswordsOpen(false);
                  setEquipeOpen(true);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-on-brand hover:bg-brand-hover"
              >
                <Users className="h-3.5 w-3.5" />
                Abrir Equipe Autorizada
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {consultantOnlyProfiles.map((profile) => {
                const busyRow = busyConsultantAction === profile.username;
                const showPass = Boolean(showDraftPasswords[profile.username]);
                return (
                  <div
                    key={profile.username}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {profile.avatar_url ? (
                        <img
                          src={profile.avatar_url}
                          alt={profile.display_name}
                          className="h-10 w-10 shrink-0 rounded-full border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-extrabold text-brand-text">
                          {profile.display_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-ink truncate">
                            {profile.display_name}
                          </span>
                          <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                            {profile.username}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              profile.active
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-brand-soft text-brand-text'
                            }`}
                          >
                            {profile.active ? 'Ativo' : 'Bloqueado'}
                          </span>
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                          {profile.whatsapp && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3 w-3" /> {profile.whatsapp}
                            </span>
                          )}
                          <span>
                            Último login:{' '}
                            {profile.last_login_at
                              ? formatDateTimePt(profile.last_login_at)
                              : 'Nunca acessou'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <input
                          type={showPass ? 'text' : 'password'}
                          value={consultantPasswordDrafts[profile.username] || ''}
                          onChange={(e) =>
                            setConsultantPasswordDrafts((prev) => ({
                              ...prev,
                              [profile.username]: e.target.value,
                            }))
                          }
                          placeholder="Nova senha (mín. 6)"
                          className="w-40 rounded-xl border border-border bg-card py-1.5 pl-2.5 pr-8 text-xs text-ink focus:border-brand focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowDraftPasswords((prev) => ({
                              ...prev,
                              [profile.username]: !prev[profile.username],
                            }))
                          }
                          className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                          aria-label="Mostrar ou ocultar nova senha"
                        >
                          {showPass ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={busyRow}
                        onClick={() =>
                          void handleAdminConsultantPassword(profile.username, {
                            resetToDefault: false,
                          })
                        }
                        className="cursor-pointer rounded-xl bg-brand px-3 py-1.5 text-xs font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-50"
                      >
                        Definir
                      </button>
                      <button
                        type="button"
                        disabled={busyRow}
                        onClick={() =>
                          void handleAdminConsultantPassword(profile.username, {
                            resetToDefault: true,
                          })
                        }
                        title="Solicitar redefinição segura de senha"
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-brand-text hover:bg-brand-soft disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Redefinir senha
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal Configurações de Seguradoras & Consultores (Somente Administrador) */}
      {settingsOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="glass-card max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-ink">
                  Configurações de Seguradoras, Consultores &amp; Gestor
                </h3>
                <p className="text-xs text-ink-muted">
                  Gerencie o catálogo de seguradoras e redefina diretamente as senhas dos consultores e gestores (sem precisar da senha atual).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-neutral hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Seção 1: Usuários / Consultores */}
            <div className="mt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-brand-text" />
                  <h4 className="text-sm font-bold text-ink">Consultores Cadastrados</h4>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setEquipeOpen(true);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-on-brand hover:bg-brand-hover"
                >
                  <Users className="h-3.5 w-3.5" />
                  Gerenciar usuários e fotos
                </button>
              </div>

              <div className="space-y-2.5">
                {consultantOnlyProfiles.map((profile) => {
                  const busyRow = busyConsultantAction === profile.username;
                  const showPass = Boolean(showDraftPasswords[profile.username]);
                  return (
                    <div
                      key={profile.username}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {profile.avatar_url ? (
                          <img
                            src={profile.avatar_url}
                            alt={profile.display_name}
                            className="h-9 w-9 shrink-0 rounded-full border border-border object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-extrabold text-brand-text">
                            {profile.display_name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-ink">
                              {profile.display_name}
                            </span>
                            <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                              {profile.username}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                profile.active
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-brand-soft text-brand-text'
                              }`}
                            >
                              {profile.active ? 'Ativo' : 'Bloqueado'}
                            </span>
                          </div>
                          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                            {profile.whatsapp && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3" /> {profile.whatsapp}
                              </span>
                            )}
                            <span>
                              Último login:{' '}
                              {profile.last_login_at
                                ? formatDateTimePt(profile.last_login_at)
                                : 'Nunca acessou'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative">
                          <input
                            type={showPass ? 'text' : 'password'}
                            value={consultantPasswordDrafts[profile.username] || ''}
                            onChange={(e) =>
                              setConsultantPasswordDrafts((prev) => ({
                                ...prev,
                                [profile.username]: e.target.value,
                              }))
                            }
                            placeholder="Nova senha (mín. 6)"
                            className="w-40 rounded-xl border border-border bg-card py-1.5 pl-2.5 pr-8 text-xs text-ink focus:border-brand focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowDraftPasswords((prev) => ({
                                ...prev,
                                [profile.username]: !prev[profile.username],
                              }))
                            }
                            className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                            aria-label="Mostrar ou ocultar nova senha"
                          >
                            {showPass ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={busyRow}
                          onClick={() =>
                            void handleAdminConsultantPassword(profile.username, {
                              resetToDefault: false,
                            })
                          }
                          className="cursor-pointer rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-brand/50 disabled:opacity-50"
                        >
                          Definir
                        </button>
                        <button
                          type="button"
                          disabled={busyRow}
                          onClick={() =>
                            void handleAdminConsultantPassword(profile.username, {
                              resetToDefault: true,
                            })
                          }
                          title="Solicitar redefinição segura de senha"
                          className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-brand-text hover:bg-brand-soft disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Redefinir senha
                        </button>
                        <button
                          type="button"
                          disabled={busyRow}
                          onClick={() => void handleToggleConsultantActive(profile)}
                          className="cursor-pointer rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-50"
                        >
                          {profile.active ? 'Desativar' : 'Ativar'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Seção 1B: Gestores Cadastrados */}
            {gestorProfiles.length > 0 && (
              <div className="mt-5 space-y-3 border-t border-border/70 pt-5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-brand-text" />
                  <h4 className="text-sm font-bold text-ink">Gestores Cadastrados</h4>
                </div>

                <div className="space-y-2.5">
                  {gestorProfiles.map((profile) => {
                    const busyRow = busyConsultantAction === profile.username;
                    const showPass = Boolean(showDraftPasswords[profile.username]);
                    return (
                      <div
                        key={profile.username}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 sm:flex-row sm:items-center"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {profile.avatar_url ? (
                            <img
                              src={profile.avatar_url}
                              alt={profile.display_name}
                              className="h-9 w-9 shrink-0 rounded-full border border-border object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-xs font-extrabold text-sky-700">
                              {profile.display_name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-ink">
                                {profile.display_name}
                              </span>
                              <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                                {profile.username}
                              </span>
                              <span className="rounded-full border border-sky-300/70 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                Gestor
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  profile.active
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-brand-soft text-brand-text'
                                }`}
                              >
                                {profile.active ? 'Ativo' : 'Bloqueado'}
                              </span>
                            </div>
                            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                              {profile.whatsapp && (
                                <span className="inline-flex items-center gap-1">
                                  <Phone className="h-3 w-3" /> {profile.whatsapp}
                                </span>
                              )}
                              <span>
                                Último login:{' '}
                                {profile.last_login_at
                                  ? formatDateTimePt(profile.last_login_at)
                                  : 'Nunca acessou'}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative">
                            <input
                              type={showPass ? 'text' : 'password'}
                              value={consultantPasswordDrafts[profile.username] || ''}
                              onChange={(e) =>
                                setConsultantPasswordDrafts((prev) => ({
                                  ...prev,
                                  [profile.username]: e.target.value,
                                }))
                              }
                              placeholder="Nova senha (mín. 6)"
                              className="w-40 rounded-xl border border-border bg-card py-1.5 pl-2.5 pr-8 text-xs text-ink focus:border-brand focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setShowDraftPasswords((prev) => ({
                                  ...prev,
                                  [profile.username]: !prev[profile.username],
                                }))
                              }
                              className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                              aria-label="Mostrar ou ocultar nova senha"
                            >
                              {showPass ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={busyRow}
                            onClick={() =>
                              void handleAdminConsultantPassword(profile.username, {
                                resetToDefault: false,
                              })
                            }
                            className="cursor-pointer rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-brand/50 disabled:opacity-50"
                          >
                            Definir
                          </button>
                          <button
                            type="button"
                            disabled={busyRow}
                            onClick={() =>
                              void handleAdminConsultantPassword(profile.username, {
                                resetToDefault: true,
                              })
                            }
                            title="Solicitar redefinição segura de senha"
                            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-brand-text hover:bg-brand-soft disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Redefinir senha
                          </button>
                          <button
                            type="button"
                            disabled={busyRow}
                            onClick={() => void handleToggleConsultantActive(profile)}
                            className="cursor-pointer rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-50"
                          >
                            {profile.active ? 'Desativar' : 'Ativar'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Seção 2: Cadastro de Associações & Seguradoras */}
            <div className="mt-6 space-y-3 border-t border-border/70 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-brand-text" />
                  <h4 className="text-sm font-bold text-ink">
                    Cadastro de Associações &amp; Seguradoras
                  </h4>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setSettingsTypeFilter('ALL')}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 ${
                      settingsTypeFilter === 'ALL'
                        ? 'border-brand/40 bg-brand-soft text-brand-text'
                        : 'border-border bg-surface text-ink-muted'
                    }`}
                  >
                    Todas ({settingsCatalogStats.totalCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsTypeFilter('Associação')}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 ${
                      settingsTypeFilter === 'Associação'
                        ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-border bg-surface text-ink-muted'
                    }`}
                  >
                    Associações ({settingsCatalogStats.assocCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsTypeFilter('Seguradora')}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 ${
                      settingsTypeFilter === 'Seguradora'
                        ? 'border-violet-400 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                        : 'border-border bg-surface text-ink-muted'
                    }`}
                  >
                    Seguradoras ({settingsCatalogStats.segCount})
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleSaveInsurer(e)}
                className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-surface p-3.5 sm:grid-cols-5"
              >
                <input
                  type="text"
                  value={insurerName}
                  onChange={(e) => setInsurerName(e.target.value)}
                  placeholder="Nome da associação ou seguradora"
                  className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none sm:col-span-2"
                />
                <select
                  value={insurerEntityType}
                  onChange={(e) => setInsurerEntityType(e.target.value as InsurerEntityType)}
                  aria-label="Tipo da empresa"
                  className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                >
                  {INSURER_ENTITY_TYPE_OPTIONS.map((tp) => (
                    <option key={tp} value={tp}>
                      {tp}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={insurerPhone}
                  onChange={(e) => setInsurerPhone(e.target.value)}
                  placeholder="Telefone / Central"
                  className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingInsurer}
                    className="flex-1 cursor-pointer rounded-xl bg-brand px-3 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-60"
                  >
                    {editingInsurerId ? 'Atualizar' : 'Adicionar'}
                  </button>
                  {editingInsurerId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingInsurerId(null);
                        setInsurerName('');
                        setInsurerEntityType('Associação');
                        setInsurerPhone('');
                        setInsurerNotes('');
                      }}
                      className="rounded-xl border border-border bg-card px-2.5 py-2 text-xs text-ink-muted"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={insurerNotes}
                  onChange={(e) => setInsurerNotes(e.target.value)}
                  placeholder="Observações / fluxo de vistoria (opcional)"
                  className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none sm:col-span-5"
                />
              </form>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {settingsCatalogStats.visibleList.map((ins) => {
                  const typeLabel = sanitizeInsurerEntityType(ins.entity_type, ins.name);
                  return (
                    <div
                      key={ins.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate font-bold text-ink">{ins.name}</p>
                          <span
                            className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${getEntityTypeBadgeClass(
                              typeLabel
                            )}`}
                          >
                            {typeLabel}
                          </span>
                        </div>
                        {(ins.phone || ins.notes) && (
                          <p className="truncate text-[11px] text-ink-muted">
                            {[ins.phone, ins.notes].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingInsurerId(ins.id);
                            setInsurerName(ins.name);
                            setInsurerEntityType(typeLabel);
                            setInsurerPhone(ins.phone || '');
                            setInsurerNotes(ins.notes || '');
                          }}
                          className="rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-ink hover:bg-surface-neutral"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleInsurerActive(ins)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                            ins.active
                              ? 'border-emerald-300/70 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-border bg-surface-neutral text-ink-muted'
                          }`}
                        >
                          {ins.active ? 'Ativa' : 'Inativa'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteInsurer(ins.id)}
                          aria-label={`Excluir ${ins.name}`}
                          className="rounded-lg p-1 text-ink-muted hover:bg-brand-soft hover:text-brand-text"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Equipe Autorizada (Gestor e Administrador) */}
      {equipeOpen && !isConsultant && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/55 p-4 pt-10 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEquipeOpen(false);
          }}
        >
          <div className="glass-card w-full max-w-4xl rounded-2xl border p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-brand-text" />
                <h3 className="font-display text-base font-bold text-ink">
                  Equipe Autorizada (Google + E-mail e Senha)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEquipeOpen(false)}
                aria-label="Fechar Equipe Autorizada"
                className="cursor-pointer rounded-lg p-1.5 text-ink-muted hover:bg-surface-neutral hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <StaffAccessPanel
              onToast={onToast}
              onProfilesUpdated={setCloudStaffProfiles}
            />
          </div>
        </div>
      )}

      {/* Modal Logos de Associações e Seguradoras (Somente Gestor e Administrador) */}
      {!isConsultant && (
        <InsurerLogosManagerModal
          open={logosModalOpen}
          onClose={() => setLogosModalOpen(false)}
          insurers={insurers}
          logosById={logosById}
          logosCloudStatus={logosCloudStatus}
          logosLastSyncedAt={logosLastSyncedAt}
          logosSyncError={logosSyncError}
          bindings={bindings}
          orders={activeOrders}
          linkedInsurerKeys={linkedInsurerKeys}
          actorUid={auth.currentUser?.uid || String(user.id)}
          actorName={user.name}
          actorEmail={user.email}
          onLogosChanged={setLogosById}
          onSyncPendingLogos={() => syncPendingSeguradorasQueue({ force: true })}
          onBindingChanged={(updatedBinding) =>
            setBindings((prev) => {
              const rest = prev.filter((b) => b.bindingId !== updatedBinding.bindingId);
              const next = [...rest, updatedBinding].sort((a, b) =>
                a.insurerName.localeCompare(b.insurerName, 'pt-BR')
              );
              void refreshCachedLogosBindingMetadata(next).then((refreshed) => {
                if (Object.keys(refreshed).length > 0) {
                  setLogosById(refreshed);
                }
              });
              return next;
            })
          }
          onCreateInsurer={async (name, entityType) => {
            const cleanName = name.trim();
            if (!cleanName) return;
            const nowIso = new Date().toISOString();
            const slugId =
              cleanName
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '') || `seg-${Date.now().toString(36)}`;
            const candidate: InsurerCompany = {
              id: slugId,
              name: cleanName,
              entity_type: entityType,
              phone: '',
              notes: '',
              active: true,
              sort_order: entityType === 'Associação' ? 40 : 60,
              created_at: nowIso,
              updated_at: nowIso,
            };
            if (canUseFirestoreClientSync()) {
              await syncInsurerToFirestore(candidate, { deleted: false });
            }
            const nextList = [...insurers.filter((i) => i.id !== candidate.id), candidate].sort(
              (a, b) => {
                if (a.entity_type !== b.entity_type) {
                  return a.entity_type === 'Associação' ? -1 : 1;
                }
                return a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR');
              }
            );
            setInsurers(nextList);
            persistLocalSnapshot(orders, nextList, consultants);
          }}
          onToast={(msg, type) =>
            onToast(type === 'error' ? 'error' : 'success', msg)
          }
        />
      )}

      {/* Modal Termo de Liberação (Administrador, Gestor e Consultor) */}
      <ReleaseTermModal
        order={releaseTermOrder}
        rodaleveLogoUrl={logoUrl}
        insurers={insurers}
        bindings={bindings}
        logosById={logosById}
        logosCloudStatus={logosCloudStatus}
        actor={{
          uid: auth.currentUser?.uid || String(user.id),
          name: user.name,
          email: user.email,
        }}
        consultantProfile={(() => {
          if (!releaseTermOrder) return null;
          const match = findMatchingStaffProfile(cloudStaffProfiles, {
            username: releaseTermOrder.consultant_username,
            name: releaseTermOrder.consultant_name || user.name,
            uid: auth.currentUser?.uid,
            email: user.email,
          });
          if (!match) {
            return {
              name: releaseTermOrder.consultant_name || releaseTermOrder.consultant_username || user.name,
              photoDataUrl: user.avatar_url || null,
            };
          }
          return {
            name: match.name || releaseTermOrder.consultant_name || user.name,
            photoDataUrl: match.photoDataUrl || null,
          };
        })()}
        onClose={() => setReleaseTermOrder(null)}
        onBindingSaved={(updatedBinding) =>
          setBindings((prev) => {
            const rest = prev.filter((b) => b.bindingId !== updatedBinding.bindingId);
            const next = [...rest, updatedBinding].sort((a, b) =>
              a.insurerName.localeCompare(b.insurerName, 'pt-BR')
            );
            void refreshCachedLogosBindingMetadata(next).then((refreshed) => {
              if (Object.keys(refreshed).length > 0) {
                setLogosById(refreshed);
              }
            });
            return next;
          })
        }
        onToast={(msg, type) =>
          onToast(type === 'error' ? 'error' : 'success', msg)
        }
      />
    </div>
  );
}
