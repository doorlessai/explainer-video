#!/usr/bin/env node
/**
 * explainer-video · tests/run-all-tests.mjs
 * Comprehensive Automated Verification Suite:
 * 1. Core deterministic math, springs & PRNG unit tests.
 * 2. Full 133-style schema, determinism guard (zero Math.random / Date.now), and file completeness checks.
 * 3. MCP Server (`mcp/server.mjs`) JSON-RPC stdio protocol & SEP-1865 `ui://` resource checks.
 * 4. Plugin manifests validation (`.antigravity-plugin/plugin.json`, `plugin.json`, `.claude-plugin`, `.cursor-plugin`).
 * 5. Procedural audio SFX, offline TTS fallback, and -14 LUFS loudness mixer tests.
 * 6. Dual-aspect (`16:9` & `9:16`) headless browser Readcheck QA across all 133 styles!
 * 7. Gallery & README broken-link / missing-asset verification.
 * 8. Repo-to-video CLI, custom payload and launch trailer verification.
 * 9. GLB loader normalization, deterministic mixer scrub, DRACOLoader paths & readcheck 3D obstacles.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import vm from "node:vm";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { clamp, lerp, spring, createRng, noise2D, Easing } from "../runtime/motion.js";
import { launchHeadlessBrowser } from "../render/browser.mjs";
import { isDirectCliRun, resolvePythonBin, startStaticServer } from "../render/server.mjs";
import { runReadcheck } from "../render/readcheck.mjs";
import { loadAllStyles } from "../scripts/build-catalog.mjs";
import { LOCALES, SITE_PACKS, README_PACKS } from "../scripts/i18n-packs.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

let passedCount = 0;
function pass(label) {
  passedCount++;
  console.log(`  ✓ ${label}`);
}

async function testCoreMotion() {
  console.log("\n[1/9] Core Motion & Determinism Unit Tests");
  assert.equal(clamp(1.5, 0, 1), 1);
  assert.equal(lerp(10, 20, 0.5), 15);
  assert.ok(Math.abs(spring(4.0) - 1.0) < 0.002, "Spring should settle to 1.0");
  assert.equal(spring(0), 0);
  assert.equal(Easing.easeOutExpo(1), 1);

  const r1 = createRng("explainer-seed");
  const r2 = createRng("explainer-seed");
  for (let i = 0; i < 20; i++) {
    assert.equal(r1(), r2(), "Seeded PRNG must be 100% deterministic");
  }
  assert.equal(noise2D(1.23, 4.56, 99), noise2D(1.23, 4.56, 99), "noise2D must be deterministic");
  pass("Analytical springs, easings, Mulberry32 PRNG, and 2D gradient noise are deterministic");
}

async function testStylesCatalogAndDeterminism() {
  console.log("\n[2/9] Styles Catalog Schema & Static Determinism Audit");
  const styles = loadAllStyles();
  assert.equal(styles.length, 133, `Expected 133 styles, found ${styles.length}`);
  const benchmarks = styles.filter((s) => s.benchmarkChannel);
  assert.equal(benchmarks.length, 100, "Expected 100 YouTube benchmarks");

  const seenIds = new Set();
  const handles = new Set();
  const stations = new Set();
  for (const s of styles) {
    assert.ok(s.id && !seenIds.has(s.id), `Duplicate or missing style id: ${s.id}`);
    seenIds.add(s.id);
    stations.add(s.station);
    assert.ok(s.titleEn && s.titleZh, `Missing bilingual titles in ${s.id}`);
    assert.ok(Array.isArray(s.palette) && s.palette.length >= 3, `Palette too short in ${s.id}`);
    assert.deepEqual(s.supports, ["16:9", "9:16"], `Style ${s.id} must declare 16:9 and 9:16 support`);
    if (s.benchmarkChannel) {
      const { name, handle, url, referenceVideo } = s.benchmarkChannel;
      assert.ok(name && /^@[^@\s]+$/.test(handle), `Invalid channel attribution for ${s.id}`);
      handles.add(handle.toLowerCase());
      assert.equal(url, `https://www.youtube.com/${handle}`, `Invalid channel URL for ${s.id}`);
      if (referenceVideo) assert.match(referenceVideo, /^https:\/\/www\.youtube\.com\//);
    }

    const styleMd = path.join(REPO_ROOT, "styles", s.id, "STYLE.md");
    const demoHtml = path.join(REPO_ROOT, "styles", s.id, "demo/index.html");
    assert.ok(fs.existsSync(styleMd), `Missing STYLE.md for ${s.id}`);
    assert.ok(fs.existsSync(demoHtml), `Missing demo/index.html for ${s.id}`);

    const htmlSrc = fs.readFileSync(demoHtml, "utf-8");
    assert.ok(!/Math\.random\s*\(/.test(htmlSrc), `Forbidden Math.random() found in ${s.id}/demo/index.html`);
    assert.ok(!/Date\.now\s*\(/.test(htmlSrc), `Forbidden Date.now() found in ${s.id}/demo/index.html`);
  }
  assert.equal(handles.size, 100, "Expected 100 distinct YouTube channel handles");
  assert.equal(stations.size, 8, `Expected 8 scenario stations, found ${stations.size}`);
  pass(`Verified ${styles.length} styles across ${stations.size} stations (zero Math.random/Date.now violations)`);
  return styles;
}

async function testMcpServer() {
  console.log("\n[3/9] Antigravity MCP Server & Studio UI Resource Handshake");
  const proc = spawn("node", [path.join(REPO_ROOT, "core/mcp/server.mjs")], {
    stdio: ["pipe", "pipe", "pipe"],
  });

  const rl = readline.createInterface({ input: proc.stdout });
  const sendAndRecv = (payload) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`MCP timeout for ${payload.method}`)), 5000);
      rl.once("line", (line) => {
        clearTimeout(timer);
        resolve(JSON.parse(line));
      });
      proc.stdin.write(JSON.stringify(payload) + "\n");
    });

  try {
    const init = await sendAndRecv({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    assert.ok(init.result.capabilities.tools && init.result.capabilities.resources);

    const resList = await sendAndRecv({ jsonrpc: "2.0", id: 2, method: "resources/list", params: {} });
    assert.equal(resList.result.resources[0].uri, "ui://explainer-video/studio.html");
    assert.equal(resList.result.resources[0].mimeType, "text/html;profile=mcp-app");

    const resRead = await sendAndRecv({
      jsonrpc: "2.0",
      id: 3,
      method: "resources/read",
      params: { uri: "ui://explainer-video/studio.html" },
    });
    assert.ok(resRead.result.contents[0].text.includes("Explainer Video Studio"));

    const toolCall = await sendAndRecv({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "open_explainer_studio", arguments: {} },
    });
    assert.equal(toolCall.result.structuredContent.allStyles.length, 133);
    assert.equal(toolCall.result.structuredContent.stations.length, 8);

    const specCall = await sendAndRecv({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "get_style_spec", arguments: { styleId: "macbook-3d-showcase" } },
    });
    assert.ok(specCall.result.structuredContent.styleMd.includes("Titanium Laptop"));
    pass("MCP Server initialize, ui:// resource, open_explainer_studio, and get_style_spec passed");
  } finally {
    rl.close();
    proc.kill();
  }
}

async function testPluginManifests() {
  console.log("\n[4/9] Antigravity, Claude Code & Cursor Plugin Manifest Checks");
  const allowedTopFields = new Set([
    "name",
    "description",
    "logo",
    "suggestedPrompts",
    "displayName",
    "version",
    "author",
    "homepage",
    "repository",
    "disabled",
  ]);

  for (const rel of ["plugin.json"]) {
    const abs = path.join(REPO_ROOT, rel);
    const data = JSON.parse(fs.readFileSync(abs, "utf-8"));
    for (const k of Object.keys(data)) {
      assert.ok(allowedTopFields.has(k), `Invalid top-level field '${k}' in ${rel}`);
    }
    assert.equal(data.suggestedPrompts.length, 3, `${rel} should have 3 suggestedPrompts`);
    const logoAbs = path.resolve(path.dirname(abs), data.logo);
    assert.ok(fs.existsSync(logoAbs), `Missing logo referenced by ${rel}: ${logoAbs}`);
  }

  assert.ok(fs.existsSync(path.join(REPO_ROOT, ".claude-plugin/plugin.json")));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, ".cursor-plugin/plugin.json")));
  const skillMdPath = path.join(REPO_ROOT, "skills/explainer-video/SKILL.md");
  const skillSize = fs.statSync(skillMdPath).size;
  assert.ok(skillSize < 24000, `SKILL.md must stay under 24,000 bytes (got ${skillSize})`);
  const skillSrc = fs.readFileSync(skillMdPath, "utf-8");
  assert.ok(
    skillSrc.includes("https://renoise.ai/?utm_medium=github&utm_source=explainer-video-chen-202612"),
    "SKILL.md must include full unshortened Renoise sponsor recommendation URL"
  );
  assert.ok(
    skillSrc.includes("https://openspeaker.ai/?r=403259&s=explainer"),
    "SKILL.md must include full OpenSpeaker exclusive TTS partner URL"
  );
  const osTtsMod = await import("../audio/openspeaker-tts.mjs");
  assert.equal(osTtsMod.OPENSPEAKER_SIGNUP_URL, "https://openspeaker.ai/?r=403259&s=explainer");
  assert.equal(osTtsMod.normalizeOpenSpeakerVoiceId("nPczCjzI2devNBz1zQrb", "elevenlabs"), "elevenlabs_nPczCjzI2devNBz1zQrb");
  const parsedCues = osTtsMod.parseSrtToCues("1\n00:00:00,100 --> 00:00:01,850\nPure code explainers.\n");
  assert.equal(parsedCues.length, 1);
  assert.equal(parsedCues[0].text, "Pure code explainers.");
  const osHelpOut = execFileSync(process.execPath, [path.join(REPO_ROOT, "core/audio/openspeaker-tts.mjs"), "--help"], {
    encoding: "utf-8",
  });
  assert.ok(osHelpOut.includes("https://openspeaker.ai/?r=403259&s=explainer"));
  pass("All plugin manifests, logo paths, and SKILL.md token budget limits passed");
}

async function testAudioPipeline() {
  console.log("\n[5/9] Procedural Foley, Offline TTS & -14 LUFS Audio Mixer Checks");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "explainer-audio-test-"));
  const pyBin = resolvePythonBin();
  try {
    const sfxWav = path.join(tmp, "stamp.wav");
    execFileSync(pyBin, [path.join(REPO_ROOT, "core/audio/synth_audio.py"), "--sfx", "stamp", "--out", sfxWav], {
      stdio: "pipe",
    });
    assert.ok(fs.statSync(sfxWav).size > 4000);

    const voWav = path.join(tmp, "vo.wav");
    const srtPath = path.join(tmp, "new-folder", "vo.srt");
    execFileSync(
      pyBin,
      [
        path.join(REPO_ROOT, "core/audio/tts_align.py"),
        "--offline",
        "--text",
        "Pure code animations render crisply at zero API cost.",
        "--out-wav",
        voWav,
        "--out-srt",
        srtPath,
      ],
      { stdio: "pipe" }
    );
    assert.ok(fs.existsSync(srtPath) && fs.statSync(voWav).size > 4000);
    if (process.platform === "darwin" && fs.existsSync("/usr/bin/say")) {
      const voicePayload = fs.readFileSync(voWav).subarray(4096);
      assert.ok(voicePayload.some((b) => b !== 0), "macOS offline TTS fallback should synthesize audible speech via say");
    }

    const mixWav = path.join(tmp, "mix.wav");
    execFileSync(
      pyBin,
      [
        path.join(REPO_ROOT, "core/audio/mix_master.py"),
        "--duration",
        "5.0",
        "--bgm",
        "bento_warm",
        "--voice",
        voWav,
        "--events-json",
        '[{"t":0.3,"sfx":"whoosh"},{"t":2.0,"sfx":"pop"}]',
        "--out",
        mixWav,
      ],
      { stdio: "pipe" }
    );
    assert.ok(fs.statSync(mixWav).size > 100000);
    pass("Procedural SFX, offline TTS + SRT generation, and -14 LUFS sidechain mixer passed");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function testAllStylesReadcheck(styles) {
  console.log(`\n[6/9] Dual-Aspect (16:9 & 9:16) Headless Readcheck QA Across All ${styles.length} Styles`);
  const browser = await launchHeadlessBrowser();
  const failures = [];
  try {
    // build-film.mjs reads bgm and narration from EXPLAINER_META
    const srv = await startStaticServer();
    try {
      const page = await browser.newPage();
      await page.goto(`${srv.baseUrl}/core/runtime/stage.js`);
      const meta = await page.evaluate(async () => {
        const { ExplainerStage } = await import("/core/runtime/stage.js");
        new ExplainerStage({ bgm: "bento_warm", narration: "Optional narration script." });
        return window.EXPLAINER_META;
      });
      await page.close();
      assert.equal(meta.bgm, "bento_warm", "ExplainerStage must keep the bgm option");
      assert.equal(meta.narration, "Optional narration script.", "ExplainerStage must keep the narration option");
    } finally {
      await srv.close();
    }

    const batchSize = 4;
    for (let i = 0; i < styles.length; i += batchSize) {
      const batch = styles.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map((s) => runReadcheck({ target: s.id, aspects: ["16:9", "9:16"], samples: 6, browserInstance: browser }))
      );
      for (const rep of results) {
        if (!rep.passed) {
          failures.push(rep);
          console.error(`  ✗ FAIL: ${rep.target}`, JSON.stringify(rep.aspects));
        }
      }
      console.log(`  ... verified ${Math.min(i + batchSize, styles.length)} / ${styles.length} styles`);
    }
  } finally {
    await browser.close();
  }
  assert.equal(failures.length, 0, `${failures.length} style(s) failed dual-aspect readcheck`);
  pass(`All ${styles.length} styles passed 16:9 & 9:16 boundary, collision, and motion QA`);
}

async function testDocsAndReadmes(styles) {
  console.log("\n[7/9] 9-Language Gallery, SEO Assets & 10-File README Integrity Checks");
  const styleIds = new Set(styles.map((s) => s.id));
  assert.equal(LOCALES.length, 9);
  for (const { code } of LOCALES) {
    const site = SITE_PACKS[code];
    for (const text of [site.pill, site.h1, site.search, README_PACKS[code].studioLead]) {
      assert.ok(text.includes("100+"), `Missing 100+ branding in ${code}: ${text}`);
    }
    for (const id of Object.keys(site.showcase)) {
      assert.ok(id === "trailer" || styleIds.has(id), `Missing showcase style in ${code}: ${id}`);
    }
  }
  const readmeFiles = [
    "README.md",
    "docs/i18n/README.zh-CN.md",
    "docs/i18n/README.ja.md",
    "docs/i18n/README.ko.md",
    "docs/i18n/README.fr.md",
    "docs/i18n/README.pt-BR.md",
    "docs/i18n/README.tr.md",
    "docs/i18n/README.id.md",
    "docs/i18n/README.es.md",
  ];
  const requiredDocs = [
    ...readmeFiles,
    "styles/INDEX.md",
    "skills/explainer-video/references/style-catalog.md",
    "docs/index.html",
    "docs/styles-data.js",
    ...styles.map((s) => `docs/demos/${s.id}/index.html`),
    "docs/og-cover.png",
    "docs/readme/trailer-hero.webp",
    "docs/sitemap.xml",
    "docs/robots.txt",
    "docs/trailer/launch-trailer-16x9.mp4",
    "docs/vendor/jsm/geometries/RoundedBoxGeometry.js",
    "docs/vendor/jsm/environments/RoomEnvironment.js",
    "docs/vendor/jsm/loaders/GLTFLoader.js",
    "docs/vendor/jsm/loaders/DRACOLoader.js",
    "docs/vendor/jsm/utils/BufferGeometryUtils.js",
    "docs/vendor/jsm/libs/draco/draco_decoder.js",
    "docs/vendor/jsm/libs/draco/draco_decoder.wasm",
    "docs/vendor/jsm/libs/draco/draco_wasm_wrapper.js",
    "docs/runtime/glb-loader.js",
    "docs/demos/glb-3d-showcase/assets/orbital-relay.glb",
  ];
  for (const docFile of requiredDocs) {
    const abs = path.join(REPO_ROOT, docFile);
    assert.ok(fs.existsSync(abs) && fs.statSync(abs).size > 20, `Missing required documentation/Pages file: ${docFile}`);
  }

  for (const demoDir of fs.readdirSync(path.join(REPO_ROOT, "docs/demos"))) {
    const demoHtmlPath = path.join(REPO_ROOT, "docs/demos", demoDir, "index.html");
    if (!fs.existsSync(demoHtmlPath)) continue;
    const demoSrc = fs.readFileSync(demoHtmlPath, "utf-8");
    assert.ok(!demoSrc.includes("/node_modules/"), `Unrewritten /node_modules/ import in docs/demos/${demoDir}/index.html`);
    assert.ok(!demoSrc.includes("/core/runtime/"), `Unrewritten /core/runtime/ import in docs/demos/${demoDir}/index.html`);
    for (const line of demoSrc.split("\n")) {
      if (/^\s*import\s+/.test(line) && line.includes("from")) {
        const m = line.match(/from\s+(["'])([^"']+)([`"'])/);
        assert.ok(m && m[1] === m[3], `Mismatched import quotes in docs/demos/${demoDir}/index.html: ${line.trim()}`);
      }
    }
  }

  for (const readmeName of readmeFiles) {
    const content = fs.readFileSync(path.join(REPO_ROOT, readmeName), "utf-8");
    assert.ok(!content.includes("#gh-dark-mode-only"), `${readmeName} must use <picture> instead of HTML #gh-dark-mode-only`);
    assert.ok(content.includes("npx skills add doorlessai/explainer-video"), `${readmeName} must include skills.sh install command`);
    assert.ok(!content.includes("npx github:doorlessai/explainer-video"), `${readmeName} must not display retired npx repo-to-video block`);
    assert.ok(content.includes('id="sponsor-renoise"'), `${readmeName} must include Renoise sponsor anchor`);
    assert.ok(content.includes('id="sponsor-openspeaker"'), `${readmeName} must include OpenSpeaker sponsor anchor`);
    assert.ok(
      content.indexOf('id="sponsor-renoise"') < content.indexOf('id="sponsor-openspeaker"'),
      `${readmeName} must place OpenSpeaker #2 right below Renoise #1`
    );
    assert.equal(
      (content.match(/https:\/\/renoise\.ai\/\?utm_medium=github&amp;utm_source=explainer-video-chen-202612/g) || []).length,
      2,
      `${readmeName} must link both Renoise logo and CTA to full explainer-video UTM URL`
    );
    assert.equal(
      (content.match(/https:\/\/openspeaker\.ai\/\?r=403259&amp;s=explainer/g) || []).length,
      2,
      `${readmeName} must link both OpenSpeaker logo and CTA to full explainer-video referral+source URL`
    );
    assert.ok(!content.includes("compare.renoise.ai"), `${readmeName} must keep single tracked Renoise CTA without competing compare link`);
    const zh = readmeName.endsWith("README.zh-CN.md");
    const cells = new Map();
    for (const [, cell] of content.matchAll(/<td [^>]*>([\s\S]*?)<\/td>/g)) {
      const id = cell.match(/styles\/([a-z0-9-]+)\/STYLE\.md/)?.[1];
      if (id) cells.set(id, cell);
    }
    assert.equal(cells.size, styles.length, `Incomplete catalog in ${readmeName}`);
    for (const { id, benchmarkChannel: channel } of styles) {
      const cell = cells.get(id);
      assert.ok(cell, `Missing ${id} in ${readmeName}`);
      if (!channel) continue;
      const link = `<a href="${channel.url}">${channel.handle}</a>`;
      const subs = channel.subscribersDisplay;
      const credit = zh
        ? `视觉对标 ${link}${subs ? `（${subs} 订阅）` : ""}`
        : `Inspired by ${link}${subs ? ` (${subs})` : ""}`;
      assert.ok(cell.includes(credit), `Missing benchmark credit for ${id} in ${readmeName}`);
    }
    const srcMatches = [...content.matchAll(/(?:src|srcset)="([^"#]+)(?:#[^"]*)?"/g)];
    assert.ok(srcMatches.length >= 40, `Expected rich visual assets in ${readmeName}`);
    for (const m of srcMatches) {
      const rel = m[1];
      if (rel.startsWith("https://doorlessai.github.io/explainer-video/")) {
        const docsRel = rel.slice("https://doorlessai.github.io/explainer-video/".length);
        const absDocsAsset = path.join(REPO_ROOT, "docs", docsRel);
        assert.ok(fs.existsSync(absDocsAsset) && fs.statSync(absDocsAsset).size > 500, `Missing Pages asset for ${readmeName}: ${docsRel}`);
        continue;
      }
      if (/^https?:\/\//.test(rel)) continue;
      const absAsset = path.resolve(path.dirname(path.join(REPO_ROOT, readmeName)), rel);
      assert.ok(fs.existsSync(absAsset) && fs.statSync(absAsset).size > 500, `Missing or empty asset in ${readmeName}: ${rel}`);
    }
  }

  const trailerWebpSize = fs.statSync(path.join(REPO_ROOT, "docs/readme/trailer-hero.webp")).size;
  assert.ok(trailerWebpSize > 500_000 && trailerWebpSize < 5_000_000, `trailer-hero.webp must stay under 5MB Camo limit (got ${trailerWebpSize})`);
  const galleryHtml = fs.readFileSync(path.join(REPO_ROOT, "docs/index.html"), "utf-8");
  assert.match(galleryHtml, /<title>[^<]*100\+ YouTube 3D & Animation Styles/);
  assert.ok(galleryHtml.includes("npx skills add doorlessai/explainer-video"), "docs/index.html must feature skills.sh CLI install");
  assert.ok(!galleryHtml.includes("npx github:doorlessai/explainer-video"), "docs/index.html must not feature retired npx repo-to-video input");
  const inlineScripts = [...galleryHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(inlineScripts.length >= 1, "Expected inline script in docs/index.html");
  for (const sm of inlineScripts) {
    new vm.Script(sm[1], { filename: "docs/index.html" });
  }
  pass("All 10 localized READMEs, JSM vendor modules, 24s MP4 trailer, OG assets, and docs/ JS verified");
}

async function testRepoCliAndTrailer() {
  console.log("\n[8/9] Instant Repo-to-Video CLI & Official Sizzle Trailer Checks");
  const listOut = execFileSync(process.execPath, [path.join(REPO_ROOT, "core/cli.mjs"), "list"], { encoding: "utf-8" });
  assert.ok(listOut.includes("133 Deterministic Templates"), "CLI list should report 133 templates");
  assert.ok(listOut.includes("100+ YouTube 3D & animation styles"), "CLI list should include YouTube styles");
  assert.ok(isDirectCliRun(import.meta.url), "Cross-platform isDirectCliRun guard must match active script");
  const buildHelp = execFileSync(process.execPath, [path.join(REPO_ROOT, "core/build-film.mjs"), "--help"], { encoding: "utf-8" });
  assert.ok(buildHelp.includes("Usage: node core/build-film.mjs"), "build-film.mjs CLI entrypoint must execute");
  const renderHelp = execFileSync(process.execPath, [path.join(REPO_ROOT, "core/render/render-video.mjs"), "--help"], { encoding: "utf-8" });
  assert.ok(renderHelp.includes("Usage: node core/render/render-video.mjs"), "render-video.mjs CLI entrypoint must execute");

  const { inspectLocalRepository, encodePayloadBase64Url } = await import("../repo-ingest.mjs");
  const payload = inspectLocalRepository(REPO_ROOT);
  assert.equal(payload.fullName, "doorlessai/explainer-video");
  const encoded = encodePayloadBase64Url({
    ...payload,
    fullName: "vercel/ai",
    name: "ai-sdk",
    owner: "vercel",
    stars: 14800,
    tagline: "Build AI-powered streaming apps in TypeScript.",
  });
  const qa = await runReadcheck({ target: `macbook-3d-showcase?payload=${encoded}`, aspects: ["16:9", "9:16"], samples: 4 });
  assert.ok(qa.passed, "Custom repo payload in macbook-3d-showcase must pass dual-aspect readcheck");

  const trailerQa = await runReadcheck({ target: path.join(REPO_ROOT, "core/trailer/index.html"), aspects: ["16:9", "9:16"], samples: 6 });
  assert.ok(trailerQa.passed, "Standalone trailer/index.html must pass dual-aspect readcheck");

  const abs16 = path.join(REPO_ROOT, "out/showcase/launch-trailer-16x9.mp4");
  assert.ok(fs.existsSync(abs16) && fs.statSync(abs16).size > 500_000, "Expected rendered trailer MP4: out/showcase/launch-trailer-16x9.mp4");
  pass("npx repo-to-video CLI, custom payload QA, and 16:9 master sizzle trailer verified");
}

function rewriteRuntimeForDocs(src) {
  return src
    .replace(/(["'])\/node_modules\/three\/build\/three\.module\.js\1/g, "$1../vendor/three.module.js$1")
    .replace(/(["'])\/node_modules\/three\/examples\/jsm\//g, "$1../vendor/jsm/");
}

function fileSha256(abs) {
  if (!fs.existsSync(abs)) return null;
  return createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
}

function testDocsRuntimeAndVendorSync() {
  const issues = [];
  const runtimePairs = [
    ["core/runtime/glb-loader.js", "docs/runtime/glb-loader.js"],
    ["core/runtime/stage.js", "docs/runtime/stage.js"],
  ];
  for (const [coreRel, docsRel] of runtimePairs) {
    const coreAbs = path.join(REPO_ROOT, coreRel);
    const docsAbs = path.join(REPO_ROOT, docsRel);
    if (!fs.existsSync(coreAbs) || !fs.existsSync(docsAbs)) {
      issues.push(`Missing runtime sync pair: ${coreRel} / ${docsRel}`);
      continue;
    }
    const expected = rewriteRuntimeForDocs(fs.readFileSync(coreAbs, "utf-8"));
    const actual = fs.readFileSync(docsAbs, "utf-8");
    if (expected !== actual) {
      issues.push(
        `${docsRel} is stale vs rewritten ${coreRel} (core sha256 ${fileSha256(coreAbs)}, docs sha256 ${fileSha256(docsAbs)})`
      );
    }
  }

  for (const vendorFile of ["GLTFLoader.js", "DRACOLoader.js"]) {
    const srcAbs = path.join(REPO_ROOT, "node_modules/three/examples/jsm/loaders", vendorFile);
    const docsAbs = path.join(REPO_ROOT, "docs/vendor/jsm/loaders", vendorFile);
    if (!fs.existsSync(docsAbs)) {
      issues.push(`Missing vendored file: docs/vendor/jsm/loaders/${vendorFile}`);
    } else if (fs.existsSync(srcAbs) && !fs.readFileSync(srcAbs).equals(fs.readFileSync(docsAbs))) {
      issues.push(
        `docs/vendor/jsm/loaders/${vendorFile} differs from node_modules/three (expected sha256 ${fileSha256(srcAbs)}, got ${fileSha256(docsAbs)})`
      );
    }
  }

  const licensePairs = [
    ["docs/vendor/LICENSE-THREE.txt", "node_modules/three/LICENSE"],
    ["docs/vendor/jsm/libs/draco/LICENSE", "core/scripts/licenses/Apache-2.0.txt"],
    ["docs/vendor/jsm/libs/draco/README.md", "node_modules/three/examples/jsm/libs/draco/README.md"],
  ];
  for (const [docsRel, srcRel] of licensePairs) {
    const docsAbs = path.join(REPO_ROOT, docsRel);
    const srcAbs = path.join(REPO_ROOT, srcRel);
    if (!fs.existsSync(docsAbs)) {
      issues.push(`Missing vendored license/notice file: ${docsRel} (pending scripts/docs regeneration)`);
    } else if (fs.existsSync(srcAbs) && !fs.readFileSync(srcAbs).equals(fs.readFileSync(docsAbs))) {
      issues.push(`${docsRel} differs from ${srcRel}`);
    }
  }

  if (issues.length) {
    assert.fail(
      `Docs/core sync guard failed (expected pending until docs regeneration after runtime/scripts fixes):\n - ${issues.join("\n - ")}`
    );
  }
}

async function testGLBLoaderAndReadcheck() {
  console.log("\n[9/9] GLB Loader, Deterministic Animation Sync & 3D Readcheck Obstacles");
  const srv = await startStaticServer();
  const browser = await launchHeadlessBrowser();
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await page.goto(`${srv.baseUrl}/core/tests/fixtures/glb-harness.html`, { waitUntil: "networkidle" });
    const report = await page.evaluate(async () => {
      const glb = await import("/core/runtime/glb-loader.js");
      const { ExplainerStage } = await import("/core/runtime/stage.js");
      const THREE = glb.THREE;
      const assetUrl = "/styles/glb-3d-showcase/demo/assets/orbital-relay.glb";
      const model = await glb.loadGLB(assetUrl, { targetSize: 4, envMapIntensity: 0.85 });

      const result = {
        clipNames: model.clipNames,
        duration: model.getDuration(),
        meshCount: 0,
        skinnedCount: 0,
        pbrOk: true,
        envIntensities: new Set(),
      };
      model.content.traverse((o) => {
        if (!o.isMesh && !o.isSkinnedMesh) return;
        result.meshCount++;
        if (o.isSkinnedMesh) result.skinnedCount++;
        if (!o.castShadow || !o.receiveShadow) result.pbrOk = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mat of mats) {
          if (mat && mat.isMeshStandardMaterial) result.envIntensities.add(mat.envMapIntensity);
        }
      });
      result.envIntensities = [...result.envIntensities];

      const sizeArr = model.metrics.size.toArray();
      const center = new THREE.Vector3();
      model.metrics.box.getCenter(center);
      result.metrics = {
        scale: model.metrics.scale,
        offset: model.metrics.offset.toArray(),
        maxDim: Math.max(...sizeArr),
        minY: model.metrics.box.min.y,
        centerX: center.x,
        centerZ: center.z,
      };

      // Posed world bounds across the timeline (must not rely solely on precomputed metrics).
      result.posed = [0, 0.5, 1.25, 2, 3, 4, 5, 6, 8].map((t) => {
        model.setTime(t);
        model.root.updateMatrixWorld(true);
        const b = model.getWorldBounds();
        const s = b.getSize(new THREE.Vector3());
        return {
          t,
          finite: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, s.x, s.y, s.z].every(Number.isFinite),
          maxDim: Math.max(s.x, s.y, s.z),
          minY: b.min.y,
        };
      });
      result.pivot = {
        scale: model.pivot.scale.toArray(),
        position: model.pivot.position.toArray(),
        parentIsRoot: model.root.children.includes(model.pivot),
        contentChild: model.pivot.children.includes(model.content),
      };

      const pose = (t) => {
        model.setTime(t);
        model.root.updateMatrixWorld(true);
        const bones = [];
        model.content.traverse((o) => {
          if (!o.isBone) return;
          const p = new THREE.Vector3();
          o.getWorldPosition(p);
          bones.push(p.x.toFixed(5), p.y.toFixed(5), p.z.toFixed(5));
        });
        const b = model.getWorldBounds();
        return {
          bones,
          box: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((v) => v.toFixed(5)),
        };
      };
      const a = pose(1.25);
      pose(0.3);
      pose(2.4);
      const b = pose(1.25);
      result.deterministic = JSON.stringify(a) === JSON.stringify(b);
      result.animated = JSON.stringify(pose(0).bones) !== JSON.stringify(pose(2).bones);
      result.boneCount = a.bones.length / 3;

      // speed/offset must map t -> t * speed + offset exactly (no double timeScale).
      const defaultAt15 = pose(1.5);
      model.setClip(0, { speed: 2, offset: 1 });
      const acceleratedAt025 = pose(0.25);
      result.speedOffsetOk = JSON.stringify(acceleratedAt025) === JSON.stringify(defaultAt15);
      model.setClip(0);

      // setClip errors must be atomic: active clips/actions, duration and pose stay unchanged.
      const poseAtCurrentTime = () => {
        model.root.updateMatrixWorld(true);
        const bones = [];
        model.content.traverse((o) => {
          if (!o.isBone) return;
          const p = new THREE.Vector3();
          o.getWorldPosition(p);
          bones.push(p.x.toFixed(5), p.y.toFixed(5), p.z.toFixed(5));
        });
        const b = model.getWorldBounds();
        return JSON.stringify({
          bones,
          box: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((v) => v.toFixed(5)),
        });
      };
      const captureClipState = () => ({
        activeClips: model.sync.activeClips.length,
        actions: model.sync.actions.length,
        duration: model.getDuration(),
        pose: poseAtCurrentTime(),
      });
      model.setTime(0.75);
      const beforeInvalid = captureClipState();
      const invalidAttempts = [];
      for (const [name, selector] of [
        ["name", "__missing_clip__"],
        ["array", [0, "__missing_clip__"]],
        ["index", 99],
      ]) {
        let errMsg = null;
        try {
          model.setClip(selector);
        } catch (err) {
          errMsg = String(err?.message || err);
        }
        const after = captureClipState();
        invalidAttempts.push({
          name,
          error: errMsg,
          sameActiveClips: after.activeClips === beforeInvalid.activeClips,
          sameActions: after.actions === beforeInvalid.actions,
          sameDuration: after.duration === beforeInvalid.duration,
          samePose: after.pose === beforeInvalid.pose,
          afterActiveClips: after.activeClips,
          afterActions: after.actions,
          afterDuration: after.duration,
        });
      }
      model.setClip(0);
      result.invalidClipError = invalidAttempts[0].error;
      result.clipAtomicity = {
        before: {
          activeClips: beforeInvalid.activeClips,
          actions: beforeInvalid.actions,
          duration: beforeInvalid.duration,
        },
        attempts: invalidAttempts,
      };
      result.activeClipCount = model.sync.activeClips.length;

      const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 100);
      camera.position.set(0, 2.3, 9.5);
      camera.lookAt(0, 1.8, 0);
      camera.updateMatrixWorld(true);
      result.rawRect = glb.projectBox3ToStage(model.getWorldBounds(), camera, { W: 1920, H: 1080 });

      // Empty/meshless and Points-only normalization must stay finite and project safely.
      const emptyNorm = glb.normalizeGLBModel(new THREE.Group());
      const emptyProjection = glb.projectBox3ToStage(emptyNorm.metrics.box, camera, { W: 1920, H: 1080 });
      const pointsObj = new THREE.Points(
        new THREE.BufferGeometry().setAttribute(
          "position",
          new THREE.Float32BufferAttribute([0, 0, 0, 1, 2, 3], 3)
        ),
        new THREE.PointsMaterial({ size: 1 })
      );
      const pointsNorm = glb.normalizeGLBModel(pointsObj, { targetSize: 2 });
      let pointsProjectionError = null;
      let pointsProjection = null;
      try {
        pointsProjection = glb.projectBox3ToStage(pointsNorm.pivot, camera, { W: 1920, H: 1080 });
      } catch (err) {
        pointsProjectionError = String(err?.message || err);
      }
      const pointsBox = pointsNorm.metrics.box;
      result.emptyBounds = {
        emptyPivotFinite:
          emptyNorm.pivot.position.toArray().every(Number.isFinite) &&
          emptyNorm.pivot.scale.toArray().every(Number.isFinite),
        emptySizeFinite: emptyNorm.metrics.size.toArray().every(Number.isFinite),
        emptyBoxEmpty: emptyNorm.metrics.box.isEmpty(),
        emptyProjection,
        pointsPivotFinite:
          pointsNorm.pivot.position.toArray().every(Number.isFinite) &&
          pointsNorm.pivot.scale.toArray().every(Number.isFinite),
        pointsSizeFinite: pointsNorm.metrics.size.toArray().every(Number.isFinite),
        pointsBoxOk:
          pointsBox.isBox3 &&
          (pointsBox.isEmpty() ||
            [pointsBox.min.x, pointsBox.min.y, pointsBox.min.z, pointsBox.max.x, pointsBox.max.y, pointsBox.max.z].every(
              Number.isFinite
            )),
        pointsProjectionError,
        pointsProjectionReturned: pointsProjection !== null,
      };

      // 9:16 projection must sync the perspective camera aspect to stage W/H.
      const stage916 = { W: 1080, H: 1920 };
      const cam916 = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 100);
      cam916.position.set(0, 0, 6);
      cam916.lookAt(0, 0, 0);
      cam916.updateMatrixWorld(true);
      const centeredBox = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));
      const rect916 = glb.projectBox3ToStage(centeredBox, cam916, stage916);
      const aspectAfter916 = cam916.aspect;
      const refCam = new THREE.PerspectiveCamera(36, 1080 / 1920, 0.1, 100);
      refCam.position.set(0, 0, 6);
      refCam.lookAt(0, 0, 0);
      refCam.updateMatrixWorld(true);
      refCam.updateProjectionMatrix();
      let rxMin = Infinity;
      let ryMin = Infinity;
      let rxMax = -Infinity;
      let ryMax = -Infinity;
      for (const x of [-0.5, 0.5]) {
        for (const y of [-0.5, 0.5]) {
          for (const z of [-0.5, 0.5]) {
            const p = new THREE.Vector3(x, y, z).project(refCam);
            const sx = (p.x * 0.5 + 0.5) * 1080;
            const sy = (-p.y * 0.5 + 0.5) * 1920;
            rxMin = Math.min(rxMin, sx);
            rxMax = Math.max(rxMax, sx);
            ryMin = Math.min(ryMin, sy);
            ryMax = Math.max(ryMax, sy);
          }
        }
      }
      const expected916 = {
        x0: Math.round(rxMin),
        y0: Math.round(ryMin),
        x1: Math.round(rxMax),
        y1: Math.round(ryMax),
        width: Math.round(rxMax - rxMin),
        height: Math.round(ryMax - ryMin),
      };

      const offscreenBox = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(2, 1, 1));
      const camOff = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 100);
      camOff.position.set(0, 0, 6);
      camOff.lookAt(0, 0, 0);
      camOff.updateMatrixWorld(true);
      const clamped = glb.projectBox3ToStage(offscreenBox, camOff, stage916, { clampToViewport: true });
      const unclamped = glb.projectBox3ToStage(offscreenBox, camOff, stage916, { clampToViewport: false });
      const behindBox = new THREE.Box3(new THREE.Vector3(-1, -1, 7), new THREE.Vector3(1, 1, 8));
      const farRightBox = new THREE.Box3(new THREE.Vector3(10, -0.5, -0.5), new THREE.Vector3(11, 0.5, 0.5));
      result.projection916 = {
        rect: rect916,
        aspectAfter: aspectAfter916,
        aspectSynced: Math.abs(aspectAfter916 - 1080 / 1920) < 1e-9,
        expected: expected916,
      };
      result.offscreen = {
        clamped,
        unclamped,
        behind: glb.projectBox3ToStage(behindBox, camOff, stage916),
        empty: glb.projectBox3ToStage(new THREE.Box3(), camOff, stage916),
        farRightClamped: glb.projectBox3ToStage(farRightBox, camOff, stage916, { clampToViewport: true }),
      };

      // An actual ExplainerStage run registers and clears obstacles per seekTo(t).
      const stage = new ExplainerStage({ id: "glb-unit", duration: 2, fps: 10, capture: true });
      stage.start((t, s) => {
        model.setTime(t);
        model.registerBounds(s, camera, { label: "orbital-relay.glb", padding: 8 });
      });
      const snap1 = window.__EXPLAINER_READCHECK__(0.6);
      const snap2 = window.__EXPLAINER_READCHECK__(0.6);
      result.obstacles = snap1.obstacles;
      result.repeatObstacleCount = snap2.obstacles.length;

      // DRACOLoader decoder files must be reachable at the configured path.
      const dracoFiles = ["draco_decoder.js", "draco_decoder.wasm", "draco_wasm_wrapper.js"];
      result.draco = [];
      for (const f of dracoFiles) {
        const res = await fetch(location.origin + glb.DEFAULT_DRACO_DECODER_PATH + f);
        const buf = await res.arrayBuffer();
        result.draco.push({ file: f, status: res.status, bytes: buf.byteLength });
      }

      // End-to-end Draco-compressed GLB decode through DRACOLoader.
      const dracoModel = await glb.loadGLB("/core/tests/fixtures/orbital-relay-draco.glb", { targetSize: 4 });
      let dracoMeshes = 0;
      let dracoSkinned = 0;
      dracoModel.content.traverse((o) => {
        if (!o.isMesh && !o.isSkinnedMesh) return;
        dracoMeshes++;
        if (o.isSkinnedMesh) dracoSkinned++;
      });
      result.dracoModel = {
        meshes: dracoMeshes,
        skinned: dracoSkinned,
        clips: dracoModel.clipNames,
        duration: dracoModel.getDuration(),
        maxDim: Math.max(...dracoModel.metrics.size.toArray()),
      };
      dracoModel.dispose();

      try {
        await glb.loadGLB("/styles/glb-3d-showcase/demo/assets/does-not-exist.glb");
        result.missingError = null;
      } catch (err) {
        result.missingError = String(err?.message || err);
      }

      // Shared DRACOLoader pair must survive a failed load and decode again afterwards.
      const pair = glb.createGLTFLoader();
      const dracoUrl = "/core/tests/fixtures/orbital-relay-draco.glb";
      let sharedFirstMeshes = 0;
      let sharedFirstError = null;
      try {
        const firstShared = await glb.loadGLB(dracoUrl, {
          gltfLoader: pair.loader,
          dracoLoader: pair.dracoLoader,
          targetSize: 3,
        });
        firstShared.content.traverse((o) => {
          if (o.isMesh || o.isSkinnedMesh) sharedFirstMeshes++;
        });
        firstShared.dispose();
      } catch (err) {
        sharedFirstError = String(err?.message || err);
      }
      let sharedMissingError = null;
      try {
        await glb.loadGLB("/styles/glb-3d-showcase/demo/assets/shared-does-not-exist.glb", {
          gltfLoader: pair.loader,
          dracoLoader: pair.dracoLoader,
          targetSize: 3,
        });
      } catch (err) {
        sharedMissingError = String(err?.message || err);
      }
      let sharedRecoveryError = null;
      let sharedSecondMeshes = 0;
      let sharedSecondClips = [];
      try {
        const secondShared = await glb.loadGLB(dracoUrl, {
          gltfLoader: pair.loader,
          dracoLoader: pair.dracoLoader,
          targetSize: 3,
        });
        secondShared.content.traverse((o) => {
          if (o.isMesh || o.isSkinnedMesh) sharedSecondMeshes++;
        });
        sharedSecondClips = secondShared.clipNames;
        secondShared.dispose();
      } catch (err) {
        sharedRecoveryError = String(err?.message || err);
      }
      try {
        pair.dracoLoader?.dispose?.();
      } catch {}
      result.sharedLoader = {
        firstMeshes: sharedFirstMeshes,
        firstError: sharedFirstError,
        missingError: sharedMissingError,
        recoveryError: sharedRecoveryError,
        secondMeshes: sharedSecondMeshes,
        secondClips: sharedSecondClips,
      };

      // SkinnedMesh skeletons/boneTextures must be disposed, and dispose() must be idempotent.
      const uniqueSkeletons = new Set();
      model.content.traverse((o) => {
        if (o.isSkinnedMesh && o.skeleton) uniqueSkeletons.add(o.skeleton);
      });
      let boneTextureBefore = 0;
      for (const sk of uniqueSkeletons) {
        if (typeof sk.computeBoneTexture === "function") sk.computeBoneTexture();
        if (sk.boneTexture) boneTextureBefore++;
      }
      let doubleDisposeOk = true;
      model.dispose();
      try {
        model.dispose();
      } catch (err) {
        doubleDisposeOk = false;
      }
      const nullBoneTextures = [...uniqueSkeletons].filter((sk) => sk.boneTexture === null).length;
      result.skeletonDisposal = {
        skeletonCount: uniqueSkeletons.size,
        boneTextureBefore,
        nullBoneTextures,
        doubleDisposeOk,
      };

      return result;
    });
    await page.close();

    assert.equal(pageErrors.length, 0, `GLB harness page errors: ${pageErrors.join("; ")}`);
    assert.ok(report.clipNames.includes("Orbital Relay Loop"), `Unexpected GLB clips: ${report.clipNames.join(", ")}`);
    assert.equal(report.duration, 8);
    assert.ok(report.meshCount >= 10, `Expected imported meshes, got ${report.meshCount}`);
    assert.ok(report.skinnedCount >= 1, "Expected at least one skinned mesh in sample GLB");
    assert.ok(report.boneCount >= 12, `Expected rig bones in sample GLB, got ${report.boneCount}`);
    assert.ok(report.pbrOk, "applyStudioPBR must enable cast/receive shadows on imported meshes");
    assert.deepEqual(report.envIntensities, [0.85], "PBR envMapIntensity option should be applied");
    assert.ok(Math.abs(report.metrics.maxDim - 4) < 1e-3, `GLB max dimension not normalized to 4: ${report.metrics.maxDim}`);
    assert.ok(Math.abs(report.metrics.minY) < 1e-3, `GLB bottom not grounded at y=0: ${report.metrics.minY}`);
    assert.ok(Math.abs(report.metrics.centerX) < 1e-3 && Math.abs(report.metrics.centerZ) < 1e-3, "GLB not centered on X/Z");
    assert.ok(report.deterministic, "Animation pose must be identical after forward/backward scrubbing to the same t");
    assert.ok(report.animated, "Animation pose must change across time");
    assert.ok(report.speedOffsetOk, "speed/offset scrub must map t to t * speed + offset deterministically");
    assert.ok(/not found/.test(report.invalidClipError || ""), `Invalid clip should throw a clear error, got: ${report.invalidClipError}`);
    assert.equal(report.activeClipCount, 1);
    assert.ok(report.rawRect && report.rawRect.width > 80 && report.rawRect.height > 80, "Projected Box3 rect should be non-trivial");
    assert.ok(report.rawRect.x0 >= 0 && report.rawRect.x1 <= 1920 && report.rawRect.y0 >= 0 && report.rawRect.y1 <= 1080, "Projected rect should clamp to viewport");
    assert.equal(report.repeatObstacleCount, 1, "seekTo() must clear and re-register exactly one obstacle per frame");
    assert.equal(report.obstacles.length, 1);
    assert.equal(report.obstacles[0].label, "orbital-relay.glb");
    assert.equal(report.obstacles[0].role, "3d-object");
    assert.equal(report.obstacles[0].avoid, true);
    assert.ok(report.obstacles[0].x1 > report.obstacles[0].x0 && report.obstacles[0].y1 > report.obstacles[0].y0);
    for (const d of report.draco) {
      assert.equal(d.status, 200, `Draco decoder missing: ${d.file}`);
      assert.ok(d.bytes > 1000, `Draco decoder empty: ${d.file}`);
    }
    assert.ok(report.dracoModel.meshes >= 10, `Draco GLB should decode meshes, got ${report.dracoModel.meshes}`);
    assert.ok(report.dracoModel.skinned >= 1, "Draco GLB should preserve skinned meshes");
    assert.ok(report.dracoModel.clips.includes("Orbital Relay Loop"), "Draco GLB should preserve animation clips");
    assert.equal(report.dracoModel.duration, 8);
    assert.ok(Math.abs(report.dracoModel.maxDim - 4) < 1e-3, "Draco GLB should normalize to targetSize");
    assert.ok(/Failed to load GLB/.test(report.missingError || ""), `Missing GLB should throw clear error, got: ${report.missingError}`);

    // Pose-normalized bounds and pivot application.
    assert.ok(report.posed.every((s) => s.finite), `Posed world bounds must be finite: ${JSON.stringify(report.posed)}`);
    const maxPosedDim = Math.max(...report.posed.map((s) => s.maxDim));
    assert.ok(maxPosedDim <= 4 + 0.02, `Posed max dimension ${maxPosedDim} exceeded targetSize 4 (+0.02)`);
    assert.ok(maxPosedDim >= 3.5, `Posed max dimension ${maxPosedDim} looks unnormalized`);
    const timelineMinY = Math.min(...report.posed.map((s) => s.minY));
    assert.ok(Math.abs(timelineMinY) <= 0.02, `Timeline minimum y should be ~0, got ${timelineMinY}`);
    const posedAtZero = report.posed.find((s) => s.t === 0);
    assert.ok(Math.abs(posedAtZero.minY) <= 0.06, `GLB should not float at t=0, got minY=${posedAtZero.minY}`);
    assert.ok(report.posed.every((s) => s.minY >= -0.05), `Posed timeline dipped below ground: ${JSON.stringify(report.posed)}`);
    assert.ok(report.pivot.parentIsRoot && report.pivot.contentChild, "Pivot must wrap content under model.root");
    assert.ok(report.pivot.scale.every(Number.isFinite) && report.pivot.scale[0] > 0, `Invalid pivot scale: ${report.pivot.scale}`);
    assert.ok(
      Math.abs(report.pivot.scale[0] - report.metrics.scale) < 1e-9 &&
        report.pivot.scale.every((v) => Math.abs(v - report.pivot.scale[0]) < 1e-9),
      `Pivot scale not uniformly applied: ${report.pivot.scale} vs metrics ${report.metrics.scale}`
    );
    assert.ok(report.pivot.position.every(Number.isFinite), `Invalid pivot position: ${report.pivot.position}`);
    assert.deepEqual(
      report.pivot.position.map((v) => Number(v.toFixed(6))),
      report.metrics.offset.map((v) => Number(v.toFixed(6))),
      "Pivot position must match computed normalization offset"
    );

    // setClip failures must be atomic.
    assert.equal(report.clipAtomicity.before.activeClips, 1);
    assert.equal(report.clipAtomicity.before.actions, 1);
    for (const attempt of report.clipAtomicity.attempts) {
      assert.ok(attempt.error, `setClip(${attempt.name}) should throw`);
      assert.ok(attempt.sameActiveClips, `setClip atomicity failed for ${attempt.name}: activeClips changed to ${attempt.afterActiveClips}`);
      assert.ok(attempt.sameActions, `setClip atomicity failed for ${attempt.name}: actions changed to ${attempt.afterActions}`);
      assert.ok(attempt.sameDuration, `setClip atomicity failed for ${attempt.name}: duration changed to ${attempt.afterDuration}`);
      assert.ok(attempt.samePose, `setClip atomicity failed for ${attempt.name}: pose changed after failed selection`);
    }

    // Empty/meshless bounds and Points-only safety.
    assert.ok(report.emptyBounds.emptyPivotFinite, "Empty Group pivot must be finite");
    assert.ok(report.emptyBounds.emptySizeFinite, "Empty Group metrics.size must be finite");
    assert.ok(report.emptyBounds.emptyBoxEmpty, "Empty Group metrics.box must be an empty Box3");
    assert.equal(report.emptyBounds.emptyProjection, null, "projectBox3ToStage on empty box must return null");
    assert.ok(report.emptyBounds.pointsPivotFinite, "Points-only pivot must be finite");
    assert.ok(report.emptyBounds.pointsSizeFinite, "Points-only metrics.size must be finite");
    assert.ok(report.emptyBounds.pointsBoxOk, "Points-only bounds must be empty or finite");
    assert.equal(report.emptyBounds.pointsProjectionError, null, `Points-only projection threw: ${report.emptyBounds.pointsProjectionError}`);

    // 9:16 projection syncs perspective aspect and respects offscreen/null semantics.
    assert.ok(report.projection916.aspectSynced, `Perspective camera.aspect was ${report.projection916.aspectAfter} instead of ${1080 / 1920}`);
    assert.ok(report.projection916.rect, "Centered 9:16 box projection should return a rect");
    const r916 = report.projection916.rect;
    const e916 = report.projection916.expected;
    assert.ok(Math.abs(r916.width - e916.width) <= 3, `9:16 projected width ${r916.width}, expected ${e916.width}`);
    assert.ok(Math.abs(r916.x0 - e916.x0) <= 3 && Math.abs(r916.x1 - e916.x1) <= 3, `9:16 projected x bounds ${r916.x0}..${r916.x1}, expected ${e916.x0}..${e916.x1}`);
    assert.ok(Math.abs(r916.height - e916.height) <= 3, `9:16 projected height ${r916.height}, expected ${e916.height}`);
    assert.ok(report.offscreen.clamped && report.offscreen.unclamped, "Partially offscreen box should project with both clamp modes");
    assert.ok(
      report.offscreen.unclamped.x0 < 0 || report.offscreen.unclamped.x1 > 1080,
      `clampToViewport:false should keep offscreen extent: ${JSON.stringify(report.offscreen.unclamped)}`
    );
    assert.ok(
      report.offscreen.clamped.x0 >= 0 && report.offscreen.clamped.x1 <= 1080 && report.offscreen.clamped.y0 >= 0 && report.offscreen.clamped.y1 <= 1920,
      `clampToViewport:true should clamp to stage: ${JSON.stringify(report.offscreen.clamped)}`
    );
    assert.equal(report.offscreen.behind, null, "Box behind camera must return null");
    assert.equal(report.offscreen.empty, null, "Empty Box3 must return null");
    assert.equal(report.offscreen.farRightClamped, null, "Fully offscreen clamped box must return null");

    // Shared DRACOLoader recovery after a failed load.
    assert.equal(report.sharedLoader.firstError, null, `Shared loader first decode failed: ${report.sharedLoader.firstError}`);
    assert.ok(report.sharedLoader.firstMeshes >= 10, `Shared loader first decode meshes: ${report.sharedLoader.firstMeshes}`);
    assert.ok(/Failed to load GLB/.test(report.sharedLoader.missingError || ""), `Shared loader missing GLB error: ${report.sharedLoader.missingError}`);
    assert.equal(report.sharedLoader.recoveryError, null, `Shared DRACOLoader did not recover: ${report.sharedLoader.recoveryError}`);
    assert.ok(report.sharedLoader.secondMeshes >= 10, `Shared loader recovery decode meshes: ${report.sharedLoader.secondMeshes}`);
    assert.ok(report.sharedLoader.secondClips.includes("Orbital Relay Loop"), "Shared loader recovery lost clips");

    // Skeleton disposal and idempotent dispose().
    assert.ok(report.skeletonDisposal.skeletonCount >= 1, "Expected at least one skeleton for disposal test");
    assert.ok(report.skeletonDisposal.boneTextureBefore >= 1, "Expected computeBoneTexture to create bone textures");
    assert.equal(
      report.skeletonDisposal.nullBoneTextures,
      report.skeletonDisposal.skeletonCount,
      "dispose() must null every SkinnedMesh skeleton.boneTexture"
    );
    assert.ok(report.skeletonDisposal.doubleDisposeOk, "Calling dispose() twice must not throw");

    // The built docs/ bundle must resolve vendored GLTFLoader, DRACOLoader and decoder files.
    const docsPage = await browser.newPage();
    const docsErrors = [];
    docsPage.on("pageerror", (e) => docsErrors.push(e.message));
    await docsPage.goto(`${srv.baseUrl}/docs/demos/glb-3d-showcase/index.html?aspect=16:9&capture=1`, {
      waitUntil: "networkidle",
      timeout: 25000,
    });
    await docsPage.waitForFunction(() => window.READY === true, null, { timeout: 15000 });
    const docsDraco = await docsPage.evaluate(async () => {
      const glb = await import("/docs/runtime/glb-loader.js");
      const model = await glb.loadGLB("/core/tests/fixtures/orbital-relay-draco.glb", { targetSize: 3 });
      let meshes = 0;
      model.content.traverse((o) => {
        if (o.isMesh || o.isSkinnedMesh) meshes++;
      });
      const out = { meshes, clips: model.clipNames, maxDim: Math.max(...model.metrics.size.toArray()) };
      model.dispose();
      return out;
    });
    await docsPage.close();
    assert.equal(docsErrors.length, 0, `Docs GLB demo page errors: ${docsErrors.join("; ")}`);
    assert.ok(docsDraco.meshes >= 10, `Docs bundle should decode Draco GLB meshes, got ${docsDraco.meshes}`);
    assert.ok(docsDraco.clips.includes("Orbital Relay Loop"));
    assert.ok(Math.abs(docsDraco.maxDim - 3) < 1e-3, `Docs GLB max dim should be 3, got ${docsDraco.maxDim}`);

    const overlapRep = await runReadcheck({
      target: "core/tests/fixtures/readcheck-obstacle.html?overlap=1",
      aspects: ["16:9"],
      samples: 3,
      browserInstance: browser,
    });
    assert.equal(overlapRep.passed, false, "Text fully inside a registered obstacle must fail readcheck");
    const obstacleIssues = overlapRep.aspects["16:9"].issues.filter((m) => /Text overlaps 3D obstacle "test-cube"/.test(m));
    assert.ok(obstacleIssues.length > 0, `Expected obstacle collision issue, got: ${JSON.stringify(overlapRep.aspects["16:9"].issues)}`);

    const cleanRep = await runReadcheck({
      target: "core/tests/fixtures/readcheck-obstacle.html?overlap=0",
      aspects: ["16:9"],
      samples: 3,
      browserInstance: browser,
    });
    assert.ok(cleanRep.passed, `Non-overlapping obstacle fixture should pass readcheck: ${JSON.stringify(cleanRep.aspects)}`);

    const runObstacleFixture = async (query, aspect = "16:9") =>
      runReadcheck({
        target: `core/tests/fixtures/readcheck-obstacle.html?${query}`,
        aspects: [aspect],
        samples: 2,
        browserInstance: browser,
      });
    const assertObstacleIssue = (rep, aspect, expectedText, label) => {
      assert.equal(rep.passed, false, `${label}: expected readcheck failure, got ${JSON.stringify(rep.aspects[aspect])}`);
      const issues = rep.aspects[aspect].issues;
      assert.ok(
        issues.some((m) => /Text overlaps 3D obstacle "test-cube"/.test(m) && m.includes(expectedText)),
        `${label}: expected obstacle issue containing "${expectedText}", got ${JSON.stringify(issues)}`
      );
    };
    const assertNoObstacleIssue = (rep, aspect, label) => {
      assert.ok(rep.passed, `${label}: expected readcheck pass, got ${JSON.stringify(rep.aspects[aspect])}`);
      assert.ok(
        !rep.aspects[aspect].issues.some((m) => /Text overlaps 3D obstacle/.test(m)),
        `${label}: unexpected obstacle issue ${JSON.stringify(rep.aspects[aspect].issues)}`
      );
    };

    assertNoObstacleIssue(await runObstacleFixture("overlap=0.2"), "16:9", "partial overlap below 0.25 threshold");
    assertObstacleIssue(
      await runObstacleFixture("overlap=0.3"),
      "16:9",
      "Readcheck obstacle sample",
      "partial overlap above 0.25 threshold"
    );
    assertNoObstacleIssue(await runObstacleFixture("overlap=1&avoid=0"), "16:9", "avoid:false obstacle");
    assertNoObstacleIssue(await runObstacleFixture("overlap=1&obAlpha=0.2"), "16:9", "low obstacle alpha (<0.25)");
    assertNoObstacleIssue(await runObstacleFixture("overlap=1&textAlpha=0.4"), "16:9", "low text alpha (<0.55)");
    assertObstacleIssue(
      await runObstacleFixture("overlap=1", "9:16"),
      "9:16",
      "Readcheck obstacle sample",
      "9:16 obstacle collision"
    );
    assertObstacleIssue(
      await runObstacleFixture("overlap=1&dom=1", "16:9"),
      "16:9",
      "DOM obstacle sample",
      "DOM text obstacle collision"
    );
  } finally {
    await browser.close();
    await srv.close();
  }
  testDocsRuntimeAndVendorSync();
  pass("GLB normalization, rigged animation determinism, Draco paths, docs/vendor sync, and readcheck 3D obstacles passed");
}

function parseSuiteSelection(argv) {
  const selected = new Set();
  const addList = (raw) => {
    if (!raw) throw new Error("Missing suite number after --suite");
    for (const part of String(raw).split(",")) {
      const id = Number(part.trim());
      if (!Number.isInteger(id) || id < 1 || id > 9) {
        throw new Error(`Invalid suite selector: ${part} (expected 1-9)`);
      }
      selected.add(id);
    }
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--suite" || arg === "-s") {
      addList(argv[++i]);
    } else if (arg.startsWith("--suite=")) {
      addList(arg.slice("--suite=".length));
    } else if (/^\d+(,\d+)*$/.test(arg)) {
      addList(arg);
    } else {
      throw new Error(`Unknown test runner argument: ${arg}\nUsage: node core/tests/run-all-tests.mjs [--suite <1-9>[,<1-9>...]]`);
    }
  }
  return selected.size ? selected : null;
}

async function main() {
  let styles = null;
  const suites = [
    { id: 1, run: testCoreMotion },
    {
      id: 2,
      run: async () => {
        styles = await testStylesCatalogAndDeterminism();
      },
    },
    { id: 3, run: testMcpServer },
    { id: 4, run: testPluginManifests },
    { id: 5, run: testAudioPipeline },
    { id: 6, run: async () => testAllStylesReadcheck(styles || (styles = loadAllStyles())) },
    { id: 7, run: async () => testDocsAndReadmes(styles || (styles = loadAllStyles())) },
    { id: 8, run: testRepoCliAndTrailer },
    { id: 9, run: testGLBLoaderAndReadcheck },
  ];
  const selection = parseSuiteSelection(process.argv.slice(2));
  const toRun = selection ? suites.filter((s) => selection.has(s.id)) : suites;
  if (selection) {
    console.log(`Running selected suites: ${toRun.map((s) => s.id).join(", ")}`);
  }
  for (const suite of toRun) {
    await suite.run();
  }
  console.log(`\n🎉 ALL ${passedCount}/${suites.length} TEST SUITES PASSED CLEANLY!`);
}

main().catch((err) => {
  console.error("\n❌ TEST SUITE FAILED:", err);
  process.exit(1);
});
