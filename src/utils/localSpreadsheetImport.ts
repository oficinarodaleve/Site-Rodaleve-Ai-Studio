import { sanitizePlateAndChassi } from './seguradoras.ts';

export type LocalImportTabKey = 'box' | 'relatorio' | 'seguradoras' | 'osAberto';

export type SpreadsheetColumnType = 'text' | 'date' | 'currency';

export interface SpreadsheetColumnDef {
  key: string;
  label: string;
  type: SpreadsheetColumnType;
  aliases: string[];
  alignRight?: boolean;
  minWidthClass?: string;
  optional?: boolean;
}

export interface ImportedSpreadsheetRow {
  id: string;
  dedupKey: string;
  stableKey?: string;
  cells: Record<string, string | number>;
}

export interface ImportReportStats {
  addedCount: number;
  updatedCount: number;
  duplicateCount: number;
  errorCount: number;
  rowsRead?: number;
  rowsKept?: number;
  distinctOsCount?: number;
  totalValue?: number;
  skippedGroupHeaders?: number;
  skippedSummaryRows?: number;
}

export type CloudSyncState =
  | 'synced'
  | 'pending'
  | 'error'
  | 'not_authenticated'
  | 'syncing'
  | 'local_only';

export interface TabImportState {
  tabKey: LocalImportTabKey;
  rows: ImportedSpreadsheetRow[];
  lastImportedAt: string | null;
  lastFileName: string | null;
  updatedAt: string | null;
  importedByUid?: string | null;
  importedByName?: string | null;
  importedByEmail?: string | null;
  cloudSyncStatus?: CloudSyncState;
  cloudSyncError?: string | null;
  lastReport?: ImportReportStats | null;
  chunkHashes?: string[];
  cloudMetaStats?: {
    totalRows: number;
    distinctOsCount: number;
    totalServico: number;
    totalMercadoria: number;
    valorTotal: number;
    fileName?: string | null;
    updatedAt?: string | null;
    lastImportedAt?: string | null;
    importedByName?: string | null;
  } | null;
  /** Data YYYY-MM-DD até a qual a base histórica é considerada coberta ('' quando limpa). */
  baselineCoveredThrough?: string | null;
  /** Intervalos YYYY-MM-DD confirmados nas importações desta aba. */
  coveredRanges?: Array<{ start: string; end: string }>;
  /** Histórico recente de metadados de importação registrados na nuvem. */
  importHistory?: Array<{
    id: string;
    tabKey: LocalImportTabKey;
    periodStart: string;
    periodEnd: string;
    importedAt: string;
    fileName: string;
    rowCount: number;
    distinctOsCount: number;
    totalRowsAfterMerge?: number;
    importedByName: string;
    importedByEmail?: string;
    dateBasis: 'emissao' | 'conclusao';
  }>;
  /** Limites de data por chunk para evitar baixar o histórico inteiro quando não necessário. */
  chunkDateBounds?: Array<{ min: string; max: string }>;
  /** True quando os dados exibidos vieram da última cópia em cache local após erro/cota no Firestore. */
  isStaleCache?: boolean;
  /** Motivo legível da exibição de cópia em cache local (ex.: cota 429). */
  staleCacheReason?: string | null;
  /** Data/hora ISO da última sincronização confirmada com o Firestore. */
  lastSuccessfulSyncAt?: string | null;
  /** True quando apenas uma janela parcial (ex.: últimos 6 meses) foi carregada da nuvem. */
  loadedWindowOnly?: boolean;
  /** Menor data ISO carregada quando `loadedWindowOnly === true`. */
  loadedWindowMinDate?: string | null;
}

export interface ImportSummaryStats {
  totalServico: number;
  totalMercadoria: number;
  valorTotal: number;
  displayedRows: number;
  totalRows: number;
  distinctOsCount: number;
}

export interface SpreadsheetParseProgress {
  phase: 'reading' | 'parsing' | 'merging' | 'uploading' | 'done';
  percent: number;
  processed: number;
  total: number;
  message: string;
  confirmedChunks?: number;
  totalChunks?: number;
  currentChunkNumber?: number;
  retryAttempt?: number;
  maxRetryAttempts?: number;
  lastError?: string | null;
  lastErrorCode?: string | null;
  lastHttpStatus?: number;
}

export type ParseSpreadsheetResult =
  | {
      ok: true;
      rows: ImportedSpreadsheetRow[];
      fileName: string;
      totalParsed: number;
      internalDuplicates: number;
      errorCount: number;
      detectedColumns: string[];
      skippedGroupHeaders?: number;
      skippedSummaryRows?: number;
      hasCompletionDateColumn?: boolean;
    }
  | {
      ok: false;
      error: string;
      missingColumns: string[];
    };

export const BOX_RELATORIO_COLUMNS: SpreadsheetColumnDef[] = [ { key: 'qtdePassagem', label: 'Qtde Passagem', type: 'text', optional: true, alignRight: true, aliases: ['qtde passagem', 'qtd passagem', 'quantidade passagem'] }, { key: 'totalRevisao', label: 'Total Revisao', type: 'currency', optional: true, alignRight: true, aliases: ['total revisao', 'total revisoes', 'valor revisao'] },
  {
    key: 'emissao',
    label: 'Emissão',
    type: 'date',
    minWidthClass: 'min-w-[112px]',
    aliases: ['emissao', 'data emissao', 'data de emissao', 'dt emissao'],
  },
  {
    key: 'situacaoApontamento',
    label: 'Situação Apontamento',
    type: 'text',
    minWidthClass: 'min-w-[165px]',
    aliases: [
      'situacao apontamento',
      'situacao do apontamento',
      'sit apontamento',
      'status apontamento',
      'situacao',
    ],
  },
  {
    key: 'dataConclusao',
    label: 'Data Conclusão',
    type: 'date',
    optional: true,
    minWidthClass: 'min-w-[124px]',
    aliases: [
      'data conclusao',
      'data de conclusao',
      'dt conclusao',
      'conclusao',
      'data aaa conclusao',
      'data fechamento',
      'data de fechamento',
      'dt fechamento',
      'fechamento',
      'data faturamento',
      'data de faturamento',
      'dt faturamento',
      'faturamento',
      'data encerramento',
      'encerramento',
      'data finalizacao',
      'finalizacao',
      'data baixa',
      'baixa',
    ],
  },
  {
    key: 'dataEntrega',
    label: 'Data Entrega',
    type: 'date',
    minWidthClass: 'min-w-[118px]',
    aliases: [
      'data entrega',
      'data de entrega',
      'dt entrega',
      'previsao entrega',
      'data previsao entrega',
      'entrega',
    ],
  },
  {
    key: 'numeroOs',
    label: 'Nº O.S.',
    type: 'text',
    minWidthClass: 'min-w-[96px]',
    aliases: [
      'n os',
      'no os',
      'nro os',
      'num os',
      'numero os',
      'numero da os',
      'os',
      'ordem servico',
      'ordem de servico',
    ],
  },
  {
    key: 'tipoOs',
    label: 'Tipo O.S.',
    type: 'text',
    minWidthClass: 'min-w-[130px]',
    aliases: ['tipo os', 'tipo da os', 'tipo ordem servico', 'tipo'],
  },
  {
    key: 'pessoa',
    label: 'Pessoa',
    type: 'text',
    minWidthClass: 'min-w-[190px]',
    aliases: ['pessoa', 'cliente', 'nome cliente', 'proprietario', 'razao social'],
  },
  {
    key: 'modelo',
    label: 'Modelo',
    type: 'text',
    minWidthClass: 'min-w-[160px]',
    aliases: ['modelo', 'veiculo', 'modelo veiculo', 'moto'],
  },
  {
    key: 'placa',
    label: 'Placa',
    type: 'text',
    minWidthClass: 'min-w-[100px]',
    aliases: [
      'placa',
      'placa veiculo',
      'placaveiculo',
      'placa do veiculo',
      'placas',
      'placa moto',
      'placa da moto',
      'nr placa',
      'nro placa',
      'num placa',
      'numero placa',
      'placa identificacao',
    ],
  },
  {
    key: 'consultor',
    label: 'Consultor', optional: true,
    type: 'text',
    minWidthClass: 'min-w-[155px]',
    aliases: ['consultor', 'consultor tecnico', 'consultor servico', 'recepcionista', 'atendente'],
  },
  {
    key: 'solicitacaoCliente',
    label: 'Solicitação Cliente',
    type: 'text',
    minWidthClass: 'min-w-[230px]',
    aliases: [
      'solicitacao cliente',
      'solicitacao do cliente',
      'solicitacao',
      'reclamacao cliente',
      'observacao cliente',
    ],
  },
  {
    key: 'tecnico',
    label: 'Técnico',
    type: 'text',
    minWidthClass: 'min-w-[150px]',
    aliases: ['tecnico', 'mecanico', 'produtivo', 'executante'],
  },
  {
    key: 'tmoServico',
    label: 'TMO Serviço',
    type: 'text',
    minWidthClass: 'min-w-[108px]',
    alignRight: true,
    aliases: ['tmo servico', 'tmo do servico', 'tmo', 'tempo servico', 'horas tmo'],
  },
  {
    key: 'valorServico',
    label: 'Total Serviço',
    type: 'currency',
    minWidthClass: 'min-w-[126px]',
    alignRight: true,
    aliases: ['valor servico', 'valor do servico', 'vlr servico', 'vl servico', 'total servico'],
  },
  {
    key: 'valorMercadoria',
    label: 'Total Mercadoria',
    type: 'currency',
    minWidthClass: 'min-w-[136px]',
    alignRight: true,
    aliases: [
      'valor mercadoria',
      'valor da mercadoria',
      'vlr mercadoria',
      'vl mercadoria',
      'valor pecas',
      'total mercadoria',
    ],
  },
  {
    key: 'valorTotal',
    label: 'Valor Total',
    type: 'currency',
    minWidthClass: 'min-w-[126px]',
    alignRight: true,
    aliases: ['valor total', 'vlr total', 'vl total', 'total geral', 'total os', 'total'],
  },
];

