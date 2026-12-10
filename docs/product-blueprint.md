# Unveiled by EverVow — Product & Development Blueprint

**Date:** December 9, 2026 (revised)  
**Status:** Product foundation; implementation not started. Confirmed decisions are distinguished from proposed details and open questions. Items added in this revision to close identified gaps are marked **(Proposed)** until confirmed; see Section 13 for the change log.

## 1. Vision

Unveiled is a guided relationship platform connecting people intentionally, from a private introduction to an in-person date and potentially a relationship, engagement and wedding supported by EverVow Weddings. It is not a swipe-based dating marketplace.

**Brand promise:** No swiping. No superficial judgments. Just intentional connections.

The goal is meaningful, mutually desired relationships, not maximum screen time or match volume.

## 2. Product rules and member journey

1. **Discover and register:** Adults 18+ join for meaningful relationships, complete a private profile, verify eligibility and identity, and indicate relationship readiness, values, preferences and non-negotiables. Profiles and photos are not publicly discoverable. Members state their gender and who they wish to be matched with; matching respects both members' stated preferences. **(Proposed)** Members receive a plain-language safety notice at signup that states whether and how EverVow screens members (see Section 7).
2. **Match:** The system evaluates compatibility and offers only one active match at a time. No browsing, swiping, popularity ranking or public member directory. Provide a non-identifying explanation of shared values and potential conversation topics. **(Proposed)** Explanations must use only broad themes (e.g., "you both prioritise family and faith") and never combinations of specific attributes (occupation, neighbourhood, congregation, employer) that could identify someone in a small community.
   - **Match acceptance (Proposed):** Each member independently accepts or declines an offered match before love letters begin. Declining requires no explanation, returns both members to the pool, and the declined pairing is not re-offered unless both later opt in via Second Chance.
   - **Waiting (Proposed):** When no suitable match exists, the member sees an honest waiting state ("We're looking for someone aligned with you") with no fake activity, may review or relax preferences that are not non-negotiables, and may pause. Members are never shown pool sizes or other members' existence.
3. **Love letters:** Each person may ask **up to three** questions, one at a time in a back-and-forth exchange. Each question receives a response; no unlimited anonymous messaging, contact details or identity disclosure. Suggested question topics include faith, family, purpose, finances and aspirations. Members can withdraw at any time.
   - **(Proposed)** Either member may proceed to the first-date decision after the exchange ends, whether or not all three questions were used; the stage ends when both have used their questions or either opts to proceed and the other agrees.
   - **(Proposed)** Letters are screened (automated filters plus moderation queue) for contact details, links, social-media handles, names, workplaces or other identifying information, and for requests for money or attempts to move off-platform. Blocked content is returned to the sender with a reason.
4. **First-date decision:** Members independently indicate whether they want to meet. Both must consent before a date is arranged.
   - **Sealed reveal (Proposed, amends the confirmed visibility rule):** Each decision is recorded privately and both are revealed simultaneously once both members have answered or the decision window expires. A positive confirmation therefore remains visible to the other member, but the second decider is not influenced by the first. This requires sign-off because it changes the original wording that a positive confirmation is visible (Section 11).
   - If someone declines, request constructive feedback for the other member, subject to moderation and safety exceptions (Section 3).
5. **Blind date:** EverVow administrators coordinate a public meeting venue, time and agreed activity (e.g., dinner, lunch or picnic), taking account of both members' availability, budget and location. Members may cancel or withdraw. Provide private safety check-ins and reporting.
   - **Recognition at the venue (Proposed):** Because members have not seen each other's photos, the date uses a verified meet-up method: a reservation under a neutral booking name held by EverVow, a venue host or table marker, and a one-time meeting code shown in each member's app that both confirm on arrival. Each member's app confirms the other has arrived and checked in. A member who cannot confirm the other's code should not proceed and can contact EverVow.
   - **Anti-substitution (Proposed):** Before the date, each member completes a recent liveness/selfie check matched to their verified identity. Venue staff are not given member photos or full names.
   - **Date safety protocol (Proposed):** See Section 7.1.
