// Unveiled member app — dependency-free. All rules are enforced by the API; this only presents them.
// DOM is built with createElement/textContent (never innerHTML with data), so member text cannot inject markup.
// Visual reference: the approved handoff design (docs/design/handoff/unveiled.html).
import { LEGAL_ORDER, legalPages, POLICY_VERSION } from './legal-text.js';
import { drawn } from './icons.js';
import { createScene, foundAt, meetAfter } from './yes-moment.js';

const main = document.getElementById('main');
const nav = document.getElementById('nav');
const toastEl = document.getElementById('toast');

// ---------- helpers ----------

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}
const icon = (...paths) => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, ...paths.map((d) => svg('path', { d })));

const TAB_ICONS = {
  home: () => icon('m3 10 9-7 9 7v10h-6v-6H9v6H3z'),
  connect: () => icon('M20 5c-3-3-7-1-8 2-1-3-5-5-8-2-5 5 3 11 8 15 5-4 13-10 8-15Z'),
  explore: () => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('circle', { cx: '12', cy: '12', r: '9' }), svg('path', { d: 'm15 9-2 5-5 2 2-5z' })),
  journey: () => icon('M5 3h14v18H5zM8 7h8M8 11h8M8 15h5'),
  you: () => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('circle', { cx: '12', cy: '7', r: '4' }), svg('path', { d: 'M4 21v-2a8 8 0 0 1 16 0v2' })),
};
const BELL = () => icon('M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z', 'M10 20.5a2 2 0 0 0 4 0');

let heartIds = 0;
/** The glossy heart: purple and floating while you wait, ruby red and beating once you are matched. */
function heart(red) {
  const id = `hg${++heartIds}`;
  const c = red ? ['#ffc2ce', '#ff668b', '#db154e', '#960b38'] : ['#f2daff', '#bf83f1', '#8c43ca', '#57218b'];
  return h('div', { class: `heart${red ? ' red' : ''}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i'),
    svg('svg', { viewBox: '0 0 110 110' },
      svg('defs', {}, svg('radialGradient', { id, cx: '.3', cy: '.2', r: '.9' },
        svg('stop', { 'stop-color': c[0] }), svg('stop', { offset: '.35', 'stop-color': c[1] }),
        svg('stop', { offset: '.75', 'stop-color': c[2] }), svg('stop', { offset: '1', 'stop-color': c[3] }))),
      svg('path', { d: 'M55 96C45 87 7 62 7 34C7 9 38 3 55 25C73 3 103 9 103 34C103 62 65 87 55 96Z', fill: `url(#${id})` }),
      svg('path', { d: 'M18 32Q21 13 43 23', stroke: 'white', 'stroke-opacity': '.7', 'stroke-width': '4', fill: 'none', 'stroke-linecap': 'round' })));
}
const bigHeart = (red = true) => h('div', { class: `bigheart${red ? '' : ' calm'}` }, heart(red));

async function api(method, path, body, extraHeaders = {}) {
  const headers = { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...extraHeaders };
  // Tell the server which connection this screen was showing, so a stale tap can never act on a different one.
  if (method !== 'GET' && ctxCache?.match?.matchId && /^\/v1\/me\/(match\/|block)/.test(path)) headers['x-match-id'] = ctxCache.match.matchId;
  const res = await fetch(path, {
    method, credentials: 'same-origin', headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(data?.error === 'identity_protected' ? data.message : data?.details?.join(' ') || data?.message || 'Something went wrong.');
    err.status = res.status;
    err.code = data?.error;
    throw err;
  }
  return data;
}

function toast(msg) {
  toastEl.textContent = msg;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { toastEl.textContent = ''; }, 4000);
}

/** Wraps an action: disables the button, shows errors, re-renders (or navigates) on success. */
function act(fn, { then = render, go, message } = {}) {
  return async (ev) => {
    ev?.preventDefault?.();
    const btn = ev?.submitter ?? ev?.currentTarget;
    if (btn && 'disabled' in btn) btn.disabled = true;
    try {
      await fn(ev);
      if (message) toast(message);
      if (go) navigate(go); else await then();
    } catch (e) {
      toast(e.message);
      // The connection changed elsewhere (another device, or the other member): show the truth straight away.
      if (e.status === 401 || e.code === 'stale_match' || e.code === 'no_active_match') await render();
    } finally {
      if (btn && 'disabled' in btn) btn.disabled = false;
    }
  };
}

const formData = (form) => Object.fromEntries(new FormData(form).entries());
const when = (iso) => new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const titleCase = (t) => String(t).replace(/\b[a-z]/g, (c) => c.toUpperCase());
const navigate = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

// Drafts survive navigation and reloads on this device. Private text is never sent anywhere until you choose to.
const store = {
  get(k) { try { return localStorage.getItem(`unveiled:${k}`); } catch { return null; } },
  set(k, v) { try { if (v) localStorage.setItem(`unveiled:${k}`, v); else localStorage.removeItem(`unveiled:${k}`); } catch { /* storage unavailable */ } },
  /** Signing out removes every draft from this device. */
  clearAll() { try { Object.keys(localStorage).filter((k) => k.startsWith('unveiled:')).forEach((k) => localStorage.removeItem(k)); } catch { /* storage unavailable */ } },
};
function draftArea(key, attrs) {
  const el = h('textarea', { ...attrs, oninput: (e) => store.set(`draft:${key}`, e.target.value) });
  el.value = store.get(`draft:${key}`) ?? '';
  return el;
}
const clearDraft = (key) => store.set(`draft:${key}`, '');

// Small building blocks from the design reference.
const back = (to, label = 'Back') => h('a', { class: 'back', href: to }, `‹ ${label}`);
const card = (...c) => h('div', { class: 'card' }, ...c);
const link = (href, text, cls = 'primary') => h('a', { class: cls, href }, text);
const line = (glyph, title, sub, href) => h('a', { class: 'line', href },
  h('span', { 'aria-hidden': 'true' }, drawn(glyph)), h('div', {}, h('b', {}, title), h('small', {}, sub)), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '›'));
const tile = (glyph, title, sub, href, color) => h('a', { class: `tile c${color}`, href },
  h('span', { 'aria-hidden': 'true' }, drawn(glyph)), h('b', {}, title), h('small', {}, sub));
const havenLink = () => h('a', { class: 'haven', href: '#/haven' }, h('span', { class: 'moon', 'aria-hidden': 'true' }, drawn('moon')),
  h('span', {}, h('b', {}, 'The Haven'), h('small', {}, 'A little space for your heart.')), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '›'));
const progress = (n, of = 3) => h('div', { class: 'progress', 'aria-hidden': 'true' }, Array.from({ length: of }, (_, i) => h('i', { class: i < n ? 'on' : '' })));
const exploreTiles = () => [
  tile('compass', 'Discovery Rooms', 'Know yourself', '#/rooms', 0),
  tile('letter', 'Future Letters', 'From your heart', '#/letters', 1),
  tile('scales', 'Relationship Lab', 'Grow in love', '#/lab', 2),
  tile('again', 'Second Chance', 'Another chapter', '#/past', 3),
];
const supportCard = () => h('div', { class: 'card warm' }, h('b', {}, 'Need human support?'), h('br'), h('a', { href: '#/help' }, 'Find support'));

let lastView = '';
/** For actions that cannot be undone: the first tap asks, a second tap within six seconds does it. */
function confirmTap(cls, label, question, run) {
  let timer = null;
  const b = h('button', { class: cls, type: 'button', onclick: (ev) => {
    if (timer) { clearTimeout(timer); timer = null; b.classList.remove('sure'); b.textContent = label; return run(ev); }
    b.textContent = question; b.classList.add('sure');
    timer = setTimeout(() => { timer = null; b.classList.remove('sure'); b.textContent = label; }, 6000);
  }, 'aria-live': 'polite' }, label);
  return b;
}
/** A password box with a Show button, so long passwords can be checked before sending. */
function passwordField(attrs) {
  const input = h('input', { type: 'password', required: true, ...attrs });
  const eye = h('button', { type: 'button', class: 'reveal', 'aria-label': 'Show password', onclick: () => {
    const shown = input.type === 'text'; input.type = shown ? 'password' : 'text';
    eye.textContent = shown ? 'Show' : 'Hide'; eye.setAttribute('aria-label', shown ? 'Show password' : 'Hide password');
  } }, 'Show');
  return h('div', { class: 'secret' }, input, eye);
}

// While the page refreshes itself, whatever is in the boxes at the very moment it is redrawn is carried over.
let refreshing = false;
function typedNow() {
  const boxes = [...main.querySelectorAll('input[id], textarea[id], select[id]')].filter((el) => el.type !== 'checkbox' && el.type !== 'radio').map((el) => [el.id, el.value]);
  const at = main.contains(document.activeElement) ? document.activeElement : null;
  const id = at?.id, start = at?.selectionStart, end = at?.selectionEnd, y = window.scrollY;
  return (sameView) => {
    for (const [boxId, v] of boxes) { const el = document.getElementById(boxId); if (el && v && !el.value) el.value = v; }
    if (!sameView) return;
    window.scrollTo({ top: y });
    const el = id && document.getElementById(id);
    if (el) { el.focus({ preventScroll: true }); if (typeof start === 'number' && el.setSelectionRange) el.setSelectionRange(start, end); }
  };
}

function show(...nodes) {
  const restore = refreshing ? typedNow() : null;
  main.replaceChildren(...nodes.flat(Infinity).filter((n) => n !== null && n !== undefined && n !== false));
  const view = location.hash + '|' + (main.querySelector('h1')?.textContent ?? '');
  const sameView = view === lastView;
  if (!sameView) {
    main.classList.remove('enter');
    void main.offsetWidth;
    main.classList.add('enter');
    window.scrollTo({ top: 0 });
    lastView = view;
  }
  main.focus({ preventScroll: true });
  restore?.(sameView);
  window.dispatchEvent(new Event('unveiled:rendered'));
}

// ---------- shell ----------

const STAGE_TITLE = {
  offered: 'A new connection', love_letters: 'Your love letters', first_date_decision: 'Shall we meet?', date_scheduling: 'Planning your date',
  date_scheduled: 'Your date is confirmed', post_date_decision: 'After your date', unveiled: 'You are unveiled', relationship: 'Growing together',
};

async function renderShell(signedIn, matched) {
  const top = document.getElementById('top-actions');
  if (!signedIn) { nav.replaceChildren(); top.replaceChildren(); return; }
  let unread = 0;
  try { unread = (await api('GET', '/v1/me/notifications')).notifications.filter((n) => !n.read).length; } catch { /* ignore */ }
  const route = (location.hash || '#/').split('/')[1] || '';
  // Home holds both Connect and Pulse; Explore, Journey and You complete the four tabs.
  const here = ['connect', 'pulse', 'closed', 'how'].includes(route) ? '' : route;
  const tabs = [['', 'Home', 'home'], ['explore', 'Explore', 'explore'], ['journey', 'Journey', 'journey'], ['you', 'You', 'you']];
  nav.replaceChildren(...tabs.map(([path, label, key]) => h('a', {
    href: `#/${path}`, 'aria-current': here === path ? 'page' : false,
    'aria-label': key === 'home' && matched ? `${label}, you have an active connection` : false,
  }, TAB_ICONS[key](), label)));
  top.replaceChildren(
    h('a', { class: 'round', href: '#/updates', 'aria-label': unread ? `Notifications, ${unread} unread` : 'Notifications' }, BELL(),
      unread ? h('span', { class: 'badge', 'aria-hidden': 'true' }, unread > 9 ? '9+' : unread) : null),
    h('a', { class: 'round', href: '#/you', 'aria-label': 'Your profile' }, TAB_ICONS.you()));
}

const ROUTES = {
  '': homeRoute, connect: connectPage, explore: explorePage, journey: journeyPage, you: youPage,
  install: installPage, rooms: roomsPage, room: roomPage, report: reportPage, history: historyPage, sharing: sharingPage, account: accountPage, reflection: reflectionPage, letters: lettersPage,
  lab: labPage, poll: pollPage, stories: storiesPage,
  haven: havenPage, feeling: feelingPage, guide: guidePage, breathe: breathePage, ground: groundPage, unsent: unsentPage,
  journal: journalPage, human: humanPage, help: helpPage,
  past: pastPage, matchmaking: matchmakingPage, profile: profileEditPage, privacy: privacyPage, safety: safetyPage,
  updates: updatesPage, messages: messagesPage, leave: leavePage,
  pulse: pulsePage, closed: closedPage, how: howPage, legal: legalPage,
};

// True inside the Android app, which adds this to the browser's name.
const inStoreApp = /\bUnveiledApp\//.test(navigator.userAgent);
let ctxCache = null;
// Public, non-secret settings from the server (test environment, invite code needed, password reset available).
let appConfig = null;
async function loadConfig() {
  if (appConfig) return appConfig;
  try { appConfig = await api('GET', '/v1/config'); } catch { return { staging: false, inviteRequired: false, passwordReset: false }; } // not kept: asked again on the next screen
  if (appConfig.staging && !document.querySelector('.stagingflag')) {
    document.body.append(h('div', { class: 'stagingflag', role: 'note' }, 'Test version'));
  }
  return appConfig;
}

// Screen changes run one at a time. If the address changes while a screen is still loading, the newest one is
// drawn as soon as the current load finishes, so a slow earlier screen can never replace the one asked for.
let renderRunning = null;
let renderAgain = false;
function render() {
  if (renderRunning) { renderAgain = true; return renderRunning; }
  renderRunning = (async () => {
    // Only shown when a screen takes long enough to notice.
    const slow = setTimeout(() => { document.body.classList.add('loading'); main.setAttribute('aria-busy', 'true'); }, 160);
    try { do { renderAgain = false; await renderOnce(); } while (renderAgain); }
    finally { clearTimeout(slow); document.body.classList.remove('loading'); main.removeAttribute('aria-busy'); renderRunning = null; }
  })();
  return renderRunning;
}

async function renderOnce() {
  stopBreathing();
  let me = null;
  await loadConfig();
  const resetMatch = /^#\/reset\/([A-Za-z0-9_-]+)$/.exec(location.hash);
  if (resetMatch) { await renderShell(false); return resetPage(resetMatch[1]); }
  // Already signed in: ask for everything at once instead of one after another.
  const early = ctxCache ? { profile: api('GET', '/v1/me/profile'), match: api('GET', '/v1/me/match') } : null;
  early?.profile.catch(() => {}); early?.match.catch(() => {});
  try { me = await api('GET', '/v1/me'); } catch (e) { if (e.status !== 401) throw e; }
  if (!me) {
    stopLive(); await renderShell(false);
    // Signed out: the welcome screen, or the form it leads to. A deep link (e.g. #/rooms) asks to sign in and returns there.
    const where = (location.hash || '#/').replace(/\/+$/, '');
    if (where === '#' || where === '#/' || where === '') return welcomePage();
    if (where === '#/forgot') return forgotPage();
    if (where.startsWith('#/legal')) { leaveWelcome(); return legalPage(null, where.split('/')[2]); }
    return authPage(where === '#/join' ? 'register' : 'signin');
  }
  leaveWelcome();
  let profile = null;
  try { profile = await (early?.profile ?? api('GET', '/v1/me/profile')); } catch (e) { if (e.status !== 404) throw e; }
  if (!profile) { await renderShell(false); return onboardingPage(); }
  const { match } = await (early?.match ?? api('GET', '/v1/me/match'));
  ctxCache = { me, profile, match };
  startLive();
  await renderShell(true, Boolean(match));
  const [, route = '', ...params] = (location.hash || '#/').split('/');
  const page = ROUTES[route] ?? homeRoute;
  return page(ctxCache, ...params.map(decodeURIComponent));
}
window.addEventListener('hashchange', () => render().catch(fatal));
const fatal = (e) => {
  if (!navigator.onLine || e instanceof TypeError) {
    // No connection: the app's own files may be stored on the phone, but member data never is.
    return show(h('section', { class: 'offline' }, h('h1', {}, 'You’re offline.'),
      h('p', {}, 'Unveiled needs a connection to show your matches, letters and answers. Everything you have shared is safe on our servers.'),
      h('button', { class: 'primary', onclick: () => render().catch(fatal) }, 'Try again')));
  }
  return show(h('h1', {}, 'Unveiled is not reachable'), h('p', {}, e.message));
};
addEventListener('online', () => { if (document.querySelector('.offline')) render().catch(fatal); });

