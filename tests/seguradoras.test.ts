import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword } from '../src/db/repository.ts';
import {
  decodeAdminOrConsultantToken,
  issueAdminPasswordToken,
  issueConsultantToken,
  verifyAdminPasswordToken,
  verifyScryptHash,
} from '../src/server/panelAuth.ts';
import type { CloudSyncConfig, InsurerCompany, InsurerOrder } from '../src/types.ts';
import {
  resolveSeguradorasCloudStatus,
  validateSafeCloudHttpUrl,
} from '../src/utils/cloudSync.ts';
import {
  DEFAULT_INSURERS_SEED,
  GESTOR_SEED_PROFILES,
  INSURER_CHECKLIST_STEPS,
  INSURER_STATUS_OPTIONS,
  applyOutboxToInsurers,
  applyOutboxToOrders,
  areAllChecklistStepsCompleted,
  buildCustomerPickupWhatsAppMessage,
  buildGroupWhatsAppText,
  buildWhatsAppUrl,
  computeInsurerKpis,
  deduplicateInsurerOrdersByOs,
  enqueueSeguradorasOutboxItem,
  filterInsurerOrders,
  formatDatePtBr,
  getCurrentMonthRangeSaoPaulo,
  getDefaultPasswordLabelForUser,
  getTodayIsoDateLocal,
  inferEntityTypeFromName,
  mergeImportedInsurerOrders,
  sanitizeInsurerEntityType,
  sanitizeOpenedAtDate,
  sanitizePlateAndChassi,
  saveSeguradorasOutbox,
  splitFullName,
  toggleInsurerChecklistStep,
} from '../src/utils/seguradoras.ts';
import {
  buildReleaseTermConsultantSignatureHtml,
  resolveReleaseTermVehicleInfo,
} from '../src/utils/releaseTermHelpers.ts';

function makeOrder(overrides: Partial<InsurerOrder> = {}): InsurerOrder {
  return {
    id: 'os-1',
    os_number: '45001',
    plate: 'PKJ-9A12',
    bike_model: 'Honda CG 160 Titan',
    customer_name: 'Carlos Eduardo',
    whatsapp: '75999112233',
    insurer_name: 'Porto Seguro',
    consultant_username: 'anacaroline',
    consultant_name: 'Ana Caroline',
    status: 'Em Aberto',
    vistoria_status: 'Não necessária',
    notes: '',
    checklist: {},
    closed_at: '',
    created_at: '2026-12-15T10:00:00.000Z',
    updated_at: '2026-12-15T10:00:00.000Z',
    updated_by: 'Ana Caroline',
    ...overrides,
  };
}

test('1) Autenticação scrypt e tokens separados para Consultor e Administrador', () => {
  const hash = hashPassword('rodaleve2*');
  assert.equal(verifyScryptHash('rodaleve2*', hash), true);
  assert.equal(verifyScryptHash('errada', hash), false);

  const consultantToken = issueConsultantToken({
    id: 1,
    username: 'anacaroline',
    displayName: 'Ana Caroline',
    sessionVersion: 2,
  });
  const decodedConsultant = decodeAdminOrConsultantToken(consultantToken);
  assert.ok(decodedConsultant);
  assert.equal(decodedConsultant!.role, 'consultant');
  assert.equal(decodedConsultant!.username, 'anacaroline');
  assert.equal(decodedConsultant!.displayName, 'Ana Caroline');
  assert.equal(decodedConsultant!.consultantVer, 2);
  assert.equal(verifyAdminPasswordToken(consultantToken), false);

  const adminToken = issueAdminPasswordToken();
  const decodedAdmin = decodeAdminOrConsultantToken(adminToken);
  assert.ok(decodedAdmin);
  assert.equal(decodedAdmin!.role, 'admin');
  assert.equal(verifyAdminPasswordToken(adminToken), true);
});

