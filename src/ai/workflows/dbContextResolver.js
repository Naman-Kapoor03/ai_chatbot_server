// src/ai/workflows/dbContextResolver.js
import crypto from "crypto";
import { findAuthorizedEmployeeMatches } from "./queryCompletenessChecker.js";

export const DB_CONTEXT_TTL_MS = Number(
  process.env.DB_CONTEXT_TTL_MS || 30 * 60 * 1000
); // 30 minutes

const MONTH_PATTERN =
  /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i;

const RELATIVE_DATE_PATTERN =
  /\b(today|yesterday|tomorrow|aaj|kal|parso|this week|last week|this month|last month|past\s+(?:few|\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|thirty)\s+(?:days?|weeks?|months?)|last\s+(?:few|\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|thirty)\s+(?:days?|weeks?|months?)|pichle\s+(?:kuch|\d+)\s+din|from\s+.+?\s+to\s+.+?)\b/i;

/**
 * Retrieve active structured DB context from session if present and unexpired.
 */
export function getActiveDbContext(session) {
  const ctx = session?.state?.dbContext;
  if (!ctx || typeof ctx !== "object") return null;
  if (ctx.expiresAt && Date.now() > ctx.expiresAt) {
    delete session.state.dbContext;
    return null;
  }
  return ctx;
}

/**
 * Resolve an employee name strictly against the authorized ReBAC scope.
 * Returns null if unauthorized or ambiguous.
 */
function resolveAuthorizedEmployee(name, scope) {
  if (!name || !scope?.employeeMap) return null;
  const matches = findAuthorizedEmployeeMatches(name, scope);
  if (matches.length === 1) {
    return { employeeId: matches[0].id, employeeName: matches[0].name };
  }
  return null;
}

/**
 * Update structured DB conversation memory ONLY after a successful, validated DB operation.
 * Never stores full SQL rows or unauthorized employee details.
 */
export function updateDbContext(
  session,
  {
    intent = null,
    resolvedParameters = {},
    question = "",
    scope = null,
    rowCount = 0,
    calculationType = null,
  } = {}
) {
  if (!session) return null;
  const now = Date.now();
  const prev = getActiveDbContext(session);

  const rawEmpName =
    resolvedParameters?.employee_name ||
    (resolvedParameters?.target_scope &&
    resolvedParameters.target_scope !== "team" &&
    resolvedParameters.target_scope !== "self"
      ? resolvedParameters.target_scope
      : null);

  const authorizedEmp = rawEmpName
    ? resolveAuthorizedEmployee(rawEmpName, scope)
    : null;

  const isTeamScope =
    resolvedParameters?.target_scope === "team" ||
    /\b(my team|entire team|all employees|all team)\b/i.test(question);

  const activeEntities = isTeamScope
    ? {
        employeeId: null,
        employeeName: null,
        targetScope: "team",
        teamId: null,
        teamName: null,
      }
    : authorizedEmp
    ? {
        employeeId: authorizedEmp.employeeId,
        employeeName: authorizedEmp.employeeName,
        targetScope: "employee",
        teamId: null,
        teamName: null,
      }
    : prev?.activeEntities || {
        employeeId: null,
        employeeName: null,
        targetScope: resolvedParameters?.target_scope || null,
        teamId: null,
        teamName: null,
      };

  const dateLabel =
    resolvedParameters?.date_range ||
    prev?.activeFilters?.dateRange?.label ||
    null;

  const activeFilters = {
    dateRange: dateLabel ? { label: String(dateLabel) } : null,
    status: resolvedParameters?.status || prev?.activeFilters?.status || null,
    metric: resolvedParameters?.metric || prev?.activeFilters?.metric || null,
  };

  const nextContext = {
    lastIntent: intent || prev?.lastIntent || null,
    activeEntities,
    activeFilters,
    lastCalculationType: calculationType || prev?.lastCalculationType || null,
    lastQuestion: String(question || prev?.lastQuestion || "").trim(),
    lastResultMeta: {
      rowCount: Number(rowCount || 0),
      completedAt: now,
    },
    lastSuccessfulTurnId: `turn_${crypto.randomUUID().slice(0, 8)}`,
    createdAt: prev?.createdAt || now,
    updatedAt: now,
    expiresAt: now + DB_CONTEXT_TTL_MS,
  };

  session.state = {
    ...(session.state || {}),
    dbContext: nextContext,
  };

  return nextContext;
}

/**
 * Select only relevant recent DB Q&A history entries so unrelated Policy Q&A or
 * Team Creation turns never pollute DB follow-up resolution.
 */
export function selectRelevantDbHistory(history = [], limit = 6) {
  if (!Array.isArray(history) || history.length === 0) return [];
  const dbOnly = history.filter(
    (entry) => !entry.workflow || entry.workflow === "db_qa"
  );
  return dbOnly.slice(-limit);
}

function humanizeIntent(intent = "") {
  return String(intent || "records").replace(/_/g, " ");
}

