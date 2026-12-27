export type PercentuaisFaixa = { semBater: number | null; batendo: number | null; acima10: number | null };
export type BonificacaoProduto = { codigo: string; descricao: string; valor: number | null };
export type ExtraCategoria = { meta: number | null; premio: number | null };
export type MetaConsultor = {
  salario?: number | null;
  metaPecas: number | null;
  metaMaoObra: number | null;
};

export interface ComissoesConfig {
  salarioAtual: number | null;
  metasPorConsultor: Record<string, MetaConsultor>;
  metasPorTecnico: Record<string, MetaConsultor>;
  consultoresAdicionados: string[];
  tecnicosAdicionados: string[];
  consultoresExcluidos: string[];
  tecnicosExcluidos: string[];
  percentuaisPecas: PercentuaisFaixa;
  percentuaisMaoObra: PercentuaisFaixa;
  percentuaisPecasTecnico: PercentuaisFaixa;
  percentuaisMaoObraTecnico: PercentuaisFaixa;
  dsrPercentual: number | null;
  bonificacoesProdutos: BonificacaoProduto[];
  bonificacoesProdutosTecnico: BonificacaoProduto[];
  extraPneus: ExtraCategoria;
  extraAcessorios: ExtraCategoria;
}

export interface StaffAliasSource {
  uid?: string;
  name?: string;
  role?: string;
  jobTitle?: string;
  department?: string;
  active?: boolean;
  microworkAliases?: string[];
}

export interface CanonicalConsultant {
  key: string;
  label: string;
  aliases: string[];
  rawNames: string[];
  isPrimary?: boolean;
}

export const PRIMARY_COMISSOES_CONSULTANTS: ReadonlyArray<{
  key: string;
  label: string;
  knownAliases: readonly string[];
}> = [
  {
    key: 'LAZARO VICTOR',
    label: 'Lázaro Victor',
    knownAliases: ['Lázaro Victor', 'Lázaro Victor Santos Sousa'],
  },
  {
    key: 'KAILANE ALMEIDA',
    label: 'Kailane Almeida',
    knownAliases: ['Kailane Almeida', 'Kailane Soares de Almeida'],
  },
  {
    key: 'ANA CAROLINE',
    label: 'Ana Caroline',
    knownAliases: ['Ana Caroline', 'Carol'],
  },
  {
    key: 'RAFAEL SERTAO',
    label: 'Rafael Sertão',
    knownAliases: ['Rafael Sertão', 'Rafael Souza Sertão'],
  },
];

export const CODIGOS_BONIFICACAO_PRE_CADASTRO = ['06155LUB015', '31500KRMB26'];
export const COMISSOES_CONFIG_DOC_ID = 'comissoes_bonificacoes';
export const SALARIO_PADRAO_DEFAULT = 1621;

export const defaultComissoesConfig = (): ComissoesConfig => ({
  salarioAtual: SALARIO_PADRAO_DEFAULT,
  metasPorConsultor: {},
  metasPorTecnico: {},
  consultoresAdicionados: [],
  tecnicosAdicionados: [],
  consultoresExcluidos: [],
  tecnicosExcluidos: [],
  percentuaisPecas: { semBater: null, batendo: null, acima10: null },
  percentuaisMaoObra: { semBater: null, batendo: null, acima10: null },
  percentuaisPecasTecnico: { semBater: null, batendo: null, acima10: null },
  percentuaisMaoObraTecnico: { semBater: null, batendo: null, acima10: null },
  dsrPercentual: 16,
  bonificacoesProdutos: [],
  bonificacoesProdutosTecnico: [],
  extraPneus: { meta: 2500, premio: null },
  extraAcessorios: { meta: 2500, premio: null },
});

const toNullableNonNegNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const toNullableNumberWithDefault = (value: unknown, fallback: number): number | null => {
  if (value === null) return null;
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const sanitizePercentuais = (raw: unknown, fallback: PercentuaisFaixa): PercentuaisFaixa => {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const obj = raw as Record<string, unknown>;
  return {
    semBater: toNullableNonNegNumber(obj.semBater),
    batendo: toNullableNonNegNumber(obj.batendo),
    acima10: toNullableNonNegNumber(obj.acima10),
  };
};

const sanitizeExtra = (raw: unknown, fallback: ExtraCategoria): ExtraCategoria => {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const obj = raw as Record<string, unknown>;
  return {
    meta: toNullableNumberWithDefault(obj.meta, fallback.meta ?? 2500),
    premio: toNullableNonNegNumber(obj.premio),
  };
};

const sanitizeBonificacoesList = (raw: unknown): BonificacaoProduto[] =>
  Array.isArray(raw)
    ? raw
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          codigo: String(item.codigo ?? '').trim(),
          descricao: String(item.descricao ?? '').trim(),
          valor: toNullableNonNegNumber(item.valor),
        }))
    : [];

