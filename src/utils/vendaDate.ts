/**
 * Fonte única da regra de data de referência para Vendas Consultores / Relatórios:
 *
 * Prioridade oficial:
 * 1. Conclusão / fechamento / faturamento (`dataConclusao`, `conclusao`, `fechamento`, `faturamento`, ...)
 * 2. Entrega (`dataEntrega`, `entrega`, `DataPrevisaoEntrega`, ...)
 * 3. Último recurso (fallback): emissão / abertura (`emissao`, `dataEmissao`, `dataAbertura`, `dateIso`, ...)
 *
 * Uma O.S. emitida antes de dezembro e faturada/concluída em dezembro pertence a dezembro.
 * NÃO use este helper para a lógica operacional de O.S. em Aberto / Box.
 */

export type VendaReferenciaDateSource = 'conclusao' | 'entrega' | 'emissao' | 'none';

export interface VendaReferenciaRawResult {
  raw: string;
  source: VendaReferenciaDateSource;
}

export interface VendaReferenciaDateTimeResult {
  dateIso: string;
  hour: number;
  minute: number;
  source: VendaReferenciaDateSource;
}

const CONCLUSAO_KEYS = [
  'dataConclusao',
  'conclusao',
  'data_conclusao',
  'DataConclusao',
  'Conclusão',
  'Conclusao',
  'Data_aaa_Conclusão',
  'Data_aaa_Conclusao',
  'dataFechamento',
  'fechamento',
  'data_fechamento',
  'DataFechamento',
  'Fechamento',
  'dataFaturamento',
  'faturamento',
  'data_faturamento',
  'DataFaturamento',
  'Faturamento',
  'dataBaixa',
  'baixa',
  'DataBaixa',
  'dataEncerramento',
  'encerramento',
  'DataEncerramento',
  'dataFinalizacao',
  'finalizacao',
  'DataFinalizacao',
] as const;

const ENTREGA_KEYS = [
  'dataEntrega',
  'entrega',
  'data_entrega',
  'DataEntrega',
  'Entrega',
  'DataPrevisaoEntrega',
  'previsaoEntrega',
  'PrevisaoEntrega',
  'Data_aaa_Entrega',
  'Data_aaa_Entrega',
] as const;

const EMISSAO_KEYS = [
  'emissao',
  'Emissão',
  'Emissao',
  'dataEmissao',
  'data_emissao',
  'DataEmissao',
  'Data_aaa_Emissão',
  'Data_aaa_Emissao',
  'dataAbertura',
  'DataAbertura',
  'DataOS',
  'dataOs',
  'dateIso',
  'date',
  'data',
  'data_referencia',
] as const;

function normalizeLookupKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function isNonEmptyDateLike(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value === 'number') return Number.isFinite(value) && value >= 35000 && value <= 70000;
  const text = String(value).trim();
  return text.length > 0;
}

function formatDateIsoParts(year: number, month: number, day: number): string {
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) return '';
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Extrai a data ISO (YYYY-MM-DD) de formatos BR, ISO, Date ou serial do Excel.
 */
export function extractVendaIsoDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return formatDateIsoParts(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value >= 35000 && value <= 70000) {
      const epochMs = Date.UTC(1899, 11, 30) + Math.round(value * 86400000);
      const d = new Date(epochMs);
      if (!Number.isNaN(d.getTime())) {
        return formatDateIsoParts(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      }
    }
    return '';
  }

  const raw = String(value).trim();
  if (!raw) return '';

  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return formatDateIsoParts(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const brMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (brMatch) {
    const day = Number(brMatch[1]);
    const month = Number(brMatch[2]);
    const rawYear = Number(brMatch[3]);
    const year = brMatch[3].length === 2 ? 2000 + rawYear : rawYear;
    return formatDateIsoParts(year, month, day);
  }

  if (/^\d{5}(?:[.,]\d+)?$/.test(raw)) {
    const serial = Number(raw.replace(',', '.'));
    if (Number.isFinite(serial) && serial >= 35000 && serial <= 70000) {
      return extractVendaIsoDate(serial);
    }
  }

  return '';
}

