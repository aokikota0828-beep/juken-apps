/* ネットなしでも開けるように、アプリの画面を端末に保存する */
const V = "jk-app-v1";
const FILES = ["./", "index.html", "manifest.webmanifest", "lib/gh.js", "icons/icon-192.png", "icons/apple-touch-icon.png", "eiken/", "jukugo/", "kobunshi/", "kakomon/"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("jk-app-") && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.includes("/jk-data/")) { e.respondWith(caches.open("jk-data-v1").then(c => c.match(e.request)).then(r => r || new Response("", { status: 404 }))); return; }
  /* 新しい版があればそれを使い、ネットがなければ保存しておいた版を使う */
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(ca => ca.put(e.request, c)); } return r; }).catch(() => caches.open(V).then(c => c.match(e.request, { ignoreSearch: true }))));
});
