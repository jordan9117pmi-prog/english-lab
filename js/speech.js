// Audio out (pre-generated MP3, live Azure TTS, browser voice) and audio in (Azure pronunciation assessment and transcription, browser fallback).
import { S } from "./store.js";
import { VOICE, plain, audioId, toast } from "./util.js";

let have = new Set();
export async function loadManifest() {
  try { const r = await fetch("audio/manifest.json", { cache: "no-cache" }); const j = await r.json(); have = new Set(j.files || []); } catch (e) {}
}
export const hasAzure = () => !!(S.azureKey && S.region);

/* ---------- playback ---------- */
const player = new Audio(); player.preload = "auto";
const playing = new Set();
let unlocked = false;
function silentWav() { const n = 400, b = new Uint8Array(44 + n), v = new DataView(b.buffer); const w = (o, s) => [...s].forEach((c, i) => b[o + i] = c.charCodeAt(0));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, "data"); v.setUint32(40, n, true); b.fill(128, 44);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" })); }
addEventListener("pointerdown", () => { if (unlocked) return; unlocked = true; try { player.src = silentWav(); player.play().catch(() => {}); } catch (e) {} }, { once: false, passive: true });

const live = new Map();
async function liveTTS(text) {
  const id = audioId(text);
  if (live.has(id)) return live.get(id);
  const cacheKey = new Request(location.origin + "/__tts/" + id + ".mp3");
  try { const c = await caches.open("elab-tts"); const hit = await c.match(cacheKey); if (hit) { const u = URL.createObjectURL(await hit.blob()); live.set(id, u); return u; } } catch (e) {}
  const esc = plain(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const r = await fetch("https://" + S.region + ".tts.speech.microsoft.com/cognitiveservices/v1", {
    method: "POST",
    headers: { "Ocp-Apim-Subscription-Key": S.azureKey, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3" },
    body: "<speak version='1.0' xml:lang='en-AU'><voice name='" + VOICE + "'>" + esc + "</voice></speak>"
  });
  if (!r.ok) throw new Error(r.status === 401 ? "the key is wrong" : r.status === 404 ? "the region looks wrong" : "Azure answered " + r.status);
  const blob = await r.blob();
  try { const c = await caches.open("elab-tts"); await c.put(cacheKey, new Response(blob.slice(0), { headers: { "Content-Type": "audio/mpeg" } })); } catch (e) {}
  const u = URL.createObjectURL(blob); live.set(id, u); return u;
}
function browserVoice() {
  const vs = speechSynthesis.getVoices();
  return vs.find(v => /en[-_]AU/i.test(v.lang) && /natasha|karen|catherine/i.test(v.name)) || vs.find(v => /en[-_]AU/i.test(v.lang)) || vs.find(v => /en[-_]GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang));
}
if ("speechSynthesis" in window) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices(); }

export async function testAzure() {
  const u = await liveTTS("G'day! Natasha here. Your Azure key is working.");
  player.src = u; player.playbackRate = 1; await player.play();
}
export function stop() { try { player.pause(); } catch (e) {} try { speechSynthesis.cancel(); } catch (e) {} playing.forEach(b => b.classList.remove("on")); playing.clear(); }

export async function say(text, { slow = false, btn = null } = {}) {
  text = plain(text); if (!text) return;
  stop();
  if (btn) { btn.classList.add("on"); playing.add(btn); }
  const done = () => { if (btn) { btn.classList.remove("on"); playing.delete(btn); } };
  const rate = (slow ? 0.72 : 1) * (S.rate || 1);
  const id = audioId(text);
  let src = null;
  if (have.has(id)) src = "audio/" + id + ".mp3";
  else if (hasAzure()) { try { src = await liveTTS(text); } catch (e) { console.warn(e); } }
  if (src) {
    player.src = src; player.playbackRate = rate; player.preservesPitch = true; player.webkitPreservesPitch = true;
    player.onended = done; player.onerror = done;
    try { await player.play(); return; } catch (e) { console.warn(e); }
  }
  if ("speechSynthesis" in window) {
    const u = new SpeechSynthesisUtterance(text); const v = browserVoice(); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-AU";
    u.rate = 0.95 * rate; u.onend = done; u.onerror = done; speechSynthesis.speak(u);
  } else done();
}

/* ---------- Azure Speech SDK (lazy) ---------- */
let sdkP = null;
function loadSDK() {
  if (window.SpeechSDK) return Promise.resolve(window.SpeechSDK);
  if (sdkP) return sdkP;
  const urls = ["https://cdn.jsdelivr.net/npm/microsoft-cognitiveservices-speech-sdk@1/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js", "https://aka.ms/csspeech/jsbrowserpackageraw"];
  sdkP = new Promise((res, rej) => {
    const tryN = i => { if (i >= urls.length) { sdkP = null; return rej(new Error("Could not load the Azure Speech SDK")); }
      const s = document.createElement("script"); s.src = urls[i]; s.onload = () => window.SpeechSDK ? res(window.SpeechSDK) : tryN(i + 1); s.onerror = () => tryN(i + 1); document.head.append(s); };
    tryN(0);
  });
  return sdkP;
}
export function warmSDK() { if (hasAzure()) loadSDK().catch(() => {}); }

let active = null; // current recogniser, so a second tap can stop it
export function cancelListening() { if (active) { try { active.stop(); } catch (e) {} } }
export const isListening = () => !!active;

