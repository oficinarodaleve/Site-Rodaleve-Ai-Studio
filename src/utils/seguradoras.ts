import type {
  InsurerChecklistMap,
  InsurerChecklistStepKey,
  InsurerCompany,
  InsurerEntityType,
  InsurerOrder,
  InsurerOsGeneralStatus,
  VistoriaComplementarStatus,
} from '../types.ts';

export const INSURER_ENTITY_TYPE_OPTIONS: readonly InsurerEntityType[] = [
  'Associação',
  'Seguradora',
] as const;

export const INSURER_STATUS_OPTIONS: readonly InsurerOsGeneralStatus[] = [
  'Em Aberto',
  'Pendente',
  'Fechado',
  'Concluída',
] as const;

export const VISTORIA_STATUS_OPTIONS: readonly VistoriaComplementarStatus[] = [
  'Não necessária',
  'Aguardando solicitação',
  'Solicitada — Aguardando autorização',
  'Autorizada',
  'Negada',
] as const;

export interface InsurerChecklistStepDefinition {
  key: InsurerChecklistStepKey;
  number: number;
  title: string;
  shortTitle: string;
  description: string;
}

export const INSURER_CHECKLIST_STEPS: readonly InsurerChecklistStepDefinition[] = [
  {
    key: 'moto_chegou_foto_grupo',
    number: 1,
    title: 'Moto chegou & foto no grupo',
    shortTitle: 'Foto no grupo',
    description: 'Placa, consultor e seguradora informados no grupo de WhatsApp.',
  },
  {
    key: 'orcamento_realizado',
    number: 2,
    title: 'Orçamento realizado',
    shortTitle: 'Orçamento',
    description: 'Orçamento técnico levantado e enviado para a seguradora.',
  },
  {
    key: 'vistoria_inicial',
    number: 3,
    title: 'Vistoria inicial',
    shortTitle: 'Vistoria inicial',
    description: 'Aguardando vistoria ou vistoria inicial concluída.',
  },
  {
    key: 'conferencia_aprovacao_vistoria',
    number: 4,
    title: 'Conferência de aprovação & Vistoria complementar',
    shortTitle: 'Aprovação / Compl.',
    description:
      'Conferir aprovação integral; se parcial, solicitar e acompanhar vistoria complementar até Autorizada.',
  },
  {
    key: 'reserva_lancada_acompanhamento',
    number: 5,
    title: 'Reserva lançada & Acompanhamento de peças',
    shortTitle: 'Reserva de peças',
    description: 'Reserva lançada após aprovação e acompanhamento de chegada.',
  },
  {
    key: 'pecas_chegaram_servico_pronto',
    number: 6,
    title: 'Todas as peças chegaram / Serviço pronto',
    shortTitle: 'Peças / Serviço pronto',
    description: 'Peças conferidas na oficina e serviço finalizado na moto.',
  },
  {
    key: 'cliente_avisado_pagamento_retirada',
    number: 7,
    title: 'Cliente avisado para pagamento e retirada',
    shortTitle: 'Aviso & Fechamento',
    description:
      'Enviar mensagem pronta no WhatsApp para pagamento/retirada e registrar aviso ao cliente.',
  },
  {
    key: 'veiculo_entregue',
    number: 8,
    title: 'Veículo já foi entregue',
    shortTitle: 'Veículo entregue',
    description:
      'Confirmar que o veículo foi entregue ao cliente (registra data/hora, responsável e conclui automaticamente a OS).',
  },
] as const;

export const CONSULTANT_SEED_PROFILES: ReadonlyArray<{
  username: string;
  display_name: string;
}> = [
  { username: 'anacaroline', display_name: 'Ana Caroline' },
  { username: 'kailanealmeida', display_name: 'Kailane Almeida' },
  { username: 'lazarovictor', display_name: 'Lazaro Victor' },
] as const;

export const GESTOR_SEED_PROFILES: ReadonlyArray<{
  username: string;
  display_name: string;
}> = [{ username: 'rafaelsertao', display_name: 'Rafael Sertão' }] as const;

