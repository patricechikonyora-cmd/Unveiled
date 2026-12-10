# Status report — Phase 4 (Second Chance and relationships)

Date: 2026-12-09

## Built
- **Relationship mode** (`db/migrations/0007_second_chance_relationships.sql`, `apps/api/src/phase4-routes.ts`): both unveiled members must ask; matching stays paused while they are in it. Either can end it alone. Ending starts a 7-day cooling-off from new matches for both, which a member can end early ("resume matching").
- **Conversation prompts**: three optional prompts a day for unveiled couples. Nothing about the relationship is monitored.
- **Milestones**: exclusive, engaged, married, anniversary or other. One partner proposes, the other confirms; not in the future; private.
- **Success stories**: shared only when both consent while in relationship mode. Either can withdraw at any time, including after the relationship ends. Staff with `stories:read` (admin) see first names and confirmed milestones only.
- **EverVow Weddings referrals**: created only when both consent. A new `weddings` staff role sees the couple's first names, the emails they agreed to share and a confirmed engagement date. Admins cannot see referrals; the weddings role cannot see anything else. Ending the relationship withdraws the referral.
- **Second Chance**:
  - Past connections list: how far you got, the introduction themes, and a first name only if you were unveiled to each other.
  - One request per member per past connection, with an optional screened note. A decline is final for both. Requests expire after 90 days.
  - Blocked, reported or safety-flagged connections can never be reopened.
  - If the other person is in a match, the request is held and they are not told until they are free, unless they opt in. The requester only ever sees "waiting" and a neutral "not available right now".
  - If both ask, they reconnect immediately. If one accepts while the other is busy, they reconnect automatically when both are free.
  - Reopening follows the proposed resume rules: unveiled before → relationship mode with profiles restored; declined after a date → another first-date decision; earlier → fresh love letters. The old match is kept as history.
  - A background job expires old requests, reconnects waiting pairs and delivers held requests.

## Tests actually run (Node 22.23, PostgreSQL 16.15)
- 113 tests, all passing: 42 unit, 71 database and end-to-end. New in Phase 4: 13 database tests and 3 end-to-end journeys.
- `npm run typecheck` is clean.

## Provisional choices to confirm
1. 7-day cooling-off after a relationship ends (member can resume sooner).
2. Second Chance limits: one request per member per connection; a decline closes it for both; 90-day expiry.
3. Resume rules as listed above (blueprint §3 marked these proposed).
4. EverVow Weddings contact is email only — members' phone numbers are not collected yet.
5. Success stories are a consent list only; there is no publishing workflow or text approval yet.

## Next
Phase 5 per the blueprint: the web, mobile and admin apps, accessibility, operational workflows, security and usability testing, then a controlled pilot. This needs package installs (Next.js, Expo), which this environment cannot do. The apps can be scaffolded in an environment with network access, or I can build a dependency-free web prototype here.
