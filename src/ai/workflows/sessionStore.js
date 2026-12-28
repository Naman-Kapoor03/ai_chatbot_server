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

  delete(sessionId) {
    return this.sessions.delete(sessionId);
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