export const DEFAULT_INSURERS_SEED: ReadonlyArray<{
  id: string;
  name: string;
  entity_type: InsurerEntityType;
  sort_order: number;
}> = [
  // Associações (Vitória da Conquista & Região)
  { id: 'zeus-protecao-veicular', name: 'Zeus Proteção Veicular', entity_type: 'Associação', sort_order: 1 },
  { id: 'br-motos', name: 'BR Motos', entity_type: 'Associação', sort_order: 2 },
  { id: 'ative-motos', name: 'Ative Motos', entity_type: 'Associação', sort_order: 3 },
  { id: 'protecar', name: 'Protecar', entity_type: 'Associação', sort_order: 4 },
  { id: 'forca-car', name: 'Força Car', entity_type: 'Associação', sort_order: 5 },
  { id: 'atlas', name: 'Atlas', entity_type: 'Associação', sort_order: 6 },
  { id: 'bem-car', name: 'Bem Car', entity_type: 'Associação', sort_order: 7 },
  { id: 'auto-7', name: 'Auto 7', entity_type: 'Associação', sort_order: 8 },
  { id: 'apvs-brasil', name: 'APVS Brasil', entity_type: 'Associação', sort_order: 9 },
  { id: 'proauto', name: 'Proauto', entity_type: 'Associação', sort_order: 10 },
  { id: 'avap', name: 'Avap', entity_type: 'Associação', sort_order: 11 },
  { id: 'uniauto', name: 'Uniauto', entity_type: 'Associação', sort_order: 12 },
  { id: 'lion-protecao-veicular', name: 'Lion Proteção Veicular', entity_type: 'Associação', sort_order: 13 },
  { id: 'agv-brasil', name: 'AGV Brasil', entity_type: 'Associação', sort_order: 14 },
  { id: 'america-protecao-veicular', name: 'América Proteção Veicular', entity_type: 'Associação', sort_order: 15 },
  { id: 'solidy-protecao-veicular', name: 'Solidy Proteção Veicular', entity_type: 'Associação', sort_order: 16 },
  { id: 'lider-protecao-veicular', name: 'Líder Proteção Veicular', entity_type: 'Associação', sort_order: 17 },
  { id: 'prime-protecao-veicular', name: 'Prime Proteção Veicular', entity_type: 'Associação', sort_order: 18 },
  { id: 'segurauto', name: 'Segurauto', entity_type: 'Associação', sort_order: 19 },
  { id: 'pro-motos', name: 'Pro Motos', entity_type: 'Associação', sort_order: 20 },
  // Seguradoras (14)
  { id: 'ituran', name: 'Ituran', entity_type: 'Seguradora', sort_order: 21 },
  { id: 'youse', name: 'Youse', entity_type: 'Seguradora', sort_order: 22 },
  { id: 'outras-seguradoras', name: 'Outras Seguradoras', entity_type: 'Seguradora', sort_order: 23 },
  { id: 'porto-seguro', name: 'Porto Seguro', entity_type: 'Seguradora', sort_order: 24 },
  { id: 'azul-seguros', name: 'Azul Seguros', entity_type: 'Seguradora', sort_order: 25 },
  { id: 'itau-seguros', name: 'Itaú Seguros', entity_type: 'Seguradora', sort_order: 26 },
  { id: 'tokio-marine', name: 'Tokio Marine', entity_type: 'Seguradora', sort_order: 27 },
  { id: 'suhai', name: 'Suhai Seguradora', entity_type: 'Seguradora', sort_order: 28 },
  { id: 'allianz', name: 'Allianz', entity_type: 'Seguradora', sort_order: 29 },
  { id: 'mapfre', name: 'Mapfre', entity_type: 'Seguradora', sort_order: 30 },
  { id: 'bradesco-seguros', name: 'Bradesco Seguros', entity_type: 'Seguradora', sort_order: 31 },
  { id: 'hdi-seguros', name: 'HDI Seguros', entity_type: 'Seguradora', sort_order: 32 },
  { id: 'liberty-yelum', name: 'Liberty / Yelum', entity_type: 'Seguradora', sort_order: 33 },
  { id: 'zurich', name: 'Zurich', entity_type: 'Seguradora', sort_order: 34 },
  { id: 'protege-mais-auto-clube', name: 'Protege Mais Auto Clube', entity_type: 'Associação', sort_order: 35 },
  { id: 'protemax', name: 'Protemax Clube de Benefícios', entity_type: 'Associação', sort_order: 36 },
  { id: 'alamo-beneficios', name: 'Álamo Benefícios', entity_type: 'Associação', sort_order: 37 },
  { id: 'tottal-motos', name: 'Tottal Motos Proteção Veicular', entity_type: 'Associação', sort_order: 38 },
  { id: 'sompo-seguros', name: 'Sompo Seguros', entity_type: 'Seguradora', sort_order: 39 },
];

export function normalizeInsurerNameKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const ASSOCIATION_SEED_KEY_SET = new Set(
  DEFAULT_INSURERS_SEED.filter((i) => i.entity_type === 'Associação').map((i) =>
    normalizeInsurerNameKey(i.name)
  )
);

export function inferEntityTypeFromName(name: string): InsurerEntityType {
  const key = normalizeInsurerNameKey(name);
  if (!key) return 'Seguradora';
  if (ASSOCIATION_SEED_KEY_SET.has(key)) return 'Associação';
  if (
    key.includes('associacao') ||
    key.includes('associ ') ||
    key.includes('protecao veicular') ||
    key.includes('protecar') ||
    key.includes('aapvc') ||
    key.includes('protege mais') ||
    key.includes('protemax') ||
    key.includes('alamo') ||
    key.includes('tottalmotos') ||
    key.includes('tottal motos') ||
    key.includes('forca car') ||
    key.includes('bem car') ||
    key.includes('auto 7') ||
    key.includes('auto7') ||
    key.includes('apvs') ||
    key.includes('proauto') ||
    key.includes('uniauto') ||
    key.includes('segurauto') ||
    key === 'atlas' ||
    key === 'avap' ||
    key === 'br motos' ||
    key === 'ative motos' ||
    key === 'agv brasil'
  ) {
    return 'Associação';
  }
  return 'Seguradora';
}

export function sanitizeInsurerEntityType(
  raw: unknown,
  fallbackName?: string
): InsurerEntityType {
  const normalized = normalizeInsurerNameKey(String(raw || ''));
  if (normalized === 'associacao' || raw === 'Associação') return 'Associação';
  if (normalized === 'seguradora' || raw === 'Seguradora') return 'Seguradora';
  return fallbackName ? inferEntityTypeFromName(fallbackName) : 'Seguradora';
}

const PLATE_PLACEHOLDER_SET = new Set([
  '',
  '-',
  '--',
  'NA',
  'N/A',
  'NI',
  'SN',
  'S/N',
  'SP',
  'S/P',
  'SEMPLACA',
  'SEMPLACAS',
  '0KM',
  'ZEROKM',
  'ZERO',
  'NAOINFORMADA',
  'NAOINFORMADO',
  'PENDENTE',
  'AGUARDANDO',
  'NULO',
  'NULL',
  'NONE',
  'UNDEFINED',
]);

