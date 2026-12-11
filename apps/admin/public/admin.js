// EverVow staff portal — dependency-free prototype. Each area appears only for staff whose role allows it;
// the API enforces the same rules and audits every call with the stated reason.

const main = document.getElementById('main');
const tabs = document.getElementById('tabs');
const who = document.getElementById('who');
const toastEl = document.getElementById('toast');
let reason = sessionStorageGet('reason');

function sessionStorageGet(k) { try { return sessionStorage.getItem(k) ?? ''; } catch { return ''; } }
function sessionStorageSet(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } }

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

async function api(method, path, body) {
  const headers = { 'x-access-reason': reason };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(path, { method, credentials: 'same-origin', headers,
    ...(body !== undefined ? { body: JSON.stringify({ reason, ...body }) } : {}) });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) { const e = new Error(data?.message ?? 'Request failed.'); e.status = res.status; throw e; }
  return data;
}

function toast(m) { toastEl.textContent = m; clearTimeout(toast.t); toast.t = setTimeout(() => (toastEl.textContent = ''), 4000); }
function act(fn, msg) {
  return async (ev) => {
    ev?.preventDefault?.();
    try { await fn(ev); if (msg) toast(msg); await render(); } catch (e) { toast(e.message); }
  };
}
const fmt = (iso) => (iso ? new Date(iso).toLocaleString() : '—');
const table = (head, rows) => (rows.length
  ? h('table', {}, h('thead', {}, h('tr', {}, head.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, rows))
  : h('p', { class: 'empty' }, 'Nothing waiting.'));

// ---------- areas, keyed by the permission they need ----------

const AREAS = [
  { id: 'verify', label: 'Verification', roles: ['verifier'], render: verifyArea },
  { id: 'schedule', label: 'Date scheduling', roles: ['scheduler'], render: scheduleArea },
  { id: 'safety', label: 'Safety', roles: ['safety'], render: safetyArea },
  { id: 'moderation', label: 'Feedback review', roles: ['moderator'], render: moderationArea },
  { id: 'weddings', label: 'EverVow Weddings', roles: ['weddings'], render: weddingsArea },
  { id: 'ops', label: 'Matching and jobs', roles: ['admin'], render: opsArea },
  { id: 'stories', label: 'Shared stories', roles: ['admin'], render: storiesArea },
  { id: 'content', label: 'Content Studio', roles: ['content', 'admin'], render: contentArea },
];

async function render() {
  let me;
  try { me = await api('GET', '/v1/me'); } catch (e) { if (e.status === 401) return loginPage(); throw e; }
  const areas = AREAS.filter((a) => a.roles.some((r) => me.roles.includes(r)));
  who.replaceChildren(`${me.roles.filter((r) => r !== 'member').join(', ') || 'no staff role'} `,
    h('button', { class: 'secondary', onclick: act(() => api('POST', '/v1/auth/logout'), 'Signed out.') }, 'Sign out'));
  if (!areas.length) { tabs.replaceChildren(); return main.replaceChildren(h('h1', {}, 'No staff access'), h('p', {}, 'Your account has no staff role.')); }
  const current = areas.find((a) => `#${a.id}` === location.hash) ?? areas[0];
  tabs.replaceChildren(...areas.map((a) => h('a', { href: `#${a.id}`, 'aria-current': a === current ? 'page' : false }, a.label)));
  const reasonBar = h('form', { class: 'reason', onsubmit: (ev) => { ev.preventDefault(); reason = new FormData(ev.target).get('r').trim(); sessionStorageSet('reason', reason); render(); } },
    h('label', { for: 'r' }, 'Reason for access'),
    h('input', { id: 'r', name: 'r', value: reason, size: 40, required: true, placeholder: 'e.g. Daily verification queue' }),
    h('button', { type: 'submit', class: 'secondary' }, 'Set'),
    h('span', { class: 'muted' }, ' Every view and action is logged with this reason.'));
  main.replaceChildren(reasonBar, h('h1', {}, current.label));
  if (!reason) return main.append(h('p', { class: 'empty' }, 'Enter a reason to continue.'));
  try { main.append(...[await current.render()].flat()); } catch (e) { main.append(h('p', { class: 'empty' }, e.message)); }
}
window.addEventListener('hashchange', render);

function loginPage() {
  tabs.replaceChildren(); who.replaceChildren();
  main.replaceChildren(h('h1', {}, 'Staff sign in'),
    h('form', { class: 'panel', onsubmit: act((ev) => { const f = new FormData(ev.target); return api('POST', '/v1/auth/login', { email: f.get('email'), password: f.get('password') }); }) },
      h('div', { class: 'grid' },
        h('label', {}, 'Email', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'username' })),
        h('label', {}, 'Password', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' }))),
      h('p', {}, h('button', { type: 'submit' }, 'Sign in'))));
}

// ---------- verification ----------

async function verifyArea() {
  const { queue } = await api('GET', '/v1/staff/verification/queue');
  return [h('p', { class: 'muted' }, 'Identity documents stay with the verification provider. Approve only after the provider\'s check has passed.'),
    table(['Member', 'Registered', 'Profile', ''], queue.map((m) => h('tr', {},
      h('td', {}, m.firstName ?? h('span', { class: 'muted' }, 'No profile yet')),
      h('td', {}, fmt(m.registeredAt)),
      h('td', {}, m.profileComplete ? 'Complete' : 'Incomplete'),
      h('td', {},
        h('button', { class: 'ok', disabled: !m.profileComplete, onclick: act(() => api('POST', `/v1/staff/accounts/${m.accountId}/verification`, { outcome: 'verified' }), 'Verified.') }, 'Approve'),
        h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/staff/accounts/${m.accountId}/verification`, { outcome: 'rejected' }), 'Marked as rejected.') }, 'Reject')))))];
}

// ---------- scheduling ----------

async function scheduleArea() {
  const { queue } = await api('GET', '/v1/staff/scheduling');
  if (!queue.length) return h('p', { class: 'empty' }, 'No dates to arrange.');
  return queue.map((m, i) => h('section', { class: 'panel' },
    h('h2', {}, `Date request ${i + 1}`, m.needsNewPlan ? h('span', { class: 'muted' }, ' — a member could not attend the last plan') : null),
    m.availability.length < 2 ? h('p', { class: 'muted' }, `Waiting for ${2 - m.availability.length} member(s) to share availability.`) : null,
    h('ul', {}, m.availability.map((a, j) => h('li', {}, `Member ${j + 1}: ${a.generalArea}, ${a.budget} budget, prefers ${a.preferredActivity ?? 'anything'} — `,
      a.windows.map((w) => `${fmt(w.start)} to ${new Date(w.end).toLocaleTimeString()}`).join('; '),
      a.accessibilityNeeds ? h('div', { class: 'muted' }, `Accessibility: ${a.accessibilityNeeds}`) : null,
      a.dietaryNeeds ? h('div', { class: 'muted' }, `Dietary: ${a.dietaryNeeds}`) : null))),
    m.availability.length === 2 ? h('form', { onsubmit: act((ev) => {
      const f = Object.fromEntries(new FormData(ev.target).entries());
      return api('POST', `/v1/staff/matches/${m.matchId}/date-plan`, {
        venueName: f.venue, venueAddress: f.address, activity: f.activity, bookingName: f.booking,
        startsAt: new Date(f.start).toISOString(), endsAt: new Date(f.end).toISOString() });
    }, 'Date proposed to both members.') },
      h('div', { class: 'grid' },
        h('label', {}, 'Venue', h('input', { name: 'venue', required: true })),
        h('label', {}, 'Address', h('input', { name: 'address', required: true })),
        h('label', {}, 'Activity', h('select', { name: 'activity' }, ['coffee', 'lunch', 'dinner', 'picnic', 'gallery visit'].map((x) => h('option', {}, x)))),
        h('label', {}, 'Booking name', h('input', { name: 'booking', required: true, value: 'EverVow' })),
        h('label', {}, 'Starts', h('input', { name: 'start', type: 'datetime-local', required: true })),
        h('label', {}, 'Ends', h('input', { name: 'end', type: 'datetime-local', required: true }))),
      h('p', {}, h('button', { type: 'submit' }, m.planStatus ? 'Propose a new plan' : 'Propose this date'))) : null));
}

// ---------- safety ----------

async function safetyArea() {
  const [{ alerts }, { reviews }] = await Promise.all([api('GET', '/v1/staff/safety/alerts'), api('GET', '/v1/staff/second-chance/reviews')]);
  const reviewSection = h('section', {}, h('h2', {}, 'Second Chance reviews'),
    h('p', { class: 'muted' }, 'Connections with a report or safety alert cannot be reopened until you review them. Blocked connections never appear here and can never be reopened.'),
    table(['Connection', 'Closed', 'Concerns', 'Your review'], reviews.map((r) => h('tr', {},
      h('td', {}, h('code', {}, r.matchId.slice(0, 8))),
      h('td', {}, fmt(r.closedAt)),
      h('td', {}, [...(r.alertKinds ?? []), r.reportCount > 0 ? `${r.reportCount} report(s)` : null].filter(Boolean).join(', ').replace(/_/g, ' ')),
      h('td', {}, h('form', { onsubmit: act((ev) => api('POST', `/v1/staff/second-chance/${r.matchId}/clear`, { notes: new FormData(ev.target).get('notes') }), 'Cleared for Second Chance.') },
        h('textarea', { name: 'notes', required: true, minlength: 5, 'aria-label': 'Review notes', placeholder: 'What you reviewed and why it is safe to allow' }),
        h('button', { type: 'submit', class: 'secondary' }, 'Allow a second chance')))))));
  return [reviewSection, h('h2', {}, 'Live alerts'),h('p', { class: 'muted' }, 'Urgent alerts first. Call the member, then their trusted contact, then emergency services if you cannot reach them and there is any sign of danger.'),
    table(['Alert', 'Member', 'Trusted contact', 'Date', 'Notes', ''], alerts.map((a) => h('tr', { class: a.priority },
      h('td', {}, h('strong', {}, a.kind.replace(/_/g, ' ')), h('div', { class: 'muted' }, `${a.priority} · ${a.status} · ${fmt(a.createdAt)}`)),
      h('td', {}, a.memberFirstName ?? '—'),
      h('td', {}, a.trustedContact ? [a.trustedContact.name, h('br'), a.trustedContact.phone ?? '', ' ', a.trustedContact.email ?? ''] : h('span', { class: 'muted' }, 'None given')),
      h('td', {}, a.date ? [a.date.venue, h('br'), fmt(a.date.startsAt)] : '—'),
      h('td', {}, a.notes ?? '', a.pulseMomentId ? h('div', {}, h('button', { class: 'secondary', onclick: async (ev) => {
        try {
          const { messages } = await api('GET', `/v1/staff/safety/pulse/${a.pulseMomentId}`);
          ev.target.replaceWith(h('ol', { class: 'transcript', 'aria-label': 'Reported Pulse conversation' },
            messages.length ? messages.map((m) => h('li', {}, h('strong', {}, `${m.from}: `), m.body, h('span', { class: 'muted' }, ` ${fmt(m.sentAt)}`))) : h('li', { class: 'muted' }, 'No messages.')));
        } catch (e) { toast(e.message); }
      } }, 'Read reported conversation')) : null),
      h('td', {}, h('form', { onsubmit: act((ev) => { const f = new FormData(ev.target); return api('POST', `/v1/staff/safety/alerts/${a.id}`, { status: ev.submitter.value, notes: f.get('notes') || undefined }); }, 'Alert updated.') },
        h('textarea', { name: 'notes', 'aria-label': 'Notes', placeholder: 'What you did' }),
        a.status === 'open' ? h('button', { type: 'submit', name: 's', value: 'acknowledged', class: 'secondary' }, 'Acknowledge') : null,
        h('button', { type: 'submit', name: 's', value: 'resolved' }, 'Resolve'))))))];
}

// ---------- moderation ----------

async function moderationArea() {
  const { pending } = await api('GET', '/v1/staff/moderation/feedback');
  return [h('p', { class: 'muted' }, 'Approve kind, constructive notes. Reject anything hurtful or identifying. Send anything describing unsafe behaviour to the safety team.'),
    table(['Reason chosen', 'Note', ''], pending.map((f) => h('tr', {},
      h('td', {}, f.category.replace(/_/g, ' ')),
      h('td', {}, f.text),
      h('td', {},
        h('button', { class: 'ok', onclick: act(() => api('POST', `/v1/staff/moderation/feedback/${f.id}`, { action: 'approved' }), 'Approved.') }, 'Approve'),
        h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/staff/moderation/feedback/${f.id}`, { action: 'rejected' }), 'Rejected.') }, 'Reject'),
        h('button', { class: 'alarm', onclick: act(() => api('POST', `/v1/staff/moderation/feedback/${f.id}`, { action: 'routed_to_safety' }), 'Sent to safety.') }, 'Send to safety')))))];
}

