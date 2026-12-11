import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PostmarkMailer, SentryReporter, scrub } from '../../apps/api/src/services.ts';
import { clientAddress } from '../../apps/api/src/server.ts';

test('client address: local default, and behind the hosting proxy only its own entry is trusted', () => {
  assert.equal(clientAddress('1.1.1.1, 2.2.2.2', '9.9.9.9'), '1.1.1.1');
  assert.equal(clientAddress('6.6.6.6 (spoofed), 203.0.113.7', '10.0.0.1', 0), '203.0.113.7', 'a client cannot pick its own rate-limit key');
  assert.equal(clientAddress('203.0.113.7, 10.1.1.1', '10.0.0.1', 1), '203.0.113.7');
  assert.equal(clientAddress(undefined, '10.0.0.1', 0), '10.0.0.1');
});

test('Postmark: the token goes in a header, tracking is off', async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const fake = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response('{}'); }) as unknown as typeof fetch;
  await new PostmarkMailer('server-token', 'Unveiled <hello@example.test>', fake).send({ to: 'a@example.test', subject: 'Hi', text: 'Body' });
  assert.equal(seen!.url, 'https://api.postmarkapp.com/email');
  assert.equal((seen!.init.headers as Record<string, string>)['X-Postmark-Server-Token'], 'server-token');
  const body = JSON.parse(String(seen!.init.body));
  assert.equal(body.TrackOpens, false);
  assert.equal(body.TrackLinks, 'None');
  const failing = (async () => new Response('no', { status: 422 })) as unknown as typeof fetch;
  await assert.rejects(new PostmarkMailer('t', 'f@example.test', failing).send({ to: 'a@example.test', subject: 's', text: 't' }));
});

test('error reports leave out anything private', async () => {
  assert.equal(scrub('failed for ana@example.test with password: hunter2hunter2'), 'failed for [email] with password: [removed]');
  assert.equal(scrub('{"note":"I feel lonely","ok":1}'), '{"note":[removed],"ok":1}');
  const bodies: string[] = [];
  const fake = (async (_u: string, init: RequestInit) => { bodies.push(String(init.body)); return new Response(''); }) as unknown as typeof fetch;
  const r = new SentryReporter('https://publickey@o1.ingest.sentry.io/42', 'staging', fake);
  r.report(new Error('insert failed for letter: "Dear Daniel, I loved" by bo@example.test'), { method: 'POST', route: '/v1/me/letters' });
  await new Promise((res) => setTimeout(res, 10));
  assert.equal(bodies.length, 1);
  assert.doesNotMatch(bodies[0]!, /Dear Daniel|bo@example\.test/);
  assert.match(bodies[0]!, /"route":"\/v1\/me\/letters"/);
  assert.match(bodies[0]!, /"environment":"staging"/);
  assert.throws(() => new SentryReporter('https://o1.ingest.sentry.io/42', 'x'), /not a valid DSN/);
});
