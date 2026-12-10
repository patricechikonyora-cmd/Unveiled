// Matching engine (blueprint §4, §4.1). Deterministic and explainable: reciprocal hard filters, two-way
// weighted scoring, then batch allocation that favours good matches and members who have waited longest.
// Scores are internal decision aids, never shown to members and not predictions of relationship success.

import { ageOn, type RelationshipIntent } from '../../domain/src/index.ts';

export const DIMENSIONS = ['core_values', 'future_alignment', 'emotional_communication', 'lifestyle'] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export type Weights = Readonly<Record<Dimension, number>>;
/** Proposed initial weights — not empirically validated (blueprint §4). */
export const DEFAULT_WEIGHTS: Weights = {
  core_values: 0.3, future_alignment: 0.3, emotional_communication: 0.25, lifestyle: 0.15,
};

export interface Answer {
  readonly dimension: Dimension;
  readonly value: number;      // 1–5
  readonly importance: number; // 1–3, how much this member cares
}

export interface Candidate {
  readonly id: string;
  readonly dateOfBirth: string;
  readonly gender: string;
  readonly seekingGenders: readonly string[];
  readonly city: string;
  readonly countryCode: string;
  readonly intent: RelationshipIntent;
  readonly ageMin: number;
  readonly ageMax: number;
  /** Self-declared attributes others may filter on, e.g. { faith: 'christian', has_children: 'no' }. */
  readonly attributes: Readonly<Record<string, string>>;
  /** Non-negotiables: attribute key -> acceptable values for a partner. Missing partner attribute fails. */
  readonly nonNegotiables: Readonly<Record<string, readonly string[]>>;
  readonly answers: Readonly<Record<string, Answer>>;
  readonly waitingSince: Date;
}

