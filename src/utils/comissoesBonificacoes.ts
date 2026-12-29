export type PercentuaisFaixa = { semBater: number | null; batendo: number | null; acima10: number | null };
export type BonificacaoProduto = { codigo: string; descricao: string; valor: number | null };
export type ExtraCategoria = { meta: number | null; premio: number | null };
export type MetaConsultor = {
  salario?: number | null;
  metaPecas: number | null;
  metaMaoObra: number | null;
};

export type MetasDoMes = { metasPorConsultor: Record<string, MetaConsultor>; metasPorTecnico: Record<string, MetaConsultor>; extraPneus?: ExtraCategoria; extraAcessorios?: ExtraCategoria };

export interface ComissoesConfig {
  salarioAtual: number | null;
  metasPorConsultor: Record<string, MetaConsultor>;
  metasPorTecnico: Record<string, MetaConsultor>;
  metasPorMes?: Record<string, MetasDoMes>;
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

export const BATERIA_HONDA_CODIGOS = [
  '31500KRMB26',
  'R315AKRMM10',
  '31500GFP906',
] as const;

export const CODIGOS_BONIFICACAO_PRE_CADASTRO = [
  '06155LUB015',
  ...BATERIA_HONDA_CODIGOS,
];

export const BONIFICACOES_PADRAO_CONSULTOR: ReadonlyArray<BonificacaoProduto> = [
  { codigo: '1000040100', descricao: 'Redutor Atrito Moto 10ML', valor: 4 },
  { codigo: '1000034100', descricao: 'Limpa Bico Moto 100ML', valor: 4 },
  { codigo: '1000019824', descricao: 'Kit Revisao N824', valor: 3.5 },
  { codigo: '1000019131', descricao: 'Kit Cristalizador Viseira', valor: 5 },
  { codigo: '1000029101', descricao: 'Neutralizador Odores 100ML', valor: 5 },
  { codigo: '1000107110', descricao: 'Repara Pneu Moto 110ML', valor: 3 },
  { codigo: '06155LUB015', descricao: 'Kit Limpeza e Lubrificação', valor: 3 },   { codigo: '31500KRMB26', descricao: 'BATERIA CHUMBO 5AH D', valor: 5 },   { codigo: 'R315AKRMM10', descricao: 'BATERIA RECOMENDADA', valor: 5 },   { codigo: '31500GFP906', descricao: 'BATERIA CHUMBO 4AH D', valor: 5 },
  { codigo: '', descricao: 'Limpeza Capacete', valor: 2 },
];

export const BONIFICACOES_PADRAO_TECNICO: ReadonlyArray<BonificacaoProduto> = [
  { codigo: '1000040100', descricao: 'Redutor Atrito Moto 10ML', valor: 2 },
  { codigo: '1000034100', descricao: 'Limpa Bico Moto 100ML', valor: 2 },
  { codigo: '1000019824', descricao: 'Kit Revisao N824', valor: 1.5 },
];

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

const BATERIA_HONDA_CODIGOS_SET = new Set(BATERIA_HONDA_CODIGOS.map((c) => normalizeCode(c)));

export const isBateriaHondaCode = (codigo: unknown): boolean => {
  const norm = normalizeCode(codigo);
  return norm.length > 0 && BATERIA_HONDA_CODIGOS_SET.has(norm);
};

export const calcularTaxaBateriaHonda = (qtd: number): number => {
  if (!Number.isFinite(qtd) || qtd <= 0) return 0;
  // Valor fixo de R$ 5,00 por bateria (sem faixa mensal).
  return 5;
};

export const calcularBonificacaoBateriaHonda = (qtd: number) => {
  const safeQtd = Number.isFinite(qtd) && qtd > 0 ? qtd : 0;
  const taxa = calcularTaxaBateriaHonda(safeQtd);
  return { qtd: safeQtd, taxa, total: safeQtd * taxa };
};

export const isLimpezaCapaceteText = (texto: unknown): boolean => {
  const norm = normalizeKey(texto);
  return norm.includes('LIMPEZA') && norm.includes('CAPACETE');
};

export const getBonificacaoRowKey = (
  b: Pick<BonificacaoProduto, 'codigo' | 'descricao'>
): string => {
  const code = normalizeCode(b.codigo);
  if (code) return `code:${code}`;
  const desc = normalizeKey(b.descricao);
  if (desc) return `desc:${desc}`;
  return '';
};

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
    metasPorMes: sanitizeMetasPorMes(obj.metasPorMes),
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
export const mesAtualKey = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
export const resolverMetasDoMes = (cfg: Pick<ComissoesConfig, 'metasPorConsultor' | 'metasPorTecnico' | 'metasPorMes' | 'extraPneus' | 'extraAcessorios'>, mes?: string) => { const alvo = mes && /^[0-9]{4}-[0-9]{2}$/.test(mes) ? mes : mesAtualKey(); const meses = Object.keys(cfg.metasPorMes ?? {}).filter((m) => /^[0-9]{4}-[0-9]{2}$/.test(m) && m <= alvo).sort(); const origem = meses.length ? meses[meses.length - 1] : null; const entrada = origem ? cfg.metasPorMes?.[origem] : undefined; return { mes: alvo, mesOrigem: origem, propria: origem === alvo, metasPorConsultor: entrada?.metasPorConsultor ?? cfg.metasPorConsultor ?? {}, metasPorTecnico: entrada?.metasPorTecnico ?? cfg.metasPorTecnico ?? {}, extraPneus: entrada?.extraPneus ?? cfg.extraPneus, extraAcessorios: entrada?.extraAcessorios ?? cfg.extraAcessorios }; };
export const sanitizeMetasPorMes = (raw: unknown): Record<string, MetasDoMes> => { if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}; const out: Record<string, MetasDoMes> = {}; for (const [mes, valor] of Object.entries(raw as Record<string, unknown>)) { if (!/^[0-9]{4}-[0-9]{2}$/.test(mes) || !valor || typeof valor !== 'object') continue; const v = valor as Record<string, unknown>; out[mes] = { metasPorConsultor: sanitizeMetasPorConsultor(v.metasPorConsultor), metasPorTecnico: sanitizeMetasPorConsultor(v.metasPorTecnico), ...(v.extraPneus ? { extraPneus: sanitizeExtra(v.extraPneus, defaultComissoesConfig().extraPneus) } : {}), ...(v.extraAcessorios ? { extraAcessorios: sanitizeExtra(v.extraAcessorios, defaultComissoesConfig().extraAcessorios) } : {}) }; } return out; };

