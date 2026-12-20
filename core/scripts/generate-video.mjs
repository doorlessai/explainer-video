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
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCompleteFilm } from "../build-film.mjs";
import { researchTopic } from "./research-topic.mjs";
import { generateScript } from "./generate-script.mjs";

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

function sanitizeSlug(str) {
  return String(str || "video")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/, "") || "video";
}

export async function generateVideo(topic, { aspect = "16:9", outMp4 = null, skipQa = false, withVoice = true } = {}) {
  if (!topic || !topic.trim()) {
    throw new Error("generate-video: a topic is required (e.g. 'quantum computing')");
  }
  topic = topic.trim();

  // Step 1: research (Reddit + Trends + YouTube, best-effort).
  console.log(`  ◆ Researching "${topic}" ...`);
  const research = await researchTopic(topic);
  console.log(`     ${research.summary}`);

  // Step 2: inbuilt script generation (no LLM API).
  console.log(`  ◆ Generating script (6 acts) ...`);
  const script = generateScript(topic, { keywords: research.keywords, research });
  console.log(`     ${script.duration}s · ${script.acts.length} acts · ${script.captions.length} captions`);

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
  return { research, script, result };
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

  generateVideo(topic || "explainer topic", { aspect, outMp4, skipQa, withVoice: !noVoice })
    .then(() => process.exit(0))
    .catch((e) => {
      console.error("generate-video error:", e.message);
      process.exit(1);
    });
}
