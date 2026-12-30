// src/ai/workflows/queryPlanValidator.js
import { INTENT_TABLE_MAP, TABLE_SCHEMAS } from "../sql/schemaRegistry.js";
import { normalizeRole, extractUserRoleInput } from "../sql/sqlValidator.js";
import { findAuthorizedEmployeeMatches } from "./queryCompletenessChecker.js";

function hasDependencyCycle(queries = []) {
  const adj = new Map();
  for (const q of queries) {
    adj.set(q.id, Array.isArray(q.dependsOn) ? q.dependsOn : []);
  }
  const visiting = new Set();
  const visited = new Set();

  function dfs(id) {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dep of adj.get(id) || []) {
      if (!adj.has(dep) || dfs(dep)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  }

  for (const q of queries) {
    if (dfs(q.id)) return true;
  }
  return false;
}

/**
 * Validate every sub-query in a MultiQueryPlanner plan against:
 * - INTENT_TABLE_MAP & TABLE_SCHEMAS
 * - Role permissions
 * - Authorized ReBAC employee scope (without letting one sub-query leak into another)
 * - Dependency integrity
 */
export function validateQueryPlan(plan, { user = null, scope = null } = {}) {
  if (!plan || typeof plan !== "object" || !Array.isArray(plan.queries) || plan.queries.length === 0) {
    return {
      valid: false,
      reason: "Query plan is empty or malformed.",
      queries: [],
    };
  }

  if (hasDependencyCycle(plan.queries)) {
    return {
      valid: false,
      reason: "Query plan contains invalid or circular dependencies.",
      queries: [],
    };
  }

  const role = scope?.role || normalizeRole(extractUserRoleInput(user));
  const validatedQueries = [];

  for (const q of plan.queries) {
    const intent = String(q.intent || "").trim();

    // 1. Check intent registry membership
    if (!intent || !Object.prototype.hasOwnProperty.call(INTENT_TABLE_MAP, intent)) {
      validatedQueries.push({
        ...q,
        tables: [],
        employeeId: null,
        status: "UNSUPPORTED_CAPABILITY",
        error: `Requested domain or intent ("${intent || "unknown"}") is not supported in the HR database.`,
      });
      continue;
    }

    if (intent === "mutation_attempt") {
      validatedQueries.push({
        ...q,
        tables: [],
        employeeId: null,
        status: "UNAUTHORIZED",
        error: "Read-only access: modification requests are not permitted.",
      });
      continue;
    }

    if (intent === "out_of_scope") {
      validatedQueries.push({
        ...q,
        tables: [],
        employeeId: null,
        status: "UNSUPPORTED_CAPABILITY",
        error: "That part of the request is outside the supported HR database scope.",
      });
      continue;
    }

    // 2. Role check
    if (role === "employee" && intent !== "employee_directory_contact") {
      validatedQueries.push({
        ...q,
        tables: [],
        employeeId: null,
        status: "UNAUTHORIZED",
        error: "This operation is enabled for Team Managers only.",
      });
      continue;
    }

    // 3. Resolve tables exclusively from INTENT_TABLE_MAP
    const tables = [...new Set(INTENT_TABLE_MAP[intent] || [])].filter((t) => Boolean(TABLE_SCHEMAS[t]));
    if (tables.length === 0) {
      validatedQueries.push({
        ...q,
        tables: [],
        employeeId: null,
        status: "UNSUPPORTED_CAPABILITY",
        error: `No allowlisted tables configured for "${intent}".`,
      });
      continue;
    }

    // 4. Independent ReBAC employee identity validation
    let resolvedEmployeeName = q.employee || null;
    let resolvedEmployeeId = null;
    let authStatus = "READY";
    let authError = null;

    if (
      resolvedEmployeeName &&
      resolvedEmployeeName !== "self" &&
      resolvedEmployeeName !== "team" &&
      scope?.employeeMap &&
      intent !== "employee_directory_contact"
    ) {
      const matches = findAuthorizedEmployeeMatches(resolvedEmployeeName, scope);
      const ambiguous = matches.filter((m) => m.ambiguous);
      if (ambiguous.length > 1) {
        authStatus = "NEEDS_CLARIFICATION";
        authError = `Multiple employees in your team match "${resolvedEmployeeName}" (${ambiguous.map((m) => m.name).join(", ")}). Which employee would you like to check?`;
      } else if (matches.length === 1) {
        resolvedEmployeeId = matches[0].id;
        resolvedEmployeeName = matches[0].name;
      } else if (matches.length === 0) {
        authStatus = "UNAUTHORIZED";
        authError = `Employee "${resolvedEmployeeName}" is not in your authorized team scope.`;
      }
    }

    validatedQueries.push({
      ...q,
      intent,
      tables,
      employee: resolvedEmployeeName,
      employeeId: resolvedEmployeeId,
      status: authStatus,
      error: authError,
    });
  }

  return {
    valid: true,
    sharedContext: plan.sharedContext || {},
    queries: validatedQueries,
  };
}
