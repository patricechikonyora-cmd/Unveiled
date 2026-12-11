// Captures every screen of the member app (phone width) and staff portal (desktop width) by driving the real
// interface through the whole journey with synthetic accounts. Output: docs/screens/*.png
// Usage: PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/capture-screens.ts
import { mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { createTestDb } from '../tests/db/helpers.ts';
import { createApi } from '../apps/api/src/server.ts';
import { PsqlDb } from '../apps/api/src/db.ts';
import { seed, DEMO_PASSWORD } from './demo.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs', 'screens');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const pw = await import(process.env['PLAYWRIGHT_MODULE'] ?? 'playwright');
const browser = await (pw.chromium ?? pw.default.chromium).launch();
const db = createTestDb();
await seed(db.url);
const server = createApi({
  db: new PsqlDb(db.url), sessionPepper: 'screens-pepper-0123456789', secureCookies: false, authRateLimit: 1000,
  staticSites: [{ prefix: '/app/', dir: join(root, 'apps/web/public') }, { prefix: '/staff/', dir: join(root, 'apps/admin/public') }],
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Page = any;
// In a full-page capture, fixed bars would land mid-page; place them where the phone shows them instead.
const FULL_PAGE_CSS = `.tabs { position: relative !important; } main { padding-bottom: 1.25rem !important; }
  #toast:not(:empty) { position: relative !important; left: auto !important; bottom: auto !important; transform: none !important; margin: 0 auto 1rem; display: block; }`;
const shot = async (page: Page, name: string, { viewportOnly = false } = {}) => {
  await page.waitForTimeout(250);
  if (await page.$('.heart')) await page.waitForTimeout(3600); // let the heart draw and fill
  if (viewportOnly) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(out, `${name}.png`) });
    console.log('captured', name);
    return;
  }
  const style = await page.addStyleTag({ content: FULL_PAGE_CSS });
  await page.screenshot({ path: join(out, `${name}.png`), fullPage: true });
  await style.evaluate((el: Element) => el.remove());
  console.log('captured', name);
};
const opened: Page[] = [];
async function phone(): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2, bypassCSP: true /* capture tool only */ });
  const page = await ctx.newPage();
  opened.push(page);
  return page;
}
async function desktop(): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, bypassCSP: true });
  return ctx.newPage();
}
async function login(page: Page, email: string, path = '/app/', password = DEMO_PASSWORD) {
  await page.goto(base + (path === '/app/' ? '/app/#/signin' : path));
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForLoadState('networkidle');
}
/** Click and wait until the resulting API calls have finished. */
async function press(page: Page, selector: string) {
  await page.click(selector);
  await page.waitForTimeout(300);
  await page.waitForLoadState('networkidle');
}
async function go(page: Page, hash = '#/') {
  await page.goto(`${base}/app/${hash}`);
  await page.reload(); // same-URL hash navigation would not re-render
  await page.waitForLoadState('networkidle');
}
async function api(method: string, path: string, token?: string, body?: unknown, reason = 'screens') {
  const res = await fetch(base + path, { method, headers: {
    ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-access-reason': reason },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const t = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${t}`);
  return t ? JSON.parse(t) : null;
}
const local = (d: Date, hh: number) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(hh).padStart(2, '0')}:00`;
const QUESTIONS = ['q_faith_central', 'q_honesty', 'q_children', 'q_marry_soon', 'q_talk_now', 'q_words_care', 'q_home_evenings', 'q_budget']
  .map((k, i) => ({ questionKey: k, dimension: ['core_values', 'core_values', 'future_alignment', 'future_alignment', 'emotional_communication', 'emotional_communication', 'lifestyle', 'lifestyle'][i], value: 4, importance: 2 }));

try {
  // ---------------- Signing up ----------------
  const nia = await phone();
  await nia.goto(base + '/app/');
  await nia.waitForSelector('.w-primary');
  await shot(nia, 'm00-welcome');
  await nia.goto(base + '/app/#/signin');
  await shot(nia, 'm01-sign-in');
  await press(nia, 'text=New here? Create an account');
  await shot(nia, 'm02-create-account');
  await nia.fill('#email', 'nia@example.test');
  await nia.fill('#password', 'a long enough password');
  await nia.fill('#dob', '1995-03-08');
  await nia.check('input[name="terms"]');
  await press(nia, 'button:has-text("Create account")');
  await nia.waitForSelector('text=Tell us who you are');
  await nia.fill('#fn', 'Nia'); await nia.fill('#dob2', '1995-03-08'); await nia.fill('#c', 'Boston');
  await nia.fill('#ab', 'Teacher, choir member, happiest on long walks by the water.');
  await nia.check('input[name="faith_required"]');
  await shot(nia, 'm03-onboarding');
  await press(nia, 'button:has-text("Save my profile")');
  await nia.waitForSelector('text=We are checking your identity');
  await shot(nia, 'm04-identity-check');

  // ---------------- Staff portal: sign in and verification ----------------
  const staff = await desktop();
  await staff.goto(base + '/staff/');
  await shot(staff, 's01-staff-sign-in');
  await login(staff, 'lead@demo.evervow.test', '/staff/');
  await staff.waitForSelector('text=Reason for access');
  await shot(staff, 's02-reason-required');
  await staff.fill('#r', 'Daily operations');
  await staff.click('button:has-text("Set")');
  await staff.waitForSelector('button:has-text("Approve")');
  await shot(staff, 's03-verification-queue');

  // ---------------- Waiting, then the introduction ----------------
  const amara = await phone(); await login(amara, 'amara@demo.test');
  await amara.waitForSelector('text=We are looking for your introduction');
  await shot(amara, 'm05-waiting-for-introduction');
  const daniel = await phone(); await login(daniel, 'daniel@demo.test');

  await staff.click('a:has-text("Matching and jobs")');
  await staff.waitForSelector('button:has-text("Run matching")');
  await staff.click('button:has-text("Run matching")');
  await staff.waitForSelector('text=created: 1');
  await shot(staff, 's04-matching-and-jobs');

  await go(amara); await amara.waitForSelector('text=You have an introduction');
  await shot(amara, 'm06-introduction-the-veil');
  await press(amara, 'button:has-text("Yes, start writing")');
  await amara.waitForSelector('text=You said yes.');
  await shot(amara, 'm07-sealed-decision-waiting');
  await go(daniel); await press(daniel, 'button:has-text("Yes, start writing")');

  // ---------------- Love letters ----------------
  await go(amara); await amara.waitForSelector('h1:has-text("Love letters")');
  await shot(amara, 'm08-love-letters-first-question');
  await amara.fill('#q', 'What does a good Sunday look like to you?');
  await press(amara, 'button:has-text("Send question")');
  await go(daniel);
  await daniel.fill('#ans', 'Church in the morning, then a long lunch with family and a walk by the river.');
  await press(daniel, 'button:has-text("Send answer")');
  await daniel.fill('#q', 'What is something you are proud of that most people do not know?');
  await press(daniel, 'button:has-text("Send question")');
  await daniel.waitForSelector('text=Waiting for their answer');
  await go(amara);
  await amara.fill('#ans', 'I taught myself to sail at thirty. I am still not very good, but I love it.');
  await press(amara, 'button:has-text("Send answer")');
  await amara.fill('#q', 'How do you hope your family life will feel in ten years?');
  await press(amara, 'button:has-text("Send question")');
  await go(daniel);
  await daniel.fill('#ans', 'Busy, loud at dinner, and anchored by faith. A home people want to visit.');
  await press(daniel, 'button:has-text("Send answer")');
  await go(amara); await amara.waitForSelector('text=A home people want to visit');
  await shot(amara, 'm09-love-letters-exchange');
  // A screened letter.
  await amara.fill('#q', 'Find me on instagram @amara.sails?');
  await press(amara, 'button:has-text("Send question")');
  await amara.waitForSelector('#toast:has-text("social media")');
  await shot(amara, 'm10-letter-screened', { viewportOnly: true });
  // Remaining letters (exactly three each), completed directly.
  {
    const lm = db.sql(`SELECT id FROM matches WHERE stage = 'love_letters';`);
    const [aId, dId] = ['amara@demo.test', 'daniel@demo.test'].map((e) => db.sql(`SELECT id FROM accounts WHERE email = '${e}';`));
    db.sql(`SELECT ask_question('${lm}', '${dId}', 'What does commitment mean to you?'); SELECT answer_question('${lm}', '${aId}', 'Choosing each other on ordinary days, not just the easy ones.');`);
    db.sql(`SELECT ask_question('${lm}', '${aId}', 'What makes you feel genuinely loved?'); SELECT answer_question('${lm}', '${dId}', 'Time without distraction, and someone who remembers the small things.');`);
    db.sql(`SELECT ask_question('${lm}', '${dId}', 'How important is faith in a marriage to you?'); SELECT answer_question('${lm}', '${aId}', 'Very. I hope we would pray together and serve together.');`);
  }

  // ---------------- Deciding to meet and planning ----------------
  await go(amara); await amara.waitForSelector('text=Meet for a first date?');
  await shot(amara, 'm11-decide-to-meet');
  await press(amara, 'button:has-text("Yes, I would like to meet")');
  await go(daniel); await daniel.waitForSelector('text=Your match would like to meet you');
  await shot(daniel, 'm11b-your-match-would-like-to-meet');
  await press(daniel, 'button:has-text("Yes, I would like to meet")');
  const day = new Date(Date.now() + 3 * 86_400_000);
  for (const p of [amara, daniel]) {
    await go(p); await p.waitForSelector('text=When are you free?');
    await p.fill('#s1', local(day, 18)); await p.fill('#e1', local(day, 21)); await p.fill('#ar', 'Back Bay');
    await p.selectOption('#pa', 'dinner');
    if (p === amara) { await p.fill('#acc', 'A quieter table, please'); await p.fill('#diet', 'Vegetarian'); }
    if (p === amara) await shot(p, 'm12-share-availability');
    await press(p, 'button:has-text("Share my availability")');
    await p.waitForSelector('text=EverVow is arranging');
  }
  await shot(amara, 'm13-date-being-arranged');

  await staff.click('a:has-text("Date scheduling")');
  await staff.waitForSelector('text=Member 2');
  await staff.fill('input[name="venue"]', 'Harbor Café');
  await staff.fill('input[name="address"]', '1 Example Wharf, Boston');
  await staff.selectOption('select[name="activity"]', 'dinner');
  await staff.fill('input[name="booking"]', 'EverVow, table 12');
  await staff.fill('input[name="start"]', local(day, 19));
  await staff.fill('input[name="end"]', local(day, 21));
  await shot(staff, 's05-date-scheduling');
  await staff.click('button:has-text("Propose this date")');
  await staff.waitForSelector('text=Date proposed to both members.');

  await go(amara); await amara.waitForSelector('text=Confirm this date');
  await shot(amara, 'm14-date-proposed');
  for (const p of [amara, daniel]) { await go(p); await press(p, 'button:has-text("Confirm this date")'); }
  await go(amara); await amara.waitForSelector('text=Your meeting words');
  await shot(amara, 'm15-date-confirmed-meeting-words');

  // ---------------- At the date ----------------
  const matchId = db.sql(`SELECT id FROM matches WHERE stage = 'date_scheduled';`);
  db.sql(`UPDATE date_plans SET starts_at = now() - interval '10 minutes', ends_at = now() + interval '2 hours' WHERE match_id = '${matchId}';`);
  await go(daniel); const danielCode = (await daniel.textContent('.code')).toLowerCase();
  await go(amara);
  await amara.fill('#mc', danielCode); await press(amara, 'button:has-text("Check their words")');
  await amara.waitForSelector('text=You heard their words');
  await press(amara, 'button:has-text("I have arrived")');
  await press(amara, 'button:has-text("I need help now")');
  await amara.waitForSelector('text=call 911');
  await shot(amara, 'm16-at-the-date-help');
  await staff.click('a:has-text("Safety")'); await staff.waitForSelector('text=emergency');
  await shot(staff, 's06-safety-alerts');

  // ---------------- After the date and the unveiling ----------------
  db.sql(`UPDATE date_plans SET starts_at = now() - interval '6 hours', ends_at = now() - interval '4 hours' WHERE match_id = '${matchId}';`);
  db.sql(`SELECT process_dates();`);
  await go(amara); await amara.waitForSelector('text=How did it go?');
  await shot(amara, 'm17-after-the-date');
  for (const p of [amara, daniel]) { await go(p); await press(p, 'button:has-text("Yes, I would like that")'); }
  await go(amara); await amara.waitForSelector('text=You are unveiled'); await amara.waitForTimeout(1200);
  await shot(amara, 'm18-unveiled');
  await press(amara, 'summary:has-text("Leave or report this match")');
  await shot(amara, 'm19-leave-block-report');

  // ---------------- Relationship mode ----------------
  for (const p of [amara, daniel]) { await go(p); await press(p, 'button:has-text("Pause introductions and see where this goes")'); }
  await go(daniel); await daniel.waitForSelector('h1:has-text("Together")');
  await daniel.selectOption('#mk', 'engaged');
  await daniel.fill('#mo', new Date().toISOString().slice(0, 10));
  await daniel.fill('#mn', 'On the harbour at sunset');
  await press(daniel, 'button:has-text("Add milestone")');
  await daniel.waitForTimeout(400);
  await go(amara); await amara.waitForSelector('h1:has-text("Together")'); await amara.waitForTimeout(1200);
  await shot(amara, 'm20-relationship-mode');
  await press(amara, 'button:has-text("Confirm")');
  for (const p of [amara, daniel]) {
    await go(p); await p.waitForSelector('h1:has-text("Together")');
    await press(p, 'button:has-text("Ask EverVow Weddings to contact us")'); await p.waitForTimeout(300);
    await press(p, 'button:has-text("Let EverVow share our story")'); await p.waitForTimeout(300);
  }
  await staff.click('a:has-text("EverVow Weddings")'); await staff.waitForSelector('text=Amara & Daniel');
  await shot(staff, 's07-weddings-referrals');
  await staff.click('a:has-text("Shared stories")'); await staff.waitForSelector('text=Amara & Daniel');
  await shot(staff, 's08-shared-stories');

  // ---------------- A declined match: feedback and Second Chance ----------------
  const makeMember = async (email: string, first: string, gender: string, seeking: string) => {
    const r = await api('POST', '/v1/auth/register', undefined, { email, password: 'a long enough password', dateOfBirth: '1992-07-19', acceptedPolicyVersion: '2026-12' });
    await api('PUT', '/v1/me/profile', r.token, { firstName: first, dateOfBirth: '1992-07-19', gender, seekingGenders: [seeking], city: 'Chicago', countryCode: 'US', intent: 'marriage' });
    await api('PUT', '/v1/me/matching', r.token, { ageMin: 25, ageMax: 45, attributes: { faith: 'christian' }, nonNegotiables: {}, answers: QUESTIONS });
    db.sql(`UPDATE accounts SET status = 'active', matching_eligible_since = now() WHERE id = '${r.accountId}';`);
    return r.token as string;
  };
  const caraT = await makeMember('cara@example.test', 'Cara', 'woman', 'man');
  const devT = await makeMember('dev@example.test', 'Dev', 'man', 'woman');
  const leadT = (await api('POST', '/v1/auth/login', undefined, { email: 'lead@demo.evervow.test', password: DEMO_PASSWORD })).token;
  await api('POST', '/v1/staff/matching/run', leadT, { reason: 'screens' });
  for (const t of [caraT, devT]) await api('POST', '/v1/me/match/decision', t, { decision: 'yes' });
  for (let n = 1; n <= 3; n++) {
    for (const [asker, answerer] of [[caraT, devT], [devT, caraT]]) {
      await api('POST', '/v1/me/match/questions', asker, { question: `What matters most to you, part ${n}?` });
      await api('POST', '/v1/me/match/answers', answerer, { answer: 'Faith, family and kindness.' });
    }
  }
  await api('POST', '/v1/me/match/decision', devT, { decision: 'yes' });
  await api('POST', '/v1/me/match/decision', caraT, { decision: 'no' });

  const cara = await phone(); await login(cara, 'cara@example.test', '/app/', 'a long enough password');
  await go(cara, '#/past'); await cara.waitForSelector('text=Past connections');
  await shot(cara, 'm21-past-connections-feedback');
  await cara.selectOption('select[name="category"]', 'different_family_plans');
  await cara.fill('textarea[name="text"]', 'You were thoughtful and kind. I think we hope for different things for family.');
  await press(cara, 'button:has-text("Send feedback")');
  await cara.waitForTimeout(400);

  await staff.click('a:has-text("Feedback review")'); await staff.waitForSelector('text=You were thoughtful');
  await shot(staff, 's09-feedback-review');
  await staff.click('button:has-text("Approve")'); await staff.waitForTimeout(400);

  const dev = await phone(); await login(dev, 'dev@example.test', '/app/', 'a long enough password');
  await go(dev); await dev.waitForSelector('text=Feedback you have received');
  await shot(dev, 'm22-feedback-received');
  await go(dev, '#/past'); await dev.waitForSelector('text=Ask for a second chance');
  await dev.fill('textarea[name="note"]', 'I would love another conversation if you are open to it.');
  await press(dev, 'button:has-text("Ask for a second chance")');
  await dev.waitForTimeout(400);
  await go(dev, '#/past'); await shot(dev, 'm23-second-chance-requested');
  await go(cara, '#/past'); await cara.waitForSelector('text=Someone would like a second chance');
  await shot(cara, 'm24-second-chance-received');

  // ---------------- Safety, updates, paused ----------------
  await go(amara, '#/safety'); await amara.waitForSelector('text=Your trusted contact');
  await shot(amara, 'm25-safety');
  await go(amara, '#/updates'); await amara.waitForSelector('h1:has-text("Updates")');
  await shot(amara, 'm26-updates');
  const niaId = db.sql(`SELECT id FROM accounts WHERE email = 'nia@example.test';`);
  db.sql(`UPDATE accounts SET status = 'paused' WHERE id = '${niaId}';`);
  await go(nia); await nia.waitForSelector('text=Your introductions are paused');
  await shot(nia, 'm27-introductions-paused');
} catch (e) {
  for (const [i, p] of opened.entries()) await p.screenshot({ path: join(out, `debug-${i}.png`), fullPage: true });
  console.log(db.sql(`SELECT m.stage || ' ' || string_agg(a.email, ',') FROM matches m JOIN match_participants mp ON mp.match_id = m.id JOIN accounts a ON a.id = mp.account_id GROUP BY m.id;`));
  throw e;
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
  db.drop();
}
