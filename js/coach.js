// AI coach through Azure OpenAI. Endpoint, key and deployment live only in this device's settings.
import { S } from "./store.js";
import { el } from "./util.js";

export const hasCoach = () => !!(S.aoaiEndpoint && S.aoaiKey && S.aoaiDeploy);

const SYS = "You are an English speaking coach for Jordan, a Colombian project manager with advanced English. He works for a marine construction contractor in Townsville, Australia (piling from barges, precast, steel fabrication, contracts). Be direct, warm and brief. Use Australian English and spelling. Write plain text only: no markdown, no asterisks, no hashes, no bullet symbols.";

export async function ask(user, system = SYS) {
  const base = S.aoaiEndpoint.trim().replace(/\/+$/, "").replace(/\/openai.*$/, "");
  const dep = S.aoaiDeploy.trim(), key = S.aoaiKey.trim();
  const messages = [{ role: "system", content: system }, { role: "user", content: user }];
  // Newer Azure "v1" API first (needed by gpt-5 family); then the classic deployments route.
  const tries = [
    [base + "/openai/v1/chat/completions", { model: dep, messages, reasoning_effort: "low" }],
    [base + "/openai/v1/chat/completions", { model: dep, messages }],
    [base + "/openai/deployments/" + encodeURIComponent(dep) + "/chat/completions?api-version=2025-04-01-preview", { messages }],
    [base + "/openai/deployments/" + encodeURIComponent(dep) + "/chat/completions?api-version=2024-10-21", { messages }]
  ];
  let last = null;
  for (const [url, body] of tries) {
    let r;
    try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "api-key": key }, body: JSON.stringify(body) }); }
    catch (e) { last = new Error("couldn't reach Azure (check the endpoint)"); continue; }
    if (r.ok) {
      const j = await r.json();
      return ((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "").replace(/\*\*|^#+\s*/gm, "").trim();
    }
    const t = await r.text().catch(() => "");
    if (r.status === 401 || r.status === 403) throw new Error("the key is wrong");
    if (r.status === 429) throw new Error("too many requests, try again in a minute");
    last = new Error(r.status === 404 ? "the endpoint or the deployment name is wrong" : "Azure answered " + r.status + " " + t.slice(0, 140));
  }
  throw last || new Error("no answer");
}

export function roleplayPrompt(sc, answer) {
  return "Situation at work: " + sc.s + "\n\nMy spoken answer (speech to text, so ignore punctuation and capitals; odd words may be transcription errors):\n\"" + answer.slice(0, 1200) + "\"\n\nReference answer: " + sc.pro +
    "\n\nReply in under 170 words, using exactly these four labels, each on its own line:\nWhat worked: one sentence.\nFix: up to 3 lines, each as: you said → better (reason in a few words). If nothing needs fixing, write: Nothing major.\nPro: my answer rewritten for a professional register, keeping my content.\nSite talk: my answer rewritten as relaxed Australian site talk.";
}
export function sentencePrompt(text) {
  return "I want to say this at work: \"" + text.slice(0, 600) + "\"\n\nReply in under 120 words, using exactly these labels, each on its own line:\nVerdict: Natural, OK or Needs work, plus a few words.\nBetter: the most natural Australian workplace version.\nWhy: one short sentence.\nSite talk: a relaxed version for the crew.";
}

const LABELS = /^(What worked|Fix|Pro|Site talk|Verdict|Better|Why):\s*/i;
export function render(text) {
  return el("div", { class: "coach" }, text.split(/\n+/).filter(l => l.trim()).map(l => {
    const m = l.match(LABELS);
    return m ? el("p", null, el("b", null, m[1] + ": "), l.slice(m[0].length)) : el("p", { class: l.trim().startsWith("you said") || l.includes("→") ? "fixl" : "" }, l.replace(/^[-•]\s*/, ""));
  }));
}

export async function runCoach(box, prompt, btn) {
  const label = btn.textContent; btn.disabled = true; btn.textContent = "Thinking…";
  box.replaceChildren(el("div", { class: "coach muted" }, "The coach is reading your answer…"));
  try { box.replaceChildren(render(await ask(prompt))); return true; }
  catch (e) { box.replaceChildren(el("p", { class: "note" }, "Coach unavailable: " + e.message + ". Check Me → AI coach.")); return false; }
  finally { btn.disabled = false; btn.textContent = label; }
}
