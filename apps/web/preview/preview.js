// Unveiled — live preview.
// Runs the real member app (app.js, styles.css) against a simulated back end in this browser tab.
// "Daniel" is a simulated match who replies after short pauses. Nothing is saved or sent anywhere.

import { ROOMS, POLLS, DAILY, DATE_PROMPTS, LABS, RESOURCES } from './discovery-data.js';
import { findIdentityDetails, identityMessage } from './identity.js';
import { discoveryHandle, revokeDiscoveryGrants } from './preview-discovery.js';

const DAY = 86_400_000;
const QUESTIONS = new Map(ROOMS.flatMap((r) => r.questions.map((q) => [q.key, { ...q, room: r.name }])));
const DANIEL_SHARED = [['values.quality', 0], ['affection.appreciated', 1], ['future.imagine', 0]];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
const later = (ms) => new Date(Date.now() + ms).toISOString();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// The real app listens to a live-update stream. In the preview, a stand-in EventSource receives a "change"
// whenever the simulated back end changes, so the screen updates exactly as it would for real.
const liveListeners = new Set();
class PreviewEventSource {
  constructor() { this.handlers = []; liveListeners.add(this); }
  addEventListener(type, fn) { if (type === 'change') this.handlers.push(fn); }
  close() { liveListeners.delete(this); }
}
window.EventSource = PreviewEventSource;
const rerender = () => { for (const l of liveListeners) for (const fn of l.handlers) fn({ data: '{}' }); };

const THEMES = ['You share similar core values', 'You picture similar futures', 'You communicate in compatible ways', 'Your day-to-day lifestyles fit well'];
const TOPICS = ['faith and what guides your choices', 'family, purpose and where you hope to be in five years', 'how you handle disagreement and show care', 'how you like to spend your time and money'];
const DANIEL_QUESTIONS = [
  'What is something you are proud of that most people do not know?',
  'What does commitment mean to you?',
  'How important is faith in a marriage to you?',
];
const DANIEL_ANSWERS = [
  'Church in the morning, then a long lunch with family and a walk by the river.',
  'Time without distraction, and someone who remembers the small things.',
  'Busy, loud at dinner, and anchored by faith. A home people want to visit.',
];
const PARTNER = { firstName: 'Daniel', age: 36, gender: 'man', intent: 'marriage', city: 'Boston',
  about: 'Teacher, choir tenor and terrible cook who is getting better. Happiest by the water.',
  attributes: { faith: 'christian', wants_children: 'yes' } };
const MY_WORDS = 'moonlit promise';
const THEIR_WORDS = 'golden lantern';

function fresh() {
  return {
    signedIn: false,
    profile: { firstName: 'Amara', dateOfBirth: '1993-05-21', gender: 'woman', seekingGenders: ['man'], city: 'Boston', countryCode: 'US', intent: 'marriage', about: 'Sailor in training.' },
    match: null,          // { stage, letters, own, partner, date }
    past: [],
    notifications: [],
    milestones: [],
    matchTimer: null,
    paused: false,
    matchSeq: 0,
    pulse: { mood: null, status: null, moment: null, incoming: [], outgoing: null, outcome: null, blocked: [], history: {}, starts: [], inviteTimer: null },
    discovery: [],            // { questionKey, choice, shared }
    shareWithMatch: false,
    writings: [],
    haven: [],
    poll: null,
  };
}
let S = fresh();

function notify(kind) {
  S.notifications.unshift({ id: S.notifications.length + 1, kind, text: 'You have an update on Unveiled.', createdAt: new Date().toISOString(), read: false });
}

function newMatch(stage = 'offered') {
  S.matchSeq += 1;
  S.match = { id: `preview-match-${S.matchSeq}`, stage, letters: [], own: null, partner: null, partnerAsked: 0,
    date: { availabilityShared: false, plan: null, yourResponse: null, youConfirmedTheirs: false, theyConfirmedYours: false },
    weddings: false, story: false, messages: [] };
  notify('match_offered');
}

function enterStage(stage) {
  const m = S.match;
  m.stage = stage; m.own = null; m.partner = null;
  if (stage === 'first_date_decision') m.partner = 'yes'; // Daniel is interested — shown with no pressure
  notify('match_update');
}

function closeMatch(reason) {
  revokeDiscoveryGrants();
  if (!S.match) return;
  S.past.unshift({ id: `past-${S.past.length + 1}`, closedAt: new Date().toISOString(), reason,
    reached: ['unveiled', 'relationship'].includes(S.match.stage) ? 'unveiled' : S.match.letters.length ? 'love_letters' : 'introduced',
    firstName: ['unveiled', 'relationship'].includes(S.match.stage) ? PARTNER.firstName : null, asked: false });
  S.match = null;
  notify('match_closed');
}

