# 0004 — API layer and where workflow rules live

Date: 2026-12-09 · Status: Accepted for Phase 2

## Decision
- **Workflow rules live in the database** as plpgsql functions (`create_match`, `decide`, `ask_question`, `answer_question`, `mark_ready_to_decide`, `withdraw_from_match`, `expire_due_matches`). Each locks the match row, validates the caller and stage, changes state and writes an audit event in one transaction. A trigger also rejects any illegal stage change made by direct SQL.
- **The API** (`apps/api`) uses `node:http` with no dependencies. It handles sessions, validation, rate limiting, letter screening and response shaping. Members never send match ids or the other member's id: the server finds their one active match.
- **Database access** goes through a small `Db` interface. `PsqlDb` (shells out to `psql`) is used for development and tests here because npm installs were unavailable. **Production must use a pooled driver** (e.g., `pg`) implementing the same interface; `PsqlDb` starts a process per query and is not built for load.
- **Rate limiting** is in-memory per process. Running more than one API instance requires a shared store (e.g., Redis).

## Why rules in the database
The blueprint requires server-enforced transitions and transactional one-match enforcement, including under concurrency. Putting each transition in a single locked function makes races impossible to get wrong in application code and keeps web, mobile and admin behaviour identical.

## Consequences
- Business logic is split between TypeScript (validation, matching, response shaping) and SQL (state transitions). Tests cover both, and the transition list is duplicated in `match-stages.ts` and the SQL guard; `domain.test.ts` checks the enum vocabularies stay aligned.

## Update, 23 December 2026
Hosted environments now use `PgDb` (`pg` with a connection pool). It sends the same statements as `PsqlDb`, and the whole database suite passes through both. `PsqlDb` remains for tests and local work.
