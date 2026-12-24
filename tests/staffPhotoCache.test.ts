import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearMemoryStaffPhotoCacheForTests,
  deleteStaffPhotoFromCacheSync,
  findCachedStaffPhoto,
  loadAllCachedStaffPhotos,
  saveStaffPhotoToCacheSync,
  STAFF_PHOTOS_FALLBACK_STORAGE_KEY,
} from '../src/lib/staffPhotoCache.ts';
import {
  combineProfilesWithInvites,
  findMatchingStaffProfile,
  loadCachedStaffInvites,
  loadCachedStaffProfiles,
  mergeTeamWithLegacyMigration,
  saveCachedStaffInvites,
  saveCachedStaffProfiles,
  STAFF_INVITES_CACHE_KEY,
  STAFF_PROFILES_CACHE_KEY,
  type StaffInviteDoc,
  type StaffProfileDoc,
} from '../src/lib/staffProfiles.ts';

function installMockLocalStorage(options?: { failKeys?: string[] }): Map<string, string> {
  const store = new Map<string, string>();
  const failKeys = new Set(options?.failKeys || []);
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
      if (failKeys.has(key) && value.includes('data:image/')) {
        const err = new Error('QuotaExceededError') as Error & { name?: string };
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(key, String(value));
    },
  };
  return store;
}

test('foto do consultor sobrevive a QuotaExceededError no cache de perfis/convites e resolve por alias/nome/email', async () => {
  const storage = installMockLocalStorage({
    failKeys: [STAFF_PROFILES_CACHE_KEY, STAFF_INVITES_CACHE_KEY],
  });
  clearMemoryStaffPhotoCacheForTests();

  const photoCarol = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/CAROL_TEST';
  const photoLazaro = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ/LAZARO';

  const profiles: StaffProfileDoc[] = [
    {
      uid: 'uid-carol',
      email: 'anacaroline@rodaleve.com.br',
      name: 'Ana Caroline',
      username: 'anacaroline',
      photoDataUrl: photoCarol,
      role: 'consultant',
      active: true,
      microworkAliases: ['CAROL', 'ANA CAROLINE'],
    },
  ];
  const invites: StaffInviteDoc[] = [
    {
      email: 'lazarovictor@rodaleve.com.br',
      name: 'Lazaro Victor',
      username: 'lazarovictor',
      photoDataUrl: photoLazaro,
      role: 'consultant',
      active: true,
      microworkAliases: ['LAZARO', 'LAZARO VICTOR'],
      createdByUid: 'admin',
    },
  ];

  // Mesmo com QuotaExceededError forçando strip em STAFF_PROFILES_CACHE_KEY / STAFF_INVITES_CACHE_KEY,
  // staffPhotoCache persiste e reidrata automaticamente.
  saveCachedStaffProfiles(profiles);
  saveCachedStaffInvites(invites);

  assert.equal((storage.get(STAFF_PROFILES_CACHE_KEY) || '').includes('CAROL_TEST'), false);
  assert.ok((storage.get(STAFF_PHOTOS_FALLBACK_STORAGE_KEY) || '').includes('CAROL_TEST'));

  const reloadedProfiles = loadCachedStaffProfiles();
  const reloadedInvites = loadCachedStaffInvites();
  assert.equal(reloadedProfiles[0].photoDataUrl, photoCarol);
  assert.equal(reloadedInvites[0].photoDataUrl, photoLazaro);

  // Mesmo se o Firestore retornar photoDataUrl vazio em cache local/429, combineProfilesWithInvites reidrata do cache
  const cloudWithoutPhotos: StaffProfileDoc[] = [
    {
      uid: 'uid-carol',
      email: 'anacaroline@rodaleve.com.br',
      name: 'Ana Caroline',
      username: 'anacaroline',
      photoDataUrl: '',
      role: 'consultant',
      active: true,
      microworkAliases: ['CAROL'],
    },
  ];
  const combined = combineProfilesWithInvites(cloudWithoutPhotos, [
    { ...invites[0], photoDataUrl: '' },
  ]);

  const byAlias = findMatchingStaffProfile(combined, { name: 'CAROL' });
  assert.equal(byAlias?.photoDataUrl, photoCarol);

  const byFirstNameToken = findMatchingStaffProfile(combined, { name: 'Lazaro' });
  assert.equal(byFirstNameToken?.photoDataUrl, photoLazaro);

  // Busca direta no staffPhotoCache (como no Termo sob cota 429)
  const allPhotos = await loadAllCachedStaffPhotos();
  assert.equal(findCachedStaffPhoto({ name: 'CAROL' }, allPhotos)?.photoDataUrl, photoCarol);
  assert.equal(findCachedStaffPhoto({ username: 'lazarovictor' }, allPhotos)?.photoDataUrl, photoLazaro);
});

test('remoção explícita limpa a foto do cache para exibir iniciais somente quando não há foto', () => {
  installMockLocalStorage();
  clearMemoryStaffPhotoCacheForTests();

  const photoUrl = '/uploads/avatar-kailane.jpg';
  saveStaffPhotoToCacheSync({
    uid: 'uid-kai',
    email: 'kailanealmeida@rodaleve.com.br',
    username: 'kailanealmeida',
    name: 'Kailane Almeida',
    microworkAliases: ['KAILANE'],
    photoDataUrl: photoUrl,
  });

  assert.equal(findCachedStaffPhoto({ name: 'KAILANE' })?.photoDataUrl, photoUrl);

  deleteStaffPhotoFromCacheSync({ email: 'kailanealmeida@rodaleve.com.br' });
  assert.equal(findCachedStaffPhoto({ name: 'KAILANE' }), null);

  const merged = mergeTeamWithLegacyMigration({
    legacyConsultants: [],
    invites: [],
    profiles: [],
    currentAdmin: null,
  });
  const kai = findMatchingStaffProfile(merged.combinedProfiles, { name: 'KAILANE' });
  assert.ok(kai);
  assert.equal(kai?.photoDataUrl || '', '');
});