6. **Post-date decision:** Each person indicates whether they want another date. Mutual interest permits progression. A decline requests respectful feedback; deliver only suitable feedback and never expose private safety reports. Provide private, independent decision entry even when members are physically together; do not pressure either to answer in front of the other. **(Proposed)** The decision window opens no earlier than a few hours after the date ends and uses the same sealed reveal as the first-date decision.
7. **The Unveiling:** Only after the first date and mutual approval are their profiles unlocked to one another and direct communication enabled. Members may exchange contact details voluntarily. Other members never receive access to their profiles.
   - **What is revealed (Proposed):** First name, all profile photos, and full profile answers. Surname, contact details and location beyond city are shared only by the member's own choice.
   - **After a relationship ends (Proposed):** Either member may end the connection at any time. Profile access is revoked for both immediately, and in-app messaging closes. Members are reminded that information already seen cannot be "unseen" and that screenshots of private profiles violate the terms of service.
8. **Relationship mode:** Members can mutually pause further matchmaking while exploring their relationship. Offer optional check-ins and conversation prompts, without monitoring private relationships unnecessarily. **(Proposed)** Either member can leave relationship mode alone at any time; the other is notified neutrally and may take a cooling-off period before re-entering the matching pool. A member in relationship mode is never offered matches.
9. **Ever After:** Couples can voluntarily record milestones, engagement and wedding, and both confirm a shared milestone before it is treated as verified by the couple. Photos and supporting material are optional and private by default. Publication and referrals require appropriate consent from both members, can be withdrawn later, and published stories are removed on withdrawal where feasible. Offer EverVow Weddings services.

### 2.1 Stage timeouts and inactivity (Proposed)

Because a member can hold only one active match, no stage may stall indefinitely. Every stage has a response window, a reminder, and a defined result on expiry. Starting values (to be validated in the pilot):

