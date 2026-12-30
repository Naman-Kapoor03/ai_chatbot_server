// src/ai/workflows/dbQaWorkflow.js
import SqlBuilder from "../sql/sqlBuilder.js";
import SqlExecutor from "../sql/sqlExecutor.js";
import QueryCompletenessChecker, {
  findAuthorizedEmployeeMatches,
} from "./queryCompletenessChecker.js";
import DbContextResolver, {
  getActiveDbContext,
  updateDbContext,
  selectRelevantDbHistory,
} from "./dbContextResolver.js";
import DbQueryCapabilityValidator from "./dbQueryCapabilityValidator.js";
import { detectMultiQuery } from "./multiQueryDetector.js";
import MultiQueryPlanner from "./multiQueryPlanner.js";
import { validateQueryPlan } from "./queryPlanValidator.js";
import { optimizeQueryPlan } from "./queryPlanOptimizer.js";
import MultiQueryExecutor from "./multiQueryExecutor.js";
import { aggregateMultiQueryResults } from "./multiQueryAggregator.js";
import {
  checkPreQueryAuthorization,
  ensureFreshScope,
} from "../auth/scopeManager.js";

const DEFAULT_MAX_CLARIFICATION_ROUNDS = Number(
  process.env.MAX_CLARIFICATION_ROUNDS || 3
);

function buildMergedClarificationQuery(pending, rawMessage, contextualizedMessage) {
  const raw = String(rawMessage || "").trim();
  const ctx = String(contextualizedMessage || "").trim();

  // If contextualizeQuery already rewrote the follow-up into a standalone question, use it
  if (ctx && ctx !== raw && ctx.length > raw.length) {
    return ctx;
  }
  if (pending?.originalQuery && raw) {
    return `${pending.originalQuery} ${raw}`.trim();
  }
  return ctx || raw;
}

function buildSqlReadyQuestion(baseQuery, resolvedParams = {}, scope = null) {
  const cleanBase = String(baseQuery || "").trim();
  const extras = [];
  const lower = cleanBase.toLowerCase();

  if (resolvedParams && typeof resolvedParams === "object") {
    for (const [key, val] of Object.entries(resolvedParams)) {
      if (val === null || val === undefined || val === "") continue;
      if (Array.isArray(val) || typeof val === "object") continue;
      const strVal = String(val).trim();
      if (!strVal || strVal === "team" || strVal === "self") continue;
      if (!lower.includes(strVal.toLowerCase())) {
        extras.push(`${key}: ${strVal}`);
      }
    }
  }

  // Attach exact authorized employee_id(s) when unambiguously matched in scope.employeeMap
  if (scope?.employeeMap) {
    const searchTarget =
      resolvedParams?.employee_name ||
      resolvedParams?.target_scope ||
      cleanBase;
    const matches = findAuthorizedEmployeeMatches(searchTarget, scope).filter(
      (m) => !m.ambiguous
    );
    if (matches.length === 1 && !lower.includes("employee_id:")) {
      extras.push(`resolved_employee_id: ${matches[0].id} (${matches[0].name})`);
    } else if (matches.length > 1 && !lower.includes("resolved_employees:")) {
      extras.push(
        `resolved_employees: ${matches.map((m) => `${m.id} (${m.name})`).join(", ")}`
      );
    }
  }

  return extras.length > 0 ? `${cleanBase} (${extras.join(", ")})` : cleanBase;
}

export default class DbQaWorkflow {
  constructor(llmClient = null, dbQueryFn = null, options = {}) {
    this.builder = new SqlBuilder(llmClient);
    this.executor = new SqlExecutor(llmClient, dbQueryFn);
    this.completenessChecker =
      options.completenessChecker ||
      new QueryCompletenessChecker(llmClient, {
        confidenceThreshold: options.confidenceThreshold,
        applicationDefaults: options.applicationDefaults,
      });
    this.contextResolver =
      options.contextResolver || new DbContextResolver();
    this.capabilityValidator =
      options.capabilityValidator ||
      new DbQueryCapabilityValidator({
        checkDataAvailabilityFn: options.checkDataAvailabilityFn || null,
      });
    this.multiQueryPlanner =
      options.multiQueryPlanner || new MultiQueryPlanner(llmClient);
    this.multiQueryExecutor =
      options.multiQueryExecutor ||
      new MultiQueryExecutor({
        builder: this.builder,
        executor: this.executor,
        completenessChecker: this.completenessChecker,
        capabilityValidator: this.capabilityValidator,
        concurrency: options.multiQueryConcurrency,
      });
    this.maxClarificationRounds =
      options.maxClarificationRounds ?? DEFAULT_MAX_CLARIFICATION_ROUNDS;
    this.applicationDefaults = options.applicationDefaults || {};
  }

