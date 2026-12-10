// End-to-end: real HTTP server + real PostgreSQL. Synthetic members only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createTestDb, type TestDb } from './helpers.ts';
import { createApi } from '../../apps/api/src/server.ts';
import { PsqlDb } from '../../apps/api/src/db.ts';

let db: TestDb;
let server: Server;
let base: string;

before(async () => {
  db = createTestDb();
  server = createApi({ db: new PsqlDb(db.url), sessionPepper: 'test-pepper-0123456789abcdef', secureCookies: false, authRateLimit: 5 });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  await new Promise((r) => server?.close(r));
  db?.drop();
});

async function call(method: string, path: string, body?: unknown, token?: string, ip = '10.0.0.1') {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      'x-forwarded-for': ip,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, raw: text, headers: res.headers };
}

let ipCounter = 0;
async function register(email: string) {
  const r = await call('POST', '/v1/auth/register',
    { email, password: 'a long enough password', dateOfBirth: '1993-04-12', acceptedPolicyVersion: '2026-12' },
    undefined, `10.1.0.${++ipCounter}`);
  assert.equal(r.status, 201, r.raw);
  return r.body as { accountId: string; token: string };
}

const QUESTIONS = ['faith', 'family', 'purpose', 'finances', 'aspirations', 'conflict', 'church', 'children']
  .map((k, i) => ({ questionKey: k, dimension: ['core_values', 'future_alignment', 'emotional_communication', 'lifestyle'][i % 4], value: 4, importance: 2 }));

async function onboard(email: string, profile: Record<string, unknown>) {
  const m = await register(email);
  assert.equal((await call('PUT', '/v1/me/profile', {
    firstName: 'Synthetic', dateOfBirth: '1993-04-12', city: 'Boston', countryCode: 'US', intent: 'marriage', ...profile,
  }, m.token)).status, 200);
  const r = await call('PUT', '/v1/me/matching', {
    ageMin: 25, ageMax: 45, attributes: { faith: 'christian' }, nonNegotiables: { faith: ['christian'] }, answers: QUESTIONS,
  }, m.token);
  assert.equal(r.status, 200, r.raw);
  return m;
}

function staff(email: string, roles: string[]) {
  const id = db.sql(`INSERT INTO accounts (email, password_hash, status) VALUES ('${email}', 'x', 'active') RETURNING id;`);
  db.sql(roles.map((r) => `INSERT INTO account_roles (account_id, role) VALUES ('${id}', '${r}');`).join(''));
  const token = `staff-token-${email}`;
  return { id, token };
}

// Staff sessions are inserted directly with the API's hashing so tests do not depend on staff passwords.
async function staffSession(email: string, roles: string[]) {
  const { hashSessionToken } = await import('../../packages/auth/src/index.ts');
  const s = staff(email, roles);
  db.sql(`INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ('${s.id}', '${hashSessionToken(s.token, 'test-pepper-0123456789abcdef')}', now() + interval '1 hour');`);
  return s;
}

test('auth: register, sign in, and the same error for unknown email or wrong password', async () => {
  await register('ada@example.test');
  const ok = await call('POST', '/v1/auth/login', { email: 'ADA@example.test', password: 'a long enough password' }, undefined, '10.2.0.1');
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('set-cookie') ?? '', /HttpOnly/);
  const wrong = await call('POST', '/v1/auth/login', { email: 'ada@example.test', password: 'nope nope nope' }, undefined, '10.2.0.2');
  const unknown = await call('POST', '/v1/auth/login', { email: 'ghost@example.test', password: 'nope nope nope' }, undefined, '10.2.0.3');
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
  assert.equal(db.sql(`SELECT count(*) FROM sessions WHERE token_hash = '${ok.body.token}';`), '0', 'raw tokens are never stored');
});

test('auth: under-18 registration is refused; weak passwords are refused', async () => {
  const teen = await call('POST', '/v1/auth/register',
    { email: 'teen@example.test', password: 'a long enough password', dateOfBirth: '2012-01-01', acceptedPolicyVersion: 'x' }, undefined, '10.3.0.1');
  assert.equal(teen.status, 422);
  assert.ok(teen.body.details.some((d: string) => /at least 18/.test(d)));
  const weak = await call('POST', '/v1/auth/register',
    { email: 'weak@example.test', password: 'short', dateOfBirth: '1990-01-01', acceptedPolicyVersion: 'x' }, undefined, '10.3.0.2');
  assert.equal(weak.status, 422);
});

test('auth: login attempts are rate limited', async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    statuses.push((await call('POST', '/v1/auth/login', { email: 'ada@example.test', password: 'wrong wrong wrong' }, undefined, '10.9.9.9')).status);
  }
  assert.deepEqual(statuses.slice(0, 5), [401, 401, 401, 401, 401]);
  assert.equal(statuses[6], 429);
});

test('auth: logout revokes the session', async () => {
  const m = await register('logout@example.test');
  assert.equal((await call('GET', '/v1/me', undefined, m.token)).status, 200);
  await call('POST', '/v1/auth/logout', undefined, m.token);
  assert.equal((await call('GET', '/v1/me', undefined, m.token)).status, 401);
});

