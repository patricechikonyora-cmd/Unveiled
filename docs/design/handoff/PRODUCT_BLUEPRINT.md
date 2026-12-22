# Unveiled by EverVow — Product & Development Blueprint

**Date:** December 9, 2026  
**Status:** Product foundation; implementation not started. Confirmed decisions are distinguished from proposed details and open questions.

## 1. Vision

Unveiled is a guided relationship platform connecting people intentionally, from a private introduction to an in-person date and potentially a relationship, engagement and wedding supported by EverVow Weddings. It is not a swipe-based dating marketplace.

**Brand promise:** No swiping. No superficial judgments. Just intentional connections.

The goal is meaningful, mutually desired relationships, not maximum screen time or match volume.

## 2. Product rules and member journey

1. **Discover and register:** Adults 18+ join for meaningful relationships, complete a private profile, verify eligibility and identity, and indicate relationship readiness, values, preferences and non-negotiables. Profiles and photos are not publicly discoverable.
2. **Match:** The system evaluates compatibility and offers only one active match at a time. No browsing, swiping, popularity ranking or public member directory. Provide a non-identifying explanation of shared values and potential conversation topics.
3. **Love letters:** Each person may ask exactly three questions, one at a time in a back-and-forth exchange. Each question receives a response; no unlimited anonymous messaging, contact details or identity disclosure. Suggested question topics include faith, family, purpose, finances and aspirations. Members can withdraw at any time.
4. **First-date decision:** Members independently indicate whether they want to meet. A positive confirmation is visible to the other member. Both must consent before a date is arranged. If someone declines, request constructive feedback for the other member, subject to moderation and safety exceptions.
5. **Blind date:** EverVow administrators coordinate a public meeting venue, time and agreed activity (e.g., dinner, lunch or picnic), taking account of both members' availability, budget and location. Members may cancel or withdraw. Provide private safety check-ins and reporting.
6. **Post-date decision:** Each person indicates whether they want another date. Mutual interest permits progression. A decline requests respectful feedback; deliver only suitable feedback and never expose private safety reports. Provide private, independent decision entry even when members are physically together; do not pressure either to answer in front of the other.
7. **The Unveiling:** Only after the first date and mutual approval are their profiles unlocked to one another and direct communication enabled. Members may exchange contact details voluntarily. Other members never receive access to their profiles.
8. **Relationship mode:** Members can mutually pause further matchmaking while exploring their relationship. Offer optional check-ins and conversation prompts, without monitoring private relationships unnecessarily.
9. **Ever After:** Couples can voluntarily record milestones, engagement and wedding, and both confirm a shared milestone before it is treated as verified by the couple. Photos and supporting material are optional and private by default. Publication and referrals require appropriate consent. Offer EverVow Weddings services.

## 3. Respectful closure and Second Chance

- A member who declines a first or second date is prompted for a constructive reason, such as different relationship expectations, values or a lack of connection. The other member can receive the approved explanation. No debate or appeals through private messaging.
- Safety exceptions: withdrawal without an explanation visible to the other person must always be possible. Reporting and blocking remain available throughout.
- Members can find past connections in a private Past Connections section and request a rematch or second date, including a brief note if desired.
- If the intended recipient is already actively matched, show the requester a generic temporary-unavailability notice and discreetly notify the recipient of the renewed interest. Do not disclose the identity of their current match.
- A request may remain pending while either is unavailable. Neither can communicate through the pending request. Only when both are available and mutually consent can the old connection reopen; one active match remains enforced.
- Proposed anti-harassment rule: one unsolicited retry per closed connection unless the other member independently expresses interest; blocked or safety-restricted connections cannot be reopened automatically. Allow recipients to decline and suppress future requests.
- Preserve stage history. A retry following a declined second date should be treated differently from a retry before the first date; exact resume rules remain to be decided.

## 4. Matching engine

First apply reciprocal hard filters: adult eligibility, geographic and age preferences, relationship intentions and personally declared non-negotiables (e.g., faith, children, lifestyle). Exclude paused, blocked, ineligible and already actively matched members.

Then assess mutual fit using a transparent, configurable initial scoring model. The following weights are proposed, not empirically validated:

| Dimension | Initial weight |
|---|---:|
| Core values | 30% |
| Future alignment | 30% |
| Emotional and communication preferences | 25% |
| Lifestyle compatibility | 15% |

Assess compatibility in both directions; no match based solely on one member's preferences. Scores are internal decision aids, not predictions of relationship success, and are not displayed to members. Use self-reported answers rather than unsupported psychological diagnoses. Begin with a deterministic, explainable model and evaluate fairness, privacy and pilot results before considering AI assistance.

Provide readiness reflection, distinction between preferences and non-negotiables, optional guided questions and private post-match reflection. Decide later whether onboarding uses a fixed questionnaire, conversational assistant or hybrid.

## 5. Platform architecture

One shared backend and database, with four interfaces:

- Responsive web application, suitable for early pilot and mobile browsers.
- iOS application for Apple App Store distribution.
- Android application for Google Play distribution.
- EverVow administrative portal.

