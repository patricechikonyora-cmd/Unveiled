// Phase 3 routes: date coordination, meeting codes, safety, feedback, reveal, reports, notifications,
// and the staff queues for scheduling, safety and moderation.

import { ageOn } from '../../../packages/domain/src/index.ts';
import type { RouteHelpers, Handler } from './route-types.ts';
import { HttpError } from './route-types.ts';

const FEEDBACK_LABELS: Readonly<Record<string, string>> = {
  different_relationship_goals: 'We seem to want different things from a relationship.',
  different_values: 'Our values felt different in ways that matter to me.',
  different_family_plans: 'We seem to have different hopes for family.',
  no_connection: 'I did not feel the connection I am looking for.',
};

/** Neutral notification text: safe on a lock screen or a shared device. */
const NOTIFICATION_TEXT = 'You have an update on Unveiled.';

const EMERGENCY_GUIDANCE: Readonly<Record<string, string>> = {
  US: 'If you are in immediate danger, call 911 now.',
  CA: 'If you are in immediate danger, call 911 now.',
  GB: 'If you are in immediate danger, call 999 now.',
};

function isIso(v: unknown): v is string {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) && /\d{4}-\d{2}-\d{2}T/.test(v);
}

function str(body: Record<string, unknown>, key: string, min: number, max: number): string {
  const v = body[key];
  if (typeof v !== 'string' || v.trim().length < min || v.trim().length > max) {
    throw new HttpError(422, 'validation_failed', `${key} must be ${min}–${max} characters.`);
  }
  return v.trim();
}

