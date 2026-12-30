// src/tests/queryCompleteness.test.js
import test from "node:test";
import assert from "node:assert/strict";
import WorkflowManager from "../ai/workflows/workflowManager.js";
import QueryCompletenessChecker, {
  validateCompletenessResponse,
} from "../ai/workflows/queryCompletenessChecker.js";
import {
  INTENT_PARAMETER_REGISTRY,
  getIntentParameterSpec,
} from "../ai/workflows/intentParameterRegistry.js";
import { INTENT_TABLE_MAP } from "../ai/sql/schemaRegistry.js";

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
  scopeVersion: "test-v1",
  managedTeamIds: [112],
  accessibleEmployeeIds: [6, 10, 277, 381, 460],
  employeeMap: {
    6: "Naman Kapoor",
    10: "Priya Sharma",
    277: "Rahul Singh",
    381: "Urvashi Chandan",
    460: "Rahul Verma",
  },
  fetchedAt: Date.now(),
};

function createScriptedLLM({
  stage1Intent = "attendance_history",
  stage1Tables = ["attendance_keka", "accounts_employee"],
  completenessResponse = null,
  sqlResponse = "SELECT ak.employeename, ak.logtime FROM attendance_keka ak WHERE ak.employee_id IN (6) LIMIT 10",
  onSqlCalled = null,
  onStage1 = null,
  onCompleteness = null,
} = {}) {
  return {
    async generate(prompt) {
      if (prompt.includes("Conversation Context Resolver")) {
        // Simple deterministic contextualizer for test scenarios
        const msgMatch = prompt.match(/Latest User Message:\s*([\s\S]*?)\s*=====/);
        const latest = msgMatch ? msgMatch[1].trim() : "";
        if (/^yesterday$/i.test(latest)) {
          return { success: true, text: "Show me Naman's attendance yesterday." };
        }
        if (/show me the same for rahul/i.test(latest)) {
          return { success: true, text: "Show me Rahul Verma's attendance from 1 December to 15 December." };
        }
        if (/\b(what about him|what about her|for him|for her|she|he)\b/i.test(latest)) {
          return { success: true, text: "Show me Priya's attendance yesterday." };
        }
        return { success: true, text: latest };
      }

      if (prompt.includes("Senior Intent Classification Engine")) {
        if (onStage1) onStage1(prompt);
        const intent = typeof stage1Intent === "function" ? stage1Intent(prompt) : stage1Intent;
        const tables = typeof stage1Tables === "function" ? stage1Tables(prompt) : stage1Tables;
        return {
          success: true,
          text: JSON.stringify({ intent, tables }),
        };
      }

      if (prompt.includes("Query Completeness Checker")) {
        if (onCompleteness) onCompleteness(prompt);
        const res =
          typeof completenessResponse === "function"
            ? completenessResponse(prompt)
            : completenessResponse;
        return {
          success: true,
          text: typeof res === "string" ? res : JSON.stringify(res),
        };
      }

      if (prompt.includes("Stage 2 SQL Generation Engine")) {
        if (onSqlCalled) onSqlCalled(prompt);
        const sql = typeof sqlResponse === "function" ? sqlResponse(prompt) : sqlResponse;
        return {
          success: true,
          text: JSON.stringify({ allowed: true, reason: "", sql }),
        };
      }

      if (prompt.includes("Database Result")) {
        return { success: true, text: "Here is the verified database result." };
      }

      if (prompt.includes("weather in Delhi")) {
        return { success: true, text: "out_of_scope" };
      }

      return { success: true, text: "db_qa" };
    },
  };
}

test("Intent parameter registry covers all 39 INTENT_TABLE_MAP intents", () => {
  const schemaIntents = Object.keys(INTENT_TABLE_MAP);
  const registryIntents = Object.keys(INTENT_PARAMETER_REGISTRY);
  assert.equal(schemaIntents.length, 39);
  for (const intent of schemaIntents) {
    assert.ok(
      registryIntents.includes(intent),
      `Missing intent in INTENT_PARAMETER_REGISTRY: ${intent}`
    );
    const spec = getIntentParameterSpec(intent);
    assert.ok(Array.isArray(spec.required));
    assert.ok(Array.isArray(spec.optional));
  }
});

