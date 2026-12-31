// Deleting an account must work at every point of the journey, and must leave the other member's own data alone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, exchangeLetters, member, newMatch, type TestDb } from './helpers.ts';

let db: TestDb;
before(() => { db = createTestDb(); });
after(() => db.drop());

function pair(label: string): { m: string; a: string; b: string } {
  const a = member(db, `${label}-a`), b = member(db, `${label}-b`);
  const m = newMatch(db, 'love_letters');
  db.sql(`INSERT INTO match_participants (match_id, account_id) VALUES ('${m}', '${a}'), ('${m}', '${b}');`);
  exchangeLetters(db, m, a, b);
  return { m, a, b };
}

test('a member who wrote and answered letters can delete their account', () => {
  const { m, a, b } = pair('letters');
  db.sql(`SELECT delete_account('${a}');`);
  assert.equal(db.sql(`SELECT count(*) FROM accounts WHERE id = '${a}';`), '0');
  assert.equal(db.sql(`SELECT count(*) FROM accounts WHERE id = '${b}';`), '1');
  assert.equal(db.sql(`SELECT count(*) FROM love_letters WHERE match_id = '${m}' AND asker_id = '${a}';`), '0');
  // The answers the deleted member wrote to the other member's questions are their words too.
  assert.equal(db.sql(`SELECT count(*) FROM love_letters WHERE match_id = '${m}' AND answer IS NOT NULL;`), '0');
  assert.equal(db.sql(`SELECT count(*) FROM love_letters WHERE match_id = '${m}' AND asker_id = '${b}';`), '3');
});

test('a member with a date, decisions, words and check-ins can delete their account', () => {
  const { m, a, b } = pair('dates');
  db.sql(`INSERT INTO stage_decisions (match_id, account_id, stage, decision) VALUES ('${m}', '${a}', 'offered', 'yes'), ('${m}', '${b}', 'offered', 'yes');`);
  db.sql(`INSERT INTO date_plans (match_id, venue_name, venue_address, activity, booking_name, starts_at, ends_at)
    VALUES ('${m}', 'Harbor Cafe', '1 Example Wharf', 'Dinner', 'EverVow', now() + interval '1 day', now() + interval '1 day 2 hours');`);
  db.sql(`INSERT INTO check_ins (match_id, account_id, kind) VALUES ('${m}', '${a}', 'safe');`);
  db.sql(`INSERT INTO date_responses (match_id, account_id, response) VALUES ('${m}', '${a}', 'confirm');`);
  db.sql(`INSERT INTO meeting_codes (match_id, account_id, code) VALUES ('${m}', '${a}', 'moonlit promise');`);
  db.sql(`SELECT delete_account('${a}');`);
  assert.equal(db.sql(`SELECT count(*) FROM accounts WHERE id = '${a}';`), '0');
  assert.equal(db.sql(`SELECT count(*) FROM stage_decisions WHERE match_id = '${m}';`), '1');
});
