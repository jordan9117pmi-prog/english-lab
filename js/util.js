// Small shared helpers. Keep plain() and audioId() identical to tools/gen-audio.mjs.
export const VOICE = "en-AU-NatashaNeural";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "style") n.style.cssText = v;
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else if (k === "html") n.innerHTML = v;
    else if (v === true) n.setAttribute(k, "");
    else n.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) n.append(k.nodeType ? k : String(k));
  return n;
}

// Text that is spoken: strip the [highlight] brackets and tidy spaces.
export function plain(s) { return String(s || "").replace(/[\[\]]/g, "").replace(/\s+/g, " ").trim(); }

// FNV-1a 32 bit over UTF-8, as 8 hex chars.
export function fnv(str) {
  const b = new TextEncoder().encode(str);
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
export const audioId = (text) => fnv(VOICE + "|" + plain(text));

// Render "an [example] sentence" with the bracketed part highlighted.
export function marked(s) {
  const parts = String(s || "").split(/(\[[^\]]+\])/g);
  return parts.map(p => p.startsWith("[") ? el("mark", null, p.slice(1, -1)) : p);
}
export const answerOf = (ex) => { const m = String(ex).match(/\[([^\]]+)\]/); return m ? m[1] : ""; };

export function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const pickN = (a, n) => shuffle(a).slice(0, n);

export function todayKey(d = new Date()) { const p = n => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
export function addDays(key, n) { const [y, m, d] = key.split("-").map(Number); return todayKey(new Date(y, m - 1, d + n)); }
export function weekKeys(d = new Date()) { // Monday to Sunday of the current week
  const day = (d.getDay() + 6) % 7; const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
  return Array.from({ length: 7 }, (_, i) => todayKey(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)));
}

// Word level comparison for dictation and fallback speaking checks.
export const toks = s => plain(s).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'\s.-]/g, " ").replace(/(\D)\.(\D|$)/g, "$1 $2").split(/\s+/).filter(Boolean);
function lev(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
export function compare(target, said) {
  const T = toks(target), S = toks(said);
  // LCS alignment
  const L = Array.from({ length: T.length + 1 }, () => Array(S.length + 1).fill(0));
  for (let i = T.length - 1; i >= 0; i--) for (let j = S.length - 1; j >= 0; j--)
    L[i][j] = T[i] === S[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const words = []; let i = 0, j = 0;
  while (i < T.length) {
    if (j < S.length && T[i] === S[j]) { words.push({ w: T[i], ok: 2 }); i++; j++; }
    else if (j < S.length && L[i][j + 1] >= L[i + 1][j]) j++;
    else { const near = S.find(s => lev(s, T[i]) <= Math.max(1, Math.floor(T[i].length / 4))); words.push({ w: T[i], ok: near ? 1 : 0, got: near }); i++; }
  }
  const score = T.length ? Math.round(words.reduce((a, w) => a + (w.ok === 2 ? 1 : w.ok ? .5 : 0), 0) / T.length * 100) : 0;
  return { score, words };
}

export function fmtMin(sec) { const m = Math.floor(sec / 60); return m >= 60 ? Math.floor(m / 60) + " h " + (m % 60) + " min" : m + " min"; }
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function toast(msg) {
  let t = $("#toast"); if (!t) { t = el("div", { id: "toast", role: "status" }); document.body.append(t); }
  t.textContent = msg; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 2400);
}
