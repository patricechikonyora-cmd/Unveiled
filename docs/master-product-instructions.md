# UNVEILED BY EVERVOW — MASTER PRODUCT DEVELOPMENT INSTRUCTIONS

## 1. Project vision

We are developing **Unveiled by EverVow**, a premium, intentional matchmaking and relationship platform that fundamentally differs from conventional dating applications.

Our philosophy is:

**No swiping. No superficial judgments. Just intentional connections.**

We are not building another Tinder or Bumble. We want people to connect through values, personality, emotional compatibility, faith, purpose and shared relationship intentions before discovering each other's physical appearance.

The platform should support the entire relationship journey, from being single to meeting someone, developing a relationship, getting engaged and eventually getting married through EverVow Weddings.

## 2. Development approach

Build this as a scalable, production-oriented platform that will eventually support:

- Responsive web application.
- Progressive Web Application (PWA).
- Native iOS application.
- Native Android application.
- EverVow administrative portal.

All interfaces must share the same backend, database, authentication, business logic and matching engine.

Use a modular architecture and maintain a GitHub repository containing the source code, documentation, database migrations, automated tests and deployment instructions.

Before writing new code, inspect the existing repository, if available. Do not unnecessarily replace functioning components.

Recommended technology stack:

- Next.js and TypeScript for web.
- React Native with Expo for mobile.
- PostgreSQL for the database.
- Secure backend APIs.
- Shared TypeScript packages for validation, business rules and matching logic.
- Role-based access control.

Evaluate these technologies against the existing repository before making final architectural decisions.

## 3. Fundamental operating rules

These rules are mandatory:

1. All users must be at least 18 years old.
2. Only one active match per person at a time.
3. No public member profiles.
4. No browsing other singles.
5. No swiping through people.
6. No public attractiveness or popularity scores.
7. No unrestricted messaging before the unveiling.
8. Mutual consent is required at every relationship stage.
9. Users can withdraw at any time.
10. Safety, privacy and dignity must take priority over engagement metrics.
11. No fake matches, fabricated activity or misleading notifications.
12. No paid preferential matchmaking.

## 4. Registration and onboarding

Create a beautiful, conversational onboarding experience that does not feel like completing a long administrative form.

Collect relevant information about:

- Identity and age.
- Location.
- Relationship intentions.
- Faith and personal beliefs.
- Personality.
- Communication style.
- Emotional readiness.
- Career aspirations.
- Family values.
- Financial attitudes.
- Lifestyle.
- Marriage intentions.
- Future plans.
- Preferred partner characteristics.
- Non-negotiable requirements.
- Flexible preferences.

Users should distinguish between strict requirements and preferences they are willing to reconsider.

Include identity verification, consent management and relationship readiness assessments.

Profiles and photographs must remain private until the appropriate relationship stage.

## 5. Intelligent matching engine

Create a two-way compatibility engine that evaluates whether both individuals satisfy each other's requirements.

First apply mandatory non-negotiable filters.

Then evaluate compatibility using the following provisional weights:

- Core values: 30%.
- Future alignment: 30%.
- Emotional and personality compatibility: 25%.
- Lifestyle compatibility: 15%.

Make the weights configurable rather than hard-coded.

Do not display numerical compatibility scores to members.

Instead, explain why two people have been matched using meaningful, privacy-preserving explanations.

Prevent simultaneous active matches using database-level safeguards, not merely frontend restrictions.

## 6. The Waiting Room — essential launch feature

A major challenge with our concept is that users cannot browse other people's profiles while awaiting a match.

Therefore, build a complete interactive experience called **The Waiting Room**.

This must not feel like an empty dashboard, a loading screen or a collection of boring articles.

It should provide genuine value to people while they are waiting to be matched.

### 6.1 Discover Yourself

Create interactive question cards that users can explore through gestures, transitions and meaningful responses.

Examples:

