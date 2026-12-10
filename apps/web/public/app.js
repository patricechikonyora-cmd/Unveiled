// Unveiled member app — dependency-free prototype. All rules are enforced by the API; this only presents them.
// DOM is built with createElement/textContent (never innerHTML with data), so member text cannot inject markup.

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
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}
/** Line icons drawn in the current text colour. */
function icon(...paths) {
  return svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    ...paths.map((d) => svg('path', { d })));
}
const HEART = 'M12 20.5s-7.5-4.6-7.5-10.1A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.8c0 5.5-7.5 10.1-7.5 10.1z';
const ICONS = {
  journey: () => icon(HEART),
  past: () => icon('M4 6.5h16v11H4z', 'M4.5 7l7.5 6 7.5-6'),
  updates: () => icon('M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z', 'M10 20.5a2 2 0 0 0 4 0'),
  safety: () => icon('M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z', 'M9 12l2 2 4-4'),
  signout: () => icon('M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 8l-4 4 4 4', 'M6 12h10'),
  values: () => icon('M12 3l2.6 5.6 6.1.7-4.5 4.1 1.2 6-5.4-3.1-5.4 3.1 1.2-6-4.5-4.1 6.1-.7z'),
  future: () => icon('M3 18h18', 'M6 18a6 6 0 0 1 12 0', 'M12 6V4', 'M5 9.5 3.6 8.1', 'M19 9.5l1.4-1.4'),
  talk: () => icon('M4 5h16v10H9l-5 4z', 'M8 9.5h8', 'M8 12h5'),
  home: () => icon('M4 11l8-6 8 6', 'M6 10v9h12v-9', 'M10 19v-5h4v5'),
  pin: () => icon('M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z', 'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'),
  smile: () => icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M8.5 14.5s1.3 1.8 3.5 1.8 3.5-1.8 3.5-1.8', 'M9 9.5h.01', 'M15 9.5h.01'),
};
const THEME_CHIPS = [
  ['values', 'Core values', 'values'], ['futur', 'Your future', 'future'], ['communicat', 'Communication', 'talk'], ['lifestyle', 'Lifestyle', 'home'],
];
const TOPIC_WORDS = [['faith', 'Faith'], ['family', 'Family'], ['purpose', 'Purpose'], ['disagreement', 'Love & conflict'], ['money', 'Money']];

/** A glowing, veiled orb: your match before you know who they are. */
function orb() {
  return svg('svg', { class: 'orb', viewBox: '0 0 200 200', 'aria-hidden': 'true' },
    svg('defs', {},
      svg('radialGradient', { id: 'orb-core', cx: '45%', cy: '40%' },
        svg('stop', { offset: '0', 'stop-color': '#fff7e6' }), svg('stop', { offset: '.45', 'stop-color': '#c9a8ff' }), svg('stop', { offset: '1', 'stop-color': '#5b2a9e' })),
      svg('radialGradient', { id: 'orb-halo' }, svg('stop', { offset: '0', 'stop-color': 'rgba(201,168,255,.55)' }), svg('stop', { offset: '1', 'stop-color': 'rgba(201,168,255,0)' })),
      svg('linearGradient', { id: 'orb-veil', x1: '0', y1: '0', x2: '0', y2: '1' },
        svg('stop', { offset: '0', 'stop-color': 'rgba(255,255,255,.75)' }), svg('stop', { offset: '1', 'stop-color': 'rgba(255,255,255,.05)' }))),
    svg('circle', { class: 'glow', cx: '100', cy: '100', r: '96', fill: 'url(#orb-halo)' }),
    svg('circle', { cx: '100', cy: '104', r: '54', fill: 'url(#orb-core)' }),
    svg('path', { class: 'fold', d: 'M100 30c-34 6-52 30-56 64 8 30 22 52 22 52s8-30 34-30 34 30 34 30 14-22 22-52c-4-34-22-58-56-64z', fill: 'url(#orb-veil)', opacity: '.85' }),
    svg('path', { class: 'fold', d: 'M100 30c-10 22-12 60-6 116M100 30c10 22 12 60 6 116', stroke: 'rgba(255,255,255,.55)', 'stroke-width': '1', fill: 'none' }),
    svg('path', { d: 'M100 22l4 8-4 8-4-8z', fill: '#e8d6ad' }));
}
/** An envelope whose flap gently opens. */
function envelopeHero() {
  return svg('svg', { class: 'envelope-hero', viewBox: '0 0 120 84', 'aria-hidden': 'true' },
    svg('rect', { x: '6', y: '14', width: '108', height: '64', rx: '8', fill: '#fffaf0', stroke: '#b89a5e', 'stroke-width': '1.5' }),
    svg('path', { d: 'M8 74l42-30M112 74L70 44', stroke: '#e3d2ab', 'stroke-width': '1.5', fill: 'none' }),
    svg('path', { class: 'flap', d: 'M6 16l54 38 54-38', fill: '#f4e8cc', stroke: '#b89a5e', 'stroke-width': '1.5', 'stroke-linejoin': 'round' }),
    svg('circle', { cx: '60', cy: '52', r: '9', fill: '#5b2a9e' }),
    svg('text', { x: '60', y: '56', 'text-anchor': 'middle', fill: '#e9ddff', 'font-size': '10', 'font-style': 'italic', 'font-family': 'Georgia, serif' }, 'U'));
}
const HEART_PATH = 'M100 178C58 146 14 112 14 64 14 36 36 16 62 16c17 0 30 9 38 22 8-13 21-22 38-22 26 0 48 20 48 48 0 48-44 82-86 114z';
const HEART_FILL = { offered: .32, love_letters: .45, first_date_decision: .58, date_scheduling: .68, date_scheduled: .78, post_date_decision: .88, unveiled: 1, relationship: 1 };
let heartIds = 0;
/** A neon violet heart. `fill` from 0 (empty, waiting) to 1 (full, unveiled). */
function heart(fill = 0, label = '') {
  const id = `h${++heartIds}`;
  const level = svg('g', { class: 'level' },
    svg('path', { class: 'wave', d: 'M-80 8q25-12 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0V220H-80z', fill: `url(#${id}-liquid)` }));
  level.style.setProperty('--fill-y', `${Math.round((1 - fill) * 178 + 6)}px`);
  return svg('svg', { class: `heart glossy${fill >= 1 ? ' full' : ''}`, viewBox: '0 0 200 190', role: 'img', 'aria-label': label || (fill > 0 ? 'Your heart is filling' : 'Waiting for your introduction') },
    svg('defs', {},
      svg('radialGradient', { id: `${id}-depth`, cx: '50%', cy: '40%', r: '65%' },
        svg('stop', { offset: '.55', 'stop-color': 'rgba(0,0,0,0)' }), svg('stop', { offset: '1', 'stop-color': 'rgba(20,4,45,.55)' })),
      svg('linearGradient', { id: `${id}-shine`, x1: '0', y1: '0', x2: '0', y2: '1' },
        svg('stop', { offset: '0', 'stop-color': 'rgba(255,255,255,.95)' }), svg('stop', { offset: '1', 'stop-color': 'rgba(255,255,255,0)' })),
      svg('linearGradient', { id: `${id}-liquid`, x1: '0', y1: '0', x2: '0', y2: '1' },
        svg('stop', { offset: '0', 'stop-color': '#d9b8ff' }), svg('stop', { offset: '.35', 'stop-color': '#9b5cf0' }), svg('stop', { offset: '1', 'stop-color': '#4b1d8f' })),
      svg('filter', { id: `${id}-glow`, x: '-40%', y: '-40%', width: '180%', height: '180%' },
        svg('feGaussianBlur', { stdDeviation: '7', result: 'b' }),
        svg('feMerge', {}, svg('feMergeNode', { in: 'b' }), svg('feMergeNode', { in: 'b' }), svg('feMergeNode', { in: 'SourceGraphic' }))),
      svg('clipPath', { id: `${id}-clip` }, svg('path', { d: HEART_PATH }))),
    svg('path', { class: 'halo', d: HEART_PATH, fill: 'none', stroke: '#a66bff', 'stroke-width': '10', opacity: '.55', filter: `url(#${id}-glow)` }),
    fill > 0 ? svg('g', { 'clip-path': `url(#${id}-clip)` }, level,
      // depth shading and a polished highlight make the liquid read as glossy glass
      svg('path', { d: HEART_PATH, fill: `url(#${id}-depth)` }),
      svg('path', { class: 'shine', d: 'M44 46c8-16 30-22 44-10-10 4-22 14-28 30-9-2-18-8-16-20z', fill: `url(#${id}-shine)` }),
      svg('ellipse', { cx: '146', cy: '50', rx: '9', ry: '5', fill: 'rgba(255,255,255,.5)', transform: 'rotate(-30 146 50)' })) : svg('g', {}),
    svg('path', { class: 'outline', d: HEART_PATH, fill: 'none', stroke: '#f1e2ff', 'stroke-width': '3.2', 'stroke-linejoin': 'round', filter: `url(#${id}-glow)` }));
}

