// src/ai/workflows/multiQueryPlanner.js
import GroqLLMClient from "../../llm/groqClient.js";
import { INTENT_TABLE_MAP } from "../sql/schemaRegistry.js";
import { decomposeQuery } from "./queryDecomposer.js";

const MULTI_QUERY_PLANNER_PROMPT = `
You are the Multi-Query Execution Planner for Taurus AI, an enterprise HR & Workforce chatbot.

Decompose the user's multi-part HR database message into a clean, minimal JSON execution plan.

==================================================
INPUT
==================================================
Original Message: {{originalMessage}}
Pre-Decomposed Clauses: {{clauses}}
Shared Context: {{sharedContext}}
Authorized Employees (for reference only): {{authorizedEmployees}}

Allowed Intent Keys:
{{allowedIntents}}

==================================================
PLANNING RULES
==================================================
1. Use ONLY exact intent keys from Allowed Intent Keys. If a sub-request is clearly outside HR DB capabilities (e.g. "salary", "payroll", "payslip"), use "unsupported_domain" as its intent so the validator can report it cleanly.
2. Group metrics that belong to the SAME intent, SAME employee, and SAME date range into ONE query item (e.g. present days + absent days + late arrivals + working hours -> one "attendance_history" item with requestedMetrics: ["present_days", "absent_days", "late_arrivals", "working_hours"]).
3. Keep DIFFERENT employees separate (never apply Rahul's employee name/ID to Priya's sub-query).
4. Keep DIFFERENT intents separate (e.g. attendance_history vs leave_history vs leave_balance vs pending_leaves vs timesheet_details).
5. Propagate sharedContext (employee, dateRange) to sub-queries that omit them (e.g. "and his remaining leave balance"), unless a sub-query specifies its own employee or dateRange.
6. Never invent SQL, table names, or column names.

==================================================
STRICT JSON OUTPUT CONTRACT
==================================================
Return ONLY valid JSON:
{
  "isMultiQuery": true,
  "sharedContext": {
    "employee": "Employee name or null",
    "dateRange": "Date range string or null"
  },
  "queries": [
    {
      "id": "q1",
      "question": "Standalone sub-question",
      "intent": "exact_intent_key",
      "employee": "Employee name, 'self', 'team', or null",
      "dateRange": "Date range string or null",
      "requestedMetrics": ["metric_1"],
      "statusFilter": null,
      "dependsOn": []
    }
  ]
}
`;

function parsePlanJson(rawText = "") {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return null;
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export default class MultiQueryPlanner {
  constructor(llmClient = null) {
    this.llm = llmClient || new GroqLLMClient();
  }

  async createPlan(message = "", { sharedContext = {}, scope = null } = {}) {
    const decomposed = decomposeQuery(message, { sharedContext, scope });
    const allowedIntents = Object.keys(INTENT_TABLE_MAP)
      .filter((k) => k !== "mutation_attempt" && k !== "out_of_scope")
      .join(", ");

    const authorizedEmployees = scope?.employeeMap
      ? Object.values(scope.employeeMap).slice(0, 50)
      : [];

    const prompt = MULTI_QUERY_PLANNER_PROMPT
      .replace("{{originalMessage}}", decomposed.originalMessage)
      .replace("{{clauses}}", JSON.stringify(decomposed.clauses))
      .replace("{{sharedContext}}", JSON.stringify(decomposed.sharedContext))
      .replace("{{authorizedEmployees}}", JSON.stringify(authorizedEmployees))
      .replace("{{allowedIntents}}", allowedIntents);

    try {
      const res = await this.llm.generate(prompt, {
        temperature: 0,
        max_tokens: 900,
        jsonMode: true,
      });

      const parsed = parsePlanJson(res?.text);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.queries) || parsed.queries.length === 0) {
        return {
          valid: false,
          error: "MultiQueryPlanner returned malformed or empty query plan.",
          plan: null,
        };
      }

      return {
        valid: true,
        plan: {
          isMultiQuery: Boolean(parsed.isMultiQuery ?? parsed.queries.length > 1),
          sharedContext: parsed.sharedContext || decomposed.sharedContext,
          queries: parsed.queries.map((q, idx) => ({
            id: String(q.id || `q${idx + 1}`),
            question: String(q.question || decomposed.clauses[idx]?.rawClause || message).trim(),
            intent: String(q.intent || "").trim(),
            employee: Object.prototype.hasOwnProperty.call(q, "employee")
              ? (q.employee || null)
              : (decomposed.clauses[idx]?.employee ?? null),
            dateRange: Object.prototype.hasOwnProperty.call(q, "dateRange")
              ? (q.dateRange || null)
              : (decomposed.clauses[idx]?.dateRange ?? null),
            requestedMetrics: Array.isArray(q.requestedMetrics)
              ? q.requestedMetrics.map((m) => String(m).trim()).filter(Boolean)
              : [],
            statusFilter: q.statusFilter ? String(q.statusFilter).trim() : null,
            dependsOn: Array.isArray(q.dependsOn) ? q.dependsOn.map(String) : [],
          })),
        },
      };
    } catch (err) {
      return {
        valid: false,
        error: err?.message || "MultiQueryPlanner LLM call failed.",
        plan: null,
      };
    }
  }
}
