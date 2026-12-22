// Generated from packages/domain/src/discovery.ts by scripts/build-preview-engine.ts. Do not edit.
// Discovery Rooms: self-reported preferences for personal reflection (handoff: "Discovery").
// These are preferences, not assessments. They never score readiness and never exclude anyone from matchmaking.
// Members choose, one answer at a time, what (if anything) to share with a mutually accepted match.
// This is the seed bank. In production the live bank is the content_items table, managed in the
// Content Studio; question keys are stable so answers survive copy edits and retirements.

                                    
                       
                        
                                      
                           
 

                                
                      
                        
                           
                                                   
 

const q = (key        , text        , choices          , insight        )                    => ({ key, text, choices, insight });

export const DISCOVERY_ROOMS                           = [
  { id: 'emotional', name: 'Emotional World', tagline: 'Know your heart', questions: [
    q('emotional.after_hard_day', 'After a difficult day, what helps most?', ['Someone listening', 'Time alone', 'Practical help', 'Reassurance'], 'Saying what you need makes it easier for someone to give it.'),
    q('emotional.feel_safe', 'What makes you feel emotionally safe?', ['Honesty', 'Consistency', 'Respect for boundaries', 'Acceptance'], 'Trust grows through reliability and respect.'),
    q('emotional.when_upset', 'When you are upset, what do you prefer?', ['Talk it through now', 'Reflect first', 'Write down my feelings', 'Seek another perspective'], 'Naming feelings can make hard conversations easier.'),
    q('emotional.recharge', 'What helps you feel most like yourself again?', ['Quiet time', 'Time with friends', 'Being outdoors', 'Doing something creative'], 'Knowing how you recharge helps you ask for it.'),
    q('emotional.comfort', 'When someone you love is hurting, you usually…', ['Listen closely', 'Offer practical help', 'Stay close and present', 'Encourage them gently'], 'How you comfort others often mirrors what comforts you.'),
  ] },
  { id: 'ready', name: 'Ready for Love', tagline: 'Your intentions', questions: [
    q('ready.brings_you', 'What brings you to a relationship?', ['Building a life together', 'Companionship', 'A serious connection', 'Still figuring it out'], 'Honest intentions help set shared expectations.'),
    q('ready.pace', 'What pace feels right to you?', ['Build trust slowly', 'Regular dates', 'Discuss commitment early', 'Decide together'], 'A comfortable pace is one you agree on.'),
    q('ready.time', 'How much time can you give a relationship right now?', ['Regular quality time', 'Flexible availability', 'Mostly weekends', 'I am not sure yet'], 'Being realistic about time is a kindness to you both.'),
    q('ready.learned', 'What has a past relationship taught you?', ['What I need', 'What I can give', 'What to avoid', 'Still reflecting on it'], 'Reflection turns experience into wisdom.'),
    q('ready.sign', 'How would you know you are ready for something serious?', ['I feel at peace with myself', 'My life has room for it', 'I know what I want', 'I would decide with them'], 'Readiness looks different for everyone.'),
  ] },
  { id: 'communication', name: 'Communication', tagline: 'How you connect', questions: [
    q('communication.quiet_partner', 'Your partner goes quiet. What do you do?', ['Ask if they want to talk', 'Offer space', 'Offer to help', 'Ask what they need'], 'Asking works better than assuming.'),
    q('communication.sensitive', 'How do you prefer to have sensitive conversations?', ['Face to face', 'After some preparation', 'On a walk', 'In writing first'], 'Choose a way you can both take part in.'),
    q('communication.misunderstood', 'When you feel misunderstood, you tend to…', ['Explain again', 'Ask for their perspective', 'Pause and come back to it', 'Look for common ground'], 'Listening matters as much as explaining.'),
    q('communication.checkin', 'How often would you like to check in during a busy day?', ['A few messages', 'A call in the evening', 'Only when something matters', 'We would agree together'], 'Shared expectations prevent small hurts.'),
    q('communication.praise', 'How do you prefer to hear appreciation?', ['Said out loud', 'Written down', 'Shown through actions', 'In front of people we love'], 'Tell people what reaches you.'),
  ] },
  { id: 'values', name: 'Values & Purpose', tagline: 'What guides you', questions: [
    q('values.build', 'What would you most like to build together?', ['A family', 'A shared purpose', 'A peaceful home', 'A life of adventure'], 'Shared values can guide big decisions.'),
    q('values.quality', 'Which quality matters most to you in a partner?', ['Honesty', 'Kindness', 'Reliability', 'Curiosity'], 'The qualities you value are worth practising too.'),
    q('values.decisions', 'What guides your major decisions?', ['My principles or faith', 'Stability', 'Growth', 'The people I love'], 'Talk about priorities early.'),
    q('values.community', 'What role should community play in your life together?', ['Central to our life', 'Important but balanced', 'A small, close circle', 'We would find our own way'], 'Community shapes how a couple lives.'),
    q('values.faith_practice', 'How would you like faith or meaning to show up at home?', ['Shared daily practice', 'Shared values, own practice', 'Respect for different beliefs', 'Still exploring'], 'Talk openly about meaning and belief.'),
  ] },
  { id: 'affection', name: 'Love & Affection', tagline: 'Feeling cherished', questions: [
    q('affection.appreciated', 'What makes you feel appreciated?', ['Thoughtful words', 'Quality time', 'Helpful actions', 'Affection'], 'Preferences can change, so keep asking each other.'),
    q('affection.show', 'How do you usually show appreciation?', ['With words', 'With actions', 'With my time', 'With surprises'], 'Share how you give love as well as how you receive it.'),
    q('affection.ideal_date', 'Your ideal date is…', ['Dinner', 'A long walk', 'Something creative', 'A small adventure'], 'Make room for what you both enjoy.'),
    q('affection.surprise', 'Which surprise would mean the most to you?', ['A handwritten note', 'A planned day together', 'A small gift', 'A favour done quietly'], 'Small gestures carry big meaning.'),
    q('affection.public', 'How do you feel about affection in public?', ['Love it', 'A little is lovely', 'I prefer privacy', 'It depends on the moment'], 'Comfort levels differ; ask and respect them.'),
  ] },
  { id: 'future', name: 'Our Future', tagline: 'Dreams ahead', questions: [
    q('future.imagine', 'What future do you imagine?', ['Family and home', 'A shared purpose', 'Travel', 'Peace and stability'], 'Goals make good conversation starters.'),
    q('future.relocation', 'How do you feel about moving for a relationship?', ['We would decide together', 'It depends on careers', 'I would prioritise stability', 'Open to distance for a while'], 'Consider both people’s needs.'),
    q('future.goals', 'How should a couple set goals?', ['Plan regularly', 'Stay flexible', 'Keep individual and shared goals', 'Agree priorities together'], 'A shared vision can hold two people’s ambitions.'),
    q('future.home', 'What would your ideal home feel like?', ['Calm and peaceful', 'Full of people', 'Creative and lively', 'Simple and practical'], 'A shared picture of home helps you build it.'),
    q('future.ten_years', 'In ten years, what would make you proud?', ['A loving family', 'A purpose fulfilled', 'A life well travelled', 'Peace of mind'], 'Pride points to what you value most.'),
  ] },
  { id: 'conflict', name: 'Conflict & Growth', tagline: 'Growing through it', questions: [
    q('conflict.helps', 'What helps you most during a disagreement?', ['A short break', 'Listening first', 'One issue at a time', 'Finding a compromise'], 'A respectful pause can help.'),
    q('conflict.mistake', 'When you make a mistake, you usually…', ['Apologise', 'Reflect and explain', 'Show the change', 'Ask how to make it right'], 'Acknowledge the impact and help repair it.'),
    q('conflict.different', 'When you want different things, you…', ['Take turns', 'Look for a third option', 'Talk about why', 'Accept the difference'], 'Not every difference needs resolving.'),
    q('conflict.repair', 'After an argument, what helps you reconnect?', ['A sincere apology', 'Time together', 'Talking it through', 'A kind gesture'], 'Repair matters more than never disagreeing.'),
    q('conflict.feedback', 'When a partner points out something hard, you…', ['Listen first', 'Need time to think', 'Ask questions', 'Explain my side'], 'Receiving feedback well is a gift to both of you.'),
  ] },
  { id: 'money', name: 'Money & Partnership', tagline: 'Building together', questions: [
    q('money.manage', 'How would you like to manage money as a couple?', ['Separate, with shared bills', 'Joint finances', 'A combination', 'Decide together'], 'Openness and agreement matter more than the method.'),
    q('money.save_or_travel', 'One of you wants to save, the other to travel. You…', ['Budget for both', 'Talk about priorities', 'Set a savings target first', 'Find cheaper ways to travel'], 'Shared planning can make room for both.'),
    q('money.when_discuss', 'When should couples discuss big financial commitments?', ['Early in a serious relationship', 'Before moving in', 'Before engagement', 'Before any major decision'], 'Talk about expectations before commitments.'),
    q('money.generosity', 'How do you feel about giving to others?', ['Very important to me', 'Within a set budget', 'Case by case', 'We would decide together'], 'Generosity is easier when you agree on it.'),
    q('money.debt', 'How would you approach a partner’s debt?', ['Face it together', 'Help them plan', 'Keep finances separate', 'Talk before deciding'], 'Openness about debt builds trust.'),
  ] },
];