- What makes you feel genuinely loved?
- How do you handle disagreements?
- What does commitment mean to you?
- Would you relocate for the right relationship?
- How important is faith in your relationship?
- What does financial responsibility mean to you?
- What are your relationship non-negotiables?

Allow users to skip questions, save private reflections and revisit their responses.

With explicit permission, relevant answers may improve matchmaking.

### 6.2 Relationship Lab

Build interactive relationship scenarios.

Present realistic situations involving:

- Communication.
- Trust.
- Financial disagreements.
- Family expectations.
- Marriage.
- Boundaries.
- Conflict resolution.
- Emotional support.
- Long-distance relationships.

Allow users to choose responses and receive thoughtful educational feedback without labeling them as good or bad partners.

### 6.3 Letters to My Future Partner

Create a private digital journal where users can write letters to their future partner.

Include:

- Beautiful digital stationery.
- Envelope-opening animations.
- Private saved letters.
- Dates and milestones.
- Optional reminders.
- Optional sharing with a future partner after mutual profile unveiling.

Never automatically share private letters.

### 6.4 Conversation Room

Create meaningful community polls and relationship questions.

Examples:

- Should married couples combine their finances?
- Can a long-distance relationship succeed?
- What matters most when choosing a life partner?
- How important is shared faith?

Users can participate and view aggregated community results.

Do not allow individual member discovery, public profiles, private contact or unrestricted anonymous messaging through this feature.

Protect participant privacy, including suppressing results when the response pool is too small.

### 6.5 Unveiled Stories

Create a beautifully presented collection of genuine relationship success stories.

Include:

- First-date experiences.
- Relationship milestones.
- Engagement announcements.
- Weddings.
- Lessons from couples.

Only publish authentic stories with explicit consent.

Never invent success stories for marketing purposes.

### 6.6 Matchmaking status

Clearly communicate:

- Whether matchmaking is active.
- Whether the user's profile is complete.
- Whether preferences are significantly limiting potential matches.
- Whether the user's geographical area has limited availability.
- Whether a previous connection has requested another opportunity.

Do not reveal other members' private information.

Do not promise a match within a specific time unless supported by actual operational data.

### 6.7 Second Chance

Allow users to revisit eligible past connections and express renewed interest, subject to the rematching rules described below.

### 6.8 Waiting Room design

Make the Waiting Room visually dynamic and emotionally engaging.

Include:

- Daily meaningful questions.
- Interactive cards.
- Soft animated purple gradients.
- Personal reflection journeys.
- Elegant transitions.
- Meaningful progress indicators.
- Fresh relationship scenarios.
- A personalized greeting.
- A clear matchmaking status.

Avoid addictive engagement mechanisms, leaderboards, endless scrolling and artificial urgency.

The purpose is not to keep people addicted to the application. It is to make their waiting period valuable.

## 7. The Introduction

When a suitable match is found, notify both individuals.

Present:

- A beautiful match announcement.
- A privacy-preserving explanation of why they were matched.
- Shared values and compatible intentions.
- Relevant conversation themes.
- An option to accept or decline the introduction.

Do not display names, photographs, contact information or identifying details.

## 8. The Love Letters

Once the introduction is mutually accepted, both individuals enter the Love Letters stage.

Each individual may ask exactly three questions.

The questions must be exchanged individually in a back-and-forth format.

Each person must have the opportunity to answer the other's questions.

Do not allow someone to submit three questions simultaneously or use this stage as unlimited messaging.

Build:

- Digital envelope animations.
- Beautiful letter-opening interactions.
- Optional meaningful question suggestions.
- Question counters.
- Response status indicators.
- Notifications.
- Content moderation.
- Protection against premature contact-information sharing.
- Reasonable response windows.
- Respectful closure for inactive connections.

Once both parties complete the three-question process, invite them to decide whether they want to meet.

## 9. First-date decision

Each person can choose:

- Yes, I would like to meet.
- No, I do not wish to continue.

When one person confirms, the other should be able to see that their match has expressed interest.

However, there must be no pressure to reciprocate.

