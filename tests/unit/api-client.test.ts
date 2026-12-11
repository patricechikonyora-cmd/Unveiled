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