export const DISCOVERY_QUESTIONS                                                            = new Map(
  DISCOVERY_ROOMS.flatMap((r) => r.questions.map((x) => [x.key, { ...x, room: r.id }]         )));

/** Conversation Room polls. Results are shown only once enough members have answered (anonymity). */
export const POLLS                                                                             = {
  what_matters_most: { question: 'What matters most in love?', choices: ['Trust', 'Shared values', 'Communication', 'Mutual growth'] },
};
export const POLL_MIN_RESPONSES = 20;

/** Kinds of private writing outside The Haven. Owner-only; never shared or used for matching. */
export const WRITING_KINDS = ['daily_reflection', 'future_letter', 'date_reflection']         ;
/** Kinds of Haven entry. Haven content is never used for discovery, matching, analytics or staff views. */
export const HAVEN_KINDS = ['guided', 'unsent', 'journal']         ;

/** Seed content for the Content Studio (migration 0012). Reviewed copy; editors can change it afterwards. */
export const DAILY_PROMPTS = [
  'What makes you feel truly loved?', 'What does a peaceful home feel like to you?', 'Which promise matters most to you?',
  'When do you feel most like yourself?', 'What did love look like in the home you grew up in?', 'What are you hoping to give a partner?',
  'What small kindness meant the most to you this week?', 'What would you like to be remembered for?', 'What does a good apology sound like to you?',
  'Which tradition would you love to pass on?', 'What makes a day feel well spent?', 'What does trust look like in everyday life?',
  'What are you learning about yourself lately?', 'What would make next year a good one?',
];
export const DATE_PROMPTS = [
  'What are you looking forward to this year?', 'What is one of your happiest memories?', 'What would your ideal Sunday look like?',
  'Who has shaped you the most?', 'What is something you are proud of?', 'Where would you love to travel, and why?',
  'What makes you laugh every time?', 'What is a small thing that always makes your day better?',
];
export const LAB_SCENARIOS = [
  { key: 'save_or_travel', scenario: 'Your partner wants to save for a home, but you want to travel. What would you do?',
    choices: ['Plan for both', 'Prioritise saving', 'Prioritise travel', 'Discuss what each goal means'],
    guidance: 'Talk about why each goal matters to each of you, then build a shared plan that makes room for both.' },
  { key: 'holiday_families', scenario: 'Both families want you for the holidays. What would you suggest?',
    choices: ['Alternate each year', 'Split the day', 'Start our own tradition', 'Talk to both families together'],
    guidance: 'Decide together first, then share the plan kindly. Fairness over time matters more than any single year.' },
  { key: 'busy_season', scenario: 'Work gets very busy for your partner for a month. What helps most?',
    choices: ['Protect one evening a week', 'Take on more at home', 'Short daily check-ins', 'Plan something for afterwards'],
    guidance: 'Name the season, agree what support looks like, and plan a way to reconnect when it ends.' },
  { key: 'different_friends', scenario: 'You don’t click with one of your partner’s close friends. What would you do?',
    choices: ['Give it more time', 'Talk to my partner honestly', 'Keep it polite and brief', 'Find a shared activity'],
    guidance: 'Be honest without asking your partner to choose. Respect for their friendships builds trust.' },
];
/** Crisis and emergency contacts by country, checked December 2026. Editors keep these current in the Content Studio. */
export const SUPPORT_RESOURCES                                                                                                                    = [
  { key: 'us_988', country: 'US', name: '988 Suicide & Crisis Lifeline', contact: 'Call or text 988', url: 'https://988lifeline.org/', emergency: '911' },
  { key: 'ca_988', country: 'CA', name: '9-8-8: Suicide Crisis Helpline', contact: 'Call or text 9-8-8', url: 'https://988.ca/', emergency: '911' },
  { key: 'gb_samaritans', country: 'GB', name: 'Samaritans', contact: 'Call 116 123 (free, 24/7)', url: 'https://www.samaritans.org/', emergency: '999' },
  { key: 'ie_samaritans', country: 'IE', name: 'Samaritans Ireland', contact: 'Call 116 123 (free, 24/7)', url: 'https://www.samaritans.org/ireland/', emergency: '112 or 999' },
  { key: 'au_lifeline', country: 'AU', name: 'Lifeline Australia', contact: 'Call 13 11 14', url: 'https://www.lifeline.org.au/', emergency: '000' },
  { key: 'nz_1737', country: 'NZ', name: '1737, Need to talk?', contact: 'Call or text 1737 (free, 24/7)', url: 'https://1737.org.nz/', emergency: '111' },
  { key: 'za_sadag', country: 'ZA', name: 'SADAG Suicide Crisis Helpline', contact: 'Call 0800 567 567 (24 hours)', url: 'https://www.sadag.org/', emergency: '10111 (police) or 112 from a mobile' },
  { key: 'intl_findahelpline', country: '*', name: 'Find a Helpline', contact: 'Free, confidential helplines in your country', url: 'https://findahelpline.com/', emergency: 'your local emergency number' },
];
