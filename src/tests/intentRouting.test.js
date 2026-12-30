// src/tests/intentRouting.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeIntentQuery,
  evaluateIntentRouting,
  RULE_CATEGORIES,
} from "../ai/sql/intentRuleEngine.js";
import SqlBuilder, {
  validateStage1ClassificationResponse,
} from "../ai/sql/sqlBuilder.js";
import { INTENT_TABLE_MAP, TABLE_SCHEMAS } from "../ai/sql/schemaRegistry.js";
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
  scopeVersion: "test-v1",
  managedTeamIds: [112],
  accessibleEmployeeIds: [2, 6, 10, 277],
  employeeMap: {
    2: "Vinod Sharma",
    6: "Naman Kapoor",
    10: "Priya Sharma",
    277: "Rahul Singh",
  },
  fetchedAt: Date.now(),
};

test("Query normalization preserves names & domain terms while normalizing Hinglish/English", () => {
  const n1 = normalizeIntentQuery("  Vinod's   Time Sheet?? ");
  assert.equal(n1.normalizedQuery, "vinod's timesheet");

  const n2 = normalizeIntentQuery("Rahul ka Comp-Off regularisation!");
  assert.equal(n2.normalizedQuery, "rahul ka compoff regularization");
});

test("A. Broad Regex Conflict Tests: broad phrases never override domain terms", async () => {
  // Broad phrase alone still routes to LLM (not fast-path)
  const rProfile = evaluateIntentRouting("Tell me about Vinod Sharma");
  assert.equal(rProfile.routingMode, "llm_with_candidates");
  assert.ok(rProfile.matchedRules.some((r) => r.category === RULE_CATEGORIES.BROAD_CONVERSATIONAL));

  // Broad phrase + domain term extracts domain candidate and routes to LLM
  const cases = [
    {
      query: "Tell me about Vinod Sharma timesheet",
      expectedIntent: "timesheet_details",
      expectedTable: "weekly_timesheet",
    },
    {
      query: "Tell me about Vinod Sharma attendance",
      expectedIntent: "attendance_history",
      expectedTable: "attendance_keka",
    },
    {
      query: "Tell me about Vinod Sharma leave balance",
      expectedIntent: "leave_balance",
      expectedTable: "attendance_leavebalance",
    },
    {
      query: "Tell me about Vinod Sharma shift",
      expectedIntent: "shift_details",
      expectedTable: "attendance_shift",
    },
    {
      query: "Tell me about Vinod Sharma",
      expectedIntent: "employee_details",
      expectedTable: "accounts_employee",
    },
  ];

  for (const c of cases) {
    assert.equal(
      evaluateIntentRouting(c.query).routingMode,
      "llm_with_candidates",
      `Expected llm_with_candidates routing for "${c.query}"`
    );
    const sb = new SqlBuilder({
      async generate(prompt) {
        assert.match(prompt, /Senior Intent Classification Engine/);
        return {
          success: true,
          text: JSON.stringify({
            status: "classified",
            intents: [{ intent: c.expectedIntent, confidence: 0.96, reason: "Domain operation" }],
            needs_clarification: false,
            clarification_question: null,
          }),
        };
      },
    });
    const res = await sb.classifyIntentAndTables(c.query);
    assert.equal(res.intent, c.expectedIntent);
    assert.ok(res.tables.includes(c.expectedTable));
  }
});

test("B. Entity & Domain Ordering Tests: English & Hinglish word orders", async () => {
  const orderingCases = [
    { query: "Vinod ka timesheet dikhao", intent: "timesheet_details" },
    { query: "Timesheet dikhao Vinod ka", intent: "timesheet_details" },
    { query: "Attendance batao Vinod ki", intent: "attendance_history" },
    { query: "Rahul ki leave balance kya hai?", intent: "leave_balance" },
    { query: "Vinod Sharma ka weekly work hours dikhao", intent: "timesheet_details" },
  ];

  for (const c of orderingCases) {
    const routing = evaluateIntentRouting(c.query);
    assert.ok(
      routing.candidateIntents.includes(c.intent),
      `Expected candidate "${c.intent}" for "${c.query}", got ${JSON.stringify(routing.candidateIntents)}`
    );
    assert.equal(routing.routingMode, "llm_with_candidates");
  }
});

