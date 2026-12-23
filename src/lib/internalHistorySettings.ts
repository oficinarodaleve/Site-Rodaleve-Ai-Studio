import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, firestore } from './firebase';
import { hasFirebaseStaffSession } from './staffProfiles';
import type { LocalImportTabKey } from '../utils/localSpreadsheetImport';
import {
  enqueueOfflineMutation,
  isOfflineOrQuotaError,
  type OfflineMutationActor,
} from './offlineMutationQueue';

export const HISTORY_SETTINGS_DOC_ID = 'history_settings';
export const DEFAULT_MANAGER_WHATSAPP = '5577998769932';
const LOCAL_CACHE_KEY = 'rodaleve_internal_history_settings_v1';

export interface InternalHistorySettings {
  managerWhatsapp: string;
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: string;
}

export function normalizeWhatsappDigits(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return DEFAULT_MANAGER_WHATSAPP;
  if (digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function formatWhatsappDisplay(raw: string | null | undefined): string {
  const digits = normalizeWhatsappDigits(raw);
  if (digits.length === 13 && digits.startsWith('55')) {
    return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12 && digits.startsWith('55')) {
    return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  return `+${digits}`;
}

export function getReportLabelForTab(tabKey: LocalImportTabKey): string {
  if (tabKey === 'box') return 'relatório do Box';
  if (tabKey === 'relatorio') return 'relatório de Vendas';
  return 'relatório de Seguradoras';
}

function formatDatePtBr(iso: string): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function buildHistoryRequestWhatsAppUrl(params: {
  tabKey: LocalImportTabKey;
  periodStart: string;
  periodEnd: string;
  consultantName: string;
  reason?: string;
  managerWhatsapp?: string;
}): string {
  const phone = normalizeWhatsappDigits(params.managerWhatsapp || DEFAULT_MANAGER_WHATSAPP);
  const reportLabel = getReportLabelForTab(params.tabKey);
  const periodText =
    params.periodStart === params.periodEnd
      ? formatDatePtBr(params.periodStart)
      : `${formatDatePtBr(params.periodStart)} a ${formatDatePtBr(params.periodEnd)}`;
  const cleanReason = String(params.reason || '').trim();
  const consultant = String(params.consultantName || 'Consultor').trim();

  const lines = [
    `Olá, preciso de liberação para visualizar histórico antigo (> 6 meses).`,
    `Relatório: ${reportLabel}`,
    `Período solicitado: ${periodText}`,
    `Consultor: ${consultant}`,
  ];
  if (cleanReason) {
    lines.push(`Motivo: ${cleanReason}`);
  }
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function readLocalCache(): InternalHistorySettings {
  try {
    if (typeof localStorage === 'undefined') {
      return { managerWhatsapp: DEFAULT_MANAGER_WHATSAPP };
    }
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return { managerWhatsapp: DEFAULT_MANAGER_WHATSAPP };
    const parsed = JSON.parse(raw) as Partial<InternalHistorySettings>;
    return {
      managerWhatsapp: normalizeWhatsappDigits(parsed.managerWhatsapp || DEFAULT_MANAGER_WHATSAPP),
      updatedByUid: parsed.updatedByUid,
      updatedByName: parsed.updatedByName,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return { managerWhatsapp: DEFAULT_MANAGER_WHATSAPP };
  }
}

function writeLocalCache(settings: InternalHistorySettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function getCachedInternalHistorySettings(): InternalHistorySettings {
  return readLocalCache();
}

export async function fetchInternalHistorySettings(): Promise<InternalHistorySettings> {
  if (!firestore || !hasFirebaseStaffSession(auth.currentUser)) {
    return readLocalCache();
  }
  try {
    const snap = await getDoc(doc(firestore, 'internal_config', HISTORY_SETTINGS_DOC_ID));
    if (!snap.exists()) {
      return readLocalCache();
    }
    const data = snap.data() as Record<string, unknown>;
    const settings: InternalHistorySettings = {
      managerWhatsapp: normalizeWhatsappDigits(
        typeof data.managerWhatsapp === 'string'
          ? data.managerWhatsapp
          : DEFAULT_MANAGER_WHATSAPP,
      ),
      updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : undefined,
      updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : undefined,
      updatedAt:
        data.updatedAt && typeof (data.updatedAt as { toDate?: () => Date }).toDate === 'function'
          ? (data.updatedAt as { toDate: () => Date }).toDate().toISOString()
          : undefined,
    };
    writeLocalCache(settings);
    return settings;
  } catch {
    return readLocalCache();
  }
}

export async function saveInternalHistorySettings(params: {
  managerWhatsapp: string;
  actor: OfflineMutationActor;
}): Promise<{ settings: InternalHistorySettings; synced: boolean }> {
  const previous = readLocalCache();
  const next: InternalHistorySettings = {
    managerWhatsapp: normalizeWhatsappDigits(params.managerWhatsapp),
    updatedByUid: params.actor.uid,
    updatedByName: params.actor.name.slice(0, 120),
    updatedAt: new Date().toISOString(),
  };
  writeLocalCache(next);

  if (!firestore || !hasFirebaseStaffSession(auth.currentUser)) {
    enqueueOfflineMutation({
      entityType: 'internal_config',
      entityId: HISTORY_SETTINGS_DOC_ID,
      label: 'WhatsApp do Gestor (Histórico Antigo)',
      action: 'upsert',
      payload: {
        configId: HISTORY_SETTINGS_DOC_ID,
        managerWhatsapp: next.managerWhatsapp,
      },
      baseUpdatedAt: previous.updatedAt || null,
      actor: params.actor,
    });
    return { settings: next, synced: false };
  }

  try {
    await setDoc(
      doc(firestore, 'internal_config', HISTORY_SETTINGS_DOC_ID),
      {
        configId: HISTORY_SETTINGS_DOC_ID,
        managerWhatsapp: next.managerWhatsapp,
        updatedByUid: params.actor.uid,
        updatedByName: params.actor.name.slice(0, 120),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    return { settings: next, synced: true };
  } catch (err) {
    if (isOfflineOrQuotaError(err)) {
      enqueueOfflineMutation({
        entityType: 'internal_config',
        entityId: HISTORY_SETTINGS_DOC_ID,
        label: 'WhatsApp do Gestor (Histórico Antigo)',
        action: 'upsert',
        payload: {
          configId: HISTORY_SETTINGS_DOC_ID,
          managerWhatsapp: next.managerWhatsapp,
        },
        baseUpdatedAt: previous.updatedAt || null,
        actor: params.actor,
        lastError: err instanceof Error ? err.message : String(err),
      });
      return { settings: next, synced: false };
    }
    throw err;
  }
}