export const getMetasDoConsultor = (
  cfg: Pick<ComissoesConfig, 'metasPorConsultor' | 'metasPorTecnico' | 'metasPorMes' | 'extraPneus' | 'extraAcessorios'>,
  consultor: string,
  aliasCandidates: string[] = [], mes?: string
): MetaConsultor => getMetaFromMap(resolverMetasDoMes(cfg, mes).metasPorConsultor, consultor, aliasCandidates, true);

/** Busca somente a meta/salário individual do técnico (sem fallback para consultor ou meta global). */
export const getMetasDoTecnico = (
  cfg: Pick<ComissoesConfig, 'metasPorConsultor' | 'metasPorTecnico' | 'metasPorMes' | 'extraPneus' | 'extraAcessorios'>,
  tecnico: string,
  aliasCandidates: string[] = [], mes?: string
): MetaConsultor => getMetaFromMap(resolverMetasDoMes(cfg, mes).metasPorTecnico, tecnico, aliasCandidates, false);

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

/** Pré-cadastra as linhas Staff existentes nos relatórios + padrões da reunião (consultor)
 * + códigos de Bateria Honda + Limpeza Capacete (sem código).
 * Nunca sobrescreve valores já salvos na nuvem e preserva linhas sem código que tenham descrição. */
export const seedBonificacoes = (
  saved: BonificacaoProduto[],
  produtos: ProdutoMinimo[]
): BonificacaoProduto[] => {
  const byKey = new Map<string, BonificacaoProduto>();

  const putSaved = (item: BonificacaoProduto) => {
    const key = getBonificacaoRowKey(item);
    if (!key) return;
    byKey.set(key, {
      codigo: String(item.codigo ?? '').trim(),
      descricao: String(item.descricao ?? '').trim(),
      valor: toNullableNonNegNumber(item.valor),
    });
  };

  for (const b of saved || []) {
    putSaved(b);
  }

  const hasEquivalentRow = (def: BonificacaoProduto): boolean => {
    const key = getBonificacaoRowKey(def);
    if (key && byKey.has(key)) return true;
    if (!normalizeCode(def.codigo) && isLimpezaCapaceteText(def.descricao)) {
      for (const existing of byKey.values()) {
        if (!normalizeCode(existing.codigo) && isLimpezaCapaceteText(existing.descricao)) {
          return true;
        }
      }
    }
    return false;
  };

  // Mescla padrões da reunião somente quando a linha ainda NÃO existe em saved.
  for (const def of BONIFICACOES_PADRAO_CONSULTOR) {
    const key = getBonificacaoRowKey(def);
    if (!key) continue;
    if (hasEquivalentRow(def)) {
      const existing = byKey.get(key);
      if (existing && !existing.descricao) {
        const found = (produtos || []).find(
          (p) => normalizeCode(p.productCode) === normalizeCode(def.codigo) && p.description
        );
        existing.descricao = found?.description || def.descricao;
      }
      continue;
    }
    const defCode = normalizeCode(def.codigo);
    const found = defCode
      ? (produtos || []).find((p) => normalizeCode(p.productCode) === defCode && p.description)
      : undefined;
    byKey.set(key, {
      codigo: found?.productCode || def.codigo,
      descricao: found?.description || def.descricao,
      valor: def.valor,
    });
  }

  const staffCodes = new Set<string>();
  for (const p of produtos || []) {
    if (String(p.category || '').toLowerCase() === 'staff' && normalizeCode(p.productCode)) {
      staffCodes.add(normalizeCode(p.productCode));
    }
  }
  for (const rawCode of [...staffCodes, ...CODIGOS_BONIFICACAO_PRE_CADASTRO]) {
    const code = normalizeCode(rawCode);
    if (!code) continue;
    const key = `code:${code}`;
    if (byKey.has(key)) {
      if (!byKey.get(key)!.descricao) {
        const found = (produtos || []).find(
          (p) => normalizeCode(p.productCode) === code && p.description
        );
        if (found) byKey.get(key)!.descricao = found.description || '';
      }
      continue;
    }
    const found = (produtos || []).find(
      (p) => normalizeCode(p.productCode) === code && p.description
    );
    const original =
      (produtos || []).find((p) => normalizeCode(p.productCode) === code)?.productCode || rawCode;
    byKey.set(key, { codigo: original, descricao: found?.description || '', valor: null });
  }
  return [...byKey.values()];
};

