// Live preview: Discovery sessions and My Portrait, simulated in this tab.
// Question choice, duplicate screening and the portrait use the same engine code as the server
// (engine/*.js is generated from packages/discovery). Adaptive AI questions are NOT simulated here:
// with the switch on, the preview says so instead of inventing questions. Nothing leaves the browser.

import { BANK } from './engine/bank.js';
import { nextQuestion, eligible, renderText, SESSION_SIZE } from './engine/session.js';
import { buildPortrait, stateHashOf, isCrisisText, DISCLAIMER, ROOM_NAMES, MILESTONES } from './engine/portrait.js';
import { DISCOVERY_ROOMS } from './engine/domain-discovery.js';

const D = {
  ai: false, aiSince: null,
  answers: new Map(),   // key -> { choice, note, shownText, answeredAt, crisis }
  events: [],           // { key, event, text, at }
  sessions: [],         // { id, room, target, seed, served, currentKey, currentText, answered, skipped, ended }
  versions: [],         // { version, createdAt, content, hash }
  feedback: {},
  grants: new Set(),
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
const ok = (body, status = 200) => ({ status, body });
const fail = (status, message, error = 'preview') => ({ status, body: { error, message } });
const ROOM_IDS = Object.keys(ROOM_NAMES);

function history() {
  const out = [];
  for (const [key, a] of D.answers) {
    const item = BANK.find((b) => b.key === key);
    out.push({ key, text: a.shownText ?? item?.text ?? '', answeredAt: a.answeredAt, answerLabel: a.choice === null ? null : item?.choices[a.choice]?.label ?? null });
  }
  for (const e of D.events) if (e.event === 'skipped' && !D.answers.has(e.key)) out.push({ key: e.key, text: e.text, skippedAt: e.at });
  return out;
}

function records(firstName) {
  return [...D.answers].filter(([, a]) => !a.crisis).flatMap(([key, a]) => {
    const it = BANK.find((b) => b.key === key);
    if (!it) return [];
    const c = a.choice === null ? null : it.choices[a.choice];
    return [{ key, room: it.room, subtopic: it.subtopic, qtype: it.qtype, question: a.shownText ?? it.text, answer: c?.label ?? null, tags: c?.tags ?? [], note: a.note, answeredAt: a.answeredAt }];
  });
}

function view(s) {
  let notice = null;
  if (s.currentKey && D.answers.has(s.currentKey)) { s.currentKey = null; s.currentText = null; }
  if (!s.currentKey && !s.ended) {
    const next = nextQuestion({ pool: BANK, history: history(), room: s.room, position: s.answered + s.skipped, servedThisSession: s.served, seed: s.seed });
    if (next) {
      s.currentKey = next.item.key; s.currentText = next.text; s.served.push(next.item.key);
      D.events.push({ key: next.item.key, event: 'shown', text: next.text, at: new Date().toISOString() });
    } else {
      notice = D.ai
        ? 'New questions are not available yet. (In this preview, adaptive AI questions are not simulated — on the real service they would be generated, screened and reviewed.) We never repeat ones you have answered.'
        : 'You have explored every reviewed question here for now. New questions are added regularly — or you can turn on adaptive questions.';
    }
  }
  const item = s.currentKey ? BANK.find((b) => b.key === s.currentKey) : null;
  return {
    id: s.id, room: s.room, roomName: s.room === 'all' ? 'All rooms' : ROOM_NAMES[s.room], target: s.target,
    answered: s.answered, skipped: s.skipped, suggestedComplete: s.answered >= s.target, ended: s.ended,
    question: item ? { key: item.key, text: s.currentText, qtype: item.qtype, schema: item.schema, choices: item.choices.map((c) => c.label),
      allowNote: item.schema !== 'choice', noteRequired: item.schema === 'text' } : null,
    notice,
  };
}

function portrait(firstName, force) {
  const built = buildPortrait(records(firstName), { firstName, feedback: D.feedback, previous: D.versions.at(-1)?.content ?? null });
  const last = D.versions.at(-1);
  if (!last || last.hash !== built.stateHash) {
    D.versions.push({ version: (last?.version ?? 0) + 1, createdAt: new Date().toISOString(), content: built, hash: built.stateHash });
    return { cur: D.versions.at(-1), fresh: true };
  }
  void force;
  return { cur: last, fresh: false };
}
const withFeedback = (p) => ({ ...p, sections: p.sections.map((s) => ({ ...s, insights: s.insights.map((i) => ({ ...i, feedback: D.feedback[i.key] })) })),
  tensions: p.tensions.map((i) => ({ ...i, feedback: D.feedback[i.key] })) });

/** Returns a response for Discovery and Portrait routes, or null for anything else. */
export function discoveryHandle(method, path, body, ctx) {
  let r;
  const firstName = ctx.firstName;
  if (method === 'GET' && path === '/v1/me/discovery') {
    const hist = history();
    return ok({
      disclaimer: DISCLAIMER, consent: { ai: D.ai, since: D.aiSince },
      rooms: DISCOVERY_ROOMS.map((room) => ({ id: room.id, name: room.name, tagline: room.tagline,
        answered: [...D.answers.keys()].filter((k) => BANK.find((b) => b.key === k)?.room === room.id).length,
        fresh: eligible({ pool: BANK, history: hist, room: room.id, servedThisSession: [] }).length })),
      openSessions: D.sessions.filter((s) => !s.ended).map((s) => ({ id: s.id, room: s.room, answered: s.answered, target: s.target })),
      totalAnswered: D.answers.size,
    });
  }
  if (method === 'PUT' && path === '/v1/me/discovery/consent') { D.ai = body.ai === true; D.aiSince = D.ai ? new Date().toISOString() : D.aiSince; return ok({ ai: D.ai }); }
  if (method === 'POST' && path === '/v1/me/discovery/sessions') {
    const room = String(body.room ?? '');
    if (room !== 'all' && !ROOM_IDS.includes(room)) return fail(422, 'Choose a room.');
    let s = D.sessions.find((x) => x.room === room && !x.ended);
    const created = !s;
    if (!s) { s = { id: uid(), room, target: Number(body.target) || SESSION_SIZE, seed: uid(), served: [], currentKey: null, currentText: null, answered: 0, skipped: 0, ended: false }; D.sessions.push(s); }
    return ok(view(s), created ? 201 : 200);
  }
  if ((r = path.match(/^\/v1\/me\/discovery\/sessions\/([\w-]+)(\/(answer|skip|end))?$/))) {
    const s = D.sessions.find((x) => x.id === r[1]);
    if (!s) return fail(404, 'Not found.');
    if (method === 'GET' && !r[3]) return ok(view(s));
    if (r[3] === 'end') { s.ended = true; return ok({ ended: true }); }
    if (body.key !== s.currentKey) return fail(409, 'This question has changed. Your screen has been refreshed.', 'stale_question');
    const item = BANK.find((b) => b.key === s.currentKey);
    if (r[3] === 'skip') {
      D.events.push({ key: s.currentKey, event: 'skipped', text: s.currentText, at: new Date().toISOString() });
      s.skipped += 1; s.currentKey = null; s.currentText = null;
      return ok(view(s));
    }
    const choice = body.choice === null || body.choice === undefined ? null : Number(body.choice);
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 1000) : null;
    if (choice === null && !note) return fail(422, 'Choose an answer, write a few words, or skip.');
    const crisis = isCrisisText(note);
    D.answers.set(item.key, { choice, note, shownText: s.currentText, answeredAt: new Date().toISOString(), crisis });
    D.events.push({ key: item.key, event: 'answered', text: s.currentText, at: new Date().toISOString() });
    s.answered += 1; s.currentKey = null; s.currentText = null;
    const n = [...D.answers.values()].filter((a) => !a.crisis).length;
    if (MILESTONES.includes(n)) ctx.notify('portrait_update');
    return ok({ insight: crisis ? null : item.insight, choice: choice === null ? null : item.choices[choice].label, support: crisis, next: view(s) });
  }
  if (method === 'GET' && path === '/v1/me/discovery/history') {
    return ok({ answers: [...D.answers].reverse().map(([key, a]) => { const it = BANK.find((b) => b.key === key);
      return { key, room: it.room, roomName: ROOM_NAMES[it.room], question: a.shownText ?? it.text, choices: it.choices.map((c) => c.label), choice: a.choice, note: a.note, answeredAt: a.answeredAt, private: a.crisis }; }) });
  }
  if ((r = path.match(/^\/v1\/me\/discovery\/answers\/([a-z_.0-9]+)$/))) {
    const a = D.answers.get(r[1]);
    if (!a) return fail(404, 'You have not answered that question.');
    if (method === 'DELETE') { D.answers.delete(r[1]); D.grants.delete(r[1]); D.events.push({ key: r[1], event: 'deleted', at: new Date().toISOString() }); return ok({ deleted: true }); }
    const choice = body.choice === null || body.choice === undefined ? null : Number(body.choice);
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null;
    if (choice === null && !note) return fail(422, 'Choose an answer or write a few words.');
    Object.assign(a, { choice, note, crisis: isCrisisText(note) });
    D.grants.delete(r[1]);
    return ok({ saved: true, support: a.crisis });
  }
  if (method === 'DELETE' && path === '/v1/me/discovery') { D.answers.clear(); D.events = []; D.sessions = []; D.grants.clear(); return ok({ cleared: true }); }

  if (method === 'GET' && path === '/v1/me/portrait') {
    const { cur, fresh } = portrait(firstName);
    const last = [...D.answers.values()].map((a) => a.answeredAt).sort().at(-1) ?? null;
    return ok({ portrait: withFeedback(cur.content), version: cur.version, createdAt: cur.createdAt, fresh, lastAnswerAt: last,
      versions: D.versions.map((v) => ({ version: v.version, createdAt: v.createdAt, answers: v.content.answerCount })).reverse() });
  }
  if (method === 'POST' && path === '/v1/me/portrait/regenerate') {
    const { cur, fresh } = portrait(firstName, true);
    return ok({ portrait: cur.content, version: cur.version, fresh, message: fresh ? 'Your portrait has been updated.' : 'Nothing new to add yet — your portrait already reflects everything you have shared.' });
  }
  if ((r = path.match(/^\/v1\/me\/portrait\/versions\/(\d+)$/))) {
    const v = D.versions.find((x) => x.version === Number(r[1]));
    return v ? ok({ version: v.version, createdAt: v.createdAt, portrait: v.content }) : fail(404, 'Not found.');
  }
  if (method === 'PUT' && path === '/v1/me/portrait/feedback') {
    if (!['fits', 'partly', 'not_quite'].includes(body.verdict)) return fail(422, 'Choose Fits me, Partly or Not quite.');
    D.feedback[body.insightKey] = body.verdict;
    return ok({ saved: true });
  }
  if (method === 'DELETE' && path === '/v1/me/portrait') { D.versions = []; D.feedback = {}; return ok({ deleted: true }); }

  if (path === '/v1/me/discovery/sharing') {
    const canShare = Boolean(ctx.match && ctx.match.stage !== 'offered');
    if (method === 'GET') {
      return ok({ canShare, recipient: canShare ? 'your current connection' : null,
        items: [...D.answers].filter(([, a]) => !a.crisis && a.choice !== null).map(([key, a]) => { const it = BANK.find((b) => b.key === key);
          return { key, question: a.shownText ?? it.text, answer: it.choices[a.choice].label, shared: D.grants.has(key) }; }) });
    }
    if (!canShare) return fail(409, 'You can choose what to share once you have both accepted the introduction.');
    if (method === 'DELETE') { D.grants.clear(); return ok({ revoked: true }); }
    D.grants = new Set((body.keys ?? []).filter((k) => D.answers.has(k) && D.answers.get(k).choice !== null && !D.answers.get(k).crisis));
    return ok({ shared: D.grants.size });
  }
  if (method === 'GET' && path === '/v1/me/export') {
    return ok({ note: 'Preview export: only what this browser tab holds.', profile: ctx.profile,
      discoveryAnswers: [...D.answers].map(([question_key, a]) => ({ question_key, ...a })), portraitVersions: D.versions.map((v) => ({ version: v.version, created_at: v.createdAt, content: v.content })) });
  }
  return null;
}

/** Closing a connection withdraws everything shared with it. */
export function revokeDiscoveryGrants() { D.grants.clear(); }
export { renderText };
