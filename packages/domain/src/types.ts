// Core domain vocabulary. Kept in sync with db/migrations enums (tests check this).

export const ACCOUNT_STATUSES = ['pending_verification', 'active', 'paused', 'suspended', 'deleted'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const ROLES = ['member', 'scheduler', 'moderator', 'verifier', 'safety', 'admin', 'weddings', 'content'] as const;
export type Role = (typeof ROLES)[number];

export const MATCH_STAGES = [
  'offered',
  'love_letters',
  'first_date_decision',
  'date_scheduling',
  'date_scheduled',
  'post_date_decision',
  'unveiled',
  'relationship',
  'closed',
] as const;
export type MatchStage = (typeof MATCH_STAGES)[number];

export const CLOSE_REASONS = ['declined', 'withdrawn', 'expired', 'safety', 'ended', 'admin'] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

export const RELATIONSHIP_INTENTS = ['marriage', 'long_term'] as const;
export type RelationshipIntent = (typeof RELATIONSHIP_INTENTS)[number];

export type AccountId = string;

export interface Actor {
  readonly accountId: AccountId;
  readonly roles: readonly Role[];
  readonly status: AccountStatus;
}

export type Result<T, E = string[]> = { ok: true; value: T } | { ok: false; errors: E };
