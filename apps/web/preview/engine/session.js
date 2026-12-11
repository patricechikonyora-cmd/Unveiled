// Generated from packages/discovery/src/session.ts by scripts/build-preview-engine.ts. Do not edit.
// Choosing the next Discovery question.
//
// A suggested session is ten questions, but members can stop after one or keep going. The next question is
// chosen when it is needed (not planned up front), so follow-ups can depend on answers given moments earlier and
// a skipped question is simply replaced. For each block of ten the suggested mix is:
//   4 new prompts · 3 personalised follow-ups (when there is enough context) · 2 practical (scenario/exercise) · 1 deeper reflection
// Nothing answered is ever offered again automatically, nor anything that reads as the same question.

                                                 
import { lexicalIndex, NEAR_DUPLICATE,                    } from './similarity.js';

export const SESSION_SIZE = 10;
const SEQUENCE                  = ['prompt', 'practical', 'prompt', 'followup', 'prompt', 'practical', 'followup', 'reflection', 'prompt', 'followup'];
                                                               
const FALLBACK                  = ['prompt', 'practical', 'followup', 'reflection'];
const SKIP_COOLDOWN_MS = 30 * 86_400_000;

                               
              
                                                                                                        
                             
                            
                                                                         
 

                            
                                                                                                 
                                                                             
                       
                                                                                                            
                                                                        
                                                                                                     
             
                        
 

                                                                          

const slotOf = (q       )       => (q === 'scenario' || q === 'exercise' ? 'practical' : q === 'followup' ? 'followup' : q === 'reflection' ? 'reflection' : 'prompt');

function rng(seed        ) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1_000_000) / 1_000_000; };
}

export function renderText(item          , history                         )                {
  if (item.qtype !== 'followup') return item.text;
  const parent = history.find((h) => h.key === item.dependsOn && h.answeredAt);
  if (!parent?.answerLabel) return null; // dependency not met
  return item.text.replace('{answer}', parent.answerLabel);
}

/** Every item this member could be offered right now, with the text they would see. */
export function eligible(input                                      )                                     {
  const now = (input.now ?? new Date()).getTime();
  const index = input.index ?? lexicalIndex;
  const answered = new Set(input.history.filter((h) => h.answeredAt).map((h) => h.key));
  const recentlySkipped = new Set(input.history.filter((h) => h.skippedAt && now - new Date(h.skippedAt).getTime() < SKIP_COOLDOWN_MS).map((h) => h.key));
  const answeredTexts = input.history.filter((h) => h.answeredAt).map((h) => h.text);
  const out                                     = [];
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
export function nextQuestion(input           )                      {
  const options = eligible(input);
  if (!options.length) return null;
  const random = rng(`${input.seed}:${input.position}`);
  const want = SEQUENCE[input.position % SEQUENCE.length] ;
  // Spread across subtopics: prefer subtopics not yet touched in this session.
  const touched = new Set(input.pool.filter((p) => input.servedThisSession.includes(p.key)).map((p) => p.subtopic));
  for (const slot of [want, ...FALLBACK.filter((f) => f !== want)]) {
    const inSlot = options.filter((o) => slotOf(o.item.qtype) === slot);
    if (!inSlot.length) continue;
    const fresh = inSlot.filter((o) => !touched.has(o.item.subtopic));
    const from = fresh.length ? fresh : inSlot;
    const pick = from[Math.floor(random() * from.length)] ;
    return { item: pick.item, text: pick.text, slot };
  }
  return null;
}
