// Hosted-environment behaviour: invite-only sign-up, password reset by email, test-environment signals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createTestDb, type TestDb } from './helpers.ts';
import { createApi } from '../../apps/api/src/server.ts';
import { PsqlDb } from '../../apps/api/src/db.ts';
import type { Mailer, ErrorReporter } from '../../apps/api/src/services.ts';

const PEPPER = 'test-pepper-0123456789abcdef';
const sent: { to: string; subject: string; text: string }[] = [];
const mailer: Mailer = { async send(m) { sent.push(m); } };
const reports: { error: unknown; route: string }[] = [];
const reporter: ErrorReporter = { report(error, ctx) { reports.push({ error, route: ctx.route }); } };
let db: TestDb;
let staging: Server, plain: Server;
let base: string, plainBase: string;

before(async () => {
  db = createTestDb();
  staging = createApi({ db: new PsqlDb(db.url), sessionPepper: PEPPER, secureCookies: false, authRateLimit: 300,
    inviteCode: 'roses-and-letters', staging: true, mailer, publicUrl: 'https://unveiled-staging.example.test', errorReporter: reporter });
  plain = createApi({ db: new PsqlDb(db.url), sessionPepper: PEPPER, secureCookies: false, authRateLimit: 300 });
  await new Promise<void>((r) => staging.listen(0, '127.0.0.1', r));
  await new Promise<void>((r) => plain.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(staging.address() as AddressInfo).port}`;
  plainBase = `http://127.0.0.1:${(plain.address() as AddressInfo).port}`;
});
after(async () => {
  for (const s of [staging, plain]) { s?.closeAllConnections?.(); await new Promise((r) => s?.close(r)); }
  db?.drop();
});

async function call(method: string, path: string, body?: unknown, token?: string, at = base) {
  const res = await fetch(at + path, { method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, raw: text, headers: res.headers };
}
const reg = (email: string, extra: Record<string, unknown> = {}, at = base) => call('POST', '/v1/auth/register',
  { email, password: 'a long enough password', dateOfBirth: '1990-02-14', acceptedPolicyVersion: '2026-12', ...extra }, undefined, at);

test('private staging: config, invite-only sign-up, no indexing', async () => {
  assert.deepEqual((await call('GET', '/v1/config')).body, { staging: true, inviteRequired: true, passwordReset: true, legal: { draft: true } });
  assert.deepEqual((await call('GET', '/v1/config', undefined, undefined, plainBase)).body, { staging: false, inviteRequired: false, passwordReset: false, legal: { draft: true } });
  const none = await reg('ana@example.test');
  assert.equal(none.status, 403);
  assert.equal(none.body.error, 'invite_required');
  assert.equal((await reg('ana@example.test', { inviteCode: 'roses-and-letter' })).status, 403);
  assert.equal((await reg('ana@example.test', { inviteCode: ['roses-and-letters'] })).status, 403, 'non-string codes are refused');
  assert.equal(db.sql(`SELECT count(*) FROM accounts WHERE email = 'ana@example.test';`), '0');
  assert.equal((await reg('ana@example.test', { inviteCode: '  roses-and-letters ' })).status, 201);
  assert.equal((await reg('bo@example.test', {}, plainBase)).status, 201, 'environments without a code are unchanged');
  assert.equal((await call('GET', '/v1/health')).headers.get('x-robots-tag'), 'noindex, nofollow');
  const robots = await fetch(base + '/robots.txt').then((r) => r.text());
  assert.match(robots, /Disallow: \/\n/);
});

test('password reset: same answer for every address, single-use 30-minute link, signs out every device', async () => {
  const r = await reg('cy@example.test', { inviteCode: 'roses-and-letters' });
  const oldToken = r.body.token as string;
  const phone = (await call('POST', '/v1/auth/login', { email: 'cy@example.test', password: 'a long enough password' })).body.token as string;

  sent.length = 0;
  const unknown = await call('POST', '/v1/auth/password-reset', { email: 'nobody@example.test' });
  const known = await call('POST', '/v1/auth/password-reset', { email: 'CY@example.test' });
  assert.equal(unknown.status, 202);
  assert.deepEqual(unknown.body, known.body, 'the answer does not reveal who is a member');
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.to, 'cy@example.test');
  const link = /https:\/\/unveiled-staging\.example\.test\/app\/#\/reset\/([A-Za-z0-9_-]+)/.exec(sent[0]!.text);
  assert.ok(link, sent[0]!.text);
  const token = link[1]!;
  assert.equal(db.sql(`SELECT count(*) FROM password_resets WHERE token_hash = '${token}';`), '0', 'only a hash is stored');

  assert.equal((await call('POST', '/v1/auth/password-reset/confirm', { token, password: 'short' })).status, 422);
  assert.equal((await call('POST', '/v1/auth/password-reset/confirm', { token: 'x'.repeat(43), password: 'another long password' })).status, 404);
  const ok = await call('POST', '/v1/auth/password-reset/confirm', { token, password: 'a brand new long password' });
  assert.equal(ok.status, 200, ok.raw);
  for (const t of [oldToken, phone]) assert.equal((await call('GET', '/v1/me', undefined, t)).status, 401, 'every device is signed out');
  assert.equal((await call('POST', '/v1/auth/login', { email: 'cy@example.test', password: 'a long enough password' })).status, 401);
  assert.equal((await call('POST', '/v1/auth/login', { email: 'cy@example.test', password: 'a brand new long password' })).status, 200);
  const again = await call('POST', '/v1/auth/password-reset/confirm', { token, password: 'yet another long password' });
  assert.equal(again.status, 404);
  assert.equal(again.body.error, 'reset_link_invalid');
  assert.equal(db.sql(`SELECT count(*) FROM audit_events WHERE action = 'password.reset';`), '1');

  // An expired link no longer works.
  sent.length = 0;
  await call('POST', '/v1/auth/password-reset', { email: 'cy@example.test' });
  const late = /reset\/([A-Za-z0-9_-]+)/.exec(sent[0]!.text)![1]!;
  db.sql(`UPDATE password_resets SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE used_at IS NULL;`);
  assert.equal((await call('POST', '/v1/auth/password-reset/confirm', { token: late, password: 'one more long password' })).status, 404);

  // Without an email service it says so instead of pretending.
  const off = await call('POST', '/v1/auth/password-reset', { email: 'cy@example.test' }, undefined, plainBase);
  assert.equal(off.status, 503);
  assert.equal(off.body.error, 'reset_unavailable');
});

test('a failed email is reported without blocking the response', async () => {
  const failing: Server = createApi({ db: new PsqlDb(db.url), sessionPepper: PEPPER, secureCookies: false, authRateLimit: 300,
    mailer: { async send() { throw new Error('Postmark responded 500'); } }, publicUrl: 'https://x.example.test', errorReporter: reporter });
  await new Promise<void>((r) => failing.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${(failing.address() as AddressInfo).port}`;
  reports.length = 0;
  const r = await call('POST', '/v1/auth/password-reset', { email: 'cy@example.test' }, undefined, at);
  assert.equal(r.status, 202);
  assert.equal(reports.length, 1);
  assert.match(reports[0]!.route, /password-reset/);
  failing.closeAllConnections?.(); await new Promise((res) => failing.close(res));
});
