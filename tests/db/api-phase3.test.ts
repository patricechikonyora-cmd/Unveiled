// End-to-end Phase 3: arranging the date, meeting codes, safety, reveal, ending, feedback and reports.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createTestDb, type TestDb } from './helpers.ts';
import { createApi } from '../../apps/api/src/server.ts';
import { PsqlDb } from '../../apps/api/src/db.ts';
import { hashSessionToken } from '../../packages/auth/src/index.ts';

const PEPPER = 'test-pepper-0123456789abcdef';
let db: TestDb;
let server: Server;
let base: string;

before(async () => {
  db = createTestDb();
  server = createApi({ db: new PsqlDb(db.url), sessionPepper: PEPPER, secureCookies: false, authRateLimit: 100 });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  await new Promise((r) => server?.close(r));
  db?.drop();
});

async function call(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, raw: text };
}

/** Exactly three questions each, one at a time, through the API. */
async function exchangeLettersApi(x: { token: string }, y: { token: string }) {
  for (let n = 1; n <= 3; n++) {
    for (const [asker, answerer] of [[x, y], [y, x]] as const) {
      const q = await call('POST', '/v1/me/match/questions', { question: `What matters most to you, part ${n}?` }, asker.token);
      if (q.status !== 201) throw new Error(q.raw);
      const r = await call('POST', '/v1/me/match/answers', { answer: 'Faith, family and kindness.' }, answerer.token);
      if (r.status !== 200) throw new Error(r.raw);
    }
  }
}

const QUESTIONS = ['faith', 'family', 'purpose', 'finances', 'aspirations', 'conflict', 'church', 'children']
  .map((k, i) => ({ questionKey: k, dimension: ['core_values', 'future_alignment', 'emotional_communication', 'lifestyle'][i % 4], value: 4, importance: 2 }));

async function onboard(email: string, profile: Record<string, unknown>) {
  const r = await call('POST', '/v1/auth/register', { email, password: 'a long enough password', dateOfBirth: '1991-08-03', acceptedPolicyVersion: '2026-12' });
  assert.equal(r.status, 201, r.raw);
  const { accountId, token } = r.body;
  assert.equal((await call('PUT', '/v1/me/profile', { firstName: 'Synthetic', dateOfBirth: '1991-08-03', city: 'Boston', countryCode: 'US', intent: 'marriage', about: 'Loves long walks.', ...profile }, token)).status, 200);
  assert.equal((await call('PUT', '/v1/me/matching', { ageMin: 25, ageMax: 45, attributes: { faith: 'christian' }, nonNegotiables: {}, answers: QUESTIONS }, token)).status, 200);
  return { accountId: accountId as string, token: token as string };
}

function staffSession(email: string, roles: string[]) {
  const id = db.sql(`INSERT INTO accounts (email, password_hash, status) VALUES ('${email}', 'x', 'active') RETURNING id;`);
  db.sql(roles.map((r) => `INSERT INTO account_roles (account_id, role) VALUES ('${id}', '${r}');`).join(''));
  const token = `staff-${email}`;
  db.sql(`INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ('${id}', '${hashSessionToken(token, PEPPER)}', now() + interval '1 hour');`);
  return { id, token };
}

const future = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

