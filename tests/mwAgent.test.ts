import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectCloudflareWafChallenge,
  extractGestorApiKeyFromHeaders,
  getInMemorySchemaBearer,
  getPersistedMwSnapshot,
  mapMicroWorkRowToSeguradoraCandidate,
  queryMicroWorkViaAgent,
  resetMwAgentMemoryForTests,
  runWithSchemaLock,
  verifyGestorAgentApiKey,
} from '../src/server/mwAgent.ts';
import {
  fetchMicroWorkTerceiroViaProxy,
  getCurrentMonthIsoRange,
} from '../src/utils/microworkProfiles.ts';

test('verifyGestorAgentApiKey e extractGestorApiKeyFromHeaders validam chave interna em tempo constante', () => {
  const prevKey = process.env.GESTOR_MW_AGENT_KEY;
  try {
    process.env.GESTOR_MW_AGENT_KEY = 'chave-secreta-agente-rodaleve-2026';

    assert.equal(verifyGestorAgentApiKey('chave-secreta-agente-rodaleve-2026'), true);
    assert.equal(verifyGestorAgentApiKey('chave-errada'), false);
    assert.equal(verifyGestorAgentApiKey(''), false);
    assert.equal(verifyGestorAgentApiKey(null), false);

    assert.equal(
      extractGestorApiKeyFromHeaders({ 'x-gestor-api-key': '  abc123  ' }),
      'abc123'
    );
    assert.equal(
      extractGestorApiKeyFromHeaders({ 'x-api-key': 'def456' }),
      'def456'
    );
    assert.equal(
      extractGestorApiKeyFromHeaders({ authorization: 'Bearer ghi789' }),
      'ghi789'
    );
    assert.equal(extractGestorApiKeyFromHeaders({}), '');

    process.env.GESTOR_MW_AGENT_KEY = '';
    assert.equal(verifyGestorAgentApiKey('qualquer-coisa'), false);
  } finally {
    if (prevKey === undefined) {
      delete process.env.GESTOR_MW_AGENT_KEY;
    } else {
      process.env.GESTOR_MW_AGENT_KEY = prevKey;
    }
  }
});

test('runWithSchemaLock serializa execuções concorrentes do mesmo schema (org000485) e isola schemas distintos', async () => {
  resetMwAgentMemoryForTests();
  const events: string[] = [];
  let inFlightOrg485 = 0;
  let maxConcurrentOrg485 = 0;

  const task = (schema: string, label: string, delayMs: number) =>
    runWithSchemaLock(schema, async () => {
      if (schema === 'org000485') {
        inFlightOrg485 += 1;
        maxConcurrentOrg485 = Math.max(maxConcurrentOrg485, inFlightOrg485);
      }
      events.push(`start:${label}`);
      await new Promise((r) => setTimeout(r, delayMs));
      events.push(`end:${label}`);
      if (schema === 'org000485') {
        inFlightOrg485 -= 1;
      }
      return label;
    });

  const results = await Promise.all([
    task('org000485', 'A', 25),
    task('org000485', 'B', 15),
    task('org000485', 'C', 10),
    task('org000999', 'OTHER', 10),
  ]);

  assert.deepEqual(results, ['A', 'B', 'C', 'OTHER']);
  assert.equal(maxConcurrentOrg485, 1, 'Nunca deve haver concorrência simultânea no mesmo schema');
  assert.ok(events.indexOf('end:A') < events.indexOf('start:B'));
  assert.ok(events.indexOf('end:B') < events.indexOf('start:C'));
});

test('queryMicroWorkViaAgent atualiza Bearer em memória quando resposta traz x-new-token', async () => {
  resetMwAgentMemoryForTests();
  const receivedAuthHeaders: string[] = [];

  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    receivedAuthHeaders.push(h.Authorization || '');

    if (receivedAuthHeaders.length === 1) {
      return new Response(JSON.stringify([{ NumeroOS: '1001', Placa: 'RDL1A01' }]), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-new-token': 'novo-bearer-rotacionado-999999',
        },
      });
    }

    return new Response(JSON.stringify([{ NumeroOS: '1002', Placa: 'RDL1A02' }]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  const first = await queryMicroWorkViaAgent({
    context: 'box',
    overrideCredentials: { schema: 'org000485', token: 'bearer-inicial-111111' },
    fetchImpl: mockFetch,
  });

  assert.equal(first.ok, true);
  assert.equal(first.tokenRotated, true);
  assert.equal(getInMemorySchemaBearer('org000485'), 'novo-bearer-rotacionado-999999');

  const second = await queryMicroWorkViaAgent({
    context: 'relatorio',
    overrideCredentials: { schema: 'org000485', token: 'bearer-inicial-111111' },
    fetchImpl: mockFetch,
  });

  assert.equal(second.ok, true);
  assert.equal(receivedAuthHeaders[0], 'Bearer bearer-inicial-111111');
  assert.equal(receivedAuthHeaders[1], 'Bearer novo-bearer-rotacionado-999999');
});