// ---------- installing on the home screen ----------
// Registered only where the page links the web app manifest (the real app, not the design preview).
if ('serviceWorker' in navigator && document.querySelector('link[rel="manifest"]')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
addEventListener('appinstalled', () => { installPrompt = null; });
const isInstalled = () => inStoreApp || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// ---------- sign in / create account ----------

// The approved welcome screen. Live text and real links over the approved photograph (stored locally).
function welcomePage() {
  document.body.classList.add('welcome-mode');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#390930');
  show(h('section', { class: 'welcome', 'aria-labelledby': 'welcome-title' }, h('div', { class: 'welcome-stage' },
    h('img', { class: 'welcome-photo', src: 'assets/welcome-couple.webp', alt: '', decoding: 'async', fetchpriority: 'high' }),
    h('p', { class: 'welcome-mark' }, 'unveiled.'),
    h('div', { class: 'welcome-copy' },
      h('h1', { id: 'welcome-title' }, h('span', { class: 'w-connect' }, 'Connect.'), ' ', h('span', { class: 'w-intent' }, 'Intentionally.')),
      h('p', { class: 'w-sub' }, 'Meet beyond appearances.', h('br'), 'Discover what brings you closer.'),
      h('a', { class: 'w-primary', href: '#/join' }, 'Start connecting', h('span', { 'aria-hidden': 'true' }, '→')),
      h('a', { class: 'w-secondary', href: '#/signin' }, 'I already have an account'),
      h('p', { class: 'w-foot' }, 'No swiping. No public profiles. ', h('span', { class: 'w-dot', 'aria-hidden': 'true' }, '·'), ' 18+')))));
}
function leaveWelcome() {
  if (!document.body.classList.contains('welcome-mode')) return;
  document.body.classList.remove('welcome-mode');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#fdfaff');
}

function authPage(mode = 'signin') {
  leaveWelcome();
  const signin = mode === 'signin';
  const form = h('form', { onsubmit: act(async (ev) => {
    const d = formData(ev.target);
    if (signin) await api('POST', '/v1/auth/login', { email: d.email, password: d.password });
    else await api('POST', '/v1/auth/register', { email: d.email, password: d.password, dateOfBirth: d.dateOfBirth, acceptedPolicyVersion: d.terms ? POLICY_VERSION : '',
      ...(appConfig?.inviteRequired ? { inviteCode: d.inviteCode } : {}) });
  }, { go: ['#/join', '#/signin', ''].includes(location.hash) ? '#/' : location.hash }) },
    h('label', { for: 'email' }, 'Email'),
    h('input', { id: 'email', name: 'email', type: 'email', autocomplete: 'email', required: true }),
    h('label', { for: 'password' }, 'Password', signin ? null : h('span', { class: 'hint' }, 'At least 12 characters. A short sentence works well.')),
    passwordField({ id: 'password', name: 'password', autocomplete: signin ? 'current-password' : 'new-password', minlength: signin ? false : 12 }),
    signin && appConfig?.passwordReset ? h('a', { class: 'inline', href: '#/forgot' }, 'Forgot your password?') : null,
    signin ? null : [
      appConfig?.inviteRequired ? [
        h('label', { for: 'invite' }, 'Invite code', h('span', { class: 'hint' }, 'Unveiled is in private testing. Use the code you were given.')),
        h('input', { id: 'invite', name: 'inviteCode', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true }),
      ] : null,
      h('label', { for: 'dob' }, 'Date of birth', h('span', { class: 'hint' }, 'Unveiled is for adults 18 and over. We verify this.')),
      h('input', { id: 'dob', name: 'dateOfBirth', type: 'date', required: true }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'terms', required: true }), 
        h('span', {}, 'I agree to the ', legalPopup('terms', 'terms of use'), ' and the ', legalPopup('privacy', 'privacy policy'), '.')),
    ],
    h('button', { type: 'submit', class: 'primary' }, signin ? 'Sign in' : 'Create account'),
    h('a', { class: 'ghost', href: signin ? '#/join' : '#/signin' },
      signin ? 'New here? Create an account' : 'Already a member? Sign in'));
  show(
    h('div', { class: 'hero' }, h('span', { class: 'eyebrow' }, 'Values-led blind dating'),
      h('h2', {}, 'Love, beyond the obvious.'), h('p', {}, 'No swiping. One introduction at a time.'), heart(false)),
    h('h1', {}, signin ? 'Welcome back.' : 'Begin with intention.'),
    h('p', {}, 'Write first. Meet next. See each other last.'),
    !signin && appConfig?.staging ? h('div', { class: 'card warm', role: 'note' }, h('b', {}, 'You are helping us test.'),
      h('ul', {}, h('li', {}, 'A nickname and made-up answers are welcome. Please don’t add anything you want kept private.'),
        h('li', {}, 'Introductions are for trying the app. No real dates are arranged, and nobody is on safety duty.'),
        h('li', {}, 'When the test ends, every account and everything in it is deleted.'))) : null,
    form);
}

function forgotPage() {
  leaveWelcome();
  const done = h('p', { class: 'note', role: 'status' });
  show(back('#/signin', 'Sign in'), h('h1', {}, 'Reset your password.'),
    h('p', {}, 'Enter the email you joined with. If it has an account, we will send a link to choose a new password. The link works once, for 30 minutes.'),
    h('form', { onsubmit: act(async (ev) => {
      const r = await api('POST', '/v1/auth/password-reset', { email: formData(ev.target).email });
      done.textContent = r.message; ev.target.reset();
    }, { then: async () => {} }) },
      h('label', { for: 'remail' }, 'Email'),
      h('input', { id: 'remail', name: 'email', type: 'email', autocomplete: 'email', required: true }),
      h('button', { type: 'submit', class: 'primary' }, 'Send reset link')),
    done);
}

function resetPage(token) {
  leaveWelcome();
  show(h('h1', {}, 'Choose a new password.'),
    h('p', {}, 'This signs you out on every device. You will sign in again with the new password.'),
    h('form', { onsubmit: act(async (ev) => {
      const d = formData(ev.target);
      if (d.password !== d.confirm) throw Object.assign(new Error('The two passwords do not match.'), { status: 422 });
      await api('POST', '/v1/auth/password-reset/confirm', { token, password: d.password });
    }, { message: 'Password changed. Please sign in.', go: '#/signin' }) },
      h('label', { for: 'np' }, 'New password', h('span', { class: 'hint' }, 'At least 12 characters. A short sentence works well.')),
      passwordField({ id: 'np', name: 'password', autocomplete: 'new-password', minlength: 12 }),
      h('label', { for: 'np2' }, 'Type it again'),
      passwordField({ id: 'np2', name: 'confirm', autocomplete: 'new-password', minlength: 12 }),
      h('button', { type: 'submit', class: 'primary' }, 'Change password')),
    h('a', { class: 'ghost', href: '#/forgot' }, 'Link expired? Send a new one'));
}

// ---------- onboarding and profile ----------

const QUESTIONS = [
  ['q_faith_central', 'core_values', 'My faith or spiritual life guides my everyday decisions.'],
  ['q_honesty', 'core_values', 'I would rather have an honest hard conversation than keep the peace.'],
  ['q_children', 'future_alignment', 'I want to raise children.'],
  ['q_marry_soon', 'future_alignment', 'I hope to be married within the next two years.'],
  ['q_talk_now', 'emotional_communication', 'I like to talk through a disagreement straight away.'],
  ['q_words_care', 'emotional_communication', 'I show care more through words than through actions.'],
  ['q_home_evenings', 'lifestyle', 'I prefer quiet evenings at home to nights out.'],
  ['q_budget', 'lifestyle', 'I keep to a careful budget.'],
];
const AGREE = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];
const IMPORTANCE = ['A little', 'Quite a lot', 'A great deal'];
const FAITHS = ['christian', 'muslim', 'jewish', 'hindu', 'buddhist', 'sikh', 'spiritual', 'none', 'other'];
const scale = (name, labels, checkedIndex) => h('div', { class: 'scale', role: 'radiogroup' },
  labels.map((l, i) => h('label', {}, h('input', { type: 'radio', name, value: i + 1, required: true, checked: i === checkedIndex }), h('span', {}, l))));

function profileForm(existing, { submitLabel, then, matching = true, prefs = null }) {
  const p = existing ?? {};
  const saved = prefs ?? {};
  const answerOf = (key) => saved.answers?.find((a) => a.questionKey === key);
  const sel = (v, cur) => (v === cur ? true : false);
  return h('form', { onsubmit: act(async (ev) => {
    const d = formData(ev.target);
    await api('PUT', '/v1/me/profile', {
      firstName: d.firstName, dateOfBirth: d.dateOfBirth, gender: d.gender, seekingGenders: [d.seeking],
      city: d.city, countryCode: d.countryCode, intent: d.intent, about: d.about || undefined,
    });
    if (!matching) return;
    const nonNegotiables = {};
    if (d.faith_required) nonNegotiables.faith = [d.faith];
    if (d.children_required) nonNegotiables.wants_children = [d.wants_children];
    await api('PUT', '/v1/me/matching', {
      ageMin: Number(d.ageMin), ageMax: Number(d.ageMax), attributes: { faith: d.faith, wants_children: d.wants_children }, nonNegotiables,
      answers: QUESTIONS.map(([key, dimension]) => ({ questionKey: key, dimension, value: Number(d[key]), importance: Number(d[`${key}_imp`]) })),
    });
  }, { message: 'Profile saved.', go: then }) },
    h('h2', {}, 'About you'),
    h('p', { class: 'muted' }, 'Only you can see this until you are unveiled to a match.'),
    h('div', { class: 'row' },
      h('div', {}, h('label', { for: 'fn' }, 'First name'), h('input', { id: 'fn', name: 'firstName', type: 'text', required: true, maxlength: 50, autocomplete: 'given-name', value: p.firstName ?? false })),
      h('div', {}, h('label', { for: 'dob2' }, 'Date of birth'), h('input', { id: 'dob2', name: 'dateOfBirth', type: 'date', required: true, value: p.dateOfBirth ?? false }))),
    h('div', { class: 'row' },
      h('div', {}, h('label', { for: 'g' }, 'I am a'), h('select', { id: 'g', name: 'gender' }, h('option', { value: 'woman', selected: sel('woman', p.gender) }, 'Woman'), h('option', { value: 'man', selected: sel('man', p.gender) }, 'Man'))),
      h('div', {}, h('label', { for: 's' }, 'I would like to meet a'), h('select', { id: 's', name: 'seeking' }, h('option', { value: 'man', selected: sel('man', p.seekingGenders?.[0]) }, 'Man'), h('option', { value: 'woman', selected: sel('woman', p.seekingGenders?.[0]) }, 'Woman')))),
    h('div', { class: 'row' },
      h('div', {}, h('label', { for: 'c' }, 'City'), h('input', { id: 'c', name: 'city', type: 'text', required: true, autocomplete: 'address-level2', value: p.city ?? false })),
      h('div', {}, h('label', { for: 'cc' }, 'Country'), h('select', { id: 'cc', name: 'countryCode' }, [['US', 'United States'], ['CA', 'Canada'], ['GB', 'United Kingdom']].map(([c, name]) => h('option', { value: c, selected: sel(c, p.countryCode) }, name))))),
    h('label', { for: 'i' }, 'I am looking for'),
    h('select', { id: 'i', name: 'intent' }, h('option', { value: 'marriage', selected: sel('marriage', p.intent) }, 'Marriage'), h('option', { value: 'long_term', selected: sel('long_term', p.intent) }, 'A serious long-term relationship')),
    h('label', { for: 'ab' }, 'A few words about you', h('span', { class: 'hint' }, 'Shown only after you are unveiled.')),
    (() => { const t = h('textarea', { id: 'ab', name: 'about', maxlength: 2000 }); t.value = p.about ?? ''; return t; })(),
    !matching ? null : [h('h2', {}, 'What matters to you'),
    h('p', { class: 'muted' }, 'We compare answers in both directions and only introduce people who suit each other.'),
    QUESTIONS.map(([key, , text]) => h('fieldset', {}, h('legend', {}, text), scale(key, AGREE, (answerOf(key)?.value ?? 3) - 1),
      h('p', { class: 'muted' }, 'How much does this matter to you?'), scale(`${key}_imp`, IMPORTANCE, (answerOf(key)?.importance ?? 2) - 1))),
    h('h2', {}, 'Your must-haves'),
    h('label', { for: 'f' }, 'My faith'),
    h('select', { id: 'f', name: 'faith' }, FAITHS.map((f) => h('option', { value: f, selected: saved.attributes?.faith === f }, titleCase(f)))),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'faith_required', checked: Boolean(saved.nonNegotiables?.faith) }), 'Only introduce me to people who share my faith'),
    h('label', { for: 'wc' }, 'Do you want children?'),
    h('select', { id: 'wc', name: 'wants_children' }, [['yes', 'Yes'], ['no', 'No'], ['open', 'Open to it']].map(([v, l]) => h('option', { value: v, selected: saved.attributes?.wants_children === v }, l))),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'children_required', checked: Boolean(saved.nonNegotiables?.wants_children) }), 'Only introduce me to people who answered the same'),
    h('div', { class: 'row' },
      h('div', {}, h('label', { for: 'amin' }, 'Age from'), h('input', { id: 'amin', name: 'ageMin', type: 'text', inputmode: 'numeric', value: String(saved.ageMin ?? 25), required: true })),
      h('div', {}, h('label', { for: 'amax' }, 'Age to'), h('input', { id: 'amax', name: 'ageMax', type: 'text', inputmode: 'numeric', value: String(saved.ageMax ?? 40), required: true })))],
    h('button', { type: 'submit', class: 'primary' }, submitLabel));
}

function onboardingPage() {
  show(h('h1', {}, 'Tell us who you are'),
    h('p', {}, 'About five minutes. No photos to judge, no profiles to browse.'),
    profileForm(null, { submitLabel: 'Save my profile', then: '#/' }));
}
async function profileEditPage({ profile, match }) {
  const prefs = await api('GET', '/v1/me/matching');
  show(back('#/connect'), h('h1', {}, 'Your intentions.'),
    h('p', {}, 'Update your profile, values and must-haves at any time.'),
    match ? h('p', { class: 'muted' }, 'Changes apply to future introductions, not your current connection.') : null,
    profileForm(profile, { submitLabel: 'Save my intentions', then: '#/connect', prefs }));
}

// ---------- home ----------

const DAILY = [
  'What makes you feel truly loved?', 'What does a peaceful home feel like to you?', 'Which promise matters most to you?',
  'When do you feel most like yourself?', 'What did love look like in the home you grew up in?', 'What are you hoping to give a partner?',
  'What small kindness meant the most to you this week?',
];
// Today's rotating content comes from the Content Studio; the built-in list is only a fallback.
let today = null;
async function loadToday() {
  if (today?.day === new Date().toDateString()) return today;
  try { today = { day: new Date().toDateString(), ...(await api('GET', '/v1/me/content/today')) }; } catch { today = null; }
  return today;
}
const dailyPrompt = () => today?.dailyPrompt ?? DAILY[Math.floor(Date.now() / 86_400_000) % DAILY.length];
function greeting() {
  const hr = new Date().getHours();
  return hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
}

// Home is Connect or Pulse, whichever the member last chose. A new connection always opens on Connect.
const homeMode = {
  // The store app opens on My connection, so matchmaking comes first; the browser version opens on Pulse.
  get() { return (store.get('home-mode') ?? (inStoreApp ? 'connect' : 'pulse')) === 'connect' ? 'connect' : 'pulse'; },
  set(v) { store.set('home-mode', v); },
};
async function homeRoute(c) {
  if (c.match && store.get('seen-match') !== c.match.matchId) { store.set('seen-match', c.match.matchId); homeMode.set('connect'); }
  // Until identity is verified, Home shows the verification status on Connect (Pulse is for verified members).
  return homeMode.get() === 'connect' || c.me.status !== 'active' ? connectPage(c) : pulsePage(c);
}

// ---------- connect: your current connection ----------

async function connectPage(c) {
  homeMode.set('connect');
  const { me, match } = c;
  if (me.status === 'paused') {
    return show(h('h1', {}, 'Your introductions are paused'),
      h('p', {}, 'A question was left unanswered, so we paused new introductions. Resume whenever you are ready.'),
      h('button', { class: 'primary', onclick: act(() => api('POST', '/v1/me/matching/resume'), { message: 'Introductions resumed.' }) }, 'Resume introductions'));
  }
  if (!match) return waitingPage(c);
  const nodes = await STAGE_PAGES[match.stage](match, c);
  if (nodes.moment) return show(...nodes); // a sealed envelope: nothing else on screen until it is opened
  const shared = match.stage === 'offered' ? null : await partnerShared();
  show(connectTabs('connect'), ...nodes, shared, match.letters?.length && match.stage !== 'love_letters' ? lettersHistory(match) : null,
    leaveLink(match)); // Pulse stays one tap away in the switch at the top
}

const connectTabs = (on) => h('nav', { class: 'pulse-tabs', 'aria-label': 'Connect' },
  h('a', { href: '#/connect', 'aria-current': on === 'connect' ? 'page' : false }, 'My connection'),
  h('a', { href: '#/pulse', 'aria-current': on === 'pulse' ? 'page' : false }, h('span', { class: 'home-wave', 'aria-hidden': 'true' }, drawn('pulse')), 'Pulse'));

function closedPage() {
  show(bigHeart(false), h('h1', { class: 'center' }, 'Every chapter matters.'),
    h('p', { class: 'center' }, 'Your connection has closed. You are free for a new introduction whenever you are ready.'),
    havenLink(), link('#/connect', 'Return to matchmaking'), link('#/past', 'Past connections', 'secondary'), link('#/explore', 'Explore', 'secondary'));
}

