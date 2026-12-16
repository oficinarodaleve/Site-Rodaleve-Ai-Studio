import type { consultants } from '../db/schema.ts';
import type { ConsultantProfile } from '../types.ts';

export function consultantRowToProfile(
  row: typeof consultants.$inferSelect
): ConsultantProfile {
  return {
    id: row.id,
    username: row.username,
    display_name: row.displayName,
    role: row.role === 'gestor' ? 'gestor' : 'consultant',
    active: row.active === 1,
    must_change_password: row.mustChangePassword === 1,
    last_login_at: row.lastLoginAt || '',
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}
