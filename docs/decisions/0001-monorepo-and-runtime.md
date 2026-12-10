# 0001 — Monorepo, TypeScript and zero-dependency foundation

Date: 2026-12-09 · Status: Accepted (provisional stack per blueprint §5)

## Context
The blueprint proposes a monorepo (Next.js web/admin, Expo mobile, TypeScript shared contracts, PostgreSQL). Phase 0–1 must establish architecture, schema, auth and tests before UI.

## Decision
- pnpm workspace monorepo with `apps/*` and `packages/*`.
- Shared packages written in erasable TypeScript, executed directly by Node 22.18+ and type-checked by `tsc`.
- `node:test` for tests; no runtime dependencies in the foundation.
- PostgreSQL migrations as plain, ordered SQL files applied by `scripts/migrate.ts` through `psql`.

## Consequences
- Fewer supply-chain dependencies in security-critical code (hashing, sessions, authorization).
- A proper Postgres driver (e.g., `pg`) and migration tool may replace the `psql`-based runner when the API layer is added; migrations stay plain SQL so this is low-cost.
