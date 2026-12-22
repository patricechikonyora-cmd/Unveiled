// Local demo: starts a throwaway PostgreSQL, applies migrations, seeds SYNTHETIC demo accounts and serves
//   member app  → http://localhost:8080/app/
//   staff portal → http://localhost:8080/staff/
// Usage: npm run demo        (never point this at a real database)
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { migrate, psql } from './migrate.ts';
import { hashPassword } from '../packages/auth/src/index.ts';
import { createApi } from '../apps/api/src/server.ts';
import { PsqlDb } from '../apps/api/src/db.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEMO_PASSWORD = 'demo password 2026';

const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

export const STAFF = [
  ['lead@demo.evervow.test', ['admin', 'verifier', 'scheduler', 'safety', 'moderator', 'weddings', 'content']],
  ['admin@demo.evervow.test', ['admin']],
  ['verifier@demo.evervow.test', ['verifier']],
  ['scheduler@demo.evervow.test', ['scheduler']],
  ['safety@demo.evervow.test', ['safety']],
  ['moderator@demo.evervow.test', ['moderator']],
  ['weddings@demo.evervow.test', ['weddings']],
  ['content@demo.evervow.test', ['content']],
] as const;

export const MEMBERS = [
  { email: 'amara@demo.test', first: 'Amara', gender: 'woman', seeking: 'man', dob: '1993-05-21' },
  { email: 'daniel@demo.test', first: 'Daniel', gender: 'man', seeking: 'woman', dob: '1990-11-02' },
] as const;

const ANSWERS = [
  ['q_faith_central', 'core_values', 4], ['q_honesty', 'core_values', 5], ['q_children', 'future_alignment', 4],
  ['q_marry_soon', 'future_alignment', 4], ['q_talk_now', 'emotional_communication', 4], ['q_words_care', 'emotional_communication', 3],
  ['q_home_evenings', 'lifestyle', 4], ['q_budget', 'lifestyle', 3],
] as const;

export async function seed(url: string): Promise<void> {
  const hash = await hashPassword(DEMO_PASSWORD);
  for (const [email, roles] of STAFF) {
    const id = psql(url, `INSERT INTO accounts (email, password_hash, status) VALUES (${lit(email)}, ${lit(hash)}, 'active')
      ON CONFLICT DO NOTHING RETURNING id;`).trim();
    if (id) psql(url, roles.map((r) => `INSERT INTO account_roles (account_id, role) VALUES ('${id}', '${r}');`).join('\n'));
  }
  for (const m of MEMBERS) {
    const id = psql(url, `INSERT INTO accounts (email, password_hash, status, matching_eligible_since)
      VALUES (${lit(m.email)}, ${lit(hash)}, 'active', now()) ON CONFLICT DO NOTHING RETURNING id;`).trim();
    if (!id) continue;
    psql(url, `
      INSERT INTO profiles (account_id, first_name, date_of_birth, gender, seeking_genders, city, country_code, intent, about)
      VALUES ('${id}', ${lit(m.first)}, '${m.dob}', '${m.gender}', '{${m.seeking}}', 'Boston', 'US', 'marriage',
              'Loves long walks, family dinners and a good book.');
      INSERT INTO match_preferences (account_id, age_min, age_max) VALUES ('${id}', 25, 45);
      INSERT INTO member_attributes (account_id, key, value) VALUES ('${id}', 'faith', 'christian'), ('${id}', 'wants_children', 'yes');
      INSERT INTO consent_records (account_id, purpose, policy_version) VALUES ('${id}', 'terms_and_privacy', 'demo');
      ${ANSWERS.map(([k, d, v]) => `INSERT INTO compatibility_answers VALUES ('${id}', '${k}', '${d}', ${v}, 2);`).join('\n')}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = execFileSync('bash', [join(root, 'scripts/local-postgres.sh')], { encoding: 'utf8', cwd: root }).trim();
  psql(server, `SELECT 1;`);
  if (!psql(server, `SELECT 1 FROM pg_database WHERE datname = 'unveiled_demo';`).trim()) psql(server, 'CREATE DATABASE unveiled_demo;');
  const u = new URL(server); u.pathname = '/unveiled_demo';
  const url = u.toString();
  migrate(url);
  await seed(url);
  const port = Number(process.env['PORT'] ?? 8080);
  createApi({
    db: new PsqlDb(url),
    sessionPepper: process.env['SESSION_PEPPER'] ?? randomBytes(32).toString('base64'),
    secureCookies: false,
    staging: true, // shows "Test version" and says plainly that no safety team is on duty
    staticSites: [
      { prefix: '/app/', dir: join(root, 'apps/web/public') },
      { prefix: '/staff/', dir: join(root, 'apps/admin/public') },
    ],
  }).listen(port, () => {
    console.log(`\nUnveiled demo (synthetic data only)
  Member app:   http://localhost:${port}/app/
  Staff portal: http://localhost:${port}/staff/
  Password for every demo account: "${DEMO_PASSWORD}"
  Members: ${MEMBERS.map((m) => m.email).join(', ')}
  Staff:   ${STAFF.map(([e]) => e).join(', ')}\n`);
  });
}
