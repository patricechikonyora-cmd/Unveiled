// Generated from packages/discovery/src/bank.ts by scripts/build-preview-engine.ts. Do not edit.
// The reviewed Discovery bank (seed). Editors grow it in the Content Studio; the target is about 100 questions
// per room. This file is NOT a claim that such a bank already exists — it is the reviewed starting set.
//
// Question types:
//   prompt     — a multiple-choice preference question (optional note).
//   followup   — personalised: only offered once its parent question is answered; mentions the member's answer.
//   scenario   — a practical "what would you do" situation.
//   reflection — a deeper, free-text question (choices offered as a gentle starting point).
//   exercise   — a small real-world practice; answers are "I'll try it" style.
// Choice tags feed My Portrait (things you may enjoy, contradictions). They are never used for matching.

import { DISCOVERY_ROOMS } from './domain-discovery.js';

                                                                                   
                                                                          

                                                          

                           
              
               
                   
               
                       
                                                                                      
                    
                                                                          
                                                                    
                  
 

export const ROOM_IDS = ['emotional', 'ready', 'communication', 'values', 'affection', 'future', 'conflict', 'money']         ;
                                               

const SUBTOPICS                         = {
  'emotional.after_hard_day': 'needs', 'emotional.feel_safe': 'safety', 'emotional.when_upset': 'regulation',
  'emotional.recharge': 'recharge', 'emotional.comfort': 'care',
  'ready.brings_you': 'intentions', 'ready.pace': 'pace', 'ready.time': 'availability', 'ready.learned': 'growth', 'ready.sign': 'readiness',
  'communication.quiet_partner': 'attunement', 'communication.sensitive': 'hard_talks', 'communication.misunderstood': 'repair',
  'communication.checkin': 'rhythm', 'communication.praise': 'appreciation',
  'values.build': 'purpose', 'values.quality': 'character', 'values.decisions': 'decisions', 'values.community': 'community', 'values.faith_practice': 'meaning',
  'affection.appreciated': 'receiving', 'affection.show': 'giving', 'affection.ideal_date': 'dates', 'affection.surprise': 'gestures', 'affection.public': 'boundaries',
  'future.imagine': 'vision', 'future.relocation': 'place', 'future.goals': 'goals', 'future.home': 'home', 'future.ten_years': 'legacy',
  'conflict.helps': 'disagreement', 'conflict.mistake': 'accountability', 'conflict.different': 'difference', 'conflict.repair': 'repair', 'conflict.feedback': 'feedback',
  'money.manage': 'structure', 'money.save_or_travel': 'priorities', 'money.when_discuss': 'timing', 'money.generosity': 'generosity', 'money.debt': 'openness',
};

/** Tags on existing prompt answers (by question key and answer position). */
const PROMPT_TAGS                             = {
  'emotional.after_hard_day': [['social:people'], ['social:alone', 'enjoy:quiet'], ['practical'], ['reassurance']],
  'emotional.recharge': [['social:alone', 'enjoy:quiet'], ['social:people', 'enjoy:friends'], ['enjoy:outdoors'], ['enjoy:creative']],
  'emotional.when_upset': [['conflict:now'], ['conflict:pause'], ['enjoy:writing'], ['perspective']],
  'ready.pace': [['pace:slow'], ['pace:steady'], ['pace:fast'], ['pace:shared']],
  'communication.sensitive': [['conflict:now'], ['conflict:pause'], ['enjoy:outdoors'], ['enjoy:writing']],
  'affection.ideal_date': [['enjoy:dining'], ['enjoy:outdoors'], ['enjoy:creative'], ['enjoy:adventure']],
  'affection.appreciated': [['love:words'], ['love:time'], ['love:acts'], ['love:touch']],
  'future.imagine': [['enjoy:family'], ['enjoy:purpose'], ['enjoy:travel', 'enjoy:adventure'], ['enjoy:quiet']],
  'future.home': [['enjoy:quiet'], ['social:people', 'enjoy:friends'], ['enjoy:creative'], ['practical']],
  'conflict.helps': [['conflict:pause'], ['listening'], ['practical'], ['compromise']],
  'money.manage': [['money:separate'], ['money:joint'], ['money:mixed'], ['money:shared_decision']],
  'money.save_or_travel': [['money:both'], ['talk'], ['money:saver'], ['enjoy:travel']],
};

