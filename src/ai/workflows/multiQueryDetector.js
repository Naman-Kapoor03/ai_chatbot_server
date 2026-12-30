// src/ai/workflows/multiQueryDetector.js
import { evaluateIntentRouting } from "../sql/intentRuleEngine.js";
import { findAuthorizedEmployeeMatches } from "./queryCompletenessChecker.js";

/**
 * Classify whether a DB Q&A message is:
 * - `SINGLE_QUERY`: one logical question (even with multiple metrics in one domain)
 * - `MULTI_QUERY`: multiple independent questions, multiple distinct domains/intents,
 *    or multiple employees paired with distinct operations.
 */
export function detectMultiQuery(message = "", { routing = null, scope = null } = {}) {
  const trimmed = String(message || "").trim();
  if (!trimmed) {
    return {
      isMultiQuery: false,
      queryType: "SINGLE_QUERY",
      reasons: [],
      detectedDomains: [],
      candidateIntents: [],
      matchedEmployees: [],
    };
  }

  const effectiveRouting = routing || evaluateIntentRouting(trimmed);
  const { detectedDomains, candidateIntents } = effectiveRouting;
  const matchedEmployees = scope?.employeeMap
    ? findAuthorizedEmployeeMatches(trimmed, scope)
    : [];

  const reasons = [];

  // 1. Multiple explicit question marks (e.g. "How many leaves? Also show attendance?")
  const questionMarkCount = (trimmed.match(/\?/g) || []).length;
  if (questionMarkCount >= 2) {
    reasons.push("multiple_questions");
  }

  // 2. Multiple distinct business domains (e.g. attendance + leave + timesheet)
  // Ignore "conversational" and treat "attendance" + "shift" as single domain when it's "early/late as per shift"
  const meaningfulDomains = detectedDomains.filter((d) => d !== "conversational");
  const isShiftAttendanceComparison =
    meaningfulDomains.length === 2 &&
    meaningfulDomains.includes("attendance") &&
    meaningfulDomains.includes("shift") &&
    /\b(early|late|on time|as per.*shift|before shift|after shift)\b/i.test(trimmed) &&
    !/\b(and|also|aur|,)\b/i.test(trimmed);

  const isSingleAttendanceMetricsList =
    meaningfulDomains.length === 2 &&
    meaningfulDomains.includes("attendance") &&
    meaningfulDomains.includes("timesheet") &&
    /\b(present|absent|late)\b/i.test(trimmed) &&
    !/\b(timesheet|timesheets|weekly timesheet|logged hours|project hours)\b/i.test(trimmed);

  if (meaningfulDomains.length >= 2 && !isShiftAttendanceComparison && !isSingleAttendanceMetricsList) {
    reasons.push("multiple_domains");
  }

  // 3. Multiple distinct candidate intents across clauses joined by conjunctions/commas
  const hasConjunctionOrList =
    /\b(and|also|plus|aur|as well as)\b|,/i.test(trimmed);
  if (candidateIntents.length >= 2 && hasConjunctionOrList && !isShiftAttendanceComparison && !isSingleAttendanceMetricsList) {
    // Check if it's just multiple metrics in one domain (e.g. "present days, absent days, late arrivals, and working hours")
    if (meaningfulDomains.length >= 2 || candidateIntents.some((i) => i !== candidateIntents[0])) {
      // Only mark multi-query if they aren't all inside a single attendance presence/history metric list
      const allSameAttendanceDomain =
        meaningfulDomains.length === 1 &&
        meaningfulDomains[0] === "attendance" &&
        candidateIntents.every((i) => i === "team_attendance_presence" || i === "attendance_history");
      if (!allSameAttendanceDomain) {
        reasons.push("multiple_intents");
      }
    }
  }

  // 4. Multiple employees with possessive/separate operations (e.g., "Rahul's attendance and Priya's leave balance")
  if (matchedEmployees.length >= 2 && meaningfulDomains.length >= 2) {
    reasons.push("multiple_employees_and_domains");
  }

  // 5. Unsupported domain terms mixed with supported ones (e.g., "attendance, leave balance, and salary/payroll details")
  if (
    /\b(salary|payroll|payslip|ctc|compensation)\b/i.test(trimmed) &&
    meaningfulDomains.length >= 1 &&
    hasConjunctionOrList
  ) {
    reasons.push("mixed_supported_and_unsupported_domain");
  }

  const isMultiQuery = reasons.length > 0;

  return {
    isMultiQuery,
    queryType: isMultiQuery
      ? "MULTI_QUERY"
      : matchedEmployees.length >= 2 || /\b(present|absent|late|working hours)\b/i.test(trimmed)
      ? "MULTI_METRIC_SINGLE_QUERY"
      : "SINGLE_QUERY",
    reasons,
    detectedDomains: meaningfulDomains,
    candidateIntents,
    matchedEmployees,
  };
}