// Scripted pronunciation assessment of one reference sentence. Resolves with scores and per word detail.
export async function assess(ref, { onState } = {}) {
  ref = plain(ref);
  if (!hasAzure()) return fallbackAssess(ref, onState);
  const sdk = await loadSDK();
  const sc = sdk.SpeechConfig.fromSubscription(S.azureKey, S.region);
  sc.speechRecognitionLanguage = "en-AU";
  sc.setProperty(sdk.PropertyId.SpeechServiceConnection_EndSilenceTimeoutMs, "1200");
  const ac = sdk.AudioConfig.fromDefaultMicrophoneInput();
  const pa = new sdk.PronunciationAssessmentConfig(ref, sdk.PronunciationAssessmentGradingSystem.HundredMark, sdk.PronunciationAssessmentGranularity.Phoneme, true);
  const rec = new sdk.SpeechRecognizer(sc, ac); pa.applyTo(rec);
  onState && onState("listening");
  return new Promise((resolve, reject) => {
    let closed = false; const close = () => { if (!closed) { closed = true; active = null; try { rec.close(); } catch (e) {} } };
    active = { stop: () => { close(); resolve({ cancelled: true }); } };
    const guard = setTimeout(() => { close(); resolve({ cancelled: true, timeout: true }); }, 25000);
    rec.recognizeOnceAsync(result => {
      clearTimeout(guard);
      try {
        if (result.reason !== sdk.ResultReason.RecognizedSpeech) { close(); return resolve({ nomatch: true, reason: result.errorDetails || "I didn't catch anything." }); }
        const j = JSON.parse(result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult));
        const nb = j.NBest && j.NBest[0] || {}; const pa2 = nb.PronunciationAssessment || nb;
        const words = (nb.Words || []).filter(w => (w.PronunciationAssessment || {}).ErrorType !== "Insertion").map(w => ({
          w: w.Word, acc: Math.round((w.PronunciationAssessment || w).AccuracyScore ?? 0), err: (w.PronunciationAssessment || {}).ErrorType || "None",
          phonemes: (w.Phonemes || []).map(p => ({ p: p.Phoneme, acc: Math.round((p.PronunciationAssessment || p).AccuracyScore ?? 0) }))
        }));
        close();
        resolve({ ref, text: result.text, pron: Math.round(pa2.PronScore ?? 0), acc: Math.round(pa2.AccuracyScore ?? 0), flu: Math.round(pa2.FluencyScore ?? 0), comp: Math.round(pa2.CompletenessScore ?? 0), words, azure: true });
      } catch (e) { close(); reject(e); }
    }, err => { clearTimeout(guard); close(); reject(new Error(String(err))); });
  });
}

// Free speech transcription (role-plays). Call stop() on the returned handle to finish.
export async function transcribe({ onPartial, onState } = {}) {
  if (!hasAzure()) return fallbackTranscribe({ onPartial, onState });
  const sdk = await loadSDK();
  const sc = sdk.SpeechConfig.fromSubscription(S.azureKey, S.region); sc.speechRecognitionLanguage = "en-AU";
  const rec = new sdk.SpeechRecognizer(sc, sdk.AudioConfig.fromDefaultMicrophoneInput());
  let text = "";
  rec.recognizing = (_, e) => onPartial && onPartial((text + " " + e.result.text).trim(), true);
  rec.recognized = (_, e) => { if (e.result.reason === sdk.ResultReason.RecognizedSpeech) { text = (text + " " + e.result.text).trim(); onPartial && onPartial(text, false); } };
  let resolveDone; const done = new Promise(r => resolveDone = r);
  const finish = () => rec.stopContinuousRecognitionAsync(() => { try { rec.close(); } catch (e) {} active = null; resolveDone(text); }, () => { active = null; resolveDone(text); });
  rec.canceled = (_, e) => { if (e.errorDetails) toast("Azure: " + e.errorDetails.slice(0, 80)); finish(); };
  await new Promise((res, rej) => rec.startContinuousRecognitionAsync(res, e => rej(new Error(String(e)))));
  onState && onState("listening");
  active = { stop: finish };
  const guard = setTimeout(finish, 120000);
  return { stop: finish, done: done.then(t => { clearTimeout(guard); return t; }) };
}

/* ---------- browser fallback (no Azure key) ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => hasAzure() || !!SR;
function fallbackTranscribe({ onPartial, onState, once = false }) {
  if (!SR) return Promise.reject(new Error("Speech recognition isn't available here. Add your Azure key in Settings."));
  const r = new SR(); r.lang = "en-AU"; r.continuous = !once; r.interimResults = true;
  let text = ""; let resolveDone; const done = new Promise(res => resolveDone = res);
  r.onresult = e => { let fin = "", tmp = ""; for (const x of e.results) (x.isFinal ? (fin += x[0].transcript + " ") : (tmp += x[0].transcript)); text = fin.trim(); onPartial && onPartial((fin + tmp).trim(), !!tmp); };
  r.onend = () => { active = null; resolveDone(text); }; r.onerror = () => {};
  r.start(); onState && onState("listening");
  active = { stop: () => r.stop() };
  return Promise.resolve({ stop: () => r.stop(), done });
}
async function fallbackAssess(ref, onState) {
  const h = await fallbackTranscribe({ onState, once: true });
  const t = setTimeout(() => h.stop(), 12000);
  const said = await h.done; clearTimeout(t);
  if (!said) return { nomatch: true, reason: "I didn't catch anything." };
  const { compare } = await import("./util.js");
  const c = compare(ref, said);
  return { ref, text: said, pron: c.score, acc: c.score, flu: null, comp: null, words: c.words.map(w => ({ w: w.w, acc: w.ok === 2 ? 95 : w.ok ? 60 : 20, err: w.ok ? "None" : "Omission", phonemes: [] })), azure: false };
}
