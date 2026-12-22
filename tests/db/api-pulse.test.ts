// Lifecycle synchronisation, Pulse, identity protection, Content Studio and support resources — over HTTP.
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
  server = createApi({ db: new PsqlDb(db.url), sessionPepper: PEPPER, secureCookies: false, authRateLimit: 200 });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  server?.closeAllConnections?.();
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

let seq = 0;
async function member(name: string, gender: 'man' | 'woman', city: string, verified = true) {
  seq += 1;
  const r = await call('POST', '/v1/auth/register', { email: `${name.toLowerCase()}${seq}@example.test`, password: 'a long enough password', dateOfBirth: '1990-02-14', acceptedPolicyVersion: '2026-12' });
  assert.equal(r.status, 201, r.raw);
  const { accountId, token } = r.body;
  await call('PUT', '/v1/me/profile', { firstName: name, dateOfBirth: '1990-02-14', countryCode: 'US', intent: 'marriage', gender, seekingGenders: [gender === 'man' ? 'woman' : 'man'], city }, token);
  await call('PUT', '/v1/me/matching', { ageMin: 25, ageMax: 45, attributes: { faith: 'christian' }, nonNegotiables: {}, answers: QUESTIONS }, token);
  if (verified) db.sql(`UPDATE accounts SET status = 'active' WHERE id = '${accountId}';`);
  return { id: accountId as string, token: token as string, name };
}

function staff(email: string, roles: string[]) {
  const id = db.sql(`INSERT INTO accounts (email, password_hash, status) VALUES ('${email}', 'x', 'active') RETURNING id;`);
  db.sql(roles.map((r) => `INSERT INTO account_roles (account_id, role) VALUES ('${id}', '${r}');`).join(''));
  const token = `staff-${email}`;
  db.sql(`INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ('${id}', '${hashSessionToken(token, PEPPER)}', now() + interval '1 hour');`);
  return { id, token };
}

const pulse = (t: string) => call('GET', '/v1/me/pulse', undefined, t).then((r) => r.body);

async function openMoment(x: { token: string; name: string }, y: { token: string; name: string }, mood = 'reflective') {
  await call('PUT', '/v1/me/pulse/mood', { mood }, x.token);
  await call('PUT', '/v1/me/pulse/mood', { mood }, y.token);
  const ref = (await pulse(x.token)).people.find((p: { firstName: string }) => p.firstName === y.name).ref;
  const inv = await call('POST', '/v1/me/pulse/invitations', { ref }, x.token);
  assert.equal(inv.status, 201, inv.raw);
  const acc = await call('POST', `/v1/me/pulse/invitations/${inv.body.id}`, { action: 'accept' }, y.token);
  assert.equal(acc.status, 200, acc.raw);
  return acc.body.momentId as string;
}

