# 0003 — Roles and least-privilege staff access

Date: 2026-12-09 · Status: Accepted for Phase 1

## Decision
Roles: `member`, `scheduler`, `moderator`, `verifier`, `safety`, `admin`, `weddings`. A staff account may hold several roles. Permissions are an explicit allow-list per role (`packages/auth/src/authorization.ts`); anything not listed is denied.

Key separations (blueprint §5 invariant: restrict moderation/verification access from ordinary admin roles):
- `admin` manages staff roles and operations but **cannot** view identity documents, private profiles or safety reports by default.
- `verifier` alone views identity-verification material.
- `safety` alone reads safety reports and can restrict accounts for safety reasons.
- `scheduler` sees availability and general location for dates, not photos or profile answers.
- `weddings` (added Phase 4) sees only couples who both consented to EverVow Weddings contact; `admin` additionally holds `stories:read` for couples who both consented to share their story.
- Every staff permission check on sensitive data must be written to `audit_events` with a reason.

## Open
- Break-glass access procedure for emergencies (who approves, how it is logged and reviewed).
