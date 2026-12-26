import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import {
  INITIAL_FAQS,
  INITIAL_MODELS,
  INITIAL_PARTS,
  INITIAL_REVISION_TABS,
  INITIAL_SEGMENTS,
  INITIAL_SEO_SETTINGS,
  SEED_IMAGES,
  buildRevisionPartsForProfile,
  getCsvModelEntryByName,
  getDefaultTmoByModelName,
  getOfficialRevisionPartsByModelName,
  normalizeCanonicalPartCode,
  normalizeModelCatalogKey,
} from '../server/seedData.ts';
import { normalizeCalculatorSettings } from '../utils/revisionCalculator.ts';
import {
  DEFAULT_CLOUD_SYNC_CONFIG,
  normalizeCloudSyncConfig,
} from '../utils/bootstrapNormalize.ts';
import { normalizeUnitHoursValue } from '../utils/mediaUrl.ts';
import { defaultFreeFirstTwoLaborForModel } from '../utils/pricing.ts';
import type { CloudSyncConfig } from '../types.ts';
import { db } from './index.ts';
import {
  admins,
  faqs,
  integrations,
  models,
  partPrices,
  parts,
  revisionParts,
  revisionTabs,
  revisionTmo,
  segments,
  siteSettings,
  users,
} from './schema.ts';