const prompts             = DISCOVERY_ROOMS.flatMap((r) => r.questions.map((q) => ({
  key: q.key, room: r.id, subtopic: SUBTOPICS[q.key] ?? 'general', qtype: 'prompt'         , schema: 'choice_text'         ,
  text: q.text, choices: q.choices.map((label, i) => ({ label, ...(PROMPT_TAGS[q.key]?.[i] ? { tags: PROMPT_TAGS[q.key] [i] } : {}) })),
  insight: q.insight, version: 1,
})));

const c = (...labels          )           => labels.map((label) => ({ label }));
const ct = (...pairs                      )           => pairs.map(([label, tags]) => ({ label, tags }));
const item = (key        , subtopic        , qtype       , schema              , text        , choices          , insight        , dependsOn         )           =>
  ({ key, room: key.split('.')[0] , subtopic, qtype, schema, text, choices, insight, version: 1, ...(dependsOn ? { dependsOn } : {}) });

const EXERCISE = c('I’ll try it this week', 'I already do this', 'Not for me right now');

const extras             = [
  // Emotional World
  item('emotional.fu_after_hard_day', 'needs', 'followup', 'choice_text',
    'You said “{answer}” helps most after a difficult day. How easy is it for you to ask for that?',
    c('Easy — I say it plainly', 'I hint and hope', 'I usually keep it to myself', 'It depends on the person'),
    'Noticing how you ask for care is a first step to receiving it more often.', 'emotional.after_hard_day'),
  item('emotional.fu_feel_safe', 'safety', 'followup', 'choice_text',
    'You value “{answer}” for feeling emotionally safe. How would you notice it early on with someone new?',
    c('How they keep small promises', 'How they react to my honesty', 'How they treat people around them', 'How they handle my boundaries'),
    'Early signals are worth noticing, gently and without rushing to conclusions.', 'emotional.feel_safe'),
  item('emotional.sc_cancelled_plans', 'regulation', 'scenario', 'choice_text',
    'Someone you are getting to know cancels plans at the last minute. What is your first response?',
    ct(['Ask if they are okay', ['care']], ['Feel disappointed but say nothing', ['conflict:pause']], ['Tell them it stung a little', ['conflict:now']], ['Make other plans and move on', ['practical']]),
    'First reactions often show what we need — reassurance, honesty or flexibility.'),
  item('emotional.sc_good_news', 'care', 'scenario', 'choice_text',
    'You get wonderful news on a busy weekday. How would you like to share it?',
    ct(['Call someone straight away', ['social:people']], ['Save it for a quiet evening', ['enjoy:quiet']], ['Celebrate with a small treat', ['enjoy:dining']], ['Keep it to myself for a while', ['social:alone']]),
    'How you share joy says something about the kind of closeness you enjoy.'),
  item('emotional.re_feelings_home', 'origins', 'reflection', 'text',
    'How were feelings expressed in the home you grew up in, and what would you like to keep or change?',
    c('Openly', 'Quietly', 'Rarely', 'It varied'),
    'Reflecting on where we learned to feel can help us choose how we want to love.'),
  item('emotional.ex_name_need', 'needs', 'exercise', 'exercise',
    'This week, try naming one feeling and one need in a private note — for example, “I feel tired; I need an early night.”',
    EXERCISE, 'Naming a need privately makes it easier to say out loud later.'),

  // Ready for Love
  item('ready.fu_pace', 'pace', 'followup', 'choice_text',
    'You said “{answer}” feels like the right pace. What would help you say so early with someone new?',
    c('Saying it on a first date', 'Waiting until I feel comfortable', 'Letting actions show it', 'Asking about their pace first'),
    'A pace you can name is a pace you can protect.', 'ready.pace'),
  item('ready.fu_brings_you', 'intentions', 'followup', 'choice_text',
    'You are looking for “{answer}”. What would tell you a relationship is heading that way?',
    c('Consistent effort', 'Honest talk about the future', 'Meeting important people', 'Feeling at peace'),
    'Knowing your signposts helps you notice progress without forcing it.', 'ready.brings_you'),
  item('ready.sc_busy_month', 'availability', 'scenario', 'choice_text',
    'Work becomes very busy just as you start seeing someone. What would you do?',
    c('Explain and suggest a simple plan', 'Keep dates short but regular', 'Pause until things calm down', 'Ask what would work for them'),
    'Being honest about your capacity is a kindness to both of you.'),
  item('ready.sc_first_date_nerves', 'readiness', 'scenario', 'choice_text',
    'You feel nervous before a first date. What helps you most?',
    ct(['A walk beforehand', ['enjoy:outdoors']], ['Talking to a friend', ['social:people']], ['Planning what to wear and say', ['practical']], ['Reminding myself it is just a conversation', ['reassurance']]),
    'Nerves often mean something matters to you.'),
  item('ready.re_open_heart', 'growth', 'reflection', 'text',
    'What would help you feel open to love again — or for the first time?',
    c('Time', 'Trust', 'Self-acceptance', 'Someone patient'),
    'Openness grows at its own pace.'),
  item('ready.ex_intention', 'intentions', 'exercise', 'exercise',
    'Before your next date or conversation, write one intention for how you want to show up.',
    EXERCISE, 'Small intentions help us act from our values rather than our nerves.'),

  // Communication
  item('communication.fu_sensitive', 'hard_talks', 'followup', 'choice_text',
    'You prefer sensitive conversations “{answer}”. What could a partner do to make that easier?',
    c('Give me a heads-up', 'Choose a calm moment', 'Listen before responding', 'Check in afterwards'),
    'Telling someone how to reach you well is a generous thing to do.', 'communication.sensitive'),
  item('communication.fu_praise', 'appreciation', 'followup', 'choice_text',
    'You like appreciation “{answer}”. How often would you like to hear it?',
    c('Little and often', 'On special occasions', 'When it is truly meant', 'I am still learning this'),
    'Frequency matters as much as form.', 'communication.praise'),
  item('communication.sc_late_reply', 'rhythm', 'scenario', 'choice_text',
    'Someone you like takes a day to reply to a message. How do you read it?',
    ct(['They are probably busy', ['reassurance']], ['I wonder if they are less interested', ['care']], ['I ask gently if all is well', ['conflict:now']], ['I wait and see', ['conflict:pause']]),
    'The stories we tell ourselves about silence are worth checking kindly.'),
  item('communication.sc_joke_landed_badly', 'repair', 'scenario', 'choice_text',
    'A joke you made hurt someone’s feelings. What do you do?',
    c('Apologise straight away', 'Ask what it felt like for them', 'Explain what I meant', 'Give them space, then check in'),
    'Repair begins with curiosity about the other person’s experience.'),
  item('communication.re_heard', 'attunement', 'reflection', 'text',
    'Think of a time you felt truly heard. What did the other person do?',
    c('They asked questions', 'They stayed calm', 'They remembered later', 'They did not try to fix it'),
    'What made you feel heard is often what others need too.'),
  item('communication.ex_question', 'attunement', 'exercise', 'exercise',
    'In your next real conversation, ask one clarifying question before sharing your view.',
    EXERCISE, 'A single question can change the tone of a whole conversation.'),

  // Values & Purpose
  item('values.fu_quality', 'character', 'followup', 'choice_text',
    'You chose “{answer}” as the quality that matters most. Where do you practise it in your own life?',
    c('With family', 'At work', 'With friends', 'Quietly, with myself'),
    'The qualities we value in others usually live in us too.', 'values.quality'),
  item('values.fu_build', 'purpose', 'followup', 'choice_text',
    'You would most like to build “{answer}” together. What is one small step toward it you could take now?',
    c('Learn something new', 'Save toward it', 'Talk to someone who has it', 'Simply notice what I want'),
    'Purpose grows from small, repeated steps.', 'values.build'),
  item('values.sc_different_beliefs', 'meaning', 'scenario', 'choice_text',
    'You discover someone you like holds beliefs different from yours. What would you want to understand first?',
    c('What those beliefs mean to them', 'How they would shape family life', 'Whether we respect each other’s views', 'How important it is to each of us'),
    'Curiosity about difference can show you what is truly non-negotiable.'),
  item('values.sc_free_saturday', 'purpose', 'scenario', 'choice_text',
    'You have a completely free Saturday. How would you most like to spend it?',
    ct(['Helping in my community', ['enjoy:service']], ['Making or learning something', ['enjoy:creative']], ['Outdoors', ['enjoy:outdoors']], ['With people I love', ['social:people', 'enjoy:friends']]),
    'How you spend free time can reveal what restores you.'),
  item('values.re_legacy', 'purpose', 'reflection', 'text',
    'What would you like the people closest to you to say you stood for?',
    c('Kindness', 'Faithfulness', 'Courage', 'Generosity'),
    'A sense of what you stand for can steady you in uncertain moments.'),
  item('values.ex_value_action', 'character', 'exercise', 'exercise',
    'Choose one action this week that reflects a value you care about, however small.',
    EXERCISE, 'Values feel most real when we act on them.'),

  // Love & Affection
  item('affection.fu_appreciated', 'receiving', 'followup', 'choice_text',
    'You feel appreciated through “{answer}”. What is a small example that would mean a lot?',
    c('A message in the middle of the day', 'Undivided attention over dinner', 'Help with something on my list', 'A hug at the door'),
    'Specific examples make it easier for someone to love you well.', 'affection.appreciated'),
  item('affection.fu_public', 'boundaries', 'followup', 'choice_text',
    'You said “{answer}” about affection in public. How would you let someone know?',
    c('Tell them early', 'Show them gently', 'Wait for it to come up', 'Ask about their comfort first'),
    'Comfort levels differ — saying yours early is a form of care.', 'affection.public'),
  item('affection.sc_forgot_date', 'gestures', 'scenario', 'choice_text',
    'Someone you are seeing forgets a date that matters to you. How do you respond?',
    c('Tell them how I feel', 'Let it go this time', 'Remind them kindly next time', 'Plan something together instead'),
    'How we handle small disappointments shapes how safe love feels.'),
  item('affection.sc_rainy_evening', 'dates', 'scenario', 'choice_text',
    'Your plans fall through on a rainy evening. What would make it lovely anyway?',
    ct(['Cooking together', ['enjoy:dining']], ['A film and blankets', ['enjoy:quiet']], ['A board game', ['enjoy:games']], ['A long phone call', ['love:time']]),
    'The best moments are often the unplanned ones.'),
  item('affection.re_loved', 'receiving', 'reflection', 'text',
    'Describe a moment when you felt deeply cared for. What made it special?',
    c('It was unexpected', 'It was thoughtful', 'It was at the right time', 'It came from the right person'),
    'Memories of being cared for can guide what you ask for now.'),
  item('affection.ex_gesture', 'giving', 'exercise', 'exercise',
    'Notice which everyday gestures warm you this week — write down one.',
    EXERCISE, 'Paying attention to warmth helps you recognise it when it comes.'),

  // Our Future
  item('future.fu_imagine', 'vision', 'followup', 'choice_text',
    'You imagine a future of “{answer}”. What would need to be true for it to feel real?',
    c('Stability at work', 'The right partner', 'Good health', 'Time and patience'),
    'Naming conditions turns a dream into a plan you can work toward.', 'future.imagine'),
  item('future.fu_home', 'home', 'followup', 'choice_text',
    'You picture a home that feels “{answer}”. Which room or ritual would matter most?',
    c('The kitchen table', 'A quiet morning routine', 'A space for friends', 'A garden or balcony'),
    'Small rituals often matter more than big plans.', 'future.home'),
  item('future.sc_job_offer', 'place', 'scenario', 'choice_text',
    'A dream job is offered in another city, early in a serious relationship. What would you do?',
    c('Talk it through before deciding', 'Take it and try distance', 'Stay for the relationship', 'Look for a middle path'),
    'Big decisions are easier when both people’s hopes are on the table.'),
  item('future.sc_family_traditions', 'legacy', 'scenario', 'choice_text',
    'Your family has a tradition your partner finds unfamiliar. How would you introduce it?',
    c('Explain what it means to me', 'Invite them gently', 'Let them watch first', 'Ask about their traditions too'),
    'Sharing traditions is a way of sharing where you come from.'),
  item('future.re_five_years', 'goals', 'reflection', 'text',
    'In five years, what would make you feel your life is on the right track?',
    c('Peace of mind', 'Growth', 'Belonging', 'Adventure'),
    'Your own sense of “on track” is worth defining for yourself.'),
  item('future.ex_goal_step', 'goals', 'exercise', 'exercise',
    'Write down one personal goal for this year and one small step toward it.',
    EXERCISE, 'Your goals matter on their own, not only as part of a relationship.'),

  // Conflict & Growth
  item('conflict.fu_helps', 'disagreement', 'followup', 'choice_text',
    'You said “{answer}” helps during disagreements. How would you ask for it in the moment?',
    c('“Can we take ten minutes?”', '“Help me understand.”', '“Let’s focus on one thing.”', '“What would work for both of us?”'),
    'Having your words ready makes them easier to use under pressure.', 'conflict.helps'),
  item('conflict.fu_mistake', 'accountability', 'followup', 'choice_text',
    'When you make a mistake you tend to “{answer}”. What do you need from the other person afterwards?',
    c('Forgiveness in words', 'Time', 'To move on together', 'Honesty about how they feel'),
    'Repair is a two-way conversation.', 'conflict.mistake'),
  item('conflict.sc_raised_voice', 'disagreement', 'scenario', 'choice_text',
    'A discussion gets heated and voices rise. What would you do?',
    ct(['Suggest a pause', ['conflict:pause']], ['Lower my own voice', ['practical']], ['Name what is happening', ['conflict:now']], ['Step away and come back', ['conflict:pause']]),
    'A respectful pause can protect what matters while feelings settle.'),
  item('conflict.sc_unfair_criticism', 'feedback', 'scenario', 'choice_text',
    'You receive criticism that feels unfair. What is your first step?',
    c('Ask for an example', 'Take time to think', 'Share my side calmly', 'Look for what might be true'),
    'Even unfair feedback can contain something useful — and you can still disagree.'),
  item('conflict.re_grew', 'growth', 'reflection', 'text',
    'Think of a disagreement that brought you closer to someone. What made the difference?',
    c('Honesty', 'Patience', 'Humour', 'An apology'),
    'Conflict handled well can deepen trust.'),
  item('conflict.ex_need_statement', 'repair', 'exercise', 'exercise',
    'Practise saying what you need without blame: “I feel ___ when ___, and I need ___.”',
    EXERCISE, 'A clear, kind request is easier to hear than a complaint.'),

  // Money & Partnership
  item('money.fu_manage', 'structure', 'followup', 'choice_text',
    'You would like money managed through “{answer}”. What would make that feel fair?',
    c('Contributing in proportion to income', 'Splitting equally', 'Regular check-ins', 'Shared goals we both chose'),
    'Fairness looks different to different people — it is worth defining together.', 'money.manage'),
  item('money.fu_generosity', 'generosity', 'followup', 'choice_text',
    'You said giving is “{answer}” to you. How would you want to handle it as a couple?',
    c('Decide together', 'Each give our own way', 'Set a shared amount', 'Talk about it case by case'),
    'Agreeing on generosity early prevents quiet resentment later.', 'money.generosity'),
  item('money.sc_big_purchase', 'priorities', 'scenario', 'choice_text',
    'Your partner wants a big purchase you think is unnecessary. What would you do?',
    c('Ask what it means to them', 'Suggest waiting a month', 'Share my concerns honestly', 'Look for a compromise'),
    'Money conversations are often conversations about values.'),
  item('money.sc_family_help', 'openness', 'scenario', 'choice_text',
    'A family member asks you both for financial help. How would you approach it?',
    c('Decide together before answering', 'Help if we can afford it', 'Set a clear limit', 'Offer help that is not money'),
    'Deciding together protects both your relationship and your boundaries.'),
  item('money.re_money_story', 'openness', 'reflection', 'text',
    'What did you learn about money growing up, and how does it show up for you now?',
    c('To save carefully', 'To be generous', 'To worry about it', 'Not to talk about it'),
    'Our money stories often explain our money feelings.'),
  item('money.ex_budget_sketch', 'structure', 'exercise', 'exercise',
    'Sketch a simple monthly budget that reflects your own priorities — just for you.',
    EXERCISE, 'Clarity about your own priorities makes shared planning easier.'),
];

