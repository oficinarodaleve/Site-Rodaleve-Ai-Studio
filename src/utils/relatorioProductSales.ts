import * as XLSX from 'xlsx';
import type {
  ConsolidatedMixItem,
  DetectedReportKind,
  MixMercadoriaItem,
  ProductCategoryFilter,
  ProductCategoryProfitability,
  ProductCategorySummaryCard,
  ProductImportCoverageRange,
  ProductImportHistoryEntry,
  ProductImportPreview,
  ProductImportRowIssue,
  ProductSaleCategoryKey,
  ProductSaleRecord,
  ProductSalesCategoryState,
  TopProdutoRow,
} from '../types/relatorio.ts';
import {
  addCalendarDaysIso,
  formatCoverageRangeBR,
  formatIsoDateBR,
  getTodayIsoSaoPaulo,
  groupMissingBusinessDaysIntoRanges,
  isBusinessDay5x2,
  isDateCoveredByRanges,
  isValidIsoDate,
  mergeCoverageRanges,
} from './importCoverage.ts';
import {
  decodeCsvBytes,
  normalizeHeaderKey,
  normalizeSearchText,
  normalizeSpreadsheetDate,
  parseBrazilianNumber,
  parseCsvText,
} from './localSpreadsheetImport.ts';
import {
  doesValueMatchConsultantAliases,
  type ConsultantScopeState,
} from './consultantScope.ts';

export const PRODUCT_SALE_CATEGORY_KEYS: ProductSaleCategoryKey[] = [
  'staff',
  'pneus',
  'pro_honda',
  'acessorios_honda_store',
];

export const PRODUCT_MISSING_SELLER_LABEL = 'Sem vendedor';

export function isMissingProductSellerValue(raw: unknown): boolean {
  if (raw === null || raw === undefined) return true;
  const trimmed = String(raw).replace(/\s+/g, ' ').trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  const norm = normalizeSearchText(trimmed);
  if (
    lower === 'null' ||
    lower === 'undefined' ||
    lower === 'nan' ||
    lower === 'n/a' ||
    lower === 'na' ||
    lower === 'none' ||
    lower === 'nil' ||
    norm === 'null' ||
    norm === 'undefined' ||
    norm === 'sem vendedor' ||
    norm === 'nao informado' ||
    norm === 'sem consultor' ||
    norm === 'vazio'
  ) {
    return true;
  }
  // Somente hífens/travessões/pontuação sem letras ou números
  if (/^[\s\-–—_.:;|/\\]+$/.test(trimmed)) return true;
  return false;
}

export function normalizeProductSellerValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let cleaned = String(raw).replace(/\s+/g, ' ').trim();
  cleaned = cleaned.replace(/\s*\(\s*(?:subtotal|total|qtd.*)\s*\)\s*$/i, '').trim();
  if (isMissingProductSellerValue(cleaned)) return '';
  const codePrefix = cleaned.match(/^\d{1,6}\s*[-–—|:]\s*(.*)$/);
  if (codePrefix) {
    const afterCode = codePrefix[1].trim();
    if (isMissingProductSellerValue(afterCode)) return '';
    if (afterCode.length >= 2) {
      cleaned = afterCode;
    }
  }
  cleaned = cleaned.replace(/[:\-–—]+$/, '').trim();
  return isMissingProductSellerValue(cleaned) ? '' : cleaned;
}

export function formatProductSellerDisplay(raw: string | null | undefined): string {
  return normalizeProductSellerValue(raw) || PRODUCT_MISSING_SELLER_LABEL;
}

export interface ProductCategoryMeta {
  key: ProductSaleCategoryKey;
  label: string;
  shortLabel: string;
  mixKey: MixMercadoriaItem['key'];
  mixLabel: string;
  description: string;
  fileHint: string;
}

export const PRODUCT_CATEGORY_META: Record<ProductSaleCategoryKey, ProductCategoryMeta> = {
  staff: {
    key: 'staff',
    label: 'Staff',
    shortLabel: 'Staff',
    mixKey: 'staff',
    mixLabel: 'Staff',
    description: 'Vendas de produtos Staff sem O.S.',
    fileHint: 'Relatório de vendas Staff (.xlsx/.xls/.csv)',
  },
  pneus: {
    key: 'pneus',
    label: 'Pneus',
    shortLabel: 'Pneus',
    mixKey: 'pneus',
    mixLabel: 'Pneus',
    description: 'Vendas de Pneus sem O.S.',
    fileHint: 'Relatório de vendas Pneus (.xlsx/.xls/.csv)',
  },
  pro_honda: {
    key: 'pro_honda',
    label: 'Pro Honda',
    shortLabel: 'Pro Honda',
    mixKey: 'lubrificantes',
    mixLabel: 'Pro Honda',
    description: 'Vendas de produtos Pro Honda sem O.S.',
    fileHint: 'Relatório de vendas Pro Honda (.xlsx/.xls/.csv)',
  },
  acessorios_honda_store: {
    key: 'acessorios_honda_store',
    label: 'Acessórios/Honda Store',
    shortLabel: 'Acessórios',
    mixKey: 'acessorios_originais',
    mixLabel: 'Acessórios',
    description: 'Vendas de Acessórios e Honda Store sem O.S.',
    fileHint: 'Relatório de vendas Acessórios/Honda Store (.xlsx/.xls/.csv)',
  },
};

/**
 * Ordem fixa das 4 únicas categorias exibidas no Mix de Mercadorias e Top Produtos.
 * Categorias excluídas do Mix: Peças, Boutique, Lubrificantes e Não Classificado.
 */
export const CONSOLIDATED_MIX_ORDER: ProductSaleCategoryKey[] = [
  'acessorios_honda_store',
  'staff',
  'pro_honda',
  'pneus',
];

export function getMixCategoryDisplayLabel(
  category: ProductSaleCategoryKey
): 'Acessórios' | 'Staff' | 'Pro Honda' | 'Pneus' {
  switch (category) {
    case 'acessorios_honda_store':
      return 'Acessórios';
    case 'staff':
      return 'Staff';
    case 'pro_honda':
      return 'Pro Honda';
    case 'pneus':
      return 'Pneus';
  }
}

export function isValidProductSaleCategory(value: unknown): value is ProductSaleCategoryKey {
  return (
    value === 'staff' ||
    value === 'pneus' ||
    value === 'pro_honda' ||
    value === 'acessorios_honda_store'
  );
}

export function getProductCategoryLabel(category: ProductSaleCategoryKey): string {
  return PRODUCT_CATEGORY_META[category]?.label || category;
}

export function createEmptyProductCategoryState(
  category: ProductSaleCategoryKey
): ProductSalesCategoryState {
  return {
    category,
    records: [],
    lastImportedAt: null,
    lastFileName: null,
    updatedAt: null,
    coveredRanges: [],
    importHistory: [],
    cloudSyncStatus: 'local_only',
    cloudSyncError: null,
  };
}

export function createEmptyAllProductStates(): Record<
  ProductSaleCategoryKey,
  ProductSalesCategoryState
> {
  return {
    staff: createEmptyProductCategoryState('staff'),
    pneus: createEmptyProductCategoryState('pneus'),
    pro_honda: createEmptyProductCategoryState('pro_honda'),
    acessorios_honda_store: createEmptyProductCategoryState('acessorios_honda_store'),
  };
}

export function suggestProductCategoryFromFileName(
  fileName?: string | null
): ProductSaleCategoryKey | null {
  const norm = normalizeSearchText(fileName || '');
  if (!norm) return null;
  if (norm.includes('pneu') || norm.includes('tire')) return 'pneus';
  if (norm.includes('pro honda') || norm.includes('prohonda') || norm.includes('pro_honda') || norm.includes('pro-honda') || norm.includes('lubrificante') || norm.includes('oleo')) {
    return 'pro_honda';
  }
  if (
    norm.includes('acessorio') ||
    norm.includes('honda store') ||
    norm.includes('hondastore') ||
    norm.includes('store') ||
    norm.includes('boutique')
  ) {
    return 'acessorios_honda_store';
  }
  if (norm.includes('staff')) return 'staff';
  return null;
}

interface ProductColumnDef {
  key:
    | 'date'
    | 'consultant'
    | 'productCode'
    | 'description'
    | 'quantity'
    | 'unitPrice'
    | 'totalValue'
    | 'costTotal'
    | 'costUnit'
    | 'profitValue'
    | 'discountValue'
    | 'taxValue'
    | 'movementType'
    | 'documentNumber'
    | 'clientIgnored';
  label: string;
  aliases: string[];
  requiredForDetection?: boolean;
}

