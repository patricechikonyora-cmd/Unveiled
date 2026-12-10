# Status report — Phases 0 and 1

Date: 2026-12-09

## Built
- Monorepo layout per blueprint §5, workspace config, strict TypeScript config, CI workflow (GitHub Actions with PostgreSQL 16).
- Database schema: 4 ordered migrations covering accounts, roles, sessions, private profiles, photos (keys only), verification results, match preferences, non-negotiables, consent, blocks, reports, matches and participants, love letters, sealed stage decisions, profile access grants and an append-only audit log.
- Packages: `domain` (types, age eligibility, stage state machine, profile visibility, sealed decisions), `validation`, `auth` (password hashing, sessions, role-based authorization), `api-contracts` (auth and own-profile shapes). `matching` is a Phase 2 placeholder.
- Decisions recorded in `docs/decisions/0001–0003`.

## Tests actually run (this environment, Node 22.23, PostgreSQL 16.15)
- `npm test` — 30 unit tests, all passing.
- `npm run test:db` — 18 database tests against a real local PostgreSQL, all passing, including a genuine concurrent-transaction test of the one-active-match rule.
- `npm run typecheck` — clean.
- The CI workflow was written but has **not** been run (no GitHub repository yet).

## Not built (deliberately out of Phase 0–1 scope, or blocked)
- HTTP API and the web, mobile and admin apps. Package installs (Next.js, Expo, a Postgres driver) were not possible in this build environment; app folders contain notes only.
- Matching, scheduling, timeouts, content screening, verification provider — Phases 2–3.

## Outstanding risks and decisions
1. **Blueprint §11 sign-offs are still pending.** The schema allows "up to three" questions and stores sealed decisions, both of which follow the *proposed* changes. If you keep "exactly three" or immediate visibility, the stage logic changes; the schema does not.
2. **Gender/orientation model** uses free-text gender plus a list of genders sought. Confirm the option list and wording with the target community before onboarding UI.
3. **Audit writes depend on the API layer.** `authorize()` flags what must be audited, but nothing writes those events until the API exists.
4. **Database role separation**: the append-only audit trigger can be bypassed by a database superuser. Production must run the app under a restricted role without trigger-disable rights.
5. **Password breach screening, MFA/passkeys, Sign in with Apple** are open (ADR 0002).
6. Open decisions in blueprint §10 (launch region, positioning, providers, budget) remain unresolved; none block Phase 2 code, but launch region affects data-protection obligations.

## Suggested next step
Phase 2: API skeleton (auth endpoints with rate limiting and audit writes), then reciprocal filters, match acceptance and the love-letter workflow with stage deadlines.
