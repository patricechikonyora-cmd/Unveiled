import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessPair, allocateMatches, hardFilterFailure, directionalScore, pairKey, waitBonus, type Candidate, type Answer,
} from '../../packages/matching/src/index.ts';

const now = new Date('2026-12-09T12:00:00Z');
const answers = (vals: number[], importance = 2): Record<string, Answer> => {
  const dims = ['core_values', 'future_alignment', 'emotional_communication', 'lifestyle'] as const;
  return Object.fromEntries(vals.map((v, i) => [`q${i}`, { dimension: dims[i % 4]!, value: v, importance }]));
};

function person(id: string, over: Partial<Candidate> = {}): Candidate {
  return {
    id, dateOfBirth: '1994-06-01', gender: 'woman', seekingGenders: ['man'], city: 'Boston', countryCode: 'US',
    intent: 'marriage', ageMin: 25, ageMax: 40, attributes: {}, nonNegotiables: {},
    answers: answers([5, 5, 4, 4, 3, 3, 4, 2]), waitingSince: now, ...over,
  };
}
const man = (id: string, over: Partial<Candidate> = {}) => person(id, { gender: 'man', seekingGenders: ['woman'], ...over });

test('filters: must be reciprocal on gender', () => {
  assert.equal(hardFilterFailure(person('w'), man('m'), { now }), null);
  assert.equal(hardFilterFailure(person('w'), man('m', { seekingGenders: ['man'] }), { now }), 'gender');
});

test('filters: age range applies both ways', () => {
  assert.equal(hardFilterFailure(person('w', { ageMin: 35 }), man('m'), { now }), 'age');
  assert.equal(hardFilterFailure(person('w'), man('m', { ageMax: 30 }), { now }), 'age');
});

test('filters: non-negotiables need a matching declared attribute; missing counts as a fail', () => {
  const w = person('w', { attributes: { faith: 'Christian' }, nonNegotiables: { faith: ['christian'] } });
  assert.equal(hardFilterFailure(w, man('m', { attributes: { faith: 'christian' } }), { now }), null, 'case-insensitive');
  assert.equal(hardFilterFailure(w, man('m', { attributes: { faith: 'buddhist' } }), { now }), 'non_negotiable:faith');
  assert.equal(hardFilterFailure(w, man('m'), { now }), 'non_negotiable:faith');
});

test('filters: location, intent and excluded pairs', () => {
  assert.equal(hardFilterFailure(person('w'), man('m', { city: 'Chicago' }), { now }), 'location');
  assert.equal(hardFilterFailure(person('w'), man('m', { intent: 'long_term' }), { now }), 'intent');
  assert.equal(hardFilterFailure(person('w'), man('m'), { now, excludedPairs: new Set([pairKey('m', 'w')]) }), 'excluded_pair');
});

test('scoring: identical answers score 1, opposite answers score 0', () => {
  assert.equal(directionalScore(person('w'), man('m')).total, 1);
  const opposite = man('m', { answers: answers([1, 1, 1, 1, 5, 5, 1, 5]) });
  const w = person('w', { answers: answers([5, 5, 5, 5, 1, 1, 5, 1]) });
  assert.equal(directionalScore(w, opposite).total, 0);
});

test('scoring: mutual score is the weaker direction (importance differs per member)', () => {
  // w cares a lot about q0 (core values) where they differ; m barely cares.
  const wAns = { ...answers([5, 5, 4, 4, 3, 3, 4, 2]), q0: { dimension: 'core_values', value: 5, importance: 3 } } as Record<string, Answer>;
  const mAns = { ...answers([5, 5, 4, 4, 3, 3, 4, 2]), q0: { dimension: 'core_values', value: 1, importance: 1 } } as Record<string, Answer>;
  const w = person('w', { answers: wAns }), m = man('m', { answers: mAns });
  const wm = directionalScore(w, m).total, mw = directionalScore(m, w).total;
  assert.ok(wm < mw, 'w is less well served');
  assert.equal(assessPair(w, m, { now, threshold: 0 })!.score, wm);
});

test('scoring: refuses to match on too little shared information', () => {
  const sparse = man('m', { answers: answers([5, 5]) });
  assert.equal(assessPair(person('w'), sparse, { now }), null);
});

test('introductions: themes are generic labels, never attributes or places', () => {
  const w = person('w', { attributes: { faith: 'christian', occupation_hint: 'nurse' } });
  const p = assessPair(w, man('m', { attributes: { faith: 'christian' } }), { now })!;
  const text = JSON.stringify(p.introduction).toLowerCase();
  for (const leak of ['boston', 'christian', 'nurse', '1994', 'w', 'm"']) {
    if (leak.length > 2) assert.ok(!text.includes(leak), `introduction leaks "${leak}"`);
  }
  assert.ok(p.introduction.themes.length > 0);
  assert.ok(!('a' in p.introduction) && !('b' in p.introduction));
});

test('allocation: each member gets at most one match', () => {
  const pool = [person('w1'), person('w2'), man('m1'), man('m2'), man('m3')];
  const result = allocateMatches(pool, { now });
  const ids = result.flatMap((p) => [p.a, p.b]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(result.length, 2);
});

test('allocation: longer waits break ties in favour of the member who waited', () => {
  const longAgo = new Date('2026-09-01T00:00:00Z');
  const pool = [person('w1'), man('m_new'), man('m_waiting', { waitingSince: longAgo })];
  const [first] = allocateMatches(pool, { now });
  assert.ok(first && [first.a, first.b].includes('m_waiting'));
  assert.ok(waitBonus(person('x'), man('y', { waitingSince: longAgo }), now) <= 0.1);
});

test('allocation: below-threshold pairs are never offered just to reduce waiting', () => {
  const far = man('m', { answers: answers([1, 1, 1, 1, 5, 5, 1, 5]), waitingSince: new Date('2025-01-01') });
  assert.deepEqual(allocateMatches([person('w'), far], { now }), []);
});

test('allocation: deterministic for the same input', () => {
  const pool = [person('w1'), person('w2'), man('m1'), man('m2')];
  assert.deepEqual(allocateMatches(pool, { now }), allocateMatches([...pool].reverse(), { now }));
});
