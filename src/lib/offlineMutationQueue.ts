export type OfflineEntityType =
  | 'staff_profile'
  | 'staff_invite'
  | 'seguradoras_checklist'
  | 'seguradoras_release_term'
  | 'seguradora_logo'
  | 'insurer_binding'
  | 'internal_config'
  | 'internal_import';

export type OfflineMutationAction = 'upsert' | 'delete';
export type OfflineMutationStatus = 'pending' | 'conflict' | 'failed';

export interface OfflineMutationActor {
  uid: string;
  name: string;
  email: string;
}

export interface OfflineMutationConflict {
  remoteUpdatedAt: string;
  remoteSummary?: string;
  remoteSnapshot?: Record<string, unknown>;
}

export interface OfflineMutationItem {
  id: string;
  entityType: OfflineEntityType;
  entityId: string;
  label: string;
  action: OfflineMutationAction;
  payload: Record<string, unknown>;
  baseUpdatedAt: string | null;
  queuedAt: string;
  authorUid: string;
  authorName: string;
  authorEmail: string;
  status: OfflineMutationStatus;
  attempts: number;
  nextRetryAt: number;
  lastError?: string;
  conflict?: OfflineMutationConflict;
}

export const OFFLINE_QUEUE_STORAGE_KEY = 'rodaleve_offline_mutation_queue_v1';
export const OFFLINE_QUEUE_EVENT = 'rodaleve:offline-queue-changed';
export const QUOTA_COOLDOWN_MS = 10 * 60_000;
const BASE_BACKOFF_MS = 15_000;
const MAX_BACKOFF_MS = 10 * 60_000;

export function isOfflineOrQuotaError(err: unknown): boolean {
  if (!err) return false;
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = String((err as { message?: string })?.message || err).toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('network') ||
    msg.includes('quota') ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('offline') ||
    msg.includes('failed to fetch') ||
    msg.includes('network')
  );
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = String((err as { message?: string })?.message || err).toLowerCase();
  return code.includes('resource-exhausted') || msg.includes('quota') || msg.includes('429');
}

function readQueue(): OfflineMutationItem[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueue(items: OfflineMutationItem[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(items.slice(-200)));
  } catch {
    // Ignore storage quota errors
  }
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT, { detail: { count: items.length } }));
    }
  } catch {
    // Ignore event dispatch errors
  }
}

export function listOfflineMutations(filter?: {
  entityTypes?: OfflineEntityType[];
  status?: OfflineMutationStatus[];
}): OfflineMutationItem[] {
  const items = readQueue();
  return items.filter((item) => {
    if (filter?.entityTypes && !filter.entityTypes.includes(item.entityType)) return false;
    if (filter?.status && !filter.status.includes(item.status)) return false;
    return true;
  });
}

export function enqueueOfflineMutation(input: {
  entityType: OfflineEntityType;
  entityId: string;
  label: string;
  action: OfflineMutationAction;
  payload: Record<string, unknown>;
  baseUpdatedAt: string | null;
  actor: OfflineMutationActor;
  lastError?: string;
}): OfflineMutationItem {
  const queue = readQueue();
  const nowIso = new Date().toISOString();
  const id = `${input.entityType}:${input.entityId}`;
  const existingIdx = queue.findIndex((item) => item.id === id);

  const nextItem: OfflineMutationItem = {
    id,
    entityType: input.entityType,
    entityId: input.entityId,
    label: input.label,
    action: input.action,
    payload: input.payload,
    baseUpdatedAt:
      existingIdx >= 0 ? queue[existingIdx].baseUpdatedAt : input.baseUpdatedAt,
    queuedAt: nowIso,
    authorUid: input.actor.uid,
    authorName: input.actor.name,
    authorEmail: input.actor.email,
    status: 'pending',
    attempts: 0,
    nextRetryAt: Date.now() + BASE_BACKOFF_MS,
    lastError: input.lastError,
  };

  if (existingIdx >= 0) {
    queue[existingIdx] = nextItem;
  } else {
    queue.push(nextItem);
  }
  writeQueue(queue);
  return nextItem;
}

export function removeOfflineMutation(id: string): void {
  const next = readQueue().filter((item) => item.id !== id);
  writeQueue(next);
}

export function markOfflineMutationConflict(
  id: string,
  conflict: OfflineMutationConflict,
): void {
  const queue = readQueue();
  const idx = queue.findIndex((item) => item.id === id);
  if (idx < 0) return;
  queue[idx] = {
    ...queue[idx],
    status: 'conflict',
    conflict,
    lastError: 'A nuvem possui uma versão mais recente. Escolha qual versão manter.',
  };
  writeQueue(queue);
}

