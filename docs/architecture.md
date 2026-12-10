# Architecture

Status: Phases 0–4 built (foundation, matching, love letters, date operations, safety, feedback, reveal, Second Chance, relationships, API). See `product-blueprint.md` for product rules and `decisions/` for recorded decisions.

## Shape

One shared backend and PostgreSQL database serve four clients: responsive web, iOS, Android and the EverVow admin portal. All business rules live server-side in shared TypeScript packages; clients never enforce rules on their own.

```text
apps/web     (Next.js, planned)  ─┐
apps/mobile  (Expo, planned)     ─┼─> API (planned) ─> packages/* ─> PostgreSQL
apps/admin   (Next.js, planned)  ─┘
```

## Packages

| Package | Responsibility | Status |
|---|---|---|
| `packages/domain` | Core types, roles, match stage state machine, profile-visibility policy | Built (Phase 1) |
| `packages/validation` | Dependency-free input validation (email, password, date of birth, profile fields) | Built (Phase 1) |
| `packages/auth` | Password hashing (scrypt), session tokens, role-based authorization | Built (Phase 1) |
| `packages/api-contracts` | Request/response shapes shared by web, mobile and admin | Started (auth + profile contracts) |
| `packages/matching` | Reciprocal filters, two-way scoring, introductions, batch allocation | Built (Phase 2) |
| `apps/api` | HTTP API: auth, profile, matching details, match actions, staff endpoints | Built (Phase 2); see ADR 0004 |

## Defence in depth for core invariants

Critical rules are enforced in two places: application logic (packages) and the database (constraints, triggers). The database layer is the backstop if application code has a bug or a race condition.

| Invariant | Application | Database |
|---|---|---|
| Adults only | `validation.validateDateOfBirth` | `CHECK` on `profiles.date_of_birth` via `is_adult()` trigger |
| One active match per member | state machine refuses illegal transitions | Partial unique index on `match_participants (account_id) WHERE is_active` |
| Up to three questions per participant, one at a time | `ask_question` | `question_number` check + sequencing trigger |
| Legal stage transitions only | `match-stages.ts` | `matches_stage_guard` trigger + workflow functions |
| Private profile data not exposed before reveal | `domain.canViewPrivateProfile` | `profile_access_grants` table is the only path to reveal (Phase 3 API) |
| Sessions not reusable if the DB leaks | tokens hashed with SHA-256 + pepper | only `token_hash` stored |
| Sensitive access is audited | `auth.authorize` returns audit-worthy decisions | append-only `audit_events` (UPDATE/DELETE blocked by trigger) |

## Technology notes

- Node 22.18+ runs TypeScript directly via type stripping, so packages use erasable syntax only (no enums, no parameter properties) and import with `.ts` extensions. `tsc` is used for type checking only.
- Tests use the built-in `node:test` runner, so the foundation has no runtime dependencies.
- Web/mobile/admin apps are placeholders: this build environment could not install npm packages (Next.js, Expo). They are scaffolded in Phase 5 per the blueprint's sequence.