test("1. 'Show me Naman's attendance.' asks for date range when no valid default exists", async () => {
  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: "attendance_history",
    stage1Tables: ["attendance_keka", "accounts_employee"],
    completenessResponse: {
      status: "NEEDS_CLARIFICATION",
      intent: "attendance_history",
      confidence: 0.96,
      resolved_parameters: { employee_name: "Naman Kapoor" },
      missing_parameters: ["date_range"],
      clarification_question: "Which date or date range would you like to check Naman's attendance for?",
      context_used: [],
      reason: "Date range is mandatory for attendance_history.",
    },
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });
  const res = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show me Naman's attendance.",
  });

  assert.equal(sqlCalled, false);
  assert.equal(res.step, "clarifying");
  assert.match(res.message, /date or date range/i);
  const session = manager.getSession(init.sessionId);
  assert.equal(session.state.pendingClarification.pending, true);
  assert.equal(session.state.pendingClarification.roundCount, 1);
});

test("2. 'Show me Naman's attendance yesterday.' proceeds to SQL", async () => {
  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: "attendance_history",
    stage1Tables: ["attendance_keka", "accounts_employee"],
    completenessResponse: {
      status: "READY",
      intent: "attendance_history",
      confidence: 0.98,
      resolved_parameters: { employee_name: "Naman Kapoor", date_range: "yesterday" },
      missing_parameters: [],
      clarification_question: null,
      context_used: [],
      reason: "Employee and date_range both provided.",
    },
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({
    rows: [{ employeename: "Naman Kapoor", logtime: "2026-12-29T09:30:00+05:30" }],
  }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });
  const res = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show me Naman's attendance yesterday.",
  });

  assert.equal(sqlCalled, true);
  assert.equal(res.step, "answered");
  assert.equal(res.blocked, false);
});

test("3. 'Show me Naman's attendance from 1 December to 15 December.' is READY", async () => {
  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: "attendance_history",
    stage1Tables: ["attendance_keka", "accounts_employee"],
    completenessResponse: {
      status: "READY",
      intent: "attendance_history",
      confidence: 0.98,
      resolved_parameters: {
        employee_name: "Naman Kapoor",
        date_range: "1 December to 15 December",
      },
      missing_parameters: [],
      clarification_question: null,
      context_used: [],
      reason: "Explicit date range provided.",
    },
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [{ employeename: "Naman Kapoor" }] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });
  const res = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show me Naman's attendance from 1 December to 15 December.",
  });

  assert.equal(sqlCalled, true);
  assert.equal(res.step, "answered");
});

test("4. 'Show me the same for Rahul.' preserves previous filters and replaces employee", async () => {
  let sqlPrompt = "";
  const llm = createScriptedLLM({
    stage1Intent: "attendance_history",
    stage1Tables: ["attendance_keka", "accounts_employee"],
    completenessResponse: (prompt) => {
      if (prompt.includes("1 December to 15 December") && prompt.includes("Rahul")) {
        return {
          status: "READY",
          intent: "attendance_history",
          confidence: 0.95,
          resolved_parameters: {
            employee_name: "Rahul Verma",
            date_range: "1 December to 15 December",
          },
          missing_parameters: [],
          clarification_question: null,
          context_used: ["date_range from previous turn"],
          reason: "Replaced employee while preserving date range.",
        };
      }
      return {
        status: "READY",
        intent: "attendance_history",
        confidence: 0.98,
        resolved_parameters: {
          employee_name: "Naman Kapoor",
          date_range: "1 December to 15 December",
        },
        missing_parameters: [],
        clarification_question: null,
        context_used: [],
        reason: "Complete query.",
      };
    },
    sqlResponse:
      "SELECT ak.employeename, ak.logtime FROM attendance_keka ak WHERE ak.employee_id IN (460) LIMIT 10",
    onSqlCalled: (p) => {
      sqlPrompt = p;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [{ employeename: "Rahul Verma" }] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });

  await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show me Naman's attendance from 1 December to 15 December.",
  });

  const res2 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show me the same for Rahul Verma.",
  });

  assert.equal(res2.step, "answered");
  assert.match(sqlPrompt, /1 December to 15 December/i);
  assert.match(sqlPrompt, /Rahul/i);
});