test("C. Multi-Signal & Multi-Intent Recognition + Safe Independent Execution", async () => {
  const multiQueries = [
    {
      query: "Show Vinod's employee details and attendance",
      intents: ["employee_details", "attendance_history"],
    },
    {
      query: "Show Rahul's timesheet and leave balance",
      intents: ["timesheet_details", "leave_balance"],
    },
    {
      query: "Show Priya's attendance and shift details",
      intents: ["attendance_history", "shift_details"],
    },
  ];

  for (const mq of multiQueries) {
    const routing = evaluateIntentRouting(mq.query);
    assert.equal(routing.hasConflictingDomains, true);
    assert.equal(routing.routingMode, "llm_with_candidates");

    const sb = new SqlBuilder({
      async generate() {
        return {
          success: true,
          text: JSON.stringify({
            status: "classified",
            intents: mq.intents.map((i) => ({ intent: i, confidence: 0.94, reason: "Multi-domain" })),
            needs_clarification: false,
            clarification_question: null,
          }),
        };
      },
    });
    const res = await sb.classifyIntentAndTables(mq.query);
    assert.equal(res.isMultiIntent, true);
    assert.deepEqual(
      res.intentPlans.map((p) => p.intent),
      mq.intents
    );
  }

  // Integration: DbQaWorkflow executes each intent independently with its own tables
  const stage2TablesSeen = [];
  const llm = {
    async generate(prompt) {
      if (prompt.includes("Senior Intent Classification Engine")) {
        return {
          success: true,
          text: JSON.stringify({
            status: "classified",
            intents: [
              { intent: "employee_details", confidence: 0.95, reason: "Profile" },
              { intent: "attendance_history", confidence: 0.94, reason: "Attendance" },
            ],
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
            intent: "employee_details",
            confidence: 0.95,
            resolved_parameters: { employee_name: "Vinod Sharma", date_range: "December" },
            missing_parameters: [],
            clarification_question: null,
            context_used: [],
            reason: "All params present.",
          }),
        };
      }
      if (prompt.includes("Stage 2 SQL Generation Engine")) {
        if (/Selected Stage 1 intent:\s*employee_details/.test(prompt)) {
          stage2TablesSeen.push("employee_details");
          assert.equal(/-\s+attendance_keka\s+\(/.test(prompt), false);
          return {
            success: true,
            text: JSON.stringify({
              allowed: true,
              reason: "",
              sql: "SELECT e.employee_code FROM accounts_employee e WHERE e.id IN (2) LIMIT 10",
            }),
          };
        }
        if (/Selected Stage 1 intent:\s*attendance_history/.test(prompt)) {
          stage2TablesSeen.push("attendance_history");
          return {
            success: true,
            text: JSON.stringify({
              allowed: true,
              reason: "",
              sql: "SELECT ak.employeename, ak.logtime FROM attendance_keka ak WHERE ak.employee_id IN (2) LIMIT 10",
            }),
          };
        }
      }
      if (prompt.includes("Database Result")) {
        return { success: true, text: "Verified result block." };
      }
      return { success: true, text: "db_qa" };
    },
  };

  const manager = new WorkflowManager(llm, async () => ({
    rows: [{ employee_code: "GXI/EC-002", employeename: "Vinod Sharma" }],
  }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });
  const res = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show Vinod's employee details and attendance for December.",
  });

  assert.equal(res.step, "answered");
  assert.equal(res.isMultiIntent, true);
  assert.deepEqual(stage2TablesSeen, ["employee_details", "attendance_history"]);
});

