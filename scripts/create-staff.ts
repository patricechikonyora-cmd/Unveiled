// Creates (or updates the roles of) a staff account. A random temporary password is printed once; the person
// then signs in and changes it with "Forgot your password?". Never pass a password on the command line.
// Usage: DATABASE_URL=... node scripts/create-staff.ts you@evervowweddings.com admin content safety
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../packages/auth/src/index.ts';
import { validateEmail } from '../packages/validation/src/index.ts';
import { psql } from './migrate.ts';

const ROLES = ['admin', 'content', 'moderator', 'verifier', 'safety', 'scheduler', 'weddings'];
const url = process.env['DATABASE_URL'];
const [rawEmail, ...roles] = process.argv.slice(2);
const email = validateEmail(rawEmail);
if (!url || !email.ok || !roles.length || roles.some((r) => !ROLES.includes(r))) {
  console.error(`Usage: DATABASE_URL=... node scripts/create-staff.ts <email> <role> [role...]\nRoles: ${ROLES.join(', ')}`);
  process.exit(1);
}
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
const existing = psql(url, `SELECT id FROM accounts WHERE email = ${lit(email.value)} AND status <> 'deleted';`).trim();
let id = existing;
let temporary: string | null = null;
if (!id) {
  temporary = randomBytes(18).toString('base64url');
  const hash = await hashPassword(temporary);
  id = psql(url, `INSERT INTO accounts (email, password_hash, status) VALUES (${lit(email.value)}, ${lit(hash)}, 'active') RETURNING id;`).trim().split('\n')[0]!;
}
psql(url, roles.map((r) => `INSERT INTO account_roles (account_id, role) VALUES ('${id}', '${r}') ON CONFLICT DO NOTHING;`).join('\n') +
  `\nINSERT INTO audit_events (action, subject_type, subject_id, allowed, metadata) VALUES ('staff.roles_granted', 'account', '${id}', true, ${lit(JSON.stringify({ roles, via: 'create-staff script' }))});`);
console.log(`${existing ? 'Updated' : 'Created'} staff account ${email.value} with roles: ${roles.join(', ')}.`);
if (temporary) console.log(`Temporary password (shown once): ${temporary}\nSign in at /staff/ and change it straight away.`);