/** Espelha os produtos Staff da tabela do consultor (e relatórios) na tabela do técnico,
 * aplicando apenas os padrões de técnico quando ausentes e preservando linhas sem código com descrição.
 * Nunca copia valores do consultor e exclui Bateria Honda e Limpeza Capacete (somente consultor). */
export const seedBonificacoesTecnico = (
  savedTecnico: BonificacaoProduto[],
  produtos: ProdutoMinimo[],
  consultorBonificacoes: BonificacaoProduto[] = []
): BonificacaoProduto[] => {
  const byKey = new Map<string, BonificacaoProduto>();

  for (const b of savedTecnico || []) {
    const key = getBonificacaoRowKey(b);
    if (!key) continue;
    byKey.set(key, {
      codigo: String(b.codigo ?? '').trim(),
      descricao: String(b.descricao ?? '').trim(),
      valor: toNullableNonNegNumber(b.valor),
    });
  }

  // Mescla padrões próprios do técnico somente quando a linha ainda NÃO existe em savedTecnico.
  for (const def of BONIFICACOES_PADRAO_TECNICO) {
    const key = getBonificacaoRowKey(def);
    if (!key) continue;
    if (byKey.has(key)) {
      const existing = byKey.get(key)!;
      if (!existing.descricao) {
        const found = (produtos || []).find(
          (p) => normalizeCode(p.productCode) === normalizeCode(def.codigo) && p.description
        );
        existing.descricao = found?.description || def.descricao;
      }
      continue;
    }
    const defCode = normalizeCode(def.codigo);
    const found = defCode
      ? (produtos || []).find((p) => normalizeCode(p.productCode) === defCode && p.description)
      : undefined;
    byKey.set(key, {
      codigo: found?.productCode || def.codigo,
      descricao: found?.description || def.descricao,
      valor: def.valor,
    });
  }

  const candidateByKey = new Map<string, { codigo: string; descricao: string }>();
  for (const b of consultorBonificacoes || []) {
    const key = getBonificacaoRowKey(b);
    if (!key) continue;
    // Técnico não recebe Bateria Honda nem Limpeza Capacete (exclusivos do consultor).
    if (isBateriaHondaCode(b.codigo)) continue;
    if (!normalizeCode(b.codigo) && isLimpezaCapaceteText(b.descricao)) continue;
    candidateByKey.set(key, {
      codigo: String(b.codigo ?? '').trim(),
      descricao: String(b.descricao ?? '').trim(),
    });
  }
  for (const p of produtos || []) {
    if (String(p.category || '').toLowerCase() !== 'staff') continue;
    const code = normalizeCode(p.productCode);
    if (!code || isBateriaHondaCode(code)) continue;
    const key = `code:${code}`;
    if (!candidateByKey.has(key)) {
      candidateByKey.set(key, {
        codigo: p.productCode || code,
        descricao: p.description || '',
      });
    } else if (!candidateByKey.get(key)!.descricao && p.description) {
      candidateByKey.get(key)!.descricao = p.description;
    }
  }
  for (const rawCode of CODIGOS_BONIFICACAO_PRE_CADASTRO) {
    const code = normalizeCode(rawCode);
    if (!code || isBateriaHondaCode(code)) continue;
    const key = `code:${code}`;
    if (!candidateByKey.has(key)) {
      const found = (produtos || []).find(
        (p) => normalizeCode(p.productCode) === code && p.description
      );
      candidateByKey.set(key, {
        codigo: found?.productCode || rawCode,
        descricao: found?.description || '',
      });
    }
  }

  for (const [key, info] of candidateByKey.entries()) {
    const existing = byKey.get(key);
    if (existing) {
      if (!existing.descricao && info.descricao) existing.descricao = info.descricao;
      continue;
    }
    // Nunca copia o valor do consultor: inicia sempre em branco (null).
    byKey.set(key, {
      codigo: info.codigo,
      descricao: info.descricao,
      valor: null,
    });
  }

  return [...byKey.values()];
};

