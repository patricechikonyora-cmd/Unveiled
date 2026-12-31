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
  server?.closeAllConnections?.(); // live-update streams
  await new Promise((r) => server?.close(r));
  db?.drop();
});

async function signedIn(email: string, path = '/app/', width = 430) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  page.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); }); // handled 4xx responses are expected
  // The signed-out root is the welcome screen; deep links ask to sign in and return there.
  await page.goto(base + (path === '/app/' ? '/app/#/signin' : path));
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  return { page, errors };
}

const snap = (page: { screenshot(o: object): Promise<unknown> }, name: string) => page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });

test('welcome: approved design at 360, 390 and 430 wide; both buttons, keyboard, local assets only, returning members resume', async () => {
  for (const [w, h] of [[360, 780], [390, 844], [430, 932]] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const offsite: string[] = [];
    // Everything must load from this server: block and record any request elsewhere.
    await page.route('**/*', (route: { request(): { url(): string }; abort(): Promise<void>; continue(): Promise<void> }) => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      offsite.push(url); return route.abort();
    });
    await page.goto(base + '/app/');
    await page.waitForSelector('.w-primary');
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(offsite, [], 'no external requests');
    const state = await page.evaluate(() => ({
      img: (document.querySelector('.welcome-photo') as HTMLImageElement).naturalWidth,
      serif: document.fonts.check('600 40px "Crimson Text"') && document.fonts.check('italic 600 40px "Crimson Text"'),
      sans: document.fonts.check('400 20px "DM Sans"'),
      h1: document.querySelector('h1')!.textContent,
      text: ['.welcome-mark', '.w-connect', '.w-intent', '.w-sub', '.w-primary', '.w-secondary', '.w-foot'].map((q) => (document.querySelector(q) as HTMLElement).innerText.replace(/\s+/g, ' ').trim()),
      appbar: getComputedStyle(document.querySelector('.appbar')!).display,
      overflowX: document.documentElement.scrollWidth > innerWidth,
      buttons: [...document.querySelectorAll('.w-primary, .w-secondary')].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.right, r.bottom, r.height]; }),
    }));
    assert.equal(state.img, 941, 'the photograph is served locally');
    assert.ok(state.serif && state.sans, 'bundled fonts are used');
    assert.equal(state.h1, 'Connect. Intentionally.');
    assert.deepEqual(state.text, ['unveiled.', 'Connect.', 'Intentionally.', 'Meet beyond appearances. Discover what brings you closer.',
      'Start connecting →', 'I already have an account', 'No swiping. No public profiles. · 18+']);
    assert.equal(state.appbar, 'none');
    assert.equal(state.overflowX, false);
    for (const [l, r, b, ht] of state.buttons) { assert.ok(l >= 16 && r <= w - 16 && b <= h && ht >= 44, `button fits at ${w}px`); }
    await page.screenshot({ path: join(shots, `00-welcome-${w}x${h}.png`) });
    await ctx.close();
  }

  // Keyboard: Tab reaches the primary then the secondary button, with a visible focus ring; Enter opens sign-up.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(base + '/app/');
  await page.waitForSelector('.w-primary');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Start connecting→');
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle), 'none');
  assert.equal(await page.getAttribute('.w-primary', 'aria-label') ?? (await page.$eval('.w-primary span', (e: Element) => e.getAttribute('aria-hidden'))), 'true');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'I already have an account');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await page.waitForSelector('text=Begin with intention.');
  assert.equal(await page.inputValue('#email'), '');
  // Back to the welcome screen, then the secondary button opens sign-in.
  await page.goBack();
  await page.waitForSelector('.w-secondary');
  await page.click('.w-secondary');
  await page.waitForSelector('text=Welcome back.');
  // A returning member signs in and resumes their own account, not the welcome screen or onboarding.
  await page.fill('input[name="email"]', 'amara@demo.test');
  await page.fill('input[name="password"]', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForSelector('nav.tabs a');
  assert.equal(await page.locator('.welcome').count(), 0);
  await page.goto(base + '/app/');
  await page.waitForSelector('nav.tabs a');
  assert.equal(await page.locator('.welcome').count(), 0, 'signed-in members never see the welcome screen');
  assert.equal(await page.evaluate(() => document.body.classList.contains('welcome-mode')), false);
  await ctx.close();
});