test('2) KPIs e filtros do módulo Seguradoras', () => {
  const list: InsurerOrder[] = [
    makeOrder({
      id: 'os-1',
      os_number: '101',
      plate: 'ABC-1D23',
      status: 'Em Aberto',
      vistoria_status: 'Solicitada — Aguardando autorização',
      insurer_name: 'Porto Seguro',
      consultant_username: 'anacaroline',
      consultant_name: 'Ana Caroline',
    }),
    makeOrder({
      id: 'os-2',
      os_number: '102',
      plate: 'DEF-4G56',
      status: 'Pendente',
      vistoria_status: 'Autorizada',
      insurer_name: 'Tokio Marine',
      consultant_username: 'kailanealmeida',
      consultant_name: 'Kailane Almeida',
    }),
    makeOrder({
      id: 'os-3',
      os_number: '103',
      plate: 'GHI-7J89',
      status: 'Fechado',
      vistoria_status: 'Aguardando solicitação',
      insurer_name: 'Azul Seguros',
      consultant_username: 'lazarovictor',
      consultant_name: 'Lazaro Victor',
    }),
  ];

  const concludedOrder = makeOrder({
    id: 'os-4',
    os_number: '104',
    plate: 'JKL-8M90',
    status: 'Concluída',
    vistoria_status: 'Autorizada',
    insurer_name: 'Porto Seguro',
    consultant_username: 'anacaroline',
    consultant_name: 'Ana Caroline',
  });
  const listWithConcluded = [...list, concludedOrder];

  const kpis = computeInsurerKpis(listWithConcluded);
  assert.equal(kpis.total, 4);
  assert.equal(kpis.openCount, 1);
  assert.equal(kpis.pendingCount, 1);
  assert.equal(kpis.closedCount, 1);
  assert.equal(kpis.completedCount, 1);
  assert.equal(kpis.vistoriaSolicitadaCount, 1);
  assert.equal(kpis.vistoriaAutorizadaCount, 2);
  assert.equal(kpis.vistoriaAguardandoSolicitacaoCount, 1);

  assert.equal(INSURER_STATUS_OPTIONS.includes('Concluída'), true);
  assert.equal(filterInsurerOrders(listWithConcluded, { search: 'abc1d23' }).length, 1);
  assert.equal(filterInsurerOrders(listWithConcluded, { search: '102' })[0].id, 'os-2');
  assert.equal(filterInsurerOrders(listWithConcluded, { consultant: 'lazarovictor' })[0].id, 'os-3');
  assert.equal(filterInsurerOrders(listWithConcluded, { status: 'Pendente' })[0].id, 'os-2');
  assert.equal(filterInsurerOrders(listWithConcluded, { status: 'Concluída' })[0].id, 'os-4');
  assert.equal(
    filterInsurerOrders(listWithConcluded, { vistoriaStatus: 'Solicitada — Aguardando autorização' })[0].id,
    'os-1'
  );
});

test('3) Checklist de 8 etapas grava auditoria, Etapa 7 fecha e 8/8 conclui a OS automaticamente', () => {
  assert.equal(INSURER_CHECKLIST_STEPS.length, 8);
  assert.equal(INSURER_CHECKLIST_STEPS[7].key, 'veiculo_entregue');
  assert.equal(INSURER_CHECKLIST_STEPS[7].title, 'Veículo já foi entregue');

  let current = makeOrder({ status: 'Em Aberto' });
  current = toggleInsurerChecklistStep(
    current,
    'moto_chegou_foto_grupo',
    true,
    'Ana Caroline',
    '2026-12-15T11:00:00.000Z'
  );
  assert.equal(current.checklist.moto_chegou_foto_grupo?.completed, true);
  assert.equal(current.checklist.moto_chegou_foto_grupo?.completed_by, 'Ana Caroline');
  assert.equal(current.status, 'Em Aberto');

  current = toggleInsurerChecklistStep(
    current,
    'cliente_avisado_pagamento_retirada',
    true,
    'Ana Caroline',
    '2026-12-15T15:30:00.000Z'
  );
  assert.equal(current.checklist.cliente_avisado_pagamento_retirada?.completed, true);
  assert.equal(current.status, 'Fechado');
  assert.equal(current.closed_at, '2026-12-15T15:30:00.000Z');
  assert.equal(current.updated_by, 'Ana Caroline');

  // Conclui as etapas restantes até completar 8/8
  for (const step of INSURER_CHECKLIST_STEPS) {
    if (!current.checklist[step.key]?.completed) {
      current = toggleInsurerChecklistStep(
        current,
        step.key,
        true,
        'Ana Caroline',
        '2026-12-15T17:00:00.000Z'
      );
    }
  }
  assert.equal(areAllChecklistStepsCompleted(current.checklist), true);
  assert.equal(current.checklist.veiculo_entregue?.completed, true);
  assert.equal(current.checklist.veiculo_entregue?.completed_by, 'Ana Caroline');
  assert.equal(current.checklist.veiculo_entregue?.completed_at, '2026-12-15T17:00:00.000Z');
  assert.equal(current.status, 'Concluída');

  // Desmarcar etapa 8 reverte Concluída -> Fechado (já que etapa 7 está concluída)
  const reverted = toggleInsurerChecklistStep(
    current,
    'veiculo_entregue',
    false,
    'Ana Caroline',
    '2026-12-15T17:05:00.000Z'
  );
  assert.equal(areAllChecklistStepsCompleted(reverted.checklist), false);
  assert.equal(reverted.status, 'Fechado');
});