export interface BonificacaoProdutoResultado extends BonificacaoProduto {
  qtd: number;
  total: number;
  isFaixaBateria?: boolean;
}

const matchesBonificacaoProduto = (b: BonificacaoProduto, p: ProdutoMinimo): boolean => {
  const bCode = normalizeCode(b.codigo);
  if (bCode) {
    return normalizeCode(p.productCode) === bCode;
  }
  const bDesc = normalizeKey(b.descricao);
  if (!bDesc) return false;
  if (isLimpezaCapaceteText(b.descricao)) {
    return isLimpezaCapaceteText(p.description);
  }
  return normalizeKey(p.description) === bDesc;
};

/** Calcula bonificações por produto para um consultor, aplicando:
 * - Bateria Honda (31500KRMB26, R315AKRMM10, 31500GFP906) somadas em faixa mensal única (sem dupla contagem).
 * - Limpeza Capacete (sem código) por descrição normalizada contendo LIMPEZA e CAPACETE. */
export const calcularBonificacoesProdutosConsultor = <T extends ProdutoMinimo>(
  bonificacoes: BonificacaoProduto[],
  produtosPeriodo: T[],
  matchesConsultor: (p: T) => boolean
): BonificacaoProdutoResultado[] => {
  const produtosDoConsultor = (produtosPeriodo || []).filter(matchesConsultor);
  const resultados: BonificacaoProdutoResultado[] = [];

  // 1) Linhas fixas (excluindo os 3 códigos de Bateria Honda para evitar dupla contagem).
  const matchedLimpezaCapaceteIndices = new Set<number>();
  for (const b of bonificacoes || []) {
    if (isBateriaHondaCode(b.codigo)) continue;
    const isCodeLessLimpeza = !normalizeCode(b.codigo) && isLimpezaCapaceteText(b.descricao);
    let qtd = 0;
    produtosDoConsultor.forEach((p, idx) => {
      if (isBateriaHondaCode(p.productCode)) return;
      if (!matchesBonificacaoProduto(b, p)) return;
      if (isCodeLessLimpeza) {
        if (matchedLimpezaCapaceteIndices.has(idx)) return;
        matchedLimpezaCapaceteIndices.add(idx);
      }
      qtd += Number(p.quantity || 0);
    });
    resultados.push({
      ...b,
      qtd,
      total: b.valor == null ? 0 : qtd * b.valor,
    });
  }

  // 2) Bateria Honda — faixa mensal única somando os 3 códigos juntos.
  const qtdBateria = produtosDoConsultor
    .filter((p) => isBateriaHondaCode(p.productCode))
    .reduce((sum, p) => sum + Number(p.quantity || 0), 0);
  const batCalc = calcularBonificacaoBateriaHonda(qtdBateria);
  resultados.push({
    codigo: BATERIA_HONDA_CODIGOS.join(' / '),
    descricao: 'Bateria Honda (R$ 5,00 fixo)',
    valor: batCalc.taxa,
    qtd: batCalc.qtd,
    total: batCalc.total,
    isFaixaBateria: true,
  });

  return resultados;
};