export function isPlaceholderPlateValue(raw: unknown): boolean {
  const str = String(raw ?? '').trim();
  if (!str) return true;
  if (/^[-—–._/\s]+$/.test(str)) return true;
  const ascii = str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const compact = ascii.replace(/[^A-Z0-9]/g, '');
  if (!compact || PLATE_PLACEHOLDER_SET.has(compact) || PLATE_PLACEHOLDER_SET.has(ascii)) {
    return true;
  }
  if (/^SEM\s*PLACA/.test(ascii) || /^S\s*\/\s*P\b/.test(ascii) || /^0+\s*KM$/.test(ascii)) {
    return true;
  }
  return false;
}

export function isLikelyChassiValue(raw: unknown, relatedChassi?: unknown): boolean {
  const compact = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!compact || isPlaceholderPlateValue(compact)) return false;

  const chassiCompact = String(relatedChassi ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (chassiCompact && chassiCompact.length >= 9) {
    if (compact === chassiCompact) return true;
    // Detecta fragmentos de chassi anteriormente truncados em 12 caracteres (bug legado .slice(0, 12))
    if (compact.length >= 8 && chassiCompact.includes(compact)) return true;
  }

  // Placa brasileira (antiga AAA1234 ou Mercosul AAA1B23) sempre possui exatamente 7 caracteres alfanuméricos
  if (compact.length >= 11 && compact.length <= 24 && /\d/.test(compact) && /[A-Z]/.test(compact)) {
    return true;
  }
  // Fragmento de VIN/Chassi (ex.: 9C2KC2200MR0 truncado para 12 chars ou iniciado por dígito + letras)
  if (compact.length >= 9 && compact.length <= 24) {
    if (/^\d[A-Z0-9]{8,}$/.test(compact)) return true;
    if (/\d/.test(compact) && /[A-Z]/.test(compact) && !/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(compact)) {
      return true;
    }
  }
  return false;
}

export function isValidPlateCandidate(raw: unknown, relatedChassi?: unknown): boolean {
  if (isPlaceholderPlateValue(raw) || isLikelyChassiValue(raw, relatedChassi)) {
    return false;
  }
  const compact = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!compact) return false;
  // Placa antiga (AAA1234) ou Mercosul (AAA1B23)
  if (/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(compact)) {
    return true;
  }
  return false;
}

export function sanitizePlateAndChassi(
  rawPlate: unknown,
  rawChassi?: unknown
): { plate: string; chassi: string } {
  const chassiStr = String(rawChassi ?? '').trim().toUpperCase();
  const cleanChassi = isPlaceholderPlateValue(chassiStr)
    ? ''
    : chassiStr.replace(/[^A-Z0-9-]/g, '').slice(0, 24);
  const chassiCompact = cleanChassi.replace(/[^A-Z0-9]/g, '');

  const plateStr = String(rawPlate ?? '').trim().toUpperCase();
  if (!plateStr || isPlaceholderPlateValue(plateStr)) {
    return { plate: '', chassi: cleanChassi };
  }

  const plateCompact = plateStr.replace(/[^A-Z0-9]/g, '');
  if (isLikelyChassiValue(plateStr, cleanChassi)) {
    const recoveredChassi =
      !cleanChassi && plateCompact.length >= 11 ? plateCompact.slice(0, 24) : cleanChassi;
    return { plate: '', chassi: recoveredChassi };
  }

  if (isValidPlateCandidate(plateStr, cleanChassi)) {
    const hyphenated = plateStr.replace(/[^A-Z0-9-]/g, '');
    const formatted =
      /^[A-Z]{3}-\d[A-Z0-9]\d{2}$/.test(hyphenated) ? hyphenated : plateCompact;
    return { plate: formatted, chassi: cleanChassi };
  }

  if (chassiCompact && plateCompact.length >= 8 && chassiCompact.includes(plateCompact)) {
    return { plate: '', chassi: cleanChassi };
  }

  return { plate: '', chassi: cleanChassi };
}

export function normalizePlate(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (!cleaned || isPlaceholderPlateValue(cleaned) || isLikelyChassiValue(cleaned)) {
    return '';
  }
  const compact = cleaned.replace(/[^A-Z0-9]/g, '');
  if (compact.length > 8) return '';
  if (/^[A-Z]{3}-\d[A-Z0-9]\d{2}$/.test(cleaned)) return cleaned;
  if (/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(compact)) return compact;
  return isValidPlateCandidate(cleaned) ? cleaned.slice(0, 8) : '';
}

export function normalizePlateKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function normalizeOsNumber(raw: string): string {
  return String(raw || '')
    .trim()
    .slice(0, 60);
}

