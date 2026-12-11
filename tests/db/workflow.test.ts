// Phase 2 match workflow, exercised through the database functions the API calls.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, member, exchangeLetters, type TestDb } from './helpers.ts';

let db: TestDb;
before(() => { db = createTestDb(); });
after(() => db?.drop());

let n = 0;
function pair(): { a: string; b: string; m: string } {
  n += 1;
  const a = member(db, `wf${n}_a`), b = member(db, `wf${n}_b`);
  const m = db.sql(`SELECT create_match('${a}', '${b}', '{"themes":["core values"]}');`);
  return { a, b, m };
}
const stage = (m: string) => db.sql(`SELECT stage FROM matches WHERE id = '${m}';`);
const decide = (m: string, who: string, d: 'yes' | 'no') => db.sql(`SELECT decide('${m}', '${who}', '${d}');`);
const ask = (m: string, who: string, q = 'What does family mean to you?') => db.sql(`SELECT ask_question('${m}', '${who}', '${q}');`);
const ans = (m: string, who: string) => db.sql(`SELECT answer_question('${m}', '${who}', 'A thoughtful answer.');`);

function toLetters(): { a: string; b: string; m: string } {
  const p = pair();
  decide(p.m, p.a, 'yes');
  decide(p.m, p.b, 'yes');
  return p;
}

test('offer: both must accept; one acceptance leaves it waiting', () => {
  const { a, b, m } = pair();
  assert.equal(stage(m), 'offered');
  assert.equal(decide(m, a, 'yes'), 'offered');
  assert.equal(decide(m, b, 'yes'), 'love_letters');
});

test('offer: a decline closes the match and frees both members', () => {
  const { a, b, m } = pair();
  decide(m, a, 'yes');
  assert.equal(decide(m, b, 'no'), 'closed');
  assert.equal(db.sql(`SELECT close_reason FROM matches WHERE id = '${m}';`), 'declined');
  assert.equal(db.sql(`SELECT count(*) FROM match_participants WHERE account_id IN ('${a}','${b}') AND is_active;`), '0');
});

test('decisions: a member cannot decide twice or outside a decision stage', () => {
  const { a, m } = pair();
  decide(m, a, 'yes');
  assert.match(db.sqlError(`SELECT decide('${m}', '${a}', 'no');`), /duplicate key/);
  const p = toLetters();
  assert.match(db.sqlError(`SELECT decide('${p.m}', '${p.a}', 'yes');`), /no decision is open/);
});

test('outsiders cannot act on a match', () => {
  const { m } = pair();
  const outsider = member(db, 'outsider_wf');
  for (const q of [`SELECT decide('${m}', '${outsider}', 'yes');`, `SELECT withdraw_from_match('${m}', '${outsider}');`]) {
    assert.match(db.sqlError(q), /match not found/);
  }
});

test('love letters: three exchanges each, then the stage moves on automatically', () => {
  const { a, b, m } = toLetters();
  for (let i = 0; i < 3; i++) {
    assert.equal(ask(m, a), String(i + 1));
    ans(m, b);
    ask(m, b);
    assert.equal(ans(m, a), i < 2 ? 'love_letters' : 'first_date_decision');
  }
  assert.equal(stage(m), 'first_date_decision');
});

test('love letters: a fourth question and answering your own question are refused', () => {
  const { a, b, m } = toLetters();
  for (let i = 0; i < 3; i++) { ask(m, a); ans(m, b); }
  assert.match(db.sqlError(`SELECT ask_question('${m}', '${a}', 'One more?');`), /question_number_check/);
  assert.match(db.sqlError(`SELECT answer_question('${m}', '${a}', 'x');`), /no question waiting/);
});

test('love letters: exactly three each — no early exit to the date decision', () => {
  const { a, b, m } = toLetters();
  ask(m, a); ans(m, b);
  assert.match(db.sqlError(`SELECT mark_ready_to_decide('${m}', '${a}');`), /all three questions/);
  assert.equal(stage(m), 'love_letters');
  ask(m, b); ans(m, a);
  ask(m, a); ans(m, b); ask(m, b); ans(m, a);
  ask(m, a); ans(m, b); ask(m, b);
  assert.equal(stage(m), 'love_letters', 'five answers is not enough');
  assert.equal(ans(m, a), 'first_date_decision');
});

function toFirstDateDecision() {
  const p = toLetters();
  exchangeLetters(db, p.m, p.a, p.b);
  return p;
}

