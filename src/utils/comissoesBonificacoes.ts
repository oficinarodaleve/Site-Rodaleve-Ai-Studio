export type PercentuaisFaixa = { semBater: number | null; batendo: number | null; acima10: number | null };
export type BonificacaoProduto = { codigo: string; descricao: string; valor: number | null };
export type ExtraCategoria = { meta: number | null; premio: number | null };
export interface ComissoesConfig {
  salarioAtual: number | null;
  salariosPorConsultor: Record<string, number | null>;
  metaPecas: number | null;
  metaMaoObra: number | null;
  percentuaisPecas: PercentuaisFaixa;
  percentuaisMaoObra: PercentuaisFaixa;
  dsrPercentual: number | null;
  bonificacoesProdutos: BonificacaoProduto[];
  extraPneus: ExtraCategoria;
  extraAcessorios: ExtraCategoria;
}
export const CODIGOS_BONIFICACAO_PRE_CADASTRO = ['06155LUB015', '31500KRMB26'];
export const defaultComissoesConfig = (): ComissoesConfig => ({
  salarioAtual: null, salariosPorConsultor: {}, metaPecas: null, metaMaoObra: null,
  percentuaisPecas: { semBater: null, batendo: null, acima10: null },
  percentuaisMaoObra: { semBater: null, batendo: null, acima10: null },
  dsrPercentual: 16, bonificacoesProdutos: [],
  extraPneus: { meta: 2500, premio: null }, extraAcessorios: { meta: 2500, premio: null },
});
export const normalizeKey = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
export const normalizeCode = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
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
  return { faixa, percentual, valorComissao: percentual == null ? null : valor * percentual / 100 };
};
export interface ProdutoMinimo { consultant?: string; productCode?: string; description?: string; quantity?: number; grossValue?: number; netValue?: number; category?: string; dateIso?: string }
/** Pré-cadastra a linha Staff já existente nos produtos importados + códigos pedidos.
 * Descrição só vem do relatório (nunca inventada) e valor fica em branco (null). */
export const seedBonificacoes = (saved: BonificacaoProduto[], produtos: ProdutoMinimo[]): BonificacaoProduto[] => {
  const byCode = new Map<string, BonificacaoProduto>();
  for (const b of saved || []) if (normalizeCode(b.codigo)) byCode.set(normalizeCode(b.codigo), { codigo: b.codigo, descricao: b.descricao || '', valor: b.valor ?? null });
  const staffCodes = new Set<string>();
  for (const p of produtos) if (String(p.category || '').toLowerCase() === 'staff' && normalizeCode(p.productCode)) staffCodes.add(normalizeCode(p.productCode));
  for (const code of [...staffCodes, ...CODIGOS_BONIFICACAO_PRE_CADASTRO]) {
    if (byCode.has(code)) { if (!byCode.get(code)!.descricao) { const found = produtos.find(p => normalizeCode(p.productCode) === code && p.description); if (found) byCode.get(code)!.descricao = found.description || ''; } continue; }
    const found = produtos.find(p => normalizeCode(p.productCode) === code && p.description);
    const original = produtos.find(p => normalizeCode(p.productCode) === code)?.productCode || code;
    byCode.set(code, { codigo: original, descricao: found?.description || '', valor: null });
  }
  return [...byCode.values()];
};
export interface RankingExtra { consultor: string; valor: number; apto: boolean; vencedor: boolean }
export const rankingExtra = (vendas: { consultor: string; valor: number }[], extra: ExtraCategoria) => {
  const meta = extra.meta;
  const sorted = [...vendas].sort((a, b) => b.valor - a.valor);
  const aptos = meta == null ? [] : sorted.filter(v => v.valor >= meta);
  const empate = aptos.length > 1 && aptos[0].valor === aptos[1].valor;
  const vencedor = aptos.length && !empate ? aptos[0].consultor : null;
  const ranking: RankingExtra[] = sorted.map(v => ({ consultor: v.consultor, valor: v.valor, apto: meta != null && v.valor >= meta, vencedor: vencedor === v.consultor }));
  return { ranking, aptos, vencedor, empate };
};
export interface LinhaComissaoInput { consultor: string; pecas: number; maoObra: number; bonificacaoProdutos: number; bonificacaoExtra: number }
export const calcularLinha = (input: LinhaComissaoInput, cfg: ComissoesConfig) => {
  const pecas = comissaoDaFaixa(input.pecas, cfg.metaPecas, cfg.percentuaisPecas);
  const maoObra = comissaoDaFaixa(input.maoObra, cfg.metaMaoObra, cfg.percentuaisMaoObra);
  const comissoes = (pecas.valorComissao ?? 0) + (maoObra.valorComissao ?? 0);
  const bonificacoes = input.bonificacaoProdutos + input.bonificacaoExtra;
  // DSR sobre (comissões + bonificações), percentual editável (padrão 16%).
  const dsr = cfg.dsrPercentual == null ? null : (comissoes + bonificacoes) * cfg.dsrPercentual / 100;
  const salario = cfg.salariosPorConsultor[normalizeKey(input.consultor)] ?? cfg.salarioAtual;
  const incompleto = salario == null || pecas.valorComissao == null || maoObra.valorComissao == null || dsr == null;
  // Total = salário + comissões + bonificações + DSR
  const total = (salario ?? 0) + comissoes + bonificacoes + (dsr ?? 0);
  return { ...input, pecasCalc: pecas, maoObraCalc: maoObra, comissoes, bonificacoes, dsr, salario, total, incompleto };
};
