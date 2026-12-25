import { findCachedStaffPhoto } from '../lib/staffPhotoCache';

/**
 * Paleta Rodaleve Honda de alto contraste (vermelho Honda / preto / grafite)
 * sempre pareada com texto branco (#FFFFFF) legível.
 */
export const STAFF_AVATAR_PALETTE: readonly string[] = Object.freeze([
  '#C8102E', // Vermelho Honda
  '#111827', // Preto Rodaleve
  '#991B1B', // Vermelho Escuro
  '#1F2937', // Grafite Escuro
  '#A50D25', // Vermelho Carmim
  '#374151', // Carvão
]);

const IGNORED_NAME_LABELS = new Set([
  '',
  '-',
  '—',
  'null',
  'undefined',
  'sem tecnico',
  'sem técnico',
  'nao definido',
  'não definido',
  'sem consultor',
  'todos',
  'todas',
  'total',
]);

const NAME_PARTICLES = new Set(['da', 'de', 'do', 'dos', 'das', 'e']);

export function normalizeStaffAvatarName(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function stripDiacriticsLower(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function isDisplayableStaffName(raw?: string | null): boolean {
  const cleaned = normalizeStaffAvatarName(raw);
  if (!cleaned) return false;
  return !IGNORED_NAME_LABELS.has(stripDiacriticsLower(cleaned));
}

/**
 * Se a string contiver vários nomes separados por vírgula/ponto-e-vírgula/barra
 * (ex.: técnicos múltiplos numa O.S.), retorna o primeiro nome válido para o avatar.
 */
export function extractPrimaryStaffName(raw?: string | null): string {
  const cleaned = normalizeStaffAvatarName(raw);
  if (!cleaned) return '';
  const firstPart = cleaned.split(/\s*[,;/]\s*/)[0]?.trim() || cleaned;
  return isDisplayableStaffName(firstPart) ? firstPart : '';
}

/**
 * Extrai até 2 iniciais legíveis (primeira e última palavra significativa).
 */
export function getStaffInitials(raw?: string | null): string {
  const primary = extractPrimaryStaffName(raw);
  if (!primary) return '?';

  const parts = primary
    .split(/\s+/)
    .map((p) => p.replace(/[^a-zA-ZÀ-ÿ0-9]/g, ''))
    .filter(Boolean);

  if (parts.length === 0) return '?';
  const meaningful = parts.filter((p) => !NAME_PARTICLES.has(stripDiacriticsLower(p)));
  const pool = meaningful.length > 0 ? meaningful : parts;

  if (pool.length === 1) {
    return pool[0].charAt(0).toLocaleUpperCase('pt-BR');
  }
  const first = pool[0].charAt(0).toLocaleUpperCase('pt-BR');
  const last = pool[pool.length - 1].charAt(0).toLocaleUpperCase('pt-BR');
  return `${first}${last}`;
}

/**
 * Hash determinístico para garantir sempre a mesma cor (vermelho Honda / preto / grafite)
 * para o mesmo nome em BOX, Seguradoras e Relatórios.
 */
export function getStaffAvatarBgColor(raw?: string | null): string {
  const key = stripDiacriticsLower(extractPrimaryStaffName(raw) || normalizeStaffAvatarName(raw));
  if (!key) return STAFF_AVATAR_PALETTE[0];
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % STAFF_AVATAR_PALETTE.length;
  return STAFF_AVATAR_PALETTE[idx];
}

export function sanitizeSafeStaffPhotoUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // URL inválida — ignora e cai no avatar de iniciais
  }
  return '';
}

export interface StaffAvatarLookupRef {
  uid?: string | null;
  email?: string | null;
  username?: string | null;
  name?: string | null;
  photoUrl?: string | null;
}

/**
 * Resolve foto real já cadastrada do funcionário (prop explícita ou cache da Equipe Autorizada).
 * Nunca inventa foto de pessoa — retorna '' quando não há foto cadastrada.
 */
export function resolveStaffAvatarPhoto(ref: StaffAvatarLookupRef): string {
  const explicit = sanitizeSafeStaffPhotoUrl(ref.photoUrl);
  if (explicit) return explicit;

  const primaryName = extractPrimaryStaffName(ref.name);
  if (!ref.uid && !ref.email && !ref.username && !primaryName) {
    return '';
  }

  try {
    const hit = findCachedStaffPhoto({
      uid: ref.uid || undefined,
      email: ref.email || undefined,
      username: ref.username || undefined,
      name: primaryName || undefined,
    });
    return sanitizeSafeStaffPhotoUrl(hit?.photoDataUrl);
  } catch {
    return '';
  }
}

export function buildStaffAvatarAriaLabel(rawName?: string | null, roleLabel?: string): string {
  const cleanName = extractPrimaryStaffName(rawName) || normalizeStaffAvatarName(rawName) || 'Funcionário';
  const role = String(roleLabel || '').trim();
  return role ? `${role}: ${cleanName}` : cleanName;
}
