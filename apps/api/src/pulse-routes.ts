// Pulse — a complementary, time-boxed social space — and the live-update stream for every screen.
//
// Guard rails that keep Pulse from becoming an unrestricted dating platform:
//  - Verified members only; one live Moment at a time; invitations expire after two minutes; 20 a day.
//  - Moments last up to 15 minutes with five short messages each, and no extensions.
//  - Up to three Moments in any 24 hours, and no repeat Moment with the same member within 24 hours.
//  - People who have shared a romantic connection never meet again in Pulse.
//  - Only first names and moods are shown; members are referenced by a rotating opaque reference.
//  - Every message is screened for identity details before delivery.
//  - Messages are hidden from members once a Moment closes (kept 30 days for safety reports, then purged).
//  - Pulse never touches the romantic heart. Only a mutual romantic choice that ALSO passes matchmaking
//    eligibility creates an intentional match (at the introduction stage, so both still accept it).

import { assessPair } from '../../../packages/matching/src/index.ts';
import type { RouteHelpers, Handler, Ctx } from './route-types.ts';
import { HttpError } from './route-types.ts';

export const PULSE_MOODS = ['happy', 'reflective', 'talkative', 'hopeful', 'relaxed', 'inspired', 'playful', 'curious'] as const;
const UUID = /^[0-9a-f-]{36}$/;
const CHOICES = ['leave', 'romantic'] as const;