  async handleTurn(
    session,
    { message = "", rawMessage = null, contextualizedMessage = null } = {}
  ) {
    const user = session.user || null;
    const pending = session.state?.pendingClarification?.pending
      ? session.state.pendingClarification
      : null;
    const pendingMq = session.state?.pendingMultiQuery?.pending
      ? session.state.pendingMultiQuery
      : null;

    const effectiveRaw = rawMessage !== null ? rawMessage : message;
    const effectiveContextualized = contextualizedMessage || message;

    // Step 1b: Resume pending partial multi-query clarification without re-running completed sub-queries
    if (pendingMq) {
      return this.resumePendingMultiQuery({
        session,
        user,
        pendingMq,
        replyMessage: effectiveRaw,
      });
    }

    // Step 2b: Deterministic / structured DB context resolution (only when not already in pending clarification)
    const contextResolution = !pending
      ? await this.contextResolver.resolve({
          message: effectiveContextualized,
          session,
          scope: session.scope || null,
          pendingClarification: null,
        })
      : { resolvedQuery: effectiveContextualized, needsClarification: false, dbContext: getActiveDbContext(session) };

    if (contextResolution.needsClarification) {
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "clarifying",
        message: contextResolution.clarificationQuestion,
        data: [],
        rowCount: 0,
        blocked: false,
        options: [],
        pendingApiAction: null,
        completed: false,
      };
    }

    const queryForPipeline = pending
      ? buildMergedClarificationQuery(pending, effectiveRaw, effectiveContextualized)
      : contextResolution.resolvedQuery || effectiveContextualized;
    const originalQuery = pending ? pending.originalQuery : effectiveRaw;

    // Step 3b: Multi-Question Detection & Planning (additive; single queries skip straight to Stage 1)
    if (!pending) {
      const mqDetection = detectMultiQuery(queryForPipeline, {
        scope: session.scope || null,
      });
      if (mqDetection.isMultiQuery) {
        const mqRes = await this.executeMultiQueryPipeline({
          session,
          user,
          query: queryForPipeline,
          sharedContext: contextResolution.overrideParameters || {},
        });
        if (mqRes) return mqRes;
      }
    }

    // Step 4: Classify intent and select allowed tables (plus role/guardrail checks)
    let stage1 = await this.builder.prepareStage1(
      queryForPipeline,
      session.user || user,
      session.scope || null
    );
    console.log("[DB_QA Stage 1]", {
      raw: effectiveRaw,
      query: queryForPipeline,
      intent: stage1.intent,
      allowed: stage1.allowed,
      tables: stage1.tables,
      isMultiIntent: Boolean(stage1.isMultiIntent),
    });