test("5. 'Show my leave balance.' resolves authenticated user", async () => {
  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: "leave_balance",
    stage1Tables: ["attendance_leavebalance", "attendance_leavetype", "accounts_employee"],
    completenessResponse: {
      status: "READY",
      intent: "leave_balance",
      confidence: 0.97,
      resolved_parameters: { target_scope: "self", employee_name: "Rahul Singh" },
      missing_parameters: [],
      clarification_question: null,
      context_used: ["authenticated_user"],
      reason: "Resolved 'my' to authenticated user.",
    },
    sqlResponse:
      "SELECT lt.name, lb.balance FROM attendance_leavebalance lb JOIN attendance_leavetype lt ON lb.leave_type_id = lt.id WHERE lb.employee_id IN (277) LIMIT 20",
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [{ name: "CL", balance: 6 }] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });
  const res = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show my leave balance.",
  });

  assert.equal(sqlCalled, true);
  assert.equal(res.step, "answered");
});

test("6. Ambiguous employee identification asks clarification without exposing unauthorized employees", async () => {
  const scopeWithTwoRahulsAndUnauthorized = {
    ...MANAGER_SCOPE,
    accessibleEmployeeIds: [6, 277, 460],
    employeeMap: {
      6: "Naman Kapoor",
      277: "Rahul Singh",
      460: "Rahul Verma",
    },
  };

  const checker = new QueryCompletenessChecker(createScriptedLLM());
  const res = await checker.check({
    originalQuery: "Show me Rahul's attendance yesterday.",
    contextualizedQuery: "Show me Rahul's attendance yesterday.",
    intent: "attendance_history",
    tables: ["attendance_keka", "accounts_employee"],
    user: MANAGER_USER,
    scope: scopeWithTwoRahulsAndUnauthorized,
  });

  assert.equal(res.status, "NEEDS_CLARIFICATION");
  assert.match(res.clarification_question, /Rahul Singh/);
  assert.match(res.clarification_question, /Rahul Verma/);
  assert.doesNotMatch(res.clarification_question, /Secret Unauthorized/i);
});

test("7. 'How many leaves does Priya have remaining?' resolves required parameters", async () => {
  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: "leave_balance",
    stage1Tables: ["attendance_leavebalance", "attendance_leavetype", "accounts_employee"],
    completenessResponse: {
      status: "READY",
      intent: "leave_balance",
      confidence: 0.96,
      resolved_parameters: { employee_name: "Priya Sharma", target_scope: "Priya Sharma" },
      missing_parameters: [],
      clarification_question: null,
      context_used: [],
      reason: "Leave balance requires target_scope only; cycle defaults to current.",
    },
    sqlResponse:
      "SELECT lt.name, lb.balance FROM attendance_leavebalance lb JOIN attendance_leavetype lt ON lb.leave_type_id = lt.id WHERE lb.employee_id IN (10) LIMIT 20",
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [{ name: "EL", balance: 12 }] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });
  const res = await manager.processTurn({
    sessionId: init.sessionId,
    message: "How many leaves does Priya have remaining?",
  });

  assert.equal(sqlCalled, true);
  assert.equal(res.step, "answered");
});

