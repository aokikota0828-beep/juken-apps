/* 記録の保存先：非公開リポジトリ juken-data（GitHub）。
   鍵（トークン）はこの端末の中だけに保存し、api.github.com 以外には送らない。
   各アプリが使っていた claude.use("db") / claude.use("user") と同じ形で動く。 */
(function () {
  const OWNER = "aokikota0828-beep", REPO = "juken-data";
  const API = "https://api.github.com/repos/" + OWNER + "/" + REPO + "/contents/";
  const TK = "jk-token", PEND = "jk-pending", CACHE = "jk-cache:", DATA = "jk-data-v1";
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
  const tok = () => ls.get(TK) || "";
  const shas = {};
  function b64e(s) { const b = new TextEncoder().encode(s); let r = ""; for (let i = 0; i < b.length; i += 0x8000) r += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(r); }
  function b64d(s) { const bin = atob(s.replace(/\s/g, "")); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); }
  async function req(path, opt) {
    opt = opt || {};
    const t = tok(); if (!t) throw new Error("notoken");
    return fetch(API + path, Object.assign({ cache: "no-store" }, opt, { headers: Object.assign({ Authorization: "Bearer " + t, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, opt.headers || {}) }));
  }
  async function getJSON(path) {
    const r = await req(path);
    if (r.status === 404) { delete shas[path]; return null; }
    if (!r.ok) throw new Error("http " + r.status);
    const j = await r.json(); shas[path] = j.sha;
    const d = JSON.parse(b64d(j.content));
    ls.set(CACHE + path, JSON.stringify(d));
    return d;
  }
  async function putJSON(path, obj) {
    const body = s => JSON.stringify(Object.assign({ message: "update " + path, content: b64e(JSON.stringify(obj)) }, s ? { sha: s } : {}));
    if (!(path in shas)) { try { const g = await req(path); if (g.ok) shas[path] = (await g.json()).sha; } catch (e) {} }
    let r = await req(path, { method: "PUT", body: body(shas[path]) });
    if (r.status === 409 || r.status === 422) {
      const g = await req(path); if (g.ok) shas[path] = (await g.json()).sha; else delete shas[path];
      r = await req(path, { method: "PUT", body: body(shas[path]) });
    }
    if (!r.ok) throw new Error("http " + r.status);
    shas[path] = (await r.json()).content.sha;
    ls.set(CACHE + path, JSON.stringify(obj));
    return true;
  }
  /* つながっていないときに保存できなかった分は、つながったら送る */
  const pend = () => { try { return JSON.parse(ls.get(PEND) || "{}"); } catch (e) { return {}; } };
  function addPend(path, v) { const p = pend(); p[path] = v; ls.set(PEND, JSON.stringify(p)); }
  function clrPend(path) { const p = pend(); if (path in p) { delete p[path]; ls.set(PEND, JSON.stringify(p)); } }
  let flushing = false;
  async function flush() {
    if (flushing || !tok() || !navigator.onLine) return; flushing = true;
    try { const p = pend(); for (const k of Object.keys(p)) { try { await putJSON(k, p[k]); clrPend(k); } catch (e) {} } } finally { flushing = false; }
  }
  addEventListener("online", flush);

  /* 単語データ（非公開）：一度読んだら端末に保存し、ネットなしでも使う */
  async function data(name) {
    const url = new URL("jk-data/" + name, location.origin + "/").href;
    let c = null; try { c = await caches.open(DATA); } catch (e) {}
    const hit = c ? await c.match(url) : null;
    const fetchIt = async () => {
      const r = await req("data/" + name, { headers: { Accept: "application/vnd.github.raw" } });
      if (!r.ok) throw new Error("http " + r.status);
      const txt = await r.text();
      if (c) await c.put(url, new Response(txt, { headers: { "content-type": "application/json" } }));
      return txt;
    };
    if (hit) { if (navigator.onLine && tok()) fetchIt().catch(() => {}); return hit; }
    return new Response(await fetchIt(), { headers: { "content-type": "application/json" } });
  }

  /* 続けて答えたときは、3 秒まとめてから 1 回だけ送る */
  const Q = {};
  function queueSet(path, v) {
    addPend(path, v);
    const q = Q[path] || (Q[path] = { waits: [], t: 0 });
    q.v = v; clearTimeout(q.t);
    const pr = new Promise((res, rej) => q.waits.push([res, rej]));
    q.t = setTimeout(() => sendNow(path), 3000);
    return pr;
  }
  async function sendNow(path) {
    const q = Q[path]; if (!q) return; delete Q[path]; clearTimeout(q.t);
    try { await putJSON(path, q.v); const p = pend(); if (p[path] && JSON.stringify(p[path]) === JSON.stringify(q.v)) clrPend(path); q.waits.forEach(w => w[0]()); }
    catch (e) { q.waits.forEach(w => w[1](e)); }
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) Object.keys(Q).forEach(sendNow); });
  const APP = window.JK_APP || "app";
  const mapPath = p => { const k = String(p).split("/").pop(); return k === "coach" ? "coach/" + APP + ".json" : "records/" + k + ".json"; };
  const snap = d => ({ exists: d !== null && d !== undefined, data: () => d, metadata: { fromCache: false } });
  const DB = {
    doc(p) {
      const path = mapPath(p);
      const ref = {
        async get() {
          try { return snap(await getJSON(path)); }
          catch (e) { throw e; }
        },
        set(v) {
          if (path.startsWith("coach/")) return Promise.resolve();
          return queueSet(path, v);
        },
        onSnapshot(cb, err) {
          const run = () => ref.get().then(cb).catch(e => err && err(e));
          run();
          addEventListener("online", run);
          document.addEventListener("visibilitychange", () => { if (!document.hidden) run(); });
          return () => {};
        }
      };
      return ref;
    }
  };
  window.JK = {
    owner: OWNER, repo: REPO, token: tok,
    setToken(t) { ls.set(TK, String(t || "").trim()); },
    clearToken() { ls.del(TK); },
    async check() { const r = await fetch("https://api.github.com/repos/" + OWNER + "/" + REPO, { cache: "no-store", headers: { Authorization: "Bearer " + tok(), Accept: "application/vnd.github+json" } }); if (!r.ok) return { ok: false, status: r.status }; const j = await r.json(); return { ok: true, push: !!(j.permissions && j.permissions.push) }; },
    getJSON, putJSON, data, flush,
    cached(path) { try { return JSON.parse(ls.get(CACHE + path) || "null"); } catch (e) { return null; } }
  };
  window.claude = { use: async k => { if (!tok()) return null; if (k === "user") return { id: async () => "me" }; if (k === "db") return DB; return null; } };
  setTimeout(flush, 1500);
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    const base = document.querySelector('script[src$="lib/gh.js"]').getAttribute("src").replace(/lib\/gh\.js$/, "");
    navigator.serviceWorker.register(base + "sw.js").catch(() => {});
  }
})();