export const OS_ABERTO_COLUMNS: SpreadsheetColumnDef[] = [
  {
    key: 'situacaoApontamento',
    label: 'Situação',
    type: 'text',
    minWidthClass: 'min-w-[140px]',
    aliases: [
      'situacao',
      'status',
      'situacao apontamento',
      'situacao do apontamento',
      'sit apontamento',
      'status apontamento',
      'situacao os',
      'status os',
    ],
  },
  {
    key: 'emissao',
    label: 'Emissão',
    type: 'date',
    minWidthClass: 'min-w-[112px]',
    aliases: ['emissao', 'data emissao', 'data de emissao', 'dt emissao'],
  },
  {
    key: 'dataEntrega',
    label: 'Entrega',
    type: 'date',
    optional: true,
    minWidthClass: 'min-w-[112px]',
    aliases: [
      'data entrega',
      'data de entrega',
      'dt entrega',
      'entrega',
      'previsao entrega',
      'data previsao entrega',
    ],
  },
  {
    key: 'numeroOs',
    label: 'NºOS',
    type: 'text',
    minWidthClass: 'min-w-[96px]',
    aliases: [
      'n os',
      'no os',
      'nro os',
      'num os',
      'numero os',
      'numero da os',
      'os',
      'ordem servico',
      'ordem de servico',
    ],
  },
  {
    key: 'tipoOs',
    label: 'Tipo',
    type: 'text',
    optional: true,
    minWidthClass: 'min-w-[120px]',
    aliases: ['tipo os', 'tipo o s', 'tipo da os', 'tipo ordem servico', 'tipo'],
  },
  {
    key: 'pessoa',
    label: 'Pessoa',
    type: 'text',
    optional: true,
    minWidthClass: 'min-w-[220px]',
    aliases: ['pessoa', 'cliente', 'nome cliente', 'nome pessoa', 'proprietario', 'razao social'],
  },
  {
    key: 'modelo',
    label: 'Modelo',
    type: 'text',
    optional: true,
    minWidthClass: 'min-w-[160px]',
    aliases: ['modelo', 'veiculo', 'modelo veiculo', 'moto'],
  },
  {
    key: 'placa',
    label: 'Placa',
    type: 'text',
    optional: true,
    minWidthClass: 'min-w-[110px]',
    aliases: [
      'placa',
      'placa veiculo',
      'placaveiculo',
      'placa do veiculo',
      'placas',
      'placa moto',
      'placa da moto',
    ],
  },
  {
    key: 'chassi',
    label: 'Chassi',
    type: 'text',
    optional: true,
    minWidthClass: 'min-w-[170px]',
    aliases: ['chassi', 'chassis', 'vin', 'chassi veiculo', 'nr chassi', 'numero chassi'],
  },
  {
    key: 'solicitacaoCliente',
    label: 'Solicitação',
    type: 'text',
    optional: true,
    minWidthClass: 'min-w-[260px]',
    aliases: ['solicitacao cliente', 'solicitacao do cliente', 'solicitacao', 'reclamacao cliente'],
  },
  {
    key: 'tecnico',
    label: 'Técnico',
    type: 'text',
    optional: true,
    minWidthClass: 'min-w-[170px]',
    aliases: ['tecnico', 'mecanico', 'produtivo', 'executante'],
  },
  {
    key: 'tmoServico',
    label: 'TMO',
    type: 'text',
    optional: true,
    alignRight: true,
    minWidthClass: 'min-w-[108px]',
    aliases: ['tmo servico', 'tmo do servico', 'tmo', 'tempo servico', 'horas tmo'],
  },
  {
    key: 'valorServico',
    label: 'Total Serviço',
    type: 'currency',
    optional: true,
    alignRight: true,
    minWidthClass: 'min-w-[126px]',
    aliases: ['total servico', 'valor servico', 'valor do servico', 'vlr servico', 'vl servico'],
  },
  {
    key: 'valorMercadoria',
    label: 'Mercadoria',
    type: 'currency',
    optional: true,
    alignRight: true,
    minWidthClass: 'min-w-[136px]',
    aliases: [
      'total mercadoria',
      'valor mercadoria',
      'valor da mercadoria',
      'vlr mercadoria',
      'vl mercadoria',
      'mercadoria',
      'valor pecas',
    ],
  },
  {
    key: 'valorTotal',
    label: 'Valor',
    type: 'currency',
    optional: true,
    alignRight: true,
    minWidthClass: 'min-w-[126px]',
    aliases: ['valor total', 'vlr total', 'vl total', 'total geral', 'total os', 'valor', 'total'],
  },
  {
    key: 'consultor',
    label: 'Consultor',
    optional: true,
    type: 'text',
    minWidthClass: 'min-w-[170px]',
    aliases: ['consultor', 'consultora', 'consultor tecnico', 'consultor servico', 'vendedor'],
  },
];

export const SEGURADORAS_COLUMNS: SpreadsheetColumnDef[] = [
  {
    key: 'emissao',
    label: 'Emissão',
    type: 'date',
    minWidthClass: 'min-w-[112px]',
    aliases: ['emissao', 'data emissao', 'data de emissao', 'dt emissao'],
  },
  {
    key: 'numeroOs',
    label: 'Nº O.S.',
    type: 'text',
    minWidthClass: 'min-w-[96px]',
    aliases: [
      'n os',
      'no os',
      'nro os',
      'num os',
      'numero os',
      'numero da os',
      'os',
      'ordem servico',
      'ordem de servico',
    ],
  },
  {
    key: 'pessoa',
    label: 'Pessoa',
    type: 'text',
    minWidthClass: 'min-w-[190px]',
    aliases: [
      'pessoa',
      'nome pessoa',
      'nome da pessoa',
      'cliente',
      'nome cliente',
      'nome do cliente',
      'cliente proprietario',
      'proprietario',
      'tomador',
      'segurado',
      'nome segurado',
    ],
  },
  {
    key: 'seguradora',
    label: 'Seguradora',
    type: 'text',
    minWidthClass: 'min-w-[180px]',
    aliases: [
      'seguradora',
      'associacao',
      'seguradora associacao',
      'associacao seguradora',
      'nome seguradora',
      'empresa seguradora',
      'razao social',
      'convenio',
    ],
  },
  {
    key: 'modelo',
    label: 'Modelo',
    type: 'text',
    minWidthClass: 'min-w-[160px]',
    aliases: ['modelo', 'veiculo', 'modelo veiculo', 'moto'],
  },
  {
    key: 'placa',
    label: 'Placa',
    type: 'text',
    minWidthClass: 'min-w-[100px]',
    aliases: [
      'placa',
      'placa veiculo',
      'placaveiculo',
      'placa do veiculo',
      'placas',
      'placa moto',
      'placa da moto',
      'placa chassi',
      'nr placa',
      'nro placa',
      'num placa',
      'numero placa',
      'placa identificacao',
    ],
  },
  {
    key: 'chassi',
    label: 'Chassi',
    type: 'text',
    minWidthClass: 'min-w-[165px]',
    aliases: ['chassi', 'chassis', 'vin', 'chassi veiculo', 'nr chassi', 'numero chassi'],
  },
  {
    key: 'totalServico',
    label: 'Total Serviço',
    type: 'currency',
    minWidthClass: 'min-w-[126px]',
    alignRight: true,
    aliases: [
      'total servico',
      'total de servico',
      'total servicos',
      'valor servico',
      'vlr servico',
      'vl servico',
    ],
  },
  {
    key: 'totalMercadoria',
    label: 'Total Mercadoria',
    type: 'currency',
    minWidthClass: 'min-w-[136px]',
    alignRight: true,
    aliases: [
      'total mercadoria',
      'total de mercadoria',
      'total mercadorias',
      'valor mercadoria',
      'vlr mercadoria',
      'vl mercadoria',
    ],
  },
  {
    key: 'valorTotal',
    label: 'Valor Total',
    type: 'currency',
    minWidthClass: 'min-w-[126px]',
    alignRight: true,
    aliases: ['valor total', 'vlr total', 'vl total', 'total geral', 'total os', 'total'],
  },
  {
    key: 'situacao',
    label: 'Situação',
    type: 'text',
    minWidthClass: 'min-w-[120px]',
    optional: true,
    aliases: [
      'sit',
      'situac',
      'situacao',
      'situacao os',
      'situacao da os',
      'situacao atual',
      'situacao servico',
      'situacao do servico',
      'situacao atendimento',
      'situacao ordem servico',
      'situacao apontamento',
      'sit os',
      'sit da os',
      'sit apontamento',
      'status',
      'status os',
      'status da os',
      'estado',
      'posicao',
      'andamento',
    ],
  },
  {
    key: 'tipoOs',
    label: 'Tipo O.S.',
    type: 'text',
    minWidthClass: 'min-w-[130px]',
    optional: true,
    aliases: ['tipo os', 'tipo da os', 'tipo ordem servico', 'tipo'],
  },
  {
    key: 'consultor',
    label: 'Consultor',
    type: 'text',
    minWidthClass: 'min-w-[155px]',
    optional: true,
    aliases: ['consultor', 'consultor tecnico', 'consultor servico', 'recepcionista', 'atendente'],
  },
];