| Stage | Window | Reminder | On expiry |
|---|---|---|---|
| Match acceptance | 72 hours | at 48 h | Treated as a decline by the non-responder; responder returns to pool without penalty |
| Each love-letter question or answer | 72 hours | at 48 h | Exchange closes; the responsive member returns to pool; non-responder is paused until they confirm they are active |
| First-date decision | 72 hours | at 48 h | No response is treated as a decline, with no feedback requested |
| Date scheduling (members' availability) | 7 days | at 4 days | Match closes; both return to pool |
| Post-date decision | 5 days | at 3 days | No response is treated as a decline |

Repeated expiries (e.g., three in a row) pause the member's account until they reconfirm availability. Expiry outcomes are recorded in stage history so Second Chance requests can account for them.

### 2.2 Withdrawal semantics (Proposed)

- Withdrawal is always available at every stage and immediately closes the match for both members.
- The other member receives a neutral notice. Feedback is requested only where Section 3 applies.
- Both members return to the pool after a short cooling-off period (default 24 hours), unless the withdrawing member also pauses.
- Withdrawal with a safety report routes to the safety queue and suppresses any future pairing of the two members.

## 3. Respectful closure and Second Chance

- A member who declines a first or second date is prompted for a constructive reason, such as different relationship expectations, values or a lack of connection. The other member can receive the approved explanation. No debate or appeals through private messaging.
- **Feedback format (Proposed):** The member selects from preset respectful categories (e.g., different relationship goals, different values or faith practice, different family plans, didn't feel a connection) and may add optional free text. Preset categories are delivered without delay; free text is delivered only after moderator review. Moderators reject feedback that is hurtful, references protected characteristics in a demeaning way, or could identify the author.
- **Feedback that signals a safety issue (Proposed):** If free-text feedback describes concerning behaviour, it is not delivered; it is routed to the safety queue and the author is offered the formal reporting path.
- Safety exceptions: withdrawal without an explanation visible to the other person must always be possible. Reporting and blocking remain available throughout.
- Members can find past connections in a private Past Connections section and request a rematch or second date, including a brief note if desired. Notes are moderated as love letters are.
- If the intended recipient is already actively matched, show the requester a generic notice that does not distinguish between "matched", "paused" and "relationship mode". **(Proposed)** The recipient is not notified while actively matched unless they have opted in to receive such notices; otherwise the request is held and shown when they next become available.
- A request may remain pending while either is unavailable. Neither can communicate through the pending request. Only when both are available and mutually consent can the old connection reopen; one active match remains enforced. **(Proposed)** Pending requests expire after 90 days.
- Proposed anti-harassment rule: one unsolicited retry per closed connection unless the other member independently expresses interest; blocked or safety-restricted connections cannot be reopened automatically. Allow recipients to decline and suppress future requests.
- Preserve stage history. **(Proposed)** Resume rules by stage of prior closure:
  - Closed before or during love letters, or by expiry: reopen at a fresh love-letter stage.
  - Declined first date: reopen at love letters with a new three-question allowance.
  - Declined second date: reopen directly at the first-date decision, with profiles still hidden unless both had previously been unveiled.
  - Ended after unveiling: reopen at relationship mode only if both agree; profile access is restored on mutual consent.

## 4. Matching engine

First apply reciprocal hard filters: adult eligibility, gender and orientation preferences, geographic and age preferences, relationship intentions and personally declared non-negotiables (e.g., faith, children, lifestyle). Exclude paused, blocked, ineligible, in-relationship-mode and already actively matched members, and pairings previously declined or safety-restricted.

**Sensitive filters (Proposed policy, needs legal and brand review):** Race and ethnicity are not offered as filters or scoring factors. Faith and religious practice are permitted as self-declared non-negotiables. Revisit this with counsel in each launch jurisdiction.

Then assess mutual fit using a transparent, configurable initial scoring model. The following weights are proposed, not empirically validated:

| Dimension | Initial weight |
|---|---:|
| Core values | 30% |
| Future alignment | 30% |
| Emotional and communication preferences | 25% |
| Lifestyle compatibility | 15% |

Assess compatibility in both directions; no match based solely on one member's preferences. Scores are internal decision aids, not predictions of relationship success, and are not displayed to members. Use self-reported answers rather than unsupported psychological diagnoses. Begin with a deterministic, explainable model and evaluate fairness, privacy and pilot results before considering AI assistance.

### 4.1 Allocation and fairness (Proposed)

Because one-at-a-time matching makes members compete for scarce compatible partners, the engine needs an explicit allocation policy, not just a score:

- Run matching in batches (e.g., daily) and allocate pairings to maximise the number of good mutual matches across the pool, not to give the highest-scoring pair to whoever was first.
- Apply a minimum score threshold; never offer a poor match just to reduce waiting.
- Give increasing priority to members who have waited longer, so members with fewer compatible partners are not repeatedly passed over.
- Monitor waiting time and match rate by segment (e.g., gender, age band, location, faith) for disparities, and report them in the admin dashboard.
- Manage supply at launch through recruitment and geography (Section 10), not by loosening non-negotiables.

Provide readiness reflection, distinction between preferences and non-negotiables, optional guided questions and private post-match reflection. Decide later whether onboarding uses a fixed questionnaire, conversational assistant or hybrid.

## 5. Platform architecture

One shared backend and database, with four interfaces:

- Responsive web application, suitable for early pilot and mobile browsers.
- iOS application for Apple App Store distribution.
- Android application for Google Play distribution.
- EverVow administrative portal.

Proposed stack: Next.js for web and admin; React Native with Expo for mobile; TypeScript shared contracts and validation; PostgreSQL for persistent state; secure API and background job processing for notifications and stage timeouts. Final vendors and hosting have not been selected. Use a monorepo so shared domain types and workflows are maintained once. Keep credentials in environment variables or a secret manager, never in source control.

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

Accounts, private profiles, verification status, preferences, readiness responses, matching eligibility, matches, match acceptance decisions, match participants, question/answer exchanges, content screening results, stage decisions (sealed until reveal), stage deadlines and expiries, date arrangements, meeting codes and arrival check-ins, safety check-ins and escalations, trusted contacts, feedback moderation, retry requests, relationship records, profile-access grants and revocations, milestones, reports, blocks, notifications, consent records, data-retention holds and audit events.

### Workflow and security invariants

- Explicit server-enforced state transitions; never trust client-side UI alone.
- Transactional enforcement of one active match per member, including concurrent match and retry requests.
- Maximum three questions per participant per initial love-letter stage, with orderly question/response sequencing and server validation.
- Mutual consent required for date progression and unveiling; withdrawal must always be permitted.
- Stage decisions remain sealed server-side until both are entered or the window expires; APIs must not leak one member's decision early.
- Every non-terminal stage has a server-scheduled deadline; expiry is processed by background jobs, idempotently.
- Authorization checks on every read and write; private profile attributes and images must not be returned by APIs before the permitted reveal, and access is revoked when a connection ends.
- Separate restricted moderation/verification access from ordinary administrative roles. Staff see only the data their current task needs (e.g., date schedulers see availability and general location, not photos or profile answers). Audit all sensitive access, review audit logs regularly, and alert on unusual access patterns.
- Notification content should not reveal sensitive information on lock screens or shared devices.
- Rate limiting, secure authentication, protected media storage, retention/deletion workflows, abuse handling and monitoring.
- Detect duplicate and returning banned accounts using verified identity, not just email or phone.
- Use synthetic data for development; do not commit real member details, photos or credentials to GitHub.

## 6. EverVow administrative operations

Provide queues for account verification, match exceptions, love-letter and feedback moderation, date scheduling, safety reports, missed check-in escalations, blocks and cancellations, plus aggregate operational metrics (including the fairness metrics in Section 4.1). Restrict staff access to what their duties require. Include documented incident handling and escalation procedures before the pilot.

**Staff safeguards (Proposed):** Background checks for staff with access to member identity or date details; confidentiality agreements; prohibition on staff using or joining the platform in their own region without disclosure and recusal; and a process for members to report staff misconduct.

**Capacity planning (Proposed):** Before the pilot, estimate staff minutes per coordinated date (scheduling, venue booking, check-in monitoring, follow-up) and per moderation item, and set the pilot size so queues stay within target response times. This feeds the unit economics in Section 9.

## 7. App distribution, safety and privacy readiness

Design for iOS and Android from the beginning, alongside the browser experience. Include age gating, identity verification as appropriate, user reporting and blocking, content moderation, child safety policies, privacy disclosures, account deletion, accessibility, security testing and platform-appropriate payments if monetization is introduced. The structured love-letter feature is not intended as random or unrestricted anonymous chat; app approval remains uncertain and must be assessed against current policies before submission.

### 7.1 Date safety protocol (Proposed)

Because EverVow chooses when and where two members meet, it carries a higher duty of care than a self-service dating app.

- **Member screening:** Decide, with counsel, whether to screen against public sex-offender registries and/or run background checks, and disclose the decision clearly. Several US states have online-dating safety laws requiring disclosures about background screening; confirm obligations in each launch state.
- **Venues:** Use only vetted, public, staffed venues during reasonable hours. Maintain a venue list with partner contacts.
- **Trusted contact:** Members may nominate a trusted contact who receives date time and venue (not the other member's identity).
- **Check-ins:** Arrival check-in, an optional mid-date check-in, and an end-of-date "I'm safe" confirmation. In-app emergency button that shows local emergency numbers and alerts EverVow.
- **Missed check-in escalation:** Defined steps and timings: app prompt → SMS/call from EverVow → trusted contact → emergency services where warranted. Staffed coverage during every scheduled date.
- **Guidance:** Members arrange their own transport; advice on alcohol, not sharing home addresses, and leaving at any time without explanation.
- **Liability:** Obtain legal advice and appropriate insurance covering coordinated in-person meetings; terms of service to be reviewed accordingly.

### 7.2 Privacy and data protection (Proposed)

- Treat religion, sexual orientation, health-related answers, precise location and identity documents as sensitive data. Complete a data protection impact assessment before the pilot and obtain explicit consent where required by applicable law.
- Collect only what matching and safety need. Store identity documents with the verification provider where possible rather than in the Unveiled database.
- **Deletion vs. safety records:** On account deletion, remove profile, photos, answers and letters. Retain only minimal safety records (reports, blocks, ban identifiers) for a defined period, justified by safety and legal obligations, and disclose this in the privacy policy.
- **Re-identification:** Apply the Section 2 rules on non-identifying match explanations and screened love letters, and test them against small-community scenarios.

### 7.3 Scam and abuse prevention (Proposed)

- Screen love letters, Second Chance notes and post-unveiling messages for money requests, investment or crypto talk, links and off-platform contact attempts; warn recipients in-app.
- Educate members about romance scams at onboarding and after unveiling.
- Rate-limit reports and retries to prevent harassment through the system itself.

Official policy starting points (review again before launch):
- Apple App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Google Play Developer Policy Center: https://play.google.com/about/developer-content-policy/

Legal jurisdiction, data retention, age verification methods, dating-service contract laws (some jurisdictions regulate cancellation rights and terms for dating services), and payment details need dedicated review before production use.

## 8. Proposed development sequence

| Phase | Deliverables |
|---|---|
| 0 — Repository and foundation | Create repository; record this blueprint; establish monorepo, CI, environments and architectural decisions. |
| 1 — Accounts and privacy | Database migrations; authentication; role-based authorization; private profiles; onboarding and eligibility; sensitive-data handling; test fixtures. |
| 2 — Matching and love letters | Reciprocal filters; initial matching model and batch allocation; match acceptance; transactional one-match constraint; structured Q&A with content screening; stage deadlines; sealed first-date decisions and withdrawal. |
| 3 — Date operations | Admin scheduling; meeting codes and arrival check-ins; safety protocol and escalation; notifications; private sealed post-date choices; feedback moderation; profile reveal and revocation; reporting and blocking. |
| 4 — Second Chance and relationships | Pending retry requests with expiry; stage-based resume rules; availability checks; relationship mode with unilateral exit; milestones; EverVow Weddings integration. |
| 5 — Experience and pilot | Responsive web design; mobile interfaces; accessibility; operational workflows; security and usability tests; controlled pilot. |
| 6 — Distribution | Production readiness; store-specific review, disclosures and submission; monitoring and iteration. |

Prioritize working architecture, data protection and state-transition tests before visual polish. Test privacy boundaries, duplicate/concurrent matches, question limits, one-sided consent, sealed-decision leakage, stage expiry, withdrawals, blocked retries, access revocation and safe deletion. Do not use a successful demo as evidence of production readiness.

## 9. Success metrics and business model

Measure mutual date acceptance, completed dates, post-date mutual interest, voluntary relationship progression, member satisfaction, response and scheduling reliability, waiting time and its fairness across segments, safety reports and moderation effectiveness. Avoid optimizing for endless engagement or popularity.

**Outcome measurement without monitoring (Proposed):** Use short, optional, consented surveys at fixed points (after a date, 3 months after unveiling, on leaving relationship mode) to evaluate and tune the matching model. Never infer outcomes from private messages.

Potential revenue options: membership, date coordination and partnerships with venues and wedding providers. Pricing, fee timing, refunds and payment arrangements are not decided. No paid preferential matching.

**Unit economics (Proposed, needed before pilot pricing):** Estimate the cost per coordinated date (staff time from Section 6, verification and screening fees, support) and confirm that intended pricing covers it at pilot scale. Check app-store rules on which purchases must use in-app payment: a digital membership and an in-person coordination service may be treated differently.

## 10. Open decisions before implementation or pilot

- Marriage-only positioning versus all serious long-term relationships.
- Launch geography, audience and community recruitment (critical for match supply).
- Onboarding format.
- Confirmation or adjustment of proposed stage windows (Section 2.1), retry expiry and resume rules (Section 3).
- Sign-off on the sealed-reveal amendment to the first-date visibility rule (Section 2, step 4).
- Member screening approach and disclosures; venue policy; escalation staffing (Section 7.1).
- Sensitive-filter policy, including race/ethnicity (Section 4).
- Verification provider, privacy/legal requirements, data retention and incident procedures.
- Hosting, repository ownership/name, mobile account ownership, budget and monetization.
- Date logistics, who pays, cancellations, refunds and admin capacity.
- Final design system and brand assets.

## 11. Changes to confirmed rules requiring sign-off

These proposals modify or clarify confirmed rules and should not be implemented until approved:

1. **Question count:** "exactly three" changed to "up to three", with an agreed way to end the exchange early (resolves conflict between Sections 2 and 5 of the original).
2. **First-date visibility:** a positive confirmation is still visible, but only through a simultaneous sealed reveal.
3. **Second Chance notices:** recipients who are actively matched are not notified unless they opt in.
4. **Relationship mode:** either member can exit alone.

## 12. Instructions for Codex or Claude

Read this blueprint before implementation. Treat confirmed product rules as requirements; treat proposed technology, weights, items marked **(Proposed)** and operational details as provisional, and do not implement Section 11 changes until approved. Begin with Phase 0 and Phase 1 only: establish the repository, architecture, schema, authentication/authorization and automated tests. Record design decisions and unresolved issues in `docs/`. Do not deploy production services, add real users or claim app-store readiness without explicit approval and verification. Keep the web and mobile clients aligned through shared backend contracts. Report tests actually run and outstanding risks at each stage.

## 13. Revision log

**December 9, 2026 — gap review revision.** Added: match acceptance step; waiting state; stage timeouts and withdrawal semantics (2.1, 2.2); love-letter content screening; sealed decision reveal; venue recognition and anti-substitution; reveal scope and revocation; unilateral relationship-mode exit; feedback categories and safety routing; Second Chance notice, expiry and resume rules; gender/orientation and sensitive-filter policy; allocation and fairness (4.1); date safety protocol (7.1); privacy and deletion rules (7.2); scam prevention (7.3); staff safeguards and capacity planning; outcome measurement and unit economics. Resolved the "exactly three" vs "maximum three" inconsistency pending sign-off (Section 11).
