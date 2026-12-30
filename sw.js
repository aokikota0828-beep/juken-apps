/* ネットなしでも開けるように、アプリの画面を端末に保存する。
   開くときは保存してある版をすぐ出し、裏で新しい版を取りに行く（電波が弱くても待たない） */
const V = "jk-app-v2";
const FILES = ["./", "index.html", "manifest.webmanifest", "lib/gh.js", "icons/icon-192.png", "icons/apple-touch-icon.png", "eiken/", "jukugo/", "kobunshi/", "kakomon/"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("jk-app-") && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
function key(req) { const u = new URL(req.url); u.search = ""; if (u.pathname.endsWith("/index.html")) u.pathname = u.pathname.slice(0, -10); return u.href; }
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.includes("/jk-data/")) { e.respondWith(caches.open("jk-data-v1").then(c => c.match(e.request)).then(r => r || new Response("", { status: 404 }))); return; }
  if (u.pathname.endsWith("/sw.js")) return;
  e.respondWith(caches.open(V).then(async c => {
    const k = key(e.request), hit = await c.match(k);
    const net = fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok && !r.redirected) c.put(k, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
