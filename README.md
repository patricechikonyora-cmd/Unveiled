# Unveiled by EverVow

A guided, intentional relationship platform: one match at a time, three love letters each, a coordinated blind date, and profiles revealed only after mutual consent. No swiping.

**Status:** Phases 0–4 built (foundation, matching, love letters, date coordination, safety, feedback, profile reveal, relationship mode, milestones, EverVow Weddings referrals, Second Chance, API), plus a clickable web prototype of the member app and staff portal. No production services, no real users. See `docs/status-owner-alignment.md` and `docs/gap-analysis-and-roadmap.md`. The owner's master instructions in `docs/master-product-instructions.md` govern the product.

## Try it

```bash
npm run demo   # member app at http://localhost:8080/app/, staff portal at /staff/
```

Demo accounts and password are printed on start. All demo data is synthetic.

## Layout

```text
apps/
  api/           HTTP API (node:http)
  web/public     member app prototype (no dependencies)
  admin/public   staff portal prototype (no dependencies)
  mobile         planned (Expo)
packages/
  domain/        types, eligibility, match stage state machine, visibility, sealed decisions
  validation/    shared input validation
  auth/          password hashing, sessions, role-based authorization
  api-contracts/ request/response shapes shared by all clients
  matching/      reciprocal filters, scoring, batch allocation
db/migrations/   ordered PostgreSQL migrations
docs/            blueprint, architecture, decisions, privacy & safety, status
tests/           unit/ and db/ (real PostgreSQL)
```

## Requirements
- Node.js 22.18+ (runs TypeScript directly; `tsc` used for type checking)
- PostgreSQL 16 (local binaries for `npm run db:local`, or any server via `TEST_DATABASE_URL`)

## Commands

```bash
npm install            # dev tools only: typescript, @types/node
npm test               # unit tests
npm run test:db        # database tests (starts a throwaway local cluster in ./.pgdata if TEST_DATABASE_URL is unset)
npm run typecheck
DATABASE_URL=... npm run db:migrate
DATABASE_URL=... SESSION_PEPPER=... npm run api   # development server on :8080
```

## Ground rules
- Read `docs/product-blueprint.md` first. Confirmed rules are requirements; items marked *(Proposed)* are provisional; Section 11 changes need sign-off.
- Business rules are enforced on the server and in the database, never only in a client.
- Synthetic data only. Never commit real member details, photos, identity documents or credentials.
