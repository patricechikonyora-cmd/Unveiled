// Generated from packages/discovery/src/portrait.ts by scripts/build-preview-engine.ts. Do not edit.
// My Portrait — a progressive, evidence-linked reflection built from a member's own Discovery answers.
//
// Principles (owner brief §3):
//  - Every statement points at the answers behind it ("Why am I seeing this?").
//  - Direct self-report ("you said…") is kept separate from tentative inference ("you may…").
//  - Contradictions are named, not hidden. Gaps are shown instead of invented traits.
//  - No clinical labels, diagnoses, scores of readiness or worth, or predictions about partners.
//  - Answer-count milestones are for encouragement only, never confidence.
//  - Members can say Fits me / Partly / Not quite; "Not quite" insights are left out of later versions.

import { BANK_BY_KEY, ENJOY_BY_TAG, ROOM_GUIDANCE, TENSIONS } from './bank.js';

export const MILESTONES = [5, 10, 25, 50, 100, 200]         ;
export const ROOM_NAMES                         = {
  emotional: 'Emotional World', ready: 'Ready for Love', communication: 'Communication', values: 'Values & Purpose',
  affection: 'Love & Affection', future: 'Our Future', conflict: 'Conflict & Growth', money: 'Money & Partnership',
};

export const DISCLAIMER = 'Unveiled’s Discovery Rooms and AI-generated insights are for personal reflection, education and relationship awareness. '
  + 'They are based on what you voluntarily share and may be incomplete or inaccurate. They are not therapy, professional counseling, '
  + 'psychological assessment, medical advice or diagnosis. You may disagree with or correct any insight. Seek a qualified professional for professional support.';

                               
              
               
                   
                
                                     
                                                
                 
                                                                                  
                     
 

                                                                           
                                                                                                                                   
                                                                                         

                           
                      
                                 
                       
                                                             
                      
                      
                        
                                                         
                    
                     
 

const SECTIONS                                                                          = [
  { id: 'becoming', title: 'Who you are becoming' },
  { id: 'strengths', title: 'Strengths and values', rooms: ['values'] },
  { id: 'emotional', title: 'Emotional preferences', rooms: ['emotional'] },
  { id: 'intentions', title: 'Relationship intentions and needs', rooms: ['ready'] },
  { id: 'communication', title: 'Communication', rooms: ['communication'] },
  { id: 'affection', title: 'Affection', rooms: ['affection'] },
  { id: 'boundaries', title: 'Boundaries', subtopics: ['boundaries', 'pace', 'safety'] },
  { id: 'conflict', title: 'Conflict and growth', rooms: ['conflict'] },
  { id: 'money', title: 'Money and partnership', rooms: ['money'] },
  { id: 'future', title: 'Future aspirations', rooms: ['future'] },
  { id: 'enjoy', title: 'Things you may enjoy' },
  { id: 'steps', title: 'Practical small steps' },
  { id: 'encouragement', title: 'For you' },
  { id: 'changes', title: 'Changes over time' },
];

/** Gentle, tentative readings of answer tags. Never labels, never clinical. */
const TAG_INFERENCE                         = {
  'social:alone': 'You may recharge best with some time on your own.',
  'social:people': 'Being around people you trust may help you recover and feel like yourself.',
  'conflict:pause': 'A short pause before a difficult conversation may help you respond the way you want to.',
  'conflict:now': 'You may prefer to talk things through while they are fresh.',
  'pace:slow': 'Building trust gradually may matter to you.',
  'pace:steady': 'A steady, regular rhythm may help you feel secure as things grow.',
  'pace:fast': 'Clarity about commitment early on may matter to you.',
  'pace:shared': 'Deciding the pace together may matter more to you than any particular speed.',
  'love:words': 'Words of appreciation may mean a great deal to you.',
  'love:time': 'Undivided time together may be one of the clearest signs of care for you.',
  'love:acts': 'Practical help may feel like love to you.',
  'love:touch': 'Physical warmth and closeness may help you feel cared for.',
  'money:joint': 'A shared approach to money may feel natural to you.',
  'money:separate': 'Some financial independence within a partnership may matter to you.',
  'money:mixed': 'A blend of shared and individual finances may suit you.',
  'money:shared_decision': 'Agreeing together may matter more to you than any particular money system.',
  'money:saver': 'Security and saving may be important to you.',
  'money:both': 'You may look for ways to make room for more than one priority.',
  reassurance: 'Reassurance may help you settle when things feel uncertain.',
  practical: 'Practical, concrete steps may help you feel steady.',
  listening: 'Being listened to first may help you through disagreements.',
  compromise: 'Finding a middle path may come naturally to you.',
  care: 'You may notice how other people are feeling quickly.',
};