/** After a pause, the simulated partner acts and the screen refreshes. */
async function partner(ms, fn) {
  await wait(ms);
  if (!S.match) return;
  fn();
  rerender();
}

function scheduleIntroduction() {
  if (S.matchTimer || S.match) return;
  S.matchTimer = setTimeout(() => { S.matchTimer = null; if (!S.match && S.signedIn) { newMatch(); rerender(); } }, 4500);
}

function matchView() {
  const m = S.match;
  const view = {
    matchId: m.id,
    known: m.known ?? null,
    stage: m.stage,
    respondBy: ['offered', 'love_letters', 'first_date_decision', 'date_scheduling', 'post_date_decision'].includes(m.stage) ? later(3 * DAY) : null,
    introduction: { themes: THEMES, suggestedTopics: TOPICS },
    letters: m.letters,
    decision: null,
    date: null,
  };
  if (['offered', 'first_date_decision', 'post_date_decision'].includes(m.stage)) {
    view.decision = { status: 'waiting', own: m.own };
    if (m.stage === 'first_date_decision' && m.partner === 'yes') view.decision.otherInterested = true;
  }
  if (['date_scheduling', 'date_scheduled', 'post_date_decision'].includes(m.stage)) {
    const d = m.date;
    view.date = {
      availabilityShared: d.availabilityShared, plan: d.plan, yourResponse: d.yourResponse,
      yourMeetingCode: m.stage === 'date_scheduled' ? MY_WORDS : null,
      meetingCodes: m.stage === 'date_scheduled' ? { youConfirmedTheirs: d.youConfirmedTheirs, theyConfirmedYours: d.theyConfirmedYours } : null,
    };
  }
  return view;
}

/** Same identity protection the server runs (generated from packages/validation/src/identity.ts). */
function screenLetter(text, recent = []) {
  const found = findIdentityDetails(text, recent);
  if (found.length) return identityMessage(found);
  if (/\b(cash ?app|venmo|zelle|paypal|bitcoin|crypto|send money|wire money|gift ?cards?)\b/i.test(text)) return 'Requests involving money are not allowed. If someone asks you for money, please report it.';
  return null;
}
const blocked = (message) => ({ status: 422, body: { error: 'identity_protected', message } });

// ---------------------------------------------------------------------------------------------------------
// Simulated API
// ---------------------------------------------------------------------------------------------------------

const ok = (body, status = 200) => ({ status, body });
const fail = (status, message) => ({ status, body: { error: 'preview', message } });

