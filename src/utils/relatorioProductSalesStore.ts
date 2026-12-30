import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, firestore, mapFirestoreErrorCodeToHttpStatus } from '../lib/firebase.ts';
import { hasFirebaseStaffSession, isGestorOrAdminRole } from '../lib/staffProfiles.ts';
import type {
  ProductImportCoverageRange,
  ProductImportHistoryEntry,
  ProductImportPreview,
  ProductSaleCategoryKey,
  ProductSaleRecord,
  ProductSalesCategoryState,
} from '../types/relatorio.ts';
import { mergeCoverageRanges, sanitizeCoveredRangesList } from './importCoverage.ts';
import {
  createEmptyAllProductStates,
  createEmptyProductCategoryState,
  decodeProductRecordTuple,
  isValidProductSaleCategory,
  mergeProductSalesRecords,
  packProductRecordsIntoChunks,
  PRODUCT_SALE_CATEGORY_KEYS,
  sanitizeProductImportHistory,
} from './relatorioProductSales.ts';
import { formatFirestoreErrorDetails, withTimeout } from './sharedSpreadsheetStore.ts';
import {
  getLocalProductStorageKey,
  normalizeUnitId,
  resolveEffectiveUnit,
  resolveProductDocId,
  type UnitId,
} from './units.ts';

const DB_NAME = 'rodaleve_product_sales_v1';
const DB_VERSION = 1;
const STORE_NAME = 'product_sales_by_category';
const LOCAL_STORAGE_PREFIX = 'rodaleve_product_sales_';
const COLLECTION_NAME = 'relatorio_product_imports';
const READ_TIMEOUT_MS = 18_000;
const WRITE_TIMEOUT_MS = 35_000;

const memoryCache = new Map<string, ProductSalesCategoryState>();

export interface ProductImportUserContext {
  uid?: string | null;
  name?: string | null;
  email?: string | null;
  role?: string | null;
  unidade?: UnitId | null;
  unidades?: UnitId[] | null;
}

export interface SaveProductImportResult {
  ok: boolean;
  state: ProductSalesCategoryState;
  cloudSync: 'synced' | 'pending' | 'error' | 'not_authenticated' | 'local_only';
  addedCount: number;
  duplicateCount: number;
  chunksWritten: number;
  skippedNoWrites: boolean;
  error?: string;
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openProductDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'category' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir IndexedDB de produtos.'));
  });
}

function getChunkDocId(index: number): string {
  return `chunk_${String(index).padStart(5, '0')}`;
}

