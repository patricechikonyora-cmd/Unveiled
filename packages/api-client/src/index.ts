// Typed client for the Unveiled API, shared by the web app's future TypeScript build and the native apps.
// Dependency-free: it needs only `fetch` (available in browsers, React Native and Node 18+).
// Native apps authenticate with a bearer token (sessions are issued by /v1/auth/login); the web app uses
// the HttpOnly cookie. Live updates use Server-Sent Events on the web and a reconnecting fetch stream on native.

export type MatchStage =
  | 'offered' | 'love_letters' | 'first_date_decision' | 'date_scheduling' | 'date_scheduled'
  | 'post_date_decision' | 'unveiled' | 'relationship';

export interface MatchView {
  matchId: string;
  /** Set only for introductions that began in Pulse, where the two already know each other's first name. */
  known: { firstName: string; age: number } | null;
  stage: MatchStage;
  respondBy: string | null;
  letters: { from: 'you' | 'them'; number: number; question: string; answer: string | null }[];
  decision: { status: string; own: 'yes' | 'no' | null; otherInterested?: true } | null;
}

export type PulseMood = 'happy' | 'reflective' | 'talkative' | 'hopeful' | 'relaxed' | 'inspired' | 'playful' | 'curious';
/** "romantic" is "Propose a match"; "leave" is "Leave it here". */
export type PulseChoice = 'leave' | 'romantic';

export interface PulseView {
  me: { mood: PulseMood; status: string | null; postedUntil: string } | null;
  people: { ref: string; firstName: string; mood: PulseMood; status: string | null; saved: boolean }[];
  incoming: { id: string; firstName: string; mood: PulseMood | null; expiresAt: string }[];
  outgoing: { id: string; firstName: string; expiresAt: string } | null;
  moment: {
    id: string; status: 'active' | 'deciding'; endsAt: string; messagesLeft: number;
    otherName: string; otherMood: PulseMood | null; yourChoice: PulseChoice | null;
    messages: { id: string; from: 'you' | 'them'; body: string; sentAt: string }[];
  } | null;
  outcome: { momentId: string; result: 'closed' | 'matched' | 'not_eligible' | 'left' | 'blocked'; otherName: string } | null;
  momentsLeftToday: number;
}

// ---- Discovery and My Portrait ----

export type DiscoveryRoom = 'emotional' | 'ready' | 'communication' | 'values' | 'affection' | 'future' | 'conflict' | 'money';

export interface DiscoveryOverview {
  disclaimer: string;
  consent: { ai: boolean; since: string | null };
  rooms: { id: DiscoveryRoom; name: string; tagline: string; answered: number; fresh: number }[];
  openSessions: { id: string; room: DiscoveryRoom | 'all'; answered: number; target: number }[];
  totalAnswered: number;
}

export interface DiscoverySession {
  id: string; room: DiscoveryRoom | 'all'; roomName: string; target: number;
  answered: number; skipped: number; suggestedComplete: boolean; ended: boolean;
  question: {
    key: string; text: string; qtype: 'prompt' | 'followup' | 'scenario' | 'reflection' | 'exercise';
    schema: 'choice' | 'choice_text' | 'text' | 'exercise'; choices: string[]; allowNote: boolean; noteRequired: boolean;
  } | null;
  /** Set when no new question is available; explains why. Old questions are never repeated to fill the gap. */
  notice: string | null;
}

export interface AnswerResult {
  insight: string | null;
  choice: string | null;
  /** True when the note suggests the member may need support: show crisis resources. */
  support: boolean;
  next: DiscoverySession;
}

export interface PortraitInsight {
  key: string; text: string; basis: 'self_report' | 'tentative';
  evidence: { key: string; question: string; answer: string }[];
  feedback?: 'fits' | 'partly' | 'not_quite';
}

export interface Portrait {
  answerCount: number; byRoom: Record<DiscoveryRoom, number>; roomsCovered: number;
  milestone: { reached: number | null; next: number | null };
  sections: { id: string; title: string; insights: PortraitInsight[]; gap?: string }[];
  tensions: PortraitInsight[]; encouragement: string;
  changes: { added: string[]; removed: string[] } | null;
  disclaimer: string;
}

