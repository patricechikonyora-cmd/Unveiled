import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, ApiError } from '../../packages/api-client/src/index.ts';

test('api client: bearer auth, stale-request header after loading a match, typed errors', async () => {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const fake = (async (url: string, init: { headers: Record<string, string> }) => {
    seen.push({ url, headers: init.headers });
    if (url.endsWith('/v1/me/match')) return new Response(JSON.stringify({ match: { matchId: 'm-1', stage: 'offered', respondBy: null, letters: [], decision: null } }));
    if (url.endsWith('/messages')) return new Response(JSON.stringify({ error: 'identity_protected', message: 'Please edit.' }), { status: 422 });
    return new Response(JSON.stringify({ stage: 'closed' }));
  }) as unknown as typeof fetch;
  const c = createClient({ baseUrl: 'https://api.example', token: 'tkn', fetch: fake });
  assert.equal((await c.match())?.stage, 'offered');
  await c.decide('no');
  assert.equal(seen[1]!.headers['authorization'], 'Bearer tkn');
  assert.equal(seen[1]!.headers['x-match-id'], 'm-1');
  await assert.rejects(c.sendPulseMessage('p1', 'hi'), (e: ApiError) => e.isIdentityProtected && e.status === 422);
});

test('api client: Pulse sends carry the idempotency key; Discovery calls use the session routes', async () => {
  const seen: { url: string; method: string; headers: Record<string, string>; body?: string }[] = [];
  const fake = (async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
    seen.push({ url, ...init });
    return new Response(JSON.stringify({ id: 'x' }));
  }) as unknown as typeof fetch;
  const c = createClient({ baseUrl: 'https://api.example', fetch: fake });
  await c.sendPulseMessage('p1', 'hello', 'key-12345678');
  assert.equal(seen[0]!.headers['idempotency-key'], 'key-12345678');
  await c.startSession('money');
  await c.answerQuestion('s1', 'money.debt', 2);
  assert.equal(seen[1]!.url, 'https://api.example/v1/me/discovery/sessions');
  assert.deepEqual(JSON.parse(seen[2]!.body!), { key: 'money.debt', choice: 2 });
});
