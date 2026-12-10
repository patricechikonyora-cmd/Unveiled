import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  ageOn, isAdult, canTransition, assertTransition, MATCH_STAGES, ACCOUNT_STATUSES, ROLES,
  canViewPrivateProfile, viewDecisions,
} from '../../packages/domain/src/index.ts';

const day = (iso: string) => new Date(`${iso}T12:00:00Z`);

test('age: birthday boundary is exact', () => {
  assert.equal(ageOn('2008-12-09', day('2026-12-08')), 17);
  assert.equal(ageOn('2008-12-09', day('2026-12-09')), 18);
  assert.equal(isAdult('2008-12-10', day('2026-12-09')), false);
  assert.equal(isAdult('2008-12-09', day('2026-12-09')), true);
});

test('age: leap-day birthdays become adults on 1 March in non-leap years', () => {
  assert.equal(isAdult('2008-02-29', day('2026-02-28')), false);
  assert.equal(isAdult('2008-02-29', day('2026-03-01')), true);
});

test('stages: forward path follows the member journey', () => {
  const path = ['offered', 'love_letters', 'first_date_decision', 'date_scheduling', 'date_scheduled',
    'post_date_decision', 'unveiled', 'relationship'] as const;
  for (let i = 0; i < path.length - 1; i++) assert.ok(canTransition(path[i]!, path[i + 1]!), `${path[i]} -> ${path[i + 1]}`);
});

test('stages: no skipping straight to unveiling or dates', () => {
  assert.equal(canTransition('offered', 'unveiled'), false);
  assert.equal(canTransition('love_letters', 'date_scheduling'), false);
  assert.equal(canTransition('first_date_decision', 'unveiled'), false);
  assert.throws(() => assertTransition('love_letters', 'unveiled'));
});

test('stages: withdrawal to closed is always possible from any open stage', () => {
  for (const s of MATCH_STAGES) {
    if (s === 'closed') continue;
    assert.ok(canTransition(s, 'closed'), `${s} -> closed`);
  }
});

test('stages: closed is terminal', () => {
  for (const s of MATCH_STAGES) assert.equal(canTransition('closed', s), false);
});

test('visibility: only self or an unrevoked grant without blocks', () => {
  const ctx = { grants: [{ viewerId: 'a', subjectId: 'b', revokedAt: null }], blocks: [] };
  assert.ok(canViewPrivateProfile('a', 'a', ctx));
  assert.ok(canViewPrivateProfile('a', 'b', ctx));
  assert.equal(canViewPrivateProfile('b', 'a', ctx), false, 'grants are directional');
  assert.equal(canViewPrivateProfile('c', 'b', ctx), false, 'third parties never see profiles');
});

test('visibility: revoked grants and blocks in either direction deny access', () => {
  const revoked = { grants: [{ viewerId: 'a', subjectId: 'b', revokedAt: new Date() }], blocks: [] };
  assert.equal(canViewPrivateProfile('a', 'b', revoked), false);
  const grant = [{ viewerId: 'a', subjectId: 'b', revokedAt: null }];
  assert.equal(canViewPrivateProfile('a', 'b', { grants: grant, blocks: [{ blockerId: 'b', blockedId: 'a' }] }), false);
  assert.equal(canViewPrivateProfile('a', 'b', { grants: grant, blocks: [{ blockerId: 'a', blockedId: 'b' }] }), false);
});

test('sealed decisions: the other decision stays hidden until both decide', () => {
  const v = viewDecisions('a', 'b', [{ accountId: 'b', decision: 'yes' }], false);
  assert.deepEqual(v, { status: 'waiting', own: null });
  const v2 = viewDecisions('a', 'b', [{ accountId: 'a', decision: 'no' }], false);
  assert.deepEqual(v2, { status: 'waiting', own: 'no' });
});

test('sealed decisions: revealed when both decide or the window closes', () => {
  const both = viewDecisions('a', 'b', [{ accountId: 'a', decision: 'yes' }, { accountId: 'b', decision: 'yes' }], false);
  assert.deepEqual(both, { status: 'revealed', own: 'yes', other: 'yes', mutualYes: true });
  const expired = viewDecisions('a', 'b', [{ accountId: 'b', decision: 'yes' }], true);
  assert.deepEqual(expired, { status: 'revealed', own: null, other: 'yes', mutualYes: false });
});

test('enums: TypeScript vocabularies match the SQL migrations', () => {
  const dir = new URL('../../db/migrations/', import.meta.url);
  const sql = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    .map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n').replace(/--[^\n]*/g, '');
  const enumValues = (name: string) => {
    const m = sql.match(new RegExp(`CREATE TYPE ${name} AS ENUM \\(([^;]+)\\);`));
    assert.ok(m, `enum ${name} present`);
    const added = [...sql.matchAll(new RegExp(`ALTER TYPE ${name} ADD VALUE (?:IF NOT EXISTS )?'([a-z_]+)'`, 'g'))].map((x) => x[1]);
    return [...[...m[1]!.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]), ...added];
  };
  assert.deepEqual(enumValues('account_status'), [...ACCOUNT_STATUSES]);
  assert.deepEqual(enumValues('staff_role'), [...ROLES]);
  assert.deepEqual(enumValues('match_stage'), [...MATCH_STAGES]);
});

test('decisions: at the first-date decision a "yes" is visible early, a "no" never is (master §9)', () => {
  assert.deepEqual(viewDecisions('a', 'b', [{ accountId: 'b', decision: 'yes' }], false, { showOtherYes: true }),
    { status: 'waiting', own: null, otherInterested: true });
  assert.deepEqual(viewDecisions('a', 'b', [{ accountId: 'b', decision: 'no' }], false, { showOtherYes: true }),
    { status: 'waiting', own: null });
});
