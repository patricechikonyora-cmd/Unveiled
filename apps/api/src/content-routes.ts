// Content Studio (staff) and the published content members see: Discovery Rooms, daily prompts,
// date conversation prompts, Relationship Lab scenarios, and international support resources.
//
// Rotation: each member sees the published bank in an order that changes daily and differs per member,
// so Discovery feels fresh as editors add questions. Nothing about a member's answers influences matching.

import { createHash } from 'node:crypto';
import type { RouteHelpers, Handler, Ctx } from './route-types.ts';
import { HttpError } from './route-types.ts';
import { lexicalIndex, fingerprint, REVIEW_BAND } from '../../../packages/discovery/src/index.ts';

export const CONTENT_KINDS = ['discovery_question', 'daily_prompt', 'date_prompt', 'lab_scenario', 'support_resource'] as const;
type Kind = (typeof CONTENT_KINDS)[number];

export interface LiveQuestion { key: string; room: string; text: string; choices: string[]; insight: string; status: string }
export interface LiveRoom { id: string; name: string; tagline: string; questions: LiveQuestion[] }

const day = (d: Date) => d.toISOString().slice(0, 10);
const rank = (...parts: string[]) => createHash('sha256').update(parts.join('|')).digest().readUInt32BE(0);

/** Validates a body for its kind. Returns a clean body or throws 422 with every problem. */
export function validateContent(kind: Kind, raw: unknown): Record<string, unknown> {
  const b = (raw ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const str = (k: string, min: number, max: number) => {
    const v = b[k];
    if (typeof v !== 'string' || v.trim().length < min || v.trim().length > max) errors.push(`${k} must be ${min}–${max} characters`);
    return typeof v === 'string' ? v.trim() : '';
  };
  const list = (k: string, min: number, max: number, each: number) => {
    const v = b[k];
    if (!Array.isArray(v) || v.length < min || v.length > max || !v.every((x) => typeof x === 'string' && x.trim() && x.trim().length <= each)) {
      errors.push(`${k} must be ${min}–${max} answers of up to ${each} characters`);
      return [];
    }
    return v.map((x: string) => x.trim());
  };
  let out: Record<string, unknown> = {};
  if (kind === 'discovery_question') {
    out = { text: str('text', 5, 200), choices: list('choices', 2, 6, 80), insight: str('insight', 5, 300) };
    if (Array.isArray(b['tags'])) out['tags'] = (b['tags'] as unknown[]).map((t) => (Array.isArray(t) ? t.filter((x) => typeof x === 'string' && /^[a-z_]+(:[a-z_]+)?$/.test(x)) : []));
  }
  else if (kind === 'daily_prompt' || kind === 'date_prompt') out = { text: str('text', 5, 200) };
  else if (kind === 'lab_scenario') out = { scenario: str('scenario', 10, 400), choices: list('choices', 2, 6, 80), guidance: str('guidance', 10, 400) };
  else {
    const country = String(b['country'] ?? '').toUpperCase();
    if (!/^([A-Z]{2}|\*)$/.test(country)) errors.push('country must be a two-letter code, or * for everywhere');
    const url = b['url'];
    if (url !== null && url !== undefined && url !== '' && (typeof url !== 'string' || !/^https:\/\/[^\s]+$/.test(url))) errors.push('url must start with https://');
    out = { country, name: str('name', 2, 100), contact: str('contact', 2, 160), url: url || null, emergency: str('emergency', 2, 60) };
  }
  if (errors.length) throw new HttpError(422, 'validation_failed', 'Please check the content.', errors);
  return out;
}

export function contentRoutes(h: RouteHelpers): Record<string, Handler> {
  const { q, requireActor, requireStaff, send } = h;

  async function published(kind: Kind) {
    return q<{ key: string; room: string | null; body: Record<string, unknown> }>(
      `SELECT key, room, body FROM content_items WHERE kind = $1 AND status = 'published' ORDER BY sort_order, key`, [kind]);
  }

  async function staff(ctx: Ctx, permission: 'content:edit' | 'content:publish', id?: string) {
    return requireStaff(ctx, permission, { type: 'content', ...(id ? { id } : {}) });
  }

  async function discoveryMeta(input: Record<string, unknown>, body: Record<string, unknown>) {
    const qtype = String(input['qtype'] ?? 'prompt');
    if (!['prompt', 'followup', 'scenario', 'reflection', 'exercise'].includes(qtype)) throw new HttpError(422, 'validation_failed', 'Choose a question type.');
    const subtopic = String(input['subtopic'] ?? 'general').toLowerCase().replace(/[^a-z_]/g, '_').slice(0, 30) || 'general';
    let dependsOn: string | null = null;
    if (qtype === 'followup') {
      dependsOn = String(input['dependsOn'] ?? '');
      const [p] = await q(`SELECT 1 FROM content_items WHERE kind = 'discovery_question' AND key = $1`, [dependsOn]);
      if (!p) throw new HttpError(422, 'validation_failed', 'A follow-up needs the question it follows.');
      if (!String(body['text']).includes('{answer}')) throw new HttpError(422, 'validation_failed', 'A follow-up should include {answer} where the member’s answer goes.');
    }
    return { subtopic, qtype, dependsOn };
  }

  /** Bank items that read like this one (for people to review — never decided automatically). */
  async function nearDuplicates(id: string) {
    const [me] = await q<{ text: string; room: string }>(`SELECT body ->> 'text' AS text, room FROM content_items WHERE id = $1`, [id]);
    if (!me) return [];
    const others = await q<{ id: string; key: string; text: string; status: string }>(
      `SELECT id, key, body ->> 'text' AS text, status FROM content_items WHERE kind = 'discovery_question' AND id <> $1 AND status <> 'retired'`, [id]);
    return others.map((o) => ({ ...o, score: lexicalIndex.closest(me.text, [o.text]).score }))
      .filter((o) => o.score >= REVIEW_BAND).sort((a, b) => b.score - a.score).slice(0, 10)
      .map((o) => ({ id: o.id, key: o.key, text: o.text, status: o.status, similarity: Math.round(o.score * 100) / 100 }));
  }

  return {
    'GET /v1/staff/content/:id/duplicates': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      await staff(ctx, 'content:edit', id);
      send(ctx.res, 200, { nearDuplicates: await nearDuplicates(id) });
    },

    'POST /v1/staff/content/:id/safety': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const actor = await staff(ctx, 'content:edit', id);
      const note = typeof ctx.body['note'] === 'string' ? ctx.body['note'].trim().slice(0, 500) : '';
      if (!note) throw new HttpError(422, 'validation_failed', 'Describe the safety concern.');
      await q(`UPDATE content_items SET safety_note = $2, status = CASE WHEN status = 'published' THEN 'in_review' ELSE status END, updated_by = $3, updated_at = now() WHERE id = $1 RETURNING id`, [id, note, actor.accountId]);
      send(ctx.res, 200, { flagged: true });
    },

    /** Aggregate engagement only. Counts under five members are hidden so nobody can be singled out. */
    'GET /v1/staff/content/analytics': async (ctx) => {
      await staff(ctx, 'content:edit');
      const rows = await q<{ key: string; room: string; text: string; shown: string; answered: string; skipped: string }>(
        `SELECT c.key, c.room, c.body ->> 'text' AS text,
                count(DISTINCT e.account_id) FILTER (WHERE e.event = 'shown') AS shown,
                count(DISTINCT e.account_id) FILTER (WHERE e.event = 'answered') AS answered,
                count(DISTINCT e.account_id) FILTER (WHERE e.event = 'skipped') AS skipped
           FROM content_items c LEFT JOIN discovery_events e ON e.question_key = c.key
          WHERE c.kind = 'discovery_question' AND c.status = 'published' GROUP BY c.key, c.room, c.body ORDER BY c.room, c.key`);
      const k = (n: string) => (Number(n) >= 5 ? Number(n) : null);
      send(ctx.res, 200, { minimumGroup: 5, questions: rows.map((r) => ({ key: r.key, room: r.room, text: r.text, shown: k(r.shown), answered: k(r.answered), skipped: k(r.skipped) })) });
    },

    // ---- Public: crisis resources must work even when signed out ----

    'GET /v1/support-resources': async (ctx) => {
      const url = new URL(ctx.req.url ?? '/', 'http://x');
      const country = (url.searchParams.get('country') ?? '').toUpperCase();
      const rows = await published('support_resource');
      const all = rows.map((r) => ({ key: r.key, ...(r.body as { country: string; name: string; contact: string; url: string | null; emergency: string }) }));
      const local = all.filter((r) => r.country === country);
      send(ctx.res, 200, {
        country: local.length ? country : null,
        resources: [...local, ...all.filter((r) => r.country === '*')],
        countries: [...new Set(all.map((r) => r.country).filter((c) => c !== '*'))].sort(),
      }, { 'cache-control': 'public, max-age=300' });
    },

    // ---- Member: today's rotating content ----

    'GET /v1/me/content/today': async (ctx) => {
      const actor = await requireActor(ctx);
      const today = day(h.now());
      const pick = <T extends { key: string }>(rows: T[], salt: string) =>
        [...rows].sort((a, b) => rank(salt, today, a.key) - rank(salt, today, b.key));
      const [daily, dates, labs] = await Promise.all([published('daily_prompt'), published('date_prompt'), published('lab_scenario')]);
      // The daily prompt is the same for everyone today; date prompts and the lab rotate per member.
      send(ctx.res, 200, {
        dailyPrompt: pick(daily, 'daily')[0]?.body['text'] ?? null,
        datePrompts: pick(dates, actor.accountId).slice(0, 4).map((d) => d.body['text']),
        lab: (() => { const l = pick(labs, `lab:${actor.accountId}`)[0]; return l ? { key: l.key, ...l.body } : null; })(),
      });
    },

    // ---- Staff: Content Studio ----

    'GET /v1/staff/content': async (ctx) => {
      await staff(ctx, 'content:edit');
      const kind = new URL(ctx.req.url ?? '/', 'http://x').searchParams.get('kind');
      if (kind && !(CONTENT_KINDS as readonly string[]).includes(kind)) throw new HttpError(422, 'validation_failed', 'Unknown content kind.');
      const items = await q(
        `SELECT c.id, c.kind, c.key, c.room, c.body, c.status, c.version, c.sort_order AS "sortOrder", c.updated_at AS "updatedAt",
                c.subtopic, c.qtype, c.depends_on AS "dependsOn", c.origin, c.safety_note AS "safetyNote",
                p.first_name AS "updatedBy",
                (SELECT count(*) FROM discovery_answers d WHERE d.question_key = c.key) AS "answerCount"
           FROM content_items c LEFT JOIN profiles p ON p.account_id = c.updated_by
          WHERE ($1::text IS NULL OR c.kind = $1) ORDER BY c.kind, c.room NULLS FIRST, c.sort_order, c.key`, [kind]);
      const rooms = await q(`SELECT id, name, tagline FROM discovery_rooms ORDER BY sort_order`);
      send(ctx.res, 200, { items, rooms, kinds: CONTENT_KINDS });
    },

    'POST /v1/staff/content': async (ctx) => {
      const actor = await staff(ctx, 'content:edit');
      const kind = String(ctx.body['kind'] ?? '') as Kind;
      if (!(CONTENT_KINDS as readonly string[]).includes(kind)) throw new HttpError(422, 'validation_failed', 'Unknown content kind.');
      const body = validateContent(kind, ctx.body['body']);
      let room: string | null = null;
      let meta: { subtopic: string | null; qtype: string | null; dependsOn: string | null } = { subtopic: null, qtype: null, dependsOn: null };
      if (kind === 'discovery_question') {
        room = String(ctx.body['room'] ?? '');
        const [r] = await q(`SELECT id FROM discovery_rooms WHERE id = $1`, [room]);
        if (!r) throw new HttpError(422, 'validation_failed', 'Choose a Discovery Room.');
        meta = await discoveryMeta(ctx.body, body);
        body['schema'] = meta.qtype === 'exercise' ? 'exercise' : 'choice_text';
      }
      const slug = String(body['text'] ?? body['scenario'] ?? body['name'] ?? 'item').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'item';
      const key = `${room ? `${room}.` : ''}${slug}_${Date.now().toString(36).slice(-4)}`;
      const [row] = await q<{ id: string }>(
        `INSERT INTO content_items (kind, key, room, body, status, updated_by, published_at, sort_order, subtopic, qtype, depends_on, fingerprint)
         VALUES ($1, $2, $3, $4::jsonb, 'draft', $5, NULL, 1000, $6, $7, $8, $9) RETURNING id`,
        [kind, key, room, JSON.stringify(body), actor.accountId, meta.subtopic, meta.qtype, meta.dependsOn, kind === 'discovery_question' ? fingerprint(String(body['text'])) : null]);
      await q(`INSERT INTO audit_events (actor_id, action, subject_type, subject_id, allowed) VALUES ($1, 'content:created', 'content', $2, true) RETURNING id`, [actor.accountId, row!.id]);
      send(ctx.res, 201, { id: row!.id, key, status: 'draft', nearDuplicates: kind === 'discovery_question' ? await nearDuplicates(row!.id) : [] });
    },

    'PUT /v1/staff/content/:id': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const actor = await staff(ctx, 'content:edit', id);
      const [item] = await q<{ kind: Kind; status: string; body: Record<string, unknown> }>(`SELECT kind, status, body FROM content_items WHERE id = $1`, [id]);
      if (!item) throw new HttpError(404, 'not_found', 'Not found.');
      const body = validateContent(item.kind, ctx.body['body']);
      // Answer choices are positional; changing their number on a live question would scramble members' answers.
      if (item.kind === 'discovery_question' && Array.isArray(item.body['choices'])
        && (body['choices'] as string[]).length !== (item.body['choices'] as string[]).length) {
        const [n] = await q<{ n: string }>(`SELECT count(*) AS n FROM discovery_answers d JOIN content_items c ON c.key = d.question_key WHERE c.id = $1`, [id]);
        if (Number(n?.n ?? 0) > 0) throw new HttpError(409, 'answers_exist', 'Members have answered this question. Keep the same number of answers, or retire it and create a new one.');
      }
      // An edit to published content goes back to draft until someone publishes it again.
      if (item.kind === 'discovery_question') body['schema'] = item.body['schema'] ?? 'choice_text';
      await q(`UPDATE content_items SET body = $2::jsonb, version = version + 1, status = CASE WHEN status = 'retired' THEN 'retired' ELSE 'draft' END,
                      fingerprint = CASE WHEN kind = 'discovery_question' THEN $4 ELSE fingerprint END,
                      updated_by = $3, updated_at = now() WHERE id = $1 RETURNING id`, [id, JSON.stringify(body), actor.accountId, fingerprint(String(body['text'] ?? ''))]);
      await q(`INSERT INTO audit_events (actor_id, action, subject_type, subject_id, allowed) VALUES ($1, 'content:edited', 'content', $2, true) RETURNING id`, [actor.accountId, id]);
      send(ctx.res, 200, { saved: true, status: item.status === 'retired' ? 'retired' : 'draft' });
    },

    'POST /v1/staff/content/:id/status': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const actor = await staff(ctx, 'content:publish', id);
      const status = String(ctx.body['status'] ?? '');
      if (!['published', 'retired', 'draft', 'in_review'].includes(status)) throw new HttpError(422, 'validation_failed', 'Status must be draft, in review, published or retired.');
      if (status === 'published') {
        const [flag] = await q<{ safety_note: string | null }>(`SELECT safety_note FROM content_items WHERE id = $1`, [id]);
        if (flag?.safety_note && ctx.body['safetyCleared'] !== true) throw new HttpError(409, 'safety_review', 'This item has a safety note. Clear it before publishing.');
        if (ctx.body['safetyCleared'] === true) await q(`UPDATE content_items SET safety_note = NULL WHERE id = $1 RETURNING id`, [id]);
      }
      const rows = await q(`UPDATE content_items SET status = $2, updated_by = $3, updated_at = now(),
                                   published_at = CASE WHEN $2 = 'published' THEN now() ELSE published_at END
                             WHERE id = $1 RETURNING id`, [id, status, actor.accountId]);
      if (!rows.length) throw new HttpError(404, 'not_found', 'Not found.');
      await q(`INSERT INTO audit_events (actor_id, action, subject_type, subject_id, allowed) VALUES ($1, $2, 'content', $3, true) RETURNING id`,
        [actor.accountId, `content:${status}`, id]);
      send(ctx.res, 200, { status });
    },

    'GET /v1/staff/content/:id/revisions': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      await staff(ctx, 'content:edit', id);
      const revisions = await q(
        `SELECT r.version, r.body, r.status, r.changed_at AS "changedAt", p.first_name AS "changedBy"
           FROM content_revisions r LEFT JOIN profiles p ON p.account_id = r.changed_by WHERE r.item_id = $1 ORDER BY r.id DESC LIMIT 50`, [id]);
      send(ctx.res, 200, { revisions });
    },

    // ---- Native-app foundations: push registration (sending awaits APNs/FCM credentials) ----

    'POST /v1/me/devices': async (ctx) => {
      const actor = await requireActor(ctx);
      const platform = String(ctx.body['platform'] ?? '');
      const token = String(ctx.body['token'] ?? '');
      if (!['ios', 'android', 'web'].includes(platform) || token.length < 10 || token.length > 4096) {
        throw new HttpError(422, 'validation_failed', 'A platform and device token are required.');
      }
      const appVersion = typeof ctx.body['appVersion'] === 'string' ? ctx.body['appVersion'].slice(0, 40) : null;
      await q(`INSERT INTO device_tokens (account_id, platform, token, app_version) VALUES ($1, $2, $3, $4)
               ON CONFLICT (token) DO UPDATE SET account_id = EXCLUDED.account_id, platform = EXCLUDED.platform,
                 app_version = EXCLUDED.app_version, last_seen_at = now() RETURNING id`, [actor.accountId, platform, token, appVersion]);
      send(ctx.res, 201, { registered: true });
    },

    'DELETE /v1/me/devices': async (ctx) => {
      const actor = await requireActor(ctx);
      await q(`DELETE FROM device_tokens WHERE account_id = $1 AND token = $2 RETURNING id`, [actor.accountId, String(ctx.body['token'] ?? '')]);
      send(ctx.res, 200, { removed: true });
    },
  };
}
