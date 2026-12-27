export type PercentuaisFaixa = { semBater: number | null; batendo: number | null; acima10: number | null };
export type BonificacaoProduto = { codigo: string; descricao: string; valor: number | null };
export type ExtraCategoria = { meta: number | null; premio: number | null };
export type MetaConsultor = { metaPecas: number | null; metaMaoObra: number | null };

export interface ComissoesConfig {
  salarioAtual: number | null;
  metasPorConsultor: Record<string, MetaConsultor>;
  percentuaisPecas: PercentuaisFaixa;
  percentuaisMaoObra: PercentuaisFaixa;
  dsrPercentual: number | null;
  bonificacoesProdutos: BonificacaoProduto[];
  extraPneus: ExtraCategoria;
  extraAcessorios: ExtraCategoria;
}

export interface StaffAliasSource {
  uid?: string;
  name?: string;
  role?: string;
  active?: boolean;
  microworkAliases?: string[];
}

export interface CanonicalConsultant {
  key: string;
  label: string;
  aliases: string[];
  rawNames: string[];
}

export const CODIGOS_BONIFICACAO_PRE_CADASTRO = ['06155LUB015', '31500KRMB26'];
export const COMISSOES_CONFIG_DOC_ID = 'comissoes_bonificacoes';
export const SALARIO_PADRAO_DEFAULT = 1621;

export const defaultComissoesConfig = (): ComissoesConfig => ({
  salarioAtual: SALARIO_PADRAO_DEFAULT,
  metasPorConsultor: {},
  percentuaisPecas: { semBater: null, batendo: null, acima10: null },
  percentuaisMaoObra: { semBater: null, batendo: null, acima10: null },
  dsrPercentual: 16,
  bonificacoesProdutos: [],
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
    const metaPecas = toNullableNonNegNumber(obj.metaPecas);
    const metaMaoObra = toNullableNonNegNumber(obj.metaMaoObra);
    const prev = result[key];
    result[key] = {
      metaPecas: metaPecas ?? prev?.metaPecas ?? null,
      metaMaoObra: metaMaoObra ?? prev?.metaMaoObra ?? null,
    };
  }
  return result;
};

/** Mescla o documento salvo ignorando campos removidos (salários individuais, metas globais, extras Staff/Pro Honda). */
export const mergeComissoesConfig = (raw: unknown): ComissoesConfig => {
  const d = defaultComissoesConfig();
  if (!raw || typeof raw !== 'object') return d;
  const obj = raw as Record<string, unknown>;
  const bonificacoesProdutos = Array.isArray(obj.bonificacoesProdutos)
    ? obj.bonificacoesProdutos
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          codigo: String(item.codigo ?? '').trim(),
          descricao: String(item.descricao ?? '').trim(),
          valor: toNullableNonNegNumber(item.valor),
        }))
    : [];

  return {
    salarioAtual: toNullableNumberWithDefault(obj.salarioAtual, SALARIO_PADRAO_DEFAULT),
    metasPorConsultor: sanitizeMetasPorConsultor(obj.metasPorConsultor),
    percentuaisPecas: sanitizePercentuais(obj.percentuaisPecas, d.percentuaisPecas),
    percentuaisMaoObra: sanitizePercentuais(obj.percentuaisMaoObra, d.percentuaisMaoObra),
    dsrPercentual: toNullableNumberWithDefault(obj.dsrPercentual, 16),
    bonificacoesProdutos,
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

/** Constrói uma lista canônica de consultores unificando apelidos e nomes completos vinculados via perfil ou correspondência única. */
export const buildCanonicalConsultants = (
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

  // 1) Perfis ativos de consultor/gestor definem vínculos explícitos entre nome completo e apelidos.
  for (const p of staffProfiles || []) {
    if (p.active === false) continue;
    if (p.role && p.role !== 'consultant' && p.role !== 'gestor') continue;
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
    };
    if (!existing) groups.push(group);

    for (const alias of rawList) {
      registerAlias(group, alias);
    }
  }

  // 2) Nomes vindos de relatórios/metas salvos/adição manual: tenta vínculo exato, depois correspondência única.
  const cleaned = Array.from(
    new Set(
      (rawNames || [])
        .map((n) => String(n || '').trim())
        .filter((n) => normalizeKey(n).length > 0)
    )
  );
  // Processa nomes completos (mais palavras) antes de apelidos curtos para evitar duplicação.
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

/** Busca somente a meta individual do consultor (sem fallback para meta global). */
export const getMetasDoConsultor = (
  cfg: Pick<ComissoesConfig, 'metasPorConsultor'>,
  consultor: string,
  aliasCandidates: string[] = []
): MetaConsultor => {
  const map = cfg.metasPorConsultor || {};
  const candidates = [consultor, ...aliasCandidates]
    .map((n) => normalizeKey(n))
    .filter(Boolean);

  for (const key of candidates) {
    const entry = map[key];
    if (entry && (entry.metaPecas != null || entry.metaMaoObra != null)) {
      return {
        metaPecas: toNullableNonNegNumber(entry.metaPecas),
        metaMaoObra: toNullableNonNegNumber(entry.metaMaoObra),
      };
    }
  }

  const keys = Object.keys(map);
  for (const candidate of candidates) {
    const matchedKey = keys.find((k) => sameConsultorName(k, candidate));
    if (matchedKey) {
      const entry = map[matchedKey];
      if (entry && (entry.metaPecas != null || entry.metaMaoObra != null)) {
        return {
          metaPecas: toNullableNonNegNumber(entry.metaPecas),
          metaMaoObra: toNullableNonNegNumber(entry.metaMaoObra),
        };
      }
    }
  }

  return { metaPecas: null, metaMaoObra: null };
};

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

export const calcularLinha = (
  input: LinhaComissaoInput,
  cfg: ComissoesConfig,
  aliasCandidates: string[] = []
) => {
  const metas = getMetasDoConsultor(cfg, input.consultor, aliasCandidates);
  const metaTotal = metaTotalConsultor(metas);
  const pecas = comissaoDaFaixa(input.pecas, metas.metaPecas, cfg.percentuaisPecas);
  const maoObra = comissaoDaFaixa(input.maoObra, metas.metaMaoObra, cfg.percentuaisMaoObra);
  const comissoes = (pecas.valorComissao ?? 0) + (maoObra.valorComissao ?? 0);
  const bonificacoes = input.bonificacaoProdutos + input.bonificacaoExtra;
  // DSR = (comissão peças + comissão mão de obra) * DSR% (padrão 16%); bonificações ficam fora do DSR.
  const dsr = cfg.dsrPercentual == null ? null : comissoes * (cfg.dsrPercentual / 100);
  // Salário é exclusivamente o padrão configurado.
  const salario = cfg.salarioAtual;
  const semMetaPecas = metas.metaPecas == null || metas.metaPecas <= 0;
  const semMetaMaoObra = metas.metaMaoObra == null || metas.metaMaoObra <= 0;
  const semMeta = semMetaPecas || semMetaMaoObra;
  const incompleto =
    salario == null ||
    semMeta ||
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
    semMetaPecas,
    semMetaMaoObra,
    semMeta,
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