/** A one-time shower of small glossy hearts (the unveiling only). */
function shower() {
  const mini = () => svg('svg', { viewBox: '0 0 200 190', 'aria-hidden': 'true' },
    svg('defs', {}, svg('radialGradient', { id: 'mini-gloss', cx: '35%', cy: '30%' },
      svg('stop', { offset: '0', 'stop-color': '#f3e4ff' }), svg('stop', { offset: '.4', 'stop-color': '#b27cf5' }), svg('stop', { offset: '1', 'stop-color': '#5b2a9e' }))),
    svg('path', { d: HEART_PATH, fill: 'url(#mini-gloss)' }),
    svg('path', { d: 'M44 46c8-16 30-22 44-10-10 4-22 14-28 30-9-2-18-8-16-20z', fill: 'rgba(255,255,255,.7)' }));
  const spots = [[-120, 18, .1, -18], [-80, 26, .5, 10], [-40, 16, .25, -8], [10, 30, .7, 14], [55, 20, .15, -12], [95, 24, .45, 20], [130, 16, .85, -6], [-150, 14, 1, 8], [160, 22, .3, -16]];
  return h('div', { class: 'shower', 'aria-hidden': 'true' }, spots.map(([x, size, delay, rot]) => {
    const el = h('span', {}, mini());
    el.style.setProperty('--x', `${x}px`); el.style.setProperty('--s', `${size}px`);
    el.style.setProperty('--d', `${delay}s`); el.style.setProperty('--r', `${rot}deg`);
    return el;
  }));
}

let nextMood = '';
/** Use the night-sky look for the next screen. */
function moment() { nextMood = 'moment'; }
/** Two wedding rings, champagne and royal purple. */
function rings() {
  return svg('svg', { class: 'rings', viewBox: '0 0 128 84', 'aria-hidden': 'true' },
    svg('circle', { cx: '50', cy: '48', r: '26', fill: 'none', stroke: '#b89a5e', 'stroke-width': '5' }),
    svg('circle', { cx: '78', cy: '48', r: '26', fill: 'none', stroke: '#5b2a9e', 'stroke-width': '5' }),
    svg('path', { d: 'M50 22l-6-8h12z', fill: '#efe2c2', stroke: '#b89a5e', 'stroke-width': '1.5', 'stroke-linejoin': 'round' }));
}
/** A small gold flourish to close a heading. */
function flourish() {
  return svg('svg', { class: 'flourish', viewBox: '0 0 92 14', 'aria-hidden': 'true' },
    svg('path', { d: 'M2 7h32M58 7h32', stroke: 'currentColor', 'stroke-width': '1', fill: 'none' }),
    svg('path', { d: 'M46 2l5 5-5 5-5-5z', fill: 'currentColor' }));
}
/** The wax seal on the veil. */
function seal() {
  return svg('svg', { class: 'seal', viewBox: '0 0 40 40', 'aria-hidden': 'true' },
    svg('defs', {}, svg('radialGradient', { id: 'wax', cx: '35%', cy: '30%' },
      svg('stop', { offset: '0', 'stop-color': '#9a6df0' }), svg('stop', { offset: '1', 'stop-color': '#4b1d8f' }))),
    svg('circle', { cx: '20', cy: '20', r: '18', fill: 'url(#wax)' }),
    svg('circle', { cx: '20', cy: '20', r: '13.5', fill: 'none', stroke: 'rgba(255,255,255,.35)', 'stroke-width': '1' }),
    svg('path', { d: 'M20 27s-7-4.3-7-9.4A4 4 0 0 1 20 15a4 4 0 0 1 7 2.6c0 5.1-7 9.4-7 9.4z', fill: 'rgba(255,255,255,.85)' }));
}

async function api(method, path, body) {
  const res = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(data?.details?.join(' ') || data?.message || 'Something went wrong.');
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(msg) {
  toastEl.textContent = msg;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { toastEl.textContent = ''; }, 4000);
}

