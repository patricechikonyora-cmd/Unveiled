# Gap analysis and roadmap — against the master product instructions

Date: 2026-12-09 · Source: `docs/master-product-instructions.md` (owner: Resolve Strategies)

The master instructions are now the governing specification. Where they differ from `product-blueprint.md`, they win. This document maps every section to what exists in the repository, records the rule changes they settle, and phases the remaining work into complete vertical slices.

## Rule changes settled by the master instructions

| Topic | Before | Now (master instructions) | Status |
|---|---|---|---|
| Love-letter questions | Up to three; both could move on early (proposed) | **Exactly three each**, exchanged one at a time; decide after all six are answered (§8) | Implemented in migration 0009 |
| First-date decision visibility | Sealed until both decide (proposed) | **A yes is visible to the other person**, with no pressure to reciprocate (§9). A no is not shown until the stage closes | Implemented in migration 0009 and the API |
| Second Chance after a safety report | Never reopenable | **Reopenable only after administrative review** (§13) | Clearance table and staff endpoint added; staff UI next phase |
| Date preferences | Times, budget, area | Also **accessibility and dietary requirements**, preferred activity (§10) | Implemented |
| Visual identity | Rose / burgundy accent | **Purple**: royal purple, plum, lavender, lilac, violet gradients, ivory, champagne; few hearts (§16) | Implemented in the member app |
| Brand promise | "No swiping. No superficial judgments. Just intentional connections." | Adds **"Love, beyond the obvious."** and **"One intentional connection at a time."** | Used in the app |

## Section-by-section status

Legend: **Done** = working and tested · **Partial** = foundations built, more needed · **Not started**.

| § | Area | Status | Notes |
|---|---|---|---|
| 2 | Shared backend for web, PWA, iOS, Android, admin | Partial | One API and database serve the web prototype and staff portal; installable PWA manifest added. Next.js/Expo apps need an environment with package installs. |
| 3 | Fundamental operating rules (12) | Done | 18+ (app + DB), one active match (DB unique index, concurrency-tested), no public profiles/browsing/swiping/scores, no messaging before unveiling, mutual consent at every stage, withdrawal always, no fake activity, no paid preference. |
| 4 | Registration and onboarding | Partial | Account, age gate, consent, profile, values questionnaire, must-haves, identity-verification queue. Missing: conversational onboarding, career/finance/readiness sections, explicit "preference vs non-negotiable" for each item, verification provider. |
| 5 | Matching engine | Done | Reciprocal filters, configurable 30/30/25/15 weights, no scores shown, privacy-preserving explanations, DB-level one-match safeguard. |
| 6 | **The Waiting Room** | Not started (except 6.6 basic status and 6.7 Second Chance) | The largest gap. Planned as Phase 6 below. |
| 7 | The Introduction | Done | Announcement, themes, topics, accept/decline; no identifying details. |
| 8 | Love Letters | Partial | Exactly-three rule, one-at-a-time, screening, deadlines, inactivity closure done. Missing: envelope animations, suggested questions, moderation queue for letters. |
| 9 | First-date decision | Done | Visible yes, feedback with moderation, private withdrawal. |
| 10 | Blind date | Done (core) | Preferences incl. accessibility/dietary, admin scheduling, confirm/reschedule/cancel, meeting words, check-ins, emergency alerts. Missing: SMS/email delivery, venue catalogue. |
| 11 | Post-date experience | Partial | Private post-date decision and feedback done. Missing: in-date conversation prompts/activities. |
| 12 | The Unveiling | Partial | Backend-enforced reveal, profile view, reveal animation, relationship mode. Missing: photo upload/approval, in-app direct messaging after unveiling. |
| 13 | Second Chance | Done (core) | Past connections, renewed interest, unavailability message, discreet notification, both available + consent, no messaging while pending, one request, blocked ineligible, stage-based restart. Admin review for reported connections: backend added; staff UI next. |
| 14 | Relationship mode and Ever After | Partial | Mutual mode, prompts, milestones with partner confirmation, EverVow Weddings consent and referral. Missing: anniversary reminders, private photos, shared memories, wedding website/invitations/RSVP. |
| 15 | Admin portal | Partial | Verification, scheduling, safety, feedback moderation, weddings, stories, jobs, audit logging, least privilege. Missing: member management, match monitoring, matching configuration UI, Second Chance management, Waiting Room content, analytics, staff-role management UI. |
| 16 | Visual design | Partial | Purple identity, animated gradients, envelope-style letters, reduced motion, mobile-first. More gesture interactions come with the Waiting Room. |
| 17 | App Store / Google Play readiness | Checklist saved: `store-launch-checklist.md` | Policy review must be done against the live policies before submission; not assumed. |
| 18 | Security and data architecture | Partial | 8 migrations; server-side authorization; state machine enforced in DB; scrypt; hashed sessions; rate limiting; CSP; audit log. Missing: tables for journals, Waiting Room activities, polls (Phase 6); encryption at rest is a hosting decision. |
| 19 | Success metrics | Not started | Events exist in `audit_events`; metrics views and dashboard to build. |
| 20 | Implementation approach | Followed | Vertical slices, tests per phase, honest status reports. |

## Roadmap (vertical slices)

**Phase 6 — The Waiting Room** (next)
1. Discover Yourself: daily question cards with swipe-free gestures (tap/flip/keyboard), skip, private reflections, revisit; explicit opt-in before any answer informs matching.
2. Letters to My Future Partner: private journal with stationery and envelope animation; never shared automatically; optional sharing only after mutual unveiling.
3. Relationship Lab: scenario cards with educational feedback, no good/bad labels.
4. Conversation Room: polls with aggregate results and suppression below a minimum response count (proposed: 20).
5. Unveiled Stories: only consented, real stories (empty state until couples share).
6. Matchmaking status: active/paused, profile completeness, whether preferences are limiting (without revealing others), Second Chance notices; no promised timelines.
7. Admin: Waiting Room content management (questions, scenarios, polls), with audit.

**Phase 7 — Unveiling and relationship depth**: photo upload with moderation and signed URLs; direct messaging after unveiling (with reporting); anniversary reminders; shared memories; in-date prompts.

**Phase 8 — Admin completeness and metrics**: member management, match monitoring, matching configuration, Second Chance and safety-clearance UI, staff role management, success-metrics dashboard.

**Phase 9 — Production apps**: Next.js web/admin and Expo iOS/Android on the same API (needs package installs), push notifications, messaging provider for safety escalation, verification provider.

**Phase 10 — Store readiness and pilot**: policy review against current Apple and Google rules, privacy policy, data retention, accessibility audit, security testing, controlled pilot.

## Open decisions for the product owner
1. Minimum response count before poll results are shown (proposed 20).
2. Whether Discover Yourself answers may inform matching by default (proposed: off until the member opts in, per question set).
3. Launch city and community recruitment plan (affects matching supply and waiting times).
4. Verification, messaging and hosting providers.
5. Wording of gender options for the launch community.
