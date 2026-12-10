// Sealed reveal of stage decisions (blueprint §2.4, proposed; pending sign-off in §11).
// A member always sees their own decision. The other member's decision is revealed only once both have
// decided, or the window has closed. Until then the API reports only "waiting".

import type { AccountId } from './types.ts';

export type Decision = 'yes' | 'no';

export interface RecordedDecision {
  readonly accountId: AccountId;
  readonly decision: Decision;
}

export type DecisionView =
  | { status: 'waiting'; own: Decision | null }
  | { status: 'revealed'; own: Decision | null; other: Decision | null; mutualYes: boolean };

export function viewDecisions(
  viewerId: AccountId,
  otherId: AccountId,
  decisions: readonly RecordedDecision[],
  windowClosed: boolean,
): DecisionView {
  const own = decisions.find((d) => d.accountId === viewerId)?.decision ?? null;
  const other = decisions.find((d) => d.accountId === otherId)?.decision ?? null;
  if ((own !== null && other !== null) || windowClosed) {
    return { status: 'revealed', own, other, mutualYes: own === 'yes' && other === 'yes' };
  }
  return { status: 'waiting', own };
}