const PRODUCT_COLUMN_DEFS: ProductColumnDef[] = [
  {
    key: 'consultant',
    label: 'Consultor/Vendedor',
    requiredForDetection: true,
    aliases: [
      'vendedor',
      'consultor',
      'consultor vendedor',
      'vendedor consultor',
      'nome vendedor',
      'nome consultor',
      'atendente',
      'responsavel',
      'usuario',
      'usuario venda',
      'colaborador',
      'funcionario',
      'balconista',
    ],
  },
  {
    key: 'date',
    label: 'Data de emissão',
    requiredForDetection: true,
    aliases: [
      'data emissao',
      'data de emissao',
      'dt emissao',
      'emissao',
      'data venda',
      'data da venda',
      'dt venda',
      'data movimento',
      'dt movimento',
      'data faturamento',
      'data nota',
      'data pedido',
      'data documento',
      'data',
      'dt',
    ],
  },
  {
    key: 'productCode',
    label: 'Código do produto',
    aliases: [
      'codigo produto',
      'codigo do produto',
      'cod produto',
      'cod prod',
      'cod mercadoria',
      'codigo mercadoria',
      'cod item',
      'codigo item',
      'codigo',
      'cod',
      'sku',
      'referencia',
      'ref',
      'part number',
      'partnumber',
      'peca codigo',
    ],
  },
  {
    key: 'description',
    label: 'Produto/Descrição',
    requiredForDetection: true,
    aliases: [
      'descricao produto',
      'descricao do produto',
      'desc produto',
      'descricao mercadoria',
      'descricao item',
      'nome produto',
      'nome do produto',
      'produto descricao',
      'descricao',
      'produto',
      'mercadoria',
      'item',
      'nome item',
      'material',
      'peca',
    ],
  },
  {
    key: 'quantity',
    label: 'Quantidade',
    requiredForDetection: true,
    aliases: [
      'quantidade',
      'qtde',
      'qtd',
      'quant',
      'qte',
      'qtd vendida',
      'qtde vendida',
      'quantidade vendida',
      'unidades',
      'unidade',
      'volume',
      'unid',
      'qtd itens',
    ],
  },
  {
    key: 'unitPrice',
    label: 'Valor unitário',
    aliases: [
      'valor unitario',
      'vlr unitario',
      'vl unitario',
      'vlr unit',
      'vl unit',
      'val unit',
      'preco unitario',
      'preco unit',
      'preco venda',
      'preco',
      'unitario',
      'v unit',
    ],
  },
  {
    key: 'totalValue',
    label: 'Valor total',
    requiredForDetection: true,
    aliases: [
      'valor total',
      'vlr total',
      'vl total',
      'val total',
      'total liquido',
      'valor liquido',
      'vlr liquido',
      'vl liquido',
      'total item',
      'total produto',
      'total venda',
      'valor venda',
      'vlr venda',
      'faturamento',
      'valor bruto',
      'subtotal',
      'total',
      'valor',
      'vlr',
    ],
  },
  {
    key: 'costTotal',
    label: 'Custo/CMV total',
    aliases: [
      'cmv total',
      'cmv',
      'custo total',
      'valor custo',
      'valor do custo',
      'vlr custo',
      'vl custo',
      'custo medio contabil',
      'custo medio total',
      'custo medio',
      'custo contabil',
      'custo mercadoria',
      'custo mercadorias',
      'custo produto',
      'custo venda',
      'total custo',
      'custo reposicao total',
      'custo reposicao',
      'custo',
    ],
  },
  {
    key: 'costUnit',
    label: 'Custo unitário',
    aliases: [
      'custo unitario',
      'custo unit',
      'vlr custo unit',
      'valor custo unitario',
      'preco custo',
      'preco de custo',
      'custo medio unitario',
      'cmv unitario',
    ],
  },
  {
    key: 'profitValue',
    label: 'Lucro/Margem (R$)',
    aliases: [
      'valor lucro mercadorias',
      'lucro mercadorias',
      'lucro mercadoria',
      'lucro bruto',
      'lucro liquido',
      'valor lucro',
      'vlr lucro',
      'vl lucro',
      'lucro total',
      'lucro item',
      'lucro venda',
      'lucro',
      'margem valor',
      'valor margem',
      'margem r',
      'margem contribuicao',
      'margem bruta',
      'margem liquida',
      'resultado liquido',
      'resultado bruto',
    ],
  },
  {
    key: 'discountValue',
    label: 'Desconto (R$)',
    aliases: [
      'valor desconto',
      'valor do desconto',
      'vlr desconto',
      'vl desconto',
      'total desconto',
      'desconto total',
      'desconto item',
      'desconto concedido',
      'descontos',
      'desconto',
    ],
  },
  {
    key: 'taxValue',
    label: 'Impostos (R$)',
    aliases: [
      'valor impostos',
      'valor imposto',
      'vlr imposto',
      'vl imposto',
      'total impostos',
      'total imposto',
      'impostos',
      'imposto',
      'tributos',
      'valor tributos',
      'icms',
      'pis cofins',
      'impostos taxas',
    ],
  },
  {
    key: 'movementType',
    label: 'Tipo de movimento',
    aliases: [
      'tipo movimento',
      'tipo de movimento',
      'tp movimento',
      'movimento',
      'tipo movimentacao',
      'movimentacao',
      'tipo operacao',
      'operacao',
      'natureza',
      'natureza operacao',
      'tipo venda',
      'origem',
      'modalidade',
      'cfop',
    ],
  },
  {
    key: 'documentNumber',
    label: 'Documento/NF/Pedido',
    aliases: [
      'documento',
      'doc',
      'n doc',
      'nro doc',
      'numero documento',
      'numero do documento',
      'nr documento',
      'nota fiscal',
      'n nota',
      'nro nota',
      'numero nota',
      'nf',
      'n nf',
      'nfe',
      'nf e',
      'nota',
      'pedido',
      'n pedido',
      'nro pedido',
      'numero pedido',
      'cupom',
      'comprovante',
      'venda',
      'n venda',
      'controle',
      'seq',
      'sequencia',
    ],
  },
  {
    // Identificada apenas para avisar que será ignorada (não expor dados de cliente)
    key: 'clientIgnored',
    label: 'Cliente (ignorado)',
    aliases: [
      'cliente',
      'nome cliente',
      'nome do cliente',
      'pessoa',
      'razao social',
      'comprador',
      'destinatario',
      'cpf',
      'cnpj',
      'cpf cnpj',
    ],
  },
];

// Cabeçalhos exclusivos de relatórios de O.S. (NÃO exigidos no parser de produtos)
const OS_ONLY_HEADER_SIGNALS = [
  'situacao apontamento',
  'data entrega',
  'previsao entrega',
  'n os',
  'no os',
  'nro os',
  'numero os',
  'numero da os',
  'ordem servico',
  'tipo os',
  'modelo',
  'placa',
  'chassi',
  'tecnico',
  'mecanico',
  'tmo servico',
  'tmo',
  'valor servico',
  'solicitacao cliente',
];

const PRODUCT_HEADER_SIGNALS = [
  'codigo produto',
  'cod produto',
  'cod prod',
  'descricao produto',
  'descricao',
  'produto',
  'mercadoria',
  'sku',
  'quantidade',
  'qtde',
  'qtd',
  'valor unitario',
  'vlr unitario',
  'preco unitario',
  'tipo movimento',
  'movimento',
  'nota fiscal',
  'nfe',
  'nf',
  'pedido',
  'documento',
  'vendedor',
];

function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundQuantity(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function cleanText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/\s+/g, ' ').trim();
}

function fnv1aHash64(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function extractIsoDatePart(raw: unknown): string {
  const normalized = normalizeSpreadsheetDate(raw);
  if (!normalized) return '';
  const m = normalized.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!m) return '';
  return isValidIsoDate(m[1]) ? m[1] : '';
}

function matchProductHeaders(headerRow: unknown[]): {
  mapping: Map<ProductColumnDef['key'], number>;
  osScore: number;
  productScore: number;
} {
  const normalizedHeaders = headerRow.map((cell) => normalizeHeaderKey(cell));
  const usedIndexes = new Set<number>();
  const mapping = new Map<ProductColumnDef['key'], number>();

  // Passo 1: correspondência exata primeiro
  for (const col of PRODUCT_COLUMN_DEFS) {
    const candidates = [
      normalizeHeaderKey(col.label),
      ...col.aliases.map((a) => normalizeHeaderKey(a)),
    ];
    const exactIdx = normalizedHeaders.findIndex(
      (h, idx) => !usedIndexes.has(idx) && h.length > 0 && candidates.includes(h)
    );
    if (exactIdx >= 0) {
      usedIndexes.add(exactIdx);
      mapping.set(col.key, exactIdx);
    }
  }

  // Passo 2: correspondência parcial segura para colunas ainda não mapeadas
  for (const col of PRODUCT_COLUMN_DEFS) {
    if (mapping.has(col.key)) continue;
    const candidates = [
      normalizeHeaderKey(col.label),
      ...col.aliases.map((a) => normalizeHeaderKey(a)),
    ];
    const matchIdx = normalizedHeaders.findIndex((h, idx) => {
      if (usedIndexes.has(idx) || h.length < 3) return false;
      // Evita que colunas percentuais (% lucro, % margem, % desconto, alíquota) sejam lidas como R$
      const isPercentHeader =
        h.includes('percent') ||
        h.includes('perc ') ||
        h.includes('aliquot') ||
        h.includes('markup') ||
        h.endsWith(' pct') ||
        headerRow[idx]?.toString().includes('%');
      if (
        (col.key === 'totalValue' ||
          col.key === 'unitPrice' ||
          col.key === 'costTotal' ||
          col.key === 'costUnit' ||
          col.key === 'profitValue' ||
          col.key === 'discountValue' ||
          col.key === 'taxValue') &&
        isPercentHeader
      ) {
        return false;
      }
      // Evita que "valor unitario" seja capturado como "valor total" ou vice-versa
      if (
        col.key === 'totalValue' &&
        (h.includes('unit') ||
          h.includes('qtd') ||
          h.includes('custo') ||
          h.includes('lucro') ||
          h.includes('margem') ||
          h.includes('cmv') ||
          h.includes('descont') ||
          h.includes('impost') ||
          h.includes('tribut') ||
          h.includes('icms'))
      ) {
        return false;
      }
      if (
        col.key === 'unitPrice' &&
        (h.includes('total') ||
          h.includes('custo') ||
          h.includes('lucro') ||
          h.includes('margem') ||
          h.includes('cmv') ||
          h.includes('descont') ||
          h.includes('impost'))
      ) {
        return false;
      }
      if (col.key === 'costTotal' && (h.includes('unit') || h.includes('lucro') || h.includes('margem'))) {
        return false;
      }
      if (col.key === 'costUnit' && !h.includes('unit') && !h.includes('preco')) {
        return false;
      }
      if (
        col.key === 'profitValue' &&
        (h.includes('custo') || h.includes('cmv') || h.includes('descont') || h.includes('impost'))
      ) {
        return false;
      }
      if (col.key === 'discountValue' && (h.includes('custo') || h.includes('lucro') || h.includes('impost'))) {
        return false;
      }
      if (col.key === 'taxValue' && (h.includes('custo') || h.includes('lucro') || h.includes('descont'))) {
        return false;
      }
      if (col.key === 'description' && (h.includes('cod') || h.includes('sku') || h.includes('cliente') || h.includes('vendedor') || h.includes('moviment'))) {
        return false;
      }
      if (col.key === 'productCode' && (h.includes('cliente') || h.includes('vendedor') || h.includes('barra') || h.includes('ncm'))) {
        return false;
      }
      if (col.key === 'documentNumber' && (h.includes('data') || h.includes('dt ') || h.includes('cliente') || h.includes('cpf') || h.includes('cnpj'))) {
        return false;
      }
      if (col.key === 'date' && (h.includes('entrega') || h.includes('venc') || h.includes('nasc') || h.includes('pag'))) {
        return false;
      }
      if (col.key === 'quantity' && (h.includes('os') || h.includes('registro') || h.includes('parcel'))) {
        return false;
      }
      return candidates.some((cand) => cand.length >= 4 && (h === cand || h.includes(cand)));
    });
    if (matchIdx >= 0) {
      usedIndexes.add(matchIdx);
      mapping.set(col.key, matchIdx);
    }
  }

  let osScore = 0;
  let productScore = 0;
  for (const h of normalizedHeaders) {
    if (!h) continue;
    if (OS_ONLY_HEADER_SIGNALS.some((sig) => h === sig || (sig.length >= 5 && h.includes(sig)))) {
      osScore += 1;
    }
    if (PRODUCT_HEADER_SIGNALS.some((sig) => h === sig || (sig.length >= 5 && h.includes(sig)))) {
      productScore += 1;
    }
  }

  return { mapping, osScore, productScore };
}

