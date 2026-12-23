import { extractOrdersArrayFromPayload } from './boxNormalize.ts';

export interface NormalizedObterDadosSeguradoraRow {
  numeroOs: string;
  tipo: string;
  emissao: string;
  consultor: string;
  cliente: string;
  seguradora: string;
  modelo: string;
  placa: string;
  chassi: string;
  totalServico: number;
  totalMercadoria: number;
  valorTotal: number;
  diasOficina: number;
}

export interface NormalizedObterDadosRelatorioRow {
  numeroOs: string;
  tipoOs: string;
  consultor: string;
  cliente: string;
  modelo: string;
  placa: string;
  chassi: string;
  dataEmissao: string;
  emissao: string;
  conclusao: string;
  qtdeOs: number;
  contarOs: number;
  qtdePassagem: number;
  contarPassagem: number;
  totalServico: number;
  totalMercadoria: number;
  totalRevisao: number;
  totalCortesia: number;
  totalDesconto: number;
  valorTotal: number;
  lucroMercadorias: number;
  diasOficina: number;
  tmoServicoCentesimal: number;
  tmoApontamentoCentesimal: number;
  tmoTabelaCentesimal: number;
}

export interface ObterDadosRelatorioKpis {
  totalRows: number;
  distinctOsCount: number;
  qtdeOs: number;
  passagens: number;
  totalServico: number;
  totalMercadoria: number;
  totalRevisao: number;
  totalCortesia: number;
  totalDesconto: number;
  valorTotal: number;
  lucroMercadorias: number;
  ticketPorPassagem: number;
  tmoServicoCentesimal: number;
  tmoApontamentoCentesimal: number;
  tmoTabelaCentesimal: number;
  countingStrategy: 'explicit-passagem' | 'explicit-os' | 'deduplicated-os';
}

function roundMoney2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function pickObterDadosRaw(row: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(row, key) && row[key] !== undefined) {
      return row[key];
    }
  }
  const lowerMap = new Map<string, string>();
  for (const existing of Object.keys(row)) {
    lowerMap.set(existing.toLowerCase(), existing);
  }
  for (const key of keys) {
    const matched = lowerMap.get(key.toLowerCase());
    if (matched !== undefined && row[matched] !== undefined) {
      return row[matched];
    }
  }
  return undefined;
}

function pickObterDadosString(row: Record<string, unknown>, keys: readonly string[]): string {
  const val = pickObterDadosRaw(row, keys);
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim();
  return '';
}

export function parseObterDadosNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  if (typeof value !== 'string') {
    return 0;
  }
  const trimmed = value.replace(/[R$\s]/g, '').trim();
  if (!trimmed) return 0;

  const hasComma = trimmed.includes(',');
  const hasDot = trimmed.includes('.');
  let normalized = trimmed;

  if (hasComma && hasDot) {
    if (trimmed.lastIndexOf(',') > trimmed.lastIndexOf('.')) {
      normalized = trimmed.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = trimmed.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = trimmed.replace(',', '.');
  }

  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseObterDadosCount(value: unknown): number {
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') {
    const norm = value.trim().toLowerCase();
    if (!norm || norm === 'nao' || norm === 'não' || norm === 'false' || norm === 'null') {
      return 0;
    }
    if (norm === 'sim' || norm === 'true') {
      return 1;
    }
  }
  const n = parseObterDadosNumber(value);
  return n > 0 ? n : 0;
}

/**
 * Extrai o array de registros de uma resposta real de
 * `POST https://microworkcloud.com.br/Relatorio/ObterDados?__cnv=...&schema=org000485`
 * (`{ Data: [...] }`) ou de formatos alternativos (array direto, `data`, `rows`, `snapshot`).
 */
export function extractObterDadosRows(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    );
  }
  if (!payload || typeof payload !== 'object') {
    return [];
  }

  const obj = payload as Record<string, unknown>;
  if (Array.isArray(obj.Data)) {
    return obj.Data.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    );
  }

  const extracted = extractOrdersArrayFromPayload(payload);
  if (!Array.isArray(extracted)) return [];
  return extracted.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item)
  );
}

/**
 * Mapeia uma linha do `ObterDados` (`{ Data: [...] }`) para o formato normalizado de Seguradoras.
 */