export function getColumnsForTab(tabKey: LocalImportTabKey): SpreadsheetColumnDef[] {
  if (tabKey === 'seguradoras') return SEGURADORAS_COLUMNS;
  if (tabKey === 'osAberto') return OS_ABERTO_COLUMNS;
  return BOX_RELATORIO_COLUMNS;
}

export function getTabDisplayName(tabKey: LocalImportTabKey): string {
  if (tabKey === 'box') return 'Box';
  if (tabKey === 'relatorio') return 'Relatórios';
  if (tabKey === 'osAberto') return 'O.S. em Aberto';
  return 'Seguradoras';
}

export function getCurrencyFieldKeys(tabKey: LocalImportTabKey): {
  servicoKey: string;
  mercadoriaKey: string;
  totalKey: string;
} {
  if (tabKey === 'seguradoras') {
    return {
      servicoKey: 'totalServico',
      mercadoriaKey: 'totalMercadoria',
      totalKey: 'valorTotal',
    };
  }
  return {
    servicoKey: 'valorServico',
    mercadoriaKey: 'valorMercadoria',
    totalKey: 'valorTotal',
  };
}

export function createEmptyTabImportState(tabKey: LocalImportTabKey): TabImportState {
  return {
    tabKey,
    rows: [],
    lastImportedAt: null,
    lastFileName: null,
    updatedAt: null,
  };
}

const BRL_CURRENCY_FORMATTER = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrencyBRL(value: number | string | undefined | null): string {
  const num = typeof value === 'number' ? value : parseBrazilianNumber(value);
  return BRL_CURRENCY_FORMATTER.format(Number.isFinite(num) ? num : 0);
}

/**
 * Normaliza texto para comparação sem acentos, minúsculo e sem espaços duplicados.
 */
export function normalizeSearchText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normaliza cabeçalhos tolerando acentos, "Nº"/"No"/"N.", pontos, barras, hifens e espaços.
 */
export function normalizeHeaderKey(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let s = String(raw)
    .replace(/^\uFEFF/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // Trata abreviações comuns de número antes de remover pontuação (ex.: "Nº O.S." -> "no os")
  s = s
    .replace(/\bn[º°ª.]?\s*(?=(o\.?\s*s\.?|ordem))/g, 'n ')
    .replace(/\bno\.?\s+(?=(o\.?\s*s\.?|ordem))/g, 'no ')
    .replace(/\bo\.?\s*s\.?\b/g, 'os')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return s;
}

/**
 * Converte valores numéricos brasileiros (1.234,56), americanos (1234.56) ou números do Excel.
 */
export function parseBrazilianNumber(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? roundCurrency(raw) : 0;
  }
  if (raw === null || raw === undefined) return 0;

  let text = String(raw).trim();
  if (!text || text === '-' || text === '—') return 0;

  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  if (text.startsWith('-')) {
    negative = true;
    text = text.slice(1).trim();
  } else if (text.endsWith('-')) {
    negative = true;
    text = text.slice(0, -1).trim();
  }

  // Remove símbolo de moeda, espaços comuns e não quebráveis
  text = text.replace(/R\$/gi, '').replace(/[\s\u00A0]+/g, '');
  if (!text) return 0;

  const hasComma = text.includes(',');
  const hasDot = text.includes('.');

  let normalized = text;
  if (hasComma && hasDot) {
    // O último separador indica a casa decimal
    if (text.lastIndexOf(',') > text.lastIndexOf('.')) {
      normalized = text.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = text.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaParts = text.split(',');
    if (commaParts.length === 2 && commaParts[1].length <= 4) {
      normalized = text.replace(',', '.');
    } else if (commaParts.length > 2) {
      // Múltiplas vírgulas -> separador de milhar
      normalized = text.replace(/,/g, '');
    } else {
      normalized = text.replace(',', '.');
    }
  } else if (hasDot) {
    const dotParts = text.split('.');
    // "1.234" ou "1.234.567" -> ponto como milhar quando todos os grupos após o primeiro têm 3 dígitos
    if (dotParts.length > 2 && dotParts.slice(1).every((p) => p.length === 3)) {
      normalized = text.replace(/\./g, '');
    } else if (dotParts.length === 2 && dotParts[1].length === 3 && dotParts[0].length <= 3) {
      normalized = text.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return 0;
  return roundCurrency(negative ? -parsed : parsed);
}

function roundCurrency(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2150 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
  );
}

function isRealSpreadsheetTime(hh: number, mm: number, ss = 0): boolean {
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return false;
  if (ss === 0 && ((hh === 0 && mm === 0) || (hh === 12 && mm === 0))) return false;
  return true;
}

function excelSerialToIso(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 100000) return null;
  // Excel epoch: 1899-12-30 (considerando o bug de 1900 do Lotus 1-2-3)
  const utcDays = Math.floor(serial);
  const frac = serial - utcDays;
  const epochMs = Date.UTC(1899, 11, 30);
  const wholeDayMs = epochMs + utcDays * 86_400_000;
  const totalSeconds = Math.round(frac * 86_400);
  const dateObj = new Date(wholeDayMs + totalSeconds * 1000);
  const y = dateObj.getUTCFullYear();
  const m = dateObj.getUTCMonth() + 1;
  const d = dateObj.getUTCDate();
  if (!isValidYmd(y, m, d)) return null;
  const base = `${y}-${pad2(m)}-${pad2(d)}`;
  if (totalSeconds > 0) {
    const hh = dateObj.getUTCHours();
    const mm = dateObj.getUTCMinutes();
    const ss = dateObj.getUTCSeconds();
    if (isRealSpreadsheetTime(hh, mm, ss)) {
      return `${base} ${pad2(hh)}:${pad2(mm)}`;
    }
  }
  return base;
}

/**
 * Normaliza datas vindas do Excel (serial/Date), formato brasileiro (dd/mm/aaaa [hh:mm]) ou ISO.
 * Retorna string canônica `YYYY-MM-DD` (ou `YYYY-MM-DD HH:mm` quando houver hora real; nunca inventa 12:00).
 */
export function normalizeSpreadsheetDate(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    if (!isValidYmd(y, m, d)) return '';
    const base = `${y}-${pad2(m)}-${pad2(d)}`;
    const hh = raw.getHours();
    const mm = raw.getMinutes();
    const ss = raw.getSeconds();
    return isRealSpreadsheetTime(hh, mm, ss) ? `${base} ${pad2(hh)}:${pad2(mm)}` : base;
  }

  if (typeof raw === 'number') {
    return excelSerialToIso(raw) ?? String(raw).trim();
  }

  const trimmed = String(raw).trim();
  if (!trimmed) return '';

  // Serial numérico em string dentro de célula (ex.: "45678" ou "45678.31667")
  if (/^\d{5}(?:[.,]\d+)?$/.test(trimmed)) {
    const serialNum = Number(trimmed.replace(',', '.'));
    const converted = excelSerialToIso(serialNum);
    if (converted) return converted;
  }

  // Formato brasileiro: dd/mm/aaaa [hh:mm[:ss]] ou dd-mm-aaaa
  const brMatch = trimmed.match(
    /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (brMatch) {
    const day = Number(brMatch[1]);
    const month = Number(brMatch[2]);
    let year = Number(brMatch[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (isValidYmd(year, month, day)) {
      const base = `${year}-${pad2(month)}-${pad2(day)}`;
      if (brMatch[4] !== undefined && brMatch[5] !== undefined) {
        const hh = Number(brMatch[4]);
        const mm = Number(brMatch[5]);
        const ss = brMatch[6] !== undefined ? Number(brMatch[6]) : 0;
        if (isRealSpreadsheetTime(hh, mm, ss)) {
          return `${base} ${pad2(hh)}:${pad2(mm)}`;
        }
      }
      return base;
    }
  }

  // Formato ISO: yyyy-mm-dd[T hh:mm[:ss][.ms][Z|±HH:mm]]
  const isoMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/
  );
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (isValidYmd(year, month, day)) {
      const base = `${year}-${pad2(month)}-${pad2(day)}`;
      if (isoMatch[4] !== undefined && isoMatch[5] !== undefined) {
        const hh = Number(isoMatch[4]);
        const mm = Number(isoMatch[5]);
        const ss = isoMatch[6] !== undefined ? Number(isoMatch[6]) : 0;
        if (isRealSpreadsheetTime(hh, mm, ss)) {
          return `${base} ${pad2(hh)}:${pad2(mm)}`;
        }
      }
      return base;
    }
  }

  return trimmed.replace(/\s+/g, ' ');
}

export function formatSpreadsheetDateBR(raw: unknown): string {
  const normalized = normalizeSpreadsheetDate(raw);
  if (!normalized) return '—';
  const m = normalized.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?$/);
  if (!m) return normalized;
  return m[4] ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

function normalizeCellText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/\s+/g, ' ').trim();
}

/**
 * Decodifica bytes de arquivo CSV detectando BOM (UTF-8 / UTF-16) e fazendo fallback
 * de UTF-8 estrito para Windows-1252 / Latin-1.
 */
export function decodeCsvBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    try {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    } catch {
      // fallback abaixo
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1252').decode(bytes);
    } catch {
      return new TextDecoder('iso-8859-1').decode(bytes);
    }
  }
}

