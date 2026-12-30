// src/ai/workflows/multiQueryExecutor.js
import { checkPreQueryAuthorization } from "../auth/scopeManager.js";

const DEFAULT_CONCURRENCY = Number(process.env.MULTI_QUERY_CONCURRENCY || 3);

function buildSubQueryQuestion(subQuery, resolvedParams = {}) {
  const base = String(subQuery.question || "").trim();
  const extras = [];
  const lower = base.toLowerCase();

  if (subQuery.employeeId && subQuery.employee) {
    extras.push(`resolved_employee_id: ${subQuery.employeeId} (${subQuery.employee})`);
  } else if (
    subQuery.employee &&
    subQuery.employee !== "self" &&
    subQuery.employee !== "team" &&
    !lower.includes(subQuery.employee.toLowerCase())
  ) {
    extras.push(`employee: ${subQuery.employee}`);
  }

  if (subQuery.dateRange && !lower.includes(String(subQuery.dateRange).toLowerCase())) {
    extras.push(`date_range: ${subQuery.dateRange}`);
  }
  if (subQuery.statusFilter && !lower.includes(String(subQuery.statusFilter).toLowerCase())) {
    extras.push(`status: ${subQuery.statusFilter}`);
  }
  if (Array.isArray(subQuery.requestedMetrics) && subQuery.requestedMetrics.length > 0) {
    extras.push(`metrics: ${subQuery.requestedMetrics.join(", ")}`);
  }
  if (resolvedParams && typeof resolvedParams === "object") {
    for (const [k, v] of Object.entries(resolvedParams)) {
      if (v && typeof v === "string" && !lower.includes(v.toLowerCase()) && k !== "employee_name") {
        extras.push(`${k}: ${v}`);
      }
    }
  }

  return extras.length > 0 ? `${base} (${extras.join(", ")})` : base;
}

async function runWithConcurrency(items, limit, workerFn) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await workerFn(items[idx], idx);
    }
  }

  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

export default class MultiQueryExecutor {
  constructor({
    builder,
    executor,
    completenessChecker,
    capabilityValidator,
    concurrency = DEFAULT_CONCURRENCY,
  }) {
    this.builder = builder;
    this.executor = executor;
    this.completenessChecker = completenessChecker;
    this.capabilityValidator = capabilityValidator;
    this.concurrency = concurrency;
  }

