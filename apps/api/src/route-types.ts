// Shared types for route modules.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Actor } from '../../../packages/domain/src/index.ts';
import type { Permission } from '../../../packages/auth/src/index.ts';
import type { Candidate } from '../../../packages/matching/src/index.ts';
import type { Db } from './db.ts';

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: string[] | undefined;
  constructor(status: number, code: string, message: string, details?: string[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  body: Record<string, unknown>;
  params: Record<string, string>;
  clientKey: string;
}

export type Handler = (ctx: Ctx) => Promise<void>;

export interface ActiveMatch {
  match_id: string;
  other_id: string;
  stage: string;
  stage_deadline: string | null;
  introduction: unknown;
}

export interface RouteHelpers {
  q<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  requireActor(ctx: Ctx): Promise<Actor>;
  requireMatch(ctx: Ctx): Promise<{ actor: Actor; match: ActiveMatch }>;
  requireStaff(ctx: Ctx, permission: Permission, subject: { type: string; id?: string }): Promise<Actor>;
  send(res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>): void;
  now(): Date;
  /** Screens pre-unveiling text; throws 422 (identity_protected or letter_rejected) and records interceptions. */
  screenText(actor: Actor, context: string, raw: unknown, max: number, recent?: readonly string[]): Promise<string>;
  loadCandidates(ids: readonly string[]): Promise<Candidate[]>;
  db: Db;
}
