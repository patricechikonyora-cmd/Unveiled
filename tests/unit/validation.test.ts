import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEmail, validatePassword, validateDateOfBirth, validateProfileInput, isValidIsoDate,
} from '../../packages/validation/src/index.ts';

const today = new Date('2026-12-09T12:00:00Z');

test('email: normalised to lowercase and trimmed', () => {
  assert.deepEqual(validateEmail('  Ada@Example.COM '), { ok: true, value: 'ada@example.com' });
  assert.equal(validateEmail('not-an-email').ok, false);
  assert.equal(validateEmail(42).ok, false);
});

test('password: length policy counts characters, not bytes', () => {
  assert.equal(validatePassword('short').ok, false);
  assert.equal(validatePassword('a'.repeat(12)).ok, true);
  assert.equal(validatePassword('a'.repeat(129)).ok, false);
  assert.equal(validatePassword('💍'.repeat(11)).ok, false, '11 emoji is 11 characters');
  assert.equal(validatePassword('💍'.repeat(12)).ok, true);
});

test('dates: rejects impossible calendar dates', () => {
  assert.equal(isValidIsoDate('2001-02-29'), false);
  assert.equal(isValidIsoDate('2000-02-29'), true);
  assert.equal(isValidIsoDate('2000-13-01'), false);
  assert.equal(isValidIsoDate('2000-1-01'), false);
});

test('date of birth: under-18s are refused with a clear message', () => {
  const r = validateDateOfBirth('2008-12-10', today);
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.errors[0]! : '', /at least 18/);
  assert.equal(validateDateOfBirth('2008-12-09', today).ok, true);
  assert.equal(validateDateOfBirth('1890-01-01', today).ok, false);
});

const goodProfile = {
  firstName: ' Grace ', dateOfBirth: '1994-05-17', gender: 'woman', seekingGenders: ['man', 'man'],
  city: 'Boston', countryCode: 'us', intent: 'marriage',
};

test('profile: valid input is cleaned', () => {
  const r = validateProfileInput(goodProfile, today);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.firstName, 'Grace');
    assert.equal(r.value.countryCode, 'US');
    assert.deepEqual(r.value.seekingGenders, ['man'], 'duplicates removed');
  }
});

test('profile: collects every error at once', () => {
  const r = validateProfileInput({ ...goodProfile, firstName: '', dateOfBirth: '2010-01-01', seekingGenders: [], intent: 'casual' }, today);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.errors.length, 4);
});