test("D. Exact Fast-Path Tests: unambiguous rules skip LLM, conflicting rules do not", async () => {
  const fastQueries = [
    { query: "Show my leave balance.", intent: "leave_balance" },
    { query: "How many casual leaves do I have?", intent: "leave_balance" },
    { query: "Show pending leaves", intent: "pending_leaves" },
    { query: "Show pending timesheets", intent: "pending_timesheets" },
  ];

  for (const fq of fastQueries) {
    let llmCalled = false;
    const sb = new SqlBuilder({
      async generate() {
        llmCalled = true;
        return { success: true, text: "{}" };
      },
    });
    const res = await sb.classifyIntentAndTables(fq.query);
    assert.equal(llmCalled, false, `Fast-path should NOT call LLM for "${fq.query}"`);
    assert.equal(res.intent, fq.intent);
    assert.deepEqual(res.tables, [...new Set(INTENT_TABLE_MAP[fq.intent])]);
  }

  // Conflicting domain signal prevents fast-path
  const mixed = evaluateIntentRouting("Show my leave balance and pending timesheets");
  assert.equal(mixed.routingMode, "llm_with_candidates");
});

test("E. Regression Tests: 39 intents, 45 tables, mutation & out_of_scope preserved", async () => {
  assert.equal(Object.keys(INTENT_TABLE_MAP).length, 39);
  assert.equal(Object.keys(TABLE_SCHEMAS).length, 45);

  const sb = new SqlBuilder({
    async generate() {
      return {
        success: true,
        text: JSON.stringify({
          status: "classified",
          intents: [{ intent: "out_of_scope", confidence: 0.99, reason: "Unrelated" }],
          needs_clarification: false,
          clarification_question: null,
        }),
      };
    },
  });

  const mut = await sb.classifyIntentAndTables("Approve Naman's leave");
  assert.equal(mut.intent, "mutation_attempt");

  const oos = await sb.classifyIntentAndTables("What is the weather in Tokyo?");
  assert.equal(oos.intent, "out_of_scope");
});

test("F. LLM & Routing Edge Cases: invalid intent, malformed JSON, timeout, and out-of-candidate valid intent", async () => {
  // 1. Unknown intent outside 39-intent catalog -> rejected safely
  const invalidIntent = validateStage1ClassificationResponse({
    status: "classified",
    intents: [{ intent: "payroll_salary_secret", confidence: 0.99, reason: "Hallucinated" }],
  });
  assert.equal(invalidIntent.valid, false);

  // 2. Malformed JSON from LLM -> fails safely, no SQL
  const sbMalformed = new SqlBuilder({
    async generate() {
      return { success: true, text: "{not valid json" };
    },
  });
  const resMalformed = await sbMalformed.prepareStage1("Random unmapped HR question", MANAGER_USER, MANAGER_SCOPE);
  assert.equal(resMalformed.allowed, false);
  assert.equal(resMalformed.invalidClassification, true);

  // 3. LLM throws / times out -> fails safely
  const sbError = new SqlBuilder({
    async generate() {
      throw new Error("LLM timeout");
    },
  });
  const resError = await sbError.prepareStage1("Random unmapped HR question", MANAGER_USER, MANAGER_SCOPE);
  assert.equal(resError.allowed, false);
  assert.equal(resError.invalidClassification, true);

  // 4. LLM selects a valid intent NOT in candidate list -> accepted & mapped via INTENT_TABLE_MAP
  const sbOverride = new SqlBuilder({
    async generate() {
      return {
        success: true,
        text: JSON.stringify({
          status: "classified",
          intents: [{ intent: "compoff_details", confidence: 0.92, reason: "User meant compoff" }],
          needs_clarification: false,
          clarification_question: null,
        }),
      };
    },
  });
  const resOverride = await sbOverride.classifyIntentAndTables("Tell me about Vinod extra day off");
  assert.equal(resOverride.intent, "compoff_details");
  assert.ok(resOverride.tables.includes("compoff_application"));
});
