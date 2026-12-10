# 0002 — Authentication and sessions

Date: 2026-12-09 · Status: Accepted for Phase 1; revisit before pilot

## Decision
- Passwords hashed with Node's built-in `scrypt` (N=2^15, r=8, p=1, 64-byte key, 16-byte random salt), stored in a self-describing string so parameters can be raised later. Comparison uses `timingSafeEqual`.
- Password policy: 12–128 characters; no composition rules (follows current NIST guidance on length over complexity). Breached-password screening is an open item.
- Sessions: 32 random bytes returned to the client once; only `SHA-256(pepper + token)` is stored. Sessions expire (default 72 h) and are revocable; account suspension revokes all sessions.
- Login failures return one generic error to avoid revealing whether an email is registered.

## Open
- Multi-factor authentication, passkeys, and Sign in with Apple / Google (Apple may require Sign in with Apple if other social logins are offered — verify at submission).
- Rate limiting and lockout live in the API layer (not built yet).
- Identity verification provider (blueprint §10).
