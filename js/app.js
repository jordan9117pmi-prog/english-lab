import { $, $$, el, plain, marked, answerOf, shuffle, pickN, todayKey, weekKeys, compare, toks, fmtMin, toast } from "./util.js";
import { S, P, save, saveSettings, startClock, secToday, secWeek, secTotal, streak, rank, addXP, srsLearn, srsGrade, isLearned, dueKeys, logWeak, gradeWeak, weakWords, logPron, weakPronWords, weakPhonemes, replaceP } from "./store.js";
import { loadManifest, say, stop, assess, transcribe, cancelListening, isListening, hasAzure, canListen, warmSDK, testAzure } from "./speech.js";
import { initSync, pull, sync, onSync } from "./sync.js";
import { hasCoach, ask, runCoach, roleplayPrompt, sentencePrompt } from "./coach.js";

const app = $("#app");
let COURSES = [], C = null, LAB = null;
const ITEMS = new Map(); // key -> { item, mod, course }

/* ---------------- icons ---------------- */
const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  slow: '<svg viewBox="0 0 24 24"><path d="M3 17c0-4 3-7 7-7 3 0 5 2 5 4.5S13 18 11 18H3zm13-6.5c1.5-.3 2.6-1.6 2.6-3.2a1.8 1.8 0 1 1 1.8 1.8V11c0 3-2 6-5 7"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  today: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9h-2a7 7 0 1 1-7-7zm1 2v7l5 3 .9-1.6-3.9-2.3V5z"/></svg>',
  course: '<svg viewBox="0 0 24 24"><path d="M4 5h7v14H4zm9 0h7v6h-7zm0 8h7v6h-7z"/></svg>',
  review: '<svg viewBox="0 0 24 24"><path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>',
  lab: '<svg viewBox="0 0 24 24"><path d="M3 10h2v4H3zm4-4h2v12H7zm4-3h2v18h-2zm4 5h2v8h-2zm4 2h2v4h-2z"/></svg>',
  me: '<svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
  flame: '<svg viewBox="0 0 24 24"><path d="M13.5 1s.7 2.6.7 4.7c0 2-1.3 3.7-3.4 3.7S7.4 7.7 7.4 5.7l.03-.36C5.4 7.8 4 10.8 4 14a8 8 0 0 0 16 0C20 8.6 17.4 3.8 13.5 1zM11.7 19c-1.8 0-3.2-1.4-3.2-3.1 0-1.6 1-2.8 2.8-3.1 1.8-.4 3.6-1.2 4.6-2.6.4 1.3.6 2.6.6 4 0 2.6-2.1 4.8-4.8 4.8z"/></svg>'
};
const ico = n => el("span", { class: "ico", html: ICON[n] });

/* ---------------- data ---------------- */
async function loadJSON(u) { const r = await fetch(u, { cache: "no-cache" }); if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }
const CACHE = {};
async function fetchCourse(meta) {
  if (CACHE[meta.id]) return CACHE[meta.id];
  const c = await loadJSON(meta.file); CACHE[meta.id] = c;
  for (const m of c.modules) for (const it of m.items || []) ITEMS.set(c.id + ":" + it.id, { item: it, mod: m, course: c });
  return c;
}
async function loadAllCourses() { await Promise.all(COURSES.filter(c => c.status === "ready").map(c => fetchCourse(c).catch(e => console.warn(c.id, e)))); }
async function loadCourse(id) {
  const meta = COURSES.find(c => c.id === id && c.status === "ready") || COURSES.find(c => c.status === "ready");
  C = await fetchCourse(meta); S.course = C.id; saveSettings();
}
const keyOf = (it) => C.id + ":" + it.id;
const modById = id => C.modules.find(m => m.id === id);
const exOf = it => it.ex || null;
const learnedIn = m => (m.items || []).filter(it => isLearned(keyOf(it))).length;

/* ---------------- small components ---------------- */
function playBtn(text, opts = {}) {
  const b = el("button", { class: "pbtn" + (opts.slow ? " slow" : ""), type: "button", title: opts.slow ? "Play slowly" : "Play", "aria-label": (opts.slow ? "Play slowly: " : "Play: ") + plain(text) });
  b.innerHTML = opts.slow ? ICON.slow : ICON.play;
  b.addEventListener("click", e => { e.stopPropagation(); say(text, { slow: !!opts.slow, btn: b }); });
  return b;
}
const playPair = (t) => el("span", { class: "pp" }, playBtn(t), playBtn(t, { slow: true }));
function esLine(es) {
  if (!es) return null;
  const span = el("span", { class: "es" + (S.es ? " show" : "") }, es);
  const b = el("button", { class: "eslink", type: "button", onclick: e => { e.stopPropagation(); span.classList.toggle("show"); } }, "ES");
  return el("span", { class: "esrow" }, b, span);
}
function lvlTag(it) {
  if (it.lvl) return el("span", { class: "tag lvl-" + it.lvl }, { use: "Use it", mates: "With mates", understand: "Just understand" }[it.lvl]);
  if (it.reg) return el("span", { class: "tag reg-" + it.reg }, { pro: "Pro", site: "Site talk", both: "Pro + site" }[it.reg]);
  return null;
}
function ring(pct, label, sub, cls = "") {
  const r = 52, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct));
  const svg = `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="${r}" class="rt"/><circle cx="60" cy="60" r="${r}" class="rv" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p / 100)}"/></svg>`;
  return el("div", { class: "ring " + cls }, el("div", { html: svg }), el("div", { class: "rl" }, el("b", null, label), sub ? el("span", null, sub) : null));
}
function scoreClass(n) { return n >= 85 ? "good" : n >= 65 ? "mid" : "bad"; }
function bar(pct, cls = "") { return el("div", { class: "bar " + cls }, el("i", { style: "width:" + Math.max(0, Math.min(100, pct)) + "%" })); }
function header(title, sub, back) {
  return el("div", { class: "phead" }, back ? el("a", { class: "back", href: back[0] }, "← " + back[1]) : null, el("h1", null, title), sub ? el("p", { class: "lead" }, sub) : null);
}

/* ---------------- speaking card (Azure scored) ---------------- */
function speakCard(text, { key, extra, compact, onScore } = {}) {
  const ref = plain(text);
  const res = el("div", { class: "sres" });
  const best = P.pron[key || ref];
  const badge = el("span", { class: "badge " + (best ? scoreClass(best.best) : "") }, best ? "Best " + best.best : "Not yet");
  const mic = el("button", { class: "mic", type: "button", "aria-label": "Record" }, ico("mic"), el("span", null, "Say it"));
  mic.addEventListener("click", async () => {
    if (isListening()) { cancelListening(); return; }
    if (!canListen()) { res.replaceChildren(el("p", { class: "note" }, "Add your Azure key in Me → Settings to get a pronunciation score.")); return; }
    stop(); mic.classList.add("live"); mic.lastChild.textContent = "Listening… tap when done";
    res.replaceChildren(el("p", { class: "muted" }, "Speak now. It stops by itself when you pause, or tap the button when you finish."));
    try {
      const r = await assess(ref);
      if (r.cancelled) { res.replaceChildren(el("p", { class: "muted" }, r.timeout ? "Timed out. Try again." : "Stopped.")); return; }
      if (r.nomatch) { res.replaceChildren(el("p", { class: "note" }, "I didn't catch that. Check the microphone permission and try again a bit closer.")); return; }
      showResult(r);
      logPron(key || ref, r);
      badge.className = "badge " + scoreClass(P.pron[key || ref].best); badge.textContent = "Best " + P.pron[key || ref].best;
      addXP(r.pron >= 80 ? 5 : r.pron >= 60 ? 3 : 1);
      onScore && onScore(r);
    } catch (e) { console.error(e); res.replaceChildren(el("p", { class: "note" }, "Couldn't score it: " + (e.message || e) + ". Check your Azure key and region in Settings, and the microphone permission.")); }
    finally { mic.classList.remove("live"); mic.lastChild.textContent = "Say it"; }
  });
  function showResult(r) {
    const words = el("div", { class: "words" }, r.words.map(w => {
      const b = el("button", { type: "button", class: "w " + (w.err === "Omission" ? "omit" : scoreClass(w.acc)), title: w.err !== "None" ? w.err : w.acc + "%" }, w.w);
      b.addEventListener("click", () => {
        say(w.w);
        detail.replaceChildren(el("b", null, w.w + " · " + w.acc + "%" + (w.err !== "None" ? " · " + w.err : "")),
          w.phonemes.length ? el("div", { class: "phs" }, w.phonemes.map(p => el("span", { class: "ph " + scoreClass(p.acc) }, p.p, el("small", null, p.acc)))) : el("span", { class: "muted" }, " (no sound-level detail)"));
      });
      return b;
    }));
    const detail = el("div", { class: "pdetail" }, el("span", { class: "muted" }, "Tap a word to hear it and see each sound."));
    const sc = (lab, v) => v == null ? null : el("div", { class: "sc " + scoreClass(v) }, el("b", null, v), el("span", null, lab));
    res.replaceChildren(el("div", { class: "scores" }, sc("Overall", r.pron), sc("Accuracy", r.acc), sc("Fluency", r.flu), sc("Complete", r.comp)), words, detail,
      r.azure ? null : el("p", { class: "note" }, "Basic check only (no Azure key). Add the key in Settings for a real pronunciation score."));
  }
  return el("div", { class: "card speak" + (compact ? " compact" : "") },
    el("div", { class: "srow" }, el("div", { class: "sline" }, marked(text)), badge),
    extra || null,
    el("div", { class: "ctrl" }, playPair(text), mic),
    res);
}