function toIsoTimestamp(value: unknown, fallback: string | null = null): string | null {
  if (typeof value === 'string' && value.trim()) return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export async function loadLocalProductCategoryState(
  category: ProductSaleCategoryKey,
  unit?: UnitId
): Promise<ProductSalesCategoryState> {
  const storageKey = getLocalProductStorageKey(category, unit);
  if (typeof window === 'undefined') {
    const hit = memoryCache.get(storageKey);
    return hit ? { ...hit, category } : createEmptyProductCategoryState(category);
  }

  if (isIndexedDbAvailable()) {
    try {
      const db = await openProductDb();
      const result = await new Promise<ProductSalesCategoryState | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(storageKey);
        req.onsuccess = () => resolve(req.result as ProductSalesCategoryState | undefined);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (result && Array.isArray(result.records)) {
        const normalized: ProductSalesCategoryState = { ...result, category };
        memoryCache.set(storageKey, normalized);
        return normalized;
      }
    } catch {
      // fallback localStorage
    }
  }

  try {
    const raw = window.localStorage?.getItem(`${LOCAL_STORAGE_PREFIX}${storageKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ProductSalesCategoryState>;
      if (parsed && Array.isArray(parsed.records)) {
        const state: ProductSalesCategoryState = {
          ...createEmptyProductCategoryState(category),
          ...parsed,
          category,
        };
        memoryCache.set(storageKey, state);
        return state;
      }
    }
  } catch {
    // fallback memória
  }

  const fromMem = memoryCache.get(storageKey);
  return fromMem ? { ...fromMem, category } : createEmptyProductCategoryState(category);
}

export async function saveLocalProductCategoryState(
  state: ProductSalesCategoryState,
  unit?: UnitId
): Promise<void> {
  const resolvedUnit = normalizeUnitId(unit);
  const storageKey = getLocalProductStorageKey(state.category, resolvedUnit);
  const safeState: ProductSalesCategoryState = {
    ...state,
    category: state.category,
    updatedAt: state.updatedAt || new Date().toISOString(),
  };
  const dbRecord = {
    ...safeState,
    category: storageKey,
    unit: resolvedUnit,
  };
  memoryCache.set(storageKey, safeState);

  if (typeof window === 'undefined') return;

  if (isIndexedDbAvailable()) {
    try {
      const db = await openProductDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(dbRecord);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      db.close();
      return;
    } catch {
      // fallback localStorage
    }
  }

  try {
    window.localStorage?.setItem(`${LOCAL_STORAGE_PREFIX}${storageKey}`, JSON.stringify(safeState));
  } catch {
    // cache em memória preservado
  }
}

export async function clearLocalProductCategoryState(
  category: ProductSaleCategoryKey,
  unit?: UnitId
): Promise<void> {
  const storageKey = getLocalProductStorageKey(category, unit);
  memoryCache.delete(storageKey);
  if (typeof window === 'undefined') return;

  if (isIndexedDbAvailable()) {
    try {
      const db = await openProductDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(storageKey);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      db.close();
    } catch {
      // ignore
    }
  }

  try {
    window.localStorage?.removeItem(`${LOCAL_STORAGE_PREFIX}${storageKey}`);
  } catch {
    // ignore
  }
}

export async function loadAllLocalProductStates(
  unit?: UnitId
): Promise<Record<ProductSaleCategoryKey, ProductSalesCategoryState>> {
  const result = createEmptyAllProductStates();
  await Promise.all(
    PRODUCT_SALE_CATEGORY_KEYS.map(async (key) => {
      result[key] = await loadLocalProductCategoryState(key, unit);
    })
  );
  return result;
}

export async function loadSharedProductCategoryState(
  category: ProductSaleCategoryKey,
  unit?: UnitId
): Promise<ProductSalesCategoryState> {
  const resolvedUnit = normalizeUnitId(unit);
  const docId = resolveProductDocId(category, resolvedUnit);
  const local = await loadLocalProductCategoryState(category, resolvedUnit);

  if (!hasFirebaseStaffSession(auth.currentUser)) {
    return {
      ...local,
      cloudSyncStatus: local.records.length > 0 ? 'local_only' : 'not_authenticated',
    };
  }

  try {
    const metaRef = doc(firestore, COLLECTION_NAME, docId);
    const metaSnap = await withTimeout(
      getDoc(metaRef),
      READ_TIMEOUT_MS,
      `leitura de metadados de produtos (${docId})`
    );

    if (!metaSnap.exists()) {
      return {
        ...local,
        cloudSyncStatus: local.records.length > 0 ? 'pending' : 'synced',
        cloudSyncError: null,
        isStaleCache: false,
        staleCacheReason: null,
        lastSuccessfulSyncAt: new Date().toISOString(),
      };
    }

    const d = metaSnap.data() as Record<string, unknown>;
    const remoteUpdatedIso = toIsoTimestamp(d.updatedAt, '') || '';
    const lastImportedIso = toIsoTimestamp(d.lastImportedAt, null);
    const remoteChunkHashes = Array.isArray(d.chunkHashes)
      ? d.chunkHashes.map((h) => String(h))
      : [];
    const totalRows = Number(d.totalRows || 0);
    const coveredRanges = sanitizeCoveredRangesList(d.coveredRanges);
    const importHistory = sanitizeProductImportHistory(d.importHistory, category);
    const nowIso = new Date().toISOString();

    if (totalRows === 0 && Number(d.chunkCount || 0) === 0) {
      // Se o cache local tiver importação pendente, nunca apaga!
      if (local.cloudSyncStatus === 'pending' && local.records.length > 0) {
        return local;
      }
      const empty = {
        ...createEmptyProductCategoryState(category),
        updatedAt: remoteUpdatedIso || nowIso,
        cloudSyncStatus: 'synced' as const,
        lastSuccessfulSyncAt: nowIso,
      };
      await saveLocalProductCategoryState(empty, resolvedUnit);
      return empty;
    }

    // Reaproveita cache local se hashes dos chunks forem idênticos (economiza leituras)
    const hashesMatch =
      remoteChunkHashes.length > 0 &&
      Array.isArray(local.chunkHashes) &&
      local.chunkHashes.length === remoteChunkHashes.length &&
      local.chunkHashes.every((h, i) => h === remoteChunkHashes[i]);

    if (local.records.length === totalRows && hashesMatch && local.cloudSyncStatus !== 'pending') {
      const refreshed: ProductSalesCategoryState = {
        ...local,
        lastImportedAt: lastImportedIso ?? local.lastImportedAt,
        lastFileName: typeof d.fileName === 'string' ? d.fileName : local.lastFileName,
        updatedAt: remoteUpdatedIso || local.updatedAt,
        importedByUid: typeof d.importedByUid === 'string' ? d.importedByUid : local.importedByUid,
        importedByName: typeof d.importedByName === 'string' ? d.importedByName : local.importedByName,
        importedByEmail: typeof d.importedByEmail === 'string' ? d.importedByEmail : local.importedByEmail,
        coveredRanges,
        importHistory,
        cloudSyncStatus: 'synced',
        cloudSyncError: null,
        isStaleCache: false,
        staleCacheReason: null,
        lastSuccessfulSyncAt: nowIso,
      };
      await saveLocalProductCategoryState(refreshed, resolvedUnit);
      return refreshed;
    }

    const chunksSnap = await withTimeout(
      getDocs(collection(firestore, COLLECTION_NAME, docId, 'chunks')),
      READ_TIMEOUT_MS,
      `download de chunks de produtos (${docId})`
    );

    const cloudRecords: ProductSaleRecord[] = [];
    const orderedDocs = chunksSnap.docs.sort((a, b) => {
      const ia = Number((a.data() as Record<string, unknown>).chunkIndex || 0);
      const ib = Number((b.data() as Record<string, unknown>).chunkIndex || 0);
      return ia - ib;
    });

    for (const chunkDoc of orderedDocs) {
      const cdata = chunkDoc.data() as Record<string, unknown>;
      const rows = Array.isArray(cdata.rows) ? cdata.rows : [];
      for (const item of rows) {
        if (typeof item === 'string') {
          const decoded = decodeProductRecordTuple(item, category);
          if (decoded) cloudRecords.push(decoded);
        }
      }
    }

    // Se havia registros pendentes locais ainda não enviados, preserva via merge idempotente
    const shouldPreserveLocalPending =
      local.cloudSyncStatus === 'pending' && local.records.length > 0;
    const finalRecords = shouldPreserveLocalPending
      ? mergeProductSalesRecords(cloudRecords, local.records).mergedRecords
      : cloudRecords;

    const hydrated: ProductSalesCategoryState = {
      category,
      records: finalRecords,
      lastImportedAt: lastImportedIso,
      lastFileName: typeof d.fileName === 'string' ? d.fileName : null,
      updatedAt: remoteUpdatedIso || nowIso,
      importedByUid: typeof d.importedByUid === 'string' ? d.importedByUid : null,
      importedByName: typeof d.importedByName === 'string' ? d.importedByName : null,
      importedByEmail: typeof d.importedByEmail === 'string' ? d.importedByEmail : null,
      chunkHashes: remoteChunkHashes,
      coveredRanges: shouldPreserveLocalPending
        ? mergeCoverageRanges([...coveredRanges, ...(local.coveredRanges || [])])
        : coveredRanges,
      importHistory,
      cloudSyncStatus: shouldPreserveLocalPending ? 'pending' : 'synced',
      cloudSyncError: shouldPreserveLocalPending ? local.cloudSyncError : null,
      isStaleCache: false,
      staleCacheReason: null,
      lastSuccessfulSyncAt: nowIso,
    };

    await saveLocalProductCategoryState(hydrated, resolvedUnit);
    return hydrated;
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'leitura');
    const code = details.code || 'unknown';
    const status = mapFirestoreErrorCodeToHttpStatus(code);
    console.warn('[relatorioProductSalesStore] Falha ao ler Firestore (cache preservado):', {
      category,
      unit: resolvedUnit,
      docId,
      code,
      status,
      message: details.message,
    });
    return {
      ...local,
      cloudSyncStatus:
        details.isOffline || code === 'resource-exhausted' ? 'pending' : 'error',
      cloudSyncError: details.message,
      isStaleCache: local.records.length > 0,
      staleCacheReason: details.message,
    };
  }
}

export async function loadAllSharedProductStates(
  unit?: UnitId
): Promise<Record<ProductSaleCategoryKey, ProductSalesCategoryState>> {
  const result = createEmptyAllProductStates();
  await Promise.all(
    PRODUCT_SALE_CATEGORY_KEYS.map(async (key) => {
      result[key] = await loadSharedProductCategoryState(key, unit);
    })
  );
  return result;
}

/**
 * Persiste uma prévia confirmada com mesclagem idempotente no cache local E no Firestore.
 * - Consultores podem importar (append-only merge, nunca apagam registros).
 * - Se não houver novos registros (reimportação idêntica), faz 0 gravações de chunk no Firestore.
 * - Em caso de cota esgotada (429) ou offline, mantém os registros no cache local marcados como `pending`.
 */
export async function confirmAndSaveProductImport(
  preview: ProductImportPreview,
  currentState: ProductSalesCategoryState,
  user?: ProductImportUserContext | null,
  unit?: UnitId
): Promise<SaveProductImportResult> {
  const resolvedUnit = normalizeUnitId(unit);
  const docId = resolveProductDocId(preview.category, resolvedUnit);
  const category = preview.category;
  if (!isValidProductSaleCategory(category)) {
    return {
      ok: false,
      state: currentState,
      cloudSync: 'error',
      addedCount: 0,
      duplicateCount: 0,
      chunksWritten: 0,
      skippedNoWrites: true,
      error: 'Categoria de produto inválida.',
    };
  }

  if (
    user?.role &&
    resolveEffectiveUnit({
      role: user.role,
      userUnits: user.unidades,
      userUnit: user.unidade,
      requestedUnit: resolvedUnit,
    }) !== resolvedUnit
  ) {
    return {
      ok: false,
      state: currentState,
      cloudSync: 'error',
      addedCount: 0,
      duplicateCount: 0,
      chunksWritten: 0,
      skippedNoWrites: true,
      error: 'Permissão negada: você só pode importar produtos para uma unidade autorizada.',
    };
  }

  const fbUser = auth.currentUser;
  const actorUid = fbUser?.uid || user?.uid || 'local-user';
  const actorName = String(
    user?.name || fbUser?.displayName || user?.email || fbUser?.email || 'Equipe Rodaleve'
  )
    .trim()
    .slice(0, 120);
  const actorEmail = (fbUser?.email || user?.email || undefined)?.trim().toLowerCase();

  // Garante mesclagem idempotente contra o estado atual
  const merged = mergeProductSalesRecords(currentState.records || [], preview.parsedRecords);
  const nowIso = new Date().toISOString();

  const newRange: ProductImportCoverageRange | null =
    preview.periodStart && preview.periodEnd
      ? { start: preview.periodStart, end: preview.periodEnd }
      : null;

  const nextCoveredRanges = newRange
    ? mergeCoverageRanges([...(currentState.coveredRanges || []), newRange])
    : mergeCoverageRanges(currentState.coveredRanges || []);

  const historyEntry: ProductImportHistoryEntry | null = newRange
    ? {
        id: `prd-${category}-${Date.now().toString(36)}`,
        category,
        periodStart: newRange.start,
        periodEnd: newRange.end,
        importedAt: nowIso,
        fileName: preview.fileName.slice(0, 255),
        rowCount: preview.validCount,
        addedCount: merged.addedCount,
        duplicateCount: merged.duplicateCount + preview.internalDuplicateCount,
        totalValue: preview.totalValue,
        totalUnits: preview.totalUnits,
        importedByName: actorName,
        ...(actorEmail ? { importedByEmail: actorEmail } : {}),
      }
    : null;

  const nextHistory = historyEntry
    ? [historyEntry, ...(currentState.importHistory || [])].slice(0, 30)
    : currentState.importHistory || [];

  const totalValueAfterMerge = Math.round(
    (merged.mergedRecords.reduce((acc, r) => acc + r.totalValue, 0) + Number.EPSILON) * 100
  ) / 100;
  const totalUnitsAfterMerge = Math.round(
    (merged.mergedRecords.reduce((acc, r) => acc + r.quantity, 0) + Number.EPSILON) * 1000
  ) / 1000;

  // Salva primeiro no cache local (nunca perde dados mesmo se Firestore der 429/offline)
  const localOptimisticState: ProductSalesCategoryState = {
    category,
    records: merged.mergedRecords,
    lastImportedAt: merged.addedCount > 0 ? nowIso : currentState.lastImportedAt || nowIso,
    lastFileName: preview.fileName,
    updatedAt: nowIso,
    importedByUid: actorUid,
    importedByName: actorName,
    importedByEmail: actorEmail || null,
    coveredRanges: nextCoveredRanges,
    importHistory: nextHistory,
    chunkHashes: currentState.chunkHashes,
    cloudSyncStatus: hasFirebaseStaffSession(fbUser) ? 'syncing' : 'local_only',
    cloudSyncError: null,
  };
  await saveLocalProductCategoryState(localOptimisticState, resolvedUnit);

  // Sem sessão Firebase Auth: permanece salvo no cache local
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    const localState: ProductSalesCategoryState = {
      ...localOptimisticState,
      cloudSyncStatus: 'local_only',
    };
    await saveLocalProductCategoryState(localState, resolvedUnit);
    return {
      ok: true,
      state: localState,
      cloudSync: 'local_only',
      addedCount: merged.addedCount,
      duplicateCount: merged.duplicateCount,
      chunksWritten: 0,
      skippedNoWrites: true,
    };
  }

  // Reimportação idêntica com base já sincronizada -> ZERO gravações extras (economia de cota)
  if (
    merged.addedCount === 0 &&
    currentState.cloudSyncStatus === 'synced' &&
    (!newRange ||
      (currentState.coveredRanges || []).some(
        (r) => r.start <= newRange.start && r.end >= newRange.end
      ))
  ) {
    const unchangedState: ProductSalesCategoryState = {
      ...currentState,
      cloudSyncStatus: 'synced',
      cloudSyncError: null,
    };
    await saveLocalProductCategoryState(unchangedState, resolvedUnit);
    return {
      ok: true,
      state: unchangedState,
      cloudSync: 'synced',
      addedCount: 0,
      duplicateCount: merged.duplicateCount,
      chunksWritten: 0,
      skippedNoWrites: true,
    };
  }

  // Re-lê metadados remotos rápidos para fazer merge seguro com o que outro funcionário possa ter subido
  let finalRecords = merged.mergedRecords;
  let finalHistory = nextHistory;
  let finalRanges = nextCoveredRanges;
  let prevChunkHashes: string[] = [];

  try {
    const metaRef = doc(firestore, COLLECTION_NAME, docId);
    const metaSnap = await withTimeout(
      getDoc(metaRef),
      READ_TIMEOUT_MS,
      `verificação de metadados (${docId})`
    );
    if (metaSnap.exists()) {
      const remoteData = metaSnap.data() as Record<string, unknown>;
      prevChunkHashes = Array.isArray(remoteData.chunkHashes)
        ? remoteData.chunkHashes.map((h) => String(h))
        : [];
      const remoteTotal = Number(remoteData.totalRows || 0);
      const remoteRanges = sanitizeCoveredRangesList(remoteData.coveredRanges);
      const remoteHistory = sanitizeProductImportHistory(remoteData.importHistory, category);

      // Se houver mais registros remotos do que tínhamos localmente, baixa e mescla (nunca apaga!)
      if (remoteTotal > (currentState.records || []).length) {
        const remoteChunksSnap = await withTimeout(
          getDocs(collection(firestore, COLLECTION_NAME, docId, 'chunks')),
          READ_TIMEOUT_MS,
          `mesclagem remota (${docId})`
        );
        const remoteRecords: ProductSaleRecord[] = [];
        remoteChunksSnap.docs.forEach((docSnap) => {
          const rows = Array.isArray((docSnap.data() as Record<string, unknown>).rows)
            ? ((docSnap.data() as Record<string, unknown>).rows as unknown[])
            : [];
          rows.forEach((r) => {
            if (typeof r === 'string') {
              const dec = decodeProductRecordTuple(r, category);
              if (dec) remoteRecords.push(dec);
            }
          });
        });
        finalRecords = mergeProductSalesRecords(remoteRecords, preview.parsedRecords).mergedRecords;
        finalRanges = mergeCoverageRanges([
          ...remoteRanges,
          ...(newRange ? [newRange] : []),
        ]);
        finalHistory = historyEntry
          ? [historyEntry, ...remoteHistory].slice(0, 30)
          : remoteHistory;
      }
    }

    const packedChunks = packProductRecordsIntoChunks(finalRecords);
    const nextChunkHashes = packedChunks.map((c) => c.contentHash);
    const dirtyChunks = packedChunks.filter(
      (chunk, idx) => prevChunkHashes[idx] !== chunk.contentHash
    );

    const finalTotalValue =
      Math.round(
        (finalRecords.reduce((acc, r) => acc + r.totalValue, 0) + Number.EPSILON) * 100
      ) / 100;
    const finalTotalUnits =
      Math.round(
        (finalRecords.reduce((acc, r) => acc + r.quantity, 0) + Number.EPSILON) * 1000
      ) / 1000;

    // Grava chunks alterados
    let chunksWritten = 0;
    for (const chunk of dirtyChunks) {
      const chunkRef = doc(firestore, COLLECTION_NAME, docId, 'chunks', getChunkDocId(chunk.chunkIndex));
      const batch = writeBatch(firestore);
      batch.set(chunkRef, {
        categoryKey: category,
        unit: resolvedUnit,
        chunkIndex: chunk.chunkIndex,
        v: chunk.v,
        rows: chunk.rows,
        rowCount: chunk.rowCount,
        contentHash: chunk.contentHash,
        updatedAt: serverTimestamp(),
      });
      await withTimeout(
        batch.commit(),
        WRITE_TIMEOUT_MS,
        `gravação chunk ${chunk.chunkIndex} (${docId})`
      );
      chunksWritten += 1;
    }

    // Grava metadados por último
    const metaPayload: Record<string, unknown> = {
      categoryKey: category,
      unit: resolvedUnit,
      importedByUid: fbUser.uid,
      importedByName: actorName,
      ...(actorEmail ? { importedByEmail: actorEmail } : {}),
      fileName: preview.fileName.slice(0, 255),
      totalRows: finalRecords.length,
      totalValue: finalTotalValue,
      totalUnits: finalTotalUnits,
      chunkCount: packedChunks.length,
      chunkHashes: nextChunkHashes,
      coveredRanges: finalRanges,
      importHistory: finalHistory,
      lastImportedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const metaBatch = writeBatch(firestore);
    metaBatch.set(metaRef, metaPayload);
    await withTimeout(metaBatch.commit(), WRITE_TIMEOUT_MS, `metadados produtos (${docId})`);

    const syncedState: ProductSalesCategoryState = {
      category,
      records: finalRecords,
      lastImportedAt: nowIso,
      lastFileName: preview.fileName,
      updatedAt: nowIso,
      importedByUid: fbUser.uid,
      importedByName: actorName,
      importedByEmail: actorEmail || null,
      chunkHashes: nextChunkHashes,
      coveredRanges: finalRanges,
      importHistory: finalHistory,
      cloudSyncStatus: 'synced',
      cloudSyncError: null,
      isStaleCache: false,
      staleCacheReason: null,
      lastSuccessfulSyncAt: nowIso,
    };
    await saveLocalProductCategoryState(syncedState, resolvedUnit);

    return {
      ok: true,
      state: syncedState,
      cloudSync: 'synced',
      addedCount: merged.addedCount,
      duplicateCount: merged.duplicateCount,
      chunksWritten,
      skippedNoWrites: chunksWritten === 0 && dirtyChunks.length === 0,
    };
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'gravação');
    const pendingState: ProductSalesCategoryState = {
      ...localOptimisticState,
      records: finalRecords,
      coveredRanges: finalRanges,
      importHistory: finalHistory,
      cloudSyncStatus:
        details.isOffline || details.code === 'resource-exhausted' ? 'pending' : 'error',
      cloudSyncError: details.message,
      isStaleCache: false,
      staleCacheReason: details.message,
    };
    await saveLocalProductCategoryState(pendingState, resolvedUnit);

    return {
      ok: false,
      state: pendingState,
      cloudSync:
        details.isOffline || details.code === 'resource-exhausted' ? 'pending' : 'error',
      addedCount: merged.addedCount,
      duplicateCount: merged.duplicateCount,
      chunksWritten: 0,
      skippedNoWrites: false,
      error: `Salvo no cache local (pendente na nuvem): ${details.message} · Total local: ${totalValueAfterMerge.toFixed(2)} (${totalUnitsAfterMerge} un.)`,
    };
  }
}

/**
 * Limpa a base de UMA categoria de produtos. Estritamente restrito a Gestor/Admin.
 */
export async function clearProductCategoryBase(
  category: ProductSaleCategoryKey,
  user?: ProductImportUserContext | null,
  unit?: UnitId
): Promise<{ ok: boolean; error?: string; state?: ProductSalesCategoryState }> {
  const resolvedUnit = normalizeUnitId(unit);
  const docId = resolveProductDocId(category, resolvedUnit);
  if (!isGestorOrAdminRole(user?.role)) {
    return {
      ok: false,
      error: 'Permissão negada: apenas Gestores e Administradores podem limpar a base de produtos.',
    };
  }

  const fbUser = auth.currentUser;
  if (!hasFirebaseStaffSession(fbUser) || !fbUser) {
    await clearLocalProductCategoryState(category, resolvedUnit);
    return {
      ok: true,
      state: createEmptyProductCategoryState(category),
    };
  }

  try {
    const chunksSnap = await withTimeout(
      getDocs(collection(firestore, COLLECTION_NAME, docId, 'chunks')),
      READ_TIMEOUT_MS,
      `listagem de chunks para limpeza (${docId})`
    );
    if (!chunksSnap.empty) {
      const batch = writeBatch(firestore);
      chunksSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
      await withTimeout(batch.commit(), WRITE_TIMEOUT_MS, `limpeza chunks (${docId})`);
    }

    const metaRef = doc(firestore, COLLECTION_NAME, docId);
    const metaBatch = writeBatch(firestore);
    metaBatch.set(metaRef, {
      categoryKey: category,
      unit: resolvedUnit,
      importedByUid: fbUser.uid,
      importedByName: String(user?.name || fbUser.displayName || fbUser.email || 'Gestor').slice(0, 120),
      ...(fbUser.email ? { importedByEmail: fbUser.email.toLowerCase() } : {}),
      fileName: '',
      totalRows: 0,
      totalValue: 0,
      totalUnits: 0,
      chunkCount: 0,
      chunkHashes: [],
      coveredRanges: [],
      importHistory: [],
      lastImportedAt: null,
      updatedAt: serverTimestamp(),
    });
    await withTimeout(metaBatch.commit(), WRITE_TIMEOUT_MS, `limpeza metadados (${docId})`);

    await clearLocalProductCategoryState(category, resolvedUnit);
    const empty: ProductSalesCategoryState = {
      ...createEmptyProductCategoryState(category),
      cloudSyncStatus: 'synced',
      lastSuccessfulSyncAt: new Date().toISOString(),
    };
    return { ok: true, state: empty };
  } catch (err) {
    const details = formatFirestoreErrorDetails(err, 'limpeza');
    return {
      ok: false,
      error: details.message,
    };
  }
}