test('4) Mensagens de WhatsApp para grupo (Etapa 1) e cliente (Etapa 7)', () => {
  const order = makeOrder();
  const groupText = buildGroupWhatsAppText(order);
  assert.match(groupText, /PKJ-9A12/);
  assert.match(groupText, /45001/);
  assert.match(groupText, /Porto Seguro/);
  assert.match(groupText, /Ana Caroline/);

  const customerMsg = buildCustomerPickupWhatsAppMessage(order);
  assert.match(customerMsg, /Olá, Carlos!/);
  assert.match(customerMsg, /pagamento e retirada/);

  const waUrl = buildWhatsAppUrl(order.whatsapp, customerMsg);
  assert.match(waUrl, /^https:\/\/wa\.me\/5575999112233\?text=/);
});

test('5) Mesclagem inteligente preserva registros de outros consultores e mescla etapas do mesmo dono', () => {
  const existing: InsurerOrder[] = [
    makeOrder({
      id: 'os-ana',
      os_number: '2001',
      plate: 'AAA-1A11',
      consultant_username: 'anacaroline',
      consultant_name: 'Ana Caroline',
      updated_at: '2026-12-15T10:00:00.000Z',
      checklist: {
        moto_chegou_foto_grupo: {
          completed: true,
          completed_by: 'Ana Caroline',
          completed_at: '2026-12-15T10:00:00.000Z',
        },
      },
    }),
    makeOrder({
      id: 'os-lazaro',
      os_number: '2002',
      plate: 'BBB-2B22',
      consultant_username: 'lazarovictor',
      consultant_name: 'Lazaro Victor',
      customer_name: 'Cliente Original Lazaro',
      updated_at: '2026-12-15T09:00:00.000Z',
    }),
  ];

  const incoming = [
    // Mesma OS da Ana com etapa 2 concluída -> deve mesclar etapas
    makeOrder({
      id: 'os-ana',
      os_number: '2001',
      plate: 'AAA-1A11',
      consultant_username: 'anacaroline',
      consultant_name: 'Ana Caroline',
      updated_at: '2026-12-15T12:00:00.000Z',
      checklist: {
        orcamento_realizado: {
          completed: true,
          completed_by: 'Ana Caroline',
          completed_at: '2026-12-15T12:00:00.000Z',
        },
      },
    }),
    // Tentativa de sobrescrever OS do Lazaro com dono diferente -> deve ser ignorada
    makeOrder({
      id: 'os-lazaro',
      os_number: '2002',
      plate: 'BBB-2B22',
      consultant_username: 'kailanealmeida',
      consultant_name: 'Kailane Almeida',
      customer_name: 'Sobrescrita Indevida',
      updated_at: '2026-12-15T14:00:00.000Z',
    }),
    // Nova OS -> deve adicionar
    makeOrder({
      id: 'os-nova',
      os_number: '2003',
      plate: 'CCC-3C33',
      consultant_username: 'kailanealmeida',
      consultant_name: 'Kailane Almeida',
    }),
  ];

  const merged = mergeImportedInsurerOrders(existing, incoming);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.skippedOtherConsultants, 1);
  assert.equal(merged.skippedRecords[0].os_number, '2002');

  const anaOrder = merged.mergedOrders.find((o) => o.os_number === '2001')!;
  assert.equal(anaOrder.checklist.moto_chegou_foto_grupo?.completed, true);
  assert.equal(anaOrder.checklist.orcamento_realizado?.completed, true);

  const lazaroOrder = merged.mergedOrders.find((o) => o.os_number === '2002')!;
  assert.equal(lazaroOrder.customer_name, 'Cliente Original Lazaro');
  assert.equal(lazaroOrder.consultant_username, 'lazarovictor');
});