export function phase3Routes(h: RouteHelpers): Record<string, Handler> {
  const { q, requireActor, requireMatch, requireStaff, send, now } = h;

  /** The member's most recent match, open or closed, for feedback and reports. */
  async function latestMatch(accountId: string) {
    const [row] = await q<{ match_id: string; other_id: string; stage: string }>(
      `SELECT m.id AS match_id, o.account_id AS other_id, m.stage FROM match_participants me
         JOIN matches m ON m.id = me.match_id
         JOIN match_participants o ON o.match_id = m.id AND o.account_id <> me.account_id
        WHERE me.account_id = $1 ORDER BY m.created_at DESC LIMIT 1`, [accountId]);
    return row ?? null;
  }

  return {
    // ---- Member: safety setup ----

    'PUT /v1/me/trusted-contact': async (ctx) => {
      const actor = await requireActor(ctx);
      const name = str(ctx.body, 'name', 1, 80);
      const phone = typeof ctx.body['phone'] === 'string' && ctx.body['phone'].trim() ? ctx.body['phone'].trim() : null;
      const email = typeof ctx.body['email'] === 'string' && ctx.body['email'].trim() ? ctx.body['email'].trim().toLowerCase() : null;
      if (!phone && !email) throw new HttpError(422, 'validation_failed', 'Add a phone number or email for your trusted contact.');
      await q(`INSERT INTO trusted_contacts (account_id, name, phone, email) VALUES ($1, $2, $3, $4)
               ON CONFLICT (account_id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, email = EXCLUDED.email, updated_at = now()
               RETURNING account_id`, [actor.accountId, name, phone, email]);
      send(ctx.res, 200, { saved: true });
    },

    // ---- Member: arranging the date ----

    'POST /v1/me/match/availability': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const windows = ctx.body['windows'];
      if (!Array.isArray(windows) || windows.length < 1 || windows.length > 10) {
        throw new HttpError(422, 'validation_failed', 'Share between 1 and 10 time windows.');
      }
      const clean = windows.map((w: Record<string, unknown>) => {
        if (!isIso(w?.['start']) || !isIso(w?.['end']) || Date.parse(w['end']) <= Date.parse(w['start'])
          || Date.parse(w['start']) < now().getTime()) {
          throw new HttpError(422, 'validation_failed', 'Each window needs a future start and a later end.');
        }
        return { start: w['start'], end: w['end'] };
      });
      const budget = ctx.body['budget'];
      if (!['low', 'medium', 'high'].includes(budget as string)) throw new HttpError(422, 'validation_failed', 'Budget must be low, medium or high.');
      const area = str(ctx.body, 'generalArea', 2, 80);
      const activity = (ctx.body['preferredActivity'] ?? 'open') as string;
      if (!['coffee', 'lunch', 'dinner', 'picnic', 'museum', 'open'].includes(activity)) throw new HttpError(422, 'validation_failed', 'Choose a preferred activity.');
      const optional = (k: string) => {
        const v = ctx.body[k];
        if (v === undefined || v === null || v === '') return null;
        if (typeof v !== 'string' || v.length > 300) throw new HttpError(422, 'validation_failed', `${k} must be under 300 characters.`);
        return v;
      };
      await q(`SELECT submit_date_preferences($1, $2, $3::jsonb, $4, $5, $6, $7, $8)`,
        [match.match_id, actor.accountId, JSON.stringify(clean), budget as string, area, activity, optional('accessibilityNeeds'), optional('dietaryNeeds')]);
      send(ctx.res, 200, { saved: true });
    },

    'POST /v1/me/match/date-response': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const r = ctx.body['response'];
      if (r !== 'confirm' && r !== 'cannot_attend') throw new HttpError(422, 'validation_failed', 'Response must be confirm or cannot_attend.');
      const [row] = await q<{ respond_to_date: string }>(`SELECT respond_to_date($1, $2, $3)`, [match.match_id, actor.accountId, r]);
      send(ctx.res, 200, { stage: row!.respond_to_date });
    },

    'POST /v1/me/match/date-cancel': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      await q(`SELECT cancel_date($1, $2)`, [match.match_id, actor.accountId]);
      send(ctx.res, 200, { cancelled: true });
    },

    'POST /v1/me/match/meeting-code': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const code = typeof ctx.body['code'] === 'string' ? ctx.body['code'] : '';
      if (!/^[a-z]{3,12}\s+[a-z]{3,12}$/i.test(code.trim())) throw new HttpError(422, 'validation_failed', 'Meeting words are two words, like "moonlit promise".');
      const [row] = await q<{ confirm_meeting_code: boolean }>(`SELECT confirm_meeting_code($1, $2, $3)`, [match.match_id, actor.accountId, code]);
      send(ctx.res, 200, row!.confirm_meeting_code
        ? { confirmed: true }
        : { confirmed: false, message: 'Those words do not match. If you are unsure who you are meeting, do not continue the date; you can contact EverVow from the app.' });
    },

    'POST /v1/me/match/check-in': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const kind = ctx.body['kind'];
      if (!['arrived', 'mid_date_ok', 'safe', 'emergency'].includes(kind as string)) {
        throw new HttpError(422, 'validation_failed', 'Unknown check-in.');
      }
      await q(`SELECT check_in($1, $2, $3)`, [match.match_id, actor.accountId, kind as string]);
      if (kind === 'emergency') {
        const [p] = await q<{ country_code: string }>(`SELECT country_code FROM profiles WHERE account_id = $1`, [actor.accountId]);
        return send(ctx.res, 200, {
          recorded: true,
          guidance: EMERGENCY_GUIDANCE[p?.country_code ?? ''] ?? 'If you are in immediate danger, call your local emergency number now.',
          evervowNotified: true,
        });
      }
      send(ctx.res, 200, { recorded: true });
    },

    // ---- Member: after unveiling ----

    'GET /v1/me/match/profile': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const [p] = await q<{ first_name: string; date_of_birth: string; gender: string; intent: string; about: string | null; city: string; attributes: Record<string, string> }>(
        `SELECT p.first_name, p.date_of_birth, p.gender, p.intent, p.about, p.city,
                (SELECT coalesce(json_object_agg(key, value), '{}') FROM member_attributes WHERE account_id = p.account_id) AS attributes
           FROM profiles p
          WHERE p.account_id = $2
            AND EXISTS (SELECT 1 FROM profile_access_grants g WHERE g.viewer_id = $1 AND g.subject_id = $2 AND g.revoked_at IS NULL)
            AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = $2) OR (b.blocker_id = $2 AND b.blocked_id = $1))`,
        [actor.accountId, match.other_id]);
      if (!p) throw new HttpError(403, 'not_unveiled', 'Profiles are revealed only after your date, when you both say yes.');
      const photos = await q<{ id: string; position: number }>(
        `SELECT id, position FROM profile_photos WHERE account_id = $1 AND moderation_status = 'approved' ORDER BY position`, [match.other_id]);
      send(ctx.res, 200, {
        firstName: p.first_name, age: ageOn(p.date_of_birth, now()), gender: p.gender, intent: p.intent,
        about: p.about, city: p.city, attributes: p.attributes,
        photos: photos.map((x) => ({ id: x.id, position: x.position })), // served via short-lived signed URLs (storage not built)
        note: 'Please do not screenshot or share profiles. Contact details are shared only if you both choose to.',
      });
    },

    'POST /v1/me/match/end': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      await q(`SELECT end_connection($1, $2)`, [match.match_id, actor.accountId]);
      send(ctx.res, 200, { ended: true });
    },

    // ---- Member: feedback ----

    'POST /v1/me/feedback': async (ctx) => {
      const actor = await requireActor(ctx);
      const latest = await latestMatch(actor.accountId);
      if (!latest) throw new HttpError(404, 'not_found', 'There is no match to give feedback on.');
      const category = ctx.body['category'];
      if (![...Object.keys(FEEDBACK_LABELS), 'prefer_not_to_say'].includes(category as string)) {
        throw new HttpError(422, 'validation_failed', 'Choose one of the feedback options.');
      }
      const raw = ctx.body['text'];
      // Feedback is optional and moderated; a note is screened for identity details like any pre-unveiling text.
      const text = raw === undefined || raw === null || raw === '' ? null : await h.screenText(actor, 'feedback_note', raw, 600);
      const [row] = await q<{ give_feedback: string }>(`SELECT give_feedback($1, $2, $3, $4)`,
        [latest.match_id, actor.accountId, category as string, text]);
      send(ctx.res, 201, { status: row!.give_feedback });
    },

    'GET /v1/me/feedback': async (ctx) => {
      const actor = await requireActor(ctx);
      const rows = await q<{ category: string; free_text: string | null; text_status: string | null; created_at: string }>(
        `SELECT category, free_text, text_status, created_at FROM feedback
          WHERE recipient_id = $1 AND category <> 'prefer_not_to_say' ORDER BY created_at DESC`, [actor.accountId]);
      send(ctx.res, 200, {
        feedback: rows.map((r) => ({
          message: FEEDBACK_LABELS[r.category],
          note: r.text_status === 'approved' ? r.free_text : null, // unreviewed, rejected or safety-routed text is never shown
          receivedAt: r.created_at,
        })),
      });
    },

    // ---- Member: reporting ----

    'POST /v1/me/report': async (ctx) => {
      const actor = await requireActor(ctx);
      const latest = await latestMatch(actor.accountId);
      if (!latest) throw new HttpError(404, 'not_found', 'There is no one to report yet. For other concerns, contact EverVow support.');
      const category = ctx.body['category'];
      const categories = ['safety', 'harassment', 'scam', 'impersonation', 'inappropriate_content', 'underage', 'other'];
      if (!categories.includes(category as string)) throw new HttpError(422, 'validation_failed', 'Choose a report category.');
      const details = typeof ctx.body['details'] === 'string' ? ctx.body['details'].slice(0, 5000) : null;
      const [r] = await q<{ id: string }>(
        `INSERT INTO reports (reporter_id, reported_id, category, details) VALUES ($1, $2, $3, $4) RETURNING id`,
        [actor.accountId, latest.other_id, category as string, details]);
      const priority = ['safety', 'underage'].includes(category as string) ? 'urgent' : 'high';
      await q(`INSERT INTO safety_alerts (match_id, account_id, kind, priority, notes) VALUES ($1, $2, 'report', $3, $4) RETURNING id`,
        [latest.match_id, latest.other_id, priority, `Report ${r!.id} (${category as string}).`]);
      // The reported member is never told who reported them or that a report exists.
      send(ctx.res, 201, { received: true, message: 'Thank you. Our safety team will review this privately.' });
    },

    // ---- Member: notifications ----

    'GET /v1/me/notifications': async (ctx) => {
      const actor = await requireActor(ctx);
      const rows = await q<{ id: number; kind: string; created_at: string; read_at: string | null }>(
        `SELECT id, kind, created_at, read_at FROM notifications WHERE account_id = $1 ORDER BY id DESC LIMIT 50`, [actor.accountId]);
      send(ctx.res, 200, {
        notifications: rows.map((r) => ({ id: r.id, kind: r.kind, text: NOTIFICATION_TEXT, createdAt: r.created_at, read: r.read_at !== null })),
      });
    },

    'POST /v1/me/notifications/read': async (ctx) => {
      const actor = await requireActor(ctx);
      await q(`UPDATE notifications SET read_at = now() WHERE account_id = $1 AND read_at IS NULL RETURNING id`, [actor.accountId]);
      send(ctx.res, 200, { ok: true });
    },

    // ---- Staff: scheduling (availability and general area only — no names, photos or profiles) ----

    'GET /v1/staff/scheduling': async (ctx) => {
      await requireStaff(ctx, 'date:schedule', { type: 'scheduling_queue' });
      const rows = await q<{ match_id: string; availability: unknown; plan_status: string | null; cannot_attend: boolean }>(
        `SELECT m.id AS match_id,
                (SELECT coalesce(json_agg(json_build_object('windows', a.windows, 'budget', a.budget, 'generalArea', a.general_area,
                        'preferredActivity', a.preferred_activity, 'accessibilityNeeds', a.accessibility_needs, 'dietaryNeeds', a.dietary_needs)), '[]')
                   FROM date_availability a WHERE a.match_id = m.id) AS availability,
                (SELECT status FROM date_plans WHERE match_id = m.id) AS plan_status,
                EXISTS (SELECT 1 FROM date_responses r WHERE r.match_id = m.id AND r.response = 'cannot_attend') AS cannot_attend
           FROM matches m WHERE m.stage = 'date_scheduling' ORDER BY m.stage_deadline NULLS LAST`);
      send(ctx.res, 200, { queue: rows.map((r) => ({ matchId: r.match_id, availability: r.availability, planStatus: r.plan_status, needsNewPlan: r.cannot_attend })) });
    },

    'POST /v1/staff/matches/:id/date-plan': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const staff = await requireStaff(ctx, 'date:schedule', { type: 'match', id });
      const b = ctx.body;
      if (!isIso(b['startsAt']) || !isIso(b['endsAt'])) throw new HttpError(422, 'validation_failed', 'Give startsAt and endsAt as ISO times.');
      await q(`SELECT propose_date($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz)`, [
        id, staff.accountId, str(b, 'venueName', 2, 120), str(b, 'venueAddress', 5, 200), str(b, 'activity', 2, 80),
        str(b, 'bookingName', 2, 60), b['startsAt'] as string, b['endsAt'] as string]);
      send(ctx.res, 200, { proposed: true });
    },

    // ---- Staff: safety (the only role that sees who an alert concerns and their trusted contact) ----

    'GET /v1/staff/safety/alerts': async (ctx) => {
      await requireStaff(ctx, 'safety:read_reports', { type: 'safety_queue' });
      const rows = await q(
        `SELECT s.id, s.kind, s.priority, s.status, s.notes, s.created_at AS "createdAt", s.match_id AS "matchId", s.pulse_moment_id AS "pulseMomentId",
                p.first_name AS "memberFirstName",
                (SELECT json_build_object('name', t.name, 'phone', t.phone, 'email', t.email) FROM trusted_contacts t WHERE t.account_id = s.account_id) AS "trustedContact",
                (SELECT json_build_object('venue', d.venue_name, 'address', d.venue_address, 'startsAt', d.starts_at, 'endsAt', d.ends_at)
                   FROM date_plans d WHERE d.match_id = s.match_id) AS "date"
           FROM safety_alerts s LEFT JOIN profiles p ON p.account_id = s.account_id
          WHERE s.status <> 'resolved'
          ORDER BY CASE s.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END, s.created_at`);
      send(ctx.res, 200, { alerts: rows });
    },

    'POST /v1/staff/safety/alerts/:id': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const staff = await requireStaff(ctx, 'safety:read_reports', { type: 'safety_alert', id });
      const status = ctx.body['status'];
      if (status !== 'acknowledged' && status !== 'resolved') throw new HttpError(422, 'validation_failed', 'Status must be acknowledged or resolved.');
      const notes = typeof ctx.body['notes'] === 'string' ? ctx.body['notes'].slice(0, 4000) : null;
      const rows = await q(`UPDATE safety_alerts SET status = $2, notes = coalesce($3, notes),
                              resolved_by = CASE WHEN $2 = 'resolved' THEN $4::uuid ELSE resolved_by END,
                              resolved_at = CASE WHEN $2 = 'resolved' THEN now() ELSE resolved_at END
                            WHERE id = $1 RETURNING id`, [id, status, notes, staff.accountId]);
      if (!rows.length) throw new HttpError(404, 'not_found', 'Not found.');
      send(ctx.res, 200, { status });
    },

    // ---- Staff: safety review before a reported connection may be offered a second chance (master §13) ----

    'GET /v1/staff/second-chance/reviews': async (ctx) => {
      await requireStaff(ctx, 'safety:read_reports', { type: 'second_chance_reviews' });
      const rows = await q(
        `SELECT m.id AS "matchId", m.closed_at AS "closedAt", m.close_reason AS "closeReason",
                (SELECT json_agg(DISTINCT s.kind) FROM safety_alerts s WHERE s.match_id = m.id) AS "alertKinds",
                (SELECT count(*) FROM reports r JOIN match_participants x ON x.account_id = r.reporter_id AND x.match_id = m.id
                   JOIN match_participants y ON y.account_id = r.reported_id AND y.match_id = m.id) AS "reportCount"
           FROM matches m
          WHERE m.stage = 'closed'
            AND NOT EXISTS (SELECT 1 FROM second_chance_clearances c WHERE c.match_id = m.id)
            AND NOT EXISTS (SELECT 1 FROM matches r WHERE r.reopened_from = m.id)
            AND _reconnect_restricted(m.id, (SELECT min(account_id::text)::uuid FROM match_participants WHERE match_id = m.id),
                                             (SELECT max(account_id::text)::uuid FROM match_participants WHERE match_id = m.id))
            AND NOT EXISTS (SELECT 1 FROM blocks b JOIN match_participants x ON x.account_id = b.blocker_id AND x.match_id = m.id
                              JOIN match_participants y ON y.account_id = b.blocked_id AND y.match_id = m.id)
          ORDER BY m.closed_at DESC LIMIT 200`);
      send(ctx.res, 200, { reviews: rows });
    },

    'POST /v1/staff/second-chance/:id/clear': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const staff = await requireStaff(ctx, 'safety:restrict_account', { type: 'match', id });
      const notes = str(ctx.body, 'notes', 5, 2000);
      await q(`SELECT clear_for_second_chance($1, $2, $3)`, [id, staff.accountId, notes]);
      send(ctx.res, 200, { cleared: true });
    },

    // ---- Staff: feedback moderation (text and category only — no names or match details) ----

    'GET /v1/staff/moderation/feedback': async (ctx) => {
      await requireStaff(ctx, 'moderation:review_content', { type: 'moderation_queue' });
      const rows = await q(`SELECT id, category, free_text AS text, created_at AS "createdAt" FROM feedback
                             WHERE text_status = 'pending_review' ORDER BY created_at`);
      send(ctx.res, 200, { pending: rows });
    },

    'POST /v1/staff/moderation/feedback/:id': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      const staff = await requireStaff(ctx, 'moderation:review_content', { type: 'feedback', id });
      const action = ctx.body['action'];
      if (!['approved', 'rejected', 'routed_to_safety'].includes(action as string)) {
        throw new HttpError(422, 'validation_failed', 'Action must be approved, rejected or routed_to_safety.');
      }
      await q(`SELECT moderate_feedback($1, $2, $3)`, [id, staff.accountId, action as string]);
      send(ctx.res, 200, { action });
    },

    // ---- Staff: jobs ----

    'POST /v1/staff/jobs/process-dates': async (ctx) => {
      await requireStaff(ctx, 'matching:run', { type: 'date_job' });
      const [row] = await q<{ process_dates: unknown }>(`SELECT process_dates()`);
      send(ctx.res, 200, row!.process_dates);
    },
  };
}