async function handle(method, path, body, headers = {}) {
  if (method === 'GET' && path === '/v1/support-resources') {
    const country = (headers['x-country'] || '').toUpperCase();
    const local = RESOURCES.filter((r) => r.country === country);
    return ok({ country: local.length ? country : null, resources: [...local, ...RESOURCES.filter((r) => r.country === '*')], countries: [...new Set(RESOURCES.map((r) => r.country).filter((c) => c !== '*'))].sort() });
  }
  const key = `${method} ${path}`;
  if (key === 'POST /v1/auth/login' || key === 'POST /v1/auth/register') {
    S.signedIn = true;
    if (key === 'POST /v1/auth/register') S.profile = null;
    return ok({ accountId: 'preview', status: 'active', roles: ['member'] }, key.endsWith('register') ? 201 : 200);
  }
  if (!S.signedIn) return fail(401, 'Please sign in.');
  const m = S.match;
  if (headers['x-match-id'] && (!m || headers['x-match-id'] !== m.id)) {
    return m ? { status: 409, body: { error: 'stale_match', message: 'This connection has changed. Your screen has been refreshed.' } }
      : { status: 404, body: { error: 'no_active_match', message: 'This connection has closed.' } };
  }
  const pulseOut = pulseHandle(method, path, body);
  if (pulseOut) return pulseOut;
  const discoveryOut = discoveryHandle(method, path, body, { firstName: S.profile?.firstName, profile: S.profile, match: S.match, notify });
  if (discoveryOut) return discoveryOut;
  if (method === 'DELETE' && path === '/v1/me') {
    if (String(body.password ?? '').length < 1) return fail(403, 'Please enter your password.');
    setTimeout(() => location.reload(), 1500);
    return ok({ deleted: true });
  }

  switch (key) {
    case 'GET /v1/me/content/today': return ok({ dailyPrompt: DAILY[Math.floor(Date.now() / DAY) % DAILY.length], datePrompts: DATE_PROMPTS.slice(0, 4), lab: LABS[Math.floor(Date.now() / DAY) % LABS.length] });
    case 'GET /v1/me/matching': return ok(S.prefs ?? { ageMin: 28, ageMax: 40, attributes: { faith: 'christian', wants_children: 'yes' }, nonNegotiables: { faith: ['christian'] }, answers: [] });
    case 'POST /v1/auth/logout': S.signedIn = false; return ok(null, 204);
    case 'GET /v1/me': return ok({ accountId: 'preview', status: 'active', roles: ['member'] });
    case 'GET /v1/me/notifications': return ok({ notifications: S.notifications.slice(0, 30) });
    case 'POST /v1/me/notifications/read': S.notifications.forEach((n) => { n.read = true; }); return ok({ ok: true });
    // The preview is a test version: it must not promise a safety team.
    case 'GET /v1/config': return ok({ staging: true, inviteRequired: false, passwordReset: false, legal: { draft: true } });
    case 'GET /v1/me/profile': return S.profile ? ok(S.profile) : fail(404, 'No profile yet.');
    case 'PUT /v1/me/profile': S.profile = { ...body }; return ok({ saved: true });
    case 'PUT /v1/me/matching': S.prefs = body; return ok({ saved: true });
    case 'GET /v1/me/feedback': return ok({ feedback: [] });
    case 'POST /v1/me/matching/resume': S.paused = false; return ok({ resumed: true });
    case 'PUT /v1/me/trusted-contact': return ok({ saved: true });
    case 'POST /v1/me/report': return ok({ received: true }, 201);
    case 'POST /v1/me/feedback': return ok({ status: 'delivered' }, 201);

    case 'GET /v1/me/matching/status': return ok({ paused: S.paused, pausedByYou: S.paused, coolingOffUntil: null });
    case 'POST /v1/me/matching/pause': S.paused = true; clearTimeout(S.matchTimer); S.matchTimer = null; return ok({ paused: true });
    case 'GET /v1/me/match/discovery':
      if (!m || m.stage === 'offered') return ok({ available: false, shared: [] });
      return ok({ available: true, shared: DANIEL_SHARED.map(([k, c]) => { const q = QUESTIONS.get(k); return { room: q.room, question: q.text, answer: q.choices[c] }; }) });
    case 'GET /v1/me/writings': return ok({ writings: S.writings });
    case 'POST /v1/me/writings':
      if (!String(body.body ?? '').trim()) return fail(422, 'Please write your words.');
      S.writings.unshift({ id: uid(), kind: body.kind, prompt: body.prompt ?? null, body: body.body.trim(), createdAt: new Date().toISOString() });
      return ok({ id: S.writings[0].id }, 201);
    case 'GET /v1/me/haven/entries': return ok({ entries: S.haven });
    case 'POST /v1/me/haven/entries':
      if (!String(body.body ?? '').trim()) return fail(422, 'Please write your words.');
      S.haven.unshift({ id: uid(), kind: body.kind, prompt: body.prompt ?? null, body: body.body.trim(), createdAt: new Date().toISOString() });
      return ok({ id: S.haven[0].id }, 201);
    case 'DELETE /v1/me/haven/entries': S.haven = []; return ok({ deleted: true });
    case 'GET /v1/me/polls/what_matters_most':
      return ok({ ...POLLS.what_matters_most, yourChoice: S.poll, results: null });
    case 'PUT /v1/me/polls/what_matters_most': S.poll = body.choice; return ok({ saved: true });
    case 'GET /v1/me/match/messages': return ok({ messages: m?.messages ?? [] });
    case 'POST /v1/me/match/messages': {
      if (!m || !['unveiled', 'relationship'].includes(m.stage)) return fail(409, 'Messages open after you are both unveiled.');
      m.messages.push({ id: uid(), from: 'you', body: body.body.trim(), sentAt: new Date().toISOString() });
      partner(2200, () => { m.messages.push({ id: uid(), from: 'them', body: 'I was hoping you would write. I would love to see you again — maybe a walk by the water this weekend?', sentAt: new Date().toISOString() }); notify('new_message'); });
      return ok({ id: 'sent' }, 201);
    }

    case 'GET /v1/me/match':
      // Daniel's introduction arrives only while you are looking at Connect, so Pulse can be tried on its own.
      if (!m) { if (!S.paused && location.hash.startsWith('#/connect')) scheduleIntroduction(); return ok({ match: null }); }
      return ok({ match: matchView() });

    case 'POST /v1/me/match/decision': {
      if (!m) return fail(404, 'You do not have an active match.');
      m.own = body.decision;
      if (body.decision === 'no') { closeMatch('declined'); return ok({ recorded: true, stage: 'closed' }); }
      const next = { offered: 'love_letters', first_date_decision: 'date_scheduling', post_date_decision: 'unveiled' }[m.stage];
      if (m.stage === 'first_date_decision') { enterStage(next); return ok({ recorded: true, stage: next }); }
      partner(1800, () => enterStage(next));
      return ok({ recorded: true, stage: m.stage });
    }

    case 'POST /v1/me/match/questions': {
      const mine = m.letters.filter((l) => l.from === 'you');
      if (mine.length >= 3) return fail(409, 'You have asked all three questions.');
      if (mine.some((l) => !l.answer)) return fail(409, 'Please wait for their answer first.');
      const reason = screenLetter(body.question ?? '');
      if (reason) return blocked(reason);
      m.letters.push({ from: 'you', number: mine.length + 1, question: body.question.trim(), answer: null });
      partner(2200, () => {
        const q = m.letters.find((l) => l.from === 'you' && !l.answer);
        if (q) q.answer = DANIEL_ANSWERS[q.number - 1];
        if (m.partnerAsked < 3) {
          m.letters.push({ from: 'them', number: m.partnerAsked + 1, question: DANIEL_QUESTIONS[m.partnerAsked], answer: null });
          m.partnerAsked += 1;
        }
        notify('match_update');
      });
      return ok({ questionNumber: mine.length + 1 }, 201);
    }

    case 'POST /v1/me/match/answers': {
      const owed = m.letters.find((l) => l.from === 'them' && !l.answer);
      if (!owed) return fail(409, 'There is no question waiting for your answer.');
      const reason = screenLetter(body.answer ?? '');
      if (reason) return blocked(reason);
      owed.answer = body.answer.trim();
      if (m.letters.length === 6 && m.letters.every((l) => l.answer)) partner(1500, () => enterStage('first_date_decision'));
      return ok({ stage: m.stage });
    }

    case 'POST /v1/me/match/availability':
      m.date.availabilityShared = true;
      partner(2400, () => {
        const start = new Date(Date.now() + 3 * DAY); start.setHours(19, 0, 0, 0);
        m.date.plan = { venue: 'Harbor Café', address: '1 Example Wharf, Boston', activity: body.preferredActivity && body.preferredActivity !== 'open' ? body.preferredActivity : 'dinner',
          bookingName: 'EverVow, table 12', startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 2 * 3600_000).toISOString(), status: 'proposed' };
        notify('date_proposed');
      });
      return ok({ saved: true });

    case 'POST /v1/me/match/date-response':
      if (body.response === 'cannot_attend') { m.date.plan = null; partner(2400, () => { m.date.plan = { ...(m.date.plan ?? {}), venue: 'Lantern Garden', address: '22 Example Street, Boston', activity: 'lunch', bookingName: 'EverVow', startsAt: later(4 * DAY), endsAt: later(4 * DAY + 7200_000), status: 'proposed' }; }); return ok({ stage: m.stage }); }
      m.date.yourResponse = 'confirm';
      partner(1800, () => { m.date.plan.status = 'confirmed'; m.stage = 'date_scheduled'; notify('date_confirmed'); });
      return ok({ stage: m.stage });

    case 'POST /v1/me/match/date-cancel':
      m.stage = 'date_scheduling'; m.date.plan = null; m.date.yourResponse = null; m.date.availabilityShared = true;
      partner(2400, () => { m.date.plan = { venue: 'Lantern Garden', address: '22 Example Street, Boston', activity: 'lunch', bookingName: 'EverVow', startsAt: later(5 * DAY), endsAt: later(5 * DAY + 7200_000), status: 'proposed' }; });
      return ok({ cancelled: true });

    case 'POST /v1/me/match/meeting-code': {
      const said = String(body.code ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (said !== THEIR_WORDS) return ok({ confirmed: false, message: 'Those words do not match. If you are unsure who you are meeting, do not continue the date; you can contact EverVow from the app.' });
      m.date.youConfirmedTheirs = true;
      partner(1400, () => { m.date.theyConfirmedYours = true; });
      return ok({ confirmed: true });
    }

    case 'POST /v1/me/match/check-in':
      if (body.kind === 'emergency') return ok({ recorded: true, guidance: 'If you are in immediate danger, call 911 now. (Preview: no alert was actually sent.)', evervowNotified: true });
      return ok({ recorded: true });

    case 'GET /v1/me/match/profile':
      if (!m || !['unveiled', 'relationship'].includes(m.stage)) return fail(403, 'Profiles are revealed only after your date, when you both say yes.');
      return ok({ ...PARTNER, photos: [], note: 'Please do not screenshot or share profiles.' });

    case 'POST /v1/me/match/relationship-mode':
      partner(1500, () => { m.stage = 'relationship'; notify('match_update'); });
      return ok({ stage: m.stage });

    case 'GET /v1/me/match/prompts':
      return ok({ prompts: ['What is one thing from this week you are grateful for in each other?', 'How do you each like to be supported when you are stressed?', 'What is a dream for the next five years you have not said out loud yet?'] });

    case 'GET /v1/me/milestones': return ok({ milestones: S.milestones });
    case 'POST /v1/me/milestones': {
      const ms = { id: `ms-${S.milestones.length + 1}`, kind: body.kind, occurredOn: body.occurredOn, note: body.note ?? null, confirmed: false, proposedByYou: true };
      S.milestones.push(ms);
      partner(1800, () => { ms.confirmed = true; });
      return ok({ id: ms.id, confirmed: false }, 201);
    }
    case 'PUT /v1/me/match/weddings':
      if (!body.consent) { m && (m.weddings = false); return ok({ status: 'withdrawn' }); }
      if (m) m.weddings = true;
      return ok({ status: 'referred' });
    case 'PUT /v1/me/match/story-consent':
      return ok({ yourConsent: body.consent, bothConsented: Boolean(body.consent) });

    case 'POST /v1/me/match/withdraw': case 'POST /v1/me/block': case 'POST /v1/me/match/end':
      closeMatch(key.endsWith('block') ? 'blocked' : 'withdrawn');
      return ok({ done: true });

    case 'GET /v1/me/past-connections':
      return ok({ pastConnections: S.past.map((p) => ({ id: p.id, closedAt: p.closedAt, reached: p.reached, themes: THEMES.slice(0, 2), firstName: p.firstName,
        canAskForSecondChance: p.reason !== 'blocked' && !p.asked, yourRequest: p.asked ? 'pending' : null, canLeaveFeedback: false })) });
    case 'GET /v1/me/second-chance':
      return ok({ incoming: [], outgoing: S.past.filter((p) => p.asked).map((p) => ({ id: `req-${p.id}`, pastConnectionId: p.id, status: 'waiting', expiresAt: later(90 * DAY) })) });
  }

  let r;
  if (method === 'POST' && (r = path.match(/^\/v1\/me\/milestones\/([^/]+)\/confirm$/))) {
    const ms = S.milestones.find((x) => x.id === r[1]); if (ms) ms.confirmed = true; return ok({ confirmed: true });
  }
  if (method === 'POST' && (r = path.match(/^\/v1\/me\/past-connections\/([^/]+)\/second-chance$/))) {
    const p = S.past.find((x) => x.id === r[1]);
    if (!p || p.asked) return fail(409, 'You have already asked once.');
    if (S.match) return fail(409, 'You can ask for a second chance when you are not in a match.');
    p.asked = true;
    setTimeout(() => { if (!S.match) { newMatch('love_letters'); rerender(); } }, 3500);
    return ok({ outcome: 'sent', message: 'Your request has been sent. (Preview: Daniel will say yes in a moment.)' }, 201);
  }
  if (method === 'PUT' && (r = path.match(/^\/v1\/me\/discovery\/answers\/([a-z_.]+)$/))) {
    const q = QUESTIONS.get(r[1]);
    if (!q) return fail(404, 'That question does not exist.');
    if (!(body.choice >= 0 && body.choice < q.choices.length)) return fail(422, 'Choose one of the answers.');
    const a = S.discovery.find((x) => x.questionKey === r[1]);
    if (a) { a.shared = a.shared && a.choice === body.choice; a.choice = body.choice; } else S.discovery.push({ questionKey: r[1], choice: body.choice, shared: false });
    return ok({ saved: true, insight: q.insight });
  }
  if (method === 'DELETE' && (r = path.match(/^\/v1\/me\/discovery\/answers\/([a-z_.]+)$/))) { S.discovery = S.discovery.filter((x) => x.questionKey !== r[1]); return ok({ deleted: true }); }
  if (method === 'DELETE' && (r = path.match(/^\/v1\/me\/writings\/(.+)$/))) { S.writings = S.writings.filter((x) => x.id !== r[1]); return ok({ deleted: true }); }
  if (method === 'DELETE' && (r = path.match(/^\/v1\/me\/haven\/entries\/(.+)$/))) { S.haven = S.haven.filter((x) => x.id !== r[1]); return ok({ deleted: true }); }
  return fail(404, 'Not available in the preview.');
}