test('6) Fila offline (outbox), validação SSRF e badge de status na nuvem', () => {
  saveSeguradorasOutbox([]);
  const o1 = makeOrder({ id: 'os-off-1', customer_name: 'Offline Editado' });
  const outbox = enqueueSeguradorasOutboxItem({
    id: 'q-1',
    type: 'upsert',
    order: o1,
    queued_at: '2026-12-15T12:00:00.000Z',
  });
  const combined = applyOutboxToOrders(
    [makeOrder({ id: 'os-off-1', customer_name: 'Antigo' })],
    outbox
  );
  assert.equal(combined[0].customer_name, 'Offline Editado');

  const ins1: InsurerCompany = {
    id: 'nova-assoc-offline',
    name: 'Nova Assoc Offline',
    entity_type: 'Associação',
    active: true,
    sort_order: 40,
  };
  const outboxWithInsurer = enqueueSeguradorasOutboxItem({
    id: 'q-ins-1',
    type: 'insurer_upsert',
    insurer: ins1,
    queued_at: '2026-12-15T12:05:00.000Z',
  });
  const mergedInsurers = applyOutboxToInsurers([], outboxWithInsurer);
  assert.equal(mergedInsurers.length, 1);
  assert.equal(mergedInsurers[0].name, 'Nova Assoc Offline');
  saveSeguradorasOutbox([]);

  assert.equal(validateSafeCloudHttpUrl('http://127.0.0.1:5432').ok, false);
  assert.equal(validateSafeCloudHttpUrl('https://192.168.0.10/rest').ok, false);
  assert.equal(validateSafeCloudHttpUrl('https://xyz.supabase.co').ok, true);

  const supabaseCfg: CloudSyncConfig = {
    provider: 'supabase',
    enabled: true,
    sync_gestor_config: true,
    sync_analytics: true,
    firebase: {
      api_key: '',
      auth_domain: '',
      project_id: '',
      app_id: '',
      firestore_database_id: '',
    },
    supabase: {
      url: 'https://demo.supabase.co',
      anon_key: 'anon-key-publica',
      orders_table: 'seguradoras_orders',
      insurers_table: 'seguradoras_insurers',
      state_table: 'gestor_sync_state',
    },
    last_status: 'connected',
  };

  const cloudOnline = resolveSeguradorasCloudStatus({
    cloudConfig: supabaseCfg,
    online: true,
    outboxCount: 0,
  });
  assert.equal(cloudOnline.syncedToCloud, true);
  assert.equal(cloudOnline.label, 'Sincronizado na Nuvem');

  const offlineStatus = resolveSeguradorasCloudStatus({
    cloudConfig: supabaseCfg,
    online: false,
    outboxCount: 1,
  });
  assert.equal(offlineStatus.syncedToCloud, false);
  assert.equal(offlineStatus.tone, 'offline');
  assert.equal(offlineStatus.label, 'Salvo Localmente (Modo Offline)');

  const disabledStatus = resolveSeguradorasCloudStatus({
    cloudConfig: { ...supabaseCfg, provider: 'none', enabled: false },
    online: true,
    outboxCount: 0,
  });
  assert.equal(disabledStatus.syncedToCloud, false);
  assert.equal(disabledStatus.tone, 'offline');
  assert.equal(disabledStatus.label, 'Salvo Localmente (Modo Offline / Sem Nuvem)');

  const firebaseCfg: CloudSyncConfig = {
    ...supabaseCfg,
    provider: 'firebase',
    firebase: {
      api_key: 'fake-key',
      auth_domain: 'oval-nectar-h3rp2.firebaseapp.com',
      project_id: 'oval-nectar-h3rp2',
      app_id: '1:123:web:abc',
      firestore_database_id: 'ai-studio-tabeladerevisoho-2e53c013-4854-4e5f-9058-29a0bc47bde9',
    },
    last_status: 'connected',
    last_tested_at: '2026-12-21T18:17:36.093Z',
  };
  const fbConnected = resolveSeguradorasCloudStatus({
    cloudConfig: firebaseCfg,
    online: true,
    outboxCount: 0,
    firebaseClientAuthenticated: true,
  });
  assert.equal(fbConnected.syncedToCloud, true);
  assert.equal(fbConnected.tone, 'connected');
  assert.equal(fbConnected.label, 'Sincronizado na Nuvem');

  const fbNeedsGoogle = resolveSeguradorasCloudStatus({
    cloudConfig: firebaseCfg,
    online: true,
    outboxCount: 0,
    firebaseClientAuthenticated: false,
  });
  assert.equal(fbNeedsGoogle.syncedToCloud, true);
  assert.equal(fbNeedsGoogle.tone, 'warning');
  assert.equal(fbNeedsGoogle.label, 'Nuvem Ativa (Login Google p/ Tempo Real)');

  const fbError = resolveSeguradorasCloudStatus({
    cloudConfig: { ...firebaseCfg, last_status: 'error', last_status_message: 'HTTP 403' },
    online: true,
    outboxCount: 0,
  });
  assert.equal(fbError.syncedToCloud, false);
  assert.equal(fbError.tone, 'error');
  assert.equal(fbError.label, 'Erro de Conexão — Firestore');

  const pendingOutbox = resolveSeguradorasCloudStatus({
    cloudConfig: firebaseCfg,
    online: true,
    outboxCount: 2,
  });
  assert.equal(pendingOutbox.syncedToCloud, false);
  assert.equal(pendingOutbox.tone, 'warning');
  assert.equal(pendingOutbox.label, 'Sincronização Pendente (2)');
});