export interface MatchingOptions {
  readonly now?: Date;
  readonly weights?: Weights;
  readonly threshold?: number;          // minimum mutual score to offer a match (0–1)
  readonly minSharedQuestions?: number; // refuse to score on too little information
  /** Pairs that must never be offered: blocked, matched before, safety-restricted. Key: pairKey(a, b). */
  readonly excludedPairs?: ReadonlySet<string>;
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const norm = (s: string) => s.trim().toLowerCase();

// --- Hard filters (reciprocal) ----------------------------------------------------------------------------

/** Does `b` satisfy everything `a` requires? */
function satisfies(a: Candidate, b: Candidate, now: Date): string | null {
  if (!a.seekingGenders.map(norm).includes(norm(b.gender))) return 'gender';
  const bAge = ageOn(b.dateOfBirth, now);
  if (bAge < a.ageMin || bAge > a.ageMax) return 'age';
  for (const [key, allowed] of Object.entries(a.nonNegotiables)) {
    const value = b.attributes[key];
    if (value === undefined || !allowed.map(norm).includes(norm(value))) return `non_negotiable:${key}`;
  }
  return null;
}

/** Returns null when the pair may be considered, otherwise the first failing reason (for internal diagnostics). */
export function hardFilterFailure(a: Candidate, b: Candidate, opts: MatchingOptions = {}): string | null {
  const now = opts.now ?? new Date();
  if (a.id === b.id) return 'same_member';
  if (opts.excludedPairs?.has(pairKey(a.id, b.id))) return 'excluded_pair';
  // Pilot geography: same city and country. Replace with distance once locations are geocoded.
  if (a.countryCode !== b.countryCode || norm(a.city) !== norm(b.city)) return 'location';
  // Open decision (blueprint §10): marriage-only vs all serious relationships. Conservative: intents must match.
  if (a.intent !== b.intent) return 'intent';
  return satisfies(a, b, now) ?? satisfies(b, a, now);
}

// --- Scoring ----------------------------------------------------------------------------------------------

export interface DirectionalScore {
  readonly total: number;
  readonly byDimension: Partial<Record<Dimension, number>>;
  readonly sharedQuestions: number;
}

/** How well `b`'s answers fit what `a` cares about, weighted by `a`'s importance ratings. */
export function directionalScore(a: Candidate, b: Candidate, weights: Weights = DEFAULT_WEIGHTS): DirectionalScore {
  const sums: Partial<Record<Dimension, { s: number; w: number }>> = {};
  let shared = 0;
  for (const [key, ans] of Object.entries(a.answers)) {
    const other = b.answers[key];
    if (!other || other.dimension !== ans.dimension) continue;
    shared += 1;
    const similarity = 1 - Math.abs(ans.value - other.value) / 4;
    const acc = (sums[ans.dimension] ??= { s: 0, w: 0 });
    acc.s += similarity * ans.importance;
    acc.w += ans.importance;
  }
  const byDimension: Partial<Record<Dimension, number>> = {};
  let total = 0, weightUsed = 0;
  for (const d of DIMENSIONS) {
    const acc = sums[d];
    if (!acc || acc.w === 0) continue;
    byDimension[d] = acc.s / acc.w;
    total += byDimension[d]! * weights[d];
    weightUsed += weights[d];
  }
  // Renormalise over the dimensions both members answered.
  return { total: weightUsed ? total / weightUsed : 0, byDimension, sharedQuestions: shared };
}

export interface PairAssessment {
  readonly a: string;
  readonly b: string;
  readonly score: number; // mutual score: the weaker of the two directions
  readonly introduction: Introduction;
}

export interface Introduction {
  /** Broad, non-identifying themes only (blueprint §2.2). Never attributes, places or occupations. */
  readonly themes: readonly string[];
  readonly suggestedTopics: readonly string[];
}

const THEME_LABELS: Readonly<Record<Dimension, string>> = {
  core_values: 'You share similar core values',
  future_alignment: 'You picture similar futures',
  emotional_communication: 'You communicate in compatible ways',
  lifestyle: 'Your day-to-day lifestyles fit well',
};
const TOPICS: Readonly<Record<Dimension, string>> = {
  core_values: 'faith and what guides your choices',
  future_alignment: 'family, purpose and where you hope to be in five years',
  emotional_communication: 'how you handle disagreement and show care',
  lifestyle: 'how you like to spend your time and money',
};

export function assessPair(a: Candidate, b: Candidate, opts: MatchingOptions = {}): PairAssessment | null {
  if (hardFilterFailure(a, b, opts) !== null) return null;
  const weights = opts.weights ?? DEFAULT_WEIGHTS;
  const ab = directionalScore(a, b, weights);
  const ba = directionalScore(b, a, weights);
  if (Math.min(ab.sharedQuestions, ba.sharedQuestions) < (opts.minSharedQuestions ?? 4)) return null;
  const score = Math.min(ab.total, ba.total); // both members must be well served
  if (score < (opts.threshold ?? 0.6)) return null;

  const strong = DIMENSIONS.filter((d) => (ab.byDimension[d] ?? 0) >= 0.8 && (ba.byDimension[d] ?? 0) >= 0.8);
  const themes = strong.map((d) => THEME_LABELS[d]);
  const topicDims = strong.length ? strong : (['future_alignment'] as Dimension[]);
  return {
    a: a.id,
    b: b.id,
    score,
    introduction: { themes, suggestedTopics: topicDims.map((d) => TOPICS[d]) },
  };
}

// --- Allocation (blueprint §4.1) --------------------------------------------------------------------------

/** Up to +0.1 priority for the longer-waiting member of a pair: +0.01 per week waited. */
export function waitBonus(a: Candidate, b: Candidate, now: Date): number {
  const oldest = Math.min(a.waitingSince.getTime(), b.waitingSince.getTime());
  const weeks = Math.max(0, (now.getTime() - oldest) / (7 * 86_400_000));
  return Math.min(0.1, weeks * 0.01);
}

/**
 * Chooses at most one new match per member from the eligible pool. Greedy by priority (score + wait bonus).
 * Greedy is a deliberate, explainable starting point; evaluate against optimal assignment in the pilot.
 * Input must contain only members eligible right now (active, verified, not in a match or relationship).
 */
export function allocateMatches(pool: readonly Candidate[], opts: MatchingOptions = {}): PairAssessment[] {
  const now = opts.now ?? new Date();
  const ranked: { p: PairAssessment; priority: number }[] = [];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      // Order each pair by id so results do not depend on the order of the input pool.
      const [a, b] = pool[i]!.id < pool[j]!.id ? [pool[i]!, pool[j]!] : [pool[j]!, pool[i]!];
      const p = assessPair(a, b, { ...opts, now });
      if (p) ranked.push({ p, priority: p.score + waitBonus(a, b, now) });
    }
  }
  // Deterministic order: priority desc, then pair key for ties.
  ranked.sort((x, y) => y.priority - x.priority || pairKey(x.p.a, x.p.b).localeCompare(pairKey(y.p.a, y.p.b)));
  const used = new Set<string>();
  const chosen: PairAssessment[] = [];
  for (const { p } of ranked) {
    if (used.has(p.a) || used.has(p.b)) continue;
    used.add(p.a);
    used.add(p.b);
    chosen.push(p);
  }
  return chosen;
}