// ---------- weddings ----------

async function weddingsArea() {
  const { referrals } = await api('GET', '/v1/staff/weddings/referrals');
  return [h('p', { class: 'muted' }, 'Both partners asked EverVow Weddings to contact them by email.'),
    table(['Couple', 'Email', 'Engaged', 'Referred', ''], referrals.map((r) => h('tr', {},
      h('td', {}, (r.couple ?? []).map((c) => c.firstName).join(' & ')),
      h('td', {}, (r.couple ?? []).map((c) => c.email).join(', ')),
      h('td', {}, r.engagedOn ?? '—'),
      h('td', {}, fmt(r.referredAt)),
      h('td', {}, h('button', { onclick: act(() => api('POST', `/v1/staff/weddings/referrals/${r.referralId}/contacted`), 'Marked as contacted.') }, 'Mark contacted')))))];
}

// ---------- operations ----------

async function opsArea() {
  const job = (label, path, describe) => h('div', { class: 'panel' }, h('h2', {}, label), h('p', { class: 'muted' }, describe),
    h('button', { onclick: act(async () => { const r = await api('POST', path, {}); toast(Object.entries(r).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ')); }) }, `Run ${label.toLowerCase()}`));
  return [
    job('Matching', '/v1/staff/matching/run', 'Introduces eligible members to their best mutual fit. Shows counts only.'),
    job('Expiry check', '/v1/staff/matching/expire', 'Closes introductions where someone has not responded in time.'),
    job('Date follow-up', '/v1/staff/jobs/process-dates', 'Raises missed check-in alerts and opens post-date decisions.'),
    job('Second Chance', '/v1/staff/jobs/second-chance', 'Expires old requests, delivers waiting ones and reconnects couples who are both free.'),
  ];
}

async function storiesArea() {
  const { stories } = await api('GET', '/v1/staff/stories');
  return [h('p', { class: 'muted' }, 'Couples who both agreed to share their story. Either can withdraw at any time; check again before publishing.'),
    table(['Couple', 'Milestones'], stories.map((s) => h('tr', {},
      h('td', {}, (s.firstNames ?? []).join(' & ')),
      h('td', {}, (s.milestones ?? []).map((m) => `${m.kind} (${m.occurredOn})`).join(', ') || '—'))))];
}

render().catch((e) => main.replaceChildren(h('h1', {}, 'Portal unavailable'), h('p', {}, e.message)));

// ---------- Content Studio ----------
// Draft → publish → retire. Members only see published content. Every save keeps a revision.

const KIND_LABELS = { discovery_question: 'Discovery questions', daily_prompt: 'Daily prompts', date_prompt: 'Date conversation prompts',
  lab_scenario: 'Relationship Lab', support_resource: 'Support resources' };
let contentKind = 'discovery_question';

function contentFields(kind, body = {}, rooms = [], room = '') {
  const area = (name, label, value, rows = 2) => h('label', {}, label, h('textarea', { name, rows, required: true }, value ?? ''));
  const input = (name, label, value, extra = {}) => h('label', {}, label, h('input', { name, value: value ?? '', ...extra }));
  if (kind === 'discovery_question') return [
    room === null ? null : h('label', {}, 'Room', h('select', { name: 'room', required: true }, rooms.map((r) => h('option', { value: r.id, selected: r.id === room }, r.name)))),
    room === null ? null : h('label', {}, 'Type', h('select', { name: 'qtype' }, Object.entries(QTYPES).map(([k, l]) => h('option', { value: k }, l)))),
    room === null ? null : input('subtopic', 'Subtopic (e.g. needs, repair, budgeting)', '', { maxlength: 40, pattern: '[a-z_]+' }),
    room === null ? null : input('dependsOn', 'Follows on from (question key, follow-ups only — use {answer} in the question)', '', { maxlength: 80 }),
    area('text', 'Question', body.text), area('choices', 'Answers (one per line)', (body.choices ?? []).join('\n'), 4), area('insight', 'Insight shown after answering', body.insight)];
  if (kind === 'daily_prompt' || kind === 'date_prompt') return [area('text', 'Prompt', body.text)];
  if (kind === 'lab_scenario') return [area('scenario', 'Scenario', body.scenario, 3), area('choices', 'Answers (one per line)', (body.choices ?? []).join('\n'), 4), area('guidance', 'Guidance', body.guidance, 3)];
  return [input('country', 'Country code (or * for everywhere)', body.country, { required: true, maxlength: 2 }), input('name', 'Organisation', body.name, { required: true }),
    input('contact', 'How to reach them', body.contact, { required: true }), input('url', 'Website (https://…)', body.url ?? ''), input('emergency', 'Local emergency number', body.emergency, { required: true })];
}
function readContent(kind, f) {
  const lines = (k) => String(f.get(k) ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
  if (kind === 'discovery_question') return { text: f.get('text'), choices: lines('choices'), insight: f.get('insight') };
  if (kind === 'daily_prompt' || kind === 'date_prompt') return { text: f.get('text') };
  if (kind === 'lab_scenario') return { scenario: f.get('scenario'), choices: lines('choices'), guidance: f.get('guidance') };
  return { country: f.get('country'), name: f.get('name'), contact: f.get('contact'), url: f.get('url') || null, emergency: f.get('emergency') };
}
const QTYPES = { prompt: 'New prompt', followup: 'Follow-up', scenario: 'Practical scenario', reflection: 'Deeper reflection', exercise: 'Exercise' };
const summary = (i) => i.body.text ?? i.body.scenario ?? `${i.body.country} · ${i.body.name} · ${i.body.contact}`;

async function contentArea() {
  const { items, rooms } = await api('GET', `/v1/staff/content?kind=${contentKind}`);
  const kinds = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Content type' }, Object.entries(KIND_LABELS).map(([k, l]) =>
    h('button', { class: k === contentKind ? '' : 'secondary', 'aria-pressed': String(k === contentKind), onclick: () => { contentKind = k; render(); } }, l)));
  const create = h('details', { class: 'panel' }, h('summary', {}, 'Add new'),
    h('form', { onsubmit: act(async (ev) => {
      const f = new FormData(ev.target);
      const meta = contentKind === 'discovery_question' ? { qtype: f.get('qtype'), subtopic: f.get('subtopic') || undefined, dependsOn: f.get('dependsOn') || undefined } : {};
      const r = await api('POST', '/v1/staff/content', { kind: contentKind, room: f.get('room'), ...meta, body: readContent(contentKind, f) });
      toast(r.nearDuplicates?.length
        ? `Saved as a draft. Similar existing questions: ${r.nearDuplicates.map((d) => `“${d.text}” (${Math.round(d.similarity * 100)}%)`).join('; ')}. Review before publishing.`
        : 'Saved as a draft. Send it for review when it is ready.');
    }) },
      contentFields(contentKind, {}, rooms, rooms[0]?.id ?? ''), h('p', {}, h('button', { type: 'submit' }, 'Save draft'))));
  const roomName = Object.fromEntries(rooms.map((r) => [r.id, r.name]));
  const analytics = contentKind === 'discovery_question' ? h('details', { class: 'panel', ontoggle: async (ev) => {
    const box = ev.target.querySelector('.stats'); if (!ev.target.open || box.dataset.loaded) return;
    const a = await api('GET', '/v1/staff/content/analytics'); box.dataset.loaded = '1';
    const n = (x) => (x === null ? `fewer than ${a.minimumGroup}` : String(x));
    box.replaceChildren(table(['Question', 'Shown', 'Answered', 'Skipped'], a.questions.map((r) => h('tr', {}, h('td', {}, h('div', { class: 'muted' }, roomName[r.room] ?? r.room), r.text), h('td', {}, n(r.shown)), h('td', {}, n(r.answered)), h('td', {}, n(r.skipped))))));
  } }, h('summary', {}, 'Engagement (aggregate only)'), h('p', { class: 'muted' }, `Counts are of members, never individual answers. Groups smaller than five are hidden.`), h('div', { class: 'stats' }, 'Loading…')) : null;
  return [h('p', { class: 'muted' }, 'Write in plain, warm language. Discovery questions are preferences, never tests. Members only see published items; every change is kept in the history. AI-suggested questions arrive here for review.'),
    kinds, create, analytics,
    table(['Content', 'Status', 'Updated', ''], items.map((i) => h('tr', {},
      h('td', {}, i.room ? h('div', { class: 'muted' }, [roomName[i.room] ?? i.room, i.subtopic, QTYPES[i.qtype], i.origin === 'generated' ? 'AI-suggested' : null].filter(Boolean).join(' / ')) : null, summary(i),
        i.dependsOn ? h('div', { class: 'muted' }, `Follows ${i.dependsOn}`) : null,
        i.safetyNote ? h('div', { class: 'flag' }, `Safety review: ${i.safetyNote}`) : null,
        i.kind === 'discovery_question' ? h('details', { ontoggle: async (ev) => {
          const box = ev.target.querySelector('.dups'); if (!ev.target.open || box.dataset.loaded) return;
          const { nearDuplicates } = await api('GET', `/v1/staff/content/${i.id}/duplicates`); box.dataset.loaded = '1';
          box.replaceChildren(...(nearDuplicates.length ? nearDuplicates.map((d) => h('div', {}, `${Math.round(d.similarity * 100)}% · ${d.key} · ${d.status}: ${d.text}`)) : [h('div', {}, 'No similar questions found.')]));
        } }, h('summary', {}, 'Similar questions'), h('div', { class: 'dups muted' }, 'Checking…')) : null,
        Number(i.answerCount) ? h('div', { class: 'muted' }, `${i.answerCount} member answer(s)`) : null,
        h('details', {}, h('summary', {}, 'Edit'), h('form', { onsubmit: act((ev) => api('PUT', `/v1/staff/content/${i.id}`, { body: readContent(i.kind, new FormData(ev.target)) }), 'Saved as a draft.') },
          contentFields(i.kind, i.body, rooms, null), h('p', {}, h('button', { type: 'submit', class: 'secondary' }, 'Save changes'))))),
      h('td', {}, h('span', { class: `status ${i.status}` }, i.status), h('div', { class: 'muted' }, `v${i.version}`)),
      h('td', {}, fmt(i.updatedAt), i.updatedBy ? h('div', { class: 'muted' }, i.updatedBy) : null),
      h('td', {},
        i.status === 'draft' ? h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/staff/content/${i.id}/status`, { status: 'in_review' }), 'Sent for review.') }, 'Send for review') : null,
        i.status !== 'published' ? h('button', { class: 'ok', onclick: act(() => {
          if (i.safetyNote && !confirm(`This item was flagged: “${i.safetyNote}”. Publish anyway, confirming the safety review is complete?`)) return Promise.resolve();
          return api('POST', `/v1/staff/content/${i.id}/status`, { status: 'published', ...(i.safetyNote ? { safetyCleared: true } : {}) });
        }, 'Published.') }, 'Publish') : null,
        i.kind === 'discovery_question' && !i.safetyNote ? h('button', { class: 'secondary', onclick: act(() => {
          const note = prompt('What needs a safety review?'); return note ? api('POST', `/v1/staff/content/${i.id}/safety`, { note }) : Promise.resolve();
        }, 'Flagged for safety review.') }, 'Flag for safety') : null,
        i.status !== 'retired' ? h('button', { class: 'secondary', onclick: act(() => api('POST', `/v1/staff/content/${i.id}/status`, { status: 'retired' }), 'Retired.') }, 'Retire') : null))))];
}