/** Calcula bonificações por produto para um técnico.
 * Nunca atribui Bateria Honda nem Limpeza Capacete ao técnico. */
export const calcularBonificacoesProdutosTecnico = <T extends ProdutoMinimo>(
  bonificacoesTecnico: BonificacaoProduto[],
  produtosPeriodo: T[],
  getShareForProduct: (p: T) => number
): BonificacaoProdutoResultado[] => {
  const resultados: BonificacaoProdutoResultado[] = [];
  for (const b of bonificacoesTecnico || []) {
    if (isBateriaHondaCode(b.codigo)) continue;
    if (!normalizeCode(b.codigo) && isLimpezaCapaceteText(b.descricao)) continue;
    let qtd = 0;
    for (const p of produtosPeriodo || []) {
      if (isBateriaHondaCode(p.productCode)) continue;
      if (!matchesBonificacaoProduto(b, p)) continue;
      const pQtd = Number(p.quantity || 0);
      if (!Number.isFinite(pQtd) || pQtd <= 0) continue;
      const share = getShareForProduct(p);
      if (share > 0) qtd += pQtd * share;
    }
    const roundedQtd = Math.round(qtd * 100) / 100;
    resultados.push({
      ...b,
      qtd: roundedQtd,
      total: b.valor == null ? 0 : roundedQtd * b.valor,
    });
  }
  return resultados;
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
  aliasCandidates: string[] = [], mes?: string
) => {
  const metas = getMetasDoConsultor(cfg, input.consultor, aliasCandidates, mes);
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
  aliasCandidates: string[] = [], mes?: string
) => {
  const metas = getMetasDoTecnico(cfg, input.consultor, aliasCandidates, mes);
  return calcularLinhaComEscopo(
    input,
    metas,
    cfg.percentuaisPecasTecnico,
    cfg.percentuaisMaoObraTecnico,
    cfg.salarioAtual,
    cfg.dsrPercentual
  );
};

export const KIT_LIMPEZA_CODIGO = '06155LUB015';

export type PrimaryConsultantDef = (typeof PRIMARY_COMISSOES_CONSULTANTS)[number];

/** Resolve um nome de consultor estritamente para um dos 4 consultores padrão da Reunião.
 * Retorna null para quaisquer outros nomes (Clara, Jenes, Luan, Tainá, Willians, Sem consultor, etc.). */
