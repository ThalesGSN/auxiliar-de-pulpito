// Lighthouse app service worker: makes the hosted app open with no network.
// Network first, so a new deploy shows up on the next load; the cache is only the offline fallback.
// Only same-origin GETs inside the app's scope are handled. Google Drive and sign-in requests pass through untouched.
"use strict";

const CACHE = "lighthouse-app-v5";
// Everything the app loads, lazy chunks included, so every screen works offline after the first visit.
// A unit test (test/unit/app-files.test.js) fails when a file under js/ is missing from this list.
const SHELL = [
  "./", "./index.html", "./manifest.webmanifest", "./css/index.css", "./i18n/pt-BR.json", "./i18n/en.json",
  "./assets/examples/pt-BR.json", "./assets/examples/en.json",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png",
  "./js/appearance.js",
  "./js/boot.js",
  "./js/core/appearance.js",
  "./js/core/constants.js",
  "./js/core/drive.js",
  "./js/core/editor-ops.js",
  "./js/core/helpers.js",
  "./js/core/history.js",
  "./js/core/ids.js",
  "./js/core/index.js",
  "./js/core/json.js",
  "./js/core/locale.js",
  "./js/core/markup.js",
  "./js/core/prompt.js",
  "./js/core/serialize.js",
  "./js/core/storage.js",
  "./js/core/time.js",
  "./js/core/timers.js",
  "./js/core/validate.js",
  "./js/dom.js",
  "./js/features/desktop.js",
  "./js/features/download-hint.js",
  "./js/features/drive.js",
  "./js/features/editor/canvas.js",
  "./js/features/editor/design.js",
  "./js/features/editor/drag.js",
  "./js/features/editor/fields.js",
  "./js/features/editor/index.js",
  "./js/features/editor/item.js",
  "./js/features/editor/menu.js",
  "./js/features/editor/notes.js",
  "./js/features/editor/slide-ops.js",
  "./js/features/editor/thumbs.js",
  "./js/features/editor/toast.js",
  "./js/features/import.js",
  "./js/features/library.js",
  "./js/features/new-view.js",
  "./js/features/prompt-view.js",
  "./js/features/save.js",
  "./js/i18n.js",
  "./js/language.js",
  "./js/lazy.js",
  "./js/look.js",
  "./js/main.js",
  "./js/messages.js",
  "./js/presenter/actions.js",
  "./js/presenter/clock.js",
  "./js/presenter/context.js",
  "./js/presenter/input.js",
  "./js/presenter/render.js",
  "./js/router.js",
  "./js/state.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" })))).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("lighthouse-app-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

  // Every navigation inside the scope is the one-page app (routes live in the hash).
  const key = request.mode === "navigate" ? "./index.html" : request;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(key, copy)));
        }
        return response;
      })
      .catch(() => caches.match(key, { ignoreSearch: true }).then((hit) => hit || Response.error()))
  );
});