function findBestProductHeaderRow(matrix: unknown[][]): {
  rowIndex: number;
  mapping: Map<ProductColumnDef['key'], number>;
  osScore: number;
  productScore: number;
} {
  const scanLimit = Math.min(matrix.length, 25);
  let best = {
    rowIndex: -1,
    mapping: new Map<ProductColumnDef['key'], number>(),
    osScore: 0,
    productScore: 0,
  };
  let bestRank = -1;

  for (let r = 0; r < scanLimit; r += 1) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.every((c) => cleanText(c) === '')) continue;
    const result = matchProductHeaders(row);
    // Privilegia linhas que têm descrição/código + valor/quantidade + data/vendedor
    const coreCount =
      (result.mapping.has('description') || result.mapping.has('productCode') ? 2 : 0) +
      (result.mapping.has('totalValue') || result.mapping.has('unitPrice') ? 2 : 0) +
      (result.mapping.has('quantity') ? 1 : 0) +
      (result.mapping.has('date') ? 1 : 0) +
      (result.mapping.has('consultant') ? 1 : 0) +
      (result.mapping.has('documentNumber') ? 0.5 : 0) +
      (result.mapping.has('movementType') ? 0.5 : 0);

    // Ignora linhas soltas de título com só 1 célula coincidente
    const nonEmptyCount = row.filter((c) => cleanText(c).length > 0).length;
    if (nonEmptyCount < 2) continue;

    const rank = coreCount * 10 + result.mapping.size;
    if (rank > bestRank) {
      bestRank = rank;
      best = { rowIndex: r, ...result };
    }
  }

  return best;
}

/**
 * Detecta se a planilha parece um relatório geral de OS ou um relatório de vendas de produtos sem OS.
 */
export function detectReportKindFromMatrix(matrix: unknown[][]): {
  kind: DetectedReportKind;
  reason: string;
  headerRowIndex: number;
  osScore: number;
  productScore: number;
} {
  const best = findBestProductHeaderRow(matrix);
  const hasStrongOsSignals = best.osScore >= 3;
  const hasProductCore =
    (best.mapping.has('description') || best.mapping.has('productCode')) &&
    (best.mapping.has('totalValue') || best.mapping.has('unitPrice'));

  if (hasStrongOsSignals && best.osScore > best.productScore) {
    return {
      kind: 'os',
      reason: `Foram detectadas ${best.osScore} colunas típicas de O.S. (ex.: Nº O.S., Situação, Placa, Técnico, TMO).`,
      headerRowIndex: best.rowIndex,
      osScore: best.osScore,
      productScore: best.productScore,
    };
  }

  if (hasProductCore || (best.productScore >= 3 && best.productScore >= best.osScore)) {
    return {
      kind: 'produtos',
      reason: `Detectado layout de vendas de produtos sem O.S. (${best.mapping.size} coluna(s) reconhecida(s), sem exigir Nº O.S., Placa, Técnico ou TMO).`,
      headerRowIndex: best.rowIndex,
      osScore: best.osScore,
      productScore: best.productScore,
    };
  }

  return {
    kind: 'indefinido',
    reason: 'Não foi possível diferenciar automaticamente; verifique as colunas reconhecidas na prévia.',
    headerRowIndex: best.rowIndex,
    osScore: best.osScore,
    productScore: best.productScore,
  };
}

const SELLER_GROUP_PREFIX_REGEX =
  /^(?:consultor(?:\s+t[eé]cnico|\s+de\s+vendas?|\s+de\s+servi[çc]o)?|vendedor(?:\(?a\)?)?|atendente|respons[áa]vel|representante)\s*[:\-–—=]\s*(.+)$/i;

const SELLER_LABEL_ONLY_REGEX =
  /^(?:consultor(?:\s+t[eé]cnico|\s+de\s+vendas?|\s+de\s+servi[çc]o)?|vendedor(?:\(?a\)?)?|atendente|respons[áa]vel|representante)\s*[:\-–—=]?\s*$/i;

const GROUP_FOOTER_SUBTOTAL_REGEX =
  /^(?:sub[\s\-]?total|total(?:\s+(?:do|da|de|por|geral|vendedor|consultor|atendente|periodo|per[ií]odo|grupo|categoria|movimento|documento|nota|dia|mes|m[eê]s|itens|produtos))?|totais|totalizador|totaliza[çc][ãa]o|resumo|geral|qtd\.?\s*(?:de\s*)?(?:itens|registros|vendas|produtos)|quantidade\s+(?:de\s+)?(?:itens|registros|vendas|produtos)|registros?|m[eé]dia)\b/i;

const INLINE_SUBTOTAL_REGEX =
  /\b(?:sub[\s\-]?total|total\s+geral|total\s+(?:do|da)\s+(?:vendedor|consultor|atendente|grupo|periodo|per[ií]odo|dia|mes|m[eê]s)|totalizador|totaliza[çc][ãa]o|qtd\.?\s*total\s*de\s*(?:itens|registros|produtos))\b/i;

const TITLE_OR_FILTER_ROW_REGEX =
  /^(?:relat[óo]rio|emitido\s+em|emiss[ãa]o\s+do\s+relat|p[áa]gina|pag\.?\s*\d|filtro|filtros|per[ií]odo\s*:|empresa\s*:|filial\s*:|concession[áa]ria|rodaleve\b|cnpj\s*:)/i;

function normalizeSellerName(raw: string): string {
  return normalizeProductSellerValue(raw);
}

function extractSellerGroupHeader(rawRow: unknown[]): { seller: string } | null {
  const nonEmpty: string[] = [];
  for (let i = 0; i < rawRow.length; i += 1) {
    const txt = cleanText(rawRow[i]);
    if (txt) nonEmpty.push(txt);
    if (nonEmpty.length > 5) return null;
  }
  if (nonEmpty.length === 0) return null;

  const first = nonEmpty[0];

  // Nunca trate "Total Vendedor: ..." ou "Subtotal Consultor: ..." como cabeçalho de vendedor
  if (GROUP_FOOTER_SUBTOTAL_REGEX.test(normalizeSearchText(first))) {
    return null;
  }

  const inlineMatch = first.match(SELLER_GROUP_PREFIX_REGEX);
  if (inlineMatch && nonEmpty.length <= 4) {
    // Se a linha trouxer também uma data e valor monetário em outras células, provavelmente é uma linha de item real
    const looksLikeItemRow =
      nonEmpty.some((t) => /^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(t)) &&
      nonEmpty.some((t) => /^R\$\s*[\d.,]+$/.test(t));
    if (!looksLikeItemRow) {
      const candidate = normalizeSellerName(inlineMatch[1]);
      if (candidate.length >= 2 || isMissingProductSellerValue(inlineMatch[1])) {
        return { seller: candidate };
      }
    }
  }

  if (SELLER_LABEL_ONLY_REGEX.test(first)) {
    if (nonEmpty.length === 1) {
      return { seller: '' };
    }
    if (nonEmpty.length >= 2 && nonEmpty.length <= 4) {
      const nextVal = nonEmpty
        .slice(1)
        .find((t) => t !== ':' && !/^R\$\s*[\d.,]+$/.test(t) && !/^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(t));
      const candidate = nextVal ? normalizeSellerName(nextVal) : '';
      return { seller: candidate };
    }
  }

  // Caso de agrupamento Microwork: célula única contendo apenas "null"/"undefined"/"-" sem data/valor
  if (nonEmpty.length === 1) {
    const only = nonEmpty[0];
    const normOnly = normalizeSearchText(only);
    if (
      GROUP_FOOTER_SUBTOTAL_REGEX.test(normOnly) ||
      TITLE_OR_FILTER_ROW_REGEX.test(normOnly) ||
      INLINE_SUBTOTAL_REGEX.test(normOnly)
    ) {
      return null;
    }
    const maybeGroup = only.match(/^grupo\s*[:\-]\s*(.+)$/i);
    if (maybeGroup) return null; // não é vendedor
    if (isMissingProductSellerValue(only)) {
      return { seller: '' };
    }
    // Ignora códigos isolados ou linhas puramente numéricas
    if (/^[\d.,\s/\-–—]+$/.test(only)) return null;
  }

  return null;
}

function isProductSummaryOrTitleRow(
  rawRow: unknown[],
  hasDate: boolean,
  hasProductIdentity: boolean
): 'summary' | 'title' | null {
  const nonEmpty = rawRow.map(cleanText).filter(Boolean);
  if (nonEmpty.length === 0) return null;

  const firstRaw = nonEmpty[0];
  const firstNorm = normalizeSearchText(firstRaw);

  if (GROUP_FOOTER_SUBTOTAL_REGEX.test(firstNorm)) {
    return 'summary';
  }

  if (!hasDate && !hasProductIdentity) {
    if (TITLE_OR_FILTER_ROW_REGEX.test(firstNorm)) return 'title';
    for (const txt of nonEmpty) {
      const norm = normalizeSearchText(txt);
      if (GROUP_FOOTER_SUBTOTAL_REGEX.test(norm) || INLINE_SUBTOTAL_REGEX.test(norm)) {
        return 'summary';
      }
    }
  }

  // Mesmo se tiver texto em descrição, mas começar com "Total do vendedor / Subtotal / Total geral"
  for (const txt of nonEmpty.slice(0, 3)) {
    const norm = normalizeSearchText(txt);
    if (INLINE_SUBTOTAL_REGEX.test(norm)) {
      return 'summary';
    }
  }

  // Linha de título/filtro solta (1 célula sem data/produto)
  if (nonEmpty.length <= 2 && !hasDate && TITLE_OR_FILTER_ROW_REGEX.test(firstNorm)) {
    return 'title';
  }

  // Linha de resumo numérico puro (ex.: só um ou dois números sem data nem descrição)
  if (!hasDate && !hasProductIdentity) {
    const allNumericOrSymbol = nonEmpty.every((t) => /^(?:R\$\s*)?[\d.,\-+()%\s]+$/.test(t));
    if (allNumericOrSymbol) return 'summary';
  }

  return null;
}

/**
 * Chave estável idempotente conforme especificação:
 * `categoria + documento/item + data + vendedor + produto/código + valor (+ quantidade)`
 */