export function normalizeOsKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function normalizeConsultantUsername(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

export function normalizeWhatsAppDigits(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export const SEGURADORAS_TIMEZONE = 'America/Sao_Paulo';

export function getTodayIsoDateLocal(referenceDate = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: SEGURADORAS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(referenceDate);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback para data local do ambiente
  }
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthRangeSaoPaulo(referenceDate = new Date()): {
  dateFrom: string;
  dateTo: string;
} {
  const today = getTodayIsoDateLocal(referenceDate);
  return {
    dateFrom: `${today.slice(0, 7)}-01`,
    dateTo: today,
  };
}

export function sanitizeOpenedAtDate(raw: unknown, fallbackIso?: string): string {
  const tryExtract = (val: unknown): string => {
    if (typeof val !== 'string') return '';
    const trimmed = val.trim();
    if (!trimmed) return '';
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
    if (!match) return '';
    const dateStr = match[1];
    const [year, month, day] = dateStr.split('-').map(Number);
    if (!year || !month || !day || month < 1 || month > 12 || day < 1 || day > 31) {
      return '';
    }
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() + 1 !== month ||
      check.getUTCDate() !== day
    ) {
      return '';
    }
    return dateStr;
  };

  return tryExtract(raw) || tryExtract(fallbackIso) || '';
}

export function formatDatePtBr(isoDate?: string): string {
  const clean = sanitizeOpenedAtDate(isoDate);
  if (!clean) return '—';
  const [y, m, d] = clean.split('-');
  return `${d}/${m}/${y}`;
}

export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

export function getDefaultPasswordLabelForUser(username: string, role?: string): string {
  const key = normalizeConsultantUsername(username);
  if (role === 'gestor' || key === 'rafaelsertao') return 'rodaleve0*';
  if (key === 'anacaroline') return 'rodaleve1*';
  if (key === 'lazarovictor') return 'rodaleve2*';
  if (key === 'kailanealmeida') return 'rodaleve3*';
  return 'rodaleve2*';
}

export function sanitizeInsurerStatus(raw: unknown): InsurerOsGeneralStatus {
  if (raw === 'Pendente' || raw === 'Fechado' || raw === 'Concluída' || raw === 'Em Aberto') {
    return raw;
  }
  return 'Em Aberto';
}

export function sanitizeVistoriaStatus(raw: unknown): VistoriaComplementarStatus {
  if (
    raw === 'Não necessária' ||
    raw === 'Aguardando solicitação' ||
    raw === 'Solicitada — Aguardando autorização' ||
    raw === 'Autorizada' ||
    raw === 'Negada'
  ) {
    return raw;
  }
  return 'Não necessária';
}

export function sanitizeChecklistMap(raw: unknown): InsurerChecklistMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const next: InsurerChecklistMap = {};
  for (const step of INSURER_CHECKLIST_STEPS) {
    const val = input[step.key];
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const obj = val as Record<string, unknown>;
      const completed = Boolean(obj.completed);
      next[step.key] = {
        completed,
        completed_by: completed ? String(obj.completed_by || '').trim().slice(0, 120) : '',
        completed_at: completed ? String(obj.completed_at || '').trim().slice(0, 60) : '',
        notes: typeof obj.notes === 'string' ? obj.notes.trim().slice(0, 500) : undefined,
      };
    }
  }
  return next;
}