function isSyntheticNoonOrMidnight(hour: number, minute: number, second = 0): boolean {
  return second === 0 && ((hour === 0 && minute === 0) || (hour === 12 && minute === 0));
}

/**
 * Extrai data ISO + horário real (retorna null quando sem hora ou com horário sintético 00:00 / 12:00, como T12:00).
 */
export function extractVendaDateTimeParts(
  value: unknown
): { dateIso: string; hour: number; minute: number } | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 35000 && value <= 70000) {
    const frac = value - Math.floor(value);
    if (frac <= 0) return null;
    const totalSeconds = Math.round(frac * 86_400);
    const hour = Math.floor(totalSeconds / 3600) % 24;
    const minute = Math.floor((totalSeconds % 3600) / 60);
    const second = totalSeconds % 60;
    if (isSyntheticNoonOrMidnight(hour, minute, second)) return null;
    const dateIso = extractVendaIsoDate(value);
    if (!dateIso) return null;
    return { dateIso, hour, minute };
  }

  const raw = String(value).trim();
  if (!raw) return null;

  const isoWithTime = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/
  );
  if (isoWithTime) {
    const dateIso = formatDateIsoParts(
      Number(isoWithTime[1]),
      Number(isoWithTime[2]),
      Number(isoWithTime[3])
    );
    const hour = Number(isoWithTime[4]);
    const minute = Number(isoWithTime[5]);
    const second = isoWithTime[6] !== undefined ? Number(isoWithTime[6]) : 0;
    if (!dateIso || hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
      return null;
    }
    if (isSyntheticNoonOrMidnight(hour, minute, second)) return null;
    return { dateIso, hour, minute };
  }

  const brWithTime = raw.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?$/
  );
  if (brWithTime) {
    const rawYear = Number(brWithTime[3]);
    const year = brWithTime[3].length === 2 ? 2000 + rawYear : rawYear;
    const dateIso = formatDateIsoParts(year, Number(brWithTime[2]), Number(brWithTime[1]));
    const hour = Number(brWithTime[4]);
    const minute = Number(brWithTime[5]);
    const second = brWithTime[6] !== undefined ? Number(brWithTime[6]) : 0;
    if (!dateIso || hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
      return null;
    }
    if (isSyntheticNoonOrMidnight(hour, minute, second)) return null;
    return { dateIso, hour, minute };
  }

  if (/^\d{5}(?:[.,]\d+)?$/.test(raw)) {
    const serial = Number(raw.replace(',', '.'));
    if (Number.isFinite(serial) && serial >= 35000 && serial <= 70000) {
      return extractVendaDateTimeParts(serial);
    }
  }

  return null;
}

function getObjectContainers(row: unknown): Array<Record<string, unknown>> {
  if (!row || typeof row !== 'object') return [];
  const rec = row as Record<string, unknown>;
  const containers: Array<Record<string, unknown>> = [];
  if (rec.cells && typeof rec.cells === 'object' && !Array.isArray(rec.cells)) {
    containers.push(rec.cells as Record<string, unknown>);
  }
  containers.push(rec);
  return containers;
}

function pickFromKeys(
  containers: Array<Record<string, unknown>>,
  keys: readonly string[]
): string {
  for (const container of containers) {
    for (const key of keys) {
      if (!(key in container)) continue;
      const val = container[key];
      if (!isNonEmptyDateLike(val)) continue;
      const iso = extractVendaIsoDate(val);
      if (iso) {
        return typeof val === 'string'
          ? val.trim()
          : val instanceof Date
            ? val.toISOString()
            : String(val);
      }
    }
  }
  return '';
}

