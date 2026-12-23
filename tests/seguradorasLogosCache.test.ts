import test from 'node:test';
import assert from 'node:assert/strict';
import type { SeguradoraLogoRecord } from '../src/types.ts';
import {
  clearMemoryLogoCacheForTests,
  deleteLogoFromCache,
  loadCachedInsurerLogos,
  loadCachedInsurerLogosSync,
  loadCachedRodaleveLogo,
  loadCachedRodaleveLogoSync,
  markLocalPendingLogoDeleteInCache,
  markLogoSyncedToCache,
  mergeRemoteLogosWithCache,
  readCachedLogosMetaSummary,
  RODALEVE_LOGO_CACHE_STORAGE_KEY,
  saveCachedRodaleveLogo,
  saveLocalPendingLogoToCache,
} from '../src/lib/seguradorasLogosCache.ts';
import {
  buildSeededBindingsList,
  findLogoUsingBindings,
} from '../src/lib/insurerBindings.ts';
import {
  enqueueOfflineMutation,
  listOfflineMutations,
  OFFLINE_QUEUE_STORAGE_KEY,
  removeOfflineMutation,
} from '../src/lib/offlineMutationQueue.ts';

function installMockLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  return store;
}

function makeSampleLogo(
  logoId: string,
  insurerName: string,
  entityType: 'Associação' | 'Seguradora'
): SeguradoraLogoRecord {
  const now = '2026-12-23T12:00:00.000Z';
  return {
    logoId,
    insurer_name: insurerName,
    entity_type: entityType,
    mime_type: 'image/png',
    data_url: `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAA${logoId.slice(0, 6)}`,
    updatedByUid: 'uid-admin',
    updatedByName: 'Administrador Rodaleve',
    createdAt: now,
    updatedAt: now,
  };
}

test('cache local guarda logos da nuvem com razão social/CNPJ e não apaga em snapshot vazio/fromCache', async () => {
  installMockLocalStorage();
  clearMemoryLogoCacheForTests();
  const seededBindings = buildSeededBindingsList();

  const ative = makeSampleLogo('ative-motos', 'Ative Motos', 'Associação');
  const tokio = makeSampleLogo('tokio-marine', 'Tokio Marine', 'Seguradora');

  const merged = await mergeRemoteLogosWithCache(
    {
      'ative-motos': ative,
      'tokio-marine': tokio,
    },
    {
      isAuthoritativeCloudSnapshot: true,
      bindings: seededBindings,
    }
  );

  assert.equal(Object.keys(merged).length, 2);
  assert.equal(merged['ative-motos'].cacheSource, 'cloud');
  assert.equal(merged['ative-motos'].pendingSync, false);
  assert.ok(merged['ative-motos'].cachedAt);
  assert.ok(
    (merged['tokio-marine'].linkedLegalNames || []).some((n) =>
      n.toLowerCase().includes('tokio marine seguradora')
    )
  );

  // Simula falha/cota ou snapshot fromCache vazio — cache local DEVE ser preservado
  const afterEmptyCache = await mergeRemoteLogosWithCache(
    {},
    {
      isAuthoritativeCloudSnapshot: false,
      bindings: seededBindings,
    }
  );
  assert.equal(Object.keys(afterEmptyCache).length, 2);
  assert.equal(afterEmptyCache['ative-motos'].data_url, ative.data_url);

  // Simula recarregamento limpando apenas a memória
  clearMemoryLogoCacheForTests();
  const reloaded = await loadCachedInsurerLogos();
  assert.equal(Object.keys(reloaded).length, 2);
  assert.equal(reloaded['tokio-marine'].insurer_name, 'Tokio Marine');
});