export function parseObterDadosSeguradoraRow(
  row: Record<string, unknown>
): NormalizedObterDadosSeguradoraRow {
  const totalServico = roundMoney2(
    parseObterDadosNumber(
      pickObterDadosRaw(row, [
        'Total_aaa_Serviço',
        'Total_aaa_Servico',
        'TotalServico',
        'TotalServicos',
        'ValorServico',
        'ValorServicos',
        'ValorMaoDeObra',
        'totalServico',
      ])
    )
  );
  const totalMercadoria = roundMoney2(
    parseObterDadosNumber(
      pickObterDadosRaw(row, [
        'Total_aaa_Mercadoria',
        'TotalMercadoria',
        'TotalMercadorias',
        'ValorMercadoria',
        'ValorMercadorias',
        'totalMercadoria',
      ])
    )
  );
  const valorTotalRaw = roundMoney2(
    parseObterDadosNumber(
      pickObterDadosRaw(row, [
        'Valor_aaa_Total',
        'ValorTotal',
        'TotalOS',
        'TotalGeral',
        'valorTotal',
      ])
    )
  );

  return {
    numeroOs: pickObterDadosString(row, [
      'N_eee__aaa_O_bbb_S_bbb_',
      'NumeroOS',
      'numero_os',
      'numeroOs',
      'Numero',
      'OS',
      'Os',
      'CodigoOS',
      'IdOS',
      'numeroos',
    ]),
    tipo: pickObterDadosString(row, [
      'Tipo_aaa_O_bbb_S_bbb_',
      'TipoOS',
      'DescricaoTipoOS',
      'OSTipo',
      'Tipo',
      'tipo',
    ]),
    emissao: pickObterDadosString(row, [
      'Emissão',
      'Emissao',
      'Data_aaa_Emissão',
      'Data_aaa_Emissao',
      'DataEmissao',
      'DataAbertura',
      'Data',
      'emissao',
      'data_abertura',
    ]),
    consultor: pickObterDadosString(row, [
      'Consultor',
      'consultor',
      'NomeConsultor',
      'Atendente',
      'consultor_nome',
    ]),
    cliente: pickObterDadosString(row, [
      'Pessoa',
      'pessoa',
      'Nome_aaa_Pessoa',
      'NomePessoa',
      'Cliente',
      'cliente',
      'NomeCliente',
      'Nome_aaa_Cliente',
      'Pessoa_aaa_Cliente',
      'Proprietario',
      'nomecliente',
    ]),
    seguradora: pickObterDadosString(row, [
      'Seguradora',
      'seguradora',
      'Seguradora_aaa_Associacao',
      'Associacao_aaa_Seguradora',
      'NomeSeguradora',
      'Nome_aaa_Seguradora',
      'Associacao',
      'EmpresaSeguradora',
      'Razao_aaa_Social',
      'RazaoSocial',
      'Tipo_aaa_O_bbb_S_bbb_',
      'TipoOS',
    ]),
    modelo: pickObterDadosString(row, [
      'Modelo',
      'modelo',
      'ModeloVeiculo',
      'Veiculo',
      'DescricaoModelo',
      'modeloveiculo',
    ]),
    placa: pickObterDadosString(row, [
      'Placa',
      'placa',
      'PlacaVeiculo',
      'placaveiculo',
    ]),
    chassi: pickObterDadosString(row, [
      'Chassi',
      'chassi',
      'NumeroChassi',
      'ChassiVeiculo',
    ]),
    totalServico,
    totalMercadoria,
    valorTotal: valorTotalRaw > 0 ? valorTotalRaw : roundMoney2(totalServico + totalMercadoria),
    diasOficina: parseObterDadosNumber(
      pickObterDadosRaw(row, ['Dias_aaa_Oficina', 'DiasOficina', 'diasOficina'])
    ),
  };
}

export function parseObterDadosSeguradoras(payload: unknown): NormalizedObterDadosSeguradoraRow[] {
  return extractObterDadosRows(payload).map((row) => parseObterDadosSeguradoraRow(row));
}

/**
 * Mapeia uma linha do `ObterDados` (`{ Data: [...] }`) para o formato normalizado de Relatório.
 */
