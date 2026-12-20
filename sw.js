// Leonida — carte FR : fonctionnement hors ligne.
// Coquille et données : réseau d'abord (pour recevoir les mises à jour), cache en secours.
// Morceaux de carte (les nôtres et ceux d'Open GTA 6 Map), polices et photos déjà vues : cache d'abord. La synchro GitHub n'est jamais mise en cache.
const VERSION = 'v16';
const SHELL = 'leonida-shell-' + VERSION;
const DATA = 'leonida-data';
const TILES = 'leonida-tiles';
const FONTS = 'leonida-fonts';
const PHOTOS = 'leonida-photos';
const PHOTO_MAX = 400;
const SHELL_FILES = ['./', './index.html', './manifest.webmanifest', './vendor/leaflet.js', './vendor/leaflet.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon.png', './data.json',
  './tg/lut.png?v=1', './ta/lut.png?v=2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)));
});

self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('leonida-shell-') && k !== SHELL).map(k => caches.delete(k))))
    // morceaux de carte gardés sous l'ancienne adresse d'Open GTA 6 Map : plus utilisés, on libère la place
    .then(() => caches.open(TILES)).then(c => c.keys().then(ks => Promise.all(ks.filter(r => r.url.startsWith('https://fbritoferreira.github.io/')).map(r => c.delete(r)))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.hostname === 'api.github.com' || u.hostname.endsWith('githubusercontent.com')) return;
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') { e.respondWith(cacheFirst(FONTS, req)); return; }
  // Fond de carte détaillé, chargé depuis Open GTA 6 Map : gardé sur l'appareil une fois vu (ou téléchargé).
  // (le site a déménagé sur gta6.fbritoferreira.com le 15 décembre)
  if (u.hostname === 'gta6.fbritoferreira.com' && u.pathname.startsWith('/tiles/')) { e.respondWith(cacheFirst(TILES, req)); return; }
  if ((u.hostname === 'gta6.fbritoferreira.com' && u.pathname.startsWith('/screenshots/'))
    || (u.hostname === 'fbritoferreira.github.io' && u.pathname.startsWith('/gta6/screenshots/'))
    || (u.hostname === 'cdn.jsdelivr.net' && u.pathname.startsWith('/gh/fbritoferreira/gta6@'))) {
    const p = cacheFirst(PHOTOS, req);
    e.respondWith(p);
    e.waitUntil(p.then(res => res.ok ? trim(PHOTOS, PHOTO_MAX) : null).catch(() => {}));
    return;
  }
  if (u.origin !== self.location.origin) return;
  if (u.pathname.includes('/t/') || u.pathname.includes('/td/') || u.pathname.includes('/ta/')) { e.respondWith(cacheFirst(TILES, req)); return; }
  e.respondWith(networkFirst(u.pathname.endsWith('/data.json') || u.pathname.endsWith('/secrets.json') ? DATA : SHELL, req));
});

async function cacheFirst(name, req) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') c.put(req, res.clone());
  return res;
}

async function networkFirst(name, req) {
  const c = await caches.open(name);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000)),
    ]);
    if (res.ok) c.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = (await c.match(req, { ignoreSearch: true })) || (await caches.match(req, { ignoreSearch: true }))
      || (req.mode === 'navigate' ? (await caches.match('./index.html')) || (await caches.match('./')) : null);
    if (hit) return hit;
    throw err;
  }
}

// Garde les photos les plus récentes seulement (les plus anciennes sont retirées du cache).
async function trim(name, max) {
  const c = await caches.open(name);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}
