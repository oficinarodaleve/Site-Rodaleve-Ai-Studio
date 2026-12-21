import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeRelatorioKpisFromObterDados,
  parseObterDadosRelatorio,
  parseObterDadosSeguradoras,
} from '../src/utils/microworkObterDados.ts';
import {
  getPersistedMwSnapshot,
  ingestMwSnapshot,
  queryMicroWorkViaAgent,
  resetMwAgentMemoryForTests,
} from '../src/server/mwAgent.ts';

test('parseObterDadosSeguradoras lê response.Data e mapeia todos os 13 campos solicitados', () => {
  const rawPayload = {
    Data: [
      {
        N_eee__aaa_O_bbb_S_bbb_: '205821',
        Tipo_aaa_O_bbb_S_bbb_: 'SEGURADORA',
        Emissão: '16/12/2026',
        Consultor: 'Ana Caroline',
        Pessoa: 'Carlos Pereira',
        Seguradora: 'Porto Seguro',
        Modelo: 'CB 300F Twister',
        Placa: 'RDL1A23',
        Chassi: '9C2NC4900KR001234',
        Total_aaa_Serviço: '350,50',
        Total_aaa_Mercadoria: '820,00',
        Valor_aaa_Total: '1.170,50',
        Dias_aaa_Oficina: '4',
      },
    ],
  };

  const rows = parseObterDadosSeguradoras(rawPayload);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    numeroOs: '205821',
    tipo: 'SEGURADORA',
    emissao: '16/12/2026',
    consultor: 'Ana Caroline',
    cliente: 'Carlos Pereira',
    seguradora: 'Porto Seguro',
    modelo: 'CB 300F Twister',
    placa: 'RDL1A23',
    chassi: '9C2NC4900KR001234',
    totalServico: 350.5,
    totalMercadoria: 820,
    valorTotal: 1170.5,
    diasOficina: 4,
  });
});

test('parseObterDadosRelatorio mapeia os 25 campos e calcula KPIs sem duplicar OS (ex.: OS 205821)', () => {
  const rawPayload = {
    Data: [
      {
        N_eee__aaa_O_bbb_S_bbb_: '205821',
        Tipo_aaa_O_bbb_S_bbb_: 'REVISÃO',
        Consultor: 'Lazaro Victor',
        Pessoa: 'João Silva',
        Modelo: 'CG 160 Titan',
        Placa: 'RDL9Z99',
        Chassi: '9C2KC2200KR009999',
        Data_aaa_Emissão: '2026-12-10',
        Emissão: '10/12/2026',
        Conclusão: '12/12/2026',
        Qtde_aaa_O_bbb_S_bbb_: 1,
        Contar_aaa_OS: 1,
        Qtde_aaa_Passagem: 1,
        Contar_aaa_Passagem: 1,
        Total_aaa_Serviço: 200,
        Total_aaa_Mercadoria: 300,
        Total_aaa_Revisão: 200,
        Total_aaa_Cortesia: 0,
        Total_aaa_Desconto: 20,
        Valor_aaa_Total: 480,
        Valor_aaa_Lucro_aaa_Mercadorias: 110,
        Dias_aaa_Oficina: 2,
        TMO_aaa_Serviço_aaa_Centesimal: 1.5,
        TMO_aaa_Apontamento_aaa_Centesimal: 1.25,
        TMO_aaa_Tabela_aaa_Centesimal: 1.6,
      },
      {
        N_eee__aaa_O_bbb_S_bbb_: '205821',
        Tipo_aaa_O_bbb_S_bbb_: 'REVISÃO',
        Consultor: 'Lazaro Victor',
        Pessoa: 'João Silva',
        Modelo: 'CG 160 Titan',
        Placa: 'RDL9Z99',
        Chassi: '9C2KC2200KR009999',
        Data_aaa_Emissão: '2026-12-10',
        Emissão: '10/12/2026',
        Conclusão: '12/12/2026',
        Qtde_aaa_O_bbb_S_bbb_: 0,
        Contar_aaa_OS: 0,
        Qtde_aaa_Passagem: 0,
        Contar_aaa_Passagem: 0,
        Total_aaa_Serviço: 100,
        Total_aaa_Mercadoria: 150,
        Total_aaa_Revisão: 100,
        Total_aaa_Cortesia: 15,
        Total_aaa_Desconto: 0,
        Valor_aaa_Total: 250,
        Valor_aaa_Lucro_aaa_Mercadorias: 55,
        Dias_aaa_Oficina: 2,
        TMO_aaa_Serviço_aaa_Centesimal: 0.75,
        TMO_aaa_Apontamento_aaa_Centesimal: 0.5,
        TMO_aaa_Tabela_aaa_Centesimal: 0.8,
      },
      {
        N_eee__aaa_O_bbb_S_bbb_: '205822',
        Tipo_aaa_O_bbb_S_bbb_: 'NORMAL',
        Consultor: 'Kailane Almeida',
        Pessoa: 'Maria Souza',
        Modelo: 'XRE 300',
        Placa: 'ABC1D23',
        Chassi: '9C2ND1110KR005555',
        Data_aaa_Emissão: '2026-12-14',
        Emissão: '14/12/2026',
        Conclusão: '15/12/2026',
        Qtde_aaa_O_bbb_S_bbb_: 1,
        Contar_aaa_OS: 1,
        Qtde_aaa_Passagem: 1,
        Contar_aaa_Passagem: 1,
        Total_aaa_Serviço: 400,
        Total_aaa_Mercadoria: 550,
        Total_aaa_Revisão: 0,
        Total_aaa_Cortesia: 0,
        Total_aaa_Desconto: 50,
        Valor_aaa_Total: 900,
        Valor_aaa_Lucro_aaa_Mercadorias: 185,
        Dias_aaa_Oficina: 1,
        TMO_aaa_Serviço_aaa_Centesimal: 2.0,
        TMO_aaa_Apontamento_aaa_Centesimal: 1.9,
        TMO_aaa_Tabela_aaa_Centesimal: 2.1,
      },
    ],
  };

  const rows = parseObterDadosRelatorio(rawPayload);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].numeroOs, '205821');
  assert.equal(rows[0].tmoServicoCentesimal, 1.5);
  assert.equal(rows[0].tmoApontamentoCentesimal, 1.25);
  assert.equal(rows[0].tmoTabelaCentesimal, 1.6);

  const kpis = computeRelatorioKpisFromObterDados(rows);
  assert.equal(kpis.totalRows, 3);
  assert.equal(kpis.distinctOsCount, 2);
  assert.equal(kpis.qtdeOs, 2);
  assert.equal(kpis.passagens, 2);
  assert.equal(kpis.countingStrategy, 'explicit-passagem');
  // Valores monetários somados em todas as 3 linhas válidas
  assert.equal(kpis.totalServico, 700);
  assert.equal(kpis.totalMercadoria, 1000);
  assert.equal(kpis.totalRevisao, 300);
  assert.equal(kpis.totalCortesia, 15);
  assert.equal(kpis.totalDesconto, 70);
  assert.equal(kpis.valorTotal, 1630);
  assert.equal(kpis.lucroMercadorias, 350);
  assert.equal(kpis.ticketPorPassagem, 815);
  assert.equal(kpis.tmoServicoCentesimal, 4.25);
  assert.equal(kpis.tmoApontamentoCentesimal, 3.65);
  assert.equal(kpis.tmoTabelaCentesimal, 4.5);

  // Sem flags explícitas, deduplica por numeroOs automaticamente
  const dedupKpis = computeRelatorioKpisFromObterDados(
    rows.map((r) => ({ ...r, qtdeOs: 0, contarOs: 0, qtdePassagem: 0, contarPassagem: 0 }))
  );
  assert.equal(dedupKpis.qtdeOs, 2);
  assert.equal(dedupKpis.passagens, 2);
  assert.equal(dedupKpis.countingStrategy, 'deduplicated-os');
  assert.equal(dedupKpis.valorTotal, 1630);
});