/* ---------------- multiple choice / dictation runner ---------------- */
function runQs(box, qs, { intro, xpEach = 3, onAnswer, onDone, doneLabel } = {}) {
  let i = 0, score = 0;
  if (intro) box.append(el("p", { class: "muted" }, intro));
  const stage = el("div", { class: "qstage" }); box.append(stage);
  const next = () => { i++; show(); };
  function show() {
    stage.replaceChildren();
    const q = qs[i];
    if (!q) {
      const pct = qs.length ? Math.round(score / qs.length * 100) : 0;
      stage.append(el("div", { class: "result" }, el("div", { class: "big " + scoreClass(pct) }, pct + "%"), el("p", null, score + " of " + qs.length + " right"),
        onDone ? null : el("button", { class: "btn", type: "button", onclick: () => { i = 0; score = 0; qs = shuffle(qs); show(); } }, "Go again")));
      onDone && onDone(score, pct, stage);
      return;
    }
    let answered = false;
    const after = el("div", { class: "after" });
    stage.append(el("div", { class: "qtop" }, el("span", null, (i + 1) + " / " + qs.length), bar(i / qs.length * 100), el("span", null, "✓ " + score)));
    if (q.say) { stage.append(el("div", { class: "listen" }, playPair(q.say), el("span", { class: "muted" }, "Replay as often as you like."))); setTimeout(() => say(q.say), 200); }
    stage.append(el("div", { class: "qtext" }, q.prompt));
    const finish = (ok, extra) => {
      answered = true; if (ok) { score++; addXP(xpEach); }
      onAnswer && onAnswer(q, ok, extra);
      const nb = el("button", { class: "btn primary", type: "button", onclick: next }, i + 1 < qs.length ? "Next →" : "See result");
      after.prepend(el("div", { class: "why " + (ok ? "ok" : "no") }, el("b", null, ok ? "Correct. " : "Not quite. "), q.why ? marked(q.why) : null));
      after.append(el("div", { class: "ctrl" }, q.after ? playPair(q.after) : null, nb));
      if (q.after) say(q.after);
      setTimeout(() => nb.focus({ preventScroll: true }), 30);
    };
    if (q.type === "dict") {
      const inp = el("input", { class: "txt", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "Type what you hear…" });
      const chk = el("button", { class: "btn primary", type: "button" }, "Check");
      const go = () => {
        if (answered || !inp.value.trim()) return;
        const r = compare(q.say, inp.value); const ok = r.score >= (q.pass || 80);
        inp.disabled = true; chk.disabled = true;
        after.append(el("div", { class: "diff" }, r.words.map(w => el("span", { class: "dw d" + w.ok }, w.w))), el("p", { class: "muted" }, r.score + "% of the words. Green right, amber close, red missed."));
        r.words.filter(w => w.ok < 2 && w.w.length > 2).forEach(w => logWeak(w.w, plain(q.say), inp.value));
        finish(ok, r);
      };
      chk.addEventListener("click", go); inp.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
      stage.append(el("div", { class: "dict" }, inp, chk), after);
      setTimeout(() => inp.focus({ preventScroll: true }), 60);
      return;
    }
    const opts = el("div", { class: "opts" });
    q.opts.forEach((o, k) => opts.append(el("button", { class: "opt", type: "button", onclick: e => {
      if (answered) return; const ok = k === q.a;
      [...opts.children].forEach((b, n) => { b.disabled = true; if (n === q.a) b.classList.add("right"); });
      if (!ok) e.currentTarget.classList.add("wrong");
      finish(ok);
    } }, o)));
    stage.append(opts, after);
  }
  show();
}

/* question builders from items */
function qMeaning(it, pool) { const o = shuffle([it, ...pickN(pool.filter(x => x !== it && x.m !== it.m), 3)]); return { prompt: el("span", null, "What does ", el("b", null, "“" + it.t + "”"), " mean?"), opts: o.map(x => x.m), a: o.indexOf(it), why: it.ex || it.m, after: it.ex || null, key: keyOf(it) }; }
function qTerm(it, pool) { const o = shuffle([it, ...pickN(pool.filter(x => x !== it && x.t !== it.t), 3)]); return { prompt: "Which one means: " + it.m, opts: o.map(x => x.t), a: o.indexOf(it), why: it.ex || it.m, after: it.ex || null, key: keyOf(it) }; }
function qSpanish(it, pool) { if (!it.es) return qTerm(it, pool); const o = shuffle([it, ...pickN(pool.filter(x => x !== it && x.t !== it.t), 3)]); return { prompt: el("span", null, "How do you say ", el("b", null, "“" + it.es + "”"), " on site?"), opts: o.map(x => x.t), a: o.indexOf(it), why: it.ex || it.m, after: it.ex || null, key: keyOf(it) }; }
function qFill(it, pool) {
  const ans = answerOf(it.ex); if (!ans) return qMeaning(it, pool);
  const others = [...new Set(pool.map(x => answerOf(x.ex)).filter(a => a && a.toLowerCase() !== ans.toLowerCase()))];
  const o = shuffle([ans, ...pickN(others, 3)]); const parts = it.ex.split(/\[[^\]]+\]/);
  return { prompt: el("span", null, parts[0], el("span", { class: "blank" }, "_____"), parts[1] || ""), opts: o, a: o.indexOf(ans), why: it.m, after: it.ex, key: keyOf(it) };
}
function qHear(it, pool) { if (!it.ex) return qMeaning(it, pool); const o = shuffle([it, ...pickN(pool.filter(x => x !== it && x.m !== it.m), 3)]); return { say: it.ex, prompt: "What does the speaker mean?", opts: o.map(x => x.m), a: o.indexOf(it), why: it.ex, key: keyOf(it) }; }
const qDict = (it) => !it.ex ? null : ({ type: "dict", say: it.ex, prompt: "Type exactly what you hear.", key: keyOf(it), why: it.ex });
const builders = [qMeaning, qFill, qTerm, qSpanish];
const gradeQ = (q, ok) => { if (q.key && isLearned(q.key)) srsGrade(q.key, ok); save(); };