test('7) Catálogo pré-cadastrado contém as 24 Associações e 15 Seguradoras (total 39)', () => {
  const associacoes = DEFAULT_INSURERS_SEED.filter((i) => i.entity_type === 'Associação');
  const seguradoras = DEFAULT_INSURERS_SEED.filter((i) => i.entity_type === 'Seguradora');

  assert.equal(associacoes.length, 24);
  assert.equal(seguradoras.length, 15);
  assert.equal(DEFAULT_INSURERS_SEED.length, 39);

  const expectedAssociacoes = [
    'Zeus Proteção Veicular',
    'BR Motos',
    'Ative Motos',
    'Protecar',
    'Força Car',
    'Atlas',
    'Bem Car',
    'Auto 7',
    'APVS Brasil',
    'Proauto',
    'Avap',
    'Uniauto',
    'Lion Proteção Veicular',
    'AGV Brasil',
    'América Proteção Veicular',
    'Solidy Proteção Veicular',
    'Líder Proteção Veicular',
    'Prime Proteção Veicular',
    'Segurauto',
    'Pro Motos',
    'Protege Mais Auto Clube',
    'Protemax Clube de Benefícios',
    'Álamo Benefícios',
    'Tottal Motos Proteção Veicular',
  ];
  for (const name of expectedAssociacoes) {
    assert.ok(
      associacoes.some((a) => a.name === name),
      `Associação ausente no seed: ${name}`
    );
    assert.equal(inferEntityTypeFromName(name), 'Associação');
  }

  const expectedSeguradoras = [
    'Ituran',
    'Youse',
    'Outras Seguradoras',
    'Porto Seguro',
    'Azul Seguros',
    'Itaú Seguros',
    'Tokio Marine',
    'Suhai Seguradora',
    'Allianz',
    'Mapfre',
    'Bradesco Seguros',
    'HDI Seguros',
    'Liberty / Yelum',
    'Zurich',
    'Sompo Seguros',
  ];
  for (const name of expectedSeguradoras) {
    assert.ok(
      seguradoras.some((s) => s.name === name),
      `Seguradora ausente no seed: ${name}`
    );
    assert.equal(inferEntityTypeFromName(name), 'Seguradora');
  }

  assert.equal(sanitizeInsurerEntityType('Associação', 'Qualquer Nome'), 'Associação');
  assert.equal(sanitizeInsurerEntityType('Seguradora', 'Força Car'), 'Seguradora');
  assert.equal(sanitizeInsurerEntityType(undefined, 'Força Car'), 'Associação');
  assert.equal(sanitizeInsurerEntityType(undefined, 'Bradesco Seguros'), 'Seguradora');
});

