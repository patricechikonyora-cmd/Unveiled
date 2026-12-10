// Phase 4: relationship mode, milestones, consents, EverVow Weddings referrals and Second Chance.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, member, exchangeLetters, type TestDb } from './helpers.ts';

let db: TestDb;
before(() => { db = createTestDb(); });
after(() => db?.drop());

const s = (q: string) => db.sql(q);
let n = 0;
const people = () => { n += 1; return [member(db, `sc${n}_a`), member(db, `sc${n}_b`)] as const; };
const decide = (m: string, who: string, d = 'yes') => s(`SELECT decide('${m}', '${who}', '${d}');`);
const stageOf = (m: string) => s(`SELECT stage FROM matches WHERE id = '${m}';`);

function toFirstDateDecision(a: string, b: string) {
  const m = s(`SELECT create_match('${a}', '${b}');`);
  decide(m, a); decide(m, b);
  exchangeLetters(db, m, a, b);
  return m;
}
function toPostDate(a: string, b: string) {
  const m = toFirstDateDecision(a, b);
  decide(m, a); decide(m, b);
  s(`UPDATE matches SET stage = 'date_scheduled' WHERE id = '${m}'; UPDATE matches SET stage = 'post_date_decision' WHERE id = '${m}';`);
  return m;
}
function toUnveiled(a: string, b: string) {
  const m = toPostDate(a, b);
  decide(m, a); decide(m, b);
  return m;
}
function toRelationship(a: string, b: string) {
  const m = toUnveiled(a, b);
  s(`SELECT request_relationship_mode('${m}', '${a}'); SELECT request_relationship_mode('${m}', '${b}');`);
  return m;
}

// ---- Relationship mode, milestones, consents ----

test('relationship mode needs both members', () => {
  const [a, b] = people();
  const m = toUnveiled(a, b);
  assert.equal(s(`SELECT request_relationship_mode('${m}', '${a}');`), 'unveiled');
  assert.equal(s(`SELECT request_relationship_mode('${m}', '${b}');`), 'relationship');
});

test('milestones: proposed by one, confirmed by the other, never in the future', () => {
  const [a, b] = people();
  const m = toRelationship(a, b);
  const id = s(`SELECT propose_milestone('${m}', '${a}', 'engaged', current_date, 'At the harbour');`);
  assert.match(db.sqlError(`SELECT confirm_milestone('${id}', '${a}');`), /partner needs to confirm/);
  s(`SELECT confirm_milestone('${id}', '${b}');`);
  assert.equal(s(`SELECT confirmed_by FROM milestones WHERE id = '${id}';`), b);
  assert.match(db.sqlError(`SELECT propose_milestone('${m}', '${a}', 'married', current_date + 30, NULL);`), /cannot be in the future/);
  assert.match(db.sqlError(`SELECT propose_milestone('${m}', '${b}', 'engaged', current_date, NULL);`), /duplicate key/);
});

test('stories and EverVow Weddings: both must consent; either can withdraw, even later', () => {
  const [a, b] = people();
  const m = toRelationship(a, b);
  assert.equal(s(`SELECT set_story_consent('${m}', '${a}', true);`), 'f');
  assert.equal(s(`SELECT set_story_consent('${m}', '${b}', true);`), 't');
  assert.equal(s(`SELECT set_wedding_consent('${m}', '${a}', true, 'email');`), 'waiting_for_partner');
  assert.equal(s(`SELECT count(*) FROM wedding_referrals WHERE match_id = '${m}';`), '0', 'nothing shared on one consent');
  assert.equal(s(`SELECT set_wedding_consent('${m}', '${b}', true, 'phone');`), 'referred');
  assert.equal(s(`SELECT set_wedding_consent('${m}', '${a}', false, 'email');`), 'withdrawn');
  assert.equal(s(`SELECT status FROM wedding_referrals WHERE match_id = '${m}';`), 'withdrawn');
});