export function markOfflineMutationRetryFailure(
  id: string,
  err: unknown,
): void {
  const queue = readQueue();
  const idx = queue.findIndex((item) => item.id === id);
  if (idx < 0) return;
  const attempts = (queue[idx].attempts || 0) + 1;
  const quotaHit = isQuotaExceededError(err);
  const backoffMs = quotaHit
    ? QUOTA_COOLDOWN_MS
    : Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, Math.min(attempts, 6)));

  queue[idx] = {
    ...queue[idx],
    status: 'pending',
    attempts,
    nextRetryAt: Date.now() + backoffMs,
    lastError: err instanceof Error ? err.message : String(err || 'Falha ao sincronizar.'),
  };
  writeQueue(queue);
}

export function prepareOfflineMutationForceLocal(id: string): OfflineMutationItem | null {
  const queue = readQueue();
  const idx = queue.findIndex((item) => item.id === id);
  if (idx < 0) return null;
  const remoteUpdatedAt = queue[idx].conflict?.remoteUpdatedAt || new Date().toISOString();
  queue[idx] = {
    ...queue[idx],
    baseUpdatedAt: remoteUpdatedAt,
    status: 'pending',
    conflict: undefined,
    nextRetryAt: 0,
    lastError: undefined,
  };
  writeQueue(queue);
  return queue[idx];
}

export function detectRemoteTimestampConflict(
  baseUpdatedAt: string | null | undefined,
  remoteUpdatedAt: string | null | undefined,
): boolean {
  if (!remoteUpdatedAt || !baseUpdatedAt) return false;
  const remoteMs = Date.parse(remoteUpdatedAt);
  const baseMs = Date.parse(baseUpdatedAt);
  if (Number.isNaN(remoteMs) || Number.isNaN(baseMs)) return false;
  // Allow 2s clock skew tolerance
  return remoteMs > baseMs + 2000;
}

export function subscribeOfflineQueue(
  callback: (items: OfflineMutationItem[]) => void,
): () => void {
  callback(readQueue());
  if (typeof window === 'undefined') return () => undefined;
  const handler = () => callback(readQueue());
  window.addEventListener(OFFLINE_QUEUE_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(OFFLINE_QUEUE_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export interface OfflineSyncHandler {
  getRemoteUpdatedAt?: (item: OfflineMutationItem) => Promise<{
    updatedAt: string | null;
    summary?: string;
    snapshot?: Record<string, unknown>;
  } | null>;
  applyMutation: (item: OfflineMutationItem) => Promise<void>;
}

let flushInFlight = false;

export async function flushOfflineMutations(
  handlers: Partial<Record<OfflineEntityType, OfflineSyncHandler>>,
  options?: { force?: boolean; onlyId?: string },
): Promise<{ synced: number; conflicts: number; failed: number }> {
  if (flushInFlight) return { synced: 0, conflicts: 0, failed: 0 };
  flushInFlight = true;
  let synced = 0;
  let conflicts = 0;
  let failed = 0;

  try {
    const now = Date.now();
    const queue = readQueue();
    for (const item of queue) {
      if (options?.onlyId && item.id !== options.onlyId) continue;
      if (item.status === 'conflict') continue;
      if (!options?.force && item.nextRetryAt > now) continue;

      const handler = handlers[item.entityType];
      if (!handler) continue;

      try {
        if (handler.getRemoteUpdatedAt && item.action === 'upsert') {
          const remote = await handler.getRemoteUpdatedAt(item);
          if (
            remote?.updatedAt &&
            detectRemoteTimestampConflict(item.baseUpdatedAt, remote.updatedAt)
          ) {
            markOfflineMutationConflict(item.id, {
              remoteUpdatedAt: remote.updatedAt,
              remoteSummary: remote.summary,
              remoteSnapshot: remote.snapshot,
            });
            conflicts += 1;
            continue;
          }
        }

        await handler.applyMutation(item);
        removeOfflineMutation(item.id);
        synced += 1;
      } catch (err) {
        markOfflineMutationRetryFailure(item.id, err);
        failed += 1;
        // Stop immediately on quota hit to protect Firestore quota
        if (isQuotaExceededError(err)) {
          break;
        }
      }
    }
  } finally {
    flushInFlight = false;
  }

  return { synced, conflicts, failed };
}