// Deliberately broad: a false positive only means an answer is kept out of the portrait and support is offered.
const SENSITIVE_NOTE = new RegExp([
  String.raw`suicid`, String.raw`kill(ing)? my ?self`, String.raw`self[- ]?harm`, String.raw`(hurt|harm|cut)(ing)? my ?self`,
  String.raw`end(ing)? (it all|my life|things)`, String.raw`take my (own )?life`, String.raw`(want|wish|wanting) to (die|disappear|not (be here|exist|wake up))`,
  String.raw`better off (dead|without me)`, String.raw`no (reason|point) (to|in) (live|living)`, String.raw`can['’]?t go on`,
  String.raw`abus(e|ed|es|ive|ing)`, String.raw`assault`, String.raw`(hits|beats|hurts|threatens) me`, String.raw`not safe at home`,
].map((p) => `\\b${p}`).join('|'), 'i');
/** Free text that suggests someone may be in crisis is never used in a portrait or sent to AI. */
export function isCrisisText(text                           )          {
  return Boolean(text && SENSITIVE_NOTE.test(text));
}

const ev = (a              )           => ({ key: a.key, question: a.question, answer: a.answer ?? (a.note ? `“${a.note}”` : '') });

function hash(s        )         {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(16);
}

export function stateHashOf(answers                         , feedback                                  )         {
  return hash(JSON.stringify([answers.map((a) => [a.key, a.answer, a.note, a.answeredAt]).sort(), Object.entries(feedback).sort()]));
}