export function detectCsvDelimiter(csvText: string): ';' | ',' {
  const sampleLines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim().length > 0)
    .slice(0, 8);

  let semiCount = 0;
  let commaCount = 0;

  for (const line of sampleLines) {
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (!inQuotes) {
        if (ch === ';') semiCount += 1;
        else if (ch === ',') commaCount += 1;
      }
    }
  }

  return semiCount >= commaCount ? ';' : ',';
}

/**
 * Parser CSV RFC 4180 com suporte a delimitadores ";" e ",", aspas escapadas e quebras internas.
 */
export function parseCsvText(csvText: string, explicitDelimiter?: ';' | ','): unknown[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) return [];
  const delimiter = explicitDelimiter ?? detectCsvDelimiter(cleaned);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && currentField.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => String(cell ?? '').trim().length > 0));
}

const STATUS_VALUE_HINT_REGEX =
  /\b(conclu[ií]d[oa]|abert[oa]|em aberto|pendent[ea]|fechad[oa]|encerrad[oa]|finalizad[oa]|entregue|faturad[oa]|cancelad[oa]|aguardando|em andamento)\b/i;

function matchHeaderToColumnIndex(
  headerRow: unknown[],
  columns: SpreadsheetColumnDef[]
): { mapping: Map<string, number>; missing: SpreadsheetColumnDef[] } {
  const normalizedHeaders = headerRow.map((cell) => normalizeHeaderKey(cell));
  const usedIndexes = new Set<number>();
  const mapping = new Map<string, number>();

  // Passo 1: correspondência exata em todas as colunas antes de qualquer fallback por substring
  // Evita que "pessoa" (alias "segurado") capture a coluna "seguradora" antes da coluna "seguradora".
  for (const col of columns) {
    const candidates = [normalizeHeaderKey(col.label), ...col.aliases.map((a) => normalizeHeaderKey(a))];
    const exactIdx = normalizedHeaders.findIndex(
      (h, idx) => !usedIndexes.has(idx) && h.length > 0 && candidates.includes(h)
    );
    if (exactIdx >= 0) {
      usedIndexes.add(exactIdx);
      mapping.set(col.key, exactIdx);
    }
  }

  // Passo 2: fallback por prefixo/contém apenas para colunas ainda não mapeadas
  for (const col of columns) {
    if (mapping.has(col.key)) continue;
    const candidates = [normalizeHeaderKey(col.label), ...col.aliases.map((a) => normalizeHeaderKey(a))];
    const matchedIdx = normalizedHeaders.findIndex((h, idx) => {
      if (usedIndexes.has(idx) || h.length < 3) return false;
      if (
        col.key === 'pessoa' &&
        (h.includes('seguradora') || h.includes('associacao') || h.includes('convenio'))
      ) {
        return false;
      }
      if (
        col.key === 'seguradora' &&
        (h.includes('pessoa') || h.includes('cliente') || h.includes('proprietario') || h.includes('tomador'))
      ) {
        return false;
      }
      if (
        col.key === 'dataConclusao' &&
        (h.includes('emissao') ||
          h.includes('entrega') ||
          h.includes('situacao') ||
          h.includes('status') ||
          h.includes('valor') ||
          h.includes('total') ||
          h.includes('abertura'))
      ) {
        return false;
      }
      if (
        col.key === 'emissao' &&
        (h.includes('conclusao') ||
          h.includes('fechamento') ||
          h.includes('faturamento') ||
          h.includes('entrega'))
      ) {
        return false;
      }
      if (
        col.key === 'dataEntrega' &&
        (h.includes('conclusao') ||
          h.includes('fechamento') ||
          h.includes('faturamento') ||
          h.includes('emissao'))
      ) {
        return false;
      }
      if (
        col.key === 'situacao' &&
        (h === 'sit' ||
          h.startsWith('sit ') ||
          h.startsWith('situac') ||
          h === 'status' ||
          h.startsWith('status '))
      ) {
        return true;
      }
      return candidates.some(
        (cand) => cand.length >= 5 && (h === cand || h.includes(cand))
      );
    });
    if (matchedIdx >= 0) {
      usedIndexes.add(matchedIdx);
      mapping.set(col.key, matchedIdx);
    }
  }

  const missing = columns.filter((col) => !col.optional && !mapping.has(col.key));
  return { mapping, missing };
}

function rowLooksLikeHeaderContinuation(row: unknown[]): boolean {
  const nonEmpty = row.map(normalizeCellText).filter(Boolean);
  if (nonEmpty.length === 0) return false;
  // Se contém data BR ou valor monetário, provavelmente é linha de dados e não continuação de cabeçalho
  return !nonEmpty.some(
    (txt) => /^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(txt) || /^R\$\s*[\d.,]+$/.test(txt)
  );
}

function isLikelyStatusText(val: unknown): boolean {
  const norm = normalizeSearchText(val);
  if (!norm || norm.length > 48) return false;
  return STATUS_VALUE_HINT_REGEX.test(norm);
}

function refineHeaderMappingWithSampleRows(
  nonEmptyRows: unknown[][],
  headerRowIdx: number,
  columns: SpreadsheetColumnDef[],
  mapping: Map<string, number>,
  tabKey: LocalImportTabKey
): Map<string, number> {
  const refined = new Map(mapping);
  const usedIndexes = new Set<number>(refined.values());

  // 1) Verifica linha adjacente de cabeçalho mesclado (rowIndex + 1 / rowIndex - 1) para colunas faltantes
  const missingCols = columns.filter((c) => !refined.has(c.key));
  if (missingCols.length > 0) {
    for (const adjIdx of [headerRowIdx + 1, headerRowIdx - 1]) {
      const adjRow = nonEmptyRows[adjIdx];
      if (!adjRow || !rowLooksLikeHeaderContinuation(adjRow)) continue;
      const adjMatch = matchHeaderToColumnIndex(adjRow, missingCols);
      for (const [k, colIdx] of adjMatch.mapping.entries()) {
        if (!refined.has(k) && !usedIndexes.has(colIdx)) {
          refined.set(k, colIdx);
          usedIndexes.add(colIdx);
        }
      }
    }
  }

  // 2) Para Seguradoras, garante que `situacao` não esteja apontando para coluna deslocada por célula mesclada
  if (tabKey === 'seguradoras') {
    const sampleRows = nonEmptyRows.slice(headerRowIdx + 1, headerRowIdx + 65);
    const currentSitIdx = refined.get('situacao');

    const countValuesInCol = (colIdx: number) => {
      let filled = 0;
      let statusLike = 0;
      for (const r of sampleRows) {
        if (!Array.isArray(r) || extractGroupHeaderValue(r)) continue;
        const txt = normalizeCellText(r[colIdx]);
        if (!txt) continue;
        filled += 1;
        if (isLikelyStatusText(txt)) statusLike += 1;
      }
      return { filled, statusLike };
    };

    if (currentSitIdx !== undefined) {
      const stats = countValuesInCol(currentSitIdx);
      if (stats.filled === 0) {
        // Cabeçalho possivelmente mesclado horizontalmente (valor na coluna vizinha)
        for (const offset of [1, -1, 2]) {
          const neighbor = currentSitIdx + offset;
          if (neighbor < 0 || usedIndexes.has(neighbor)) continue;
          const nStats = countValuesInCol(neighbor);
          if (nStats.filled >= 1 && nStats.statusLike >= Math.max(1, Math.floor(nStats.filled * 0.4))) {
            usedIndexes.delete(currentSitIdx);
            usedIndexes.add(neighbor);
            refined.set('situacao', neighbor);
            break;
          }
        }
      }
    }

    if (!refined.has('situacao')) {
      const maxCols = sampleRows.reduce((m, r) => (Array.isArray(r) ? Math.max(m, r.length) : m), 0);
      let bestCol = -1;
      let bestScore = 0;
      for (let c = 0; c < maxCols; c += 1) {
        if (usedIndexes.has(c)) continue;
        const cStats = countValuesInCol(c);
        if (cStats.filled >= 2 && cStats.statusLike >= Math.ceil(cStats.filled * 0.5)) {
          if (cStats.statusLike > bestScore) {
            bestScore = cStats.statusLike;
            bestCol = c;
          }
        }
      }
      if (bestCol >= 0) {
        refined.set('situacao', bestCol);
      }
    }
  }

  return refined;
}

function findBestHeaderRow(
  matrix: unknown[][],
  columns: SpreadsheetColumnDef[],
  tabKey: LocalImportTabKey
): { rowIndex: number; mapping: Map<string, number>; missing: SpreadsheetColumnDef[] } {
  const scanLimit = Math.min(matrix.length, 15);
  let best = {
    rowIndex: 0,
    mapping: new Map<string, number>(),
    missing: columns,
  };

  for (let r = 0; r < scanLimit; r += 1) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.every((c) => String(c ?? '').trim() === '')) continue;
    const result = matchHeaderToColumnIndex(row, columns);
    if (result.mapping.size > best.mapping.size) {
      best = { rowIndex: r, mapping: result.mapping, missing: result.missing };
    }
    if (result.missing.length === 0) {
      best = { rowIndex: r, mapping: result.mapping, missing: [] };
      break;
    }
  }

  if (best.missing.length === 0) {
    best = {
      ...best,
      mapping: refineHeaderMappingWithSampleRows(
        matrix,
        best.rowIndex,
        columns,
        best.mapping,
        tabKey
      ),
    };
  }

  return best;
}

