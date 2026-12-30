// src/tests/dbContextAndCaching.test.js
import test from "node:test";
import assert from "node:assert/strict";
import DbContextResolver, {
  getActiveDbContext,
  updateDbContext,
  selectRelevantDbHistory,
} from "../ai/workflows/dbContextResolver.js";
import DbQueryCapabilityValidator from "../ai/workflows/dbQueryCapabilityValidator.js";
import {
  normalizeQuestionTemplate,
  lookupCachedOrLearnedIntent,
  recordLearnedIntent,
  clearIntentCache,
  CLASSIFIER_VERSION,
  INTENT_REGISTRY_VERSION,
} from "../ai/sql/intentCacheStore.js";
import sqlResultCache from "../ai/sql/sqlResultCache.js";
import sessionStore from "../ai/workflows/sessionStore.js";
import WorkflowManager from "../ai/workflows/workflowManager.js";

const MANAGER_USER = {
  emp_id: 264,
  employee_id: 277,
  user_id: 264,
  name: "Rahul Singh",
  role: "team_manager",
};

const MANAGER_SCOPE = {
  userId: "264",
  role: "manager",
  scopeVersion: "v1",
  managedTeamIds: [112],
  accessibleEmployeeIds: [2, 6, 10, 277, 460],
  employeeMap: {
    2: "Vinod Sharma",
    6: "Naman Kapoor",
    10: "Priya Sharma",
    277: "Rahul Singh",
    460: "Rahul Verma",
  },
  fetchedAt: Date.now(),
};

