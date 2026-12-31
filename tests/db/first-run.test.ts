import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, member, type TestDb } from './helpers.ts';
import { PgDb } from '../../apps/api/src/pg-db.ts';
import { ensureFirstAdmin, firstAdminProblems, FIRST_ADMIN_ROLES } from '../../apps/api/src/first-run.ts';
import { verifyPassword } from '../../packages/auth/src/index.ts';

let db: TestDb; let pool: PgDb;
before(() => { db = createTestDb(); pool = new PgDb(db.url, 2); });
after(async () => { await pool.close(); db.drop(); });

test('the first staff login is created once, and never takes over an existing account', async () => {
  member(db, 'taken');
  const taken = db.sql(`SELECT email FROM accounts LIMIT 1;`);
  assert.equal(await ensureFirstAdmin(pool, taken, 'a long enough password'), 'email-in-use');
  assert.equal(db.sql('SELECT count(*) FROM account_roles;'), '0');
  assert.equal(await ensureFirstAdmin(pool, 'Owner@Example.test', 'a long enough password'), 'created');
  assert.equal(db.sql('SELECT count(*) FROM account_roles;'), String(FIRST_ADMIN_ROLES.length));
  assert.equal(await verifyPassword('a long enough password', db.sql(`SELECT password_hash FROM accounts WHERE email = 'owner@example.test';`)), true);
  // Every later start, even with other settings, changes nothing.
  assert.equal(await ensureFirstAdmin(pool, 'other@example.test', 'another long password'), 'staff-exists');
  assert.equal(db.sql(`SELECT count(*) FROM accounts WHERE email = 'other@example.test';`), '0');
});

test('half-filled or weak staff settings are refused in plain words', () => {
  assert.deepEqual(firstAdminProblems(undefined, undefined), []);
  assert.equal(firstAdminProblems('a@example.test', undefined).length, 1);
  assert.equal(firstAdminProblems('nope', 'short').length, 2);
  assert.deepEqual(firstAdminProblems('a@example.test', 'a long enough password'), []);
});