export const resolvePrimaryConsultant = (rawName: unknown): PrimaryConsultantDef | null => {
  const norm = normalizeKey(rawName);
  if (!norm || norm === 'SEM CONSULTOR') return null;

  for (const def of PRIMARY_COMISSOES_CONSULTANTS) {
    const defNorms = [def.key, ...def.knownAliases.map((a) => normalizeKey(a))];
    if (defNorms.includes(norm)) return def;
  }

  const matches = PRIMARY_COMISSOES_CONSULTANTS.filter((def) => {
    const defNorms = [def.key, ...def.knownAliases.map((a) => normalizeKey(a))];
    return defNorms.some((alias) => sameConsultorName(norm, alias));
  });

  return matches.length === 1 ? matches[0] : null;
};

export interface ReuniaoOsInput {
  consultor?: string;
  numeroOs?: string;
  pecas: number;
  mo: number;
}

const roundMoney2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/** Soma Peças, M.O. e Total (exatamente Peças + M.O.) apenas das O.S. dos 4 consultores padrão. */
export const somarOsQuatroConsultores = (osList: ReuniaoOsInput[]) => {
  let pecas = 0;
  let mo = 0;
  const distinctOs = new Set<string>();
  let fallbackRows = 0;

  for (let i = 0; i < (osList || []).length; i += 1) {
    const row = osList[i];
    if (!resolvePrimaryConsultant(row.consultor)) continue;
    pecas += Number.isFinite(row.pecas) ? row.pecas : 0;
    mo += Number.isFinite(row.mo) ? row.mo : 0;
    const osKey = String(row.numeroOs ?? '').trim().toUpperCase();
    if (osKey) {
      distinctOs.add(osKey);
    } else {
      fallbackRows += 1;
    }
  }

  const pecasR = roundMoney2(pecas);
  const moR = roundMoney2(mo);
  return {
    pecas: pecasR,
    mo: moR,
    total: roundMoney2(pecasR + moR),
    os: distinctOs.size + fallbackRows,
  };
};

export interface ReuniaoKitRankItem {
  key: string;
  nome: string;
  qtd: number;
  valor: number;
  bonus: number;
  qtdKit: number;
  qtdRepara: number;
  detalhe: string;
}

export interface ReuniaoStaffRankItem {
  key: string;
  nome: string;
  qtd: number;
  valor: number;
  bonus: number;
  qtdRedutor: number;
  qtdLimpaBico: number;
  qtdKitRevisao: number;
  qtdLimpezaCapacete: number;
  bonusLimpezaCapacete: number;
  detalhe: string;
}

const fmtQtdReuniao = (q: number): string =>
  Number.isInteger(q) ? String(q) : q.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** Calcula os rankings separados de Kit Limpeza + Repara Pneu e Staff (+ Limpeza Capacete na bonificação)
 * exclusivamente para os 4 consultores padrão, lendo valores unitários da configuração salva no Gestor. */
