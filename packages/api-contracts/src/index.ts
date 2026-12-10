// Request/response shapes shared by web, mobile and admin clients. Phase 1: auth and own-profile only.
// Matched members never receive another member's ProfileOwnerView before unveiling; Phase 2 adds a
// separate MatchIntroduction shape that carries only non-identifying themes.

import type { AccountStatus, RelationshipIntent, Role } from '../../domain/src/index.ts';

export interface RegisterRequest {
  email: string;
  password: string;
  dateOfBirth: string; // YYYY-MM-DD; server re-checks 18+
  acceptedPolicyVersion: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

/** Same response for unknown email and wrong password, to avoid account enumeration. */
export interface AuthFailure {
  error: 'invalid_credentials' | 'validation_failed' | 'rate_limited';
  messages?: string[];
}

export interface SessionResponse {
  accountId: string;
  status: AccountStatus;
  roles: Role[];
  expiresAt: string; // ISO timestamp; token itself is set as an httpOnly cookie on web
}

/** A member's own profile, returned only to that member. */
export interface ProfileOwnerView {
  firstName: string;
  dateOfBirth: string;
  gender: string;
  seekingGenders: string[];
  city: string;
  countryCode: string;
  intent: RelationshipIntent;
  about: string | null;
  verification: { age: boolean; identity: boolean };
}