export const normalizeKey = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();

export const normalizeCode = (v: unknown) =>
  String(v ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

export const sanitizeMetasPorConsultor = (raw: unknown): Record<string, MetaConsultor> => {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, MetaConsultor> = {};
  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    const key = normalizeKey(rawKey);
    if (!key || !rawVal || typeof rawVal !== 'object') continue;
    const obj = rawVal as Record<string, unknown>;
    const salario = toNullableNonNegNumber(obj.salario);
    const metaPecas = toNullableNonNegNumber(obj.metaPecas);
    const metaMaoObra = toNullableNonNegNumber(obj.metaMaoObra);
    const prev = result[key];
    result[key] = {
      salario: salario ?? prev?.salario ?? null,
      metaPecas: metaPecas ?? prev?.metaPecas ?? null,
      metaMaoObra: metaMaoObra ?? prev?.metaMaoObra ?? null,
    };
  }
  return result;
};

export const sanitizeNameList = (raw: unknown, max = 200): string[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? '').trim().slice(0, 120);
    const key = normalizeKey(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
};

export const sanitizeExcludedKeyList = (raw: unknown, max = 200): string[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const key = normalizeKey(item).slice(0, 120);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= max) break;
  }
  return out;
};

export const isPersonExcluded = (
  person: { key: string; aliases?: string[] },
  excludedKeys: string[] | undefined
): boolean => {
  if (!excludedKeys || excludedKeys.length === 0) return false;
  const excludedSet = new Set(excludedKeys.map((k) => normalizeKey(k)).filter(Boolean));
  if (excludedSet.size === 0) return false;
  const personKey = normalizeKey(person.key);
  if (personKey && excludedSet.has(personKey)) return true;
  for (const alias of person.aliases || []) {
    const normAlias = normalizeKey(alias);
    if (normAlias && excludedSet.has(normAlias)) return true;
  }
  return false;
};

export const deriveTecnicoPhotoId = (nameOrKey: string): string => {
  const norm = normalizeKey(nameOrKey)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 110);
  return norm ? `tec_${norm}` : 'tec_sem_nome';
};

/** Mescla o documento salvo ignorando campos legados (salários separados antigos, metas globais, extras Staff/Pro Honda). */
export const mergeComissoesConfig = (raw: unknown): ComissoesConfig => {
  const d = defaultComissoesConfig();
  if (!raw || typeof raw !== 'object') return d;
  const obj = raw as Record<string, unknown>;

  return {
    salarioAtual: toNullableNumberWithDefault(obj.salarioAtual, SALARIO_PADRAO_DEFAULT),
    metasPorConsultor: sanitizeMetasPorConsultor(obj.metasPorConsultor),
    metasPorTecnico: sanitizeMetasPorConsultor(obj.metasPorTecnico),
    consultoresAdicionados: sanitizeNameList(obj.consultoresAdicionados),
    tecnicosAdicionados: sanitizeNameList(obj.tecnicosAdicionados),
    consultoresExcluidos: sanitizeExcludedKeyList(obj.consultoresExcluidos),
    tecnicosExcluidos: sanitizeExcludedKeyList(obj.tecnicosExcluidos),
    percentuaisPecas: sanitizePercentuais(obj.percentuaisPecas, d.percentuaisPecas),
    percentuaisMaoObra: sanitizePercentuais(obj.percentuaisMaoObra, d.percentuaisMaoObra),
    percentuaisPecasTecnico: sanitizePercentuais(
      obj.percentuaisPecasTecnico,
      d.percentuaisPecasTecnico
    ),
    percentuaisMaoObraTecnico: sanitizePercentuais(
      obj.percentuaisMaoObraTecnico,
      d.percentuaisMaoObraTecnico
    ),
    dsrPercentual: toNullableNumberWithDefault(obj.dsrPercentual, 16),
    bonificacoesProdutos: sanitizeBonificacoesList(obj.bonificacoesProdutos),
    bonificacoesProdutosTecnico: sanitizeBonificacoesList(obj.bonificacoesProdutosTecnico),
    extraPneus: sanitizeExtra(obj.extraPneus, d.extraPneus),
    extraAcessorios: sanitizeExtra(obj.extraAcessorios, d.extraAcessorios),
  };
};

