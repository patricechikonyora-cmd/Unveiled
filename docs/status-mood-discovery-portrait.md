# Implementation report: mood colors, Adaptive Discovery, My Portrait

Branch: `feature/mood-colors-adaptive-discovery`. It is stacked on `feature/pulse-and-lifecycle`, which is stacked on `feature/handoff-redesign`.
Spec: `CLAUDE_INSTRUCTIONS.txt` (approved mood colors and personal Discovery development).
Visual reference: `Unveiled_Reference.html`. Its local question demo is replaced by the server engine described below.

Nothing has been deployed or submitted to an app store.

## What changed

### 1. Home and Pulse visuals

**Navigation, branding and heart**
- Navigation still has four tabs: Home, Explore, Journey, You.
- The logo reads `unveiled.` with no "by EverVow".
- The romantic heart is purple while waiting and ruby during any active romantic match. It returns to purple as soon as either member declines; browser tests cover a decline from each side.
- Pulse never changes the heart.

**Mood colors**
- There is one shared mood token map: `MOOD_COLORS` in `app.js`, with matching `.m-*` classes in `styles.css`.
- The waveform starts in lavender `#A478E0`. When a mood is chosen it glides to that mood's color over 0.9 s, using a registered CSS property on the root element so the change survives redraws. A signal travels along the wave continuously.
- The selected mood card gets a border and glow in its own color.
- Each available member has an initials ring in the color of **their** published mood, not the viewer's. A browser test checks this.
- Text labels stay next to every color.
- With reduced motion, the waveform stops animating and the color changes instantly.
- With "Everyone" selected, people in the same mood are listed first. Filters are unchanged.

**Publishing and expiry**
- A mood selection stays local until the member presses Share. A shared mood lasts two hours.
- Expired moods drop out of the available list on the server. On the viewer's screen, an expired mood resets the selection to purple.
- Pulse shows only first names, initials and moods: no photos, no profiles, and never Haven states.

**Pulse limits, now safe under concurrency**
- Sends go through `pulse_send_once()` under a row lock and support an `Idempotency-Key`.
- Tested: eight parallel sends from two devices, with a mood change in the middle, store exactly five messages in total. A retry returns the original message.
- Tested: two invitations accepted at the same moment create only one Moment.
- The pair-repeat rule uses a canonical unordered `pair_key`, protected by advisory locks.

**Unchanged from earlier rounds**
- Free match proposal with independent acceptance.
- Eligibility and must-haves are checked before any match is created.
- A declined romantic pair can never reconnect through Pulse.
- Name and age are shown only for romantic matches that came from Pulse. Ordinary introductions stay blind. There is no alias feature yet.
- Contact-detail filtering still allows ordinary numbers, dates and ages.
- Safety tools are free, and nothing changed about monetization.

### 2. Adaptive Discovery engine (`packages/discovery`)

**Question bank**
- There are 88 reviewed questions: 11 in each of the 8 rooms. That is 40 existing prompts plus 48 new ones: follow-ups, practical scenarios, reflections and exercises.
- Each question has a subtopic, a type, an answer schema, tags and room-specific answer options. A unit test rejects generic options such as "Yes" or "Maybe".
- **This is the start of the 100-per-room target, not 800 questions.** Content Studio is where the rest gets written and reviewed.

**Sessions**
- The suggested session is 10 questions. Answering one is fine, and so is going past ten.
- Each answer is saved as it is given. An open session resumes on any device.
- The suggested mix per ten is 4 new prompts, 3 follow-ups, 2 practical questions and 1 reflection, with fallbacks when a type runs out.
- Choice is seeded per session, so a reload shows the same question.
- Follow-ups appear only after their parent question is answered, and they quote the member's own answer.

**Skipping and repeats**
- Skipping has no penalty; the question is replaced at once and rests for 30 days.
- An answered question is never offered again automatically.
- Near-duplicates (similarity ≥ 0.80) of anything the member has answered are excluded, checked against their whole history across sessions and devices.

**How duplicates are detected**
- Similarity is lexical-semantic: normalised concepts with synonyms and stemming, plus character trigrams. Each question also has a canonical fingerprint.
- **It is not an embedding model, and detection is not perfect.** Items scoring 0.55–0.80 go to staff for review.
- The `SemanticIndex` interface is where an embedding service can be added later.

**Adaptive AI questions**
- Off unless the member opts in. The data use is explained in the app, and members can turn it off at any time.
- Questions are generated only when the reviewed questions run out, with at most 3 batches per member per day.
- Context is minimal: never free text, Haven, identity or match data. Member answers are passed to the model as data, never as instructions.
- Output is validated and screened, and any failure falls back honestly to a notice that new questions aren't available yet.
- The API key stays on the server.
- **The real provider has not been called in this environment**, because there was no key and no network. The integration is tested with a fake provider covering good output, failure and unsafe output.

### 3. My Portrait (`portrait.ts`)

**Building the portrait**
- Built from the member's own answers. It starts at the first answer; nothing is gated behind ten.
- Every insight links to the answers behind it ("Why am I seeing this?").
- Each insight is marked as either **in your own words** (self-report) or **a tentative reading**.

**Sections**
- The portrait has 12 sections, plus encouragement and changes over time.
- "Who you are becoming" needs answers in at least 3 rooms. Until then it says so instead of guessing.
- Empty sections say what would start them.
- Contradictions are shown openly under "Things that pull in different directions".