/**
 * Gera chave de deduplicação considerando TODAS as colunas da aba após normalização.
 * Linhas que diferem em qualquer coluna produzem chaves diferentes.
 */
export function buildRowDeduplicationKey(
  cells: Record<string, string | number>,
  columns: SpreadsheetColumnDef[]
): string {
  return columns
    .map((col) => {
      const val = cells[col.key];
      if (col.type === 'currency') {
        const num = typeof val === 'number' ? val : parseBrazilianNumber(val);
        return num.toFixed(2);
      }
      if (col.type === 'date') {
        return normalizeSpreadsheetDate(val);
      }
      return normalizeCellText(val).toUpperCase();
    })
    .join('\u001f');
}

function buildRelatorioLegacyKeyWithoutConclusao(
  cells: Record<string, string | number>,
  columns: SpreadsheetColumnDef[]
): string {
  return buildRowDeduplicationKey(
    cells,
    columns.filter((c) => c.key !== 'dataConclusao')
  );
}

/**
 * Constrói uma chave estável de identificação da linha para mesclagem/upsert entre períodos.
 * Exclui campos voláteis (situação/status, valores monetários, data de entrega) para que
 * reimportações atualizem registros existentes em vez de duplicá-los.
 */
export function buildStableRowKey(
  cells: Record<string, string | number>,
  tabKey: LocalImportTabKey
): string {
  const norm = (val: unknown) => normalizeCellText(val).toUpperCase();
  const dateOnly = (val: unknown) => {
    const d = normalizeSpreadsheetDate(val);
    return d ? d.slice(0, 10) : '';
  };

  if (tabKey === 'seguradoras') {
    const rawOs = norm(cells.numeroOs).replace(/\s+/g, '');
    if (isValidSeguradoraOsNumber(rawOs)) {
      const canonicalOs = /^0+(\d+)$/.test(rawOs) ? rawOs.replace(/^0+(\d+)$/, '$1') : rawOs;
      return [tabKey, canonicalOs].join('\u001f');
    }
    const emissao = dateOnly(cells.emissao);
    const seguradora = norm(cells.seguradora);
    const placa = norm(cells.placa);
    const chassi = norm(cells.chassi);
    const pessoa = norm(cells.pessoa);
    return [tabKey, rawOs, emissao, seguradora, placa || chassi || pessoa].join('\u001f');
  }

  const os = norm(cells.numeroOs);
  const emissao = dateOnly(cells.emissao);
  const tipoOs = norm(cells.tipoOs);
  const consultor = norm(cells.consultor);
  const tecnico = norm(cells.tecnico);
  const solicitacao = norm(cells.solicitacaoCliente);
  const pessoa = norm(cells.pessoa);
  const placa = norm(cells.placa);

  if (os) {
    return [tabKey, os, emissao, tipoOs, consultor, tecnico, solicitacao].join('\u001f');
  }
  return [tabKey, '', emissao, pessoa, placa, tipoOs, consultor, tecnico, solicitacao].join('\u001f');
}

function generateRowId(key: string, collisionSeq = 0): string {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const base = `row-${(hash >>> 0).toString(36)}`;
  return collisionSeq > 0 ? `${base}-${collisionSeq}` : base;
}

function extractGroupHeaderValue(
  rawRow: unknown[]
): { kind: 'tipoOs' | 'consultor' | 'situacao'; value: string } | null {
  let nonEmptyCount = 0;
  let firstText = '';
  for (let c = 0; c < rawRow.length; c += 1) {
    const txt = normalizeCellText(rawRow[c]);
    if (!txt) continue;
    nonEmptyCount += 1;
    if (!firstText) firstText = txt;
    if (nonEmptyCount > 4) break;
  }
  if (!firstText || nonEmptyCount === 0) return null;

  // Linhas de agrupamento do MicroWork normalmente têm apenas 1–3 células com "Tipo O.S.: ..." ou "Consultor: ..."
  const tipoMatch = firstText.match(/^tipo\s*(?:de\s*)?o\.?\s*s\.?\s*[:\-]\s*(.+)$/i);
  if (tipoMatch && nonEmptyCount <= 4) {
    const val = tipoMatch[1].trim();
    if (val) return { kind: 'tipoOs', value: val };
  }

  const consultorMatch = firstText.match(
    /^consultor(?:\s+t[eé]cnico|\s+de\s+servi[çc]o)?\s*[:\-]\s*(.+)$/i
  );
  if (consultorMatch && nonEmptyCount <= 4) {
    const val = consultorMatch[1].trim();
    if (val) return { kind: 'consultor', value: val };
  }

  const situacaoMatch = firstText.match(
    /^situa[çc][ãa]o(?:\s+(?:da\s+)?o\.?\s*s\.?)?\s*[:\-]\s*(.+)$/i
  );
  if (situacaoMatch && nonEmptyCount <= 4) {
    const val = situacaoMatch[1].trim();
    if (val) return { kind: 'situacao', value: val };
  }

  // Trata casos onde o rótulo está na célula 0 ("Tipo O.S.:") e o valor na célula seguinte
  if (nonEmptyCount <= 4) {
    const nextVal =
      rawRow
        .slice(1)
        .map(normalizeCellText)
        .find((v) => v && v !== ':' && v !== '-') || '';
    if (nextVal) {
      if (/^tipo\s*(?:de\s*)?o\.?\s*s\.?\s*:?$/i.test(firstText)) {
        return { kind: 'tipoOs', value: nextVal };
      }
      if (/^consultor(?:\s+t[eé]cnico|\s+de\s+servi[çc]o)?\s*:?$/i.test(firstText)) {
        return { kind: 'consultor', value: nextVal };
      }
      if (/^situa[çc][ãa]o(?:\s+(?:da\s+)?o\.?\s*s\.?)?\s*:?$/i.test(firstText)) {
        return { kind: 'situacao', value: nextVal };
      }
    }
  }

  return null;
}

const INVALID_SEGURADORA_OS_REGEX = /^(s\/?n|n\/?a|-+|—+|sem\s+os|total.*)$/i;
const SUMMARY_TEXT_PATTERN =
  /^(total|totais|subtotal|totaliz|total geral|total do|total da|total por|geral|registros|qtd|qtde|quantidade|resumo|pagina|emitido em|filtro|periodo|empresa\s*:|media|os\s*s\/?n)/;
const INLINE_SUMMARY_PATTERN =
  /\b(total geral|subtotal|totalizador|totalizacao|totais|total de o\.?\s*s\.?|qtd\.?\s*(?:de\s*)?(?:os|registros)|quantidade\s+(?:de\s+)?(?:os|registros))\b/;

export function isValidSeguradoraOsNumber(raw: unknown): boolean {
  const val = normalizeCellText(raw);
  if (!val) return false;
  if (INVALID_SEGURADORA_OS_REGEX.test(val)) return false;
  if (SUMMARY_TEXT_PATTERN.test(normalizeSearchText(val))) return false;
  return true;
}

function isSummaryOrFooterRow(
  rawRow: unknown[],
  numeroOsVal: string,
  tabKey: LocalImportTabKey
): boolean {
  const nonEmptyTexts = rawRow.map(normalizeCellText).filter(Boolean);
  if (nonEmptyTexts.length === 0) return true;

  // Em Seguradoras, toda O.S. real possui Nº O.S. válido — linhas sem OS / "S/N" são totalizações ou rodapés
  if (tabKey === 'seguradoras' && !isValidSeguradoraOsNumber(numeroOsVal)) {
    return true;
  }

  if (numeroOsVal) {
    const normOs = normalizeSearchText(numeroOsVal);
    if (SUMMARY_TEXT_PATTERN.test(normOs)) {
      return true;
    }
    // Linha com Nº O.S. numérico válido não deve ser descartada por texto em outra coluna (ex.: "Geral", "Média")
    if (/^\d+(?:[/-]\d+)*$/.test(numeroOsVal)) {
      return false;
    }
  }

  const first = normalizeSearchText(nonEmptyTexts[0]);
  if (SUMMARY_TEXT_PATTERN.test(first)) {
    return true;
  }

  // Se não houver Nº O.S. válido, verifica se qualquer célula da linha traz marcador de total/resumo
  if (!numeroOsVal || INVALID_SEGURADORA_OS_REGEX.test(numeroOsVal)) {
    for (const txt of nonEmptyTexts) {
      const norm = normalizeSearchText(txt);
      if (SUMMARY_TEXT_PATTERN.test(norm) || INLINE_SUMMARY_PATTERN.test(norm)) {
        return true;
      }
    }
  }

  return false;
}

