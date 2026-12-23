// Adaptive Discovery, My Portrait, recipient-specific sharing, data export and account deletion.
//
// Privacy rules for this module:
//  - Answers, notes and portraits are private to the member. No staff route reads them.
//  - Nothing here writes answer text to audit logs, analytics or AI usage logs.
//  - Haven tables are never read here, and never sent to AI.
//  - Free text that suggests a crisis is stored privately, answered with support resources, and excluded from
//    portraits, sharing and AI.
//  - AI is used only with explicit, revocable consent, and only to propose new questions.

import {
  nextQuestion, eligible, buildPortrait, toRecord, isCrisisText, screenGenerated, DISCLAIMER, ROOM_NAMES, ROOM_IDS, MILESTONES,
  type BankItem, type HistoryEntry, type Portrait, type DiscoveryAI, type AnswerRecord,
} from '../../../packages/discovery/src/index.ts';
import { verifyPassword } from '../../../packages/auth/src/index.ts';
import type { RouteHelpers, Handler, Ctx } from './route-types.ts';
import { HttpError } from './route-types.ts';

const UUID = /^[0-9a-f-]{36}$/;
const KEY = /^[a-z0-9_.]{2,60}$/;

interface ItemRow { key: string; room: string; subtopic: string | null; qtype: string | null; depends_on: string | null; version: number;
  body: { text: string; choices: string[]; tags?: string[][]; insight: string; schema?: string } }

const toItem = (r: ItemRow): BankItem => ({
  key: r.key, room: r.room, subtopic: r.subtopic ?? 'general', qtype: (r.qtype ?? 'prompt') as BankItem['qtype'],
  schema: (r.body.schema ?? 'choice_text') as BankItem['schema'], text: r.body.text,
  choices: r.body.choices.map((label, i) => ({ label, ...(r.body.tags?.[i]?.length ? { tags: r.body.tags[i] } : {}) })),
  insight: r.body.insight, version: Number(r.version), ...(r.depends_on ? { dependsOn: r.depends_on } : {}),
});

