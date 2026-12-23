// Unveiled HTTP API (Phase 2). Built on node:http with no dependencies.
// Every rule that matters is enforced again in the database; this layer adds authentication, validation,
// rate limiting, content screening, privacy-safe response shapes and audit records for staff actions.

import { renderLegal, type LegalSettings } from './legal.ts';
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { type Db, DbError } from './db.ts';
import {
  hashPassword, verifyPassword, createSession, hashSessionToken, authorize, type Permission,
} from '../../../packages/auth/src/index.ts';
import {
  validateEmail, validatePassword, validateDateOfBirth, validateProfileInput, screenPreUnveiling,
} from '../../../packages/validation/src/index.ts';
import { viewDecisions, type Actor, type Role, type AccountStatus } from '../../../packages/domain/src/index.ts';
import { allocateMatches, DIMENSIONS, pairKey, type Candidate } from '../../../packages/matching/src/index.ts';
import { HttpError, type Ctx, type Handler, type RouteHelpers } from './route-types.ts';
import { phase3Routes, dateViewFor } from './phase3-routes.ts';
import { phase4Routes } from './phase4-routes.ts';
import { exploreRoutes } from './explore-routes.ts';
import { pulseRoutes } from './pulse-routes.ts';
import { contentRoutes } from './content-routes.ts';
import { discoveryRoutes } from './discovery-routes.ts';
import type { DiscoveryAI } from '../../../packages/discovery/src/index.ts';
import type { Mailer, ErrorReporter } from './services.ts';
import { randomBytes, timingSafeEqual } from 'node:crypto';

/** One query for matchmaking candidates, shared by the matching job and the Pulse romantic path. */
export const CANDIDATE_SQL = `SELECT a.id, p.date_of_birth AS "dateOfBirth", p.gender, p.seeking_genders AS "seekingGenders", p.city,
                p.country_code AS "countryCode", p.intent, mp.age_min AS "ageMin", mp.age_max AS "ageMax",
                coalesce(a.matching_eligible_since, a.created_at) AS "waitingSince",
                (SELECT coalesce(json_object_agg(key, value), '{}') FROM member_attributes WHERE account_id = a.id) AS attributes,
                (SELECT coalesce(json_object_agg(key, value), '{}') FROM non_negotiables WHERE account_id = a.id) AS "nonNegotiables",
                (SELECT coalesce(json_object_agg(question_key, json_build_object(
                   'dimension', dimension, 'value', value, 'importance', importance)), '{}')
                   FROM compatibility_answers WHERE account_id = a.id) AS answers
           FROM accounts a JOIN profiles p ON p.account_id = a.id JOIN match_preferences mp ON mp.account_id = a.id`;

export interface ApiConfig {
  readonly db: Db;
  readonly sessionPepper: string;
  readonly sessionTtlHours?: number;
  readonly secureCookies?: boolean;
  /** Requests per minute per client for auth endpoints. */
  readonly authRateLimit?: number;
  readonly now?: () => Date;
  /** Serve static front-end files, e.g. [{ prefix: '/app/', dir: '/abs/apps/web/public' }]. */
  readonly staticSites?: readonly { prefix: string; dir: string }[];
  /** Optional adaptive-question provider (server-side credentials). Absent: reviewed questions only. */
  readonly discoveryAI?: DiscoveryAI;
  /** Hosted environments. When set, creating an account requires this invite code (private staging). */
  readonly inviteCode?: string;
  /** Shows a test-environment banner and asks search engines not to index anything. */
  readonly staging?: boolean;
  /** Behind a hosting proxy: read the client address from X-Forwarded-For, skipping this many trusted hops
   *  from the right (0 = the last entry, which the proxy itself appends). Absent: first entry (local dev/tests). */
  readonly trustedProxyHops?: number;
  /** Sends password-reset emails. Absent: password reset is unavailable and says so. */
  readonly mailer?: Mailer;
  /** Public address used in emailed links, e.g. https://unveiled-staging.evervowweddings.com */
  readonly publicUrl?: string;
  /** Contact details and draft status for the public documents at /legal/. Missing details are shown as missing. */
  readonly legal?: LegalSettings;
  readonly errorReporter?: ErrorReporter;
}

