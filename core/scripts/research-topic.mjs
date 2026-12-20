#!/usr/bin/env node
/**
 * explainer-video · core/scripts/research-topic.mjs
 * Zero-API-key topic research pipeline.
 *
 * Crawls public endpoints (Reddit, Google Trends, YouTube search results) to
 * gather reference material for a topic, then returns structured research data
 * (keywords, top posts, trending topics, reference videos) that the script
 * generator consumes.
 *
 * Every source is best-effort and wrapped in try/catch: when Reddit/Trends
 * block scraping (403/404) the module falls back gracefully so the pipeline
 * never hard-fails for lack of an API key. No external LLM API is used.
 *
 * Usage:
 *   node core/scripts/research-topic.mjs "artificial intelligence"
 *   node core/scripts/research-topic.mjs --trends   (trending topics only)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

function fetchJson(url, opts = {}) {
  return fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...opts.headers }, ...opts })
    .then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const ct = r.headers.get("content-type") || "";
      return ct.includes("application/json") ? r.json() : r.text();
    });
}

function fetchText(url, opts = {}) {
  return fetch(url, { headers: { "User-Agent": UA, ...opts.headers }, ...opts }).then(async (r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  });
}

/*----------------------------------------------------------------------
  Reddit crawling (best-effort; often 403 without OAuth).
----------------------------------------------------------------------*/
async function crawlReddit(topic, limit = 6) {
  const result = { posts: [], ok: false, error: null };
  try {
    // Try the topic as a subreddit first, then as a search query.
    const candidates = [
      `https://www.reddit.com/r/${encodeURIComponent(topic)}/top.json?limit=${limit}&t=week`,
      `https://www.reddit.com/search.json?q=${encodeURIComponent(topic)}&limit=${limit}&sort=top&t=week`,
    ];
    let data = null;
    for (const url of candidates) {
      try {
        data = await fetchJson(url);
        break;
      } catch (e) {
        // try next candidate
      }
    }
    if (!data || !data.data || !data.data.children) throw new Error("no usable Reddit payload");
    for (const child of data.data.children.slice(0, limit)) {
      const p = child.data || {};
      if (p.stickied || p.over_18) continue;
      result.posts.push({
        title: p.title || "",
        subreddit: p.subreddit || "",
        score: Number(p.score || 0),
        url: `https://www.reddit.com${p.permalink || ""}`,
      });
    }
    result.ok = result.posts.length > 0;
  } catch (e) {
    result.error = e.message;
  }
  return result;
}

/*----------------------------------------------------------------------
  Google Trends crawling (best-effort; RSS/API often unavailable).
----------------------------------------------------------------------*/
async function crawlTrends(geo = "US", limit = 8) {
  const result = { topics: [], ok: false, error: null };
  try {
    const candidates = [
      `https://trends.google.com/trends/trendingsearches/daily/rss?geo=${geo}`,
      `https://trends.google.com/trends/api/dailytrends?hl=en-US&geo=${geo}&nsd=15`,
    ];
    let text = null;
    for (const url of candidates) {
      try {
        text = await fetchText(url);
        if (text && text.trim().length > 0) break;
      } catch (e) {
        // try next
      }
    }
    if (!text) throw new Error("no Trends payload");
    // RSS parse (lightweight regex, no XML dependency).
    const items = [];
    const re = /<item>[\s\S]*?<\/item>/g;
    let m;
    while ((m = re.exec(text))) {
      const block = m[0];
      const title = (block.match(/<title>([\s\S]*?)<\/title>/) || ["", ""])[1].trim();
      const traffic = (block.match(/<ht:approx_traffic>(\d+)<\/ht:approx_traffic>/) || ["", "0"])[1];
      if (title) items.push({ name: title, traffic: Number(traffic || 0) });
    }
    if (items.length > 0) {
      result.topics = items.slice(0, limit);
      result.ok = true;
    } else {
      throw new Error("no items parsed");
    }
  } catch (e) {
    result.error = e.message;
  }
  return result;
}

/*----------------------------------------------------------------------
  YouTube reference video search (scrapes search results HTML; works).
----------------------------------------------------------------------*/
async function crawlYouTube(topic, limit = 5) {
  const result = { videos: [], ok: false, error: null };
  try {
    const html = await fetchText(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(topic + " explainer")}`
    );
    const m = html.match(/var ytInitialData = ({[\s\S]*?});/);
    if (!m) throw new Error("ytInitialData not found");
    // ytInitialData is JSON but may be truncated by the semicolon regex; parse safely.
    let data;
    try {
      data = JSON.parse(m[1]);
    } catch (e) {
      throw new Error("ytInitialData parse failed: " + e.message);
    }
    const videos = [];
    const walk = (node) => {
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (node && typeof node === "object") {
        if (node.videoId && node.title) {
          const titleText =
            (Array.isArray(node.title.runs) && node.title.runs[0] && node.title.runs[0].text) ||
            node.title.simpleText ||
            "";
          const channelText =
            (Array.isArray(node.shortBylineText?.runs) &&
              node.shortBylineText.runs[0] &&
              node.shortBylineText.runs[0].text) ||
            "";
          videos.push({
            videoId: node.videoId,
            title: titleText,
            channel: channelText,
            url: `https://www.youtube.com/watch?v=${node.videoId}`,
          });
        }
        for (const k of Object.keys(node)) walk(node[k]);
      }
    };
    walk(data);
    // De-dup by videoId, preserve order.
    const seen = new Set();
    for (const v of videos) {
      if (seen.has(v.videoId)) continue;
      seen.add(v.videoId);
      result.videos.push(v);
      if (result.videos.length >= limit) break;
    }
    result.ok = result.videos.length > 0;
  } catch (e) {
    result.error = e.message;
  }
  return result;
}