/* ---------------- flashcards ---------------- */
function runCards(box, keys, { onDone, intro } = {}) {
  let i = 0, flipped = false;
  if (intro) box.append(el("p", { class: "muted" }, intro));
  const stage = el("div", { class: "fcwrap" }); box.append(stage);
  function draw() {
    stage.replaceChildren();
    if (i >= keys.length) { stage.append(el("div", { class: "result" }, el("div", { class: "big good" }, ICON.check ? el("span", { class: "ico xl", html: ICON.check }) : "✓"), el("p", null, keys.length + " cards done"))); onDone && onDone(stage); return; }
    const { item: it } = ITEMS.get(keys[i]);
    const card = el("button", { class: "fc" + (flipped ? " flip" : ""), type: "button", "aria-label": "Flashcard. Tap to flip." },
      el("div", { class: "fin" },
        el("div", { class: "face ffront" }, lvlTag(it), el("div", { class: "fterm" }, it.t), el("div", { class: "hint" }, "Say what it means, then tap")),
        el("div", { class: "face fback" }, el("div", { class: "fmean" }, it.m), it.es ? el("div", { class: "fes" }, it.es) : null, it.ex ? el("div", { class: "fex" }, marked(it.ex)) : null)));
    card.addEventListener("click", () => { flipped = !flipped; card.classList.toggle("flip", flipped); if (flipped) say(it.ex || it.m); });
    const grade = ok => { srsGrade(keys[i], ok); if (ok) addXP(2); else save(); i++; flipped = false; draw(); };
    stage.append(el("div", { class: "qtop" }, el("span", null, (i + 1) + " / " + keys.length), bar(i / keys.length * 100)), card,
      el("div", { class: "ctrl center" }, playBtn(it.t), playBtn(it.ex || it.m, { slow: true }), el("button", { class: "btn", type: "button", onclick: () => grade(false) }, "↺ Again"), el("button", { class: "btn primary", type: "button", onclick: () => grade(true) }, "✓ Got it")));
  }
  draw();
}

/* ---------------- role-play ---------------- */
function roleCard(sc, mod, { onDone } = {}) {
  const done = () => !!P.rp[C.id + ":" + sc.id];
  const badge = el("span", { class: "badge" + (done() ? " good" : "") }, done() ? "Done" : "Not yet");
  const ta = el("textarea", { class: "txt", rows: 3, placeholder: "Tap “Answer” and speak. Your words appear here. You can also type." });
  const models = el("div"), coachBox = el("div");
  const mic = el("button", { class: "mic", type: "button" }, ico("mic"), el("span", null, "Answer"));
  let handle = null;
  mic.addEventListener("click", async () => {
    if (handle) { handle.stop(); return; }
    if (!canListen()) { toast("Add your Azure key in Settings to answer by voice. You can type meanwhile."); ta.focus(); return; }
    stop();
    try {
      handle = await transcribe({ onPartial: t => { ta.value = t; } });
      mic.classList.add("live"); mic.lastChild.textContent = "Listening… tap to finish";
      const t = await handle.done; if (t) ta.value = t;
    } catch (e) { toast(e.message || "Microphone error"); }
    handle = null; mic.classList.remove("live"); mic.lastChild.textContent = "Answer";
  });
  const show = () => {
    const mk = (lab, txt, cls) => el("div", { class: "model " + cls }, el("div", { class: "mhead" }, el("span", { class: "tag reg-" + cls }, lab), playPair(txt)), el("p", null, txt));
    models.replaceChildren(
      mk("Pro", sc.pro, "pro"), sc.site ? mk("Site talk", sc.site, "site") : null,
      sc.keys && sc.keys.length ? el("div", { class: "keys" }, el("b", null, "Useful here: "), sc.keys.map(k => el("span", { class: "chip" }, k))) : null,
      el("details", { class: "shadow" }, el("summary", null, "Shadow the model answer (scored)"), speakCard(sc.pro, { key: C.id + ":rp:" + sc.id, compact: true })),
      el("div", { class: "ctrl" }, hasCoach() ? null : el("button", { class: "btn small", type: "button", onclick: e => copyCoach(sc, ta.value, e.currentTarget) }, "Copy for Claude")));
    if (!done()) { P.rp[C.id + ":" + sc.id] = { at: Date.now() }; addXP(ta.value.trim().split(/\s+/).length >= 6 ? 10 : 4); badge.className = "badge good"; badge.textContent = "Done"; onDone && onDone(); }
  };
  return el("div", { class: "card role" },
    el("div", { class: "srow" }, el("div", null, el("span", { class: "eyebrow" }, "Situation"), el("p", { class: "sit" }, sc.s)), badge),
    el("div", { class: "ctrl" }, playBtn(sc.s), mic, el("button", { class: "btn small", type: "button", onclick: show }, "Show model answers"),
      hasCoach() ? el("button", { class: "btn small hv", type: "button", onclick: async e => {
        if (ta.value.trim().split(/\s+/).length < 3) { toast("Answer first (say it or type it), then ask the coach."); return; }
        if (await runCoach(coachBox, roleplayPrompt(sc, ta.value), e.currentTarget)) addXP(3);
      } }, "Coach feedback") : null),
    ta, coachBox, models);
}
function copyCoach(sc, answer, btn) {
  const txt = "I'm a Spanish-speaking project manager at an Australian marine construction company, practising workplace English. Give me short, direct feedback.\n\nSituation: " + sc.s + "\n\nMy spoken answer (speech to text, ignore punctuation):\n\"" + (answer || "(no answer)") + "\"\n\nModel answer (pro): " + sc.pro + "\n\nPlease give: 1) what worked, 2) up to 3 corrections as 'you said → better', 3) one natural Australian version in a professional register and one in relaxed site talk.";
  const ok = () => { btn.textContent = "Copied"; setTimeout(() => btn.textContent = "Copy for Claude", 1600); };
  try { navigator.clipboard.writeText(txt).then(ok, () => toast("Couldn't copy. Select the text manually.")); } catch (e) { toast("Couldn't copy here."); }
}

/* ---------------- views: TODAY ---------------- */
function focusModule() {
  const f = S.focus[C.id];
  if (f && modById(f) && learnedIn(modById(f)) < (modById(f).items || []).length) return modById(f);
  return C.modules.find(m => (m.items || []).some(it => !isLearned(keyOf(it)))) || C.modules[0];
}
function greeting() { const h = new Date().getHours(); return h < 12 ? "Morning" : h < 17 ? "Arvo" : "Evening"; }
function viewToday() {
  document.title = "Today · English Lab";
  const st = secToday(), goal = S.dailyGoal * 60, wk = secWeek(), r = rank(), due = dueKeys().filter(k => ITEMS.has(k)).length;
  const fm = focusModule();
  const sessDone = P.sessions[todayKey()] || 0;
  const days = weekKeys(), maxS = Math.max(goal, ...days.map(k => P.time[k] || 0));
  const gauge = el("div", { class: "gauge" }, days.map((k, i) => {
    const v = P.time[k] || 0, isT = k === todayKey();
    return el("div", { class: "gcol" + (isT ? " today" : "") }, el("div", { class: "gbar" }, el("i", { class: v >= goal ? "met" : "", style: "height:" + Math.max(3, v / maxS * 100) + "%" }), el("span", { class: "gline", style: "bottom:" + goal / maxS * 100 + "%" })), el("span", null, "MTWTFSS"[i]));
  }));
  const sel = el("select", { class: "sel", "aria-label": "Focus for new language" }, el("option", { value: "" }, "Auto (next unfinished)"), C.modules.filter(m => (m.items || []).length).map(m => el("option", { value: m.id, selected: S.focus[C.id] === m.id }, m.title)));
  sel.addEventListener("change", () => { S.focus[C.id] = sel.value; saveSettings(); route(); });
  const wp = weakPhonemes()[0];
  app.replaceChildren(
    el("section", { class: "hero" },
      el("div", { class: "hcard" },
        el("p", { class: "eyebrow" }, new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })),
        el("h1", null, greeting() + ", Jordan."),
        el("p", { class: "hsub" }, st >= goal ? "Daily goal done. Anything extra is a bonus." : sessDone ? "Session done. Keep going if you've got time." : "Your 30 minute session is ready: review, new language, speaking and listening."),
        el("div", { class: "hact" },
          el("a", { class: "btn hv big", href: "#session" }, st >= goal || sessDone ? "Another round →" : "Start today's session →"),
          due ? el("a", { class: "btn ghost", href: "#review" }, due + " cards due") : null),
        el("div", { class: "hfocus" }, el("span", null, "New language from"), sel)),
      el("div", { class: "hstats" },
        ring(st / goal * 100, Math.floor(st / 60) + "", "of " + S.dailyGoal + " min today", "today"),
        el("div", { class: "wk" }, el("div", { class: "wkh" }, el("b", null, fmtMin(wk)), el("span", null, " of " + S.weeklyGoal / 60 + " h this week")), bar(wk / (S.weeklyGoal * 60) * 100, "amber"), gauge),
        el("div", { class: "mini" },
          el("div", { class: "m1" }, ico("flame"), el("b", null, streak()), el("span", null, "day streak")),
          el("div", { class: "m1" }, el("b", null, r.name), el("span", null, P.xp + " XP" + (r.next ? " · " + r.need + " to " + r.next : "")), bar(r.pct))))),
    el("div", { class: "grid3" },
      el("a", { class: "card tile", href: "#m/" + fm.id + "/" + (fm.kind === "read" ? "read" : fm.kind === "people" ? "phrases" : "learn") }, el("span", { class: "eyebrow" }, "Continue"), el("h3", null, fm.title), el("p", { class: "muted" }, learnedIn(fm) + " of " + (fm.items || []).length + " learned"), bar(learnedIn(fm) / Math.max(1, (fm.items || []).length) * 100)),
      el("a", { class: "card tile", href: "#lab" }, el("span", { class: "eyebrow" }, "Pronunciation Lab"), el("h3", null, wp ? "Weakest sound: " + wp.k : "Find your weak sounds"), el("p", { class: "muted" }, wp ? wp.avg + "% average, e.g. " + wp.eg.slice(0, 3).join(", ") : hasAzure() ? "Record a few sets and your weak sounds show up here." : "Add your Azure key in Me → Settings.")),
      el("a", { class: "card tile", href: "#review" }, el("span", { class: "eyebrow" }, "Review"), el("h3", null, due ? due + " due now" : "All caught up"), el("p", { class: "muted" }, weakWords().length + " tricky words from dictation"))),
    !hasAzure() ? el("div", { class: "card warn" }, el("b", null, "Azure isn't connected yet. "), "Audio uses your device's voice and there's no pronunciation score. ", el("a", { href: "#me" }, "Add your key in Settings.")) : null
  );
}

