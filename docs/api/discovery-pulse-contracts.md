# API contracts: mood colors, Adaptive Discovery, My Portrait, Pulse sending

All routes need a signed-in member (cookie on web, `Authorization: Bearer` on native) unless marked staff.
Errors are `{ error, message }`. Typed client: `packages/api-client/src/index.ts`.
The routes live in `apps/api/src/discovery-routes.ts`, `pulse-routes.ts` and `content-routes.ts`.

## Pulse

### `GET /v1/me/pulse`

This route is unchanged. `people[].mood` is each member's **published** mood. Clients colour each member's ring from it, never from the viewer's own selection.

### `POST /v1/me/pulse/moments/:id/messages`

- **Header:** `Idempotency-Key: <8–80 chars of A–Z a–z 0–9 _ ->` (optional but recommended).
- **Body:** `{ body }` (at most 250 characters, screened for contact details).
- **Responses:**
  - `201 { id }` when the message is stored.
  - `200 { id, replayed: true }` when the same member resends with the same key. The message is not counted again.
  - `409` when the five-message limit is reached or the Moment has ended.
  - `422 identity_protected` when contact details were found. The message is not delivered.
- **Server rules:** enforced in `pulse_send_once()` under a row lock on the Moment, so parallel sends from several devices can't exceed five.

### Rules unchanged from the Active Pulse update

- At most 15 minutes per Moment.
- One active Moment per member.
- At most three Moments per rolling 24 hours.
- The same pair can't meet again within 24 hours, tracked by the canonical unordered `pair_key`.
- No saved Moments and no extensions.

### Mood colors (client-side token map)

| Mood | Color |
|---|---|
| Happy | `#EAB83D` |
| Reflective | `#A478E0` |
| Talkative | `#438DE1` |
| Hopeful | `#45B981` |
| Relaxed | `#C89265` |
| Inspired | `#EB79B3` |
| Playful | `#F28A49` |
| Curious | `#42BFC4` |

Until a mood is selected, the default color is `#A478E0`.

## Discovery

### `GET /v1/me/discovery`

```json
{ "disclaimer": "…",
  "consent": { "ai": false, "since": null },
  "rooms": [{ "id": "emotional", "name": "Emotional World", "tagline": "…", "answered": 3, "fresh": 8 }],
  "openSessions": [{ "id": "uuid", "room": "emotional", "answered": 3, "target": 10 }],
  "totalAnswered": 3 }
```

`fresh` is the number of questions this member can still be offered in the room.

### `PUT /v1/me/discovery/consent`

- **Body:** `{ ai: boolean }`
- **Response:** `{ ai }`
- **Behaviour:** turning consent off withdraws generated questions for this member that haven't been reviewed (`status in_review` → `retired`). The change is written to the audit log.

### `POST /v1/me/discovery/sessions`

- **Body:** `{ room: RoomId | "all", target?: number }` (target defaults to 10, the suggested size).
- **Responses:** `201` with a new **Session**, or `200` with the member's open session in that room (resume).

### `GET /v1/me/discovery/sessions/:id`

- **Response:** a **Session**. The member can only read their own sessions.

**Session:**

```json
{ "id": "uuid", "room": "money", "roomName": "Money & Partnership", "target": 10,
  "answered": 4, "skipped": 1, "suggestedComplete": false, "ended": false,
  "question": { "key": "money.fu_manage", "text": "You said “…”. What would…?", "qtype": "followup",
                "schema": "choice_text", "choices": ["…"], "allowNote": true, "noteRequired": false },
  "notice": null }
```

- `question` is `null` when nothing new is available.
- In that case `notice` explains why. It never repeats an answered question.

### `POST /v1/me/discovery/sessions/:id/answer`

- **Body:** `{ key, choice?: number|null, note?: string ≤1000 }`. `key` must match the current question.
- **Responses:**
  - `200 { insight, choice, support, next }`
  - `409 stale_question` when the key isn't the current question.
  - `422` when neither a choice nor a note was given.
- **When the note suggests crisis:** `support` is `true` and `insight` is `null`. The answer is stored privately and kept out of the portrait, sharing and AI context.

### `POST /v1/me/discovery/sessions/:id/skip`

- **Body:** `{ key }`
- **Response:** the next **Session**.
- **Behaviour:** no penalty. A skipped question isn't offered again for 30 days.

### `POST /v1/me/discovery/sessions/:id/end`

- **Response:** `{ ended: true }`. Answers are already saved one by one.

### `GET /v1/me/discovery/history`

- **Response:** `{ answers: [{ key, room, roomName, question, choices, choice, note, answeredAt, private }] }`

### `PUT /v1/me/discovery/answers/:key`

