// Unveiled service worker: makes the app installable and quick to open, and shows a friendly offline screen.
// It only ever stores the app's own public files. Nothing from /v1/ (member data) is ever stored here.
const CACHE = 'unveiled-shell-v4';
const SHELL = [
  './', 'index.html', 'app.js', 'yes-moment.js', 'icons.js', 'legal-text.js', 'styles.css', 'manifest.webmanifest', 'icon.svg',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'assets/welcome-couple.webp', 'assets/fonts/crimson-text-600.woff', 'assets/fonts/crimson-text-600-italic.woff', 'assets/fonts/dm-sans-variable.woff',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('unveiled-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Only the app's own files, never member data, never other sites.
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/v1/')) return;
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  // Fresh from the network first, so updates show at once; the stored copy is only for when there is no connection.
  event.respondWith(fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(async () => (await caches.match(req, { ignoreSearch: true }))
    ?? (req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