/* ---------------- views: SESSION (30 min) ---------------- */
let SESSION = null;
function buildSession() {
  const fm = focusModule();
  const fresh = (fm.items || []).filter(it => !isLearned(keyOf(it))).slice(0, 5);
  const due = shuffle(dueKeys().filter(k => ITEMS.has(k))).slice(0, 12);
  const people = C.modules.filter(m => m.kind === "people");
  const allSc = people.flatMap(m => (m.scenarios || []).map(s => ({ s, m })));
  const sc = allSc.find(x => !P.rp[C.id + ":" + x.s.id]) || allSc[Math.floor(Math.random() * allSc.length)];
  const steps = [];
  if (due.length) steps.push({ id: "review", t: "Review", min: 5, due });
  if (fresh.length) steps.push({ id: "new", t: "New: " + fm.title, min: 8, fresh, mod: fm });
  steps.push({ id: "quiz", t: "Quick quiz", min: 4 });
  steps.push({ id: "speak", t: "Speak", min: 6 });
  steps.push({ id: "listen", t: "Listen", min: 4 });
  if (sc) steps.push({ id: "role", t: "Role-play", min: 5, sc: sc.s, mod: sc.m });
  return { steps, i: 0, fresh, fm };
}
function recentPool(n) {
  const keys = Object.keys(P.srs).filter(k => ITEMS.has(k)).sort((a, b) => (P.srs[b].seen || 0) - (P.srs[a].seen || 0));
  return keys.slice(0, n).map(k => ITEMS.get(k).item);
}
function sessionLines(pool, n) {
  const out = pickN(pool.filter(exOf), n).map(it => ({ text: it.ex, key: keyOf(it), ikey: keyOf(it) }));
  if (out.length < n) { const fm = focusModule(); pickN(fm.speak || [], n - out.length).forEach((ln, i) => out.push({ text: ln, key: C.id + ":" + fm.id + ":sp" + (fm.speak || []).indexOf(ln) })); }
  if (out.length < n) pickN(C.modules.flatMap(m => (m.items || []).filter(exOf)), n - out.length).forEach(it => out.push({ text: it.ex, key: keyOf(it), ikey: keyOf(it) }));
  return out;
}
function viewSession() {
  document.title = "Session · English Lab";
  if (!SESSION) SESSION = buildSession();
  const s = SESSION, step = s.steps[s.i];
  const nav = el("ol", { class: "steps" }, s.steps.map((x, n) => el("li", { class: n < s.i ? "done" : n === s.i ? "cur" : "" }, el("span", null, n < s.i ? "✓" : n + 1), x.t)));
  const body = el("div", { class: "panel" });
  const nextBtn = (label = "Next step →") => el("button", { class: "btn primary", type: "button", onclick: () => { s.i++; route(); scrollTo(0, 0); } }, label);
  app.replaceChildren(el("a", { class: "back", href: "#today" }, "← Today"), nav, body);
  if (!step) {
    P.sessions[todayKey()] = (P.sessions[todayKey()] || 0) + 1; addXP(30);
    body.append(el("div", { class: "result" }, el("div", { class: "big good" }, "Done"), el("h2", null, "Good on ya. Session complete, +30 XP."),
      el("p", { class: "muted" }, Math.floor(secToday() / 60) + " minutes today."),
      el("div", { class: "ctrl center" }, el("button", { class: "btn primary", type: "button", onclick: () => { SESSION = buildSession(); route(); } }, "Keep going: another round"), el("a", { class: "btn", href: "#lab" }, "Pronunciation Lab"), el("a", { class: "btn", href: "#today" }, "Back to Today"))));
    SESSION = null; return;
  }
  body.append(el("div", { class: "shead" }, el("h1", null, step.t), el("span", { class: "muted" }, "about " + step.min + " min"), el("button", { class: "btn small ghost", type: "button", onclick: () => { s.i++; route(); } }, "Skip")));
  const pool = (s.fresh.length ? s.fresh : []).concat(recentPool(10)).filter((x, i, a) => a.indexOf(x) === i);
  if (step.id === "review") runCards(body, step.due, { intro: "Cards due today. Say the meaning out loud before you flip.", onDone: st => st.append(el("div", { class: "ctrl center" }, nextBtn())) });
  else if (step.id === "new") {
    body.append(el("p", { class: "muted" }, step.mod.kind === "read" ? "Key facts from " + step.mod.title + ". Read the chapter for the full picture, then say each one out loud." : "Listen, say each one out loud, then check the example. They join your review cards when you finish."));
    if (step.mod.kind === "read") body.append(el("div", { class: "ctrl" }, el("a", { class: "btn small", href: "#m/" + step.mod.id + "/read" }, "Open the chapter")));
    body.append(el("div", { class: "items" }, step.fresh.map(it => itemCard(it, step.mod, { noAdd: true }))));
    body.append(el("div", { class: "ctrl" }, el("button", { class: "btn primary", type: "button", onclick: () => { step.fresh.forEach(it => srsLearn(keyOf(it))); addXP(step.fresh.length * 2); s.i++; route(); scrollTo(0, 0); } }, "Got them, add to my review →")));
  }
  else if (step.id === "quiz") {
    const src = pool.length >= 4 ? pool : (focusModule().items || []);
    const full = src.length >= 4 ? src : C.modules.flatMap(m => m.items || []);
    const fmq = (focusModule().quiz || []).map(modQ);
    const qs = shuffle(pickN(fmq, 3).concat(pickN(src, Math.min(6, src.length) - Math.min(3, fmq.length)).map((it, n) => builders[n % builders.length](it, full))));
    runQs(body, qs, { onAnswer: gradeQ, onDone: (sc, pct, st) => st.append(el("div", { class: "ctrl center" }, nextBtn())) });
  }
  else if (step.id === "speak") {
    body.append(el("p", { class: "muted" }, "Listen, then say it with the same rhythm. Aim for 80 or more. Tap red words to hear them alone."));
    sessionLines(pool, 3).forEach(l => body.append(speakCard(l.text, { key: l.key })));
    body.append(el("div", { class: "ctrl" }, nextBtn()));
  }
  else if (step.id === "listen") {
    const qs = sessionLines(pool, 4).map(l => ({ type: "dict", say: l.text, prompt: "Type exactly what you hear.", why: l.text, key: l.ikey }));
    runQs(body, qs, { xpEach: 4, onAnswer: gradeQ, onDone: (sc, pct, st) => st.append(el("div", { class: "ctrl center" }, nextBtn())) });
  }
  else if (step.id === "role") {
    body.append(el("p", { class: "muted" }, "With: " + step.mod.title + ". Answer out loud as if it's real, then compare."));
    body.append(roleCard(step.sc, null), el("div", { class: "ctrl" }, nextBtn("Finish session →")));
  }
}

