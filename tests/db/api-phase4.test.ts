// End-to-end Phase 4: relationship mode, milestones, weddings referral, stories, cooling-off and Second Chance.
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

/** Verify and match two members, then move them to `unveiled` (date stages fast-forwarded in SQL). */
async function unveiledCouple(x: { accountId: string; token: string }, y: { accountId: string; token: string }, verifier: string, admin: string) {
  for (const p of [x, y]) await call('POST', `/v1/staff/accounts/${p.accountId}/verification`, { outcome: 'verified', reason: 'synthetic' }, verifier);
  assert.equal((await call('POST', '/v1/staff/matching/run', { reason: 'batch' }, admin)).body.created, 1);
  for (const p of [x, y]) await call('POST', '/v1/me/match/decision', { decision: 'yes' }, p.token);
  await exchangeLettersApi(x, y);
  for (const p of [x, y]) await call('POST', '/v1/me/match/decision', { decision: 'yes' }, p.token);
  const m = db.sql(`SELECT match_id FROM match_participants WHERE account_id = '${x.accountId}' AND is_active;`);
  db.sql(`UPDATE matches SET stage = 'date_scheduled' WHERE id = '${m}'; UPDATE matches SET stage = 'post_date_decision' WHERE id = '${m}';`);
  for (const p of [x, y]) await call('POST', '/v1/me/match/decision', { decision: 'yes' }, p.token);
  return m;
}

test('relationship mode, milestones, weddings referral, stories, ending and cooling-off', async () => {
  const eve = await onboard('eve@example.test', { firstName: 'Eve', gender: 'woman', seekingGenders: ['man'], city: 'Atlanta' });
  const finn = await onboard('finn@example.test', { firstName: 'Finn', gender: 'man', seekingGenders: ['woman'], city: 'Atlanta' });
  const verifier = staffSession('v@evervow.test', ['verifier']);
  const admin = staffSession('a@evervow.test', ['admin']);
  const weddings = staffSession('w@evervow.test', ['weddings']);
  await unveiledCouple(eve, finn, verifier.token, admin.token);

  assert.equal((await call('POST', '/v1/me/match/relationship-mode', {}, eve.token)).body.stage, 'unveiled');
  assert.equal((await call('POST', '/v1/me/match/relationship-mode', {}, finn.token)).body.stage, 'relationship');
  assert.equal((await call('GET', '/v1/me/match/prompts', undefined, eve.token)).body.prompts.length, 3);

  const today = new Date().toISOString().slice(0, 10);
  const ms = await call('POST', '/v1/me/milestones', { kind: 'engaged', occurredOn: today, note: 'Sunset' }, finn.token);
  assert.equal(ms.status, 201, ms.raw);
  assert.equal((await call('POST', `/v1/me/milestones/${ms.body.id}/confirm`, {}, finn.token)).status, 409, 'proposer cannot confirm');
  assert.equal((await call('POST', `/v1/me/milestones/${ms.body.id}/confirm`, {}, eve.token)).status, 200);
  assert.equal((await call('GET', '/v1/me/milestones', undefined, eve.token)).body.milestones[0].confirmed, true);

  // EverVow Weddings sees nothing until both consent; admin never sees referrals.
  await call('PUT', '/v1/me/match/weddings', { consent: true }, eve.token);
  assert.equal((await call('GET', '/v1/staff/weddings/referrals', undefined, weddings.token, { 'x-access-reason': 'daily' })).body.referrals.length, 0);
  assert.equal((await call('PUT', '/v1/me/match/weddings', { consent: true }, finn.token)).body.status, 'referred');
  const refs = await call('GET', '/v1/staff/weddings/referrals', undefined, weddings.token, { 'x-access-reason': 'daily' });
  assert.equal(refs.body.referrals.length, 1);
  assert.deepEqual(refs.body.referrals[0].couple.map((c: { firstName: string }) => c.firstName), ['Eve', 'Finn']);
  assert.equal(refs.body.referrals[0].engagedOn, today);
  assert.equal((await call('GET', '/v1/staff/weddings/referrals', undefined, admin.token, { 'x-access-reason': 'x' })).status, 403);
  assert.equal((await call('GET', '/v1/staff/safety/alerts', undefined, weddings.token, { 'x-access-reason': 'x' })).status, 403);

  // Stories need both; first names and confirmed milestones only.
  await call('PUT', '/v1/me/match/story-consent', { consent: true }, eve.token);
  assert.equal((await call('GET', '/v1/staff/stories', undefined, admin.token, { 'x-access-reason': 'newsletter' })).body.stories.length, 0);
  await call('PUT', '/v1/me/match/story-consent', { consent: true }, finn.token);
  const stories = await call('GET', '/v1/staff/stories', undefined, admin.token, { 'x-access-reason': 'newsletter' });
  assert.deepEqual(stories.body.stories[0].firstNames, ['Eve', 'Finn']);
  assert.ok(!stories.raw.includes('@example.test'));

  // Ending: referral and story withdrawn; both paused from matching for 7 days unless they resume.
  await call('POST', '/v1/me/match/end', {}, eve.token);
  assert.equal((await call('GET', '/v1/staff/weddings/referrals', undefined, weddings.token, { 'x-access-reason': 'daily' })).body.referrals.length, 0);
  assert.equal((await call('GET', '/v1/staff/stories', undefined, admin.token, { 'x-access-reason': 'newsletter' })).body.stories.length, 0);
  const gus = await onboard('gus@example.test', { firstName: 'Gus', gender: 'man', seekingGenders: ['woman'], city: 'Atlanta' });
  await call('POST', `/v1/staff/accounts/${gus.accountId}/verification`, { outcome: 'verified', reason: 'synthetic' }, verifier.token);
  assert.equal((await call('POST', '/v1/staff/matching/run', { reason: 'batch' }, admin.token)).body.created, 0, 'Eve is cooling off');
  await call('POST', '/v1/me/matching/resume', {}, eve.token);
  assert.equal((await call('POST', '/v1/staff/matching/run', { reason: 'batch' }, admin.token)).body.created, 1, 'Eve chose to resume');
});

