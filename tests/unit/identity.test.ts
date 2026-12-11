import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findIdentityDetails, identityMessage, screenPreUnveiling, hasMoneyRequest } from '../../packages/validation/src/index.ts';

const kinds = (t: string, recent: string[] = []) => findIdentityDetails(t, recent).map((f) => f.kind).sort();

test('blocks phone numbers in every common shape', () => {
  for (const t of [
    'Call me on 617 555 0100', '617-555-0100', '(617) 555-0100', '+1 617.555.0100', '+44 7700 900123', '07700900123',
    'six one seven five five five zero one zero zero', '6l7 555 OlOO', '６１７５５５０１００', '6️⃣1️⃣7️⃣5️⃣5️⃣5️⃣0️⃣1️⃣0️⃣0️⃣',
    'my number: 6 1 7 5 5 5 0 1 0 0',
  ]) assert.deepEqual(kinds(t), ['phone'], t);
});

test('allows ordinary numbers: ages, dates, times, prices, counts and years', () => {
  for (const t of [
    'I am 29 and I have 2 brothers and 3 sisters.', 'We could meet on 12/13/2026 at 7:30 pm.', 'Dinner on 2026-12-13 around 7pm?',
    'I saved $40,000 last year and spent £1,200 on travel.', 'I ran 26.2 miles in 2019 and again in 2024.', 'Top 10 books of the 1990s',
    'I want 3 kids', 'We have been friends for 15 years', 'It costs 1,500 dollars', 'Psalm 23 and John 3:16 mean a lot to me.',
    'I live on Elm Street and love it.', 'Meet me at the café near the park.',
  ]) assert.deepEqual(kinds(t), [], t);
});

test('blocks email addresses, including spelled-out and spaced versions', () => {
  for (const t of ['jane.doe@example.com', 'jane dot doe at gmail dot com', 'jane (at) example (dot) com', 'janedoe [at] mail [dot] co', 'find me on g m a i l', 'my gmail is janedoe99']) {
    assert.ok(kinds(t).includes('email'), t);
  }
});

test('blocks handles, platform invitations and links', () => {
  for (const t of ['@jane_doe', 'add me on insta', 'my ig is jane.d', 'Snap: janed', 'whatsapp me', 'follow me on tiktok', 'my handle is jdoe']) {
    assert.ok(kinds(t).includes('handle'), t);
  }
  for (const t of ['https://example.com/me', 'www.janedoe.com', 'janedoe.com', 'janedoe dot com', 'linktr.ee/jane']) {
    assert.ok(kinds(t).includes('link'), t);
  }
  assert.deepEqual(kinds('I love Instagram photography and TikTok dances.'), [], 'mentioning an app is fine');
  assert.deepEqual(kinds('Meet at the park. The weather was nice.'), []);
});

test('blocks street addresses, apartments and postcodes', () => {
  for (const t of ['I live at 42 Maple Street', '1600 Pennsylvania Ave', 'Apt 4B', 'Boston, MA 02118', 'SW1A 1AA', 'PO Box 123']) {
    assert.ok(kinds(t).includes('address'), t);
  }
});

test('catches a number split across messages, without flagging unrelated numbers', () => {
  assert.deepEqual(kinds('0100', ['617 555']), ['phone']);
  assert.deepEqual(kinds('dot com', ['jane at examplemail']), ['email']);
  assert.deepEqual(kinds('and 3 dogs', ['I have 2 cats']), []);
});

test('the message is kind and editable; money requests are refused', () => {
  const r = screenPreUnveiling('Text me at 617 555 0100', 500);
  assert.equal(r.ok, false);
  assert.match(r.errors[0]!, /phone number.*only after you are unveiled.*edit/s);
  assert.match(identityMessage([{ kind: 'phone' }, { kind: 'email' }]), /a phone number or an email address/);
  assert.equal(screenPreUnveiling('What does a good Sunday look like to you?', 500).ok, true);
  assert.ok(hasMoneyRequest('Could you send me money for a ticket?'));
  assert.ok(!hasMoneyRequest('Money matters should be discussed openly.'));
});