// ---------------------------------------------------------------------------------------------------------
// Simulated Pulse. The people here are fictional sample members, labelled as such.
// ---------------------------------------------------------------------------------------------------------

const SAMPLE_PEOPLE = [
  { ref: 'r-tari', firstName: 'Tari', age: 27, mood: 'reflective', status: 'In the mood for a conversation about life.' },
  { ref: 'r-jay', firstName: 'Jay', age: 29, mood: 'reflective', status: 'A deep conversation would be nice.' },
  { ref: 'r-noni', firstName: 'Noni', age: 26, mood: 'happy', status: 'Something lighthearted and fun.' },
  { ref: 'r-tino', firstName: 'Tino', age: 30, mood: 'inspired', status: 'Let’s talk about dreams and ambitions.' },
  { ref: 'r-sam', firstName: 'Sam', age: 28, mood: 'curious', status: 'Teach me something interesting.' },
  { ref: 'r-kae', firstName: 'Kae', age: 25, mood: 'relaxed', status: 'Coffee and a little conversation.' },
];
const REPLIES = ['Hey! I’m glad we connected. How has your day been?', 'That’s lovely. What made you smile today?',
  'I love that. I’m reading a book about people who changed careers at forty.', 'Ha — same here. What’s something you’re looking forward to?',
  'This has been such a nice conversation.'];

