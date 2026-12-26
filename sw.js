const CACHE = 'jiuziqi-pwa-home-1.08';

const SHELL = [
  './',
  './index.html',
  './analysis.html',
  './play.html',
  './puzzles.html',
  './editor.html',
  './workspace.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/entry.js',
  './js/core.js',
  './js/sound.js',
  './js/board.js',
  './js/services/storage.js',
  './js/services/indexeddb.js',
  './js/services/session.js',
  './js/services/engine-client.js',
  './js/ui/dialogs.js',
  './js/features/analysis.js',
  './js/features/editor.js',
  './js/features/puzzles.js',
  './js/features/replay.js',
  './js/features/research.js',
  './js/features/settings.js',
  './js/app.js',
  './js/engine-worker.js',
  './icons/board-icon.svg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith('jiuziqi-pwa-') && key !== CACHE)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    const path = new URL(request.url).pathname;
    const fallback = path.endsWith('/analysis.html') ? './analysis.html'
      : path.endsWith('/puzzles.html') ? './puzzles.html'
      : path.endsWith('/editor.html') ? './editor.html'
      : path.endsWith('/play.html') ? './play.html'
      : './index.html';

    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(fallback, copy));
        }
        return response;
      }).catch(() => caches.match(fallback).then(cached => cached || caches.match('./index.html')))
    );
  } else {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      }))
    );
  }
});