// src/ai/sql/sqlResultCache.js
import crypto from "crypto";
import { GLOBAL_INTENTS } from "../auth/scopeManager.js";

const DEFAULT_DYNAMIC_TTL_MS = Number(process.env.SQL_RESULT_CACHE_DYNAMIC_TTL_MS || 30 * 1000); // 30s
const DEFAULT_STATIC_TTL_MS = Number(process.env.SQL_RESULT_CACHE_STATIC_TTL_MS || 5 * 60 * 1000); // 5m
const MAX_CACHE_ENTRIES = 300;

const STATIC_REFERENCE_INTENTS = new Set([
  "holiday_calendar",
  "leave_policy",
  "organization_structure",
  "roster_configuration",
  "attendance_exception_config",
  "shift_requirements",
]);

class SqlResultCache {
  constructor() {
    this.cache = new Map();
  }

  normalizeSql(sql = "") {
    return String(sql || "").replace(/\s+/g, " ").trim();
  }

  buildKey({
    sql = "",
    parameters = {},
    userId = null,
    role = null,
    scopeVersion = null,
    dataVersion = "v1",
  } = {}) {
    const normalizedSql = this.normalizeSql(sql);
    const parameterHash = crypto
      .createHash("sha256")
      .update(JSON.stringify(parameters || {}))
      .digest("hex")
      .slice(0, 12);

    const identity = JSON.stringify({
      normalizedSql,
      parameterHash,
      userId: userId !== null && userId !== undefined ? String(userId) : "anon",
      role: String(role || "unknown"),
      scopeVersion: String(scopeVersion || "none"),
      dataVersion: String(dataVersion || "v1"),
    });

    return crypto.createHash("sha256").update(identity).digest("hex");
  }

  getTtlForIntent(intent = "") {
    if (STATIC_REFERENCE_INTENTS.has(intent) || GLOBAL_INTENTS.has(intent)) {
      return DEFAULT_STATIC_TTL_MS;
    }
    return DEFAULT_DYNAMIC_TTL_MS;
  }

  get(identityParams = {}) {
    const key = this.buildKey(identityParams);
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }

    // Revalidate authorization identity match
    if (
      String(entry.userId) !== String(identityParams.userId ?? "anon") ||
      String(entry.role) !== String(identityParams.role ?? "unknown") ||
      String(entry.scopeVersion) !== String(identityParams.scopeVersion ?? "none")
    ) {
      return null;
    }

    return entry.value;
  }

  set(identityParams = {}, value = null) {
    if (!value || value.blocked || value.staleScope || value.success === false) {
      return false;
    }

    const key = this.buildKey(identityParams);
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest);
    }

    const ttlMs = this.getTtlForIntent(identityParams.intent);
    this.cache.set(key, {
      userId: identityParams.userId !== null && identityParams.userId !== undefined
        ? String(identityParams.userId)
        : "anon",
      role: String(identityParams.role || "unknown"),
      scopeVersion: String(identityParams.scopeVersion || "none"),
      intent: identityParams.intent || null,
      value,
      createdAt: Date.now(),
      expiresAt: Date.now() + ttlMs,
    });
    return true;
  }

  invalidate({ userId = null, scopeVersion = null } = {}) {
    if (!userId && !scopeVersion) {
      this.cache.clear();
      return;
    }
    for (const [k, entry] of this.cache.entries()) {
      const matchUser = userId && String(entry.userId) === String(userId);
      const matchScope = scopeVersion && String(entry.scopeVersion) === String(scopeVersion);
      if (matchUser || matchScope) {
        this.cache.delete(k);
      }
    }
  }

  clear() {
    this.cache.clear();
  }
}

export default new SqlResultCache();
