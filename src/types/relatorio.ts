export type MixCategoryKey =
  | 'pecas'
  | 'boutique'
  | 'acessorios_originais'
  | 'acessorios_nao_originais'
  | 'pneus'
  | 'staff'
  | 'lubrificantes'
  | 'nao_classificado';

export interface RelatorioFilters {
  mes: string; // 'YYYY-MM' ou 'ALL'
  dataInicial: string; // 'YYYY-MM-DD'
  dataFinal: string; // 'YYYY-MM-DD'
  consultor: string; // 'TODOS' ou nome
  tecnico: string; // 'TODOS' ou nome
  tipoOs: string; // 'TODOS' ou tipo
}

export interface RelatorioSummaryCards {
  vendasGerais: number;
  vendasMaoDeObra: number;
  vendasMercadorias: number;
  passagens: number;
  ticketPorPassagem: number;
  revisoes: number; servicos?: number;
}

export interface MixMercadoriaItem {
  key: MixCategoryKey;
  label: string;
  valor: number;
  unidades: number;
}

export interface DailyMetricPoint {
  dateIso: string; // 'YYYY-MM-DD'
  label: string; // 'DD/MM'
  faturamento: number;
  passagens: number;
}

export interface PerformancePersonRow {
  nome: string;
  passagens: number;
  vendas: number;
  maoDeObra: number; servico?: number; revisao?: number;
  mercadorias: number;
}

export interface TopProdutoRow {
  produto: string;
  categoria: string;
  quantidade: number;
  faturamento: number;
}

export interface RentabilidadePecas {
  faturamentoPecas: number;
  cmvPecas: number;
  lucroPecas: number;
  rentabilidadePercent: number;
}

export interface RelatorioFilterOptions {
  consultores: string[];
  tecnicos: string[];
  tiposOs: string[];
}

export interface RelatorioPayload {
  summary: RelatorioSummaryCards;
  mixMercadorias: MixMercadoriaItem[];
  serieDiaria: DailyMetricPoint[];
  performanceConsultor: PerformancePersonRow[];
  performanceTecnico: PerformancePersonRow[];
  topProdutos: TopProdutoRow[];
  rentabilidadePecas: RentabilidadePecas;
  filterOptions: RelatorioFilterOptions;
  lastUpdatedAt: string; // ISO string
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
}

export type ProductSaleCategoryKey =
  | 'staff'
  | 'pneus'
  | 'pro_honda'
  | 'acessorios_honda_store';

export type ProductCategoryFilter = 'TODAS' | ProductSaleCategoryKey;

export type DetectedReportKind = 'os' | 'produtos' | 'indefinido';

export interface ProductSaleRecord {
  id: string;
  dedupKey: string;
  category: ProductSaleCategoryKey;
  dateIso: string; // YYYY-MM-DD (data de emissão)
  consultant: string; // consultor / vendedor (inclusive herdado de cabeçalho de grupo)
  productCode: string; // opcional
  description: string; // descrição / produto
  quantity: number;
  unitPrice: number | null; // opcional
  totalValue: number;
  costValue?: number | null; // opcional (CMV / custo total da linha quando informado)
  profitValue?: number | null; // opcional (lucro em R$ informado pelo arquivo/Microwork)
  discountValue?: number | null; // opcional (desconto em R$ informado)
  taxValue?: number | null; // opcional (imposto/tributos em R$ informado)
  movementType: string; // opcional (ex.: Venda, Devolução)
  documentNumber: string; // opcional (NF, pedido, documento)
  sourceFileName?: string;
}

export interface ProductImportRowIssue {
  rowNumber: number; // 1-indexed na planilha
  severity: 'error' | 'warning';
  message: string;
  rawSnippet?: string;
}

export interface ProductImportCoverageRange {
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
}

export interface ProductImportHistoryEntry {
  id: string;
  category: ProductSaleCategoryKey;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  importedAt: string; // ISO datetime
  fileName: string;
  rowCount: number;
  addedCount: number;
  duplicateCount: number;
  totalValue: number;
  totalUnits: number;
  importedByName: string;
  importedByEmail?: string;
}

export interface ProductSalesCategoryState {
  category: ProductSaleCategoryKey;
  records: ProductSaleRecord[];
  lastImportedAt: string | null;
  lastFileName: string | null;
  updatedAt: string | null;
  importedByUid?: string | null;
  importedByName?: string | null;
  importedByEmail?: string | null;
  chunkHashes?: string[];
  coveredRanges?: ProductImportCoverageRange[];
  importHistory?: ProductImportHistoryEntry[];
  cloudSyncStatus?: 'synced' | 'pending' | 'error' | 'not_authenticated' | 'syncing' | 'local_only';
  cloudSyncError?: string | null;
  isStaleCache?: boolean;
  staleCacheReason?: string | null;
  lastSuccessfulSyncAt?: string | null;
}

export interface ProductImportPreview {
  category: ProductSaleCategoryKey;
  detectedKind: DetectedReportKind;
  detectedKindReason: string;
  fileName: string;
  periodStart: string | null;
  periodEnd: string | null;
  validCount: number;
  newCount: number;
  duplicateCount: number;
  internalDuplicateCount: number;
  missingSellerCount: number;
  skippedGroupRows: number;
  skippedSummaryRows: number;
  skippedEmptyRows: number;
  errorCount: number;
  warningCount: number;
  totalValue: number;
  totalUnits: number;
  newTotalValue: number;
  hasCostColumn?: boolean;
  hasProfitColumn?: boolean;
  hasDiscountColumn?: boolean;
  hasTaxColumn?: boolean;
  totalCost?: number | null;
  totalProfit?: number | null;
  totalDiscount?: number | null;
  totalTax?: number | null;
  detectedColumns: string[];
  missingSuggestedColumns: string[];
  ignoredClientColumn: boolean;
  issues: ProductImportRowIssue[];
  parsedRecords: ProductSaleRecord[];
  mergedRecords: ProductSaleRecord[];
  newRecords: ProductSaleRecord[];
  sampleRecords: ProductSaleRecord[];
}

export interface ProductCategorySummaryCard {
  category: ProductSaleCategoryKey;
  label: string;
  shortLabel: string;
  totalValue: number;
  totalUnits: number;
  rowCount: number;
  consultorCount: number;
  lastImportedAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
}

export interface ConsolidatedMixItem {
  category: ProductSaleCategoryKey;
  key: MixCategoryKey;
  label: 'Acessórios' | 'Staff' | 'Pro Honda' | 'Pneus';
  valor: number;
  unidades: number;
  source: 'produtos_importados' | 'os_fallback' | 'sem_dados';
}

export type ProfitabilityStatus =
  | 'lucro_informado'
  | 'calculado_cmv'
  | 'indisponivel';

export interface ProductCategoryProfitability {
  category: ProductSaleCategoryKey;
  label: 'Acessórios' | 'Staff' | 'Pro Honda' | 'Pneus';
  faturamento: number;
  cmv: number | null;
  lucro: number | null;
  desconto: number | null;
  imposto: number | null;
  rentabilidadePercent: number | null;
  status: ProfitabilityStatus;
  rowCount: number;
  rowsWithCost: number;
  rowsWithProfit: number;
  rowsWithDiscount: number;
  rowsWithTax: number;
  isPartial: boolean;
  coveredRevenue: number;
  detailNote: string;
}