export const DEFAULT_TRACKING_PIXELS_CONFIG = {
  gtm: { enabled: false, container_id: '' },
  ga4: { enabled: false, measurement_id: '' },
  google_ads: { enabled: false, ads_id: '', conversion_label: '' },
  meta_pixel: { enabled: false, pixel_id: '', domain_verification: '' },
  tiktok_pixel: { enabled: false, pixel_id: '' },
  google_search_console: { verification_code: '' },
};

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(12, secret.length - 4))}${secret.slice(-4)}`;
}

function chunkArray<T>(items: T[], size = 400): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

let seedPromise: Promise<void> | null = null;
let seededDone = false;

async function runCatalogAndTmoBackfillIfNeeded(): Promise<void> {
  const settingsRows = await db.select().from(siteSettings);
  const settingsMap = new Map(settingsRows.map((row) => [row.key, row.value]));
  const needsCsvFinalCatalog =
    settingsMap.get('catalog_honda_csv_final_2026_v1') !== '1';
  if (!needsCsvFinalCatalog) return;

  const nowIso = new Date().toISOString();

  // 1. Reconciliar peças oficiais sem duplicar códigos canônicos nem sobrescrever preços já sincronizados ao vivo
  const existingPartRows = await db.select().from(parts);
  const existingByCanon = new Map<string, (typeof existingPartRows)[number]>();
  for (const row of existingPartRows) {
    const canon = normalizeCanonicalPartCode(row.code);
    if (canon && !existingByCanon.has(canon)) {
      existingByCanon.set(canon, row);
    }
  }

  const missingSeedParts = INITIAL_PARTS.filter(
    (p) => !existingByCanon.has(normalizeCanonicalPartCode(p.code))
  );

  for (const batch of chunkArray(missingSeedParts, 200)) {
    await db
      .insert(parts)
      .values(
        batch.map((p) => ({
          code: p.code,
          description: p.description,
          unit: p.unit,
          defaultQty: p.default_qty,
          price: p.price,
          mode: p.mode,
          isOptional: p.is_optional,
          descricaoRecomendacao: p.descricao_recomendacao || '',
          microworkPrice: p.microwork_price,
          manualFallbackPrice: p.price > 0 ? p.price : null,
          manualFallbackUpdatedAt: p.price > 0 ? nowIso : null,
          syncStatus: p.sync_status,
          updatedAt: nowIso,
        }))
      )
      .onConflictDoNothing();
  }

  for (const seedPart of INITIAL_PARTS) {
    const canon = normalizeCanonicalPartCode(seedPart.code);
    const existing = existingByCanon.get(canon);
    if (!existing) continue;

    const existingPrice = Number(existing.price) || 0;
    const syncText = String(existing.syncStatus || '');
    const isManualOverride =
      existing.mode === 'manual' || syncText.startsWith('Manual');
    const hasLiveErpSync = syncText.includes('Atualizado MicroWork');

    if (seedPart.price_pending) {
      if (existingPrice <= 0) {
        await db
          .update(parts)
          .set({
            description: seedPart.description,
            unit: seedPart.unit,
            microworkPrice: null,
            syncStatus: seedPart.sync_status,
            updatedAt: nowIso,
          })
          .where(eq(parts.code, existing.code));
      }
      continue;
    }

    if (
      seedPart.price > 0 &&
      (existingPrice <= 0 || (!isManualOverride && !hasLiveErpSync))
    ) {
      await db
        .update(parts)
        .set({
          description: seedPart.description,
          unit: seedPart.unit,
          defaultQty: seedPart.default_qty,
          price: seedPart.price,
          microworkPrice: seedPart.microwork_price,
          manualFallbackPrice: seedPart.price,
          manualFallbackUpdatedAt: nowIso,
          syncStatus: seedPart.sync_status,
          updatedAt: nowIso,
        })
        .where(eq(parts.code, existing.code));
    }
  }

  const allPartsAfter = await db.select({ code: parts.code }).from(parts);
  const canonicalToActualCode = new Map<string, string>();
  for (const row of allPartsAfter) {
    const canonical = normalizeCanonicalPartCode(row.code);
    if (canonical && !canonicalToActualCode.has(canonical)) {
      canonicalToActualCode.set(canonical, row.code);
    }
  }

  // 2. Garantir modelos faltantes + completar FORZA 350 sem duplicar equivalências nem apagar fotos personalizadas
  let allModels = await db.select().from(models).orderBy(asc(models.id));
  const modelByCatalogKey = new Map<string, (typeof allModels)[number]>();
  const modelByExactName = new Map<string, (typeof allModels)[number]>();
  for (const row of allModels) {
    modelByExactName.set(row.name.trim().toLowerCase(), row);
    const key = normalizeModelCatalogKey(row.name);
    if (key && !modelByCatalogKey.has(key)) {
      modelByCatalogKey.set(key, row);
    }
  }

  const newlyInsertedModelKeys = new Set<string>();
  const genericSeedImgRegex = /^\/src\/assets\/images\/moto_/i;

  for (const seedModel of INITIAL_MODELS) {
    const catalogKey = normalizeModelCatalogKey(seedModel.name);
    const isHornet1000Seed =
      seedModel.name.trim().toLowerCase() === 'cb hornet 1000';
    const existing =
      (catalogKey ? modelByCatalogKey.get(catalogKey) : undefined) ||
      modelByExactName.get(seedModel.name.trim().toLowerCase()) ||
      (isHornet1000Seed ? modelByExactName.get('cb 1000 hornet') : undefined);

    if (!existing) {
      const [inserted] = await db
        .insert(models)
        .values({
          name: seedModel.name,
          segmentSlug: seedModel.segment_slug,
          imageUrl: seedModel.image_url,
          hidden: seedModel.hidden,
          sortOrder: seedModel.sort_order,
          oilLiters: seedModel.oil_liters ?? null,
          oilSaleMode: seedModel.oil_sale_mode ?? 'exact',
          freeFirstTwoLabor: defaultFreeFirstTwoLaborForModel(seedModel.name) ? 1 : 0,
        })
        .returning();
      if (inserted) {
        allModels.push(inserted);
        modelByExactName.set(inserted.name.trim().toLowerCase(), inserted);
        if (catalogKey) {
          modelByCatalogKey.set(catalogKey, inserted);
          newlyInsertedModelKeys.add(catalogKey);
        }
      }
      continue;
    }

    const patch: Partial<typeof models.$inferInsert> = {};
    if (
      seedModel.image_url.startsWith('/images/motos/') &&
      (!existing.imageUrl || genericSeedImgRegex.test(existing.imageUrl.trim()))
    ) {
      patch.imageUrl = seedModel.image_url;
    }
    if (existing.oilLiters === null && seedModel.oil_liters != null) {
      patch.oilLiters = seedModel.oil_liters;
    }
    if (!existing.oilSaleMode && seedModel.oil_sale_mode) {
      patch.oilSaleMode = seedModel.oil_sale_mode;
    }
    if (
      (catalogKey === 'forza350' ||
        catalogKey === 'cbr1000rrr' ||
        catalogKey === 'gl1800goldwing') &&
      existing.hidden === 1
    ) {
      patch.hidden = 0;
    }
    if (catalogKey === 'gl1800goldwing' && existing.name !== 'GL 1800 Gold Wing') {
      patch.name = 'GL 1800 Gold Wing';
    }
    if (Object.keys(patch).length > 0) {
      await db.update(models).set(patch).where(eq(models.id, existing.id));
      Object.assign(existing, patch);
    }
  }

  // 3. Reconciliar peças das revisões 1 a 7 (individuais + kits + óleo HOP) sem duplicar nem apagar opcionais
  const existingRevParts = await db.select().from(revisionParts);
  const rowsByModelRev = new Map<string, Array<(typeof existingRevParts)[number]>>();
  for (const row of existingRevParts) {
    const mapKey = `${row.modelId}:${row.revisionNumber}`;
    let list = rowsByModelRev.get(mapKey);
    if (!list) {
      list = [];
      rowsByModelRev.set(mapKey, list);
    }
    list.push(row);
  }

  const revRowsToInsert: Array<{
    modelId: number;
    revisionNumber: number;
    partCode: string;
    quantity: number;
  }> = [];

  const largeDisplacement350PlusKeys = new Set([
    'forza350',
    'cb500x',
    'cbhornet500',
    'nx500',
    'cb650r',
    'cbr650r',
    'cbhornet750',
    'nc750x',
    'nc750xdct',
    'xl750transalp',
    'xadv',
    'cb1000r',
    'cbr1000rrr',
    'crf1100africatwin',
    'crf1100africatwindct',
    'gl1800goldwing',
  ]);
  const spuriousLegacyOilRev246Codes = new Set([
    '08233M99200',
    '082332MB024',
    '082342MAK1LD1',
    '90401KRMR20',
    '15410MFJD01',
  ]);

  const supersededMap: Array<{ legacyCanon: string; officialCanon: string }> = [
    { legacyCanon: '90401KRMR20', officialCanon: '9410912000' },
    { legacyCanon: '90401KRMR20', officialCanon: '90401KWPF00' },
    { legacyCanon: '15410MFJD01', officialCanon: '15410MFJD02' },
    { legacyCanon: '15412MGSD01', officialCanon: '15412MGSD21' },
  ];

  for (const model of allModels) {
    const catalogKey = normalizeModelCatalogKey(model.name);
    const seedModel =
      INITIAL_MODELS.find(
        (m) =>
          (catalogKey && normalizeModelCatalogKey(m.name) === catalogKey) ||
          m.name.trim().toLowerCase() === model.name.trim().toLowerCase()
      ) ?? null;
    const isLarge350Plus = Boolean(catalogKey && largeDisplacement350PlusKeys.has(catalogKey));
    const isNewlyAddedOrIncomplete =
      Boolean(catalogKey && newlyInsertedModelKeys.has(catalogKey)) ||
      catalogKey === 'forza350';

    for (let rev = 1; rev <= 7; rev++) {
      const mapKey = `${model.id}:${rev}`;
      const currentRows = rowsByModelRev.get(mapKey) ?? [];
      const currentCanonSet = new Set(
        currentRows.map((r) => normalizeCanonicalPartCode(r.partCode))
      );

      const officialItems = getOfficialRevisionPartsByModelName(model.name, rev);
      const officialCanonSet = new Set(
        officialItems.map((item) => normalizeCanonicalPartCode(item.part_code))
      );

      // Remove troca de óleo/arruela/filtro legada apenas nas revisões pares (2, 4, 6) de 350cc+ onde o manual Honda não prevê troca
      if (isLarge350Plus && (rev === 2 || rev === 4 || rev === 6)) {
        for (const row of currentRows) {
          const canon = normalizeCanonicalPartCode(row.partCode);
          if (spuriousLegacyOilRev246Codes.has(canon) && !officialCanonSet.has(canon)) {
            await db.delete(revisionParts).where(eq(revisionParts.id, row.id));
            currentCanonSet.delete(canon);
          }
        }
      }

      // Substitui códigos genéricos antigos pelo código exato oficial desta revisão quando presente no CSV
      for (const pair of supersededMap) {
        if (
          officialCanonSet.has(pair.officialCanon) &&
          currentCanonSet.has(pair.legacyCanon) &&
          !currentCanonSet.has(pair.officialCanon)
        ) {
          for (const row of currentRows) {
            if (normalizeCanonicalPartCode(row.partCode) === pair.legacyCanon) {
              await db.delete(revisionParts).where(eq(revisionParts.id, row.id));
              currentCanonSet.delete(pair.legacyCanon);
            }
          }
        }
      }

      // Insere ou atualiza quantidade de todas as peças e kits oficiais do CSV
      for (const item of officialItems) {
        const canonical = normalizeCanonicalPartCode(item.part_code);
        if (!canonical) continue;
        const actualCode = canonicalToActualCode.get(canonical);
        if (!actualCode) continue;

        const existingRow = currentRows.find(
          (r) => normalizeCanonicalPartCode(r.partCode) === canonical && currentCanonSet.has(canonical)
        );
        if (existingRow) {
          if (Math.abs(Number(existingRow.quantity) - Number(item.quantity)) > 0.0001) {
            await db
              .update(revisionParts)
              .set({ quantity: item.quantity })
              .where(eq(revisionParts.id, existingRow.id));
          }
          continue;
        }

        revRowsToInsert.push({
          modelId: model.id,
          revisionNumber: rev,
          partCode: actualCode,
          quantity: item.quantity,
        });
        currentCanonSet.add(canonical);
      }

      // Completa óleo genuíno HOP (apenas se a revisão ainda não possuir nenhum óleo de motor) e opcionais de oficina
      if (seedModel) {
        const engineOilCodes = new Set(['08233M99200', '082342MAK1LD1', '082332MB024']);
        let hasAnyEngineOil = Array.from(currentCanonSet).some((code) => engineOilCodes.has(code));
        const profileItems = buildRevisionPartsForProfile(seedModel.profile, rev);
        for (const profItem of profileItems) {
          const canon = normalizeCanonicalPartCode(profItem.part_code);
          if (!canon || currentCanonSet.has(canon)) continue;
          const isOilCode = engineOilCodes.has(canon);
          if (isOilCode && hasAnyEngineOil) continue;
          const actualCode = canonicalToActualCode.get(canon);
          if (!actualCode) continue;
          const seedPartDef = INITIAL_PARTS.find(
            (sp) => normalizeCanonicalPartCode(sp.code) === canon
          );
          const isOilOrWorkshop =
            Boolean(seedPartDef?.is_optional) ||
            isOilCode ||
            canon === '1000000';
          if (isNewlyAddedOrIncomplete || isOilOrWorkshop) {
            revRowsToInsert.push({
              modelId: model.id,
              revisionNumber: rev,
              partCode: actualCode,
              quantity: profItem.quantity,
            });
            currentCanonSet.add(canon);
            if (isOilCode) hasAnyEngineOil = true;
          }
        }
      }
    }
  }

  for (const batch of chunkArray(revRowsToInsert, 400)) {
    await db.insert(revisionParts).values(batch);
  }

  // 4. Atualizar TMO de 1ª a 7ª revisão para os 27 modelos oficiais conforme CSV
  const csvModelsWithTmo = allModels.filter((m) => getCsvModelEntryByName(m.name) !== null);
  for (const model of csvModelsWithTmo) {
    const defaults = getDefaultTmoByModelName(model.name);
    if (!defaults || defaults.length === 0) continue;
    for (let rev = 1; rev <= 7; rev++) {
      const hours = defaults[rev - 1];
      if (hours == null || !Number.isFinite(hours)) continue;
      await db
        .insert(revisionTmo)
        .values({
          modelId: model.id,
          revisionNumber: rev,
          tmoHours: hours,
        })
        .onConflictDoUpdate({
          target: [revisionTmo.modelId, revisionTmo.revisionNumber],
          set: { tmoHours: hours },
        });
    }
  }

  // Garante TMO para modelos fora do CSV que possuam template padrão
  const existingTmoRows = await db
    .select({
      modelId: revisionTmo.modelId,
      revisionNumber: revisionTmo.revisionNumber,
    })
    .from(revisionTmo);
  const existingTmoKeys = new Set(
    existingTmoRows.map((row) => `${row.modelId}:${row.revisionNumber}`)
  );
  const missingTmoRows: Array<{
    modelId: number;
    revisionNumber: number;
    tmoHours: number;
  }> = [];
  for (const model of allModels) {
    const defaults = getDefaultTmoByModelName(model.name);
    if (!defaults || defaults.length === 0) continue;
    for (let rev = 1; rev <= 7; rev++) {
      const hours = defaults[rev - 1];
      if (hours == null || !Number.isFinite(hours)) continue;
      if (existingTmoKeys.has(`${model.id}:${rev}`)) continue;
      missingTmoRows.push({
        modelId: model.id,
        revisionNumber: rev,
        tmoHours: hours,
      });
    }
  }
  for (const batch of chunkArray(missingTmoRows, 400)) {
    await db.insert(revisionTmo).values(batch).onConflictDoNothing();
  }

  await db
    .insert(siteSettings)
    .values([
      { key: 'catalog_honda_2026_04_seeded', value: '1' },
      { key: 'tmo_honda_2026_04_seeded', value: '1' },
      { key: 'catalog_honda_csv_final_2026_v1', value: '1' },
    ])
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value: '1' },
    });
}

async function runCatalogV2CleanupIfNeeded(): Promise<void> {
  const existingSetting = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.key, 'catalog_honda_csv_final_2026_v2'));
  if (existingSetting[0]?.value === '1') return;

  const allModels = await db.select().from(models).orderBy(asc(models.id));

  // 1. Publicar CBR 1000 RR-R Fireblade SP e GL 1800 Gold Wing (normalizando o nome oficial do CSV)
  for (const m of allModels) {
    const key = normalizeModelCatalogKey(m.name);
    if (key === 'cbr1000rrr' && m.hidden !== 0) {
      await db.update(models).set({ hidden: 0 }).where(eq(models.id, m.id));
    }
    if (key === 'gl1800goldwing') {
      const patch: Partial<typeof models.$inferInsert> = {};
      if (m.hidden !== 0) patch.hidden = 0;
      if (m.name !== 'GL 1800 Gold Wing') patch.name = 'GL 1800 Gold Wing';
      if (Object.keys(patch).length > 0) {
        await db.update(models).set(patch).where(eq(models.id, m.id));
      }
    }
  }

  // 2. Remover duplicidade de Hornet 1000 preservando o card com foto real enviada (CB 1000 Hornet)
  const hornet1000Matches = allModels.filter((m) => {
    const lower = m.name.trim().toLowerCase();
    return lower === 'cb 1000 hornet' || lower === 'cb hornet 1000';
  });
  let removedModelIds: number[] = [];
  if (hornet1000Matches.length > 1) {
    const sorted = [...hornet1000Matches].sort((a, b) => {
      const aCustom = a.imageUrl && !/^\/src\/assets\/images\/moto_/i.test(a.imageUrl) ? 0 : 1;
      const bCustom = b.imageUrl && !/^\/src\/assets\/images\/moto_/i.test(b.imageUrl) ? 0 : 1;
      if (aCustom !== bCustom) return aCustom - bCustom;
      return a.id - b.id;
    });
    const toRemove = sorted.slice(1);
    removedModelIds = toRemove.map((m) => m.id);
    for (const dup of toRemove) {
      await db.delete(revisionParts).where(eq(revisionParts.modelId, dup.id));
      await db.delete(revisionTmo).where(eq(revisionTmo.modelId, dup.id));
      await db.delete(models).where(eq(models.id, dup.id));
    }
  }

  // Limpar ids removidos de visual_builder.modelOrder se presente
  if (removedModelIds.length > 0) {
    const [vbRow] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, 'visual_builder'));
    if (vbRow?.value) {
      try {
        const parsed = JSON.parse(vbRow.value) as Record<string, unknown>;
        if (Array.isArray(parsed.modelOrder)) {
          const removeSet = new Set(removedModelIds);
          parsed.modelOrder = parsed.modelOrder.filter((id) => !removeSet.has(Number(id)));
          await db
            .update(siteSettings)
            .set({ value: JSON.stringify(parsed) })
            .where(eq(siteSettings.key, 'visual_builder'));
        }
      } catch {
        // ignore invalid JSON
      }
    }
  }

  // 3. Remover óleos e filtros duplicados em revision_parts
  const allRevParts = await db.select().from(revisionParts);
  const byModelRev = new Map<string, Array<(typeof allRevParts)[number]>>();
  for (const row of allRevParts) {
    const k = `${row.modelId}:${row.revisionNumber}`;
    const list = byModelRev.get(k) || [];
    list.push(row);
    byModelRev.set(k, list);
  }
  const modelKeyById = new Map<number, string>();
  for (const m of allModels) {
    if (removedModelIds.includes(m.id)) continue;
    modelKeyById.set(m.id, normalizeModelCatalogKey(m.name));
  }

  const idsToDelete: number[] = [];
  for (const [k, rows] of byModelRev.entries()) {
    const [modelIdStr, revStr] = k.split(':');
    const modelId = Number(modelIdStr);
    const rev = Number(revStr);
    const catalogKey = modelKeyById.get(modelId) || '';
    const canons = new Set(rows.map((r) => normalizeCanonicalPartCode(r.partCode)));

    // Se houver 082342MAK1LD1 (Full Synthetic) e 08233M99200 (Semissintético), manter apenas o Full Synthetic pré-existente
    if (canons.has('082342MAK1LD1') && canons.has('08233M99200')) {
      for (const r of rows) {
        if (normalizeCanonicalPartCode(r.partCode) === '08233M99200') {
          idsToDelete.push(r.id);
        }
      }
    }

    // Se houver 15410MFJD02 e 15410MFJD01, remover o código legado duplicado
    if (canons.has('15410MFJD02') && canons.has('15410MFJD01')) {
      for (const r of rows) {
        if (normalizeCanonicalPartCode(r.partCode) === '15410MFJD01') {
          idsToDelete.push(r.id);
        }
      }
    }

    // Para NC 750X DCT, Africa Twin DCT e Gold Wing: CSV usa apenas 15412MGSD21 nas revisões 1 e 5
    if (
      catalogKey === 'nc750xdct' ||
      catalogKey === 'crf1100africatwindct' ||
      catalogKey === 'gl1800goldwing'
    ) {
      for (const r of rows) {
        const c = normalizeCanonicalPartCode(r.partCode);
        if (c === '15412MGSD01') idsToDelete.push(r.id);
        if (c === '15412MGSD21' && rev !== 1 && rev !== 5) idsToDelete.push(r.id);
      }
    }
    // Para X-ADV: 15412MGSD01 só consta nas revisões 1 e 5 (2022~2025)
    if (catalogKey === 'xadv' && rev !== 1 && rev !== 5) {
      for (const r of rows) {
        if (normalizeCanonicalPartCode(r.partCode) === '15412MGSD01') {
          idsToDelete.push(r.id);
        }
      }
    }
  }

  for (const id of new Set(idsToDelete)) {
    await db.delete(revisionParts).where(eq(revisionParts.id, id));
  }

  await db
    .insert(siteSettings)
    .values({ key: 'catalog_honda_csv_final_2026_v2', value: '1' })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value: '1' },
    });
}

async function applyOilLaborUpdates20261226IfNeeded(): Promise<void> {
  const flag = await db.select().from(siteSettings).where(eq(siteSettings.key, 'oil_labor_20261226_v2'));
  if (flag[0]?.value === '1') return;
  await db.execute(sql`UPDATE models SET oil_sale_mode = 'closed_bottle_1l' WHERE upper(name) LIKE '%X-ADV%'`);
  await db.execute(sql`UPDATE models SET oil_sale_mode = 'closed_bottle_1l' WHERE upper(name) LIKE '%CB 1000R%BLACK%' OR upper(name) LIKE '%CBR 650R%'`);
  await db.execute(sql`UPDATE models SET labor_price = 550 WHERE upper(name) LIKE '%CB 1000R%BLACK%' OR upper(name) LIKE '%CBR 1000%RR%'`);
  await db.execute(sql`UPDATE models SET labor_price = 440 WHERE upper(name) LIKE '%CBR 650R%' OR upper(name) LIKE '%CRF 450%'`);
  await db.execute(sql`UPDATE models SET labor_price = 280 WHERE upper(name) LIKE '%CRF 300F%' OR upper(name) LIKE '%CRF 250F%'`);
  await db.execute(sql`UPDATE revision_parts SET part_code = '082332MB024', quantity = 1 WHERE part_code = '08233M99200' AND model_id IN (SELECT id FROM models WHERE upper(name) LIKE '%X-ADV%')`); await db.execute(sql`UPDATE revision_parts SET part_code = '082342MAK1LD1', quantity = 1 WHERE part_code = '08233M99200' AND model_id IN (SELECT id FROM models WHERE upper(name) LIKE '%CB 1000R%BLACK%' OR upper(name) LIKE '%CBR 650R%')`); await db.execute(sql`UPDATE faqs SET answer = answer || ' Exceção: modelos CRF e TRX têm mão de obra cobrada normalmente desde a 1ª revisão.' WHERE question LIKE '%gratuita%' AND answer NOT LIKE '%CRF%'`); await db.insert(siteSettings).values({ key: 'oil_labor_20261226_v2', value: '1' }).onConflictDoUpdate({ target: siteSettings.key, set: { value: '1' } });
}

async function backfillPartsContingencyFallbackIfNeeded(): Promise<void> {
  const settingsRows = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.key, 'parts_contingency_backfilled_v2'));
  if (settingsRows[0]?.value === '1') return;

  const nowIso = new Date().toISOString();
  // Garante compatibilidade imediata em bancos existentes populando o preço de contingência com ValorBaseVenda/último preço salvo válido
  await db.execute(
    sql`UPDATE parts SET manual_fallback_price = COALESCE(NULLIF(microwork_price, 0), NULLIF(price, 0)), manual_fallback_updated_at = COALESCE(NULLIF(updated_at, ''), ${nowIso}) WHERE (manual_fallback_price IS NULL OR manual_fallback_price <= 0) AND (price > 0 OR (microwork_price IS NOT NULL AND microwork_price > 0))`
  );
  await db
    .insert(siteSettings)
    .values({ key: 'parts_contingency_backfilled_v2', value: '1' })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value: '1' },
    });
}

async function applyFreeFirstTwoLaborBackfillIfNeeded(): Promise<void> {
  const flag = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.key, 'free_first_two_labor_backfilled_v1'));
  if (flag[0]?.value === '1') return;

  await db.execute(
    sql`UPDATE models SET free_first_two_labor = 0 WHERE upper(name) ~ '(CRF\\s*(250|300|450)|TRX\\s*420)'`
  );
  await db
    .insert(siteSettings)
    .values({ key: 'free_first_two_labor_backfilled_v1', value: '1' })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value: '1' },
    });
}

async function applyMotoWebpImagesBackfillIfNeeded(): Promise<void> {
  const flag = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.key, 'moto_webp_images_v1'));
  if (flag[0]?.value === '1') return;

  const legacyToWebp: Array<[string, string]> = [
    ['/images/motos/forza-350.png', SEED_IMAGES.forza350],
    ['/images/motos/cbr-650r.png', SEED_IMAGES.cbr650r],
    ['/images/motos/x-adv.png', SEED_IMAGES.xadv],
    ['/images/motos/cb-1000r-black-edition.png', SEED_IMAGES.cb1000r],
    ['/images/motos/cbr-1000-rr-r-fireblade-sp.png', SEED_IMAGES.cbr1000rrr],
    ['/images/motos/gl-1800-gold-wing.png', SEED_IMAGES.goldwing1800],
  ];
  for (const [legacyUrl, webpUrl] of legacyToWebp) {
    await db
      .update(models)
      .set({ imageUrl: webpUrl })
      .where(eq(models.imageUrl, legacyUrl));
  }
  await db
    .insert(siteSettings)
    .values({ key: 'moto_webp_images_v1', value: '1' })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value: '1' },
    });
}

async function runInitialSeedIfEmpty(): Promise<void> {
  await db.execute(
    sql`ALTER TABLE models ADD COLUMN IF NOT EXISTS free_first_two_labor integer NOT NULL DEFAULT 1`
  );
  const [{ total: segTotal }] = await db.select({ total: count() }).from(segments);
  const [{ total: adminTotal }] = await db.select({ total: count() }).from(admins);
  if (Number(segTotal) > 0 && Number(adminTotal) > 0) {
    await runCatalogAndTmoBackfillIfNeeded();
    await runCatalogV2CleanupIfNeeded();
    await backfillPartsContingencyFallbackIfNeeded();
    await applyOilLaborUpdates20261226IfNeeded();
    await applyFreeFirstTwoLaborBackfillIfNeeded();
    await applyMotoWebpImagesBackfillIfNeeded();
    seededDone = true;
    return;
  }

  const nowIso = new Date().toISOString();
  const sqlitePath = path.resolve(process.cwd(), 'data', 'rodaleve.db');

  // If a local SQLite database exists from prior usage and Cloud SQL is empty, migrate its data once in batches
  if (Number(segTotal) === 0 && fs.existsSync(sqlitePath)) {
    try {
      const { default: Database } = await import('better-sqlite3');
      const sqlite = new Database(sqlitePath, { readonly: true });
      const sqliteSegs = sqlite
        .prepare('SELECT slug, name, visible, sort_order FROM segments ORDER BY sort_order ASC, id ASC')
        .all() as Array<Record<string, unknown>>;
      const sqliteTabs = sqlite
        .prepare(
          'SELECT revision_number, label, subtitle, visible, sort_order FROM revision_tabs ORDER BY sort_order ASC, revision_number ASC'
        )
        .all() as Array<Record<string, unknown>>;
      const sqliteParts = sqlite
        .prepare(
          'SELECT code, description, unit, default_qty, price, mode, is_optional, microwork_price, sync_status, updated_at FROM parts'
        )
        .all() as Array<Record<string, unknown>>;
      const sqliteModels = sqlite
        .prepare('SELECT id, name, segment_slug, image_url, hidden, sort_order FROM models ORDER BY id ASC')
        .all() as Array<Record<string, unknown>>;
      const sqliteRevParts = sqlite
        .prepare('SELECT model_id, revision_number, part_code, quantity FROM revision_parts ORDER BY id ASC')
        .all() as Array<Record<string, unknown>>;
      const sqliteFaqs = sqlite
        .prepare('SELECT question, answer, sort_order FROM faqs ORDER BY sort_order ASC, id ASC')
        .all() as Array<Record<string, unknown>>;
      const sqliteSettings = sqlite
        .prepare('SELECT key, value FROM site_settings')
        .all() as Array<{ key: string; value: string }>;
      const sqliteInts = sqlite
        .prepare('SELECT key, name, config_json, secret_value, active, updated_at FROM integrations')
        .all() as Array<Record<string, unknown>>;
      const sqliteAdmins = sqlite
        .prepare('SELECT email, password_hash, name, role, created_at FROM admins')
        .all() as Array<Record<string, unknown>>;
      sqlite.close();

      if (sqliteSegs.length > 0) {
        await db.transaction(async (tx) => {
          await tx
            .insert(segments)
            .values(
              sqliteSegs.map((s) => ({
                slug: String(s.slug),
                name: String(s.name),
                visible: Number(s.visible ?? 1),
                sortOrder: Number(s.sort_order ?? 0),
              }))
            )
            .onConflictDoNothing();

          if (sqliteTabs.length > 0) {
            await tx
              .insert(revisionTabs)
              .values(
                sqliteTabs.map((t) => ({
                  revisionNumber: Number(t.revision_number),
                  label: String(t.label),
                  subtitle: String(t.subtitle || ''),
                  visible: Number(t.visible ?? 1),
                  sortOrder: Number(t.sort_order ?? 0),
                }))
              )
              .onConflictDoNothing();
          }

          if (sqliteParts.length > 0) {
            await tx
              .insert(parts)
              .values(
                sqliteParts.map((p) => ({
                  code: String(p.code),
                  description: String(p.description),
                  unit: String(p.unit || 'UN'),
                  defaultQty: Number(p.default_qty ?? 1),
                  price: Number(p.price ?? 0),
                  mode: String(p.mode || 'auto'),
                  isOptional: Number(p.is_optional ?? 0),
                  microworkPrice: p.microwork_price != null ? Number(p.microwork_price) : null,
                  syncStatus: String(p.sync_status || 'Manual'),
                  updatedAt: String(p.updated_at || nowIso),
                }))
              )
              .onConflictDoNothing();
          }

          if (sqliteModels.length > 0) {
            await tx
              .insert(models)
              .values(
                sqliteModels.map((m) => ({
                  id: Number(m.id),
                  name: String(m.name),
                  segmentSlug: String(m.segment_slug),
                  imageUrl: String(m.image_url || ''),
                  hidden: Number(m.hidden ?? 0),
                  sortOrder: Number(m.sort_order ?? 0),
                }))
              )
              .onConflictDoNothing();
          }

          if (sqliteRevParts.length > 0) {
            const revValues = sqliteRevParts.map((rp) => ({
              modelId: Number(rp.model_id),
              revisionNumber: Number(rp.revision_number),
              partCode: String(rp.part_code),
              quantity: Number(rp.quantity ?? 1),
            }));
            for (const batch of chunkArray(revValues, 400)) {
              await tx.insert(revisionParts).values(batch);
            }
          }

          if (sqliteFaqs.length > 0) {
            await tx.insert(faqs).values(
              sqliteFaqs.map((f) => ({
                question: String(f.question),
                answer: String(f.answer),
                sortOrder: Number(f.sort_order ?? 0),
              }))
            );
          }

          if (sqliteSettings.length > 0) {
            await tx
              .insert(siteSettings)
              .values(sqliteSettings.map((st) => ({ key: st.key, value: st.value })))
              .onConflictDoNothing();
          }

          if (sqliteInts.length > 0) {
            await tx
              .insert(integrations)
              .values(
                sqliteInts.map((it) => ({
                  key: String(it.key),
                  name: String(it.name),
                  configJson: String(it.config_json),
                  secretValue: String(it.secret_value || ''),
                  active: Number(it.active ?? 1),
                  updatedAt: String(it.updated_at || nowIso),
                }))
              )
              .onConflictDoNothing();
          }

          if (sqliteAdmins.length > 0) {
            await tx
              .insert(admins)
              .values(
                sqliteAdmins.map((a) => ({
                  email: String(a.email).toLowerCase(),
                  passwordHash: String(a.password_hash || hashPassword('Rodaleve@2026')),
                  name: String(a.name || 'Gestor Rodaleve'),
                  role: String(a.role || 'admin'),
                  createdAt: String(a.created_at || nowIso),
                }))
              )
              .onConflictDoNothing();
          }
        });
        await db.execute(
          sql`SELECT setval(pg_get_serial_sequence('models', 'id'), COALESCE((SELECT MAX(id) FROM models), 1), true)`
        );
        seededDone = true;
        return;
      }
    } catch (sqliteErr) {
      console.warn('Skipping optional SQLite seed import, using default seed:', sqliteErr);
    }
  }

  await db.transaction(async (tx) => {
    if (Number(segTotal) === 0) {
      await tx
        .insert(segments)
        .values(
          INITIAL_SEGMENTS.map((s) => ({
            slug: s.slug,
            name: s.name,
            visible: s.visible,
            sortOrder: s.sort_order,
          }))
        )
        .onConflictDoNothing();

      await tx
        .insert(revisionTabs)
        .values(
          INITIAL_REVISION_TABS.map((t) => ({
            revisionNumber: t.revision_number,
            label: t.label,
            subtitle: t.subtitle,
            visible: t.visible,
            sortOrder: t.sort_order,
          }))
        )
        .onConflictDoNothing();

      await tx
        .insert(parts)
        .values(
          INITIAL_PARTS.map((p) => ({
            code: p.code,
            description: p.description,
            unit: p.unit,
            defaultQty: p.default_qty,
            price: p.price,
            mode: p.mode,
            isOptional: p.is_optional,
            descricaoRecomendacao: p.descricao_recomendacao || '',
            microworkPrice: p.microwork_price,
            manualFallbackPrice: p.price > 0 ? p.price : null,
            manualFallbackUpdatedAt: p.price > 0 ? nowIso : null,
            syncStatus: p.sync_status,
            updatedAt: nowIso,
          }))
        )
        .onConflictDoNothing();

      await tx.insert(partPrices).values(
        INITIAL_PARTS.map((p) => ({
          partCode: p.code,
          price: p.price,
          updatedAt: nowIso,
          source: 'seed',
        }))
      );

      const insertedModels = await tx
        .insert(models)
        .values(
          INITIAL_MODELS.map((m) => ({
            name: m.name,
            segmentSlug: m.segment_slug,
            imageUrl: m.image_url,
            hidden: m.hidden,
            sortOrder: m.sort_order,
            oilLiters: m.oil_liters ?? null,
            oilSaleMode: m.oil_sale_mode ?? 'exact',
            freeFirstTwoLabor: defaultFreeFirstTwoLaborForModel(m.name) ? 1 : 0,
          }))
        )
        .returning({ id: models.id });

      const seedPartCodeMap = new Map(
        INITIAL_PARTS.map((p) => [normalizeCanonicalPartCode(p.code), p.code])
      );
      const revRows: Array<{
        modelId: number;
        revisionNumber: number;
        partCode: string;
        quantity: number;
      }> = [];
      const tmoRows: Array<{
        modelId: number;
        revisionNumber: number;
        tmoHours: number;
      }> = [];

      insertedModels.forEach((row, idx) => {
        const seedModel = INITIAL_MODELS[idx];
        const tmos = getDefaultTmoByModelName(seedModel.name);
        for (let rev = 1; rev <= 7; rev++) {
          const officialItems = getOfficialRevisionPartsByModelName(seedModel.name, rev);
          const profileItems = buildRevisionPartsForProfile(seedModel.profile, rev);
          const chosen = officialItems.length > 0 ? [...officialItems] : [...profileItems];
          if (officialItems.length > 0) {
            for (const profItem of profileItems) {
              const canon = normalizeCanonicalPartCode(profItem.part_code);
              if (
                !chosen.some((existing) => normalizeCanonicalPartCode(existing.part_code) === canon)
              ) {
                const matched = INITIAL_PARTS.find(
                  (p) => normalizeCanonicalPartCode(p.code) === canon
                );
                if (
                  matched &&
                  (matched.is_optional || matched.description.toLowerCase().includes('óleo'))
                ) {
                  chosen.push(profItem);
                }
              }
            }
          }

          const seenCanon = new Set<string>();
          for (const item of chosen) {
            const canon = normalizeCanonicalPartCode(item.part_code);
            if (!canon || seenCanon.has(canon)) continue;
            seenCanon.add(canon);
            revRows.push({
              modelId: row.id,
              revisionNumber: rev,
              partCode: seedPartCodeMap.get(canon) || item.part_code,
              quantity: item.quantity,
            });
          }

          if (tmos && typeof tmos[rev - 1] === 'number') {
            tmoRows.push({
              modelId: row.id,
              revisionNumber: rev,
              tmoHours: tmos[rev - 1],
            });
          }
        }
      });
      for (const batch of chunkArray(revRows, 400)) {
        await tx.insert(revisionParts).values(batch);
      }
      for (const batch of chunkArray(tmoRows, 400)) {
        await tx.insert(revisionTmo).values(batch).onConflictDoNothing();
      }

      await tx.insert(faqs).values(
        INITIAL_FAQS.map((f, idx) => ({
          question: f.question,
          answer: f.answer,
          sortOrder: idx + 1,
        }))
      );

      await tx
        .insert(siteSettings)
        .values([
          { key: 'seo', value: JSON.stringify(INITIAL_SEO_SETTINGS) },
          { key: 'last_price_sync', value: JSON.stringify({ timestamp: nowIso }) },
        ])
        .onConflictDoNothing();

      await tx
        .insert(integrations)
        .values([
          {
            key: 'google_maps',
            name: 'Google Maps Platform',
            configJson: JSON.stringify({ custom_api_key: '' }),
            secretValue: '',
            active: 1,
            updatedAt: nowIso,
          },
          {
            key: 'microwork',
            name: 'ERP MicroWork',
            configJson: JSON.stringify({
              auto_sync_enabled: true,
              update_mode: 'auto_api',
              endpoint_url: 'https://microworkcloud.com.br',
              schema: 'org000485',
              company_id: '3',
              frequency: 'weekly',
              last_sync_at: nowIso,
              last_sync_result:
                'Catálogo inicial carregado (aguardando token ERP para atualização remota)',
            }),
            secretValue: process.env.MICROWORK_TOKEN || '',
            active: 1,
            updatedAt: nowIso,
          },
          {
            key: 'custom_integrations',
            name: 'Outras chaves e webhooks',
            configJson: JSON.stringify([]),
            secretValue: '',
            active: 1,
            updatedAt: nowIso,
          },
          {
            key: 'tracking_pixels',
            name: 'Pixels, Tags & Rastreamento',
            configJson: JSON.stringify(DEFAULT_TRACKING_PIXELS_CONFIG),
            secretValue: JSON.stringify({ meta_capi_token: '', tiktok_events_token: '' }),
            active: 1,
            updatedAt: nowIso,
          },
          {
            key: 'cloud_sync',
            name: 'Sincronização Compartilhada na Nuvem',
            configJson: JSON.stringify(DEFAULT_CLOUD_SYNC_CONFIG),
            secretValue: '',
            active: 0,
            updatedAt: nowIso,
          },
        ])
        .onConflictDoNothing();
    }

    if (Number(adminTotal) === 0) {
      await tx
        .insert(admins)
        .values([
          {
            email: 'lazarovictor.rodaleve@gmail.com',
            passwordHash: hashPassword('Rodaleve@2026'),
            name: 'Gestor Rodaleve',
            role: 'superadmin',
            createdAt: nowIso,
          },
          {
            email: 'admin@rodaleve.com.br',
            passwordHash: hashPassword('Rodaleve@2026'),
            name: 'Administração Rodaleve',
            role: 'admin',
            createdAt: nowIso,
          },
        ])
        .onConflictDoNothing();
    }
  });

  await runCatalogAndTmoBackfillIfNeeded();
  await runCatalogV2CleanupIfNeeded();
  await backfillPartsContingencyFallbackIfNeeded();
  await applyOilLaborUpdates20261226IfNeeded();
  await applyFreeFirstTwoLaborBackfillIfNeeded();
  seededDone = true;
}

export async function ensureDatabaseSeeded(): Promise<void> {
  if (seededDone) return;
  if (!seedPromise) {
    seedPromise = runInitialSeedIfEmpty().catch((err) => {
      seedPromise = null;
      console.error('Database seed failed:', err);
      throw new Error('Falha ao inicializar dados do banco de dados.', { cause: err });
    });
  }
  await seedPromise;
}

export async function getOrCreateUser(uid: string, email: string, name = '') {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const result = await db
      .insert(users)
      .values({
        uid,
        email: cleanEmail,
        name: name.trim(),
        role: 'admin',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          name: name.trim(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Falha ao registrar sessão do usuário.', { cause: error });
  }
}

export async function findAuthorizedAdminByEmail(email: string) {
  try {
    await ensureDatabaseSeeded();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return null;
    const rows = await db
      .select()
      .from(admins)
      .where(eq(admins.email, cleanEmail));
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in findAuthorizedAdminByEmail:', error);
    throw new Error('Falha ao verificar permissões administrativas.', { cause: error });
  }
}

export async function getSettingValue(key: string): Promise<string | null> {
  try {
    await ensureDatabaseSeeded();
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, key));
    return rows[0]?.value ?? null;
  } catch (error) {
    console.error(`Database query failed in getSettingValue(${key}):`, error);
    throw new Error('Falha ao consultar configurações do site.', { cause: error });
  }
}

export async function upsertSettingValue(key: string, value: string): Promise<void> {
  try {
    await ensureDatabaseSeeded();
    await db
      .insert(siteSettings)
      .values({ key, value })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { value },
      });
  } catch (error) {
    console.error(`Database query failed in upsertSettingValue(${key}):`, error);
    throw new Error('Falha ao salvar configurações do site.', { cause: error });
  }
}

export async function deleteSettingKey(key: string): Promise<void> {
  try {
    await ensureDatabaseSeeded();
    await db.delete(siteSettings).where(eq(siteSettings.key, key));
  } catch (error) {
    console.error(`Database query failed in deleteSettingKey(${key}):`, error);
    throw new Error('Falha ao remover configuração do site.', { cause: error });
  }
}

export async function getSeoSettings() {
  const raw = await getSettingValue('seo');
  if (!raw) return INITIAL_SEO_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<typeof INITIAL_SEO_SETTINGS>;
    const units =
      Array.isArray(parsed.units) && parsed.units.length > 0
        ? parsed.units.map((u, idx) => {
            const merged = {
              ...(INITIAL_SEO_SETTINGS.units[idx] || INITIAL_SEO_SETTINGS.units[0]),
              ...u,
            };
            return {
              ...merged,
              hours: normalizeUnitHoursValue(merged.hours),
            };
          })
        : INITIAL_SEO_SETTINGS.units;
    return {
      ...INITIAL_SEO_SETTINGS,
      ...parsed,
      domain_config: {
        ...INITIAL_SEO_SETTINGS.domain_config,
        ...(parsed.domain_config || {}),
      },
      meta_pixel: {
        ...INITIAL_SEO_SETTINGS.meta_pixel,
        ...(parsed.meta_pixel || {}),
        events: {
          ...INITIAL_SEO_SETTINGS.meta_pixel.events,
          ...(parsed.meta_pixel?.events || {}),
        },
      },
      google_tag: {
        ...INITIAL_SEO_SETTINGS.google_tag,
        ...(parsed.google_tag || {}),
        events: {
          ...INITIAL_SEO_SETTINGS.google_tag.events,
          ...(parsed.google_tag?.events || {}),
        },
      },
      tiktok_pixel: {
        ...INITIAL_SEO_SETTINGS.tiktok_pixel,
        ...(parsed.tiktok_pixel || {}),
        events: {
          ...INITIAL_SEO_SETTINGS.tiktok_pixel.events,
          ...(parsed.tiktok_pixel?.events || {}),
        },
      },
      units,
    };
  } catch {
    return INITIAL_SEO_SETTINGS;
  }
}

export async function getVisualBuilderConfig() {
  const raw = await getSettingValue('visual_builder');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function getCalculatorSettings() {
  const raw = await getSettingValue('calculator_settings');
  if (!raw) return normalizeCalculatorSettings(null);
  try {
    return normalizeCalculatorSettings(JSON.parse(raw));
  } catch {
    return normalizeCalculatorSettings(null);
  }
}

export async function getLastPriceSync(): Promise<string> {
  const raw = await getSettingValue('last_price_sync');
  if (!raw) return new Date().toISOString();
  try {
    return JSON.parse(raw).timestamp || new Date().toISOString();
  } catch {
    return new Date().toISOString();
  }
}

export async function getIntegrationRow(key: string) {
  try {
    await ensureDatabaseSeeded();
    const rows = await db
      .select()
      .from(integrations)
      .where(eq(integrations.key, key));
    return rows[0] ?? null;
  } catch (error) {
    console.error(`Database query failed in getIntegrationRow(${key}):`, error);
    throw new Error('Falha ao consultar integrações.', { cause: error });
  }
}

async function readRawTrackingPixelsRow() {
  const row = await getIntegrationRow('tracking_pixels');

  let cfg = DEFAULT_TRACKING_PIXELS_CONFIG;
  if (row?.configJson) {
    try {
      const parsed = JSON.parse(row.configJson) as Partial<typeof DEFAULT_TRACKING_PIXELS_CONFIG>;
      cfg = {
        gtm: { ...DEFAULT_TRACKING_PIXELS_CONFIG.gtm, ...(parsed.gtm || {}) },
        ga4: { ...DEFAULT_TRACKING_PIXELS_CONFIG.ga4, ...(parsed.ga4 || {}) },
        google_ads: { ...DEFAULT_TRACKING_PIXELS_CONFIG.google_ads, ...(parsed.google_ads || {}) },
        meta_pixel: { ...DEFAULT_TRACKING_PIXELS_CONFIG.meta_pixel, ...(parsed.meta_pixel || {}) },
        tiktok_pixel: {
          ...DEFAULT_TRACKING_PIXELS_CONFIG.tiktok_pixel,
          ...(parsed.tiktok_pixel || {}),
        },
        google_search_console: {
          ...DEFAULT_TRACKING_PIXELS_CONFIG.google_search_console,
          ...(parsed.google_search_console || {}),
        },
      };
    } catch {
      cfg = DEFAULT_TRACKING_PIXELS_CONFIG;
    }
  }

  let secrets = { meta_capi_token: '', tiktok_events_token: '' };
  if (row?.secretValue) {
    try {
      const parsedSecrets = JSON.parse(row.secretValue) as {
        meta_capi_token?: string;
        tiktok_events_token?: string;
      };
      secrets = {
        meta_capi_token: parsedSecrets.meta_capi_token || '',
        tiktok_events_token: parsedSecrets.tiktok_events_token || '',
      };
    } catch {
      // ignore malformed secret JSON
    }
  }

  return { cfg, secrets };
}

export async function getPublicTrackingConfig() {
  const { cfg } = await readRawTrackingPixelsRow();
  return {
    gtm: {
      enabled: Boolean(cfg.gtm.enabled),
      container_id: String(cfg.gtm.container_id || '').trim(),
    },
    ga4: {
      enabled: Boolean(cfg.ga4.enabled),
      measurement_id: String(cfg.ga4.measurement_id || '').trim(),
    },
    google_ads: {
      enabled: Boolean(cfg.google_ads.enabled),
      ads_id: String(cfg.google_ads.ads_id || '').trim(),
      conversion_label: String(cfg.google_ads.conversion_label || '').trim(),
    },
    meta_pixel: {
      enabled: Boolean(cfg.meta_pixel.enabled),
      pixel_id: String(cfg.meta_pixel.pixel_id || '').trim(),
      domain_verification: String(cfg.meta_pixel.domain_verification || '').trim(),
    },
    tiktok_pixel: {
      enabled: Boolean(cfg.tiktok_pixel.enabled),
      pixel_id: String(cfg.tiktok_pixel.pixel_id || '').trim(),
    },
    google_search_console: {
      verification_code: String(cfg.google_search_console?.verification_code || '').trim(),
    },
  };
}

export async function getAdminTrackingPixelsConfig() {
  const { secrets } = await readRawTrackingPixelsRow();
  const pub = await getPublicTrackingConfig();
  return {
    gtm: pub.gtm,
    ga4: pub.ga4,
    google_ads: pub.google_ads,
    meta_pixel: {
      ...pub.meta_pixel,
      has_capi_token: Boolean(secrets.meta_capi_token),
      capi_token_masked: maskSecret(secrets.meta_capi_token),
    },
    tiktok_pixel: {
      ...pub.tiktok_pixel,
      has_events_token: Boolean(secrets.tiktok_events_token),
      events_token_masked: maskSecret(secrets.tiktok_events_token),
    },
    google_search_console: pub.google_search_console,
  };
}

export async function getCloudSyncConfig(): Promise<CloudSyncConfig> {
  const row = await getIntegrationRow('cloud_sync');
  if (!row?.configJson) return normalizeCloudSyncConfig(null);
  try {
    return normalizeCloudSyncConfig(JSON.parse(row.configJson));
  } catch {
    return normalizeCloudSyncConfig(null);
  }
}

export async function saveCloudSyncConfig(raw: unknown): Promise<CloudSyncConfig> {
  await ensureDatabaseSeeded();
  const normalized = normalizeCloudSyncConfig(raw);
  const nowIso = new Date().toISOString();
  await db
    .insert(integrations)
    .values({
      key: 'cloud_sync',
      name: 'Sincronização Compartilhada na Nuvem',
      configJson: JSON.stringify(normalized),
      secretValue: '',
      active: normalized.enabled ? 1 : 0,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: integrations.key,
      set: {
        configJson: JSON.stringify(normalized),
        active: normalized.enabled ? 1 : 0,
        updatedAt: nowIso,
      },
    });
  return normalized;
}

export async function listAllModelsOrdered() {
  try {
    await ensureDatabaseSeeded();
    return await db
      .select()
      .from(models)
      .orderBy(asc(models.sortOrder), asc(models.id));
  } catch (error) {
    console.error('Database query failed in listAllModelsOrdered:', error);
    throw new Error('Falha ao consultar modelos.', { cause: error });
  }
}

export async function listVisibleModelsOrdered() {
  try {
    await ensureDatabaseSeeded();
    return await db
      .select()
      .from(models)
      .where(eq(models.hidden, 0))
      .orderBy(asc(models.sortOrder), asc(models.id));
  } catch (error) {
    console.error('Database query failed in listVisibleModelsOrdered:', error);
    throw new Error('Falha ao consultar modelos públicos.', { cause: error });
  }
}

export async function listSegmentsOrdered(visibleOnly: boolean) {
  try {
    await ensureDatabaseSeeded();
    if (visibleOnly) {
      return await db
        .select()
        .from(segments)
        .where(eq(segments.visible, 1))
        .orderBy(asc(segments.sortOrder), asc(segments.id));
    }
    return await db
      .select()
      .from(segments)
      .orderBy(asc(segments.sortOrder), asc(segments.id));
  } catch (error) {
    console.error('Database query failed in listSegmentsOrdered:', error);
    throw new Error('Falha ao consultar categorias.', { cause: error });
  }
}

export async function listRevisionTabsOrdered(visibleOnly: boolean) {
  try {
    await ensureDatabaseSeeded();
    if (visibleOnly) {
      return await db
        .select()
        .from(revisionTabs)
        .where(eq(revisionTabs.visible, 1))
        .orderBy(asc(revisionTabs.sortOrder), asc(revisionTabs.revisionNumber));
    }
    return await db
      .select()
      .from(revisionTabs)
      .orderBy(asc(revisionTabs.sortOrder), asc(revisionTabs.revisionNumber));
  } catch (error) {
    console.error('Database query failed in listRevisionTabsOrdered:', error);
    throw new Error('Falha ao consultar abas de revisão.', { cause: error });
  }
}

export async function listPartsOrdered(byDescriptionFirst: boolean) {
  try {
    await ensureDatabaseSeeded();
    if (byDescriptionFirst) {
      return await db
        .select()
        .from(parts)
        .orderBy(asc(parts.description), asc(parts.code));
    }
    return await db.select().from(parts).orderBy(asc(parts.code));
  } catch (error) {
    console.error('Database query failed in listPartsOrdered:', error);
    throw new Error('Falha ao consultar peças.', { cause: error });
  }
}

export async function listRevisionPartsOrdered() {
  try {
    await ensureDatabaseSeeded();
    return await db.select().from(revisionParts).orderBy(asc(revisionParts.id));
  } catch (error) {
    console.error('Database query failed in listRevisionPartsOrdered:', error);
    throw new Error('Falha ao consultar itens de revisão.', { cause: error });
  }
}

export async function listRevisionTmoOrdered() {
  try {
    await ensureDatabaseSeeded();
    return await db
      .select()
      .from(revisionTmo)
      .orderBy(asc(revisionTmo.modelId), asc(revisionTmo.revisionNumber));
  } catch (error) {
    console.error('Database query failed in listRevisionTmoOrdered:', error);
    throw new Error('Falha ao consultar TMO das revisões.', { cause: error });
  }
}

export async function listFaqsOrdered() {
  try {
    await ensureDatabaseSeeded();
    return await db
      .select()
      .from(faqs)
      .orderBy(asc(faqs.sortOrder), asc(faqs.id));
  } catch (error) {
    console.error('Database query failed in listFaqsOrdered:', error);
    throw new Error('Falha ao consultar perguntas frequentes.', { cause: error });
  }
}
