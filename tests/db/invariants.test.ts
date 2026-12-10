// Database-level invariants from blueprint §5, checked against a real PostgreSQL instance.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, member, newMatch, type TestDb } from './helpers.ts';

let db: TestDb;
before(() => { db = createTestDb(); });
after(() => db?.drop());

const addParticipant = (m: string, a: string) =>
  `INSERT INTO match_participants (match_id, account_id) VALUES ('${m}', '${a}');`;

test('migrations: re-running is a no-op', async () => {
  const { migrate } = await import('../../scripts/migrate.ts');
  assert.deepEqual(migrate(db.url), []);
});

test('accounts: emails must be stored lowercase and unique among live accounts', () => {
  member(db, 'unique1');
  assert.match(db.sqlError(`INSERT INTO accounts (email, password_hash) VALUES ('unique1@example.test', 'x');`), /accounts_email_unique/);
  assert.match(db.sqlError(`INSERT INTO accounts (email, password_hash) VALUES ('Upper@Example.test', 'x');`), /email_lowercase/);
});

test('profiles: under-18 profiles are rejected by the database', () => {
  const a = member(db, 'teen');
  const dob = db.sql(`SELECT (current_date - interval '18 years' + interval '1 day')::date;`);
  assert.match(db.sqlError(`INSERT INTO profiles (account_id, first_name, date_of_birth, gender, seeking_genders, city, country_code, intent)
    VALUES ('${a}', 'T', '${dob}', 'woman', '{man}', 'Boston', 'US', 'marriage');`), /at least 18/);
  const ok = db.sql(`SELECT (current_date - interval '18 years')::date;`);
  db.sql(`INSERT INTO profiles (account_id, first_name, date_of_birth, gender, seeking_genders, city, country_code, intent)
    VALUES ('${a}', 'T', '${ok}', 'woman', '{man}', 'Boston', 'US', 'marriage');`);
  assert.match(db.sqlError(`UPDATE profiles SET date_of_birth = '${dob}' WHERE account_id = '${a}';`), /at least 18/);
});

test('one active match: a member cannot join a second active match', () => {
  const a = member(db, 'oam_a'), b = member(db, 'oam_b'), c = member(db, 'oam_c');
  const m1 = newMatch(db);
  db.sql(addParticipant(m1, a) + addParticipant(m1, b));
  const m2 = newMatch(db);
  assert.match(db.sqlError(addParticipant(m2, a)), /one_active_match_per_member/);
  db.sql(addParticipant(m2, c)); // c is free
});

test('one active match: closing a match frees both members', () => {
  const a = member(db, 'close_a'), b = member(db, 'close_b');
  const m1 = newMatch(db);
  db.sql(addParticipant(m1, a) + addParticipant(m1, b));
  db.sql(`UPDATE matches SET stage = 'closed', closed_at = now(), close_reason = 'withdrawn' WHERE id = '${m1}';`);
  const m2 = newMatch(db);
  db.sql(addParticipant(m2, a));
  assert.equal(db.sql(`SELECT count(*) FROM match_participants WHERE account_id = '${a}' AND is_active;`), '1');
});

test('one active match: concurrent requests for the same member — exactly one wins', async () => {
  const a = member(db, 'race_a'), b = member(db, 'race_b'), c = member(db, 'race_c');
  const m1 = newMatch(db), m2 = newMatch(db);
  // Both transactions insert member A, then pause before committing, so they genuinely overlap.
  const tx = (m: string, other: string) =>
    `BEGIN; ${addParticipant(m, other)} ${addParticipant(m, a)} SELECT pg_sleep(0.5); COMMIT;`;
  const [r1, r2] = await Promise.all([db.sqlAsync(tx(m1, b)), db.sqlAsync(tx(m2, c))]);
  assert.equal([r1, r2].filter((r) => r.ok).length, 1, `exactly one should commit:\n${r1.output}\n${r2.output}`);
  const loser = [r1, r2].find((r) => !r.ok)!;
  assert.match(loser.output, /one_active_match_per_member/, 'the loser was stopped by the one-match rule');
  assert.equal(db.sql(`SELECT count(*) FROM match_participants WHERE account_id = '${a}' AND is_active;`), '1');
});

test('participants: a match has at most two people', () => {
  const [a, b, c] = ['two_a', 'two_b', 'two_c'].map((l) => member(db, l)) as [string, string, string];
  const m = newMatch(db);
  db.sql(addParticipant(m, a) + addParticipant(m, b));
  assert.match(db.sqlError(addParticipant(m, c)), /exactly two participants/);
});

test('participants: blocked pairs can never be matched, in either direction', () => {
  const a = member(db, 'blk_a'), b = member(db, 'blk_b');
  db.sql(`INSERT INTO blocks (blocker_id, blocked_id) VALUES ('${b}', '${a}');`);
  const m = newMatch(db);
  db.sql(addParticipant(m, a));
  assert.match(db.sqlError(addParticipant(m, b)), /blocked members cannot be matched/);
});

