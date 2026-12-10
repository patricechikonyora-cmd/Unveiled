# Status report — Phase 2 (matching and love letters)

Date: 2026-12-09

## Built
- **Match workflow in the database** (`db/migrations/0005_match_workflow.sql`): match offers with acceptance by both members, love letters (up to three each, one at a time, answered by the other member), moving on early when both choose to, sealed first-date and post-date decisions, unveiling with two-way profile access, withdrawal at any stage, a stage-transition guard, editable response windows and an expiry job. Every action is audited.
- **Matching engine** (`packages/matching`): reciprocal hard filters (gender, age, location, intent, non-negotiables, blocked or previously matched pairs), two-way weighted scoring using the proposed 30/30/25/15 weights, a minimum-information rule, non-identifying introductions, and batch allocation that favours good matches and longer-waiting members, deterministically.
- **Love-letter screening** (`packages/validation/letters.ts`): rejects emails, phone numbers, links, social handles and money requests.
- **API** (`apps/api`): registration (18+ gate, consent recorded), sign-in with one generic error and rate limiting, logout, profile, matching details, the member's match view, all match actions, blocking the current match, and staff endpoints for identity verification, running matching and the expiry job. Staff actions need the right role and a reason, and every attempt is audited.

## Tests actually run (Node 22.23, PostgreSQL 16.15)
- 81 tests in total, all passing: 42 unit tests (domain, validation, auth, matching), 39 database tests (invariants, workflow, end-to-end API).
- The end-to-end test checks that a member's match view contains none of: the other member's id, name, email, city, birth year or declared faith.
- `npm run typecheck` is clean.

## Decisions taken provisionally (need your confirmation)
1. Section 11 proposals are implemented: "up to three" questions, sealed decisions, moving on early when both agree.
2. Intent must match exactly (marriage with marriage, long-term with long-term). Blueprint §10 leaves this open.
3. Pilot location rule: same city and country. Distance-based matching needs geocoding.
4. A member who leaves a love-letter question unanswered past the deadline is paused until they reconfirm.
5. Registration tells the user when an email is already registered (409). This reveals account existence; the alternative is an email-based flow.

## Known limits and risks
- `PsqlDb` is for development and tests only; production needs a pooled driver. Rate limits are per process.
- Letter screening is pattern-based and can be evaded; human moderation queues are Phase 3.
- Greedy allocation is simple and explainable but not optimal; compare against optimal assignment in the pilot.
- Date scheduling, feedback, safety check-ins and Second Chance are Phases 3–4. Web, mobile and admin apps are not built.
