// Progress (P, synced between devices) and settings (S, this device only).
import { todayKey, addDays, weekKeys } from "./util.js";

const PK = "elab.progress.v1", SK = "elab.settings.v1";
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };

export const S = Object.assign({
  azureKey: "", region: "australiaeast", ghToken: "", gistId: "", aoaiEndpoint: "", aoaiKey: "", aoaiDeploy: "",
  rate: 1, es: false, theme: "auto", course: "workplace", focus: {}, reg: "pro", dailyGoal: 30, weeklyGoal: 480
}, read(SK, {}));
export function saveSettings() { try { localStorage.setItem(SK, JSON.stringify(S)); } catch (e) {} }

function blank() { return { v: 1, updated: 0, xp: 0, time: {}, srs: {}, weak: {}, pw: {}, phon: {}, pron: {}, mods: {}, rp: {}, sessions: {} }; }
export let P = Object.assign(blank(), read(PK, {}));
const listeners = new Set();
export const onSave = fn => listeners.add(fn);
export function save(silent) {
  P.updated = Date.now();
  try { localStorage.setItem(PK, JSON.stringify(P)); } catch (e) {}
  if (!silent) listeners.forEach(f => f());
}
export function replaceP(next) { P = Object.assign(blank(), next); save(true); }

/* ---- merging two progress copies (sync) ---- */
export function merge(a, b) {
  const out = blank();
  out.xp = Math.max(a.xp || 0, b.xp || 0);
  for (const k of new Set([...Object.keys(a.time || {}), ...Object.keys(b.time || {})])) out.time[k] = Math.max((a.time || {})[k] || 0, (b.time || {})[k] || 0);
  const byLatest = (field, stamp) => {
    const A = a[field] || {}, B = b[field] || {};
    for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const x = A[k], y = B[k];
      out[field][k] = !x ? y : !y ? x : ((y[stamp] || 0) > (x[stamp] || 0) ? y : x);
    }
  };
  byLatest("srs", "seen"); byLatest("weak", "last"); byLatest("pw", "last"); byLatest("pron", "at"); byLatest("rp", "at"); byLatest("phon", "last");
  for (const k of new Set([...Object.keys(a.mods || {}), ...Object.keys(b.mods || {})])) {
    const x = (a.mods || {})[k] || {}, y = (b.mods || {})[k] || {}; out.mods[k] = {};
    for (const f of new Set([...Object.keys(x), ...Object.keys(y)])) out.mods[k][f] = Math.max(x[f] || 0, y[f] || 0);
  }
  for (const k of new Set([...Object.keys(a.sessions || {}), ...Object.keys(b.sessions || {})])) out.sessions[k] = Math.max((a.sessions || {})[k] || 0, (b.sessions || {})[k] || 0);
  out.updated = Math.max(a.updated || 0, b.updated || 0);
  return out;
}

/* ---- time: counts only while the page is visible and in use ---- */
let lastAct = Date.now();
["pointerdown", "keydown", "scroll", "touchstart"].forEach(ev => addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true }));
export function startClock(onTick) {
  let n = 0;
  setInterval(() => {
    if (document.visibilityState !== "visible" || Date.now() - lastAct > 120000) return;
    const k = todayKey(); P.time[k] = (P.time[k] || 0) + 15; n++;
    save(n % 4 !== 0); onTick && onTick();
  }, 15000);
}
export const secToday = () => P.time[todayKey()] || 0;
export const secWeek = () => weekKeys().reduce((a, k) => a + (P.time[k] || 0), 0);
export const secTotal = () => Object.values(P.time).reduce((a, b) => a + b, 0);
export function streak() {
  const goal = S.dailyGoal * 60; let n = 0, k = todayKey();
  if ((P.time[k] || 0) < goal) k = addDays(k, -1);
  while ((P.time[k] || 0) >= goal) { n++; k = addDays(k, -1); }
  return n;
}

