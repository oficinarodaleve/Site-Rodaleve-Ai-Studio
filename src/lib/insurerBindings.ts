import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, firestore } from './firebase';
import { hasFirebaseStaffSession } from './staffProfiles';
import type { InsurerCompany, SeguradoraLogoRecord } from '../types';
import {
  enqueueOfflineMutation,
  isOfflineOrQuotaError,
  type OfflineMutationActor,
} from './offlineMutationQueue';
import { findLogoForInsurerName } from './seguradorasLogosSync';

export const INSURER_BINDINGS_COLLECTION = 'insurer_bindings';
const LOCAL_CACHE_KEY = 'rodaleve_insurer_bindings_v1';

export interface InsurerBindingDoc {
  bindingId: string;
  insurerId: string;
  insurerName: string;
  aliases: string[];
  legalNames: string[];
  tradeNames: string[];
  cnpjs: string[];
  source?: 'seed' | 'manual' | 'term';
  updatedByUid: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export function normalizeBindingText(value: string | null | undefined): string {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCnpj(value: string | null | undefined): string {
  if (!value) return '';
  const digits = String(value).replace(/\D/g, '');
  return digits.length === 14 ? digits : '';
}

export function formatCnpj(value: string | null | undefined): string {
  const digits = normalizeCnpj(value);
  if (!digits) return String(value || '').trim();
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

export function sanitizeBindingId(insurerIdOrName: string): string {
  const base = normalizeBindingText(insurerIdOrName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return base || 'vinculo';
}

function dedupeStrings(values: string[], normalizer: (v: string) => string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values || []) {
    const trimmed = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!trimmed) continue;
    const key = normalizer(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function dedupeCnpjs(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values || []) {
    const digits = normalizeCnpj(raw);
    if (!digits || seen.has(digits)) continue;
    seen.add(digits);
    out.push(digits);
  }
  return out;
}

export const SEEDED_INSURER_BINDINGS: ReadonlyArray<{
  bindingId: string;
  insurerId: string;
  insurerName: string;
  aliases: string[];
  legalNames: string[];
  tradeNames: string[];
  cnpjs: string[];
}> = [
  {
    bindingId: 'ative-motos',
    insurerId: 'ative-motos',
    insurerName: 'Ative Motos',
    aliases: [
      'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
      'ASSOCIACAO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
      'ASSOCIACAO CONQUISTENSE DE BENEFICIOS MUTUOS ATIVE',
      'ATIVE PROTECAO VEICULAR',
      'ATIVE MOTOS',
      'ATIVE',
    ],
    legalNames: [
      'ASSOCIACÂO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
      'ASSOCIACAO CONQUISTENSE DE BENEF MUTUOS-ATIVE',
    ],
    tradeNames: ['Ative Motos', 'Ative'],
    cnpjs: [],
  },
  {
    bindingId: 'br-motos',
    insurerId: 'br-motos',
    insurerName: 'BR Motos',
    aliases: ['BRASIL MOTO CLUBE(BR MOTOS)', 'BRASIL MOTO CLUBE (BR MOTOS)', 'BRASIL MOTO CLUBE'],
    legalNames: ['BRASIL MOTO CLUBE(BR MOTOS)'],
    tradeNames: ['BR Motos'],
    cnpjs: [],
  },
  {
    bindingId: 'bem-car',
    insurerId: 'bem-car',
    insurerName: 'Bem Car',
    aliases: ['BEMCAR PROTECAO VEICULAR', 'BEM CAR PROTECAO VEICULAR', 'BEMCAR'],
    legalNames: ['BEMCAR PROTECAO VEICULAR'],
    tradeNames: ['Bem Car'],
    cnpjs: [],
  },
  {
    bindingId: 'allianz',
    insurerId: 'allianz',
    insurerName: 'Allianz',
    aliases: ['ALLIANZ SEGUROS S/A', 'ALLIANZ SEGUROS SA', 'ALLIANZ SEGUROS'],
    legalNames: ['ALLIANZ SEGUROS S/A'],
    tradeNames: ['Allianz'],
    cnpjs: [],
  },
  {
    bindingId: 'tokio-marine',
    insurerId: 'tokio-marine',
    insurerName: 'Tokio Marine',
    aliases: [
      'TOKIO MARINE SEGURADORA S.A.',
      'TOKIO MARINE SEGURADORA S/A',
      'TOKIO MARINE SEGURADORA SA',
      'TOKIO MARINE SEGURADORA',
      'TOKIO MARINE',
    ],
    legalNames: [
      'TOKIO MARINE SEGURADORA S.A.',
      'TOKIO MARINE SEGURADORA S/A',
      'TOKIO MARINE SEGURADORA SA',
    ],
    tradeNames: ['Tokio Marine'],
    cnpjs: [],
  },
  {
    bindingId: 'prime-protecao-veicular',
    insurerId: 'prime-protecao-veicular',
    insurerName: 'Prime Proteção Veicular',
    aliases: ['PRIME ASSOCIACAO CONQUISTENSE DE BENEFICIOS', 'PRIME PROTECAO VEICULAR'],
    legalNames: ['PRIME ASSOCIACAO CONQUISTENSE DE BENEFICIOS'],
    tradeNames: ['Prime Proteção Veicular'],
    cnpjs: [],
  },
  {
    bindingId: 'bradesco-seguros',
    insurerId: 'bradesco-seguros',
    insurerName: 'Bradesco Seguros',
    aliases: ['BRADESCO AUTO/RE COMPANHIA DE SEGUROS', 'BRADESCO AUTO RE'],
    legalNames: ['BRADESCO AUTO/RE COMPANHIA DE SEGUROS'],
    tradeNames: ['Bradesco Seguros'],
    cnpjs: [],
  },
  {
    bindingId: 'atlas',
    insurerId: 'atlas',
    insurerName: 'Atlas',
    aliases: [
      'ATLAS BRASIL CLUBE DE BENEIFICOS',
      'ATLAS BRASIL CLUBE DE BENEFICIOS',
      'ASSOCIACAO ATLAS BRASIL CLUBE DE BENEFICIOS',
    ],
    legalNames: [
      'ATLAS BRASIL CLUBE DE BENEIFICOS',
      'ASSOCIACAO ATLAS BRASIL CLUBE DE BENEFICIOS',
    ],
    tradeNames: ['Atlas'],
    cnpjs: [],
  },
  {
    bindingId: 'forca-car',
    insurerId: 'forca-car',
    insurerName: 'Força Car',
    aliases: ['FORCA CAR ASSOCIACAO DE BENEFICIOS MUTUOS DA', 'FORCA CAR'],
    legalNames: ['FORCA CAR ASSOCIACAO DE BENEFICIOS MUTUOS DA'],
    tradeNames: ['Força Car'],
    cnpjs: [],
  },
  {
    bindingId: 'porto-seguro',
    insurerId: 'porto-seguro',
    insurerName: 'Porto Seguro',
    aliases: [
      'PORTO SEGURO CIA DE SEGUROS GERAIS',
      'PORTO SEGURO CIA. DE SEGUROS GERAIS',
      'PORTO SEGURO COMPANHIA DE SEGUROS GERAIS',
    ],
    legalNames: [
      'PORTO SEGURO CIA DE SEGUROS GERAIS',
      'PORTO SEGURO CIA. DE SEGUROS GERAIS',
    ],
    tradeNames: ['Porto Seguro'],
    cnpjs: [],
  },
  {
    bindingId: 'mapfre',
    insurerId: 'mapfre',
    insurerName: 'Mapfre',
    aliases: [
      'MAPFRE SEGUROS GERAIS S/A',
      'MAPFRE VERA CRUZ SEGURADORA S/A.',
      'MAPFRE VERA CRUZ SEGURADORA S/A',
    ],
    legalNames: ['MAPFRE SEGUROS GERAIS S/A', 'MAPFRE VERA CRUZ SEGURADORA S/A.'],
    tradeNames: ['Mapfre'],
    cnpjs: [],
  },
  {
    bindingId: 'liberty-yelum',
    insurerId: 'liberty-yelum',
    insurerName: 'Liberty / Yelum',
    aliases: ['YELUM SEGUROS S.A', 'YELUM SEGUROS S.A.', 'YELUM SEGUROS', 'LIBERTY SEGUROS'],
    legalNames: ['YELUM SEGUROS S.A'],
    tradeNames: ['Liberty / Yelum', 'Yelum Seguros'],
    cnpjs: [],
  },
  {
    bindingId: 'zurich',
    insurerId: 'zurich',
    insurerName: 'Zurich',
    aliases: ['ZURICH MINAS BRASIL SEGUROS S/A', 'ZURICH MINAS BRASIL SEGUROS SA'],
    legalNames: ['ZURICH MINAS BRASIL SEGUROS S/A'],
    tradeNames: ['Zurich'],
    cnpjs: [],
  },
  {
    bindingId: 'azul-seguros',
    insurerId: 'azul-seguros',
    insurerName: 'Azul Seguros',
    aliases: ['AZUL CIA DE SEGUROS GERAIS', 'AZUL COMPANHIA DE SEGUROS GERAIS'],
    legalNames: ['AZUL CIA DE SEGUROS GERAIS'],
    tradeNames: ['Azul Seguros'],
    cnpjs: [],
  },
  {
    bindingId: 'hdi-seguros',
    insurerId: 'hdi-seguros',
    insurerName: 'HDI Seguros',
    aliases: ['HDI SEGUROS S.A.', 'HDI SEGUROS S/A', 'HDI SEGUROS SA'],
    legalNames: ['HDI SEGUROS S.A.'],
    tradeNames: ['HDI Seguros'],
    cnpjs: [],
  },
  {
    bindingId: 'itau-seguros',
    insurerId: 'itau-seguros',
    insurerName: 'Itaú Seguros',
    aliases: ['ITAU SEGUROS S/A.', 'ITAU SEGUROS S/A', 'ITAU SEGUROS SA'],
    legalNames: ['ITAU SEGUROS S/A.'],
    tradeNames: ['Itaú Seguros'],
    cnpjs: [],
  },
  {
    bindingId: 'pro-motos',
    insurerId: 'pro-motos',
    insurerName: 'Pro Motos',
    aliases: ['PRO MOTOS', 'PROMOTOS', 'PRO MOTOS PROTECAO VEICULAR'],
    legalNames: ['PRO MOTOS'],
    tradeNames: ['Pro Motos'],
    cnpjs: [],
  },
  {
    bindingId: 'protecar',
    insurerId: 'protecar',
    insurerName: 'Protecar',
    aliases: [
      'AAPVC PROTEÇÃO VEÍCULAR',
      'AAPVC PROTECAO VEICULAR',
      'AAPVC',
      'PROTECAR PROTECAO VEICULAR',
      'PROTECAR',
    ],
    legalNames: ['AAPVC PROTEÇÃO VEÍCULAR', 'AAPVC PROTECAO VEICULAR'],
    tradeNames: ['Protecar', 'Protecar Proteção Veicular'],
    cnpjs: [],
  },
  {
    bindingId: 'protege-mais-auto-clube',
    insurerId: 'protege-mais-auto-clube',
    insurerName: 'Protege Mais Auto Clube',
    aliases: [
      'PROTEGE MAIS AUTO CLUBE BENEFICIOS',
      'PROTEGE MAIS AUTO CLUBE E BENEFICIOS',
      'PROTEGE MAIS AUTO CLUBE',
      'PROTEGE+ AUTO CLUBE',
    ],
    legalNames: ['PROTEGE MAIS AUTO CLUBE BENEFICIOS'],
    tradeNames: ['Protege Mais Auto Clube', 'Protege+ Auto Clube'],
    cnpjs: [],
  },
  {
    bindingId: 'protemax',
    insurerId: 'protemax',
    insurerName: 'Protemax Clube de Benefícios',
    aliases: [
      'ASSOCI DE BENEFI AUTOMOTIVOS PROTEMAX',
      'ASSOCIACAO DE BENEFICIOS AUTOMOTIVOS PROTEMAX',
      'PROTEMAX CLUBE DE BENEFICIOS',
      'PROTEMAX',
    ],
    legalNames: ['ASSOCI DE BENEFI AUTOMOTIVOS PROTEMAX'],
    tradeNames: ['Protemax Clube de Benefícios', 'Protemax'],
    cnpjs: [],
  },
  {
    bindingId: 'alamo-beneficios',
    insurerId: 'alamo-beneficios',
    insurerName: 'Álamo Benefícios',
    aliases: [
      'ALAMO ASSOCIACAO DE ASSISTENCIA E BENEFICIOS',
      'ALAMO BENEFICIOS',
      'ALAMO',
    ],
    legalNames: ['ALAMO ASSOCIACAO DE ASSISTENCIA E BENEFICIOS'],
    tradeNames: ['Álamo Benefícios', 'Álamo'],
    cnpjs: [],
  },
  {
    bindingId: 'sompo-seguros',
    insurerId: 'sompo-seguros',
    insurerName: 'Sompo Seguros',
    aliases: [
      'SOMPO SEGUROS S.A',
      'SOMPO SEGUROS S.A.',
      'SOMPO SEGUROS S/A',
      'SOMPO SEGUROS SA',
      'SOMPO SEGUROS',
      'SOMPO',
    ],
    legalNames: ['SOMPO SEGUROS S.A', 'SOMPO SEGUROS S.A.', 'SOMPO SEGUROS SA'],
    tradeNames: ['Sompo Seguros', 'Sompo'],
    cnpjs: [],
  },
  {
    bindingId: 'tottal-motos',
    insurerId: 'tottal-motos',
    insurerName: 'Tottal Motos Proteção Veicular',
    aliases: [
      'TOTTALMOTOS ASSOCIACAO DE BENEFICIOS MUTUOS',
      'TOTTAL MOTOS ASSOCIACAO DE BENEFICIOS MUTUOS',
      'TOTTAL MOTOS PROTECAO VEICULAR',
      'TOTTALMOTOS',
      'TOTTAL MOTOS',
    ],
    legalNames: ['TOTTALMOTOS ASSOCIACAO DE BENEFICIOS MUTUOS'],
    tradeNames: ['Tottal Motos Proteção Veicular', 'Tottal Motos'],
    cnpjs: [],
  },
];

export function buildSeededBindingsList(): InsurerBindingDoc[] {
  const now = '2026-01-01T00:00:00.000Z';
  return SEEDED_INSURER_BINDINGS.map((entry) => ({
    bindingId: entry.bindingId,
    insurerId: entry.insurerId,
    insurerName: entry.insurerName,
    aliases: [...entry.aliases],
    legalNames: [...entry.legalNames],
    tradeNames: [...entry.tradeNames],
    cnpjs: [],
    source: 'seed',
    updatedByUid: 'system-seed',
    updatedByName: 'Catálogo Inicial Rodaleve',
    createdAt: now,
    updatedAt: now,
  }));
}

export function mergeBindingsWithSeeds(
  remoteBindings: InsurerBindingDoc[],
): InsurerBindingDoc[] {
  const map = new Map<string, InsurerBindingDoc>();
  for (const seed of buildSeededBindingsList()) {
    map.set(seed.bindingId, seed);
  }
  for (const remote of remoteBindings || []) {
    if (!remote?.bindingId) continue;
    const existing = map.get(remote.bindingId);
    if (!existing) {
      map.set(remote.bindingId, remote);
      continue;
    }
    // Preserve remote edits, but keep seed aliases available if remote didn't explicitly wipe them
    const remoteUpdatedMs = Date.parse(remote.updatedAt || '');
    const existingUpdatedMs = Date.parse(existing.updatedAt || '');
    if (remote.source !== 'seed' && (Number.isNaN(existingUpdatedMs) || remoteUpdatedMs >= existingUpdatedMs)) {
      map.set(remote.bindingId, {
        ...existing,
        ...remote,
        aliases: dedupeStrings([...(remote.aliases || [])], normalizeBindingText),
        legalNames: dedupeStrings([...(remote.legalNames || [])], normalizeBindingText),
        tradeNames: dedupeStrings([...(remote.tradeNames || [])], normalizeBindingText),
        cnpjs: dedupeCnpjs([...(remote.cnpjs || [])]),
      });
    } else {
      // Seed remoto/cache antigo nunca descarta novos aliases adicionados no seed atual
      map.set(remote.bindingId, {
        ...existing,
        ...remote,
        aliases: dedupeStrings([...(existing.aliases || []), ...(remote.aliases || [])], normalizeBindingText),
        legalNames: dedupeStrings([...(existing.legalNames || []), ...(remote.legalNames || [])], normalizeBindingText),
        tradeNames: dedupeStrings([...(existing.tradeNames || []), ...(remote.tradeNames || [])], normalizeBindingText),
        cnpjs: dedupeCnpjs([...(remote.cnpjs || [])]),
      });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.insurerName.localeCompare(b.insurerName, 'pt-BR'),
  );
}

function readLocalBindingsCache(): InsurerBindingDoc[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalBindingsCache(items: InsurerBindingDoc[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedInsurerBindings(): InsurerBindingDoc[] {
  return mergeBindingsWithSeeds(readLocalBindingsCache());
}

export function resolveInsurerByBinding(
  rawName: string | null | undefined,
  rawCnpj: string | null | undefined,
  bindings: InsurerBindingDoc[],
): InsurerBindingDoc | null {
  const cnpj = normalizeCnpj(rawCnpj);
  if (cnpj) {
    const byCnpj = bindings.find((b) => (b.cnpjs || []).some((c) => normalizeCnpj(c) === cnpj));
    if (byCnpj) return byCnpj;
  }

  const normalized = normalizeBindingText(rawName);
  if (!normalized) return null;

  // 1. Exact match on legalNames, aliases, tradeNames, or insurerName
  for (const b of bindings) {
    const allNames = [
      b.insurerName,
      ...(b.aliases || []),
      ...(b.legalNames || []),
      ...(b.tradeNames || []),
    ];
    if (allNames.some((n) => normalizeBindingText(n) === normalized)) {
      return b;
    }
  }

  // 2. Normalized containment fallback when the candidate is specific enough (>= 6 chars)
  if (normalized.length >= 6) {
    for (const b of bindings) {
      const allNames = [
        ...(b.legalNames || []),
        ...(b.aliases || []),
        ...(b.tradeNames || []),
        b.insurerName,
      ]
        .map((n) => normalizeBindingText(n))
        .filter((n) => n.length >= 6);
      if (allNames.some((n) => normalized.includes(n) || n.includes(normalized))) {
        return b;
      }
    }
  }

  return null;
}

export function findLogoUsingBindings(
  rawName: string | null | undefined,
  rawCnpj: string | null | undefined,
  bindings: InsurerBindingDoc[],
  logosById: Record<string, SeguradoraLogoRecord>,
): SeguradoraLogoRecord | null {
  const matched = resolveInsurerByBinding(rawName, rawCnpj, bindings);
  if (!matched) return null;
  if (logosById[matched.insurerId]) return logosById[matched.insurerId];
  const byBindingId = logosById[matched.bindingId];
  if (byBindingId) return byBindingId;
  const targetNorm = normalizeBindingText(matched.insurerName);
  for (const logo of Object.values(logosById)) {
    if (normalizeBindingText(logo.insurer_name) === targetNorm) {
      return logo;
    }
  }
  const byCanonical = findLogoForInsurerName(logosById, matched.insurerName);
  if (byCanonical) return byCanonical;
  for (const candidateName of [...(matched.tradeNames || []), ...(matched.aliases || [])]) {
    const found = findLogoForInsurerName(logosById, candidateName);
    if (found) return found;
  }
  return null;
}

export interface UnlinkedMicroworkNameSummary {
  rawName: string;
  normalizedName: string;
  orderCount: number;
  rowCount: number;
  sampleCnpj?: string;
  pendingReason?: string;
}

export function getUnlinkedMicroworkPendingNote(rawName: string): string | undefined {
  const norm = normalizeBindingText(rawName);
  if (norm === 'NAO INFORMADA' || norm === 'NAO INFORMADO') {
    return 'Pendente — ausência de seguradora/associação na O.S. Corrija na origem (Microwork); não criar cadastro nem vincular a Outras Seguradoras.';
  }
  if (norm === 'COOPERATIVA DE CONSUMO DOS TRANSPORTADORES') {
    return 'Pendente — nome truncado/ambíguo e CNPJ não disponível na tela/arquivo de importação. Aguarda CNPJ ou razão social completa.';
  }
  return undefined;
}

export function findUnlinkedMicroworkNames(
  orders: Array<{ insurer_name?: string; cnpj?: string; os_number?: string }>,
  bindings: InsurerBindingDoc[],
  insurers: InsurerCompany[],
): UnlinkedMicroworkNameSummary[] {
  const catalogNorms = new Set(
    insurers.map((i) => normalizeBindingText(i.name)).filter(Boolean),
  );
  const grouped = new Map<
    string,
    { rawName: string; osSet: Set<string>; rowCount: number; sampleCnpj?: string }
  >();

  for (const order of orders) {
    const rawName = String(order.insurer_name || '').trim();
    if (!rawName) continue;
    const norm = normalizeBindingText(rawName);
    if (!norm) continue;
    if (catalogNorms.has(norm)) continue;
    const matched = resolveInsurerByBinding(rawName, order.cnpj, bindings);
    if (matched) continue;

    const existing = grouped.get(norm);
    const osKey = String(order.os_number || '').trim();
    if (existing) {
      existing.rowCount += 1;
      if (osKey) existing.osSet.add(osKey);
      if (!existing.sampleCnpj && order.cnpj) {
        existing.sampleCnpj = normalizeCnpj(order.cnpj) || undefined;
      }
    } else {
      const osSet = new Set<string>();
      if (osKey) osSet.add(osKey);
      grouped.set(norm, {
        rawName,
        osSet,
        rowCount: 1,
        sampleCnpj: normalizeCnpj(order.cnpj) || undefined,
      });
    }
  }

  return Array.from(grouped.entries())
    .map(([normalizedName, data]) => ({
      rawName: data.rawName,
      normalizedName,
      orderCount: data.osSet.size || data.rowCount,
      rowCount: data.rowCount,
      sampleCnpj: data.sampleCnpj,
      pendingReason: getUnlinkedMicroworkPendingNote(data.rawName),
    }))
    .sort((a, b) => b.orderCount - a.orderCount || a.rawName.localeCompare(b.rawName, 'pt-BR'));
}

function timestampToIso(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    const fn = (val as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      try {
        return fn().toISOString();
      } catch {
        return '';
      }
    }
  }
  return '';
}

function decodeBindingDoc(id: string, data: Record<string, unknown>): InsurerBindingDoc {
  return {
    bindingId: String(data.bindingId || id),
    insurerId: String(data.insurerId || id),
    insurerName: String(data.insurerName || id),
    aliases: Array.isArray(data.aliases) ? data.aliases.map(String) : [],
    legalNames: Array.isArray(data.legalNames) ? data.legalNames.map(String) : [],
    tradeNames: Array.isArray(data.tradeNames) ? data.tradeNames.map(String) : [],
    cnpjs: Array.isArray(data.cnpjs) ? dedupeCnpjs(data.cnpjs.map(String)) : [],
    source:
      data.source === 'seed' || data.source === 'term' || data.source === 'manual'
        ? data.source
        : 'manual',
    updatedByUid: String(data.updatedByUid || ''),
    updatedByName: String(data.updatedByName || ''),
    createdAt: timestampToIso(data.createdAt) || new Date().toISOString(),
    updatedAt: timestampToIso(data.updatedAt) || new Date().toISOString(),
  };
}

export function subscribeInsurerBindings(
  onChange: (bindings: InsurerBindingDoc[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  onChange(getCachedInsurerBindings());
  if (!firestore || !hasFirebaseStaffSession(auth.currentUser)) {
    return () => undefined;
  }
  const ref = collection(firestore, INSURER_BINDINGS_COLLECTION);
  return onSnapshot(
    ref,
    (snapshot) => {
      const remote: InsurerBindingDoc[] = [];
      snapshot.forEach((docSnap) => {
        remote.push(decodeBindingDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
      });
      const merged = mergeBindingsWithSeeds(remote);
      writeLocalBindingsCache(merged);
      onChange(merged);
    },
    (err) => {
      onError?.(err);
      onChange(getCachedInsurerBindings());
    },
  );
}

export async function loadInsurerBindingsFromCloud(): Promise<InsurerBindingDoc[]> {
  if (!firestore || !hasFirebaseStaffSession(auth.currentUser)) {
    return getCachedInsurerBindings();
  }
  try {
    const snap = await getDocs(collection(firestore, INSURER_BINDINGS_COLLECTION));
    const remote: InsurerBindingDoc[] = [];
    snap.forEach((docSnap) => {
      remote.push(decodeBindingDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
    });
    const merged = mergeBindingsWithSeeds(remote);
    writeLocalBindingsCache(merged);
    return merged;
  } catch {
    return getCachedInsurerBindings();
  }
}

export interface UpsertInsurerBindingInput {
  insurerId: string;
  insurerName: string;
  aliases?: string[];
  legalNames?: string[];
  tradeNames?: string[];
  cnpjs?: string[];
  source?: 'manual' | 'term';
  actor: OfflineMutationActor;
  existingUpdatedAt?: string | null;
}

export async function upsertInsurerBinding(
  input: UpsertInsurerBindingInput,
): Promise<{ binding: InsurerBindingDoc; synced: boolean; pendingReason?: string }> {
  const bindingId = sanitizeBindingId(input.insurerId || input.insurerName);
  const nowIso = new Date().toISOString();
  const cachedList = getCachedInsurerBindings();
  const existing = cachedList.find((b) => b.bindingId === bindingId);

  const nextBinding: InsurerBindingDoc = {
    bindingId,
    insurerId: input.insurerId || bindingId,
    insurerName: input.insurerName.trim().slice(0, 120),
    aliases: dedupeStrings(
      input.aliases !== undefined ? input.aliases : existing?.aliases || [],
      normalizeBindingText,
    ),
    legalNames: dedupeStrings(
      input.legalNames !== undefined ? input.legalNames : existing?.legalNames || [],
      normalizeBindingText,
    ),
    tradeNames: dedupeStrings(
      input.tradeNames !== undefined ? input.tradeNames : existing?.tradeNames || [],
      normalizeBindingText,
    ),
    cnpjs: dedupeCnpjs(input.cnpjs !== undefined ? input.cnpjs : existing?.cnpjs || []),
    source: input.source || 'manual',
    updatedByUid: input.actor.uid,
    updatedByName: input.actor.name.slice(0, 120),
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  // Optimistically update local cache
  const nextCache = cachedList.filter((b) => b.bindingId !== bindingId);
  nextCache.push(nextBinding);
  writeLocalBindingsCache(mergeBindingsWithSeeds(nextCache));

  if (!firestore || !hasFirebaseStaffSession(auth.currentUser)) {
    enqueueOfflineMutation({
      entityType: 'insurer_binding',
      entityId: bindingId,
      label: `Vínculo de seguradora: ${nextBinding.insurerName}`,
      action: 'upsert',
      payload: nextBinding as unknown as Record<string, unknown>,
      baseUpdatedAt: input.existingUpdatedAt || existing?.updatedAt || null,
      actor: input.actor,
      lastError: 'Firebase indisponível ou desconectado.',
    });
    return {
      binding: nextBinding,
      synced: false,
      pendingReason: 'Salvo localmente (pendente de sincronização com a nuvem).',
    };
  }

  try {
    const docRef = doc(firestore, INSURER_BINDINGS_COLLECTION, bindingId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      await updateDoc(docRef, {
        insurerId: nextBinding.insurerId,
        insurerName: nextBinding.insurerName,
        aliases: nextBinding.aliases,
        legalNames: nextBinding.legalNames,
        tradeNames: nextBinding.tradeNames,
        cnpjs: nextBinding.cnpjs,
        source: nextBinding.source,
        updatedByUid: input.actor.uid,
        updatedByName: input.actor.name.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        bindingId: nextBinding.bindingId,
        insurerId: nextBinding.insurerId,
        insurerName: nextBinding.insurerName,
        aliases: nextBinding.aliases,
        legalNames: nextBinding.legalNames,
        tradeNames: nextBinding.tradeNames,
        cnpjs: nextBinding.cnpjs,
        source: nextBinding.source,
        updatedByUid: input.actor.uid,
        updatedByName: input.actor.name.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { binding: nextBinding, synced: true };
  } catch (err) {
    if (isOfflineOrQuotaError(err)) {
      enqueueOfflineMutation({
        entityType: 'insurer_binding',
        entityId: bindingId,
        label: `Vínculo de seguradora: ${nextBinding.insurerName}`,
        action: 'upsert',
        payload: nextBinding as unknown as Record<string, unknown>,
        baseUpdatedAt: input.existingUpdatedAt || existing?.updatedAt || null,
        actor: input.actor,
        lastError: err instanceof Error ? err.message : String(err),
      });
      return {
        binding: nextBinding,
        synced: false,
        pendingReason: 'Cota/conexão indisponível — vínculo salvo localmente e na fila de sincronização.',
      };
    }
    throw err;
  }
}

export async function linkMicroworkNameToInsurer(params: {
  insurerId: string;
  insurerName: string;
  rawName: string;
  cnpj?: string;
  source?: 'manual' | 'term';
  actor: OfflineMutationActor;
}): Promise<{ binding: InsurerBindingDoc; synced: boolean; pendingReason?: string }> {
  const existing = getCachedInsurerBindings().find(
    (b) => b.insurerId === params.insurerId || b.bindingId === sanitizeBindingId(params.insurerId),
  );
  const rawName = String(params.rawName || '').trim();
  const cnpj = normalizeCnpj(params.cnpj);
  const aliases = dedupeStrings(
    [...(existing?.aliases || []), ...(rawName ? [rawName] : [])],
    normalizeBindingText,
  );
  const legalNames = dedupeStrings(
    [...(existing?.legalNames || []), ...(rawName ? [rawName] : [])],
    normalizeBindingText,
  );
  const cnpjs = dedupeCnpjs([...(existing?.cnpjs || []), ...(cnpj ? [cnpj] : [])]);

  return upsertInsurerBinding({
    insurerId: params.insurerId,
    insurerName: params.insurerName,
    aliases,
    legalNames,
    tradeNames: existing?.tradeNames || [params.insurerName],
    cnpjs,
    source: params.source || 'term',
    actor: params.actor,
    existingUpdatedAt: existing?.updatedAt || null,
  });
}

export async function deleteInsurerBinding(
  bindingId: string,
  actor: OfflineMutationActor,
): Promise<{ synced: boolean }> {
  const remaining = readLocalBindingsCache().filter((b) => b.bindingId !== bindingId);
  writeLocalBindingsCache(remaining);

  if (!firestore || !hasFirebaseStaffSession(auth.currentUser)) {
    enqueueOfflineMutation({
      entityType: 'insurer_binding',
      entityId: bindingId,
      label: `Remoção de vínculo: ${bindingId}`,
      action: 'delete',
      payload: { bindingId },
      baseUpdatedAt: null,
      actor,
    });
    return { synced: false };
  }

  try {
    await deleteDoc(doc(firestore, INSURER_BINDINGS_COLLECTION, bindingId));
    return { synced: true };
  } catch (err) {
    if (isOfflineOrQuotaError(err)) {
      enqueueOfflineMutation({
        entityType: 'insurer_binding',
        entityId: bindingId,
        label: `Remoção de vínculo: ${bindingId}`,
        action: 'delete',
        payload: { bindingId },
        baseUpdatedAt: null,
        actor,
        lastError: err instanceof Error ? err.message : String(err),
      });
      return { synced: false };
    }
    throw err;
  }
}

export function createInsurerBindingSyncHandler() {
  return {
    applyMutation: async (item: {
      entityId: string;
      action: 'upsert' | 'delete';
      payload: Record<string, unknown>;
    }) => {
      const fbUser = auth.currentUser;
      if (!firestore || !hasFirebaseStaffSession(fbUser) || !fbUser) {
        const err = new Error('Sessão Firebase indisponível para sincronizar vínculo.') as Error & {
          code?: string;
        };
        err.code = 'unavailable';
        throw err;
      }

      if (item.action === 'delete') {
        await deleteDoc(doc(firestore, INSURER_BINDINGS_COLLECTION, item.entityId));
        return;
      }

      const payload = item.payload as Partial<InsurerBindingDoc>;
      const docRef = doc(firestore, INSURER_BINDINGS_COLLECTION, item.entityId);
      const snap = await getDoc(docRef);
      const baseFields = {
        insurerId: String(payload.insurerId || item.entityId),
        insurerName: String(payload.insurerName || item.entityId).slice(0, 120),
        aliases: Array.isArray(payload.aliases) ? payload.aliases : [],
        legalNames: Array.isArray(payload.legalNames) ? payload.legalNames : [],
        tradeNames: Array.isArray(payload.tradeNames) ? payload.tradeNames : [],
        cnpjs: Array.isArray(payload.cnpjs) ? payload.cnpjs : [],
        source: payload.source === 'term' ? 'term' : 'manual',
        updatedByUid: fbUser.uid,
        updatedByName: String(payload.updatedByName || fbUser.displayName || 'Equipe').slice(0, 120),
        updatedAt: serverTimestamp(),
      };

      if (snap.exists()) {
        await updateDoc(docRef, baseFields);
      } else {
        await setDoc(docRef, {
          bindingId: item.entityId,
          ...baseFields,
          createdAt: serverTimestamp(),
        });
      }
    },
  };
}

