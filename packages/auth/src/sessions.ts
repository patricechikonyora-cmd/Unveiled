// Opaque session tokens. The client receives the raw token once; only a peppered SHA-256 hash is stored,
// so a database leak does not yield usable sessions.

import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

export interface NewSession {
  readonly token: string;      // give to client (httpOnly secure cookie on web, secure storage on mobile)
  readonly tokenHash: string;  // store in sessions.token_hash
  readonly expiresAt: Date;
}

export function hashSessionToken(token: string, pepper: string): string {
  if (pepper.length < 16) throw new Error('SESSION_PEPPER must be at least 16 characters');
  return createHash('sha256').update(pepper).update('\0').update(token).digest('hex');
}

export function createSession(pepper: string, ttlHours = 72, now: Date = new Date()): NewSession {
  const token = randomBytes(32).toString('base64url');
  return {
    token,
    tokenHash: hashSessionToken(token, pepper),
    expiresAt: new Date(now.getTime() + ttlHours * 3_600_000),
  };
}

export interface StoredSession {
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
}

export function isSessionValid(token: string, stored: StoredSession, pepper: string, now: Date = new Date()): boolean {
  if (stored.revokedAt !== null || stored.expiresAt.getTime() <= now.getTime()) return false;
  const a = Buffer.from(hashSessionToken(token, pepper), 'hex');
  const b = Buffer.from(stored.tokenHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
