export type UnitId = 'vitoria-conquista' | 'guanambi';

export const DEFAULT_UNIT_ID: UnitId = 'vitoria-conquista';

export const UNIT_QUERY_PARAM = 'unidade';
export const UNIT_STORAGE_KEY = 'rodaleve_relatorio_unit_v1';

export interface UnitOption {
  id: UnitId;
  label: string;
  shortLabel: string;
  docPrefix: string;
}

export const UNIT_OPTIONS: ReadonlyArray<UnitOption> = [
  {
    id: 'vitoria-conquista',
    label: 'Vitória da Conquista',
    shortLabel: 'VCA',
    docPrefix: '',
  },
  {
    id: 'guanambi',
    label: 'Guanambi',
    shortLabel: 'GBI',
    docPrefix: 'guanambi__',
  },
];

export const UNIT_IDS: ReadonlyArray<UnitId> = ['vitoria-conquista', 'guanambi'];

export const UNIT_BY_ID: Record<UnitId, UnitOption> = {
  'vitoria-conquista': UNIT_OPTIONS[0],
  guanambi: UNIT_OPTIONS[1],
};

/**
 * Converte valores brutos (incluindo campos legados ausentes/nulos/vazios) para UnitId canônico.
 * Por regra de compatibilidade, qualquer dado legado sem unidade pertence a Vitória da Conquista.
 */
export function normalizeUnitId(raw?: unknown): UnitId {
  if (typeof raw !== 'string') return DEFAULT_UNIT_ID;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\s]+/g, '-');
  if (cleaned === 'guanambi' || cleaned === 'gbi') return 'guanambi';
  if (
    cleaned === 'vitoria-conquista' ||
    cleaned === 'vitoria-da-conquista' ||
    cleaned === 'vca'
  ) {
    return 'vitoria-conquista';
  }
  return DEFAULT_UNIT_ID;
}

/**
 * Parser estrito para entradas explícitas (?unidade=, localStorage, corpo de API).
 * Retorna null quando o valor não representa uma unidade canônica válida.
 */
export function parseRequestedUnitId(raw?: unknown): UnitId | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\s]+/g, '-');
  if (!cleaned) return null;
  if (cleaned === 'guanambi' || cleaned === 'gbi') return 'guanambi';
  if (
    cleaned === 'vitoria-conquista' ||
    cleaned === 'vitoria-da-conquista' ||
    cleaned === 'vca'
  ) {
    return 'vitoria-conquista';
  }
  return null;
}

export function getUnitLabel(unit?: unknown): string {
  return UNIT_BY_ID[normalizeUnitId(unit)].label;
}

export function getUnitShortLabel(unit?: unknown): string {
  return UNIT_BY_ID[normalizeUnitId(unit)].shortLabel;
}

/**
 * Deriva a lista normalizada de unidades para um usuário de equipe.
 * - Quando `unidades` é um array válido no documento, preserva os IDs canônicos deduplicados.
 * - Quando `unidades` não existe (usuário legado), deriva de `unidade`/`unit` (padrão Vitória da Conquista).
 */
export function deriveStaffUnits(params: {
  unidades?: unknown;
  unidade?: unknown;
  unit?: unknown;
  preserveEmpty?: boolean;
}): UnitId[] {
  const { unidades, unidade, unit, preserveEmpty } = params;
  if (Array.isArray(unidades)) {
    const parsedSet = new Set<UnitId>();
    for (const item of unidades) {
      const parsed = parseRequestedUnitId(item);
      if (parsed) parsedSet.add(parsed);
    }
    const ordered = UNIT_IDS.filter((id) => parsedSet.has(id));
    if (ordered.length > 0) return ordered;
    if (preserveEmpty) return [];
  }
  const legacyRaw = unidade ?? unit;
  return [normalizeUnitId(legacyRaw)];
}

/**
 * Mantém o campo legado `unidade` sincronizado a partir de `unidades` (primeira unidade marcada, ou fallback).
 */