  async evaluateAndExecuteSubQuery(subQuery, { session, user, scope, history = [] }) {
    if (subQuery.status !== "READY") {
      return {
        ...subQuery,
        data: [],
        rowCount: 0,
        message: subQuery.error || "Unable to process this sub-query.",
      };
    }

    // 1. Independent pre-query RBAC + ReBAC authorization
    const preAuth = await checkPreQueryAuthorization({
      session,
      intent: subQuery.intent,
      user,
    });
    if (!preAuth.allowed) {
      return {
        ...subQuery,
        status: "UNAUTHORIZED",
        data: [],
        rowCount: 0,
        message: preAuth.reason || "You do not have permission to access this data.",
      };
    }

    // 2. Independent Query Completeness Check
    const completeness = await this.completenessChecker.check({
      originalQuery: subQuery.question,
      contextualizedQuery: buildSubQueryQuestion(subQuery),
      intent: subQuery.intent,
      tables: subQuery.tables,
      history,
      user,
      scope,
      resolvedEntities: {
        ...(subQuery.employee ? { employee_name: subQuery.employee, target_scope: subQuery.employee } : {}),
        ...(subQuery.dateRange ? { date_range: subQuery.dateRange } : {}),
        ...(subQuery.statusFilter ? { status: subQuery.statusFilter } : {}),
      },
    });

    if (completeness.status !== "READY") {
      return {
        ...subQuery,
        status:
          completeness.status === "NEEDS_CLARIFICATION"
            ? "NEEDS_CLARIFICATION"
            : "INSUFFICIENT_DATA",
        clarificationQuestion: completeness.clarification_question,
        missingParameters: completeness.missing_parameters || [],
        resolvedParameters: completeness.resolved_parameters || {},
        data: [],
        rowCount: 0,
        message:
          completeness.clarification_question ||
          completeness.reason ||
          "Additional details are needed for this part of your request.",
      };
    }

    // 3. Independent DB Capability Validation
    const capability = await this.capabilityValidator.validate({
      query: subQuery.question,
      intent: subQuery.intent,
      tables: subQuery.tables,
      resolvedParameters: {
        ...(subQuery.dateRange ? { date_range: subQuery.dateRange } : {}),
        ...(completeness.resolved_parameters || {}),
      },
      user,
      scope,
    });

    if (capability.status !== "READY") {
      return {
        ...subQuery,
        status: capability.status,
        clarificationQuestion: capability.clarification_question || null,
        data: [],
        rowCount: 0,
        message:
          capability.clarification_question ||
          capability.reason ||
          "This calculation is not supported by the available schema.",
      };
    }

    // 4. Stage 2 SQL Generation using ONLY this sub-query's approved tables
    const sqlQuestion = buildSubQueryQuestion(subQuery, completeness.resolved_parameters);
    const built = await this.builder.generateSqlForTables(
      sqlQuestion,
      user,
      subQuery.intent,
      subQuery.tables,
      scope
    );

    if (!built.allowed) {
      return {
        ...subQuery,
        status: "FAILED",
        data: [],
        rowCount: 0,
        message: built.reason || "Unable to generate a safe query for this request.",
      };
    }

    // 5. Execute via existing SqlExecutor (handles validateSql, sqlResultCache, repairSqlOnError, post-query auth)
    const execRes = await this.executor.executeAndFormat({
      question: sqlQuestion,
      sql: built.sql,
      user,
      session,
      intent: subQuery.intent,
    });

    if (execRes.blocked || execRes.success === false) {
      return {
        ...subQuery,
        status: execRes.blocked ? "UNAUTHORIZED" : "FAILED",
        data: [],
        rowCount: 0,
        message: execRes.message || "Unable to retrieve this information.",
      };
    }

    return {
      ...subQuery,
      status: "SUCCESS",
      resolvedParameters: completeness.resolved_parameters || {},
      data: execRes.data || [],
      rowCount: execRes.rowCount || 0,
      message: execRes.message || "No matching records found.",
    };
  }

  /**
   * Execute validated & optimized sub-queries with dependency awareness and bounded concurrency.
   */
  async executePlan(optimizedPlan, { session, user, scope, history = [] } = {}) {
    const queries = optimizedPlan?.queries || [];
    const resultsById = new Map();
    const remaining = [...queries];

    while (remaining.length > 0) {
      const readyWave = [];
      const blockedWave = [];

      for (let i = remaining.length - 1; i >= 0; i--) {
        const q = remaining[i];
        const deps = Array.isArray(q.dependsOn) ? q.dependsOn : [];
        const allDepsDone = deps.every((d) => resultsById.has(d));
        if (!allDepsDone) continue;

        remaining.splice(i, 1);
        const failedDep = deps.find((d) => resultsById.get(d)?.status !== "SUCCESS");
        if (failedDep) {
          blockedWave.push({
            ...q,
            status: "FAILED",
            data: [],
            rowCount: 0,
            message: `Skipped because dependent step "${failedDep}" did not complete.`,
          });
        } else {
          readyWave.push(q);
        }
      }

      for (const b of blockedWave) {
        resultsById.set(b.id, b);
      }

      if (readyWave.length === 0 && remaining.length > 0) {
        // Safety break against unexpected unresolved dependencies
        for (const q of remaining) {
          resultsById.set(q.id, {
            ...q,
            status: "FAILED",
            data: [],
            rowCount: 0,
            message: "Unable to resolve query dependencies.",
          });
        }
        break;
      }

      const waveResults = await runWithConcurrency(readyWave, this.concurrency, (q) =>
        this.evaluateAndExecuteSubQuery(q, { session, user, scope, history })
      );
      for (const res of waveResults) {
        resultsById.set(res.id, res);
      }
    }

    const orderedResults = queries.map((q) => resultsById.get(q.id));
    return {
      results: orderedResults,
      completedResults: orderedResults.filter((r) => r.status === "SUCCESS"),
      pendingClarifications: orderedResults.filter((r) => r.status === "NEEDS_CLARIFICATION"),
      failedOrUnsupported: orderedResults.filter((r) =>
        ["UNAUTHORIZED", "UNSUPPORTED_CAPABILITY", "INSUFFICIENT_DATA", "FAILED"].includes(r.status)
      ),
    };
  }
}