test('8) Filtro por Tipo (Associação vs Seguradora), texto WhatsApp e preservação de insurer_type no merge', () => {
  const assocOrder = makeOrder({
    id: 'os-assoc',
    os_number: '5001',
    plate: 'QWE-1R23',
    insurer_name: 'Força Car',
    insurer_type: 'Associação',
  });
  const segOrder = makeOrder({
    id: 'os-seg',
    os_number: '5002',
    plate: 'RTY-4U56',
    insurer_name: 'Bradesco Seguros',
    insurer_type: 'Seguradora',
  });

  const onlyAssoc = filterInsurerOrders([assocOrder, segOrder], { insurerType: 'Associação' });
  assert.equal(onlyAssoc.length, 1);
  assert.equal(onlyAssoc[0].id, 'os-assoc');

  const onlySeg = filterInsurerOrders([assocOrder, segOrder], { insurerType: 'Seguradora' });
  assert.equal(onlySeg.length, 1);
  assert.equal(onlySeg[0].id, 'os-seg');

  const assocWhatsApp = buildGroupWhatsAppText(assocOrder);
  assert.match(assocWhatsApp, /\*ENTRADA DE MOTO — ASSOCIAÇÃO\*/);
  assert.match(assocWhatsApp, /\*Associação:\* Força Car/);

  const segWhatsApp = buildGroupWhatsAppText(segOrder);
  assert.match(segWhatsApp, /\*ENTRADA DE MOTO — SEGURADORA\*/);
  assert.match(segWhatsApp, /\*Seguradora:\* Bradesco Seguros/);

  const merged = mergeImportedInsurerOrders(
    [assocOrder],
    [
      makeOrder({
        id: 'os-assoc',
        os_number: '5001',
        plate: 'QWE-1R23',
        insurer_name: 'Força Car',
        insurer_type: undefined,
        updated_at: '2026-12-15T14:00:00.000Z',
      }),
      makeOrder({
        id: 'os-atlas',
        os_number: '5003',
        plate: 'UIO-7P89',
        insurer_name: 'Atlas',
        insurer_type: undefined,
      }),
    ]
  );

  const mergedAssoc = merged.mergedOrders.find((o) => o.os_number === '5001')!;
  assert.equal(mergedAssoc.insurer_type, 'Associação');
  const mergedAtlas = merged.mergedOrders.find((o) => o.os_number === '5003')!;
  assert.equal(mergedAtlas.insurer_type, 'Associação');
});

test('9) Perfil Gestor (Rafael Sertão) possui seed dedicado e token com papel gestor distinto de admin', () => {
  assert.equal(GESTOR_SEED_PROFILES.length, 1);
  assert.equal(GESTOR_SEED_PROFILES[0].username, 'rafaelsertao');
  assert.equal(GESTOR_SEED_PROFILES[0].display_name, 'Rafael Sertão');

  const gestorHash = hashPassword('rodaleve0*');
  assert.equal(verifyScryptHash('rodaleve0*', gestorHash), true);
  assert.equal(verifyScryptHash('rodaleve2*', gestorHash), false);

  const gestorToken = issueConsultantToken({
    id: 99,
    username: 'rafaelsertao',
    displayName: 'Rafael Sertão',
    sessionVersion: 1,
    role: 'gestor',
  });
  const decoded = decodeAdminOrConsultantToken(gestorToken);
  assert.ok(decoded);
  assert.equal(decoded!.role, 'gestor');
  assert.equal(decoded!.username, 'rafaelsertao');
  assert.equal(decoded!.displayName, 'Rafael Sertão');
  assert.equal(verifyAdminPasswordToken(gestorToken), false);
});