/* ---------------- views: COURSE ---------------- */
function viewCourse() {
  document.title = C.title + " · English Lab";
  const groups = C.groups || [{ id: "all", title: "Modules" }];
  app.replaceChildren(
    el("div", { class: "chead" }, el("div", null, el("p", { class: "eyebrow" }, "Course"), el("h1", null, C.title), el("p", { class: "lead" }, C.subtitle)), el("button", { class: "btn", type: "button", onclick: openSwitcher }, "Switch course")),
    ...groups.map(g => {
      const mods = C.modules.filter(m => (m.group || "all") === g.id); if (!mods.length) return null;
      return el("section", null, el("div", { class: "ghead" }, el("h2", null, g.title), g.blurb ? el("p", { class: "muted" }, g.blurb) : null),
        el("div", { class: "mgrid" }, mods.map(m => {
          const n = (m.items || []).length, l = learnedIn(m), rd = m.kind === "read" && (P.mods[C.id + ":" + m.id] || {}).read;
          return el("a", { class: "card mod c-" + (m.color || "sea"), href: "#m/" + m.id + "/" + (m.kind === "people" ? "phrases" : m.kind === "read" ? "read" : "learn") },
            el("div", { class: "mtop" }, el("span", { class: "sign" }, m.code || m.title.slice(0, 3).toUpperCase()), el("span", { class: "muted" }, m.kind === "read" ? (rd ? "✓ read" : "to read") + (n ? " · " + l + "/" + n : "") : l + "/" + n)),
            el("h3", null, m.title), el("p", null, m.blurb), bar(l / Math.max(1, n) * 100));
        })));
    }));
}
function openSwitcher() {
  const d = el("dialog", { class: "sheet" },
    el("h2", null, "Courses"),
    el("div", { class: "clist" }, COURSES.map(c => {
      const ready = c.status === "ready";
      return el("button", { class: "copt" + (c.id === C.id ? " cur" : ""), type: "button", disabled: !ready, onclick: async () => { d.close(); if (c.id !== C.id) { await loadCourse(c.id); location.hash = "#course"; route(); } } },
        el("span", { class: "sign" }, c.code), el("span", null, el("b", null, c.title), el("small", null, c.blurb)), el("span", { class: "tag" }, ready ? (c.id === C.id ? "Current" : "Open") : c.status === "next" ? "Next phase" : "Planned"));
    })),
    el("form", { method: "dialog" }, el("button", { class: "btn" }, "Close")));
  document.body.append(d); d.addEventListener("close", () => d.remove()); d.showModal();
}