export function pulseRoutes(h: RouteHelpers): Record<string, Handler> {
  const { q, requireActor, send } = h;

  async function pulseMember(ctx: Ctx) {
    const actor = await requireActor(ctx);
    if (actor.status !== 'active') throw new HttpError(403, 'not_verified', 'Pulse opens once your identity is verified.');
    await q(`SELECT pulse_tick()`);
    return actor;
  }

  async function momentFor(accountId: string, momentId: string) {
    if (!UUID.test(momentId)) throw new HttpError(404, 'not_found', 'Moment not found.');
    const [m] = await q<{ id: string; status: string; other_id: string }>(
      `SELECT p.id, p.status, o.account_id AS other_id FROM pulse_moments p
         JOIN pulse_moment_members me ON me.moment_id = p.id AND me.account_id = $2
         JOIN pulse_moment_members o ON o.moment_id = p.id AND o.account_id <> $2
        WHERE p.id = $1`, [momentId, accountId]);
    if (!m) throw new HttpError(404, 'not_found', 'Moment not found.');
    return m;
  }

  /** Both chose romance: enter intentional matchmaking only if every matchmaking rule allows it. */
  async function tryRomanticMatch(momentId: string): Promise<'matched' | 'not_eligible'> {
    const members = await q<{ account_id: string }>(`SELECT account_id FROM pulse_moment_members WHERE moment_id = $1`, [momentId]);
    const ids = members.map((m) => m.account_id);
    const ready = await q<{ id: string }>(
      `SELECT a.id FROM accounts a WHERE a.id = ANY($1::uuid[]) AND a.status = 'active'
          AND (a.matching_paused_until IS NULL OR a.matching_paused_until < now())
          AND NOT EXISTS (SELECT 1 FROM match_participants x WHERE x.account_id = a.id AND x.is_active)`, [`{${ids.join(',')}}`]);
    const [before] = await q<{ n: string }>(
      `SELECT count(*) AS n FROM match_participants x JOIN match_participants y ON x.match_id = y.match_id
        WHERE x.account_id = $1 AND y.account_id = $2`, [ids[0], ids[1]]);
    const [blocked] = await q<{ b: boolean }>(`SELECT _pulse_blocked($1, $2) AS b`, [ids[0], ids[1]]);
    let outcome: 'matched' | 'not_eligible' = 'not_eligible';
    if (ready.length === 2 && Number(before?.n ?? 0) === 0 && !blocked?.b) {
      const [a, b] = await h.loadCandidates(ids);
      const assessment = a && b ? assessPair(a, b, { now: h.now(), excludedPairs: new Set<string>() }) : null;
      if (assessment) {
        try {
          const [row] = await q<{ create_match: string }>(`SELECT create_match($1, $2, $3::jsonb)`,
            [ids[0], ids[1], JSON.stringify({ ...assessment.introduction, source: 'pulse' })]);
          await q(`UPDATE pulse_moments SET outcome = 'matched', match_id = $2 WHERE id = $1 RETURNING id`, [momentId, row!.create_match]);
          outcome = 'matched';
        } catch { /* someone became unavailable concurrently: the database refused safely */ }
      }
    }
    if (outcome === 'not_eligible') await q(`UPDATE pulse_moments SET outcome = 'not_eligible' WHERE id = $1 RETURNING id`, [momentId]);
    return outcome;
  }

  return {
    // ---- Live updates: one stream per open app, so every screen and device stays in step ----

    'GET /v1/me/events': async (ctx) => {
      const actor = await requireActor(ctx);
      const { req, res } = ctx;
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no',
      });
      res.write('retry: 3000\n\n');
      let last = -1, ticks = 0, closed = false;
      const poll = async () => {
        if (closed) return;
        try {
          const [v] = await q<{ version: string }>(`SELECT coalesce((SELECT version FROM account_versions WHERE account_id = $1), 0) AS version`, [actor.accountId]);
          const version = Number(v?.version ?? 0);
          if (version !== last) {
            if (last !== -1) res.write(`event: change\ndata: ${JSON.stringify({ version })}\n\n`);
            last = version;
          }
          ticks += 1;
          if (ticks % 20 === 0) {
            res.write(': ping\n\n');
            await q(`UPDATE pulse_presence SET last_seen_at = now() WHERE account_id = $1 RETURNING account_id`, [actor.accountId]);
            const [still] = await q<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM accounts WHERE id = $1 AND status NOT IN ('suspended', 'deleted')) AS ok`, [actor.accountId]);
            if (!still?.ok) { res.end(); closed = true; }
          }
        } catch { /* transient: try again next tick */ }
      };
      const timer = setInterval(poll, 1500);
      await poll();
      req.on('close', () => { closed = true; clearInterval(timer); });
    },

    // ---- Pulse ----

    'GET /v1/me/pulse': async (ctx) => {
      const actor = await pulseMember(ctx);
      const me = actor.accountId;
      await q(`UPDATE pulse_presence SET last_seen_at = now() WHERE account_id = $1 RETURNING account_id`, [me]);
      const [mine] = await q<{ mood: string; status_text: string | null; expires_at: string; live: boolean }>(
        `SELECT mood, status_text, expires_at, expires_at > now() AS live FROM pulse_presence WHERE account_id = $1`, [me]);
      const people = await q<{ ref: string; first_name: string; mood: string; status_text: string | null; saved: boolean }>(
        `SELECT pp.public_ref AS ref, p.first_name, pp.mood, pp.status_text,
                EXISTS (SELECT 1 FROM pulse_saved s WHERE s.account_id = $1 AND s.other_id = pp.account_id) AS saved
           FROM pulse_presence pp JOIN profiles p ON p.account_id = pp.account_id JOIN accounts a ON a.id = pp.account_id
          WHERE pp.account_id <> $1 AND a.status = 'active' AND pp.expires_at > now() AND pp.last_seen_at > now() - interval '5 minutes'
            AND NOT _pulse_blocked($1, pp.account_id) AND NOT _ever_matched($1, pp.account_id)
            AND NOT _pulse_met_recently($1, pp.account_id) AND _pulse_moments_today(pp.account_id) < 3
            AND NOT EXISTS (SELECT 1 FROM pulse_moment_members x WHERE x.account_id = pp.account_id AND x.is_active)
          ORDER BY pp.posted_at DESC LIMIT 50`, [me]);
      const incoming = await q<{ id: string; first_name: string; mood: string | null; expires_at: string }>(
        `SELECT i.id, p.first_name, pp.mood, i.expires_at FROM pulse_invitations i JOIN profiles p ON p.account_id = i.from_id
           LEFT JOIN pulse_presence pp ON pp.account_id = i.from_id
          WHERE i.to_id = $1 AND i.status = 'pending' ORDER BY i.created_at`, [me]);
      const [outgoing] = await q<{ id: string; first_name: string; expires_at: string }>(
        `SELECT i.id, p.first_name, i.expires_at FROM pulse_invitations i JOIN profiles p ON p.account_id = i.to_id
          WHERE i.from_id = $1 AND i.status = 'pending'`, [me]);
      const [moment] = await q<{ id: string; status: string; ends_at: string; extensions: number; extension_requested_by: string | null;
        other_name: string; other_mood: string | null; your_choice: string | null }>(
        `SELECT pm.id, pm.status, pm.ends_at, pm.extensions, pm.extension_requested_by, p.first_name AS other_name, pp.mood AS other_mood, me.choice AS your_choice
           FROM pulse_moment_members me JOIN pulse_moments pm ON pm.id = me.moment_id
           JOIN pulse_moment_members o ON o.moment_id = pm.id AND o.account_id <> me.account_id
           JOIN profiles p ON p.account_id = o.account_id LEFT JOIN pulse_presence pp ON pp.account_id = o.account_id
          WHERE me.account_id = $1 AND me.is_active`, [me]);
      const [today] = await q<{ n: number }>(`SELECT _pulse_moments_today($1) AS n`, [me]);
      const messages = moment && moment.status === 'active'
        ? await q<{ id: string; mine: boolean; body: string; created_at: string }>(
          `SELECT id, sender_id = $2 AS mine, body, created_at FROM pulse_messages WHERE moment_id = $1 ORDER BY created_at LIMIT 300`, [moment.id, me])
        : [];
      // An outcome the member has not seen yet (only mutual results are ever revealed).
      const [outcome] = await q<{ id: string; outcome: string; other_name: string }>(
        `SELECT pm.id, pm.outcome, p.first_name AS other_name FROM pulse_moment_members me JOIN pulse_moments pm ON pm.id = me.moment_id
           JOIN pulse_moment_members o ON o.moment_id = pm.id AND o.account_id <> me.account_id JOIN profiles p ON p.account_id = o.account_id
          WHERE me.account_id = $1 AND NOT me.is_active AND NOT me.outcome_seen AND pm.status = 'closed'
          ORDER BY pm.closed_at DESC LIMIT 1`, [me]);
      const saved = await q<{ ref: string | null; first_name: string; online: boolean; mood: string | null }>(
        `SELECT CASE WHEN _pulse_online(s.other_id) THEN pp.public_ref END AS ref, p.first_name, _pulse_online(s.other_id) AS online, pp.mood
           FROM pulse_saved s JOIN profiles p ON p.account_id = s.other_id LEFT JOIN pulse_presence pp ON pp.account_id = s.other_id
          WHERE s.account_id = $1 AND NOT _pulse_blocked($1, s.other_id) ORDER BY s.created_at DESC`, [me]);
      send(ctx.res, 200, {
        moods: PULSE_MOODS,
        me: mine?.live ? { mood: mine.mood, status: mine.status_text, postedUntil: mine.expires_at } : null,
        people: people.map((p) => ({ ref: p.ref, firstName: p.first_name, mood: p.mood, status: p.status_text, saved: p.saved })),
        incoming: incoming.map((i) => ({ id: i.id, firstName: i.first_name, mood: i.mood, expiresAt: i.expires_at })),
        outgoing: outgoing ? { id: outgoing.id, firstName: outgoing.first_name, expiresAt: outgoing.expires_at } : null,
        moment: moment ? {
          id: moment.id, status: moment.status, endsAt: moment.ends_at,
          otherName: moment.other_name, otherMood: moment.other_mood, yourChoice: moment.your_choice,
          messagesLeft: Math.max(0, 5 - messages.filter((m) => m.mine).length),
          messages: messages.map((m) => ({ id: m.id, from: m.mine ? 'you' : 'them', body: m.body, sentAt: m.created_at })),
        } : null,
        momentsLeftToday: Math.max(0, 3 - Number(today?.n ?? 0)),
        outcome: outcome ? { momentId: outcome.id, result: outcome.outcome, otherName: outcome.other_name } : null,
        saved: saved.map((s) => ({ ref: s.ref, firstName: s.first_name, online: s.online, mood: s.mood })),
        serverTime: h.now().toISOString(),
      });
    },

    'PUT /v1/me/pulse/mood': async (ctx) => {
      const actor = await pulseMember(ctx);
      const mood = String(ctx.body['mood'] ?? '');
      if (!(PULSE_MOODS as readonly string[]).includes(mood)) throw new HttpError(422, 'validation_failed', 'Choose a mood.');
      const raw = ctx.body['status'];
      const status = raw === undefined || raw === null || String(raw).trim() === '' ? null : await h.screenText(actor, 'pulse_mood', raw, 140);
      // A fresh reference every time, so nobody can follow a member from one post to the next.
      await q(`INSERT INTO pulse_presence (account_id, mood, status_text) VALUES ($1, $2, $3)
               ON CONFLICT (account_id) DO UPDATE SET mood = EXCLUDED.mood, status_text = EXCLUDED.status_text, public_ref = gen_random_uuid(),
                 posted_at = now(), expires_at = now() + interval '2 hours', last_seen_at = now()
               RETURNING account_id`, [actor.accountId, mood, status]);
      send(ctx.res, 200, { shared: true });
    },

    'DELETE /v1/me/pulse/mood': async (ctx) => {
      const actor = await requireActor(ctx);
      await q(`DELETE FROM pulse_presence WHERE account_id = $1 RETURNING account_id`, [actor.accountId]);
      await q(`UPDATE pulse_invitations SET status = 'cancelled', responded_at = now() WHERE from_id = $1 AND status = 'pending' RETURNING id`, [actor.accountId]);
      send(ctx.res, 200, { removed: true });
    },

    'POST /v1/me/pulse/invitations': async (ctx) => {
      const actor = await pulseMember(ctx);
      const ref = String(ctx.body['ref'] ?? '');
      if (!UUID.test(ref)) throw new HttpError(404, 'not_found', 'This member is not available right now.');
      const [target] = await q<{ account_id: string }>(`SELECT account_id FROM pulse_presence WHERE public_ref = $1`, [ref]);
      if (!target) throw new HttpError(404, 'not_found', 'This member is not available right now.');
      const [row] = await q<{ pulse_invite: string }>(`SELECT pulse_invite($1, $2)`, [actor.accountId, target.account_id]);
      send(ctx.res, 201, { id: row!.pulse_invite });
    },

    'POST /v1/me/pulse/invitations/:id': async (ctx) => {
      const actor = await pulseMember(ctx);
      const id = ctx.params['id']!;
      if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Invitation not found.');
      const action = String(ctx.body['action'] ?? '');
      if (!['accept', 'decline', 'cancel'].includes(action)) throw new HttpError(422, 'validation_failed', 'Unknown action.');
      const [row] = await q<{ pulse_respond: string | null }>(`SELECT pulse_respond($1, $2, $3)`, [id, actor.accountId, action]);
      send(ctx.res, 200, { momentId: row?.pulse_respond ?? null });
    },

    'POST /v1/me/pulse/moments/:id/messages': async (ctx) => {
      const actor = await pulseMember(ctx);
      const m = await momentFor(actor.accountId, ctx.params['id']!);
      // A retried send (same Idempotency-Key) returns the stored message instead of counting twice.
      const rawKey = ctx.req.headers['idempotency-key'];
      const key = typeof rawKey === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(rawKey) ? rawKey : null;
      if (key) {
        const [prior] = await q<{ id: string }>(`SELECT id FROM pulse_messages WHERE sender_id = $1 AND idempotency_key = $2`, [actor.accountId, key]);
        if (prior) { send(ctx.res, 200, { id: prior.id, replayed: true }); return; }
      }
      const recent = (await q<{ body: string }>(
        `SELECT body FROM pulse_messages WHERE moment_id = $1 AND sender_id = $2 ORDER BY created_at DESC LIMIT 2`, [m.id, actor.accountId]))
        .map((r) => r.body).reverse();
      const body = await h.screenText(actor, 'pulse_message', ctx.body['body'], 250, recent);
      const [row] = await q<{ pulse_send_once: string }>(`SELECT pulse_send_once($1, $2, $3, $4)`, [m.id, actor.accountId, body, key]);
      send(ctx.res, 201, { id: row!.pulse_send_once });
    },

    'POST /v1/me/pulse/moments/:id/finish': async (ctx) => {
      const actor = await pulseMember(ctx);
      const m = await momentFor(actor.accountId, ctx.params['id']!);
      await q(`SELECT pulse_finish($1, $2)`, [m.id, actor.accountId]);
      send(ctx.res, 200, { status: 'deciding' });
    },

    'POST /v1/me/pulse/moments/:id/decision': async (ctx) => {
      const actor = await pulseMember(ctx);
      const m = await momentFor(actor.accountId, ctx.params['id']!);
      const choice = String(ctx.body['choice'] ?? '');
      if (!(CHOICES as readonly string[]).includes(choice)) throw new HttpError(422, 'validation_failed', 'Propose a match, or leave it here.');
      const [row] = await q<{ pulse_decide: string | null }>(`SELECT pulse_decide($1, $2, $3)`, [m.id, actor.accountId, choice]);
      let outcome = row?.pulse_decide ?? null;
      if (outcome === 'romantic_pending') outcome = await tryRomanticMatch(m.id);
      // Only a mutual result is ever reported; until then, nothing about the other member's choice.
      send(ctx.res, 200, { recorded: true, outcome });
    },

    'POST /v1/me/pulse/moments/:id/seen': async (ctx) => {
      const actor = await requireActor(ctx);
      if (!UUID.test(ctx.params['id'] ?? '')) throw new HttpError(404, 'not_found', 'Not found.');
      await q(`UPDATE pulse_moment_members SET outcome_seen = true WHERE moment_id = $1 AND account_id = $2 RETURNING moment_id`, [ctx.params['id'], actor.accountId]);
      send(ctx.res, 200, { ok: true });
    },

    'POST /v1/me/pulse/moments/:id/leave': async (ctx) => {
      const actor = await requireActor(ctx);
      const m = await momentFor(actor.accountId, ctx.params['id']!);
      await q(`SELECT pulse_leave($1, $2, false)`, [m.id, actor.accountId]);
      send(ctx.res, 200, { left: true });
    },

    'POST /v1/me/pulse/moments/:id/block': async (ctx) => {
      const actor = await requireActor(ctx);
      const m = await momentFor(actor.accountId, ctx.params['id']!);
      if (m.status !== 'closed') await q(`SELECT pulse_leave($1, $2, true)`, [m.id, actor.accountId]);
      else await q(`INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING blocker_id`, [actor.accountId, m.other_id]);
      send(ctx.res, 200, { blocked: true });
    },

    /** Safety staff may read a Pulse conversation only when it has been reported. Reason required; audited. */
    'GET /v1/staff/safety/pulse/:id': async (ctx) => {
      const id = ctx.params['id']!;
      if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      await h.requireStaff(ctx, 'safety:read_reports', { type: 'pulse_moment', id });
      const [reported] = await q(`SELECT 1 FROM safety_alerts WHERE pulse_moment_id = $1 AND kind = 'pulse_report'`, [id]);
      if (!reported) throw new HttpError(403, 'forbidden', 'Only reported conversations can be reviewed.');
      const messages = await q(
        `SELECT pr.first_name AS "from", m.body, m.created_at AS "sentAt" FROM pulse_messages m JOIN profiles pr ON pr.account_id = m.sender_id
          WHERE m.moment_id = $1 ORDER BY m.created_at`, [id]);
      send(ctx.res, 200, { messages });
    },

    'POST /v1/me/pulse/moments/:id/report': async (ctx) => {
      const actor = await requireActor(ctx);
      const m = await momentFor(actor.accountId, ctx.params['id']!);
      const categories = ['safety', 'harassment', 'scam', 'impersonation', 'inappropriate_content', 'underage', 'other'];
      const category = String(ctx.body['category'] ?? 'other');
      if (!categories.includes(category)) throw new HttpError(422, 'validation_failed', 'Choose a report category.');
      const details = typeof ctx.body['details'] === 'string' ? ctx.body['details'].slice(0, 5000) : null;
      const [r] = await q<{ id: string }>(`INSERT INTO reports (reporter_id, reported_id, category, details) VALUES ($1, $2, $3, $4) RETURNING id`,
        [actor.accountId, m.other_id, category, details]);
      await q(`INSERT INTO safety_alerts (account_id, kind, priority, notes, pulse_moment_id) VALUES ($1, 'pulse_report', $2, $3, $4) RETURNING id`,
        [m.other_id, ['safety', 'underage'].includes(category) ? 'urgent' : 'high', `Pulse report ${r!.id} (${category}).`, m.id]);
      // Reporting ends the conversation straight away; the reported member is never told who reported them.
      if (m.status !== 'closed') await q(`SELECT pulse_leave($1, $2, false)`, [m.id, actor.accountId]);
      send(ctx.res, 201, { received: true });
    },
  };
}