export function derivePrimaryUnit(unidades?: ReadonlyArray<UnitId> | unknown, fallback?: unknown): UnitId {
  if (Array.isArray(unidades)) {
    const parsedSet = new Set<UnitId>();
    for (const item of unidades) {
      const parsed = parseRequestedUnitId(item);
      if (parsed) parsedSet.add(parsed);
    }
    const ordered = UNIT_IDS.filter((id) => parsedSet.has(id));
    if (ordered.length > 0) return ordered[0];
  }
  return normalizeUnitId(fallback);
}

/**
 * Somente Administradores e Gestores podem alternar livremente entre todas as unidades,
 * independentemente do que estiver marcado em `unidades`.
 */
export function canAccessAllUnits(role?: unknown): boolean {
  const norm = String(role || '').trim().toLowerCase();
  return norm === 'superadmin' || norm === 'admin' || norm === 'gestor';
}

/**
 * Lista efetiva de unidades que o usuário pode acessar nos relatórios:
 * - Gestor / Admin / Superadmin: SEMPRE todas (`['vitoria-conquista', 'guanambi']`).
 * - Consultor / Mecânico / demais: somente as unidades em `userUnits` (ou fallback legado em `userUnit`).
 */
export function resolveAllowedUnitsForUser(params: {
  role?: unknown;
  userUnits?: unknown;
  userUnit?: unknown;
}): UnitId[] {
  if (canAccessAllUnits(params.role)) {
    return [...UNIT_IDS];
  }
  if (Array.isArray(params.userUnits)) {
    const parsedSet = new Set<UnitId>();
    for (const item of params.userUnits) {
      const parsed = parseRequestedUnitId(item);
      if (parsed) parsedSet.add(parsed);
    }
    const ordered = UNIT_IDS.filter((id) => parsedSet.has(id));
    if (ordered.length > 0) return ordered;
    if (params.userUnits.length === 0) return [];
  }
  return [normalizeUnitId(params.userUnit)];
}

export function canAccessMultipleUnits(params: {
  role?: unknown;
  userUnits?: unknown;
  userUnit?: unknown;
}): boolean {
  return resolveAllowedUnitsForUser(params).length > 1;
}

export function isUnitAllowedForUser(params: {
  role?: unknown;
  userUnits?: unknown;
  userUnit?: unknown;
  targetUnit?: unknown;
}): boolean {
  const allowed = resolveAllowedUnitsForUser({
    role: params.role,
    userUnits: params.userUnits,
    userUnit: params.userUnit,
  });
  const target = parseRequestedUnitId(params.targetUnit) ?? normalizeUnitId(params.targetUnit);
  return allowed.includes(target);
}

/**
 * Resolve a unidade efetiva do usuário de forma não contornável:
 * - Admin / Superadmin / Gestor: usa a unidade solicitada (ou Vitória por padrão).
 * - Consultor / Mecânico / demais: usa `requestedUnit` apenas se estiver nas suas unidades permitidas;
 *   caso contrário, trava na primeira unidade permitida.
 */
export function resolveEffectiveUnit(params: {
  role?: unknown;
  userUnits?: unknown;
  userUnit?: unknown;
  requestedUnit?: unknown;
}): UnitId {
  const allowed = resolveAllowedUnitsForUser({
    role: params.role,
    userUnits: params.userUnits,
    userUnit: params.userUnit,
  });
  const requested = parseRequestedUnitId(params.requestedUnit);
  if (requested && allowed.includes(requested)) {
    return requested;
  }
  if (allowed.length > 0) {
    return allowed[0];
  }
  return normalizeUnitId(params.userUnit);
}

/**
 * Validação obrigatória ao salvar usuário: Consultor e Mecânico/Técnico devem ter ao menos 1 unidade marcada.
 */
export function validateStaffUnitsForRole(params: {
  role?: unknown;
  unidades?: unknown;
}): { ok: true; unidades: UnitId[] } | { ok: false; message: string } {
  const normalized = deriveStaffUnits({ unidades: params.unidades, preserveEmpty: true });
  if (!canAccessAllUnits(params.role) && normalized.length === 0) {
    return {
      ok: false,
      message:
        'Selecione pelo menos uma unidade (Vitória da Conquista ou Guanambi) para Consultor ou Mecânico/Técnico.',
    };
  }
  return { ok: true, unidades: normalized };
}