function mapSingleMatrixRow(
  rawRow: unknown[],
  columns: SpreadsheetColumnDef[],
  mapping: Map<string, number>,
  tabKey: LocalImportTabKey,
  groupContext: { tipoOs: string; consultor: string; situacao: string }
):
  | { kind: 'row'; cells: Record<string, string | number> }
  | { kind: 'group_header' }
  | { kind: 'summary' }
  | { kind: 'empty' }
  | { kind: 'error' } {
  if (!Array.isArray(rawRow)) return { kind: 'error' };

  const groupHeader = extractGroupHeaderValue(rawRow);
  if (groupHeader) {
    if (groupHeader.kind === 'tipoOs') {
      groupContext.tipoOs = groupHeader.value;
    } else if (groupHeader.kind === 'consultor') {
      groupContext.consultor = groupHeader.value;
    } else if (groupHeader.kind === 'situacao') {
      groupContext.situacao = groupHeader.value;
    }
    return { kind: 'group_header' };
  }

  const cells: Record<string, string | number> = {};
  let hasAnyValue = false;
  let hasRequiredIdentity = false;

  for (const col of columns) {
    const idx = mapping.get(col.key);
    const rawValue = idx !== undefined ? rawRow[idx] : undefined;
    if (col.type === 'currency') {
      const num = parseBrazilianNumber(rawValue);
      cells[col.key] = num;
      if (String(rawValue ?? '').trim().length > 0) hasAnyValue = true;
    } else if (col.type === 'date') {
      const normalizedDate = normalizeSpreadsheetDate(rawValue);
      cells[col.key] = normalizedDate;
      if (normalizedDate.length > 0) hasAnyValue = true;
    } else {
      const text = normalizeCellText(rawValue);
      cells[col.key] = text;
      if (text.length > 0) {
        hasAnyValue = true;
        if (col.key === 'numeroOs' || col.key === 'placa' || col.key === 'pessoa' || col.key === 'chassi') {
          hasRequiredIdentity = true;
        }
      }
    }
  }

  if (!hasAnyValue) return { kind: 'empty' };

  const numeroOsVal = String(cells.numeroOs ?? '').trim();
  if (isSummaryOrFooterRow(rawRow, numeroOsVal, tabKey)) {
    return { kind: 'summary' };
  }

  if (!hasRequiredIdentity) {
    return { kind: 'summary' };
  }

  // Aplica o contexto de agrupamento (Tipo O.S. / Consultor / Situação) quando a coluna vier em branco
  if (!String(cells.tipoOs || '').trim() && groupContext.tipoOs) {
    cells.tipoOs = groupContext.tipoOs;
  }
  if (!String(cells.consultor || '').trim() && groupContext.consultor) {
    cells.consultor = groupContext.consultor;
  }
  if (tabKey === 'seguradoras' && !String(cells.situacao || '').trim() && groupContext.situacao) {
    cells.situacao = groupContext.situacao;
  }

  // Separa placa válida de chassi quando a coluna Placa do Microwork traz o chassi em motos sem placa
  const sanitizedVehicle = sanitizePlateAndChassi(cells.placa, cells.chassi);
  if ('placa' in cells || sanitizedVehicle.plate) {
    cells.placa = sanitizedVehicle.plate;
  }
  if (tabKey === 'seguradoras' || tabKey === 'osAberto' || 'chassi' in cells) {
    cells.chassi = sanitizedVehicle.chassi;
  }

  return { kind: 'row', cells };
}

export function parseRowsMatrixForTab(
  matrix: unknown[][],
  tabKey: LocalImportTabKey,
  fileName: string
): ParseSpreadsheetResult {
  const columns = getColumnsForTab(tabKey);
  const nonEmptyRows = matrix.filter(
    (row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim().length > 0)
  );

  if (nonEmptyRows.length === 0) {
    return {
      ok: false,
      error: 'O arquivo selecionado está vazio. Nenhum dado existente foi alterado.',
      missingColumns: columns.filter((c) => !c.optional).map((c) => c.label),
    };
  }

  const bestHeader = findBestHeaderRow(nonEmptyRows, columns, tabKey);
  if (bestHeader.missing.length > 0) {
    const missingNames = bestHeader.missing.map((c) => c.label);
    return {
      ok: false,
      error: `Colunas obrigatórias não encontradas para ${getTabDisplayName(tabKey)}: ${missingNames.join(', ')}. Os dados já importados foram preservados.`,
      missingColumns: missingNames,
    };
  }

  const dataRows = nonEmptyRows.slice(bestHeader.rowIndex + 1);
  if (dataRows.length === 0) {
    return {
      ok: false,
      error: 'O arquivo contém o cabeçalho esperado, mas nenhuma linha de dados para importar.',
      missingColumns: [],
    };
  }

  const seenByStable = new Map<string, number>();
  const seenByDedup = new Set<string>();
  const rows: ImportedSpreadsheetRow[] = [];
  let internalDuplicates = 0;
  let totalParsed = 0;
  let errorCount = 0;
  let skippedGroupHeaders = 0;
  let skippedSummaryRows = 0;
  const groupContext = { tipoOs: '', consultor: '', situacao: '' };

  for (let i = 0; i < dataRows.length; i += 1) {
    const res = mapSingleMatrixRow(dataRows[i], columns, bestHeader.mapping, tabKey, groupContext);
    if (res.kind === 'group_header') {
      skippedGroupHeaders += 1;
      continue;
    }
    if (res.kind === 'summary') {
      skippedSummaryRows += 1;
      continue;
    }
    if (res.kind === 'empty') continue;
    if (res.kind === 'error') {
      errorCount += 1;
      continue;
    }

    totalParsed += 1;
    const dedupKey = buildRowDeduplicationKey(res.cells, columns);
    const stableKey = buildStableRowKey(res.cells, tabKey);

    if (tabKey === 'relatorio') {
      // Em Vendas Consultores/Relatórios, ignora SOMENTE duplicadas exatas em todas as colunas.
      // Múltiplas linhas legítimas da mesma O.S. (ex.: peças/serviços diferentes) são preservadas integralmente.
      if (seenByDedup.has(dedupKey)) {
        internalDuplicates += 1;
        continue;
      }
      seenByDedup.add(dedupKey);
      rows.push({
        id: generateRowId(dedupKey, 0),
        dedupKey,
        stableKey,
        cells: res.cells,
      });
      continue;
    }

    const existingIdx = seenByStable.get(stableKey);
    if (existingIdx !== undefined) {
      if (rows[existingIdx].dedupKey === dedupKey) {
        internalDuplicates += 1;
      } else {
        // Mesma OS/linha dentro do mesmo arquivo com informação mais recente -> substitui
        rows[existingIdx] = {
          id: rows[existingIdx].id,
          dedupKey,
          stableKey,
          cells: res.cells,
        };
        internalDuplicates += 1;
      }
      continue;
    }

    seenByStable.set(stableKey, rows.length);
    rows.push({
      id: generateRowId(stableKey, 0),
      dedupKey,
      stableKey,
      cells: res.cells,
    });
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error: 'Nenhuma linha válida foi encontrada abaixo do cabeçalho. Os dados existentes foram preservados.',
      missingColumns: [],
    };
  }

  return {
    ok: true,
    rows,
    fileName,
    totalParsed,
    internalDuplicates,
    errorCount,
    skippedGroupHeaders,
    skippedSummaryRows,
    detectedColumns: columns.filter((c) => bestHeader.mapping.has(c.key)).map((c) => c.label),
    hasCompletionDateColumn:
      tabKey === 'relatorio' ? bestHeader.mapping.has('dataConclusao') : undefined,
  };
}

/**
 * Mescla/atualiza novas linhas com a base histórica existente usando chave estável (upsert).
 * - Linha nova: inserida (`addedCount`).
 * - Mesma chave estável com status/valores/entrega alterados: atualizada no lugar (`updatedCount`).
 * - Linha idêntica: ignorada (`duplicateCount`).
 * - Linhas fora do período do arquivo são preservadas intactas.
 * - Remove automaticamente eventuais linhas de total/S/N herdadas na aba Seguradoras.
 */
function resolveCellAlias(
  cells: Record<string, string | number>,
  aliases: string[]
): string {
  for (const key of aliases) {
    const val = cells[key];
    if (val !== undefined && val !== null) {
      const txt = normalizeCellText(val);
      if (txt) return txt;
    }
  }
  return '';
}

function mergeSeguradoraCells(
  currentCells: Record<string, string | number>,
  incomingCells: Record<string, string | number>
): Record<string, string | number> {
  const prevVehicle = sanitizePlateAndChassi(
    resolveCellAlias(currentCells, ['placa', 'Placa', 'PLACA', 'placaVeiculo', 'placa_veiculo', 'plate']),
    resolveCellAlias(currentCells, ['chassi', 'Chassi', 'CHASSI', 'chassis', 'vin'])
  );
  const nextVehicle = sanitizePlateAndChassi(
    resolveCellAlias(incomingCells, ['placa', 'Placa', 'PLACA', 'placaVeiculo', 'placa_veiculo', 'plate']),
    resolveCellAlias(incomingCells, ['chassi', 'Chassi', 'CHASSI', 'chassis', 'vin'])
  );

  const merged: Record<string, string | number> = { ...currentCells, ...incomingCells };
  const preserveKeys = [
    'tipoOs',
    'consultor',
    'seguradora',
    'modelo',
    'pessoa',
    'emissao',
    'situacao',
  ];
  for (const key of preserveKeys) {
    const nextVal = String(incomingCells[key] ?? '').trim();
    const prevVal = String(currentCells[key] ?? '').trim();
    if (!nextVal && prevVal) {
      merged[key] = currentCells[key];
    }
  }

  merged.placa = nextVehicle.plate || prevVehicle.plate;
  merged.chassi = nextVehicle.chassi || prevVehicle.chassi;

  return merged;
}

/**
 * Remove registros duplicados de Seguradoras (ex.: linhas triplicadas por variação de agrupamento)
 * preservando sempre os campos mais completos.
 */