test('the full date journey, with privacy and least-privilege checks at each step', async () => {
  const ana = await onboard('ana@example.test', { firstName: 'Anarevealed', gender: 'woman', seekingGenders: ['man'] });
  const ben = await onboard('ben@example.test', { firstName: 'Benrevealed', gender: 'man', seekingGenders: ['woman'] });
  const verifier = staffSession('v@evervow.test', ['verifier']);
  const admin = staffSession('a@evervow.test', ['admin']);
  const scheduler = staffSession('s@evervow.test', ['scheduler']);
  const safety = staffSession('safe@evervow.test', ['safety']);
  const moderator = staffSession('mod@evervow.test', ['moderator']);

  for (const x of [ana, ben]) {
    assert.equal((await call('POST', `/v1/staff/accounts/${x.accountId}/verification`, { outcome: 'verified', reason: 'synthetic' }, verifier.token)).status, 200);
  }
  assert.equal((await call('POST', '/v1/staff/matching/run', { reason: 'batch' }, admin.token)).body.created, 1);

  // Offer → letters → first-date decision → scheduling.
  for (const x of [ana, ben]) await call('POST', '/v1/me/match/decision', { decision: 'yes' }, x.token);
  await exchangeLettersApi(ana, ben);
  await call('POST', '/v1/me/match/decision', { decision: 'yes' }, ana.token);
  // Master §9: Ben can see that Ana would like to meet — with no pressure to reciprocate.
  assert.equal((await call('GET', '/v1/me/match', undefined, ben.token)).body.match.decision.otherInterested, true);
  await call('POST', '/v1/me/match/decision', { decision: 'yes' }, ben.token);
  assert.equal((await call('GET', '/v1/me/match', undefined, ana.token)).body.match.stage, 'date_scheduling');

  // Profile is NOT available before the date.
  const early = await call('GET', '/v1/me/match/profile', undefined, ana.token);
  assert.equal(early.status, 403);
  assert.ok(!early.raw.includes('Benrevealed'));

  // Availability and trusted contact.
  await call('PUT', '/v1/me/trusted-contact', { name: 'Mum', phone: '+1 617 555 0100' }, ana.token);
  for (const x of [ana, ben]) {
    const r = await call('POST', '/v1/me/match/availability', { windows: [{ start: future(48), end: future(52) }], budget: 'medium', generalArea: 'Back Bay', preferredActivity: 'dinner', dietaryNeeds: 'No shellfish' }, x.token);
    assert.equal(r.status, 200, r.raw);
  }

  // Scheduler sees availability only — no names, emails or account ids.
  const queue = await call('GET', '/v1/staff/scheduling', undefined, scheduler.token, { 'x-access-reason': 'arranging dates' });
  assert.equal(queue.status, 200, queue.raw);
  assert.equal(queue.body.queue.length, 1);
  for (const leak of ['Anarevealed', 'Benrevealed', 'ana@', ana.accountId, ben.accountId]) assert.ok(!queue.raw.includes(leak), `scheduler sees ${leak}`);
  // ...and cannot read the safety queue.
  assert.equal((await call('GET', '/v1/staff/safety/alerts', undefined, scheduler.token, { 'x-access-reason': 'x' })).status, 403);

  const matchId = queue.body.queue[0].matchId;
  const plan = await call('POST', `/v1/staff/matches/${matchId}/date-plan`, {
    venueName: 'Harbor Café', venueAddress: '1 Example Wharf, Boston', activity: 'dinner', bookingName: 'EverVow table 12',
    startsAt: future(49), endsAt: future(51), reason: 'arranging date',
  }, scheduler.token);
  assert.equal(plan.status, 200, plan.raw);

  for (const x of [ana, ben]) await call('POST', '/v1/me/match/date-response', { response: 'confirm' }, x.token);
  const anaView = (await call('GET', '/v1/me/match', undefined, ana.token)).body.match;
  const benView = (await call('GET', '/v1/me/match', undefined, ben.token)).body.match;
  assert.equal(anaView.stage, 'date_scheduled');
  assert.equal(anaView.date.plan.venue, 'Harbor Café');
  assert.match(anaView.date.yourMeetingCode, /^[a-z]{3,12} [a-z]{3,12}$/);
  assert.notEqual(anaView.date.yourMeetingCode, benView.date.yourMeetingCode);
  assert.ok(!JSON.stringify(anaView).includes(benView.date.yourMeetingCode), 'you only ever see your own code');

  // At the venue: codes work only around the date time.
  db.sql(`UPDATE date_plans SET starts_at = now() - interval '5 minutes', ends_at = now() + interval '2 hours' WHERE match_id = '${matchId}';`);
  assert.equal((await call('POST', '/v1/me/match/meeting-code', { code: 'wrong words' }, ana.token)).body.confirmed, false);
  assert.equal((await call('POST', '/v1/me/match/meeting-code', { code: benView.date.yourMeetingCode }, ana.token)).body.confirmed, true);
  assert.equal((await call('GET', '/v1/me/match', undefined, ben.token)).body.match.date.meetingCodes.theyConfirmedYours, true);

  // Emergency button: urgent alert plus local guidance.
  const sos = await call('POST', '/v1/me/match/check-in', { kind: 'emergency' }, ana.token);
  assert.match(sos.body.guidance, /911/);
  const alerts = await call('GET', '/v1/staff/safety/alerts', undefined, safety.token, { 'x-access-reason': 'monitoring live dates' });
  assert.equal(alerts.status, 200, alerts.raw);
  assert.equal(alerts.body.alerts[0].priority, 'urgent');
  assert.equal(alerts.body.alerts[0].trustedContact.name, 'Mum');
  assert.equal(alerts.body.alerts[0].date.venue, 'Harbor Café');
  assert.equal((await call('POST', `/v1/staff/safety/alerts/${alerts.body.alerts[0].id}`, { status: 'resolved', notes: 'Called member; false alarm.', reason: 'resolved' }, safety.token)).status, 200);
  // Admin cannot read safety alerts.
  assert.equal((await call('GET', '/v1/staff/safety/alerts', undefined, admin.token, { 'x-access-reason': 'x' })).status, 403);

  // After the date: Ben checks in safe, Ana forgets → one missed-check-in alert; decision opens after 3 hours.
  await call('POST', '/v1/me/match/check-in', { kind: 'safe' }, ben.token);
  db.sql(`UPDATE date_plans SET starts_at = now() - interval '6 hours', ends_at = now() - interval '4 hours' WHERE match_id = '${matchId}';`);
  const job = await call('POST', '/v1/staff/jobs/process-dates', { reason: 'scheduled job' }, admin.token);
  assert.deepEqual(job.body, { missed_check_in_alerts: 1, decisions_opened: 1 });
  assert.equal((await call('GET', '/v1/me/match', undefined, ana.token)).body.match.date.yourMeetingCode, null, 'codes gone after the date');

  // Mutual yes → unveiled; each can now see the other's profile, but never email or date of birth.
  for (const x of [ana, ben]) await call('POST', '/v1/me/match/decision', { decision: 'yes' }, x.token);
  const reveal = await call('GET', '/v1/me/match/profile', undefined, ana.token);
  assert.equal(reveal.status, 200, reveal.raw);
  assert.equal(reveal.body.firstName, 'Benrevealed');
  assert.equal(reveal.body.age > 30, true);
  for (const leak of ['ben@example.test', '1991-08-03', ben.accountId]) assert.ok(!reveal.raw.includes(leak), `reveal includes ${leak}`);

  // Either can end it; access is revoked immediately.
  assert.equal((await call('POST', '/v1/me/match/end', {}, ben.token)).status, 200);
  assert.equal((await call('GET', '/v1/me/match/profile', undefined, ana.token)).status, 404, 'no active match');
  assert.equal(db.sql(`SELECT count(*) FROM profile_access_grants WHERE match_id = '${matchId}' AND revoked_at IS NULL;`), '0');

  // Notifications never carry content.
  const notes = await call('GET', '/v1/me/notifications', undefined, ana.token);
  assert.ok(notes.body.notifications.length > 3);
  assert.ok(notes.body.notifications.every((n: { text: string }) => n.text === 'You have an update on Unveiled.'));
  for (const leak of ['Harbor', 'Benrevealed', 'Boston']) assert.ok(!notes.raw.includes(leak));
});

