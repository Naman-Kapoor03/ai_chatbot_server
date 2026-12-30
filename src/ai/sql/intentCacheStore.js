// src/ai/sql/intentCacheStore.js
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { INTENT_TABLE_MAP } from "./schemaRegistry.js";

const LEARNED_FILE = path.join(os.tmpdir(), "tauras_learned_intents.json");
const PROMOTE_THRESHOLD = 2;
const INTENT_CACHE_MAX = 500;
const POLICY_CACHE_MAX = 200;
const POLICY_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

export const CLASSIFIER_VERSION = "v2";
export const INTENT_REGISTRY_VERSION = crypto
  .createHash("sha256")
  .update(Object.keys(INTENT_TABLE_MAP).sort().join(","))
  .digest("hex")
  .slice(0, 12);

const NON_CACHEABLE_INTENTS = new Set([
  "out_of_scope",
  "mutation_attempt",
  "needs_clarification",
]);

const intentCache = new Map();
const policyCache = new Map();
let learnedStore = null;

function loadLearnedStore() {
  if (learnedStore) return learnedStore;
  try {
    if (fs.existsSync(LEARNED_FILE)) {
      const raw = fs.readFileSync(LEARNED_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        learnedStore = parsed;
        return learnedStore;
      }
    }
  } catch {
    // Start fresh if file is missing or corrupt
  }
  learnedStore = {};
  return learnedStore;
}

