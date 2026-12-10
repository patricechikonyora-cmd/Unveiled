// Phase 3: date coordination, meeting codes, safety, feedback, reveal and ending a connection.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, member, type TestDb } from './helpers.ts';

let db: TestDb;
before(() => { db = createTestDb(); });
after(() => db?.drop());

let n = 0;
const s = (q: string) => db.sql(q);
const decide = (m: string, who: string, d = 'yes') => s(`SELECT decide('${m}', '${who}', '${d}');`);

/** A match that has reached date scheduling (both accepted, letters done, both said yes to a first date). */
function toScheduling() {
  n += 1;
  const a = member(db, `d${n}_a`), b = member(db, `d${n}_b`);
  const staff = member(db, `d${n}_staff`);
  const m = s(`SELECT create_match('${a}', '${b}');`);
  decide(m, a); decide(m, b);
  s(`SELECT mark_ready_to_decide('${m}', '${a}'); SELECT mark_ready_to_decide('${m}', '${b}');`);
  decide(m, a); decide(m, b);
  return { a, b, m, staff };
}
const avail = (m: string, who: string) =>
  s(`SELECT submit_availability('${m}', '${who}', '[{"start":"2026-12-20T18:00:00Z","end":"2026-12-20T21:00:00Z"}]', 'medium', 'Back Bay');`);
const propose = (m: string, staff: string) =>
  s(`SELECT propose_date('${m}', '${staff}', 'Harbor Café', '1 Example Wharf, Boston', 'dinner', 'EverVow table 12',
     now() + interval '2 days', now() + interval '2 days 2 hours');`);

function toScheduled() {
  const p = toScheduling();
  avail(p.m, p.a); avail(p.m, p.b); propose(p.m, p.staff);
  s(`SELECT respond_to_date('${p.m}', '${p.a}', 'confirm');`);
  s(`SELECT respond_to_date('${p.m}', '${p.b}', 'confirm');`);
  return p;
}
/** Move the confirmed date so that "now" falls inside it. */
const dateIsNow = (m: string) => s(`UPDATE date_plans SET starts_at = now() - interval '10 minutes', ends_at = now() + interval '2 hours' WHERE match_id = '${m}';`);
const dateEnded = (m: string, ago: string) => s(`UPDATE date_plans SET starts_at = now() - interval '${ago}' - interval '2 hours', ends_at = now() - interval '${ago}' WHERE match_id = '${m}';`);

test('scheduling: staff cannot propose until both members share availability', () => {
  const { a, m, staff } = toScheduling();
  assert.equal(s(`SELECT stage FROM matches WHERE id = '${m}';`), 'date_scheduling');
  avail(m, a);
  assert.match(db.sqlError(`SELECT propose_date('${m}', '${staff}', 'V', 'Some address 1', 'lunch', 'Table', now() + interval '2 days', now() + interval '2 days 1 hour');`), /both members must share availability/);
});

test('scheduling: dates need at least 12 hours notice and a sensible length', () => {
  const { a, b, m, staff } = toScheduling();
  avail(m, a); avail(m, b);
  assert.match(db.sqlError(`SELECT propose_date('${m}', '${staff}', 'Venue', 'Some address 1', 'lunch', 'Table', now() + interval '1 hour', now() + interval '2 hours');`), /12 hours ahead/);
  assert.match(db.sqlError(`SELECT propose_date('${m}', '${staff}', 'Venue', 'Some address 1', 'lunch', 'Table', now() + interval '2 days', now() + interval '3 days');`), /sensible_length/);
});

test('scheduling: both confirm → scheduled with two different pairs of romantic meeting words', () => {
  const { a, b, m } = toScheduled();
  assert.equal(s(`SELECT stage FROM matches WHERE id = '${m}';`), 'date_scheduled');
  const codes = s(`SELECT string_agg(code, ',') FROM meeting_codes WHERE match_id = '${m}';`).split(',');
  assert.equal(codes.length, 2);
  assert.notEqual(codes[0], codes[1]);
  assert.notEqual(codes[0]!.split(' ')[1], codes[1]!.split(' ')[1], 'different nouns, so they are easy to tell apart');
  for (const c of codes) assert.match(c, /^[a-z]{3,12} [a-z]{3,12}$/);
  assert.ok(a && b);
});

test('scheduling: "cannot attend" keeps it with the scheduler; one confirmation is not enough', () => {
  const { a, b, m, staff } = toScheduling();
  avail(m, a); avail(m, b); propose(m, staff);
  assert.equal(s(`SELECT respond_to_date('${m}', '${a}', 'confirm');`), 'date_scheduling');
  assert.equal(s(`SELECT respond_to_date('${m}', '${b}', 'cannot_attend');`), 'date_scheduling');
  assert.equal(s(`SELECT count(*) FROM meeting_codes WHERE match_id = '${m}';`), '0');
});

test('cancel: a confirmed date can be cancelled to reschedule; codes are withdrawn', () => {
  const { a, m } = toScheduled();
  s(`SELECT cancel_date('${m}', '${a}');`);
  assert.equal(s(`SELECT stage FROM matches WHERE id = '${m}';`), 'date_scheduling');
  assert.equal(s(`SELECT count(*) FROM meeting_codes WHERE match_id = '${m}';`), '0');
});