export function buildProductSaleDedupKey(input: {
  category: ProductSaleCategoryKey;
  documentNumber?: string;
  dateIso?: string;
  consultant?: string;
  productCode?: string;
  description?: string;
  totalValue?: number;
  quantity?: number;
  occurrence?: number;
}): string {
  const norm = (s?: string) =>
    normalizeSearchText(s || '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const cat = input.category;
  const doc = norm(input.documentNumber);
  const dt = (input.dateIso || '').trim();
  // Normaliza "null", "undefined", "-", "" e "Sem vendedor" para o mesmo valor vazio na chave idempotente
  const seller = norm(normalizeSellerName(cleanText(input.consultant)));
  const prod = norm(input.productCode) || norm(input.description);
  const descFrag = norm(input.description);
  const val = roundCurrency(Number(input.totalValue || 0)).toFixed(2);
  const qty = roundQuantity(Number(input.quantity || 0)).toFixed(3);
  const base = [cat, doc, dt, seller, prod, descFrag, val, qty].join('|');
  const occ = input.occurrence && input.occurrence > 0 ? `#${input.occurrence}` : '';
  return `${base}${occ}`;
}

export function buildProductSaleRecordId(dedupKey: string): string {
  return `prd-${fnv1aHash64(dedupKey)}`;
}

export function parseProductSalesMatrix(params: {
  matrix: unknown[][];
  category: ProductSaleCategoryKey;
  fileName: string;
  existingRecords?: ProductSaleRecord[];
}): ProductImportPreview {
  const { matrix, category, fileName } = params;
  const existingRecords = Array.isArray(params.existingRecords) ? params.existingRecords : [];

  const nonEmptyRows = matrix.filter(
    (row) => Array.isArray(row) && row.some((cell) => cleanText(cell).length > 0)
  );
  const skippedEmptyRows = Math.max(0, matrix.length - nonEmptyRows.length);

  if (nonEmptyRows.length === 0) {
    return {
      category,
      detectedKind: 'indefinido',
      detectedKindReason: 'Arquivo vazio — nenhuma linha com conteúdo encontrada.',
      fileName,
      periodStart: null,
      periodEnd: null,
      validCount: 0,
      newCount: 0,
      duplicateCount: 0,
      internalDuplicateCount: 0,
      missingSellerCount: 0,
      skippedGroupRows: 0,
      skippedSummaryRows: 0,
      skippedEmptyRows,
      errorCount: 1,
      warningCount: 0,
      totalValue: 0,
      totalUnits: 0,
      newTotalValue: 0,
      detectedColumns: [],
      missingSuggestedColumns: ['Data de emissão', 'Produto/Descrição', 'Quantidade', 'Valor total'],
      ignoredClientColumn: false,
      issues: [
        {
          rowNumber: 1,
          severity: 'error',
          message: 'O arquivo selecionado está vazio. Nenhum dado foi alterado.',
        },
      ],
      parsedRecords: [],
      mergedRecords: existingRecords,
      newRecords: [],
      sampleRecords: [],
    };
  }

  const detection = detectReportKindFromMatrix(matrix);
  const bestHeader = findBestProductHeaderRow(matrix);
  const mapping = bestHeader.mapping;
  const ignoredClientColumn = mapping.has('clientIgnored');

  const detectedColumns = PRODUCT_COLUMN_DEFS.filter(
    (c) => c.key !== 'clientIgnored' && mapping.has(c.key)
  ).map((c) => c.label);

  const missingSuggestedColumns = PRODUCT_COLUMN_DEFS.filter(
    (c) => c.requiredForDetection && !mapping.has(c.key)
  ).map((c) => c.label);

  const issues: ProductImportRowIssue[] = [];

  if (detection.kind === 'os') {
    issues.push({
      rowNumber: bestHeader.rowIndex >= 0 ? bestHeader.rowIndex + 1 : 1,
      severity: 'warning',
      message: `Atenção: este arquivo parece ser um relatório de O.S. (${detection.reason}) Use a importação de O.S. se quiser alimentar passagens e técnicos.`,
    });
  }

  if (ignoredClientColumn) {
    issues.push({
      rowNumber: bestHeader.rowIndex >= 0 ? bestHeader.rowIndex + 1 : 1,
      severity: 'warning',
      message:
        'Coluna de Cliente/Pessoa detectada e ignorada automaticamente para não expor dados de cliente em cards ou Top Produtos.',
    });
  }

  // Sem nenhuma coluna essencial reconhecida (nem descrição/código nem valor)
  const hasAnyProductIdentityCol = mapping.has('description') || mapping.has('productCode');
  const hasAnyValueCol = mapping.has('totalValue') || mapping.has('unitPrice');
  if (bestHeader.rowIndex < 0 || (!hasAnyProductIdentityCol && !hasAnyValueCol)) {
    issues.push({
      rowNumber: 1,
      severity: 'error',
      message:
        'Não foram encontradas colunas de venda de produtos (ex.: Produto/Descrição ou Código, e Valor Total ou Valor Unitário). Verifique o layout do arquivo.',
    });
    return {
      category,
      detectedKind: detection.kind,
      detectedKindReason: detection.reason,
      fileName,
      periodStart: null,
      periodEnd: null,
      validCount: 0,
      newCount: 0,
      duplicateCount: 0,
      internalDuplicateCount: 0,
      missingSellerCount: 0,
      skippedGroupRows: 0,
      skippedSummaryRows: 0,
      skippedEmptyRows,
      errorCount: issues.filter((i) => i.severity === 'error').length,
      warningCount: issues.filter((i) => i.severity === 'warning').length,
      totalValue: 0,
      totalUnits: 0,
      newTotalValue: 0,
      detectedColumns,
      missingSuggestedColumns,
      ignoredClientColumn,
      issues,
      parsedRecords: [],
      mergedRecords: existingRecords,
      newRecords: [],
      sampleRecords: [],
    };
  }

  if (!mapping.has('date')) {
    issues.push({
      rowNumber: bestHeader.rowIndex + 1,
      severity: 'warning',
      message:
        'Coluna de Data de emissão não encontrada; confira se o período do arquivo está correto.',
    });
  }

  const startDataIdx = bestHeader.rowIndex + 1;
  let activeSeller = '';
  let lastDocNumber = '';
  let skippedGroupRows = 0;
  let skippedSummaryRows = 0;
  let internalDuplicateCount = 0;
  const parsedRecords: ProductSaleRecord[] = [];
  const occurrenceByBaseKey = new Map<string, number>();

  for (let r = startDataIdx; r < matrix.length; r += 1) {
    const rawRow = matrix[r];
    if (!Array.isArray(rawRow) || rawRow.every((cell) => cleanText(cell) === '')) {
      continue;
    }

    const rowNumber = r + 1;

    // 1) Detecta cabeçalho de agrupamento de vendedor/consultor (inclusive "null"/"-"/"")
    const groupHeader = extractSellerGroupHeader(rawRow);
    if (groupHeader) {
      activeSeller = groupHeader.seller;
      skippedGroupRows += 1;
      continue;
    }

    const getCell = (key: ProductColumnDef['key']) => {
      const idx = mapping.get(key);
      return idx !== undefined ? rawRow[idx] : undefined;
    };

    const rawDate = getCell('date');
    const rawSeller = getCell('consultant');
    const rawCode = getCell('productCode');
    const rawDesc = getCell('description');
    const rawQty = getCell('quantity');
    const rawUnitPrice = getCell('unitPrice');
    const rawTotal = getCell('totalValue');
    const rawCostTotal = getCell('costTotal');
    const rawCostUnit = getCell('costUnit');
    const rawProfit = getCell('profitValue');
    const rawDiscount = getCell('discountValue');
    const rawTax = getCell('taxValue');
    const rawMovement = getCell('movementType');
    const rawDoc = getCell('documentNumber');

    const dateIso = extractIsoDatePart(rawDate);
    const cellSeller = cleanText(rawSeller);
    const productCode = cleanText(rawCode).slice(0, 60);
    const description = cleanText(rawDesc).slice(0, 200);
    const movementType = cleanText(rawMovement).slice(0, 80);
    const documentNumber = cleanText(rawDoc).slice(0, 80);

    const hasDate = Boolean(dateIso);
    const hasProductIdentity = Boolean(description || productCode);

    // 2) Ignora títulos, filtros, subtotais por vendedor e total geral
    const skipKind = isProductSummaryOrTitleRow(rawRow, hasDate, hasProductIdentity);
    if (skipKind) {
      skippedSummaryRows += 1;
      continue;
    }

    // Se a célula de vendedor trouxer texto de subtotal/total, também pula
    if (cellSeller && GROUP_FOOTER_SUBTOTAL_REGEX.test(normalizeSearchText(cellSeller))) {
      skippedSummaryRows += 1;
      continue;
    }

    // Verifica se é uma linha de continuação ou cabeçalho de vendedor repetido (vendedor preenchido, sem produto e sem valor)
    const rawQtyStr = cleanText(rawQty);
    const rawTotalStr = cleanText(rawTotal);
    const rawUnitStr = cleanText(rawUnitPrice);
    if (cellSeller && !hasProductIdentity && !hasDate && !rawTotalStr && !rawUnitStr) {
      activeSeller = normalizeSellerName(cellSeller);
      skippedGroupRows += 1;
      continue;
    }

    // Se a descrição começar com "Consultor:" ou "Vendedor:" e não tiver valor/quantidade
    if (!rawTotalStr && !rawUnitStr && !hasDate && (description || productCode)) {
      const altMatch = (description || productCode).match(SELLER_GROUP_PREFIX_REGEX);
      if (altMatch) {
        activeSeller = normalizeSellerName(altMatch[1]);
        skippedGroupRows += 1;
        continue;
      }
    }

    if (!hasProductIdentity) {
      issues.push({
        rowNumber,
        severity: 'error',
        message: 'Linha sem código nem descrição de produto (ignorada).',
        rawSnippet: rawRow.map(cleanText).filter(Boolean).slice(0, 4).join(' | ').slice(0, 120),
      });
      continue;
    }

    const normalizedCellSeller = normalizeSellerName(cellSeller);
    const hasExplicitMissingCellSeller =
      Boolean(cellSeller) && isMissingProductSellerValue(cellSeller);
    // Nunca grava "null"/"undefined"/"-" — ausência de vendedor é sempre ""
    const seller = hasExplicitMissingCellSeller
      ? ''
      : normalizedCellSeller || normalizeSellerName(activeSeller);
    if (cellSeller && !activeSeller && mapping.has('consultant')) {
      // mantém seller local da linha sem sobrescrever agrupamento explícito se a planilha é tabular
    }

    const effectiveDoc = documentNumber || lastDocNumber;
    if (documentNumber) {
      lastDocNumber = documentNumber;
    }

    const parsedQty = rawQtyStr ? parseBrazilianNumber(rawQty) : 1;
    const quantity = Number.isFinite(parsedQty) ? roundQuantity(parsedQty) : 1;
    const unitPrice = rawUnitStr ? roundCurrency(parseBrazilianNumber(rawUnitPrice)) : null;

    let totalValue = 0;
    if (rawTotalStr) {
      totalValue = roundCurrency(parseBrazilianNumber(rawTotal));
    } else if (unitPrice !== null) {
      totalValue = roundCurrency(unitPrice * quantity);
    }

    // Campos financeiros opcionais (null quando coluna ausente ou célula vazia — nunca estimar!)
    const rawCostTotalStr = cleanText(rawCostTotal);
    const rawCostUnitStr = cleanText(rawCostUnit);
    const rawProfitStr = cleanText(rawProfit);
    const rawDiscountStr = cleanText(rawDiscount);
    const rawTaxStr = cleanText(rawTax);

    let costValue: number | null = null;
    if (rawCostTotalStr) {
      const parsed = parseBrazilianNumber(rawCostTotal);
      if (Number.isFinite(parsed)) costValue = roundCurrency(parsed);
    } else if (rawCostUnitStr) {
      const parsed = parseBrazilianNumber(rawCostUnit);
      if (Number.isFinite(parsed)) costValue = roundCurrency(parsed * quantity);
    }

    let profitValue: number | null = null;
    if (rawProfitStr) {
      const parsed = parseBrazilianNumber(rawProfit);
      if (Number.isFinite(parsed)) profitValue = roundCurrency(parsed);
    }

    let discountValue: number | null = null;
    if (rawDiscountStr) {
      const parsed = parseBrazilianNumber(rawDiscount);
      if (Number.isFinite(parsed)) discountValue = roundCurrency(parsed);
    }

    let taxValue: number | null = null;
    if (rawTaxStr) {
      const parsed = parseBrazilianNumber(rawTax);
      if (Number.isFinite(parsed)) taxValue = roundCurrency(parsed);
    }

    // Sinaliza devolução se tipo de movimento indicar devolução e valor veio positivo
    const movNorm = normalizeSearchText(movementType);
    const isDevolucao =
      movNorm.includes('devol') || movNorm.includes('estorn') || movNorm.includes('cancel');
    if (isDevolucao && totalValue > 0) {
      totalValue = roundCurrency(-totalValue);
      if (costValue !== null && costValue > 0) costValue = roundCurrency(-costValue);
      if (profitValue !== null && profitValue > 0) profitValue = roundCurrency(-profitValue);
      if (discountValue !== null && discountValue > 0) discountValue = roundCurrency(-discountValue);
      if (taxValue !== null && taxValue > 0) taxValue = roundCurrency(-taxValue);
      issues.push({
        rowNumber,
        severity: 'warning',
        message: `Movimento "${movementType}" com valor positivo convertido para negativo (${totalValue.toFixed(2)}).`,
      });
    }

    if (!rawTotalStr && unitPrice === null) {
      issues.push({
        rowNumber,
        severity: 'error',
        message: 'Linha sem valor total nem valor unitário válido (ignorada).',
        rawSnippet: `${productCode || description}`.slice(0, 90),
      });
      continue;
    }

    if (!dateIso) {
      issues.push({
        rowNumber,
        severity: 'warning',
        message: rawDate
          ? `Data de emissão inválida ("${cleanText(rawDate)}") — registro incluído sem data.`
          : 'Data de emissão ausente nesta linha.',
        rawSnippet: `${productCode ? `${productCode} - ` : ''}${description}`.slice(0, 90),
      });
    }

    if (totalValue === 0) {
      issues.push({
        rowNumber,
        severity: 'warning',
        message: 'Valor total zerado nesta linha.',
        rawSnippet: `${productCode ? `${productCode} - ` : ''}${description}`.slice(0, 90),
      });
    }

    // Chave estável para deduplicação idempotente
    const baseDedupKey = buildProductSaleDedupKey({
      category,
      documentNumber: effectiveDoc,
      dateIso,
      consultant: seller,
      productCode,
      description: description || productCode,
      totalValue,
      quantity,
    });

    const occ = occurrenceByBaseKey.get(baseDedupKey) || 0;
    occurrenceByBaseKey.set(baseDedupKey, occ + 1);
    if (occ > 0) {
      internalDuplicateCount += 1;
    }
    const dedupKey = occ > 0 ? `${baseDedupKey}#${occ}` : baseDedupKey;
    const id = buildProductSaleRecordId(dedupKey);

    parsedRecords.push({
      id,
      dedupKey,
      category,
      dateIso,
      consultant: seller,
      productCode,
      description: description || productCode,
      quantity,
      unitPrice,
      totalValue,
      costValue,
      profitValue,
      discountValue,
      taxValue,
      movementType,
      documentNumber: effectiveDoc,
      sourceFileName: fileName,
    });
  }

  // Mesclagem idempotente contra a base existente da categoria
  const existingKeys = new Set<string>();
  const existingIds = new Set<string>();
  for (const rec of existingRecords) {
    existingKeys.add(rec.dedupKey);
    existingIds.add(rec.id);
  }

  const newRecords: ProductSaleRecord[] = [];
  let duplicateCount = 0;
  for (const rec of parsedRecords) {
    if (existingKeys.has(rec.dedupKey) || existingIds.has(rec.id)) {
      duplicateCount += 1;
    } else {
      newRecords.push(rec);
    }
  }

  const mergedRecords = [...existingRecords, ...newRecords].sort((a, b) => {
    if (a.dateIso !== b.dateIso) return b.dateIso.localeCompare(a.dateIso);
    if (a.consultant !== b.consultant) return a.consultant.localeCompare(b.consultant, 'pt-BR');
    return a.id.localeCompare(b.id);
  });

  let periodStart: string | null = null;
  let periodEnd: string | null = null;
  let totalValue = 0;
  let totalUnits = 0;
  let costSum = 0;
  let profitSum = 0;
  let discountSum = 0;
  let taxSum = 0;
  let costCount = 0;
  let profitCount = 0;
  let discountCount = 0;
  let taxCount = 0;

  for (const rec of parsedRecords) {
    totalValue += rec.totalValue;
    totalUnits += rec.quantity;
    if (rec.costValue !== null && rec.costValue !== undefined) {
      costSum += rec.costValue;
      costCount += 1;
    }
    if (rec.profitValue !== null && rec.profitValue !== undefined) {
      profitSum += rec.profitValue;
      profitCount += 1;
    }
    if (rec.discountValue !== null && rec.discountValue !== undefined) {
      discountSum += rec.discountValue;
      discountCount += 1;
    }
    if (rec.taxValue !== null && rec.taxValue !== undefined) {
      taxSum += rec.taxValue;
      taxCount += 1;
    }
    if (rec.dateIso) {
      if (!periodStart || rec.dateIso < periodStart) periodStart = rec.dateIso;
      if (!periodEnd || rec.dateIso > periodEnd) periodEnd = rec.dateIso;
    }
  }

  const newTotalValue = roundCurrency(
    newRecords.reduce((acc, rec) => acc + rec.totalValue, 0)
  );

  const hasCostColumn = mapping.has('costTotal') || mapping.has('costUnit');
  const hasProfitColumn = mapping.has('profitValue');
  const hasDiscountColumn = mapping.has('discountValue');
  const hasTaxColumn = mapping.has('taxValue');

  const missingSellerCount = parsedRecords.filter(
    (rec) => isMissingProductSellerValue(rec.consultant)
  ).length;

  return {
    category,
    detectedKind: detection.kind,
    detectedKindReason: detection.reason,
    fileName,
    periodStart,
    periodEnd,
    validCount: parsedRecords.length,
    newCount: newRecords.length,
    duplicateCount,
    internalDuplicateCount,
    missingSellerCount,
    skippedGroupRows,
    skippedSummaryRows,
    skippedEmptyRows,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
    totalValue: roundCurrency(totalValue),
    totalUnits: roundQuantity(totalUnits),
    newTotalValue,
    hasCostColumn,
    hasProfitColumn,
    hasDiscountColumn,
    hasTaxColumn,
    totalCost: costCount > 0 ? roundCurrency(costSum) : null,
    totalProfit: profitCount > 0 ? roundCurrency(profitSum) : null,
    totalDiscount: discountCount > 0 ? roundCurrency(discountSum) : null,
    totalTax: taxCount > 0 ? roundCurrency(taxSum) : null,
    detectedColumns,
    missingSuggestedColumns,
    ignoredClientColumn,
    issues: issues.slice(0, 120),
    parsedRecords,
    mergedRecords,
    newRecords,
    sampleRecords: parsedRecords.slice(0, 8),
  };
}

/**
 * Lê arquivo .xlsx, .xls ou .csv em matriz 2D preservando valores brutos (datas seriais / números).
 */
export async function readSpreadsheetFileToMatrix(file: File): Promise<unknown[][]> {
  const lowerName = file.name.toLowerCase();
  const isCsv = lowerName.endsWith('.csv') || file.type === 'text/csv';

  if (isCsv) {
    const buffer = await file.arrayBuffer();
    const text = decodeCsvBytes(new Uint8Array(buffer));
    return parseCsvText(text);
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    raw: true,
  });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) return [];

  return XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: true,
    blankrows: true,
  }) as unknown[][];
}