**Versions and milestones**
- Versions are stored only when the evidence changes. Earlier versions can still be opened.
- Milestones are 5/10/25/50/100/200 answers. They count effort only; there are no scores, labels or diagnoses.

**Feedback and corrections**
- Every insight has Fits me / Partly / Not quite. "Not quite" removes it from later versions.
- Answers can be edited or deleted from the answer history.
- The portrait can be refreshed or deleted.

**AI and costs**
- The portrait is built by rules from the reviewed bank's tags. **No AI calls are made for portraits**, so there is no per-report cost.
- An AI-written narrative could be added later behind the same consent switch; it isn't built.

**Disclaimer, notices and crisis handling**
- The exact disclaimer text appears on the Rooms page and on the portrait.
- At 5, 10, 25 answers and so on, a content-free in-app notice appears ("Something new in your reflections"). Nothing sensitive reaches the lock screen.
- **Crisis wording:** a note that suggests crisis shows a support card linking to Find support. The answer is flagged private and excluded from the portrait, sharing and AI context.
- **Bug found and fixed:** the first version missed phrases like "I want to end my life" and "can't go on" (curly apostrophe). It now catches them, with tests for both missed and over-flagged wording.

### 4. Data, privacy and administration

**Member data**
- Portraits are private. Sharing is item by item: only multiple-choice answers, never notes.
- Grants are specific to one connection and open only after the introduction is accepted. They are revoked when the match closes or the answer changes.
- Haven stays separate from Discovery, the portrait, AI context, Pulse and matchmaking, with tests at the database and browser level.
- **Export:** You → Your data → Download, as JSON.
- **Account deletion** needs the member's password. It closes any open match or Moment and cascades the member's data. Reports keep their rows but drop the reporter's details.

**Content Studio**
- Fields for type, subtopic and follow-up parent.
- Statuses: draft → in review → published → retired, with versions kept.
- A "Similar questions" check is shown on save and on demand.
- Safety flags block publishing until they are explicitly cleared.
- Engagement analytics are aggregate only, and groups smaller than 5 are hidden.
- There is no staff route to any member's answers or portrait; a test confirms these return 404.
- Audit logs record consent changes and content actions, never answer text.

**Retention**

| Data | Kept until | Notes |
|---|---|---|
| Discovery answers | Edited or deleted by the member, or account deletion | Cascades with the account |
| Discovery events and sessions | Account deletion | Shown/skipped history, needed to avoid repeats |
| Portrait versions and feedback | Member deletes them, or account deletion | |
| `ai_usage` | Account deletion | Counts and status only, no content |
| Generated questions | Same as authored content | `generated_for` is cleared when the member is deleted, then reviewed or retired |

**Retention gaps**
- A scheduled purge for very old event rows still needs a product decision.
- Encryption at rest depends on the hosting database and isn't configured here. Transport is HTTPS-only behind the documented proxy.

## Test results (this branch)

| Suite | Result |
|---|---|
| Typecheck (`tsc --noEmit`) | clean |
| Unit (`npm test`) | 58 / 58 pass |
| Database + API (`npm run test:db`) | 90 / 90 pass |
| Browser, Playwright (`npm run test:ui`) | 7 / 7 pass |

### New tests in this branch

| Area | Covered by | What is tested |
|---|---|---|
| Discovery sessions | `tests/db/api-discovery.test.ts` | Sessions of 10 that can run longer, skip and replace, resume on a second device, follow-up order, no repeats, bank exhaustion with an honest notice |
| Near-duplicates | `tests/db/api-discovery.test.ts` | A near-duplicate published by an editor is withheld |
| Adaptive questions | `tests/db/api-discovery.test.ts` | Consent required, AI failure, unsafe output rejected, minimal context, revocation |
| My Portrait | `tests/db/api-discovery.test.ts` | Portraits at 1, 5, 10 and 25+ answers, evidence, gaps, Not quite, correction, deletion, versions |
| Privacy | `tests/db/api-discovery.test.ts` | Crisis exclusion, Haven isolation, staff cannot read portraits, analytics k≥5, studio duplicate and safety review, export and deletion |
| Pulse concurrency | `tests/db/api-pulse.test.ts` | Parallel sends, idempotent retries, two devices, a mood change mid-Moment, parallel accepts |
| Discovery engine | `tests/unit/discovery.test.ts` | Bank integrity, similarity, session mix, portrait evidence, crisis wording, screening of generated output |
| Typed client | `tests/unit/api-client.test.ts` | Idempotency header, Discovery routes |
| Browser | `tests/ui/journey.test.ts` | Mood colors and ring independence, four tabs, decline from either account, a Discovery session with resume, My Portrait |

## Live preview

- `apps/web/preview` runs the real member app against an in-browser stand-in backend.
- Discovery and the portrait use the same engine code as the server. The browser copies in `engine/` are generated by `node scripts/build-preview-engine.ts`.
- Adaptive AI questions are **not** simulated in the preview, and the preview says so when they would be needed.
- Nothing leaves the browser tab.

## Not done, or needs a decision

- The bank is 88 reviewed questions; the target is 800, and the rest needs editorial work in Content Studio.
- Production embeddings and real AI calls have not been verified.
- **Earlier Phase 2 items, unchanged and not newly verified here:**
  - Editable values and must-haves (exist).
  - International verified support directory (only partly populated; needs verified entries).
  - Native apps (the decision record exists in `docs/decisions/0005-native-apps.md`; the apps are not built).
