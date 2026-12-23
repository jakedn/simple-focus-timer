// Keeps a full copy of the app, so it opens with no internet. Each time the app
// is opened, the copy is brought up to date first, if the server answers in time.

const COPY = 'simple-focus-timer';
const PATIENCE = 3000; // milliseconds
const FILES = [
  './', 'css/style.css', 'manifest.webmanifest',
  'js/core.js', 'js/clock.js', 'js/alarm.js', 'js/floating.js', 'js/app.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

// All or nothing, so the copy is never part old and part new. "no-cache" asks the
// server about every file, but only downloads the ones that changed.
async function update(signal) {
  const copy = await caches.open(COPY);
  await copy.addAll(FILES.map((file) => new Request(file, { cache: 'no-cache', signal })));
}

self.addEventListener('install', (event) => event.waitUntil(update()));

self.addEventListener('fetch', (event) => {
  if (event.request.method === 'GET') event.respondWith(answer(event.request));
});

async function answer(request) {
  const opening = request.mode === 'navigate';
  if (opening) await update(AbortSignal.timeout(PATIENCE)).catch(() => {}); // the copy we have will do
  // Any page address opens the app itself. Hosts like Cloudflare redirect
  // /index.html to /, and Chrome refuses to open a saved redirect.
  const saved = await caches.match(opening ? './' : request, { ignoreSearch: true, cacheName: COPY });
  return saved ?? fetch(request);
}