export function createClientOrderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `os-${crypto.randomUUID()}`;
  }
  return `os-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function countCompletedSteps(checklist: InsurerChecklistMap | undefined): number {
  if (!checklist) return 0;
  let count = 0;
  for (const step of INSURER_CHECKLIST_STEPS) {
    if (checklist[step.key]?.completed) count += 1;
  }
  return count;
}

export function areAllChecklistStepsCompleted(
  checklist: InsurerChecklistMap | undefined
): boolean {
  return countCompletedSteps(checklist) === INSURER_CHECKLIST_STEPS.length;
}

export interface InsurerKpis {
  total: number;
  openCount: number;
  pendingCount: number;
  closedCount: number;
  completedCount: number;
  vistoriaTotalTracked: number;
  vistoriaAguardandoSolicitacaoCount: number;
  vistoriaSolicitadaCount: number;
  vistoriaAutorizadaCount: number;
  vistoriaNegadaCount: number;
}

export function computeInsurerKpis(orders: InsurerOrder[]): InsurerKpis {
  let openCount = 0;
  let pendingCount = 0;
  let closedCount = 0;
  let completedCount = 0;
  let vistoriaAguardandoSolicitacaoCount = 0;
  let vistoriaSolicitadaCount = 0;
  let vistoriaAutorizadaCount = 0;
  let vistoriaNegadaCount = 0;

  for (const order of orders) {
    if (order.status === 'Em Aberto') openCount += 1;
    else if (order.status === 'Pendente') pendingCount += 1;
    else if (order.status === 'Fechado') closedCount += 1;
    else if (order.status === 'Concluída') completedCount += 1;

    if (order.vistoria_status === 'Aguardando solicitação') {
      vistoriaAguardandoSolicitacaoCount += 1;
    } else if (order.vistoria_status === 'Solicitada — Aguardando autorização') {
      vistoriaSolicitadaCount += 1;
    } else if (order.vistoria_status === 'Autorizada') {
      vistoriaAutorizadaCount += 1;
    } else if (order.vistoria_status === 'Negada') {
      vistoriaNegadaCount += 1;
    }
  }

  return {
    total: orders.length,
    openCount,
    pendingCount,
    closedCount,
    completedCount,
    vistoriaTotalTracked:
      vistoriaAguardandoSolicitacaoCount +
      vistoriaSolicitadaCount +
      vistoriaAutorizadaCount +
      vistoriaNegadaCount,
    vistoriaAguardandoSolicitacaoCount,
    vistoriaSolicitadaCount,
    vistoriaAutorizadaCount,
    vistoriaNegadaCount,
  };
}

export interface InsurerOrderFilters {
  search?: string;
  status?: string;
  insurer?: string;
  insurerType?: string;
  vistoriaStatus?: string;
  consultant?: string;
  openedDate?: string;
  openedDateFrom?: string;
  openedDateTo?: string;
}

function normalizeOsDedupKey(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!cleaned) return '';
  return /^0+(\d+)$/.test(cleaned) ? cleaned.replace(/^0+(\d+)$/, '$1') : cleaned;
}

function scoreInsurerOrderCompleteness(order: InsurerOrder): number {
  let score = 0;
  if (order.plate) score += 2;
  if (order.chassi) score += 2;
  if (order.bike_model) score += 2;
  if (order.customer_name && order.customer_name !== 'Cliente não informado') score += 2;
  if (order.insurer_name && order.insurer_name !== 'Não informada') score += 2;
  if (order.consultant_name) score += 2;
  if (order.notes) score += 1;
  if (order.opened_at) score += 2;
  if (order.whatsapp) score += 1;
  if (typeof order.valor_total === 'number' && order.valor_total > 0) score += 1;
  if (order.status === 'Concluída') score += 1;
  score += countCompletedSteps(order.checklist) * 3;
  return score;
}

/**
 * Remove duplicidades de O.S. (ex.: registros triplicados em reimportações anteriores)
 * mantendo o registro mais completo e preservando etapas de checklist marcadas.
 */
export function deduplicateInsurerOrdersByOs(orders: InsurerOrder[]): InsurerOrder[] {
  const indexByOs = new Map<string, number>();
  const result: InsurerOrder[] = [];

  for (const rawOrder of orders) {
    const cleanVehicle = sanitizePlateAndChassi(rawOrder.plate, rawOrder.chassi);
    const order: InsurerOrder =
      cleanVehicle.plate !== (rawOrder.plate || '') ||
      cleanVehicle.chassi !== (rawOrder.chassi || '')
        ? {
            ...rawOrder,
            plate: cleanVehicle.plate,
            ...(cleanVehicle.chassi ? { chassi: cleanVehicle.chassi } : { chassi: '' }),
          }
        : rawOrder;

    const key = normalizeOsDedupKey(order.os_number);
    if (!key || key === 'S/N' || key === 'SN' || key === '-') {
      result.push(order);
      continue;
    }

    const existingIdx = indexByOs.get(key);
    if (existingIdx === undefined) {
      indexByOs.set(key, result.length);
      result.push(order);
      continue;
    }

    const current = result[existingIdx];
    const currentScore = scoreInsurerOrderCompleteness(current);
    const nextScore = scoreInsurerOrderCompleteness(order);
    const primary = nextScore > currentScore ? order : current;
    const secondary = nextScore > currentScore ? current : order;

    const mergedChecklist: InsurerChecklistMap = {
      ...(secondary.checklist || {}),
      ...(primary.checklist || {}),
    };
    for (const stepKey of Object.keys(mergedChecklist) as InsurerChecklistStepKey[]) {
      const a = secondary.checklist?.[stepKey];
      const b = primary.checklist?.[stepKey];
      if (a?.completed && !b?.completed) {
        mergedChecklist[stepKey] = a;
      }
    }

    result[existingIdx] = {
      ...secondary,
      ...primary,
      plate: primary.plate || secondary.plate,
      chassi: primary.chassi || secondary.chassi,
      bike_model: primary.bike_model || secondary.bike_model,
      customer_name:
        primary.customer_name && primary.customer_name !== 'Cliente não informado'
          ? primary.customer_name
          : secondary.customer_name,
      insurer_name:
        primary.insurer_name && primary.insurer_name !== 'Não informada'
          ? primary.insurer_name
          : secondary.insurer_name,
      consultant_name: primary.consultant_name || secondary.consultant_name,
      consultant_username: primary.consultant_username || secondary.consultant_username,
      notes: primary.notes || secondary.notes,
      opened_at: primary.opened_at || secondary.opened_at,
      whatsapp: primary.whatsapp || secondary.whatsapp,
      checklist: mergedChecklist,
    };
  }

  return result;
}

export function filterInsurerOrders(
  orders: InsurerOrder[],
  filters: InsurerOrderFilters
): InsurerOrder[] {
  const q = String(filters.search || '')
    .trim()
    .toLowerCase();
  const qNorm = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const qNormalizedPlate = q.replace(/[^a-z0-9]/g, '');

  const hasRange = Boolean(
    (filters.openedDateFrom && filters.openedDateFrom !== 'ALL') ||
      (filters.openedDateTo && filters.openedDateTo !== 'ALL')
  );

  return orders.filter((order) => {
    if (filters.status && filters.status !== 'ALL' && order.status !== filters.status) {
      return false;
    }
    if (filters.insurerType && filters.insurerType !== 'ALL') {
      const resolvedType = sanitizeInsurerEntityType(order.insurer_type, order.insurer_name);
      if (resolvedType !== filters.insurerType) {
        return false;
      }
    }
    if (filters.insurer && filters.insurer !== 'ALL' && order.insurer_name !== filters.insurer) {
      return false;
    }
    if (
      filters.vistoriaStatus &&
      filters.vistoriaStatus !== 'ALL' &&
      order.vistoria_status !== filters.vistoriaStatus
    ) {
      return false;
    }
    if (filters.consultant && filters.consultant !== 'ALL') {
      const target = filters.consultant.trim().toLowerCase();
      if (
        order.consultant_username.toLowerCase() !== target &&
        order.consultant_name.toLowerCase() !== target
      ) {
        return false;
      }
    }
    if (filters.openedDate && filters.openedDate !== 'ALL') {
      const orderDate = sanitizeOpenedAtDate(order.opened_at, order.created_at);
      if (orderDate !== filters.openedDate) {
        return false;
      }
    } else if (hasRange) {
      const orderDate = sanitizeOpenedAtDate(order.opened_at, order.created_at);
      if (!orderDate) return false;
      if (
        filters.openedDateFrom &&
        filters.openedDateFrom !== 'ALL' &&
        orderDate < filters.openedDateFrom
      ) {
        return false;
      }
      if (
        filters.openedDateTo &&
        filters.openedDateTo !== 'ALL' &&
        orderDate > filters.openedDateTo
      ) {
        return false;
      }
    }

    if (q) {
      const resolvedType = sanitizeInsurerEntityType(order.insurer_type, order.insurer_name);
      const openedBr = formatDatePtBr(order.opened_at || order.created_at);
      const hay = [
        order.os_number,
        order.plate,
        order.chassi || '',
        order.bike_model,
        order.customer_name,
        order.consultant_name,
        order.consultant_username,
        order.insurer_name,
        resolvedType,
        order.status,
        openedBr,
        order.opened_at || '',
        order.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      const hayNorm = hay.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const plateCompact = normalizePlateKey(order.plate).toLowerCase();
      const chassiCompact = String(order.chassi || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const matchesPlain = hay.includes(q) || hayNorm.includes(qNorm);
      const matchesCompact = Boolean(
        qNormalizedPlate &&
          (plateCompact.includes(qNormalizedPlate) || chassiCompact.includes(qNormalizedPlate))
      );
      if (!matchesPlain && !matchesCompact) {
        return false;
      }
    }

    return true;
  });
}

export function toggleInsurerChecklistStep(
  order: InsurerOrder,
  stepKey: InsurerChecklistStepKey,
  completed: boolean,
  actorName: string,
  nowIso = new Date().toISOString()
): InsurerOrder {
  const existingNote = order.checklist?.[stepKey]?.notes;
  const nextChecklist: InsurerChecklistMap = {
    ...(order.checklist || {}),
    [stepKey]: {
      completed,
      completed_by: completed ? actorName : '',
      completed_at: completed ? nowIso : '',
      ...(existingNote ? { notes: existingNote } : {}),
    },
  };

  let nextStatus: InsurerOsGeneralStatus = order.status;
  let nextClosedAt = order.closed_at || '';

  if (areAllChecklistStepsCompleted(nextChecklist)) {
    nextStatus = 'Concluída';
    if (!nextClosedAt) {
      nextClosedAt = nowIso;
    }
  } else if (stepKey === 'cliente_avisado_pagamento_retirada' && completed) {
    nextStatus = 'Fechado';
    if (!nextClosedAt) {
      nextClosedAt = nowIso;
    }
  } else if (!completed && order.status === 'Concluída') {
    nextStatus = nextChecklist.cliente_avisado_pagamento_retirada?.completed ? 'Fechado' : 'Em Aberto';
  }

  return {
    ...order,
    status: nextStatus,
    closed_at: nextClosedAt,
    checklist: nextChecklist,
    updated_at: nowIso,
    updated_by: actorName,
  };
}

export function buildGroupWhatsAppText(order: InsurerOrder): string {
  const entityType = sanitizeInsurerEntityType(order.insurer_type, order.insurer_name);
  const lines = [
    `*ENTRADA DE MOTO — ${entityType.toUpperCase()}*`,
    `• *Placa:* ${order.plate || 'Não informada'}`,
    `• *Moto:* ${order.bike_model || 'Não informada'}`,
    `• *OS:* ${order.os_number || 'Aguardando OS'}`,
    `• *Cliente:* ${order.customer_name || 'Não informado'}`,
    `• *${entityType}:* ${order.insurer_name || 'Não informada'}`,
    `• *Consultor:* ${order.consultant_name || order.consultant_username || 'Consultor'}`,
    '',
    'Foto da motocicleta registrada na chegada à oficina Rodaleve Honda.',
  ];
  return lines.join('\n');
}

export function buildCustomerPickupWhatsAppMessage(order: InsurerOrder): string {
  const firstName = (order.customer_name || '').trim().split(/\s+/)[0] || 'cliente';
  const bikeDesc = [order.bike_model, order.plate ? `(placa ${order.plate})` : '']
    .filter(Boolean)
    .join(' ');
  return [
    `Olá, ${firstName}! Tudo bem? Aqui é ${order.consultant_name || 'a equipe'} da *Rodaleve Honda*.`,
    '',
    `Informamos que o atendimento da sua motocicleta *${bikeDesc || 'Honda'}* (OS *${order.os_number || '-'}* · Seguradora *${order.insurer_name || '-'}*) foi concluído e já está disponível para *pagamento e retirada* em nossa oficina.`,
    '',
    'Qual horário fica melhor para você comparecer e finalizar a retirada?',
  ].join('\n');
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  const encoded = encodeURIComponent(message);
  if (!digits) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${digits}?text=${encoded}`;
}