export function parseObterDadosRelatorioRow(
  row: Record<string, unknown>
): NormalizedObterDadosRelatorioRow {
  const totalServico = roundMoney2(
    parseObterDadosNumber(
      pickObterDadosRaw(row, [
        'Total_aaa_Serviço',
        'Total_aaa_Servico',
        'TotalServico',
        'ValorServico',
        'ValorMaoDeObra',
        'totalServico',
      ])
    )
  );
  const totalMercadoria = roundMoney2(
    parseObterDadosNumber(
      pickObterDadosRaw(row, [
        'Total_aaa_Mercadoria',
        'TotalMercadoria',
        'ValorMercadoria',
        'totalMercadoria',
      ])
    )
  );
  const valorTotalRaw = roundMoney2(
    parseObterDadosNumber(
      pickObterDadosRaw(row, [
        'Valor_aaa_Total',
        'ValorTotal',
        'TotalOS',
        'TotalGeral',
        'valorTotal',
      ])
    )
  );

  return {
    numeroOs: pickObterDadosString(row, [
      'N_eee__aaa_O_bbb_S_bbb_',
      'NumeroOS',
      'numero_os',
      'numeroOs',
      'Numero',
      'OS',
      'IdOS',
    ]),
    tipoOs: pickObterDadosString(row, [
      'Tipo_aaa_O_bbb_S_bbb_',
      'TipoOS',
      'DescricaoTipoOS',
      'OSTipo',
      'Tipo',
      'tipoOs',
    ]),
    consultor: pickObterDadosString(row, [
      'Consultor',
      'consultor',
      'NomeConsultor',
      'Atendente',
    ]),
    cliente: pickObterDadosString(row, [
      'Pessoa',
      'pessoa',
      'Cliente',
      'cliente',
      'NomeCliente',
      'Proprietario',
    ]),
    modelo: pickObterDadosString(row, [
      'Modelo',
      'modelo',
      'ModeloVeiculo',
      'Veiculo',
      'DescricaoModelo',
    ]),
    placa: pickObterDadosString(row, ['Placa', 'placa', 'PlacaVeiculo']),
    chassi: pickObterDadosString(row, ['Chassi', 'chassi', 'NumeroChassi']),
    dataEmissao: pickObterDadosString(row, [
      'Data_aaa_Emissão',
      'Data_aaa_Emissao',
      'DataEmissao',
      'dataEmissao',
    ]),
    emissao: pickObterDadosString(row, [
      'Emissão',
      'Emissao',
      'Data_aaa_Emissão',
      'Data_aaa_Emissao',
      'DataEmissao',
      'emissao',
    ]),
    conclusao: pickObterDadosString(row, [
      'Conclusão',
      'Conclusao',
      'Data_aaa_Conclusão',
      'Data_aaa_Conclusao',
      'DataFechamento',
      'DataConclusao',
      'conclusao',
    ]),
    qtdeOs: parseObterDadosCount(
      pickObterDadosRaw(row, ['Qtde_aaa_O_bbb_S_bbb_', 'QtdeOS', 'qtdeOs'])
    ),
    contarOs: parseObterDadosCount(
      pickObterDadosRaw(row, ['Contar_aaa_OS', 'ContarOS', 'contarOs'])
    ),
    qtdePassagem: parseObterDadosCount(
      pickObterDadosRaw(row, ['Qtde_aaa_Passagem', 'QtdePassagem', 'qtdePassagem'])
    ),
    contarPassagem: parseObterDadosCount(
      pickObterDadosRaw(row, ['Contar_aaa_Passagem', 'ContarPassagem', 'contarPassagem'])
    ),
    totalServico,
    totalMercadoria,
    totalRevisao: roundMoney2(
      parseObterDadosNumber(
        pickObterDadosRaw(row, [
          'Total_aaa_Revisão',
          'Total_aaa_Revisao',
          'TotalRevisao',
          'ValorRevisao',
          'totalRevisao',
        ])
      )
    ),
    totalCortesia: roundMoney2(
      parseObterDadosNumber(
        pickObterDadosRaw(row, [
          'Total_aaa_Cortesia',
          'TotalCortesia',
          'ValorCortesia',
          'totalCortesia',
        ])
      )
    ),
    totalDesconto: roundMoney2(
      parseObterDadosNumber(
        pickObterDadosRaw(row, [
          'Total_aaa_Desconto',
          'TotalDesconto',
          'ValorDesconto',
          'totalDesconto',
        ])
      )
    ),
    valorTotal: valorTotalRaw > 0 ? valorTotalRaw : roundMoney2(totalServico + totalMercadoria),
    lucroMercadorias: roundMoney2(
      parseObterDadosNumber(
        pickObterDadosRaw(row, [
          'Valor_aaa_Lucro_aaa_Mercadorias',
          'ValorLucroMercadorias',
          'LucroMercadorias',
          'LucroPecas',
          'lucroMercadorias',
        ])
      )
    ),
    diasOficina: parseObterDadosNumber(
      pickObterDadosRaw(row, ['Dias_aaa_Oficina', 'DiasOficina', 'diasOficina'])
    ),
    tmoServicoCentesimal: roundMoney2(
      parseObterDadosNumber(
        pickObterDadosRaw(row, [
          'TMO_aaa_Serviço_aaa_Centesimal',
          'TMO_aaa_Servico_aaa_Centesimal',
          'tmoServicoCentesimal',
        ])
      )
    ),
    tmoApontamentoCentesimal: roundMoney2(
      parseObterDadosNumber(
        pickObterDadosRaw(row, [
          'TMO_aaa_Apontamento_aaa_Centesimal',
          'tmoApontamentoCentesimal',
        ])
      )
    ),
    tmoTabelaCentesimal: roundMoney2(
      parseObterDadosNumber(
        pickObterDadosRaw(row, [
          'TMO_aaa_Tabela_aaa_Centesimal',
          'tmoTabelaCentesimal',
        ])
      )
    ),
  };
}

