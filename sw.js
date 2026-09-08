/* =========================================================
   Cadence — service worker

   Caches the app shell only, so the app installs and re-opens
   offline. Deliberately does not know anything about Store, Sync,
   or auth — those all talk straight to the network or localStorage,
   never through here.

   Scope safety: every path below is relative to this file's own
   location, never a leading "/". GitHub Pages serves this app from
   a subpath (e.g. /cadence/), and an absolute path would resolve to
   the domain root instead — the single most common way a GitHub
   Pages PWA breaks.

   Same-origin only: this worker never intercepts a cross-origin
   request. That is what keeps the Supabase API and the Supabase CDN
   script safely out of its reach without needing a hostname
   allow-list that could go stale — see the fetch handler below.
   ========================================================= */

"use strict";

// Bump this string to ship an update. Anything cached under an older
// version is deleted the next time the worker activates. This same
// value is shown on the Backup & Data screen so a build can be
// confirmed as actually live.
var CACHE_VERSION = "cadence-shell-v1";

// The app shell — everything needed to boot the app with no network.
// Paths are relative to this file, which sits next to index.html at
// the project root.
var SHELL_FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/css/styles.css",
  "./assets/js/brand.js",
  "./assets/js/icons.js",
  "./assets/js/store.js",
  "./assets/js/themes.js",
  "./assets/js/calc.js",
  "./assets/js/ui.js",
  "./assets/js/charts.js",
  "./assets/js/bank-import.js",
  "./assets/js/supabase-config.js",
  "./assets/js/auth.js",
  "./assets/js/sync.js",
  "./assets/js/auth-ui.js",
  "./assets/js/migrate.js",
  "./assets/js/views.js",
  "./assets/js/app.js",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/apple-touch-icon.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      return cache.addAll(SHELL_FILES);
    }).then(function () {
      // Take over on the very next load rather than waiting for every
      // open tab to close — the escape hatch on Backup & Data exists
      // precisely so a bad update is always recoverable.
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(
        names.filter(function (name) { return name !== CACHE_VERSION; })
             .map(function (name) { return caches.delete(name); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isSameOrigin(url) {
  return url.origin === self.location.origin;
}

// index.html itself: try the network first, so a new deploy is picked
// up immediately on the next load. Only fall back to the cached shell
// when there is no connection at all.
function networkFirst(request) {
  return fetch(request).then(function (response) {
    var copy = response.clone();
    caches.open(CACHE_VERSION).then(function (cache) { cache.put(request, copy); });
    return response;
  }).catch(function () {
    return caches.match(request).then(function (cached) {
      return cached || caches.match("./index.html");
    });
  });
}

// Everything else in the shell (CSS, JS, icons, manifest): serve from
// cache immediately, and only reach the network the first time or
// after CACHE_VERSION has changed and the old entry is gone.
function cacheFirst(request) {
  return caches.match(request).then(function (cached) {
    if (cached) return cached;
    return fetch(request).then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CACHE_VERSION).then(function (cache) { cache.put(request, copy); });
      }
      return response;
    });
  });
}

// Lets the Backup & Data screen show which build is actually running,
// without duplicating CACHE_VERSION anywhere else — this file stays
// the one place that string is written down.
self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "GET_VERSION" && event.ports && event.ports[0]) {
    event.ports[0].postMessage(CACHE_VERSION);
  }
});

self.addEventListener("fetch", function (event) {
  var request = event.request;

  // Only ever intercept a same-origin GET. Auth, sync, and the
  // Supabase-hosted CDN script must always go straight to the network
  // and fail cleanly offline — never served from, or written into,
  // this cache. Any POST/PATCH/DELETE (every sync write) is left
  // completely alone for the same reason.
  if (request.method !== "GET") return;

  var url = new URL(request.url);
  if (!isSameOrigin(url)) return;

  var isHTML = request.mode === "navigate" ||
               url.pathname === "/" ||
               /\/$/.test(url.pathname) ||
               /\/index\.html$/.test(url.pathname);

  event.respondWith(isHTML ? networkFirst(request) : cacheFirst(request));
});