test('identity protection intercepts contact details before delivery, allows ordinary numbers, and counts attempts', async () => {
  const ana = await member('Ana', 'woman', 'Denver');
  const bo = await member('Bo', 'man', 'Denver');
  const bad = await call('PUT', '/v1/me/pulse/mood', { mood: 'happy', status: 'text me 303 555 0199' }, ana.token);
  assert.equal(bad.status, 422);
  assert.equal(bad.body.error, 'identity_protected');
  assert.match(bad.body.message, /phone number/);
  const m = await openMoment(ana, bo);
  for (const t of ['I am 34, love dinner at 7pm, and saved $1,200 for travel in 2026.', 'Psalm 23 means a lot to me.']) {
    assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/messages`, { body: t }, ana.token)).status, 201, t);
  }
  for (const t of ['find me on insta @ana.d', 'ana dot d at gmail dot com', 'I live at 42 Maple Street', 'www.ana-d.com']) {
    const r = await call('POST', `/v1/me/pulse/moments/${m}/messages`, { body: t }, ana.token);
    assert.equal(r.status, 422, t);
    assert.equal(r.body.error, 'identity_protected');
  }
  // Split across messages.
  assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/messages`, { body: 'my digits start 303 555' }, bo.token)).status, 201);
  assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/messages`, { body: '0199' }, bo.token)).status, 422);
  const delivered = (await pulse(bo.token)).moment.messages.map((x: { body: string }) => x.body).join(' ');
  assert.ok(!delivered.includes('gmail') && !delivered.includes('Maple'), 'intercepted text is never delivered');
  assert.equal(db.sql(`SELECT count(*) >= 5 FROM identity_interceptions WHERE account_id = '${ana.id}';`), 't');
  assert.equal(db.sql(`SELECT count(*) FROM safety_alerts WHERE account_id = '${ana.id}' AND kind = 'identity_attempts';`), '1', 'one alert, no content');
  assert.equal(db.sql(`SELECT count(*) FROM information_schema.columns WHERE table_name = 'identity_interceptions' AND column_name IN ('body', 'text');`), '0');
});

test('Pulse: moods, expiring invitations, one Moment each, five short messages, no extensions, three Moments a day, no repeats within 24 hours', async () => {
  const cy = await member('Cy', 'woman', 'Austin');
  const di = await member('Di', 'man', 'Austin');
  const ed = await member('Ed', 'man', 'Austin');
  const unverified = await member('Fay', 'woman', 'Austin', false);
  assert.equal((await call('GET', '/v1/me/pulse', undefined, unverified.token)).status, 403, 'verified members only');

  await call('PUT', '/v1/me/pulse/mood', { mood: 'curious', status: 'Tell me something interesting' }, cy.token);
  await call('PUT', '/v1/me/pulse/mood', { mood: 'curious' }, di.token);
  await call('PUT', '/v1/me/pulse/mood', { mood: 'happy' }, ed.token);
  const view = await pulse(cy.token);
  assert.equal(view.me.mood, 'curious');
  assert.equal(view.momentsLeftToday, 3);
  assert.deepEqual(view.people.map((p: { firstName: string; mood: string }) => `${p.firstName}:${p.mood}`).sort(), ['Di:curious', 'Ed:happy']);
  assert.ok(view.people.every((p: Record<string, unknown>) => !('id' in p) && !('city' in p)), 'first name and mood only');

  // Invitations expire.
  const diRef = view.people.find((p: { firstName: string }) => p.firstName === 'Di').ref;
  const inv = (await call('POST', '/v1/me/pulse/invitations', { ref: diRef }, cy.token)).body.id;
  assert.equal((await call('POST', '/v1/me/pulse/invitations', { ref: diRef }, cy.token)).status, 409, 'one pending invitation at a time');
  db.sql(`UPDATE pulse_invitations SET expires_at = now() - interval '1 second' WHERE id = '${inv}';`);
  const late = await call('POST', `/v1/me/pulse/invitations/${inv}`, { action: 'accept' }, di.token);
  assert.equal(late.status, 409);
  assert.match(late.body.message, /no longer active/);

  const m = await openMoment(cy, di, 'curious');
  const started = await pulse(cy.token);
  assert.equal(new Date(started.moment.endsAt).getTime() - Date.now() < 15 * 60_000 + 5_000, true, 'up to 15 minutes');
  assert.equal(started.moment.messagesLeft, 5);
  assert.equal((await pulse(ed.token)).people.some((p: { firstName: string }) => p.firstName === 'Cy'), false, 'people in a Moment are not listed');
  assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/extension`, { action: 'request' }, cy.token)).status, 404, 'no extensions');

  // Five short messages each.
  assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/messages`, { body: 'x'.repeat(251) }, cy.token)).status, 422);
  for (let i = 1; i <= 5; i++) assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/messages`, { body: `Thought number ${i}` }, cy.token)).status, 201);
  const sixth = await call('POST', `/v1/me/pulse/moments/${m}/messages`, { body: 'One more?' }, cy.token);
  assert.equal(sixth.status, 409);
  assert.match(sixth.body.message, /five messages are complete/);
  assert.equal((await pulse(cy.token)).moment.messagesLeft, 0);
  assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/messages`, { body: 'Hello!' }, di.token)).status, 201, 'the other member still has theirs');

  // Proposing during the conversation ends it for both; the other decides privately. Leaving closes it.
  const proposal = await call('POST', `/v1/me/pulse/moments/${m}/decision`, { choice: 'romantic' }, cy.token);
  assert.equal(proposal.body.outcome, null);
  const diView = (await pulse(di.token)).moment;
  assert.equal(diView.status, 'deciding');
  assert.equal(diView.yourChoice, null, 'the proposal itself is not revealed');
  assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/decision`, { choice: 'again' }, di.token)).status, 422, 'only propose or leave');
  assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/decision`, { choice: 'leave' }, di.token)).body.outcome, 'closed');
  assert.equal((await pulse(cy.token)).outcome.result, 'closed');
  assert.equal((await call('GET', '/v1/me/match', undefined, cy.token)).body.match, null, 'Pulse alone never activates the romantic heart');

  // No repeat with the same member within 24 hours.
  await call('PUT', '/v1/me/pulse/mood', { mood: 'curious' }, cy.token);
  await call('PUT', '/v1/me/pulse/mood', { mood: 'curious' }, di.token);
  assert.equal((await pulse(cy.token)).people.some((p: { firstName: string }) => p.firstName === 'Di'), false, 'not listed again for 24 hours');

  // Three Moments in any 24 hours.
  db.sql(`INSERT INTO pulse_moments (status, started_at, closed_at, outcome) SELECT 'closed', now() - interval '1 hour', now(), 'closed' FROM generate_series(1, 2) RETURNING id;`);
  db.sql(`INSERT INTO pulse_moment_members (moment_id, account_id, is_active) SELECT id, '${cy.id}', false FROM pulse_moments WHERE invitation_id IS NULL AND id NOT IN (SELECT moment_id FROM pulse_moment_members);`);
  assert.equal((await pulse(cy.token)).momentsLeftToday, 0);
  await call('PUT', '/v1/me/pulse/mood', { mood: 'curious' }, ed.token);
  const edRef = (await pulse(cy.token)).people.find((p: { firstName: string }) => p.firstName === 'Ed').ref;
  const limited = await call('POST', '/v1/me/pulse/invitations', { ref: edRef }, cy.token);
  assert.equal(limited.status, 409);
  assert.match(limited.body.message, /three Moments/);
});

test('Pulse romance: only a mutual proposal that passes matchmaking eligibility starts an introduction, which shows their first name and age', async () => {
  const gi = await member('Gi', 'woman', 'Reno');
  const hu = await member('Hu', 'man', 'Reno');
  const m = await openMoment(gi, hu);
  await call('POST', `/v1/me/pulse/moments/${m}/finish`, {}, gi.token);
  await call('POST', `/v1/me/pulse/moments/${m}/decision`, { choice: 'romantic' }, gi.token);
  const r = await call('POST', `/v1/me/pulse/moments/${m}/decision`, { choice: 'romantic' }, hu.token);
  assert.equal(r.body.outcome, 'matched');
  for (const [p, other] of [[gi, 'Hu'], [hu, 'Gi']] as const) {
    const match = (await call('GET', '/v1/me/match', undefined, p.token)).body.match;
    assert.equal(match.stage, 'offered', 'they still both accept the introduction in the normal journey');
    assert.equal(match.known.firstName, other);
    assert.equal(typeof match.known.age, 'number');
  }
  // Once a romantic connection has existed, they never meet again in Pulse.
  for (const p of [gi, hu]) await call('PUT', '/v1/me/pulse/mood', { mood: 'happy' }, p.token);
  db.sql(`UPDATE pulse_moments SET started_at = now() - interval '2 days' WHERE id = '${m}';`);
  assert.equal((await pulse(gi.token)).people.some((p: { firstName: string }) => p.firstName === 'Hu'), false);

  // An ordinary matchmaking introduction does not reveal names.
  const io = await member('Io', 'woman', 'Omaha');
  const jo = await member('Jo', 'man', 'Tulsa');
  const m2 = await openMoment(io, jo);
  for (const p of [io, jo]) await call('POST', `/v1/me/pulse/moments/${m2}/decision`, { choice: 'romantic' }, p.token);
  assert.equal((await pulse(io.token)).outcome.result, 'not_eligible', 'different cities: matchmaking rules say no');
  assert.equal((await call('GET', '/v1/me/match', undefined, io.token)).body.match, null);
});

test('Pulse safety: leaving, blocking and reporting end the Moment for both; staff read only reported conversations, with a reason', async () => {
  const ka = await member('Ka', 'woman', 'Boise');
  const li = await member('Li', 'man', 'Boise');
  const safety = staff('safety@evervow.test', ['safety']);
  const m = await openMoment(ka, li);
  await call('POST', `/v1/me/pulse/moments/${m}/messages`, { body: 'Hello there' }, li.token);
  assert.equal((await call('GET', `/v1/staff/safety/pulse/${m}`, undefined, safety.token, { 'x-access-reason': 'curious' })).status, 403, 'not reported');
  assert.equal((await call('POST', `/v1/me/pulse/moments/${m}/report`, { category: 'harassment', details: 'Rude' }, ka.token)).status, 201);
  assert.equal((await pulse(li.token)).moment, null, 'reporting ends it for both');
  assert.equal((await pulse(li.token)).outcome.result, 'left', 'the other member just sees a gentle close');
  assert.equal((await call('GET', `/v1/staff/safety/pulse/${m}`, undefined, safety.token)).status, 422, 'reason required');
  const read = await call('GET', `/v1/staff/safety/pulse/${m}`, undefined, safety.token, { 'x-access-reason': 'Investigating report' });
  assert.equal(read.status, 200);
  assert.equal(read.body.messages[0].body, 'Hello there');
  assert.equal(db.sql(`SELECT count(*) FROM audit_events WHERE subject_type = 'pulse_moment' AND reason = 'Investigating report';`), '1');

  // Blocking hides each from the other everywhere in Pulse.
  db.sql(`UPDATE pulse_moments SET started_at = now() - interval '2 days' WHERE id = '${m}';`); // past the 24-hour rule
  const m2 = await openMoment(ka, li);
  await call('POST', `/v1/me/pulse/moments/${m2}/block`, {}, li.token);
  await call('PUT', '/v1/me/pulse/mood', { mood: 'happy' }, ka.token);
  await call('PUT', '/v1/me/pulse/mood', { mood: 'happy' }, li.token);
  assert.equal((await pulse(ka.token)).people.some((p: { firstName: string }) => p.firstName === 'Li'), false);
});

test('lifecycle sync: a "no" closes both sides at once; stale requests are refused; open apps hear about it live', async () => {
  const mo = await member('Mo', 'woman', 'Fargo');
  const ni = await member('Ni', 'man', 'Fargo');
  const admin = staff('admin@evervow.test', ['admin']);
  assert.equal((await call('POST', '/v1/staff/matching/run', { reason: 'batch' }, admin.token)).body.created >= 1, true);
  const view = (await call('GET', '/v1/me/match', undefined, ni.token)).body.match;
  assert.ok(view.matchId);

  // Ni's app is open and listening.
  const ctrl = new AbortController();
  const stream = await fetch(`${base}/v1/me/events`, { headers: { authorization: `Bearer ${ni.token}` }, signal: ctrl.signal });
  assert.equal(stream.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const reader = stream.body!.getReader();
  const heard = (async () => {
    let text = '';
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      text += new TextDecoder().decode(value);
      if (text.includes('event: change')) return true;
    }
    return false;
  })();
  await new Promise((r) => setTimeout(r, 1700));
  assert.equal((await call('POST', '/v1/me/match/decision', { decision: 'no' }, mo.token, { 'x-match-id': view.matchId })).body.stage, 'closed');
  assert.equal(await heard, true, 'the other device is told immediately');
  ctrl.abort();

  for (const p of [mo, ni]) assert.equal((await call('GET', '/v1/me/match', undefined, p.token)).body.match, null, 'both hearts return to purple');
  const stale = await call('POST', '/v1/me/match/decision', { decision: 'yes' }, ni.token, { 'x-match-id': view.matchId });
  assert.equal(stale.status, 404, 'a stale "yes" cannot reopen it');

  // Even when a new connection exists, a request aimed at the old one is refused.
  const pa = await member('Pa', 'woman', 'Fargo');
  db.sql(`SELECT create_match('${pa.id}', '${ni.id}');`);
  const wrong = await call('POST', '/v1/me/match/decision', { decision: 'yes' }, ni.token, { 'x-match-id': view.matchId });
  assert.equal(wrong.status, 409);
  assert.equal(wrong.body.error, 'stale_match');
});

test('Content Studio, rotating content, support resources, editable values and device registration', async () => {
  const editor = staff('editor@evervow.test', ['content']);
  const qa = await member('Qa', 'woman', 'Lima');
  assert.equal((await call('GET', '/v1/staff/content', undefined, qa.token)).status, 403, 'members cannot open the studio');

  const studio = await call('GET', '/v1/staff/content?kind=discovery_question', undefined, editor.token);
  assert.equal(studio.status, 200);
  assert.equal(studio.body.items.length, 88);
  const bad = await call('POST', '/v1/staff/content', { kind: 'discovery_question', room: 'values', body: { text: 'Hi', choices: ['One'], insight: '' } }, editor.token);
  assert.equal(bad.status, 422);
  const made = await call('POST', '/v1/staff/content', { kind: 'discovery_question', room: 'values',
    body: { text: 'What does a meaningful weekend look like?', choices: ['Rest', 'Service', 'Adventure'], insight: 'Weekends reveal priorities.' } }, editor.token);
  assert.equal(made.status, 201);
  const count = async () => (await call('GET', '/v1/me/discovery', undefined, qa.token)).body.rooms.find((r: { id: string }) => r.id === 'values').fresh;
  assert.equal(await count(), 9, 'drafts are invisible to members (follow-ups wait for their parent)');
  await call('POST', `/v1/staff/content/${made.body.id}/status`, { status: 'published' }, editor.token);
  assert.equal(await count(), 10);
  db.sql(`INSERT INTO discovery_answers (account_id, question_key, choice) VALUES ('${qa.id}', '${made.body.key}', 1);`);
  const change = await call('PUT', `/v1/staff/content/${made.body.id}`, { body: { text: 'What does a meaningful weekend look like?', choices: ['Rest', 'Service'], insight: 'Weekends reveal priorities.' } }, editor.token);
  assert.equal(change.status, 409, 'answer count cannot change once answered');
  await call('POST', `/v1/staff/content/${made.body.id}/status`, { status: 'retired' }, editor.token);
  const hist = (await call('GET', '/v1/me/discovery/history', undefined, qa.token)).body;
  assert.ok(hist.answers.some((a: { key: string }) => a.key === made.body.key), 'a retired question keeps the member’s answer');
  assert.equal((await call('GET', `/v1/staff/content/${made.body.id}/revisions`, undefined, editor.token)).body.revisions.length, 3);
  assert.match(db.sqlError(`DELETE FROM content_revisions;`), /append-only/);

  const today = (await call('GET', '/v1/me/content/today', undefined, qa.token)).body;
  assert.ok(today.dailyPrompt && today.datePrompts.length === 4 && today.lab.scenario);

  const gb = await call('GET', '/v1/support-resources?country=GB');
  assert.equal(gb.status, 200, 'works signed out');
  assert.equal(gb.body.resources[0].name, 'Samaritans');
  assert.equal(gb.body.resources.at(-1).country, '*');
  assert.ok(['US', 'CA', 'GB', 'IE', 'AU', 'NZ', 'ZA'].every((c) => gb.body.countries.includes(c)));
  assert.equal((await call('GET', '/v1/support-resources?country=FR')).body.country, null, 'unknown country falls back to the international directory');

  const saved = (await call('GET', '/v1/me/matching', undefined, qa.token)).body;
  assert.equal(saved.ageMin, 25);
  assert.equal(saved.attributes.faith, 'christian');
  assert.equal(saved.answers.length, 8);

  assert.equal((await call('POST', '/v1/me/devices', { platform: 'ios', token: 'apns-token-0123456789' }, qa.token)).status, 201);
  assert.equal(db.sql(`SELECT platform FROM device_tokens WHERE account_id = '${qa.id}';`), 'ios');
});

test('Pulse under concurrency: parallel sends never exceed five, retries are idempotent, limits hold across devices and mood changes', async () => {
  const ivy = await member('Ivy', 'woman', 'Reno');
  const jon = await member('Jon', 'man', 'Reno');
  const moment = await openMoment(ivy, jon, 'curious');
  // A second device for the same member, and a mood change mid-Moment: the count is per member, not per device or mood.
  const login = await call('POST', '/v1/auth/login', { email: `ivy${seq - 1}@example.test`, password: 'a long enough password' });
  const phone = login.body.token as string;
  await call('PUT', '/v1/me/pulse/mood', { mood: 'playful' }, ivy.token);

  const key = 'retry-key-0001';
  const first = await call('POST', `/v1/me/pulse/moments/${moment}/messages`, { body: 'Hello from the first try' }, ivy.token, { 'idempotency-key': key });
  assert.equal(first.status, 201, first.raw);
  const retry = await call('POST', `/v1/me/pulse/moments/${moment}/messages`, { body: 'Hello from the first try' }, phone, { 'idempotency-key': key });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.id, first.body.id, 'a retried send returns the same message');

  // Eight more sends race from two devices; only four more can land.
  const bodies = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'].map((w) => `Message number ${w} for you`);
  const results = await Promise.all(bodies.map((b, i) =>
    call('POST', `/v1/me/pulse/moments/${moment}/messages`, { body: b }, i % 2 ? phone : ivy.token, { 'idempotency-key': `race-key-${i}-abcd` })));
  assert.equal(results.filter((r) => r.status === 201).length, 4, results.map((r) => r.status).join(','));
  assert.ok(results.filter((r) => r.status !== 201).every((r) => r.status === 409));
  assert.equal(db.sql(`SELECT count(*) FROM pulse_messages WHERE moment_id = '${moment}' AND sender_id = '${ivy.id}';`), '5');

  // After a reload the stored state is unchanged.
  const view = await pulse(phone);
  assert.equal(view.moment.id, moment);
  assert.equal(view.moment.messagesLeft, 0);
  assert.equal(view.moment.messages.filter((m: { from: string }) => m.from === 'you').length, 5);
});

test('Pulse under concurrency: two invitations accepted at once create only one Moment', async () => {
  const kim = await member('Kim', 'woman', 'Boise');
  const leo = await member('Leo', 'man', 'Boise');
  const max = await member('Max', 'man', 'Boise');
  for (const m of [kim, leo, max]) await call('PUT', '/v1/me/pulse/mood', { mood: 'hopeful' }, m.token);
  const refOf = async (viewer: string, name: string) => (await pulse(viewer)).people.find((p: { firstName: string }) => p.firstName === name).ref;
  const a = await call('POST', '/v1/me/pulse/invitations', { ref: await refOf(leo.token, 'Kim') }, leo.token);
  const b = await call('POST', '/v1/me/pulse/invitations', { ref: await refOf(max.token, 'Kim') }, max.token);
  assert.equal(a.status, 201, a.raw);
  assert.equal(b.status, 201, b.raw);
  const [ra, rb] = await Promise.all([
    call('POST', `/v1/me/pulse/invitations/${a.body.id}`, { action: 'accept' }, kim.token),
    call('POST', `/v1/me/pulse/invitations/${b.body.id}`, { action: 'accept' }, kim.token),
  ]);
  assert.deepEqual([ra.status, rb.status].sort(), [200, 409]);
  assert.equal(db.sql(`SELECT count(*) FROM pulse_moment_members WHERE account_id = '${kim.id}' AND is_active;`), '1');
});
