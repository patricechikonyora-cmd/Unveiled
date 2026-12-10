import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword, verifyPassword, needsRehash, createSession, isSessionValid, hashSessionToken,
  authorize, permissionsFor, ROLE_PERMISSIONS, PERMISSIONS,
} from '../../packages/auth/src/index.ts';
import { ROLES, type Actor } from '../../packages/domain/src/index.ts';

const FAST = { N: 2 ** 10, r: 8, p: 1, keyLength: 64 } as const; // keep unit tests quick
const PEPPER = 'test-pepper-not-a-secret-0123456789';

test('password: hash verifies, wrong password fails, salts differ', async () => {
  const h1 = await hashPassword('correct horse battery', FAST);
  const h2 = await hashPassword('correct horse battery', FAST);
  assert.notEqual(h1, h2);
  assert.equal(await verifyPassword('correct horse battery', h1), true);
  assert.equal(await verifyPassword('correct horse batterz', h1), false);
  assert.ok(!h1.includes('correct horse battery'));
});

test('password: unicode is normalised before hashing', async () => {
  const h = await hashPassword('café-wedding-2027', FAST); // decomposed é
  assert.equal(await verifyPassword('café-wedding-2027', h), true);
});

test('password: malformed stored hashes never verify', async () => {
  assert.equal(await verifyPassword('x', 'plaintext'), false);
  assert.equal(await verifyPassword('x', 'bcrypt$1$2$3$4$5'), false);
});

test('password: weaker parameters are flagged for rehash', async () => {
  const weak = await hashPassword('another long password', FAST);
  assert.equal(needsRehash(weak), true);
});

test('password: default parameters work', async () => {
  const h = await hashPassword('default params password');
  assert.equal(await verifyPassword('default params password', h), true);
  assert.equal(needsRehash(h), false);
});

test('sessions: only the hash is stored and the token validates', () => {
  const now = new Date('2026-12-09T20:00:00Z');
  const s = createSession(PEPPER, 72, now);
  assert.notEqual(s.token, s.tokenHash);
  assert.equal(s.expiresAt.toISOString(), '2026-12-12T20:00:00.000Z');
  const stored = { tokenHash: s.tokenHash, expiresAt: s.expiresAt, revokedAt: null };
  assert.equal(isSessionValid(s.token, stored, PEPPER, now), true);
  assert.equal(isSessionValid(s.token + 'x', stored, PEPPER, now), false);
  assert.equal(isSessionValid(s.token, stored, 'a-different-pepper-value-123', now), false);
});

test('sessions: expired or revoked sessions are rejected', () => {
  const now = new Date('2026-12-09T20:00:00Z');
  const s = createSession(PEPPER, 1, now);
  assert.equal(isSessionValid(s.token, { ...s, revokedAt: null }, PEPPER, new Date('2026-12-09T21:00:00Z')), false);
  assert.equal(isSessionValid(s.token, { ...s, revokedAt: now }, PEPPER, now), false);
});

test('sessions: short peppers are refused', () => {
  assert.throws(() => hashSessionToken('t', 'short'));
});

const actor = (roles: Actor['roles'], status: Actor['status'] = 'active'): Actor => ({ accountId: 'x', roles, status });

test('authz: members manage their own data only', () => {
  assert.equal(authorize(actor(['member']), 'profile:update_own').allowed, true);
  assert.equal(authorize(actor(['member']), 'verification:review', 'curious').allowed, false);
  assert.equal(authorize(actor(['member']), 'safety:read_reports', 'x').allowed, false);
});

test('authz: admin cannot read identity documents or safety reports', () => {
  const admin = actor(['admin']);
  assert.equal(authorize(admin, 'verification:review', 'audit').allowed, false);
  assert.equal(authorize(admin, 'safety:read_reports', 'audit').allowed, false);
  assert.equal(authorize(admin, 'staff:manage_roles', 'onboarding new scheduler').allowed, true);
});

test('authz: sensitive permissions need a reason and are always audited', () => {
  const v = actor(['verifier']);
  const noReason = authorize(v, 'verification:review');
  assert.equal(noReason.allowed, false);
  assert.equal(noReason.denial, 'reason_required');
  assert.equal(noReason.mustAudit, true);
  const ok = authorize(v, 'verification:review', 'ticket #123');
  assert.equal(ok.allowed, true);
  assert.equal(ok.mustAudit, true);
});

test('authz: suspended and deleted accounts are denied everything', () => {
  for (const status of ['suspended', 'deleted'] as const) {
    for (const p of PERMISSIONS) {
      const d = authorize(actor([...ROLES], status), p, 'reason');
      assert.equal(d.allowed, false, `${status} ${p}`);
      assert.equal(d.denial, 'inactive_account');
    }
  }
});

test('authz: separation of duties — no single staff role holds verification and safety', () => {
  for (const role of ROLES) {
    const p = ROLE_PERMISSIONS[role];
    assert.ok(!(p.includes('verification:review') && p.includes('safety:read_reports')), role);
  }
  assert.ok(permissionsFor(['verifier', 'safety']).size === 3, 'combining roles is explicit');
});
