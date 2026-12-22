// Generated from packages/discovery/src/similarity.ts by scripts/build-preview-engine.ts. Do not edit.
// Duplicate detection for Discovery questions.
//
// Two layers, both deterministic and dependency-free:
//  1. Exact: a canonical fingerprint of the normalised question (case, punctuation, stop words, simple stemming,
//     and a small synonym map folded away, word order ignored).
//  2. Near-duplicate: cosine similarity over a blend of stemmed concept tokens and character trigrams.
//
// This is a lexical-semantic approximation, not an embedding model. It catches rephrasings that reuse the same
// ideas ("What helps you after a hard day?" vs "After a difficult day, what helps most?") but it is not perfect;
// near matches above the review threshold are sent to people in the Content Studio. An embedding provider can be
// plugged in behind `SemanticIndex` without changing callers.

const STOP = new Set(('a an the and or but of to in on for with at by from as is are was were be been being do does did ' +
  'you your yours yourself i me my we our us it its this that these those what which who whom how when where why ' +
  'would could should will can may might most more much very really just so if than then there their they them ' +
  'about into over after before during while some any each every all both either neither not no').split(' '));

/** Words that mean the same thing for our purposes fold to one concept. */
const SYNONYMS                         = {
  difficult: 'hard', tough: 'hard', stressful: 'hard', rough: 'hard',
  partner: 'partner', spouse: 'partner', significant: 'partner',
  helps: 'help', helped: 'help', helping: 'help', support: 'help', supports: 'help',
  feel: 'feel', feels: 'feel', feeling: 'feel', felt: 'feel',
  love: 'love', loved: 'love', loving: 'love', affection: 'love',
  money: 'money', finances: 'money', financial: 'money', budget: 'money', spending: 'money',
  argue: 'conflict', argument: 'conflict', disagreement: 'conflict', disagree: 'conflict', fight: 'conflict',
  future: 'future', ahead: 'future', someday: 'future',
  talk: 'talk', conversation: 'talk', discuss: 'talk', communicate: 'talk', communication: 'talk',
  value: 'value', values: 'value', principle: 'value', principles: 'value',
  appreciated: 'appreciate', appreciation: 'appreciate', valued: 'appreciate',
  safe: 'safe', secure: 'safe', safety: 'safe',
  week: 'time', day: 'time', evening: 'time',
};

function stem(w        )         {
  if (w.length > 5) {
    for (const suf of ['ations', 'ation', 'ments', 'ment', 'ness', 'ingly', 'ing', 'edly', 'ed', 'ies', 'es', 's', 'ly']) {
      if (w.endsWith(suf) && w.length - suf.length >= 4) return suf === 'ies' ? `${w.slice(0, -3)}y` : w.slice(0, -suf.length);
    }
  }
  return w;
}

export function normalise(text        )         {
  return text.normalize('NFKC').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function concepts(text        )           {
  return normalise(text).split(' ').filter((w) => w && !STOP.has(w)).map((w) => SYNONYMS[w] ?? stem(w)).map((w) => SYNONYMS[w] ?? w);
}

/** Canonical fingerprint: sorted distinct concepts. Equal fingerprints are treated as exact duplicates. */
export function fingerprint(text        )         {
  return [...new Set(concepts(text))].sort().join(' ');
}

function vector(text        )                      {
  const v = new Map                ();
  for (const c of concepts(text)) v.set(`w:${c}`, (v.get(`w:${c}`) ?? 0) + 2);
  const flat = ` ${concepts(text).join(' ')} `;
  for (let i = 0; i < flat.length - 2; i++) { const g = `g:${flat.slice(i, i + 3)}`; v.set(g, (v.get(g) ?? 0) + 1); }
  return v;
}

/** 0..1 — how close two questions are in meaning (approximately). */
export function similarity(a        , b        )         {
  const va = vector(a), vb = vector(b);
  let dot = 0, na = 0, nb = 0;
  for (const [k, x] of va) { na += x * x; const y = vb.get(k); if (y) dot += x * y; }
  for (const y of vb.values()) nb += y * y;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export const NEAR_DUPLICATE = 0.8;  // never served automatically at or above this
export const REVIEW_BAND = 0.55;    // flagged for a person to look at

                                
                                                                                
                                                                                             
 

export const lexicalIndex                = {
  closest(text, history) {
    const fp = fingerprint(text);
    let best = { score: 0, match: null                  };
    for (const h of history) {
      const score = fingerprint(h) === fp ? 1 : similarity(text, h);
      if (score > best.score) best = { score, match: h };
    }
    return best;
  },
};