    // Step 4b: Pre-query authorization & scope freshness check
    const preAuth = await checkPreQueryAuthorization({
      session,
      intent: stage1.intent || null,
      user,
    });
    if (!preAuth.allowed) {
      if (session.state?.pendingClarification) {
        delete session.state.pendingClarification;
      }
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "blocked",
        message:
          preAuth.reason ||
          "Sorry, you do not have permission to access that information.",
        data: [],
        rowCount: 0,
        blocked: true,
        options: [],
        pendingApiAction: null,
        completed: true,
      };
    }

    if (!stage1.allowed) {
      if (stage1.needsClarification) {
        const count = Number(session.state?.clarificationCount || 0) + 1;
        session.state = { ...(session.state || {}), clarificationCount: count };

        if (count > this.maxClarificationRounds) {
          session.state.clarificationCount = 0;
          if (session.state?.pendingClarification) {
            delete session.state.pendingClarification;
          }
          return {
            success: true,
            sessionId: session.sessionId,
            workflow: "db_qa",
            step: "clarifying",
            message:
              "I'm still not sure which area you'd like to check. Please pick one of these options:",
            data: [],
            rowCount: 0,
            blocked: false,
            options: [
              { label: "Attendance & Punches", value: "Show my team's attendance today" },
              { label: "Leaves & WFH", value: "Show pending leaves for my team" },
              { label: "Timesheets", value: "Show pending timesheets for my team" },
              { label: "Projects & Team", value: "Show my team's project allocations" },
              { label: "HR Policies", value: "What are the company HR policies?" },
            ],
            pendingApiAction: null,
            completed: false,
          };
        }

        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "clarifying",
          message: stage1.reason,
          data: [],
          rowCount: 0,
          blocked: false,
          options: stage1.clarifyingOptions || [],
          pendingApiAction: null,
          completed: false,
        };
      }

      if (session.state?.pendingClarification) {
        delete session.state.pendingClarification;
      }

      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "blocked",
        message:
          stage1.reason ||
          "Sorry, you do not have permission to access that information.",
        data: [],
        rowCount: 0,
        blocked: true,
        options: [],
        pendingApiAction: null,
        completed: true,
      };
    }

    if (stage1.isMultiIntent && Array.isArray(stage1.intentPlans) && stage1.intentPlans.length > 1) {
      return this.handleMultiIntentTurn({
        session,
        user,
        stage1,
        originalQuery,
        queryForPipeline,
        pending,
      });
    }

    // Step 5: Run Query Completeness Checker before SQL generation (using DB-only relevant history + dbContext)
    const dbContext = getActiveDbContext(session);
    const completeness = await this.completenessChecker.check({
      originalQuery,
      contextualizedQuery: queryForPipeline,
      intent: stage1.intent,
      tables: stage1.tables,
      history: selectRelevantDbHistory(session.history || [], 6),
      user: session.user || user,
      scope: session.scope || null,
      resolvedEntities:
        pending?.resolvedEntities ||
        contextResolution.overrideParameters ||
        dbContext?.activeEntities ||
        session.state?.lastResolvedEntities ||
        null,
      applicationDefaults: this.applicationDefaults,
      pendingClarification: pending,
    });
    console.log("[DB_QA Completeness]", {
      intent: stage1.intent,
      status: completeness.status,
      resolved: completeness.resolved_parameters,
      missing: completeness.missing_parameters,
    });

    // Step 6: Handle NEEDS_CLARIFICATION or INSUFFICIENT_CONTEXT safely (never generate SQL)
    if (completeness.status !== "READY") {
      if (completeness.status === "INSUFFICIENT_CONTEXT") {
        if (session.state?.pendingClarification) {
          delete session.state.pendingClarification;
        }
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "clarifying",
          message:
            completeness.clarification_question ||
            "I don't have enough clear context to run this database query safely. Could you please rephrase your request with the specific employee, team, or date range?",
          data: [],
          rowCount: 0,
          blocked: false,
          options: [],
          pendingApiAction: null,
          completed: false,
          completenessStatus: completeness.status,
        };
      }

      const roundCount = Number(pending?.roundCount || 0) + 1;
      if (roundCount > this.maxClarificationRounds) {
        if (session.state?.pendingClarification) {
          delete session.state.pendingClarification;
        }
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "clarifying",
          message:
            "I've asked a few follow-up questions and still need clearer details to run this query accurately. Please ask a complete question including the employee/team name and date range (for example: \"Show me Naman's attendance yesterday\").",
          data: [],
          rowCount: 0,
          blocked: false,
          options: [],
          pendingApiAction: null,
          completed: false,
          completenessStatus: "MAX_ROUNDS_REACHED",
        };
      }

      const clarificationQuestion =
        completeness.clarification_question ||
        "Could you please provide the missing details so I can check this accurately?";

      session.state = {
        ...(session.state || {}),
        pendingClarification: {
          originalQuery,
          contextualizedQuery: queryForPipeline,
          intent: stage1.intent,
          tables: stage1.tables,
          resolvedEntities: {
            ...(pending?.resolvedEntities || {}),
            ...(completeness.resolved_parameters || {}),
          },
          existingFilters: pending?.existingFilters || {},
          resolvedParameters: completeness.resolved_parameters || {},
          missingParameters: completeness.missing_parameters || [],
          clarificationQuestion,
          roundCount,
          pending: true,
        },
      };

      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "clarifying",
        message: clarificationQuestion,
        data: [],
        rowCount: 0,
        blocked: false,
        options: [],
        pendingApiAction: null,
        completed: false,
        completenessStatus: completeness.status,
      };
    }

    // Step 6b: Run DB Query Capability Validation before SQL generation
    const capability = await this.capabilityValidator.validate({
      query: queryForPipeline,
      intent: stage1.intent,
      tables: stage1.tables,
      resolvedParameters: {
        ...(contextResolution.overrideParameters || {}),
        ...(completeness.resolved_parameters || {}),
      },
      user: session.user || user,
      scope: session.scope || null,
      pendingClarification: pending,
    });
    console.log("[DB_QA Completeness]", {
      intent: stage1.intent,
      status: completeness.status,
      resolved: completeness.resolved_parameters,
      missing: completeness.missing_parameters,
    });

    if (capability.status === "NEEDS_CLARIFICATION") {
      const roundCount = Number(pending?.roundCount || 0) + 1;
      session.state = {
        ...(session.state || {}),
        pendingClarification: {
          originalQuery,
          contextualizedQuery: queryForPipeline,
          intent: stage1.intent,
          tables: stage1.tables,
          resolvedEntities: {
            ...(pending?.resolvedEntities || {}),
            ...(completeness.resolved_parameters || {}),
          },
          existingFilters: pending?.existingFilters || {},
          resolvedParameters: completeness.resolved_parameters || {},
          missingParameters: ["calculation_type"],
          clarificationQuestion: capability.clarification_question,
          roundCount,
          pending: true,
        },
      };
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "clarifying",
        message: capability.clarification_question,
        data: [],
        rowCount: 0,
        blocked: false,
        options: [],
        pendingApiAction: null,
        completed: false,
        capabilityStatus: capability.status,
      };
    }

    if (
      capability.status === "UNSUPPORTED_CAPABILITY" ||
      capability.status === "INSUFFICIENT_DATA"
    ) {
      if (session.state?.pendingClarification) {
        delete session.state.pendingClarification;
      }
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "blocked",
        message: capability.reason,
        data: [],
        rowCount: 0,
        blocked: true,
        options: [],
        pendingApiAction: null,
        completed: true,
        capabilityStatus: capability.status,
      };
    }

    // Step 7 & 8: Query is READY — generate & validate SQL
    const sqlQuestion = buildSqlReadyQuestion(
      queryForPipeline,
      {
        ...(contextResolution.overrideParameters || {}),
        ...(completeness.resolved_parameters || {}),
      },
      session.scope || null
    );

    let built = await this.builder.generateSqlForTables(
      sqlQuestion,
      session.user || user,
      stage1.intent,
      stage1.tables,
      session.scope || null
    );

    if (!built.allowed) {
      if (session.state?.pendingClarification) {
        delete session.state.pendingClarification;
      }
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "blocked",
        message:
          built.reason ||
          "Sorry, you do not have permission to access that information.",
        data: [],
        rowCount: 0,
        blocked: true,
        options: [],
        pendingApiAction: null,
        completed: true,
      };
    }

    // Step 9 & 10: Execute SQL with existing RBAC/ReBAC post-query authorization
    let result = await this.executor.executeAndFormat({
      question: sqlQuestion,
      sql: built.sql,
      user: session.user || user,
      session,
      intent: built.intent,
    });

    // If scope changed during query execution, refresh scope and retry ONCE
    if (result.staleScope) {
      const refreshed = await ensureFreshScope(session, { forceRefresh: true });
      if (!refreshed.ok) {
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "blocked",
          message: refreshed.error || "Unable to verify updated authorization scope.",
          data: [],
          rowCount: 0,
          blocked: true,
          options: [],
          pendingApiAction: null,
          completed: true,
        };
      }

      built = await this.builder.generateSqlForTables(
        sqlQuestion,
        session.user || user,
        stage1.intent,
        stage1.tables,
        session.scope || null
      );
      if (!built.allowed) {
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "blocked",
          message: built.reason || "Sorry, you do not have permission to access that information.",
          data: [],
          rowCount: 0,
          blocked: true,
          options: [],
          pendingApiAction: null,
          completed: true,
        };
      }

      result = await this.executor.executeAndFormat({
        question: sqlQuestion,
        sql: built.sql,
        user: session.user || user,
        session,
        intent: built.intent,
      });

      if (result.staleScope) {
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "blocked",
          message: "Authorization scope changed repeatedly; please retry your question.",
          data: [],
          rowCount: 0,
          blocked: true,
          options: [],
          pendingApiAction: null,
          completed: true,
        };
      }
    }

    // Step 12: Clear pending clarification & update structured DB memory ONLY on successful authorized execution
    if (session.state?.pendingClarification) {
      delete session.state.pendingClarification;
    }
    if (session.state?.clarificationCount) {
      session.state.clarificationCount = 0;
    }
    if (!result.blocked && result.success !== false) {
      const mergedResolved = {
        ...(contextResolution.overrideParameters || {}),
        ...(completeness.resolved_parameters || {}),
      };
      session.state = {
        ...(session.state || {}),
        lastResolvedEntities: {
          ...(session.state?.lastResolvedEntities || {}),
          ...mergedResolved,
        },
        lastDbIntent: stage1.intent,
      };
      updateDbContext(session, {
        intent: stage1.intent,
        resolvedParameters: mergedResolved,
        question: queryForPipeline,
        scope: session.scope || null,
        rowCount: result.rowCount || 0,
        calculationType: capability.calculationType || null,
      });
    }

    const isPendingLeaveIntent = built.intent === "pending_leaves";
    let finalMessage = result.message;
    let options = [];

    if (!result.blocked && isPendingLeaveIntent) {
      finalMessage = `${result.message}\n\nDo you want to go to the Planning and Approval page?`;
      options = [
        { label: "Yes, take me there", value: "Yes" },
        { label: "No", value: "No" },
      ];
      session.state = {
        ...(session.state || {}),
        pendingNavigation: {
          route: "/attendance/actions/approvals",
          label: "Planning and Approval",
        },
      };
    }

    return {
      success: true,
      sessionId: session.sessionId,
      workflow: "db_qa",
      step: result.blocked ? "blocked" : "answered",
      message: finalMessage,
      data: result.data || [],
      rowCount: result.rowCount || 0,
      blocked: Boolean(result.blocked),
      options,
      pendingApiAction: null,
      completed: true,
    };
  }

  /**
   * Safely orchestrate multi-intent queries by validating authorization,
   * completeness, SQL, and execution independently for each intent's own table set.
   */
  async handleMultiIntentTurn({
    session,
    user,
    stage1,
    originalQuery,
    queryForPipeline,
    pending,
  }) {
    const plans = stage1.intentPlans || [];
    if (plans.length > 3) {
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "clarifying",
        message:
          "Your request covers too many different areas at once. Could you please split it into 1 or 2 specific questions?",
        data: [],
        rowCount: 0,
        blocked: false,
        options: [],
        pendingApiAction: null,
        completed: false,
      };
    }

    const checkedPlans = [];
    for (const plan of plans) {
      if (!plan.tables || plan.tables.length === 0) continue;

      const preAuth = await checkPreQueryAuthorization({
        session,
        intent: plan.intent,
        user,
      });
      if (!preAuth.allowed) {
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "blocked",
          message:
            preAuth.reason ||
            "Sorry, you do not have permission to access that information.",
          data: [],
          rowCount: 0,
          blocked: true,
          options: [],
          pendingApiAction: null,
          completed: true,
        };
      }

      const completeness = await this.completenessChecker.check({
        originalQuery,
        contextualizedQuery: queryForPipeline,
        intent: plan.intent,
        tables: plan.tables,
        history: session.history || [],
        user: session.user || user,
        scope: session.scope || null,
        resolvedEntities:
          pending?.resolvedEntities || session.state?.lastResolvedEntities || null,
        applicationDefaults: this.applicationDefaults,
        pendingClarification: pending,
      });

      if (completeness.status !== "READY") {
        const roundCount = Number(pending?.roundCount || 0) + 1;
        if (roundCount > this.maxClarificationRounds) {
          if (session.state?.pendingClarification) {
            delete session.state.pendingClarification;
          }
          return {
            success: true,
            sessionId: session.sessionId,
            workflow: "db_qa",
            step: "clarifying",
            message:
              "Please ask a complete question with the specific employee/team name and date range.",
            data: [],
            rowCount: 0,
            blocked: false,
            options: [],
            pendingApiAction: null,
            completed: false,
            completenessStatus: "MAX_ROUNDS_REACHED",
          };
        }

        const clarificationQuestion =
          completeness.clarification_question ||
          "Could you please provide the missing details so I can check this accurately?";

        session.state = {
          ...(session.state || {}),
          pendingClarification: {
            originalQuery,
            contextualizedQuery: queryForPipeline,
            intent: plan.intent,
            tables: plan.tables,
            resolvedEntities: completeness.resolved_parameters || {},
            existingFilters: {},
            resolvedParameters: completeness.resolved_parameters || {},
            missingParameters: completeness.missing_parameters || [],
            clarificationQuestion,
            roundCount,
            pending: true,
          },
        };

        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "clarifying",
          message: clarificationQuestion,
          data: [],
          rowCount: 0,
          blocked: false,
          options: [],
          pendingApiAction: null,
          completed: false,
          completenessStatus: completeness.status,
        };
      }

      checkedPlans.push({ plan, completeness });
    }

    const messages = [];
    const combinedData = [];
    for (const { plan, completeness } of checkedPlans) {
      const sqlQuestion = buildSqlReadyQuestion(
        queryForPipeline,
        completeness.resolved_parameters
      );
      const built = await this.builder.generateSqlForTables(
        sqlQuestion,
        session.user || user,
        plan.intent,
        plan.tables,
        session.scope || null
      );
      if (!built.allowed) {
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "blocked",
          message:
            built.reason ||
            "Sorry, you do not have permission to access that information.",
          data: [],
          rowCount: 0,
          blocked: true,
          options: [],
          pendingApiAction: null,
          completed: true,
        };
      }

      const result = await this.executor.executeAndFormat({
        question: sqlQuestion,
        sql: built.sql,
        user: session.user || user,
        session,
        intent: plan.intent,
      });
      if (result.blocked) {
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "db_qa",
          step: "blocked",
          message: result.message,
          data: [],
          rowCount: 0,
          blocked: true,
          options: [],
          pendingApiAction: null,
          completed: true,
        };
      }
      if (result.message) messages.push(result.message);
      if (Array.isArray(result.data)) combinedData.push(...result.data);
    }

    if (session.state?.pendingClarification) {
      delete session.state.pendingClarification;
    }

    return {
      success: true,
      sessionId: session.sessionId,
      workflow: "db_qa",
      step: "answered",
      message: messages.join("\n\n") || "No matching records found.",
      data: combinedData,
      rowCount: combinedData.length,
      blocked: false,
      options: [],
      pendingApiAction: null,
      completed: true,
      isMultiIntent: true,
      intents: checkedPlans.map((c) => c.plan.intent),
    };
  }

  /**
   * Plan, validate, optimize, execute, and aggregate a multi-question DB Q&A request.
   */
  async executeMultiQueryPipeline({ session, user, query, sharedContext = {} }) {
    const planned = await this.multiQueryPlanner.createPlan(query, {
      sharedContext,
      scope: session.scope || null,
    });
    if (!planned.valid || !planned.plan) {
      // Fall back safely to single-query pipeline if planner returned invalid JSON
      return null;
    }

    // If planner concluded this is actually a single logical query, let single-query pipeline handle it
    if (!planned.plan.isMultiQuery && planned.plan.queries.length <= 1) {
      return null;
    }

    const validated = validateQueryPlan(planned.plan, {
      user: session.user || user,
      scope: session.scope || null,
    });
    if (!validated.valid) {
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "blocked",
        message: validated.reason || "Unable to validate your multi-part query plan.",
        data: [],
        rowCount: 0,
        blocked: true,
        options: [],
        pendingApiAction: null,
        completed: true,
      };
    }

    const optimized = optimizeQueryPlan(validated);
    const executionResult = await this.multiQueryExecutor.executePlan(optimized, {
      session,
      user: session.user || user,
      scope: session.scope || null,
      history: selectRelevantDbHistory(session.history || [], 6),
    });

    if (executionResult.pendingClarifications.length > 0) {
      session.state = {
        ...(session.state || {}),
        pendingMultiQuery: {
          pending: true,
          roundCount: 1,
          sharedContext: optimized.sharedContext || {},
          completedResults: executionResult.completedResults,
          failedOrUnsupported: executionResult.failedOrUnsupported,
          pendingQueries: executionResult.pendingClarifications,
        },
      };
    } else if (session.state?.pendingMultiQuery) {
      delete session.state.pendingMultiQuery;
    }

    const aggregated = aggregateMultiQueryResults({
      executionResult,
      sharedContext: optimized.sharedContext,
    });

    if (executionResult.completedResults.length > 0) {
      const lastSuccess = executionResult.completedResults[executionResult.completedResults.length - 1];
      updateDbContext(session, {
        intent: lastSuccess.intent,
        resolvedParameters: {
          ...(lastSuccess.resolvedParameters || {}),
          ...(lastSuccess.employee ? { employee_name: lastSuccess.employee } : {}),
          ...(lastSuccess.dateRange ? { date_range: lastSuccess.dateRange } : {}),
        },
        question: query,
        scope: session.scope || null,
        rowCount: aggregated.rowCount,
      });
    }

    let finalMessage = aggregated.message;
    let options = [];
    const hasPendingLeaves = executionResult.completedResults.some(
      (r) => r.intent === "pending_leaves"
    );
    if (hasPendingLeaves && !aggregated.hasPartialClarification && !aggregated.blocked) {
      finalMessage = `${finalMessage}\n\nDo you want to go to the Planning and Approval page?`;
      options = [
        { label: "Yes, take me there", value: "Yes" },
        { label: "No", value: "No" },
      ];
      session.state = {
        ...(session.state || {}),
        pendingNavigation: {
          route: "/attendance/actions/approvals",
          label: "Planning and Approval",
        },
      };
    }

    return {
      success: true,
      sessionId: session.sessionId,
      workflow: "db_qa",
      step: aggregated.step,
      message: finalMessage,
      data: aggregated.data,
      rowCount: aggregated.rowCount,
      blocked: aggregated.blocked,
      options,
      pendingApiAction: null,
      completed: aggregated.completed,
      isMultiQuery: true,
      optimizedQueryCount: optimized.optimizedCount,
      originalQueryCount: optimized.originalCount,
    };
  }

  /**
   * Resume only the unresolved sub-queries from a partially completed multi-query turn.
   */
  async resumePendingMultiQuery({ session, user, pendingMq, replyMessage }) {
    const roundCount = Number(pendingMq.roundCount || 1) + 1;
    const [currentPending, ...restPending] = pendingMq.pendingQueries || [];

    if (!currentPending) {
      delete session.state.pendingMultiQuery;
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "answered",
        message: "All parts of your request have already been completed.",
        data: [],
        rowCount: 0,
        blocked: false,
        options: [],
        pendingApiAction: null,
        completed: true,
      };
    }

    const updatedPending = {
      ...currentPending,
      status: "READY",
      question: `${currentPending.question} (${String(replyMessage || "").trim()})`,
      dateRange: currentPending.dateRange || String(replyMessage || "").trim(),
    };

    const revalidated = validateQueryPlan(
      {
        sharedContext: pendingMq.sharedContext || {},
        queries: [updatedPending, ...restPending.map((q) => ({ ...q, status: "READY" }))],
      },
      { user: session.user || user, scope: session.scope || null }
    );

    const executionResult = await this.multiQueryExecutor.executePlan(revalidated, {
      session,
      user: session.user || user,
      scope: session.scope || null,
      history: selectRelevantDbHistory(session.history || [], 6),
    });

    const allCompleted = [
      ...(pendingMq.completedResults || []),
      ...executionResult.completedResults,
    ];
    const allFailed = [
      ...(pendingMq.failedOrUnsupported || []),
      ...executionResult.failedOrUnsupported,
    ];

    if (executionResult.pendingClarifications.length > 0 && roundCount <= this.maxClarificationRounds) {
      session.state.pendingMultiQuery = {
        pending: true,
        roundCount,
        sharedContext: pendingMq.sharedContext || {},
        completedResults: allCompleted,
        failedOrUnsupported: allFailed,
        pendingQueries: executionResult.pendingClarifications,
      };
    } else {
      delete session.state.pendingMultiQuery;
    }

    const aggregated = aggregateMultiQueryResults({
      executionResult: {
        ...executionResult,
        failedOrUnsupported: allFailed,
      },
      sharedContext: pendingMq.sharedContext || {},
      preCompletedResults: pendingMq.completedResults || [],
    });

    return {
      success: true,
      sessionId: session.sessionId,
      workflow: "db_qa",
      step: aggregated.step,
      message: aggregated.message,
      data: aggregated.data,
      rowCount: aggregated.rowCount,
      blocked: aggregated.blocked,
      options: [],
      pendingApiAction: null,
      completed: aggregated.completed,
      isMultiQuery: true,
    };
  }
}
