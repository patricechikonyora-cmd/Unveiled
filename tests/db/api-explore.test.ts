// Explore, The Haven, pausing matchmaking and messages after the unveiling.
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

const QUESTIONS = ['faith', 'family', 'purpose', 'finances', 'aspirations', 'conflict', 'church', 'children']
  .map((k, i) => ({ questionKey: k, dimension: ['core_values', 'future_alignment', 'emotional_communication', 'lifestyle'][i % 4], value: 4, importance: 2 }));

async function onboard(email: string, profile: Record<string, unknown>) {
  const r = await call('POST', '/v1/auth/register', { email, password: 'a long enough password', dateOfBirth: '1990-02-14', acceptedPolicyVersion: '2026-12' });
  assert.equal(r.status, 201, r.raw);
  const { accountId, token } = r.body;
  await call('PUT', '/v1/me/profile', { firstName: 'Synthetic', dateOfBirth: '1990-02-14', countryCode: 'US', intent: 'marriage', ...profile }, token);
  await call('PUT', '/v1/me/matching', { ageMin: 25, ageMax: 45, attributes: {}, nonNegotiables: {}, answers: QUESTIONS }, token);
  return { accountId: accountId as string, token: token as string };
}

function staffSession(email: string, roles: string[]) {
  const id = db.sql(`INSERT INTO accounts (email, password_hash, status) VALUES ('${email}', 'x', 'active') RETURNING id;`);
  db.sql(roles.map((r) => `INSERT INTO account_roles (account_id, role) VALUES ('${id}', '${r}');`).join(''));
  const token = `staff-${email}`;
  db.sql(`INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ('${id}', '${hashSessionToken(token, PEPPER)}', now() + interval '1 hour');`);
  return { id, token };
}

async function exchangeLettersApi(x: { token: string }, y: { token: string }) {
  for (let n = 1; n <= 3; n++) {
    for (const [asker, answerer] of [[x, y], [y, x]] as const) {
      assert.equal((await call('POST', '/v1/me/match/questions', { question: `What matters most to you, part ${n}?` }, asker.token)).status, 201);
      assert.equal((await call('POST', '/v1/me/match/answers', { answer: 'Faith, family and kindness.' }, answerer.token)).status, 200);
    }
  }
}

