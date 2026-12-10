# Privacy and safety — what is enforced today

Phase 0–1 status. Items marked *planned* are specified in the blueprint but not built.

## Enforced and tested

| Protection | Where | Test |
|---|---|---|
| Adults only (18+) | validation + DB trigger | `validation.test.ts`, `invariants.test.ts` |
| Passwords never stored in plain text (scrypt, salted) | `packages/auth/password.ts` | `auth.test.ts` |
| Session tokens never stored (peppered hash only); revoked on suspension/deletion | auth + DB trigger | both |
| Staff least privilege; admin cannot see identity documents or safety reports | `authorization.ts` | `auth.test.ts` |
| Sensitive staff actions require a reason and an audit record | `authorize()` → `mustAudit` | `auth.test.ts` |
| Audit log append-only; survives account deletion | DB trigger | `invariants.test.ts` |
| Private profile visible only to self or via an unrevoked grant, never across a block | `domain/visibility.ts` + DB | both |
| Blocking revokes existing profile access immediately | DB trigger | `invariants.test.ts` |
| Blocked, unverified, paused or suspended members cannot be matched | DB trigger | `invariants.test.ts` |
| One active match per member, safe under concurrent requests | DB partial unique index | `invariants.test.ts` |
| Up to three love-letter questions each, one at a time, only during that stage | DB constraints/triggers | `invariants.test.ts` |
| Race/ethnicity cannot be stored as matching filters | DB check | `invariants.test.ts` |
| Safety reports retained after either party deletes their account | FK `ON DELETE SET NULL` | `invariants.test.ts` |
| Sealed decision reveal (pending sign-off) | `domain/sealed-decisions.ts` | `domain.test.ts` |

## Planned (not yet built)

- API layer with rate limiting, login lockout and generic auth errors (contracts defined).
- Writing audit events from the API for every `mustAudit` decision.
- Protected media storage with short-lived signed URLs; photo moderation workflow.
- Identity, age and liveness verification provider integration.
- Love-letter content screening, stage deadlines and expiry jobs, scheduling, date safety protocol.
- Account deletion job and retention schedule; data protection impact assessment.
- Lock-screen-safe notifications.