export function mergeProductSalesRecords(
  existingRecords: ProductSaleRecord[],
  incomingRecords: ProductSaleRecord[]
): {
  mergedRecords: ProductSaleRecord[];
  addedCount: number;
  duplicateCount: number;
  newRecords: ProductSaleRecord[];
} {
  const seenKeys = new Set(existingRecords.map((r) => r.dedupKey));
  const seenIds = new Set(existingRecords.map((r) => r.id));
  const newRecords: ProductSaleRecord[] = [];
  let duplicateCount = 0;

  for (const rec of incomingRecords) {
    if (seenKeys.has(rec.dedupKey) || seenIds.has(rec.id)) {
      duplicateCount += 1;
      continue;
    }
    seenKeys.add(rec.dedupKey);
    seenIds.add(rec.id);
    newRecords.push(rec);
  }

  const mergedRecords = [...existingRecords, ...newRecords].sort((a, b) => {
    if (a.dateIso !== b.dateIso) return b.dateIso.localeCompare(a.dateIso);
    if (a.consultant !== b.consultant) return a.consultant.localeCompare(b.consultant, 'pt-BR');
    return a.id.localeCompare(b.id);
  });

  return {
    mergedRecords,
    addedCount: newRecords.length,
    duplicateCount,
    newRecords,
  };
}