export interface MergeInsurerOrdersResult {
  mergedOrders: InsurerOrder[];
  addedCount: number;
  updatedCount: number;
  skippedOtherConsultants: number;
  skippedRecords: Array<{ os_number: string; plate: string; owner: string }>;
}

function mergeChecklists(
  existing: InsurerChecklistMap | undefined,
  incoming: InsurerChecklistMap | undefined
): InsurerChecklistMap {
  const result: InsurerChecklistMap = { ...(existing || {}) };
  for (const step of INSURER_CHECKLIST_STEPS) {
    const cur = existing?.[step.key];
    const inc = incoming?.[step.key];
    if (!cur && inc) {
      result[step.key] = inc;
    } else if (cur && inc) {
      if (inc.completed && !cur.completed) {
        result[step.key] = inc;
      } else if (inc.completed && cur.completed) {
        result[step.key] =
          (inc.completed_at || '') >= (cur.completed_at || '') ? inc : cur;
      }
    }
  }
  return result;
}

export function mergeImportedInsurerOrders(
  existingOrders: InsurerOrder[],
  incomingRaw: unknown[]
): MergeInsurerOrdersResult {
  const working: InsurerOrder[] = existingOrders.map((o) => ({ ...o }));
  let addedCount = 0;
  let updatedCount = 0;
  let skippedOtherConsultants = 0;
  const skippedRecords: Array<{ os_number: string; plate: string; owner: string }> = [];

  for (const raw of incomingRaw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const item = raw as Partial<InsurerOrder>;
    const osNumber = normalizeOsNumber(String(item.os_number || ''));
    const sanitizedVehicle = sanitizePlateAndChassi(item.plate, item.chassi);
    const plate = sanitizedVehicle.plate;
    const chassi = sanitizedVehicle.chassi;
    const customerName = String(item.customer_name || '').trim();
    if (!osNumber && !plate && !customerName) continue;

    const nowIso = new Date().toISOString();
    const insurerNameClean = String(item.insurer_name || 'Porto Seguro').trim();
    const candidateChecklist = sanitizeChecklistMap(item.checklist);
    const candidateAllDone = areAllChecklistStepsCompleted(candidateChecklist);
    const candidateStatus: InsurerOsGeneralStatus = candidateAllDone
      ? 'Concluída'
      : sanitizeInsurerStatus(item.status);
    const candidate: InsurerOrder = {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : createClientOrderId(),
      os_number: osNumber,
      plate,
      ...(chassi ? { chassi } : {}),
      bike_model: String(item.bike_model || '').trim(),
      customer_name: customerName || 'Cliente não informado',
      whatsapp: String(item.whatsapp || '').trim(),
      insurer_name: insurerNameClean,
      insurer_type: sanitizeInsurerEntityType(item.insurer_type, insurerNameClean),
      consultant_username: normalizeConsultantUsername(String(item.consultant_username || '')),
      consultant_name: String(item.consultant_name || '').trim(),
      status: candidateStatus,
      vistoria_status: sanitizeVistoriaStatus(item.vistoria_status),
      notes: typeof item.notes === 'string' ? item.notes.trim() : '',
      checklist: candidateChecklist,
      opened_at: sanitizeOpenedAtDate(
        item.opened_at,
        typeof item.created_at === 'string' ? item.created_at : nowIso
      ),
      closed_at:
        typeof item.closed_at === 'string' && item.closed_at
          ? item.closed_at
          : candidateAllDone
            ? nowIso
            : '',
      created_at: typeof item.created_at === 'string' && item.created_at ? item.created_at : nowIso,
      updated_at: typeof item.updated_at === 'string' && item.updated_at ? item.updated_at : nowIso,
      updated_by: typeof item.updated_by === 'string' ? item.updated_by : '',
    };

    const incomingOsKey = normalizeOsKey(candidate.os_number);
    const incomingPlateKey = normalizePlateKey(candidate.plate);

    const existingIdx = working.findIndex((ex) => {
      if (ex.id === candidate.id) return true;
      const exOsKey = normalizeOsKey(ex.os_number);
      const exPlateKey = normalizePlateKey(ex.plate);
      if (incomingOsKey && exOsKey && incomingOsKey === exOsKey) {
        return true;
      }
      if (!incomingOsKey && incomingPlateKey && exPlateKey && incomingPlateKey === exPlateKey) {
        return true;
      }
      if (!exOsKey && incomingPlateKey && exPlateKey && incomingPlateKey === exPlateKey) {
        return true;
      }
      return false;
    });

    if (existingIdx < 0) {
      working.push(candidate);
      addedCount += 1;
      continue;
    }

    const existing = working[existingIdx];
    const existingOwner = normalizeConsultantUsername(existing.consultant_username);
    const incomingOwner = normalizeConsultantUsername(candidate.consultant_username);

    // Regra obrigatória: nunca sobrescrever registros pertencentes a outro consultor
    if (existingOwner && incomingOwner && existingOwner !== incomingOwner) {
      skippedOtherConsultants += 1;
      skippedRecords.push({
        os_number: existing.os_number,
        plate: existing.plate,
        owner: existing.consultant_name || existing.consultant_username,
      });
      continue;
    }

    const isIncomingNewer = (candidate.updated_at || '') >= (existing.updated_at || '');
    const mergedChecklist = mergeChecklists(existing.checklist, candidate.checklist);
    const mergedStatus: InsurerOsGeneralStatus = isIncomingNewer
      ? candidate.status
      : existing.status;

    const mergedInsurerName =
      (isIncomingNewer ? candidate.insurer_name : existing.insurer_name) || existing.insurer_name;
    const mergedInsurerType = sanitizeInsurerEntityType(
      isIncomingNewer
        ? candidate.insurer_type || existing.insurer_type
        : existing.insurer_type || candidate.insurer_type,
      mergedInsurerName
    );

    const mergedAllCompleted = areAllChecklistStepsCompleted(mergedChecklist);
    const finalMergedStatus: InsurerOsGeneralStatus = mergedAllCompleted
      ? 'Concluída'
      : mergedChecklist.cliente_avisado_pagamento_retirada?.completed && mergedStatus !== 'Concluída'
        ? 'Fechado'
        : mergedStatus;

    working[existingIdx] = {
      ...existing,
      os_number: candidate.os_number || existing.os_number,
      plate: candidate.plate || existing.plate,
      bike_model: (isIncomingNewer ? candidate.bike_model : existing.bike_model) || existing.bike_model,
      customer_name:
        (isIncomingNewer ? candidate.customer_name : existing.customer_name) ||
        existing.customer_name,
      whatsapp: (isIncomingNewer ? candidate.whatsapp : existing.whatsapp) || existing.whatsapp,
      insurer_name: mergedInsurerName,
      insurer_type: mergedInsurerType,
      consultant_username: existing.consultant_username || candidate.consultant_username,
      consultant_name: existing.consultant_name || candidate.consultant_name,
      status: finalMergedStatus,
      vistoria_status: isIncomingNewer ? candidate.vistoria_status : existing.vistoria_status,
      notes: isIncomingNewer ? candidate.notes || existing.notes : existing.notes,
      checklist: mergedChecklist,
      opened_at:
        (isIncomingNewer ? candidate.opened_at || existing.opened_at : existing.opened_at || candidate.opened_at) ||
        sanitizeOpenedAtDate(existing.created_at),
      closed_at: candidate.closed_at || existing.closed_at || (mergedAllCompleted ? nowIso : ''),
      updated_at: isIncomingNewer ? candidate.updated_at : existing.updated_at,
      updated_by: isIncomingNewer ? candidate.updated_by || existing.updated_by : existing.updated_by,
    };
    updatedCount += 1;
  }

  working.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));

  return {
    mergedOrders: working,
    addedCount,
    updatedCount,
    skippedOtherConsultants,
    skippedRecords,
  };
}

