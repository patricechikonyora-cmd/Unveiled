// Who may see a member's private profile (blueprint §2.7, §5).
// Members: only themselves, or a matched member holding an unrevoked access grant with no block either way.
// Staff access is NOT decided here; it goes through auth.authorize, which requires a permission and an audit record.

import type { AccountId } from './types.ts';

export interface AccessGrant {
  readonly viewerId: AccountId;
  readonly subjectId: AccountId;
  readonly revokedAt: Date | null;
}

export interface Block {
  readonly blockerId: AccountId;
  readonly blockedId: AccountId;
}

export interface VisibilityContext {
  readonly grants: readonly AccessGrant[];
  readonly blocks: readonly Block[];
}

export function isBlockedEitherWay(a: AccountId, b: AccountId, blocks: readonly Block[]): boolean {
  return blocks.some(
    (x) => (x.blockerId === a && x.blockedId === b) || (x.blockerId === b && x.blockedId === a),
  );
}

export function canViewPrivateProfile(viewerId: AccountId, subjectId: AccountId, ctx: VisibilityContext): boolean {
  if (viewerId === subjectId) return true;
  if (isBlockedEitherWay(viewerId, subjectId, ctx.blocks)) return false;
  return ctx.grants.some((g) => g.viewerId === viewerId && g.subjectId === subjectId && g.revokedAt === null);
}