Proposed stack: Next.js for web and admin; React Native with Expo for mobile; TypeScript shared contracts and validation; PostgreSQL for persistent state; secure API and background job processing for notifications. Final vendors and hosting have not been selected. Use a monorepo so shared domain types and workflows are maintained once. Keep credentials in environment variables or a secret manager, never in source control.

Suggested repository structure:

```text
unveiled/
  apps/
    web/
    mobile/
    admin/
  packages/
    domain/
    api-contracts/
    matching/
    validation/
  db/
    migrations/
    seeds/
  docs/
    product-blueprint.md
    architecture.md
    privacy-and-safety.md
  tests/
  README.md
```

### Core domain records

Accounts, private profiles, verification status, preferences, readiness responses, matching eligibility, matches, match participants, question/answer exchanges, stage decisions, date arrangements, feedback moderation, retry requests, relationship records, milestones, reports, blocks, notifications, consent records and audit events.

### Workflow and security invariants

- Explicit server-enforced state transitions; never trust client-side UI alone.
- Transactional enforcement of one active match per member, including concurrent match and retry requests.
- Maximum three questions per participant per initial love-letter stage, with orderly question/response sequencing and server validation.
- Mutual consent required for date progression and unveiling; withdrawal must always be permitted.
- Authorization checks on every read and write; private profile attributes and images must not be returned by APIs before the permitted reveal.
- Separate restricted moderation/verification access from ordinary administrative roles. Audit sensitive access and workflow changes.
- Notification content should not reveal sensitive information on lock screens or shared devices.
- Rate limiting, secure authentication, protected media storage, retention/deletion workflows, abuse handling and monitoring.
- Use synthetic data for development; do not commit real member details, photos or credentials to GitHub.

## 6. EverVow administrative operations

Provide queues for account verification, match exceptions, feedback moderation, date scheduling, safety reports, blocks and cancellations, plus aggregate operational metrics. Restrict staff access to what their duties require. Include documented incident handling and escalation procedures before the pilot.

## 7. App distribution and privacy readiness

Design for iOS and Android from the beginning, alongside the browser experience. Include age gating, identity verification as appropriate, user reporting and blocking, content moderation, child safety policies, privacy disclosures, account deletion, accessibility, security testing and platform-appropriate payments if monetization is introduced. The structured love-letter feature is not intended as random or unrestricted anonymous chat; app approval remains uncertain and must be assessed against current policies before submission.

Official policy starting points (review again before launch):
- Apple App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Google Play Developer Policy Center: https://play.google.com/about/developer-content-policy/

Legal jurisdiction, data retention, age verification methods and payment details need dedicated review before production use.

## 8. Proposed development sequence

| Phase | Deliverables |
|---|---|
| 0 — Repository and foundation | Create repository; record this blueprint; establish monorepo, CI, environments and architectural decisions. |
| 1 — Accounts and privacy | Database migrations; authentication; role-based authorization; private profiles; onboarding and eligibility; test fixtures. |
| 2 — Matching and love letters | Reciprocal filters; initial matching model; transactional one-match constraint; structured Q&A; first-date consent and withdrawal. |
| 3 — Date operations | Admin scheduling; notifications; private post-date choices; feedback moderation; profile reveal; reporting and blocking. |
| 4 — Second Chance and relationships | Pending retry requests; availability checks; relationship mode; milestones; EverVow Weddings integration. |
| 5 — Experience and pilot | Responsive web design; mobile interfaces; accessibility; operational workflows; security and usability tests; controlled pilot. |
| 6 — Distribution | Production readiness; store-specific review, disclosures and submission; monitoring and iteration. |

Prioritize working architecture, data protection and state-transition tests before visual polish. Test privacy boundaries, duplicate/concurrent matches, question limits, one-sided consent, withdrawals, blocked retries and safe deletion. Do not use a successful demo as evidence of production readiness.

## 9. Success metrics and business model

Measure mutual date acceptance, completed dates, post-date mutual interest, voluntary relationship progression, member satisfaction, response and scheduling reliability, safety reports and moderation effectiveness. Avoid optimizing for endless engagement or popularity.

Potential revenue options: membership, date coordination and partnerships with venues and wedding providers. Pricing, fee timing, refunds and payment arrangements are not decided. No paid preferential matching.

## 10. Open decisions before implementation or pilot

- Marriage-only positioning versus all serious long-term relationships.
- Launch geography, audience and community recruitment.
- Onboarding format; question turn ordering, response windows and expiration rules.
- Exact retry limits, expiry, and stage-resumption behavior.
- Whether positive date decisions appear immediately, and how to minimize social pressure while preserving the agreed visibility rule.
- Verification provider, privacy/legal requirements, data retention and incident procedures.
- Hosting, repository ownership/name, mobile account ownership, budget and monetization.
- Date logistics, who pays, cancellations, refunds and admin capacity.
- Final design system and brand assets.

## 11. Instructions for Codex or Claude

Read this blueprint before implementation. Treat confirmed product rules as requirements; treat proposed technology, weights and operational details as provisional. Begin with Phase 0 and Phase 1 only: establish the repository, architecture, schema, authentication/authorization and automated tests. Record design decisions and unresolved issues in `docs/`. Do not deploy production services, add real users or claim app-store readiness without explicit approval and verification. Keep the web and mobile clients aligned through shared backend contracts. Report tests actually run and outstanding risks at each stage.
