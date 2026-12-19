// Offline support. Bump VERSION when the app shell changes.
const VERSION = "elab-v6";
const SHELL = ["./", "index.html", "css/app.css", "js/app.js", "js/util.js", "js/store.js", "js/speech.js", "js/sync.js", "js/coach.js", "courses/index.json", "courses/workplace.json", "courses/lab.json", "courses/marine-piling.json", "courses/tmr.json", "courses/jetty.json", "courses/revetment.json", "courses/diving.json", "audio/manifest.json", "manifest.webmanifest", "icons/icon.svg"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== "elab-audio" && k !== "elab-tts").map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.endsWith(".mp3")) { // audio: cache first, it never changes
    e.respondWith(caches.open("elab-audio").then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
  // shell and content: network first so updates arrive, cache when offline
  e.respondWith(fetch(e.request).then(r => { if (r.ok) caches.open(VERSION).then(c => c.put(e.request, r.clone())); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
});