test('ending a relationship: access revoked, consents withdrawn, 7-day cooling-off for both', () => {
  const [a, b] = people();
  const m = toRelationship(a, b);
  s(`SELECT set_story_consent('${m}', '${a}', true); SELECT set_wedding_consent('${m}', '${a}', true, 'email');`);
  s(`SELECT end_connection('${m}', '${b}');`);
  assert.equal(s(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${m}' AND revoked_at IS NULL;`), '0');
  assert.equal(s(`SELECT count(*) FROM story_consents WHERE match_id = '${m}' AND withdrawn_at IS NULL;`), '0');
  assert.equal(s(`SELECT count(*) FROM accounts WHERE id IN ('${a}','${b}') AND matching_paused_until > now() + interval '6 days';`), '2');
  // A story consent can still be withdrawn after the match has ended.
  assert.equal(s(`SELECT set_story_consent('${m}', '${a}', false);`), 'f');
});

// ---- Second Chance ----

function closedBeforeDate() {
  const [a, b] = people();
  const m = toFirstDateDecision(a, b);
  decide(m, a, 'yes'); decide(m, b, 'no');
  return { a, b, m };
}

test('second chance: request → accept → reopened at love letters with a fresh allowance', () => {
  const { a, b, m } = closedBeforeDate();
  assert.equal(s(`SELECT request_second_chance('${m}', '${b}', 'I was too quick to decide.');`), 'sent');
  const req = s(`SELECT id FROM retry_requests WHERE match_id = '${m}';`);
  assert.equal(s(`SELECT respond_second_chance('${req}', '${a}', 'accept');`), 'reconnected');
  const fresh = s(`SELECT new_match_id FROM retry_requests WHERE id = '${req}';`);
  assert.equal(stageOf(fresh), 'love_letters');
  assert.equal(s(`SELECT reopened_from FROM matches WHERE id = '${fresh}';`), m, 'history preserved');
  assert.equal(s(`SELECT ask_question('${fresh}', '${a}', 'Shall we start again?');`), '1', 'new allowance');
});

test('second chance: only one request per member per connection; a decline is final', () => {
  const { a, b, m } = closedBeforeDate();
  s(`SELECT request_second_chance('${m}', '${b}', NULL);`);
  assert.match(db.sqlError(`SELECT request_second_chance('${m}', '${b}', 'Please?');`), /duplicate key/);
  const req = s(`SELECT id FROM retry_requests WHERE match_id = '${m}';`);
  s(`SELECT respond_second_chance('${req}', '${a}', 'decline');`);
  assert.match(db.sqlError(`SELECT request_second_chance('${m}', '${a}', NULL);`), /cannot be reopened/, 'the decliner cannot reopen it either');
});

test('second chance: held while the recipient is matched; not visible to them; delivered when free', () => {
  const { a, b, m } = closedBeforeDate();
  const [c] = people();
  const other = s(`SELECT create_match('${a}', '${c}');`);         // a is now in another match
  assert.equal(s(`SELECT request_second_chance('${m}', '${b}', NULL);`), 'held');
  const req = s(`SELECT id FROM retry_requests WHERE match_id = '${m}';`);
  assert.equal(s(`SELECT recipient_notified_at IS NULL FROM retry_requests WHERE id = '${req}';`), 't');
  assert.match(db.sqlError(`SELECT respond_second_chance('${req}', '${a}', 'accept');`), /request not found/, 'invisible until delivered');
  s(`SELECT withdraw_from_match('${other}', '${a}');`);
  assert.equal(JSON.parse(s(`SELECT process_second_chance();`)).delivered, 1);
  assert.equal(s(`SELECT respond_second_chance('${req}', '${a}', 'accept');`), 'reconnected');
});

test('second chance: recipients may opt in to hear about requests while matched', () => {
  const { a, b, m } = closedBeforeDate();
  const [c] = people();
  s(`SELECT create_match('${a}', '${c}');`);
  s(`UPDATE accounts SET second_chance_notify_while_matched = true WHERE id = '${a}';`);
  assert.equal(s(`SELECT request_second_chance('${m}', '${b}', NULL);`), 'held');
  assert.equal(s(`SELECT recipient_notified_at IS NOT NULL FROM retry_requests WHERE match_id = '${m}';`), 't');
  const req = s(`SELECT id FROM retry_requests WHERE match_id = '${m}';`);
  assert.match(db.sqlError(`SELECT respond_second_chance('${req}', '${a}', 'accept');`), /not in a match/, 'one active match still enforced');
});

test('second chance: mutual interest reconnects immediately', () => {
  const { a, b, m } = closedBeforeDate();
  assert.equal(s(`SELECT request_second_chance('${m}', '${a}', NULL);`), 'sent');
  assert.equal(s(`SELECT request_second_chance('${m}', '${b}', NULL);`), 'reconnected');
  assert.equal(s(`SELECT count(DISTINCT new_match_id) FROM retry_requests WHERE match_id = '${m}' AND status = 'reconnected';`), '1');
});

test('second chance: accepted while the requester is busy → reconnects automatically when both are free', () => {
  const { a, b, m } = closedBeforeDate();
  s(`SELECT request_second_chance('${m}', '${b}', NULL);`);
  const [c, d] = people();
  const busy = s(`SELECT create_match('${b}', '${c}');`);
  const req = s(`SELECT id FROM retry_requests WHERE match_id = '${m}';`);
  assert.equal(s(`SELECT respond_second_chance('${req}', '${a}', 'accept');`), 'waiting');
  assert.equal(JSON.parse(s(`SELECT process_second_chance();`)).reconnected, 0);
  s(`SELECT withdraw_from_match('${busy}', '${c}');`);
  assert.equal(JSON.parse(s(`SELECT process_second_chance();`)).reconnected, 1);
  assert.ok(d);
});

test('second chance: blocked or reported connections can never be reopened', () => {
  const first = closedBeforeDate();
  s(`INSERT INTO blocks (blocker_id, blocked_id) VALUES ('${first.a}', '${first.b}');`);
  assert.match(db.sqlError(`SELECT request_second_chance('${first.m}', '${first.b}', NULL);`), /cannot be reopened/);
  const second = closedBeforeDate();
  s(`INSERT INTO reports (reporter_id, reported_id, category) VALUES ('${second.a}', '${second.b}', 'harassment');`);
  assert.match(db.sqlError(`SELECT request_second_chance('${second.m}', '${second.b}', NULL);`), /cannot be reopened/);
  assert.match(db.sqlError(`SELECT request_second_chance('${second.m}', '${second.a}', NULL);`), /cannot be reopened/);
});

test('second chance: resume rules by how far the couple got', () => {
  // Declined after a date → another first-date decision.
  const [a, b] = people();
  const m1 = toPostDate(a, b);
  decide(m1, a, 'yes'); decide(m1, b, 'no');
  s(`SELECT request_second_chance('${m1}', '${b}', NULL);`);
  s(`SELECT respond_second_chance((SELECT id FROM retry_requests WHERE match_id = '${m1}'), '${a}', 'accept');`);
  assert.equal(stageOf(s(`SELECT new_match_id FROM retry_requests WHERE match_id = '${m1}';`)), 'first_date_decision');

  // Ended after unveiling → relationship mode with profile access restored.
  const [c, d] = people();
  const m2 = toUnveiled(c, d);
  s(`SELECT end_connection('${m2}', '${c}');`);
  s(`SELECT request_second_chance('${m2}', '${c}', NULL);`);
  s(`SELECT respond_second_chance((SELECT id FROM retry_requests WHERE match_id = '${m2}'), '${d}', 'accept');`);
  const fresh = s(`SELECT new_match_id FROM retry_requests WHERE match_id = '${m2}';`);
  assert.equal(stageOf(fresh), 'relationship');
  assert.equal(s(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${fresh}' AND revoked_at IS NULL;`), '2');
});

test('second chance: requests expire after 90 days; a reopened connection cannot be reopened again from the old one', () => {
  const { a, b, m } = closedBeforeDate();
  s(`SELECT request_second_chance('${m}', '${b}', NULL);`);
  s(`UPDATE retry_requests SET expires_at = now() - interval '1 minute' WHERE match_id = '${m}';`);
  assert.equal(JSON.parse(s(`SELECT process_second_chance();`)).expired, 1);
  const req = s(`SELECT id FROM retry_requests WHERE match_id = '${m}';`);
  assert.match(db.sqlError(`SELECT respond_second_chance('${req}', '${a}', 'accept');`), /no longer open/);
});

test('second chance: a reported connection reopens only after the safety team reviews it; a blocked one never', () => {
  const { a, b, m } = closedBeforeDate();
  s(`INSERT INTO reports (reporter_id, reported_id, category) VALUES ('${a}', '${b}', 'other');`);
  assert.match(db.sqlError(`SELECT request_second_chance('${m}', '${b}', NULL);`), /cannot be reopened/);
  const staff = member(db, 'sc_safety_staff');
  s(`SELECT clear_for_second_chance('${m}', '${staff}', 'Reviewed: misunderstanding, both parties contacted.');`);
  assert.equal(s(`SELECT request_second_chance('${m}', '${b}', NULL);`), 'sent');
  const blocked = closedBeforeDate();
  s(`INSERT INTO blocks (blocker_id, blocked_id) VALUES ('${blocked.a}', '${blocked.b}');`);
  assert.match(db.sqlError(`SELECT clear_for_second_chance('${blocked.m}', '${staff}', 'Trying to clear a block.');`), /blocked connections can never/);
});
