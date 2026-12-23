import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breaksConduct, CONDUCT_MESSAGE, screenPreUnveiling, validateProfileInput } from '../../packages/validation/src/index.ts';
import { productionProblems, renderLegal } from '../../apps/api/src/legal.ts';

test('conduct filter refuses threats, slurs, self-harm encouragement and sexual solicitation', () => {
  for (const t of ['I will kill you', "i'm gonna hurt you", 'You should die', 'just kill yourself', 'k1ll yourself', 'Send me some nudes', 'send nud3s', 'you f@ggot', 'I want to fuck you', 'any kid porn']) {
    assert.equal(breaksConduct(t), true, t);
  }
});

test('conduct filter leaves ordinary and difficult-but-honest writing alone', () => {
  for (const t of ['My dad was killed in an accident when I was nine.', 'I hope you laugh at my jokes, they kill at parties.', 'I will never hurt you.', 'I would like to beat you at chess.',
    'I raise children and teach kids to swim.', 'My ex threatened me, so trust matters.', 'We cook spicy food and paint naked wood.', 'Intimacy matters to me, after commitment.',
    'I lost my brother to suicide and I talk about it openly.', 'I dressed as a cowboy.', 'I am a minority in my town.', 'I show my love with acts of service.', 'I shoot photos of you know, birds.']) {
    assert.equal(breaksConduct(t), false, t);
  }
});

test('the filter applies to letters and to the profile, and explains itself', () => {
  assert.deepEqual(screenPreUnveiling('I will kill you', 500).errors, [CONDUCT_MESSAGE]);
  const r = validateProfileInput({ firstName: 'Ana', gender: 'woman', seekingGenders: ['man'], city: 'Boston', countryCode: 'US', dateOfBirth: '1990-01-01', intent: 'marriage', about: 'Send me nudes' });
  assert.equal(r.ok, false);
});

test('public documents: every page renders, missing details are never hidden, drafts say so', () => {
  for (const s of ['', '/terms', '/privacy', '/child-safety', '/delete-account', '/contact']) {
    const html = renderLegal(`/legal${s}`, { draft: true });
    assert.ok(html, s); assert.match(html, /Draft\./);
  }
  assert.match(renderLegal('/legal/contact', { draft: true })!, /contact email to be added before launch/);
  const done = renderLegal('/legal/contact', { draft: false, entity: 'Example <Ltd>', email: 'help@example.test' })!;
  assert.doesNotMatch(done, /Draft\./); assert.match(done, /help@example\.test/);
  assert.match(renderLegal('/legal/privacy', { draft: false, entity: 'Example <Ltd>' })!, /Example &lt;Ltd&gt;/);
  for (const p of ['/legal/nope', '/legal/constructor', '/legal/terms/x', '/legalese', '/app/']) assert.equal(renderLegal(p, { draft: true }), null, p);
});

test('the public version cannot open with unfinished documents or nobody named for safety', () => {
  assert.equal(productionProblems({ draft: true }).length, 5);
  assert.deepEqual(productionProblems({ draft: false, entity: 'e', address: 'a', email: 'x@example.test', safetyName: 'n', safetyEmail: 's@example.test' }), []);
});