/* ---- XP and site ranks ---- */
export const RANKS = [[0, "Labourer"], [300, "Trades assistant"], [900, "Leading hand"], [2000, "Supervisor"], [3800, "Site engineer"], [6500, "Project engineer"], [10000, "Project manager"], [15000, "Construction manager"]];
export function rank() {
  let i = 0; while (i + 1 < RANKS.length && P.xp >= RANKS[i + 1][0]) i++;
  const cur = RANKS[i], nxt = RANKS[i + 1];
  return { name: cur[1], next: nxt && nxt[1], pct: nxt ? (P.xp - cur[0]) / (nxt[0] - cur[0]) * 100 : 100, need: nxt ? nxt[0] - P.xp : 0 };
}
export function addXP(n) { P.xp += n; save(); }

/* ---- spaced repetition ---- */
export const INTERVALS = [0, 1, 3, 7, 14, 30, 60];
export function srsLearn(key) { if (!P.srs[key]) { P.srs[key] = { box: 1, due: addDays(todayKey(), 1), right: 0, wrong: 0, seen: Date.now() }; } }
export function srsGrade(key, ok) {
  const s = P.srs[key] || (P.srs[key] = { box: 1, due: todayKey(), right: 0, wrong: 0 });
  if (ok) { s.right++; s.box = Math.min(6, s.box + 1); } else { s.wrong++; s.box = 1; }
  s.due = addDays(todayKey(), ok ? INTERVALS[s.box] : 1); s.seen = Date.now();
}
export const isLearned = key => !!P.srs[key];
export const dueKeys = () => { const t = todayKey(); return Object.keys(P.srs).filter(k => P.srs[k].due <= t); };

/* ---- words missed in dictation (spelling) ---- */
export function logWeak(word, ctx, typed) {
  const w = P.weak[word] || (P.weak[word] = { miss: 0, hit: 0, box: 0 });
  w.miss++; w.box = 0; w.ctx = ctx; w.typed = typed; w.last = Date.now();
}
export function gradeWeak(word, ok) {
  const w = P.weak[word]; if (!w) return;
  if (ok) { w.hit++; w.box++; } else { w.miss++; w.box = 0; } w.last = Date.now();
}
export const weakWords = () => Object.entries(P.weak).filter(([, v]) => v.box < 3).sort((a, b) => b[1].miss - a[1].miss).map(([k, v]) => ({ k, ...v }));

/* ---- pronunciation stats from Azure ---- */
export function logPron(key, res) {
  const p = P.pron[key] || (P.pron[key] = { best: 0, n: 0 });
  p.n++; p.last = res.pron; p.best = Math.max(p.best, res.pron); p.at = Date.now();
  for (const w of res.words || []) {
    const k = w.w.toLowerCase(); if (k.length < 2) continue;
    const r = P.pw[k] || (P.pw[k] = { n: 0, sum: 0 });
    r.n++; r.sum += w.acc; r.lastAcc = w.acc; r.last = Date.now(); r.ctx = res.ref;
    for (const ph of w.phonemes || []) {
      const q = P.phon[ph.p] || (P.phon[ph.p] = { n: 0, sum: 0 });
      q.n++; q.sum += ph.acc; q.last = Date.now();
      (q.eg || (q.eg = [])).includes(k) || (q.eg.unshift(k), q.eg.length = Math.min(q.eg.length, 6));
    }
  }
  save();
}
export const weakPronWords = () => Object.entries(P.pw).filter(([, v]) => v.n >= 1 && (v.lastAcc < 70 || v.sum / v.n < 70)).sort((a, b) => a[1].sum / a[1].n - b[1].sum / b[1].n).map(([k, v]) => ({ k, avg: Math.round(v.sum / v.n), ...v }));
export const weakPhonemes = () => Object.entries(P.phon).filter(([, v]) => v.n >= 3).map(([k, v]) => ({ k, avg: Math.round(v.sum / v.n), n: v.n, eg: v.eg || [] })).sort((a, b) => a.avg - b.avg);
