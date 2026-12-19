// Generates one MP3 per spoken line with Azure TTS (en-AU Natasha) and writes audio/manifest.json.
// Runs in the GitHub Action. Locally: AZURE_SPEECH_KEY=... AZURE_SPEECH_REGION=australiaeast node tools/gen-audio.mjs [--dry]
// plain() and the id must stay identical to js/util.js.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VOICE = "en-AU-NatashaNeural";
const SPOKEN = new Set(["t", "ex", "pro", "site", "s", "a", "b", "ca", "cb", "noun", "verb", "say", "p", "speak"]);
const EXTRA = ["G'day! Natasha here. Your Azure key is working."];
const DRY = process.argv.includes("--dry");

const plain = s => String(s || "").replace(/[\[\]]/g, "").replace(/\s+/g, " ").trim();
function fnv(str) { const b = new TextEncoder().encode(str); let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); }
const idOf = t => fnv(VOICE + "|" + plain(t));

// collect every spoken string
const texts = new Map();
function walk(v, key) {
  if (Array.isArray(v)) v.forEach(x => walk(x, key));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  else if (typeof v === "string" && SPOKEN.has(key)) { const p = plain(v); if (p) texts.set(idOf(p), p); }
}
const cdir = join(ROOT, "courses");
for (const f of readdirSync(cdir).filter(f => f.endsWith(".json") && f !== "index.json")) {
  const j = JSON.parse(readFileSync(join(cdir, f), "utf8"));
  // in course files, module/ set "title" etc. are not spoken; only the keys above
  walk(j.modules || j.sets || j, "");
}
EXTRA.forEach(t => texts.set(idOf(t), plain(t)));

const adir = join(ROOT, "audio"); if (!existsSync(adir)) mkdirSync(adir);
const todo = [...texts].filter(([id]) => !existsSync(join(adir, id + ".mp3")));
const chars = todo.reduce((a, [, t]) => a + t.length, 0);
console.log(`Lines: ${texts.size} · already generated: ${texts.size - todo.length} · to generate: ${todo.length} (${chars} characters)`);

const KEY = process.env.AZURE_SPEECH_KEY, REGION = process.env.AZURE_SPEECH_REGION || "australiaeast";
if (!DRY && todo.length && !KEY) console.log("No AZURE_SPEECH_KEY set: skipping generation. The app will use live TTS or the device voice.");
else if (!DRY && todo.length) {
  const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function one(id, text) {
    for (let attempt = 1; attempt <= 5; attempt++) {
      const r = await fetch(`https://${REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
        method: "POST",
        headers: { "Ocp-Apim-Subscription-Key": KEY, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "english-lab" },
        body: `<speak version='1.0' xml:lang='en-AU'><voice name='${VOICE}'>${esc(text)}</voice></speak>`
      });
      if (r.ok) { writeFileSync(join(adir, id + ".mp3"), Buffer.from(await r.arrayBuffer())); return; }
      if (r.status === 429 || r.status >= 500) { await sleep(1500 * attempt); continue; }
      throw new Error(`TTS ${r.status} for "${text.slice(0, 60)}": ${await r.text()}`);
    }
    throw new Error(`TTS kept failing for "${text.slice(0, 60)}"`);
  }
  let done = 0, failed = 0; const queue = todo.slice();
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) { const [id, t] = queue.shift(); try { await one(id, t); done++; if (done % 50 === 0) console.log(`  ${done}/${todo.length}`); } catch (e) { failed++; console.error(e.message); } }
  }));
  console.log(`Generated ${done}, failed ${failed}.`);
}

const files = readdirSync(adir).filter(f => f.endsWith(".mp3")).map(f => f.slice(0, -4)).filter(id => texts.has(id)).sort();
writeFileSync(join(adir, "manifest.json"), JSON.stringify({ voice: VOICE, files }) + "\n");
console.log(`manifest.json: ${files.length} files`);