/* ---------------- views: MODULE ---------------- */
const modQ = q => { const order = shuffle(q.opts.map((_, k) => k)); return { prompt: q.q, opts: order.map(k => q.opts[k]), a: order.indexOf(q.a), why: q.why }; };
function flagsEl(fl) { return (fl || []).map(f => el("span", { class: "flag f-" + String(f).replace(/\d+$/, "") }, f)); }
function renderBlocks(blocks) {
  return el("div", { class: "rd" }, blocks.map(b => {
    if (b.h) return el("h3", null, b.h);
    if (b.p) return el("div", { class: "rp" }, el("p", null, b.p), playBtn(b.p));
    if (b.list) return el("ul", { class: "rl" }, b.list.map(x => el("li", null, x)));
    if (b.src) return el("p", { class: "src" }, b.src);
    if (b.nums) return el("div", { class: "nums" }, b.nums.map(([v, l]) => el("div", { class: "num" }, el("b", null, v), el("span", null, l))));
    if (b.route) return el("div", null, el("ol", { class: "route" }, b.route.map(([lab, fl], i) => el("li", null, el("span", { class: "rdot" }, i + 1), el("span", { class: "rlab" }, lab), el("span", { class: "rfl" }, flagsEl(fl))))),
      el("p", { class: "legend" }, flagsEl(["HP"]), " hold point ", flagsEl(["WP"]), " witness point ", flagsEl(["MS"]), " milestone ", flagsEl(["R"]), " record"));
    if (b.table) { const t = b.table, flagCol = t.flags;
      return el("div", { class: "tscroll" }, el("table", { class: "rt" }, el("thead", null, el("tr", null, t.cols.map(c => el("th", null, c)))),
        el("tbody", null, t.rows.map(r => el("tr", null, r.map((c, j) => el("td", { class: j === t.v ? "v" : j === t.ref ? "ref" : "", "data-l": t.cols[j] }, j === flagCol ? flagsEl([c]) : c)))))));
    }
    if (b.box) return el("div", { class: "box " + b.box }, b.title ? el("h4", null, b.title) : null, b.p ? el("div", { class: "rp" }, el("p", null, b.p), playBtn(b.p)) : null, b.list ? el("ul", { class: "rl" }, b.list.map(x => el("li", null, x))) : null);
    return null;
  }));
}
function itemCard(it, m, { noAdd } = {}) {
  const k = keyOf(it), inRev = isLearned(k);
  const add = noAdd ? null : el("button", { class: "btn small" + (inRev ? " on" : ""), type: "button", onclick: e => { if (isLearned(k)) return; srsLearn(k); addXP(2); e.currentTarget.classList.add("on"); e.currentTarget.textContent = "In review ✓"; } }, inRev ? "In review ✓" : "+ Review");
  return el("div", { class: "card item" },
    el("div", { class: "ihead" }, el("h3", null, it.t), lvlTag(it), playBtn(it.t)),
    el("p", { class: "imean" }, it.m), esLine(it.es),
    it.note ? el("p", { class: "inote" }, it.note) : null,
    it.ex ? el("div", { class: "iex" }, el("p", null, marked(it.ex)), playPair(it.ex)) : null,
    add ? el("div", { class: "ctrl" }, add) : null);
}
function viewModule(mid, tab) {
  const m = modById(mid); if (!m) { location.hash = "#course"; return; }
  S.last = mid; saveSettings();
  document.title = m.title + " · English Lab";
  const tabs = m.kind === "people" ? [["phrases", "Phrases"], ["role", "Role-play"], ["quiz", "Quiz"], ["listen", "Listen"], ["cards", "Cards"]]
    : m.kind === "read" ? [["read", "Read"], ["cards", "Cards"], ["quiz", "Quiz"], ["speak", "Speak"], ["listen", "Listen"]]
    : [["learn", "Learn"], ["cards", "Cards"], ["quiz", "Quiz"], ["listen", "Listen"], ["speak", "Speak"]];
  if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0];
  const body = el("div", { class: "panel" });
  app.replaceChildren(
    el("a", { class: "back", href: "#course" }, "← " + C.title),
    el("div", { class: "mhero c-" + (m.color || "sea") }, el("span", { class: "sign lg" }, m.code || ""), el("div", null, el("h1", null, m.title), el("p", { class: "lead" }, m.intro || m.blurb))),
    el("nav", { class: "tabs" }, tabs.map(([id, lab]) => el("a", { href: "#m/" + mid + "/" + id, class: id === tab ? "on" : "" }, lab))),
    body);
  const items = m.items || [];
  const mk = C.id + ":" + m.id;
  if (tab === "read") {
    body.append(renderBlocks(m.blocks || []));
    if (m.links && m.links.length) body.append(el("h3", { class: "sec" }, "Go deeper"), el("div", { class: "links" }, m.links.map(l => el("a", { href: l.u, target: "_blank", rel: "noopener" }, el("span", { class: "tag" }, l.k || "read"), el("span", null, l.title), el("span", { class: "muted" }, "↗")))));
    const isRead = !!(P.mods[mk] || {}).read;
    body.append(el("div", { class: "ctrl" }, el("button", { class: "btn primary", type: "button", disabled: isRead, onclick: e => { P.mods[mk] = Object.assign(P.mods[mk] || {}, { read: 1 }); items.forEach(it => srsLearn(keyOf(it))); addXP(15); e.currentTarget.disabled = true; e.currentTarget.textContent = "✓ Read, cards added to review"; } }, isRead ? "✓ Read, cards added to review" : "I've read it: add its cards to my review (+15 XP)"),
      el("a", { class: "btn", href: "#m/" + mid + "/quiz" }, "Quiz →")));
  } else if (tab === "learn" || tab === "phrases") {
    let filt = "all";
    const filters = m.kind === "people" ? [["all", "All"], ["pro", "Pro"], ["site", "Site talk"]] : items.some(i => i.lvl) ? [["all", "All"], ["use", "Use it"], ["mates", "With mates"], ["understand", "Just understand"]] : null;
    const list = el("div", { class: "items" });
    const draw = () => list.replaceChildren(...items.filter(it => filt === "all" || it.lvl === filt || it.reg === filt || it.reg === "both").map(it => itemCard(it, m)));
    if (m.tip) body.append(el("div", { class: "tip" }, el("b", null, "Tip. "), m.tip));
    if (filters) { const fb = el("div", { class: "chips" }, filters.map(([id, lab]) => el("button", { class: "chip" + (id === filt ? " on" : ""), type: "button", onclick: e => { filt = id; $$(".chip", fb).forEach(c => c.classList.remove("on")); e.currentTarget.classList.add("on"); draw(); } }, lab))); body.append(fb); }
    body.append(el("div", { class: "ctrl" }, el("button", { class: "btn small", type: "button", onclick: () => { items.forEach(it => srsLearn(keyOf(it))); save(); route(); } }, "Add all to review")), list);
    draw();
  } else if (tab === "cards") {
    const learned = items.map(keyOf).filter(isLearned);
    const keys = learned.length ? shuffle(learned) : shuffle(items.map(keyOf));
    if (!learned.length) items.forEach(it => srsLearn(keyOf(it)));
    runCards(body, keys, { intro: learned.length ? "Your cards from this module." : "All cards from this module (added to your review)." });
  } else if (tab === "quiz") {
    const own = shuffle(m.quiz || []).map(modQ);
    const gen = items.length >= 4 ? pickN(items, Math.max(0, Math.min(10, items.length) - Math.min(own.length, 6))).map((it, n) => builders[n % builders.length](it, items)) : [];
    const qs = shuffle(own.slice(0, 6).concat(gen)).slice(0, 10);
    runQs(body, qs, { intro: "Ten questions. Wrong answers come back sooner in your review.", onAnswer: gradeQ, onDone: (s, pct) => { P.mods[mk] = Object.assign(P.mods[mk] || {}, { quiz: Math.max((P.mods[mk] || {}).quiz || 0, pct) }); save(); } });
  } else if (tab === "listen" && m.kind === "read") {
    const qs = pickN(m.speak || [], 6).map(ln => ({ type: "dict", say: ln, prompt: "Type exactly what you hear.", why: ln }));
    runQs(body, qs, { xpEach: 4, intro: "Dictation of the key lines from this chapter. Missed words go to your tricky words." });
  } else if (tab === "listen") {
    const qs = pickN(items, Math.min(8, items.length)).map((it, n) => n % 3 === 2 ? qHear(it, items) : qDict(it) || qHear(it, items));
    runQs(body, qs, { xpEach: 4, intro: "Dictation and listening. Missed words go to your tricky words list.", onAnswer: gradeQ, onDone: (s, pct) => { P.mods[mk] = Object.assign(P.mods[mk] || {}, { listen: Math.max((P.mods[mk] || {}).listen || 0, pct) }); save(); } });
  } else if (tab === "speak") {
    body.append(el("p", { class: "muted" }, m.kind === "read" ? "Say these lines as if you were defending the method to a client or the crew. Listen first, then match the rhythm." : "Shadow each example. Listen, then say it with the same rhythm and stress."));
    if (m.kind === "read") (m.speak || []).forEach((ln, i) => body.append(speakCard(ln, { key: C.id + ":" + m.id + ":sp" + i })));
    else items.forEach(it => body.append(speakCard(it.ex, { key: keyOf(it) })));
  } else if (tab === "role") {
    body.append(el("p", { class: "muted" }, "Read or listen to the situation, answer out loud, then compare with the Pro and Site talk versions."));
    (m.scenarios || []).forEach(sc => body.append(roleCard(sc, m)));
  }
}

/* ---------------- views: REVIEW ---------------- */
function viewReview() {
  document.title = "Review · English Lab";
  const due = shuffle(dueKeys().filter(k => ITEMS.has(k)));
  const ww = weakWords();
  const body = el("div", { class: "panel" });
  app.replaceChildren(header("Review", "Spaced repetition across the course. Cards you miss come back tomorrow; cards you know wait longer."), body);
  if (due.length) runCards(body, due.slice(0, 30), { onDone: st => st.append(el("a", { class: "btn", href: "#today" }, "Back to Today")) });
  else body.append(el("div", { class: "card result" }, el("h2", null, "All caught up"), el("p", { class: "muted" }, Object.keys(P.srs).length + " cards in your review. Learn new ones from the course or a session.")));
  const spell = el("div", { class: "panel" });
  app.append(el("h2", { class: "sec" }, "Tricky words (" + ww.length + ")"), el("p", { class: "muted" }, "Words you missed in dictation. Spell each one right on three different days to clear it."), spell);
  if (ww.length) {
    spell.append(el("div", { class: "chips" }, ww.slice(0, 24).map(w => el("button", { class: "chip", type: "button", onclick: () => say(w.k) }, w.k, el("small", null, " ×" + w.miss)))));
    const go = el("button", { class: "btn primary", type: "button", onclick: () => {
      go.remove(); const qs = ww.slice(0, 12).map(w => ({ type: "dict", say: w.k, pass: 100, prompt: "Spell the word you hear.", why: w.ctx || "", weak: w.k }));
      runQs(spell, qs, { onAnswer: (q, ok) => { gradeWeak(q.weak, ok); save(); } });
    } }, "Drill my tricky words");
    spell.append(el("div", { class: "ctrl" }, go));
  }
}

