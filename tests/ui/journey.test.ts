// Browser test: two members and a staff lead click through the real screens, from introduction to unveiling.
// Requires Playwright with Chromium. Set PLAYWRIGHT_MODULE to its path if it is not installed in node_modules.
// Screenshots are written to tests/ui/screenshots/ for design review.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createTestDb, type TestDb } from '../db/helpers.ts';
import { createApi } from '../../apps/api/src/server.ts';
import { PsqlDb } from '../../apps/api/src/db.ts';
import { seed, DEMO_PASSWORD } from '../../scripts/demo.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const shots = join(root, 'tests', 'ui', 'screenshots');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let pw: any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let browser: any;
let db: TestDb;
let server: Server;
let base: string;

before(async () => {
  const spec: string = process.env['PLAYWRIGHT_MODULE'] ?? 'playwright';
  pw = await import(spec);
  browser = await (pw.chromium ?? pw.default.chromium).launch();
  db = createTestDb();
  await seed(db.url);
  server = createApi({
    db: new PsqlDb(db.url), sessionPepper: 'ui-test-pepper-0123456789', secureCookies: false, authRateLimit: 100,
    staticSites: [{ prefix: '/app/', dir: join(root, 'apps/web/public') }, { prefix: '/staff/', dir: join(root, 'apps/admin/public') }],
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  mkdirSync(shots, { recursive: true });
});
after(async () => {
  await browser?.close();
  await new Promise((r) => server?.close(r));
  db?.drop();
});

async function signedIn(email: string, path = '/app/', width = 430) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  page.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); }); // handled 4xx responses are expected
  await page.goto(base + path);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  return { page, errors };
}

const snap = (page: { screenshot(o: object): Promise<unknown> }, name: string) => page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });

test('new member: sign up and complete onboarding', async () => {
  const ctx = await browser.newContext({ viewport: { width: 430, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(base + '/app/');
  await snap(page, '01-welcome');
  await page.click('text=New here? Create an account');
  await page.fill('#email', 'nia@example.test');
  await page.fill('#password', 'a long enough password');
  await page.fill('#dob', '1995-03-08');
  await page.check('input[name="terms"]');
  await page.click('button:has-text("Create account")');
  await page.waitForSelector('text=Tell us who you are');
  await page.fill('#fn', 'Nia');
  await page.fill('#dob2', '1995-03-08');
  await page.fill('#c', 'Boston');
  await snap(page, '02-onboarding');
  await page.click('button:has-text("Save my profile")');
  await page.waitForSelector('text=We are checking your identity');
  await snap(page, '03-pending-verification');
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await snap(page, `03-home-${width}`);
  }
  await ctx.close();
});

test('two members and staff: from introduction to unveiling, through the real screens', async () => {
  const staff = await signedIn('lead@demo.evervow.test', '/staff/', 1280);
  const amara = await signedIn('amara@demo.test', '/app/#/connect');
  const daniel = await signedIn('daniel@demo.test', '/app/#/connect');

  // Staff: set a reason, verify Nia (from the previous test), run matching.
  await staff.page.waitForSelector('text=Reason for access');
  await staff.page.fill('#r', 'Demo walkthrough');
  await staff.page.click('button:has-text("Set")');
  await staff.page.waitForSelector('button:has-text("Approve")');
  await snap(staff.page, '10-staff-verification');
  await staff.page.click('a:has-text("Matching and jobs")');
  await staff.page.click('button:has-text("Run matching")');
  await staff.page.waitForSelector('text=created: 1');

  // Introduction: the veil.
  await amara.page.reload();
  await amara.page.waitForSelector('text=Someone worth knowing.');
  await snap(amara.page, '04-introduction-veil');
  await amara.page.click('button:has-text("Accept introduction")');
  await amara.page.waitForSelector('text=You said yes.');
  await daniel.page.reload();
  await daniel.page.click('button:has-text("Accept introduction")');

  // Love letters.
  await amara.page.reload();
  await amara.page.waitForSelector('h1:has-text("Ask from the heart.")');
  await amara.page.fill('#q', 'What does a good Sunday look like to you?');
  await amara.page.click('button:has-text("Seal and send")');
  await amara.page.waitForSelector('text=Your letter is on its way.');
  await daniel.page.reload();
  await daniel.page.click('button[aria-label="Open letter"]');
  await daniel.page.fill('#ans', 'Church in the morning, then a long lunch with family and a walk by the river.');
  await daniel.page.click('button:has-text("Seal and send my answer")');
  await daniel.page.fill('#q', 'Text me at 617 555 0100?');
  await daniel.page.click('button:has-text("Seal and send")');
  await daniel.page.waitForSelector('text=Please do not share phone numbers');
  await amara.page.reload();
  await amara.page.waitForSelector('text=They wrote back.');
  await snap(amara.page, '05a-envelope');
  await amara.page.click('button[aria-label="Open letter"]');
  await amara.page.waitForSelector('text=Church in the morning');
  await snap(amara.page, '05-love-letters');
  // Finish the remaining letters (exactly three each) directly, so the test stays focused on the screens.
  const lm = db.sql(`SELECT id FROM matches WHERE stage = 'love_letters';`);
  const [aId, dId] = ['amara@demo.test', 'daniel@demo.test'].map((e) => db.sql(`SELECT id FROM accounts WHERE email = '${e}';`));
  db.sql(`SELECT ask_question('${lm}', '${dId}', 'Q?'); SELECT answer_question('${lm}', '${aId}', 'A.');`);
  for (let i = 0; i < 2; i++) db.sql(`SELECT ask_question('${lm}', '${aId}', 'Q?'); SELECT answer_question('${lm}', '${dId}', 'A.'); SELECT ask_question('${lm}', '${dId}', 'Q?'); SELECT answer_question('${lm}', '${aId}', 'A.');`);

  // Decide to meet.
  for (const p of [amara.page, daniel.page]) {
    await p.reload();
    await p.waitForSelector('text=Shall we meet?');
  }
  await snap(amara.page, '06-decide-to-meet');
  await amara.page.click('button:has-text("Yes, I would love to")');
  await amara.page.waitForSelector('text=Your match is making their own choice');
  await daniel.page.reload();
  await daniel.page.waitForSelector('text=Your match would like to meet you');
  await daniel.page.click('button:has-text("Yes, I would love to")');

  // Availability.
  const day = new Date(Date.now() + 3 * 86_400_000);
  const local = (d: Date, hh: number) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(hh).padStart(2, '0')}:00`;
  for (const p of [amara.page, daniel.page]) {
    await p.reload();
    await p.waitForSelector('text=When are you free?');
    await p.fill('#s1', local(day, 18));
    await p.fill('#e1', local(day, 21));
    await p.fill('#ar', 'Back Bay');
    if (p === amara.page) await snap(p, '07-availability');
    await p.click('button:has-text("Share my availability")');
    await p.waitForSelector('text=EverVow is arranging');
  }

  // Staff proposes the date.
  await staff.page.click('a:has-text("Date scheduling")');
  await staff.page.waitForSelector('text=Member 2');
  await staff.page.fill('input[name="venue"]', 'Harbor Café');
  await staff.page.fill('input[name="address"]', '1 Example Wharf, Boston');
  await staff.page.selectOption('select[name="activity"]', 'dinner');
  await staff.page.fill('input[name="start"]', local(day, 19));
  await staff.page.fill('input[name="end"]', local(day, 21));
  await snap(staff.page, '11-staff-scheduling');
  await staff.page.click('button:has-text("Propose this date")');
  await staff.page.waitForSelector('text=Date proposed to both members.');

  // Both confirm → meeting codes.
  for (const p of [amara.page, daniel.page]) {
    await p.reload();
    await p.click('button:has-text("Confirm this date")');
  }
  await amara.page.reload();
  await amara.page.waitForSelector('text=Your meeting words');
  await snap(amara.page, '08-date-confirmed');
  const danielCode = (await daniel.page.reload(), await daniel.page.textContent('.words'));

  // At the venue: fast-forward the clock in the database, confirm the code, press the help button.
  const m = db.sql(`SELECT id FROM matches WHERE stage = 'date_scheduled';`);
  db.sql(`UPDATE date_plans SET starts_at = now() - interval '10 minutes', ends_at = now() + interval '2 hours' WHERE match_id = '${m}';`);
  await amara.page.reload();
  await amara.page.fill('#mc', danielCode);
  await amara.page.click('button:has-text("Check their words")');
  await amara.page.waitForSelector('text=You heard their words');
  await amara.page.click('button:has-text("I need help now")');
  await amara.page.waitForSelector('text=call 911');
  await snap(amara.page, '09-at-the-date');
  await staff.page.click('a:has-text("Safety")');
  await staff.page.waitForSelector('text=emergency');
  await snap(staff.page, '12-staff-safety');

  // After the date → unveiled.
  db.sql(`UPDATE date_plans SET starts_at = now() - interval '6 hours', ends_at = now() - interval '4 hours' WHERE match_id = '${m}';`);
  await staff.page.click('a:has-text("Matching and jobs")');
  await staff.page.click('button:has-text("Run date follow-up")');
  await staff.page.waitForSelector('text=decisions opened: 1');
  for (const p of [amara.page, daniel.page]) {
    await p.reload();
    await p.click('button:has-text("Continue to my decision")');
    await p.click('button:has-text("Yes, I would")');
  }
  await amara.page.reload();
  await amara.page.waitForSelector('text=They chose you too.');
  await amara.page.waitForSelector('text=Daniel, ');
  await snap(amara.page, '13-unveiled');

  // Messages open after the unveiling.
  await amara.page.click('a:has-text("Send a message")');
  await amara.page.fill('#msg', 'I loved our evening.');
  await amara.page.click('button:has-text("Send")');
  await daniel.page.goto(base + '/app/#/messages');
  await daniel.page.waitForSelector('text=I loved our evening.');
  await snap(daniel.page, '14-messages');

  for (const who of [amara, daniel, staff]) assert.deepEqual(who.errors, [], `browser errors: ${JSON.stringify(who.errors)}`);
});

test('explore and The Haven: discovery, sharing, private journal', async () => {
  const { page, errors } = await signedIn('amara@demo.test', '/app/#/rooms', 390);
  await page.waitForSelector('text=Discover yourself.');
  await page.click('a:has-text("Values & Purpose")');
  await page.click('button:has-text("Discover my insight")');
  await page.waitForSelector('text=Choose an answer or skip.');
  await page.click('button.option:has-text("A peaceful home")');
  await page.click('button:has-text("Discover my insight")');
  await page.waitForSelector('text=A little more about you.');
  await snap(page, '20-insight');
  await page.goto(base + '/app/#/report');
  await page.waitForSelector('text=1 reflection explored');
  await page.click('a:has-text("Choose what to share")');
  await page.check('input[name="share"]');
  await page.check('input[name="consent"]');
  await page.click('button:has-text("Save sharing choices")');
  await page.waitForSelector('text=Sharing choices saved.');

  await page.goto(base + '/app/#/haven');
  await page.waitForSelector('text=Some days, your heart needs somewhere to rest.');
  await snap(page, '21-haven');
  await page.click('a:has-text("Heartbroken")');
  await page.click('a:has-text("Guide me through my feelings")');
  await page.fill('textarea', 'A private haven entry.');
  await page.click('button:has-text("Continue gently")');
  await page.waitForSelector('text=Reflection 2 of 3');
  await page.click('main a:has-text("Skip")');
  await page.waitForSelector('text=Reflection 3 of 3');
  await page.click('main a:has-text("Skip")');
  await page.waitForSelector('text=A little kindness for yourself.');
  await page.click('a:has-text("View my private journal")');
  await page.waitForSelector('text=A private haven entry.');
  await snap(page, '22-journal');
  // Haven text never appears in the discovery report.
  await page.goto(base + '/app/#/report');
  await page.waitForSelector('text=Your relationship portrait.');
  assert.ok(!(await page.textContent('main'))!.includes('A private haven entry.'));
  await page.goto(base + '/app/#/journal');
  await page.click('button:has-text("Delete")');
  await page.waitForSelector('main >> text=A private haven entry.', { state: 'detached' });
  assert.deepEqual(errors, []);
});