export function areAllUnitsSelected(unidades?: ReadonlyArray<UnitId> | unknown): boolean {
  if (!Array.isArray(unidades) || UNIT_IDS.length === 0) return false;
  const parsedSet = new Set<UnitId>();
  for (const item of unidades) {
    const parsed = parseRequestedUnitId(item);
    if (parsed) parsedSet.add(parsed);
  }
  return UNIT_IDS.every((id) => parsedSet.has(id));
}

export function toggleAllStaffUnits(current?: ReadonlyArray<UnitId> | unknown): UnitId[] {
  return areAllUnitsSelected(current) ? [] : [...UNIT_IDS];
}

export function toggleSingleStaffUnit(
  current: ReadonlyArray<UnitId> | unknown,
  unitId: UnitId
): UnitId[] {
  const nextSet = new Set<UnitId>();
  if (Array.isArray(current)) {
    for (const item of current) {
      const parsed = parseRequestedUnitId(item);
      if (parsed) nextSet.add(parsed);
    }
  }
  if (nextSet.has(unitId)) {
    nextSet.delete(unitId);
  } else {
    nextSet.add(unitId);
  }
  return UNIT_IDS.filter((id) => nextSet.has(id));
}

/**
 * Rótulo exibido na listagem da Equipe Autorizada (Pré-Autorizações e Contas Ativas).
 */
export function formatStaffUnitsBadgeLabel(params: {
  role?: unknown;
  unidades?: unknown;
  unidade?: unknown;
}): string {
  if (canAccessAllUnits(params.role)) {
    return 'Todas (gestor/admin)';
  }
  const units = deriveStaffUnits({ unidades: params.unidades, unidade: params.unidade });
  if (areAllUnitsSelected(units) || units.length >= 2) {
    return 'Todas as unidades';
  }
  return getUnitLabel(units[0]);
}

/**
 * Resolve o ID do documento em `internal_imports/{docId}` preservando IDs legados de Vitória da Conquista.
 * - Vitória da Conquista: `box`, `relatorio`, `seguradoras`, `osAberto` (100% compatível com produção)
 * - Guanambi: `guanambi__box`, `guanambi__relatorio`, `guanambi__seguradoras`, `guanambi__osAberto`
 */
export function resolveImportDocId(tabKey: string, unit?: unknown): string {
  const resolvedUnit = normalizeUnitId(unit);
  const cleanTab = String(tabKey || '').replace(/^guanambi__/, '').trim();
  return resolvedUnit === 'guanambi' ? `guanambi__${cleanTab}` : cleanTab;
}

/**
 * Resolve o ID do documento em `relatorio_product_imports/{docId}` preservando IDs legados de Vitória.
 * - Vitória da Conquista: `staff`, `pneus`, `pro_honda`, `acessorios_honda_store`
 * - Guanambi: `guanambi__staff`, `guanambi__pneus`, `guanambi__pro_honda`, `guanambi__acessorios_honda_store`
 */
export function resolveProductDocId(category: string, unit?: unknown): string {
  const resolvedUnit = normalizeUnitId(unit);
  const cleanCat = String(category || '').replace(/^guanambi__/, '').trim();
  return resolvedUnit === 'guanambi' ? `guanambi__${cleanCat}` : cleanCat;
}

export function parseImportDocId(docId: string): { unit: UnitId; baseKey: string } {
  const raw = String(docId || '').trim();
  if (raw.startsWith('guanambi__')) {
    return {
      unit: 'guanambi',
      baseKey: raw.slice('guanambi__'.length),
    };
  }
  return {
    unit: 'vitoria-conquista',
    baseKey: raw,
  };
}

export function getLocalImportStorageKey(tabKey: string, unit?: unknown): string {
  return resolveImportDocId(tabKey, unit);
}

export function getLocalProductStorageKey(category: string, unit?: unknown): string {
  return resolveProductDocId(category, unit);
}

/**
 * Lê a preferência de unidade da URL (?unidade=) ou localStorage.
 * Uso exclusivo como preferência inicial para Admin/Gestor; usuários de unidade única são sempre travados por resolveEffectiveUnit.
 */
