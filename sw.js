/* webtv service worker — app shell only. Streams and playlists are NEVER cached. */
'use strict';

const CACHE_NAME = 'webtv-shell-v1';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './m3u.js',
  './player.js',
  './data/manifest.json',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  /* Never touch streams, playlists, logos or any cross-origin resource.
     Only same-origin app-shell files are served from the cache. */
  if (url.origin !== self.location.origin) return;
  if (!SHELL.includes(url.pathname.replace(/^\//, '')) && url.pathname !== '/') return;

  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    })),
  );
});
