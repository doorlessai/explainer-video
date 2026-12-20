#!/usr/bin/env node
/**
 * explainer-video · core/scripts/generate-video.mjs
 * End-to-end topic-to-video orchestrator (zero external LLM API).
 *
 * Pipeline:
 *   1. research-topic   → crawl Reddit / Google Trends / YouTube for the topic (best-effort, graceful fallbacks)
 *   2. generate-script  → inbuilt rule-based 6-act script (narration + captions + events)
 *   3. render           → buildCompleteFilm on cinematic-explainer with ?topic=&?script= (QA + TTS + audio + MP4)
 *
 * No external LLM API is used at any step. YouTube auto-posting is NOT included
 * by default because it requires OAuth 2.0 user consent (see YOUTUBE_UPLOAD.md).
 *
 * Usage:
 *   node core/scripts/generate-video.mjs "quantum computing" --out out/quantum.mp4 --aspect 16:9
 *   node core/scripts/generate-video.mjs "quantum computing" --aspect both
 *   node core/scripts/generate-video.mjs "my topic" --script "Your full narration text here..." --out out/my.mp4
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCompleteFilm } from "../build-film.mjs";
import { researchTopic } from "./research-topic.mjs";
import { generateScript, generateScriptLLM } from "./generate-script.mjs";
import { uploadVideo } from "./youtube-upload.mjs";

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

function sanitizeSlug(str) {
  return String(str || "video")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/, "") || "video";
}

/*----------------------------------------------------------------------
  Build a 6-act script object from a user-supplied narration text.
  Splits the text into sentences and distributes them across 6 acts.
----------------------------------------------------------------------*/
function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildScriptFromText(topic, text, { actSeconds = 4 } = {}) {
  const topicCap = topic.charAt(0).toUpperCase() + topic.slice(1);
  const sentences = splitSentences(text);
  if (sentences.length === 0) sentences.push(`${topicCap} is worth your attention.`);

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
    keywords: [topic.toLowerCase()],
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
    research: null,
    generatedAt: new Date().toISOString(),
    manualScript: true,
  };
}

export async function generateVideo(topic, { aspect = "16:9", outMp4 = null, skipQa = false, withVoice = true, useLlm = false, upload = false, uploadTitle = null, uploadDescription = null, uploadTags = [], uploadPrivacy = "private", script: manualScript = null } = {}) {
  if (!topic || !topic.trim()) {
    throw new Error("generate-video: a topic is required (e.g. 'quantum computing')");
  }
  topic = topic.trim();

  let script;
  let research = null;

  if (manualScript) {
    // Manual script provided: skip research + generation, use text directly.
    console.log(`  ◆ Using manual script (${manualScript.split(/\s+/).length} words) ...`);
    script = buildScriptFromText(topic, manualScript);
    console.log(`     ${script.duration}s · ${script.acts.length} acts · ${script.captions.length} captions`);
  } else {
    // Step 1: research (Reddit + Trends + YouTube, best-effort).
    console.log(`  ◆ Researching "${topic}" ...`);
    research = await researchTopic(topic);
    console.log(`     ${research.summary}`);

    // Step 2: script generation (local HF LLM or rule-based fallback).
    console.log(`  ◆ Generating script (6 acts) ${useLlm ? "(local HF LLM)" : "(rule-based)"} ...`);
    script = useLlm
      ? await generateScriptLLM(topic, { keywords: research.keywords, research })
      : generateScript(topic, { keywords: research.keywords, research });
    console.log(`     ${script.duration}s · ${script.acts.length} acts · ${script.captions.length} captions`);
  }

  // Step 3: render via cinematic-explainer topic-parametric scene.
  const style = "cinematic-explainer";
  const scriptB64 = Buffer.from(JSON.stringify(script)).toString("base64");
  const target = `${style}?topic=${encodeURIComponent(script.topic)}&script=${encodeURIComponent(scriptB64)}`;

  const out = outMp4 || path.resolve(REPO_ROOT, "out", `${sanitizeSlug(script.topic)}-${aspect.replace(":", "x")}.mp4`);
  fs.mkdirSync(path.dirname(out), { recursive: true });

  console.log(`  ◆ Rendering ${style} (${aspect}) -> ${out}`);
  const result = await buildCompleteFilm({
    target,
    aspect,
    fps: 30,
    outMp4: out,
    withVoice,
    skipQa,
  });
  console.log(`  ✓ Saved ${result.outMp4} (${result.duration}s, ${result.aspect})`);

  // Step 4: optional YouTube auto-post.
  let uploadResult = null;
  if (upload) {
    console.log(`  ◆ Uploading to YouTube ...`);
    try {
      uploadResult = await uploadVideo(out, {
        title: uploadTitle || `${script.topic} — Explainer Video`,
        description: uploadDescription || `${script.summary}\n\nGenerated by explainer-video (https://github.com/doorlessai/explainer-video)`,
        tags: uploadTags,
        privacyStatus: uploadPrivacy,
      });
      console.log(`  ✓ Uploaded: https://youtube.com/watch?v=${uploadResult.id}`);
    } catch (e) {
      console.error(`  ✗ YouTube upload failed: ${e.message}`);
    }
  }

  return { research, script, result, upload: uploadResult };
}

/*----------------------------------------------------------------------
  CLI wrapper.
----------------------------------------------------------------------*/
const isMain = process.argv[1] && path.basename(process.argv[1]) === "generate-video.mjs";
if (isMain) {
  const args = process.argv.slice(2);
  const topic = args.find((a) => !a.startsWith("-"));
  const getOpt = (f, d = null) => {
    const i = args.indexOf(f);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : d;
  };
  const aspect = getOpt("--aspect", "16:9");
  const outMp4 = getOpt("--out", null);
  const noVoice = args.includes("--no-voice") || args.includes("--silent");
  const skipQa = args.includes("--skip-qa");
  const useLlm = args.includes("--use-llm");
  const doUpload = args.includes("--upload");
  const uploadTitle = getOpt("--upload-title", null);
  const uploadDescription = getOpt("--upload-description", null);
  const uploadTagsFlag = getOpt("--upload-tags", "");
  const uploadTags = uploadTagsFlag ? uploadTagsFlag.split(",").map((t) => t.trim()).filter(Boolean) : [];
  const uploadPrivacy = getOpt("--upload-privacy", "private");

  // Manual script: from --script flag or --script-file path.
  let manualScript = getOpt("--script", null);
  const scriptFile = getOpt("--script-file", null);
  if (scriptFile && !manualScript) {
    try {
      manualScript = fs.readFileSync(scriptFile, "utf-8");
    } catch (e) {
      console.error(`Could not read script file: ${e.message}`);
      process.exit(1);
    }
  }

  generateVideo(topic || "explainer topic", { aspect, outMp4, skipQa, withVoice: !noVoice, useLlm, upload: doUpload, uploadTitle, uploadDescription, uploadTags, uploadPrivacy, script: manualScript })
    .then(() => process.exit(0))
    .catch((e) => {
      console.error("generate-video error:", e.message);
      process.exit(1);
    });
}