When someone declines, request constructive feedback explaining their decision.

Moderate feedback before sharing it.

Allow users to withdraw privately without providing feedback when they feel unsafe or uncomfortable.

## 10. The Blind Date

When both parties agree to meet, EverVow facilitates the first date.

Collect both individuals' preferences:

- Preferred dates.
- Available times.
- Location.
- Activity.
- Budget.
- Accessibility requirements.
- Dietary requirements, where applicable.

Possible experiences include:

- Coffee and conversation.
- Dinner.
- Lunch.
- Picnic.
- Museum visit.
- Other suitable public activities.

Create an administrative scheduling workflow with confirmation, rescheduling, cancellation and notifications.

Include private safety check-ins and reporting.

Do not disclose private residential addresses or personal contact information without appropriate consent.

## 11. Post-date experience

While both individuals are still together, they may optionally receive meaningful conversation prompts and date activities.

These activities should be brief, enjoyable and designed to encourage real conversation rather than keeping them on their phones.

After the date, collect private feedback independently.

Ask whether they would like to meet again.

Provide a respectful explanation when one person declines, subject to moderation and safety exceptions.

## 12. The Unveiling

Only after both individuals confirm that they want to meet again should their profiles be mutually unlocked.

Create an emotionally engaging reveal experience using elegant animations.

They can then:

- View each other's profiles.
- See authorized photographs.
- Communicate directly.
- Exchange contact details voluntarily.
- Arrange subsequent dates.
- Mutually enter relationship mode.

The backend must enforce these access restrictions. Hiding information visually is not sufficient.

## 13. Second Chance and rematching

Maintain a private history of eligible past connections.

Allow either individual to express renewed interest in:

- A previous match.
- A declined first date.
- A declined second date.

If the other person is currently matched, display a respectful message explaining that they are unavailable.

Notify the recipient discreetly that a previous connection has expressed renewed interest.

Allow the recipient to accept or decline when available.

Requirements:

- Both individuals must be available before reconnecting.
- Both must provide consent.
- No messaging while a rematch request is pending.
- No persistent or repeated unwanted requests.
- Blocked connections must remain ineligible.
- Safety reports require administrative review before any eligible reopening.

Determine the appropriate restart stage based on where the previous connection ended.

Never automatically reveal private information through a rematch request.

## 14. Relationship mode and Ever After

After mutual unveiling, allow both individuals to enter relationship mode.

Pause further matchmaking while this mode is active.

Provide optional:

- Relationship check-ins.
- Meaningful conversation prompts.
- Anniversary reminders.
- Relationship milestones.
- Engagement records.
- Private photographs.
- Shared memories.

If the relationship leads to marriage, allow both partners to confirm the milestone.

With their consent, connect them to EverVow Weddings for:

- Wedding websites.
- Digital invitations.
- RSVP management.
- Wedding planning.
- Relationship stories.
- Relevant wedding services.

Build this integration so the transition feels like a natural continuation of their journey.

## 15. Administrative portal

Build a separate, professional administrative portal for EverVow.

Include:

- Member management.
- Identity verification.
- Match monitoring.
- Matchmaking configuration.
- Content moderation.
- Feedback moderation.
- Blind-date coordination.
- Safety incident management.
- Second Chance management.
- Waiting Room content management.
- Relationship milestone tracking.
- Notifications.
- Operational analytics.
- Audit logs.
- Staff roles and permissions.

Administrators must not have unrestricted access to private journals, correspondence or sensitive information.

Implement least-privilege permissions and log sensitive administrative actions.

## 16. Visual design direction

The visual identity must be **purple**, not burgundy or red.

Use a sophisticated combination of:

- Deep royal purple.
- Rich plum.
- Lavender.
- Lilac.
- Violet gradients.
- Soft ivory.
- Subtle champagne highlights.

The design must feel romantic, premium, intimate, youthful and modern.

Avoid:

- Generic dating-app templates.
- Flat, boring dashboards.
- Excessive text.
- Generic stock photographs.
- Overcrowded layouts.
- Excessive hearts everywhere.
- Artificial-looking decorations.
- Repetitive cards on every screen.

Use:

- Elegant typography.
- Meaningful animations.
- Subtle three-dimensional effects.
- Interactive visual storytelling.
- Animated envelopes.
- Soft glowing elements.
- Gesture-based interactions.
- Beautiful empty states.
- Smooth screen transitions.
- Thoughtfully designed onboarding.
- Responsive mobile-first layouts.
- Accessible contrast and reduced-motion support.

Every page should have personality and emotional significance.

The application should feel like an unfolding love story rather than an administrative system.

## 17. App Store and Google Play readiness

Build with eventual Apple App Store and Google Play distribution in mind.

Review the current official publishing policies before implementation and again before submission.

Pay particular attention to:

- Dating application requirements.
- Age restrictions.
- Child safety standards.
- Identity verification.
- User-generated content moderation.
- Reporting and blocking.
- Account deletion.
- Privacy policies.
- Data retention.
- Payment and subscription requirements.
- Anonymous communication restrictions.
- Accessibility.
- Application performance.

Our structured, verified matchmaking experience must not become unrestricted anonymous or random chat.

Do not assume store approval is guaranteed.

## 18. Security and data architecture

Create appropriate database structures for:

- Users.
- Private profiles.
- Preferences.
- Compatibility assessments.
- Identity verification records.
- Matching queues.
- Matches.
- Love-letter questions.
- Love-letter responses.
- Consent decisions.
- Feedback.
- Dates.
- Date confirmations.
- Rematch requests.
- Relationship records.
- Milestones.
- Private journals.
- Waiting Room activities.
- Community polls.
- Notifications.
- Reports.
- Blocks.
- Administrative roles.
- Audit logs.

Use secure authentication, encryption, server-side authorization, input validation, rate limiting and appropriate data retention.

Implement explicit state machines for relationship workflows.

Prevent unauthorized profile access, simultaneous matches and invalid state transitions through backend enforcement.

Use fictional data during development. Never insert real people's private information into test environments.

## 19. Success metrics

Do not optimize primarily for screen time or daily usage.

Measure:

- Quality of introductions.
- Completed love-letter exchanges.
- Mutually accepted dates.
- Successfully completed dates.
- Mutual second-date decisions.
- Relationship formation.
- User satisfaction.
- Engagements and weddings.
- Safety incidents.
- Matchmaking fairness and waiting times.

Our success is measured by meaningful relationships, not endless platform engagement.

## 20. Implementation instructions

Before building the complete application:

1. Inspect the existing repository and identify what is already implemented.
2. Create or update the master product specification.
3. Produce the proposed architecture and repository structure.
4. Define the database schema and relationship state machines.
5. Document security, privacy and authorization requirements.
6. Establish a phased engineering roadmap.
7. Identify technical dependencies and unresolved product decisions.
8. Build the core infrastructure.
9. Implement the primary relationship workflows.
10. Build the Waiting Room and its interactive experiences.
11. Develop the administrative portal.
12. Build and refine the premium purple user interfaces.
13. Write automated tests for critical rules.
14. Prepare deployment and mobile application documentation.

Do not attempt to implement every feature superficially in one iteration.

Build strong foundations and implement complete, working vertical slices.

Do not create buttons that do nothing, pretend integrations are functioning or describe unfinished features as completed.

Make sensible technical decisions, document assumptions and identify genuine blockers.

At the end of every development phase, report:

- What was implemented.
- What files were created or modified.
- What tests were executed.
- What is working.
- What remains incomplete.
- Any architectural or security concerns.
- Recommended next development phase.

Start by examining the repository and creating the foundational architecture and development plan. Then proceed with implementation.

**Project name:** Unveiled by EverVow

**Product owner:** Resolve Strategies

**Core principle:** One intentional connection at a time.

**Brand promise:** Love, beyond the obvious.