test('declining after a date: feedback, moderation and reports', async () => {
  const cara = await onboard('cara@example.test', { firstName: 'Cara', gender: 'woman', seekingGenders: ['man'], city: 'Chicago' });
  const dev = await onboard('dev@example.test', { firstName: 'Dev', gender: 'man', seekingGenders: ['woman'], city: 'Chicago' });
  const verifier = staffSession('v2@evervow.test', ['verifier']);
  const admin = staffSession('a2@evervow.test', ['admin']);
  const moderator = staffSession('mod2@evervow.test', ['moderator']);
  for (const x of [cara, dev]) await call('POST', `/v1/staff/accounts/${x.accountId}/verification`, { outcome: 'verified', reason: 'synthetic' }, verifier.token);
  await call('POST', '/v1/staff/matching/run', { reason: 'batch' }, admin.token);
  for (const x of [cara, dev]) await call('POST', '/v1/me/match/decision', { decision: 'yes' }, x.token);
  await exchangeLettersApi(cara, dev);
  await call('POST', '/v1/me/match/decision', { decision: 'yes' }, dev.token);
  await call('POST', '/v1/me/match/decision', { decision: 'no' }, cara.token);

  // Dev (who said yes) cannot leave feedback; Cara can, once.
  assert.equal((await call('POST', '/v1/me/feedback', { category: 'no_connection' }, dev.token)).status, 409);
  const fb = await call('POST', '/v1/me/feedback', { category: 'different_family_plans', text: 'You were kind; I just want different things.' }, cara.token);
  assert.equal(fb.status, 201, fb.raw);
  assert.equal(fb.body.status, 'category_delivered_text_in_review');

  // Dev sees the category now, but not the text until a moderator approves it.
  let received = (await call('GET', '/v1/me/feedback', undefined, dev.token)).body.feedback;
  assert.equal(received.length, 1);
  assert.equal(received[0].note, null);
  assert.ok(!JSON.stringify(received).includes('Cara'));

  // Moderator sees text and category only.
  const pending = await call('GET', '/v1/staff/moderation/feedback', undefined, moderator.token, { 'x-access-reason': 'daily review' });
  assert.equal(pending.body.pending.length, 1);
  for (const leak of ['Cara', 'Dev', cara.accountId, dev.accountId]) assert.ok(!pending.raw.includes(leak));
  await call('POST', `/v1/staff/moderation/feedback/${pending.body.pending[0].id}`, { action: 'approved', reason: 'respectful' }, moderator.token);
  received = (await call('GET', '/v1/me/feedback', undefined, dev.token)).body.feedback;
  assert.equal(received[0].note, 'You were kind; I just want different things.');

  // A report after the match has closed still reaches the safety queue; the reported member is not told.
  const rep = await call('POST', '/v1/me/report', { category: 'harassment', details: 'Synthetic report.' }, cara.token);
  assert.equal(rep.status, 201);
  assert.equal(db.sql(`SELECT count(*) FROM safety_alerts WHERE kind = 'report' AND account_id = '${dev.accountId}';`), '1');
  const devNotes = await call('GET', '/v1/me/notifications', undefined, dev.token);
  assert.ok(!devNotes.raw.includes('report'));
});
