export type ConsultantRoleLike = string | null | undefined;

export interface ConsultantIdentityInput {
  role?: ConsultantRoleLike;
  microworkAliases?: string[] | null;
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  email?: string | null;
}

export interface ConsultantScopeState {
  isRestricted: boolean;
  hasLink: boolean;
  aliases: string[];
  normalizedAliases: string[];
  warningMessage: string | null;
}

export function normalizeConsultantMatchKey(value: string | null | undefined): string {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseMicroworkAliasesInput(raw: string | string[] | null | undefined): string[] {
  const parts = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[;\n,]+/)
      : [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of parts) {
    const cleaned = String(item || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    if (!cleaned) continue;
    const key = normalizeConsultantMatchKey(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result.slice(0, 20);
}

export function extractProfileMicroworkAliases(
  profile?: ConsultantIdentityInput | null,
): string[] {
  if (!profile) return [];
  return parseMicroworkAliasesInput(profile.microworkAliases || []);
}

export function isConsultantRestrictedRole(role: ConsultantRoleLike): boolean {
  const normalized = String(role || '').trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === 'superadmin' || normalized === 'admin' || normalized === 'gestor') {
    return false;
  }
  return normalized === 'consultant';
}

export function buildConsultantScope(
  profile?: ConsultantIdentityInput | null,
): ConsultantScopeState {
  const isRestricted = isConsultantRestrictedRole(profile?.role);
  if (!isRestricted) {
    return {
      isRestricted: false,
      hasLink: true,
      aliases: [],
      normalizedAliases: [],
      warningMessage: null,
    };
  }

  const aliases = extractProfileMicroworkAliases(profile);
  const normalizedAliases = aliases
    .map((alias) => normalizeConsultantMatchKey(alias))
    .filter(Boolean);

  if (normalizedAliases.length === 0) {
    return {
      isRestricted: true,
      hasLink: false,
      aliases: [],
      normalizedAliases: [],
      warningMessage:
        'Seu perfil ainda não está vinculado a nenhum nome de consultor no Microwork. Peça ao Gestor/Administrador para preencher o campo "Nome no Microwork" no seu cadastro em Equipe Autorizada para liberar seus registros.',
    };
  }

  return {
    isRestricted: true,
    hasLink: true,
    aliases,
    normalizedAliases,
    warningMessage: null,
  };
}

export function hasLinkedMicroworkName(profile?: ConsultantIdentityInput | null): boolean {
  return buildConsultantScope(profile).hasLink;
}

const GENERIC_STOP_TOKENS = new Set([
  'DE',
  'DA',
  'DO',
  'DOS',
  'DAS',
  'E',
  'CONSULTOR',
  'ATENDENTE',
  'VENDEDOR',
  'RODALEVE',
  'HONDA',
  'OFICINA',
]);

function extractMeaningfulTokens(normalized: string): string[] {
  return normalized
    .split(' ')
    .filter((token) => token.length >= 2 && !GENERIC_STOP_TOKENS.has(token));
}

export function doesValueMatchConsultantAliases(
  rawConsultantValue: string | null | undefined,
  normalizedAliases: string[],
): boolean {
  if (!normalizedAliases || normalizedAliases.length === 0) return false;
  const candidate = normalizeConsultantMatchKey(rawConsultantValue);
  if (!candidate) return false;

  const candidateTokens = extractMeaningfulTokens(candidate);
  const candidateTokenSet = new Set(candidateTokens);

  for (const alias of normalizedAliases) {
    if (!alias) continue;
    if (candidate === alias) return true;

    const aliasTokens = extractMeaningfulTokens(alias);
    if (aliasTokens.length === 0) continue;

    // Exact whole-token sequence match (e.g. "CAROL" matches "CAROL SILVA" or "ANA CAROL")
    if (aliasTokens.length === 1) {
      const single = aliasTokens[0];
      if (single.length >= 3 && candidateTokenSet.has(single)) {
        return true;
      }
      continue;
    }

    // Multi-word alias: all meaningful alias tokens must be present in candidate
    if (aliasTokens.every((tok) => candidateTokenSet.has(tok))) {
      return true;
    }

    // Or all meaningful candidate tokens (>=2) must be present in alias
    if (
      candidateTokens.length >= 2 &&
      candidateTokens.every((tok) => aliasTokens.includes(tok))
    ) {
      return true;
    }
  }

  return false;
}

export function getRowConsultantCandidates(row: object | null | undefined): string[] {
  if (!row || typeof row !== 'object') return [];
  const rec = row as Record<string, unknown>;
  const nestedCells =
    rec.cells && typeof rec.cells === 'object' ? (rec.cells as Record<string, unknown>) : null;
  const keys = [
    'consultant_name',
    'consultant_username',
    'consultor',
    'Consultor',
    'atendente',
    'Atendente',
    'vendedor',
    'Vendedor',
    'responsavel',
    'Responsavel',
    'Responsável',
    'nome_consultor',
    'consultor_nome',
    'consultor_os',
    'usuario_abertura',
  ];
  const values: string[] = [];
  for (const k of keys) {
    const val = rec[k];
    if (typeof val === 'string' && val.trim()) {
      values.push(val.trim());
    }
    const cellVal = nestedCells?.[k];
    if (typeof cellVal === 'string' && cellVal.trim()) {
      values.push(cellVal.trim());
    }
  }
  return values;
}

export function doesRowMatchConsultantScope(
  row: object | null | undefined,
  scope: ConsultantScopeState,
): boolean {
  if (!scope.isRestricted) return true;
  if (!scope.hasLink) return false;
  const candidates = getRowConsultantCandidates(row);
  if (candidates.length === 0) return false;
  return candidates.some((candidate) =>
    doesValueMatchConsultantAliases(candidate, scope.normalizedAliases),
  );
}

export function filterRowsByConsultantScope<T extends object>(
  rows: T[],
  scope: ConsultantScopeState,
  extractName?: (row: T) => string | null | undefined,
): T[] {
  if (!scope.isRestricted) return rows;
  if (!scope.hasLink) return [];
  return rows.filter((row) => {
    if (extractName) {
      const val = extractName(row);
      if (doesValueMatchConsultantAliases(val, scope.normalizedAliases)) {
        return true;
      }
      return false;
    }
    return doesRowMatchConsultantScope(row, scope);
  });
}

export function filterOrdersByConsultantScope<
  T extends { consultant_name?: string; consultant_username?: string },
>(orders: T[], scope: ConsultantScopeState): T[] {
  if (!scope.isRestricted) return orders;
  if (!scope.hasLink) return [];
  return orders.filter(
    (order) =>
      doesValueMatchConsultantAliases(order.consultant_name, scope.normalizedAliases) ||
      doesValueMatchConsultantAliases(order.consultant_username, scope.normalizedAliases),
  );
}