/* ---------------- views: PRONUNCIATION LAB ---------------- */
function viewLab(setId) {
  document.title = "Pronunciation Lab · English Lab";
  if (!setId) {
    const wpw = weakPronWords(), wph = weakPhonemes();
    app.replaceChildren(header("Pronunciation Lab", "Natasha's voice, en-AU. Azure scores every sound you say."),
      !hasAzure() ? el("div", { class: "card warn" }, el("b", null, "No Azure key yet. "), "Scores are basic and audio uses your device voice. ", el("a", { href: "#me" }, "Add it in Settings.")) : null,
      el("div", { class: "mgrid" }, LAB.sets.map(s => el("a", { class: "card mod c-" + (s.color || "sea"), href: "#lab/" + s.id }, el("div", { class: "mtop" }, el("span", { class: "sign" }, s.code), el("span", { class: "muted" }, (s.items || []).length + " items")), el("h3", null, s.title), el("p", null, s.blurb))),
        el("a", { class: "card mod c-coral", href: "#lab/own" }, el("div", { class: "mtop" }, el("span", { class: "sign" }, "OWN")), el("h3", null, "Your own sentence"), el("p", null, "Type anything (a line for tomorrow's meeting) and practise it.")),
        el("a", { class: "card mod c-amber", href: "#lab/weak" }, el("div", { class: "mtop" }, el("span", { class: "sign" }, "WK"), el("span", { class: "muted" }, wpw.length + " words")), el("h3", null, "My weak sounds"), el("p", null, wph.length ? "Lowest: " + wph.slice(0, 3).map(p => p.k + " " + p.avg + "%").join(" · ") : "Builds up as you record."))));
    return;
  }
  const back = ["#lab", "Pronunciation Lab"];
  if (setId === "own") {
    const ta = el("textarea", { class: "txt", rows: 2, placeholder: "e.g. We'll give you two working days' notice before we start piling." });
    const out = el("div"), cbox = el("div");
    app.replaceChildren(header("Your own sentence", "Type it, hear Natasha say it, then record yourself.", back), el("div", { class: "card" }, ta, el("div", { class: "ctrl" }, el("button", { class: "btn primary", type: "button", onclick: () => { const t = ta.value.trim(); if (!t) return; out.replaceChildren(speakCard(t, { key: "own:" + t.toLowerCase().slice(0, 80) })); say(t); } }, "Practise this"),
        hasCoach() ? el("button", { class: "btn hv", type: "button", onclick: e => { const t = ta.value.trim(); if (!t) return; runCoach(cbox, sentencePrompt(t), e.currentTarget); } }, "Check my English") : null), cbox), out,
      hasAzure() ? null : el("p", { class: "note" }, "Without the Azure key the audio uses your device voice."));
    return;
  }
  if (setId === "weak") {
    const wpw = weakPronWords().slice(0, 20), wph = weakPhonemes().slice(0, 12), drill = el("div");
    app.replaceChildren(header("My weak sounds", "From your recordings. Sounds need at least 3 attempts to show.", back),
      el("h2", { class: "sec" }, "Sounds"), wph.length ? el("div", { class: "phgrid" }, wph.map(p => el("button", { type: "button", class: "card ph1 " + scoreClass(p.avg), onclick: () => { drill.replaceChildren(el("h2", { class: "sec" }, "Drill: " + p.k), ...[...new Set(p.eg)].slice(0, 8).map(w => speakCard(w, { key: "w:" + w, compact: true }))); drill.scrollIntoView({ behavior: "smooth" }); } }, el("b", null, p.k), el("span", null, p.avg + "% · " + p.n + "×"), el("small", null, p.eg.join(", "))))) : el("p", { class: "muted" }, "Nothing yet."),
      wph.length ? el("p", { class: "muted small" }, "Tap a sound to drill its words.") : null, drill,
      el("h2", { class: "sec" }, "Words"), wpw.length ? el("div", null, wpw.map(w => speakCard(w.k, { key: "w:" + w.k, compact: true, extra: w.ctx ? el("p", { class: "muted small" }, "From: " + w.ctx + " · avg " + w.avg + "%") : null }))) : el("p", { class: "muted" }, "Nothing yet. Words under 70% land here."));
    return;
  }
  const set = LAB.sets.find(s => s.id === setId); if (!set) { location.hash = "#lab"; return; }
  const body = el("div", { class: "panel" });
  app.replaceChildren(header(set.title, set.blurb, back), set.tip ? el("div", { class: "tip" }, el("b", null, "How. "), set.tip) : null, body);
  if (set.kind === "words") set.items.forEach(w => body.append(speakCard(w.t, { key: "lab:" + w.t, compact: true, extra: el("p", { class: "guide" }, el("b", null, w.guide), w.note ? " · " + w.note : "", w.ex ? el("span", { class: "gex" }, " “" + w.ex + "” ", playBtn(w.ex)) : null) })));
  else if (set.kind === "pairs") {
    const qbox = el("div", { class: "card" });
    const qs = pickN(set.items, 10).map(p => { const pick = Math.random() < .5 ? "a" : "b"; const o = shuffle([p.a, p.b]); return { say: p[pick], prompt: "Which word do you hear?", opts: o, a: o.indexOf(p[pick]), why: p.a + " vs " + p.b + ". " + (p.note || ""), after: p["c" + pick] }; });
    body.append(el("h2", { class: "sec" }, "1. Listen and choose"), qbox, el("h2", { class: "sec" }, "2. Say both"));
    runQs(qbox, qs, {});
    set.items.forEach(p => body.append(el("div", { class: "pair" }, el("p", { class: "muted small" }, p.note || ""), el("div", { class: "pcols" }, speakCard(p.ca, { key: "lab:" + p.ca, compact: true }), speakCard(p.cb, { key: "lab:" + p.cb, compact: true })))));
  } else if (set.kind === "stress") {
    const qbox = el("div", { class: "card" });
    const qs = pickN(set.items, 8).map(s => { const isN = Math.random() < .5; const o = ["Noun: " + s.ns, "Verb: " + s.vs]; return { say: isN ? s.noun : s.verb, prompt: "Where's the stress on “" + s.w + "” in this sentence?", opts: o, a: isN ? 0 : 1, why: "Noun " + s.ns + " · Verb " + s.vs }; });
    body.append(el("h2", { class: "sec" }, "1. Hear the stress"), qbox, el("h2", { class: "sec" }, "2. Say both"));
    runQs(qbox, qs, {});
    set.items.forEach(s => body.append(el("div", { class: "pair" }, el("p", { class: "small" }, el("b", null, s.w), " · noun ", el("b", null, s.ns), " · verb ", el("b", null, s.vs)), el("div", { class: "pcols" }, speakCard(s.noun, { key: "lab:" + s.noun, compact: true }), speakCard(s.verb, { key: "lab:" + s.verb, compact: true })))));
  } else if (set.kind === "numbers") {
    const qbox = el("div", { class: "card" });
    const qs = pickN(set.items, 8).map(n => { const o = shuffle([n, ...pickN(set.items.filter(x => x !== n), 3)]); return { say: n.say, prompt: "Which one did you hear?", opts: o.map(x => x.w), a: o.indexOf(n), why: n.w + " is said “" + n.say + "”." }; });
    body.append(el("h2", { class: "sec" }, "1. Hear it, pick the drawing value"), qbox, el("h2", { class: "sec" }, "2. Read it out loud"));
    runQs(qbox, qs, {});
    set.items.forEach(n => body.append(speakCard(n.say, { key: "lab:" + n.say, compact: true, extra: el("p", { class: "guide" }, "Written: ", el("b", null, n.w), n.note ? " · " + n.note : "") })));
  } else if (set.kind === "connected") {
    const qbox = el("div", { class: "card" });
    const qs = pickN(set.items, 8).map(c => { const o = shuffle([c, ...pickN(set.items.filter(x => x !== c), 3)]); return { say: c.s, prompt: "What does it mean?", opts: o.map(x => x.m), a: o.indexOf(c), why: "“" + c.s + "” = " + c.m + (c.note ? " " + c.note : "") }; });
    body.append(el("h2", { class: "sec" }, "1. Hear it, get the meaning"), qbox, el("h2", { class: "sec" }, "2. Say it like a local"));
    runQs(qbox, qs, {});
    set.items.forEach(c => body.append(speakCard(c.s, { key: "lab:" + c.s, compact: true, extra: el("p", { class: "guide" }, c.guide ? el("b", null, c.guide) : null, " · " + c.m, c.note ? el("span", { class: "muted" }, " · " + c.note) : null) })));
  }
}