function startMoment(person) {
  const P = S.pulse;
  P.moment = { id: `moment-${Date.now()}`, person, status: 'active', endsAt: Date.now() + 15 * 60_000, yourChoice: null, messages: [], replyIx: 0 };
  P.history[person.ref] = Date.now();
  P.starts.push(Date.now());
  P.outgoing = null; P.incoming = [];
  setTimeout(() => { if (P.moment?.status === 'active') { P.moment.messages.push({ id: uid(), from: 'them', body: REPLIES[0], sentAt: new Date().toISOString() }); P.moment.replyIx = 1; rerender(); } }, 1500);
}
function closeMoment(result) {
  const P = S.pulse;
  if (!P.moment) return;
  P.outcome = { momentId: P.moment.id, result, otherName: P.moment.person.firstName };
  P.moment = null;
}
function scheduleIncoming() {
  const P = S.pulse;
  clearTimeout(P.inviteTimer);
  P.inviteTimer = setTimeout(() => {
    if (!P.mood || P.moment || P.incoming.length) return;
    const noni = SAMPLE_PEOPLE[2];
    P.incoming = [{ id: 'inv-noni', firstName: noni.firstName, mood: noni.mood, expiresAt: new Date(Date.now() + 120_000).toISOString(), person: noni }];
    notify('pulse_invite');
    rerender();
  }, 9000);
}

