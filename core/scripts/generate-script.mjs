#!/usr/bin/env node
/**
 * explainer-video · core/scripts/generate-script.mjs
 * Inbuilt, zero-API-key script generator ("inbuilt LLM").
 *
 * Produces a deterministic 6-act explainer script (narration + captions) from a
 * topic and optional research data. Fully rule-based / template-driven: no
 * external LLM API, no network, no API keys. Output depends only on `topic`
 * (seeded RNG) so the same topic always yields the same script.
 *
 * Act structure (cinematic explainer):
 *   1 Hook        — why this topic matters right now
 *   2 What it is  — plain-language definition
 *   3 How it works — the mechanism / process
 *   4 Why it matters — stakes & impact
 *   5 The proof   — evidence / real-world example
 *   6 Takeaway    — one-sentence memorizable conclusion
 *
 * Usage:
 *   node core/scripts/generate-script.mjs "artificial intelligence" --keywords ai,machine learning --research research.json
 */

import fs from "node:fs";
import path from "node:path";
import { createRng } from "../runtime/motion.js";
import { generateText } from "../llm/local-llm.mjs";

/*----------------------------------------------------------------------
  Deterministic string -> number seed (stable across runs/platforms).
----------------------------------------------------------------------*/
function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/*----------------------------------------------------------------------
  Template banks (each act: several templates, chosen deterministically).
----------------------------------------------------------------------*/
const TEMPLATES = {
  hook: [
    "Is {topic} worth your attention? By the end of this video you'll know exactly what it is and why it's showing up everywhere.",
    "You've heard the word {topic}. But what does it actually mean — and why should you care?",
    "{topic} is everywhere right now. Let's cut through the hype and look at what's real.",
    "There's a quiet shift happening around {topic}. Here's the plain-English version.",
  ],
  whatItIs: [
    "{topic} is, at its core, {def}.",
    "Put simply, {topic} means {def}.",
    "Think of {topic} as {def}.",
    "In plain terms, {topic} is {def}.",
  ],
  howItWorks: [
    "Here's how it works: {mech}.",
    "The mechanism behind {topic} comes down to {mech}.",
    "Step by step: {mech}.",
    "It works like this — {mech}.",
  ],
  whyItMatters: [
    "Why does this matter? Because {impact}.",
    "The stakes are simple: {impact}.",
    "That's why {topic} changes the outcome: {impact}.",
    "It matters because {impact}.",
  ],
  proof: [
    "The proof is in the results: {evidence}.",
    "We see this play out in: {evidence}.",
    "Real-world evidence: {evidence}.",
    "Look at {evidence} — that's {topic} in action.",
  ],
  takeaway: [
    "Remember: {takeaway}.",
    "The takeaway: {takeaway}.",
    "One thing to remember: {takeaway}.",
    "Bottom line: {takeaway}.",
  ],
};

/*----------------------------------------------------------------------
  Fill templates using topic + research keywords. Deterministic via rng.
----------------------------------------------------------------------*/
function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

