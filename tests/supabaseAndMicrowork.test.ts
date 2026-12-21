import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMicroWorkFilterString,
  buildMicroWorkTerceiroPayload,
  fetchMicroWorkTerceiroViaProxy,
  MICROWORK_DEFAULT_EMPRESAS,
  MICROWORK_DEFAULT_IDIOMA,
  MICROWORK_PROFILES,
  MICROWORK_TERCEIRO_URL,
} from '../src/utils/microworkProfiles.ts';
import {
  getSupabaseClient,
  mapInsurerOrderToRodaleveOsRow,
  mapRodaleveOsRowToInsurerOrder,
  NATIVE_SUPABASE_TABLES_SQL,
} from '../src/lib/supabaseClient.ts';
import type { InsurerOrder } from '../src/types.ts';

test('MICROWORK_PROFILES define IDs exatos, ididioma=1 e listaempresas=[1,2,3] para os 3 contextos', () => {
  assert.equal(MICROWORK_TERCEIRO_URL, 'https://microworkcloud.com.br/api/integracao/terceiro');
  assert.equal(MICROWORK_DEFAULT_IDIOMA, 1);
  assert.deepEqual(MICROWORK_DEFAULT_EMPRESAS, [1, 2, 3]);

  // 1. Box
  assert.equal(MICROWORK_PROFILES.box.idrelatorioconfiguracao, 190);
  assert.equal(MICROWORK_PROFILES.box.idrelatorioconsulta, 95);
  assert.equal(MICROWORK_PROFILES.box.idrelatorioconfiguracaoleiaute, 190);
  assert.equal(MICROWORK_PROFILES.box.idrelatoriousuarioleiaute, 400);
  assert.equal(MICROWORK_PROFILES.box.ididioma, 1);
  assert.deepEqual(MICROWORK_PROFILES.box.listaempresas, [1, 2, 3]);

  // 2. Relatório
  assert.equal(MICROWORK_PROFILES.relatorio.idrelatorioconfiguracao, 188);
  assert.equal(MICROWORK_PROFILES.relatorio.idrelatorioconsulta, 95);
  assert.equal(MICROWORK_PROFILES.relatorio.idrelatorioconfiguracaoleiaute, 188);
  assert.equal(MICROWORK_PROFILES.relatorio.idrelatoriousuarioleiaute, 16);
  assert.equal(MICROWORK_PROFILES.relatorio.ididioma, 1);
  assert.deepEqual(MICROWORK_PROFILES.relatorio.listaempresas, [1, 2, 3]);

  // 3. Seguradoras
  assert.equal(MICROWORK_PROFILES.seguradoras.idrelatorioconfiguracao, 190);
  assert.equal(MICROWORK_PROFILES.seguradoras.idrelatorioconsulta, 95);
  assert.equal(MICROWORK_PROFILES.seguradoras.idrelatorioconfiguracaoleiaute, 190);
  assert.equal(MICROWORK_PROFILES.seguradoras.idrelatoriousuarioleiaute, 228);
  assert.equal(MICROWORK_PROFILES.seguradoras.ididioma, 1);
  assert.deepEqual(MICROWORK_PROFILES.seguradoras.listaempresas, [1, 2, 3]);
});

test('buildMicroWorkFilterString gera filtros em linha única sem quebras e respeita datas dinâmicas e fallbacks', () => {
  const boxFallback = buildMicroWorkFilterString('box');
  assert.ok(!/[\r\n]/.test(boxFallback));
  assert.ok(boxFallback.includes('Periododeemissaoinicial=2026-12-17'));
  assert.ok(boxFallback.includes('Periododeemissaofinal=2026-12-17'));
  assert.ok(boxFallback.includes('Tipodeordemdeservico=null'));
  assert.ok(boxFallback.includes('OSSituacao=1,4,8,2,5'));
  assert.ok(boxFallback.includes('Tipoitem=3,1,4,2'));
  assert.ok(boxFallback.includes('ItensServicosCancelados=False'));
  assert.ok(boxFallback.includes('TipoVeiculoOS=1,2'));
  assert.ok(boxFallback.includes('ConsiderarTecnico=True'));

  const relatorioCustom = buildMicroWorkFilterString('relatorio', {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    extraFilters: { Cliente: 'João\nSilva\r\nTeste' },
  });
  assert.ok(!/[\r\n]/.test(relatorioCustom));
  assert.ok(relatorioCustom.includes('Periododeconclusaoinicial=2026-11-01'));
  assert.ok(relatorioCustom.includes('Periododeconclusaofinal=2026-11-30'));
  assert.ok(relatorioCustom.includes('ItensServicosCancelados=True'));
  assert.ok(relatorioCustom.includes('AnoInicial=0'));
  assert.ok(relatorioCustom.includes('AnoFinal=9999'));
  assert.ok(!relatorioCustom.includes('OSSituacao='));
  assert.ok(relatorioCustom.includes('Cliente=João Silva Teste'));

  const seguradorasFallback = buildMicroWorkFilterString('seguradoras');
  assert.ok(!/[\r\n]/.test(seguradorasFallback));
  assert.ok(seguradorasFallback.includes('Periododeemissaoinicial=2026-12-01'));
  assert.ok(seguradorasFallback.includes('Periododeemissaofinal=2026-12-17'));
  assert.ok(seguradorasFallback.includes('Tipodeordemdeservico=46,47,48,81'));
  assert.ok(seguradorasFallback.includes('OSSituacao=1,8,2,5'));
  assert.ok(seguradorasFallback.includes('ItensServicosCancelados=False'));
});