// Offline local cache & sync outbox (resiliente em ambientes sem localStorage)
const CACHE_STORAGE_KEY = 'rodaleve_seguradoras_cache_v1';
const OUTBOX_STORAGE_KEY = 'rodaleve_seguradoras_outbox_v1';
let memoryCache: SeguradorasOfflineCache | null = null;
let memoryOutbox: SeguradorasOutboxItem[] = [];

export interface SeguradorasOfflineCache {
  orders: InsurerOrder[];
  insurers: InsurerCompany[];
  consultants: Array<{
    username: string;
    display_name: string;
    first_name?: string;
    last_name?: string;
    whatsapp?: string;
    avatar_url?: string;
    role?: 'consultant' | 'gestor';
    active: boolean;
  }>;
  cached_at: string;
}

export type SeguradorasOutboxItem =
  | {
      id: string;
      type: 'upsert';
      order: InsurerOrder;
      queued_at: string;
    }
  | {
      id: string;
      type: 'delete';
      order_id: string;
      queued_at: string;
    }
  | {
      id: string;
      type: 'insurer_upsert';
      insurer: InsurerCompany;
      queued_at: string;
    }
  | {
      id: string;
      type: 'insurer_delete';
      insurer_id: string;
      queued_at: string;
    };

export function loadSeguradorasOfflineCache(): SeguradorasOfflineCache | null {
  try {
    const raw = window.localStorage?.getItem(CACHE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SeguradorasOfflineCache;
      if (parsed && Array.isArray(parsed.orders)) {
        memoryCache = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback em memória
  }
  return memoryCache;
}

export function saveSeguradorasOfflineCache(cache: SeguradorasOfflineCache): void {
  memoryCache = cache;
  try {
    window.localStorage?.setItem(CACHE_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Fallback em memória
  }
}

export function loadSeguradorasOutbox(): SeguradorasOutboxItem[] {
  try {
    const raw = window.localStorage?.getItem(OUTBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SeguradorasOutboxItem[];
      if (Array.isArray(parsed)) {
        memoryOutbox = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback em memória
  }
  return [...memoryOutbox];
}

export function saveSeguradorasOutbox(items: SeguradorasOutboxItem[]): void {
  memoryOutbox = items;
  try {
    window.localStorage?.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Fallback em memória
  }
}

function getOutboxTargetKey(item: SeguradorasOutboxItem): string {
  if (item.type === 'upsert') return `order:${item.order.id}`;
  if (item.type === 'delete') return `order:${item.order_id}`;
  if (item.type === 'insurer_upsert') return `insurer:${item.insurer.id}`;
  return `insurer:${item.insurer_id}`;
}

export function enqueueSeguradorasOutboxItem(item: SeguradorasOutboxItem): SeguradorasOutboxItem[] {
  const current = loadSeguradorasOutbox();
  const targetKey = getOutboxTargetKey(item);
  // Substitui operações anteriores da mesma entidade na fila mantendo ordem cronológica
  const filtered = current.filter((existing) => getOutboxTargetKey(existing) !== targetKey);
  const next = [...filtered, item];
  saveSeguradorasOutbox(next);
  return next;
}

export function applyOutboxToOrders(
  serverOrders: InsurerOrder[],
  outbox: SeguradorasOutboxItem[]
): InsurerOrder[] {
  if (!outbox.length) return serverOrders;
  const map = new Map(serverOrders.map((o) => [o.id, o]));
  for (const item of outbox) {
    if (item.type === 'upsert') {
      map.set(item.order.id, item.order);
    } else if (item.type === 'delete') {
      map.delete(item.order_id);
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    (b.updated_at || '').localeCompare(a.updated_at || '')
  );
}

export function applyOutboxToInsurers(
  serverInsurers: InsurerCompany[],
  outbox: SeguradorasOutboxItem[]
): InsurerCompany[] {
  if (!outbox.length) return serverInsurers;
  const map = new Map(serverInsurers.map((i) => [i.id, i]));
  for (const item of outbox) {
    if (item.type === 'insurer_upsert') {
      map.set(item.insurer.id, item.insurer);
    } else if (item.type === 'insurer_delete') {
      map.delete(item.insurer_id);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name, 'pt-BR')
  );
}

export async function fetchSeguradorasViaMicroWorkTerceiro(options?: {
  startDate?: string;
  endDate?: string;
  listaempresas?: number[];
  snapshotOnly?: boolean;
  authToken?: string | null;
}) {
  const { fetchMicroWorkTerceiroViaProxy } = await import('./microworkProfiles.ts');
  return fetchMicroWorkTerceiroViaProxy('seguradoras', {
    startDate: options?.startDate,
    endDate: options?.endDate,
    listaempresas: options?.listaempresas,
    snapshotOnly: options?.snapshotOnly,
    authToken: options?.authToken,
  });
}