/** Wraps an action: disables the button, shows errors inline, re-renders on success. */
function act(fn, { then = render, message } = {}) {
  return async (ev) => {
    ev?.preventDefault?.();
    const btn = ev?.submitter ?? ev?.currentTarget;
    if (btn && 'disabled' in btn) btn.disabled = true;
    try {
      await fn(ev);
      if (message) toast(message);
      await then();
    } catch (e) {
      toast(e.message);
      if (e.status === 401) await render();
    } finally {
      if (btn && 'disabled' in btn) btn.disabled = false;
    }
  };
}

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function when(iso) {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

let lastView = '';
function show(...nodes) {
  const list = nodes.flat().filter((n) => n !== null && n !== undefined && n !== false);
  document.body.dataset.mood = nextMood;
  nextMood = '';
  main.replaceChildren(...list);
  const view = location.hash + '|' + (main.querySelector('h1')?.textContent ?? '');
  if (view !== lastView) {
    main.classList.remove('enter');
    void main.offsetWidth; // restart the entrance animation
    main.classList.add('enter');
    window.scrollTo({ top: 0 });
    lastView = view;
  }
  main.focus({ preventScroll: true });
  window.dispatchEvent(new Event('unveiled:rendered'));
}

// ---------- navigation ----------

const routes = {
  '#/': journeyPage,
  '#/past': pastPage,
  '#/safety': safetyPage,
  '#/updates': updatesPage,
};

async function renderNav(signedIn) {
  const top = document.getElementById('top-actions');
  if (!signedIn) { nav.replaceChildren(); top.replaceChildren(); return; }
  let unread = 0;
  try { unread = (await api('GET', '/v1/me/notifications')).notifications.filter((n) => !n.read).length; } catch { /* ignore */ }
  const here = location.hash || '#/';
  const tab = (href, label, key, extra) => h('a', { href, 'aria-current': here === href ? 'page' : false }, ICONS[key](), h('span', {}, label), extra);
  nav.replaceChildren(
    tab('#/', 'Journey', 'journey'),
    tab('#/past', 'Past', 'past'),
    tab('#/updates', 'Updates', 'updates', unread ? h('span', { class: 'badge', 'aria-label': `${unread} unread` }, unread > 9 ? '9+' : unread) : null),
    tab('#/safety', 'Safety', 'safety'),
  );
  top.replaceChildren(h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Sign out', title: 'Sign out',
    onclick: act(() => api('POST', '/v1/auth/logout'), { message: 'Signed out. Until next time.' }) }, ICONS.signout()));
}

async function render() {
  let me = null;
  try { me = await api('GET', '/v1/me'); } catch (e) { if (e.status !== 401) throw e; }
  await renderNav(Boolean(me));
  if (!me) return authPage();
  const page = routes[location.hash] ?? journeyPage;
  return page(me);
}

window.addEventListener('hashchange', () => render());

// ---------- sign in / create account ----------

function authPage(mode = 'signin') {
  const signin = mode === 'signin';
  const form = h('form', { class: 'panel', onsubmit: act(async (ev) => {
    const d = formData(ev.target);
    if (signin) await api('POST', '/v1/auth/login', { email: d.email, password: d.password });
    else await api('POST', '/v1/auth/register', { email: d.email, password: d.password, dateOfBirth: d.dateOfBirth, acceptedPolicyVersion: d.terms ? '2026-12' : '' });
  }) },
    h('label', { for: 'email' }, 'Email'),
    h('input', { id: 'email', name: 'email', type: 'email', autocomplete: 'email', required: true }),
    h('label', { for: 'password' }, 'Password', signin ? null : h('span', { class: 'hint' }, 'At least 12 characters. A short sentence works well.')),
    h('input', { id: 'password', name: 'password', type: 'password', autocomplete: signin ? 'current-password' : 'new-password', required: true, minlength: signin ? false : 12 }),
    signin ? null : [
      h('label', { for: 'dob' }, 'Date of birth', h('span', { class: 'hint' }, 'Unveiled is for adults 18 and over. We verify this.')),
      h('input', { id: 'dob', name: 'dateOfBirth', type: 'date', required: true }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'terms', required: true }), 'I agree to the terms and privacy policy.'),
    ],
    h('div', { class: 'actions' },
      h('button', { type: 'submit' }, signin ? 'Sign in' : 'Create account'),
      h('button', { type: 'button', class: 'quiet', onclick: () => authPage(signin ? 'register' : 'signin') },
        signin ? 'New here? Create an account' : 'Already a member? Sign in')),
  );
  moment();
  show(
    h('div', { class: 'hero' },
      rings(),
      h('p', { class: 'promise' }, 'Love, beyond the obvious.'),
      h('h1', {}, 'No swiping. One introduction at a time.'),
      h('p', { class: 'lede' }, 'Write first. Meet next. See each other last.')),
    form,
  );
}

// ---------- onboarding ----------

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

function scale(name, labels, checkedIndex) {
  return h('div', { class: 'scale', role: 'radiogroup' },
    labels.map((l, i) => h('label', {}, h('input', { type: 'radio', name, value: i + 1, required: true, checked: i === checkedIndex }), h('span', {}, l))));
}

function onboardingPage() {
  const form = h('form', { onsubmit: act(async (ev) => {
    const d = formData(ev.target);
    await api('PUT', '/v1/me/profile', {
      firstName: d.firstName, dateOfBirth: d.dateOfBirth, gender: d.gender, seekingGenders: [d.seeking],
      city: d.city, countryCode: d.countryCode, intent: d.intent, about: d.about || undefined,
    });
    const attributes = { faith: d.faith, wants_children: d.wants_children };
    const nonNegotiables = {};
    if (d.faith_required) nonNegotiables.faith = [d.faith];
    if (d.children_required) nonNegotiables.wants_children = [d.wants_children];
    await api('PUT', '/v1/me/matching', {
      ageMin: Number(d.ageMin), ageMax: Number(d.ageMax), attributes, nonNegotiables,
      answers: QUESTIONS.map(([key, dimension]) => ({ questionKey: key, dimension, value: Number(d[key]), importance: Number(d[`${key}_imp`]) })),
    });
  }, { message: 'Profile saved.' }) },
    h('div', { class: 'panel' },
      h('h2', {}, 'About you'),
      h('p', { class: 'muted' }, 'Only you can see this until you are unveiled to a match.'),
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: 'fn' }, 'First name'), h('input', { id: 'fn', name: 'firstName', type: 'text', required: true, maxlength: 50, autocomplete: 'given-name' })),
        h('div', {}, h('label', { for: 'dob2' }, 'Date of birth'), h('input', { id: 'dob2', name: 'dateOfBirth', type: 'date', required: true }))),
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: 'g' }, 'I am a'), h('select', { id: 'g', name: 'gender' }, h('option', { value: 'woman' }, 'Woman'), h('option', { value: 'man' }, 'Man'))),
        h('div', {}, h('label', { for: 's' }, 'I would like to meet a'), h('select', { id: 's', name: 'seeking' }, h('option', { value: 'man' }, 'Man'), h('option', { value: 'woman' }, 'Woman')))),
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: 'c' }, 'City'), h('input', { id: 'c', name: 'city', type: 'text', required: true, autocomplete: 'address-level2' })),
        h('div', {}, h('label', { for: 'cc' }, 'Country'), h('select', { id: 'cc', name: 'countryCode' }, ['US', 'CA', 'GB'].map((c) => h('option', { value: c }, c))))),
      h('label', { for: 'i' }, 'I am looking for'),
      h('select', { id: 'i', name: 'intent' }, h('option', { value: 'marriage' }, 'Marriage'), h('option', { value: 'long_term' }, 'A serious long-term relationship')),
      h('label', { for: 'ab' }, 'A few words about you', h('span', { class: 'hint' }, 'Shown only after you are unveiled.')),
      h('textarea', { id: 'ab', name: 'about', maxlength: 2000 }),
    ),
    h('div', { class: 'panel' },
      h('h2', {}, 'What matters to you'),
      h('p', { class: 'muted' }, 'We compare answers in both directions and only introduce people who suit each other.'),
      QUESTIONS.map(([key, , text]) => h('fieldset', {},
        h('legend', {}, text),
        scale(key, AGREE, 2),
        h('p', { class: 'muted', style: false }, 'How much does this matter to you?'),
        scale(`${key}_imp`, IMPORTANCE, 1),
      )),
    ),
    h('div', { class: 'panel' },
      h('h2', {}, 'Your must-haves'),
      h('label', { for: 'f' }, 'My faith'),
      h('select', { id: 'f', name: 'faith' }, FAITHS.map((f) => h('option', { value: f }, f[0].toUpperCase() + f.slice(1)))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'faith_required' }), 'Only introduce me to people who share my faith'),
      h('label', { for: 'wc' }, 'Do you want children?'),
      h('select', { id: 'wc', name: 'wants_children' }, h('option', { value: 'yes' }, 'Yes'), h('option', { value: 'no' }, 'No'), h('option', { value: 'open' }, 'Open to it')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'children_required' }), 'Only introduce me to people who answered the same'),
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: 'amin' }, 'Age from'), h('input', { id: 'amin', name: 'ageMin', type: 'text', inputmode: 'numeric', value: '25', required: true })),
        h('div', {}, h('label', { for: 'amax' }, 'Age to'), h('input', { id: 'amax', name: 'ageMax', type: 'text', inputmode: 'numeric', value: '40', required: true }))),
    ),
    h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Save my profile')),
  );
  show(h('h1', {}, 'Tell us who you are'), h('p', { class: 'lede' }, 'This takes about five minutes. There are no photos to judge and no profiles to browse.'), form);
}

