// For hosting plans with no separate database step and no command line (such as Render's free plan):
// prepares the database when the app starts, and creates the first staff login from the host's private settings.
import { hashPassword } from '../../../packages/auth/src/index.ts';
import { validateEmail } from '../../../packages/validation/src/index.ts';
import type { Db } from './db.ts';

export const FIRST_ADMIN_ROLES = ['admin', 'content', 'moderator', 'verifier', 'safety', 'scheduler'] as const;

/** Problems with the first-staff settings, in plain words. Both or neither must be set. */
export function firstAdminProblems(email: string | undefined, password: string | undefined): string[] {
  if (!email && !password) return [];
  if (!email || !password) return ['FIRST_ADMIN_EMAIL and FIRST_ADMIN_PASSWORD must be set together'];
  return [...(validateEmail(email).ok ? [] : ['FIRST_ADMIN_EMAIL is not a valid email address']),
    ...(password.length >= 12 ? [] : ['FIRST_ADMIN_PASSWORD must be at least 12 characters'])];
}

/** Creates the first staff login, only while there is no staff at all. Never changes an existing account. */
export async function ensureFirstAdmin(db: Db, email: string, password: string): Promise<'created' | 'staff-exists' | 'email-in-use'> {
  const valid = validateEmail(email);
  if (!valid.ok) throw new Error('FIRST_ADMIN_EMAIL is not valid');
  if ((await db.query('SELECT 1 AS x FROM account_roles LIMIT 1')).length) return 'staff-exists';
  if ((await db.query('SELECT 1 AS x FROM accounts WHERE email = $1', [valid.value])).length) return 'email-in-use';
  const hash = await hashPassword(password);
  await db.transaction([
    { sql: `INSERT INTO accounts (email, password_hash, status) VALUES ($1, $2, 'active')`, params: [valid.value, hash] },
    { sql: `INSERT INTO account_roles (account_id, role) SELECT id, unnest($2::text[])::staff_role FROM accounts WHERE email = $1`, params: [valid.value, FIRST_ADMIN_ROLES] },
    { sql: `INSERT INTO audit_events (action, subject_type, subject_id, allowed, metadata)
        SELECT 'staff.roles_granted', 'account', id, true, '{"via":"first start"}'::jsonb FROM accounts WHERE email = $1`, params: [valid.value] },
  ]);
  return 'created';
}
