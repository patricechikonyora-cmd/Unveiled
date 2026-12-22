# Status: handoff redesign (feature/handoff-redesign)

The member app now follows the approved handoff design (`docs/design/handoff/`). Owner decisions for this
change: rebuild to match the handoff; the heart is purple while waiting and turns ruby red once matched;
deliver on a branch through a pull request.

## What changed

**Member app (apps/web/public)** — rebuilt to the handoff layout:
- Light ivory app with the `unveiled.` wordmark, a notifications bell with unread badge, and a profile button.
- Five tabs: Home, Connect, Explore, Journey, You. Connect glows ruby red while you have an active connection.
- Home: greeting, matchmaking hero (purple heart → ruby-red beating heart when matched), The Haven shortcut,
  a daily discovery prompt, the Explore carousel and the Discovery Report.
- Connect: every stage restyled — introduction, love letters (sealed-envelope moment for each new letter,
  suggested questions, drafts), shall-we-meet, date planning (activity, availability, budget, accessibility,
  dietary needs), the confirmed date (meeting words, a question for two, private check-ins, help button),
  a private post-date reflection, the unveiling, messages, and relationship mode with milestones and
  EverVow Weddings.
- Explore: eight Discovery Rooms (24 reviewed questions) with insights, the Discovery Report, granular
  sharing with a separate consent switch, the daily reflection, Future Letters, Relationship Lab, the
  Conversation Room and an honest empty Stories page.
- The Haven: six feelings with three-step guided reflections, breathing, grounding, letters never sent,
  a private journal with delete and delete-all, reaching a trusted person, and crisis resources
  (local emergency number, 988 in the US, findahelpline.com elsewhere). No paywall, no fake live support.
- Journey: the eight-milestone timeline driven by the real stage and confirmed milestones.
- You: profile, sharing, matchmaking (pause/resume, edit profile), privacy and safety, past connections,
  notifications (each deep-links to the right screen), sign out (clears local drafts).

**API and database**
- Migration `0010_explore_haven_messages.sql`: discovery answers and sharing settings, private writing,
  Haven entries (owner-only, hard delete), anonymous polls, messages after the unveiling with a
  `send_message` function that requires both members to be unveiled to each other.
- `apps/api/src/explore-routes.ts`: discovery, sharing, the match's shared answers (only after both accept),
  private writing, Haven, polls (results hidden below 20 responses), pause/resume status, messages.
- There are deliberately no staff routes for Haven, private writing or discovery.

## Tests
- Typecheck clean. Unit 43/43. Database and API 76/76, including new tests for sharing consent,
  Haven isolation and deletion, poll anonymity, pause/resume and message gating.
- Browser 3/3: sign-up, the two-member journey through the real screens to messages, and Explore/Haven.
  Screenshots at 320, 390 and 430 px wide are written to `tests/ui/screenshots/`.

## Known gaps (not done in this change)
- Discovery uses the 24 reviewed sample questions; rotating banks and contextual lessons are not built.
- The values questionnaire and must-haves cannot be edited after onboarding yet (the profile can).
- Drafts are kept in the browser on this device until sent or until sign-out.
- Crisis resources are US plus an international directory; country-specific lists are not built.
- Haven entries are protected by access rules, not by separate encryption at rest.
- No pixel-level visual regression against the reference; comparison is by screenshot review.
- Admin content management for Explore, native iOS/Android apps and staging deployment are not started.