export function parseObterDadosRelatorio(payload: unknown): NormalizedObterDadosRelatorioRow[] {
  return extractObterDadosRows(payload).map((row) => parseObterDadosRelatorioRow(row));
}

/**
 * Calcula KPIs do relatório sem duplicar OS:
 * - Soma valores monetários sobre TODAS as linhas válidas;
 * - Conta OS e passagens usando `Qtde_aaa_O_bbb_S_bbb_` / `Contar_aaa_OS` e
 *   `Qtde_aaa_Passagem` / `Contar_aaa_Passagem`, ou deduplicando por `numeroOs`.
 */
export function computeRelatorioKpisFromObterDados(
  rows: NormalizedObterDadosRelatorioRow[]
): ObterDadosRelatorioKpis {
  let totalServico = 0;
  let totalMercadoria = 0;
  let totalRevisao = 0;
  let totalCortesia = 0;
  let totalDesconto = 0;
  let valorTotal = 0;
  let lucroMercadorias = 0;
  let tmoServicoCentesimal = 0;
  let tmoApontamentoCentesimal = 0;
  let tmoTabelaCentesimal = 0;

  let qtdeOsFlagSum = 0;
  let contarOsFlagSum = 0;
  let qtdePassagemFlagSum = 0;
  let contarPassagemFlagSum = 0;
  const distinctOs = new Set<string>();

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    const osKey = (r.numeroOs || '').replace(/\s+/g, '').toUpperCase();
    distinctOs.add(osKey || `__row_${i}`);

    totalServico += r.totalServico;
    totalMercadoria += r.totalMercadoria;
    totalRevisao += r.totalRevisao;
    totalCortesia += r.totalCortesia;
    totalDesconto += r.totalDesconto;
    valorTotal += r.valorTotal;
    lucroMercadorias += r.lucroMercadorias;
    tmoServicoCentesimal += r.tmoServicoCentesimal;
    tmoApontamentoCentesimal += r.tmoApontamentoCentesimal;
    tmoTabelaCentesimal += r.tmoTabelaCentesimal;

    qtdeOsFlagSum += r.qtdeOs;
    contarOsFlagSum += r.contarOs;
    qtdePassagemFlagSum += r.qtdePassagem;
    contarPassagemFlagSum += r.contarPassagem;
  }

  const distinctOsCount = distinctOs.size;
  const explicitOsCount =
    qtdeOsFlagSum > 0 ? Math.round(qtdeOsFlagSum) : Math.round(contarOsFlagSum);
  const qtdeOs = explicitOsCount > 0 ? explicitOsCount : distinctOsCount;

  const explicitPassagensCount =
    qtdePassagemFlagSum > 0 ? Math.round(qtdePassagemFlagSum) : Math.round(contarPassagemFlagSum);
  const passagens = explicitPassagensCount > 0 ? explicitPassagensCount : qtdeOs;

  const countingStrategy: ObterDadosRelatorioKpis['countingStrategy'] =
    explicitPassagensCount > 0
      ? 'explicit-passagem'
      : explicitOsCount > 0
        ? 'explicit-os'
        : 'deduplicated-os';

  const valorTotalRounded = roundMoney2(valorTotal);
  const ticketPorPassagem = passagens > 0 ? roundMoney2(valorTotalRounded / passagens) : 0;

  return {
    totalRows: rows.length,
    distinctOsCount,
    qtdeOs,
    passagens,
    totalServico: roundMoney2(totalServico),
    totalMercadoria: roundMoney2(totalMercadoria),
    totalRevisao: roundMoney2(totalRevisao),
    totalCortesia: roundMoney2(totalCortesia),
    totalDesconto: roundMoney2(totalDesconto),
    valorTotal: valorTotalRounded,
    lucroMercadorias: roundMoney2(lucroMercadorias),
    ticketPorPassagem,
    tmoServicoCentesimal: roundMoney2(tmoServicoCentesimal),
    tmoApontamentoCentesimal: roundMoney2(tmoApontamentoCentesimal),
    tmoTabelaCentesimal: roundMoney2(tmoTabelaCentesimal),
    countingStrategy,
  };
}