/* ---------------- views: ME (progress + settings) ---------------- */
function viewMe() {
  document.title = "Me · English Lab";
  const r = rank(), cards = Object.keys(P.srs).length, prons = Object.values(P.pron);
  const avgPron = prons.length ? Math.round(prons.reduce((a, p) => a + (p.last || 0), 0) / prons.length) : 0;
  const keyIn = el("input", { class: "txt", type: "password", value: S.azureKey, placeholder: "Azure Speech key", autocomplete: "off" });
  const regIn = el("select", { class: "sel" }, ["australiaeast", "australiasoutheast", "southeastasia", "eastus", "westeurope"].map(x => el("option", { value: x, selected: S.region === x }, x)));
  const ghIn = el("input", { class: "txt", type: "password", value: S.ghToken, placeholder: "GitHub token with gist scope", autocomplete: "off" });
  const aoE = el("input", { class: "txt", type: "url", value: S.aoaiEndpoint, placeholder: "https://your-resource.openai.azure.com/", autocomplete: "off" });
  const aoK = el("input", { class: "txt", type: "password", value: S.aoaiKey, placeholder: "Azure OpenAI key", autocomplete: "off" });
  const aoD = el("input", { class: "txt", type: "text", value: S.aoaiDeploy, placeholder: "Deployment name, e.g. coach-mini", autocomplete: "off", autocapitalize: "off" });
  const syncMsg = el("span", { class: "muted" }, sync.msg + (sync.at ? " · " + new Date(sync.at).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" }) : ""));
  onSync(() => { syncMsg.textContent = sync.msg + (sync.at ? " · " + new Date(sync.at).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" }) : ""); });
  const rate = el("input", { type: "range", min: "0.7", max: "1.2", step: "0.05", value: S.rate });
  const rateV = el("b", null, Number(S.rate).toFixed(2) + "×");
  rate.addEventListener("input", () => { S.rate = Number(rate.value); rateV.textContent = S.rate.toFixed(2) + "×"; saveSettings(); });
  const tgl = (lab, prop, onch) => { const c = el("input", { type: "checkbox", checked: !!S[prop] }); c.addEventListener("change", () => { S[prop] = c.checked; saveSettings(); onch && onch(); }); return el("label", { class: "tg" }, c, el("span", null, lab)); };
  const theme = el("select", { class: "sel" }, [["auto", "Match device"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) => el("option", { value: v, selected: S.theme === v }, l)));
  theme.addEventListener("change", () => { S.theme = theme.value; saveSettings(); applyTheme(); });
  const goal = el("select", { class: "sel" }, [20, 30, 45, 60, 90].map(v => el("option", { value: v, selected: S.dailyGoal === v }, v + " min a day")));
  goal.addEventListener("change", () => { S.dailyGoal = Number(goal.value); saveSettings(); });
  const stat = (b, s) => el("div", { class: "stat" }, el("b", null, b), el("span", null, s));
  app.replaceChildren(
    header("Me", "Progress and settings."),
    el("div", { class: "stats" }, stat(fmtMin(secTotal()), "total practice"), stat(fmtMin(secWeek()), "this week"), stat(streak() + " d", "streak"), stat(cards, "cards in review"), stat(avgPron || "–", "recent pron score"), stat(r.name, P.xp + " XP")),
    el("section", { class: "card set" }, el("h2", null, "Azure Speech"), el("p", { class: "muted" }, "Your key stays on this device. Never put it in the repo or in a chat."),
      el("label", { class: "fld" }, el("span", null, "Key"), keyIn), el("label", { class: "fld" }, el("span", null, "Region"), regIn),
      el("div", { class: "ctrl" }, el("button", { class: "btn primary", type: "button", onclick: async () => { S.azureKey = keyIn.value.trim(); S.region = regIn.value; saveSettings(); warmSDK(); if (!S.azureKey) { toast("Key removed. Using the device voice."); return; } try { await testAzure(); toast("Connected. You should hear Natasha."); } catch (e) { toast("Saved, but the test failed: " + (e.message || e) + "."); } } }, "Save and test"),
        el("button", { class: "btn", type: "button", onclick: () => { keyIn.type = keyIn.type === "password" ? "text" : "password"; } }, "Show / hide"))),
    el("section", { class: "card set" }, el("h2", null, "AI coach (Azure OpenAI)"), el("p", { class: "muted" }, "Gives feedback on role-plays and checks your own sentences. Stays on this device."),
      el("label", { class: "fld" }, el("span", null, "Endpoint"), aoE), el("label", { class: "fld" }, el("span", null, "Key"), aoK), el("label", { class: "fld" }, el("span", null, "Deployment"), aoD),
      el("div", { class: "ctrl" }, el("button", { class: "btn primary", type: "button", onclick: async e => { S.aoaiEndpoint = aoE.value.trim(); S.aoaiKey = aoK.value.trim(); S.aoaiDeploy = aoD.value.trim(); saveSettings(); if (!hasCoach()) { toast("Coach off."); return; } const b = e.currentTarget; b.disabled = true; try { const t = await ask("Reply with exactly: G'day Jordan, your coach is ready."); toast(t.slice(0, 80)); } catch (err) { toast("Saved, but the test failed: " + err.message); } b.disabled = false; } }, "Save and test"))),
    el("section", { class: "card set" }, el("h2", null, "Sync between PC, iPad and iPhone"), el("p", { class: "muted" }, "Progress is saved to a secret GitHub Gist. Paste the same token on each device."),
      el("label", { class: "fld" }, el("span", null, "GitHub token"), ghIn),
      el("div", { class: "ctrl" }, el("button", { class: "btn primary", type: "button", onclick: async () => { const fresh = ghIn.value.trim() !== S.ghToken; S.ghToken = ghIn.value.trim(); saveSettings(); if (fresh) initSync(); else await pull(); route(); } }, "Save and sync now"), syncMsg)),
    el("section", { class: "card set" }, el("h2", null, "Learning"),
      el("label", { class: "fld" }, el("span", null, "Daily goal"), goal),
      el("label", { class: "fld" }, el("span", null, "Voice speed"), el("span", { class: "rng" }, rate, rateV)),
      tgl("Show Spanish by default", "es"),
      el("label", { class: "fld" }, el("span", null, "Theme"), theme)),
    el("section", { class: "card set" }, el("h2", null, "Backup"),
      el("div", { class: "ctrl" },
        el("button", { class: "btn", type: "button", onclick: () => { const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(P)], { type: "application/json" })), download: "english-lab-progress-" + todayKey() + ".json" }); a.click(); } }, "Download progress"),
        el("label", { class: "btn" }, "Import progress", el("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: async e => { try { const j = JSON.parse(await e.target.files[0].text()); const { merge } = await import("./store.js"); replaceP(merge(P, j)); toast("Imported and merged."); route(); } catch (err) { toast("That file didn't work."); } } })),
        el("button", { class: "btn ghost danger", type: "button", onclick: e => { if (e.currentTarget.dataset.c) { replaceP({}); toast("Progress reset."); route(); } else { e.currentTarget.dataset.c = 1; e.currentTarget.textContent = "Tap again to reset everything"; } } }, "Reset progress"))),
    el("p", { class: "muted small center" }, "English Lab v1 · audio: Azure en-AU Natasha"));
}

/* ---------------- shell ---------------- */
function applyTheme() { document.documentElement.dataset.theme = S.theme === "auto" ? "" : S.theme; }
function renderTop() {
  const t = $("#tmin"); if (t) t.textContent = Math.floor(secToday() / 60);
  const c = $("#tring"); if (c) c.style.setProperty("--p", Math.min(100, secToday() / (S.dailyGoal * 60) * 100));
  const sd = $("#syncdot"); if (sd) sd.className = "sdot " + sync.state;
  const cb = $("#cname"); if (cb && C) cb.textContent = C.short || C.title;
}
function route() {
  stop(); if (isListening()) cancelListening();
  const h = location.hash.slice(1) || "today";
  const [v, a, b] = h.split("/");
  $$(".nav a").forEach(x => x.classList.toggle("on", x.dataset.v === (v === "m" ? "course" : v)));
  if (v !== "session" && SESSION && SESSION.i === 0) SESSION = null;
  if (v === "today") viewToday();
  else if (v === "session") viewSession();
  else if (v === "course") viewCourse();
  else if (v === "m") viewModule(a, b);
  else if (v === "review") viewReview();
  else if (v === "lab") viewLab(a);
  else if (v === "me") viewMe();
  else viewToday();
  renderTop();
}

async function boot() {
  applyTheme();
  try {
    COURSES = (await loadJSON("courses/index.json")).courses;
    await Promise.all([loadCourse(S.course), loadJSON("courses/lab.json").then(j => LAB = j), loadManifest()]);
    loadAllCourses();
  } catch (e) { app.replaceChildren(el("div", { class: "card warn" }, "Couldn't load the course files: " + e.message)); console.error(e); return; }
  $("#cbtn").addEventListener("click", openSwitcher);
  addEventListener("hashchange", route);
  startClock(renderTop);
  onSync(renderTop);
  initSync();
  warmSDK();
  route();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
}
boot();