export interface FilterProductSalesOptions {
  category?: ProductCategoryFilter;
  dataInicial?: string;
  dataFinal?: string;
  consultor?: string;
  consultantScope?: ConsultantScopeState;
}

export function isRealTireDescription(description: string): boolean { const d = description.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); if (/repara|kit|oleo|graxa|limpa|aditivo|selante|valvula|camara/.test(d)) return false; return /^pneu/.test(d) || /\d{2,3}\/\d{2,3}[- ]?\d{2}/.test(d); }
export function filterProductSaleRecords(
  records: ProductSaleRecord[],
  options: FilterProductSalesOptions
): ProductSaleRecord[] {
  const { category, dataInicial, dataFinal, consultor, consultantScope } = options;

  if (consultantScope?.isRestricted && !consultantScope.hasLink) {
    return [];
  }

  const filterConsultorNorm =
    consultor && consultor !== 'TODOS' ? normalizeSearchText(consultor) : '';
  const hasDateRange = Boolean(
    dataInicial && dataFinal && isValidIsoDate(dataInicial) && isValidIsoDate(dataFinal)
  );

  return records.filter((rec) => {
    if (category && category !== 'TODAS' && rec.category !== category) {
      return false;
    }

    if (hasDateRange && rec.dateIso) {
      if (rec.dateIso < dataInicial! || rec.dateIso > dataFinal!) {
        return false;
      }
    }

    const sellerNorm = normalizeSellerName(cleanText(rec.consultant));
    const hasSeller = Boolean(sellerNorm);

    if (consultantScope?.isRestricted) {
      // Registros sem vendedor ("" / "null" / "-") nunca pertencem ao consultor logado
      if (!hasSeller || !doesValueMatchConsultantAliases(sellerNorm, consultantScope.normalizedAliases)) {
        return false;
      }
    }

    if (filterConsultorNorm) {
      if (filterConsultorNorm === normalizeSearchText(PRODUCT_MISSING_SELLER_LABEL)) {
        if (hasSeller) return false;
      } else if (!hasSeller || normalizeSearchText(sellerNorm) !== filterConsultorNorm) {
        return false;
      }
    }

    if (rec.category === "pneus" && isRealTireDescription(rec.description) == false) return false;
    return true;
  });
}

export function computeProductCategorySummaries(
  allStates: Record<ProductSaleCategoryKey, ProductSalesCategoryState>,
  options: Omit<FilterProductSalesOptions, 'category'>
): ProductCategorySummaryCard[] {
  return PRODUCT_SALE_CATEGORY_KEYS.map((key) => {
    const meta = PRODUCT_CATEGORY_META[key];
    const state = allStates[key];
    const filtered = filterProductSaleRecords(state?.records || [], {
      ...options,
      category: key,
    });

    let totalValue = 0;
    let totalUnits = 0;
    const sellers = new Set<string>();
    let periodStart: string | null = null;
    let periodEnd: string | null = null;

    for (const rec of filtered) {
      totalValue += rec.totalValue;
      totalUnits += rec.quantity;
      const cleanSeller = normalizeSellerName(cleanText(rec.consultant));
      if (cleanSeller) sellers.add(cleanSeller);
      if (rec.dateIso) {
        if (!periodStart || rec.dateIso < periodStart) periodStart = rec.dateIso;
        if (!periodEnd || rec.dateIso > periodEnd) periodEnd = rec.dateIso;
      }
    }

    return {
      category: key,
      label: meta.label,
      shortLabel: meta.shortLabel,
      totalValue: roundCurrency(totalValue),
      totalUnits: roundQuantity(totalUnits),
      rowCount: filtered.length,
      consultorCount: sellers.size,
      lastImportedAt: state?.lastImportedAt || null,
      periodStart,
      periodEnd,
    };
  });
}

export interface ProductCategoryDetailItem {
  key: string;
  productCode: string;
  description: string;
  quantity: number;
  totalValue: number;
  rowCount: number;
}

export interface ProductCategoryDetailResult {
  category: ProductSaleCategoryKey;
  label: string;
  items: ProductCategoryDetailItem[];
  totalQuantity: number;
  totalValue: number;
  totalRows: number;
}

/**
 * Agrupa os itens vendidos de uma categoria específica por código + descrição,
 * somando quantidade e valor no período/consultor/escopo filtrados.
 * O total geral é somado a partir dos valores brutos para bater centavo a centavo com o card.
 */
export function buildProductCategoryDetailItems(
  records: ProductSaleRecord[],
  options: FilterProductSalesOptions & { category: ProductSaleCategoryKey }
): ProductCategoryDetailResult {
  const { category } = options;
  const filtered = filterProductSaleRecords(records, {
    ...options,
    category,
  });

  const grouped = new Map<
    string,
    {
      key: string;
      productCode: string;
      description: string;
      rawQty: number;
      rawValue: number;
      rowCount: number;
    }
  >();

  let rawTotalQty = 0;
  let rawTotalValue = 0;

  for (const rec of filtered) {
    const code = cleanText(rec.productCode);
    const desc = cleanText(rec.description) || code;
    const key = `${normalizeSearchText(code)}||${normalizeSearchText(desc)}`;
    const existing = grouped.get(key);
    const qty = Number.isFinite(rec.quantity) ? rec.quantity : 0;
    const val = Number.isFinite(rec.totalValue) ? rec.totalValue : 0;

    rawTotalQty += qty;
    rawTotalValue += val;

    if (existing) {
      existing.rawQty += qty;
      existing.rawValue += val;
      existing.rowCount += 1;
      if (!existing.productCode && code) existing.productCode = code;
      if (!existing.description && desc) existing.description = desc;
    } else {
      grouped.set(key, {
        key,
        productCode: code,
        description: desc || '—',
        rawQty: qty,
        rawValue: val,
        rowCount: 1,
      });
    }
  }

  const items: ProductCategoryDetailItem[] = Array.from(grouped.values())
    .map((entry) => ({
      key: entry.key,
      productCode: entry.productCode,
      description: entry.description,
      quantity: roundQuantity(entry.rawQty),
      totalValue: roundCurrency(entry.rawValue),
      rowCount: entry.rowCount,
    }))
    .sort((a, b) => {
      if (b.totalValue !== a.totalValue) return b.totalValue - a.totalValue;
      if (b.quantity !== a.quantity) return b.quantity - a.quantity;
      return a.description.localeCompare(b.description, 'pt-BR');
    });

  return {
    category,
    label: getProductCategoryLabel(category),
    items,
    totalQuantity: roundQuantity(rawTotalQty),
    totalValue: roundCurrency(rawTotalValue),
    totalRows: filtered.length,
  };
}

export function buildProductMixMercadorias(
  records: ProductSaleRecord[],
  selectedCategory: ProductCategoryFilter = 'TODAS'
): MixMercadoriaItem[] {
  const buckets = new Map<
    ProductSaleCategoryKey,
    { valor: number; unidades: number }
  >();
  for (const key of CONSOLIDATED_MIX_ORDER) {
    buckets.set(key, { valor: 0, unidades: 0 });
  }

  for (const rec of records) {
    const b = buckets.get(rec.category);
    if (!b) continue;
    b.valor += rec.totalValue;
    b.unidades += rec.quantity;
  }

  const keysToReturn =
    selectedCategory === 'TODAS' ? CONSOLIDATED_MIX_ORDER : [selectedCategory];

  return keysToReturn.map((key) => {
    const meta = PRODUCT_CATEGORY_META[key];
    const b = buckets.get(key) || { valor: 0, unidades: 0 };
    return {
      key: meta.mixKey,
      label: getMixCategoryDisplayLabel(key),
      valor: roundCurrency(b.valor),
      unidades: roundQuantity(b.unidades),
    };
  });
}

/**
 * Mapeia uma string de categoria de item vindo da O.S. para uma das 4 categorias do Mix.
 * Retorna null para Peças, Boutique, Lubrificantes e Não Classificado (excluídos do Mix).
 */
export function mapOsMixCategoryToConsolidated(
  rawKeyOrLabel: string
): ProductSaleCategoryKey | null {
  const norm = normalizeSearchText(rawKeyOrLabel);
  if (!norm) return null;
  if (
    norm === 'acessorios_originais' ||
    norm === 'acessorios_nao_originais' ||
    norm === 'acessorios' ||
    norm.includes('acessorio') ||
    norm.includes('honda store')
  ) {
    return 'acessorios_honda_store';
  }
  if (norm === 'staff' || norm.includes('staff')) {
    return 'staff';
  }
  if (
    norm === 'pro_honda' ||
    norm.includes('pro honda') ||
    norm.includes('prohonda')
  ) {
    return 'pro_honda';
  }
  if (norm === 'pneus' || norm.includes('pneu')) {
    return 'pneus';
  }
  // Exclui explicitamente: pecas, boutique, lubrificantes, nao_classificado
  return null;
}

/**
 * Consolida o Mix de Mercadorias com EXATAMENTE 4 categorias:
 * 1) Acessórios (acessorios_originais + acessorios_nao_originais + relatório Acessórios/Honda Store)
 * 2) Staff
 * 3) Pro Honda
 * 4) Pneus
 *
 * REGRA DE DEDUPLICAÇÃO (sem dupla contagem com O.S.):
 * - Para cada uma das 4 categorias, se existir pelo menos 1 registro importado no relatório de
 *   produtos (no filtro atual de período/consultor/permissão), a fonte é EXCLUSIVAMENTE o
 *   relatório importado — os valores de O.S. daquela categoria NÃO são somados em cima.
 * - Caso o relatório importado da categoria ainda esteja vazio no filtro atual, usa-se fallback
 *   da O.S. (ex.: em Acessórios, soma acessorios_originais + acessorios_nao_originais).
 */