/** Constant-time comparison for shared secrets such as the invite code. */
function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Client address used for rate limiting. Only the hosting proxy's own entry is trusted in production. */
export function clientAddress(forwarded: string | string[] | undefined, socketAddress: string | undefined, trustedHops?: number): string {
  const list = (Array.isArray(forwarded) ? forwarded.join(',') : forwarded ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (trustedHops === undefined) return list[0] ?? socketAddress ?? 'unknown';
  return list[list.length - 1 - trustedHops] ?? socketAddress ?? 'unknown';
}

// ---- HTTP plumbing ------------------------------------------------------------------------------------------

const MAX_BODY = 16 * 1024;

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (req.method === 'GET') return {};
  const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;
  if (!hasBody) return {};
  const type = req.headers['content-type'] ?? '';
  if (!type.startsWith('application/json')) throw new HttpError(415, 'unsupported_media_type', 'Send JSON.');
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, 'payload_too_large', 'Request is too large.');
    chunks.push(chunk as Buffer);
  }
  if (!size) return {};
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body is not valid JSON.');
  }
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    ...headers,
  });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

/** Database errors become safe, user-facing messages. Constraint names and internals are never returned. */
function fromDbError(e: DbError): HttpError {
  if (e.code === 'P0002') return new HttpError(404, 'not_found', 'Not found.');
  const ours = /^(?!.*(violates|constraint|duplicate key|relation|column))/i.test(e.message);
  if (e.code === '23505') return new HttpError(409, 'conflict', 'That has already been done.');
  if (['23514', '23503', '23502', '22001'].includes(e.code)) {
    return new HttpError(409, 'not_allowed', ours ? e.message : 'That action is not possible right now.');
  }
  return new HttpError(500, 'internal', 'Something went wrong.');
}


const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

/** Serves files under `dir` only (no path traversal), with a strict Content Security Policy. */
async function serveStatic(res: ServerResponse, dir: string, relative: string): Promise<boolean> {
  const root = resolve(dir);
  const file = resolve(root, relative === '' || relative.endsWith('/') ? `${relative}index.html` : relative);
  if (file !== root && !file.startsWith(root + sep)) return false;
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    res.end(body);
    return true;
  } catch {
    return false;
  }
}

// ---- Rate limiting (in-memory; replace with a shared store when running more than one instance) ------------

class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private readonly limit: number;
  constructor(limit: number) {
    this.limit = limit;
  }
  check(key: string, now: number): void {
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + 60_000 });
      return;
    }
    entry.count += 1;
    if (entry.count > this.limit) throw new HttpError(429, 'rate_limited', 'Too many attempts. Please wait a minute.');
  }
}

// ---- Server -------------------------------------------------------------------------------------------------