test('ingestMwSnapshot salva snapshot válido e nunca sobrescreve com Data: [] ou erro Cloudflare 403/502', async () => {
  resetMwAgentMemoryForTests();

  const savedSeg = await ingestMwSnapshot({
    context: 'seguradoras',
    rawPayload: {
      Data: [
        {
          N_eee__aaa_O_bbb_S_bbb_: '205821',
          Tipo_aaa_O_bbb_S_bbb_: 'SEGURADORA',
          Emissão: '2026-12-16',
          Consultor: 'Ana Caroline',
          Pessoa: 'Cliente Teste',
          Seguradora: 'Porto Seguro',
          Modelo: 'CG 160 Fan',
          Placa: 'RDL2B34',
          Chassi: '9C2KC2200KR001111',
          Total_aaa_Serviço: 180,
          Total_aaa_Mercadoria: 420,
          Valor_aaa_Total: 600,
          Dias_aaa_Oficina: 3,
        },
      ],
    },
  });

  assert.equal(savedSeg.ok, true);
  assert.equal(savedSeg.source, 'synced-snapshot');
  assert.equal(savedSeg.rowCount, 1);
  assert.equal(savedSeg.seguradorasNormalized?.[0]?.chassi, '9C2KC2200KR001111');
  assert.equal(savedSeg.seguradorasCandidates?.[0]?.os_number, '205821');
  assert.equal(savedSeg.seguradorasCandidates?.[0]?.plate, 'RDL2B34');

  // Data: [] NÃO deve sobrescrever o snapshot válido
  const emptySeg = await ingestMwSnapshot({
    context: 'seguradoras',
    rawPayload: { Data: [] },
  });
  assert.equal(emptySeg.ok, false);
  assert.equal(emptySeg.status, 422);
  assert.equal(emptySeg.code, 'MICROWORK_EMPTY_RESULT');
  assert.equal(emptySeg.snapshot?.rowCount, 1);

  // Erro 502 / Cloudflare 403 NÃO deve sobrescrever o snapshot válido
  const cfFetch = (async () =>
    new Response('<title>Just a moment...</title>', {
      status: 403,
      headers: { 'content-type': 'text/html', 'cf-mitigated': 'challenge' },
    })) as typeof fetch;

  const cfRes = await queryMicroWorkViaAgent({
    context: 'seguradoras',
    overrideCredentials: { schema: 'org000485', token: 'tok-test-123456' },
    fetchImpl: cfFetch,
  });
  assert.equal(cfRes.ok, false);
  assert.equal(cfRes.code, 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK');
  assert.equal(cfRes.snapshot?.rowCount, 1);

  const persistedAfterErrors = await getPersistedMwSnapshot('seguradoras');
  assert.ok(persistedAfterErrors);
  assert.equal(persistedAfterErrors.rowCount, 1);
  assert.equal(persistedAfterErrors.seguradorasCandidates?.[0]?.os_number, '205821');
});