function saveLearnedStore() {
  try {
    const dir = path.dirname(LEARNED_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(LEARNED_FILE, JSON.stringify(learnedStore, null, 2), "utf8");
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

function escapeRegExp(str = "") {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Normalize a user question into a reusable template by replacing dates, numbers,
 * and known/possessive employee names with `<EMPLOYEE>` while preserving domain keywords.
 */
export function normalizeQuestionTemplate(question = "", knownEmployeeNames = []) {
  let text = String(question || "")
    .replace(/[’']/g, "'")
    .trim();

  if (!text) return "";

  // Replace explicitly known employee names (longest first)
  if (Array.isArray(knownEmployeeNames) && knownEmployeeNames.length > 0) {
    const sorted = [...new Set(knownEmployeeNames.map((n) => String(n || "").trim()).filter(Boolean))]
      .sort((a, b) => b.length - a.length);
    for (const fullName of sorted) {
      const first = fullName.split(/\s+/)[0];
      const fullRe = new RegExp(`\\b${escapeRegExp(fullName)}(?:'s)?\\b`, "gi");
      text = text.replace(fullRe, "<EMPLOYEE>");
      if (first && first.length >= 3) {
        const firstRe = new RegExp(`\\b${escapeRegExp(first)}(?:'s)?\\b`, "gi");
        text = text.replace(firstRe, "<EMPLOYEE>");
      }
    }
  }

  // Replace possessive employee references like "Vinod's" or "Rahul ka/ki/ke"
  text = text
    .replace(/\b([A-Za-z][a-z]{2,20})'s\b/g, "<EMPLOYEE>")
    .replace(/\b([A-Z][a-z]{2,20})\s+(?:ka|ki|ke)\b/g, "<EMPLOYEE> $2");

  // Lowercase and normalize dates/numbers
  return text
    .toLowerCase()
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, "<DATE>")
    .replace(
      /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b/gi,
      "<DATE>"
    )
    .replace(
      /\b(?:today|yesterday|tomorrow|aaj|kal|parso|this week|last week|this month|last month|january|february|march|april|may|june|july|august|september|october|november|december)\b/gi,
      "<DATE>"
    )
    .replace(/\b\d+\b/g, "<NUM>")
    .replace(/[^\p{L}\p{N}<>\s]/gu, " ")
    .replace(/(?:<employee>\s*){2,}/gi, "<employee> ")
    .replace(/\s+/g, " ")
    .trim();
}

function isEntryValid(entry, { classifierVersion = CLASSIFIER_VERSION, registryVersion = INTENT_REGISTRY_VERSION } = {}) {
  if (!entry || typeof entry !== "object") return false;
  if (!entry.intent || NON_CACHEABLE_INTENTS.has(entry.intent)) return false;
  if (!Object.prototype.hasOwnProperty.call(INTENT_TABLE_MAP, entry.intent)) return false;
  if (entry.classifierVersion !== classifierVersion) return false;
  if (entry.registryVersion !== registryVersion) return false;
  return true;
}

export function lookupCachedOrLearnedIntent(
  question = "",
  {
    knownEmployeeNames = [],
    routing = null,
    classifierVersion = CLASSIFIER_VERSION,
    registryVersion = INTENT_REGISTRY_VERSION,
  } = {}
) {
  // Never bypass understanding when conflicting domain signals exist
  if (routing?.hasConflictingDomains) {
    return null;
  }

  const template = normalizeQuestionTemplate(question, knownEmployeeNames);
  if (!template) return null;

  if (intentCache.has(template)) {
    const cached = intentCache.get(template);
    if (isEntryValid(cached, { classifierVersion, registryVersion })) {
      cached.hitCount += 1;
      cached.lastUsedAt = Date.now();
      return cached.intent;
    }
    intentCache.delete(template);
  }

  const store = loadLearnedStore();
  const entry = store[template];
  if (
    entry &&
    (entry.hitCount ?? entry.hits ?? 0) >= PROMOTE_THRESHOLD &&
    isEntryValid(entry, { classifierVersion, registryVersion })
  ) {
    const promoted = {
      normalizedTemplate: template,
      intent: entry.intent,
      classifierVersion,
      registryVersion,
      confidence: entry.confidence ?? 0.9,
      hitCount: (entry.hitCount ?? entry.hits ?? 0) + 1,
      createdAt: entry.createdAt ?? Date.now(),
      lastUsedAt: Date.now(),
    };
    intentCache.set(template, promoted);
    return promoted.intent;
  }

  return null;
}

export function recordLearnedIntent(
  question = "",
  intent = "",
  {
    knownEmployeeNames = [],
    confidence = 0.9,
    routing = null,
    isAmbiguous = false,
    classifierVersion = CLASSIFIER_VERSION,
    registryVersion = INTENT_REGISTRY_VERSION,
  } = {}
) {
  if (
    isAmbiguous ||
    routing?.hasConflictingDomains ||
    !intent ||
    NON_CACHEABLE_INTENTS.has(intent) ||
    !Object.prototype.hasOwnProperty.call(INTENT_TABLE_MAP, intent)
  ) {
    return false;
  }

  const template = normalizeQuestionTemplate(question, knownEmployeeNames);
  if (!template || template.length < 4) return false;

  const now = Date.now();

  // Update LRU intent cache
  if (intentCache.size >= INTENT_CACHE_MAX) {
    const oldestKey = intentCache.keys().next().value;
    intentCache.delete(oldestKey);
  }
  const prevMem = intentCache.get(template);
  intentCache.set(template, {
    normalizedTemplate: template,
    intent,
    classifierVersion,
    registryVersion,
    confidence,
    hitCount: prevMem && prevMem.intent === intent ? prevMem.hitCount + 1 : 1,
    createdAt: prevMem?.createdAt ?? now,
    lastUsedAt: now,
  });

  // Update persistent learnedIntents store
  const store = loadLearnedStore();
  const existing = store[template];
  if (
    existing &&
    existing.intent === intent &&
    existing.classifierVersion === classifierVersion &&
    existing.registryVersion === registryVersion
  ) {
    existing.hitCount = (existing.hitCount ?? existing.hits ?? 1) + 1;
    existing.hits = existing.hitCount;
    existing.confidence = confidence;
    existing.lastUsedAt = now;
    existing.updatedAt = new Date(now).toISOString();
  } else {
    store[template] = {
      normalizedTemplate: template,
      intent,
      classifierVersion,
      registryVersion,
      confidence,
      hitCount: 1,
      hits: 1,
      createdAt: now,
      lastUsedAt: now,
      updatedAt: new Date(now).toISOString(),
    };
  }
  saveLearnedStore();
  return true;
}

export function getIntentCacheEntry(question = "", knownEmployeeNames = []) {
  const template = normalizeQuestionTemplate(question, knownEmployeeNames);
  return intentCache.get(template) || loadLearnedStore()[template] || null;
}

export function clearIntentCache({ clearDisk = false } = {}) {
  intentCache.clear();
  if (clearDisk) {
    learnedStore = {};
    try {
      if (fs.existsSync(LEARNED_FILE)) {
        fs.unlinkSync(LEARNED_FILE);
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function getCachedPolicyAnswer(question = "") {
  const key = normalizeQuestionTemplate(question);
  if (!key) return null;
  const cached = policyCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.createdAt > POLICY_CACHE_TTL_MS) {
    policyCache.delete(key);
    return null;
  }
  return cached.value;
}

export function setCachedPolicyAnswer(question = "", value = null) {
  if (!value || !value.message) return;
  const key = normalizeQuestionTemplate(question);
  if (!key) return;
  if (policyCache.size >= POLICY_CACHE_MAX) {
    const oldestKey = policyCache.keys().next().value;
    policyCache.delete(oldestKey);
  }
  policyCache.set(key, { value, createdAt: Date.now() });
}
