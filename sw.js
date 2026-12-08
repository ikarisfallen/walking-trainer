/* Service worker: keeps a copy of the app so it opens and runs without a connection once installed.
 *
 * - The app's own pages, scripts and styles are fetched from the network first, so a push to GitHub shows up on the
 *   next launch; the stored copy is used only when the network does not answer.
 * - Things that never change (piano samples, vendor libraries, icons) are served from the stored copy first.
 * - The Lead voice's guitar samples come from another site; they are stored the first time they are heard, so the
 *   Lead works offline only after it has been used once online.
 *
 * Raise CACHE when a file is added to or removed from the list below. */
const CACHE = 'walking-trainer-v6';
const PIANO = ['A1', 'A2', 'A3', 'A4', 'A5', 'C2', 'C3', 'C4', 'C5', 'C6', 'Ds2', 'Ds3', 'Ds4', 'Ds5', 'Fs2', 'Fs3', 'Fs4', 'Fs5'];
const ASSETS = [
  './index.html', './speed.html', './styles.css', './songs.js', './manifest.webmanifest',
  './js/rhythm.js', './js/notation.js', './js/audio.js', './js/analysis.js', './js/progress.js', './js/speed.js',
  './js/walking.js', './js/chords.js', './js/plan.js', './js/icons.js', './js/app.js', './js/pwa.js', './drums/ballad-4-4-80bpm.mp3', './drums/medium-4-4-100bpm.mp3', './drums/medium-4-4-120bpm.mp3', './drums/up-4-4-180bpm.mp3',
  './vendor/vexflow.js', './vendor/Tone.js',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png',
].concat(PIANO.map((n) => `./piano/${n}.mp3`));
const LEAD_HOST = 'nbrosowsky.github.io';

// Files are stored under their address without the ?v= tag, so each one has a single, current copy.
const keyOf = (url) => { const u = new URL(url); u.search = ''; u.hash = ''; if (u.pathname.endsWith('/')) u.pathname += 'index.html'; return u.href; };

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(ASSETS.map((a) => {
        const url = new URL(a, self.location).href;
        return fetch(url, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(a + ' ' + r.status); return c.put(keyOf(url), r); });
      })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('walking-trainer-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const store = (key, resp) => { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {}); return resp; };

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url), own = url.origin === self.location.origin;
  if (!own && url.hostname !== LEAD_HOST) return;
  const key = keyOf(req.url);
  const fixed = !own || /\/(piano|vendor)\//.test(url.pathname) || /\.png$/.test(url.pathname);

  if (fixed) {
    event.respondWith(caches.match(key).then((hit) => hit || fetch(req).then((r) => (r.ok ? store(key, r) : r))));
    return;
  }
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((r) => (r.ok ? store(key, r) : r))
      .catch(() => caches.match(key).then((hit) => hit || (req.mode === 'navigate' ? caches.match(keyOf(new URL('./index.html', self.location).href)) : undefined)).then((hit) => hit || Response.error()))
  );
});