export const sameConsultorName = (a: string, b: string): boolean => {
  const x = normalizeKey(a);
  const y = normalizeKey(b);
  if (!x || !y) return false;
  if (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `)) return true;
  const xParts = x.split(' ');
  const yParts = y.split(' ');
  return xParts[0] === yParts[0] && (xParts.length === 1 || yParts.length === 1);
};

export const isTecnicoStaffProfile = (p: StaffAliasSource): boolean => {
  const hay = normalizeKey(`${p.jobTitle || ''} ${p.department || ''}`);
  return hay.includes('TECNIC') || hay.includes('MECANIC') || hay.includes('OFICINA');
};

/** Constrói uma lista canônica de consultores unificando apelidos e nomes completos vinculados via perfil ou correspondência única. */
export const buildCanonicalConsultants = (
  staffProfiles: StaffAliasSource[],
  rawNames: string[],
  options?: { includePrimaryDefaults?: boolean }
): CanonicalConsultant[] => {
  const groups: CanonicalConsultant[] = [];
  const keyToGroup = new Map<string, CanonicalConsultant>();

  const registerAlias = (group: CanonicalConsultant, name: string) => {
    const trimmed = String(name || '').trim();
    const norm = normalizeKey(trimmed);
    if (!norm) return;
    if (!group.aliases.includes(norm)) group.aliases.push(norm);
    if (!group.rawNames.some((n) => normalizeKey(n) === norm)) {
      group.rawNames.push(trimmed);
    }
    keyToGroup.set(norm, group);
  };

  const primaryIndex = new Map<string, number>();
  PRIMARY_COMISSOES_CONSULTANTS.forEach((p, idx) => primaryIndex.set(p.key, idx));

  const findPrimaryDef = (names: string[]) => {
    const norms = names.map((n) => normalizeKey(n)).filter(Boolean);
    if (norms.length === 0) return null;
    for (const def of PRIMARY_COMISSOES_CONSULTANTS) {
      const defNorms = [def.key, ...def.knownAliases.map((a) => normalizeKey(a))];
      if (norms.some((n) => defNorms.includes(n))) return def;
    }
    return null;
  };

  const ensurePrimaryGroup = (def: (typeof PRIMARY_COMISSOES_CONSULTANTS)[number]) => {
    let group = keyToGroup.get(def.key);
    if (!group) {
      group = {
        key: def.key,
        label: def.label,
        aliases: [],
        rawNames: [],
        isPrimary: true,
      };
      groups.push(group);
      for (const alias of def.knownAliases) {
        registerAlias(group, alias);
      }
      registerAlias(group, def.key);
    } else {
      group.isPrimary = true;
    }
    return group;
  };

  if (options?.includePrimaryDefaults) {
    for (const def of PRIMARY_COMISSOES_CONSULTANTS) {
      ensurePrimaryGroup(def);
    }
  }

  for (const p of staffProfiles || []) {
    if (p.active === false) continue;
    const rawList = [p.name, ...(p.microworkAliases || [])]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    if (rawList.length === 0) continue;

    const primaryDef = findPrimaryDef(rawList);
    const isConsultantOrGestor = !p.role || p.role === 'consultant' || p.role === 'gestor';
    if (!primaryDef && !isConsultantOrGestor) continue;

    const existing =
      (primaryDef ? ensurePrimaryGroup(primaryDef) : undefined) ??
      rawList
        .map((n) => keyToGroup.get(normalizeKey(n)))
        .find((g): g is CanonicalConsultant => Boolean(g));

    const preferredLabel = primaryDef
      ? primaryDef.label
      : String(p.name || p.microworkAliases?.[0] || rawList[0]).trim();
    const preferredKey = normalizeKey(preferredLabel);
    if (!preferredKey) continue;

    const group = existing ?? {
      key: preferredKey,
      label: preferredLabel,
      aliases: [],
      rawNames: [],
      isPrimary: Boolean(primaryDef),
    };
    if (!existing) groups.push(group);

    for (const alias of rawList) {
      registerAlias(group, alias);
    }
  }

  const cleaned = Array.from(
    new Set(
      (rawNames || [])
        .map((n) => String(n || '').trim())
        .filter((n) => normalizeKey(n).length > 0)
    )
  );
  cleaned.sort((a, b) => {
    const aw = normalizeKey(a).split(' ').length;
    const bw = normalizeKey(b).split(' ').length;
    if (bw !== aw) return bw - aw;
    return a.localeCompare(b, 'pt-BR');
  });

  for (const rawName of cleaned) {
    const norm = normalizeKey(rawName);
    if (!norm) continue;

    const exact = keyToGroup.get(norm);
    if (exact) {
      registerAlias(exact, rawName);
      continue;
    }

    const primaryDef = findPrimaryDef([rawName]);
    if (primaryDef) {
      const group = ensurePrimaryGroup(primaryDef);
      registerAlias(group, rawName);
      continue;
    }

    const matches = groups.filter((g) => g.aliases.some((alias) => sameConsultorName(alias, norm)));
    if (matches.length === 1) {
      registerAlias(matches[0], rawName);
      continue;
    }

    const newGroup: CanonicalConsultant = {
      key: norm,
      label: rawName,
      aliases: [],
      rawNames: [],
      isPrimary: false,
    };
    groups.push(newGroup);
    registerAlias(newGroup, rawName);
  }

  return groups.sort((a, b) => {
    const ai = primaryIndex.get(a.key);
    const bi = primaryIndex.get(b.key);
    if (ai !== undefined && bi !== undefined) return ai - bi;
    if (ai !== undefined) return -1;
    if (bi !== undefined) return 1;
    return a.label.localeCompare(b.label, 'pt-BR');
  });
};

/** Constrói lista canônica de técnicos unificando nomes completos e apelidos vindos dos relatórios e equipe. */
export const buildCanonicalTecnicos = (
  staffProfiles: StaffAliasSource[],
  rawNames: string[]
): CanonicalConsultant[] => {
  const groups: CanonicalConsultant[] = [];
  const keyToGroup = new Map<string, CanonicalConsultant>();

  const registerAlias = (group: CanonicalConsultant, name: string) => {
    const trimmed = String(name || '').trim();
    const norm = normalizeKey(trimmed);
    if (!norm) return;
    if (!group.aliases.includes(norm)) group.aliases.push(norm);
    if (!group.rawNames.some((n) => normalizeKey(n) === norm)) {
      group.rawNames.push(trimmed);
    }
    keyToGroup.set(norm, group);
  };

  for (const p of staffProfiles || []) {
    if (p.active === false) continue;
    if (!isTecnicoStaffProfile(p)) continue;
    const rawList = [p.name, ...(p.microworkAliases || [])]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    if (rawList.length === 0) continue;

    const existing = rawList
      .map((n) => keyToGroup.get(normalizeKey(n)))
      .find((g): g is CanonicalConsultant => Boolean(g));

    const preferredLabel = String(p.name || p.microworkAliases?.[0] || rawList[0]).trim();
    const preferredKey = normalizeKey(preferredLabel);
    if (!preferredKey) continue;

    const group = existing ?? {
      key: preferredKey,
      label: preferredLabel,
      aliases: [],
      rawNames: [],
      isPrimary: true,
    };
    if (!existing) groups.push(group);

    for (const alias of rawList) {
      registerAlias(group, alias);
    }
  }

  const cleaned = Array.from(
    new Set(
      (rawNames || [])
        .map((n) => String(n || '').trim())
        .filter((n) => normalizeKey(n).length > 0)
    )
  );
  cleaned.sort((a, b) => {
    const aw = normalizeKey(a).split(' ').length;
    const bw = normalizeKey(b).split(' ').length;
    if (bw !== aw) return bw - aw;
    return a.localeCompare(b, 'pt-BR');
  });

  for (const rawName of cleaned) {
    const norm = normalizeKey(rawName);
    if (!norm) continue;
    const exact = keyToGroup.get(norm);
    if (exact) {
      registerAlias(exact, rawName);
      continue;
    }
    const matches = groups.filter((g) => g.aliases.some((alias) => sameConsultorName(alias, norm)));
    if (matches.length === 1) {
      registerAlias(matches[0], rawName);
      continue;
    }
    const newGroup: CanonicalConsultant = {
      key: norm,
      label: rawName,
      aliases: [],
      rawNames: [],
      isPrimary: true,
    };
    groups.push(newGroup);
    registerAlias(newGroup, rawName);
  }

  return groups.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
};

export const metaTotalConsultor = (meta: MetaConsultor | null | undefined): number | null => {
  if (!meta) return null;
  const pecas = toNullableNonNegNumber(meta.metaPecas);
  const maoObra = toNullableNonNegNumber(meta.metaMaoObra);
  if (pecas == null && maoObra == null) return null;
  return (pecas ?? 0) + (maoObra ?? 0);
};

const getMetaFromMap = (
  map: Record<string, MetaConsultor> | undefined,
  name: string,
  aliasCandidates: string[] = [],
  expandPrimary = false
): MetaConsultor => {
  const safeMap = map || {};
  const initialCandidates = [name, ...aliasCandidates]
    .map((n) => normalizeKey(n))
    .filter(Boolean);
  const candidateSet = new Set<string>(initialCandidates);
  if (expandPrimary) {
    for (const def of PRIMARY_COMISSOES_CONSULTANTS) {
      const defNorms = [def.key, ...def.knownAliases.map((a) => normalizeKey(a))];
      if (initialCandidates.some((n) => defNorms.includes(n))) {
        for (const n of defNorms) candidateSet.add(n);
      }
    }
  }
  const candidates = Array.from(candidateSet);

  for (const key of candidates) {
    const entry = safeMap[key];
    if (entry && (entry.salario != null || entry.metaPecas != null || entry.metaMaoObra != null)) {
      return {
        salario: toNullableNonNegNumber(entry.salario),
        metaPecas: toNullableNonNegNumber(entry.metaPecas),
        metaMaoObra: toNullableNonNegNumber(entry.metaMaoObra),
      };
    }
  }

  const keys = Object.keys(safeMap);
  for (const candidate of candidates) {
    const matchedKey = keys.find((k) => sameConsultorName(k, candidate));
    if (matchedKey) {
      const entry = safeMap[matchedKey];
      if (entry && (entry.salario != null || entry.metaPecas != null || entry.metaMaoObra != null)) {
        return {
          salario: toNullableNonNegNumber(entry.salario),
          metaPecas: toNullableNonNegNumber(entry.metaPecas),
          metaMaoObra: toNullableNonNegNumber(entry.metaMaoObra),
        };
      }
    }
  }

  return { salario: null, metaPecas: null, metaMaoObra: null };
};

/** Busca somente a meta/salário individual do consultor (sem fallback para meta global). */
export const getMetasDoConsultor = (
  cfg: Pick<ComissoesConfig, 'metasPorConsultor'>,
  consultor: string,
  aliasCandidates: string[] = []
): MetaConsultor => getMetaFromMap(cfg.metasPorConsultor, consultor, aliasCandidates, true);

/** Busca somente a meta/salário individual do técnico (sem fallback para consultor ou meta global). */
export const getMetasDoTecnico = (
  cfg: Pick<ComissoesConfig, 'metasPorTecnico'>,
  tecnico: string,
  aliasCandidates: string[] = []
): MetaConsultor => getMetaFromMap(cfg.metasPorTecnico, tecnico, aliasCandidates, false);

export type Faixa = 'semBater' | 'batendo' | 'acima10' | 'semMeta';
export const faixaDaMeta = (valor: number, meta: number | null): Faixa => {
  if (meta == null || meta <= 0) return 'semMeta';
  if (valor >= meta * 1.1) return 'acima10';
  if (valor >= meta) return 'batendo';
  return 'semBater';
};

export const comissaoDaFaixa = (valor: number, meta: number | null, p: PercentuaisFaixa) => {
  const faixa = faixaDaMeta(valor, meta);
  const percentual = faixa === 'semMeta' ? null : p[faixa];
  return {
    faixa,
    percentual,
    valorComissao: percentual == null ? null : (valor * percentual) / 100,
  };
};

export interface ProdutoMinimo {
  consultant?: string;
  productCode?: string;
  description?: string;
  quantity?: number;
  grossValue?: number;
  netValue?: number;
  totalValue?: number;
  category?: string;
  dateIso?: string;
}

/** Pré-cadastra a linha Staff já existente nos produtos importados + códigos pedidos.
 * Descrição só vem do relatório (nunca inventada) e valor fica em branco (null). */
export const seedBonificacoes = (
  saved: BonificacaoProduto[],
  produtos: ProdutoMinimo[]
): BonificacaoProduto[] => {
  const byCode = new Map<string, BonificacaoProduto>();
  for (const b of saved || []) {
    if (normalizeCode(b.codigo)) {
      byCode.set(normalizeCode(b.codigo), {
        codigo: b.codigo,
        descricao: b.descricao || '',
        valor: b.valor ?? null,
      });
    }
  }
  const staffCodes = new Set<string>();
  for (const p of produtos) {
    if (String(p.category || '').toLowerCase() === 'staff' && normalizeCode(p.productCode)) {
      staffCodes.add(normalizeCode(p.productCode));
    }
  }
  for (const code of [...staffCodes, ...CODIGOS_BONIFICACAO_PRE_CADASTRO]) {
    if (byCode.has(code)) {
      if (!byCode.get(code)!.descricao) {
        const found = produtos.find((p) => normalizeCode(p.productCode) === code && p.description);
        if (found) byCode.get(code)!.descricao = found.description || '';
      }
      continue;
    }
    const found = produtos.find((p) => normalizeCode(p.productCode) === code && p.description);
    const original = produtos.find((p) => normalizeCode(p.productCode) === code)?.productCode || code;
    byCode.set(code, { codigo: original, descricao: found?.description || '', valor: null });
  }
  return [...byCode.values()];
};

/** Espelha os produtos Staff da tabela do consultor (e relatórios) na tabela do técnico,
 * mantendo os valores próprios salvos do técnico e SEMPRE começando em branco (null) sem copiar valores do consultor. */
export const seedBonificacoesTecnico = (
  savedTecnico: BonificacaoProduto[],
  produtos: ProdutoMinimo[],
  consultorBonificacoes: BonificacaoProduto[] = []
): BonificacaoProduto[] => {
  const byCode = new Map<string, BonificacaoProduto>();
  for (const b of savedTecnico || []) {
    const code = normalizeCode(b.codigo);
    if (code) {
      byCode.set(code, {
        codigo: b.codigo,
        descricao: b.descricao || '',
        valor: toNullableNonNegNumber(b.valor),
      });
    }
  }

  const candidateCodes = new Map<string, { codigo: string; descricao: string }>();
  for (const b of consultorBonificacoes || []) {
    const code = normalizeCode(b.codigo);
    if (!code) continue;
    candidateCodes.set(code, { codigo: b.codigo, descricao: b.descricao || '' });
  }
  for (const p of produtos || []) {
    if (String(p.category || '').toLowerCase() !== 'staff') continue;
    const code = normalizeCode(p.productCode);
    if (!code) continue;
    if (!candidateCodes.has(code)) {
      candidateCodes.set(code, {
        codigo: p.productCode || code,
        descricao: p.description || '',
      });
    } else if (!candidateCodes.get(code)!.descricao && p.description) {
      candidateCodes.get(code)!.descricao = p.description;
    }
  }
  for (const rawCode of CODIGOS_BONIFICACAO_PRE_CADASTRO) {
    const code = normalizeCode(rawCode);
    if (!candidateCodes.has(code)) {
      const found = (produtos || []).find(
        (p) => normalizeCode(p.productCode) === code && p.description
      );
      candidateCodes.set(code, {
        codigo: found?.productCode || rawCode,
        descricao: found?.description || '',
      });
    }
  }

  for (const [code, info] of candidateCodes.entries()) {
    const existing = byCode.get(code);
    if (existing) {
      if (!existing.descricao && info.descricao) existing.descricao = info.descricao;
      continue;
    }
    // Nunca copia o valor do consultor: inicia sempre em branco (null).
    byCode.set(code, {
      codigo: info.codigo,
      descricao: info.descricao,
      valor: null,
    });
  }

  return [...byCode.values()];
};

export interface RankingExtra {
  consultor: string;
  valor: number;
  apto: boolean;
  vencedor: boolean;
}

export const rankingExtra = (
  vendas: { consultor: string; valor: number }[],
  extra: ExtraCategoria
) => {
  const meta = extra.meta;
  const sorted = [...vendas].sort((a, b) => b.valor - a.valor);
  const aptos = meta == null ? [] : sorted.filter((v) => v.valor >= meta);
  const empate = aptos.length > 1 && aptos[0].valor === aptos[1].valor;
  const vencedor = aptos.length && !empate ? aptos[0].consultor : null;
  const ranking: RankingExtra[] = sorted.map((v) => ({
    consultor: v.consultor,
    valor: v.valor,
    apto: meta != null && v.valor >= meta,
    vencedor: vencedor === v.consultor,
  }));
  return { ranking, aptos, vencedor, empate };
};

export interface LinhaComissaoInput {
  consultor: string;
  pecas: number;
  maoObra: number;
  bonificacaoProdutos: number;
  bonificacaoExtra: number;
}

const calcularLinhaComEscopo = (
  input: LinhaComissaoInput,
  metas: MetaConsultor,
  percentuaisPecas: PercentuaisFaixa,
  percentuaisMaoObra: PercentuaisFaixa,
  salarioPadrao: number | null,
  dsrPercentual: number | null
) => {
  const metaTotal = metaTotalConsultor(metas);
  const pecas = comissaoDaFaixa(input.pecas, metas.metaPecas, percentuaisPecas);
  const maoObra = comissaoDaFaixa(input.maoObra, metas.metaMaoObra, percentuaisMaoObra);
  const comissoes = (pecas.valorComissao ?? 0) + (maoObra.valorComissao ?? 0);
  const bonificacoes = input.bonificacaoProdutos + input.bonificacaoExtra;
  // DSR = (comissão peças + comissão mão de obra) * DSR% (padrão 16%); bonificações ficam fora do DSR.
  const dsr = dsrPercentual == null ? null : comissoes * (dsrPercentual / 100);
  // Salário individual integrado no card; em branco usa o salário padrão (1621).
  const salario = metas.salario ?? salarioPadrao;
  const semMetaPecas = metas.metaPecas == null || metas.metaPecas <= 0;
  const semMetaMaoObra = metas.metaMaoObra == null || metas.metaMaoObra <= 0;
  const semMeta = semMetaPecas || semMetaMaoObra;
  const semPercentualPecas = !semMetaPecas && pecas.percentual == null;
  const semPercentualMaoObra = !semMetaMaoObra && maoObra.percentual == null;
  const semPercentual = semPercentualPecas || semPercentualMaoObra;
  const incompleto =
    salario == null ||
    semMeta ||
    semPercentual ||
    pecas.valorComissao == null ||
    maoObra.valorComissao == null ||
    dsr == null;
  // Total = salário + comissões + bonificações + DSR
  const total = (salario ?? 0) + comissoes + bonificacoes + (dsr ?? 0);
  return {
    ...input,
    metaPecas: metas.metaPecas,
    metaMaoObra: metas.metaMaoObra,
    metaTotal,
    salarioIndividual: metas.salario ?? null,
    semMetaPecas,
    semMetaMaoObra,
    semMeta,
    semPercentualPecas,
    semPercentualMaoObra,
    semPercentual,
    pecasCalc: pecas,
    maoObraCalc: maoObra,
    comissoes,
    bonificacoes,
    dsr,
    salario,
    total,
    incompleto,
  };
};

export const calcularLinha = (
  input: LinhaComissaoInput,
  cfg: ComissoesConfig,
  aliasCandidates: string[] = []
) => {
  const metas = getMetasDoConsultor(cfg, input.consultor, aliasCandidates);
  return calcularLinhaComEscopo(
    input,
    metas,
    cfg.percentuaisPecas,
    cfg.percentuaisMaoObra,
    cfg.salarioAtual,
    cfg.dsrPercentual
  );
};

export const calcularLinhaTecnico = (
  input: LinhaComissaoInput,
  cfg: ComissoesConfig,
  aliasCandidates: string[] = []
) => {
  const metas = getMetasDoTecnico(cfg, input.consultor, aliasCandidates);
  return calcularLinhaComEscopo(
    input,
    metas,
    cfg.percentuaisPecasTecnico,
    cfg.percentuaisMaoObraTecnico,
    cfg.salarioAtual,
    cfg.dsrPercentual
  );
};
