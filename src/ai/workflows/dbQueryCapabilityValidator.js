// src/ai/workflows/dbQueryCapabilityValidator.js
import { INTENT_TABLE_MAP, TABLE_SCHEMAS } from "../sql/schemaRegistry.js";
import { GLOBAL_INTENTS, DIRECTORY_INTENTS } from "../auth/scopeManager.js";

export const CAPABILITY_STATUSES = Object.freeze([
  "READY",
  "NEEDS_CLARIFICATION",
  "UNSUPPORTED_CAPABILITY",
  "INSUFFICIENT_DATA",
]);

function extractColumnNames(tableName) {
  const schema = TABLE_SCHEMAS[tableName];
  if (!schema || !Array.isArray(schema.columns)) return [];
  return schema.columns.map((col) => String(col).split(/\s+/)[0].trim().toLowerCase());
}

function hasRequiredColumns(tableName, requiredCols = []) {
  const cols = new Set(extractColumnNames(tableName));
  return requiredCols.every((c) => cols.has(c.toLowerCase()));
}

export default class DbQueryCapabilityValidator {
  constructor({ checkDataAvailabilityFn = null } = {}) {
    this.checkDataAvailabilityFn = checkDataAvailabilityFn;
  }

  /**
   * Validate whether the selected intent, registry tables, schema columns,
   * calculation semantics, and authorization scope can execute the request.
   */
  async validate({
    query = "",
    intent = "",
    tables = [],
    resolvedParameters = {},
    user = null,
    scope = null,
    pendingClarification = null,
  } = {}) {
    const q = String(query || "").trim();
    const lower = q.toLowerCase();

    // 1. Validate intent & registry tables
    if (!intent || !Object.prototype.hasOwnProperty.call(INTENT_TABLE_MAP, intent)) {
      return {
        status: "UNSUPPORTED_CAPABILITY",
        reason: `Intent "${intent}" is not registered in INTENT_TABLE_MAP.`,
        clarification_question: null,
        calculationType: null,
      };
    }

    const effectiveTables = Array.isArray(tables) && tables.length > 0
      ? tables
      : [...(INTENT_TABLE_MAP[intent] || [])];

    const missingTables = effectiveTables.filter((t) => !TABLE_SCHEMAS[t]);
    if (missingTables.length > 0) {
      return {
        status: "UNSUPPORTED_CAPABILITY",
        reason: `Missing schema definitions for tables: ${missingTables.join(", ")}.`,
        clarification_question: null,
        calculationType: null,
      };
    }

    // 2. Scope applicability check for non-global, non-directory intents
    const isGlobal = GLOBAL_INTENTS.has(intent) || DIRECTORY_INTENTS.has(intent);
    if (!isGlobal && !scope && !user?.emp_id && !user?.empId && !user?.employee_id && !user?.id) {
      return {
        status: "INSUFFICIENT_DATA",
        reason: "Authenticated employee or manager scope is required for this query.",
        clarification_question: null,
        calculationType: null,
      };
    }

    // 3. Punch-log / LEAD-LAG / outside-office duration capability check
    const requestsOutsideDuration =
      /\b(outside|out of office|away from office|break hours?|break time|effective hours?|gross hours?|outside hours?|outside minutes)\b/i.test(
        lower
      ) &&
      /\b(more than|greater than|exceed|over|least|most|total|duration|hour|hours|hr|hrs|minute|minutes|min|mins|long)\b/i.test(
        lower
      );

    if (requestsOutsideDuration) {
      const hasKeka = effectiveTables.includes("attendance_keka");
      const hasKekaCols = hasKeka && hasRequiredColumns("attendance_keka", ["logtime", "direction"]);

      if (!hasKeka || !hasKekaCols) {
        return {
          status: "UNSUPPORTED_CAPABILITY",
          reason: `The "${intent}" intent and its mapped tables (${effectiveTables.join(", ")}) do not include punch-log timestamps (attendance_keka.logtime, direction) required for outside-office duration calculations.`,
          clarification_question: null,
          calculationType: null,
        };
      }

      // Disambiguate continuous vs cumulative duration for present/today queries
      const isHistoricalDate =
        /\b(yesterday|kal|last week|last month|past\s+(?:few|\d+|two|three|four|five|six|seven|ten|fifteen|thirty)\s+(?:days?|weeks?|months?)|last\s+(?:few|\d+|two|three|four|five|six|seven|ten|fifteen|thirty)\s+(?:days?|weeks?|months?)|\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december))\b/i.test(
          lower
        ) ||
        (resolvedParameters?.date_range &&
          !/^(today|now|current)$/i.test(String(resolvedParameters.date_range).trim()));

      const specifiesCalculationMode =
        /\b(continuously|continuous|currently outside|right now|at a stretch|cumulative|total|overall|sum)\b/i.test(
          lower
        ) ||
        Boolean(resolvedParameters?.calculation_type) ||
        Boolean(pendingClarification?.resolvedParameters?.calculation_type);

      if (!isHistoricalDate && !specifiesCalculationMode) {
        return {
          status: "NEEDS_CLARIFICATION",
          reason: "Outside-office duration for today can mean either currently outside continuously or total cumulative break duration today.",
          clarification_question:
            "Would you like me to check employees who are **currently outside continuously** for that duration, or employees whose **total cumulative outside-office time today** exceeds it?",
          calculationType: null,
        };
      }
    }

    // 4. Optional data availability check (e.g., historical punch data check)
    if (typeof this.checkDataAvailabilityFn === "function") {
      try {
        const avail = await this.checkDataAvailabilityFn({
          intent,
          tables: effectiveTables,
          resolvedParameters,
          query: q,
        });
        if (avail && avail.available === false) {
          return {
            status: "INSUFFICIENT_DATA",
            reason:
              avail.reason ||
              "Required historical records are not available in the database for the requested period.",
            clarification_question: null,
            calculationType: null,
          };
        }
      } catch {
        // Non-fatal if availability probe isn't supported
      }
    }

    const calculationType = /\b(continuously|continuous|currently outside)\b/i.test(lower)
      ? "continuous_outside"
      : requestsOutsideDuration
      ? "cumulative_outside"
      : null;

    return {
      status: "READY",
      reason: "Schema, columns, and calculation capabilities verified.",
      clarification_question: null,
      calculationType,
    };
  }
}