test('em HTTP 401 executa no máximo 1 renovação e 1 repetição, recuperando ou falhando com erro estruturado', async () => {
  resetMwAgentMemoryForTests();
  let calls = 0;
  let recoveryCalls = 0;

  const recoverOkFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    const h = (init?.headers ?? {}) as Record<string, string>;
    if (calls === 1) {
      assert.equal(h.Authorization, 'Bearer token-expirado-0001');
      return new Response(JSON.stringify({ message: 'Unauthorized' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }
    assert.equal(h.Authorization, 'Bearer token-renovado-0002');
    return new Response(JSON.stringify([{ NumeroOS: '2001' }]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  const recovered = await queryMicroWorkViaAgent({
    context: 'box',
    overrideCredentials: { schema: 'org000485', token: 'token-expirado-0001' },
    fetchImpl: recoverOkFetch,
    customRecovery: async () => {
      recoveryCalls += 1;
      return { recovered: true, token: 'token-renovado-0002', useCookieOnly: false };
    },
  });

  assert.equal(recovered.ok, true);
  assert.equal(recovered.retryAttempted, true);
  assert.equal(recovered.tokenRotated, true);
  assert.equal(calls, 2);
  assert.equal(recoveryCalls, 1);

  // Cenário de falha persistente: nunca deve entrar em loop (máximo 2 chamadas)
  resetMwAgentMemoryForTests();
  let always401Calls = 0;
  let always401Recoveries = 0;
  const always401Fetch = (async () => {
    always401Calls += 1;
    return new Response(JSON.stringify({ message: 'Unauthorized' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  const failed = await queryMicroWorkViaAgent({
    context: 'box',
    overrideCredentials: { schema: 'org000485', token: 'token-invalido-0001' },
    fetchImpl: always401Fetch,
    customRecovery: async () => {
      always401Recoveries += 1;
      return { recovered: true, token: 'token-tambem-invalido-0002', useCookieOnly: false };
    },
  });

  assert.equal(failed.ok, false);
  assert.equal(failed.status, 401);
  assert.equal(failed.code, 'MICROWORK_AUTH_ERROR');
  assert.equal(failed.retryAttempted, true);
  assert.equal(always401Calls, 2);
  assert.equal(always401Recoveries, 1);
});

test('em HTTP 409 executa no máximo 1 repetição e retorna MICROWORK_CONFLICT se persistir', async () => {
  resetMwAgentMemoryForTests();
  let calls = 0;
  const conflictFetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: 'Concurrent session' }), {
      status: 409,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  const res = await queryMicroWorkViaAgent({
    context: 'relatorio',
    overrideCredentials: { schema: 'org000485', token: 'bearer-ok-123456' },
    fetchImpl: conflictFetch,
    conflictDelayMs: 0,
    customRecovery: async () => ({ recovered: false, token: '', useCookieOnly: false }),
  });

  assert.equal(res.ok, false);
  assert.equal(res.status, 409);
  assert.equal(res.code, 'MICROWORK_CONFLICT');
  assert.equal(res.retryAttempted, true);
  assert.equal(calls, 2);
});

test('detecta desafio HTML Cloudflare/WAF ("Just a moment") e retorna código específico sem mascarar erro nem repetir', async () => {
  resetMwAgentMemoryForTests();

  const cfHtml = `<!DOCTYPE html><html lang="en"><head><title>Just a moment...</title></head><body><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script>Enable JavaScript and cookies to continue</body></html>`;
  const headers = new Headers({
    'content-type': 'text/html; charset=UTF-8',
    'cf-ray': '8f1234abcd567890-GRU',
    'cf-mitigated': 'challenge',
  });

  const detection = detectCloudflareWafChallenge(403, headers, cfHtml);
  assert.equal(detection.blocked, true);
  assert.equal(detection.rayId, '8f1234abcd567890-GRU');

  let calls = 0;
  const cfFetch = (async () => {
    calls += 1;
    return new Response(cfHtml, {
      status: 403,
      headers,
    });
  }) as typeof fetch;

  const res = await queryMicroWorkViaAgent({
    context: 'seguradoras',
    overrideCredentials: { schema: 'org000485', token: 'bearer-ok-123456' },
    fetchImpl: cfFetch,
  });

  assert.equal(res.ok, false);
  assert.equal(res.status, 503);
  assert.equal(res.code, 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK');
  assert.equal(res.networkBlocked, true);
  assert.equal(res.challengeDetected, true);
  assert.equal(res.rayId, '8f1234abcd567890-GRU');
  assert.equal(res.retryAttempted, false);
  assert.equal(calls, 1, 'Bloqueio Cloudflare não deve disparar retries inúteis');
});

test('aplica perfil seguradoras (190/95/190/228), mapeia candidatos e persiste último snapshot válido', async () => {
  resetMwAgentMemoryForTests();
  const capturedBodies: Record<string, unknown>[] = [];

  const liveFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    capturedBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
    return new Response(
      JSON.stringify([
        {
          NumeroOS: 'OS-78910',
          Placa: 'rdl9b88',
          Modelo: 'CG 160 Titan',
          Cliente: 'Maria Souza',
          Telefone: '75988887777',
          Seguradora: 'Porto Seguro',
          Consultor: 'Ana Caroline',
          DataEmissao: '2026-12-16',
          Situacao: 'Aberta',
          Observacao: 'Aguardando orçamento complementar',
        },
      ]),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }
    );
  }) as typeof fetch;

  const live = await queryMicroWorkViaAgent({
    context: 'seguradoras',
    startDate: '2026-12-01',
    endDate: '2026-12-18',
    overrideCredentials: { schema: 'org000485', token: 'bearer-seguradoras-777777' },
    fetchImpl: liveFetch,
  });

  const capturedBody = capturedBodies[0];
  assert.ok(capturedBody);
  assert.equal(live.ok, true);
  assert.equal(live.source, 'microwork-live');
  assert.equal(live.rowCount, 1);
  assert.equal(capturedBody.idrelatorioconfiguracao, 190);
  assert.equal(capturedBody.idrelatorioconsulta, 95);
  assert.equal(capturedBody.idrelatorioconfiguracaoleiaute, 190);
  assert.equal(capturedBody.idrelatoriousuarioleiaute, 228);
  assert.equal(capturedBody.ididioma, 1);
  assert.deepEqual(capturedBody.listaempresas, [1, 2, 3]);
  assert.equal(live.seguradorasCandidates?.length, 1);
  assert.equal(live.seguradorasCandidates?.[0]?.os_number, 'OS-78910');
  assert.equal(live.seguradorasCandidates?.[0]?.plate, 'RDL9B88');
  assert.equal(live.seguradorasCandidates?.[0]?.insurer_name, 'Porto Seguro');
  assert.equal(live.seguradorasCandidates?.[0]?.opened_at, '2026-12-16');

  // Snapshot persistido permanece disponível via snapshotOnly e anexado em falha Cloudflare
  const persisted = await getPersistedMwSnapshot('seguradoras');
  assert.ok(persisted);
  assert.equal(persisted.rowCount, 1);
  assert.equal(persisted.seguradorasCandidates?.[0]?.os_number, 'OS-78910');

  const snapOnly = await queryMicroWorkViaAgent({
    context: 'seguradoras',
    snapshotOnly: true,
  });
  assert.equal(snapOnly.ok, true);
  assert.equal(snapOnly.source, 'persisted-snapshot');
  assert.equal(snapOnly.seguradorasCandidates?.[0]?.plate, 'RDL9B88');

  // Mapeamento unitário ignora linhas sem OS nem placa
  assert.equal(mapMicroWorkRowToSeguradoraCandidate({ Cliente: 'Sem chave' }, '2026-12-18T10:00:00.000Z'), null);
});

test('fetchMicroWorkTerceiroViaProxy usa /api/mw/<contexto> por padrão e propaga bloqueio Cloudflare e snapshot', async () => {
  let calledUrl = '';
  let sentApiKey = '';
  const cfProxyFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calledUrl = String(url);
    const h = (init?.headers ?? {}) as Record<string, string>;
    sentApiKey = h['X-Gestor-Api-Key'] || '';
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK',
        networkBlocked: true,
        challengeDetected: true,
        rayId: 'ray-test-001',
        error: 'Bloqueio Cloudflare',
        snapshot: {
          context: 'seguradoras',
          fetchedAt: '2026-12-18T12:00:00.000Z',
          rowCount: 1,
          rows: [{ NumeroOS: '55555' }],
          seguradorasCandidates: [{ os_number: '55555', plate: 'ABC1D23' }],
        },
      }),
      { status: 503, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  const res = await fetchMicroWorkTerceiroViaProxy('seguradoras', {
    gestorApiKey: 'minha-chave-gestor',
    fetchImpl: cfProxyFetch,
  });

  assert.equal(calledUrl, '/api/mw/seguradoras');
  assert.equal(sentApiKey, 'minha-chave-gestor');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'MICROWORK_CLOUDFLARE_NETWORK_BLOCK');
  assert.equal(res.networkBlocked, true);
  assert.equal(res.challengeDetected, true);
  assert.equal(res.rayId, 'ray-test-001');
  assert.equal(res.snapshot?.rowCount, 1);
  assert.equal(res.snapshot?.seguradorasCandidates?.[0]?.os_number, '55555');
});

test('relatorio e seguradoras enviam exatamente a string filtros em linha única sem espaços extras e com fallback para o mês atual', async () => {
  resetMwAgentMemoryForTests();
  const captured: Array<{ body: Record<string, unknown>; headers: Record<string, string> }> = [];

  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    captured.push({
      body: JSON.parse(String(init?.body || '{}')) as Record<string, unknown>,
      headers: (init?.headers ?? {}) as Record<string, string>,
    });
    return new Response(JSON.stringify([{ NumeroOS: '99901', Placa: 'RDL1X99' }]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  const { startDate: expectedStart, endDate: expectedEnd } = getCurrentMonthIsoRange();

  const relRes = await queryMicroWorkViaAgent({
    context: 'relatorio',
    overrideCredentials: { schema: 'org000485', token: 'tok-rel-123456' },
    fetchImpl: mockFetch,
  });
  assert.equal(relRes.ok, true);

  const segRes = await queryMicroWorkViaAgent({
    context: 'seguradoras',
    overrideCredentials: { schema: 'org000485', token: 'tok-seg-123456' },
    fetchImpl: mockFetch,
  });
  assert.equal(segRes.ok, true);

  const expectedRelatorioFiltros =
    `SomenteMercadoriaOriginalFabrica=False;NumeroColeta=;VeiculoCliente=null;Municipio=null;Tipoitem=3,1,4,2;Tiposervico=null;IdsServicos=null;NumeroOS=null;IdsMercadorias=null;TipoMercadoria=null;MarcaMercadoria=null;Modelo=null;Periododeconclusaofinal=${expectedEnd};Consultor=null;Periododeconclusaoinicial=${expectedStart};Tecnico=null;AnoInicial=0;AnoFinal=9999;ItensServicosCancelados=True;TipoRecepcao=null;EstadoVeiculo=null;Pessoa=null;TipoVeiculoOS=1,2;TipoBaixaDocumento=null;NomeEmissaoDocumento=null;SituacaoConcluidaNF=null;Tipodeordemdeservico=null;TipoOrdemServicoInterno=null;TipoDeVeiculoModelo=null;NumeroContratoFrotista=;EquipeAtendimentoFrotista=null;GrupoDoModelo=null;SomenteManutencaoFrotista=False;NaoIncluirPessoa=null;Segmento=null;FontePagadora=null;ConsiderarTecnico=True`;

  const expectedSeguradorasFiltros =
    `SomenteMercadoriaOriginalFabrica=False;NumeroColeta=;SituacaoConcluidaNF=null;VeiculoCliente=null;Periododeemissaofinal=${expectedEnd};Periododeemissaoinicial=${expectedStart};Modelo=null;Tipodeordemdeservico=46,47,48,81;Consultor=null;Pessoa=null;Tiposervico=null;Tecnico=null;NumeroOS=null;OSSituacao=1,8,2,5;Tipoitem=3,1,4,2;ItensServicosCancelados=False;Municipio=null;TipoRecepcao=null;EstadoVeiculo=null;TipoOrdemServicoInterno=null;TipoBaixaDocumento=null;NomeEmissaoDocumento=null;NumeroContratoFrotista=;EquipeAtendimentoFrotista=null;TipoVeiculoOS=1,2;TipoDeVeiculoModelo=null;GrupoDoModelo=null;SomenteManutencaoFrotista=False;NaoIncluirPessoa=null;Segmento=null;FontePagadora=null;ConsiderarTecnico=True`;

  assert.equal(captured[0].headers['Content-Type'], 'application/json');
  assert.equal(captured[0].headers.Host, 'microworkcloud.com.br');
  assert.equal(captured[0].headers.Authorization, 'Bearer tok-rel-123456');
  assert.equal(captured[0].body.idrelatorioconfiguracao, 188);
  assert.equal(captured[0].body.idrelatorioconsulta, 95);
  assert.equal(captured[0].body.idrelatorioconfiguracaoleiaute, 188);
  assert.equal(captured[0].body.idrelatoriousuarioleiaute, 16);
  assert.equal(captured[0].body.ididioma, 1);
  assert.deepEqual(captured[0].body.listaempresas, [1, 2, 3]);
  assert.equal(captured[0].body.filtros, expectedRelatorioFiltros);

  assert.equal(captured[1].headers['Content-Type'], 'application/json');
  assert.equal(captured[1].headers.Host, 'microworkcloud.com.br');
  assert.equal(captured[1].headers.Authorization, 'Bearer tok-seg-123456');
  assert.equal(captured[1].body.idrelatorioconfiguracao, 190);
  assert.equal(captured[1].body.idrelatorioconsulta, 95);
  assert.equal(captured[1].body.idrelatorioconfiguracaoleiaute, 190);
  assert.equal(captured[1].body.idrelatoriousuarioleiaute, 228);
  assert.equal(captured[1].body.ididioma, 1);
  assert.deepEqual(captured[1].body.listaempresas, [1, 2, 3]);
  assert.equal(captured[1].body.filtros, expectedSeguradorasFiltros);
});

test('lista vazia em relatorio e seguradoras retorna MICROWORK_EMPTY_RESULT sem sobrescrever o último snapshot válido', async () => {
  resetMwAgentMemoryForTests();

  const okFetch = (async () =>
    new Response(JSON.stringify([{ NumeroOS: '77777', Placa: 'RDL7G77' }]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;

  const emptyFetch = (async () =>
    new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;

  // Popula snapshot válido para os dois contextos
  const seedRel = await queryMicroWorkViaAgent({
    context: 'relatorio',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    overrideCredentials: { schema: 'org000485', token: 'tok-ok-123456' },
    fetchImpl: okFetch,
  });
  const seedSeg = await queryMicroWorkViaAgent({
    context: 'seguradoras',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    overrideCredentials: { schema: 'org000485', token: 'tok-ok-123456' },
    fetchImpl: okFetch,
  });
  assert.equal(seedRel.ok, true);
  assert.equal(seedSeg.ok, true);

  // Agora a MicroWork retorna lista vazia []
  const emptyRel = await queryMicroWorkViaAgent({
    context: 'relatorio',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    overrideCredentials: { schema: 'org000485', token: 'tok-ok-123456' },
    fetchImpl: emptyFetch,
  });
  assert.equal(emptyRel.ok, false);
  assert.equal(emptyRel.status, 404);
  assert.equal(emptyRel.code, 'MICROWORK_EMPTY_RESULT');
  assert.equal(emptyRel.snapshot?.rowCount, 1);

  const emptySeg = await queryMicroWorkViaAgent({
    context: 'seguradoras',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    overrideCredentials: { schema: 'org000485', token: 'tok-ok-123456' },
    fetchImpl: emptyFetch,
  });
  assert.equal(emptySeg.ok, false);
  assert.equal(emptySeg.status, 404);
  assert.equal(emptySeg.code, 'MICROWORK_EMPTY_RESULT');
  assert.equal(emptySeg.snapshot?.rowCount, 1);
  assert.equal(emptySeg.snapshot?.seguradorasCandidates?.[0]?.os_number, '77777');
});