export interface PortraitView {
  portrait: Portrait; version: number; createdAt: string; fresh: boolean;
  lastAnswerAt: string | null; versions: { version: number; createdAt: string; answers: number }[];
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  constructor(status: number, code: string | undefined, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
  /** True when the server intercepted contact details; show `message` and let the member edit. */
  get isIdentityProtected(): boolean { return this.code === 'identity_protected'; }
  /** True when the screen was showing an older connection; refresh before doing anything else. */
  get isStale(): boolean { return this.code === 'stale_match' || this.code === 'no_active_match'; }
}

export interface ClientOptions {
  baseUrl: string;
  token?: string;
  fetch?: typeof fetch;
}

export function createClient(opts: ClientOptions) {
  const f = opts.fetch ?? fetch;
  let currentMatchId: string | null = null;

  async function call<T>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
    const headers: Record<string, string> = { ...extra };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (opts.token) headers['authorization'] = `Bearer ${opts.token}`;
    if (method !== 'GET' && currentMatchId && /^\/v1\/me\/(match\/|block)/.test(path)) headers['x-match-id'] = currentMatchId;
    const res = await f(opts.baseUrl + path, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new ApiError(res.status, data?.error, data?.message ?? 'Request failed.');
    return data as T;
  }

  return {
    login: (email: string, password: string) => call<{ token: string; accountId: string }>('POST', '/v1/auth/login', { email, password }),
    match: async () => {
      const r = await call<{ match: MatchView | null }>('GET', '/v1/me/match');
      currentMatchId = r.match?.matchId ?? null;
      return r.match;
    },
    decide: (decision: 'yes' | 'no') => call<{ stage: string }>('POST', '/v1/me/match/decision', { decision }),
    ask: (question: string) => call('POST', '/v1/me/match/questions', { question }),
    answer: (answer: string) => call('POST', '/v1/me/match/answers', { answer }),
    pulse: () => call<PulseView>('GET', '/v1/me/pulse'),
    shareMood: (mood: PulseMood, status?: string) => call('PUT', '/v1/me/pulse/mood', { mood, status }),
    invite: (ref: string) => call<{ id: string }>('POST', '/v1/me/pulse/invitations', { ref }),
    respondToInvite: (id: string, action: 'accept' | 'decline' | 'cancel') => call<{ momentId: string | null }>('POST', `/v1/me/pulse/invitations/${id}`, { action }),
    /** Reuse the same `idempotencyKey` when retrying a send; the server stores the message once. */
    sendPulseMessage: (moment: string, body: string, idempotencyKey?: string) =>
      call<{ id: string; replayed?: true }>('POST', `/v1/me/pulse/moments/${moment}/messages`, { body }, idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    discovery: () => call<DiscoveryOverview>('GET', '/v1/me/discovery'),
    setAdaptiveQuestions: (ai: boolean) => call<{ ai: boolean }>('PUT', '/v1/me/discovery/consent', { ai }),
    startSession: (room: DiscoveryRoom | 'all', target = 10) => call<DiscoverySession>('POST', '/v1/me/discovery/sessions', { room, target }),
    session: (id: string) => call<DiscoverySession>('GET', `/v1/me/discovery/sessions/${id}`),
    answerQuestion: (session: string, key: string, choice: number | null, note?: string) =>
      call<AnswerResult>('POST', `/v1/me/discovery/sessions/${session}/answer`, { key, choice, ...(note ? { note } : {}) }),
    skipQuestion: (session: string, key: string) => call<DiscoverySession>('POST', `/v1/me/discovery/sessions/${session}/skip`, { key }),
    endSession: (session: string) => call<{ ended: true }>('POST', `/v1/me/discovery/sessions/${session}/end`),
    portrait: () => call<PortraitView>('GET', '/v1/me/portrait'),
    portraitFeedback: (insightKey: string, verdict: 'fits' | 'partly' | 'not_quite', note?: string) => call('PUT', '/v1/me/portrait/feedback', { insightKey, verdict, note }),
    shareAnswers: (keys: string[]) => call<{ shared: number }>('PUT', '/v1/me/discovery/sharing', { keys }),
    finish: (moment: string) => call('POST', `/v1/me/pulse/moments/${moment}/finish`),
    choose: (moment: string, choice: PulseChoice) => call<{ outcome: string | null }>('POST', `/v1/me/pulse/moments/${moment}/decision`, { choice }),
    registerDevice: (platform: 'ios' | 'android' | 'web', token: string, appVersion?: string) => call('POST', '/v1/me/devices', { platform, token, appVersion }),
    supportResources: (country: string) => call<{ resources: { name: string; contact: string; url: string | null; emergency: string }[] }>('GET', `/v1/support-resources?country=${encodeURIComponent(country)}`),
  };
}
