// src/tests/multiQuery.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { detectMultiQuery } from "../ai/workflows/multiQueryDetector.js";
import { decomposeQuery } from "../ai/workflows/queryDecomposer.js";
import { validateQueryPlan } from "../ai/workflows/queryPlanValidator.js";
import { optimizeQueryPlan } from "../ai/workflows/queryPlanOptimizer.js";
import { aggregateMultiQueryResults } from "../ai/workflows/multiQueryAggregator.js";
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
  scopeVersion: "mq-v1",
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

test("1. MultiQueryDetector distinguishes single-domain multi-metric from true multi-query", () => {
  const singleMultiMetric = detectMultiQuery(
    "Show Naman's present days, absent days, late arrivals, and total working hours for December",
    { scope: MANAGER_SCOPE }
  );
  assert.equal(singleMultiMetric.isMultiQuery, false);

  const trueMulti = detectMultiQuery(
    "Show Naman's attendance for December, his leave balance, and his pending leave requests.",
    { scope: MANAGER_SCOPE }
  );
  assert.equal(trueMulti.isMultiQuery, true);

  const hinglishMulti = detectMultiQuery(
    "Naman ka December attendance aur leave balance dikhao",
    { scope: MANAGER_SCOPE }
  );
  assert.equal(hinglishMulti.isMultiQuery, true);
});

test("2. QueryDecomposer preserves per-clause employee binding and shared context", () => {
  const d1 = decomposeQuery("Show Naman's attendance and Priya's leave balance", {
    scope: MANAGER_SCOPE,
  });
  assert.equal(d1.clauses.length, 2);
  assert.equal(d1.clauses[0].employee, "Naman Kapoor");
  assert.equal(d1.clauses[1].employee, "Priya Sharma");

  const d2 = decomposeQuery(
    "Show Naman's attendance for December, his remaining leave balance, and pending leaves",
    { scope: MANAGER_SCOPE }
  );
  assert.equal(d2.sharedContext.employee, "Naman Kapoor");
  assert.equal(d2.sharedContext.dateRange, "December");
});

test("3. QueryPlanOptimizer groups compatible metrics and keeps distinct employees/intents separate", () => {
  const plan = {
    sharedContext: { employee: "Naman Kapoor", dateRange: "December" },
    queries: [
      {
        id: "q1",
        question: "Show Naman's present and absent days for December",
        intent: "attendance_history",
        employee: "Naman Kapoor",
        dateRange: "December",
        requestedMetrics: ["present_days", "absent_days"],
        dependsOn: [],
      },
      {
        id: "q2",
        question: "Show Naman's total working hours for December",
        intent: "attendance_history",
        employee: "Naman Kapoor",
        dateRange: "December",
        requestedMetrics: ["working_hours"],
        dependsOn: [],
      },
      {
        id: "q3",
        question: "Show Naman's remaining leave balance",
        intent: "leave_balance",
        employee: "Naman Kapoor",
        dateRange: null,
        requestedMetrics: ["remaining_balance"],
        dependsOn: [],
      },
      {
        id: "q4",
        question: "Show Priya's attendance for December",
        intent: "attendance_history",
        employee: "Priya Sharma",
        dateRange: "December",
        requestedMetrics: ["present_days"],
        dependsOn: [],
      },
    ],
  };

  const validated = validateQueryPlan(plan, { user: MANAGER_USER, scope: MANAGER_SCOPE });
  assert.equal(validated.valid, true);

  const optimized = optimizeQueryPlan(validated);
  assert.equal(optimized.originalCount, 4);
  assert.equal(optimized.optimizedCount, 3); // q1 + q2 merged, q3 + q4 separate
  assert.deepEqual(optimized.queries[0].requestedMetrics, [
    "present_days",
    "absent_days",
    "working_hours",
  ]);
});

test("4. QueryPlanValidator rejects dependency cycles and isolates unauthorized employees", () => {
  const cyclic = validateQueryPlan(
    {
      queries: [
        { id: "q1", intent: "attendance_history", dependsOn: ["q2"] },
        { id: "q2", intent: "leave_balance", dependsOn: ["q1"] },
      ],
    },
    { user: MANAGER_USER, scope: MANAGER_SCOPE }
  );
  assert.equal(cyclic.valid, false);

  const mixedAuth = validateQueryPlan(
    {
      queries: [
        { id: "q1", question: "Naman attendance", intent: "attendance_history", employee: "Naman Kapoor", dateRange: "yesterday" },
        { id: "q2", question: "Outsider leave balance", intent: "leave_balance", employee: "Outsider Person", dateRange: null },
      ],
    },
    { user: MANAGER_USER, scope: MANAGER_SCOPE }
  );
  assert.equal(mixedAuth.valid, true);
  assert.equal(mixedAuth.queries[0].status, "READY");
  assert.equal(mixedAuth.queries[0].employeeId, 6);
  assert.equal(mixedAuth.queries[1].status, "UNAUTHORIZED");
});