test('10) Data de abertura da OS (opened_at), splitFullName e senhas padrão individuais por usuário', () => {
  assert.equal(getDefaultPasswordLabelForUser('anacaroline', 'consultant'), 'rodaleve1*');
  assert.equal(getDefaultPasswordLabelForUser('lazarovictor', 'consultant'), 'rodaleve2*');
  assert.equal(getDefaultPasswordLabelForUser('kailanealmeida', 'consultant'), 'rodaleve3*');
  assert.equal(getDefaultPasswordLabelForUser('rafaelsertao', 'gestor'), 'rodaleve0*');

  assert.deepEqual(splitFullName('Ana Caroline'), { firstName: 'Ana', lastName: 'Caroline' });
  assert.deepEqual(splitFullName('Rafael Sertão Silva'), {
    firstName: 'Rafael',
    lastName: 'Sertão Silva',
  });
  assert.deepEqual(splitFullName('Lazaro'), { firstName: 'Lazaro', lastName: '' });

  const today = getTodayIsoDateLocal();
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(sanitizeOpenedAtDate('2026-11-05'), '2026-11-05');
  assert.equal(sanitizeOpenedAtDate('2027-02-14T18:30:00.000Z'), '2027-02-14');
  assert.equal(sanitizeOpenedAtDate('', '2026-12-01T09:00:00.000Z'), '2026-12-01');
  assert.equal(formatDatePtBr('2026-11-05'), '05/11/2026');
  assert.equal(formatDatePtBr('2026-12-01T14:20:00.000Z'), '01/12/2026');

  const existing = [
    makeOrder({
      id: 'os-date-1',
      os_number: '6001',
      plate: 'XYZ-9K99',
      opened_at: '2026-11-10',
      consultant_username: 'anacaroline',
      updated_at: '2026-12-15T10:00:00.000Z',
    }),
  ];
  const incoming = [
    makeOrder({
      id: 'os-date-1',
      os_number: '6001',
      plate: 'XYZ-9K99',
      opened_at: '2026-11-12',
      consultant_username: 'anacaroline',
      updated_at: '2026-12-16T10:00:00.000Z',
    }),
    makeOrder({
      id: 'os-date-2',
      os_number: '6002',
      plate: 'MNO-2P34',
      opened_at: '2026-10-20',
      consultant_username: 'lazarovictor',
    }),
  ];
  const merged = mergeImportedInsurerOrders(existing, incoming);
  assert.equal(merged.mergedOrders.find((o) => o.os_number === '6001')?.opened_at, '2026-11-12');
  assert.equal(merged.mergedOrders.find((o) => o.os_number === '6002')?.opened_at, '2026-10-20');
});

test('11) Período padrão mês-até-hoje (America/Sao_Paulo), filtro por intervalo e deduplicação de OS triplicada', () => {
  const refDate = new Date('2026-12-23T15:00:00.000Z');
  const range = getCurrentMonthRangeSaoPaulo(refDate);
  assert.deepEqual(range, { dateFrom: '2026-12-01', dateTo: '2026-12-23' });

  const orders = [
    makeOrder({ id: 'o-nov', os_number: '7001', opened_at: '2026-11-30' }),
    makeOrder({ id: 'o-dec1', os_number: '7002', opened_at: '2026-12-01' }),
    makeOrder({ id: 'o-dec23', os_number: '7003', opened_at: '2026-12-23' }),
    makeOrder({ id: 'o-dec24', os_number: '7004', opened_at: '2026-12-24' }),
  ];
  const inMonthToToday = filterInsurerOrders(orders, {
    openedDateFrom: range.dateFrom,
    openedDateTo: range.dateTo,
  });
  assert.deepEqual(
    inMonthToToday.map((o) => o.os_number),
    ['7002', '7003']
  );

  const triplicated = [
    makeOrder({
      id: 'dup-1',
      os_number: '008899',
      plate: '',
      consultant_name: '',
      checklist: {},
    }),
    makeOrder({
      id: 'dup-2',
      os_number: '8899',
      plate: 'ABC-1D23',
      consultant_name: 'Ana Caroline',
      checklist: {
        moto_chegou_foto_grupo: {
          completed: true,
          completed_by: 'Ana Caroline',
          completed_at: '2026-12-20T10:00:00.000Z',
        },
      },
    }),
    makeOrder({
      id: 'dup-3',
      os_number: '8899',
      plate: 'ABC-1D23',
      chassi: '9C2KC1670KR001234',
      consultant_name: '',
      checklist: {},
    }),
  ];
  const deduped = deduplicateInsurerOrdersByOs(triplicated);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].plate, 'ABC-1D23');
  assert.equal(deduped[0].chassi, '9C2KC1670KR001234');
  assert.equal(deduped[0].consultant_name, 'Ana Caroline');
  assert.equal(deduped[0].checklist.moto_chegou_foto_grupo?.completed, true);
});

