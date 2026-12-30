// src/ai/workflows/sessionStore.js
import crypto from "crypto";

const DEFAULT_TTL_MS = 60 * 60 * 1000; // 1 hour

class SessionStore {
  constructor(ttlMs = DEFAULT_TTL_MS) {
    this.sessions = new Map();
    this.ttlMs = ttlMs;
  }

  create(initialData = {}) {
    this.cleanup();
    const sessionId = crypto.randomUUID();
    const now = Date.now();
    const session = {
      sessionId,
      workflow: null,
      step: null,
      subStep: null,
      user: null,
      token: null,
      scope: null,
      scopeInvalidated: false,
      state: {},
      history: [],
      createdAt: now,
      updatedAt: now,
      ...initialData,
    };
    this.sessions.set(sessionId, session);
    return session;
  }

  get(sessionId) {
    if (!sessionId) return null;
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    if (Date.now() - session.updatedAt > this.ttlMs) {
      this.sessions.delete(sessionId);
      return null;
    }
    return session;
  }

  getOrCreate(sessionId) {
    const existing = this.get(sessionId);
    if (existing) return existing;
    return this.create(sessionId ? { sessionId } : {});
  }

  save(session) {
    session.updatedAt = Date.now();
    this.sessions.set(session.sessionId, session);
    return session;
  }

  /**
   * Atomically update a session state object with optimistic version tracking.
   */
  updateAtomic(sessionId, updaterFn) {
    const session = this.getOrCreate(sessionId);
    const nextVersion = Number(session.version || 0) + 1;
    if (typeof updaterFn === "function") {
      updaterFn(session);
    }
    session.version = nextVersion;
    return this.save(session);
  }

  /**
   * Export a safe, JSON-serializable snapshot (never including raw auth tokens).
   */
  exportSnapshot(sessionId) {
    const session = this.get(sessionId);
    if (!session) return null;
    const { token: _omittedToken, ...safeSession } = session;
    return JSON.parse(JSON.stringify(safeSession));
  }

  delete(sessionId) {
    return this.sessions.delete(sessionId);
  }

  invalidateManagerScope(managerId) {
    if (!managerId) return 0;
    const target = String(managerId);
    let count = 0;
    for (const session of this.sessions.values()) {
      const sessionMgrId =
        session.scope?.userId ??
        session.user?.emp_id ??
        session.user?.empId ??
        session.user?.id ??
        null;
      if (sessionMgrId !== null && String(sessionMgrId) === target) {
        session.scopeInvalidated = true;
        count += 1;
      }
    }
    return count;
  }

  cleanup() {
    const now = Date.now();
    for (const [id, session] of this.sessions.entries()) {
      if (now - session.updatedAt > this.ttlMs) {
        this.sessions.delete(id);
      }
    }
  }
}

export default new SessionStore();
