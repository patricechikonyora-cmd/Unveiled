// Content Studio (staff) and the published content members see: Discovery Rooms, daily prompts,
// date conversation prompts, Relationship Lab scenarios, and international support resources.
//
// Rotation: each member sees the published bank in an order that changes daily and differs per member,
// so Discovery feels fresh as editors add questions. Nothing about a member's answers influences matching.

import { createHash } from 'node:crypto';
import type { RouteHelpers, Handler, Ctx } from './route-types.ts';
import { HttpError } from './route-types.ts';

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
  if (kind === 'discovery_question') out = { text: str('text', 5, 200), choices: list('choices', 2, 6, 80), insight: str('insight', 5, 300) };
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

  return {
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
      if (kind === 'discovery_question') {
        room = String(ctx.body['room'] ?? '');
        const [r] = await q(`SELECT id FROM discovery_rooms WHERE id = $1`, [room]);
        if (!r) throw new HttpError(422, 'validation_failed', 'Choose a Discovery Room.');
      }
      const slug = String(body['text'] ?? body['scenario'] ?? body['name'] ?? 'item').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'item';
      const key = `${room ? `${room}.` : ''}${slug}_${Date.now().toString(36).slice(-4)}`;
      const [row] = await q<{ id: string }>(
        `INSERT INTO content_items (kind, key, room, body, status, updated_by, published_at, sort_order)
         VALUES ($1, $2, $3, $4::jsonb, 'draft', $5, NULL, 1000) RETURNING id`, [kind, key, room, JSON.stringify(body), actor.accountId]);
      await q(`INSERT INTO audit_events (actor_id, action, subject_type, subject_id, allowed) VALUES ($1, 'content:created', 'content', $2, true) RETURNING id`, [actor.accountId, row!.id]);
      send(ctx.res, 201, { id: row!.id, key, status: 'draft' });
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
      await q(`UPDATE content_items SET body = $2::jsonb, version = version + 1, status = CASE WHEN status = 'retired' THEN 'retired' ELSE 'draft' END,
                      updated_by = $3, updated_at = now() WHERE id = $1 RETURNING id`, [id, JSON.stringify(body), actor.accountId]);
      await q(`INSERT INTO audit_events (actor_id, action, subject_type, subject_id, allowed) VALUES ($1, 'content:edited', 'content', $2, true) RETURNING id`, [actor.accountId, id]);
      send(ctx.res, 200, { saved: true, status: item.status === 'retired' ? 'retired' : 'draft' });
    },

    'POST /v1/staff/content/:id/status': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const actor = await staff(ctx, 'content:publish', id);
      const status = String(ctx.body['status'] ?? '');
      if (!['published', 'retired', 'draft'].includes(status)) throw new HttpError(422, 'validation_failed', 'Status must be published, retired or draft.');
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

/** Discovery Rooms for one member: published questions (plus any they answered that were later retired), in a daily rotating order. */
export async function discoveryFor(h: RouteHelpers, accountId: string): Promise<LiveRoom[]> {
  const rooms = await h.q<{ id: string; name: string; tagline: string }>(`SELECT id, name, tagline FROM discovery_rooms ORDER BY sort_order`);
  const qs = await h.q<{ key: string; room: string; body: { text: string; choices: string[]; insight: string }; status: string; sort_order: number }>(
    `SELECT c.key, c.room, c.body, c.status, c.sort_order FROM content_items c
      WHERE c.kind = 'discovery_question'
        AND (c.status = 'published' OR (c.status = 'retired' AND EXISTS (SELECT 1 FROM discovery_answers d WHERE d.account_id = $1 AND d.question_key = c.key)))`,
    [accountId]);
  const today = day(h.now());
  return rooms.map((r) => ({
    ...r,
    questions: qs.filter((x) => x.room === r.id)
      .sort((a, b) => rank(accountId, today, a.key) - rank(accountId, today, b.key))
      .map((x) => ({ key: x.key, room: x.room, status: x.status, ...x.body })),
  }));
}