export const BANK                      = [...prompts, ...extras];
export const BANK_BY_KEY                                = new Map(BANK.map((b) => [b.key, b]));

/** Practical steps and things to enjoy, by room — used by My Portrait. */
export const ROOM_GUIDANCE                                                       = {
  emotional: { steps: ['Try naming one feeling and one need in a private note.', 'Make space for a quiet walk or a trusted conversation.'], enjoy: ['Quiet rituals like journaling or a slow morning coffee'] },
  ready: { steps: ['Write down a boundary and an intention before your next date.', 'Choose an activity that feels comfortable rather than impressive.'], enjoy: ['Low-pressure first meetings, like a walk or a café'] },
  communication: { steps: ['Ask a clarifying question before offering your view.', 'Practise a calm, specific request with someone you trust.'], enjoy: ['Long conversations on a walk'] },
  values: { steps: ['Choose one action this week that reflects a value you care about.', 'Notice where you already live your values.'], enjoy: ['Volunteering, a creative project or a reflective walk'] },
  affection: { steps: ['Notice which everyday gestures feel meaningful to you.', 'Tell someone one specific thing that made you feel cared for.'], enjoy: ['A shared creative activity or a thoughtful note'] },
  future: { steps: ['Write down one personal goal and a small step toward it.', 'Plan a meaningful day for yourself.'], enjoy: ['Exploring a new hobby or place'] },
  conflict: { steps: ['Practise saying what you need without blame.', 'Agree a respectful pause and when to return to a discussion.'], enjoy: ['Activities that build teamwork, like cooking together'] },
  money: { steps: ['Sketch a simple budget that reflects your priorities.', 'Practise discussing a small money decision without judgement.'], enjoy: ['Planning a modest treat or trip within a budget'] },
};