export function buildConsolidatedMixMercadorias(params: {
  productRecords: ProductSaleRecord[];
  osMixMercadorias?: MixMercadoriaItem[];
  selectedCategory?: ProductCategoryFilter;
}): ConsolidatedMixItem[] {
  const { productRecords, osMixMercadorias = [], selectedCategory = 'TODAS' } = params;

  const productBuckets = new Map<
    ProductSaleCategoryKey,
    { valor: number; unidades: number; count: number }
  >();
  for (const key of CONSOLIDATED_MIX_ORDER) {
    productBuckets.set(key, { valor: 0, unidades: 0, count: 0 });
  }
  for (const rec of productRecords) {
    const b = productBuckets.get(rec.category);
    if (!b) continue;
    b.valor += rec.totalValue;
    b.unidades += rec.quantity;
    b.count += 1;
  }

  // Fallback da O.S. mapeado somente para as 4 categorias permitidas
  // Acessórios soma acessorios_originais + acessorios_nao_originais
  const osBuckets = new Map<
    ProductSaleCategoryKey,
    { valor: number; unidades: number }
  >();
  for (const key of CONSOLIDATED_MIX_ORDER) {
    osBuckets.set(key, { valor: 0, unidades: 0 });
  }
  for (const item of osMixMercadorias) {
    const target =
      mapOsMixCategoryToConsolidated(item.key) || mapOsMixCategoryToConsolidated(item.label);
    if (!target) continue;
    const b = osBuckets.get(target)!;
    b.valor += Number(item.valor || 0);
    b.unidades += Number(item.unidades || 0);
  }

  const keysToReturn =
    selectedCategory === 'TODAS' ? CONSOLIDATED_MIX_ORDER : [selectedCategory];

  return keysToReturn.map((category) => {
    const meta = PRODUCT_CATEGORY_META[category];
    const prod = productBuckets.get(category) || { valor: 0, unidades: 0, count: 0 };
    const os = osBuckets.get(category) || { valor: 0, unidades: 0 };

    if (prod.count > 0) {
      return {
        category,
        key: meta.mixKey,
        label: getMixCategoryDisplayLabel(category),
        valor: roundCurrency(prod.valor),
        unidades: roundQuantity(prod.unidades),
        source: 'produtos_importados',
      };
    }

    if (os.valor > 0 || os.unidades > 0) {
      return {
        category,
        key: meta.mixKey,
        label: getMixCategoryDisplayLabel(category),
        valor: roundCurrency(os.valor),
        unidades: roundQuantity(os.unidades),
        source: 'os_fallback',
      };
    }

    return {
      category,
      key: meta.mixKey,
      label: getMixCategoryDisplayLabel(category),
      valor: 0,
      unidades: 0,
      source: 'sem_dados',
    };
  });
}

export function buildProductTopProdutos(
  records: ProductSaleRecord[],
  limitCount = 25
): TopProdutoRow[] {
  const map = new Map<
    string,
    {
      produto: string;
      categoria: string;
      quantidade: number;
      faturamento: number;
    }
  >();

  for (const rec of records) {
    const catLabel = getMixCategoryDisplayLabel(rec.category);
    const displayLabel = rec.productCode
      ? rec.description && rec.description !== rec.productCode
        ? `${rec.productCode} — ${rec.description}`
        : rec.productCode
      : rec.description || 'Produto sem descrição';
    const key = `${rec.category}|${normalizeSearchText(rec.productCode || rec.description)}`;

    const existing = map.get(key);
    if (existing) {
      existing.quantidade += rec.quantity;
      existing.faturamento += rec.totalValue;
    } else {
      map.set(key, {
        produto: displayLabel,
        categoria: catLabel,
        quantidade: rec.quantity,
        faturamento: rec.totalValue,
      });
    }
  }

  return Array.from(map.values())
    .map((item) => ({
      produto: item.produto,
      categoria: item.categoria,
      quantidade: roundQuantity(item.quantidade),
      faturamento: roundCurrency(item.faturamento),
    }))
    .sort((a, b) => b.faturamento - a.faturamento || b.quantidade - a.quantidade)
    .slice(0, limitCount);
}

/**
 * Top Produtos consolidado exclusivamente com as 4 categorias permitidas
 * (Acessórios, Staff, Pro Honda, Pneus).
 * Aplica a mesma regra de deduplicação do Mix: categorias que têm relatório importado
 * usam EXCLUSIVAMENTE o relatório importado (nunca somam itens da O.S. da mesma categoria).
 */
export function buildConsolidatedTopProdutos(params: {
  productRecords: ProductSaleRecord[];
  osTopProdutos?: TopProdutoRow[];
  selectedCategory?: ProductCategoryFilter;
  limitCount?: number;
}): {
  rows: TopProdutoRow[];
  source: 'produtos_importados' | 'os_fallback' | 'misto' | 'sem_dados';
} {
  const {
    productRecords,
    osTopProdutos = [],
    selectedCategory = 'TODAS',
    limitCount = 30,
  } = params;

  const coveredCategories = new Set<ProductSaleCategoryKey>();
  for (const rec of productRecords) {
    coveredCategories.add(rec.category);
  }

  const fromProducts = buildProductTopProdutos(productRecords, limitCount * 2);

  // Fallback de O.S. apenas para categorias permitidas que NÃO possuem relatório importado
  const allowedOsRows: TopProdutoRow[] = [];
  for (const row of osTopProdutos) {
    const mapped = mapOsMixCategoryToConsolidated(row.categoria);
    if (!mapped) continue;
    if (selectedCategory !== 'TODAS' && mapped !== selectedCategory) continue;
    if (coveredCategories.has(mapped)) continue;
    allowedOsRows.push({
      ...row,
      categoria: getMixCategoryDisplayLabel(mapped),
    });
  }

  const combined = [...fromProducts, ...allowedOsRows]
    .sort((a, b) => b.faturamento - a.faturamento || b.quantidade - a.quantidade)
    .slice(0, limitCount);

  const source =
    fromProducts.length > 0 && allowedOsRows.length > 0
      ? 'misto'
      : fromProducts.length > 0
        ? 'produtos_importados'
        : allowedOsRows.length > 0
          ? 'os_fallback'
          : 'sem_dados';

  return { rows: combined, source };
}

/**
 * Calcula rentabilidade por categoria SOMENTE com base em custo/CMV ou lucro confiáveis
 * presentes nos arquivos importados. Nunca inventa percentual nem estima custo.
 */
export function computeProductCategoryProfitability(
  records: ProductSaleRecord[],
  selectedCategory: ProductCategoryFilter = 'TODAS'
): ProductCategoryProfitability[] {
  const keysToCompute =
    selectedCategory === 'TODAS' ? CONSOLIDATED_MIX_ORDER : [selectedCategory];

  return keysToCompute.map((category) => {
    const label = getMixCategoryDisplayLabel(category);
    const catRecords = records.filter((r) => r.category === category);

    let faturamento = 0;
    let costSum = 0;
    let profitSum = 0;
    let discountSum = 0;
    let taxSum = 0;
    let rowsWithCost = 0;
    let rowsWithProfit = 0;
    let rowsWithDiscount = 0;
    let rowsWithTax = 0;
    let profitCoveredRevenue = 0;
    let costCoveredRevenue = 0;

    for (const rec of catRecords) {
      faturamento += rec.totalValue;
      const hasCost =
        rec.costValue !== null && rec.costValue !== undefined && Number.isFinite(rec.costValue);
      const hasProfit =
        rec.profitValue !== null &&
        rec.profitValue !== undefined &&
        Number.isFinite(rec.profitValue);
      const hasDiscount =
        rec.discountValue !== null &&
        rec.discountValue !== undefined &&
        Number.isFinite(rec.discountValue);
      const hasTax =
        rec.taxValue !== null && rec.taxValue !== undefined && Number.isFinite(rec.taxValue);

      if (hasCost) {
        costSum += rec.costValue!;
        rowsWithCost += 1;
        costCoveredRevenue += rec.totalValue;
      }
      if (hasProfit) {
        profitSum += rec.profitValue!;
        rowsWithProfit += 1;
        profitCoveredRevenue += rec.totalValue;
      }
      if (hasDiscount) {
        discountSum += rec.discountValue!;
        rowsWithDiscount += 1;
      }
      if (hasTax) {
        taxSum += rec.taxValue!;
        rowsWithTax += 1;
      }
    }

    const faturamentoRounded = roundCurrency(faturamento);
    const cmv = rowsWithCost > 0 ? roundCurrency(costSum) : null;
    const desconto = rowsWithDiscount > 0 ? roundCurrency(discountSum) : null;
    const imposto = rowsWithTax > 0 ? roundCurrency(taxSum) : null;

    if (catRecords.length === 0) {
      return {
        category,
        label,
        faturamento: 0,
        cmv: null,
        lucro: null,
        desconto: null,
        imposto: null,
        rentabilidadePercent: null,
        status: 'indisponivel',
        rowCount: 0,
        rowsWithCost: 0,
        rowsWithProfit: 0,
        rowsWithDiscount: 0,
        rowsWithTax: 0,
        isPartial: false,
        coveredRevenue: 0,
        detailNote: 'Sem registros importados no filtro atual.',
      };
    }

    if (rowsWithProfit > 0) {
      const lucro = roundCurrency(profitSum);
      const baseRev = roundCurrency(profitCoveredRevenue);
      const isPartial = rowsWithProfit < catRecords.length;
      const pct = baseRev > 0 ? roundCurrency((lucro / baseRev) * 100) : null;
      return {
        category,
        label,
        faturamento: faturamentoRounded,
        cmv,
        lucro,
        desconto,
        imposto,
        rentabilidadePercent: pct,
        status: 'lucro_informado',
        rowCount: catRecords.length,
        rowsWithCost,
        rowsWithProfit,
        rowsWithDiscount,
        rowsWithTax,
        isPartial,
        coveredRevenue: baseRev,
        detailNote: isPartial
          ? `Lucro informado em ${rowsWithProfit}/${catRecords.length} linhas.`
          : 'Lucro informado no arquivo.',
      };
    }

    if (rowsWithCost > 0) {
      const baseRev = roundCurrency(costCoveredRevenue);
      const lucro = roundCurrency(baseRev - costSum);
      const isPartial = rowsWithCost < catRecords.length;
      const pct = baseRev > 0 ? roundCurrency((lucro / baseRev) * 100) : null;
      const extras: string[] = [];
      if (desconto !== null) extras.push('desconto listado à parte');
      if (imposto !== null) extras.push('imposto listado à parte');
      return {
        category,
        label,
        faturamento: faturamentoRounded,
        cmv,
        lucro,
        desconto,
        imposto,
        rentabilidadePercent: pct,
        status: 'calculado_cmv',
        rowCount: catRecords.length,
        rowsWithCost,
        rowsWithProfit: 0,
        rowsWithDiscount,
        rowsWithTax,
        isPartial,
        coveredRevenue: baseRev,
        detailNote: isPartial
          ? `Faturamento − CMV em ${rowsWithCost}/${catRecords.length} linhas${extras.length ? ` (${extras.join(', ')})` : ''}.`
          : `Faturamento − CMV informado${extras.length ? ` (${extras.join(', ')})` : ''}.`,
      };
    }

    return {
      category,
      label,
      faturamento: faturamentoRounded,
      cmv: null,
      lucro: null,
      desconto,
      imposto,
      rentabilidadePercent: null,
      status: 'indisponivel',
      rowCount: catRecords.length,
      rowsWithCost: 0,
      rowsWithProfit: 0,
      rowsWithDiscount,
      rowsWithTax,
      isPartial: false,
      coveredRevenue: 0,
      detailNote: 'Indisponível: arquivo sem coluna de custo/CMV ou lucro.',
    };
  });
}