- **Body:** `{ choice?, note? }`. This is an explicit edit by the member.

### `DELETE /v1/me/discovery/answers/:key`

- Deletes one answer.

### `DELETE /v1/me/discovery`

- Deletes all answers, sessions and share grants.

## My Portrait

### `GET /v1/me/portrait`

```json
{ "portrait": Portrait, "version": 3, "createdAt": "…", "fresh": true, "lastAnswerAt": "…",
  "versions": [{ "version": 3, "createdAt": "…", "answers": 10 }] }
```

A new version is stored only when the evidence changes: answers, edits, deletions or feedback.

**Portrait:**

- **Counts:** `answerCount`, `byRoom`, `roomsCovered`.
- **`milestone`:** `{ reached, next }`, from 5/10/25/50/100/200 answers. These mark engagement, not confidence.
- **`sections`:** each is `{ id, title, insights[], gap? }`.
- **Insight:** `{ key, text, basis: "self_report" | "tentative", evidence: [{ key, question, answer }], feedback? }`.
- **Other fields:** `tensions` (contradictions, shown openly), `encouragement`, `changes { added, removed }`, `disclaimer`.

### Other portrait routes

| Route | Body | Response or effect |
|---|---|---|
| `POST /v1/me/portrait/regenerate` | none | `{ …, message }`. No new version without new evidence. |
| `GET /v1/me/portrait/versions/:n` | none | `{ version, createdAt, portrait }` |
| `PUT /v1/me/portrait/feedback` | `{ insightKey, verdict: "fits" \| "partly" \| "not_quite", note? }` | `not_quite` removes the insight from later versions. |
| `DELETE /v1/me/portrait` | none | Deletes stored versions and feedback. Answers are kept. |

## Sharing, export and deletion

### `GET /v1/me/discovery/sharing`

- **Response:** `{ canShare, recipient, items: [{ key, question, answer, shared }] }`.
- Only multiple-choice answers are listed. Written notes and crisis-flagged answers never appear.

### `PUT /v1/me/discovery/sharing`

- **Body:** `{ keys: string[] }`.
- **Behaviour:** grants are specific to the current match and only allowed after the introduction is accepted (`409` before that). Keys that aren't in the list are revoked.
- **Revoked automatically** when the match closes or the answer changes.

### `DELETE /v1/me/discovery/sharing`

- Revokes all grants for the current match.

### `GET /v1/me/match/discovery`

- Returns what the other member chose to share with **you**.

### `GET /v1/me/export`

- Returns all of the member's own data as JSON.

### `DELETE /v1/me`

- **Body:** `{ password }`.
- **Behaviour:** closes any open match or Moment, deletes the account, and clears the session cookie.

## Content Studio (staff with `content:edit` / `content:publish`)

### `POST /v1/staff/content`

- **Body:** `{ kind: "discovery_question", room, qtype, subtopic?, dependsOn?, body: { text, choices[], insight, tags? } }`
- **Response:** `{ id, key, status: "draft", nearDuplicates }`.
- **Validation:** a follow-up must contain `{answer}` and depend on an existing question.

### Other Content Studio routes

| Route | Body | Effect |
|---|---|---|
| `POST /v1/staff/content/:id/status` | `{ status: draft \| in_review \| published \| retired, safetyCleared? }` | Publishing a safety-flagged item needs `safetyCleared: true`. |
| `GET /v1/staff/content/:id/duplicates` | none | `{ nearDuplicates: [{ id, key, text, status, similarity }] }` |
| `POST /v1/staff/content/:id/safety` | `{ note }` | Flags the item for safety review. |
| `GET /v1/staff/content/analytics` | none | `{ minimumGroup: 5, questions: [{ key, room, text, shown, answered, skipped }] }`. Counts are distinct members; anything under 5 is `null`. |

There is no staff route to members' portraits or answers.

## AI provider (server-side only)

- **Setup:** `ANTHROPIC_API_KEY` enables `AnthropicDiscoveryAI`. The model is set by `DISCOVERY_MODEL`, default `claude-haiku-5-5`. Without the key, adaptive generation is off and members are told that new questions aren't available yet.
- **What the provider receives:** room id and name, subtopics, up to 5 recent multiple-choice question/answer pairs from that member, the texts to avoid, and a count.
- **What it never receives:** written notes, Haven entries, letters, names, contact details, match data or crisis-flagged answers.
- **Screening:** output goes through `screenGenerated()`, which checks shape, generic options, sensitive/clinical/identity/injection terms, contact details and near-duplicates.
- **Storage:** accepted items are stored as `in_review` and shown only to the member they were generated for until staff publish them. Near-matches go to staff as drafts.
- **Limits:** 3 generation batches per member per day. Every call is logged in `ai_usage` without any content.
