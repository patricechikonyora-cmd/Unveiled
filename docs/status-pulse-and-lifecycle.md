# Implementation report: lifecycle, Pulse, identity protection and production foundations

Branch: `feature/pulse-and-lifecycle`. It is stacked on `feature/handoff-redesign` (PR #1).
Visual and interaction reference: `docs/design/pulse-reference.html`, the owner-approved Pulse design.
Nothing has been deployed, and nothing has been submitted to an app store.

> The request referred to `CLAUDE_IMPLEMENTATION.md`, but that file was not part of the package received. Only the
> Pulse HTML arrived. The infrastructure work below follows the earlier handoff notes
> (`docs/design/handoff/CLAUDE_HANDOFF.md`) and this repository's existing conventions. Please send the file so the
> work can be checked against it.

## Priority 1: the romantic lifecycle

- **The heart follows the server's match state.**
  - With no active match, the heart is still and purple, with no glow, ripples or float.
  - From the introduction through every decision stage to the end of relationship mode, the heart glows ruby red.
    The Connect tab glows with it.
- **Any "no" ends the connection at once.** This covers *Not now*, *Decline* and *No* at every decision stage.
  - `decide()` was rewritten in migration 0011. One "no" closes the match for both members in the same transaction.
  - Both matchmaking slots are released, revealed-profile access is revoked and meeting codes are deleted.
  - Both members get a notification that carries no content.
  - No feedback is required.
- **Stale requests can't reopen anything.**
  - Closed matches refuse every action in the database (`_lock_for_participant`).
  - The app sends `x-match-id` with each action, and the API rejects any request aimed at a connection that is
    not the member's current one, returning `409 stale_match` or `404`.
  - The typed native client does the same.
- **Every screen and device stays in step.**
  - Each member has a state version (`account_versions`). Database triggers raise it whenever anything that member
    can see changes, and also emit `pg_notify`.
  - `GET /v1/me/events` streams the changes to every open app as Server-Sent Events.
  - The app redraws the current screen in place, keeping whatever the member was typing.
  - The browser test confirms that when one member taps *Not now*, the other member's open screen turns purple
    without a reload.

## Priority 2: Pulse

Pulse is reproduced from the reference: a My connection / Pulse switch, the mood hero with its wave, eight moods,
an optional status, a Same mood / Everyone filter, and "Available now" cards. It also includes:

- Private invitations that expire after two minutes.
- Mutual acceptance.
- A 30-minute timed Moment with conversation sparks.
- Extensions of 15 minutes that both members must agree to, at most two per Moment.
- "Finish our Moment", followed by an independent, private closing decision.
- Mutual outcomes and saved Moments.
- Conversation controls: leave, block, and report.

Pulse sits alongside matchmaking and does not replace it. Its limits are enforced in the database and the API:

- **Members:** only verified members can use Pulse, and only first names and moods are shown. Each member gets a
  public reference that changes every time they post a mood.
- **Limits:** a member can be in one live Moment at a time (unique index) and send 20 invitations a day.
- **Messages:**
  - Every message is screened for identity details before it is delivered.
  - Messages are hidden from both members once a Moment closes.
  - They are kept for 30 days so reports can be reviewed, then purged (`pulse_purge()`).
- **Safety access:** staff can read a conversation only if it was reported, and must give a reason. Every read is
  audited.
- **The romantic heart:** Pulse never changes it. If both members choose *romantic*, the API runs the same
  eligibility rules as matchmaking:
  - Both members are verified, not paused and not in a match.
  - They have never been matched before and neither has blocked the other.
  - They pass the reciprocal hard filters and the minimum compatibility score.

  Only then does it call `create_match`, which starts an ordinary introduction that both must still accept.
  If either member isn't eligible, the Moment is saved instead.
- **Privacy of choices:** only a result both members chose is ever revealed. A mix of "again" and "romantic"
  becomes "again", and any "leave" closes the Moment quietly.

## Priority 3: identity protection

`packages/validation/src/identity.ts` runs on the server before anything is stored or delivered.

- **It catches:**
  - phone numbers, including spelled out, with look-alike characters, in full-width digits, as keycap emoji, or
    split across two messages;
  - email addresses, including "at/dot" spellings, spaced-out letters and provider names;
  - links and domains;
  - social handles, and invitations to move to another platform;
  - street addresses, flats and apartments, PO boxes, US ZIP codes and UK postcodes.
- **It lets through** ages, dates, times, prices, counts, years and Bible references.
- **When it intercepts a message:**
  - The member gets a kind explanation they can act on, and their text stays in place so they can edit it.
  - Only a content-free counter is recorded. Five interceptions in a day raise one moderation alert.
- **Where it applies:** love letters, Pulse moods and messages, Second Chance notes and feedback notes.
- **After a mutual unveiling,** the two members can exchange contact details with each other only.
  Requests for money are still blocked.

## Priority 4 and Phase 2: production foundations

- **Editable values and must-haves:** `GET /v1/me/matching`. The edit screen opens with the member's saved
  answers, must-haves and age range already filled in.
- **Rotating Discovery content:**
  - Content now lives in the database (`content_items`, migration 0012), seeded with 40 reviewed questions
    (up from 24), 14 daily prompts, 8 prompts for the date, 4 Relationship Lab scenarios and support resources.
  - Each member sees questions in an order that changes daily and differs from person to person.
  - Retired questions keep the answers members already gave.
- **Content Studio** (staff portal; `content` and `admin` roles):
  - Staff can create drafts, edit, publish and retire content.
  - Inputs are validated.
  - A question's number of answers can't be changed once members have answered it.
  - The revision history is append-only, and every change is audited.
- **International support resources:** `GET /v1/support-resources?country=` works while signed out. It covers the
  US, Canada, the UK, Ireland, Australia, New Zealand and South Africa, falls back to findahelpline.com elsewhere,
  and staff can edit the list in the Content Studio. The numbers were checked in December 2026.
- **Native mobile foundations:**
  - `packages/api-client`: a typed client with bearer auth, the stale-match header and typed errors.
  - Device registration for push: `device_tokens` and `POST/DELETE /v1/me/devices`.
  - The plan is recorded in `docs/decisions/0005-native-apps.md` and `apps/mobile/README.md`.

## Update: Active Pulse reference

The owner approved `docs/design/active-pulse-reference.html` and made two decisions with it: the purple heart now
glows and gently beats while a member waits, and the Home dashboard is removed, with its daily discovery prompt and
Haven shortcut moved into Explore. Migration 0013 and the matching app changes cover:

- **Navigation:** four tabs: Home, Explore, Journey and You.
  - Home is a My connection / Pulse switch. It remembers the member's last choice and opens on Pulse by default.
  - A new connection always opens on Connect.
  - A member who is not yet verified sees their verification status on Connect.
- **Moment rules:**
  - A Moment lasts up to 15 minutes, with five messages each of up to 250 characters.
  - Moments can no longer be extended.
  - A member can have up to three Moments in any 24 hours.
  - There is no repeat Moment with the same member within 24 hours.
- **Closing a Moment:**
  - A member can propose a match during the conversation or at the end, or choose to leave it here.
  - Proposing ends the conversation for both, and the other member decides privately.
  - Saved Moments have been removed.
- **Rule from a closed connection:** two people who have ever had a romantic connection never meet again in Pulse.
  Second Chance is the only way back.
- **Introductions from Pulse:** an introduction that began in Pulse shows the other person's first name and age,
  which the reference also shows. Ordinary introductions still reveal nothing.
- **Pulse wave:** the wave now has a light that travels along it, and the Pulse tab label pulses gently.

## Tests

| Suite | Result |
|---|---|
| Typecheck (`tsc`) | clean |
| Unit (domain, validation, identity protection, auth, matching, API client) | 51/51 |
| Database and API (workflow, dates, Second Chance, Explore, Pulse, lifecycle sync, Content Studio, support resources) | 83/83 |
| Browser (sign-up; full journey to messages; Explore and Haven; live lifecycle close; Pulse end to end; Content Studio) | 6/6 |

## Outstanding production blockers

1. **`CLAUDE_IMPLEMENTATION.md` was not received.** The work needs checking against it.
2. **Database driver.** The API talks to PostgreSQL through `psql` (dev/test only). Production needs a pooled
   driver (`pg`). The live stream should use `LISTEN account_changed`, which is already emitted, instead of
   polling every 1.5 s.
3. **Scaling live updates.** Server-Sent Events across several API instances need sticky routing or a shared
   pub/sub. Load testing has not been done.
4. **Push notifications.** Sending needs APNs and FCM credentials, plus Apple and Google developer accounts.
5. **Native apps.**
   - Scaffolding the Expo project needs npm access, which this build environment blocks.
   - Store listings, privacy labels, age rating and owner approval are also needed before any submission.
6. **Identity provider.** Verification is still marked by hand in the staff portal. A provider (e.g. Persona or
   Onfido) is needed.
7. **Identity screening is pattern-based.** It is a strong first line but not perfect. Production should add
   human review of the interception alerts and, ideally, a contextual or ML classifier. Content in other
   languages is not covered.
8. **Haven encryption.** Haven entries are protected by access rules, not by separate encryption at rest.
   Field-level encryption with a managed key (KMS) is recommended.
9. **Jobs.** These need a scheduler: matching, stage expiry, date processing, Second Chance processing,
   `pulse_tick` and the 30-day `pulse_purge`.
10. **Review before launch.**
    - Crisis resources need re-checking on a schedule.
    - A clinician should review the Haven copy.
    - Legal review is needed for the terms, privacy policy and data retention, including Pulse messages being kept
      for 30 days.
11. **Hosting.** Staging hosting, TLS, backups, monitoring and alerting are not set up yet. Nothing is deployed.