test('meeting codes: only work around the date, only for the other member\'s code', () => {
  const { a, b, m } = toScheduled();
  const bCode = s(`SELECT code FROM meeting_codes WHERE match_id = '${m}' AND account_id = '${b}';`);
  const aCode = s(`SELECT code FROM meeting_codes WHERE match_id = '${m}' AND account_id = '${a}';`);
  assert.match(db.sqlError(`SELECT confirm_meeting_code('${m}', '${a}', '${bCode}');`), /only work around the time of your date/);
  dateIsNow(m);
  assert.equal(s(`SELECT confirm_meeting_code('${m}', '${a}', '${aCode}');`), 'f', 'your own code does not count');
  assert.equal(s(`SELECT confirm_meeting_code('${m}', '${a}', '  ${bCode.toUpperCase().replace(' ', '   ')} ');`), 't', 'case and spacing do not matter');
});

test('meeting codes: three wrong codes raise a safety alert', () => {
  const { a, m } = toScheduled();
  dateIsNow(m);
  for (let i = 0; i < 3; i++) s(`SELECT confirm_meeting_code('${m}', '${a}', 'wrong words');`);
  assert.equal(s(`SELECT kind || ':' || priority FROM safety_alerts WHERE match_id = '${m}';`), 'code_mismatch:high');
});

test('safety: an emergency check-in creates an urgent alert immediately', () => {
  const { b, m } = toScheduled();
  s(`SELECT check_in('${m}', '${b}', 'emergency');`);
  assert.equal(s(`SELECT priority FROM safety_alerts WHERE match_id = '${m}' AND kind = 'emergency';`), 'urgent');
});

test('safety: missing "I\'m safe" an hour after the date raises one alert per member; decision opens after 3 hours', () => {
  const { a, b, m } = toScheduled();
  s(`SELECT check_in('${m}', '${a}', 'safe');`);
  dateEnded(m, '90 minutes');
  assert.deepEqual(JSON.parse(s(`SELECT process_dates();`)), { missed_check_in_alerts: 1, decisions_opened: 0 });
  assert.equal(s(`SELECT account_id FROM safety_alerts WHERE match_id = '${m}' AND kind = 'missed_check_in';`), b);
  assert.deepEqual(JSON.parse(s(`SELECT process_dates();`)), { missed_check_in_alerts: 0, decisions_opened: 0 }, 'no duplicate alerts');
  dateEnded(m, '4 hours');
  assert.equal(JSON.parse(s(`SELECT process_dates();`)).decisions_opened, 1);
  assert.equal(s(`SELECT stage FROM matches WHERE id = '${m}';`), 'post_date_decision');
  assert.equal(s(`SELECT count(*) FROM meeting_codes WHERE match_id = '${m}';`), '0', 'codes deleted after the date');
});

function toPostDate() {
  const p = toScheduled();
  dateEnded(p.m, '4 hours');
  s(`SELECT process_dates();`);
  return p;
}

test('unveiling and ending: either member can end; access is revoked for both', () => {
  const { a, b, m } = toPostDate();
  decide(m, a); decide(m, b);
  assert.equal(s(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${m}' AND revoked_at IS NULL;`), '2');
  s(`SELECT end_connection('${m}', '${b}');`);
  assert.equal(s(`SELECT close_reason FROM matches WHERE id = '${m}';`), 'ended');
  assert.equal(s(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${m}' AND revoked_at IS NULL;`), '0');
});

test('withdrawing after unveiling also revokes profile access', () => {
  const { a, b, m } = toPostDate();
  decide(m, a); decide(m, b);
  s(`SELECT withdraw_from_match('${m}', '${a}');`);
  assert.equal(s(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${m}' AND revoked_at IS NULL;`), '0');
});

test('feedback: only the member who declined can leave it; a category alone is delivered at once', () => {
  const { a, b, m } = toPostDate();
  decide(m, a, 'yes'); decide(m, b, 'no');
  assert.match(db.sqlError(`SELECT give_feedback('${m}', '${a}', 'no_connection', NULL);`), /declined/);
  assert.equal(s(`SELECT give_feedback('${m}', '${b}', 'different_family_plans', NULL);`), 'delivered');
  assert.equal(s(`SELECT recipient_id FROM feedback WHERE match_id = '${m}';`), a);
  assert.match(db.sqlError(`SELECT give_feedback('${m}', '${b}', 'no_connection', NULL);`), /duplicate key/);
});

test('feedback: free text waits for review; moderators can approve, reject or route to safety', () => {
  const { a, b, m, staff } = toPostDate();
  decide(m, a, 'no'); decide(m, b, 'yes');
  assert.equal(s(`SELECT give_feedback('${m}', '${a}', 'no_connection', 'He made me uncomfortable when he...');`), 'category_delivered_text_in_review');
  const id = s(`SELECT id FROM feedback WHERE match_id = '${m}';`);
  s(`SELECT moderate_feedback('${id}', '${staff}', 'routed_to_safety');`);
  assert.equal(s(`SELECT count(*) FROM safety_alerts WHERE match_id = '${m}' AND kind = 'feedback_concern' AND account_id = '${a}';`), '1');
  assert.match(db.sqlError(`SELECT moderate_feedback('${id}', '${staff}', 'approved');`), /not waiting for review/);
});

test('notifications: kinds only, no content', () => {
  const { a, m } = toScheduled();
  const kinds = s(`SELECT string_agg(DISTINCT kind, ',') FROM notifications WHERE account_id = '${a}';`);
  for (const k of ['match_offered', 'date_proposed', 'date_confirmed']) assert.ok(kinds.includes(k), k);
  const cols = s(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_name = 'notifications';`);
  assert.equal(cols, 'id,account_id,kind,created_at,read_at');
  assert.ok(m);
});