export function readPersistedUnitSelection(): UnitId | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = parseRequestedUnitId(params.get(UNIT_QUERY_PARAM));
    if (fromUrl) return fromUrl;
  } catch {
    // ignore URL errors
  }
  try {
    const fromStorage = parseRequestedUnitId(window.localStorage?.getItem(UNIT_STORAGE_KEY));
    if (fromStorage) return fromStorage;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function persistUnitSelection(unit: UnitId, syncUrl = true): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(UNIT_STORAGE_KEY, unit);
  } catch {
    // ignore storage errors
  }
  if (!syncUrl) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set(UNIT_QUERY_PARAM, unit);
    window.history.replaceState(window.history.state, '', url.toString());
  } catch {
    // ignore history errors
  }
}

/**
 * Garante que a URL mostre a unidade efetiva correta (ex.: corrige tentativa de ?unidade= adulterada).
 */
export function enforceUnitQueryParam(unit: UnitId): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const current = url.searchParams.get(UNIT_QUERY_PARAM);
    if (current && current !== unit) {
      url.searchParams.set(UNIT_QUERY_PARAM, unit);
      window.history.replaceState(window.history.state, '', url.toString());
    }
  } catch {
    // ignore
  }
}

/**
 * Filtra coleções de registros que possuam campo opcional `unit` / `unidade`.
 * Registros sem o campo são tratados como Vitória da Conquista.
 */
export function filterRecordsByUnit<T extends { unit?: unknown; unidade?: unknown }>(
  records: ReadonlyArray<T>,
  targetUnit: UnitId
): T[] {
  return records.filter((rec) => normalizeUnitId(rec.unit ?? rec.unidade) === targetUnit);
}

const EXPLICIT_UNIT_FIELD_KEYS = [
  'unidade',
  'unit',
  'empresa',
  'nomeempresa',
  'empresanome',
  'razaosocialempresa',
  'filial',
  'nomefilial',
  'loja',
  'estabelecimento',
  'cidade',
  'municipio',
  'cidadeempresa',
] as const;

const EXPLICIT_UNIT_FIELD_SET: ReadonlySet<string> = new Set(EXPLICIT_UNIT_FIELD_KEYS);