/** Extra fields for the member's own match view during date stages. Never includes the other member's details. */
export async function dateViewFor(h: RouteHelpers, matchId: string, accountId: string, otherId: string, stage: string) {
  if (!['date_scheduling', 'date_scheduled', 'post_date_decision'].includes(stage)) return null;
  const [plan] = await h.q<Record<string, unknown>>(
    `SELECT venue_name AS venue, venue_address AS address, activity, booking_name AS "bookingName",
            starts_at AS "startsAt", ends_at AS "endsAt", status FROM date_plans WHERE match_id = $1`, [matchId]);
  const [mine] = await h.q<{ availability: boolean; response: string | null; code: string | null; they_confirmed_mine: boolean; i_confirmed_theirs: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM date_availability WHERE match_id = $1 AND account_id = $2) AS availability,
            (SELECT response FROM date_responses WHERE match_id = $1 AND account_id = $2) AS response,
            (SELECT code FROM meeting_codes WHERE match_id = $1 AND account_id = $2) AS code,
            coalesce((SELECT confirmed_by_other_at IS NOT NULL FROM meeting_codes WHERE match_id = $1 AND account_id = $2), false) AS they_confirmed_mine,
            coalesce((SELECT confirmed_by_other_at IS NOT NULL FROM meeting_codes WHERE match_id = $1 AND account_id = $3), false) AS i_confirmed_theirs`,
    [matchId, accountId, otherId]);
  return {
    availabilityShared: mine!.availability,
    plan: plan ?? null,
    yourResponse: mine!.response,
    yourMeetingCode: stage === 'date_scheduled' ? mine!.code : null,
    meetingCodes: stage === 'date_scheduled' ? { youConfirmedTheirs: mine!.i_confirmed_theirs, theyConfirmedYours: mine!.they_confirmed_mine } : null,
  };
}
