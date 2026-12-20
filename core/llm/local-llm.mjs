#!/usr/bin/env node
/**
 * explainer-video · core/llm/local-llm.mjs
 * Inbuilt, zero-API-key LLM from Hugging Face (Transformers.js / ONNX).
 *
 * Loads a small causal-LM text-generation model from the Hugging Face Hub
 * (default: Xenova/distilgpt2) and caches it locally under .cache/hf-models/.
 * All inference runs locally in Node.js — no external API, no API key, no
 * network after the first model download.
 *
 * If the model cannot be downloaded or loaded, all functions return null so
 * callers can fall back to the deterministic rule-based generator.
 */

import { pipeline, env } from "@xenova/transformers";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const MODEL_DIR = path.join(REPO_ROOT, ".cache", "hf-models");
const DEFAULT_MODEL = "Xenova/distilgpt2";

fs.mkdirSync(MODEL_DIR, { recursive: true });
env.localModelPath = MODEL_DIR;

let generator = null;
let initPromise = null;

/**
 * Load (download on first use) and cache the HF text-generation model.
 * Returns the pipeline or null if unavailable.
 */
export async function loadGenerator(model = DEFAULT_MODEL) {
  if (generator) return generator;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      generator = await pipeline("text-generation", model);
      return generator;
    } catch (err) {
      console.warn("[local-llm] Could not load HF model:", err.message);
      generator = null;
      return null;
    }
  })();
  return initPromise;
}

/**
 * Check whether the local LLM is available (model loaded).
 */
export async function isAvailable() {
  return (await loadGenerator()) !== null;
}

/**
 * Generate text from a prompt using the local HF model.
 * Returns the generated text or null if unavailable/failed.
 */
export async function generateText(prompt, { maxNewTokens = 256, temperature = 0.7 } = {}) {
  const gen = await loadGenerator();
  if (!gen) return null;
  try {
    const output = await gen(prompt, {
      max_new_tokens: maxNewTokens,
      temperature,
      do_sample: true,
      return_full_text: false,
    });
    return output[0]?.generated_text || null;
  } catch (err) {
    console.warn("[local-llm] Generation failed:", err.message);
    return null;
  }
}

/**
 * Unload the model to free memory.
 */
export function unload() {
  generator = null;
  initPromise = null;
}