function normalizeFieldKeyForUnitDetection(rawKey: string): string {
  return String(rawKey || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Analisa um valor textual isolado de campo empresa/unidade/filial/cidade.
 * Retorna UnitId apenas para correspondências inequívocas (nunca para números, "UN", "PC", etc.).
 */
export function matchExplicitUnitText(rawValue: unknown): UnitId | null {
  if (typeof rawValue !== 'string') return null;
  const cleaned = rawValue
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!cleaned) return null;

  const isGuanambi = /\bguanambi\b/.test(cleaned) || /\bgbi\b/.test(cleaned);
  const isVitoria =
    /\bvitoria da conquista\b/.test(cleaned) ||
    /\bvitoria conquista\b/.test(cleaned) ||
    /\bvca\b/.test(cleaned);

  if (isGuanambi && isVitoria) return null;
  if (isGuanambi) return 'guanambi';
  if (isVitoria) return 'vitoria-conquista';
  return null;
}

function collectExplicitUnitsFromObject(
  obj: Record<string, unknown>,
  found: Set<UnitId>
): void {
  for (const [key, value] of Object.entries(obj)) {
    const normKey = normalizeFieldKeyForUnitDetection(key);
    if (!EXPLICIT_UNIT_FIELD_SET.has(normKey)) continue;
    const matched = matchExplicitUnitText(value);
    if (matched) {
      found.add(matched);
    }
  }
}

/**
 * Detecta a unidade de um registro individual a partir de campos explícitos de empresa/unidade/filial/cidade
 * (no próprio objeto ou em `record.cells`). Retorna `null` quando ausente ou ambíguo.
 */
export function detectRecordUnit(record: unknown): UnitId | null {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const obj = record as Record<string, unknown>;
  const found = new Set<UnitId>();

  collectExplicitUnitsFromObject(obj, found);
  const cells = obj.cells;
  if (cells && typeof cells === 'object' && !Array.isArray(cells)) {
    collectExplicitUnitsFromObject(cells as Record<string, unknown>, found);
  }

  if (found.size !== 1) return null;
  return found.values().next().value ?? null;
}

export interface PartitionedUnitResult<T> {
  accepted: T[];
  skippedOtherUnit: number;
  skippedOtherUnitId: UnitId | null;
  skippedOtherUnitLabel: string | null;
}

/**
 * Separa registros no destino:
 * - Mantém registros cuja unidade detectada é `null` (sem campo explícito -> herda a unidade ativa)
 *   ou igual a `targetUnit`.
 * - Exclui registros que identificam explicitamente a outra unidade.
 */
export function partitionRowsByTargetUnit<T>(
  rows: ReadonlyArray<T>,
  targetUnit: UnitId
): PartitionedUnitResult<T> {
  const resolvedTarget = normalizeUnitId(targetUnit);
  const otherUnit: UnitId =
    resolvedTarget === 'guanambi' ? 'vitoria-conquista' : 'guanambi';
  const accepted: T[] = [];
  let skippedOtherUnit = 0;

  for (const row of rows) {
    const detected = detectRecordUnit(row);
    if (detected !== null && detected !== resolvedTarget) {
      skippedOtherUnit += 1;
      continue;
    }
    accepted.push(row);
  }

  return {
    accepted,
    skippedOtherUnit,
    skippedOtherUnitId: skippedOtherUnit > 0 ? otherUnit : null,
    skippedOtherUnitLabel: skippedOtherUnit > 0 ? getUnitLabel(otherUnit) : null,
  };
}

/**
 * Filtra uma matriz bruta de planilha de produtos (array de linhas) antes do parser,
 * removendo linhas de dados cujo campo explícito de empresa/unidade/filial/loja/cidade
 * identifique claramente a outra unidade. Mantém cabeçalhos e linhas sem unidade explícita.
 */
export function filterProductMatrixByTargetUnit(
  matrix: unknown[][],
  targetUnit: UnitId
): {
  matrix: unknown[][];
  skippedOtherUnit: number;
  skippedOtherUnitLabel: string | null;
} {
  if (!Array.isArray(matrix) || matrix.length === 0) {
    return { matrix, skippedOtherUnit: 0, skippedOtherUnitLabel: null };
  }

  const resolvedTarget = normalizeUnitId(targetUnit);
  const otherUnit: UnitId =
    resolvedTarget === 'guanambi' ? 'vitoria-conquista' : 'guanambi';

  // Localiza linha de cabeçalho que possua pelo menos uma coluna explícita de empresa/filial/unidade/cidade
  const unitColIndexes: number[] = [];
  let headerRowIndex = -1;
  const maxScan = Math.min(matrix.length, 30);

  for (let r = 0; r < maxScan; r += 1) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.length < 2) continue;
    const cols: number[] = [];
    for (let c = 0; c < row.length; c += 1) {
      const cellVal = row[c];
      const cellStr = typeof cellVal === 'string' ? cellVal : '';
      const normKey = normalizeFieldKeyForUnitDetection(cellStr);
      if (EXPLICIT_UNIT_FIELD_SET.has(normKey)) {
        cols.push(c);
      }
    }
    if (cols.length > 0 && row.filter((v) => String(v ?? '').trim() !== '').length >= 3) {
      headerRowIndex = r;
      unitColIndexes.push(...cols);
      break;
    }
  }

  if (headerRowIndex < 0 || unitColIndexes.length === 0) {
    return { matrix, skippedOtherUnit: 0, skippedOtherUnitLabel: null };
  }

  const filtered: unknown[][] = [];
  let skippedOtherUnit = 0;

  for (let r = 0; r < matrix.length; r += 1) {
    const row = matrix[r];
    if (r <= headerRowIndex || !Array.isArray(row)) {
      filtered.push(row);
      continue;
    }
    const found = new Set<UnitId>();
    for (const colIdx of unitColIndexes) {
      const matched = matchExplicitUnitText(row[colIdx]);
      if (matched) found.add(matched);
    }
    const detected = found.size === 1 ? (found.values().next().value ?? null) : null;
    if (detected !== null && detected !== resolvedTarget) {
      skippedOtherUnit += 1;
      continue;
    }
    filtered.push(row);
  }

  return {
    matrix: filtered,
    skippedOtherUnit,
    skippedOtherUnitLabel: skippedOtherUnit > 0 ? getUnitLabel(otherUnit) : null,
  };
}