test('discovery answers stay private until shared, and only a mutually accepted match sees them', async () => {
  const ada = await onboard('ada@example.test', { firstName: 'Ada', gender: 'woman', seekingGenders: ['man'], city: 'Austin' });
  const ben = await onboard('ben@example.test', { firstName: 'Ben', gender: 'man', seekingGenders: ['woman'], city: 'Austin' });
  const verifier = staffSession('v@evervow.test', ['verifier']);
  const admin = staffSession('a@evervow.test', ['admin']);

  const d = await call('GET', '/v1/me/discovery', undefined, ada.token);
  assert.equal(d.body.rooms.length, 8);
  assert.equal(d.body.rooms.flatMap((r: { questions: unknown[] }) => r.questions).length, 24);
  assert.equal(d.body.shareWithMatch, false);

  assert.equal((await call('PUT', '/v1/me/discovery/answers/values.quality', { choice: 9 }, ada.token)).status, 422);
  assert.equal((await call('PUT', '/v1/me/discovery/answers/nope.nothing', { choice: 0 }, ada.token)).status, 404);
  const saved = await call('PUT', '/v1/me/discovery/answers/values.quality', { choice: 0 }, ada.token);
  assert.equal(saved.status, 200, saved.raw);
  assert.match(saved.body.insight, /practising/);
  await call('PUT', '/v1/me/discovery/answers/affection.appreciated', { choice: 1 }, ada.token);

  for (const p of [ada, ben]) await call('POST', `/v1/staff/accounts/${p.accountId}/verification`, { outcome: 'verified', reason: 'synthetic' }, verifier.token);
  assert.equal((await call('POST', '/v1/staff/matching/run', { reason: 'batch' }, admin.token)).body.created, 1);

  // Before both accept: nothing, even if shared.
  await call('PUT', '/v1/me/discovery/sharing', { shareWithMatch: true, shared: ['values.quality'] }, ada.token);
  assert.equal((await call('GET', '/v1/me/match/discovery', undefined, ben.token)).body.available, false);
  for (const p of [ada, ben]) await call('POST', '/v1/me/match/decision', { decision: 'yes' }, p.token);

  // After: only the one answer she chose.
  let seen = await call('GET', '/v1/me/match/discovery', undefined, ben.token);
  assert.deepEqual(seen.body.shared, [{ room: 'Values & Purpose', question: 'Which quality matters most to you in a partner?', answer: 'Honesty' }]);

  // Changing an answer un-shares it; turning sharing off hides everything.
  await call('PUT', '/v1/me/discovery/answers/values.quality', { choice: 1 }, ada.token);
  assert.equal((await call('GET', '/v1/me/match/discovery', undefined, ben.token)).body.shared.length, 0);
  await call('PUT', '/v1/me/discovery/sharing', { shareWithMatch: false, shared: ['values.quality', 'affection.appreciated'] }, ada.token);
  assert.equal((await call('GET', '/v1/me/match/discovery', undefined, ben.token)).body.shared.length, 0);
  await call('PUT', '/v1/me/discovery/sharing', { shareWithMatch: true, shared: ['affection.appreciated'] }, ada.token);
  seen = await call('GET', '/v1/me/match/discovery', undefined, ben.token);
  assert.equal(seen.body.shared[0].answer, 'Quality time');

  // Messages are locked before the unveiling.
  assert.equal((await call('POST', '/v1/me/match/messages', { body: 'Hello' }, ada.token)).status, 409);
  assert.equal((await call('GET', '/v1/me/match/messages', undefined, ada.token)).status, 403);

  // Reach the unveiling, then message each other.
  await exchangeLettersApi(ada, ben);
  for (const p of [ada, ben]) await call('POST', '/v1/me/match/decision', { decision: 'yes' }, p.token);
  const m = db.sql(`SELECT match_id FROM match_participants WHERE account_id = '${ada.accountId}' AND is_active;`);
  db.sql(`UPDATE matches SET stage = 'date_scheduled' WHERE id = '${m}'; UPDATE matches SET stage = 'post_date_decision' WHERE id = '${m}';`);
  for (const p of [ada, ben]) await call('POST', '/v1/me/match/decision', { decision: 'yes' }, p.token);

  const sent = await call('POST', '/v1/me/match/messages', { body: 'I loved our evening. My number is 617 555 0100.' }, ada.token);
  assert.equal(sent.status, 201, sent.raw);
  assert.equal((await call('POST', '/v1/me/match/messages', { body: 'Could you send money by venmo?' }, ben.token)).status, 422);
  const thread = await call('GET', '/v1/me/match/messages', undefined, ben.token);
  assert.deepEqual(thread.body.messages.map((x: { from: string }) => x.from), ['them']);
  const notes = await call('GET', '/v1/me/notifications', undefined, ben.token);
  assert.ok(!notes.raw.includes('loved our evening'), 'notifications never contain message text');
});

