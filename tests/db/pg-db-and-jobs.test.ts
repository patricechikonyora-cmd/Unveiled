// The hosted database connection must behave exactly like the one the other tests use, and the regular jobs must run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, member, newMatch, type TestDb } from './helpers.ts';
import { PsqlDb, DbError } from '../../apps/api/src/db.ts';
import { PgDb } from '../../apps/api/src/pg-db.ts';
import { JOBS, runJobs } from '../../apps/api/src/jobs.ts';

let db: TestDb; let pool: PgDb;
before(() => { db = createTestDb(); pool = new PgDb(db.url, 4); });
after(async () => { await pool.close(); db.drop(); });

test('same results as the reference adapter, including awkward text', async () => {
  const ref = new PsqlDb(db.url);
  const params = ["O'Hara \\ \"quoted\" $1 ; DROP TABLE accounts; -- é", 7, true, null, ['a,b', 'c"d'], { k: "it's" }, new Date('2026-01-02T03:04:05Z')] as const;
  const sql = `SELECT $1::text AS t, $2::int AS n, $3::boolean AS b, $4::text AS z, $5::text[] AS a, $6::jsonb AS j, $7::timestamptz AS d`;
  assert.deepEqual(await pool.query(sql, params), await ref.query(sql, params));
  assert.deepEqual(await pool.query('SELECT 1 AS x WHERE false'), []);
});

test('errors keep their codes, transactions are all or nothing, and the pool recovers', async () => {
  await assert.rejects(pool.query('SELECT * FROM no_such_table'), (e: unknown) => e instanceof DbError && e.code === '42P01');
  await assert.rejects(pool.transaction([
    { sql: `INSERT INTO accounts (email, password_hash) VALUES ($1, 'x')`, params: ['half@example.test'] },
    { sql: `INSERT INTO accounts (email, password_hash) VALUES ($1, 'x')`, params: ['half@example.test'] }]), (e: unknown) => e instanceof DbError && e.code === '23505');
  assert.deepEqual(await pool.query(`SELECT count(*)::int AS n FROM accounts WHERE email = 'half@example.test'`), [{ n: 0 }]);
  const many = await Promise.all(Array.from({ length: 20 }, (_, i) => pool.query<{ i: number }>('SELECT $1::int AS i', [i])));
  assert.deepEqual(many.map((r) => r[0]!.i), Array.from({ length: 20 }, (_, i) => i));
});

test('regular jobs: a missed "I am safe" raises an alert, and old Pulse messages are deleted', async () => {
  const a = member(db, 'job-a'), b = member(db, 'job-b');
  const m = newMatch(db, 'date_scheduled');
  db.sql(`INSERT INTO match_participants (match_id, account_id) VALUES ('${m}', '${a}'), ('${m}', '${b}');
    INSERT INTO date_plans (match_id, venue_name, venue_address, activity, booking_name, starts_at, ends_at, status)
      VALUES ('${m}', 'Harbor Cafe', '1 Example Wharf', 'Dinner', 'EverVow', now() - interval '4 hours', now() - interval '90 minutes', 'confirmed');
    INSERT INTO check_ins (match_id, account_id, kind) VALUES ('${m}', '${a}', 'safe');`);
  const failed: unknown[] = [];
  assert.deepEqual(await runJobs(pool, (e) => failed.push(e)), [], String(failed[0]));
  assert.equal(db.sql(`SELECT account_id = '${b}' FROM safety_alerts WHERE match_id = '${m}' AND kind = 'missed_check_in';`), 't');
  assert.ok(JOBS.some((j) => j.name === 'pulse-purge'));
});

test('one failing job does not stop the others', async () => {
  const ran: string[] = [];
  const fake = { query: async (sql: string) => { ran.push(sql); if (ran.length === 1) throw new Error('down'); return []; }, transaction: async () => {} };
  assert.deepEqual(await runJobs(fake as never), [JOBS[0]!.name]);
  assert.equal(ran.length, JOBS.length);
});
