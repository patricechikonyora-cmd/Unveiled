// Phase 4 routes: past connections and Second Chance, relationship mode, conversation prompts, milestones,
// success-story consent, EverVow Weddings referrals, and the matching cooling-off.

import { screenLetter } from '../../../packages/validation/src/index.ts';
import type { RouteHelpers, Handler } from './route-types.ts';
import { HttpError } from './route-types.ts';

const UUID = /^[0-9a-f-]{36}$/;

/** Optional prompts for couples (blueprint §2.8). Offered, never required; nothing is monitored. */
const PROMPTS = [
  'What is one thing from this week you are grateful for in each other?',
  'How do you each like to be supported when you are stressed?',
  'What does a restful weekend look like for you, and how could you share one?',
  'What role do you hope faith or shared values will play in your life together?',
  'What is a dream for the next five years that you have not said out loud yet?',
  'How did your families handle disagreement, and what would you like to keep or change?',
] as const;

const SECOND_CHANCE_OUTCOME: Readonly<Record<string, string>> = {
  sent: 'Your request has been sent.',
  held: 'They are not available right now. Your request will wait for up to 90 days.',
  reconnected: 'You both wanted another chance. Your connection has been reopened.',
};

export function phase4Routes(h: RouteHelpers): Record<string, Handler> {
  const { q, requireActor, requireMatch, requireStaff, send } = h;

  /** The active match, or else the most recent one (so consents can still be withdrawn after it ends). */
  async function currentOrLatestMatch(accountId: string): Promise<string> {
    const [row] = await q<{ match_id: string }>(
      `SELECT me.match_id FROM match_participants me JOIN matches m ON m.id = me.match_id
        WHERE me.account_id = $1 ORDER BY me.is_active DESC, m.created_at DESC LIMIT 1`, [accountId]);
    if (!row) throw new HttpError(404, 'not_found', 'You do not have a match yet.');
    return row.match_id;
  }

  return {
    // ---- Past connections and Second Chance ----

    'GET /v1/me/past-connections': async (ctx) => {
      const actor = await requireActor(ctx);
      const rows = await q<{ id: string; closed_at: string; introduction: { themes?: string[] }; reached: string;
        first_name: string | null; my_request: string | null; can_ask: boolean; you_declined_date: boolean; feedback_given: boolean }>(
        `SELECT m.id, m.closed_at, m.introduction,
                CASE WHEN EXISTS (SELECT 1 FROM profile_access_grants g WHERE g.match_id = m.id) THEN 'unveiled'
                     WHEN EXISTS (SELECT 1 FROM stage_decisions d WHERE d.match_id = m.id AND d.stage = 'post_date_decision') THEN 'met_in_person'
                     WHEN EXISTS (SELECT 1 FROM stage_decisions d WHERE d.match_id = m.id AND d.stage = 'first_date_decision') THEN 'love_letters'
                     ELSE 'introduced' END AS reached,
                -- A first name only if you had already been unveiled to each other.
                CASE WHEN EXISTS (SELECT 1 FROM profile_access_grants g WHERE g.match_id = m.id AND g.viewer_id = $1)
                     THEN (SELECT first_name FROM profiles WHERE account_id = o.account_id) END AS first_name,
                (SELECT status FROM retry_requests r WHERE r.match_id = m.id AND r.requester_id = $1) AS my_request,
                EXISTS (SELECT 1 FROM stage_decisions d WHERE d.match_id = m.id AND d.account_id = $1 AND d.decision = 'no'
                         AND d.stage IN ('first_date_decision', 'post_date_decision')) AS you_declined_date,
                EXISTS (SELECT 1 FROM feedback f WHERE f.match_id = m.id AND f.author_id = $1) AS feedback_given,
                NOT _reconnect_restricted(m.id, $1, o.account_id)
                  AND NOT EXISTS (SELECT 1 FROM retry_requests r WHERE r.match_id = m.id AND (r.requester_id = $1 OR r.status = 'declined'))
                  AND NOT EXISTS (SELECT 1 FROM matches x WHERE x.reopened_from = m.id) AS can_ask
           FROM match_participants me
           JOIN matches m ON m.id = me.match_id AND m.stage = 'closed'
           JOIN match_participants o ON o.match_id = m.id AND o.account_id <> me.account_id
           JOIN accounts oa ON oa.id = o.account_id AND oa.status <> 'deleted'
          WHERE me.account_id = $1
          ORDER BY m.closed_at DESC`, [actor.accountId]);
      send(ctx.res, 200, {
        pastConnections: rows.map((r) => ({
          id: r.id, closedAt: r.closed_at, reached: r.reached, themes: r.introduction?.themes ?? [],
          firstName: r.first_name, canAskForSecondChance: r.can_ask, yourRequest: r.my_request,
          canLeaveFeedback: r.you_declined_date && !r.feedback_given,
        })),
      });
    },

    'POST /v1/me/past-connections/:id/second-chance': async (ctx) => {
      const id = ctx.params['id']!;
      if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const actor = await requireActor(ctx);
      let note: string | null = null;
      if (ctx.body['note'] !== undefined && ctx.body['note'] !== null && ctx.body['note'] !== '') {
        const screened = screenLetter(ctx.body['note'], 300);
        if (!screened.ok) throw new HttpError(422, 'note_rejected', screened.errors[0]!, screened.errors);
        note = screened.value;
      }
      const [row] = await q<{ request_second_chance: string }>(`SELECT request_second_chance($1, $2, $3)`, [id, actor.accountId, note]);
      const outcome = row!.request_second_chance;
      send(ctx.res, 201, { outcome, message: SECOND_CHANCE_OUTCOME[outcome] });
    },

    'GET /v1/me/second-chance': async (ctx) => {
      const actor = await requireActor(ctx);
      const incoming = await q(
        `SELECT r.id, r.match_id AS "pastConnectionId", r.note, r.expires_at AS "expiresAt",
                m.introduction -> 'themes' AS themes,
                CASE WHEN EXISTS (SELECT 1 FROM profile_access_grants g WHERE g.match_id = r.match_id AND g.viewer_id = $1)
                     THEN (SELECT first_name FROM profiles WHERE account_id = r.requester_id) END AS "firstName"
           FROM retry_requests r JOIN matches m ON m.id = r.match_id
          WHERE r.recipient_id = $1 AND r.status = 'pending' AND r.recipient_notified_at IS NOT NULL AND r.expires_at > now()
          ORDER BY r.created_at`, [actor.accountId]);
      const outgoing = await q<{ id: string; past: string; status: string; expires_at: string }>(
        `SELECT id, match_id AS past, status, expires_at FROM retry_requests WHERE requester_id = $1 ORDER BY created_at DESC`, [actor.accountId]);
      send(ctx.res, 200, {
        incoming,
        outgoing: outgoing.map((o) => ({
          id: o.id, pastConnectionId: o.past, expiresAt: o.expires_at,
          // Waiting states are reported the same way, so the requester cannot tell whether the other person is matched.
          status: ['pending', 'accepted_waiting'].includes(o.status) ? 'waiting' : o.status,
        })),
      });
    },

    'POST /v1/me/second-chance/:id': async (ctx) => {
      const id = ctx.params['id']!;
      if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const actor = await requireActor(ctx);
      const action = ctx.body['action'];
      if (action !== 'accept' && action !== 'decline') throw new HttpError(422, 'validation_failed', 'Action must be accept or decline.');
      const [row] = await q<{ respond_second_chance: string }>(`SELECT respond_second_chance($1, $2, $3)`, [id, actor.accountId, action]);
      send(ctx.res, 200, { outcome: row!.respond_second_chance });
    },

    'POST /v1/me/second-chance/:id/withdraw': async (ctx) => {
      const id = ctx.params['id']!;
      if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const actor = await requireActor(ctx);
      await q(`SELECT withdraw_second_chance($1, $2)`, [id, actor.accountId]);
      send(ctx.res, 200, { withdrawn: true });
    },

    'PUT /v1/me/second-chance/settings': async (ctx) => {
      const actor = await requireActor(ctx);
      const v = ctx.body['notifyWhileMatched'];
      if (typeof v !== 'boolean') throw new HttpError(422, 'validation_failed', 'notifyWhileMatched must be true or false.');
      await q(`UPDATE accounts SET second_chance_notify_while_matched = $2 WHERE id = $1 RETURNING id`, [actor.accountId, v]);
      send(ctx.res, 200, { notifyWhileMatched: v });
    },

    'POST /v1/me/matching/resume': async (ctx) => {
      const actor = await requireActor(ctx);
      await q(`UPDATE accounts SET matching_paused_until = NULL,
                      status = CASE WHEN status = 'paused' THEN 'active'::account_status ELSE status END,
                      matching_eligible_since = now()
                WHERE id = $1 AND status IN ('active', 'paused', 'pending_verification') RETURNING id`, [actor.accountId]);
      send(ctx.res, 200, { resumed: true });
    },

    // ---- Relationship mode ----

    'POST /v1/me/match/relationship-mode': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const [row] = await q<{ request_relationship_mode: string }>(`SELECT request_relationship_mode($1, $2)`, [match.match_id, actor.accountId]);
      send(ctx.res, 200, { stage: row!.request_relationship_mode });
    },

    'GET /v1/me/match/prompts': async (ctx) => {
      const { match } = await requireMatch(ctx);
      if (!['unveiled', 'relationship'].includes(match.stage)) throw new HttpError(409, 'not_allowed', 'Prompts are for unveiled couples.');
      const day = Math.floor(Date.now() / 86_400_000);
      send(ctx.res, 200, { prompts: [0, 1, 2].map((i) => PROMPTS[(day + i) % PROMPTS.length]) });
    },

    // ---- Milestones ----

    'GET /v1/me/milestones': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const rows = await q(
        `SELECT id, kind, occurred_on AS "occurredOn", note, confirmed_at IS NOT NULL AS confirmed,
                (proposed_by = $2) AS "proposedByYou"
           FROM milestones WHERE match_id = $1 ORDER BY occurred_on`, [match.match_id, actor.accountId]);
      send(ctx.res, 200, { milestones: rows });
    },

    'POST /v1/me/milestones': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const kind = ctx.body['kind'];
      const on = ctx.body['occurredOn'];
      if (!['exclusive', 'engaged', 'married', 'anniversary', 'other'].includes(kind as string)) {
        throw new HttpError(422, 'validation_failed', 'Unknown milestone.');
      }
      if (typeof on !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(on)) throw new HttpError(422, 'validation_failed', 'occurredOn must be YYYY-MM-DD.');
      const note = typeof ctx.body['note'] === 'string' ? ctx.body['note'].slice(0, 500) : null;
      const [row] = await q<{ propose_milestone: string }>(`SELECT propose_milestone($1, $2, $3, $4::date, $5)`,
        [match.match_id, actor.accountId, kind as string, on, note]);
      send(ctx.res, 201, { id: row!.propose_milestone, confirmed: false });
    },

    'POST /v1/me/milestones/:id/confirm': async (ctx) => {
      const id = ctx.params['id']!;
      if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const actor = await requireActor(ctx);
      await q(`SELECT confirm_milestone($1, $2)`, [id, actor.accountId]);
      send(ctx.res, 200, { confirmed: true });
    },

    // ---- Consents ----

    'PUT /v1/me/match/story-consent': async (ctx) => {
      const actor = await requireActor(ctx);
      const consent = ctx.body['consent'];
      if (typeof consent !== 'boolean') throw new HttpError(422, 'validation_failed', 'consent must be true or false.');
      const matchId = await currentOrLatestMatch(actor.accountId);
      const [row] = await q<{ set_story_consent: boolean }>(`SELECT set_story_consent($1, $2, $3)`, [matchId, actor.accountId, consent]);
      send(ctx.res, 200, { yourConsent: consent, bothConsented: row!.set_story_consent });
    },

    'PUT /v1/me/match/weddings': async (ctx) => {
      const actor = await requireActor(ctx);
      const consent = ctx.body['consent'];
      if (typeof consent !== 'boolean') throw new HttpError(422, 'validation_failed', 'consent must be true or false.');
      // Phone contact needs a member phone field (not collected yet), so email is the only option for now.
      const pref = ctx.body['contactPreference'] ?? 'email';
      if (pref !== 'email') throw new HttpError(422, 'validation_failed', 'EverVow Weddings can contact you by email for now.');
      const matchId = await currentOrLatestMatch(actor.accountId);
      const [row] = await q<{ set_wedding_consent: string }>(`SELECT set_wedding_consent($1, $2, $3, $4)`, [matchId, actor.accountId, consent, pref]);
      send(ctx.res, 200, { status: row!.set_wedding_consent });
    },

    // ---- Staff ----

    /** Verifiers: accounts awaiting identity checks. First name and dates only; documents stay with the provider. */
    'GET /v1/staff/verification/queue': async (ctx) => {
      await requireStaff(ctx, 'verification:review', { type: 'verification_queue' });
      const rows = await q(`SELECT a.id AS "accountId", p.first_name AS "firstName", a.created_at AS "registeredAt",
                                   (p.account_id IS NOT NULL) AS "profileComplete"
                              FROM accounts a LEFT JOIN profiles p ON p.account_id = a.id
                             WHERE a.status = 'pending_verification'
                               AND NOT EXISTS (SELECT 1 FROM account_roles r WHERE r.account_id = a.id AND r.role <> 'member')
                             ORDER BY a.created_at`);
      send(ctx.res, 200, { queue: rows });
    },

    /** EverVow Weddings team: couples who BOTH consented, with the contact details they agreed to share. */
    'GET /v1/staff/weddings/referrals': async (ctx) => {
      await requireStaff(ctx, 'weddings:read_referrals', { type: 'weddings_referrals' });
      const rows = await q(
        `SELECT w.match_id AS "referralId", w.created_at AS "referredAt",
                (SELECT json_agg(json_build_object('firstName', p.first_name, 'email', a.email) ORDER BY p.first_name)
                   FROM wedding_consents c JOIN accounts a ON a.id = c.account_id JOIN profiles p ON p.account_id = c.account_id
                  WHERE c.match_id = w.match_id AND c.withdrawn_at IS NULL) AS couple,
                (SELECT occurred_on FROM milestones ml WHERE ml.match_id = w.match_id AND ml.kind = 'engaged' AND ml.confirmed_at IS NOT NULL) AS "engagedOn"
           FROM wedding_referrals w WHERE w.status = 'ready' ORDER BY w.created_at`);
      send(ctx.res, 200, { referrals: rows });
    },

    'POST /v1/staff/weddings/referrals/:id/contacted': async (ctx) => {
      const id = ctx.params['id']!;
      if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      await requireStaff(ctx, 'weddings:read_referrals', { type: 'weddings_referral', id });
      const rows = await q(`UPDATE wedding_referrals SET status = 'contacted', updated_at = now() WHERE match_id = $1 AND status = 'ready' RETURNING match_id`, [id]);
      if (!rows.length) throw new HttpError(409, 'not_allowed', 'This referral is not open.');
      send(ctx.res, 200, { status: 'contacted' });
    },

    /** Couples who both agreed to share their story: first names and confirmed milestones only. */
    'GET /v1/staff/stories': async (ctx) => {
      await requireStaff(ctx, 'stories:read', { type: 'stories' });
      const rows = await q(
        `SELECT m.id AS "storyId",
                (SELECT json_agg(p.first_name ORDER BY p.first_name) FROM match_participants mp JOIN profiles p ON p.account_id = mp.account_id WHERE mp.match_id = m.id) AS "firstNames",
                (SELECT coalesce(json_agg(json_build_object('kind', kind, 'occurredOn', occurred_on) ORDER BY occurred_on), '[]')
                   FROM milestones ml WHERE ml.match_id = m.id AND ml.confirmed_at IS NOT NULL) AS milestones
           FROM matches m
          WHERE m.stage = 'relationship'
            AND (SELECT count(*) FROM story_consents s WHERE s.match_id = m.id AND s.withdrawn_at IS NULL) = 2`);
      send(ctx.res, 200, { stories: rows });
    },

    'POST /v1/staff/jobs/second-chance': async (ctx) => {
      await requireStaff(ctx, 'matching:run', { type: 'second_chance_job' });
      const [row] = await q<{ process_second_chance: unknown }>(`SELECT process_second_chance()`);
      send(ctx.res, 200, row!.process_second_chance);
    },
  };
}
