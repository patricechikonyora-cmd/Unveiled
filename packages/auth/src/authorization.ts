// Role-based authorization with an explicit allow-list (docs/decisions/0003-roles-and-staff-access.md).
// Anything not listed is denied. Sensitive permissions require a reason and must be audited.

import type { Actor, Role } from '../../domain/src/index.ts';

export const PERMISSIONS = [
  // member self-service
  'profile:read_own',
  'profile:update_own',
  'account:delete_own',
  'report:create',
  'block:create',
  // staff operations
  'verification:review',          // view identity-verification material
  'moderation:review_content',    // love letters, feedback, photos
  'date:schedule',                // availability and general location only
  'safety:read_reports',
  'safety:restrict_account',
  'staff:manage_roles',
  'metrics:read_aggregate',
  'matching:run',                // run the matching batch and the stage-expiry job
  'weddings:read_referrals',     // couples who BOTH consented to EverVow Weddings contact
  'stories:read',                // couples who BOTH consented to share their story
  'content:edit',                // Content Studio: draft and edit Discovery, prompts, scenarios, resources
  'content:publish',             // Content Studio: publish or retire content members will see
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MEMBER_PERMISSIONS: readonly Permission[] = [
  'profile:read_own', 'profile:update_own', 'account:delete_own', 'report:create', 'block:create',
];

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  member: MEMBER_PERMISSIONS,
  scheduler: ['date:schedule'],
  moderator: ['moderation:review_content'],
  verifier: ['verification:review'],
  safety: ['safety:read_reports', 'safety:restrict_account'],
  admin: ['staff:manage_roles', 'metrics:read_aggregate', 'matching:run', 'stories:read', 'content:edit', 'content:publish'],
  weddings: ['weddings:read_referrals'],
  content: ['content:edit', 'content:publish'],
};

/** Permissions that expose personal data or restrict members: require a stated reason and an audit record. */
export const SENSITIVE_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  'verification:review',
  'moderation:review_content',
  'date:schedule',
  'safety:read_reports',
  'safety:restrict_account',
  'staff:manage_roles',
  'matching:run',
  'weddings:read_referrals',
  'stories:read',
]);

export interface AuthorizationDecision {
  readonly allowed: boolean;
  readonly permission: Permission;
  readonly actorId: string;
  readonly reason: string | null;
  readonly mustAudit: boolean;
  readonly denial?: 'inactive_account' | 'missing_permission' | 'reason_required';
}

/**
 * Decide whether an actor may use a permission. Callers MUST persist an audit_event whenever
 * `mustAudit` is true — including for denials of sensitive permissions.
 */
export function authorize(actor: Actor, permission: Permission, reason?: string): AuthorizationDecision {
  const sensitive = SENSITIVE_PERMISSIONS.has(permission);
  const base = { permission, actorId: actor.accountId, reason: reason?.trim() || null, mustAudit: sensitive };

  // Suspended or deleted accounts can do nothing. Pending (unverified) accounts keep member self-service
  // permissions; they are kept out of matching by the database (only 'active' accounts can be matched).
  if (actor.status === 'suspended' || actor.status === 'deleted') {
    return { ...base, allowed: false, mustAudit: true, denial: 'inactive_account' };
  }
  const granted = actor.roles.some((role) => ROLE_PERMISSIONS[role].includes(permission));
  if (!granted) return { ...base, allowed: false, denial: 'missing_permission' };
  if (sensitive && !base.reason) return { ...base, allowed: false, denial: 'reason_required' };
  return { ...base, allowed: true };
}

export function permissionsFor(roles: readonly Role[]): Set<Permission> {
  return new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r]));
}