export function discoveryRoutes(h: RouteHelpers & { ai?: DiscoveryAI | undefined }): Record<string, Handler> {
  const { q, requireActor, send } = h;

  /** Published items, plus items generated for this member that passed automated screening. */
  async function pool(accountId: string, includeRetired = false): Promise<BankItem[]> {
    const rows = await q<ItemRow>(
      `SELECT key, room, subtopic, qtype, depends_on, version, body FROM content_items
        WHERE kind = 'discovery_question'
          AND (status = 'published' OR (status = 'in_review' AND origin = 'generated' AND generated_for = $1)
               OR ($2 AND status = 'retired'))`, [accountId, includeRetired]);
    return rows.map(toItem);
  }

  /** Everything this member has seen, answered or skipped — across sessions and devices. */
  async function history(accountId: string): Promise<HistoryEntry[]> {
    const rows = await q<{ question_key: string; shown_text: string | null; answered_at: string | null; skipped_at: string | null; choice: number | null; choices: string[] | null }>(
      `SELECT e.question_key, max(e.shown_text) AS shown_text,
              max(e.created_at) FILTER (WHERE e.event = 'answered') AS answered_at,
              max(e.created_at) FILTER (WHERE e.event = 'skipped') AS skipped_at,
              max(a.choice) AS choice,
              (SELECT ARRAY(SELECT jsonb_array_elements_text(c.body -> 'choices')) FROM content_items c
                WHERE c.kind = 'discovery_question' AND c.key = e.question_key) AS choices
         FROM discovery_events e
         LEFT JOIN discovery_answers a ON a.account_id = e.account_id AND a.question_key = e.question_key
        WHERE e.account_id = $1 GROUP BY e.question_key`, [accountId]);
    return rows.map((r) => ({ key: r.question_key, text: r.shown_text ?? '', answeredAt: r.answered_at, skippedAt: r.skipped_at,
      answerLabel: r.choice !== null && r.choices ? r.choices[Number(r.choice)] ?? null : null }));
  }

  async function consented(accountId: string): Promise<boolean> {
    const [s] = await q<{ ai_consent: boolean }>(`SELECT ai_consent FROM discovery_settings WHERE account_id = $1`, [accountId]);
    return Boolean(s?.ai_consent);
  }

  /** Asks the AI for fresh questions when this member's eligible bank in a room has run out. Never recycles. */
  async function topUp(accountId: string, room: string, items: BankItem[], hist: HistoryEntry[]): Promise<'generated' | 'unavailable' | 'no_consent'> {
    if (!(await consented(accountId))) return 'no_consent';
    if (!h.ai || room === 'all') return 'unavailable';
    const [recent] = await q<{ n: string }>(
      `SELECT count(*) AS n FROM ai_usage WHERE account_id = $1 AND purpose = 'generate_questions' AND created_at > now() - interval '1 day'`, [accountId]);
    if (Number(recent?.n ?? 0) >= 3) return 'unavailable'; // cost control: three batches a day per member
    const answered = await q<{ question: string; answer: string }>(
      `SELECT coalesce(a.shown_text, c.body ->> 'text') AS question, (c.body -> 'choices') ->> a.choice AS answer
         FROM discovery_answers a JOIN content_items c ON c.kind = 'discovery_question' AND c.key = a.question_key
        WHERE a.account_id = $1 AND c.room = $2 AND a.choice IS NOT NULL AND NOT a.crisis
        ORDER BY a.answered_at DESC LIMIT 5`, [accountId, room]);
    const req = {
      room, roomName: ROOM_NAMES[room] ?? room, count: 6,
      subtopics: [...new Set(items.filter((i) => i.room === room).map((i) => i.subtopic))],
      recentAnswers: answered.map((a) => ({ question: a.question, answer: a.answer })), // multiple-choice only; never notes
      avoid: [...hist.map((x) => x.text).filter(Boolean), ...items.filter((i) => i.room === room).map((i) => i.text)],
    };
    let screened;
    try {
      const raw = await h.ai.generateQuestions(req);
      screened = screenGenerated(raw, req, { keyPrefix: `${room}.ai${Date.now().toString(36)}`, bankTexts: items.map((i) => i.text) });
    } catch {
      await q(`INSERT INTO ai_usage (account_id, purpose, provider, ok) VALUES ($1, 'generate_questions', $2, false) RETURNING id`, [accountId, h.ai.name]);
      return 'unavailable';
    }
    for (const [list, status, note] of [[screened.accepted, 'in_review', null], [screened.review, 'draft', 'Near-duplicate of an existing question — needs review.']] as const) {
      for (const it of list) {
        await q(`INSERT INTO content_items (kind, key, room, body, status, subtopic, qtype, origin, generated_for, safety_note, published_at, sort_order)
                 VALUES ('discovery_question', $1, $2, $3::jsonb, $4, $5, $6, 'generated', $7, $8, NULL, 2000)
                 ON CONFLICT (kind, key) DO NOTHING RETURNING id`,
        [it.key, room, JSON.stringify({ text: it.text, choices: it.choices.map((c) => c.label), insight: it.insight, schema: it.schema }),
          status, it.subtopic, it.qtype, accountId, note]);
      }
    }
    await q(`INSERT INTO ai_usage (account_id, purpose, provider, ok, accepted, rejected) VALUES ($1, 'generate_questions', $2, true, $3, $4) RETURNING id`,
      [accountId, h.ai.name, screened.accepted.length, screened.rejected.length + screened.review.length]);
    return screened.accepted.length ? 'generated' : 'unavailable';
  }

  async function sessionFor(ctx: Ctx, id: string) {
    const actor = await requireActor(ctx);
    if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Session not found.');
    const [s] = await q<{ id: string; room: string; target: number; seed: string; served: string[]; current_key: string | null; current_text: string | null;
      answered: number; skipped: number; ended_at: string | null }>(
      `SELECT id, room, target, seed, served, current_key, current_text, answered, skipped, ended_at FROM discovery_sessions WHERE id = $1 AND account_id = $2`,
      [id, actor.accountId]);
    if (!s) throw new HttpError(404, 'not_found', 'Session not found.');
    return { actor, s };
  }

  /** Returns the session's current question, choosing (and recording) a new one when needed. */
  async function view(accountId: string, sessionId: string) {
    const [s] = await q<{ id: string; room: string; target: number; seed: string; served: string[]; current_key: string | null; current_text: string | null;
      answered: number; skipped: number; ended_at: string | null }>(
      `SELECT id, room, target, seed, served, current_key, current_text, answered, skipped, ended_at FROM discovery_sessions WHERE id = $1`, [sessionId]);
    const items = await pool(accountId);
    let hist = await history(accountId);
    let current = s!.current_key ? items.find((i) => i.key === s!.current_key) : undefined;
    let text = s!.current_text;
    let notice: string | null = null;
    if (current && hist.some((x) => x.key === current!.key && x.answeredAt)) current = undefined; // answered on another device
    if (!current && !s!.ended_at) {
      const input = { pool: items, history: hist, room: s!.room, position: Number(s!.answered) + Number(s!.skipped), servedThisSession: s!.served, seed: s!.seed };
      let next = nextQuestion(input);
      if (!next) {
        const outcome = await topUp(accountId, s!.room, items, hist);
        if (outcome === 'generated') {
          hist = await history(accountId);
          next = nextQuestion({ ...input, pool: await pool(accountId), history: hist });
        }
        notice = next ? null : outcome === 'no_consent'
          ? 'You have explored every reviewed question here for now. New questions are added regularly — or you can turn on adaptive questions.'
          : 'New questions are not available yet. We never repeat ones you have answered; please check back soon.';
      }
      if (next) {
        current = next.item; text = next.text;
        await q(`UPDATE discovery_sessions SET current_key = $2, current_text = $3, served = array_append(served, $2), updated_at = now() WHERE id = $1 RETURNING id`,
          [sessionId, current.key, text]);
        await q(`INSERT INTO discovery_events (account_id, question_key, event, session_id, shown_text) VALUES ($1, $2, 'shown', $3, $4) RETURNING id`,
          [accountId, current.key, sessionId, text]);
      }
    }
    const done = Number(s!.answered);
    return {
      id: s!.id, room: s!.room, roomName: s!.room === 'all' ? 'All rooms' : ROOM_NAMES[s!.room], target: Number(s!.target),
      answered: done, skipped: Number(s!.skipped), suggestedComplete: done >= Number(s!.target), ended: Boolean(s!.ended_at),
      question: current ? {
        key: current.key, text, qtype: current.qtype, schema: current.schema, choices: current.choices.map((c) => c.label),
        allowNote: current.schema !== 'choice' , noteRequired: current.schema === 'text',
      } : null,
      notice,
    };
  }

  async function records(accountId: string): Promise<AnswerRecord[]> {
    const items = new Map((await pool(accountId, true)).map((i) => [i.key, i]));
    const rows = await q<{ question_key: string; choice: number | null; note: string | null; answered_at: string; shown_text: string | null; crisis: boolean }>(
      `SELECT question_key, choice, note, answered_at, shown_text, crisis FROM discovery_answers WHERE account_id = $1 ORDER BY answered_at`, [accountId]);
    return rows.filter((r) => !r.crisis).flatMap((r) => {
      const meta = items.get(r.question_key);
      const rec = toRecord({ key: r.question_key, choice: r.choice === null ? null : Number(r.choice), note: r.note, answeredAt: r.answered_at, shownText: r.shown_text },
        meta ? { room: meta.room, subtopic: meta.subtopic, qtype: meta.qtype, text: meta.text, choices: meta.choices } : undefined);
      return rec ? [rec] : [];
    });
  }

  async function feedbackMap(accountId: string): Promise<Record<string, string>> {
    const rows = await q<{ insight_key: string; verdict: string }>(`SELECT insight_key, verdict FROM portrait_feedback WHERE account_id = $1`, [accountId]);
    return Object.fromEntries(rows.map((r) => [r.insight_key, r.verdict]));
  }

  /** Builds a new version only when there is meaningful new evidence (or the member asks). */
  async function currentPortrait(accountId: string, firstName: string, force = false): Promise<{ portrait: Portrait; version: number; createdAt: string; fresh: boolean }> {
    const recs = await records(accountId);
    const fb = await feedbackMap(accountId);
    const [last] = await q<{ version: number; state_hash: string; content: Portrait; created_at: string }>(
      `SELECT version, state_hash, content, created_at FROM portrait_versions WHERE account_id = $1 ORDER BY version DESC LIMIT 1`, [accountId]);
    const built = buildPortrait(recs, { firstName, feedback: fb, previous: last?.content ?? null });
    if (last && last.state_hash === built.stateHash && !force) return { portrait: last.content, version: Number(last.version), createdAt: last.created_at, fresh: false };
    if (last && last.state_hash === built.stateHash) return { portrait: last.content, version: Number(last.version), createdAt: last.created_at, fresh: false };
    const version = (last ? Number(last.version) : 0) + 1;
    const [row] = await q<{ created_at: string }>(
      `INSERT INTO portrait_versions (account_id, version, state_hash, content) VALUES ($1, $2, $3, $4::jsonb) RETURNING created_at`,
      [accountId, version, built.stateHash, JSON.stringify(built)]);
    return { portrait: built, version, createdAt: row!.created_at, fresh: true };
  }

  async function firstName(accountId: string): Promise<string> {
    const [p] = await q<{ first_name: string }>(`SELECT first_name FROM profiles WHERE account_id = $1`, [accountId]);
    return p?.first_name ?? '';
  }

  return {
    // ---- Rooms and consent ----

    'GET /v1/me/discovery': async (ctx) => {
      const a = await requireActor(ctx);
      const items = await pool(a.accountId);
      const hist = await history(a.accountId);
      const counts = await q<{ room: string; n: string }>(
        `SELECT c.room, count(*) AS n FROM discovery_answers d JOIN content_items c ON c.kind = 'discovery_question' AND c.key = d.question_key
          WHERE d.account_id = $1 GROUP BY c.room`, [a.accountId]);
      const open = await q<{ id: string; room: string; answered: number; target: number }>(
        `SELECT id, room, answered, target FROM discovery_sessions WHERE account_id = $1 AND ended_at IS NULL`, [a.accountId]);
      const [s] = await q<{ ai_consent: boolean; ai_consented_at: string | null }>(`SELECT ai_consent, ai_consented_at FROM discovery_settings WHERE account_id = $1`, [a.accountId]);
      const rooms = await q<{ id: string; name: string; tagline: string }>(`SELECT id, name, tagline FROM discovery_rooms ORDER BY sort_order`);
      send(ctx.res, 200, {
        disclaimer: DISCLAIMER,
        consent: { ai: Boolean(s?.ai_consent), since: s?.ai_consented_at ?? null },
        rooms: rooms.map((r) => ({ ...r, answered: Number(counts.find((c) => c.room === r.id)?.n ?? 0),
          fresh: eligible({ pool: items, history: hist, room: r.id, servedThisSession: [] }).length })),
        openSessions: open.map((o) => ({ id: o.id, room: o.room, answered: Number(o.answered), target: Number(o.target) })),
        totalAnswered: counts.reduce((t, c) => t + Number(c.n), 0),
      });
    },

    'PUT /v1/me/discovery/consent': async (ctx) => {
      const a = await requireActor(ctx);
      const on = ctx.body['ai'] === true;
      await q(`INSERT INTO discovery_settings (account_id, ai_consent, ai_consented_at, ai_revoked_at) VALUES ($1, $2, CASE WHEN $2 THEN now() END, CASE WHEN $2 THEN NULL ELSE now() END)
               ON CONFLICT (account_id) DO UPDATE SET ai_consent = $2,
                 ai_consented_at = CASE WHEN $2 THEN now() ELSE discovery_settings.ai_consented_at END,
                 ai_revoked_at = CASE WHEN $2 THEN NULL ELSE now() END, updated_at = now()
               RETURNING account_id`, [a.accountId, on]);
      // Revoking also withdraws questions generated for this member that nobody has reviewed yet.
      if (!on) await q(`UPDATE content_items SET status = 'retired' WHERE origin = 'generated' AND generated_for = $1 AND status = 'in_review' RETURNING id`, [a.accountId]);
      await q(`INSERT INTO audit_events (actor_id, action, subject_type, subject_id, allowed) VALUES ($1, $2, 'discovery_consent', $1, true) RETURNING id`,
        [a.accountId, on ? 'discovery:ai_consent_granted' : 'discovery:ai_consent_revoked']);
      send(ctx.res, 200, { ai: on });
    },

    // ---- Sessions: suggested ten, any number, resumable on any device ----

    'POST /v1/me/discovery/sessions': async (ctx) => {
      const a = await requireActor(ctx);
      const room = String(ctx.body['room'] ?? 'all');
      if (room !== 'all' && !(ROOM_IDS as readonly string[]).includes(room)) throw new HttpError(422, 'validation_failed', 'Choose a room.');
      const target = Math.min(50, Math.max(1, Number(ctx.body['target'] ?? 10) || 10));
      const [open] = await q<{ id: string }>(`SELECT id FROM discovery_sessions WHERE account_id = $1 AND room = $2 AND ended_at IS NULL`, [a.accountId, room]);
      const id = open?.id ?? (await q<{ id: string }>(
        `INSERT INTO discovery_sessions (account_id, room, target) VALUES ($1, $2, $3)
         ON CONFLICT (account_id, room) WHERE ended_at IS NULL DO UPDATE SET updated_at = now() RETURNING id`, [a.accountId, room, target]))[0]!.id;
      send(ctx.res, open ? 200 : 201, await view(a.accountId, id));
    },

    'GET /v1/me/discovery/sessions/:id': async (ctx) => {
      const { actor, s } = await sessionFor(ctx, ctx.params['id']!);
      send(ctx.res, 200, await view(actor.accountId, s.id));
    },

    'POST /v1/me/discovery/sessions/:id/answer': async (ctx) => {
      const { actor, s } = await sessionFor(ctx, ctx.params['id']!);
      const key = String(ctx.body['key'] ?? '');
      if (s.ended_at) throw new HttpError(409, 'session_ended', 'This session has ended. Start a new one any time.');
      if (key !== s.current_key) throw new HttpError(409, 'stale_question', 'This question has changed. Your screen has been refreshed.');
      const item = (await pool(actor.accountId)).find((i) => i.key === key);
      if (!item) throw new HttpError(409, 'stale_question', 'This question is no longer available.');
      const rawChoice = ctx.body['choice'];
      const choice = rawChoice === null || rawChoice === undefined || rawChoice === '' ? null : Number(rawChoice);
      if (choice !== null && (!Number.isInteger(choice) || choice < 0 || choice >= item.choices.length)) throw new HttpError(422, 'validation_failed', 'Choose one of the answers.');
      const note = typeof ctx.body['note'] === 'string' && ctx.body['note'].trim() ? ctx.body['note'].trim().slice(0, 1000) : null;
      if (choice === null && !note) throw new HttpError(422, 'validation_failed', 'Choose an answer, write a few words, or skip.');
      if (item.schema === 'text' && !note && choice === null) throw new HttpError(422, 'validation_failed', 'Write a few words, or skip.');
      const crisis = isCrisisText(note);
      await q(`INSERT INTO discovery_answers (account_id, question_key, choice, note, shown_text, question_version, crisis)
               VALUES ($1, $2, $3, $4, $5, $6, $7)
               ON CONFLICT (account_id, question_key) DO UPDATE SET choice = EXCLUDED.choice, note = EXCLUDED.note, shown_text = EXCLUDED.shown_text,
                 question_version = EXCLUDED.question_version, crisis = EXCLUDED.crisis, answered_at = now(), updated_at = now()
               RETURNING question_key`, [actor.accountId, key, choice, note, s.current_text, item.version, crisis]);
      await q(`INSERT INTO discovery_events (account_id, question_key, event, session_id, shown_text) VALUES ($1, $2, 'answered', $3, $4) RETURNING id`,
        [actor.accountId, key, s.id, s.current_text]);
      await q(`UPDATE discovery_sessions SET answered = answered + 1, current_key = NULL, current_text = NULL, updated_at = now() WHERE id = $1 RETURNING id`, [s.id]);
      const [{ n } = { n: '0' }] = await q<{ n: string }>(`SELECT count(*) AS n FROM discovery_answers WHERE account_id = $1 AND NOT crisis`, [actor.accountId]);
      if ((MILESTONES as readonly number[]).includes(Number(n))) await q(`INSERT INTO notifications (account_id, kind) VALUES ($1, 'portrait_update') RETURNING id`, [actor.accountId]);
      send(ctx.res, 200, {
        insight: crisis ? null : item.insight,
        choice: choice === null ? null : item.choices[choice]!.label,
        support: crisis, // the app shows crisis resources; this answer stays private and out of the portrait
        next: await view(actor.accountId, s.id),
      });
    },

    'POST /v1/me/discovery/sessions/:id/skip': async (ctx) => {
      const { actor, s } = await sessionFor(ctx, ctx.params['id']!);
      const key = String(ctx.body['key'] ?? '');
      if (key !== s.current_key) throw new HttpError(409, 'stale_question', 'This question has changed. Your screen has been refreshed.');
      await q(`INSERT INTO discovery_events (account_id, question_key, event, session_id, shown_text) VALUES ($1, $2, 'skipped', $3, $4) RETURNING id`,
        [actor.accountId, key, s.id, s.current_text]);
      await q(`UPDATE discovery_sessions SET skipped = skipped + 1, current_key = NULL, current_text = NULL, updated_at = now() WHERE id = $1 RETURNING id`, [s.id]);
      send(ctx.res, 200, await view(actor.accountId, s.id));
    },

    'POST /v1/me/discovery/sessions/:id/end': async (ctx) => {
      const { s } = await sessionFor(ctx, ctx.params['id']!);
      await q(`UPDATE discovery_sessions SET ended_at = now(), current_key = NULL, current_text = NULL WHERE id = $1 RETURNING id`, [s.id]);
      send(ctx.res, 200, { ended: true });
    },

    // ---- Review and edit (explicit, member-initiated) ----

    'GET /v1/me/discovery/history': async (ctx) => {
      const a = await requireActor(ctx);
      const items = new Map((await pool(a.accountId, true)).map((i) => [i.key, i]));
      const rows = await q<{ question_key: string; choice: number | null; note: string | null; shown_text: string | null; answered_at: string; crisis: boolean }>(
        `SELECT question_key, choice, note, shown_text, answered_at, crisis FROM discovery_answers WHERE account_id = $1 ORDER BY answered_at DESC`, [a.accountId]);
      send(ctx.res, 200, { answers: rows.flatMap((r) => {
        const it = items.get(r.question_key);
        return it ? [{ key: r.question_key, room: it.room, roomName: ROOM_NAMES[it.room], question: r.shown_text ?? it.text, choices: it.choices.map((c) => c.label),
          choice: r.choice === null ? null : Number(r.choice), note: r.note, answeredAt: r.answered_at, private: r.crisis }] : [];
      }) });
    },

    'PUT /v1/me/discovery/answers/:key': async (ctx) => {
      const a = await requireActor(ctx);
      const key = ctx.params['key'] ?? '';
      if (!KEY.test(key)) throw new HttpError(404, 'not_found', 'Not found.');
      const item = (await pool(a.accountId, true)).find((i) => i.key === key);
      const [existing] = await q(`SELECT 1 FROM discovery_answers WHERE account_id = $1 AND question_key = $2`, [a.accountId, key]);
      if (!item || !existing) throw new HttpError(404, 'not_found', 'You have not answered that question.');
      const choice = ctx.body['choice'] === null || ctx.body['choice'] === undefined ? null : Number(ctx.body['choice']);
      if (choice !== null && (!Number.isInteger(choice) || choice < 0 || choice >= item.choices.length)) throw new HttpError(422, 'validation_failed', 'Choose one of the answers.');
      const note = typeof ctx.body['note'] === 'string' && ctx.body['note'].trim() ? ctx.body['note'].trim().slice(0, 1000) : null;
      if (choice === null && !note) throw new HttpError(422, 'validation_failed', 'Choose an answer or write a few words.');
      await q(`UPDATE discovery_answers SET choice = $3, note = $4, crisis = $5, updated_at = now() WHERE account_id = $1 AND question_key = $2 RETURNING question_key`,
        [a.accountId, key, choice, note, isCrisisText(note)]);
      await q(`INSERT INTO discovery_events (account_id, question_key, event) VALUES ($1, $2, 'edited') RETURNING id`, [a.accountId, key]);
      send(ctx.res, 200, { saved: true, support: isCrisisText(note) });
    },

    'DELETE /v1/me/discovery/answers/:key': async (ctx) => {
      const a = await requireActor(ctx);
      const key = ctx.params['key'] ?? '';
      await q(`DELETE FROM discovery_answers WHERE account_id = $1 AND question_key = $2 RETURNING question_key`, [a.accountId, key]);
      await q(`INSERT INTO discovery_events (account_id, question_key, event) VALUES ($1, $2, 'deleted') RETURNING id`, [a.accountId, key]);
      send(ctx.res, 200, { deleted: true });
    },

    /** Clear everything Discovery holds for this member (answers, history, sessions, portraits, feedback, shares). */
    'DELETE /v1/me/discovery': async (ctx) => {
      const a = await requireActor(ctx);
      for (const t of ['discovery_share_grants WHERE owner_id', 'discovery_answers WHERE account_id', 'discovery_events WHERE account_id',
        'discovery_sessions WHERE account_id', 'portrait_versions WHERE account_id', 'portrait_feedback WHERE account_id']) {
        await q(`DELETE FROM ${t} = $1 RETURNING 1`, [a.accountId]);
      }
      send(ctx.res, 200, { cleared: true });
    },

    // ---- My Portrait ----

    'GET /v1/me/portrait': async (ctx) => {
      const a = await requireActor(ctx);
      const cur = await currentPortrait(a.accountId, await firstName(a.accountId));
      const versions = await q<{ version: number; created_at: string; answers: number }>(
        `SELECT version, created_at, (content ->> 'answerCount')::int AS answers FROM portrait_versions WHERE account_id = $1 ORDER BY version DESC LIMIT 50`, [a.accountId]);
      const [last] = await q<{ answered_at: string }>(`SELECT max(updated_at) AS answered_at FROM discovery_answers WHERE account_id = $1`, [a.accountId]);
      send(ctx.res, 200, { ...cur, lastAnswerAt: last?.answered_at ?? null, versions: versions.map((v) => ({ version: Number(v.version), createdAt: v.created_at, answers: Number(v.answers) })) });
    },

    'POST /v1/me/portrait/regenerate': async (ctx) => {
      const a = await requireActor(ctx);
      const cur = await currentPortrait(a.accountId, await firstName(a.accountId), true);
      send(ctx.res, 200, { ...cur, message: cur.fresh ? 'Your portrait has been updated.' : 'Nothing new to add yet — your portrait already reflects everything you have shared.' });
    },

    'GET /v1/me/portrait/versions/:n': async (ctx) => {
      const a = await requireActor(ctx);
      const [v] = await q<{ version: number; content: Portrait; created_at: string }>(
        `SELECT version, content, created_at FROM portrait_versions WHERE account_id = $1 AND version = $2`, [a.accountId, Number(ctx.params['n'])]);
      if (!v) throw new HttpError(404, 'not_found', 'Version not found.');
      send(ctx.res, 200, { version: Number(v.version), createdAt: v.created_at, portrait: v.content });
    },

    'PUT /v1/me/portrait/feedback': async (ctx) => {
      const a = await requireActor(ctx);
      const key = String(ctx.body['insightKey'] ?? '');
      const verdict = String(ctx.body['verdict'] ?? '');
      if (!key || key.length > 200 || !['fits', 'partly', 'not_quite'].includes(verdict)) throw new HttpError(422, 'validation_failed', 'Choose Fits me, Partly or Not quite.');
      const note = typeof ctx.body['note'] === 'string' ? ctx.body['note'].slice(0, 500) : null;
      await q(`INSERT INTO portrait_feedback (account_id, insight_key, verdict, note) VALUES ($1, $2, $3, $4)
               ON CONFLICT (account_id, insight_key) DO UPDATE SET verdict = EXCLUDED.verdict, note = EXCLUDED.note, updated_at = now() RETURNING insight_key`,
        [a.accountId, key, verdict, note]);
      send(ctx.res, 200, { saved: true });
    },

    'DELETE /v1/me/portrait': async (ctx) => {
      const a = await requireActor(ctx);
      await q(`DELETE FROM portrait_versions WHERE account_id = $1 RETURNING 1`, [a.accountId]);
      await q(`DELETE FROM portrait_feedback WHERE account_id = $1 RETURNING 1`, [a.accountId]);
      send(ctx.res, 200, { deleted: true });
    },

    // ---- Sharing: item by item, with one specific connection ----

    'GET /v1/me/discovery/sharing': async (ctx) => {
      const a = await requireActor(ctx);
      const [m] = await q<{ match_id: string; stage: string }>(
        `SELECT m.id AS match_id, m.stage FROM match_participants p JOIN matches m ON m.id = p.match_id WHERE p.account_id = $1 AND p.is_active`, [a.accountId]);
      const canShare = Boolean(m && m.stage !== 'offered');
      const rows = await q<{ question_key: string; choice: number | null; shown_text: string | null; text: string; choices: string[]; granted: boolean }>(
        `SELECT d.question_key, d.choice, d.shown_text, c.body ->> 'text' AS text, ARRAY(SELECT jsonb_array_elements_text(c.body -> 'choices')) AS choices,
                EXISTS (SELECT 1 FROM discovery_share_grants g WHERE g.owner_id = d.account_id AND g.question_key = d.question_key
                         AND g.match_id = $2 AND g.revoked_at IS NULL) AS granted
           FROM discovery_answers d JOIN content_items c ON c.kind = 'discovery_question' AND c.key = d.question_key
          WHERE d.account_id = $1 AND NOT d.crisis AND d.choice IS NOT NULL ORDER BY d.answered_at`, [a.accountId, m?.match_id ?? null]);
      send(ctx.res, 200, {
        canShare, recipient: canShare ? 'your current connection' : null,
        items: rows.map((r) => ({ key: r.question_key, question: r.shown_text ?? r.text, answer: r.choices[Number(r.choice)], shared: Boolean(r.granted) })),
      });
    },

    'PUT /v1/me/discovery/sharing': async (ctx) => {
      const { actor, match } = await h.requireMatch(ctx);
      if (match.stage === 'offered') throw new HttpError(409, 'not_yet', 'You can choose what to share once you have both accepted the introduction.');
      const keys = Array.isArray(ctx.body['keys']) ? ctx.body['keys'].filter((k): k is string => typeof k === 'string' && KEY.test(k)) : [];
      // Only multiple-choice answers the member owns, never notes, never crisis-flagged answers.
      const own = new Set((await q<{ question_key: string }>(
        `SELECT question_key FROM discovery_answers WHERE account_id = $1 AND NOT crisis AND choice IS NOT NULL`, [actor.accountId])).map((r) => r.question_key));
      const approved = keys.filter((k) => own.has(k));
      await q(`UPDATE discovery_share_grants SET revoked_at = now() WHERE owner_id = $1 AND match_id = $2 AND revoked_at IS NULL
                 AND NOT (question_key = ANY($3::text[])) RETURNING 1`, [actor.accountId, match.match_id, `{${approved.join(',')}}`]);
      for (const k of approved) {
        await q(`INSERT INTO discovery_share_grants (owner_id, match_id, question_key) VALUES ($1, $2, $3)
                 ON CONFLICT (owner_id, match_id, question_key) DO UPDATE SET revoked_at = NULL, granted_at = now() RETURNING 1`, [actor.accountId, match.match_id, k]);
      }
      send(ctx.res, 200, { shared: approved.length });
    },

    'DELETE /v1/me/discovery/sharing': async (ctx) => {
      const a = await requireActor(ctx);
      await q(`UPDATE discovery_share_grants SET revoked_at = now() WHERE owner_id = $1 AND revoked_at IS NULL RETURNING 1`, [a.accountId]);
      send(ctx.res, 200, { revoked: true });
    },

    'GET /v1/me/match/discovery': async (ctx) => {
      const { match } = await h.requireMatch(ctx);
      if (match.stage === 'offered') { send(ctx.res, 200, { available: false, shared: [] }); return; }
      const rows = await q<{ text: string; choices: string[]; choice: number; room: string }>(
        `SELECT coalesce(d.shown_text, c.body ->> 'text') AS text, ARRAY(SELECT jsonb_array_elements_text(c.body -> 'choices')) AS choices, d.choice, r.name AS room
           FROM discovery_share_grants g
           JOIN discovery_answers d ON d.account_id = g.owner_id AND d.question_key = g.question_key AND NOT d.crisis AND d.choice IS NOT NULL
           JOIN content_items c ON c.kind = 'discovery_question' AND c.key = d.question_key
           JOIN discovery_rooms r ON r.id = c.room
          WHERE g.owner_id = $1 AND g.match_id = $2 AND g.revoked_at IS NULL ORDER BY r.sort_order`, [match.other_id, match.match_id]);
      send(ctx.res, 200, { available: true, shared: rows.flatMap((r) => (r.choices[Number(r.choice)] ? [{ room: r.room, question: r.text, answer: r.choices[Number(r.choice)] }] : [])) });
    },

    // ---- Your data ----

    'GET /v1/me/export': async (ctx) => {
      const a = await requireActor(ctx);
      const id = a.accountId;
      const one = async (sql: string) => (await q(sql, [id]))[0] ?? null;
      const many = (sql: string) => q(sql, [id]);
      const data = {
        exportedAt: h.now().toISOString(),
        account: await one(`SELECT email, status, created_at FROM accounts WHERE id = $1`),
        profile: await one(`SELECT first_name, date_of_birth, gender, seeking_genders, city, country_code, intent, about FROM profiles WHERE account_id = $1`),
        matchingPreferences: await one(`SELECT age_min, age_max FROM match_preferences WHERE account_id = $1`),
        attributes: await many(`SELECT key, value FROM member_attributes WHERE account_id = $1`),
        mustHaves: await many(`SELECT key, value FROM non_negotiables WHERE account_id = $1`),
        questionnaire: await many(`SELECT question_key, dimension, value, importance FROM compatibility_answers WHERE account_id = $1`),
        discoveryAnswers: await many(`SELECT question_key, choice, note, shown_text, answered_at FROM discovery_answers WHERE account_id = $1`),
        discoveryHistory: await many(`SELECT question_key, event, created_at FROM discovery_events WHERE account_id = $1 ORDER BY created_at`),
        portraits: await many(`SELECT version, created_at, content FROM portrait_versions WHERE account_id = $1 ORDER BY version`),
        portraitFeedback: await many(`SELECT insight_key, verdict, note, updated_at FROM portrait_feedback WHERE account_id = $1`),
        privateWriting: await many(`SELECT kind, prompt, body, created_at FROM private_writings WHERE account_id = $1`),
        haven: await many(`SELECT kind, prompt, body, created_at FROM haven_entries WHERE account_id = $1`),
        loveLetterQuestionsYouAsked: await many(`SELECT question, asked_at FROM love_letters WHERE asker_id = $1`),
        loveLetterAnswersYouWrote: await many(`SELECT l.answer, l.answered_at FROM love_letters l JOIN match_participants mp ON mp.match_id = l.match_id
           WHERE mp.account_id = $1 AND l.asker_id <> $1 AND l.answer IS NOT NULL`),
        trustedContact: await one(`SELECT name, phone, email FROM trusted_contacts WHERE account_id = $1`),
        pollAnswers: await many(`SELECT * FROM poll_responses WHERE account_id = $1`),
        messagesYouSent: await many(`SELECT body, created_at FROM messages WHERE sender_id = $1`),
        pulseMessagesYouSent: await many(`SELECT body, created_at FROM pulse_messages WHERE sender_id = $1`),
        notifications: await many(`SELECT kind, created_at FROM notifications WHERE account_id = $1`),
      };
      send(ctx.res, 200, data, { 'content-disposition': 'attachment; filename="unveiled-my-data.json"' });
    },

    'DELETE /v1/me': async (ctx) => {
      const a = await requireActor(ctx);
      const password = String(ctx.body['password'] ?? '');
      const [row] = await q<{ password_hash: string }>(`SELECT password_hash FROM accounts WHERE id = $1`, [a.accountId]);
      if (!row || !(await verifyPassword(password, row.password_hash))) throw new HttpError(403, 'confirm_password', 'Please confirm with your password.');
      await q(`SELECT delete_account($1)`, [a.accountId]);
      send(ctx.res, 200, { deleted: true }, { 'set-cookie': 'unveiled_session=; HttpOnly; Path=/; Max-Age=0' });
    },
  };
}
