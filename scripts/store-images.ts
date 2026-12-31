// Makes the Google Play and App Store images in docs/store/images from the real app running on fictional data.
// Usage: PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/store-images.ts
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs/store/images');
mkdirSync(out, { recursive: true });
const site = mkdtempSync(join(tmpdir(), 'unveiled-store-'));
execFileSync('bash', [join(root, 'scripts/build-preview.sh'), site]);
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff': 'font/woff' };
const server = createServer((req, res) => {
  const path = normalize(new URL(req.url ?? '/', 'http://x').pathname).replace(/^(\.\.[/\\])+/, '');
  if (path === '/blank') { res.writeHead(200, { 'content-type': 'text/html' }); return void res.end('<!DOCTYPE html><meta charset="utf-8"><body></body>'); }
  try { const body = readFileSync(join(site, path)); res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { chromium }: any = await import(process.env['PLAYWRIGHT_MODULE'] ?? 'playwright');
const browser = await chromium.launch();

// ---- The app's own screens ----
const phone = await browser.newContext({ viewport: { width: 390, height: 722 }, deviceScaleFactor: 2.4, timezoneId: 'America/New_York' });
const evening = new Date(); evening.setUTCHours(21, 30, 0, 0); // the sample date falls at dinner time
await phone.clock.setFixedTime(evening);
const app = await phone.newPage();
const hide = () => app.addStyleTag({ content: '.preview-box,.stagingflag{display:none!important}*{animation-duration:.01s!important;animation-delay:0s!important}' });
const settle = async () => { await app.waitForTimeout(900); await app.waitForFunction(() => !document.querySelector('main[aria-busy]')); };
const take = async (): Promise<string> => `data:image/png;base64,${((await app.screenshot()) as Buffer).toString('base64')}`;
const shots: Record<string, string> = {}, tall: Record<string, string> = {};
const both = async (name: string) => {
  await app.evaluate(() => scrollTo(0, 0)); shots[name] = await take();
  await app.setViewportSize({ width: 390, height: 874 }); await app.waitForTimeout(150); tall[name] = await take();
  await app.setViewportSize({ width: 390, height: 722 });
};
await app.goto(`${base}/app.html`); await hide(); await settle();
await app.click('.w-secondary'); await app.fill('#email', 'you@example.test'); await app.fill('#password', 'preview password');
await app.click('button[type="submit"]'); await app.waitForSelector('nav.tabs a'); await settle();
for (const [name, label] of [['letters', 'Love letters'], ['date', 'The date'], ['unveiled', 'The unveiling']] as const) {
  await app.evaluate((l: string) => { ([...document.querySelectorAll('.preview-jumps button')] as HTMLButtonElement[]).find((b) => b.textContent === l)!.click(); }, label);
  await settle(); await both(name);
}
for (const [name, route] of [['rooms', 'explore'], ['haven', 'haven']] as const) {
  await app.goto(`${base}/app.html#/${route}`); await settle(); await both(name);
}

// ---- 1080 x 1920 store pictures ----
const poster = await browser.newContext({ viewport: { width: 1080, height: 1920 } });
const page = await poster.newPage();
const FONTS = `@font-face{font-family:Crimson;font-weight:600;src:url(/assets/fonts/crimson-text-600.woff)}@font-face{font-family:DM;font-weight:100 1000;src:url(/assets/fonts/dm-sans-variable.woff)}*{box-sizing:border-box;margin:0}`;
const compose = async (html: string, css: string, file: string) => {
  await page.goto(`${base}/blank`);
  await page.setContent(`<!DOCTYPE html><meta charset="utf-8"><base href="${base}/"><style>${FONTS}${css}</style>${html}`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, file), omitBackground: file.startsWith('icon') });
};
const welcome = await browser.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5 });
const w = await welcome.newPage();
await w.goto(`${base}/app.html`); await w.waitForSelector('.w-primary'); await w.addStyleTag({ content: '.stagingflag{display:none!important}' }); await w.waitForTimeout(900);
await w.screenshot({ path: join(out, 'phone-1-welcome.png') });
const CAPTIONS = [
  ['letters', 'Write first.', 'Love letters, with no names and no photos.', '#390930'],
  ['date', 'Meet next.', 'In a public place, once you both say yes.', '#542280'],
  ['unveiled', 'See each other last.', 'Profiles open only when you both want them to.', '#7a1648'],
  ['rooms', 'Know your own heart.', 'Short questions to help you understand yourself.', '#542280'],
  ['haven', 'Rest when you need to.', 'The Haven is private, and always yours.', '#1d4539'],
] as const;
for (const [i, [name, title, text, colour]] of CAPTIONS.entries()) {
  await compose(`<h1>${title}</h1><p>${text}</p><img src="${shots[name]}">`,
    `body{width:1080px;height:1920px;overflow:hidden;background:${colour};color:#fff;text-align:center;padding-top:104px}
     h1{font:600 108px/1 Crimson;letter-spacing:-.02em}p{font:400 40px/1.35 DM;margin:26px 90px 62px;opacity:.9}
     img{width:836px;border-radius:64px 64px 0 0;border:12px solid rgba(255,255,255,.22);border-bottom:0;background-clip:padding-box}`, `phone-${i + 2}-${name}.png`);
}