export function buildPortrait(
  allAnswers                         ,
  opts                                                                                                  = {},
)           {
  const feedback = opts.feedback ?? {};
  const answers = allAnswers.filter((a) => !isCrisisText(a.note));
  const byRoom                         = Object.fromEntries(Object.keys(ROOM_NAMES).map((r) => [r, 0]));
  for (const a of answers) byRoom[a.room] = (byRoom[a.room] ?? 0) + 1;
  const covered = Object.values(byRoom).filter((n) => n > 0).length;
  const keep = (i         )                 => (feedback[i.key] === 'not_quite' ? null : { ...i, ...(feedback[i.key] ? { feedback: feedback[i.key] } : {}) });

  const inferencesFor = (subset                , section        )            => {
    const byTag = new Map                        ();
    for (const a of subset) for (const t of a.tags) if (TAG_INFERENCE[t]) byTag.set(t, [...(byTag.get(t) ?? []), a]);
    return [...byTag.entries()].map(([t, list]) => ({ key: `${section}:${t}`, text: TAG_INFERENCE[t] , basis: 'tentative'         , evidence: list.map(ev) }));
  };
  const selfReports = (subset                , section        )            => subset.map((a) => ({
    key: `${section}:said:${a.key}`, basis: 'self_report'         , evidence: [ev(a)],
    text: a.answer ? `You said: ${a.answer}${a.note ? ` — “${a.note}”` : ''}.` : `In your words: “${a.note}”`,
  }));

  const sections            = [];
  for (const s of SECTIONS) {
    let insights            = [];
    let gap                    ;
    if (s.rooms || s.subtopics) {
      const subset = answers.filter((a) => (s.rooms ? s.rooms.includes(a.room) && a.subtopic !== 'boundaries' : s.subtopics .includes(a.subtopic)));
      if (!subset.length) gap = s.rooms ? `Nothing here yet. A few reflections in ${s.rooms.map((r) => ROOM_NAMES[r]).join(', ')} will start this section.` : 'Nothing here yet.';
      insights = [...inferencesFor(subset, s.id), ...selfReports(subset, s.id)];
    } else if (s.id === 'becoming') {
      if (covered < 3) {
        gap = `A portrait across rooms needs reflections from at least three rooms. You have explored ${covered}. Until then, see each section below.`;
      } else {
        // One tentative theme from each of the three most-explored rooms, each with its own evidence.
        const rooms = Object.entries(byRoom).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([r]) => r);
        for (const r of rooms) {
          const inf = inferencesFor(answers.filter((a) => a.room === r), 'becoming')[0];
          if (inf && insights.length < 3) insights.push(inf);
        }
        if (!insights.length) gap = 'Your answers so far are varied — keep exploring and themes may appear.';
      }
    } else if (s.id === 'enjoy') {
      const byTag = new Map                        ();
      for (const a of answers) for (const t of a.tags) if (ENJOY_BY_TAG[t]) byTag.set(t, [...(byTag.get(t) ?? []), a]);
      insights = [...byTag.entries()].map(([t, list]) => ({ key: `enjoy:${t}`, text: ENJOY_BY_TAG[t] , basis: 'tentative'         , evidence: list.map(ev) }));
      if (!insights.length) gap = 'As you explore, ideas for hobbies, experiences and places may appear here.';
    } else if (s.id === 'steps') {
      const tried = answers.filter((a) => a.qtype === 'exercise' && a.answer && /try|already/i.test(a.answer));
      insights = [
        ...tried.map((a) => ({ key: `steps:ex:${a.key}`, text: `You chose to practise: ${a.question.replace(/^This week, |^In your next real conversation, /, '')}`, basis: 'self_report'         , evidence: [ev(a)] })),
        ...Object.entries(byRoom).filter(([, n]) => n > 0).slice(0, 3).map(([r]) => ({
          key: `steps:${r}`, text: ROOM_GUIDANCE[r] .steps[0] , basis: 'tentative'         , evidence: answers.filter((a) => a.room === r).slice(-2).map(ev) })),
      ];
      if (!insights.length) gap = 'Small, practical ideas will appear once you have explored a little.';
    }
    insights = insights.map(keep).filter((x)               => Boolean(x));
    if (s.id === 'encouragement' || s.id === 'changes') continue;
    sections.push({ id: s.id, title: s.title, insights, ...(gap ? { gap } : {}) });
  }

  const tags = new Map                        ();
  for (const a of answers) for (const t of a.tags) tags.set(t, [...(tags.get(t) ?? []), a]);
  const tensions            = TENSIONS.filter(([x, y]) => tags.has(x) && tags.has(y)).map(([x, y, text]) => ({
    key: `tension:${x}|${y}`, text, basis: 'tentative'         , evidence: [...tags.get(x) , ...tags.get(y) ].map(ev) }))
    .map(keep).filter((x)               => Boolean(x));

  const reached = [...MILESTONES].reverse().find((m) => answers.length >= m) ?? null;
  const next = MILESTONES.find((m) => answers.length < m) ?? null;
  const name = opts.firstName ? `${opts.firstName}, ` : '';
  const encouragement = answers.length === 0
    ? 'Your portrait begins with a single reflection. There is no right pace.'
    : `${name}you have shared ${answers.length} reflection${answers.length === 1 ? '' : 's'} across ${covered} room${covered === 1 ? '' : 's'}. You are more than your answers — keep growing at your own pace, in dating and beyond it.`;

  const allKeys = (p                                              ) => new Set([...p.sections.flatMap((s) => s.insights.map((i) => i.key)), ...p.tensions.map((t) => t.key)]);
  const nowKeys = allKeys({ sections, tensions });
  const changes = opts.previous
    ? { added: [...nowKeys].filter((k) => !allKeys(opts.previous ).has(k)), removed: [...allKeys(opts.previous)].filter((k) => !nowKeys.has(k)) }
    : null;

  return {
    answerCount: answers.length, byRoom, roomsCovered: covered, milestone: { reached, next }, sections, tensions, encouragement, changes,
    stateHash: stateHashOf(allAnswers, feedback), disclaimer: DISCLAIMER,
  };
}

/** Turns stored answers into portrait records using the bank (or a stored generated item) for metadata. */
export function toRecord(a                                                                                                           ,
  meta                                                                                                                 )                      {
  const m = meta ?? BANK_BY_KEY.get(a.key);
  if (!m) return null;
  const choice = a.choice === null || a.choice === undefined ? null : m.choices[a.choice] ?? null;
  return { key: a.key, room: m.room, subtopic: m.subtopic, qtype: m.qtype, question: a.shownText ?? m.text, answer: choice?.label ?? null,
    tags: choice?.tags ?? [], note: a.note, answeredAt: a.answeredAt };
}