function pulseHandle(method, path, body) {
  const P = S.pulse;
  if (!path.startsWith('/v1/me/pulse')) return null;
  if (P.moment && P.moment.status === 'active' && Date.now() >= P.moment.endsAt) P.moment.status = 'deciding';
  const DAYMS = 86_400_000;
  const today = P.starts.filter((t) => Date.now() - t < DAYMS).length;
  const metRecently = (ref) => P.history[ref] && Date.now() - P.history[ref] < DAYMS;
  const everMatched = (ref) => S.matchedPeople?.includes(ref);
  if (method === 'GET' && path === '/v1/me/pulse') {
    const people = SAMPLE_PEOPLE.filter((x) => !P.blocked.includes(x.ref) && x.ref !== P.moment?.person.ref && !metRecently(x.ref) && !everMatched(x.ref))
      .map((x) => ({ ref: x.ref, firstName: x.firstName, mood: x.mood, status: x.status, saved: false }));
    const m = P.moment;
    return ok({
      me: P.mood ? { mood: P.mood, status: P.status, postedUntil: new Date(Date.now() + 7_200_000).toISOString() } : null,
      people, incoming: P.incoming.map(({ person, ...i }) => i), outgoing: P.outgoing,
      moment: m ? { id: m.id, status: m.status, endsAt: new Date(m.endsAt).toISOString(),
        otherName: m.person.firstName, otherMood: m.person.mood, yourChoice: m.yourChoice,
        messagesLeft: Math.max(0, 5 - m.messages.filter((x) => x.from === 'you').length), messages: m.status === 'active' ? m.messages : [] } : null,
      outcome: P.outcome, momentsLeftToday: Math.max(0, 3 - today), saved: [],
    });
  }
  if (method === 'PUT' && path === '/v1/me/pulse/mood') {
    const status = String(body.status ?? '').trim();
    const reason = status && screenLetter(status);
    if (reason) return blocked(reason);
    P.mood = body.mood; P.status = status || null;
    scheduleIncoming();
    return ok({ shared: true });
  }
  if (method === 'DELETE' && path === '/v1/me/pulse/mood') { P.mood = null; P.status = null; P.outgoing = null; return ok({ removed: true }); }
  if (method === 'POST' && path === '/v1/me/pulse/invitations') {
    const person = SAMPLE_PEOPLE.find((x) => x.ref === body.ref);
    if (!person) return fail(404, 'This member is not available right now.');
    if (P.moment) return fail(409, 'You are already in a Moment.');
    if (today >= 3) return fail(409, 'You have had three Moments in the last 24 hours. Pulse will be ready again soon.');
    P.outgoing = { id: `inv-${person.ref}`, firstName: person.firstName, expiresAt: new Date(Date.now() + 120_000).toISOString() };
    setTimeout(() => { if (P.outgoing?.firstName === person.firstName) { startMoment(person); notify('pulse_update'); rerender(); } }, 3500);
    return ok({ id: P.outgoing.id }, 201);
  }
  let r = path.match(/^\/v1\/me\/pulse\/invitations\/([^/]+)$/);
  if (method === 'POST' && r) {
    if (body.action === 'cancel') { P.outgoing = null; return ok({ momentId: null }); }
    const inv = P.incoming.find((i) => i.id === r[1]);
    if (!inv) return fail(409, 'This invitation is no longer active.');
    if (body.action === 'decline') { P.incoming = []; return ok({ momentId: null }); }
    startMoment(inv.person);
    return ok({ momentId: P.moment.id });
  }
  r = path.match(/^\/v1\/me\/pulse\/moments\/([^/]+)\/(\w+)$/);
  if (method === 'POST' && r) {
    const m = P.moment;
    const action = r[2];
    if (action === 'seen') { P.outcome = null; return ok({ ok: true }); }
    if (!m) return fail(409, 'This Moment has closed.');
    if (action === 'messages') {
      if (m.status !== 'active') return fail(409, 'Your time together has ended.');
      if (String(body.body ?? '').trim().length > 250) return fail(422, 'Keep each message under 250 characters.');
      if (m.messages.filter((x) => x.from === 'you').length >= 5) return fail(409, 'Your five messages are complete. Leave a little mystery.');
      const recent = m.messages.filter((x) => x.from === 'you').slice(-2).map((x) => x.body);
      const reason = screenLetter(String(body.body ?? ''), recent);
      if (reason) return blocked(reason);
      m.messages.push({ id: uid(), from: 'you', body: String(body.body).trim(), sentAt: new Date().toISOString() });
      setTimeout(() => { if (P.moment === m && m.status === 'active' && m.messages.filter((x) => x.from === 'them').length < 5) { m.messages.push({ id: uid(), from: 'them', body: REPLIES[Math.min(m.replyIx++, REPLIES.length - 1)], sentAt: new Date().toISOString() }); rerender(); } }, 2200);
      return ok({ id: 'sent' }, 201);
    }
    if (action === 'finish') { m.status = 'deciding'; m.extensionRequest = null; return ok({ status: 'deciding' }); }
    if (action === 'decision') {
      if (!['leave', 'romantic'].includes(body.choice)) return fail(422, 'Propose a match, or leave it here.');
      if (body.choice === 'leave') { closeMoment('closed'); P.outcome = null; return ok({ recorded: true, outcome: 'closed' }); }
      m.status = 'deciding';
      m.yourChoice = 'romantic';
      // The sample member quietly proposes too, a moment later.
      setTimeout(() => {
        if (P.moment !== m) return;
        if (!S.match && !S.paused) {
          closeMoment('matched');
          newMatch('offered');
          S.match.known = { firstName: m.person.firstName, age: m.person.age };
          S.matchedPeople = [...(S.matchedPeople ?? []), m.person.ref];
        } else closeMoment('not_eligible');
        notify('pulse_update');
        rerender();
      }, 2200);
      return ok({ recorded: true, outcome: null });
    }
    if (action === 'leave' || action === 'report') { closeMoment('left'); P.outcome = null; return ok({ left: true }); }
    if (action === 'block') { P.blocked.push(m.person.ref); closeMoment('blocked'); P.outcome = null; return ok({ blocked: true }); }
  }
  return fail(404, 'Not available in the preview.');
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  if (!url.pathname.startsWith('/v1/')) return realFetch(input, init);
  const method = (init.method ?? 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : {};
  const headers = { ...(init.headers ?? {}), 'x-country': url.searchParams.get('country') ?? '' };
  await wait(120); // a little realism
  const { status, body: out } = await handle(method, url.pathname, body, headers);
  return new Response(status === 204 || out === null ? null : JSON.stringify(out), { status, headers: { 'content-type': 'application/json' } });
};

// ---------------------------------------------------------------------------------------------------------
// Preview controls: restart and jump to any stage
// ---------------------------------------------------------------------------------------------------------

const JUMPS = [
  ['waiting', 'Waiting (empty heart)'], ['offered', 'The introduction'], ['love_letters', 'Love letters'],
  ['first_date_decision', 'Deciding to meet'], ['date_scheduling', 'Planning the date'], ['date_scheduled', 'The date'],
  ['post_date_decision', 'After the date'], ['unveiled', 'The unveiling'], ['relationship', 'Together'],
];

function jump(to) {
  clearTimeout(S.matchTimer); S.matchTimer = null;
  S.signedIn = true;
  if (!S.profile) S.profile = fresh().profile;
  if (to === 'waiting') { S.match = null; S.matchTimer = setTimeout(() => {}, 1e9); location.hash = '#/connect'; rerender(); return; }
  newMatch('offered');
  const m = S.match;
  const order = ['offered', 'love_letters', 'first_date_decision', 'date_scheduling', 'date_scheduled', 'post_date_decision', 'unveiled', 'relationship'];
  const at = order.indexOf(to);
  if (at >= 2) {
    for (let i = 0; i < 3; i++) {
      m.letters.push({ from: 'you', number: i + 1, question: ['What does a good Sunday look like to you?', 'How do you hope your family life will feel in ten years?', 'What makes you feel genuinely loved?'][i], answer: DANIEL_ANSWERS[i] });
      m.letters.push({ from: 'them', number: i + 1, question: DANIEL_QUESTIONS[i], answer: ['I taught myself to sail at thirty.', 'Choosing each other on ordinary days.', 'Very. I hope we would pray and serve together.'][i] });
    }
    m.partnerAsked = 3;
  }
  if (at >= 3) m.date.availabilityShared = true;
  if (at >= 4) {
    const start = new Date(Date.now() + 2 * 3600_000);
    m.date.plan = { venue: 'Harbor Café', address: '1 Example Wharf, Boston', activity: 'dinner', bookingName: 'EverVow, table 12', startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 7200_000).toISOString(), status: 'confirmed' };
    m.date.yourResponse = 'confirm';
  }
  enterStage(to);
  location.hash = '#/connect';
  rerender();
}

