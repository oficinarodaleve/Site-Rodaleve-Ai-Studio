import type { PerformancePersonRow, ProductSaleRecord } from '../types/relatorio.ts';
import type { ImportedSpreadsheetRow } from './localSpreadsheetImport.ts';
import { splitUniqueTecnicoNames } from './boxNormalize.ts';
import { normalizeKey, sameConsultorName } from './comissoesBonificacoes.ts';

export type RankingSortMetric =
  | 'passagens'
  | 'maoDeObra'
  | 'mercadorias'
  | 'staff'
  | 'pneus'
  | 'acessorios'
  | 'proHonda'
  | 'vendas';

export interface RankingPersonRow extends PerformancePersonRow {
  staff: number;
  pneus: number;
  acessorios: number;
  proHonda: number;
}

function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function cleanText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/\s+/g, ' ').trim();
}

function extractProductSaleValue(rec: ProductSaleRecord): number {
  const recWithExtras = rec as ProductSaleRecord & { grossValue?: number; netValue?: number };
  const raw = recWithExtras.totalValue ?? recWithExtras.grossValue ?? recWithExtras.netValue ?? 0;
  return Number.isFinite(Number(raw)) ? Number(raw) : 0;
}

function addCategoryValue(row: RankingPersonRow, rec: ProductSaleRecord, share = 1): void {
  const value = extractProductSaleValue(rec) / Math.max(1, share);
  if (!Number.isFinite(value)) return;
  switch (rec.category) {
    case 'staff':
      row.staff += value;
      break;
    case 'pneus':
      row.pneus += value;
      break;
    case 'acessorios_honda_store':
      row.acessorios += value;
      break;
    case 'pro_honda':
      row.proHonda += value;
      break;
  }
}

function createEmptyRankingRow(nome: string): RankingPersonRow {
  return {
    nome,
    passagens: 0,
    vendas: 0,
    maoDeObra: 0,
    mercadorias: 0,
    staff: 0,
    pneus: 0,
    acessorios: 0,
    proHonda: 0,
  };
}

function finalizeAndSortRankings(
  rows: RankingPersonRow[],
  sortBy: RankingSortMetric = 'passagens'
): RankingPersonRow[] {
  return rows
    .map((r) => ({
      ...r,
      vendas: roundCurrency(r.vendas),
      maoDeObra: roundCurrency(r.maoDeObra),
      mercadorias: roundCurrency(r.mercadorias),
      staff: roundCurrency(r.staff),
      pneus: roundCurrency(r.pneus),
      acessorios: roundCurrency(r.acessorios),
      proHonda: roundCurrency(r.proHonda),
    }))
    .sort((a, b) => {
      const diff = (b[sortBy] ?? 0) - (a[sortBy] ?? 0);
      if (diff !== 0) return diff;
      if (b.passagens !== a.passagens) return b.passagens - a.passagens;
      if (b.vendas !== a.vendas) return b.vendas - a.vendas;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
}

/**
 * Monta rankings de Consultor e Técnico combinando métricas de O.S. (passagens, mão de obra, mercadoria)
 * com vendas de produtos nas categorias Staff, Pneus, Acessórios e Pro Honda.
 * Ordenação padrão: mais passagens de O.S. primeiro.
 */
export function buildConsultorAndTecnicoRankings(params: {
  performanceConsultor: PerformancePersonRow[];
  performanceTecnico: PerformancePersonRow[];
  productRecords: ProductSaleRecord[];
  osRows?: ImportedSpreadsheetRow[];
  sortConsultorBy?: RankingSortMetric;
  sortTecnicoBy?: RankingSortMetric;
  includeConsultorFromProducts?: boolean;
}): {
  consultores: RankingPersonRow[];
  tecnicos: RankingPersonRow[];
} {
  const {
    performanceConsultor,
    performanceTecnico,
    productRecords,
    osRows = [],
    sortConsultorBy = 'passagens',
    sortTecnicoBy = 'passagens',
    includeConsultorFromProducts = true,
  } = params;

  // 1) Ranking de Consultores
  const consultorRows: RankingPersonRow[] = performanceConsultor.map((base) => ({
    ...createEmptyRankingRow(base.nome),
    ...base,
  }));

  for (const rec of productRecords) {
    const seller = cleanText(rec.consultant);
    if (!seller) continue;
    let target = consultorRows.find((r) => sameConsultorName(r.nome, seller));
    if (!target && includeConsultorFromProducts) {
      target = createEmptyRankingRow(seller);
      consultorRows.push(target);
    }
    if (target) {
      addCategoryValue(target, rec, 1);
    }
  }

  // 2) Ranking de Técnicos
  const tecnicoRows: RankingPersonRow[] = performanceTecnico.map((base) => ({
    ...createEmptyRankingRow(base.nome),
    ...base,
  }));

  // Indexa Nº da O.S. -> Técnicos daquela O.S. para atribuir vendas vinculadas ao número do documento
  const osToTecnicos = new Map<string, string[]>();
  for (const row of osRows) {
    const osKey = cleanText(row.cells.numeroOs).toUpperCase();
    const tecRaw = cleanText(row.cells.tecnico);
    if (!osKey || !tecRaw) continue;
    const names = splitUniqueTecnicoNames(tecRaw);
    if (names.length > 0) {
      osToTecnicos.set(osKey, names);
    }
  }

  for (const rec of productRecords) {
    const docNum = cleanText(rec.documentNumber).toUpperCase();
    const matchedTecsByOs = docNum ? osToTecnicos.get(docNum) : undefined;
    if (matchedTecsByOs && matchedTecsByOs.length > 0) {
      const share = matchedTecsByOs.length;
      for (const tecName of matchedTecsByOs) {
        let target = tecnicoRows.find((r) => sameConsultorName(r.nome, tecName));
        if (!target) {
          target = createEmptyRankingRow(tecName);
          tecnicoRows.push(target);
        }
        addCategoryValue(target, rec, share);
      }
      continue;
    }

    // Fallback seguro: se o vendedor da linha do produto corresponde diretamente a um técnico listado
    // (e não a um consultor distinto), atribui ao técnico correspondente.
    const seller = cleanText(rec.consultant);
    if (!seller) continue;
    const sellerKey = normalizeKey(seller);
    if (!sellerKey) continue;
    const matchedTec = tecnicoRows.find((r) => sameConsultorName(r.nome, seller));
    const matchedCons = consultorRows.find((r) => sameConsultorName(r.nome, seller));
    if (matchedTec && !matchedCons) {
      addCategoryValue(matchedTec, rec, 1);
    }
  }

  return {
    consultores: finalizeAndSortRankings(consultorRows, sortConsultorBy),
    tecnicos: finalizeAndSortRankings(tecnicoRows, sortTecnicoBy),
  };
}