export default class DbContextResolver {
  constructor({ contextualizeFn = null } = {}) {
    this.contextualizeFn = contextualizeFn;
  }

  /**
   * Resolve follow-up queries using a 3-level strategy:
   * Level 1: Deterministic resolution using structured dbContext (0 LLM calls)
   * Level 2: LLM contextualization with DB-only relevant history
   * Level 3: Clarification when multiple authorized employees/interpretations match
   */
  async resolve({
    message = "",
    session = null,
    scope = null,
    pendingClarification = null,
  } = {}) {
    const trimmed = String(message || "").trim();
    if (!trimmed) {
      return {
        resolvedQuery: "",
        level: "none",
        usedContext: false,
        needsClarification: false,
        dbContext: null,
      };
    }

    // Never resolve DB context if the last completed workflow was a different workflow
    // (e.g. user switched to Policy Q&A and then asked "What about November?")
    const lastWorkflow = session?.context?.lastWorkflow;
    const dbContext = getActiveDbContext(session);
    if (!dbContext || (lastWorkflow && lastWorkflow !== "db_qa" && !pendingClarification)) {
      if (this.contextualizeFn && Array.isArray(session?.history) && session.history.length > 0) {
        const relevantHistory = selectRelevantDbHistory(session.history, 6);
        const rewritten = await this.contextualizeFn(trimmed, relevantHistory, {
          forceRewrite: Boolean(pendingClarification),
          context: session?.context || null,
        });
        return {
          resolvedQuery: rewritten || trimmed,
          level: rewritten && rewritten !== trimmed ? "llm" : "none",
          usedContext: Boolean(rewritten && rewritten !== trimmed),
          needsClarification: false,
          dbContext: null,
        };
      }
      return {
        resolvedQuery: trimmed,
        level: "none",
        usedContext: false,
        needsClarification: false,
        dbContext: null,
      };
    }

    const lower = trimmed.toLowerCase();

    // ------------------------------------------------------------
    // LEVEL 1A: "Same for <Employee>" / "What about <Employee>?"
    // ------------------------------------------------------------
    const sameForEmpMatch = trimmed.match(
      /^(?:show\s+(?:me\s+)?|do\s+(?:the\s+)?)?(?:same|the same)\s+(?:for|of)\s+([a-z][a-z\s'-]{1,40})[.?!]*$/i
    );
    if (sameForEmpMatch) {
      const targetName = sameForEmpMatch[1].trim();
      const matches = scope?.employeeMap
        ? findAuthorizedEmployeeMatches(targetName, scope)
        : [];

      if (matches.length > 1) {
        const names = matches.map((m) => m.name).join(", ");
        return {
          resolvedQuery: trimmed,
          level: "clarification",
          usedContext: true,
          needsClarification: true,
          clarificationQuestion: `Multiple employees in your team match "${targetName}" (${names}). Which employee would you like to check?`,
          dbContext,
        };
      }

      const finalEmp = matches.length === 1 ? matches[0].name : targetName;
      const intentLabel = humanizeIntent(dbContext.lastIntent);
      const dateLabel = dbContext.activeFilters?.dateRange?.label;
      const statusLabel = dbContext.activeFilters?.status;

      let resolvedQuery = `Show ${finalEmp}'s ${intentLabel}`;
      if (statusLabel) resolvedQuery += ` with status ${statusLabel}`;
      if (dateLabel) resolvedQuery += ` for ${dateLabel}`;

      return {
        resolvedQuery,
        level: "deterministic",
        usedContext: true,
        needsClarification: false,
        overrideParameters: {
          employee_name: finalEmp,
          target_scope: finalEmp,
          ...(dateLabel ? { date_range: dateLabel } : {}),
          ...(statusLabel ? { status: statusLabel } : {}),
        },
        preservedIntent: dbContext.lastIntent,
        dbContext,
      };
    }

    // ------------------------------------------------------------
    // LEVEL 1B: "Show the same report for my team" OR "all employee(s)" / "everyone"
    // ------------------------------------------------------------
    const isTeamWideOverride =
      /^(?:show\s+(?:me\s+)?)?(?:the\s+)?same(?:\s+report)?\s+for\s+(?:my\s+)?team[.?!]*$/i.test(lower) ||
      /\b(all\s+employees?|everyone|everybody|whole\s+team|entire\s+team|poori\s+team|sabhi\s+employees?|sab\s+ka)\b/i.test(lower);

    if (isTeamWideOverride) {
      const intentLabel = humanizeIntent(dbContext.lastIntent);
      const inlineDateMatch = trimmed.match(MONTH_PATTERN) || trimmed.match(RELATIVE_DATE_PATTERN);
      const dateLabel = inlineDateMatch ? inlineDateMatch[0].trim() : dbContext.activeFilters?.dateRange?.label;
      let resolvedQuery = `Show my team's ${intentLabel}`;
      if (dateLabel) resolvedQuery += ` for ${dateLabel}`;

      return {
        resolvedQuery,
        level: "deterministic",
        usedContext: true,
        needsClarification: false,
        overrideParameters: {
          target_scope: "team",
          ...(dateLabel ? { date_range: dateLabel } : {}),
        },
        preservedIntent: dbContext.lastIntent,
        dbContext,
      };
    }

    // ------------------------------------------------------------
    // LEVEL 1C: Date-only follow-up ("What about November?", "November instead", "What about last month?")
    // ------------------------------------------------------------
    const dateFollowUpMatch =
      trimmed.match(/^(?:what about|how about|and for|for)\s+(.+?)[.?!]*$/i) ||
      trimmed.match(/^(.+?)\s+instead[.?!]*$/i);
    if (
      dateFollowUpMatch &&
      (MONTH_PATTERN.test(dateFollowUpMatch[1]) ||
        RELATIVE_DATE_PATTERN.test(dateFollowUpMatch[1]))
    ) {
      const newDate = dateFollowUpMatch[1].trim();
      const empName = dbContext.activeEntities?.employeeName;
      const targetLabel =
        dbContext.activeEntities?.targetScope === "team"
          ? "my team's"
          : empName
          ? `${empName}'s`
          : "";
      const intentLabel = humanizeIntent(dbContext.lastIntent);
      const resolvedQuery = `Show ${targetLabel} ${intentLabel} for ${newDate}`
        .replace(/\s+/g, " ")
        .trim();

      return {
        resolvedQuery,
        level: "deterministic",
        usedContext: true,
        needsClarification: false,
        overrideParameters: {
          ...(empName ? { employee_name: empName, target_scope: empName } : {}),
          ...(dbContext.activeEntities?.targetScope === "team"
            ? { target_scope: "team" }
            : {}),
          date_range: newDate,
        },
        preservedIntent: dbContext.lastIntent,
        dbContext,
      };
    }

    // ------------------------------------------------------------
    // LEVEL 1D: Status-only filter follow-up ("Only approved ones", "Only pending ones")
    // ------------------------------------------------------------
    const statusMatch = lower.match(
      /^(?:only\s+|just\s+|show\s+only\s+)?(approved|pending|rejected|cancelled)(?:\s+ones?)?[.?!]*$/i
    );
    if (statusMatch) {
      const status = statusMatch[1].toLowerCase();
      const empName = dbContext.activeEntities?.employeeName;
      const targetLabel =
        dbContext.activeEntities?.targetScope === "team"
          ? "my team's"
          : empName
          ? `${empName}'s`
          : "";
      const intentLabel = humanizeIntent(dbContext.lastIntent);
      const dateLabel = dbContext.activeFilters?.dateRange?.label;
      let resolvedQuery = `Show only ${status} ${targetLabel} ${intentLabel}`
        .replace(/\s+/g, " ")
        .trim();
      if (dateLabel) resolvedQuery += ` for ${dateLabel}`;

      return {
        resolvedQuery,
        level: "deterministic",
        usedContext: true,
        needsClarification: false,
        overrideParameters: {
          ...(empName ? { employee_name: empName, target_scope: empName } : {}),
          ...(dateLabel ? { date_range: dateLabel } : {}),
          status,
        },
        preservedIntent: dbContext.lastIntent,
        dbContext,
      };
    }

    // ------------------------------------------------------------
    // LEVEL 1E: Pronoun + new domain operation ("Now show his timesheet", "Show his leave balance")
    // ------------------------------------------------------------
    const pronounPattern = /\b(he|she|his|her|him|uska|uski|uske|unke|unka)\b/i;
    if (pronounPattern.test(trimmed) && dbContext.activeEntities?.employeeName) {
      const empName = dbContext.activeEntities.employeeName;
      const replaced = trimmed
        .replace(/\b(his|her|uska|uski|uske|unka)\b/gi, `${empName}'s`)
        .replace(/\b(he|she|him)\b/gi, empName);

      return {
        resolvedQuery: replaced,
        level: "deterministic",
        usedContext: true,
        needsClarification: false,
        overrideParameters: {
          employee_name: empName,
          target_scope: empName,
        },
        dbContext,
      };
    }

    // ------------------------------------------------------------
    // LEVEL 2: LLM Contextualization using DB-only relevant history
    // ------------------------------------------------------------
    if (this.contextualizeFn && Array.isArray(session?.history) && session.history.length > 0) {
      const relevantHistory = selectRelevantDbHistory(session.history, 6);
      const rewritten = await this.contextualizeFn(trimmed, relevantHistory, {
        forceRewrite: Boolean(pendingClarification),
        context: {
          ...(session?.context || {}),
          dbContext,
        },
      });
      return {
        resolvedQuery: rewritten || trimmed,
        level: rewritten && rewritten !== trimmed ? "llm" : "none",
        usedContext: Boolean(rewritten && rewritten !== trimmed),
        needsClarification: false,
        dbContext,
      };
    }

    return {
      resolvedQuery: trimmed,
      level: "none",
      usedContext: false,
      needsClarification: false,
      dbContext,
    };
  }
}