test('upload offline/sob cota salva logo como pendente, persiste após reload e resolve vínculo no Termo offline', async () => {
  const storage = installMockLocalStorage();
  clearMemoryLogoCacheForTests();
  const seededBindings = buildSeededBindingsList();

  const proMotos = makeSampleLogo('pro-motos', 'Pro Motos', 'Associação');
  const pendingRec = await saveLocalPendingLogoToCache(proMotos, seededBindings);
  assert.equal(pendingRec.pendingSync, true);
  assert.equal(pendingRec.cacheSource, 'local');

  // Enfileira mutação leve sem base64 na fila do localStorage
  enqueueOfflineMutation({
    entityType: 'seguradora_logo',
    entityId: proMotos.logoId,
    label: `Logo: ${proMotos.insurer_name}`,
    action: 'upsert',
    payload: {
      logoId: proMotos.logoId,
      insurer_name: proMotos.insurer_name,
      entity_type: proMotos.entity_type,
      mime_type: proMotos.mime_type,
      updatedAt: proMotos.updatedAt,
    },
    baseUpdatedAt: null,
    actor: { uid: 'local', name: 'Gestor', email: '' },
  });

  const queueRaw = storage.get(OFFLINE_QUEUE_STORAGE_KEY) || '';
  assert.equal(queueRaw.includes('data:image/png;base64,'), false);
  assert.equal(listOfflineMutations({ entityTypes: ['seguradora_logo'] }).length, 1);

  // Recarregamento simulado: limpa RAM e lê do cache persistido
  clearMemoryLogoCacheForTests();
  const afterReloadSync = loadCachedInsurerLogosSync();
  assert.equal(afterReloadSync['pro-motos']?.pendingSync, true);
  assert.equal(afterReloadSync['pro-motos']?.data_url, proMotos.data_url);

  // Snapshot remoto que ainda não tem 'pro-motos' NÃO pode apagar alteração pendente local
  const ative = makeSampleLogo('ative-motos', 'Ative Motos', 'Associação');
  const tokio = makeSampleLogo('tokio-marine', 'Tokio Marine', 'Seguradora');
  const withCloud = await mergeRemoteLogosWithCache(
    { 'ative-motos': ative, 'tokio-marine': tokio },
    { isAuthoritativeCloudSnapshot: true, bindings: seededBindings }
  );
  assert.equal(withCloud['pro-motos']?.pendingSync, true);
  assert.equal(withCloud['ative-motos']?.pendingSync, false);

  // Termo de Liberação offline resolve por razão social com cache local + bindings
  const ativeResolved = findLogoUsingBindings(
    'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
    '',
    seededBindings,
    withCloud
  );
  assert.equal(ativeResolved?.logoId, 'ative-motos');

  const tokioResolved = findLogoUsingBindings(
    'TOKIO MARINE SEGURADORA S/A',
    '',
    seededBindings,
    withCloud
  );
  assert.equal(tokioResolved?.logoId, 'tokio-marine');

  // Sincronização concluída limpa status pendente sem duplicar registro
  const synced = await markLogoSyncedToCache(proMotos, seededBindings);
  removeOfflineMutation(`seguradora_logo:${proMotos.logoId}`);
  assert.equal(synced.pendingSync, false);
  assert.equal(synced.cacheSource, 'cloud');
  assert.equal(Object.keys(readCachedLogosMetaSummary()).length, 3);
});

test('remoção offline oculta logo na lista e mantém pendência até sincronizar', async () => {
  installMockLocalStorage();
  clearMemoryLogoCacheForTests();

  const ative = makeSampleLogo('ative-motos', 'Ative Motos', 'Associação');
  await markLogoSyncedToCache(ative);
  await markLocalPendingLogoDeleteInCache('ative-motos', ative);

  const visible = await loadCachedInsurerLogos();
  assert.equal(visible['ative-motos'], undefined);

  const withDeletes = await loadCachedInsurerLogos({ includePendingDeletes: true });
  assert.equal(withDeletes['ative-motos']?.pendingSync, true);
  assert.equal(withDeletes['ative-motos']?.pendingAction, 'delete');

  await deleteLogoFromCache('ative-motos');
  const cleared = await loadCachedInsurerLogos({ includePendingDeletes: true });
  assert.equal(cleared['ative-motos'], undefined);
});

test('logo da Rodaleve do Gestor permanece disponível no cache local sem nuvem', async () => {
  const storage = installMockLocalStorage();
  clearMemoryLogoCacheForTests();

  const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0k';
  await saveCachedRodaleveLogo('/uploads/rodaleve-custom.png', sampleDataUrl);
  assert.ok(storage.has(RODALEVE_LOGO_CACHE_STORAGE_KEY));

  clearMemoryLogoCacheForTests();
  const syncHit = loadCachedRodaleveLogoSync('/uploads/rodaleve-custom.png');
  assert.equal(syncHit, sampleDataUrl);

  const asyncHit = await loadCachedRodaleveLogo('');
  assert.equal(asyncHit?.dataUrl, sampleDataUrl);
});