function controls() {
  const box = document.createElement('div');
  box.className = 'preview-box';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'preview-toggle'; btn.textContent = 'Preview';
  btn.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('div');
  panel.className = 'preview-panel'; panel.hidden = true;
  const title = document.createElement('p'); title.className = 'preview-title'; title.textContent = 'Live preview — simulated match, demo data only';
  const hint = document.createElement('p'); hint.className = 'preview-hint';
  hint.textContent = `At the date, Daniel's meeting words are “Golden Lantern”. Pulse members are fictional samples who always propose back.`;
  const list = document.createElement('div'); list.className = 'preview-jumps';
  for (const [to, label] of JUMPS) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    b.addEventListener('click', () => { jump(to); panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); });
    list.append(b);
  }
  const extra = document.createElement('div'); extra.className = 'preview-jumps';
  const mk = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', () => { fn(); panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); }); extra.append(b); };
  mk('Daniel chooses “Not now” (watch your heart)', () => { if (S.match) { closeMatch('declined'); rerender(); } });
  mk('Open Pulse', () => { location.hash = '#/pulse'; });
  mk('End the current Moment now', () => { if (S.pulse.moment) { S.pulse.moment.endsAt = Date.now(); rerender(); } });
  const restart = document.createElement('button'); restart.type = 'button'; restart.className = 'preview-restart'; restart.textContent = 'Restart from sign in';
  restart.addEventListener('click', () => { clearTimeout(S.matchTimer); S = fresh(); location.hash = '#/'; rerender(); panel.hidden = true; });
  panel.append(title, list, extra, hint, restart);
  btn.addEventListener('click', () => { panel.hidden = !panel.hidden; btn.setAttribute('aria-expanded', String(!panel.hidden)); });
  box.append(panel, btn);
  document.body.append(box);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', controls); else controls();

// Inside the phone frame (index.html), give the app the safe areas a real phone would: the status bar /
// Dynamic Island at the top and the home indicator at the bottom.
{
  const SAFE = { iphone: ['59px', '34px'], promax: ['59px', '34px'], android: ['34px', '24px'] };
  const apply = (device) => {
    const safe = SAFE[device]; if (!safe) return;
    document.documentElement.style.setProperty('--safe-top', safe[0]);
    document.documentElement.style.setProperty('--safe-bottom', safe[1]);
  };
  apply(new URLSearchParams(location.search).get('frame'));
  // The frame changes phone size in place (no reload, so the demo keeps its state).
  addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.type === 'unveiled-frame') apply(e.data.device); });
}