export function createApi(config: ApiConfig): Server {
  const { db, sessionPepper } = config;
  const now = config.now ?? (() => new Date());
  const ttl = config.sessionTtlHours ?? 72;
  const authLimiter = new RateLimiter(config.authRateLimit ?? 10);
  // A real hash of a random password, so failed logins for unknown emails take the same time as wrong passwords.
  const dummyHash = hashPassword(`dummy-${Math.random()}`);

  async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    try {
      return await db.query<T>(sql, params as never[]);
    } catch (e) {
      throw e instanceof DbError ? fromDbError(e) : e;
    }
  }

  async function issueSession(res: ServerResponse, accountId: string, status: AccountStatus, roles: Role[], httpStatus = 200) {
    const s = createSession(sessionPepper, ttl, now());
    await q(`INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING id`,
      [accountId, s.tokenHash, s.expiresAt]);
    const cookie = `unveiled_session=${s.token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ttl * 3600}` +
      (config.secureCookies === false ? '' : '; Secure');
    send(res, httpStatus, { accountId, status, roles, expiresAt: s.expiresAt.toISOString(), token: s.token }, { 'set-cookie': cookie });
  }

  function tokenFrom(req: IncomingMessage): string | null {
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) return auth.slice(7).trim();
    const cookie = req.headers.cookie?.split(';').map((c) => c.trim()).find((c) => c.startsWith('unveiled_session='));
    return cookie ? cookie.slice('unveiled_session='.length) : null;
  }

  async function requireActor(ctx: Ctx): Promise<Actor> {
    const token = tokenFrom(ctx.req);
    if (!token) throw new HttpError(401, 'unauthenticated', 'Please sign in.');
    const rows = await q<{ id: string; status: AccountStatus; roles: Role[] }>(
      `SELECT a.id, a.status, coalesce(array_agg(r.role) FILTER (WHERE r.role IS NOT NULL), '{member}') AS roles
         FROM sessions s JOIN accounts a ON a.id = s.account_id
         LEFT JOIN account_roles r ON r.account_id = a.id
        WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
        GROUP BY a.id`, [hashSessionToken(token, sessionPepper)]);
    const row = rows[0];
    if (!row) throw new HttpError(401, 'unauthenticated', 'Please sign in.');
    const roles = row.roles.includes('member') ? row.roles : [...row.roles, 'member' as Role];
    return { accountId: row.id, status: row.status, roles };
  }

  /** Authorize a staff permission and ALWAYS write an audit record, allowed or not. */
  async function requireStaff(ctx: Ctx, permission: Permission, subject: { type: string; id?: string }): Promise<Actor> {
    const actor = await requireActor(ctx);
    const header = ctx.req.headers['x-access-reason'];
    const reason = typeof ctx.body['reason'] === 'string' ? ctx.body['reason'] : typeof header === 'string' ? header : undefined;
    const decision = authorize(actor, permission, reason);
    await q(`INSERT INTO audit_events (actor_id, action, subject_type, subject_id, reason, allowed)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [actor.accountId, permission, subject.type, subject.id ?? null, decision.reason, decision.allowed]);
    if (!decision.allowed) {
      if (decision.denial === 'reason_required') throw new HttpError(422, 'reason_required', 'Give a reason for this action.');
      throw new HttpError(403, 'forbidden', 'You do not have access to this.');
    }
    return actor;
  }

  async function activeMatchFor(accountId: string) {
    const rows = await q<{ match_id: string; other_id: string; stage: string; stage_deadline: string | null;
      introduction: unknown }>(
      `SELECT m.id AS match_id, o.account_id AS other_id, m.stage, m.stage_deadline, m.introduction
         FROM match_participants me JOIN matches m ON m.id = me.match_id
         JOIN match_participants o ON o.match_id = m.id AND o.account_id <> me.account_id
        WHERE me.account_id = $1 AND me.is_active`, [accountId]);
    return rows[0] ?? null;
  }

  /** The member's own recent letter text, so contact details split across letters are still caught. */
  async function ownLetterText(matchId: string, accountId: string): Promise<string[]> {
    const rows = await q<{ t: string }>(
      `SELECT t FROM (SELECT question AS t, asked_at AS at FROM love_letters WHERE match_id = $1 AND asker_id = $2
                      UNION ALL SELECT answer, answered_at FROM love_letters WHERE match_id = $1 AND asker_id <> $2 AND answer IS NOT NULL) x
        ORDER BY at DESC LIMIT 2`, [matchId, accountId]);
    return rows.map((r) => r.t).reverse();
  }

  async function requireMatch(ctx: Ctx) {
    const actor = await requireActor(ctx);
    if (actor.status === 'suspended' || actor.status === 'deleted') throw new HttpError(403, 'forbidden', 'Account restricted.');
    const match = await activeMatchFor(actor.accountId);
    if (!match) throw new HttpError(404, 'no_active_match', 'This connection has closed.');
    // Stale-request guard: an app that was showing an older (closed) connection must never act on a newer one.
    const expected = ctx.req.headers['x-match-id'];
    if (typeof expected === 'string' && expected && expected !== match.match_id) {
      throw new HttpError(409, 'stale_match', 'This connection has changed. Your screen has been refreshed.');
    }
    return { actor, match };
  }

  /**
   * Screens pre-unveiling text. On a hit, records a content-free interception and refuses with 422 so the
   * member can edit and resend. Nothing is stored or delivered.
   */
  async function screenText(actor: Actor, context: string, raw: unknown, max: number, recent: readonly string[] = []): Promise<string> {
    const r = screenPreUnveiling(raw, max, recent);
    if (r.ok) return r.value!;
    if (r.identity.length) {
      await q(`SELECT record_identity_interception($1, $2, $3::text[])`,
        [actor.accountId, context, `{${r.identity.map((f) => f.kind).join(',')}}`]);
      throw new HttpError(422, 'identity_protected', r.errors[0]!, [...r.errors]);
    }
    throw new HttpError(422, 'letter_rejected', r.errors[0]!, [...r.errors]);
  }

  /** Matchmaking candidates in the same shape the matching engine uses. */
  async function loadCandidates(ids: readonly string[]): Promise<Candidate[]> {
    if (!ids.length) return [];
    const rows = await q<Omit<Candidate, 'waitingSince'> & { waitingSince: string }>(
      `${CANDIDATE_SQL} WHERE a.id = ANY($1::uuid[])`, [`{${ids.join(',')}}`]);
    return rows.map((c) => ({ ...c, waitingSince: new Date(c.waitingSince) }));
  }

  const helpers: RouteHelpers = { q, requireActor, requireMatch, requireStaff, send, now, screenText, loadCandidates, db: config.db };

  // ---- Routes -----------------------------------------------------------------------------------------------

  const legalSettings: LegalSettings = config.legal ?? { draft: true };
  const routes: Record<string, Handler> = {
    'GET /v1/health': async ({ res }) => send(res, 200, { ok: true }),

    /** Public, non-secret settings the app needs before sign-in. */
    'GET /v1/config': async ({ res }) => send(res, 200, {
      staging: config.staging === true, inviteRequired: Boolean(config.inviteCode), passwordReset: Boolean(config.mailer && config.publicUrl),
      legal: legalSettings,
    }),

    // Password reset. The answer is the same whether or not the address has an account, so the endpoint cannot be
    // used to find out who is a member. Links are single-use, expire after 30 minutes, and sign out every device.
    'POST /v1/auth/password-reset': async ({ res, body, clientKey }) => {
      authLimiter.check(`reset:${clientKey}`, now().getTime());
      if (!config.mailer || !config.publicUrl) throw new HttpError(503, 'reset_unavailable', 'Password reset is not available yet. Please contact support.');
      const email = validateEmail(body['email']);
      if (!email.ok) throw new HttpError(422, 'validation_failed', 'Please enter a valid email address.');
      authLimiter.check(`reset-email:${email.value}`, now().getTime());
      const [acct] = await q<{ id: string }>(`SELECT id FROM accounts WHERE email = $1 AND status NOT IN ('deleted', 'suspended')`, [email.value]);
      if (acct) {
        const token = randomBytes(32).toString('base64url');
        await q(`INSERT INTO password_resets (account_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING id`,
          [acct.id, hashSessionToken(token, sessionPepper), new Date(now().getTime() + 30 * 60_000)]);
        const link = `${config.publicUrl.replace(/\/$/, '')}/app/#/reset/${token}`;
        try {
          await config.mailer.send({ to: email.value, subject: 'Reset your Unveiled password', text:
            `Someone asked to reset the password for this Unveiled account.\n\nTo choose a new password, open this link within 30 minutes:\n${link}\n\n` +
            `If this wasn't you, you can ignore this email; your password won't change.\n\nUnveiled by EverVow` });
        } catch (e) {
          config.errorReporter?.report(e, { method: 'POST', route: '/v1/auth/password-reset (mail)' });
        }
      }
      send(res, 202, { message: 'If that address has an account, we have emailed a link to reset the password.' });
    },

    'POST /v1/auth/password-reset/confirm': async ({ res, body, clientKey }) => {
      authLimiter.check(`reset-confirm:${clientKey}`, now().getTime());
      const token = typeof body['token'] === 'string' ? body['token'].trim() : '';
      const password = validatePassword(body['password']);
      if (!password.ok) throw new HttpError(422, 'validation_failed', 'Please choose a stronger password.', password.errors);
      if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new HttpError(404, 'reset_link_invalid', 'This reset link has expired or was already used. Request a new one.');
      const hash = await hashPassword(password.value);
      try {
        await q(`SELECT use_password_reset($1, $2)`, [hashSessionToken(token, sessionPepper), hash]);
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) throw new HttpError(404, 'reset_link_invalid', 'This reset link has expired or was already used. Request a new one.');
        throw e;
      }
      send(res, 200, { message: 'Your password has been changed. Please sign in again.' });
    },

    'POST /v1/auth/register': async ({ res, body, clientKey }) => {
      authLimiter.check(`register:${clientKey}`, now().getTime());
      const email = validateEmail(body['email']);
      const password = validatePassword(body['password']);
      const dob = validateDateOfBirth(body['dateOfBirth'], now());
      const policy = typeof body['acceptedPolicyVersion'] === 'string' && body['acceptedPolicyVersion'].trim();
      const errors = [email, password, dob].flatMap((r) => (r.ok ? [] : r.errors));
      if (!policy) errors.push('please accept the terms and privacy policy');
      if (errors.length || !email.ok || !password.ok) throw new HttpError(422, 'validation_failed', 'Please check your details.', errors);
      if (config.inviteCode && !(typeof body['inviteCode'] === 'string' && sameSecret(body['inviteCode'].trim(), config.inviteCode))) {
        throw new HttpError(403, 'invite_required', 'Unveiled is in private testing. Please enter the invite code you were given.');
      }
      const hash = await hashPassword(password.value);
      const existing = await q(`SELECT id FROM accounts WHERE email = $1 AND status <> 'deleted'`, [email.value]);
      if (existing.length) throw new HttpError(409, 'registration_failed', 'We could not create an account with these details.');
      const [acct] = await q<{ id: string }>(
        `INSERT INTO accounts (email, password_hash) VALUES ($1, $2) RETURNING id`, [email.value, hash]);
      await q(`INSERT INTO consent_records (account_id, purpose, policy_version) VALUES ($1, 'terms_and_privacy', $2) RETURNING id`,
        [acct!.id, policy]);
      await issueSession(res, acct!.id, 'pending_verification', ['member'], 201);
    },

    'POST /v1/auth/login': async ({ res, body, clientKey }) => {
      const email = validateEmail(body['email']);
      authLimiter.check(`login:${clientKey}:${email.ok ? email.value : ''}`, now().getTime());
      const password = typeof body['password'] === 'string' ? body['password'] : '';
      const rows = email.ok
        ? await q<{ id: string; password_hash: string; status: AccountStatus; roles: Role[] }>(
          `SELECT a.id, a.password_hash, a.status,
                  coalesce(array_agg(r.role) FILTER (WHERE r.role IS NOT NULL), '{member}') AS roles
             FROM accounts a LEFT JOIN account_roles r ON r.account_id = a.id
            WHERE a.email = $1 AND a.status NOT IN ('deleted', 'suspended') GROUP BY a.id`, [email.value])
        : [];
      const row = rows[0];
      const ok = await verifyPassword(password, row?.password_hash ?? (await dummyHash));
      if (!row || !ok) throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect.');
      await issueSession(res, row.id, row.status, row.roles);
    },

    'POST /v1/auth/logout': async ({ req, res }) => {
      const token = tokenFrom(req);
      if (token) await q(`UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL RETURNING id`,
        [hashSessionToken(token, sessionPepper)]);
      send(res, 204, undefined, { 'set-cookie': 'unveiled_session=; HttpOnly; Path=/; Max-Age=0' });
    },

    'GET /v1/me': async (ctx) => {
      const a = await requireActor(ctx);
      send(ctx.res, 200, { accountId: a.accountId, status: a.status, roles: a.roles });
    },

    'GET /v1/me/profile': async (ctx) => {
      const a = await requireActor(ctx);
      const [p] = await q(`SELECT first_name AS "firstName", date_of_birth AS "dateOfBirth", gender,
          seeking_genders AS "seekingGenders", city, country_code AS "countryCode", intent, about
          FROM profiles WHERE account_id = $1`, [a.accountId]);
      if (!p) throw new HttpError(404, 'not_found', 'You have not created a profile yet.');
      send(ctx.res, 200, p);
    },

    'PUT /v1/me/profile': async (ctx) => {
      const a = await requireActor(ctx);
      const r = validateProfileInput(ctx.body, now());
      if (!r.ok) throw new HttpError(422, 'validation_failed', 'Please check your profile.', r.errors);
      const p = r.value;
      await q(`INSERT INTO profiles (account_id, first_name, date_of_birth, gender, seeking_genders, city, country_code, intent, about)
               VALUES ($1, $2, $3, $4, $5::text[], $6, $7, $8, $9)
               ON CONFLICT (account_id) DO UPDATE SET first_name = EXCLUDED.first_name, date_of_birth = EXCLUDED.date_of_birth,
                 gender = EXCLUDED.gender, seeking_genders = EXCLUDED.seeking_genders, city = EXCLUDED.city,
                 country_code = EXCLUDED.country_code, intent = EXCLUDED.intent, about = EXCLUDED.about
               RETURNING account_id`,
        [a.accountId, p.firstName, p.dateOfBirth, p.gender, p.seekingGenders, p.city, p.countryCode, p.intent, p.about ?? null]);
      send(ctx.res, 200, { saved: true });
    },

    /** Preferences, attributes, non-negotiables and questionnaire answers — replaced as a whole, atomically. */
    'PUT /v1/me/matching': async (ctx) => {
      const a = await requireActor(ctx);
      const b = ctx.body;
      const errors: string[] = [];
      const ageMin = Number(b['ageMin']), ageMax = Number(b['ageMax']);
      if (!Number.isInteger(ageMin) || !Number.isInteger(ageMax) || ageMin < 18 || ageMax > 120 || ageMin > ageMax) {
        errors.push('age range must be whole numbers between 18 and 120');
      }
      const keyOk = (k: string) => /^[a-z_]{2,40}$/.test(k) && !['race', 'ethnicity', 'skin_colour', 'skin_color'].includes(k);
      const attributes = (b['attributes'] ?? {}) as Record<string, unknown>;
      const nonNeg = (b['nonNegotiables'] ?? {}) as Record<string, unknown>;
      for (const [k, v] of Object.entries(attributes)) if (!keyOk(k) || typeof v !== 'string' || !v.trim()) errors.push(`attribute "${k}" is not allowed`);
      for (const [k, v] of Object.entries(nonNeg)) {
        if (!keyOk(k) || !Array.isArray(v) || !v.length || !v.every((x) => typeof x === 'string')) errors.push(`non-negotiable "${k}" is not allowed`);
      }
      const answers = Array.isArray(b['answers']) ? (b['answers'] as Record<string, unknown>[]) : [];
      for (const ans of answers) {
        if (typeof ans['questionKey'] !== 'string' || !/^[a-z0-9_]{2,60}$/.test(ans['questionKey'])
          || !DIMENSIONS.includes(ans['dimension'] as never) || ![1, 2, 3, 4, 5].includes(Number(ans['value']))
          || ![1, 2, 3].includes(Number(ans['importance'] ?? 2))) errors.push('one or more questionnaire answers are invalid');
      }
      if (errors.length) throw new HttpError(422, 'validation_failed', 'Please check your matching details.', [...new Set(errors)]);
      const id = a.accountId;
      await db.transaction([
        { sql: `INSERT INTO match_preferences (account_id, age_min, age_max) VALUES ($1, $2, $3)
                ON CONFLICT (account_id) DO UPDATE SET age_min = EXCLUDED.age_min, age_max = EXCLUDED.age_max, updated_at = now()`,
          params: [id, ageMin, ageMax] },
        { sql: `DELETE FROM member_attributes WHERE account_id = $1`, params: [id] },
        { sql: `DELETE FROM non_negotiables WHERE account_id = $1`, params: [id] },
        { sql: `DELETE FROM compatibility_answers WHERE account_id = $1`, params: [id] },
        ...Object.entries(attributes).map(([k, v]) => ({
          sql: `INSERT INTO member_attributes (account_id, key, value) VALUES ($1, $2, $3)`, params: [id, k, String(v).trim()] })),
        ...Object.entries(nonNeg).map(([k, v]) => ({
          sql: `INSERT INTO non_negotiables (account_id, key, value) VALUES ($1, $2, $3::jsonb)`, params: [id, k, JSON.stringify(v)] })),
        ...answers.map((x) => ({
          sql: `INSERT INTO compatibility_answers (account_id, question_key, dimension, value, importance) VALUES ($1, $2, $3, $4, $5)`,
          params: [id, x['questionKey'] as string, x['dimension'] as string, Number(x['value']), Number(x['importance'] ?? 2)] })),
      ]).catch((e) => { throw e instanceof DbError ? fromDbError(e) : e; });
      send(ctx.res, 200, { saved: true });
    },

    /**
     * The member's view of their current match. Never includes the other member's id, name, photos, age,
     * location or profile; only the stage, non-identifying introduction, letters and the sealed decision view.
     */
    'GET /v1/me/match': async (ctx) => {
      const actor = await requireActor(ctx);
      const m = await activeMatchFor(actor.accountId);
      if (!m) return send(ctx.res, 200, { match: null });
      const letters = await q<{ asker_id: string; question_number: number; question: string; answer: string | null }>(
        `SELECT asker_id, question_number, question, answer FROM love_letters WHERE match_id = $1
          ORDER BY asked_at, question_number`, [m.match_id]);
      const decisions = await q<{ account_id: string; decision: 'yes' | 'no' }>(
        `SELECT account_id, decision FROM stage_decisions WHERE match_id = $1 AND stage = $2::match_stage`, [m.match_id, m.stage]);
      const decisionStage = ['offered', 'first_date_decision', 'post_date_decision'].includes(m.stage);
      send(ctx.res, 200, {
        match: {
          matchId: m.match_id,
          // An introduction that began in Pulse: they already know each other's first name; the age is shown too.
          known: (m.introduction as { source?: string } | null)?.source === 'pulse'
            ? (await q<{ first_name: string; age: number }>(
              `SELECT first_name, date_part('year', age(date_of_birth))::int AS age FROM profiles WHERE account_id = $1`, [m.other_id]))
              .map((r) => ({ firstName: r.first_name, age: Number(r.age) }))[0] ?? null
            : null,
          stage: m.stage,
          respondBy: m.stage_deadline,
          introduction: m.introduction,
          letters: letters.map((l) => ({
            from: l.asker_id === actor.accountId ? 'you' : 'them',
            number: l.question_number, question: l.question, answer: l.answer,
          })),
          decision: decisionStage
            ? viewDecisions(actor.accountId, m.other_id,
              decisions.map((d) => ({ accountId: d.account_id, decision: d.decision })), false,
              { showOtherYes: m.stage === 'first_date_decision' })
            : null,
          date: await dateViewFor(helpers, m.match_id, actor.accountId, m.other_id, m.stage),
        },
      });
    },

    'POST /v1/me/match/decision': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const d = ctx.body['decision'];
      if (d !== 'yes' && d !== 'no') throw new HttpError(422, 'validation_failed', 'Decision must be "yes" or "no".');
      const [r] = await q<{ decide: string }>(`SELECT decide($1, $2, $3)`, [match.match_id, actor.accountId, d]);
      // Do not reveal whether the other member has decided: report only the stage, which changes only when both have.
      send(ctx.res, 200, { recorded: true, stage: r!.decide });
    },

    'POST /v1/me/match/questions': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const value = await screenText(actor, 'love_letter', ctx.body['question'], 500, await ownLetterText(match.match_id, actor.accountId));
      const [r] = await q<{ ask_question: number }>(`SELECT ask_question($1, $2, $3)`, [match.match_id, actor.accountId, value]);
      send(ctx.res, 201, { questionNumber: r!.ask_question });
    },

    'POST /v1/me/match/answers': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const value = await screenText(actor, 'love_letter', ctx.body['answer'], 1500, await ownLetterText(match.match_id, actor.accountId));
      const [r] = await q<{ answer_question: string }>(`SELECT answer_question($1, $2, $3)`, [match.match_id, actor.accountId, value]);
      send(ctx.res, 200, { stage: r!.answer_question });
    },

    'POST /v1/me/match/ready': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      const [r] = await q<{ mark_ready_to_decide: string }>(`SELECT mark_ready_to_decide($1, $2)`, [match.match_id, actor.accountId]);
      send(ctx.res, 200, { stage: r!.mark_ready_to_decide });
    },

    'POST /v1/me/match/withdraw': async (ctx) => {
      const { actor, match } = await requireMatch(ctx);
      await q(`SELECT withdraw_from_match($1, $2)`, [match.match_id, actor.accountId]);
      send(ctx.res, 200, { withdrawn: true });
    },

    'POST /v1/me/block': async (ctx) => {
      // Blocks the current match partner without revealing who they are; closes the match.
      const { actor, match } = await requireMatch(ctx);
      await q(`INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING blocker_id`,
        [actor.accountId, match.other_id]);
      await q(`SELECT withdraw_from_match($1, $2)`, [match.match_id, actor.accountId]);
      send(ctx.res, 200, { blocked: true });
    },

    // ---- Staff ----

    'POST /v1/staff/accounts/:id/verification': async (ctx) => {
      const id = ctx.params['id']!;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Not found.');
      await requireStaff(ctx, 'verification:review', { type: 'account', id });
      const outcome = ctx.body['outcome'];
      if (outcome !== 'verified' && outcome !== 'rejected') throw new HttpError(422, 'validation_failed', 'Outcome must be verified or rejected.');
      const updated = await q(`UPDATE accounts SET status = CASE WHEN $2 = 'verified' THEN 'active'::account_status ELSE status END,
                                 matching_eligible_since = CASE WHEN $2 = 'verified' THEN now() ELSE matching_eligible_since END
                               WHERE id = $1 AND status = 'pending_verification' RETURNING id`, [id, outcome]);
      if (!updated.length) throw new HttpError(409, 'not_allowed', 'This account is not awaiting verification.');
      await q(`INSERT INTO verifications (account_id, kind, status, decided_at) VALUES ($1, 'identity', $2::verification_status, now()) RETURNING id`,
        [id, outcome]);
      send(ctx.res, 200, { outcome });
    },

    'POST /v1/staff/matching/run': async (ctx) => {
      await requireStaff(ctx, 'matching:run', { type: 'matching_batch' });
      const pool = await q<Omit<Candidate, 'waitingSince'> & { waitingSince: string }>(
        `${CANDIDATE_SQL}
          WHERE a.status = 'active'
            AND (a.matching_paused_until IS NULL OR a.matching_paused_until < now())
            AND NOT EXISTS (SELECT 1 FROM match_participants x WHERE x.account_id = a.id AND x.is_active)`);
      const excluded = await q<{ a: string; b: string }>(
        `SELECT x.account_id AS a, y.account_id AS b FROM match_participants x
           JOIN match_participants y ON x.match_id = y.match_id AND x.account_id < y.account_id
         UNION SELECT blocker_id, blocked_id FROM blocks`);
      const pairs = allocateMatches(pool.map((c) => ({ ...c, waitingSince: new Date(c.waitingSince) })), {
        now: now(), excludedPairs: new Set(excluded.map((e) => pairKey(e.a, e.b))),
      });
      let created = 0, skipped = 0;
      for (const p of pairs) {
        try {
          await db.query(`SELECT create_match($1, $2, $3::jsonb)`, [p.a, p.b, p.introduction as never]);
          created += 1;
        } catch {
          skipped += 1; // someone became unavailable concurrently; the database refused safely
        }
      }
      // Aggregate counts only — staff do not see who was matched with whom here.
      send(ctx.res, 200, { eligible: pool.length, created, skipped });
    },

    'POST /v1/staff/matching/expire': async (ctx) => {
      await requireStaff(ctx, 'matching:run', { type: 'expiry_job' });
      const [r] = await q<{ expire_due_matches: number }>(`SELECT expire_due_matches()`);
      send(ctx.res, 200, { expired: r!.expire_due_matches });
    },
  };

  Object.assign(routes, phase3Routes(helpers), phase4Routes(helpers), exploreRoutes(helpers), pulseRoutes(helpers), contentRoutes(helpers), discoveryRoutes({ ...helpers, ai: config.discoveryAI }));

  function match(method: string, path: string): { handler: Handler; params: Record<string, string> } | null {
    const exact = routes[`${method} ${path}`];
    if (exact) return { handler: exact, params: {} };
    for (const [key, handler] of Object.entries(routes)) {
      const [m, pattern] = key.split(' ') as [string, string];
      if (m !== method || !pattern.includes(':')) continue;
      const pp = pattern.split('/'), ap = path.split('/');
      if (pp.length !== ap.length) continue;
      const params: Record<string, string> = {};
      if (pp.every((seg, i) => (seg.startsWith(':') ? ((params[seg.slice(1)] = decodeURIComponent(ap[i]!)), true) : seg === ap[i]))) {
        return { handler, params };
      }
    }
    return null;
  }

  return createServer(async (req, res) => {
    let routeKey = '';
    if (config.staging) res.setHeader('x-robots-tag', 'noindex, nofollow');
    try {
      const rawPath = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
      if (req.method === 'GET' && config.staticSites) {
        if (rawPath === '/') {
          res.writeHead(302, { location: config.staticSites[0]!.prefix });
          return void res.end();
        }
        for (const site of config.staticSites) {
          const bare = site.prefix.replace(/\/$/, '');
          if (rawPath === bare) { res.writeHead(302, { location: site.prefix }); return void res.end(); }
          if (rawPath.startsWith(site.prefix) && (await serveStatic(res, site.dir, rawPath.slice(site.prefix.length)))) return;
        }
      }
      const path = rawPath.replace(/\/+$/, '') || '/';
      const legalPage = req.method === 'GET' ? renderLegal(path, legalSettings) : null;
      if (legalPage) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
          'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" });
        return void res.end(legalPage);
      }
      if (req.method === 'GET' && path === '/robots.txt') {
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
        return void res.end(config.staging ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nDisallow: /v1/\nDisallow: /staff/\n');
      }
      const found = match(req.method ?? 'GET', path);
      routeKey = found ? `${req.method} ${Object.entries(routes).find(([, h]) => h === found.handler)?.[0].split(' ')[1] ?? path}` : '';
      if (!found) throw new HttpError(404, 'not_found', 'Not found.');
      const body = await readJson(req);
      const clientKey = clientAddress(req.headers['x-forwarded-for'], req.socket.remoteAddress, config.trustedProxyHops);
      await found.handler({ req, res, body, params: found.params, clientKey });
      if (!res.headersSent) send(res, 204, undefined);
    } catch (e) {
      const err = e instanceof HttpError ? e : e instanceof DbError ? fromDbError(e) : new HttpError(500, 'internal', 'Something went wrong.');
      if (err.status === 500) {
        console.error(e);
        config.errorReporter?.report(e, { method: req.method ?? 'GET', route: routeKey || 'unmatched' });
      }
      if (!res.headersSent) send(res, err.status, { error: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) });
    }
  });
}