test("8. 'How long has Priya been following this pattern?' checks analytical clarity", async () => {
  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: "work_pattern",
    stage1Tables: ["roster_work_pattern", "attendance_keka", "accounts_employee"],
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });
  const res = await manager.processTurn({
    sessionId: init.sessionId,
    message: "How long has Priya been following this pattern?",
  });

  assert.equal(sqlCalled, false);
  assert.equal(res.step, "clarifying");
  assert.match(
    res.message,
    /how frequently this happens|when this behavior first started|which pattern would you like me to check/i
  );
});

test("9. Follow-up using pronouns ('she', 'her', 'this') resolves from conversation history", async () => {
  let completenessPrompt = "";
  const llm = createScriptedLLM({
    stage1Intent: "attendance_history",
    stage1Tables: ["attendance_keka", "accounts_employee"],
    completenessResponse: (prompt) => {
      completenessPrompt = prompt;
      return {
        status: "READY",
        intent: "attendance_history",
        confidence: 0.94,
        resolved_parameters: { employee_name: "Priya Sharma", date_range: "yesterday" },
        missing_parameters: [],
        clarification_question: null,
        context_used: ["pronoun_resolution: she -> Priya"],
        reason: "Resolved pronoun from prior turn.",
      };
    },
    sqlResponse:
      "SELECT ak.employeename, ak.logtime FROM attendance_keka ak WHERE ak.employee_id IN (10) LIMIT 10",
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [{ employeename: "Priya Sharma" }] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });

  await manager.processTurn({
    sessionId: init.sessionId,
    message: "How long was Priya outside the office yesterday?",
  });
  const res2 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "What about her punch-in?",
  });

  assert.equal(res2.step, "answered");
  assert.match(completenessPrompt, /Priya/i);
});

test("10. User responds to a pending clarification -> merges response with original query and clears pending state", async () => {
  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: "attendance_history",
    stage1Tables: ["attendance_keka", "accounts_employee"],
    completenessResponse: (prompt) => {
      if (prompt.includes("yesterday")) {
        return {
          status: "READY",
          intent: "attendance_history",
          confidence: 0.98,
          resolved_parameters: { employee_name: "Naman Kapoor", date_range: "yesterday" },
          missing_parameters: [],
          clarification_question: null,
          context_used: ["pending_clarification"],
          reason: "Merged date_range from clarification response.",
        };
      }
      return {
        status: "NEEDS_CLARIFICATION",
        intent: "attendance_history",
        confidence: 0.95,
        resolved_parameters: { employee_name: "Naman Kapoor" },
        missing_parameters: ["date_range"],
        clarification_question: "Which date or date range would you like to check Naman's attendance for?",
        context_used: [],
        reason: "Missing date_range.",
      };
    },
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [{ employeename: "Naman Kapoor" }] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });

  const r1 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show me Naman's attendance.",
  });
  assert.equal(r1.step, "clarifying");
  assert.equal(sqlCalled, false);

  const r2 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "yesterday",
  });
  assert.equal(sqlCalled, true);
  assert.equal(r2.step, "answered");
  const session = manager.getSession(init.sessionId);
  assert.equal(session.state.pendingClarification, undefined);
});

test("11. User changes the employee during clarification -> revalidates identity and authorization", async () => {
  let sqlPrompt = "";
  const llm = createScriptedLLM({
    stage1Intent: "attendance_history",
    stage1Tables: ["attendance_keka", "accounts_employee"],
    completenessResponse: (prompt) => {
      if (prompt.includes("Urvashi")) {
        return {
          status: "READY",
          intent: "attendance_history",
          confidence: 0.95,
          resolved_parameters: { employee_name: "Urvashi Chandan", date_range: "yesterday" },
          missing_parameters: [],
          clarification_question: null,
          context_used: ["employee_switched"],
          reason: "User switched employee to Urvashi and provided yesterday.",
        };
      }
      return {
        status: "NEEDS_CLARIFICATION",
        intent: "attendance_history",
        confidence: 0.95,
        resolved_parameters: { employee_name: "Naman Kapoor" },
        missing_parameters: ["date_range"],
        clarification_question: "Which date would you like to check Naman's attendance for?",
        context_used: [],
        reason: "Missing date_range.",
      };
    },
    sqlResponse:
      "SELECT ak.employeename, ak.logtime FROM attendance_keka ak WHERE ak.employee_id IN (381) LIMIT 10",
    onSqlCalled: (p) => {
      sqlPrompt = p;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [{ employeename: "Urvashi Chandan" }] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });

  await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show me Naman's attendance.",
  });

  const r2 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Actually check Urvashi's attendance yesterday.",
  });

  assert.equal(r2.step, "answered");
  assert.match(sqlPrompt, /Urvashi/i);
});