export const ENJOY_BY_TAG                         = {
  'enjoy:quiet': 'Quiet time — reading, journaling or a slow morning',
  'enjoy:outdoors': 'Time outdoors — walks, parks or the water',
  'enjoy:creative': 'Making things — art, music, cooking or writing',
  'enjoy:friends': 'Gatherings with friends and family',
  'enjoy:adventure': 'New experiences and small adventures',
  'enjoy:travel': 'Travel, near or far',
  'enjoy:dining': 'Good food shared with good company',
  'enjoy:writing': 'Writing your thoughts down',
  'enjoy:service': 'Helping in your community',
  'enjoy:family': 'Family traditions and time together',
  'enjoy:purpose': 'Projects with meaning beyond yourself',
  'enjoy:games': 'Games and playful evenings',
};

/** Tags that pull in different directions; both appearing is reported as a tension, not hidden. */
export const TENSIONS                                      = [
  ['pace:slow', 'pace:fast', 'You chose both a slower and a faster pace in different answers — that is normal; it may depend on the person or the moment.'],
  ['conflict:now', 'conflict:pause', 'Sometimes you prefer to talk things through straight away, and sometimes to pause first. Noticing when each helps could be useful.'],
  ['social:alone', 'social:people', 'Some answers point to recharging alone and others to recharging with people. You may need both, at different times.'],
  ['money:joint', 'money:separate', 'You leaned towards both joint and separate finances in different answers. It might be worth exploring what fairness means to you.'],
];
