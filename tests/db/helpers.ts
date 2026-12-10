// Test harness: creates a fresh, migrated database per test file and drops it afterwards.
// Uses TEST_DATABASE_URL (a server URL with rights to CREATE DATABASE) or starts the local throwaway cluster.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { migrate, psql } from '../../scripts/migrate.ts';

function serverUrl(): string {
  if (process.env['TEST_DATABASE_URL']) return process.env['TEST_DATABASE_URL'];
  return execFileSync('bash', ['scripts/local-postgres.sh'], { encoding: 'utf8' }).trim();
}

function withDatabase(url: string, db: string): string {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

export interface TestDb {
  url: string;
  sql: (q: string) => string;
  /** Run SQL expecting failure; returns the error message. */
  sqlError: (q: string) => string;
  /** Run SQL in a separate psql process, asynchronously (for concurrency tests). */
  sqlAsync: (q: string) => Promise<{ ok: boolean; output: string }>;
  drop: () => void;
}

export function createTestDb(): TestDb {
  const server = serverUrl();
  const name = `unveiled_test_${randomBytes(4).toString('hex')}`;
  psql(server, `CREATE DATABASE ${name};`);
  const url = withDatabase(server, name);
  migrate(url);
  return {
    url,
    sql: (q) => psql(url, q).trim(),
    sqlError: (q) => {
      try {
        psql(url, q);
      } catch (e) {
        return String((e as { stderr?: string }).stderr ?? e);
      }
      throw new Error(`expected SQL to fail but it succeeded:\n${q}`);
    },
    sqlAsync: (q) =>
      new Promise((resolve) => {
        const child = spawn('psql', [url, '-v', 'ON_ERROR_STOP=1', '-qAt', '-X']);
        let output = '';
        child.stdout.on('data', (d) => (output += d));
        child.stderr.on('data', (d) => (output += d));
        child.on('close', (code) => resolve({ ok: code === 0, output }));
        child.stdin.end(q);
      }),
    drop: () => psql(server, `DROP DATABASE IF EXISTS ${name} WITH (FORCE);`),
  };
}

/** Insert a synthetic active adult member and return their id. */
export function member(db: TestDb, label: string, status = 'active'): string {
  return db.sql(`INSERT INTO accounts (email, password_hash, status)
    VALUES ('${label}@example.test', 'scrypt$synthetic', '${status}') RETURNING id;`);
}

export function newMatch(db: TestDb, stage = 'offered'): string {
  return db.sql(`INSERT INTO matches (stage) VALUES ('${stage}') RETURNING id;`);
}

/** Exactly three questions each, asked and answered one at a time (master instructions §8). */
export function exchangeLetters(db: TestDb, m: string, a: string, b: string): void {
  const q = (who: string, n: number) => `SELECT ask_question('${m}', '${who}', 'Question ${n}?');`;
  const r = (who: string) => `SELECT answer_question('${m}', '${who}', 'A thoughtful answer.');`;
  for (let n = 1; n <= 3; n++) db.sql(q(a, n) + r(b) + q(b, n) + r(a));
}
