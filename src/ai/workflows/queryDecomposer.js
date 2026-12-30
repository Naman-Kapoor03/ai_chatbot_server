// src/ai/workflows/queryDecomposer.js
import { findAuthorizedEmployeeMatches } from "./queryCompletenessChecker.js";

const DATE_FRAGMENT_RE =
  /\b(today|yesterday|tomorrow|aaj|kal|parso|this week|last week|this month|last month|for\s+(?:january|february|march|april|may|june|july|august|september|october|november|december|dec|nov|oct|sep|aug|jul|jun|apr|mar|feb|jan)|in\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)|from\s+.+?\s+to\s+.+?|\d{4}-\d{2}-\d{2})\b/i;

/**
 * Decompose a multi-question English/Hinglish message into logical sub-question clauses,
 * preserving shared context (employee, date range, team scope) and per-clause employee bindings.
 */
export function decomposeQuery(message = "", { sharedContext = {}, scope = null } = {}) {
  const originalMessage = String(message || "").trim();
  if (!originalMessage) {
    return {
      originalMessage: "",
      sharedContext: { ...sharedContext },
      clauses: [],
    };
  }

  // Extract shared date range if present at message level
  const dateMatch = originalMessage.match(DATE_FRAGMENT_RE);
  const sharedDateRange = sharedContext.dateRange || (dateMatch ? dateMatch[0].replace(/^(for|in)\s+/i, "").trim() : null);

  // Split by question marks, semicolons, commas, or conjunctions ("and", "also", "aur")
  // while keeping "from X to Y" intact
  const rawParts = originalMessage
    .split(/\s*(?:[?;]|\band\b|\balso\b|\baur\b|,\s*(?=(?:and|also|aur|his|her|how|what|show|tell|check|[a-z]+'s|remaining|pending|leaves?|attendance|timesheet|salary|payroll|shift|wfh)))/i)
    .map((s) => s.trim().replace(/^[,.\s]+|[,.\s]+$/g, ""))
    .filter((s) => s.length >= 3);

  const matchedEmployeesAll = scope?.employeeMap
    ? findAuthorizedEmployeeMatches(originalMessage, scope)
    : [];

  // Default shared employee only if exactly ONE employee is mentioned across the entire query
  const defaultSharedEmployee =
    sharedContext.employee ||
    (matchedEmployeesAll.length === 1 ? matchedEmployeesAll[0].name : null);

  const isTeamWide =
    Boolean(sharedContext.teamScope) ||
    /\b(my team|entire team|all employees)\b/i.test(originalMessage);

  const clauses = rawParts.map((part, idx) => {
    const clauseEmpMatches = scope?.employeeMap
      ? findAuthorizedEmployeeMatches(part, scope)
      : [];
    const clauseDateMatch = part.match(DATE_FRAGMENT_RE);

    // Bind explicit employee in this clause first; otherwise inherit defaultSharedEmployee
    const explicitEmp =
      clauseEmpMatches.length === 1
        ? clauseEmpMatches[0].name
        : null;

    return {
      id: `q${idx + 1}`,
      rawClause: part,
      employee: explicitEmp || defaultSharedEmployee || null,
      dateRange: clauseDateMatch
        ? clauseDateMatch[0].replace(/^(for|in)\s+/i, "").trim()
        : sharedDateRange,
      teamScope: isTeamWide && !explicitEmp && !defaultSharedEmployee,
    };
  });

  return {
    originalMessage,
    sharedContext: {
      employee: defaultSharedEmployee,
      dateRange: sharedDateRange,
      teamScope: isTeamWide,
    },
    clauses,
  };
}
