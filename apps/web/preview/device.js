// Phone frame for the preview: switches device size, scales the phone to fit the window, and keeps the
// status bar readable against the app's theme colour. On an actual phone the app opens full screen instead.
const DEVICES = { iphone: [393, 852], promax: [430, 932], android: [360, 780] };
const onRealPhone = matchMedia('(max-width: 560px), (pointer: coarse) and (max-width: 900px)').matches;
if (onRealPhone) location.replace(`app.html${location.hash}`);

const phone = document.querySelector('.phone');
const screen = document.querySelector('.screen');
const frame = document.querySelector('iframe');
const fit = document.querySelector('.fit');
let device = 'iphone';
try { device = DEVICES[localStorage.getItem('unveiled:preview-device')] ? localStorage.getItem('unveiled:preview-device') : 'iphone'; } catch { /* storage unavailable */ }

function scale() {
  const [w, h] = DEVICES[device];
  const outerW = w + 30, outerH = h + 30;
  const s = Math.min(1, fit.clientWidth / outerW, fit.clientHeight / outerH);
  phone.style.transform = `scale(${s})`;
  phone.style.margin = `${(outerH * (s - 1)) / 2}px ${(outerW * (s - 1)) / 2}px`;
}
function choose(next, keepPlace = true) {
  device = next;
  phone.dataset.device = next;
  document.querySelectorAll('.sizes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.device === next)));
  if (keepPlace) frame.contentWindow?.postMessage({ type: 'unveiled-frame', device: next }, location.origin);
  else frame.src = `app.html?frame=${next}`;
  try { localStorage.setItem('unveiled:preview-device', next); } catch { /* storage unavailable */ }
  scale();
}
document.querySelectorAll('.sizes button').forEach((b) => b.addEventListener('click', () => choose(b.dataset.device)));
addEventListener('resize', scale);

// Light status-bar text on dark app screens (the welcome screen sets a deep plum theme colour).
function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? ''); if (!m) return 1;
  const n = parseInt(m[1], 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
function watchTheme() {
  let doc; try { doc = frame.contentDocument; } catch { return; }
  if (!doc) return;
  const update = () => screen.classList.toggle('dark', luminance(doc.querySelector('meta[name="theme-color"]')?.getAttribute('content')) < 0.45);
  update();
  new MutationObserver(update).observe(doc.head, { subtree: true, attributes: true, attributeFilter: ['content'] });
}
frame.addEventListener('load', watchTheme);
if (device !== 'iphone') choose(device, false); else scale();
