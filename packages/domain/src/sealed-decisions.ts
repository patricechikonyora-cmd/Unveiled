// How stage decisions are shown to a member.
// A member always sees their own decision. The other member's full decision is revealed once both have decided
// or the window has closed. Master instructions §9: at the first-date decision, a "yes" is visible straight away
// (showOtherYes) so the other person knows their match is interested — with no pressure to reciprocate.
// A "no" is never shown early.

import type { AccountId } from './types.ts';

export type Decision = 'yes' | 'no';

export interface RecordedDecision {
  readonly accountId: AccountId;
  readonly decision: Decision;
}

export type DecisionView =
  | { status: 'waiting'; own: Decision | null; otherInterested?: true }
  | { status: 'revealed'; own: Decision | null; other: Decision | null; mutualYes: boolean };

export function viewDecisions(
  viewerId: AccountId,
  otherId: AccountId,
  decisions: readonly RecordedDecision[],
  windowClosed: boolean,
  { showOtherYes = false }: { showOtherYes?: boolean } = {},
): DecisionView {
  const own = decisions.find((d) => d.accountId === viewerId)?.decision ?? null;
  const other = decisions.find((d) => d.accountId === otherId)?.decision ?? null;
  if ((own !== null && other !== null) || windowClosed) {
    return { status: 'revealed', own, other, mutualYes: own === 'yes' && other === 'yes' };
  }
  return showOtherYes && other === 'yes' ? { status: 'waiting', own, otherInterested: true } : { status: 'waiting', own };
}