function howPage() {
  show(back('#/connect'), h('h1', {}, 'Beyond appearances.'), h('p', {}, 'One intentional introduction at a time.'),
    h('ol', { class: 'howsteps' }, [['You are introduced', 'One person at a time, chosen on values and intentions.'],
      ['You write love letters', 'Three questions each. No names, no photos.'],
      ['You each decide to meet', 'Separately. It only goes ahead if you both say yes.'],
      ['You meet in person', 'In a public place, with safety check-ins.'],
      ['You are unveiled', 'After a second yes from both of you.'],
      ['You grow together', 'Messages open, and your story is your own.']].map(([t, d]) => h('li', {}, h('div', {}, h('b', {}, t), h('p', {}, d))))),
    link('#/connect', 'Back to Connect'));
}

async function waitingPage({ me, profile }) {
  const [status, fb, notes] = await Promise.all([api('GET', '/v1/me/matching/status'), api('GET', '/v1/me/feedback'), api('GET', '/v1/me/notifications')]);
  const verifying = me.status === 'pending_verification';
  const justClosed = notes.notifications.find((n) => !n.read && n.kind === 'match_closed');
  const paused = status.paused;
  show(
    connectTabs('connect'),
    justClosed ? h('div', { class: 'closed-card', role: 'status' }, h('b', {}, 'Your last connection has closed.'), h('p', {}, 'Your heart is free for a new introduction.'),
      h('button', { class: 'inline', onclick: act(() => api('POST', '/v1/me/notifications/read')) }, 'Okay')) : null,
    h('h1', {}, 'Connect.'), h('p', {}, 'Something meaningful begins here.'),
    h('section', { class: 'hero connecthero', 'aria-label': 'Your matchmaking' },
      h('span', { class: 'eyebrow' }, verifying ? 'Verifying your identity' : paused ? 'Matchmaking paused' : 'Open to connections'),
      heart(false),
      h('h2', {}, verifying ? `Welcome, ${profile.firstName}.` : paused ? 'Take your time.' : 'We’re looking for someone for you.'),
      h('p', {}, verifying ? 'We are checking your identity. This keeps everyone safe and usually takes a day.'
        : paused ? 'Resume whenever you feel ready.' : 'We’ll tell you as soon as there’s someone who fits your intentions.'),
      h('a', { class: 'connectcta', href: '#/profile' }, 'My connection preferences')),
    h('button', { class: 'availability', role: 'switch', 'aria-checked': String(!paused), onclick: act(() => api('POST', paused ? '/v1/me/matching/resume' : '/v1/me/matching/pause'),
      { message: paused ? 'Matchmaking resumed.' : 'Matchmaking paused. Resume any time.' }) },
      h('span', {}, h('b', {}, 'Available to connect'), h('small', {}, paused ? 'Currently paused' : 'You are open to introductions')),
      h('span', { class: `switch${paused ? '' : ' on'}`, 'aria-hidden': 'true' }, h('i'))),
    h('h2', {}, 'Your connection space'),
    h('div', { class: 'grid' },
      tile('heart', 'My intentions', 'What I am looking for', '#/profile', 0),
      tile('portrait', 'Discovery profile', 'What makes me, me', '#/report', 2),
      tile('again', 'Second Chance', 'Past connections', '#/past', 3),
      tile('steps', 'How it works', 'The Unveiled journey', '#/how', 1)),
    fb.feedback.length ? h('section', {}, h('h2', {}, 'Kind words from a past introduction'),
      fb.feedback.map((f) => card(h('p', {}, f.message), f.note ? h('p', { class: 'letter' }, f.note) : null))) : null,
    havenLink(),
    pulseEntry());
}

const respondBy = (m) => (m.respondBy ? h('p', { class: 'muted center' }, `Please respond by ${when(m.respondBy)}.`) : null);
const THEMES = [['values', 'Core values'], ['futur', 'Your future'], ['communicat', 'Communication'], ['lifestyle', 'Lifestyle']];
const TOPICS = [['faith', 'Faith'], ['family', 'Family'], ['purpose', 'Purpose'], ['disagreement', 'Love & conflict'], ['money', 'Money']];
function whyMatched(m) {
  const themes = (m.introduction?.themes ?? []).join(' ').toLowerCase();
  const topics = (m.introduction?.suggestedTopics ?? []).join(' ').toLowerCase();
  const t = THEMES.filter(([k]) => themes.includes(k)).map(([, l]) => l);
  const s = TOPICS.filter(([k]) => topics.includes(k)).map(([, l]) => l);
  return [
    t.length ? card(h('b', {}, 'Why we introduced you'), h('div', { class: 'chips' }, t.map((x) => h('span', { class: 'pill' }, x)))) : null,
    s.length ? card(h('b', {}, 'Things to write about'), h('div', { class: 'chips' }, s.map((x) => h('span', { class: 'pill rose' }, x)))) : null,
  ];
}

async function partnerShared() {
  try {
    const d = await api('GET', '/v1/me/match/discovery');
    if (!d.available || !d.shared.length) return null;
    return h('section', {}, h('h2', {}, 'What they chose to share'),
      d.shared.map((x) => card(h('span', { class: 'eyebrow' }, x.room), h('p', {}, x.question), h('b', {}, x.answer))));
  } catch { return null; }
}

/** "No", "Not now" and "Decline" end the connection for both members straight away. No reason is needed. */
const declineButton = (label) => [
  h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/decision', { decision: 'no' }), { go: '#/closed' }) }, label),
  h('p', { class: 'muted center' }, `Choosing “${label}” closes the connection for you both. No reason needed.`),
];

// A short moment after saying yes to meeting. The search on screen lasts as long as the answer really takes to
// save, and the ending follows the server's reply: both said yes, or yours is in and theirs is still to come.
// A tap skips ahead once the answer is saved.
const YES_PHRASES = [
  'Your future could be one dinner away.',
  'Every love story starts with a yes.',
  'Something beautiful is beginning.',
  'Hearts first. Faces later.',
  'The best conversation of your life might be next.',
  'One table. Two hearts. Endless possibility.',
  'Brave hearts write the sweetest stories.',
  'Love is closer than you think.',
  'You just said yes to possibility.',
  'Tonight’s maybe could be tomorrow’s always.',
];
const WAITING_PHRASES = [
  'Every love story starts with a yes.',
  'Brave hearts write the sweetest stories.',
  'You just said yes to possibility.',
  'Hearts first. Faces later.',
];
let lastYesPhrase = '';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function yesMoment(save, next = render) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const phrase = h('p', { class: 'yes-phrase' });
  const status = h('p', { class: 'yes-ready' });
  const overlay = h('div', { class: `yes-moment${calm ? ' calm' : ''}` }, canvas,
    h('p', { class: 'yes-search' }, 'Saving your answer'), h('div', { class: 'yes-words', role: 'status' }, phrase, status));
  document.body.append(overlay);
  const theme = document.querySelector('meta[name="theme-color"]');
  theme?.setAttribute('content', '#2d0a3c');
  const scene = createScene(canvas);
  const start = performance.now();
  const now = () => (performance.now() - start) / 1000;
  let found = Infinity, both = false, frame = 0;
  const paint = () => { if (calm) scene.draw(found === Infinity ? 0.6 : 100, found === Infinity ? Infinity : 97.6, both); else scene.draw(now(), found, both); };
  // If a phone cannot keep up, draw fewer pixels rather than fewer frames.
  let last = 0, slow = 0, sharp = 2;
  const tick = (at = 0) => {
    if (last && at - last > 26) slow += 1;
    last = at;
    if (slow >= 5 && sharp > 1) { sharp = sharp > 1.5 ? 1.5 : 1; slow = 0; scene.resize(sharp); }
    paint(); frame = requestAnimationFrame(tick);
  };
  const resized = () => { scene.resize(); paint(); };
  addEventListener('resize', resized);
  if (calm) paint(); else tick();
  try {
    const saved = await save();
    both = saved?.stage === 'date_scheduling';
    const pool = (both ? YES_PHRASES : WAITING_PHRASES).filter((x) => x !== lastYesPhrase);
    lastYesPhrase = pool[Math.floor(Math.random() * pool.length)];
    const skip = new Promise((r) => overlay.addEventListener('pointerdown', r, { once: true }));
    found = calm ? 0 : foundAt(now());
    await Promise.race([skip, pause((found - now()) * 1000)]);
    overlay.style.setProperty('--words-in', `${meetAfter(both) + 0.2}s`);
    overlay.classList.add('found');
    phrase.textContent = lastYesPhrase;
    status.textContent = both ? 'You both said yes. Let’s find a time.' : 'Your yes is saved. Now it’s their turn.';
    if (calm) paint();
    await Promise.race([skip, pause(calm ? 2200 : (meetAfter(both) + 2.3) * 1000)]);
    await next(); // draw the next screen behind the moment, so the fade reveals it directly
    overlay.classList.add('leaving');
    await pause(calm ? 0 : 450);
  } finally {
    cancelAnimationFrame(frame);
    removeEventListener('resize', resized);
    overlay.remove();
    theme?.setAttribute('content', '#fdfaff');
  }
}

function decisionBlock(m, { title, sub, yes, no, celebrate = false }) {
  const d = m.decision;
  if (d?.own) {
    return [bigHeart(), h('h1', { class: 'center' }, 'One beautiful possibility.'),
      h('p', { class: 'center' }, 'You said yes. Your match is making their own choice.')];
  }
  return [bigHeart(), h('h1', { class: 'center' }, title), h('p', { class: 'center' }, sub),
    d?.otherInterested ? card(h('b', {}, 'Your match would like to meet you.'), h('p', {}, 'No pressure — only what feels right for you.')) : null,
    h('button', { class: 'primary rose', onclick: celebrate
      ? act(() => yesMoment(() => api('POST', '/v1/me/match/decision', { decision: 'yes' })), { then: async () => {} })
      : act(() => api('POST', '/v1/me/match/decision', { decision: 'yes' }), { message: 'Saved.' }) }, yes),
    declineButton(no),
    respondBy(m)];
}

const SUGGESTED = ['What does a meaningful relationship look like to you?', 'What value would you never compromise on?', 'What future would you like to build together?'];

function lettersHistory(m) {
  return h('details', {}, h('summary', {}, 'Your love letters'), h('ol', { class: 'plain-list' }, m.letters.map((l) => letterCard(l))));
}
function letterCard(l) {
  return h('li', { class: 'letter' },
    h('span', { class: 'from' }, l.from === 'you' ? `Your question ${l.number}` : `Their question ${l.number}`), l.question,
    l.answer ? h('div', { class: 'answer' }, h('span', { class: 'from' }, l.from === 'you' ? 'Their answer' : 'Your answer'), l.answer)
      : h('div', { class: 'answer waiting' }, l.from === 'you' ? 'Sealed and on its way…' : 'Waiting for your answer.'));
}