test('first date: mutual yes moves to scheduling; profiles stay hidden', () => {
  const { a, b, m } = toFirstDateDecision();
  decide(m, a, 'yes');
  assert.equal(decide(m, b, 'yes'), 'date_scheduling');
  assert.equal(db.sql(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${m}';`), '0');
});

test('unveiling: only after the date and a mutual yes; grants both ways', () => {
  const { a, b, m } = toFirstDateDecision();
  decide(m, a, 'yes'); decide(m, b, 'yes');
  // Date scheduling and the date itself are Phase 3 admin steps; simulate them here.
  db.sql(`UPDATE matches SET stage = 'date_scheduled' WHERE id = '${m}';`);
  db.sql(`UPDATE matches SET stage = 'post_date_decision' WHERE id = '${m}';`);
  decide(m, a, 'yes');
  assert.equal(db.sql(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${m}';`), '0', 'not before both decide');
  assert.equal(decide(m, b, 'yes'), 'unveiled');
  assert.equal(db.sql(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${m}' AND revoked_at IS NULL;`), '2');
});

test('stage guard: illegal jumps are refused even by direct SQL', () => {
  const { m } = pair();
  assert.match(db.sqlError(`UPDATE matches SET stage = 'unveiled' WHERE id = '${m}';`), /illegal match stage transition/);
  assert.match(db.sqlError(`UPDATE matches SET stage = 'date_scheduling' WHERE id = '${m}';`), /illegal match stage transition/);
});

test('withdrawal: always possible, then nothing else can happen', () => {
  const { a, b, m } = toLetters();
  ask(m, a);
  db.sql(`SELECT withdraw_from_match('${m}', '${b}');`);
  assert.equal(db.sql(`SELECT close_reason FROM matches WHERE id = '${m}';`), 'withdrawn');
  assert.match(db.sqlError(`SELECT answer_question('${m}', '${b}', 'late');`), /this match has ended/);
  assert.match(db.sqlError(`SELECT withdraw_from_match('${m}', '${a}');`), /this match has ended/);
});

test('re-matching: the same pair cannot be matched twice automatically', () => {
  const { a, b, m } = pair();
  db.sql(`SELECT withdraw_from_match('${m}', '${a}');`);
  assert.match(db.sqlError(`SELECT create_match('${b}', '${a}');`), /matched before/);
});

test('expiry: overdue matches close and a member who left a question unanswered is paused', () => {
  const { a, b, m } = toLetters();
  ask(m, a);
  db.sql(`UPDATE matches SET stage_deadline = now() - interval '1 minute' WHERE id = '${m}';`);
  const fresh = pair(); // not overdue
  assert.equal(db.sql(`SELECT expire_due_matches();`), '1');
  assert.equal(db.sql(`SELECT close_reason FROM matches WHERE id = '${m}';`), 'expired');
  assert.equal(db.sql(`SELECT status FROM accounts WHERE id = '${b}';`), 'paused');
  assert.equal(db.sql(`SELECT status FROM accounts WHERE id = '${a}';`), 'active');
  assert.equal(stage(fresh.m), 'offered');
});

test('audit: workflow actions are recorded', () => {
  const { a, b, m } = pair();
  decide(m, a, 'yes'); decide(m, b, 'no');
  const actions = db.sql(`SELECT string_agg(action, ',' ORDER BY id) FROM audit_events WHERE subject_id = '${m}';`);
  assert.equal(actions, 'match:created,match:decision_recorded,match:decision_recorded,match:closed');
});

test('date preferences: activity, accessibility and dietary needs are stored with availability', () => {
  const p = toFirstDateDecision();
  decide(p.m, p.a, 'yes'); decide(p.m, p.b, 'yes');
  db.sql(`SELECT submit_date_preferences('${p.m}', '${p.a}', '[{"start":"2027-01-01T18:00:00Z","end":"2027-01-01T20:00:00Z"}]', 'low', 'Back Bay', 'museum', 'Step-free access please', 'Vegetarian');`);
  assert.equal(db.sql(`SELECT preferred_activity || '|' || accessibility_needs || '|' || dietary_needs FROM date_availability WHERE match_id = '${p.m}';`),
    'museum|Step-free access please|Vegetarian');
});

test('lifecycle: the first "no" closes the connection at once for both, at every decision stage', () => {
  for (const atStage of ['offered', 'first_date_decision']) {
    const { a, b, m } = atStage === 'offered' ? pair() : toLetters();
    if (atStage === 'first_date_decision') exchangeLetters(db, m, a, b);
    assert.equal(stage(m), atStage);
    const before = db.sql(`SELECT coalesce((SELECT version FROM account_versions WHERE account_id = '${b}'), 0);`);
    assert.equal(decide(m, a, 'no'), 'closed', 'no waiting for the other member');
    assert.equal(db.sql(`SELECT count(*) FROM match_participants WHERE match_id = '${m}' AND is_active;`), '0', 'both slots released');
    assert.ok(Number(db.sql(`SELECT version FROM account_versions WHERE account_id = '${b}';`)) > Number(before), 'the other member is told live');
    // A stale "yes" from the other member can never reopen it.
    assert.match(db.sqlError(`SELECT decide('${m}', '${b}', 'yes');`), /this match has ended/);
    assert.equal(stage(m), 'closed');
    assert.equal(db.sql(`SELECT count(*) FROM feedback WHERE match_id = '${m}';`), '0', 'no feedback required to close');
  }
});