test('staging: invite code on sign-up, test-version flag, and resetting a password from the emailed link', async () => {
  const mails: { to: string; text: string }[] = [];
  const stagingServer: Server = createApi({
    db: new PsqlDb(db.url), sessionPepper: 'ui-test-pepper-0123456789', secureCookies: false, authRateLimit: 100,
    staticSites: [{ prefix: '/app/', dir: join(root, 'apps/web/public') }],
    staging: true, inviteCode: 'roses-and-letters', publicUrl: 'https://unveiled-staging.example.test',
    mailer: { async send(m) { mails.push(m); } },
  });
  await new Promise<void>((r) => stagingServer.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${(stagingServer.address() as AddressInfo).port}`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  await page.goto(at + '/app/');
  await page.waitForSelector('.w-primary');
  assert.equal(await page.textContent('.stagingflag'), 'Test version');
  await page.click('.w-primary');
  await page.waitForSelector('#invite');
  await page.fill('#email', 'tess@example.test');
  await page.fill('#password', 'a long enough password');
  await page.fill('#dob', '1994-05-05');
  await page.fill('#invite', 'wrong-code');
  await page.check('input[name="terms"]');
  await page.click('button:has-text("Create account")');
  await page.waitForSelector('text=Please enter the invite code you were given.');
  await page.fill('#invite', 'roses-and-letters');
  await page.click('button:has-text("Create account")');
  await page.waitForSelector('text=Tell us who you are');
  await snap(page, '90-staging-onboarding');
  // Sign out, then reset the password from the emailed link.
  await ctx.clearCookies();
  await page.goto(at + '/app/#/signin');
  await page.click('text=Forgot your password?');
  await page.fill('#remail', 'tess@example.test');
  await page.click('button:has-text("Send reset link")');
  await page.waitForSelector('text=If that address has an account');
  assert.equal(mails.length, 1);
  const path = /\/app\/#\/reset\/[A-Za-z0-9_-]+/.exec(mails[0]!.text)![0];
  await page.goto(at + path);
  await page.fill('#np', 'a fresh long password');
  await page.fill('#np2', 'a fresh long password');
  await page.click('button:has-text("Change password")');
  await page.waitForSelector('text=Welcome back.');
  await page.fill('input[name="email"]', 'tess@example.test');
  await page.fill('input[name="password"]', 'a fresh long password');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Tell us who you are');
  assert.deepEqual(errors, []);
  await ctx.close();
  stagingServer.closeAllConnections?.();
  await new Promise((r) => stagingServer.close(r));
});

test('installable: app manifest and icons, a service worker that never stores member data, and an offline screen', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(base + '/app/');
  await page.waitForSelector('.w-primary');
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]')!.getAttribute('href')!)).json());
  assert.equal(manifest.name, 'Unveiled');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  for (const size of ['192x192', '512x512']) assert.ok(manifest.icons.some((i: { sizes: string; type: string }) => i.sizes === size && i.type === 'image/png'), size);
  assert.ok(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable'));
  const icons = await page.evaluate(async () => Promise.all(['icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'].map(async (u) => {
    const r = await fetch(u); const b = await createImageBitmap(await r.blob()); return [r.status, b.width];
  })));
  assert.deepEqual(icons, [[200, 180], [200, 192], [200, 512]]);
  assert.equal(await page.getAttribute('link[rel="apple-touch-icon"]', 'href'), 'icons/icon-180.png');
  // The service worker installs and stores only the app's own files.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForSelector('.w-primary');
  // Sign in so member data is fetched, then confirm none of it was stored.
  await page.goto(base + '/app/#/signin');
  await page.fill('input[name="email"]', 'amara@demo.test');
  await page.fill('input[name="password"]', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForSelector('nav.tabs a');
  const stored = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });
  assert.ok(stored.includes('/app/app.js') && stored.includes('/app/assets/welcome-couple.webp'), stored.join(','));
  assert.ok(stored.every((u: string) => !u.includes('/v1/')), 'no member data in the cache');
  // You page offers the home-screen option; the install page never shows a button that can't work.
  await page.goto(base + '/app/#/install');
  await page.waitForSelector('text=Add Unveiled to your home screen.');
  assert.ok(await page.locator('button:has-text("Install Unveiled"), ol.steps').count() >= 1);
  // Offline: the stored app opens and explains, instead of a browser error page.
  await ctx.setOffline(true);
  await page.goto(base + '/app/');
  await page.waitForSelector('text=You’re offline.');
  assert.equal(await page.locator('text=Everything you have shared is safe on our servers.').count(), 1);
  await snap(page, '95-offline');
  await ctx.setOffline(false);
  await page.click('button:has-text("Try again")');
  await page.waitForSelector('nav.tabs a');
  await ctx.close();
});

test('polish: drawn icons everywhere, password reveal, a second tap for what cannot be undone, honest safety text in a test version', async () => {
  const source = await (await fetch(base + '/app/app.js')).text();
  assert.doesNotMatch(source, /[✺♡◉∞❀♧◇✧☾⇩▣✎✉◈♥⌁]/u, 'icons are drawn, never keyboard symbols');
  const errors: string[] = [];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e: Error) => errors.push(e.message));
  // This page is served as a test version, whatever the server says.
  await page.route('**/v1/config', (r: { fulfill(x: object): Promise<void> }) => r.fulfill({ json: { staging: true, inviteRequired: false, passwordReset: false } }));
  await page.goto(base + '/app/#/signin');
  await page.fill('input[name="email"]', 'amara@demo.test');
  await page.fill('#password', DEMO_PASSWORD);
  await page.click('button:has-text("Show")');
  assert.equal(await page.getAttribute('#password', 'type'), 'text');
  await page.click('button:has-text("Hide")');
  assert.equal(await page.getAttribute('#password', 'type'), 'password');
  await page.click('button[type="submit"]');
  await page.waitForSelector('nav.tabs a');
  for (const route of ['explore', 'you', 'rooms', 'haven', 'how', 'profile', 'journey', 'account', 'letters', 'journal', 'pulse']) {
    await page.goto(`${base}/app/#/${route}`);
    await page.waitForFunction((r: string) => location.hash === `#/${r}` && !document.querySelector('main[aria-busy]') && document.querySelector('main h1'), route);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${route} fits a 360 px phone`);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]), select, textarea')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.outerHTML.slice(0, 80))), [], `${route}: small lettering in a box makes iPhones zoom in`);
  }
  await page.goto(base + '/app/#/safety');
  await page.waitForSelector('text=no safety team is on duty');
  assert.equal(await page.locator('text=our safety team is on hand').count(), 0);
  // One tap only asks; nothing is deleted until the second.
  let cleared = 0;
  await page.route('**/v1/**', (r: { request(): { method(): string }; continue(): Promise<void>; fulfill(x: object): Promise<void> }) => {
    if (r.request().method() !== 'DELETE') return r.continue();
    cleared += 1; return r.fulfill({ json: { ok: true } });
  });
  await page.route('**/v1/me/discovery/history', (r: { fulfill(x: object): Promise<void> }) => r.fulfill({ json: { answers: [
    { key: 'k', roomName: 'Values & Purpose', question: 'A question?', choices: ['One', 'Two'], choice: 0, note: null, private: false }] } }));
  await page.goto(base + '/app/#/history');
  await page.click('button:has-text("Clear all my Discovery answers")');
  await page.waitForSelector('button.sure');
  assert.equal(cleared, 0);
  await page.click('button.sure');
  await page.waitForFunction(() => !document.querySelector('button.sure'));
  assert.equal(cleared, 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('terms and privacy open over the sign-up form without losing what was typed, and on public pages', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await ctx.newPage();
  await page.goto(base + '/app/#/join');
  await page.fill('#email', 'kept@example.test');
  for (const name of ['terms of use', 'privacy policy']) {
    await page.click(`button:has-text("${name}")`);
    await page.waitForSelector('dialog.legalbox[open] >> text=Draft.');
    assert.equal(await page.isChecked('input[name="terms"]'), false, 'reading is not agreeing');
    await page.click('dialog.legalbox button:has-text("Close")');
    await page.waitForSelector('dialog.legalbox', { state: 'detached' });
  }
  assert.equal(await page.inputValue('#email'), 'kept@example.test');
  for (const slug of ['', 'terms', 'privacy', 'child-safety', 'delete-account', 'contact']) {
    const res = await page.goto(`${base}/legal/${slug}`);
    assert.equal(res.status(), 200);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, slug);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(253, 250, 255)', 'styled');
  }
  await page.goto(`${base}/legal/delete-account`);
  await page.click('text=Sign in to delete your account');
  await page.waitForSelector('text=Welcome back.');
  await ctx.close();
});

test('a page that refreshes itself keeps every word typed while it was refreshing', async () => {
  const { page } = await signedIn('amara@demo.test', '/app/#/safety');
  await page.waitForSelector('#rd');
  await page.fill('#rd', 'Typed before. ');
  let asked!: () => void; const started = new Promise<void>((r) => { asked = r; });
  let go!: () => void; const gate = new Promise<void>((r) => { go = r; });
  await page.route('**/v1/me/match', async (r: { continue(): Promise<void> }) => { asked(); await gate; await r.continue(); });
  await page.evaluate(() => { (window as unknown as { old: unknown }).old = document.querySelector('#rd'); document.dispatchEvent(new Event('visibilitychange')); });
  await started; // the refresh is under way, waiting for the server
  await page.focus('#rd'); await page.keyboard.press('End'); await page.keyboard.type('Typed during.');
  go();
  await page.waitForFunction(() => document.querySelector('#rd') && document.querySelector('#rd') !== (window as unknown as { old: unknown }).old);
  assert.equal(await page.inputValue('#rd'), 'Typed before. Typed during.');
  await page.keyboard.type(' And after.');
  assert.equal(await page.inputValue('#rd'), 'Typed before. Typed during. And after.', 'the cursor stays where it was');
  await page.context().close();
});

test('new member: sign up and complete onboarding', async () => {
  const ctx = await browser.newContext({ viewport: { width: 430, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(base + '/app/');
  await snap(page, '01-welcome');
  await page.click('a:has-text("Start connecting")');
  await page.waitForSelector('text=Begin with intention.');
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
  await daniel.page.waitForSelector('text=This looks like it may include a phone number');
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
  // The moment follows the server's reply: Daniel hasn't answered, so it must not suggest that he has.
  await amara.page.waitForSelector('.yes-moment.found');
  assert.equal(await amara.page.textContent('.yes-ready'), 'Your yes is saved. Now it’s their turn.');
  assert.ok((await amara.page.textContent('.yes-phrase'))!.length > 10);
  await amara.page.waitForTimeout(1500);
  await snap(amara.page, '06b-yes-waiting');
  await amara.page.waitForSelector('.yes-moment', { state: 'detached', timeout: 8000 });
  await amara.page.waitForSelector('text=Your match is making their own choice');
  await daniel.page.reload();
  await daniel.page.waitForSelector('text=Your match would like to meet you');
  await daniel.page.click('button:has-text("Yes, I would love to")');
  await daniel.page.waitForSelector('.yes-moment.found');
  assert.equal(await daniel.page.textContent('.yes-ready'), 'You both said yes. Let’s find a time.');
  await daniel.page.click('.yes-moment'); // a tap skips ahead
  await daniel.page.waitForSelector('.yes-moment', { state: 'detached', timeout: 5000 });
  await daniel.page.waitForSelector('text=Make time for love.');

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

test('explore and The Haven: a Discovery session, My Portrait, sharing, private journal', async () => {
  const { page, errors } = await signedIn('amara@demo.test', '/app/#/rooms', 390);
  await page.waitForSelector('text=Discover yourself.');
  await page.waitForSelector('summary:has-text("About Discovery and insights")');
  await snap(page, '19-rooms');
  await page.click('a:has-text("Values & Purpose")');
  await page.waitForSelector('button:has-text("Save my answer")');
  assert.match(await page.textContent('main') ?? '', /suggested 10/);
  await page.click('button:has-text("Save my answer")');
  await page.waitForSelector('text=Choose an answer, write a few words, or skip.');
  await page.click('button.option >> nth=0');
  await page.click('button:has-text("Save my answer")');
  await page.waitForSelector('text=A small reflection');
  await snap(page, '20-insight');
  const before = await page.textContent('.card.question');
  await page.click('button:has-text("Skip this one")');
  await page.waitForFunction((t: string | null) => document.querySelector('.card.question')?.textContent !== t, before);
  // Leave mid-session and come back: the same question is waiting.
  const waiting = await page.textContent('.card.question');
  await page.goto(base + '/app/#/explore');
  await page.goto(base + '/app/#/room/values');
  await page.waitForSelector('.card.question');
  assert.equal(await page.textContent('.card.question'), waiting);
  await page.click('button:has-text("Finish for now")');
  await page.waitForSelector('h1:has-text("My Portrait.")');
  await page.waitForSelector('text=1 reflection · 1 of 8 rooms');
  await page.click('summary:has-text("Why am I seeing this?") >> nth=0');
  await snap(page, '20b-portrait');
  await page.click('a:has-text("Choose what to share")');
  await page.waitForSelector('text=Share only what you choose.');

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
  await page.waitForSelector('h1:has-text("My Portrait.")');
  assert.ok(!(await page.textContent('main'))!.includes('A private haven entry.'));
  await page.goto(base + '/app/#/journal');
  await page.click('button:has-text("Delete")');
  await page.waitForSelector('main >> text=A private haven entry.', { state: 'detached' });
  assert.deepEqual(errors, []);
});

// ---- Fresh, verified members for the lifecycle and Pulse journeys ----
async function apiCall(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
async function freshMember(email: string, first: string, gender: 'man' | 'woman') {
  const { token, accountId } = await apiCall('POST', '/v1/auth/register', { email, password: DEMO_PASSWORD, dateOfBirth: '1991-04-04', acceptedPolicyVersion: '2026-12' });
  await apiCall('PUT', '/v1/me/profile', { firstName: first, dateOfBirth: '1991-04-04', gender, seekingGenders: [gender === 'man' ? 'woman' : 'man'], city: 'Portland', countryCode: 'US', intent: 'marriage' }, token);
  await apiCall('PUT', '/v1/me/matching', { ageMin: 25, ageMax: 45, attributes: {}, nonNegotiables: {},
    answers: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'].map((k, i) => ({ questionKey: k, dimension: ['core_values', 'future_alignment', 'emotional_communication', 'lifestyle'][i % 4], value: 4, importance: 2 })) }, token);
  db.sql(`UPDATE accounts SET status = 'active' WHERE id = '${accountId}';`);
  return accountId as string;
}

test('lifecycle: "Not now" closes the connection for both at once, and the other screen updates live', async () => {
  const ivy = await freshMember('ivy@example.test', 'Ivy', 'woman');
  const leo = await freshMember('leo@example.test', 'Leo', 'man');
  db.sql(`SELECT create_match('${ivy}', '${leo}', '{"themes":["You share similar core values"]}');`);
  const a = await signedIn('ivy@example.test', '/app/#/connect', 390);
  const b = await signedIn('leo@example.test', '/app/#/connect', 390);
  await a.page.waitForSelector('text=Someone worth knowing.');
  await b.page.waitForSelector('text=Someone worth knowing.');
  assert.equal(await a.page.locator('.heart.red').count(), 1, 'ruby heart during a connection');
  await snap(a.page, '30-heart-ruby');
  await b.page.click('button:has-text("Not now")');
  await b.page.waitForSelector('text=Every chapter matters.');
  // Ivy did nothing: her open screen changes by itself.
  await a.page.waitForSelector('text=Your last connection has closed.', { timeout: 10_000 });
  assert.equal(await a.page.locator('.heart.red').count(), 0, 'back to the purple heart');
  assert.equal(await a.page.locator('.heart:not(.red)').count(), 1);
  await snap(a.page, '31-heart-purple-after-close');
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.page.context().close();
  await b.page.context().close();
});

test('lifecycle: a decline from the other account works the same way, and both hearts return to purple', async () => {
  const una = await freshMember('una@example.test', 'Una', 'woman');
  const vic = await freshMember('vic@example.test', 'Vic', 'man');
  db.sql(`SELECT create_match('${una}', '${vic}', '{"themes":["You share similar core values"]}');`);
  const a = await signedIn('una@example.test', '/app/#/connect', 390);
  const b = await signedIn('vic@example.test', '/app/#/connect', 390);
  await a.page.waitForSelector('text=Someone worth knowing.');
  await b.page.waitForSelector('text=Someone worth knowing.');
  for (const p of [a.page, b.page]) assert.equal(await p.locator('.heart.red').count(), 1);
  await a.page.click('button:has-text("Not now")'); // this time the first member declines
  await a.page.waitForSelector('text=Every chapter matters.');
  await b.page.waitForSelector('text=Your last connection has closed.', { timeout: 10_000 });
  for (const p of [a.page, b.page]) {
    await p.goto(base + '/app/#/connect');
    await p.waitForSelector('.heart');
    assert.equal(await p.locator('.heart.red').count(), 0);
  }
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.page.context().close();
  await b.page.context().close();
});

test('Pulse: moods, a private invitation, five short messages with identity protection, and a mutual proposal that begins an introduction', async () => {
  await freshMember('mia@example.test', 'Mia', 'woman');
  await freshMember('ned@example.test', 'Ned', 'man');
  const a = await signedIn('mia@example.test', '/app/', 390);
  const b = await signedIn('ned@example.test', '/app/', 390);
  await a.page.waitForSelector('text=What’s your energy today?'); // Home opens on Pulse
  assert.equal(await a.page.locator('.tabs a').count(), 4, 'Home, Explore, Journey, You');
  await snap(a.page, '32-pulse');
  for (const p of [a.page, b.page]) {
    await p.click('button.mood:has-text("Curious")');
    await p.click('button:has-text("Share my mood")');
    await p.waitForSelector('text=You are open to talking');
  }
  const rootMood = (p: typeof a.page) => p.evaluate(() => document.documentElement.style.getPropertyValue('--mood-color'));
  assert.equal(await rootMood(a.page), '#42BFC4', 'the waveform takes the Curious color');
  await a.page.reload();
  await a.page.waitForSelector('.pulseperson:has-text("Ned")');
  // Ned's ring shows HIS published mood, whatever Mia picks locally; a local pick is not published.
  await a.page.click('button.mood:has-text("Happy")');
  assert.equal(await rootMood(a.page), '#EAB83D');
  assert.equal(await a.page.getAttribute('.pulseperson:has-text("Ned") .pulseavatar', 'data-mood'), 'curious');
  assert.equal(await a.page.$eval('.pulseperson:has-text("Ned") .pulseavatar', (el: Element) => getComputedStyle(el).borderTopColor), 'rgb(66, 191, 196)');
  await a.page.click('button[aria-pressed="false"]:has-text("Everyone")');
  await a.page.waitForSelector('.pulseperson:has-text("Ned")');
  await snap(a.page, '32b-pulse-moods');
  await a.page.click('button.mood:has-text("Curious")');
  assert.equal(await rootMood(a.page), '#42BFC4');
  await a.page.click('.pulseperson:has-text("Ned") a:has-text("Connect")');
  await a.page.waitForSelector('text=Five short messages each. Up to 15 minutes.');
  await a.page.click('button:has-text("Invite Ned")');
  await a.page.waitForSelector('text=Invitation sent.');
  await b.page.waitForSelector('text=Mia would like a Moment with you', { timeout: 10_000 }); // live
  await b.page.click('button:has-text("Accept")');
  await b.page.waitForSelector('text=Your Moment is active');
  await a.page.waitForSelector('text=5 of 5 messages left', { timeout: 10_000 });
  await a.page.fill('#pulseMessage', 'Find me on insta @mia.p');
  await a.page.click('button:has-text("Send")');
  await a.page.waitForSelector('.pulsewarn:has-text("social media handle")');
  assert.equal(await a.page.inputValue('#pulseMessage'), 'Find me on insta @mia.p', 'kept so it can be edited');
  await a.page.fill('#pulseMessage', 'I am 35 and dinner at 7pm sounds lovely. What is your favourite book?');
  await a.page.click('button:has-text("Send")');
  await a.page.waitForSelector('text=4 of 5 messages left');
  await b.page.waitForSelector('.pulsebubble:has-text("favourite book")', { timeout: 10_000 });
  await snap(b.page, '33-pulse-moment');
  // Mia proposes during the conversation; Ned decides privately.
  await a.page.click('button:has-text("Propose a match")');
  await a.page.waitForSelector('text=Let’s see what unfolds.');
  await b.page.waitForSelector('text=Leave a little mystery.', { timeout: 10_000 });
  await b.page.click('button:has-text("Propose a match")');
  await b.page.waitForSelector('text=The feeling is mutual.');
  await a.page.waitForSelector('text=The feeling is mutual.', { timeout: 10_000 });
  await snap(a.page, '34-pulse-mutual');
  await a.page.click('a:has-text("Go to your connection")');
  await a.page.waitForSelector('h1:has-text("Ned, ")');
  assert.equal(await a.page.locator('.heart.red').count(), 1, 'now the romantic heart glows');
  await snap(a.page, '35-pulse-introduction');
  assert.deepEqual([...a.errors, ...b.errors], []);
});

test('Content Studio: an editor publishes a new Discovery question that members then see', async () => {
  const staff = await signedIn('content@demo.evervow.test', '/staff/#content', 1280);
  await staff.page.waitForSelector('text=Reason for access');
  await staff.page.fill('#r', 'Weekly content update');
  await staff.page.click('button:has-text("Set")');
  await staff.page.waitForSelector('h1:has-text("Content Studio")');
  await staff.page.click('summary:has-text("Add new")');
  await staff.page.selectOption('select[name="room"]', 'values');
  await staff.page.fill('details[open] textarea[name="text"]', 'What does a meaningful weekend look like?');
  await staff.page.fill('details[open] textarea[name="choices"]', 'Rest\nService\nAdventure');
  await staff.page.fill('details[open] textarea[name="insight"]', 'Weekends reveal what we value.');
  await staff.page.click('button:has-text("Save draft")');
  await staff.page.waitForSelector('tr:has-text("meaningful weekend") .status.draft');
  await staff.page.click('tr:has-text("meaningful weekend") button:has-text("Publish")');
  await staff.page.waitForSelector('tr:has-text("meaningful weekend") .status.published');
  await snap(staff.page, '36-content-studio');
  const m = await signedIn('ivy@example.test', '/app/#/rooms', 390);
  await m.page.waitForSelector('a:has-text("Values & Purpose")');
  // A room starts with 9 questions; the newly published one makes 10.
  assert.match(await m.page.textContent('a:has-text("Values & Purpose")') ?? '', /10 questions/);
  assert.deepEqual([...staff.errors, ...m.errors], []);
});