// ---------- journey ----------

const STEPS = ['Introduced', 'Love letters', 'Decide to meet', 'Plan the date', 'The date', 'After the date', 'Unveiled'];
const STAGE_STEP = { offered: 0, love_letters: 1, first_date_decision: 2, date_scheduling: 3, date_scheduled: 4, post_date_decision: 5, unveiled: 6, relationship: 6 };

function journeyBar(stage) {
  const now = STAGE_STEP[stage] ?? 0;
  return h('ol', { class: 'journey', 'aria-label': 'Your journey' },
    STEPS.map((s, i) => h('li', { 'data-state': i < now ? 'done' : i === now ? 'now' : 'next', 'aria-current': i === now ? 'step' : false },
      h('span', { class: 'n' }, i + 1), h('span', { class: 'label' }, s))));
}

function themeChips(match) {
  const themes = (match.introduction?.themes ?? []).join(' ').toLowerCase();
  const chips = THEME_CHIPS.filter(([key]) => themes.includes(key));
  return chips.length ? h('div', { class: 'chips', role: 'list', 'aria-label': 'What you share' },
    chips.map(([, label, ic]) => h('div', { class: 'chip', role: 'listitem' }, ICONS[ic](), label))) : null;
}
function topicTags(match) {
  const topics = (match.introduction?.suggestedTopics ?? []).join(' ').toLowerCase();
  const tags = TOPIC_WORDS.filter(([k]) => topics.includes(k)).map(([, l]) => l);
  return tags.length ? h('div', { class: 'topics', 'aria-label': 'Things to write about' }, tags.map((t) => h('span', {}, t))) : null;
}
/** Your match, still veiled. */
function veil(match, { compact = false } = {}) {
  if (compact) {
    return h('section', { class: 'veil', 'aria-label': 'Your match, still veiled' }, seal(),
      h('p', { class: 'who' }, 'Someone whose values meet yours'), themeChips(match));
  }
  return h('section', { class: 'center', 'aria-label': 'Your match, still veiled' },
    heart(HEART_FILL[match.stage] ?? .32, 'An introduction — your heart begins to fill'), themeChips(match), topicTags(match));
}

async function journeyPage() {
  const me = await api('GET', '/v1/me');
  let profile = null;
  try { profile = await api('GET', '/v1/me/profile'); } catch (e) { if (e.status !== 404) throw e; }
  if (!profile) return onboardingPage();

  if (me.status === 'pending_verification') {
    return show(h('h1', {}, `Welcome, ${profile.firstName}`),
      h('p', { class: 'lede' }, 'We are checking your identity. This keeps everyone on Unveiled safe, and usually takes a day.'),
      h('div', { class: 'quiet' }, 'While you wait, add a trusted contact in Safety. They are only told where and when your dates are.'));
  }
  if (me.status === 'paused') {
    return show(h('h1', {}, 'Your introductions are paused'),
      h('p', {}, 'We paused introductions because a question was left unanswered. Resume whenever you are ready.'),
      h('div', { class: 'actions' }, h('button', { onclick: act(() => api('POST', '/v1/me/matching/resume'), { message: 'Introductions resumed.' }) }, 'Resume introductions')));
  }

  const { match } = await api('GET', '/v1/me/match');
  if (!match) return waitingPage(profile);
  const stagePage = STAGE_PAGES[match.stage];
  show(journeyBar(match.stage), ...(await stagePage(match)), leaveControls(match));
}

async function waitingPage(profile) {
  const fb = (await api('GET', '/v1/me/feedback')).feedback;
  moment();
  show(
    h('div', { class: 'center' },
      h('h1', {}, `We are looking for your introduction, ${profile.firstName}`),
      heart(0),
      h('p', { class: 'heart-caption' }, 'Your heart fills when you are matched.'),
      h('div', { class: 'status-row', role: 'list', 'aria-label': 'Your matchmaking status' },
        h('span', { class: 'status-pill ok', role: 'listitem' }, 'Matchmaking on'),
        h('span', { class: 'status-pill ok', role: 'listitem' }, 'Profile complete'),
        h('span', { class: 'status-pill', role: 'listitem' }, profile.city)),
      h('p', { class: 'muted' }, 'We only introduce people who suit each other. Good things take a little time.')),
    fb.length ? h('section', { class: 'panel' }, h('h2', {}, 'Feedback you have received'),
      fb.map((f) => h('div', { class: 'quiet' }, h('p', {}, f.message), f.note ? h('p', { class: 'letter' }, f.note) : null))) : null,
    h('p', { class: 'center' }, h('a', { href: '#/past' }, 'Past connections and second chances')),
  );
}

const respondBy = (m) => (m.respondBy ? h('p', { class: 'muted' }, `Please respond by ${when(m.respondBy)}.`) : null);