test("5. End-to-End Multi-Query: 5 requirements + optimization + bounded execution + aggregation", async () => {
  let stage2Count = 0;
  const llm = {
    async generate(prompt) {
      if (prompt.includes("Multi-Query Execution Planner")) {
        return {
          success: true,
          text: JSON.stringify({
            isMultiQuery: true,
            sharedContext: { employee: "Naman Kapoor", dateRange: "December" },
            queries: [
              { id: "q1", question: "Show Naman's attendance for December", intent: "attendance_history", employee: "Naman Kapoor", dateRange: "December", requestedMetrics: ["attendance"], dependsOn: [] },
              { id: "q2", question: "Show Naman's total working hours for December", intent: "attendance_history", employee: "Naman Kapoor", dateRange: "December", requestedMetrics: ["working_hours"], dependsOn: [] },
              { id: "q3", question: "How many leaves Naman has taken in December", intent: "leave_history", employee: "Naman Kapoor", dateRange: "December", requestedMetrics: ["leaves_taken"], dependsOn: [] },
              { id: "q4", question: "Show Naman's remaining leave balance", intent: "leave_balance", employee: "Naman Kapoor", dateRange: null, requestedMetrics: ["remaining_balance"], dependsOn: [] },
              { id: "q5", question: "Show Naman's pending leave requests", intent: "pending_leaves", employee: "Naman Kapoor", dateRange: null, requestedMetrics: ["pending_requests"], dependsOn: [] },
            ],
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
            resolved_parameters: { employee_name: "Naman Kapoor", date_range: "December" },
            missing_parameters: [],
            clarification_question: null,
            context_used: [],
            reason: "Ready.",
          }),
        };
      }
      if (prompt.includes("Stage 2 SQL Generation Engine")) {
        stage2Count += 1;
        if (/Selected Stage 1 intent:\s*attendance_history/.test(prompt)) {
          return { success: true, text: JSON.stringify({ allowed: true, reason: "", sql: "SELECT ak.employeename, ak.logtime FROM attendance_keka ak WHERE ak.employee_id IN (6) LIMIT 10" }) };
        }
        if (/Selected Stage 1 intent:\s*leave_history/.test(prompt)) {
          return { success: true, text: JSON.stringify({ allowed: true, reason: "", sql: "SELECT la.start_date, la.status FROM attendance_leaveapplication la WHERE la.employee_id IN (6) LIMIT 10" }) };
        }
        if (/Selected Stage 1 intent:\s*leave_balance/.test(prompt)) {
          return { success: true, text: JSON.stringify({ allowed: true, reason: "", sql: "SELECT lt.name, lb.balance FROM attendance_leavebalance lb JOIN attendance_leavetype lt ON lt.id = lb.leave_type_id WHERE lb.employee_id IN (6) LIMIT 10" }) };
        }
        if (/Selected Stage 1 intent:\s*pending_leaves/.test(prompt)) {
          return { success: true, text: JSON.stringify({ allowed: true, reason: "", sql: "SELECT la.start_date, la.status FROM attendance_leaveapplication la WHERE la.employee_id IN (6) AND la.status = 'PENDING' LIMIT 10" }) };
        }
      }
      if (prompt.includes("Database Result")) {
        return { success: true, text: "Verified data summary." };
      }
      return { success: true, text: "db_qa" };
    },
  };

  const manager = new WorkflowManager(llm, async () => ({
    rows: [{ employeename: "Naman Kapoor", balance: 8, status: "PENDING" }],
  }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });
  const res = await manager.processTurn({
    sessionId: init.sessionId,
    message:
      "Show Naman's attendance for December, his total working hours, how many leaves he has taken, his remaining leave balance, and his pending leave requests.",
  });

  assert.equal(res.isMultiQuery, true);
  assert.equal(res.originalQueryCount, 5);
  assert.equal(res.optimizedQueryCount, 4); // q1 + q2 grouped!
  assert.equal(stage2Count, 4);
  assert.equal(res.step, "answered");
  assert.match(res.message, /Attendance History/i);
  assert.match(res.message, /Leave Balance/i);
  assert.match(res.message, /Pending Leaves/i);
});