/*----------------------------------------------------------------------
  Deterministic fallback topic bank (used when all live sources blocked).
----------------------------------------------------------------------*/
const TOPIC_BANK = [
  { topic: "artificial intelligence", keywords: ["ai", "machine learning", "neural networks", "automation", "future"] },
  { topic: "climate change", keywords: ["carbon", "global warming", "renewable energy", "emissions", "sustainability"] },
  { topic: "blockchain", keywords: ["bitcoin", "ethereum", "smart contracts", "decentralization", "crypto"] },
  { topic: "quantum computing", keywords: ["qubits", "superposition", "quantum supremacy", "cryptography", "speedup"] },
  { topic: "space exploration", keywords: ["mars", "rockets", "satellites", "nasa", "cosmos"] },
  { topic: "renewable energy", keywords: ["solar", "wind", "batteries", "grid", "clean power"] },
  { topic: "biotechnology", keywords: ["crispr", "gene editing", "synthetic biology", "medicine", "dna"] },
  { topic: "cybersecurity", keywords: ["encryption", "malware", "firewalls", "zero trust", "data protection"] },
  { topic: "electric vehicles", keywords: ["ev", "battery", "charging", "tesla", "transport"] },
  { topic: "remote work", keywords: ["hybrid", "productivity", "digital nomad", "collaboration", "office"] },
];

function resolveFallbackTopic(requested) {
  const q = (requested || "").toLowerCase();
  const exact = TOPIC_BANK.find((t) => t.topic === q || q.includes(t.topic) || t.topic.includes(q));
  if (exact) return { topic: exact.topic, keywords: [...exact.keywords] };
  // Otherwise derive a neutral topic from the request words.
  const words = q.split(/\s+/).filter(Boolean);
  const topic = words.length ? words.join(" ") : "explainer topic";
  return { topic, keywords: words.slice(0, 5) };
}

/*----------------------------------------------------------------------
  Keyword extraction from research text (rule-based, deterministic).
----------------------------------------------------------------------*/
const STOPWORDS = new Set([
  "the","a","an","and","or","but","if","then","is","are","was","were","be","been","to","of","in","for","on","with","at","by","from","as","this","that","it","its","they","them","their","we","you","i","he","she","has","have","had","not","no","yes","can","will","would","could","should","may","might","about","into","through","during","before","after","above","below","between","under","again","further","just","don","now","get","got","go","comes","come","said","say","says","new","use","used","using","like","one","two","also","more","most","other","some","any","all","each","every","such","only","own","same","than","too","very",
]);
function extractKeywords(texts, max = 12) {
  const freq = {};
  for (const t of texts) {
    if (!t) continue;
    for (const w of String(t).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/)) {
      if (!w || w.length < 3 || STOPWORDS.has(w)) continue;
      freq[w] = (freq[w] || 0) + 1;
    }
  }
  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([w]) => w);
}

/*----------------------------------------------------------------------
  Main entry: research a topic and return structured data.
----------------------------------------------------------------------*/
export async function researchTopic(requestedTopic, { geo = "US", trendsLimit = 8, redditLimit = 6, ytLimit = 5 } = {}) {
  const requested = (requestedTopic || "").trim();
  const [reddit, trends, youtube] = await Promise.all([
    crawlReddit(requested || "technology", redditLimit),
    crawlTrends(geo, trendsLimit),
    requested ? crawlYouTube(requested, ytLimit) : { videos: [], ok: false, error: "no topic" },
  ]);

  // Collect all text for keyword extraction.
  const textPool = [];
  for (const p of reddit.posts) textPool.push(p.title);
  for (const t of trends.topics) textPool.push(t.name);
  for (const v of youtube.videos) textPool.push(v.title);

  let topic = requested;
  let keywords = [];
  if (requested) {
    keywords = extractKeywords(textPool, 10);
  } else {
    // No topic requested: pick from trending topics or fallback bank.
    if (trends.ok && trends.topics.length) {
      topic = trends.topics[0].name;
      keywords = extractKeywords(trends.topics.map((t) => t.name), 8);
    } else {
      const fb = resolveFallbackTopic("");
      topic = fb.topic;
      keywords = fb.keywords;
    }
  }

  // Ensure at least the topic itself is a keyword.
  if (!keywords.includes(topic.toLowerCase().split(" ")[0])) {
    keywords.unshift(topic.split(" ")[0]);
  }
  keywords = keywords.slice(0, 10);

  const summary = [
    reddit.ok ? `Reddit: ${reddit.posts.length} posts` : `Reddit: blocked (${reddit.error})`,
    trends.ok ? `Trends: ${trends.topics.length} topics` : `Trends: blocked (${trends.error})`,
    youtube.ok ? `YouTube: ${youtube.videos.length} reference videos` : `YouTube: ${youtube.error || "none"}`,
  ].join(" • ");

  return {
    topic,
    keywords,
    summary,
    requested: requested || null,
    sources: { reddit, trends, youtube },
    generatedAt: new Date().toISOString(),
  };
}

/*----------------------------------------------------------------------
  CLI wrapper.
----------------------------------------------------------------------*/
const isMain = process.argv[1] && path.basename(process.argv[1]) === "research-topic.mjs";
if (isMain) {
  const args = process.argv.slice(2);
  const justTrends = args.includes("--trends") || args.includes("-t");
  const topic = args.find((a) => !a.startsWith("-"));
  (async () => {
    if (justTrends) {
      const trends = await crawlTrends();
      console.log(JSON.stringify({ trends }, null, 2));
    } else {
      const res = await researchTopic(topic);
      console.log(JSON.stringify(res, null, 2));
    }
  })().catch((e) => {
    console.error("research-topic error:", e.message);
    process.exit(1);
  });
}