export const calcularReuniaoBonificacoes = (
  produtosMes: ProdutoMinimo[],
  config: Pick<ComissoesConfig, 'bonificacoesProdutos'> | null | undefined
) => {
  const effective = seedBonificacoes(config?.bonificacoesProdutos || [], produtosMes || []);

  const findRows = (pred: (b: BonificacaoProduto) => boolean) => effective.filter(pred);
  const isRedutorRow = (b: BonificacaoProduto) => {
    const code = normalizeCode(b.codigo);
    const desc = normalizeKey(b.descricao);
    return code === '1000040100' || (desc.includes('REDUTOR') && desc.includes('ATRITO'));
  };
  const isLimpaBicoRow = (b: BonificacaoProduto) => {
    const code = normalizeCode(b.codigo);
    const desc = normalizeKey(b.descricao);
    return code === '1000034100' || (desc.includes('LIMPA') && desc.includes('BICO'));
  };
  const isKitRevisaoRow = (b: BonificacaoProduto) => {
    const code = normalizeCode(b.codigo);
    const desc = normalizeKey(b.descricao);
    return code === '1000019824' || (desc.includes('KIT') && desc.includes('REVIS'));
  };
  const isReparaRow = (b: BonificacaoProduto) => {
    const code = normalizeCode(b.codigo);
    const desc = normalizeKey(b.descricao);
    return code === '1000107110' || (desc.includes('REPARA') && desc.includes('PNEU'));
  };
  const isKitLimpezaRow = (b: BonificacaoProduto) =>
    normalizeCode(b.codigo) === KIT_LIMPEZA_CODIGO;
  const isLimpezaCapaceteRow = (b: BonificacaoProduto) =>
    !normalizeCode(b.codigo) && isLimpezaCapaceteText(b.descricao);

  const unitBonusFromRows = (rows: BonificacaoProduto[]): number => {
    const withValue = rows.find((r) => r.valor != null && Number.isFinite(r.valor));
    return withValue ? Number(withValue.valor) : 0;
  };

  const kitLimpezaRows = findRows(isKitLimpezaRow);
  const reparaRows = findRows(isReparaRow);
  const redutorRows = findRows(isRedutorRow);
  const limpaBicoRows = findRows(isLimpaBicoRow);
  const kitRevisaoRows = findRows(isKitRevisaoRow);
  const limpezaCapaceteRows = findRows(isLimpezaCapaceteRow);

  const reparaCodes = new Set(reparaRows.map((r) => normalizeCode(r.codigo)).filter(Boolean));
  const redutorCodes = new Set(redutorRows.map((r) => normalizeCode(r.codigo)).filter(Boolean));
  const limpaBicoCodes = new Set(limpaBicoRows.map((r) => normalizeCode(r.codigo)).filter(Boolean));
  const kitRevisaoCodes = new Set(kitRevisaoRows.map((r) => normalizeCode(r.codigo)).filter(Boolean));

  const codeBonusMap = new Map<string, number>();
  for (const r of effective) {
    const code = normalizeCode(r.codigo);
    if (code && r.valor != null && Number.isFinite(r.valor)) {
      codeBonusMap.set(code, Number(r.valor));
    }
  }

  const unitValues = {
    kitLimpeza: unitBonusFromRows(kitLimpezaRows),
    reparaPneu: unitBonusFromRows(reparaRows),
    redutor: unitBonusFromRows(redutorRows),
    limpaBico: unitBonusFromRows(limpaBicoRows),
    kitRevisao: unitBonusFromRows(kitRevisaoRows),
    limpezaCapacete: unitBonusFromRows(limpezaCapaceteRows),
  };

  const kitMap = new Map<string, ReuniaoKitRankItem>();
  const staffMap = new Map<string, ReuniaoStaffRankItem>();

  PRIMARY_COMISSOES_CONSULTANTS.forEach((def) => {
    kitMap.set(def.key, {
      key: def.key,
      nome: def.label,
      qtd: 0,
      valor: 0,
      bonus: 0,
      qtdKit: 0,
      qtdRepara: 0,
      detalhe: '',
    });
    staffMap.set(def.key, {
      key: def.key,
      nome: def.label,
      qtd: 0,
      valor: 0,
      bonus: 0,
      qtdRedutor: 0,
      qtdLimpaBico: 0,
      qtdKitRevisao: 0,
      qtdLimpezaCapacete: 0,
      bonusLimpezaCapacete: 0,
      detalhe: '',
    });
  });

  for (const p of produtosMes || []) {
    const def = resolvePrimaryConsultant(p.consultant);
    if (!def) continue;

    const code = normalizeCode(p.productCode);
    const qty = Number(p.quantity || 0);
    const val = Number(p.totalValue ?? p.grossValue ?? p.netValue ?? 0);
    if (!Number.isFinite(qty) || qty === 0) continue;
    const safeVal = Number.isFinite(val) ? val : 0;

    // 1) Kit Limpeza (SOMENTE 06155LUB015) + Repara Pneu (códigos configurados no Gestor)
    if (code === KIT_LIMPEZA_CODIGO) {
      const kItem = kitMap.get(def.key)!;
      kItem.qtdKit += qty;
      kItem.qtd += qty;
      kItem.valor += safeVal;
      kItem.bonus += qty * (codeBonusMap.get(code) ?? unitValues.kitLimpeza);
      continue; // 06155LUB015 NUNCA entra no Staff!
    }

    if (code && reparaCodes.has(code)) {
      const kItem = kitMap.get(def.key)!;
      kItem.qtdRepara += qty;
      kItem.qtd += qty;
      kItem.valor += safeVal;
      kItem.bonus += qty * (codeBonusMap.get(code) ?? unitValues.reparaPneu);
      continue;
    }

    // 2) Staff — Consultores: SOMENTE Redutor de Atrito, Limpa Bico e Kit Revisão
    if (code && redutorCodes.has(code)) {
      const sItem = staffMap.get(def.key)!;
      sItem.qtdRedutor += qty;
      sItem.qtd += qty;
      sItem.valor += safeVal;
      sItem.bonus += qty * (codeBonusMap.get(code) ?? unitValues.redutor);
      continue;
    }
    if (code && limpaBicoCodes.has(code)) {
      const sItem = staffMap.get(def.key)!;
      sItem.qtdLimpaBico += qty;
      sItem.qtd += qty;
      sItem.valor += safeVal;
      sItem.bonus += qty * (codeBonusMap.get(code) ?? unitValues.limpaBico);
      continue;
    }
    if (code && kitRevisaoCodes.has(code)) {
      const sItem = staffMap.get(def.key)!;
      sItem.qtdKitRevisao += qty;
      sItem.qtd += qty;
      sItem.valor += safeVal;
      sItem.bonus += qty * (codeBonusMap.get(code) ?? unitValues.kitRevisao);
      continue;
    }

    // 3) Limpeza Capacete — soma apenas na bonificação Staff (detalhada à parte, SEM inflar qtd Staff dos 3 produtos)
    if (isLimpezaCapaceteText(p.description)) {
      const sItem = staffMap.get(def.key)!;
      sItem.qtdLimpezaCapacete += qty;
      const bonusCap = qty * unitValues.limpezaCapacete;
      sItem.bonusLimpezaCapacete += bonusCap;
      sItem.bonus += bonusCap;
    }
  }

  const primaryOrder = new Map<string, number>();
  PRIMARY_COMISSOES_CONSULTANTS.forEach((d, idx) => primaryOrder.set(d.key, idx));

  const kitRepara: ReuniaoKitRankItem[] = Array.from(kitMap.values())
    .map((item) => ({
      ...item,
      valor: roundMoney2(item.valor),
      bonus: roundMoney2(item.bonus),
      detalhe: `${fmtQtdReuniao(item.qtdKit)} Kit Limpeza + ${fmtQtdReuniao(item.qtdRepara)} Repara`,
    }))
    .sort(
      (a, b) =>
        b.qtd - a.qtd ||
        b.valor - a.valor ||
        (primaryOrder.get(a.key) ?? 99) - (primaryOrder.get(b.key) ?? 99)
    );

  const staffConsultores: ReuniaoStaffRankItem[] = Array.from(staffMap.values())
    .map((item) => {
      const parts = [
        `${fmtQtdReuniao(item.qtdRedutor)} Redutor`,
        `${fmtQtdReuniao(item.qtdLimpaBico)} Limpa Bico`,
        `${fmtQtdReuniao(item.qtdKitRevisao)} Kit Revisão`,
      ];
      const base = parts.join(' + ');
      const capBonusRounded = roundMoney2(item.bonusLimpezaCapacete);
      const detalhe =
        item.qtdLimpezaCapacete > 0
          ? `${base} · +${fmtQtdReuniao(item.qtdLimpezaCapacete)} Limpeza Capacete (${capBonusRounded.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})`
          : base;
      return {
        ...item,
        valor: roundMoney2(item.valor),
        bonus: roundMoney2(item.bonus),
        bonusLimpezaCapacete: capBonusRounded,
        detalhe,
      };
    })
    .sort(
      (a, b) =>
        b.qtd - a.qtd ||
        b.valor - a.valor ||
        (primaryOrder.get(a.key) ?? 99) - (primaryOrder.get(b.key) ?? 99)
    );

  return {
    kitRepara,
    staffConsultores,
    unitValues,
  };
};
