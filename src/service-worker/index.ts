import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self } from '$app/service-worker';
import { installPwaUpdateHandler } from '@myers-gh1328/pwa-lifecycle';

const cacheName = `training-communications-studio-${version}`;
// The manifest lists paths relative to the app's base, which is where this worker is served from.
const cachedAssets = [...immutable, ...assets].map(({ path }) => new URL(path, self.location.href).pathname);
const cachedAssetPaths = new Set(cachedAssets);

installPwaUpdateHandler(self);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(cacheName).then((cache) => {
      return cache.addAll(cachedAssets);
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(keys.filter((key) => key !== cacheName).map((key) => caches.delete(key)));
    })
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (!cachedAssetPaths.has(url.pathname)) return;

  event.respondWith(
    caches.match(url.pathname).then((cached) => {
      return cached ?? fetch(request);
    })
  );
});