test('12) Placa vs Chassi e declaração do Termo de Liberação sem placa fictícia nem "placa —"', () => {
  // Placa válida preservada (Mercosul e cinza)
  assert.deepEqual(sanitizePlateAndChassi('abc1d23', '9C2KC2200MR012345'), {
    plate: 'ABC1D23',
    chassi: '9C2KC2200MR012345',
  });
  assert.deepEqual(sanitizePlateAndChassi('PKJ-9A12', ''), {
    plate: 'PKJ-9A12',
    chassi: '',
  });

  // Chassi (completo ou truncado em 12 chars) na coluna Placa NÃO pode virar placa
  assert.deepEqual(sanitizePlateAndChassi('9C2KC2200MR012345', ''), {
    plate: '',
    chassi: '9C2KC2200MR012345',
  });
  assert.deepEqual(sanitizePlateAndChassi('9C2KC2200MR0', '9C2KC2200MR012345'), {
    plate: '',
    chassi: '9C2KC2200MR012345',
  });
  assert.deepEqual(sanitizePlateAndChassi('S/P', '9C2JD2300PR000111'), {
    plate: '',
    chassi: '9C2JD2300PR000111',
  });

  // Termo de Liberação COM placa válida
  const withPlate = resolveReleaseTermVehicleInfo({
    bike_model: 'HONDA CG 160 FAN',
    plate: 'RDL1A23',
    chassi: '9C2KC2200MR012345',
  });
  assert.equal(withPlate.hasPlate, true);
  assert.equal(withPlate.plateFieldText, 'RDL1A23');
  assert.equal(
    withPlate.declarationParentheticalText,
    'HONDA CG 160 FAN, placa RDL1A23, chassi 9C2KC2200MR012345'
  );

  // Termo de Liberação SEM placa (ou com chassi na coluna placa): nunca exibe "placa —"
  const withoutPlate = resolveReleaseTermVehicleInfo({
    bike_model: 'HONDA NXR 160 BROS',
    plate: '9C2KD0810TR0',
    chassi: '9C2KD0810TR000002',
  });
  assert.equal(withoutPlate.hasPlate, false);
  assert.equal(withoutPlate.plate, '');
  assert.equal(withoutPlate.plateFieldText, 'Placa não informada');
  assert.equal(withoutPlate.chassiFieldText, '9C2KD0810TR000002');
  assert.equal(withoutPlate.declarationParentheticalText.includes('placa'), false);
  assert.equal(withoutPlate.declarationParentheticalText.includes('—'), false);
  assert.equal(
    withoutPlate.declarationParentheticalText,
    'HONDA NXR 160 BROS, chassi 9C2KD0810TR000002'
  );

  // Assinatura HTML do consultor prioriza foto e só usa iniciais quando não há foto
  const htmlWithPhoto = buildReleaseTermConsultantSignatureHtml({
    consultantName: 'Ana Caroline',
    consultantPhotoUrl: 'data:image/png;base64,CAROL123',
  });
  assert.match(htmlWithPhoto, /<img src="data:image\/png;base64,CAROL123"/);
  assert.doesNotMatch(htmlWithPhoto, /sig-initials/);

  const htmlWithoutPhoto = buildReleaseTermConsultantSignatureHtml({
    consultantName: 'Ana Caroline',
    consultantPhotoUrl: '',
  });
  assert.match(htmlWithoutPhoto, /sig-initials/);
  assert.match(htmlWithoutPhoto, />AC</);
});