export function deduplicateSeguradoraRows(rows: ImportedSpreadsheetRow[]): {
  dedupedRows: ImportedSpreadsheetRow[];
  removedCount: number;
} {
  const columns = getColumnsForTab('seguradoras');
  const indexByStable = new Map<string, number>();
  const dedupedRows: ImportedSpreadsheetRow[] = [];
  let removedCount = 0;

  for (const row of rows) {
    if (!isValidSeguradoraOsNumber(row.cells?.numeroOs)) {
      removedCount += 1;
      continue;
    }
    const stableKey = buildStableRowKey(row.cells, 'seguradoras');
    const existingIdx = indexByStable.get(stableKey);
    if (existingIdx === undefined) {
      indexByStable.set(stableKey, dedupedRows.length);
      dedupedRows.push({
        id: row.id || generateRowId(stableKey, 0),
        stableKey,
        dedupKey: buildRowDeduplicationKey(row.cells, columns),
        cells: row.cells,
      });
    } else {
      removedCount += 1;
      const current = dedupedRows[existingIdx];
      const mergedCells = mergeSeguradoraCells(current.cells, row.cells);
      dedupedRows[existingIdx] = {
        id: current.id,
        stableKey,
        dedupKey: buildRowDeduplicationKey(mergedCells, columns),
        cells: mergedCells,
      };
    }
  }

  return { dedupedRows, removedCount };
}

export function upsertRowsWithReport(
  existingRows: ImportedSpreadsheetRow[],
  incomingRows: ImportedSpreadsheetRow[],
  tabKey: LocalImportTabKey
): {
  mergedRows: ImportedSpreadsheetRow[];
  addedCount: number;
  updatedCount: number;
  duplicateCount: number;
  changedIndexes: number[];
} {
  const columns = getColumnsForTab(tabKey);
  const mergedRows: ImportedSpreadsheetRow[] = [];
  let duplicateCount = 0;

  if (tabKey === 'relatorio') {
    // Em Vendas Consultores/Relatórios, deduplicamos apenas linhas 100% idênticas em todas as colunas
    // para preservar múltiplas linhas legítimas da mesma O.S.
    // Registros legados sem dataConclusao são atualizados no lugar (sem duplicar valor) quando a mesma linha
    // reaparece no arquivo reimportado com dataConclusao preenchida.
    const indexByDedup = new Map<string, number>();
    const legacyPoolByKey = new Map<string, number[]>();

    for (const row of existingRows) {
      const dedupKey = buildRowDeduplicationKey(row.cells, columns);
      const stableKey = row.stableKey || buildStableRowKey(row.cells, tabKey);
      if (indexByDedup.has(dedupKey)) {
        duplicateCount += 1;
        continue;
      }
      const idx = mergedRows.length;
      indexByDedup.set(dedupKey, idx);
      mergedRows.push(
        row.stableKey === stableKey && row.dedupKey === dedupKey
          ? row
          : { ...row, stableKey, dedupKey }
      );
      if (!normalizeSpreadsheetDate(row.cells.dataConclusao)) {
        const legacyKey = buildRelatorioLegacyKeyWithoutConclusao(row.cells, columns);
        const list = legacyPoolByKey.get(legacyKey);
        if (list) {
          list.push(idx);
        } else {
          legacyPoolByKey.set(legacyKey, [idx]);
        }
      }
    }

    let addedCount = 0;
    let updatedCount = 0;
    const changedIndexSet = new Set<number>();

    for (const row of incomingRows) {
      const dedupKey = buildRowDeduplicationKey(row.cells, columns);
      const stableKey = row.stableKey || buildStableRowKey(row.cells, tabKey);
      if (indexByDedup.has(dedupKey)) {
        duplicateCount += 1;
        continue;
      }

      const incomingHasConclusao = Boolean(normalizeSpreadsheetDate(row.cells.dataConclusao));
      if (incomingHasConclusao) {
        const legacyKey = buildRelatorioLegacyKeyWithoutConclusao(row.cells, columns);
        const candidates = legacyPoolByKey.get(legacyKey);
        if (candidates && candidates.length > 0) {
          const targetIdx = candidates.shift()!;
          const current = mergedRows[targetIdx];
          const oldDedup = current.dedupKey;
          const mergedCells: Record<string, string | number> = { ...current.cells, ...row.cells };
          if (!String(row.cells.tipoOs || '').trim() && String(current.cells.tipoOs || '').trim()) {
            mergedCells.tipoOs = current.cells.tipoOs;
          }
          if (!String(row.cells.consultor || '').trim() && String(current.cells.consultor || '').trim()) {
            mergedCells.consultor = current.cells.consultor;
          }
          const newDedup = buildRowDeduplicationKey(mergedCells, columns);
          indexByDedup.delete(oldDedup);
          indexByDedup.set(newDedup, targetIdx);
          mergedRows[targetIdx] = {
            id: current.id,
            stableKey,
            dedupKey: newDedup,
            cells: mergedCells,
          };
          changedIndexSet.add(targetIdx);
          updatedCount += 1;
          continue;
        }
      }

      const newIdx = mergedRows.length;
      indexByDedup.set(dedupKey, newIdx);
      mergedRows.push({
        id: row.id && !mergedRows.some((r) => r.id === row.id) ? row.id : generateRowId(dedupKey, 0),
        stableKey,
        dedupKey,
        cells: row.cells,
      });
      changedIndexSet.add(newIdx);
      addedCount += 1;
    }

    return {
      mergedRows,
      addedCount,
      updatedCount,
      duplicateCount,
      changedIndexes: Array.from(changedIndexSet).sort((a, b) => a - b),
    };
  }

  const indexByStable = new Map<string, number>();

  for (const row of existingRows) {
    if (tabKey === 'seguradoras' && !isValidSeguradoraOsNumber(row.cells?.numeroOs)) {
      continue;
    }
    const stableKey =
      tabKey === 'seguradoras'
        ? buildStableRowKey(row.cells, tabKey)
        : row.stableKey || buildStableRowKey(row.cells, tabKey);
    const dedupKey = row.dedupKey || buildRowDeduplicationKey(row.cells, columns);
    const existingIdx = indexByStable.get(stableKey);
    if (existingIdx === undefined) {
      indexByStable.set(stableKey, mergedRows.length);
      mergedRows.push(
        row.stableKey === stableKey && row.dedupKey
          ? row
          : { ...row, stableKey, dedupKey }
      );
    } else if (tabKey === 'seguradoras') {
      duplicateCount += 1;
      const current = mergedRows[existingIdx];
      const mergedCells = mergeSeguradoraCells(current.cells, row.cells);
      mergedRows[existingIdx] = {
        id: current.id,
        stableKey,
        dedupKey: buildRowDeduplicationKey(mergedCells, columns),
        cells: mergedCells,
      };
    }
  }

  let addedCount = 0;
  let updatedCount = 0;
  const changedIndexSet = new Set<number>();

  for (const row of incomingRows) {
    if (tabKey === 'seguradoras' && !isValidSeguradoraOsNumber(row.cells?.numeroOs)) {
      continue;
    }
    const stableKey =
      tabKey === 'seguradoras'
        ? buildStableRowKey(row.cells, tabKey)
        : row.stableKey || buildStableRowKey(row.cells, tabKey);
    const dedupKey = row.dedupKey || buildRowDeduplicationKey(row.cells, columns);
    const existingIdx = indexByStable.get(stableKey);

    if (existingIdx !== undefined) {
      const current = mergedRows[existingIdx];
      if (current.dedupKey === dedupKey) {
        duplicateCount += 1;
        continue;
      }
      // Preserva campos de agrupamento antigos se o novo registro veio sem eles
      const mergedCells =
        tabKey === 'seguradoras'
          ? mergeSeguradoraCells(current.cells, row.cells)
          : (() => {
              const m: Record<string, string | number> = { ...current.cells, ...row.cells };
              if (!String(row.cells.tipoOs || '').trim() && String(current.cells.tipoOs || '').trim()) {
                m.tipoOs = current.cells.tipoOs;
              }
              if (!String(row.cells.consultor || '').trim() && String(current.cells.consultor || '').trim()) {
                m.consultor = current.cells.consultor;
              }
              return m;
            })();
      mergedRows[existingIdx] = {
        id: current.id,
        stableKey,
        dedupKey: buildRowDeduplicationKey(mergedCells, columns),
        cells: mergedCells,
      };
      changedIndexSet.add(existingIdx);
      updatedCount += 1;
      continue;
    }

    const newIdx = mergedRows.length;
    indexByStable.set(stableKey, newIdx);
    mergedRows.push({
      id: row.id || generateRowId(stableKey, 0),
      stableKey,
      dedupKey,
      cells: row.cells,
    });
    changedIndexSet.add(newIdx);
    addedCount += 1;
  }

  return {
    mergedRows,
    addedCount,
    updatedCount,
    duplicateCount,
    changedIndexes: Array.from(changedIndexSet).sort((a, b) => a - b),
  };
}

/**
 * Mescla novas linhas com as existentes da aba (wrapper retrocompatível sobre upsertRowsWithReport).
 */
export function mergeAndDeduplicateRows(
  existingRows: ImportedSpreadsheetRow[],
  incomingRows: ImportedSpreadsheetRow[],
  tabKey: LocalImportTabKey
): {
  mergedRows: ImportedSpreadsheetRow[];
  addedCount: number;
  updatedCount: number;
  duplicateCount: number;
} {
  const res = upsertRowsWithReport(existingRows, incomingRows, tabKey);
  return {
    mergedRows: res.mergedRows,
    addedCount: res.addedCount,
    updatedCount: res.updatedCount,
    duplicateCount: res.duplicateCount,
  };
}

/**
 * Filtra linhas por busca textual em qualquer coluna (sem diferenciar acentos ou maiúsculas).
 */
