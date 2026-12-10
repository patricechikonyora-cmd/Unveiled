// Server-side match stage state machine (blueprint §2, §5: explicit server-enforced transitions).
// Withdrawal to 'closed' is always permitted from any open stage.

import type { MatchStage } from './types.ts';

const FORWARD: Readonly<Record<MatchStage, readonly MatchStage[]>> = {
  offered: ['love_letters'],
  love_letters: ['first_date_decision'],
  first_date_decision: ['date_scheduling'],
  date_scheduling: ['date_scheduled'],
  date_scheduled: ['post_date_decision', 'date_scheduling'], // reschedule allowed
  post_date_decision: ['unveiled'],
  unveiled: ['relationship'],
  relationship: [],
  closed: [],
};

export function canTransition(from: MatchStage, to: MatchStage): boolean {
  if (from === 'closed') return false;
  if (to === 'closed') return true; // withdrawal, decline, expiry, safety, ending
  return FORWARD[from].includes(to);
}

export function assertTransition(from: MatchStage, to: MatchStage): void {
  if (!canTransition(from, to)) {
    throw new Error(`illegal match stage transition: ${from} -> ${to}`);
  }
}

/** Stages at which profiles have been mutually revealed. */
export function isUnveiledStage(stage: MatchStage): boolean {
  return stage === 'unveiled' || stage === 'relationship';
}