const STAGE_PAGES = {
  async offered(m) {
    if (m.decision?.own) return decisionBlock(m, {});
    return [h('span', { class: 'eyebrow center' }, 'A new connection'), bigHeart(),
      m.known ? h('h1', { class: 'center' }, `${m.known.firstName}, ${m.known.age}.`) : h('h1', { class: 'center' }, 'Someone worth knowing.'),
      h('p', { class: 'center' }, m.known ? 'You met in Pulse. Photos and the rest of their profile stay private until after your first date.'
        : 'Their name and photos stay private until after your first date.'),
      ...whyMatched(m),
      h('button', { class: 'primary rose', onclick: act(() => api('POST', '/v1/me/match/decision', { decision: 'yes' }), { message: 'Saved.' }) }, 'Accept introduction'),
      declineButton('Not now'),
      respondBy(m)];
  },

  async love_letters(m) {
    const mine = m.letters.filter((l) => l.from === 'you');
    const theirs = m.letters.filter((l) => l.from === 'them');
    const owed = theirs.find((l) => !l.answer);
    const waiting = mine.find((l) => !l.answer);
    // A sealed envelope for each new letter: an answer to your question, or a new question for you.
    const arrivals = mine.filter((l) => l.answer).length + theirs.length;
    const seenKey = `seen:${m.introduction?.themes?.join('|') ?? ''}:${m.letters[0]?.question ?? ''}`;
    const seen = Number(store.get(seenKey) ?? 0);
    if (arrivals > seen) {
      return Object.assign([h('h1', { class: 'center' }, 'They wrote back.'),
        h('button', { class: 'envelope', 'aria-label': 'Open letter', onclick: () => { store.set(seenKey, String(arrivals)); render(); } }, h('span', { class: 'seal', 'aria-hidden': 'true' }, drawn('heart'))),
        h('p', { class: 'center' }, 'Tap to open your letter.')], { moment: true });
    }
    const round = Math.min(3, Math.max(mine.length, theirs.length) + (waiting || owed ? 0 : 1));
    const out = [h('span', { class: 'eyebrow' }, `Love letters · ${Math.min(round, 3)} of 3`), progress(Math.min(mine.filter((l) => l.answer).length, theirs.filter((l) => l.answer).length))];
    if (owed) {
      out.push(h('h1', {}, 'Now it’s your turn.'), h('div', { class: 'letter' }, h('span', { class: 'from' }, `Their question ${owed.number}`), owed.question),
        h('form', { onsubmit: act(async (ev) => { await api('POST', '/v1/me/match/answers', { answer: formData(ev.target).answer }); clearDraft('answer'); }, { message: 'Your answer is sealed and sent.' }) },
          h('label', { for: 'ans' }, 'Your answer'),
          draftArea('answer', { id: 'ans', name: 'answer', required: true, maxlength: 1500, placeholder: 'Write your answer…' }),
          h('button', { type: 'submit', class: 'primary' }, 'Seal and send my answer')));
    } else if (mine.length < 3 && !waiting) {
      const n = mine.length;
      const area = draftArea('question', { id: 'q', name: 'question', required: true, maxlength: 500, placeholder: 'Write your question…' });
      out.push(h('h1', {}, 'Ask from the heart.'),
        card(h('p', {}, SUGGESTED[n]), h('button', { type: 'button', class: 'inline', onclick: () => { area.value = SUGGESTED[n]; store.set('draft:question', SUGGESTED[n]); area.focus(); } }, 'Use this question')),
        h('form', { onsubmit: act(async (ev) => { await api('POST', '/v1/me/match/questions', { question: formData(ev.target).question }); clearDraft('question'); }, { message: 'Your question is sealed and sent.' }) },
          h('label', { for: 'q' }, `Your question ${n + 1} of 3`), area,
          h('button', { type: 'submit', class: 'primary' }, 'Seal and send')));
    } else if (waiting) {
      out.push(bigHeart(false), h('h1', { class: 'center' }, 'Your letter is on its way.'), h('p', { class: 'center' }, 'We will let you know when they write back.'));
    } else {
      out.push(bigHeart(), h('h1', { class: 'center' }, 'Three questions. Two hearts.'), h('p', { class: 'center' }, 'All six letters are answered. Next, you will each decide whether to meet.'));
    }
    if (m.letters.length) out.push(h('h2', {}, 'Your letters'), h('ol', { class: 'plain-list', 'aria-label': 'Your letters' }, m.letters.map(letterCard)));
    if (owed || (mine.length < 3 && !waiting)) out.push(respondBy(m));
    return out;
  },

  async first_date_decision(m) {
    return decisionBlock(m, { title: 'Shall we meet?', sub: 'Would you like to meet in person? Decide freely.', yes: 'Yes, I would love to', no: 'Not this time', celebrate: true });
  },

  async date_scheduling(m) {
    const d = m.date;
    const out = [h('span', { class: `eyebrow${d.availabilityShared ? ' center' : ''}` }, 'The blind date')];
    if (!d.availabilityShared) {
      let activity = 'open';
      const ACTS = [['coffee', 'Coffee & conversation'], ['dinner', 'Dinner for two'], ['picnic', 'Daytime picnic'], ['museum', 'Art gallery visit'], ['lunch', 'Lunch'], ['open', 'Happy with anything']];
      const opts = ACTS.map(([v, l]) => h('button', { type: 'button', class: 'option', 'aria-pressed': String(v === activity), onclick: (e) => {
        activity = v; opts.forEach((o) => o.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true');
      } }, l));
      out.push(h('h1', {}, 'Make time for love.'),
        h('p', {}, 'EverVow arranges a public place and time. Your match never sees your availability.'),
        h('form', { onsubmit: act(async (ev) => {
          const f = formData(ev.target);
          const windows = [1, 2, 3].filter((i) => f[`start${i}`] && f[`end${i}`])
            .map((i) => ({ start: new Date(f[`start${i}`]).toISOString(), end: new Date(f[`end${i}`]).toISOString() }));
          await api('POST', '/v1/me/match/availability', { windows, budget: f.budget, generalArea: f.area, preferredActivity: activity, accessibilityNeeds: f.access || undefined, dietaryNeeds: f.diet || undefined });
        }, { message: 'Thank you. EverVow will find a time that suits you both.' }) },
          h('h2', {}, 'What would you enjoy?'), h('div', { role: 'group', 'aria-label': 'Activity' }, opts),
          h('h2', {}, 'When are you free?'),
          [1, 2, 3].map((i) => h('div', { class: 'row' },
            h('div', {}, h('label', { for: `s${i}` }, `From${i > 1 ? ' (optional)' : ''}`), h('input', { id: `s${i}`, name: `start${i}`, type: 'datetime-local', required: i === 1 })),
            h('div', {}, h('label', { for: `e${i}` }, 'Until'), h('input', { id: `e${i}`, name: `end${i}`, type: 'datetime-local', required: i === 1 })))),
          h('label', { for: 'b' }, 'Budget'),
          h('select', { id: 'b', name: 'budget' }, h('option', { value: 'low' }, 'Budget-friendly'), h('option', { value: 'medium', selected: true }, 'Moderate'), h('option', { value: 'high' }, 'Special occasion')),
          h('label', { for: 'ar' }, 'General area', h('span', { class: 'hint' }, 'A neighbourhood, not your address.')),
          h('input', { id: 'ar', name: 'area', type: 'text', required: true, maxlength: 80 }),
          h('label', { for: 'acc' }, 'Accessibility needs (optional)', h('span', { class: 'hint' }, 'Shared only with the EverVow scheduler.')),
          h('input', { id: 'acc', name: 'access', type: 'text', maxlength: 300 }),
          h('label', { for: 'diet' }, 'Dietary requirements (optional)'),
          h('input', { id: 'diet', name: 'diet', type: 'text', maxlength: 300 }),
          h('button', { type: 'submit', class: 'primary' }, 'Share my availability')));
    } else if (!d.plan || d.plan.status !== 'proposed') {
      out.push(bigHeart(false), h('h1', { class: 'center' }, 'Something special is being planned.'), h('p', { class: 'center' }, 'EverVow is arranging a public place and time that suit you both.'));
    } else {
      out.push(h('h1', {}, 'Your date is ready to confirm.'), planCard(d.plan));
      if (d.yourResponse === 'confirm') out.push(h('p', { class: 'center' }, 'You have confirmed. Waiting for your match to confirm too.'));
      else out.push(
        h('button', { class: 'primary rose', onclick: act(() => api('POST', '/v1/me/match/date-response', { response: 'confirm' }), { message: 'Confirmed.' }) }, 'Confirm this date'),
        h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/date-response', { response: 'cannot_attend' }), { message: 'EverVow will suggest another time.' }) }, 'I cannot make this'));
    }
    // A deadline is only shown to someone who still has something to do.
    if (!d.availabilityShared || (d.plan?.status === 'proposed' && d.yourResponse !== 'confirm')) out.push(respondBy(m));
    return out;
  },

  async date_scheduled(m) {
    const d = m.date;
    await loadToday();
    const DATE_PROMPTS = today?.datePrompts?.length ? today.datePrompts : DEFAULT_DATE_PROMPTS;
    return [
      h('span', { class: 'eyebrow' }, 'Your date is confirmed'), h('h1', {}, 'Your first date awaits.'), planCard(d.plan),
      card(h('h2', { class: 'center' }, 'Your meeting words'), h('p', { class: 'center' }, 'Say them to each other when you meet.'),
        h('p', { class: 'words', 'aria-label': `Your words: ${d.yourMeetingCode}` }, titleCase(d.yourMeetingCode)),
        d.meetingCodes.youConfirmedTheirs ? h('p', { class: 'center' }, h('span', { class: 'pill ok' }, 'You heard their words'))
          : h('form', { onsubmit: act(async (ev) => {
            const r = await api('POST', '/v1/me/match/meeting-code', { code: formData(ev.target).code });
            toast(r.confirmed ? 'Their words match. Enjoy your evening.' : r.message);
          }) },
            h('label', { for: 'mc' }, 'Their words'),
            h('input', { id: 'mc', name: 'code', type: 'text', required: true, maxlength: 30, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' }),
            h('button', { type: 'submit', class: 'primary' }, 'Check their words')),
        d.meetingCodes.theyConfirmedYours ? h('p', { class: 'center' }, h('span', { class: 'pill ok' }, 'They heard your words')) : null),
      card(h('span', { class: 'eyebrow' }, 'A question for two'), h('h2', { id: 'q42' }, DATE_PROMPTS[0]),
        h('button', { type: 'button', class: 'inline', onclick: (e) => { const el = document.getElementById('q42'); el.textContent = DATE_PROMPTS[(DATE_PROMPTS.indexOf(el.textContent) + 1) % DATE_PROMPTS.length]; e.currentTarget.blur(); } }, 'Another question')),
      h('h2', {}, 'Check in privately'),
      h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/check-in', { kind: 'arrived' }), { message: 'Arrival noted.' }) }, 'I arrived safely'),
      h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/check-in', { kind: 'mid_date_ok' }), { message: 'Thanks for checking in.' }) }, 'All is well'),
      h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/check-in', { kind: 'safe' }), { message: 'Glad you are home safe.' }) }, 'I am home safe'),
      h('button', { class: 'primary alarm', onclick: act(async () => {
        const r = await api('POST', '/v1/me/match/check-in', { kind: 'emergency' });
        alertBox(r.guidance);
      }, { then: async () => {} }) }, 'I need help now'),
      h('div', { id: 'guidance', role: 'alert' }, ...guidanceNodes()),
      testSafety() ?? h('p', { class: 'muted center' }, 'Not confirmed safe within an hour of the end? We will check on you.'),
      h('button', { class: 'ghost', onclick: act(() => api('POST', '/v1/me/match/date-cancel'), { message: 'Date cancelled. EverVow will suggest another time.' }) }, 'Cancel and reschedule'),
    ];
  },

  async post_date_decision(m) {
    if (!m.decision?.own) {
      const reflected = store.get(`reflected:${m.letters?.[0]?.question ?? ""}:${m.introduction?.themes?.join("|") ?? ""}`);
      if (!reflected) return dateReflection(m);
    }
    return decisionBlock(m, { title: 'Would you meet them again?', sub: 'Answer alone, in your own time. Only a mutual yes unveils you to each other.', yes: 'Yes, I would', no: 'No, not this time' });
  },

  async unveiled(m) {
    const p = await api('GET', '/v1/me/match/profile');
    return [bigHeart(), h('h1', { class: 'center' }, 'They chose you too.'), h('p', { class: 'center' }, 'Two independent decisions. One beautiful mutual yes.'),
      partnerProfile(p),
      link('#/messages', 'Send a message', 'primary rose'),
      h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/relationship-mode'), { message: 'Saved. If they choose it too, introductions pause for you both.' }) }, 'Pause introductions and see where this goes')];
  },

  async relationship() {
    const [p, prompts, ms] = await Promise.all([api('GET', '/v1/me/match/profile'), api('GET', '/v1/me/match/prompts'), api('GET', '/v1/me/milestones')]);
    const KINDS = { exclusive: 'Our relationship', engaged: 'Our engagement', married: 'Our wedding', anniversary: 'An anniversary', other: 'A special moment' };
    return [
      h('span', { class: 'eyebrow' }, 'Relationship mode'), h('h1', {}, 'Growing together.'), partnerProfile(p),
      link('#/messages', 'Messages', 'primary rose'),
      h('h2', {}, 'Something to talk about'), prompts.prompts.map((x) => card(h('p', {}, x))),
      h('h2', {}, 'Ever After'),
      ms.milestones.length ? ms.milestones.map((x) => card(h('b', {}, KINDS[x.kind] ?? titleCase(x.kind)),
        h('p', {}, new Date(`${x.occurredOn}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), x.note ? ` · ${x.note}` : ''),
        x.confirmed ? h('span', { class: 'pill ok' }, 'Confirmed by you both') : x.proposedByYou ? h('span', { class: 'pill' }, 'Waiting for your partner')
          : h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/me/milestones/${x.id}/confirm`), { message: 'Milestone confirmed.' }) }, 'Confirm'))) : h('p', {}, 'Record a milestone. Your partner confirms each one.'),
      h('form', { onsubmit: act((ev) => { const f = formData(ev.target); return api('POST', '/v1/me/milestones', { kind: f.kind, occurredOn: f.on, note: f.note || undefined }); }, { message: 'Added. Your partner will be asked to confirm.' }) },
        h('div', { class: 'row' },
          h('div', {}, h('label', { for: 'mk' }, 'Milestone'), h('select', { id: 'mk', name: 'kind' }, Object.entries(KINDS).map(([k, l]) => h('option', { value: k }, l)))),
          h('div', {}, h('label', { for: 'mo' }, 'Date'), h('input', { id: 'mo', name: 'on', type: 'date', required: true }))),
        h('label', { for: 'mn' }, 'Note (optional)'), h('input', { id: 'mn', name: 'note', type: 'text', maxlength: 500 }),
        h('button', { type: 'submit', class: 'secondary' }, 'Add milestone')),
      h('h2', {}, 'EverVow Weddings and your story'),
      h('p', {}, 'Nothing is shared unless you both agree, and either of you can change your mind at any time.'),
      h('button', { class: 'secondary', onclick: act(async () => { const r = await api('PUT', '/v1/me/match/weddings', { consent: true }); toast(r.status === 'referred' ? 'EverVow Weddings will be in touch by email.' : 'Saved. We will share your details once your partner agrees too.'); }) }, 'Ask EverVow Weddings to contact us'),
      h('button', { class: 'secondary', onclick: act(async () => { const r = await api('PUT', '/v1/me/match/story-consent', { consent: true }); toast(r.bothConsented ? 'Thank you for letting us share your story.' : 'Saved. We will only share it if your partner agrees too.'); }) }, 'Let EverVow share our story'),
      h('button', { class: 'ghost', onclick: act(async () => { await api('PUT', '/v1/me/match/weddings', { consent: false }); await api('PUT', '/v1/me/match/story-consent', { consent: false }); }, { message: 'Your consent has been withdrawn.' }) }, 'Withdraw my consent'),
      h('p', { class: 'center' }, h('a', { href: 'https://evervowweddings.com/', target: '_blank', rel: 'noopener' }, 'Visit EverVow Weddings')),
    ];
  },
};

const DEFAULT_DATE_PROMPTS = ['What are you looking forward to this year?', 'What is one of your happiest memories?', 'What would your ideal Sunday look like?', 'Who has shaped you the most?'];

function planCard(p) {
  return card(h('b', {}, `${titleCase(p.activity)} at ${p.venue}`),
    h('dl', { class: 'facts' },
      h('dt', {}, 'When'), h('dd', {}, `${when(p.startsAt)} – ${new Date(p.endsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`),
      h('dt', {}, 'Where'), h('dd', {}, p.address),
      h('dt', {}, 'Ask for'), h('dd', {}, p.bookingName)),
    h('p', { class: 'muted' }, 'Meet in public, arrange your own way there and back, and tell someone you trust. You can leave at any time.'));
}

function partnerProfile(p) {
  const facts = [p.city, p.intent === 'marriage' ? 'Marriage' : 'Long-term',
    ...Object.entries(p.attributes).map(([k, v]) => (k === 'wants_children' ? ({ yes: 'Wants children', no: 'No children', open: 'Open to children' }[v] ?? titleCase(v)) : titleCase(v)))];
  return [h('section', { class: 'profile ruby', 'aria-label': `${p.firstName}'s profile` },
    h('div', { class: 'avatar', 'aria-hidden': 'true' }, p.firstName[0]), h('h1', {}, `${p.firstName}, ${p.age}`), h('p', {}, facts.join(' · '))),
  p.about ? card(h('b', {}, `About ${p.firstName}`), h('p', {}, p.about)) : null,
  h('p', { class: 'muted center' }, p.note)];
}

async function dateReflection(m) {
  let rating = null;
  const RATINGS = ['Comfortable and connected', 'Pleasant, but unsure', 'No connection', 'Uncomfortable'];
  const opts = RATINGS.map((r) => h('button', { type: 'button', class: 'option', 'aria-pressed': 'false', onclick: (e) => {
    rating = r; opts.forEach((o) => o.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true');
  } }, r));
  return [h('h1', {}, 'How did it feel?'), h('p', {}, 'Private to you. Nothing here is shared.'),
    h('div', { role: 'group', 'aria-label': 'How the date felt' }, opts),
    h('form', { onsubmit: act(async (ev) => {
      const note = formData(ev.target).note?.trim();
      if (rating || note) await api('POST', '/v1/me/writings', { kind: 'date_reflection', prompt: rating ?? undefined, body: [rating, note].filter(Boolean).join(' — ') });
      store.set(`reflected:${m.letters?.[0]?.question ?? ""}:${m.introduction?.themes?.join("|") ?? ""}`, '1');
    }) },
      h('label', { for: 'note' }, 'Anything you want to remember (optional)'),
      h('textarea', { id: 'note', name: 'note', maxlength: 2000 }),
      h('button', { type: 'submit', class: 'primary' }, 'Continue to my decision')),
    h('a', { class: 'ghost', href: '#/safety' }, 'Something felt wrong — report it')];
}

let emergencyGuidance = null;
/** In a test version there is no safety team on duty, so the app must never suggest there is. */
const testSafety = () => (appConfig?.staging ? h('div', { class: 'card warm', role: 'note' }, h('b', {}, 'This is a test version.'),
  h('p', {}, 'No dates are arranged and no safety team is on duty. If you are ever in danger, call your local emergency number.')) : null);
const guidanceNodes = () => (emergencyGuidance ? [h('p', { class: 'error' }, emergencyGuidance), h('p', {}, appConfig?.staging ? 'This is a test version: nobody at EverVow has been alerted.' : 'EverVow’s safety team has been alerted.')] : []);
function alertBox(text) {
  emergencyGuidance = text;
  document.getElementById('guidance')?.replaceChildren(...guidanceNodes());
}

const leaveLink = (m) => h('p', { class: 'center' }, h('a', { class: 'inline', href: '#/leave' }, ['unveiled', 'relationship'].includes(m.stage) ? 'End or report this connection' : 'Leave or report this match'));

async function leavePage({ match }) {
  if (!match) return navigate('#/connect');
  const unveiled = ['unveiled', 'relationship'].includes(match.stage);
  show(back('#/connect'), h('h1', {}, 'Close with kindness.'),
    h('p', {}, 'You can leave at any stage without giving a reason. Afterwards you can share a kind, optional reason — our team reviews it before it is passed on.'),
    unveiled
      ? confirmTap('primary', 'End this connection', 'Tap again to end it for you both', act(() => api('POST', '/v1/me/match/end'), { message: 'Your connection has ended.', go: '#/past' }))
      : confirmTap('primary', 'Leave privately', 'Tap again to leave', act(() => api('POST', '/v1/me/match/withdraw'), { message: 'You have left this match.', go: '#/past' })),
    confirmTap('secondary', 'Block', 'Tap again to block for good', act(() => api('POST', '/v1/me/block'), { message: 'Blocked. You will never be matched again.', go: '#/' })),
    link('#/safety', 'Report a safety concern', 'secondary'),
    havenLink());
}

async function messagesPage({ match }) {
  if (!match || !['unveiled', 'relationship'].includes(match.stage)) {
    return show(back('#/connect'), h('h1', {}, 'Messages open after the unveiling.'), h('p', {}, 'Until then, love letters keep things thoughtful and safe.'), link('#/connect', match ? 'Return to your connection' : 'Back to Home'));
  }
  const [{ messages }, p] = await Promise.all([api('GET', '/v1/me/match/messages'), api('GET', '/v1/me/match/profile')]);
  show(back('#/connect'), h('h1', {}, `${p.firstName}.`),
    messages.length ? h('div', { role: 'log', 'aria-label': 'Messages' }, messages.map((x) => h('div', { class: `bubble${x.from === 'you' ? ' mine' : ''}` }, x.body,
      h('small', {}, when(x.sentAt))))) : h('p', {}, 'Say hello. Share contact details only if you both want to.'),
    h('form', { onsubmit: act(async (ev) => { await api('POST', '/v1/me/match/messages', { body: formData(ev.target).body }); clearDraft('message'); }) },
      h('label', { for: 'msg' }, 'Your message'),
      draftArea('message', { id: 'msg', name: 'body', required: true, maxlength: 2000, placeholder: 'Write a message…' }),
      h('button', { type: 'submit', class: 'primary rose' }, 'Send')));
}

// ---------- explore ----------

async function explorePage() {
  await loadToday();
  show(h('h1', {}, 'Discover. Reflect. Grow.'), h('p', {}, 'Get to know the person you bring to love.'),
    h('a', { class: 'daily', href: '#/reflection' }, h('span', { class: 'eyebrow' }, 'Your daily discovery · 2 min'), h('h2', {}, dailyPrompt()), h('small', {}, 'Discover yourself →')),
    h('h2', {}, 'Explore your world'),
    h('div', { class: 'grid' }, exploreTiles()),
    h('h2', {}, 'Care for yourself'), havenLink(),
    line('chat', 'Conversation Room', 'Share your perspective', '#/poll'),
    line('portrait', 'My Portrait', 'Your evolving reflections', '#/report'),
    line('book', 'Unveiled Stories', 'Real stories, with consent', '#/stories'));
}

// ---------- Discovery Rooms, sessions and My Portrait ----------
// Sessions are suggested at ten questions but any number is fine; answers save one by one and resume on any device.
// Nothing here is a score or a diagnosis, and none of it is used to decide who you are matched with.

const ROOM_ICONS = { emotional: 'waves', ready: 'heart', communication: 'chat', values: 'star', affection: 'flower', future: 'home', conflict: 'scales', money: 'coins' };
const disclaimerNote = (text) => h('details', { class: 'disclaimer' }, h('summary', {}, 'About Discovery and insights'), h('p', {}, text));
const crisisCard = () => h('div', { class: 'card warm', role: 'note' }, h('b', {}, 'You don’t have to carry this alone.'),
  h('p', {}, 'What you wrote stays private. It won’t appear in your portrait or be shared with anyone. If you are in danger or thinking about harming yourself, please contact local emergency services or a crisis line now.'),
  h('a', { class: 'primary', href: '#/help' }, 'Find support now'));

async function roomsPage() {
  const d = await api('GET', '/v1/me/discovery');
  const open = new Map(d.openSessions.map((o) => [o.room, o]));
  const consent = h('button', { class: 'availability', role: 'switch', 'aria-checked': String(d.consent.ai),
    onclick: act(() => api('PUT', '/v1/me/discovery/consent', { ai: !d.consent.ai }),
      { message: d.consent.ai ? 'Adaptive questions turned off. Reviewed questions continue as normal.' : 'Adaptive questions turned on. You can turn this off any time.' }) },
    h('span', {}, h('b', {}, 'Adaptive questions'), h('small', {}, d.consent.ai ? 'On — new questions can be created for you' : 'Off — reviewed questions only')),
    h('span', { class: `switch${d.consent.ai ? ' on' : ''}`, 'aria-hidden': 'true' }, h('i')));
  show(back('#/explore'), h('h1', {}, 'Discover yourself.'),
    h('p', {}, 'Eight rooms. A suggested session is ten questions, but one is enough. Skip anything; your answers are saved as you go.'),
    disclaimerNote(d.disclaimer),
    h('div', { class: 'grid' }, d.rooms.map((r, i) => {
      const o = open.get(r.id);
      const sub = o ? `In progress · ${o.answered} answered` : r.fresh ? (r.answered ? `${r.answered} explored · ${r.fresh} new` : `${r.fresh} questions`) : `${r.answered} explored · all caught up`;
      return tile(ROOM_ICONS[r.id] ?? 'compass', r.name, sub, `#/room/${r.id}`, i);
    })),
    link('#/room/all', 'A mix from every room', 'secondary'),
    h('h2', {}, 'Your choices'),
    consent,
    h('details', { class: 'card plain' }, h('summary', {}, 'How adaptive questions use your data'),
      h('p', {}, 'When the reviewed questions in a room run low, Unveiled can ask an AI service to suggest new ones. It receives only the room, its topics and up to five of your recent multiple-choice answers — never your written notes, Haven, letters, name, contact details or anything about your matches.'),
      h('p', {}, 'Every suggestion is checked for safety, sensitive topics and repeats before you see it. If nothing safe and new is available, we tell you rather than repeat old questions. Turning this off withdraws questions created for you that nobody has reviewed yet.')),
    line('portrait', 'My Portrait', `${d.totalAnswered} reflection${d.totalAnswered === 1 ? '' : 's'} so far`, '#/report'),
    line('pencil', 'Review my answers', 'Change or remove any answer', '#/history'));
}

const sessionState = { last: null, support: false };
async function roomPage(_c, roomId) {
  if (!roomId) return navigate('#/rooms');
  let s;
  try { s = await api('POST', '/v1/me/discovery/sessions', { room: roomId }); } catch (e) { if (e.status === 422) return navigate('#/rooms'); throw e; }
  drawSession(s);
}

function drawSession(s) {
  const last = sessionState.last;
  const support = sessionState.support;
  sessionState.last = null; sessionState.support = false;
  const head = [back('#/rooms', 'Rooms'), h('span', { class: 'eyebrow' }, `${s.roomName} · ${s.answered} answered${s.target ? ` · suggested ${s.target}` : ''}`),
    progress(Math.min(s.answered, s.target), s.target)];
  const lastCard = last ? h('div', { class: 'card insight', role: 'status' }, h('span', { class: 'eyebrow' }, 'A small reflection'),
    last.choice ? h('p', {}, h('b', {}, `You chose “${last.choice}”. `)) : null, h('p', {}, last.insight),
    h('small', {}, 'Based only on this answer. A reflection, not an assessment.')) : null;
  const finish = h('button', { class: 'ghost', onclick: act(() => api('POST', `/v1/me/discovery/sessions/${s.id}/end`), { message: 'Saved. Come back any time.', go: '#/report' }) }, 'Finish for now');
  if (!s.question) {
    return show(head, support ? crisisCard() : lastCard,
      h('h1', {}, s.suggestedComplete ? 'A lovely session.' : 'That’s all for now.'),
      h('p', {}, s.notice ?? 'You have answered every question available here.'),
      link('#/report', 'See My Portrait'), link('#/rooms', 'Another room', 'secondary'), finish);
  }
  const q = s.question;
  let choice = -1;
  const err = h('p', { class: 'error', role: 'alert' });
  const opts = q.choices.map((c, i) => h('button', { type: 'button', class: 'option', 'aria-pressed': 'false', onclick: (e) => {
    choice = i; opts.forEach((o) => o.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); err.textContent = '';
  } }, c));
  const note = q.allowNote ? h('textarea', { id: 'dnote', rows: q.noteRequired ? 4 : 2, maxlength: 1000,
    placeholder: q.qtype === 'exercise' ? 'Try it, then note what you noticed (optional)' : q.noteRequired ? 'A few words is plenty' : 'Add a few words if you like (optional)',
    'aria-label': q.noteRequired ? 'Your answer' : 'Optional note' }) : null;
  const kind = { prompt: 'A new question', followup: 'Following on from your answer', scenario: 'A practical scenario', reflection: 'A deeper reflection', exercise: 'A small exercise' }[q.qtype] ?? 'A question';
  show(head, support ? crisisCard() : lastCard,
    s.suggestedComplete ? h('p', { class: 'muted' }, `You have reached the suggested ${s.target}. Keep going as long as you like.`) : null,
    h('span', { class: 'eyebrow' }, kind),
    h('div', { class: 'card question' }, h('h1', {}, q.text)),
    opts.length ? h('div', { role: 'group', 'aria-label': 'Answers' }, opts) : null,
    note, err,
    h('button', { class: 'primary', onclick: (ev) => {
      const text = note?.value.trim() ?? '';
      if (choice < 0 && !text) { err.textContent = opts.length ? 'Choose an answer, write a few words, or skip.' : 'Write a few words, or skip.'; return; }
      return act(async () => {
        const r = await api('POST', `/v1/me/discovery/sessions/${s.id}/answer`, { key: q.key, choice: choice < 0 ? null : choice, ...(text ? { note: text } : {}) });
        sessionState.last = r.insight ? { insight: r.insight, choice: r.choice } : null;
        sessionState.support = r.support;
        drawSession(r.next);
      })(ev);
    } }, 'Save my answer'),
    h('button', { class: 'secondary', onclick: act(async () => drawSession(await api('POST', `/v1/me/discovery/sessions/${s.id}/skip`, { key: q.key }))) }, 'Skip this one'),
    finish,
    h('p', { class: 'muted center' }, 'Skipping has no effect on anything. Your answers are private unless you choose to share them.'));
}

const BASIS = { self_report: 'In your own words', tentative: 'A tentative reading — it may not fit' };
const ROOM_SHORT = { emotional: 'Emotional', ready: 'Ready', communication: 'Communication', values: 'Values', affection: 'Affection', future: 'Future', conflict: 'Conflict', money: 'Money' };
async function reportPage(_c, sub, arg) {
  const versionView = sub === 'v' && /^\d+$/.test(arg ?? '');
  const data = versionView ? await api('GET', `/v1/me/portrait/versions/${arg}`) : await api('GET', '/v1/me/portrait');
  const p = data.portrait;
  const fb = (i) => h('div', { class: 'feedback', role: 'group', 'aria-label': 'Does this fit you?' },
    [['fits', 'Fits me'], ['partly', 'Partly'], ['not_quite', 'Not quite']].map(([v, label]) => h('button', { class: 'chip', 'aria-pressed': String(i.feedback === v),
      onclick: act(() => api('PUT', '/v1/me/portrait/feedback', { insightKey: i.key, verdict: v }),
        { message: v === 'not_quite' ? 'Thanks. This will be left out of your portrait.' : 'Thanks for telling us.' }) }, label)));
  const insight = (i) => h('div', { class: `insightrow ${i.basis}` },
    h('small', { class: 'basis' }, BASIS[i.basis]), h('p', {}, i.text),
    h('details', {}, h('summary', {}, 'Why am I seeing this?'),
      i.evidence.map((e) => h('p', { class: 'evidence' }, h('small', {}, e.question), h('br'), h('b', {}, e.answer))),
      h('a', { class: 'inline', href: '#/history' }, 'Change these answers')),
    versionView ? null : fb(i));
  const roomCounts = Object.entries(p.byRoom).map(([r, n]) => h('span', { class: `pill${n ? '' : ' empty'}` }, `${ROOM_SHORT[r] ?? r} ${n}`));
  const sections = p.sections.filter((s) => s.insights.length || s.gap).map((s) => h('section', { class: 'card portrait' }, h('h2', {}, s.title),
    s.insights.length ? s.insights.map(insight) : null, s.gap ? h('p', { class: 'muted' }, s.gap) : null));
  show(back(versionView ? '#/report' : '#/explore'),
    h('section', { class: 'profile' }, h('div', { class: 'avatar', 'aria-hidden': 'true' }, drawn('portrait')), h('h1', {}, versionView ? `My Portrait · version ${data.version}` : 'My Portrait.'),
      h('p', {}, `${p.answerCount} reflection${p.answerCount === 1 ? '' : 's'} · ${p.roomsCovered} of 8 rooms`),
      data.createdAt ? h('small', {}, `Last updated ${when(data.createdAt)}`) : null),
    disclaimerNote(p.disclaimer),
    p.answerCount === 0 ? card(h('p', {}, 'Your portrait begins with your first answer. There is no minimum.'), link('#/rooms', 'Start discovering')) : [
      h('div', { class: 'chips', 'aria-label': 'Reflections by room' }, roomCounts),
      p.milestone.reached ? h('p', { class: 'muted' }, `You have reached ${p.milestone.reached} reflections${p.milestone.next ? ` — next milestone ${p.milestone.next}` : ''}. Milestones mark your effort, not a score.`) : null,
      p.changes && (p.changes.added.length || p.changes.removed.length) ? card(h('b', {}, 'What changed since last time'),
        p.changes.added.length ? h('p', {}, `New: ${p.changes.added.length} insight${p.changes.added.length === 1 ? '' : 's'}.`) : null,
        p.changes.removed.length ? h('p', {}, `No longer shown: ${p.changes.removed.length}.`) : null) : null,
      sections,
      p.tensions.length ? h('section', { class: 'card portrait' }, h('h2', {}, 'Things that pull in different directions'),
        h('p', { class: 'muted' }, 'People are rarely one thing. These are worth noticing, not resolving.'), p.tensions.map(insight)) : null,
      card(h('b', {}, 'For you'), h('p', {}, p.encouragement)),
    ],
    versionView ? null : [
      p.answerCount === 0 ? null : link('#/rooms', 'Continue discovering'),
      p.answerCount === 0 ? null : h('button', { class: 'secondary', onclick: act(async () => toast((await api('POST', '/v1/me/portrait/regenerate', {})).message)) }, 'Refresh my portrait'),
      data.versions?.length > 1 ? h('details', { class: 'card plain' }, h('summary', {}, `Earlier versions (${data.versions.length})`),
        data.versions.map((v) => h('p', {}, h('a', { class: 'inline', href: `#/report/v/${v.version}` }, `Version ${v.version}`), ` · ${v.answers} reflections · ${when(v.createdAt)}`))) : null,
      p.answerCount === 0 ? null : line('sliders', 'Choose what to share', 'Item by item, with one connection', '#/sharing'),
      p.answerCount === 0 ? null : line('pencil', 'Review my answers', 'Change or remove any answer', '#/history'),
      p.answerCount === 0 && !(data.versions?.length > 1) ? null : confirmTap('ghost', 'Delete portrait history', 'Tap again to delete', act(() => api('DELETE', '/v1/me/portrait'), { message: 'Portrait history deleted. Your answers are kept.' })),
    ],
    h('p', { class: 'muted' }, 'Private to you. Never used to decide who you are matched with.'));
}

async function historyPage() {
  const { answers } = await api('GET', '/v1/me/discovery/history');
  const row = (a) => {
    const sel = h('select', { 'aria-label': `Change your answer to: ${a.question}` },
      a.choices.length ? a.choices.map((c, i) => h('option', { value: String(i), selected: a.choice === i }, c)) : null,
      h('option', { value: '', selected: a.choice === null }, a.choices.length ? 'No option — keep my note' : 'Written answer'));
    const note = h('textarea', { rows: 2, maxlength: 1000, 'aria-label': 'Your note' }, a.note ?? '');
    return card(h('span', { class: 'eyebrow' }, a.roomName), h('p', {}, h('b', {}, a.question)),
      a.private ? h('p', { class: 'muted' }, 'Kept private and out of your portrait.') : null,
      a.choices.length ? sel : null, note,
      h('div', { class: 'actions' },
        h('button', { class: 'pulsemini', onclick: act(() => api('PUT', `/v1/me/discovery/answers/${a.key}`,
          { choice: sel.value === '' || !a.choices.length ? null : Number(sel.value), note: note.value }), { message: 'Answer updated.' }) }, 'Save change'),
        h('button', { class: 'inline', onclick: act(() => api('DELETE', `/v1/me/discovery/answers/${a.key}`), { message: 'Answer removed.' }) }, 'Remove')));
  };
  show(back('#/report', 'My Portrait'), h('h1', {}, 'Your answers.'),
    h('p', {}, 'Change or remove anything. Your portrait updates the next time you open it. Removed questions are never offered again automatically.'),
    answers.length ? answers.map(row) : card(h('p', {}, 'You haven’t answered any questions yet. One is enough to begin.'), link('#/rooms', 'Start discovering')),
    answers.length ? confirmTap('ghost', 'Clear all my Discovery answers', 'Tap again to clear every answer', act(() => api('DELETE', '/v1/me/discovery'), { message: 'All Discovery answers cleared.', go: '#/rooms' })) : null);
}

async function sharingPage() {
  const d = await api('GET', '/v1/me/discovery/sharing');
  if (!d.canShare) {
    return show(back('#/report'), h('h1', {}, 'Share only what you choose.'),
      card(h('p', {}, 'Sharing opens once you and a connection have both accepted an introduction. You will choose each answer yourself, for that person only.')),
      h('p', { class: 'muted' }, 'Nothing is ever shared automatically. Written notes, Haven entries and your portrait are never shared.'));
  }
  const form = h('form', { onsubmit: act(async (ev) => {
    const keys = new FormData(ev.target).getAll('share');
    await api('PUT', '/v1/me/discovery/sharing', { keys });
  }, { message: 'Sharing choices saved for this connection.' }) },
    d.items.length ? d.items.map((i) => h('label', { class: 'option' }, h('input', { type: 'checkbox', name: 'share', value: i.key, checked: i.shared }),
      h('span', {}, h('small', { class: 'muted' }, i.question), h('br'), i.answer))) : h('p', {}, 'Answer a few Discovery questions first.'),
    d.items.length ? h('button', { type: 'submit', class: 'primary' }, 'Share selected with this connection') : null);
  show(back('#/report'), h('h1', {}, 'Share only what you choose.'),
    h('p', {}, `Selected answers are visible to ${d.recipient} only, and only while it lasts. Untick anything to stop sharing it straight away.`),
    form,
    d.items.some((i) => i.shared) ? h('button', { class: 'secondary', onclick: act(() => api('DELETE', '/v1/me/discovery/sharing'), { message: 'Sharing stopped.' }) }, 'Stop sharing everything') : null);
}

async function reflectionPage() {
  await loadToday();
  const prompt = dailyPrompt();
  const { writings } = await api('GET', '/v1/me/writings');
  const past = writings.filter((w) => w.kind === 'daily_reflection').slice(0, 5);
  show(back('#/explore'), h('span', { class: 'eyebrow' }, 'Your daily discovery'), h('h1', {}, prompt),
    h('form', { onsubmit: act(async (ev) => { await api('POST', '/v1/me/writings', { kind: 'daily_reflection', prompt, body: formData(ev.target).body }); clearDraft('daily'); }, { message: 'Saved privately.' }) },
      draftArea('daily', { name: 'body', required: true, maxlength: 5000, placeholder: 'I feel loved when…', 'aria-label': 'Your reflection' }),
      h('button', { type: 'submit', class: 'primary' }, 'Save private reflection')),
    h('p', { class: 'muted' }, 'Only you can read this. It is never shared or used for matching.'),
    past.length ? [h('h2', {}, 'Earlier reflections'), past.map((w) => writingCard(w))] : null);
}
function writingCard(w) {
  return card(w.prompt ? h('span', { class: 'eyebrow' }, w.prompt) : null, h('p', {}, w.body),
    h('button', { class: 'inline', onclick: act(() => api('DELETE', `/v1/me/writings/${w.id}`), { message: 'Deleted.' }) }, 'Delete'));
}

async function lettersPage() {
  const { writings } = await api('GET', '/v1/me/writings');
  show(back('#/explore'), h('h1', {}, 'To my future love.'),
    h('div', { class: 'letter' }, 'Dear future partner,', h('br'), 'wherever you are…'),
    h('form', { onsubmit: act(async (ev) => { await api('POST', '/v1/me/writings', { kind: 'future_letter', body: formData(ev.target).body }); clearDraft('future'); }, { message: 'Sealed and kept privately.' }) },
      draftArea('future', { name: 'body', required: true, maxlength: 5000, placeholder: 'Write from your heart…', 'aria-label': 'Your letter' }),
      h('button', { type: 'submit', class: 'primary' }, 'Seal my private letter')),
    h('p', { class: 'muted' }, 'Kept privately for you. Never sent, never shared.'),
    writings.filter((w) => w.kind === 'future_letter').map((w) => writingCard(w)));
}

const DEFAULT_LAB = {
  scenario: 'Your partner wants to save for a home, but you want to travel. What would you do?',
  choices: ['Plan for both', 'Prioritise saving', 'Prioritise travel', 'Discuss what each goal means'],
  guidance: 'Talk about why each goal matters to each of you, then build a shared plan that makes room for both.',
};
async function labPage() {
  await loadToday();
  const LAB = today?.lab ?? DEFAULT_LAB;
  const guide = h('div');
  const opts = LAB.choices.map((c) => h('button', { type: 'button', class: 'option', 'aria-pressed': 'false', onclick: (e) => {
    opts.forEach((o) => o.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true');
    guide.replaceChildren(card(h('b', {}, 'A thought'), h('p', {}, LAB.guidance)));
  } }, c));
  show(back('#/explore'), h('span', { class: 'eyebrow' }, 'Relationship Lab'), h('h1', {}, 'Grow in love.'),
    card(h('p', {}, LAB.scenario)), h('div', { role: 'group', 'aria-label': 'Your answer' }, opts), guide,
    h('p', { class: 'muted' }, 'There is no right answer, and nothing here is saved. A new scenario appears each day.'));
}

async function pollPage() {
  const p = await api('GET', '/v1/me/polls/what_matters_most');
  show(back('#/explore'), h('span', { class: 'eyebrow' }, 'Conversation Room'), h('h1', {}, p.question),
    p.choices.map((c, i) => h('button', { class: 'option', 'aria-pressed': String(p.yourChoice === i), onclick: act(() => api('PUT', '/v1/me/polls/what_matters_most', { choice: i }), { message: 'Thank you for sharing.' }) },
      c, p.results ? h('span', { class: 'arrow' }, `${p.results[i]}%`) : null)),
    p.yourChoice === null ? h('p', { class: 'muted' }, 'Your answer is anonymous.')
      : p.results ? h('p', { class: 'muted' }, 'Anonymous results from members.') : h('p', { class: 'muted' }, 'Saved. Results appear once enough members have answered, so no one can be identified.'));
}

function storiesPage() {
  show(back('#/explore'), h('h1', {}, 'Real love. Real stories.'),
    h('p', {}, 'Stories from couples who met on Unveiled will appear here, shared only with both partners’ consent.'),
    card(h('p', {}, 'No stories yet. When a couple chooses to share theirs, you’ll find it here.')));
}

// ---------- The Haven ----------

const FEELINGS = [
  ['brokenheart', 'Heartbroken', ['What part of this loss feels hardest?', 'What do you need today?', 'What small act of kindness can you offer yourself?']],
  ['moon', 'Feeling lonely', ['When do you notice loneliness most?', 'Who might you feel comfortable contacting?', 'What could help you feel a little more connected?']],
  ['waves', 'Overwhelmed', ['What is asking for your attention right now?', 'What can wait?', 'What is one manageable next step?']],
  ['leaf', 'Feeling rejected', ['What did you hope would happen?', 'What would you say to a friend in your place?', 'What do you appreciate about yourself?']],
  ['letter', 'Missing someone', ['What do you miss most?', 'What need is connected to that memory?', 'How could you care for that need?']],
  ['chat', 'Need to talk', ['What is on your mind?', 'What would you like someone to understand?', 'What kind of support would help?']],
];

function havenPage() {
  show(back('#/explore'),
    h('div', { class: 'comfort' }, h('span', { class: 'eyebrow' }, 'The Haven'), h('h1', {}, 'Some days, your heart needs somewhere to rest.'), h('p', {}, 'Choose what feels helpful today.')),
    h('h2', {}, 'How are you feeling?'),
    h('div', { class: 'grid' }, FEELINGS.map(([g, label], i) => tile(g, label, 'Find support →', `#/feeling/${i}`, i))),
    h('h2', {}, 'Gentle tools'),
    line('waves', 'A quiet moment', 'Guided breathing', '#/breathe'),
    line('leaf', 'Grounding', 'Notice your surroundings', '#/ground'),
    line('letter', 'Letters never sent', 'Write privately', '#/unsent'),
    line('book', 'Private journal', 'Revisit or delete entries', '#/journal'),
    line('people', 'Human connection', 'Reach someone you trust', '#/human'),
    supportCard(),
    h('p', { class: 'muted' }, 'The Haven is private. Nothing here is used for matching, shared with matches, or visible to EverVow staff.'));
}

function feelingPage(_c, i) {
  const f = FEELINGS[Number(i)];
  if (!f) return navigate('#/haven');
  show(back('#/haven'), h('span', { class: 'eyebrow' }, f[1]), h('h1', {}, 'What would help right now?'),
    link(`#/guide/${i}/0`, 'Guide me through my feelings', 'primary teal'),
    link('#/breathe', 'Help me feel calmer', 'secondary'),
    link('#/unsent', 'Let me write privately', 'secondary'),
    link('#/human', 'Help me reach a real person', 'secondary'),
    supportCard());
}

function guidePage(_c, i, stepStr) {
  const f = FEELINGS[Number(i)];
  const step = Number(stepStr);
  if (!f || !(step >= 0 && step < 3)) return navigate('#/haven');
  const prompt = f[2][step];
  const nextHash = step < 2 ? `#/guide/${i}/${step + 1}` : '#/haven-done';
  const ta = h('textarea', { name: 'body', maxlength: 5000, placeholder: 'Write as much or as little as you want…', 'aria-label': prompt });
  show(back(`#/feeling/${i}`), h('span', { class: 'eyebrow' }, `Reflection ${step + 1} of 3`), progress(step + 1), h('h1', {}, prompt),
    h('form', { onsubmit: act(async () => {
      if (ta.value.trim()) await api('POST', '/v1/me/haven/entries', { kind: 'guided', prompt, body: ta.value });
    }, { go: nextHash }) }, ta,
      h('button', { type: 'submit', class: 'primary teal' }, step === 2 ? 'Finish reflection' : 'Continue gently')),
    link(nextHash, 'Skip', 'secondary'),
    supportCard());
}
ROUTES['haven-done'] = () => show(h('h1', {}, 'A little kindness for yourself.'),
  card(h('p', {}, 'Consider rest, a walk, or a conversation with someone you trust.')),
  link('#/journal', 'View my private journal', 'primary teal'), link('#/haven', 'Return to The Haven', 'secondary'));

let breathTimer = null;
function stopBreathing() { clearInterval(breathTimer); breathTimer = null; }
function breathePage() {
  const orb = h('div', { class: 'orb', 'aria-hidden': 'true' }, 'Begin');
  const status = h('p', { class: 'center', role: 'status' }, 'Optional one-minute exercise');
  const btn = h('button', { class: 'primary teal', onclick: () => {
    if (breathTimer) { stopBreathing(); orb.classList.remove('play'); orb.textContent = 'Begin'; status.textContent = 'Paused. Start again whenever you like.'; btn.textContent = 'Start breathing'; return; }
    let s = 0;
    orb.classList.add('play'); orb.textContent = 'Breathe in'; btn.textContent = 'Stop';
    breathTimer = setInterval(() => {
      s++;
      orb.textContent = s % 8 < 4 ? 'Breathe in' : 'Breathe out';
      status.textContent = `${s} seconds`;
      if (s >= 60) { stopBreathing(); orb.classList.remove('play'); orb.textContent = 'Well done'; status.textContent = 'One minute, done.'; btn.textContent = 'Start again'; }
    }, 1000);
  } }, 'Start breathing');
  show(back('#/haven'), h('h1', {}, 'A quiet moment.'), h('p', {}, 'Breathe comfortably, without forcing or holding your breath. Stop if it feels uncomfortable.'),
    orb, status, btn, link('#/ground', 'Try grounding instead', 'secondary'));
}

function groundPage() {
  show(back('#/haven'), h('h1', {}, 'Come back to this moment.'), h('p', {}, 'Notice your surroundings, at your own pace.'),
    ['5 things you can see', '4 things you can feel', '3 things you can hear', '2 things you can smell', '1 thing you can taste']
      .map((x) => h('label', { class: 'option' }, h('input', { type: 'checkbox' }), h('span', {}, x))),
    link('#/haven', 'Finish whenever you are ready', 'primary teal'));
}

function unsentPage() {
  show(back('#/haven'), h('h1', {}, 'Letters never sent.'), h('p', {}, 'Say what you feel without sending it to anyone.'),
    h('form', { onsubmit: act(async (ev) => { await api('POST', '/v1/me/haven/entries', { kind: 'unsent', body: formData(ev.target).body }); clearDraft('unsent'); }, { message: 'Kept privately.', go: '#/journal' }) },
      draftArea('unsent', { name: 'body', required: true, maxlength: 5000, placeholder: 'Dear you…', 'aria-label': 'Your letter' }),
      h('button', { type: 'submit', class: 'primary teal' }, 'Keep it privately')),
    h('button', { class: 'secondary', onclick: () => { clearDraft('unsent'); navigate('#/haven'); } }, 'Discard'));
}

async function journalPage() {
  const { entries } = await api('GET', '/v1/me/haven/entries');
  const KIND = { guided: 'Guided reflection', unsent: 'Letter never sent', journal: 'Journal' };
  show(back('#/haven'), h('h1', {}, 'Your private space.'), h('p', {}, 'Only you can read these. Delete any of them at any time.'),
    h('form', { onsubmit: act(async (ev) => { await api('POST', '/v1/me/haven/entries', { kind: 'journal', body: formData(ev.target).body }); clearDraft('journal'); }, { message: 'Saved privately.' }) },
      draftArea('journal', { name: 'body', required: true, maxlength: 5000, placeholder: 'Today I…', 'aria-label': 'New journal entry' }),
      h('button', { type: 'submit', class: 'primary teal' }, 'Save to my journal')),
    entries.map((e) => card(h('span', { class: 'eyebrow' }, `${KIND[e.kind]} · ${new Date(e.createdAt).toLocaleDateString()}`), e.prompt ? h('p', {}, h('b', {}, e.prompt)) : null, h('p', {}, e.body),
      h('button', { class: 'inline', onclick: act(() => api('DELETE', `/v1/me/haven/entries/${e.id}`), { message: 'Deleted.' }) }, 'Delete'))),
    entries.length ? h('button', { class: 'ghost', onclick: act(() => api('DELETE', '/v1/me/haven/entries'), { message: 'Everything in your journal has been deleted.' }) }, 'Delete everything') : null);
}

function humanPage() {
  show(back('#/haven'), h('h1', {}, 'Reach someone you trust.'), h('p', {}, 'A friend, family member, someone from your community or a qualified counsellor may help.'),
    card(h('span', { class: 'eyebrow' }, 'Something you could send'), h('p', {}, 'Hey, I’ve been having a difficult day. Would you have time to talk or keep me company?')),
    link('#/help', 'Find professional or crisis support', 'primary teal'));
}

async function helpPage({ profile }, chosen) {
  const country = (chosen ?? profile?.countryCode ?? 'US').toUpperCase();
  let data = null;
  try { data = await api('GET', `/v1/support-resources?country=${encodeURIComponent(country)}`); } catch { /* show the fallback below */ }
  const resources = data?.resources ?? [{ name: 'Find a Helpline', contact: 'Free, confidential helplines in your country', url: 'https://findahelpline.com/', emergency: 'your local emergency number', country: '*' }];
  const local = resources.find((r) => r.country !== '*');
  const NAMES = { US: 'United States', CA: 'Canada', GB: 'United Kingdom', IE: 'Ireland', AU: 'Australia', NZ: 'New Zealand', ZA: 'South Africa' };
  show(back('#/haven'), h('h1', {}, 'Real people can help.'),
    h('div', { class: 'card warm', role: 'note' }, h('b', {}, 'If you are in danger or cannot stay safe, call your local emergency number now'),
      h('p', {}, local ? `In ${NAMES[local.country] ?? local.country}: ${local.emergency}.` : 'Call your local emergency number.')),
    resources.map((r) => card(h('b', {}, r.name), h('p', {}, r.contact), r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')) : null)),
    data?.countries ? [h('label', { for: 'country' }, 'Somewhere else?'),
      h('select', { id: 'country', onchange: (e) => navigate(`#/help/${e.target.value}`) },
        [...data.countries, 'OTHER'].map((c) => h('option', { value: c, selected: c === country || (c === 'OTHER' && !data.country) }, NAMES[c] ?? 'Another country')))] : null,
    h('p', { class: 'muted' }, 'Unveiled does not monitor The Haven and does not contact anyone on your behalf from here.'));
}

// ---------- journey ----------

const MILESTONES = [
  ['The introduction', 'Discover someone beyond appearances.'], ['Love letters', 'Three questions each.'],
  ['Your first blind date', 'Meet in person with intention.'], ['The mutual decision', 'Decide independently whether to continue.'],
  ['The unveiling', 'See each other after a mutual yes.'], ['Growing together', 'Build something meaningful.'],
  ['Our engagement', 'Celebrate a shared commitment.'], ['Our wedding', 'Begin your EverVow wedding journey.'],
];
const STAGE_INDEX = { offered: 0, love_letters: 1, first_date_decision: 2, date_scheduling: 2, date_scheduled: 2, post_date_decision: 3, unveiled: 4, relationship: 5 };

async function journeyPage({ match }) {
  let confirmed = [];
  if (match && ['unveiled', 'relationship'].includes(match.stage)) {
    confirmed = (await api('GET', '/v1/me/milestones')).milestones.filter((m) => m.confirmed).map((m) => m.kind);
  }
  const current = match ? STAGE_INDEX[match.stage] ?? 0 : -1;
  const done = (i) => i < current || (i === 6 && confirmed.includes('engaged')) || (i === 7 && confirmed.includes('married'));
  const reached = MILESTONES.filter((_, i) => done(i)).length;
  show(h('section', { class: 'profile' }, h('h1', {}, 'Every chapter matters.'), h('p', {}, reached ? `${reached} of 8 milestones reached` : 'Yours begins with an introduction.')),
    h('h2', {}, 'Your journey'),
    h('ol', { class: 'timeline' }, MILESTONES.map(([title, sub], i) => {
      const state = done(i) ? 'done' : i === current ? 'current' : '';
      const body = [state === '' ? null : h('span', { class: 'eyebrow' }, done(i) ? 'Completed' : 'Current chapter'), h('b', {}, title), h('small', {}, sub)];
      return h('li', {}, i === current ? h('a', { class: `event ${state}`, href: '#/connect', 'aria-current': 'step' }, body) : h('div', { class: `event ${state}` }, body));
    })),
    link('#/past', 'Past connections', 'secondary'),
    havenLink());
}

// ---------- past connections and second chance ----------

const REACHED = { introduced: 'Introduced', love_letters: 'Wrote love letters', met_in_person: 'Met in person', unveiled: 'Unveiled' };
const FEEDBACK = [
  ['different_relationship_goals', 'We want different things from a relationship'], ['different_values', 'Our values felt different'],
  ['different_family_plans', 'We hope for different things for family'], ['no_connection', 'I did not feel a connection'], ['prefer_not_to_say', 'I would rather not say'],
];

async function pastPage() {
  const [{ pastConnections }, sc] = await Promise.all([api('GET', '/v1/me/past-connections'), api('GET', '/v1/me/second-chance')]);
  show(back('#/journey'), h('h1', {}, 'Perhaps another chapter.'),
    h('p', {}, 'You can ask for a second chance once with each person. If they say no, that is final.'),
    sc.incoming.map((r) => card(h('b', {}, r.firstName ? `${r.firstName} would like to reconnect.` : 'A past introduction would like to reconnect.'),
      r.note ? h('p', { class: 'letter' }, r.note) : null,
      h('button', { class: 'primary rose', onclick: act(async () => { const x = await api('POST', `/v1/me/second-chance/${r.id}`, { action: 'accept' }); toast(x.outcome === 'reconnected' ? 'You are reconnected.' : 'Accepted. You will reconnect when you are both free.'); }) }, 'Reconnect'),
      h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/me/second-chance/${r.id}`, { action: 'decline' }), { message: 'Declined.' }) }, 'No, thank you'))),
    pastConnections.length === 0 ? card(h('p', {}, 'No past connections yet. Connections that close will appear here.')) : null,
    pastConnections.map((c) => {
      const mine = sc.outgoing.find((o) => o.pastConnectionId === c.id);
      return card(
        h('b', {}, c.firstName ?? 'A past introduction'), h('p', { class: 'muted' }, `${REACHED[c.reached]} · ended ${new Date(c.closedAt).toLocaleDateString()}`),
        mine ? h('span', { class: 'pill' }, mine.status === 'waiting' ? 'Request pending — both must be available and agree' : mine.status === 'reconnected' ? 'Reconnected' : mine.status === 'declined' ? 'They chose not to reconnect' : `Request ${mine.status}`) : null,
        c.canLeaveFeedback ? h('form', { onsubmit: act((ev) => { const f = formData(ev.target); return api('POST', '/v1/me/feedback', { category: f.category, text: f.text || undefined }); }, { message: 'Thank you. Your feedback will be shared kindly.' }) },
          h('h3', {}, 'Share a kind reason (optional)'),
          h('label', { for: `fb-${c.id}` }, 'Reason'), h('select', { id: `fb-${c.id}`, name: 'category' }, FEEDBACK.map(([v, l]) => h('option', { value: v }, l))),
          h('label', { for: `fbt-${c.id}` }, 'A personal note', h('span', { class: 'hint' }, 'Reviewed by our team before it is shared. Your name is never shown.')),
          h('textarea', { id: `fbt-${c.id}`, name: 'text', maxlength: 600 }),
          h('button', { type: 'submit', class: 'secondary' }, 'Send feedback')) : null,
        c.canAskForSecondChance ? h('form', { onsubmit: act(async (ev) => { const r = await api('POST', `/v1/me/past-connections/${c.id}/second-chance`, { note: formData(ev.target).note || undefined }); toast(r.message); }) },
          h('label', { for: `n-${c.id}` }, 'A short note (optional)'), h('textarea', { id: `n-${c.id}`, name: 'note', maxlength: 300 }),
          h('button', { type: 'submit', class: 'primary' }, 'Request a second chance')) : null);
    }),
    havenLink());
}

// ---------- you ----------

// ---------- terms, privacy, child safety, deletion and contact (same words as the public pages at /legal/) ----------

const legalBody = (page) => [
  appConfig?.legal?.draft === false ? null : h('p', { class: 'draftnote', role: 'note' }, h('b', {}, 'Draft. '), 'This document has not been reviewed by a lawyer yet and is not in force.'),
  h('p', {}, page.intro),
  ...page.sections.map(([title, blocks]) => h('section', {}, h('h2', {}, title),
    ...blocks.map((b) => (Array.isArray(b) ? h('ul', {}, ...b.map((x) => h('li', {}, x))) : h('p', {}, b)))))];

async function legalPage(c, slug) {
  const pages = legalPages(appConfig?.legal ?? {});
  const page = Object.hasOwn(pages, slug ?? '') ? pages[slug] : null;
  if (!page) {
    return show(back(c ? '#/you' : '#/'), h('h1', {}, 'Terms, privacy and contact.'),
      ...LEGAL_ORDER.map((s) => line({ terms: 'book', privacy: 'shield', 'child-safety': 'people', 'delete-account': 'download', contact: 'letter' }[s], pages[s].title, '', `#/legal/${s}`)));
  }
  show(back('#/legal'), h('h1', {}, `${page.title}.`), h('div', { class: 'legal' }, legalBody(page)));
}

// Opens a document over the sign-up form, so nothing already typed is lost.
function legalPopup(slug, label) {
  return h('button', { type: 'button', class: 'inlinelink', onclick: () => {
    const page = legalPages(appConfig?.legal ?? {})[slug];
    const box = h('dialog', { class: 'legalbox', 'aria-label': page.title },
      h('div', { class: 'legal' }, h('h2', {}, page.title), legalBody(page)),
      h('button', { type: 'button', class: 'primary', onclick: () => box.close() }, 'Close'));
    box.addEventListener('close', () => box.remove());
    document.body.append(box); box.showModal();
  } }, label);
}

function accountPage() {
  const pw = passwordField({ name: 'password', autocomplete: 'current-password', 'aria-label': 'Your password' });
  show(back('#/you'), h('h1', {}, 'Your data.'),
    card(h('b', {}, 'Download a copy'), h('p', {}, 'Everything you have given us, as a file you can keep: profile, preferences, Discovery answers, portrait versions, writing and Haven entries.'),
      h('button', { class: 'secondary', onclick: act(async () => {
        const data = await api('GET', '/v1/me/export');
        // The Android app asks where to save the file; browsers download it.
        if (window.UnveiledApp?.saveFile) return window.UnveiledApp.saveFile('unveiled-my-data.json', JSON.stringify(data, null, 2));
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const a = h('a', { href: url, download: 'unveiled-my-data.json' }); document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }, { message: 'Your data is downloading.' }) }, 'Download my data')),
    h('form', { class: 'card plain', onsubmit: act((ev) => api('DELETE', '/v1/me', { password: formData(ev.target).password }), { message: 'Your account has been deleted.', go: '#/' }) },
      h('b', {}, 'Delete my account'),
      h('p', {}, 'This closes any open connection or Moment and permanently removes your profile, answers, portrait, writing and Haven. Safety reports about others are kept without your details. This cannot be undone.'),
      h('label', {}, 'Enter your password to confirm', pw),
      h('button', { type: 'submit', class: 'secondary danger' }, 'Delete my account permanently')));
}

// Real install button where the browser offers one (Android, desktop Chrome and Edge); clear steps where it
// doesn't (iPhone and iPad Safari). No button is shown that cannot do anything.
function installPage() {
  if (isInstalled()) return show(back('#/you'), h('h1', {}, 'Unveiled is on your home screen.'), h('p', {}, 'You’re using the installed app.'));
  const steps = isIos()
    ? h('ol', { class: 'steps' }, h('li', {}, 'Tap the Share button (the square with an arrow) at the bottom of Safari.'),
        h('li', {}, 'Scroll down and tap “Add to Home Screen”.'), h('li', {}, 'Tap “Add”. Unveiled appears with its heart icon.'))
    : h('ol', { class: 'steps' }, h('li', {}, 'Open your browser’s menu (⋮).'),
        h('li', {}, 'Tap “Install app” or “Add to Home screen”.'), h('li', {}, 'Confirm. Unveiled appears with its heart icon.'));
  show(back('#/you'), h('h1', {}, 'Add Unveiled to your home screen.'),
    h('p', {}, 'It opens full screen like an app, without the app store. Nothing extra is downloaded beyond the app itself, and your private information stays on our servers, not on the phone.'),
    installPrompt ? h('button', { class: 'primary', onclick: async () => {
      const p = installPrompt; installPrompt = null; p.prompt();
      const { outcome } = await p.userChoice;
      if (outcome === 'accepted') toast('Unveiled is being added to your home screen.');
      render().catch(fatal);
    } }, 'Install Unveiled') : steps);
}

function youPage({ profile }) {
  show(h('section', { class: 'profile' }, h('div', { class: 'avatar', 'aria-hidden': 'true' }, profile.firstName[0]), h('h1', {}, profile.firstName), h('p', {}, 'Your private profile')),
    line('portrait', 'My Portrait', 'Your evolving reflections', '#/report'),
    line('sliders', 'Sharing preferences', 'Control your information', '#/sharing'),
    line('heart', 'Matchmaking', 'Your intentions, preferences and pause', '#/matchmaking'),
    line('shield', 'Privacy and safety', 'Trusted contact and reporting', '#/safety'),
    line('again', 'Past connections', 'Second chances', '#/past'),
    line('bell', 'Notifications', 'Updates on your journey', '#/updates'),
    line('download', 'Your data', 'Download a copy or delete your account', '#/account'),
    line('book', 'Terms, privacy and contact', 'Our promises, and how to reach us', '#/legal'),
    isInstalled() ? null : line('phone', 'Add Unveiled to your home screen', 'Open it like an app, full screen', '#/install'),
    havenLink(),
    h('button', { class: 'ghost', onclick: act(async () => { await api('POST', '/v1/auth/logout'); store.clearAll(); }, { message: 'Signed out. Until next time.', go: '#/' }) }, 'Sign out'));
}

async function matchmakingPage({ profile, match }) {
  const status = await api('GET', '/v1/me/matching/status');
  show(back('#/you'), h('h1', {}, 'Your matchmaking.'),
    card(h('dl', { class: 'facts' }, h('dt', {}, 'Looking for'), h('dd', {}, profile.intent === 'marriage' ? 'Marriage' : 'A long-term relationship'),
      h('dt', {}, 'City'), h('dd', {}, profile.city), h('dt', {}, 'Status'), h('dd', {}, match ? 'In a connection' : status.paused ? 'Paused' : 'Active'))),
    link('#/profile', 'Edit profile, values and must-haves', 'secondary'),
    status.paused
      ? h('button', { class: 'primary', onclick: act(() => api('POST', '/v1/me/matching/resume'), { message: 'Matchmaking resumed.' }) }, 'Resume matchmaking')
      : h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/matching/pause'), { message: 'Matchmaking paused.' }) }, 'Pause matchmaking'),
    h('p', { class: 'muted' }, 'Pausing stops new introductions. A connection you are already in carries on until you choose otherwise.'));
}

function privacyPage() { navigate('#/safety'); }

async function safetyPage() {
  show(back('#/you'), h('h1', {}, 'Your safety comes first.'),
    testSafety() ?? h('p', {}, 'Every date is in a public place arranged by EverVow, and our safety team is on hand while it happens.'),
    h('form', { class: 'card plain', onsubmit: act((ev) => { const f = formData(ev.target); return api('PUT', '/v1/me/trusted-contact', { name: f.name, phone: f.phone || undefined, email: f.email || undefined }); }, { message: 'Trusted contact saved.' }) },
      h('h2', {}, 'Your trusted contact'),
      h('p', { class: 'muted' }, 'If you need help during a date, our team may contact them. They only learn when and where your date is.'),
      h('label', { for: 'tn' }, 'Name'), h('input', { id: 'tn', name: 'name', type: 'text', required: true, maxlength: 80 }),
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: 'tp' }, 'Phone'), h('input', { id: 'tp', name: 'phone', type: 'text', inputmode: 'tel' })),
        h('div', {}, h('label', { for: 'te' }, 'Email'), h('input', { id: 'te', name: 'email', type: 'email' }))),
      h('button', { type: 'submit', class: 'primary' }, 'Save trusted contact')),
    h('form', { class: 'card plain', onsubmit: act((ev) => { const f = formData(ev.target); return api('POST', '/v1/me/report', { category: f.category, details: f.details }); }, { message: 'Thank you. Our safety team will review this privately.' }) },
      h('h2', {}, 'Report a concern'),
      h('p', { class: 'muted' }, 'About your current or most recent match. They are never told who reported them.'),
      h('label', { for: 'rc' }, 'What happened?'),
      h('select', { id: 'rc', name: 'category' },
        [['safety', 'I felt unsafe'], ['harassment', 'Harassment'], ['scam', 'Asked for money or seemed like a scam'], ['impersonation', 'Not who they said they were'], ['inappropriate_content', 'Inappropriate messages'], ['underage', 'May be under 18'], ['other', 'Something else']]
          .map(([v, l]) => h('option', { value: v }, l))),
      h('label', { for: 'rd' }, 'Details'), h('textarea', { id: 'rd', name: 'details', maxlength: 5000 }),
      h('button', { type: 'submit', class: 'primary' }, 'Send report')),
    h('h2', {}, 'Private by design'),
    card(h('p', {}, 'Names and photos stay hidden until you both say yes after your first date. The Haven and private writing are never shared. Discovery answers are shared only if you choose.')),
    h('p', { class: 'muted' }, 'In immediate danger? Call your local emergency number (911 in the US and Canada, 999 in the UK).'));
}

// ---------- notifications ----------

const NOTE_LINK = {
  match_offered: '#/connect', match_update: '#/connect', date_proposed: '#/connect', date_confirmed: '#/connect', date_changed: '#/connect',
  decision_open: '#/connect', unveiled: '#/connect', milestone: '#/connect', new_message: '#/messages', second_chance: '#/past',
  match_closed: '#/connect', feedback_received: '#/connect', pulse_invite: '#/pulse', pulse_update: '#/pulse/moment', portrait_update: '#/report',
};
const NOTE_TITLE = {
  match_offered: 'You have a new introduction', match_update: 'An update on your connection', date_proposed: 'A date has been proposed',
  date_confirmed: 'Your date is confirmed', date_changed: 'Your date has changed', decision_open: 'A decision is waiting for you', unveiled: 'You are unveiled',
  milestone: 'A milestone to confirm', new_message: 'A new message', second_chance: 'About a second chance', match_closed: 'A connection has closed',
  feedback_received: 'Kind words from a past introduction', pulse_invite: 'Someone would like a Moment with you', pulse_update: 'An update on your Moment', portrait_update: 'Something new in your reflections',
};

async function updatesPage() {
  const { notifications } = await api('GET', '/v1/me/notifications');
  await api('POST', '/v1/me/notifications/read');
  show(back('#/connect'), h('h1', {}, 'Notifications.'),
    h('p', { class: 'muted' }, 'Notifications never contain details, so nothing private shows on your lock screen.'),
    notifications.length ? notifications.map((n) => line(n.read ? 'bell' : 'heart', NOTE_TITLE[n.kind] ?? n.text, when(n.createdAt), NOTE_LINK[n.kind] ?? '#/'))
      : card(h('p', {}, 'You are all caught up.')));
  renderShell(true, Boolean(ctxCache?.match));
}

// ---------- Pulse: a light, time-limited space to talk ----------
// Pulse never changes the romantic heart. Only a mutual romantic choice that also passes matchmaking
// eligibility starts an introduction, which then follows the normal journey.

const MOODS = { happy: ['😊', 'Happy'], reflective: ['🌙', 'Reflective'], talkative: ['💬', 'Talkative'], hopeful: ['🌱', 'Hopeful'],
  relaxed: ['☕', 'Relaxed'], inspired: ['✨', 'Inspired'], playful: ['😄', 'Playful'], curious: ['📚', 'Curious'] };
// The shared mood token map. Lavender purple is the resting color until a mood is chosen.
const MOOD_COLORS = { happy: '#EAB83D', reflective: '#A478E0', talkative: '#438DE1', hopeful: '#45B981',
  relaxed: '#C89265', inspired: '#EB79B3', playful: '#F28A49', curious: '#42BFC4' };
const MOOD_DEFAULT = '#A478E0';
const moodColor = (m) => MOOD_COLORS[m] ?? MOOD_DEFAULT;
// The viewer's waveform color lives on the root element, which survives redraws, so the change can glide.
function setWaveMood(m) { document.documentElement.style.setProperty('--mood-color', moodColor(m)); }
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');
const STARTERS = ['What is something you are genuinely excited about?', 'What would your ideal Sunday look like?', 'What is something life has taught you recently?',
  'What small thing always makes you smile?', 'If you could learn one new skill, what would it be?'];
const pulseState = { mood: null, published: null, filter: 'same', starter: 0, choice: null, warn: null, send: null };
const WAVE = 'M0 35H43L57 22L69 8L83 55L100 20L113 35H143L156 25L166 44L181 5L195 55L210 35H300';
const wave = (cls = 'pulsewave') => svg('svg', { class: cls, viewBox: '0 0 300 65', 'aria-hidden': 'true' },
  svg('path', { class: 'wave-base', d: WAVE, 'stroke-width': '2.5', fill: 'none', 'stroke-linejoin': 'round' }),
  svg('path', { class: 'wave-signal', d: WAVE, pathLength: '100', 'stroke-width': '3.5', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  svg('circle', { class: 'wave-dot', r: '3' }, svg('animateMotion', { dur: '2.2s', repeatCount: 'indefinite', path: WAVE })));
const pulseEntry = () => h('a', { class: 'pulseentry', href: '#/pulse' }, h('span', { class: 'eyebrow' }, 'Pulse · Connect now'),
  h('b', {}, 'Who’s on your wavelength?'), wave(), h('small', {}, 'Share your mood. Enjoy a meaningful conversation. →'));
const moodLabel = (m) => (MOODS[m] ? MOODS[m][1] : 'Here');
// Each member's ring shows THEIR published mood, never the viewer's. The text label beside it carries the meaning too.
const initials = (name) => String(name ?? '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const avatar = (name, mood) => h('div', { class: `pulseavatar${MOOD_COLORS[mood] ? ` ringed m-${mood}` : ''}`, 'aria-hidden': 'true', 'data-mood': mood ?? '' }, initials(name));
let pulseClock = null;
function clock(endsAt) {
  const t = Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

async function pulsePage(c, sub, arg) {
  clearInterval(pulseClock);
  if (!sub) homeMode.set('pulse');
  if (c.me.status !== 'active') {
    return show(connectTabs('pulse'), h('div', { class: 'pulsehero' }, h('span', { class: 'eyebrow' }, 'Pulse · In this moment'), h('h1', {}, 'What’s your energy today?'), wave(),
      h('p', {}, 'Pulse opens once your identity is verified, so everyone you meet here is who they say they are.')));
  }
  const p = await api('GET', '/v1/me/pulse');
  if (sub === 'invite') return pulseInvitePage(p, arg);
  if (sub === 'moment') return pulseMomentPage(p);
  if (sub === 'saved') return pulseSavedPage(p);
  if (sub === 'safety') return pulseSafetyPage(p);
  if (sub === 'report') return pulseReportPage(p);
  if (p.moment || p.outcome) return navigate('#/pulse/moment');

  // Selection stays on this device until it is shared. A shared mood lasts two hours; when it lapses the
  // selection resets to lavender so nobody is shown as available by mistake.
  if (p.me?.mood) pulseState.published = p.me.mood;
  else if (pulseState.published) { pulseState.published = null; pulseState.mood = null; }
  if (pulseState.mood === null && p.me?.mood) pulseState.mood = p.me.mood;
  setWaveMood(pulseState.mood);
  const mine = pulseState.mood;
  const people = (pulseState.filter === 'same' && mine ? p.people.filter((x) => x.mood === mine) : [...p.people])
    .sort((a, b) => Number(b.mood === mine) - Number(a.mood === mine));
  const status = h('input', { id: 'pulseStatus', type: 'text', maxlength: 140, placeholder: 'What would you enjoy talking about?', 'aria-label': 'What would you enjoy talking about?' });
  show(
    connectTabs('pulse'),
    h('div', { class: 'pulsehero' }, h('span', { class: 'eyebrow' }, 'Pulse · In this moment'), h('h1', {}, 'What’s your energy today?'), wave(), h('p', {}, 'Find someone on your wavelength.')),
    h('p', {}, 'Five messages each · Up to three Moments per 24 hours · No paid extensions.'),
    p.momentsLeftToday === 0 ? card(h('p', {}, 'You have had three Moments in the last 24 hours. Pulse will be ready for you again soon.')) : null,
    p.incoming.map((i) => card(h('div', { class: 'pulserow' }, avatar(i.firstName, i.mood), h('div', {}, h('b', {}, `${i.firstName} would like a Moment with you`),
      h('br'), h('small', {}, `${moodLabel(i.mood)} · invitation expires in ${clock(i.expiresAt)}`))),
      h('button', { class: 'primary', onclick: act(() => api('POST', `/v1/me/pulse/invitations/${i.id}`, { action: 'accept' }), { go: '#/pulse/moment' }) }, `Accept · talk with ${i.firstName}`),
      h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/me/pulse/invitations/${i.id}`, { action: 'decline' })) }, 'Not now'))),
    p.outgoing ? card(h('b', {}, 'Invitation sent.'), h('p', {}, `Waiting for ${p.outgoing.firstName} to accept. It expires in ${clock(p.outgoing.expiresAt)}.`),
      h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/me/pulse/invitations/${p.outgoing.id}`, { action: 'cancel' }), { message: 'Invitation cancelled.' }) }, 'Cancel invitation')) : null,
    h('div', { class: 'moodgrid', role: 'group', 'aria-label': 'Your mood' }, Object.entries(MOODS).map(([key, [emoji, label]]) =>
      h('button', { class: `mood m-${key}`, 'aria-pressed': String(pulseState.mood === key),
        onclick: () => { pulseState.mood = key; setWaveMood(key); render(); } }, h('span', { 'aria-hidden': 'true' }, emoji), label))),
    !pulseState.mood ? h('p', { class: 'muted' }, 'Choose a mood. Nobody sees it until you share it.') : null,
    p.me && p.me.mood === pulseState.mood
      ? card(h('b', {}, '● You are open to talking'), h('p', {}, `${moodLabel(p.me.mood)} · ${p.me.status || 'Available for a Moment'}`),
        h('button', { class: 'secondary', onclick: act(() => api('DELETE', '/v1/me/pulse/mood'), { message: 'Your mood has been removed.' }) }, 'Remove my mood'))
      : h('form', { onsubmit: act(() => api('PUT', '/v1/me/pulse/mood', { mood: pulseState.mood, status: status.value }), { message: 'You are open to talking for the next two hours.' }) },
        status, h('button', { type: 'submit', class: 'primary', disabled: !pulseState.mood }, p.me ? 'Update my mood' : 'Share my mood')),
    h('h2', {}, 'Available now'),
    h('div', { class: 'pulse-tabs', role: 'group', 'aria-label': 'Who to show' },
      h('button', { 'aria-pressed': String(pulseState.filter === 'same'), onclick: () => { pulseState.filter = 'same'; render(); } }, 'Same mood'),
      h('button', { 'aria-pressed': String(pulseState.filter === 'all'), onclick: () => { pulseState.filter = 'all'; render(); } }, 'Everyone')),
    people.length ? people.map((x) => h('div', { class: 'pulseperson' },
      h('div', { class: 'pulserow' }, avatar(x.firstName, x.mood), h('div', {}, h('b', {}, x.firstName), h('br'), h('small', {}, `${moodLabel(x.mood)} · online now${x.saved ? ' · saved Moment' : ''}`)),
        p.me ? h('a', { class: 'pulsemini', href: `#/pulse/invite/${x.ref}` }, 'Connect') : null),
      x.status ? h('p', {}, x.status) : null))
      : card(h('p', {}, pulseState.filter === 'same' && mine ? 'No one shares this mood right now. Try Everyone.' : 'No one is available right now. Share your mood and check back soon.')),
    p.me ? null : h('p', { class: 'muted' }, 'Share your mood to connect with someone.'),
    h('p', { class: 'pulse-note' }, 'First names and moods only. Contact details stay protected, and either of you can leave at any time.'));
  pulseClock = setInterval(() => { if (location.hash !== '#/pulse') clearInterval(pulseClock); }, 1000);
}

function findPerson(p, ref) {
  return p.people.find((x) => x.ref === ref) ?? p.saved.find((x) => x.ref === ref);
}

function pulseInvitePage(p, ref) {
  const person = findPerson(p, ref);
  if (!person) {
    return show(back('#/pulse'), h('h1', {}, 'Not available right now.'), h('p', {}, 'They may have moved on. Plenty of others are around.'), link('#/pulse', 'Return to Pulse'));
  }
  show(back('#/pulse'),
    h('div', { class: 'pulseduo' }, avatar(ctxCache.profile.firstName, p.me?.mood), drawn('heart'), avatar(person.firstName, person.mood)),
    h('h1', { class: 'center' }, 'A shared moment.'), h('p', { class: 'center' }, `${person.firstName} is available to talk.`),
    card(h('b', {}, 'Five short messages each. Up to 15 minutes.'), h('p', {}, 'No repeat Moment with the same member within 24 hours. Contact details and full identities stay private. Either of you can leave at any time.')),
    h('button', { class: 'primary', onclick: act(() => api('POST', '/v1/me/pulse/invitations', { ref }), { message: `Invitation sent to ${person.firstName}.`, go: '#/pulse' }) }, `Invite ${person.firstName}`),
    link('#/pulse', 'Maybe later', 'secondary'));
}

async function pulseMomentPage(p) {
  const m = p.moment;
  if (!m && p.outcome) return pulseOutcomePage(p.outcome);
  if (!m) return navigate('#/pulse');
  const name = m.otherName;
  if (m.status === 'deciding' && m.yourChoice) {
    return show(h('div', { class: 'pulsehero center' }, h('h1', {}, 'Let’s see what unfolds.'), h('p', {}, `Your choice stays private. ${name} decides independently.`)),
      link('#/pulse', 'Return to Pulse', 'secondary'));
  }
  // "Propose a match" appears only when you could start a romantic journey: no connection, matchmaking on.
  const status = await api('GET', '/v1/me/matching/status').catch(() => ({ paused: false }));
  const canPropose = !ctxCache.match && !status.paused;
  const propose = (label = 'Propose a match') => (canPropose
    ? h('button', { class: 'primary', onclick: act(() => api('POST', `/v1/me/pulse/moments/${m.id}/decision`, { choice: 'romantic' })) }, label) : null);
  if (m.status === 'deciding') {
    return show(h('div', { class: 'pulsehero center' }, h('h1', {}, 'Leave a little mystery.'), h('p', {}, 'Your Moment is complete.')),
      propose(),
      h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/me/pulse/moments/${m.id}/decision`, { choice: 'leave' })) }, 'Leave it here'),
      h('p', { class: 'muted center' }, `Private: ${name} only learns if you both propose.`));
  }
  // Active conversation.
  const timer = h('span', { id: 'pulseTime' }, clock(m.endsAt));
  const input = h('input', { id: 'pulseMessage', type: 'text', maxlength: 250, placeholder: 'Share a thought…', autocomplete: 'off', 'aria-label': 'Your message' });
  const warn = h('div', { role: 'alert' }, pulseState.warn ? h('div', { class: 'pulsewarn' }, pulseState.warn) : null);
  show(
    h('div', { class: 'pulserow' }, avatar(name, m.otherMood), h('div', {}, h('h2', {}, name), h('small', {}, '● Your Moment is active')),
      h('a', { class: 'pulsemini', href: '#/pulse/safety', 'aria-label': 'Conversation controls' }, '⋯')),
    h('div', { class: 'pulsetimer' }, `${m.messagesLeft} of 5 messages left`, timer),
    h('div', { class: 'pulseprompt' }, h('span', { class: 'eyebrow' }, 'A conversation spark'), h('h2', { id: 'starter' }, STARTERS[pulseState.starter % STARTERS.length]),
      h('button', { class: 'pulsemini', onclick: () => { pulseState.starter += 1; document.getElementById('starter').textContent = STARTERS[pulseState.starter % STARTERS.length]; } }, 'Another question')),
    h('div', { role: 'log', 'aria-label': 'Conversation', 'aria-live': 'polite' },
      m.messages.length ? m.messages.map((x) => h('div', { class: `pulsebubble${x.from === 'you' ? ' mine' : ''}` }, x.body))
        : h('p', { class: 'muted center' }, `Say hello to ${name}. Try the spark above if you like.`)),
    warn,
    m.messagesLeft > 0 ? h('form', { class: 'compose', onsubmit: act(async () => {
      warn.replaceChildren();
      // One key per message: a retry after a dropped connection is recognised by the server and never counted twice.
      if (!pulseState.send || pulseState.send.text !== input.value) pulseState.send = { text: input.value, key: newKey() };
      try { await api('POST', `/v1/me/pulse/moments/${m.id}/messages`, { body: input.value }, { 'idempotency-key': pulseState.send.key }); input.value = ''; pulseState.warn = null; pulseState.send = null; }
      catch (e) {
        // Intercepted before delivery: keep the text so it can be edited, and keep the note visible.
        if (e.code === 'identity_protected') { pulseState.warn = e.message; warn.replaceChildren(h('div', { class: 'pulsewarn' }, e.message)); }
        throw e;
      }
    }) }, input, h('button', { type: 'submit', class: 'pulsemini' }, 'Send ↑'))
      : card(h('p', {}, 'Your five messages are complete. Leave a little mystery.')),
    h('p', { class: 'pulse-note' }, 'Contact details stay protected until a mutual unveiling.'),
    propose(),
    h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/me/pulse/moments/${m.id}/finish`)) }, 'Finish our Moment'));
  pulseClock = setInterval(() => {
    const el = document.getElementById('pulseTime');
    if (!el) return clearInterval(pulseClock);
    el.textContent = clock(m.endsAt);
    if (new Date(m.endsAt).getTime() <= Date.now()) { clearInterval(pulseClock); refreshInPlace().catch(() => {}); }
  }, 1000);
}

async function pulseOutcomePage(o) {
  await api('POST', `/v1/me/pulse/moments/${o.momentId}/seen`).catch(() => {});
  if (o.result === 'matched') {
    return show(bigHeart(true), h('h1', { class: 'center' }, 'The feeling is mutual.'),
      h('p', { class: 'center' }, `You and ${o.otherName} both proposed a match, and matchmaking agrees you are a good fit. Your introduction is waiting — you will both accept it, then write your love letters.`),
      link('#/connect', 'Go to your connection', 'primary rose'));
  }
  if (o.result === 'not_eligible') {
    return show(h('div', { class: 'pulsehero center' }, h('h1', {}, 'The feeling is mutual.'), h('p', {}, 'Both expressed romantic interest.')),
      card(h('p', {}, 'A romantic introduction only begins when matchmaking requirements fit for both of you and you are both free to start one. This time, they do not.')),
      link('#/pulse', 'Return to Pulse'));
  }
  show(h('div', { class: 'comfort' }, h('h1', {}, 'A moment worth having.'), h('p', {}, 'Not every connection needs to become a love story.')),
    card(h('p', {}, 'Your conversation has closed. No repeat Moment with this member for 24 hours.')), link('#/pulse', 'Return to Pulse'));
}

function pulseSavedPage(p) {
  show(back('#/pulse'), h('h1', {}, 'Another Moment.'), h('p', {}, 'People you both agreed to talk with again.'),
    p.saved.length ? p.saved.map((x) => h('div', { class: 'pulseperson' }, h('div', { class: 'pulserow' }, avatar(x.firstName, x.mood),
      h('div', {}, h('b', {}, x.firstName), h('br'), h('small', {}, x.online ? `${moodLabel(x.mood)} · online now` : 'Not around right now')),
      x.online && x.ref && p.me ? h('a', { class: 'pulsemini', href: `#/pulse/invite/${x.ref}` }, 'Connect') : null)))
      : card(h('p', {}, 'No saved Moments yet.')));
}

function pulseSafetyPage(p) {
  const m = p.moment;
  if (!m) return navigate('#/pulse');
  show(back('#/pulse/moment'), h('h1', {}, 'Your conversation controls.'),
    h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/me/pulse/moments/${m.id}/leave`), { go: '#/pulse/moment' }) }, 'Leave conversation'),
    h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/me/pulse/moments/${m.id}/block`), { message: `${m.otherName} is blocked.`, go: '#/pulse' }) }, `Block ${m.otherName}`),
    link('#/pulse/report', 'Report a concern', 'secondary'),
    link('#/pulse/moment', 'Return to conversation'));
}