function pickFuzzy(
  containers: Array<Record<string, unknown>>,
  patterns: readonly string[],
  excludePatterns: readonly string[] = []
): string {
  for (const container of containers) {
    for (const [k, val] of Object.entries(container)) {
      if (!isNonEmptyDateLike(val)) continue;
      const nk = normalizeLookupKey(k);
      if (excludePatterns.some((ex) => nk.includes(ex))) continue;
      if (!patterns.some((p) => nk.includes(p))) continue;
      const iso = extractVendaIsoDate(val);
      if (iso) {
        return typeof val === 'string'
          ? val.trim()
          : val instanceof Date
            ? val.toISOString()
            : String(val);
      }
    }
  }
  return '';
}

/**
 * Resolve o valor bruto e a origem da data de referência de uma linha de Vendas Consultores.
 * Ordem garantida: conclusão/fechamento/faturamento > entrega > emissão (último recurso).
 */
export function getVendaReferenciaRaw(row: unknown): VendaReferenciaRawResult {
  const containers = getObjectContainers(row);
  if (containers.length === 0) return { raw: '', source: 'none' };

  const conclusaoExact = pickFromKeys(containers, CONCLUSAO_KEYS);
  if (conclusaoExact) return { raw: conclusaoExact, source: 'conclusao' };

  const conclusaoFuzzy = pickFuzzy(
    containers,
    ['conclusao', 'fechamento', 'faturamento', 'encerramento', 'finalizacao'],
    ['situacao', 'status', 'valor', 'total', 'motivo', 'obs']
  );
  if (conclusaoFuzzy) return { raw: conclusaoFuzzy, source: 'conclusao' };

  const entregaExact = pickFromKeys(containers, ENTREGA_KEYS);
  if (entregaExact) return { raw: entregaExact, source: 'entrega' };

  const emissaoExact = pickFromKeys(containers, EMISSAO_KEYS);
  if (emissaoExact) return { raw: emissaoExact, source: 'emissao' };

  return { raw: '', source: 'none' };
}

/**
 * Data de referência YYYY-MM-DD para Vendas Consultores / Relatórios / Comissões / Reunião.
 */
export function getVendaReferenciaDate(row: unknown): string {
  const { raw } = getVendaReferenciaRaw(row);
  return raw ? extractVendaIsoDate(raw) : '';
}

/**
 * Mês de referência YYYY-MM para Vendas Consultores / Relatórios / Comissões / Reunião.
 */
export function getVendaReferenciaMonth(row: unknown): string {
  const dateIso = getVendaReferenciaDate(row);
  return dateIso ? dateIso.slice(0, 7) : '';
}

/**
 * Data e hora da data de referência (retorna null se a data de referência escolhida não tiver horário).
 */
export function getVendaReferenciaDateTime(row: unknown): VendaReferenciaDateTimeResult | null {
  const { raw, source } = getVendaReferenciaRaw(row);
  if (!raw) return null;
  const parts = extractVendaDateTimeParts(raw);
  if (!parts) return null;
  return { ...parts, source };
}

export function getVendaEmissaoRaw(row: unknown): string { const containers = getObjectContainers(row); return containers.length ? pickFromKeys(containers, EMISSAO_KEYS) : ''; } export function getVendaEmissaoDateTime(row: unknown) { const raw = getVendaEmissaoRaw(row); return raw ? extractVendaDateTimeParts(raw) : null; } export function getVendaEmissaoDate(row: unknown): string { const raw = getVendaEmissaoRaw(row); return raw ? extractVendaIsoDate(raw) : ''; } export function getVendaReferenciaSourceLabel(source: VendaReferenciaDateSource): string {
  switch (source) {
    case 'conclusao':
      return 'Conclusão / fechamento / faturamento';
    case 'entrega':
      return 'Data de entrega (sem coluna de conclusão)';
    case 'emissao':
      return 'Emissão (fallback — sem data de conclusão ou entrega)';
    default:
      return 'Sem data válida';
  }
}
