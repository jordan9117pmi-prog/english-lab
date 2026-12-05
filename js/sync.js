// Progress sync through a secret GitHub Gist. The token lives only in this device's settings.
import { P, S, merge, replaceP, saveSettings, onSave } from "./store.js";
import { debounce } from "./util.js";

const FILE = "english-lab-progress.json";
const API = "https://api.github.com";
export const sync = { state: "off", msg: "Not set up", at: 0 };
const listeners = new Set();
export const onSync = f => listeners.add(f);
const set = (state, msg) => { sync.state = state; sync.msg = msg; if (state === "ok") sync.at = Date.now(); listeners.forEach(f => f()); };

async function gh(path, opts = {}) {
  const r = await fetch(API + path, { ...opts, headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + S.ghToken, "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) } });
  if (r.status === 401) throw new Error("The GitHub token is wrong or expired.");
  if (r.status === 404) { const e = new Error("not found"); e.code = 404; throw e; }
  if (!r.ok) throw new Error("GitHub " + r.status);
  return r.status === 204 ? null : r.json();
}
async function findGist() {
  if (S.gistId) { try { return await gh("/gists/" + S.gistId); } catch (e) { if (e.code !== 404) throw e; S.gistId = ""; } }
  for (let page = 1; page <= 5; page++) {
    const list = await gh("/gists?per_page=100&page=" + page);
    const g = list.find(x => x.files && x.files[FILE]); if (g) { S.gistId = g.id; saveSettings(); return gh("/gists/" + g.id); }
    if (list.length < 100) break;
  }
  const g = await gh("/gists", { method: "POST", body: JSON.stringify({ description: "English Lab progress (private)", public: false, files: { [FILE]: { content: JSON.stringify(P) } } }) });
  S.gistId = g.id; saveSettings(); return g;
}
async function readRemote(g) {
  const f = g.files[FILE]; if (!f) return null;
  let txt = f.content;
  if (f.truncated) txt = await (await fetch(f.raw_url)).text();
  try { return JSON.parse(txt); } catch (e) { return null; }
}

let busy = false, dirty = false;
export async function pull() {
  if (!S.ghToken || busy) return;
  busy = true; set("busy", "Syncing…");
  try {
    const g = await findGist(); const remote = await readRemote(g);
    if (remote) replaceP(merge(P, remote));
    busy = false; await push(true);
  } catch (e) { busy = false; set("err", e.message || "Sync failed"); }
}
export async function push(force) {
  if (!S.ghToken || !S.gistId) return;
  if (busy) { dirty = true; return; }
  if (!force && !dirty) return;
  busy = true; dirty = false; set("busy", "Saving…");
  try { await gh("/gists/" + S.gistId, { method: "PATCH", body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify(P) } } }) }); set("ok", "Synced"); }
  catch (e) { dirty = true; set("err", e.message || "Sync failed"); }
  busy = false; if (dirty) later();
}
const later = debounce(() => push(true), 20000);
export function initSync() {
  if (!S.ghToken) { set("off", "Not set up"); return; }
  onSave(() => { dirty = true; later(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && dirty && S.gistId) {
      try { fetch(API + "/gists/" + S.gistId, { method: "PATCH", keepalive: true, headers: { Authorization: "Bearer " + S.ghToken, "Content-Type": "application/json", Accept: "application/vnd.github+json" }, body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify(P) } } }) }); dirty = false; } catch (e) {}
    } else if (document.visibilityState === "visible") pull();
  });
  pull();
}