test('second chance through the API: past connections, generic waiting status, reconnecting', async () => {
  const hana = await onboard('hana@example.test', { firstName: 'Hana', gender: 'woman', seekingGenders: ['man'], city: 'Denver' });
  const ivan = await onboard('ivan@example.test', { firstName: 'Ivan', gender: 'man', seekingGenders: ['woman'], city: 'Denver' });
  const verifier = staffSession('v2@evervow.test', ['verifier']);
  const admin = staffSession('a2@evervow.test', ['admin']);
  await unveiledCouple(hana, ivan, verifier.token, admin.token);
  await call('POST', '/v1/me/match/end', {}, ivan.token);

  // Hana's past connections: she was unveiled to Ivan, so his first name shows; she may ask once.
  const past = await call('GET', '/v1/me/past-connections', undefined, hana.token);
  assert.equal(past.body.pastConnections.length, 1);
  const pc = past.body.pastConnections[0];
  assert.equal(pc.firstName, 'Ivan');
  assert.equal(pc.reached, 'unveiled');
  assert.equal(pc.canAskForSecondChance, true);
  assert.ok(!past.raw.includes(ivan.accountId) && !past.raw.includes('ivan@'));

  // Notes are screened like love letters.
  assert.equal((await call('POST', `/v1/me/past-connections/${pc.id}/second-chance`, { note: 'text me 617 555 0199' }, hana.token)).status, 422);
  const sent = await call('POST', `/v1/me/past-connections/${pc.id}/second-chance`, { note: 'I miss our conversations.' }, hana.token);
  assert.equal(sent.status, 201, sent.raw);
  assert.equal(sent.body.outcome, 'sent');
  assert.equal((await call('GET', '/v1/me/past-connections', undefined, hana.token)).body.pastConnections[0].canAskForSecondChance, false);

  const inbox = await call('GET', '/v1/me/second-chance', undefined, ivan.token);
  assert.equal(inbox.body.incoming.length, 1);
  assert.equal(inbox.body.incoming[0].firstName, 'Hana');
  assert.equal(inbox.body.incoming[0].note, 'I miss our conversations.');
  assert.equal((await call('GET', '/v1/me/second-chance', undefined, hana.token)).body.outgoing[0].status, 'waiting');

  const accepted = await call('POST', `/v1/me/second-chance/${inbox.body.incoming[0].id}`, { action: 'accept' }, ivan.token);
  assert.equal(accepted.body.outcome, 'reconnected');
  assert.equal((await call('GET', '/v1/me/match', undefined, hana.token)).body.match.stage, 'relationship');
  assert.equal((await call('GET', '/v1/me/match/profile', undefined, hana.token)).body.firstName, 'Ivan');
});

test('second chance before unveiling: no names, and a held request looks the same as a pending one', async () => {
  const jo = await onboard('jo@example.test', { firstName: 'Jo', gender: 'woman', seekingGenders: ['man'], city: 'Austin' });
  const kai = await onboard('kai@example.test', { firstName: 'Kai', gender: 'man', seekingGenders: ['woman'], city: 'Austin' });
  const lee = await onboard('lee@example.test', { firstName: 'Lee', gender: 'woman', seekingGenders: ['man'], city: 'Austin' });
  const verifier = staffSession('v3@evervow.test', ['verifier']);
  const admin = staffSession('a3@evervow.test', ['admin']);
  for (const p of [jo, kai]) await call('POST', `/v1/staff/accounts/${p.accountId}/verification`, { outcome: 'verified', reason: 'synthetic' }, verifier.token);
  await call('POST', '/v1/staff/matching/run', { reason: 'batch' }, admin.token);
  await call('POST', '/v1/me/match/withdraw', {}, kai.token);

  // Kai is matched with Lee before Jo asks.
  await call('POST', `/v1/staff/accounts/${lee.accountId}/verification`, { outcome: 'verified', reason: 'synthetic' }, verifier.token);
  assert.equal((await call('POST', '/v1/staff/matching/run', { reason: 'batch' }, admin.token)).body.created, 1);

  const past = await call('GET', '/v1/me/past-connections', undefined, jo.token);
  assert.equal(past.body.pastConnections[0].firstName, null, 'never unveiled → no name');
  const held = await call('POST', `/v1/me/past-connections/${past.body.pastConnections[0].id}/second-chance`, {}, jo.token);
  assert.equal(held.body.outcome, 'held');
  assert.match(held.body.message, /not available right now/);
  assert.ok(!held.raw.includes('Lee') && !held.raw.includes(lee.accountId), 'the current match is never disclosed');
  assert.equal((await call('GET', '/v1/me/second-chance', undefined, kai.token)).body.incoming.length, 0, 'Kai is not distracted while matched');
  assert.equal((await call('GET', '/v1/me/second-chance', undefined, jo.token)).body.outgoing[0].status, 'waiting');
});