export function extractDistinctProductConsultores(
  allStates: Record<ProductSaleCategoryKey, ProductSalesCategoryState>,
  consultantScope?: ConsultantScopeState
): string[] {
  if (consultantScope?.isRestricted && !consultantScope.hasLink) {
    return [];
  }
  const set = new Set<string>();
  let hasMissingSeller = false;
  for (const key of PRODUCT_SALE_CATEGORY_KEYS) {
    const state = allStates[key];
    for (const rec of state?.records || []) {
      const cleanSeller = normalizeSellerName(cleanText(rec.consultant));
      if (!cleanSeller) {
        if (!consultantScope?.isRestricted) {
          hasMissingSeller = true;
        }
        continue;
      }
      if (
        consultantScope?.isRestricted &&
        !doesValueMatchConsultantAliases(cleanSeller, consultantScope.normalizedAliases)
      ) {
        continue;
      }
      set.add(cleanSeller);
    }
  }
  const sorted = Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (hasMissingSeller && !consultantScope?.isRestricted) {
    sorted.push(PRODUCT_MISSING_SELLER_LABEL);
  }
  return sorted;
}

export interface ProductCategoryCoverageSummary {
  category: ProductSaleCategoryKey;
  label: string;
  todayIso: string;
  lastCoveredDate: string | null;
  firstCoveredDate: string | null;
  coveredRanges: ProductImportCoverageRange[];
  missingRanges: ProductImportCoverageRange[];
  missingBusinessDays: string[];
  isUpToDate: boolean;
  hasAnyCoverage: boolean;
  historyCount: number;
  lastFileName: string | null;
  lastImportedAt: string | null;
  rowCount: number;
  totalValue: number;
}

/**
 * Calcula cobertura de importação independente por categoria (sem misturar com cobertura de OS).
 */
export function computeProductCategoryCoverage(
  state: ProductSalesCategoryState,
  todayIso?: string
): ProductCategoryCoverageSummary {
  const safeToday =
    todayIso && isValidIsoDate(todayIso) ? todayIso : getTodayIsoSaoPaulo();
  const explicitRanges = mergeCoverageRanges(state.coveredRanges || []);

  // Também considera as datas reais presentes nos registros caso ranges estejam vazios
  const recordRange = (() => {
    let min = '';
    let max = '';
    for (const rec of state.records || []) {
      if (!rec.dateIso || !isValidIsoDate(rec.dateIso)) continue;
      if (!min || rec.dateIso < min) min = rec.dateIso;
      if (!max || rec.dateIso > max) max = rec.dateIso;
    }
    return min && max ? { start: min, end: max } : null;
  })();

  const effectiveRanges =
    explicitRanges.length > 0
      ? explicitRanges
      : recordRange
        ? [recordRange]
        : [];

  const firstCoveredDate = effectiveRanges.length > 0 ? effectiveRanges[0].start : null;
  const lastCoveredDate =
    effectiveRanges.length > 0 ? effectiveRanges[effectiveRanges.length - 1].end : null;

  const missingBusinessDays: string[] = [];
  if (firstCoveredDate) {
    let cursor = firstCoveredDate;
    while (cursor <= safeToday) {
      if (isBusinessDay5x2(cursor) && !isDateCoveredByRanges(cursor, effectiveRanges)) {
        missingBusinessDays.push(cursor);
      }
      cursor = addCalendarDaysIso(cursor, 1);
    }
  }

  const missingRanges = groupMissingBusinessDaysIntoRanges(missingBusinessDays);
  const totalValue = roundCurrency(
    (state.records || []).reduce((acc, rec) => acc + rec.totalValue, 0)
  );

  return {
    category: state.category,
    label: getProductCategoryLabel(state.category),
    todayIso: safeToday,
    lastCoveredDate,
    firstCoveredDate,
    coveredRanges: effectiveRanges,
    missingRanges,
    missingBusinessDays,
    isUpToDate: effectiveRanges.length > 0 && missingBusinessDays.length === 0,
    hasAnyCoverage: effectiveRanges.length > 0,
    historyCount: (state.importHistory || []).length,
    lastFileName: state.lastFileName || null,
    lastImportedAt: state.lastImportedAt || null,
    rowCount: (state.records || []).length,
    totalValue,
  };
}

export function formatProductCoverageRangeBR(range: ProductImportCoverageRange): string {
  return formatCoverageRangeBR(range);
}

export function formatProductIsoDateBR(iso: string | null | undefined): string {
  return formatIsoDateBR(iso);
}

/**
 * Compactação de registros de vendas de produtos em tuplas JSON para chunks Firestore.
 */
export interface PackedProductChunk {
  chunkIndex: number;
  v: number;
  rows: string[];
  rowCount: number;
  contentHash: string;
}

export const PRODUCT_CHUNK_MAX_ROWS = 800;
export const PRODUCT_CHUNK_FORMAT_VERSION = 2;

function decodeOptionalMoney(raw: unknown): number | null {
  if (raw === '' || raw === null || raw === undefined) return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

export function encodeProductRecordTuple(rec: ProductSaleRecord): string {
  return JSON.stringify([
    rec.id,
    rec.dedupKey,
    rec.dateIso,
    rec.consultant,
    rec.productCode,
    rec.description,
    rec.quantity,
    rec.unitPrice === null ? '' : rec.unitPrice,
    rec.totalValue,
    rec.movementType,
    rec.documentNumber,
    rec.sourceFileName || '',
    rec.costValue === null || rec.costValue === undefined ? '' : rec.costValue,
    rec.profitValue === null || rec.profitValue === undefined ? '' : rec.profitValue,
    rec.discountValue === null || rec.discountValue === undefined ? '' : rec.discountValue,
    rec.taxValue === null || rec.taxValue === undefined ? '' : rec.taxValue,
  ]);
}

export function decodeProductRecordTuple(
  raw: string,
  category: ProductSaleCategoryKey
): ProductSaleRecord | null {
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || arr.length < 9) return null;
    return {
      id: String(arr[0] || ''),
      dedupKey: String(arr[1] || ''),
      category,
      dateIso: String(arr[2] || ''),
      consultant: normalizeProductSellerValue(arr[3]),
      productCode: String(arr[4] || ''),
      description: String(arr[5] || ''),
      quantity: Number.isFinite(Number(arr[6])) ? Number(arr[6]) : 0,
      unitPrice: decodeOptionalMoney(arr[7]),
      totalValue: Number.isFinite(Number(arr[8])) ? Number(arr[8]) : 0,
      movementType: String(arr[9] || ''),
      documentNumber: String(arr[10] || ''),
      sourceFileName: String(arr[11] || '') || undefined,
      // Compatível com tuplas v1 (12 posições) — ausentes permanecem null
      costValue: arr.length >= 13 ? decodeOptionalMoney(arr[12]) : null,
      profitValue: arr.length >= 14 ? decodeOptionalMoney(arr[13]) : null,
      discountValue: arr.length >= 15 ? decodeOptionalMoney(arr[14]) : null,
      taxValue: arr.length >= 16 ? decodeOptionalMoney(arr[15]) : null,
    };
  } catch {
    return null;
  }
}

export function packProductRecordsIntoChunks(
  records: ProductSaleRecord[],
  maxRows = PRODUCT_CHUNK_MAX_ROWS
): PackedProductChunk[] {
  if (records.length === 0) return [];
  const chunks: PackedProductChunk[] = [];
  for (let i = 0; i < records.length; i += maxRows) {
    const slice = records.slice(i, i + maxRows);
    const rows = slice.map(encodeProductRecordTuple);
    const contentHash = fnv1aHash64(`${PRODUCT_CHUNK_FORMAT_VERSION}|${rows.join('\n')}`);
    chunks.push({
      chunkIndex: chunks.length,
      v: PRODUCT_CHUNK_FORMAT_VERSION,
      rows,
      rowCount: rows.length,
      contentHash,
    });
  }
  return chunks;
}

export function sanitizeProductImportHistory(
  raw: unknown,
  fallbackCategory: ProductSaleCategoryKey
): ProductImportHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ProductImportHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const periodStart = typeof obj.periodStart === 'string' ? obj.periodStart.trim() : '';
    const periodEnd = typeof obj.periodEnd === 'string' ? obj.periodEnd.trim() : '';
    const importedAt = typeof obj.importedAt === 'string' ? obj.importedAt.trim() : '';
    if (!isValidIsoDate(periodStart) || !isValidIsoDate(periodEnd) || !importedAt) continue;
    const category = isValidProductSaleCategory(obj.category) ? obj.category : fallbackCategory;
    out.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id.slice(0, 80) : `ph-${Date.now()}`,
      category,
      periodStart: periodStart <= periodEnd ? periodStart : periodEnd,
      periodEnd: periodStart <= periodEnd ? periodEnd : periodStart,
      importedAt: importedAt.slice(0, 40),
      fileName: typeof obj.fileName === 'string' && obj.fileName ? obj.fileName.slice(0, 255) : 'planilha.xlsx',
      rowCount: Math.max(0, Math.round(Number(obj.rowCount || 0))),
      addedCount: Math.max(0, Math.round(Number(obj.addedCount || 0))),
      duplicateCount: Math.max(0, Math.round(Number(obj.duplicateCount || 0))),
      totalValue: roundCurrency(Number(obj.totalValue || 0)),
      totalUnits: roundQuantity(Number(obj.totalUnits || 0)),
      importedByName: typeof obj.importedByName === 'string' && obj.importedByName ? obj.importedByName.slice(0, 120) : 'Usuário',
      ...(typeof obj.importedByEmail === 'string' && obj.importedByEmail
        ? { importedByEmail: obj.importedByEmail.trim().toLowerCase().slice(0, 180) }
        : {}),
    });
  }
  return out.sort((a, b) => b.importedAt.localeCompare(a.importedAt)).slice(0, 30);
}