export function filterImportedRows(
  rows: ImportedSpreadsheetRow[],
  query: string,
  tabKey: LocalImportTabKey
): ImportedSpreadsheetRow[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return rows;

  const columns = getColumnsForTab(tabKey);
  return rows.filter((row) => {
    for (const col of columns) {
      const val = row.cells[col.key];
      if (val === null || val === undefined || val === '') continue;
      if (normalizeSearchText(val).includes(normalizedQuery)) return true;
      if (col.type === 'currency') {
        if (normalizeSearchText(formatCurrencyBRL(val)).includes(normalizedQuery)) return true;
      } else if (col.type === 'date') {
        if (normalizeSearchText(formatSpreadsheetDateBR(val)).includes(normalizedQuery)) return true;
      }
    }
    return false;
  });
}

/**
 * Calcula totais monetários, contagem de linhas e O.S. distintas (não vazias) sobre o conjunto filtrado.
 */
export function computeImportedSummary(
  filteredRows: ImportedSpreadsheetRow[],
  totalRows: number,
  tabKey: LocalImportTabKey
): ImportSummaryStats {
  const { servicoKey, mercadoriaKey, totalKey } = getCurrencyFieldKeys(tabKey);
  let totalServico = 0;
  let totalMercadoria = 0;
  let valorTotal = 0;
  const distinctOs = new Set<string>();

  for (const row of filteredRows) {
    totalServico += parseBrazilianNumber(row.cells[servicoKey]);
    totalMercadoria += parseBrazilianNumber(row.cells[mercadoriaKey]);
    valorTotal += parseBrazilianNumber(row.cells[totalKey]);

    const osRaw = normalizeCellText(row.cells.numeroOs).toUpperCase();
    if (osRaw) {
      distinctOs.add(osRaw);
    }
  }

  return {
    totalServico: roundCurrency(totalServico),
    totalMercadoria: roundCurrency(totalMercadoria),
    valorTotal: roundCurrency(valorTotal),
    displayedRows: filteredRows.length,
    totalRows,
    distinctOsCount: distinctOs.size,
  };
}

async function parseRowsMatrixForTabAsync(
  matrix: unknown[][],
  tabKey: LocalImportTabKey,
  fileName: string,
  onProgress?: (progress: SpreadsheetParseProgress) => void
): Promise<ParseSpreadsheetResult> {
  const columns = getColumnsForTab(tabKey);
  const nonEmptyRows: unknown[][] = [];

  const totalMatrixRows = matrix.length;
  for (let i = 0; i < totalMatrixRows; i += 1) {
    const row = matrix[i];
    if (Array.isArray(row) && row.some((cell) => String(cell ?? '').trim().length > 0)) {
      nonEmptyRows.push(row);
    }
    if (i > 0 && i % 4000 === 0) {
      onProgress?.({
        phase: 'parsing',
        percent: Math.min(20, Math.round((i / Math.max(1, totalMatrixRows)) * 20)),
        processed: i,
        total: totalMatrixRows,
        message: `Preparando linhas (${i.toLocaleString('pt-BR')} / ${totalMatrixRows.toLocaleString('pt-BR')})...`,
      });
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (nonEmptyRows.length === 0) {
    return {
      ok: false,
      error: 'O arquivo selecionado está vazio. Nenhum dado existente foi alterado.',
      missingColumns: columns.filter((c) => !c.optional).map((c) => c.label),
    };
  }

  const bestHeader = findBestHeaderRow(nonEmptyRows, columns, tabKey);
  if (bestHeader.missing.length > 0) {
    const missingNames = bestHeader.missing.map((c) => c.label);
    return {
      ok: false,
      error: `Colunas obrigatórias não encontradas para ${getTabDisplayName(tabKey)}: ${missingNames.join(', ')}. Os dados já importados foram preservados.`,
      missingColumns: missingNames,
    };
  }

  const dataRows = nonEmptyRows.slice(bestHeader.rowIndex + 1);
  if (dataRows.length === 0) {
    return {
      ok: false,
      error: 'O arquivo contém o cabeçalho esperado, mas nenhuma linha de dados para importar.',
      missingColumns: [],
    };
  }

  const seenByStable = new Map<string, number>();
  const seenByDedup = new Set<string>();
  const rows: ImportedSpreadsheetRow[] = [];
  let internalDuplicates = 0;
  let totalParsed = 0;
  let errorCount = 0;
  let skippedGroupHeaders = 0;
  let skippedSummaryRows = 0;
  const groupContext = { tipoOs: '', consultor: '', situacao: '' };
  const sliceSize = 1500;

  for (let i = 0; i < dataRows.length; i += 1) {
    const res = mapSingleMatrixRow(dataRows[i], columns, bestHeader.mapping, tabKey, groupContext);
    if (res.kind === 'group_header') {
      skippedGroupHeaders += 1;
    } else if (res.kind === 'summary') {
      skippedSummaryRows += 1;
    } else if (res.kind === 'error') {
      errorCount += 1;
    } else if (res.kind === 'row') {
      totalParsed += 1;
      const dedupKey = buildRowDeduplicationKey(res.cells, columns);
      const stableKey = buildStableRowKey(res.cells, tabKey);
      if (tabKey === 'relatorio') {
        if (seenByDedup.has(dedupKey)) {
          internalDuplicates += 1;
        } else {
          seenByDedup.add(dedupKey);
          rows.push({
            id: generateRowId(dedupKey, 0),
            dedupKey,
            stableKey,
            cells: res.cells,
          });
        }
      } else {
        const existingIdx = seenByStable.get(stableKey);
        if (existingIdx !== undefined) {
          if (rows[existingIdx].dedupKey !== dedupKey) {
            rows[existingIdx] = {
              id: rows[existingIdx].id,
              dedupKey,
              stableKey,
              cells: res.cells,
            };
          }
          internalDuplicates += 1;
        } else {
          seenByStable.set(stableKey, rows.length);
          rows.push({
            id: generateRowId(stableKey, 0),
            dedupKey,
            stableKey,
            cells: res.cells,
          });
        }
      }
    }

    if (i > 0 && i % sliceSize === 0) {
      const pct = 20 + Math.round((i / Math.max(1, dataRows.length)) * 75);
      onProgress?.({
        phase: 'parsing',
        percent: Math.min(95, pct),
        processed: i,
        total: dataRows.length,
        message: `Processando ${i.toLocaleString('pt-BR')} de ${dataRows.length.toLocaleString('pt-BR')} linhas...`,
      });
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error: 'Nenhuma linha válida foi encontrada abaixo do cabeçalho. Os dados existentes foram preservados.',
      missingColumns: [],
    };
  }

  return {
    ok: true,
    rows,
    fileName,
    totalParsed,
    internalDuplicates,
    errorCount,
    skippedGroupHeaders,
    skippedSummaryRows,
    detectedColumns: columns.filter((c) => bestHeader.mapping.has(c.key)).map((c) => c.label),
    hasCompletionDateColumn:
      tabKey === 'relatorio' ? bestHeader.mapping.has('dataConclusao') : undefined,
  };
}

/**
 * Lê um arquivo Excel (.xlsx/.xls) ou CSV (.csv) 100% no navegador com progresso assíncrono em lotes.
 * A biblioteca SheetJS (`xlsx`) é carregada de forma lazy apenas quando um arquivo Excel é selecionado.
 */
export async function parseSpreadsheetFileWithProgress(
  file: File,
  tabKey: LocalImportTabKey,
  onProgress?: (progress: SpreadsheetParseProgress) => void
): Promise<ParseSpreadsheetResult> {
  const fileName = file.name || 'arquivo';
  const ext = fileName.toLowerCase().split('.').pop() || '';
  const isCsv =
    ext === 'csv' ||
    file.type === 'text/csv' ||
    file.type === 'application/csv' ||
    file.type === 'text/plain';
  const isExcel = ext === 'xlsx' || ext === 'xls';

  if (!isCsv && !isExcel) {
    return {
      ok: false,
      error: 'Formato não suportado. Selecione um arquivo .xlsx, .xls ou .csv.',
      missingColumns: [],
    };
  }

  try {
    onProgress?.({
      phase: 'reading',
      percent: 5,
      processed: 0,
      total: 1,
      message: `Lendo arquivo ${fileName}...`,
    });

    const buffer = await file.arrayBuffer();

    if (isCsv) {
      const text = decodeCsvBytes(new Uint8Array(buffer));
      const matrix = parseCsvText(text);
      return await parseRowsMatrixForTabAsync(matrix, tabKey, fileName, onProgress);
    }

    // Dynamic import garante que SheetJS nunca entre no bundle público inicial
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(buffer, {
      type: 'array',
      cellDates: false,
      raw: true,
    });

    const firstSheetName =
      workbook.SheetNames.find((name) => {
        const sheet = workbook.Sheets[name];
        return Boolean(sheet && sheet['!ref']);
      }) || workbook.SheetNames[0];

    if (!firstSheetName) {
      return {
        ok: false,
        error: 'A planilha não contém nenhuma aba legível.',
        missingColumns: [],
      };
    }

    const sheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: true,
      defval: '',
    });

    return await parseRowsMatrixForTabAsync(matrix, tabKey, fileName, onProgress);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro desconhecido ao ler o arquivo.';
    return {
      ok: false,
      error: `Não foi possível ler o arquivo "${fileName}". Verifique se não está corrompido ou protegido por senha. (${msg})`,
      missingColumns: [],
    };
  }
}

export async function parseSpreadsheetFile(
  file: File,
  tabKey: LocalImportTabKey
): Promise<ParseSpreadsheetResult> {
  return parseSpreadsheetFileWithProgress(file, tabKey);
}