test("6. Partial Execution & Clarification: completed sub-queries are preserved and not re-executed", async () => {
  const executedIntents = [];
  const llm = {
    async generate(prompt) {
      if (prompt.includes("Multi-Query Execution Planner")) {
        return {
          success: true,
          text: JSON.stringify({
            isMultiQuery: true,
            sharedContext: { employee: "Naman Kapoor", dateRange: null },
            queries: [
              { id: "q1", question: "Show Naman's attendance yesterday", intent: "attendance_history", employee: "Naman Kapoor", dateRange: "yesterday", requestedMetrics: ["attendance"], dependsOn: [] },
              { id: "q2", question: "Show Naman's leave balance", intent: "leave_balance", employee: "Naman Kapoor", dateRange: null, requestedMetrics: ["balance"], dependsOn: [] },
              { id: "q3", question: "Show Naman's timesheet details", intent: "timesheet_details", employee: "Naman Kapoor", dateRange: null, requestedMetrics: ["hours"], dependsOn: [] },
            ],
          }),
        };
      }
      if (prompt.includes("Query Completeness Checker")) {
        if (prompt.includes("Detected Intent: timesheet_details") && !prompt.includes("this week")) {
          return {
            success: true,
            text: JSON.stringify({
              status: "NEEDS_CLARIFICATION",
              intent: "timesheet_details",
              confidence: 0.95,
              resolved_parameters: { employee_name: "Naman Kapoor" },
              missing_parameters: ["date_range"],
              clarification_question: "Which week or date range would you like to check Naman's timesheet for?",
              context_used: [],
              reason: "Missing date range for timesheet_details.",
            }),
          };
        }
        return {
          success: true,
          text: JSON.stringify({
            status: "READY",
            intent: "attendance_history",
            confidence: 0.96,
            resolved_parameters: { employee_name: "Naman Kapoor", date_range: "this week" },
            missing_parameters: [],
            clarification_question: null,
            context_used: [],
            reason: "Ready.",
          }),
        };
      }
      if (prompt.includes("Stage 2 SQL Generation Engine")) {
        if (/Selected Stage 1 intent:\s*attendance_history/.test(prompt)) {
          executedIntents.push("attendance_history");
          return { success: true, text: JSON.stringify({ allowed: true, reason: "", sql: "SELECT ak.employeename FROM attendance_keka ak WHERE ak.employee_id IN (6) LIMIT 10" }) };
        }
        if (/Selected Stage 1 intent:\s*leave_balance/.test(prompt)) {
          executedIntents.push("leave_balance");
          return { success: true, text: JSON.stringify({ allowed: true, reason: "", sql: "SELECT lb.balance FROM attendance_leavebalance lb WHERE lb.employee_id IN (6) LIMIT 10" }) };
        }
        if (/Selected Stage 1 intent:\s*timesheet_details/.test(prompt)) {
          executedIntents.push("timesheet_details");
          return { success: true, text: JSON.stringify({ allowed: true, reason: "", sql: "SELECT wt.total_hours FROM weekly_timesheet wt WHERE wt.employee_id IN (6) LIMIT 10" }) };
        }
      }
      if (prompt.includes("Database Result")) {
        return { success: true, text: "Verified result." };
      }
      return { success: true, text: "db_qa" };
    },
  };

  const manager = new WorkflowManager(llm, async () => ({ rows: [{ employeename: "Naman Kapoor", balance: 6, total_hours: 40 }] }));
  const init = manager.initSession({ user: MANAGER_USER, scope: MANAGER_SCOPE });

  // Turn 1: q1 & q2 execute, q3 asks clarification
  const r1 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "Show Naman's attendance yesterday, his leave balance, and timesheet details.",
  });
  assert.equal(r1.step, "clarifying");
  assert.deepEqual(executedIntents.sort(), ["attendance_history", "leave_balance"]);
  assert.match(r1.message, /Which week or date range/i);

  // Turn 2: user answers "this week" -> ONLY q3 executes!
  const r2 = await manager.processTurn({
    sessionId: init.sessionId,
    message: "this week",
  });
  assert.equal(r2.step, "answered");
  assert.deepEqual(executedIntents.sort(), ["attendance_history", "leave_balance", "timesheet_details"]);
  assert.match(r2.message, /Timesheet Details/i);
});

test("7. Aggregator formats partial failures and unsupported domains cleanly without leaking SQL", () => {
  const agg = aggregateMultiQueryResults({
    sharedContext: { employee: "Naman Kapoor", dateRange: "December" },
    executionResult: {
      completedResults: [
        { intent: "attendance_history", employee: "Naman Kapoor", data: [{ id: 1 }], message: "Present: 22 days" },
      ],
      pendingClarifications: [],
      failedOrUnsupported: [
        { intent: "unsupported_domain", status: "UNSUPPORTED_CAPABILITY", message: "Payroll is not supported in HR DB." },
        { intent: "leave_balance", status: "UNAUTHORIZED", employee: "Outsider", message: "Employee is outside your authorized scope." },
      ],
    },
  });

  assert.equal(agg.step, "answered");
  assert.match(agg.message, /Present: 22 days/);
  assert.match(agg.message, /Unavailable/);
  assert.match(agg.message, /Access Restricted/);
  assert.doesNotMatch(agg.message, /SELECT /i);
});
