/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { build, files, prerendered, version } from '$service-worker';
import { TRACKER_ASSETS } from './lib/vision/trackerAssets';
import { MUSIC_FILES } from './lib/audio/assets';
import { rangeResponse } from './lib/swRange';

declare const self: ServiceWorkerGlobalScope;

const PREFIX = 'snap-solve-';
// Small files, replaced on every deploy.
const SHELL_CACHE = `${PREFIX}${version}`;
// Large files that rarely change, so a deploy doesn't re-download them. Bump
// the suffix when replacing a music track under the same file name.
const LARGE_CACHE = `${PREFIX}large-v1`;

const MUSIC: string[] = Object.values(MUSIC_FILES);
const LARGE = [...TRACKER_ASSETS, ...MUSIC];

const isLargePath = (path: string) => path.startsWith('/mediapipe/') || MUSIC.includes(path);

// Dotfiles and host config such as `_headers` are in static/ but aren't served,
// and one 404 would fail the whole install.
const isServed = (path: string) => !/\/[._][^/]*$/.test(path);

const SHELL = [...build, ...prerendered, ...files.filter((f) => isServed(f) && !isLargePath(f))];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const keep = [SHELL_CACHE, LARGE_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith(PREFIX) && !keep.includes(k)).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

/** Store any large file not cached yet, and drop ones from older versions. */
async function cacheLargeAssets() {
  const cache = await caches.open(LARGE_CACHE);
  for (const req of await cache.keys()) {
    const url = new URL(req.url);
    const v = url.searchParams.get('v');
    // Compare versions rather than exact URLs, so the non-SIMD engine an old
    // browser cached at runtime survives.
    if (v && !TRACKER_ASSETS[0].endsWith(`?v=${v}`)) await cache.delete(req);
  }
  for (const url of LARGE) {
    if (await cache.match(url)) continue;
    // One failure shouldn't stop the rest; the next launch tries again.
    await cache.add(url).catch((e) => console.warn('offline cache failed:', url, e));
  }
}

let largeCaching: Promise<void> | null = null;

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache-large-assets') return;
  largeCaching ??= cacheLargeAssets().finally(() => (largeCaching = null));
  event.waitUntil(largeCaching);
});

async function respond(request: Request, url: URL): Promise<Response> {
  const range = request.headers.get('range');
  // Look up by URL: a Range header must not affect the match.
  const hit = await caches.match(request.url);
  if (hit) return range ? rangeResponse(hit, range) : hit;

  if (request.mode === 'navigate') {
    // Any uncached route still opens the app when offline.
    return fetch(request).catch(async (e) => {
      const shell = await caches.match('/');
      if (shell) return shell;
      throw e;
    });
  }

  const res = await fetch(request);
  // 206 replies are partial and can't be cached.
  if (res.status === 200 && res.type === 'basic') {
    const copy = res.clone();
    caches
      .open(isLargePath(url.pathname) ? LARGE_CACHE : SHELL_CACHE)
      .then((c) => c.put(request.url, copy))
      .catch((e) => console.warn('cache write failed:', e));
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(respond(event.request, url));
});

export {};