test('The Haven and private writing are owner-only and deletable; staff have no route to them', async () => {
  const cy = await onboard('cy@example.test', { firstName: 'Cy', gender: 'woman', seekingGenders: ['man'], city: 'Reno' });
  const dee = await onboard('dee@example.test', { firstName: 'Dee', gender: 'woman', seekingGenders: ['man'], city: 'Reno' });
  const admin = staffSession('a2@evervow.test', ['admin']);

  assert.equal((await call('POST', '/v1/me/haven/entries', { kind: 'nope', body: 'x' }, cy.token)).status, 422);
  assert.equal((await call('POST', '/v1/me/haven/entries', { kind: 'unsent', body: '   ' }, cy.token)).status, 422);
  const e1 = await call('POST', '/v1/me/haven/entries', { kind: 'guided', prompt: 'What do you need today?', body: 'Rest and a walk.' }, cy.token);
  assert.equal(e1.status, 201, e1.raw);
  await call('POST', '/v1/me/haven/entries', { kind: 'unsent', body: 'Dear you, I hope you are well.' }, cy.token);
  assert.equal((await call('GET', '/v1/me/haven/entries', undefined, cy.token)).body.entries.length, 2);
  assert.equal((await call('GET', '/v1/me/haven/entries', undefined, dee.token)).body.entries.length, 0, 'other members see nothing');

  // Deleting someone else's entry does nothing.
  await call('DELETE', `/v1/me/haven/entries/${e1.body.id}`, undefined, dee.token);
  assert.equal((await call('GET', '/v1/me/haven/entries', undefined, cy.token)).body.entries.length, 2);
  await call('DELETE', `/v1/me/haven/entries/${e1.body.id}`, undefined, cy.token);
  assert.equal((await call('GET', '/v1/me/haven/entries', undefined, cy.token)).body.entries.length, 1);
  assert.equal(db.sql(`SELECT count(*) FROM haven_entries WHERE id = '${e1.body.id}';`), '0', 'hard delete');
  await call('DELETE', '/v1/me/haven/entries', undefined, cy.token);
  assert.equal((await call('GET', '/v1/me/haven/entries', undefined, cy.token)).body.entries.length, 0);

  // No staff route exposes Haven or private writing.
  for (const path of ['/v1/staff/haven', '/v1/staff/haven/entries', '/v1/staff/writings', '/v1/staff/discovery']) {
    assert.equal((await call('GET', path, undefined, admin.token, { 'x-access-reason': 'curious' })).status, 404);
  }
  // Nothing private reaches the audit log.
  assert.equal(db.sql(`SELECT count(*) FROM audit_events WHERE coalesce(reason, '') LIKE '%Rest and a walk%';`), '0');

  const w = await call('POST', '/v1/me/writings', { kind: 'future_letter', body: 'Dear future partner, wherever you are…' }, cy.token);
  assert.equal(w.status, 201);
  assert.equal((await call('GET', '/v1/me/writings', undefined, cy.token)).body.writings[0].kind, 'future_letter');
  await call('DELETE', `/v1/me/writings/${w.body.id}`, undefined, cy.token);
  assert.equal((await call('GET', '/v1/me/writings', undefined, cy.token)).body.writings.length, 0);
});

test('polls hide results until enough members answer; members can pause and resume matchmaking', async () => {
  const eli = await onboard('eli@example.test', { firstName: 'Eli', gender: 'man', seekingGenders: ['woman'], city: 'Omaha' });
  assert.equal((await call('PUT', '/v1/me/polls/what_matters_most', { choice: 7 }, eli.token)).status, 422);
  await call('PUT', '/v1/me/polls/what_matters_most', { choice: 0 }, eli.token);
  const p = await call('GET', '/v1/me/polls/what_matters_most', undefined, eli.token);
  assert.equal(p.body.yourChoice, 0);
  assert.equal(p.body.results, null, 'one response is not enough to show results');
  db.sql(`INSERT INTO accounts (email, password_hash, status) SELECT 'poll' || g || '@example.test', 'x', 'active' FROM generate_series(1, 19) g;
          INSERT INTO poll_responses (account_id, poll_key, choice) SELECT id, 'what_matters_most', 1 FROM accounts WHERE email LIKE 'poll%';`);
  const r = (await call('GET', '/v1/me/polls/what_matters_most', undefined, eli.token)).body.results;
  assert.deepEqual(r, [5, 95, 0, 0]);

  assert.equal((await call('GET', '/v1/me/matching/status', undefined, eli.token)).body.paused, false);
  await call('POST', '/v1/me/matching/pause', {}, eli.token);
  const s = (await call('GET', '/v1/me/matching/status', undefined, eli.token)).body;
  assert.equal(s.paused, true);
  assert.equal(s.pausedByYou, true);
  await call('POST', '/v1/me/matching/resume', {}, eli.token);
  assert.equal((await call('GET', '/v1/me/matching/status', undefined, eli.token)).body.paused, false);
});
