// Choosing the next Discovery question.
//
// A suggested session is ten questions, but members can stop after one or keep going. The next question is
// chosen when it is needed (not planned up front), so follow-ups can depend on answers given moments earlier and
// a skipped question is simply replaced. For each block of ten the suggested mix is:
//   4 new prompts · 3 personalised follow-ups (when there is enough context) · 2 practical (scenario/exercise) · 1 deeper reflection
// Nothing answered is ever offered again automatically, nor anything that reads as the same question.

import type { BankItem, QType } from './bank.ts';
import { lexicalIndex, NEAR_DUPLICATE, type SemanticIndex } from './similarity.ts';

export const SESSION_SIZE = 10;
const SEQUENCE: readonly Slot[] = ['prompt', 'practical', 'prompt', 'followup', 'prompt', 'practical', 'followup', 'reflection', 'prompt', 'followup'];
type Slot = 'prompt' | 'followup' | 'practical' | 'reflection';
const FALLBACK: readonly Slot[] = ['prompt', 'practical', 'followup', 'reflection'];
const SKIP_COOLDOWN_MS = 30 * 86_400_000;

export interface HistoryEntry {
  key: string;
  text: string;                 // the question as it was shown (follow-ups include the member's answer)
  answeredAt?: string | null;
  skippedAt?: string | null;
  answerLabel?: string | null;  // chosen option, for follow-up templates
}

export interface NextInput {
  pool: readonly BankItem[];               // published items, plus any generated for this member
  history: readonly HistoryEntry[];        // across all sessions and devices
  room: string | 'all';
  position: number;                        // questions already served in this session (answered or skipped)
  servedThisSession: readonly string[];    // keys shown in this session
  seed: string;                            // stable per session, so a reload shows the same question
  now?: Date;
  index?: SemanticIndex;
}

export interface NextQuestion { item: BankItem; text: string; slot: Slot }

const slotOf = (q: QType): Slot => (q === 'scenario' || q === 'exercise' ? 'practical' : q === 'followup' ? 'followup' : q === 'reflection' ? 'reflection' : 'prompt');

function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1_000_000) / 1_000_000; };
}

export function renderText(item: BankItem, history: readonly HistoryEntry[]): string | null {
  if (item.qtype !== 'followup') return item.text;
  const parent = history.find((h) => h.key === item.dependsOn && h.answeredAt);
  if (!parent?.answerLabel) return null; // dependency not met
  return item.text.replace('{answer}', parent.answerLabel);
}

/** Every item this member could be offered right now, with the text they would see. */
export function eligible(input: Omit<NextInput, 'position' | 'seed'>): { item: BankItem; text: string }[] {
  const now = (input.now ?? new Date()).getTime();
  const index = input.index ?? lexicalIndex;
  const answered = new Set(input.history.filter((h) => h.answeredAt).map((h) => h.key));
  const recentlySkipped = new Set(input.history.filter((h) => h.skippedAt && now - new Date(h.skippedAt).getTime() < SKIP_COOLDOWN_MS).map((h) => h.key));
  const answeredTexts = input.history.filter((h) => h.answeredAt).map((h) => h.text);
  const out: { item: BankItem; text: string }[] = [];
  for (const item of input.pool) {
    if (input.room !== 'all' && item.room !== input.room) continue;
    if (answered.has(item.key) || recentlySkipped.has(item.key) || input.servedThisSession.includes(item.key)) continue;
    const text = renderText(item, input.history);
    if (!text) continue;
    if (index.closest(text, answeredTexts).score >= NEAR_DUPLICATE) continue; // never a semantic repeat
    out.push({ item, text });
  }
  return out;
}

/** The next question for this session, or null when nothing fresh and safe is left. */
export function nextQuestion(input: NextInput): NextQuestion | null {
  const options = eligible(input);
  if (!options.length) return null;
  const random = rng(`${input.seed}:${input.position}`);
  const want = SEQUENCE[input.position % SEQUENCE.length]!;
  // Spread across subtopics: prefer subtopics not yet touched in this session.
  const touched = new Set(input.pool.filter((p) => input.servedThisSession.includes(p.key)).map((p) => p.subtopic));
  for (const slot of [want, ...FALLBACK.filter((f) => f !== want)]) {
    const inSlot = options.filter((o) => slotOf(o.item.qtype) === slot);
    if (!inSlot.length) continue;
    const fresh = inSlot.filter((o) => !touched.has(o.item.subtopic));
    const from = fresh.length ? fresh : inSlot;
    const pick = from[Math.floor(random() * from.length)]!;
    return { item: pick.item, text: pick.text, slot };
  }
  return null;
}
