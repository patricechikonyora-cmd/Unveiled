// Discovery Rooms: self-reported preferences for personal reflection (handoff: "Discovery").
// These are preferences, not assessments. They never score readiness and never exclude anyone from matchmaking.
// Members choose, one answer at a time, what (if anything) to share with a mutually accepted match.
// The bank is reviewed content; question keys are stable so answers survive copy edits.

export interface DiscoveryQuestion {
  readonly key: string;
  readonly text: string;
  readonly choices: readonly string[];
  readonly insight: string;
}

export interface DiscoveryRoom {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly questions: readonly DiscoveryQuestion[];
}

const q = (key: string, text: string, choices: string[], insight: string): DiscoveryQuestion => ({ key, text, choices, insight });

export const DISCOVERY_ROOMS: readonly DiscoveryRoom[] = [
  { id: 'emotional', name: 'Emotional World', tagline: 'Know your heart', questions: [
    q('emotional.after_hard_day', 'After a difficult day, what helps most?', ['Someone listening', 'Time alone', 'Practical help', 'Reassurance'], 'Saying what you need makes it easier for someone to give it.'),
    q('emotional.feel_safe', 'What makes you feel emotionally safe?', ['Honesty', 'Consistency', 'Respect for boundaries', 'Acceptance'], 'Trust grows through reliability and respect.'),
    q('emotional.when_upset', 'When you are upset, what do you prefer?', ['Talk it through now', 'Reflect first', 'Write down my feelings', 'Seek another perspective'], 'Naming feelings can make hard conversations easier.'),
  ] },
  { id: 'ready', name: 'Ready for Love', tagline: 'Your intentions', questions: [
    q('ready.brings_you', 'What brings you to a relationship?', ['Building a life together', 'Companionship', 'A serious connection', 'Still figuring it out'], 'Honest intentions help set shared expectations.'),
    q('ready.pace', 'What pace feels right to you?', ['Build trust slowly', 'Regular dates', 'Discuss commitment early', 'Decide together'], 'A comfortable pace is one you agree on.'),
    q('ready.time', 'How much time can you give a relationship right now?', ['Regular quality time', 'Flexible availability', 'Mostly weekends', 'I am not sure yet'], 'Being realistic about time is a kindness to you both.'),
  ] },
  { id: 'communication', name: 'Communication', tagline: 'How you connect', questions: [
    q('communication.quiet_partner', 'Your partner goes quiet. What do you do?', ['Ask if they want to talk', 'Offer space', 'Offer to help', 'Ask what they need'], 'Asking works better than assuming.'),
    q('communication.sensitive', 'How do you prefer to have sensitive conversations?', ['Face to face', 'After some preparation', 'On a walk', 'In writing first'], 'Choose a way you can both take part in.'),
    q('communication.misunderstood', 'When you feel misunderstood, you tend to…', ['Explain again', 'Ask for their perspective', 'Pause and come back to it', 'Look for common ground'], 'Listening matters as much as explaining.'),
  ] },
  { id: 'values', name: 'Values & Purpose', tagline: 'What guides you', questions: [
    q('values.build', 'What would you most like to build together?', ['A family', 'A shared purpose', 'A peaceful home', 'A life of adventure'], 'Shared values can guide big decisions.'),
    q('values.quality', 'Which quality matters most to you in a partner?', ['Honesty', 'Kindness', 'Reliability', 'Curiosity'], 'The qualities you value are worth practising too.'),
    q('values.decisions', 'What guides your major decisions?', ['My principles or faith', 'Stability', 'Growth', 'The people I love'], 'Talk about priorities early.'),
  ] },
  { id: 'affection', name: 'Love & Affection', tagline: 'Feeling cherished', questions: [
    q('affection.appreciated', 'What makes you feel appreciated?', ['Thoughtful words', 'Quality time', 'Helpful actions', 'Affection'], 'Preferences can change, so keep asking each other.'),
    q('affection.show', 'How do you usually show appreciation?', ['With words', 'With actions', 'With my time', 'With surprises'], 'Share how you give love as well as how you receive it.'),
    q('affection.ideal_date', 'Your ideal date is…', ['Dinner', 'A long walk', 'Something creative', 'A small adventure'], 'Make room for what you both enjoy.'),
  ] },
  { id: 'future', name: 'Our Future', tagline: 'Dreams ahead', questions: [
    q('future.imagine', 'What future do you imagine?', ['Family and home', 'A shared purpose', 'Travel', 'Peace and stability'], 'Goals make good conversation starters.'),
    q('future.relocation', 'How do you feel about moving for a relationship?', ['We would decide together', 'It depends on careers', 'I would prioritise stability', 'Open to distance for a while'], 'Consider both people’s needs.'),
    q('future.goals', 'How should a couple set goals?', ['Plan regularly', 'Stay flexible', 'Keep individual and shared goals', 'Agree priorities together'], 'A shared vision can hold two people’s ambitions.'),
  ] },
  { id: 'conflict', name: 'Conflict & Growth', tagline: 'Growing through it', questions: [
    q('conflict.helps', 'What helps you most during a disagreement?', ['A short break', 'Listening first', 'One issue at a time', 'Finding a compromise'], 'A respectful pause can help.'),
    q('conflict.mistake', 'When you make a mistake, you usually…', ['Apologise', 'Reflect and explain', 'Show the change', 'Ask how to make it right'], 'Acknowledge the impact and help repair it.'),
    q('conflict.different', 'When you want different things, you…', ['Take turns', 'Look for a third option', 'Talk about why', 'Accept the difference'], 'Not every difference needs resolving.'),
  ] },
  { id: 'money', name: 'Money & Partnership', tagline: 'Building together', questions: [
    q('money.manage', 'How would you like to manage money as a couple?', ['Separate, with shared bills', 'Joint finances', 'A combination', 'Decide together'], 'Openness and agreement matter more than the method.'),
    q('money.save_or_travel', 'One of you wants to save, the other to travel. You…', ['Budget for both', 'Talk about priorities', 'Set a savings target first', 'Find cheaper ways to travel'], 'Shared planning can make room for both.'),
    q('money.when_discuss', 'When should couples discuss big financial commitments?', ['Early in a serious relationship', 'Before moving in', 'Before engagement', 'Before any major decision'], 'Talk about expectations before commitments.'),
  ] },
];

export const DISCOVERY_QUESTIONS: ReadonlyMap<string, DiscoveryQuestion & { room: string }> = new Map(
  DISCOVERY_ROOMS.flatMap((r) => r.questions.map((x) => [x.key, { ...x, room: r.id }] as const)));

/** Conversation Room polls. Results are shown only once enough members have answered (anonymity). */
export const POLLS: Readonly<Record<string, { question: string; choices: readonly string[] }>> = {
  what_matters_most: { question: 'What matters most in love?', choices: ['Trust', 'Shared values', 'Communication', 'Mutual growth'] },
};
export const POLL_MIN_RESPONSES = 20;

/** Kinds of private writing outside The Haven. Owner-only; never shared or used for matching. */
export const WRITING_KINDS = ['daily_reflection', 'future_letter', 'date_reflection'] as const;
/** Kinds of Haven entry. Haven content is never used for discovery, matching, analytics or staff views. */
export const HAVEN_KINDS = ['guided', 'unsent', 'journal'] as const;