function pulseReportPage(p) {
  const m = p.moment;
  if (!m) return navigate('#/pulse');
  show(back('#/pulse/safety'), h('h1', {}, 'Report a concern.'),
    h('p', {}, 'Reporting ends the conversation straight away. They are never told who reported them.'),
    h('form', { onsubmit: act((ev) => { const f = formData(ev.target); return api('POST', `/v1/me/pulse/moments/${m.id}/report`, { category: f.category, details: f.details }); },
      { message: 'Thank you. Our safety team will review this privately.', go: '#/pulse' }) },
      h('label', { for: 'prc' }, 'What happened?'),
      h('select', { id: 'prc', name: 'category' }, [['harassment', 'Harassment'], ['inappropriate_content', 'Inappropriate messages'], ['scam', 'Asked for money or seemed like a scam'],
        ['impersonation', 'Not who they said they were'], ['safety', 'I felt unsafe'], ['underage', 'May be under 18'], ['other', 'Something else']].map(([v, l]) => h('option', { value: v }, l))),
      h('label', { for: 'prd' }, 'Details (optional)'), h('textarea', { id: 'prd', name: 'details', maxlength: 5000 }),
      h('button', { type: 'submit', class: 'primary' }, 'Send report')));
}

// ---------- live updates ----------
// The server streams a change signal whenever anything this member can see changes (the other member's
// decision, a new letter, a Pulse message, a closed connection). The current screen is redrawn in place,
// keeping whatever the member was typing, so every screen and device stays in step.

let live = null;
let liveTimer = null;
function startLive() {
  if (live || !('EventSource' in window)) return;
  live = new EventSource('/v1/me/events');
  live.addEventListener('change', () => { clearTimeout(liveTimer); liveTimer = setTimeout(() => refreshInPlace().catch(() => {}), 250); });
}
function stopLive() { live?.close(); live = null; }

async function refreshInPlace() {
  if (refreshing || document.querySelector('button:disabled[data-busy]')) return;
  refreshing = true; // show() carries over what the member is typing
  try { await render(); } finally { refreshing = false; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctxCache) refreshInPlace().catch(() => {}); });

render().catch(fatal);
