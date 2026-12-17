import type { consultants } from '../db/schema.ts';
import type { ConsultantProfile } from '../types.ts';
import { splitFullName } from '../utils/seguradoras.ts';

export function consultantRowToProfile(
  row: typeof consultants.$inferSelect
): ConsultantProfile {
  const split = splitFullName(row.displayName);
  return {
    id: row.id,
    username: row.username,
    display_name: row.displayName,
    first_name: row.firstName || split.firstName,
    last_name: row.lastName || split.lastName,
    whatsapp: row.whatsapp || '',
    avatar_url: row.avatarUrl || '',
    role: row.role === 'gestor' ? 'gestor' : 'consultant',
    active: row.active === 1,
    must_change_password: row.mustChangePassword === 1,
    last_login_at: row.lastLoginAt || '',
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}