test("Structured DB Context: deterministic follow-ups, ambiguity, isolation, and expiration", async () => {
  const session = sessionStore.create({
    user: MANAGER_USER,
    scope: MANAGER_SCOPE,
  });

  updateDbContext(session, {
    intent: "attendance_history",
    resolvedParameters: {
      employee_name: "Naman Kapoor",
      date_range: "December",
    },
    question: "Show Naman's attendance for December",
    scope: MANAGER_SCOPE,
    rowCount: 15,
  });

  const ctx = getActiveDbContext(session);
  assert.equal(ctx.lastIntent, "attendance_history");
  assert.equal(ctx.activeEntities.employeeId, 6);
  assert.equal(ctx.activeEntities.employeeName, "Naman Kapoor");
  assert.equal(ctx.activeFilters.dateRange.label, "December");

  const resolver = new DbContextResolver();

  // 1. "Same for Rahul Verma." -> replaces employee, preserves December & attendance_history
  const rSame = await resolver.resolve({
    message: "Same for Rahul Verma.",
    session,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rSame.level, "deterministic");
  assert.equal(rSame.overrideParameters.employee_name, "Rahul Verma");
  assert.equal(rSame.overrideParameters.date_range, "December");

  // 2. "Same for Rahul" -> ambiguous across Rahul Singh & Rahul Verma -> Level 3 clarification
  const rAmbig = await resolver.resolve({
    message: "Same for Rahul",
    session,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rAmbig.needsClarification, true);
  assert.match(rAmbig.clarificationQuestion, /Rahul Singh/);
  assert.match(rAmbig.clarificationQuestion, /Rahul Verma/);

  // 3. "What about November?" -> replaces dateRange, preserves employee
  const rNov = await resolver.resolve({
    message: "What about November?",
    session,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rNov.level, "deterministic");
  assert.equal(rNov.overrideParameters.employee_name, "Naman Kapoor");
  assert.equal(rNov.overrideParameters.date_range, "November");

  // 4. "Only approved ones." -> applies status filter, preserves context
  const rStatus = await resolver.resolve({
    message: "Only approved ones.",
    session,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rStatus.level, "deterministic");
  assert.equal(rStatus.overrideParameters.status, "approved");
  assert.equal(rStatus.overrideParameters.employee_name, "Naman Kapoor");

  // 5. "Show the same report for my team." -> switches target_scope to team
  const rTeam = await resolver.resolve({
    message: "Show the same report for my team.",
    session,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rTeam.level, "deterministic");
  assert.equal(rTeam.overrideParameters.target_scope, "team");

  // 6. "Now show his timesheet." -> preserves employee name while changing operation
  const rPronoun = await resolver.resolve({
    message: "Now show his timesheet.",
    session,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rPronoun.level, "deterministic");
  assert.match(rPronoun.resolvedQuery, /Naman Kapoor's timesheet/i);

  // 7. Workflow isolation: switching to policy_qa prevents DB context bleed
  session.context = { lastWorkflow: "policy_qa" };
  const rPolicyBleed = await resolver.resolve({
    message: "What about November?",
    session,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rPolicyBleed.usedContext, false);
  assert.equal(rPolicyBleed.resolvedQuery, "What about November?");

  // 8. Relevant history selection filters out policy_qa turns
  const filtered = selectRelevantDbHistory([
    { role: "user", content: "Show Naman attendance", workflow: "db_qa" },
    { role: "user", content: "What is leave policy?", workflow: "policy_qa" },
    { role: "assistant", content: "Here is policy", workflow: "policy_qa" },
    { role: "assistant", content: "Naman attendance", workflow: "db_qa" },
  ]);
  assert.equal(filtered.length, 2);

  // 9. Context expiration
  session.state.dbContext.expiresAt = Date.now() - 1000;
  assert.equal(getActiveDbContext(session), null);
});

test("Intent Cache: entity normalization, non-cacheable guards, and version invalidation", () => {
  clearIntentCache({ clearDisk: true });

  const t1 = normalizeQuestionTemplate("Show Naman's attendance yesterday", ["Naman Kapoor", "Vinod Sharma"]);
  const t2 = normalizeQuestionTemplate("Show Vinod's attendance yesterday", ["Naman Kapoor", "Vinod Sharma"]);
  assert.equal(t1, t2);
  assert.match(t1, /<employee>/i);
  assert.match(t1, /<date>/i);

  // Record valid intent twice -> promoted & cached
  assert.equal(recordLearnedIntent("Show Naman's attendance yesterday", "attendance_history", { knownEmployeeNames: ["Naman Kapoor"] }), true);
  assert.equal(recordLearnedIntent("Show Vinod's attendance yesterday", "attendance_history", { knownEmployeeNames: ["Vinod Sharma"] }), true);

  assert.equal(
    lookupCachedOrLearnedIntent("Show Vinod's attendance yesterday", { knownEmployeeNames: ["Vinod Sharma"] }),
    "attendance_history"
  );

  // Conflicting domains prevent cache bypass
  assert.equal(
    lookupCachedOrLearnedIntent("Show Vinod's attendance yesterday", {
      knownEmployeeNames: ["Vinod Sharma"],
      routing: { hasConflictingDomains: true },
    }),
    null
  );

  // Version mismatch invalidates stale cache entries
  assert.equal(
    lookupCachedOrLearnedIntent("Show Vinod's attendance yesterday", {
      knownEmployeeNames: ["Vinod Sharma"],
      classifierVersion: "v999",
    }),
    null
  );
  assert.notEqual(CLASSIFIER_VERSION, "");
  assert.notEqual(INTENT_REGISTRY_VERSION, "");

  // Non-cacheable intents are rejected
  assert.equal(recordLearnedIntent("What is the weather?", "out_of_scope"), false);
  assert.equal(recordLearnedIntent("Approve Naman leave", "mutation_attempt"), false);
  assert.equal(recordLearnedIntent("Check status", "needs_clarification"), false);
  assert.equal(recordLearnedIntent("Show Naman timesheet and leave", "timesheet_details", { isAmbiguous: true }), false);
});

test("DB Query Capability Validator: continuous vs cumulative, unsupported capability, and insufficient data", async () => {
  const validator = new DbQueryCapabilityValidator();

  // 1. Current outside-office duration without continuous vs cumulative -> NEEDS_CLARIFICATION
  const rAmbigDur = await validator.validate({
    query: "Show employees outside the office for more than 1 hour",
    intent: "team_attendance_presence",
    tables: ["attendance", "attendance_keka"],
    user: MANAGER_USER,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rAmbigDur.status, "NEEDS_CLARIFICATION");
  assert.match(rAmbigDur.clarification_question, /currently outside continuously|total cumulative/i);

  // 2. Historical outside-office duration with attendance_history -> READY
  const rHistOk = await validator.validate({
    query: "Who all were out of office for more than 1 hour on 28th December?",
    intent: "attendance_history",
    tables: ["attendance", "attendance_keka"],
    user: MANAGER_USER,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rHistOk.status, "READY");
  assert.equal(rHistOk.calculationType, "cumulative_outside");

  // 3. attendance_exceptions does not have attendance_keka -> UNSUPPORTED_CAPABILITY
  const rUnsupported = await validator.validate({
    query: "Who all were out of office for more than 1 hour on 28th December?",
    intent: "attendance_exceptions",
    tables: ["attendance_exceptions", "attendance_exception_logs"],
    user: MANAGER_USER,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rUnsupported.status, "UNSUPPORTED_CAPABILITY");

  // 4. Data availability probe returning unavailable -> INSUFFICIENT_DATA
  const validatorWithProbe = new DbQueryCapabilityValidator({
    checkDataAvailabilityFn: async () => ({
      available: false,
      reason: "No punch logs exist for 2020.",
    }),
  });
  const rInsuff = await validatorWithProbe.validate({
    query: "Show Naman's attendance for Jan 2020",
    intent: "attendance_history",
    tables: ["attendance_keka"],
    user: MANAGER_USER,
    scope: MANAGER_SCOPE,
  });
  assert.equal(rInsuff.status, "INSUFFICIENT_DATA");
});

test("SQL Result Cache: user/scope isolation and invalidation", () => {
  sqlResultCache.clear();
  const baseId = {
    sql: "SELECT id FROM attendance_keka WHERE employee_id IN (6) LIMIT 10",
    parameters: { intent: "attendance_history" },
    userId: "264",
    role: "manager",
    scopeVersion: "v1",
    intent: "attendance_history",
  };

  sqlResultCache.set(baseId, {
    success: true,
    blocked: false,
    rowCount: 1,
    data: [{ id: 1 }],
    message: "Cached answer",
  });

  // Same user & scopeVersion hits cache
  assert.equal(sqlResultCache.get(baseId)?.message, "Cached answer");

  // Different user or scopeVersion misses cache
  assert.equal(sqlResultCache.get({ ...baseId, userId: "999" }), null);
  assert.equal(sqlResultCache.get({ ...baseId, scopeVersion: "v2" }), null);

  // Blocked/failed results are never cached
  assert.equal(
    sqlResultCache.set({ ...baseId, scopeVersion: "v3" }, { success: false, blocked: true, message: "Blocked" }),
    false
  );
  assert.equal(sqlResultCache.get({ ...baseId, scopeVersion: "v3" }), null);

  // Invalidate by user
  sqlResultCache.invalidate({ userId: "264" });
  assert.equal(sqlResultCache.get(baseId), null);
});

test("Session Store: atomic updates and safe snapshot omit raw token", () => {
  const created = sessionStore.create({
    user: MANAGER_USER,
    token: "secret-jwt-token",
    scope: MANAGER_SCOPE,
  });

  const updated = sessionStore.updateAtomic(created.sessionId, (s) => {
    s.state.testFlag = true;
  });
  assert.equal(updated.version, 1);
  assert.equal(updated.state.testFlag, true);

  const snap = sessionStore.exportSnapshot(created.sessionId);
  assert.equal("token" in snap, false);
  assert.equal(snap.state.testFlag, true);

  sessionStore.delete(created.sessionId);
});

test("End-to-End DB Context Integration: 'What about November?' reuses employee without re-asking", async () => {
  let sqlCalledCount = 0;
  const llm = {
    async generate(prompt) {
      if (prompt.includes("Senior Intent Classification Engine")) {
        return {
          success: true,
          text: JSON.stringify({
            status: "classified",
            intents: [{ intent: "attendance_history", confidence: 0.96, reason: "Attendance" }],
            needs_clarification: false,
            clarification_question: null,
          }),
        };
      }
      if (prompt.includes("Query Completeness Checker")) {
        return {
          success: true,
          text: JSON.stringify({
            status: "READY",
            intent: "attendance_history",
            confidence: 0.96,
            resolved_parameters: {
              employee_name: "Naman Kapoor",
              date_range: prompt.includes("November") ? "November" : "December",
            },
            missing_parameters: [],
            clarification_question: null,
            context_used: ["dbContext"],
            reason: "All params resolved.",
          }),
        };
      }
      if (prompt.includes("Stage 2 SQL Generation Engine")) {
        sqlCalledCount += 1;
        return {
          success: true,
          text: JSON.stringify({
            allowed: true,
            reason: "",
            sql: "SELECT ak.employeename, ak.logtime FROM attendance_keka ak WHERE ak.employee_id IN (6) LIMIT 10",
          }),
        };
      }
      if (prompt.includes("Database Result")) {
        return { success: true, text: "Verified attendance result." };
      }
      return { success: true, text: "db_qa" };
    },
  };

  const manager = new WorkflowManager(llm, async () => ({
    rows: [{ employeename: "Naman Kapoor", logtime: "2026-11-10T09:30:00+05:30" }],
  }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });

  const r1 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show Naman's attendance for December.",
  });
  assert.equal(r1.step, "answered");

  const r2 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "What about November?",
  });
  assert.equal(r2.step, "answered");
  assert.equal(sqlCalledCount, 2);

  const session = manager.getSession(init.sessionId);
  assert.equal(session.state.dbContext.activeFilters.dateRange.label, "November");
  assert.equal(session.state.dbContext.activeEntities.employeeName, "Naman Kapoor");
});