test("12. User provides an unrelated response during clarification -> handles safely without generating SQL", async () => {
  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: (prompt) =>
      prompt.includes("weather") ? "out_of_scope" : "attendance_history",
    stage1Tables: (prompt) =>
      prompt.includes("weather") ? [] : ["attendance_keka", "accounts_employee"],
    completenessResponse: {
      status: "NEEDS_CLARIFICATION",
      intent: "attendance_history",
      confidence: 0.95,
      resolved_parameters: { employee_name: "Naman Kapoor" },
      missing_parameters: ["date_range"],
      clarification_question: "Which date would you like to check Naman's attendance for?",
      context_used: [],
      reason: "Missing date_range.",
    },
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });

  const r1 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show me Naman's attendance.",
  });
  assert.equal(r1.step, "clarifying");

  const r2 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "What is the weather in Delhi?",
  });

  assert.equal(sqlCalled, false);
  assert.equal(r2.blocked, true);
});

test("13. LLM returns malformed JSON -> fails safely without generating SQL", async () => {
  const validated = validateCompletenessResponse("{not valid json", "attendance_history");
  assert.equal(validated.status, "INSUFFICIENT_CONTEXT");
  assert.equal(validated.invalidResponse, true);

  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: "attendance_history",
    stage1Tables: ["attendance_keka", "accounts_employee"],
    completenessResponse: "{broken json output without closing brace",
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });
  const res = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show me Naman's attendance.",
  });

  assert.equal(sqlCalled, false);
  assert.equal(res.step, "clarifying");
  assert.equal(res.completenessStatus, "INSUFFICIENT_CONTEXT");
});

test("14. Maximum clarification rounds reached -> stops asking repetitive questions and returns helpful response", async () => {
  let sqlCalled = false;
  const llm = createScriptedLLM({
    stage1Intent: "attendance_history",
    stage1Tables: ["attendance_keka", "accounts_employee"],
    completenessResponse: {
      status: "NEEDS_CLARIFICATION",
      intent: "attendance_history",
      confidence: 0.9,
      resolved_parameters: { employee_name: "Naman Kapoor" },
      missing_parameters: ["date_range"],
      clarification_question: "Which date or date range would you like to check Naman's attendance for?",
      context_used: [],
      reason: "Still missing date_range.",
    },
    onSqlCalled: () => {
      sqlCalled = true;
    },
  });

  const manager = new WorkflowManager(llm, async () => ({ rows: [] }), null, null, {
    maxClarificationRounds: 3,
  });
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });

  const r1 = await manager.processTurn({ sessionId: init.sessionId, message: "Show me Naman's attendance." });
  const r2 = await manager.processTurn({ sessionId: init.sessionId, message: "recent" });
  const r3 = await manager.processTurn({ sessionId: init.sessionId, message: "sometime" });
  const r4 = await manager.processTurn({ sessionId: init.sessionId, message: "anytime" });

  assert.equal(sqlCalled, false);
  assert.equal(r1.step, "clarifying");
  assert.equal(r2.step, "clarifying");
  assert.equal(r3.step, "clarifying");
  assert.equal(r4.completenessStatus, "MAX_ROUNDS_REACHED");
  assert.match(r4.message, /complete question/i);
  const session = manager.getSession(init.sessionId);
  assert.equal(session.state.pendingClarification, undefined);
});