function decisionBlock(match, question, yesLabel, noLabel) {
  const d = match.decision;
  if (d?.own) {
    return [h('div', { class: 'panel center' }, h('p', {}, `You said ${d.own === 'yes' ? 'yes.' : 'no.'}`),
      h('p', { class: 'muted' }, d.own === 'yes' ? 'Your match can see you are interested.' : 'Thank you for being honest.'))];
  }
  const interest = d?.otherInterested
    ? h('div', { class: 'interest', role: 'status' }, ICONS.journey(), 'Your match would like to meet you. No pressure — only what feels right.')
    : null;
  return [interest, h('section', { class: 'center' }, h('h2', {}, question),
    h('div', { class: 'big-choice' },
      h('button', { onclick: act(() => api('POST', '/v1/me/match/decision', { decision: 'yes' }), { message: 'Saved.' }) }, yesLabel),
      h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/decision', { decision: 'no' }), { message: 'Saved.' }) }, noLabel)),
    respondBy(match))];
}

const STAGE_PAGES = {
  async offered(m) {
    moment();
    return [h('div', { class: 'center' }, h('h1', {}, 'You have an introduction'), h('p', { class: 'lede' }, 'Someone whose values meet yours.')),
      veil(m), ...decisionBlock(m, 'Write to each other?', 'Yes, start writing', 'Not for me')];
  },

  async love_letters(m) {
    const mine = m.letters.filter((l) => l.from === 'you');
    const theirs = m.letters.filter((l) => l.from === 'them');
    const owed = theirs.find((l) => !l.answer);
    const waitingForAnswer = mine.find((l) => !l.answer);
    const canAsk = mine.length < 3 && !waitingForAnswer;
    const done = mine.length === 3 && theirs.length === 3 && !owed && !waitingForAnswer;
    return [
      h('div', { class: 'center' }, envelopeHero(), h('h1', {}, 'Love letters'),
        h('p', { class: 'muted' }, 'Three questions each, one at a time.')),
      h('div', { class: 'dots', role: 'group', 'aria-label': `You have asked ${mine.length} of 3; they have asked ${theirs.length} of 3` },
        h('div', {}, h('span', {}, [0, 1, 2].map((i) => h('i', { class: i < mine.length ? 'on' : '' }))), 'You'),
        h('div', {}, h('span', {}, [0, 1, 2].map((i) => h('i', { class: i < theirs.length ? 'on' : '' }))), 'Them')),
      h('ol', { class: 'letters', 'aria-label': 'Your letters' }, m.letters.map((l) =>
        h('li', { class: `letter ${l.from === 'you' ? 'mine' : ''}` },
          h('span', { class: 'from' }, l.from === 'you' ? `Your question ${l.number}` : `Their question ${l.number}`), l.question,
          l.answer ? h('div', { class: 'answer' }, h('span', { class: 'from' }, l.from === 'you' ? 'Their answer' : 'Your answer'), l.answer)
            : h('div', { class: 'answer muted' }, l.from === 'you' ? 'Sealed and on its way — waiting for their answer.' : 'Waiting for your answer.')))),
      owed ? h('form', { class: 'panel', onsubmit: act((ev) => api('POST', '/v1/me/match/answers', { answer: formData(ev.target).answer }), { message: 'Your answer is sealed and sent.' }) },
        h('label', { for: 'ans' }, 'Your answer to their question'),
        h('textarea', { id: 'ans', name: 'answer', required: true, maxlength: 1500 }),
        h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Send answer'))) : null,
      canAsk ? h('form', { class: 'panel', onsubmit: act((ev) => api('POST', '/v1/me/match/questions', { question: formData(ev.target).question }), { message: 'Your question is sealed and sent.' }) },
        h('label', { for: 'q' }, `Your question ${mine.length + 1} of 3`),
        h('textarea', { id: 'q', name: 'question', required: true, maxlength: 500 }),
        h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Send question'))) : null,
      done ? h('p', { class: 'quiet' }, 'All six letters are answered. You will be asked whether you would like to meet.') : null,
      respondBy(m),
    ];
  },

  async first_date_decision(m) {
    moment();
    return [h('div', { class: 'center' }, h('h1', {}, 'Would you like to meet?')), veil(m),
      ...decisionBlock(m, 'Meet for a first date?', 'Yes, I would like to meet', 'No, thank you')];
  },

  async date_scheduling(m) {
    const d = m.date;
    const out = [h('h1', {}, 'Planning your date'), veil(m, { compact: true })];
    if (!d.availabilityShared) {
      out.push(h('form', { class: 'panel', onsubmit: act(async (ev) => {
        const f = formData(ev.target);
        const windows = [1, 2, 3].filter((i) => f[`start${i}`] && f[`end${i}`])
          .map((i) => ({ start: new Date(f[`start${i}`]).toISOString(), end: new Date(f[`end${i}`]).toISOString() }));
        await api('POST', '/v1/me/match/availability', { windows, budget: f.budget, generalArea: f.area, preferredActivity: f.activity, accessibilityNeeds: f.access || undefined, dietaryNeeds: f.diet || undefined });
      }, { message: 'Thank you. EverVow will find a time that suits you both.' }) },
        h('h2', {}, 'When are you free?'),
        h('p', { class: 'muted' }, 'EverVow arranges a public place and time. Your match does not see your availability.'),
        [1, 2, 3].map((i) => h('div', { class: 'row' },
          h('div', {}, h('label', { for: `s${i}` }, `From${i > 1 ? ' (optional)' : ''}`), h('input', { id: `s${i}`, name: `start${i}`, type: 'datetime-local', required: i === 1 })),
          h('div', {}, h('label', { for: `e${i}` }, 'Until'), h('input', { id: `e${i}`, name: `end${i}`, type: 'datetime-local', required: i === 1 })))),
        h('label', { for: 'b' }, 'Budget'),
        h('select', { id: 'b', name: 'budget' }, h('option', { value: 'low' }, 'Simple — coffee or a walk'), h('option', { value: 'medium', selected: true }, 'Moderate — lunch or dinner'), h('option', { value: 'high' }, 'Special occasion')),
        h('label', { for: 'ar' }, 'General area', h('span', { class: 'hint' }, 'A neighbourhood, not your address.')),
        h('input', { id: 'ar', name: 'area', type: 'text', required: true, maxlength: 80 }),
        h('label', { for: 'pa' }, 'What would you enjoy?'),
        h('select', { id: 'pa', name: 'activity' },
          [['open', 'Happy with anything'], ['coffee', 'Coffee and conversation'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['picnic', 'A picnic'], ['museum', 'A museum or gallery']]
            .map(([v, l]) => h('option', { value: v }, l))),
        h('label', { for: 'acc' }, 'Accessibility needs (optional)', h('span', { class: 'hint' }, 'Shared only with the EverVow scheduler.')),
        h('input', { id: 'acc', name: 'access', type: 'text', maxlength: 300 }),
        h('label', { for: 'diet' }, 'Dietary requirements (optional)'),
        h('input', { id: 'diet', name: 'diet', type: 'text', maxlength: 300 }),
        h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Share my availability'))));
    } else if (!d.plan || d.plan.status !== 'proposed') {
      out.push(h('p', { class: 'quiet' }, 'Thank you. EverVow is arranging a time and place that suit you both.'));
    } else if (d.yourResponse === 'confirm') {
      out.push(planFacts(d.plan), h('p', { class: 'quiet' }, 'You have confirmed. Waiting for your match to confirm too.'));
    } else {
      out.push(planFacts(d.plan), h('div', { class: 'actions' },
        h('button', { onclick: act(() => api('POST', '/v1/me/match/date-response', { response: 'confirm' }), { message: 'Confirmed.' }) }, 'Confirm this date'),
        h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/date-response', { response: 'cannot_attend' }), { message: 'EverVow will suggest another time.' }) }, 'I cannot make this')));
    }
    out.push(respondBy(m));
    return out;
  },

  async date_scheduled(m) {
    moment();
    const d = m.date;
    const p = d.plan;
    const start = new Date(p.startsAt);
    return [
      h('div', { class: 'center' }, h('h1', {}, 'Your date is confirmed')),
      h('section', { class: 'ticket', 'aria-label': 'Your date' },
        h('div', { class: 'top' },
          h('div', { class: 'day' }, start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })),
          h('div', { class: 'time' }, `${start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} – ${new Date(p.endsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`),
          h('div', { class: 'place' }, `${p.activity[0].toUpperCase() + p.activity.slice(1)} at ${p.venue}`),
          h('div', { class: 'addr' }, p.address)),
        h('div', { class: 'stub' }, h('span', {}, 'Ask for'), h('strong', {}, p.bookingName))),
      h('section', { class: 'panel words' },
        h('h2', {}, 'Your meeting words'),
        h('p', { class: 'muted' }, 'Say them to each other when you meet.'),
        h('p', { class: 'code', 'aria-label': `Your words: ${d.yourMeetingCode}` }, titleCase(d.yourMeetingCode)),
        d.meetingCodes.youConfirmedTheirs
          ? h('p', { class: 'status-pill ok' }, 'You heard their words')
          : h('form', { onsubmit: act(async (ev) => {
            const r = await api('POST', '/v1/me/match/meeting-code', { code: formData(ev.target).code });
            toast(r.confirmed ? 'Their words match. Enjoy your evening.' : r.message);
          }) },
            h('label', { for: 'mc' }, 'Their words'),
            h('input', { id: 'mc', name: 'code', type: 'text', required: true, maxlength: 30, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'e.g. golden lantern' }),
            h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Check their words'))),
        d.meetingCodes.theyConfirmedYours ? h('p', { class: 'status-pill ok' }, 'They heard your words') : null),
      h('div', { class: 'checkins', role: 'group', 'aria-label': 'Check in with EverVow' },
        h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/check-in', { kind: 'arrived' }), { message: 'Arrival noted.' }) }, ICONS.pin(), 'I have arrived'),
        h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/check-in', { kind: 'mid_date_ok' }), { message: 'Thanks for checking in.' }) }, ICONS.smile(), 'All is well'),
        h('button', { class: 'safe', onclick: act(() => api('POST', '/v1/me/match/check-in', { kind: 'safe' }), { message: 'Glad you are safe.' }) }, ICONS.home(), 'Home safe')),
      h('button', { class: 'alarm sos', onclick: act(async () => {
        const r = await api('POST', '/v1/me/match/check-in', { kind: 'emergency' });
        alertBox(r.guidance);
      }, { then: async () => {} /* keep the emergency guidance on screen; do not re-render */ }) }, 'I need help now'),
      h('div', { id: 'guidance', role: 'alert' }, ...guidanceNodes()),
      h('p', { class: 'muted center' }, 'Not confirmed safe within an hour of the end? We will check on you.'),
      h('div', { class: 'actions' }, h('button', { class: 'quiet', onclick: act(() => api('POST', '/v1/me/match/date-cancel'), { message: 'Date cancelled. EverVow will suggest another time.' }) }, 'Cancel and reschedule')),
    ];
  },

  async post_date_decision(m) {
    moment();
    return [h('div', { class: 'center' }, h('h1', {}, 'How did it go?'), heart(HEART_FILL.post_date_decision, 'Almost full'),
      h('p', { class: 'lede' }, 'Answer alone, in your own time. Two yeses lift the veil.')),
      ...decisionBlock(m, 'See each other again?', 'Yes, I would like that', 'No, thank you')];
  },

  async unveiled(m) {
    moment();
    const p = await api('GET', '/v1/me/match/profile');
    return [h('div', { class: 'center' }, h('h1', {}, 'You are unveiled'), heart(1, 'Your heart is full'), shower(), h('p', { class: 'promise' }, 'Love, beyond the obvious.')),
      h('section', { class: 'reveal', 'aria-label': `${p.firstName}'s profile` },
        h('div', { class: 'monogram', 'aria-hidden': 'true' }, p.firstName[0]),
        h('p', { class: 'name' }, `${p.firstName}, ${p.age}`),
        h('div', { class: 'topics' }, h('span', {}, p.city), h('span', {}, p.intent === 'marriage' ? 'Marriage' : 'Long-term'),
          ...Object.entries(p.attributes).map(([k, v]) => h('span', {}, k === 'wants_children'
            ? ({ yes: 'Wants children', no: 'No children', open: 'Open to children' }[v] ?? titleCase(v)) : titleCase(v)))),
        p.about ? h('p', { class: 'about' }, `“${p.about}”`) : null),
      h('p', { class: 'muted center' }, 'Share contact details only if you both want to.'),
      h('div', { class: 'big-choice' }, h('button', { onclick: act(() => api('POST', '/v1/me/match/relationship-mode'), { message: 'Saved. If they choose it too, introductions pause for you both.' }) }, 'Pause introductions and see where this goes'))];
  },

  async relationship(m) {
    const [prompts, ms] = await Promise.all([api('GET', '/v1/me/match/prompts'), api('GET', '/v1/me/milestones')]);
    return [
      h('h1', {}, 'Together'), flourish(), await partnerCard(),
      h('section', { class: 'panel' }, h('h2', {}, 'Something to talk about'), h('ul', {}, prompts.prompts.map((p) => h('li', {}, p)))),
      h('section', { class: 'panel' }, h('h2', {}, 'Milestones'),
        ms.milestones.length ? h('ul', {}, ms.milestones.map((x) => h('li', {},
          `${x.kind[0].toUpperCase() + x.kind.slice(1)}, ${new Date(`${x.occurredOn}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}${x.note ? ` — ${x.note}` : ''} `,
          x.confirmed ? h('span', { class: 'status-pill ok' }, 'Confirmed by you both')
            : x.proposedByYou ? h('span', { class: 'status-pill' }, 'Waiting for your partner')
              : h('button', { class: 'quiet', onclick: act(() => api('POST', `/v1/me/milestones/${x.id}/confirm`), { message: 'Milestone confirmed.' }) }, 'Confirm')))) : h('p', { class: 'muted' }, 'None yet. Your partner confirms each one.'),
        h('form', { onsubmit: act((ev) => { const f = formData(ev.target); return api('POST', '/v1/me/milestones', { kind: f.kind, occurredOn: f.on, note: f.note || undefined }); }, { message: 'Added. Your partner will be asked to confirm.' }) },
          h('div', { class: 'row' },
            h('div', {}, h('label', { for: 'mk' }, 'Milestone'), h('select', { id: 'mk', name: 'kind' }, ['exclusive', 'engaged', 'married', 'anniversary', 'other'].map((k) => h('option', { value: k }, k[0].toUpperCase() + k.slice(1))))),
            h('div', {}, h('label', { for: 'mo' }, 'Date'), h('input', { id: 'mo', name: 'on', type: 'date', required: true }))),
          h('label', { for: 'mn' }, 'Note (optional)'), h('input', { id: 'mn', name: 'note', type: 'text', maxlength: 500 }),
          h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'secondary' }, 'Add milestone')))),
      h('section', { class: 'panel' }, h('h2', {}, 'EverVow Weddings and your story'),
        h('p', {}, 'Nothing is shared unless you both agree, and either of you can change your mind at any time.'),
        h('div', { class: 'actions' },
          h('button', { class: 'secondary', onclick: act(async () => { const r = await api('PUT', '/v1/me/match/weddings', { consent: true }); toast(r.status === 'referred' ? 'EverVow Weddings will be in touch by email.' : 'Saved. We will share your details once your partner agrees too.'); }) }, 'Ask EverVow Weddings to contact us'),
          h('button', { class: 'secondary', onclick: act(async () => { const r = await api('PUT', '/v1/me/match/story-consent', { consent: true }); toast(r.bothConsented ? 'Thank you for letting us share your story.' : 'Saved. We will only share it if your partner agrees too.'); }) }, 'Let EverVow share our story'),
          h('button', { class: 'quiet', onclick: act(async () => { await api('PUT', '/v1/me/match/weddings', { consent: false }); await api('PUT', '/v1/me/match/story-consent', { consent: false }); }, { message: 'Your consent has been withdrawn.' }) }, 'Withdraw my consent'))),
    ];
  },
};

const titleCase = (t) => String(t).replace(/\b[a-z]/g, (c) => c.toUpperCase());

function planFacts(p) {
  return h('section', { class: 'panel' }, h('h2', {}, `${p.activity[0].toUpperCase() + p.activity.slice(1)} at ${p.venue}`),
    h('dl', { class: 'facts' },
      h('dt', {}, 'When'), h('dd', {}, `${when(p.startsAt)} – ${new Date(p.endsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`),
      h('dt', {}, 'Where'), h('dd', {}, p.address),
      h('dt', {}, 'Ask for'), h('dd', {}, p.bookingName)),
    h('p', { class: 'muted' }, 'Arrange your own way there and back, and feel free to leave at any time.'));
}

// Emergency guidance survives any re-render of the date screen once the help button has been pressed.
let emergencyGuidance = null;
function guidanceNodes() {
  return emergencyGuidance ? [h('p', { class: 'error' }, emergencyGuidance), h('p', {}, 'EverVow\'s safety team has been alerted.')] : [];
}
function alertBox(text) {
  emergencyGuidance = text;
  document.getElementById('guidance')?.replaceChildren(...guidanceNodes());
}

async function partnerCard() {
  const p = await api('GET', '/v1/me/match/profile');
  return h('section', { class: 'veil lifted', 'aria-label': `${p.firstName}'s profile` },
    h('p', { class: 'who' }, `${p.firstName}, ${p.age}`),
    h('dl', { class: 'facts' },
      h('dt', {}, 'Lives in'), h('dd', {}, p.city),
      h('dt', {}, 'Looking for'), h('dd', {}, p.intent === 'marriage' ? 'Marriage' : 'A long-term relationship'),
      ...Object.entries(p.attributes).flatMap(([k, v]) => [h('dt', {}, k === 'faith' ? 'Faith' : k === 'wants_children' ? 'Wants children' : k), h('dd', {}, String(v)[0].toUpperCase() + String(v).slice(1))])),
    p.about ? h('p', { class: 'letter' }, p.about) : null,
    h('p', { class: 'muted' }, p.note));
}

function leaveControls(match) {
  const unveiled = ['unveiled', 'relationship'].includes(match.stage);
  return h('details', { class: 'quiet' },
    h('summary', {}, 'Leave or report this match'),
    h('p', {}, 'You can leave at any stage without giving a reason.'),
    h('div', { class: 'actions' },
      unveiled
        ? h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/end'), { message: 'Your connection has ended.' }) }, 'End this connection')
        : h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/match/withdraw'), { message: 'You have left this match.' }) }, 'Leave this match'),
      h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/me/block'), { message: 'Blocked. You will never be matched again.' }) }, 'Block'),
      h('a', { class: 'button', href: '#/safety' }, 'Report a concern')));
}

// ---------- past connections and second chance ----------

const REACHED = { introduced: 'Introduced', love_letters: 'Wrote love letters', met_in_person: 'Met in person', unveiled: 'Unveiled' };
const FEEDBACK = [
  ['different_relationship_goals', 'We want different things from a relationship'],
  ['different_values', 'Our values felt different'],
  ['different_family_plans', 'We hope for different things for family'],
  ['no_connection', 'I did not feel a connection'],
  ['prefer_not_to_say', 'I would rather not say'],
];

async function pastPage() {
  const [{ pastConnections }, sc] = await Promise.all([api('GET', '/v1/me/past-connections'), api('GET', '/v1/me/second-chance')]);
  show(
    h('h1', {}, 'Past connections'),
    h('p', { class: 'lede' }, 'You can ask for a second chance once with each person. If they say no, that is final.'),
    sc.incoming.length ? h('section', { class: 'panel' }, h('h2', {}, 'Someone would like a second chance'),
      sc.incoming.map((r) => h('div', { class: 'quiet' },
        h('p', {}, r.firstName ? `${r.firstName} would like to reconnect.` : 'A past introduction would like to reconnect.'),
        r.note ? h('p', { class: 'letter' }, r.note) : null,
        h('div', { class: 'actions' },
          h('button', { onclick: act(async () => { const x = await api('POST', `/v1/me/second-chance/${r.id}`, { action: 'accept' }); toast(x.outcome === 'reconnected' ? 'You are reconnected.' : 'Accepted. You will reconnect when you are both free.'); }) }, 'Reconnect'),
          h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/me/second-chance/${r.id}`, { action: 'decline' }), { message: 'Declined.' }) }, 'No, thank you'))))) : null,
    pastConnections.length === 0 ? h('p', { class: 'quiet' }, 'Nothing here yet. Connections you have closed will appear here.') : null,
    pastConnections.map((c) => {
      const mine = sc.outgoing.find((o) => o.pastConnectionId === c.id);
      return h('section', { class: 'panel' },
        h('h3', {}, c.firstName ?? 'A past introduction', h('span', { class: 'muted' }, ` · ${REACHED[c.reached]} · ended ${new Date(c.closedAt).toLocaleDateString()}`)),
        c.themes.length ? h('p', { class: 'muted' }, c.themes.join('. ')) : null,
        mine ? h('p', { class: 'status-pill' }, mine.status === 'waiting' ? 'Your request is waiting' : mine.status === 'reconnected' ? 'Reconnected' : mine.status === 'declined' ? 'They chose not to reconnect' : `Request ${mine.status}`) : null,
        c.canLeaveFeedback ? h('form', { class: 'subsection', onsubmit: act((ev) => { const f = formData(ev.target); return api('POST', '/v1/me/feedback', { category: f.category, text: f.text || undefined }); }, { message: 'Thank you. Your feedback will be shared kindly.' }) },
          h('h3', {}, 'Share a kind reason (optional)'),
          h('p', { class: 'muted' }, 'It helps them on their journey. Your name is never shown.'),
          h('label', { for: `fb-${c.id}` }, 'Reason'),
          h('select', { id: `fb-${c.id}`, name: 'category' }, FEEDBACK.map(([v, l]) => h('option', { value: v }, l))),
          h('label', { for: `fbt-${c.id}` }, 'A personal note', h('span', { class: 'hint' }, 'Reviewed by our team before it is shared.')),
          h('textarea', { id: `fbt-${c.id}`, name: 'text', maxlength: 600 }),
          h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'secondary' }, 'Send feedback'))) : null,
        c.canAskForSecondChance ? h('form', { class: 'subsection', onsubmit: act(async (ev) => {
          const r = await api('POST', `/v1/me/past-connections/${c.id}/second-chance`, { note: formData(ev.target).note || undefined });
          toast(r.message);
        }) },
          h('h3', {}, 'Changed your mind?'),
          h('label', { for: `n-${c.id}` }, 'A short note (optional)'),
          h('textarea', { id: `n-${c.id}`, name: 'note', maxlength: 300 }),
          h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'secondary' }, 'Ask for a second chance'))) : null,
      );
    }),
  );
}

// ---------- safety ----------

async function safetyPage() {
  show(
    h('h1', {}, 'Safety'),
    h('p', { class: 'lede' }, 'Every date is in a public place arranged by EverVow, and our safety team is on hand while it happens.'),
    h('form', { class: 'panel', onsubmit: act((ev) => { const f = formData(ev.target); return api('PUT', '/v1/me/trusted-contact', { name: f.name, phone: f.phone || undefined, email: f.email || undefined }); }, { message: 'Trusted contact saved.' }) },
      h('h2', {}, 'Your trusted contact'),
      h('p', { class: 'muted' }, 'If you need help during a date, our team may contact them. They only learn when and where your date is.'),
      h('label', { for: 'tn' }, 'Name'), h('input', { id: 'tn', name: 'name', type: 'text', required: true, maxlength: 80 }),
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: 'tp' }, 'Phone'), h('input', { id: 'tp', name: 'phone', type: 'text', inputmode: 'tel' })),
        h('div', {}, h('label', { for: 'te' }, 'Email'), h('input', { id: 'te', name: 'email', type: 'email' }))),
      h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Save trusted contact'))),
    h('form', { class: 'panel', onsubmit: act((ev) => { const f = formData(ev.target); return api('POST', '/v1/me/report', { category: f.category, details: f.details }); }, { message: 'Thank you. Our safety team will review this privately.' }) },
      h('h2', {}, 'Report a concern'),
      h('p', { class: 'muted' }, 'About your current or most recent match. They are never told who reported them.'),
      h('label', { for: 'rc' }, 'What happened?'),
      h('select', { id: 'rc', name: 'category' },
        [['safety', 'I felt unsafe'], ['harassment', 'Harassment'], ['scam', 'Asked for money or seemed like a scam'], ['impersonation', 'Not who they said they were'], ['inappropriate_content', 'Inappropriate messages'], ['underage', 'May be under 18'], ['other', 'Something else']]
          .map(([v, l]) => h('option', { value: v }, l))),
      h('label', { for: 'rd' }, 'Details'), h('textarea', { id: 'rd', name: 'details', maxlength: 5000 }),
      h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Send report'))),
    h('p', { class: 'muted' }, 'If you are in immediate danger, call your local emergency number (911 in the US and Canada, 999 in the UK).'),
  );
}

// ---------- updates ----------

async function updatesPage() {
  const { notifications } = await api('GET', '/v1/me/notifications');
  await api('POST', '/v1/me/notifications/read');
  show(h('h1', {}, 'Updates'),
    h('p', { class: 'muted' }, 'Updates never contain details, so nothing private shows on your lock screen. Open your journey to see what changed.'),
    notifications.length ? h('ul', {}, notifications.map((n) => h('li', {}, `${n.text} `, h('span', { class: 'muted' }, when(n.createdAt))))) : h('p', { class: 'quiet' }, 'No updates yet.'),
    h('p', {}, h('a', { href: '#/' }, 'Go to your journey')));
  renderNav(true);
}

// Light polling: when something changes on the other side, offer a refresh instead of replacing the page
// under someone who may be typing a letter.
let lastSignature = null;
async function matchSignature() {
  try {
    const { match } = await api('GET', '/v1/me/match');
    return JSON.stringify(match && [match.stage, match.letters.length, match.letters.filter((l) => l.answer).length,
      match.decision?.status, match.date?.plan?.status, match.date?.meetingCodes]);
  } catch { return lastSignature; }
}
setInterval(async () => {
  if (document.hidden || (location.hash && location.hash !== '#/')) return;
  const sig = await matchSignature();
  if (lastSignature !== null && sig !== lastSignature && !document.getElementById('update-banner')) {
    main.prepend(h('div', { id: 'update-banner', class: 'panel', role: 'status' },
      h('span', {}, 'There is an update on your journey. '),
      h('button', { class: 'secondary', onclick: () => render() }, 'Show it')));
  }
  lastSignature = sig;
}, 15000);
// Reset the signature whenever the journey is rendered, so the banner only appears for changes made elsewhere.
window.addEventListener('unveiled:rendered', async () => { lastSignature = await matchSignature(); });

render().catch((e) => show(h('h1', {}, 'Unveiled is not reachable'), h('p', {}, e.message)));