test('buildMicroWorkTerceiroPayload serializa JSON válido em linha única e sanitiza listaempresas', () => {
  const payload = buildMicroWorkTerceiroPayload('seguradoras', {
    startDate: '2026-12-05',
    endDate: '2026-12-18',
    listaempresas: [3, '1', -5, 'abc', 3],
  });
  assert.deepEqual(payload.listaempresas, [3, 1]);
  assert.equal(payload.ididioma, 1);
  assert.equal(payload.idrelatoriousuarioleiaute, 228);

  const json = JSON.stringify(payload);
  assert.ok(!json.includes('\n'));
  const reparsed = JSON.parse(json) as typeof payload;
  assert.equal(reparsed.filtros, payload.filtros);
});

test('fetchMicroWorkTerceiroViaProxy trata resposta HTML estática (Cloudflare) e erros de CORS/HTTP sem travar', async () => {
  const htmlFetch = (async () =>
    new Response('<!doctype html><html><body>SPA</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })) as typeof fetch;

  const staticRes = await fetchMicroWorkTerceiroViaProxy('box', { fetchImpl: htmlFetch });
  assert.equal(staticRes.ok, false);
  assert.equal(staticRes.code, 'STATIC_HOST_NON_JSON');
  assert.deepEqual(staticRes.rows, []);

  const corsFetch = (async () => {
    throw new TypeError('Failed to fetch');
  }) as typeof fetch;
  const corsRes = await fetchMicroWorkTerceiroViaProxy('relatorio', { fetchImpl: corsFetch });
  assert.equal(corsRes.ok, false);
  assert.equal(corsRes.code, 'CORS_OR_NETWORK_ERROR');

  const okFetch = (async () =>
    new Response(
      JSON.stringify({
        ok: true,
        context: 'seguradoras',
        rows: [{ NumeroOS: '900123' }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch;
  const okRes = await fetchMicroWorkTerceiroViaProxy('seguradoras', { fetchImpl: okFetch });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.rows.length, 1);
});

test('Supabase SDK nativo mapeia todas as 15 colunas de rodaleve_seguradoras_os e bloqueia URLs inseguras', () => {
  const order: InsurerOrder = {
    id: 'os-100',
    os_number: '45890',
    plate: 'RDL1A23',
    bike_model: 'CB 300F Twister',
    customer_name: 'Carlos Pereira',
    whatsapp: '5575999990000',
    insurer_name: 'Porto Seguro',
    insurer_type: 'Seguradora',
    consultant_username: 'anacaroline',
    consultant_name: 'Ana Caroline',
    status: 'Em Aberto',
    vistoria_status: 'Autorizada',
    notes: 'Aguardando carenagem frontal',
    checklist: {
      moto_chegou_foto_grupo: {
        completed: true,
        completed_at: '2026-12-17T10:00:00.000Z',
        completed_by: 'Ana Caroline',
      },
    },
    opened_at: '2026-12-17',
    created_at: '2026-12-17T09:00:00.000Z',
    updated_at: '2026-12-17T10:00:00.000Z',
  };

  const row = mapInsurerOrderToRodaleveOsRow(order);
  assert.equal(row.id, 'os-100');
  assert.equal(row.numero_os, '45890');
  assert.equal(row.placa, 'RDL1A23');
  assert.equal(row.data_abertura, '2026-12-17');
  assert.equal(row.tipo, 'Seguradora');
  assert.equal(row.empresa, 'Porto Seguro');
  assert.equal(row.modelo, 'CB 300F Twister');
  assert.equal(row.consultor_username, 'anacaroline');
  assert.equal(row.cliente, 'Carlos Pereira');
  assert.equal(row.whatsapp, '5575999990000');
  assert.equal(row.status, 'Em Aberto');
  assert.equal(row.vistoria_complementar, 'Autorizada');
  assert.equal(row.observacoes, 'Aguardando carenagem frontal');
  assert.equal(row.checklist.moto_chegou_foto_grupo?.completed, true);
  assert.equal(row.updated_at, '2026-12-17T10:00:00.000Z');

  const roundTrip = mapRodaleveOsRowToInsurerOrder(row as unknown as Record<string, unknown>);
  assert.equal(roundTrip.os_number, '45890');
  assert.equal(roundTrip.opened_at, '2026-12-17');
  assert.equal(roundTrip.insurer_name, 'Porto Seguro');
  assert.equal(roundTrip.vistoria_status, 'Autorizada');

  // Bloqueio de SSRF / protocolos inseguros
  const httpAttempt = getSupabaseClient('http://meu-projeto.supabase.co', 'anon-key');
  assert.equal(httpAttempt.ok, false);
  const localAttempt = getSupabaseClient('https://127.0.0.1', 'anon-key');
  assert.equal(localAttempt.ok, false);
  const validAttempt = getSupabaseClient('https://demo.supabase.co', 'anon-public-key');
  assert.equal(validAttempt.ok, true);

  // SQL contém as 3 tabelas nativas
  assert.ok(NATIVE_SUPABASE_TABLES_SQL.includes('public.rodaleve_config'));
  assert.ok(NATIVE_SUPABASE_TABLES_SQL.includes('public.rodaleve_usuarios'));
  assert.ok(NATIVE_SUPABASE_TABLES_SQL.includes('public.rodaleve_seguradoras_os'));
});