function sentenceCase(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function generateScript(topic, { keywords = [], research = null, actSeconds = 4 } = {}) {
  const rng = createRng(hashSeed(topic));
  const topicLower = String(topic || "this topic").trim();
  const topicCap = sentenceCase(topicLower);
  const kw = Array.isArray(keywords) ? keywords.filter(Boolean) : [];
  const primaryKw = kw.length ? kw[0] : topicLower;

  // Derive plain-language definition, mechanism, impact, evidence from keywords.
  const def = pick(
    [
      `a set of ideas and tools around ${primaryKw}`,
      `a field built on ${kw.slice(0, 2).join(" and ") || primaryKw}`,
      `a way of thinking about ${primaryKw} that anyone can apply`,
      `a fast-moving area centered on ${primaryKw}`,
    ],
    rng
  );
  const mech = pick(
    [
      `inputs are turned into outputs through clear, repeatable steps`,
      `ideas are tested, refined, and put into practice`,
      `systems work together to produce a reliable result`,
      `information flows through a loop of observation, action, and feedback`,
    ],
    rng
  );
  const impact = pick(
    [
      `it shapes how we make decisions every day`,
      `it affects outcomes you can actually measure`,
      `it opens doors that were closed just a few years ago`,
      `it changes what's possible for individuals and teams`,
    ],
    rng
  );
  const evidence = pick(
    [
      `growing adoption across industries`,
      `measurable results in real-world use`,
      `a clear before-and-after in early case studies`,
      `teams shipping faster and with fewer errors`,
    ],
    rng
  );
  const takeaway = pick(
    [
      `${topicCap} isn't magic — it's a tool, and you can start using it today.`,
      `The best way to understand ${topicCap} is to try it on a small, real problem.`,
      `${topicCap} rewards curiosity more than expertise. Start small, stay consistent.`,
      `If you take one thing away: ${topicCap} is worth paying attention to.`,
    ],
    rng
  );

  const acts = [
    {
      id: "hook",
      title: "Hook",
      narration: pick(TEMPLATES.hook, rng).replace("{topic}", topicCap),
    },
    {
      id: "what-it-is",
      title: "What it is",
      narration: pick(TEMPLATES.whatItIs, rng).replace("{topic}", topicCap).replace("{def}", def),
    },
    {
      id: "how-it-works",
      title: "How it works",
      narration: pick(TEMPLATES.howItWorks, rng).replace("{topic}", topicCap).replace("{mech}", mech),
    },
    {
      id: "why-it-matters",
      title: "Why it matters",
      narration: pick(TEMPLATES.whyItMatters, rng).replace("{topic}", topicCap).replace("{impact}", impact),
    },
    {
      id: "proof",
      title: "The proof",
      narration: pick(TEMPLATES.proof, rng).replace("{topic}", topicCap).replace("{evidence}", evidence),
    },
    {
      id: "takeaway",
      title: "Takeaway",
      narration: pick(TEMPLATES.takeaway, rng).replace("{topic}", topicCap).replace("{takeaway}", takeaway),
    },
  ];

  const duration = actSeconds * acts.length;
  const captions = acts.map((a, i) => ({
    start: i * actSeconds + 0.3,
    end: (i + 1) * actSeconds - 0.3,
    text: a.narration,
  }));

  const narration = acts.map((a) => a.narration).join(" ");
  const summary = `${topicCap} — ${acts[0].narration.split(". ")[0]}. ${acts[acts.length - 1].narration}.`;

  return {
    topic: topicCap,
    keywords: kw,
    duration,
    actSeconds,
    narration,
    summary,
    acts,
    captions,
    events: [
      [0.15, "sub_drop"],
      [1.0, "whoosh"],
      [actSeconds + 0.2, "chime"],
      [actSeconds * 2 + 0.2, "pop"],
      [actSeconds * 3 + 0.2, "riser"],
      [actSeconds * 4 + 0.2, "click"],
      [actSeconds * 5 + 0.2, "chime"],
      [duration - 0.3, "sub_drop"],
    ].map(([t, sfx]) => ({ t, sfx })),
    research,
    generatedAt: new Date().toISOString(),
  };
}

/*----------------------------------------------------------------------
  LLM-based script generation (local Hugging Face model, zero API cost).
  Falls back to the deterministic rule-based generator if the model is
  unavailable or its output cannot be parsed.
----------------------------------------------------------------------*/

function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function generateScriptLLM(topic, { keywords = [], research = null, actSeconds = 4 } = {}) {
  const topicCap = sentenceCase(String(topic || "this topic").trim());
  const kw = Array.isArray(keywords) ? keywords.filter(Boolean) : [];
  const kwStr = kw.length ? kw.join(", ") : "none";

  // Completion-style prompt: the base LM continues from a partial script.
  const prompt = `Explainer video script about ${topicCap}. Keywords: ${kwStr}.

The topic ${topicCap} matters because`;

  const llmText = await generateText(prompt, { maxNewTokens: 300, temperature: 0.8 });
  if (!llmText) {
    return generateScript(topic, { keywords, research, actSeconds, useLlm: false });
  }

  // The model returns prompt + continuation. Strip the prompt prefix.
  let body = llmText;
  if (body.startsWith(prompt)) body = body.slice(prompt.length);
  body = body.trim();

  const sentences = splitSentences(body);
  if (sentences.length < 3) {
    return generateScript(topic, { keywords, research, actSeconds, useLlm: false });
  }

  // Distribute sentences across 6 acts deterministically.
  const actTitles = [
    { id: "hook", title: "Hook" },
    { id: "what-it-is", title: "What it is" },
    { id: "how-it-works", title: "How it works" },
    { id: "why-it-matters", title: "Why it matters" },
    { id: "proof", title: "The proof" },
    { id: "takeaway", title: "Takeaway" },
  ];

  const acts = actTitles.map((act, i) => {
    const start = Math.floor((i * sentences.length) / 6);
    const end = Math.floor(((i + 1) * sentences.length) / 6);
    const actSentences = sentences.slice(start, end).filter(Boolean);
    const narration = actSentences.length ? actSentences.join(" ") : `${topicCap} is worth your attention.`;
    return { id: act.id, title: act.title, narration };
  });

  const duration = actSeconds * acts.length;
  const captions = acts.map((a, i) => ({
    start: i * actSeconds + 0.3,
    end: (i + 1) * actSeconds - 0.3,
    text: a.narration,
  }));

  const narration = acts.map((a) => a.narration).join(" ");
  const summary = `${topicCap} — ${acts[0].narration}. ${acts[acts.length - 1].narration}.`;

  return {
    topic: topicCap,
    keywords: kw,
    duration,
    actSeconds,
    narration,
    summary,
    acts,
    captions,
    events: [
      [0.15, "sub_drop"],
      [1.0, "whoosh"],
      [actSeconds + 0.2, "chime"],
      [actSeconds * 2 + 0.2, "pop"],
      [actSeconds * 3 + 0.2, "riser"],
      [actSeconds * 4 + 0.2, "click"],
      [actSeconds * 5 + 0.2, "chime"],
      [duration - 0.3, "sub_drop"],
    ].map(([t, sfx]) => ({ t, sfx })),
    research,
    generatedAt: new Date().toISOString(),
    llmGenerated: true,
  };
}

/*----------------------------------------------------------------------
  CLI wrapper.
----------------------------------------------------------------------*/
const isMain = process.argv[1] && path.basename(process.argv[1]) === "generate-script.mjs";
if (isMain) {
  const args = process.argv.slice(2);
  const topic = args.find((a) => !a.startsWith("-"));
  const kwFlag = args.find((a) => a.startsWith("--keywords="));
  const keywords = kwFlag ? kwFlag.split("=")[1].split(",").map((s) => s.trim()).filter(Boolean) : [];
  let research = null;
  const resFlag = args.find((a) => a.startsWith("--research="));
  if (resFlag) {
    try {
      research = JSON.parse(fs.readFileSync(resFlag.split("=")[1], "utf-8"));
    } catch (e) {
      console.error("Could not read research file:", e.message);
    }
  }
  const useLlm = args.includes("--use-llm");
  if (useLlm) {
    const script = await generateScriptLLM(topic || "explainer topic", { keywords, research });
    console.log(JSON.stringify(script, null, 2));
  } else {
    const script = generateScript(topic || "explainer topic", { keywords, research });
    console.log(JSON.stringify(script, null, 2));
  }
}