test('staff: members, and admins without the role, cannot verify accounts; every attempt is audited', async () => {
  const target = await register('target@example.test');
  const member = await register('nosy@example.test');
  const admin = await staffSession('admin1@evervow.test', ['admin']);
  for (const token of [member.token, admin.token]) {
    const r = await call('POST', `/v1/staff/accounts/${target.accountId}/verification`, { outcome: 'verified', reason: 'x' }, token);
    assert.equal(r.status, 403);
  }
  assert.equal(db.sql(`SELECT count(*) FROM audit_events WHERE subject_id = '${target.accountId}' AND allowed = false;`), '2');
  const verifier = await staffSession('verifier1@evervow.test', ['verifier']);
  const noReason = await call('POST', `/v1/staff/accounts/${target.accountId}/verification`, { outcome: 'verified' }, verifier.token);
  assert.equal(noReason.status, 422);
});

test('full journey: verify → match → love letters → sealed decision → withdraw, with no identity leaks', async () => {
  const w = await onboard('grace@example.test', { firstName: 'Gracewoman', gender: 'woman', seekingGenders: ['man'] });
  const m = await onboard('john@example.test', { firstName: 'Johnman', gender: 'man', seekingGenders: ['woman'] });
  const verifier = await staffSession('verifier2@evervow.test', ['verifier']);
  const admin = await staffSession('admin2@evervow.test', ['admin']);

  for (const x of [w, m]) {
    const r = await call('POST', `/v1/staff/accounts/${x.accountId}/verification`, { outcome: 'verified', reason: 'ID check passed (synthetic)' }, verifier.token);
    assert.equal(r.status, 200, r.raw);
  }
  const run = await call('POST', '/v1/staff/matching/run', { reason: 'nightly batch' }, admin.token);
  assert.equal(run.status, 200, run.raw);
  assert.equal(run.body.created, 1);
  assert.ok(!run.raw.includes(w.accountId) && !run.raw.includes(m.accountId), 'batch result shows counts only');

  // What Grace sees about her match: nothing identifying.
  const view = await call('GET', '/v1/me/match', undefined, w.token);
  assert.equal(view.body.match.stage, 'offered');
  for (const leak of [m.accountId, 'Johnman', 'john@', 'Boston', '1993', 'christian']) {
    assert.ok(!view.raw.includes(leak), `match view leaks "${leak}"`);
  }
  assert.ok(view.body.match.introduction.themes.length > 0);

  // Sealed decision: Grace accepts; John cannot tell from his view.
  await call('POST', '/v1/me/match/decision', { decision: 'yes' }, w.token);
  const johnView = await call('GET', '/v1/me/match', undefined, m.token);
  assert.deepEqual(johnView.body.match.decision, { status: 'waiting', own: null });
  const accepted = await call('POST', '/v1/me/match/decision', { decision: 'yes' }, m.token);
  assert.equal(accepted.body.stage, 'love_letters');

  // Love letters: contact details and money requests are screened out before reaching the database.
  for (const bad of ['Text me on 617 555 0134?', 'Email me at grace@mail.com', 'Find me on instagram @gracey', 'Can you send money via cashapp?']) {
    const r = await call('POST', '/v1/me/match/questions', { question: bad }, w.token);
    assert.equal(r.status, 422, bad);
  }
  assert.equal((await call('POST', '/v1/me/match/questions', { question: 'What does faith look like in your daily life?' }, w.token)).status, 201);
  const early = await call('POST', '/v1/me/match/questions', { question: 'And family?' }, w.token);
  assert.equal(early.status, 409, 'one question at a time');
  assert.equal((await call('POST', '/v1/me/match/answers', { answer: 'It shapes how I treat people every day.' }, m.token)).status, 200);
  const letters = (await call('GET', '/v1/me/match', undefined, m.token)).body.match.letters;
  assert.deepEqual(letters.map((l: { from: string }) => l.from), ['them']);

  // An outsider cannot touch the match.
  const outsider = await register('outsider@example.test');
  assert.equal((await call('POST', '/v1/me/match/withdraw', {}, outsider.token)).status, 404);

  // Withdrawal is always available and frees both members.
  assert.equal((await call('POST', '/v1/me/match/withdraw', {}, m.token)).status, 200);
  assert.deepEqual((await call('GET', '/v1/me/match', undefined, w.token)).body, { match: null });
  // They will not be re-matched automatically.
  assert.equal((await call('POST', '/v1/staff/matching/run', { reason: 'rerun' }, admin.token)).body.created, 0);
});

test('errors: internal constraint names are never shown to members', async () => {
  const x = await register('dup@example.test');
  const r = await call('PUT', '/v1/me/matching', { ageMin: 30, ageMax: 20 }, x.token);
  assert.equal(r.status, 422);
  const r2 = await call('POST', '/v1/me/match/decision', { decision: 'yes' }, x.token);
  assert.equal(r2.status, 404);
  assert.ok(!/constraint|relation|violates/i.test(r.raw + r2.raw));
});
