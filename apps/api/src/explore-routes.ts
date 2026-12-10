// Explore, The Haven, pausing matchmaking and messages after the unveiling.
//
// Privacy rules for this module:
//  - Nothing here is readable by staff. There are deliberately no /v1/staff routes for these tables.
//  - Private text (reflections, letters, Haven entries, messages) is never logged or audited by content.
//  - Haven entries are never joined with discovery, matching or notifications.

import { POLLS, POLL_MIN_RESPONSES, WRITING_KINDS, HAVEN_KINDS } from '../../../packages/domain/src/index.ts';
import { discoveryFor } from './content-routes.ts';
import { hasMoneyRequest, MONEY_MESSAGE } from '../../../packages/validation/src/index.ts';
import type { RouteHelpers, Handler } from './route-types.ts';
import { HttpError } from './route-types.ts';

const UUID = /^[0-9a-f-]{36}$/;
const FAR_FUTURE = 'infinity';

function text(v: unknown, field: string, max: number): string {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(422, 'validation_failed', `Please write your ${field}.`);
  if (v.length > max) throw new HttpError(422, 'validation_failed', `Please keep your ${field} under ${max} characters.`);
  return v.trim();
}

export function exploreRoutes(h: RouteHelpers): Record<string, Handler> {
  const { q, requireActor, requireMatch, send } = h;

  return {
    // ---- Matchmaking pause (member's own choice) ----

    'GET /v1/me/matching/status': async (ctx) => {
      const a = await requireActor(ctx);
      const [row] = await q<{ paused_until: string | null; status: string }>(
        `SELECT matching_paused_until AS paused_until, status FROM accounts WHERE id = $1`, [a.accountId]);
      const pausedByYou = row?.paused_until === FAR_FUTURE;
      const coolingOff = !pausedByYou && row?.paused_until !== null && row?.paused_until !== undefined && new Date(row.paused_until) > h.now();
      send(ctx.res, 200, { paused: pausedByYou || coolingOff || row?.status === 'paused', pausedByYou, coolingOffUntil: coolingOff ? row!.paused_until : null });
    },

    'POST /v1/me/matching/pause': async (ctx) => {
      const a = await requireActor(ctx);
      await q(`UPDATE accounts SET matching_paused_until = 'infinity' WHERE id = $1 AND status IN ('active', 'paused', 'pending_verification') RETURNING id`, [a.accountId]);
      send(ctx.res, 200, { paused: true });
    },

    // ---- Discovery Rooms ----

    'GET /v1/me/discovery': async (ctx) => {
      const a = await requireActor(ctx);
      const rooms = await discoveryFor(h, a.accountId);
      const known = new Set(rooms.flatMap((r) => r.questions.map((x) => x.key)));
      const answers = await q<{ question_key: string; choice: number; shared: boolean }>(
        `SELECT question_key, choice, shared FROM discovery_answers WHERE account_id = $1 ORDER BY answered_at`, [a.accountId]);
      const [s] = await q<{ share_with_match: boolean }>(`SELECT share_with_match FROM discovery_settings WHERE account_id = $1`, [a.accountId]);
      send(ctx.res, 200, {
        rooms,
        answers: answers.filter((x) => known.has(x.question_key)).map((x) => ({ questionKey: x.question_key, choice: x.choice, shared: x.shared })),
        shareWithMatch: s?.share_with_match ?? false,
      });
    },

    'PUT /v1/me/discovery/answers/:key': async (ctx) => {
      const a = await requireActor(ctx);
      const [row] = await q<{ key: string; body: { choices: string[]; insight: string } }>(
        `SELECT key, body FROM content_items WHERE kind = 'discovery_question' AND status = 'published' AND key = $1`, [ctx.params['key'] ?? '']);
      if (!row) throw new HttpError(404, 'not_found', 'That question does not exist.');
      const choice = Number(ctx.body['choice']);
      if (!Number.isInteger(choice) || choice < 0 || choice >= row.body.choices.length) {
        throw new HttpError(422, 'validation_failed', 'Choose one of the answers.');
      }
      // Changing an answer un-shares it, so a member never shares something they have not reviewed.
      await q(`INSERT INTO discovery_answers (account_id, question_key, choice) VALUES ($1, $2, $3)
               ON CONFLICT (account_id, question_key) DO UPDATE
                 SET choice = EXCLUDED.choice, answered_at = now(),
                     shared = discovery_answers.shared AND discovery_answers.choice = EXCLUDED.choice
               RETURNING question_key`, [a.accountId, row.key, choice]);
      send(ctx.res, 200, { saved: true, insight: row.body.insight });
    },

    'DELETE /v1/me/discovery/answers/:key': async (ctx) => {
      const a = await requireActor(ctx);
      await q(`DELETE FROM discovery_answers WHERE account_id = $1 AND question_key = $2 RETURNING question_key`, [a.accountId, ctx.params['key']]);
      send(ctx.res, 200, { deleted: true });
    },

    /** Replace sharing choices as a whole: which answers, and whether sharing is on at all. */
    'PUT /v1/me/discovery/sharing': async (ctx) => {
      const a = await requireActor(ctx);
      const keys = Array.isArray(ctx.body['shared']) ? ctx.body['shared'].filter((k): k is string => typeof k === 'string' && /^[a-z0-9_.]{2,60}$/.test(k)) : [];
      const on = ctx.body['shareWithMatch'] === true;
      await q(`UPDATE discovery_answers SET shared = (question_key = ANY($2::text[])) WHERE account_id = $1 RETURNING question_key`,
        [a.accountId, `{${keys.join(',')}}`]);
      await q(`INSERT INTO discovery_settings (account_id, share_with_match) VALUES ($1, $2)
               ON CONFLICT (account_id) DO UPDATE SET share_with_match = EXCLUDED.share_with_match, updated_at = now()
               RETURNING account_id`, [a.accountId, on]);
      send(ctx.res, 200, { saved: true });
    },

    /** What your match chose to share — only after you have both accepted the introduction. */
    'GET /v1/me/match/discovery': async (ctx) => {
      const { match } = await requireMatch(ctx);
      if (match.stage === 'offered') {
        send(ctx.res, 200, { available: false, shared: [] });
        return;
      }
      const rows = await q<{ text: string; choices: string[]; choice: number; room: string }>(
        `SELECT c.body ->> 'text' AS text, ARRAY(SELECT jsonb_array_elements_text(c.body -> 'choices')) AS choices, d.choice, r.name AS room
           FROM discovery_answers d
           JOIN discovery_settings s ON s.account_id = d.account_id AND s.share_with_match
           JOIN content_items c ON c.kind = 'discovery_question' AND c.key = d.question_key
           JOIN discovery_rooms r ON r.id = c.room
          WHERE d.account_id = $1 AND d.shared ORDER BY r.sort_order, c.sort_order`, [match.other_id]);
      send(ctx.res, 200, {
        available: true,
        shared: rows.flatMap((r) => (r.choices[r.choice] ? [{ room: r.room, question: r.text, answer: r.choices[r.choice] }] : [])),
      });
    },

    // ---- Editable values and must-haves (read back what the member saved) ----

    'GET /v1/me/matching': async (ctx) => {
      const a = await requireActor(ctx);
      const [prefs] = await q<{ age_min: number; age_max: number }>(`SELECT age_min, age_max FROM match_preferences WHERE account_id = $1`, [a.accountId]);
      const attributes = await q<{ key: string; value: string }>(`SELECT key, value FROM member_attributes WHERE account_id = $1`, [a.accountId]);
      const nonNeg = await q<{ key: string; value: string[] }>(`SELECT key, value FROM non_negotiables WHERE account_id = $1`, [a.accountId]);
      const answers = await q<{ question_key: string; dimension: string; value: number; importance: number }>(
        `SELECT question_key, dimension, value, importance FROM compatibility_answers WHERE account_id = $1`, [a.accountId]);
      send(ctx.res, 200, {
        ageMin: prefs?.age_min ?? null, ageMax: prefs?.age_max ?? null,
        attributes: Object.fromEntries(attributes.map((x) => [x.key, x.value])),
        nonNegotiables: Object.fromEntries(nonNeg.map((x) => [x.key, x.value])),
        answers: answers.map((x) => ({ questionKey: x.question_key, dimension: x.dimension, value: Number(x.value), importance: Number(x.importance) })),
      });
    },

    // ---- Private writing (daily reflection, letters to a future partner) ----

    'GET /v1/me/writings': async (ctx) => {
      const a = await requireActor(ctx);
      const rows = await q<{ id: string; kind: string; prompt: string | null; body: string; created_at: string }>(
        `SELECT id, kind, prompt, body, created_at FROM private_writings WHERE account_id = $1 ORDER BY created_at DESC LIMIT 200`, [a.accountId]);
      send(ctx.res, 200, { writings: rows.map((r) => ({ id: r.id, kind: r.kind, prompt: r.prompt, body: r.body, createdAt: r.created_at })) });
    },

    'POST /v1/me/writings': async (ctx) => {
      const a = await requireActor(ctx);
      const kind = String(ctx.body['kind']);
      if (!(WRITING_KINDS as readonly string[]).includes(kind)) throw new HttpError(422, 'validation_failed', 'Unknown kind of writing.');
      const body = text(ctx.body['body'], 'words', 5000);
      const prompt = typeof ctx.body['prompt'] === 'string' ? ctx.body['prompt'].slice(0, 300) : null;
      const [row] = await q<{ id: string }>(`INSERT INTO private_writings (account_id, kind, prompt, body) VALUES ($1, $2, $3, $4) RETURNING id`,
        [a.accountId, kind, prompt, body]);
      send(ctx.res, 201, { id: row!.id });
    },

    'DELETE /v1/me/writings/:id': async (ctx) => {
      const a = await requireActor(ctx);
      if (!UUID.test(ctx.params['id'] ?? '')) throw new HttpError(404, 'not_found', 'Not found.');
      await q(`DELETE FROM private_writings WHERE id = $1 AND account_id = $2 RETURNING id`, [ctx.params['id'], a.accountId]);
      send(ctx.res, 200, { deleted: true });
    },

    // ---- The Haven ----

    'GET /v1/me/haven/entries': async (ctx) => {
      const a = await requireActor(ctx);
      const rows = await q<{ id: string; kind: string; prompt: string | null; body: string; created_at: string }>(
        `SELECT id, kind, prompt, body, created_at FROM haven_entries WHERE account_id = $1 ORDER BY created_at DESC LIMIT 500`, [a.accountId]);
      send(ctx.res, 200, { entries: rows.map((r) => ({ id: r.id, kind: r.kind, prompt: r.prompt, body: r.body, createdAt: r.created_at })) });
    },

    'POST /v1/me/haven/entries': async (ctx) => {
      const a = await requireActor(ctx);
      const kind = String(ctx.body['kind']);
      if (!(HAVEN_KINDS as readonly string[]).includes(kind)) throw new HttpError(422, 'validation_failed', 'Unknown kind of entry.');
      const body = text(ctx.body['body'], 'words', 5000);
      const prompt = typeof ctx.body['prompt'] === 'string' ? ctx.body['prompt'].slice(0, 300) : null;
      const [row] = await q<{ id: string }>(`INSERT INTO haven_entries (account_id, kind, prompt, body) VALUES ($1, $2, $3, $4) RETURNING id`,
        [a.accountId, kind, prompt, body]);
      send(ctx.res, 201, { id: row!.id });
    },

    'DELETE /v1/me/haven/entries/:id': async (ctx) => {
      const a = await requireActor(ctx);
      if (!UUID.test(ctx.params['id'] ?? '')) throw new HttpError(404, 'not_found', 'Not found.');
      await q(`DELETE FROM haven_entries WHERE id = $1 AND account_id = $2 RETURNING id`, [ctx.params['id'], a.accountId]);
      send(ctx.res, 200, { deleted: true });
    },

    'DELETE /v1/me/haven/entries': async (ctx) => {
      const a = await requireActor(ctx);
      await q(`DELETE FROM haven_entries WHERE account_id = $1 RETURNING id`, [a.accountId]);
      send(ctx.res, 200, { deleted: true });
    },

    // ---- Conversation Room ----

    'GET /v1/me/polls/:key': async (ctx) => {
      const a = await requireActor(ctx);
      const poll = POLLS[ctx.params['key'] ?? ''];
      if (!poll) throw new HttpError(404, 'not_found', 'Not found.');
      const [mine] = await q<{ choice: number }>(`SELECT choice FROM poll_responses WHERE account_id = $1 AND poll_key = $2`, [a.accountId, ctx.params['key']]);
      const counts = await q<{ choice: number; n: string }>(`SELECT choice, count(*) AS n FROM poll_responses WHERE poll_key = $1 GROUP BY choice`, [ctx.params['key']]);
      const total = counts.reduce((s, c) => s + Number(c.n), 0);
      send(ctx.res, 200, {
        question: poll.question, choices: poll.choices, yourChoice: mine?.choice ?? null,
        // Results only once enough members have answered, so no one can be identified. No counts below that.
        results: mine && total >= POLL_MIN_RESPONSES
          ? poll.choices.map((_, i) => Math.round((Number(counts.find((c) => Number(c.choice) === i)?.n ?? 0) / total) * 100))
          : null,
      });
    },

    'PUT /v1/me/polls/:key': async (ctx) => {
      const a = await requireActor(ctx);
      const poll = POLLS[ctx.params['key'] ?? ''];
      if (!poll) throw new HttpError(404, 'not_found', 'Not found.');
      const choice = Number(ctx.body['choice']);
      if (!Number.isInteger(choice) || choice < 0 || choice >= poll.choices.length) throw new HttpError(422, 'validation_failed', 'Choose one of the answers.');
      await q(`INSERT INTO poll_responses (account_id, poll_key, choice) VALUES ($1, $2, $3)
               ON CONFLICT (account_id, poll_key) DO UPDATE SET choice = EXCLUDED.choice, answered_at = now() RETURNING poll_key`,
        [a.accountId, ctx.params['key'], choice]);
      send(ctx.res, 200, { saved: true });
    },

    // ---- Messages after the unveiling ----

    'GET /v1/me/match/messages': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      if (!['unveiled', 'relationship'].includes(match.stage)) throw new HttpError(403, 'locked', 'Messages open after you are both unveiled.');
      const rows = await q<{ id: string; mine: boolean; body: string; created_at: string }>(
        `SELECT id, sender_id = $2 AS mine, body, created_at FROM messages WHERE match_id = $1 ORDER BY created_at LIMIT 500`,
        [match.match_id, actor.accountId]);
      send(ctx.res, 200, { messages: rows.map((r) => ({ id: r.id, from: r.mine ? 'you' : 'them', body: r.body, sentAt: r.created_at })) });
    },

    'POST /v1/me/match/messages': async (ctx) => {
      const actor = await requireActor(ctx);
      const body = text(ctx.body['body'], 'message', 2000);
      // After a mutual unveiling, these two members may exchange contact details voluntarily — only with each
      // other (send_message checks both grants). Money requests are still blocked.
      if (hasMoneyRequest(body)) throw new HttpError(422, 'screened', MONEY_MESSAGE);
      const [row] = await q<{ send_message: string }>(`SELECT send_message($1, $2)`, [actor.accountId, body]);
      send(ctx.res, 201, { id: row!.send_message });
    },
  };
}