// ---- App Store pictures, 1290 x 2796 (6.9-inch iPhone); Apple scales them down for the others ----
mkdirSync(join(out, 'iphone'), { recursive: true });
const big = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3 });
const wi = await big.newPage();
await wi.goto(`${base}/app.html`); await wi.waitForSelector('.w-primary'); await wi.addStyleTag({ content: '.stagingflag{display:none!important}:root{--safe-top:59px!important;--safe-bottom:34px!important}' }); await wi.waitForTimeout(900);
await wi.screenshot({ path: join(out, 'iphone', '1-welcome.png') });
await page.setViewportSize({ width: 1290, height: 2796 });
for (const [i, [name, title, text, colour]] of CAPTIONS.entries()) {
  await compose(`<h1>${title}</h1><p>${text}</p><img src="${tall[name]}">`,
    `body{width:1290px;height:2796px;overflow:hidden;background:${colour};color:#fff;text-align:center;padding-top:190px}
     h1{font:600 132px/1 Crimson;letter-spacing:-.02em}p{font:400 50px/1.35 DM;margin:34px 90px 96px;opacity:.9}
     img{width:1030px;border-radius:84px 84px 0 0;border:14px solid rgba(255,255,255,.22);border-bottom:0;background-clip:padding-box}`, `iphone/${i + 2}-${name}.png`);
}

// ---- Feature graphic (1024 x 500) and icon (512 x 512) ----
await page.setViewportSize({ width: 1024, height: 500 });
const heart = 'M256 404s-150-92-150-202a86 86 0 0 1 150-57 86 86 0 0 1 150 57c0 110-150 202-150 202z';
await compose(`<div><h1>unveiled.</h1><p>Write first. Meet next.<br>See each other last.</p></div>
  <svg viewBox="60 70 392 372"><defs><linearGradient id="h" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d6b8ff"/><stop offset="1" stop-color="#7a3fd6"/></linearGradient><filter id="g" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="26"/></filter></defs>
  <path d="${heart}" fill="#b98cff" opacity=".55" filter="url(#g)"/><path d="${heart}" fill="url(#h)"/></svg>`,
  `body{width:1024px;height:500px;overflow:hidden;background:#390930;color:#fff;display:flex;align-items:center;justify-content:center;gap:70px}
   h1{font:600 118px/1 Crimson;letter-spacing:-.02em}p{font:400 33px/1.4 DM;margin-top:18px;color:#ecdcfb}svg{width:330px;overflow:visible}`, 'feature-graphic.png');
await page.setViewportSize({ width: 512, height: 512 });
await compose('<img src="icon.svg">', 'body{width:512px;height:512px}img{width:512px;height:512px;display:block}', 'icon-512.png');
await browser.close(); server.close();
writeFileSync(join(out, 'README.md'), 'Made by `scripts/store-images.ts` from the real app with fictional people. Run it again whenever the app changes.\n');
console.log(`Store images written to ${out}`);