test('participants: unverified, paused or suspended members cannot be matched', () => {
  for (const status of ['pending_verification', 'paused', 'suspended']) {
    const x = member(db, `inactive_${status}`, status);
    assert.match(db.sqlError(addParticipant(newMatch(db), x)), /only active, verified accounts/, status);
  }
});

function loveLetterMatch(label: string): { m: string; a: string; b: string } {
  const a = member(db, `${label}_a`), b = member(db, `${label}_b`);
  const m = newMatch(db, 'love_letters');
  db.sql(addParticipant(m, a) + addParticipant(m, b));
  return { m, a, b };
}
const ask = (m: string, asker: string, n: number) =>
  `INSERT INTO love_letters (match_id, asker_id, question_number, question) VALUES ('${m}', '${asker}', ${n}, 'Q${n}?');`;
const answer = (m: string, asker: string, n: number) =>
  `UPDATE love_letters SET answer = 'A${n}', answered_at = now() WHERE match_id = '${m}' AND asker_id = '${asker}' AND question_number = ${n};`;

test('love letters: at most three questions per participant', () => {
  const { m, a } = loveLetterMatch('ll3');
  for (const n of [1, 2, 3]) db.sql(ask(m, a, n) + answer(m, a, n));
  assert.match(db.sqlError(ask(m, a, 4)), /question_number_check/);
  assert.match(db.sqlError(ask(m, a, 3)), /duplicate key/);
});

test('love letters: one at a time — the previous question must be answered first', () => {
  const { m, a } = loveLetterMatch('llseq');
  db.sql(ask(m, a, 1));
  assert.match(db.sqlError(ask(m, a, 2)), /previous question must be answered/);
  db.sql(answer(m, a, 1) + ask(m, a, 2));
});

test('love letters: only participants may ask, and only during the love-letter stage', () => {
  const { m } = loveLetterMatch('llauth');
  const outsider = member(db, 'll_outsider');
  assert.match(db.sqlError(ask(m, outsider, 1)), /foreign key/);
  const other = loveLetterMatch('llstage');
  db.sql(`UPDATE matches SET stage = 'first_date_decision' WHERE id = '${other.m}';`);
  assert.match(db.sqlError(ask(other.m, other.a, 1)), /only be asked during the love-letter stage/);
});

test('privacy: blocking immediately revokes profile access both ways', () => {
  const a = member(db, 'grant_a'), b = member(db, 'grant_b');
  const m = newMatch(db, 'unveiled');
  db.sql(`INSERT INTO profile_access_grants (viewer_id, subject_id, match_id) VALUES ('${a}', '${b}', '${m}'), ('${b}', '${a}', '${m}');`);
  db.sql(`INSERT INTO blocks (blocker_id, blocked_id) VALUES ('${a}', '${b}');`);
  assert.equal(db.sql(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${m}' AND revoked_at IS NULL;`), '0');
});

test('privacy: race and ethnicity cannot be stored as non-negotiables', () => {
  const a = member(db, 'nn');
  db.sql(`INSERT INTO non_negotiables (account_id, key, value) VALUES ('${a}', 'faith', '"christian"');`);
  assert.match(db.sqlError(`INSERT INTO non_negotiables (account_id, key, value) VALUES ('${a}', 'ethnicity', '"x"');`), /non_negotiables_key_check/);
});

test('sessions: suspending an account revokes all its sessions', () => {
  const a = member(db, 'sess');
  db.sql(`INSERT INTO sessions (account_id, token_hash, expires_at) VALUES
    ('${a}', 'h1', now() + interval '1 day'), ('${a}', 'h2', now() + interval '1 day');`);
  db.sql(`UPDATE accounts SET status = 'suspended' WHERE id = '${a}';`);
  assert.equal(db.sql(`SELECT count(*) FROM sessions WHERE account_id = '${a}' AND revoked_at IS NULL;`), '0');
});

test('audit: events are append-only', () => {
  const id = db.sql(`INSERT INTO audit_events (action, subject_type, allowed) VALUES ('verification:review', 'account', true) RETURNING id;`);
  assert.match(db.sqlError(`UPDATE audit_events SET allowed = false WHERE id = ${id};`), /append-only/);
  assert.match(db.sqlError(`DELETE FROM audit_events WHERE id = ${id};`), /append-only/);
});

test('audit: deleting an account keeps its audit trail (actor detached)', () => {
  const a = member(db, 'auditdel');
  db.sql(`INSERT INTO audit_events (actor_id, action, subject_type, allowed) VALUES ('${a}', 'profile:update_own', 'profile', true);`);
  db.sql(`DELETE FROM accounts WHERE id = '${a}';`);
  assert.equal(db.sql(`SELECT count(*) FROM audit_events WHERE action = 'profile:update_own' AND actor_id IS NULL;`), '1');
});

test('reports: safety reports survive account deletion', () => {
  const a = member(db, 'rep_a'), b = member(db, 'rep_b');
  db.sql(`INSERT INTO reports (reporter_id, reported_id, category) VALUES ('${a}', '${b}', 'safety');`);
  db.sql(`DELETE FROM accounts WHERE id = '${b}';`);
  assert.equal(db.sql(`SELECT count(*) FROM reports WHERE reporter_id = '${a}' AND reported_id IS NULL;`), '1');
});
