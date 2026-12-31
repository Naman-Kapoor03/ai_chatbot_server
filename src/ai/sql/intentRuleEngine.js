// src/ai/sql/intentRuleEngine.js
import { INTENT_TABLE_MAP } from "./schemaRegistry.js";

export const RULE_CATEGORIES = Object.freeze({
  EXACT_FAST_PATH: "exact_fast_path",
  DOMAIN_CANDIDATE: "domain_candidate",
  BROAD_CONVERSATIONAL: "broad_conversational",
});

/**
 * Normalize a user query for intent detection without distorting employee names,
 * dates, or meaningful English/Hinglish domain terms.
 */
export function normalizeIntentQuery(query = "") {
  const originalQuery = String(query ?? "").trim();
  if (!originalQuery) {
    return { originalQuery: "", normalizedQuery: "" };
  }

  const normalizedQuery = originalQuery
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\btime\s+sheets?\b/g, (m) => (m.endsWith("s") ? "timesheets" : "timesheet"))
    .replace(/\bcomp[\s-]+off\b/g, "compoff")
    .replace(/\bregularisation\b/g, "regularization")
    .replace(/\bregularise\b/g, "regularize")
    .replace(/\be-mail\b/g, "email")
    .replace(/[?!.,;:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return { originalQuery, normalizedQuery };
}

/**
 * Structured intent rule catalog divided into 3 explicit categories:
 * 1. `exact_fast_path`: High-specificity, unambiguous queries that can skip the LLM
 *    ONLY when no conflicting domain signals exist.
 * 2. `domain_candidate`: Business-domain signals that produce candidate intents for the LLM.
 * 3. `broad_conversational`: Conversational phrasing ("tell me about...", "show me...")
 *    that must NEVER finalize an intent on its own.
 */
export const INTENT_RULES = Object.freeze([
  // ==================================================
  // CATEGORY 1: EXACT DETERMINISTIC FAST-PATH RULES
  // ==================================================
  {
    id: "fp_mutation_command",
    intent: "mutation_attempt",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.98,
    directMatch: true,
    domain: "mutation",
    pattern:
      /\b(approve|reject|deny|delete|remove|update|modify|edit|insert|create|add|assign|unassign|cancel|withdraw)\b(?:\s+\S+){0,3}\s+\b(it|this|that|the|my|meri|apni|request|application|leave|wfh|compoff|timesheet|shift|roster|record)\b/,
  },
  {
    id: "fp_mutation_hinglish",
    intent: "mutation_attempt",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.98,
    directMatch: true,
    domain: "mutation",
    pattern:
      /\b(approve|reject|deny|submit|regularize|resolve|cancel|delete|remove|update|modify|edit|assign|create)\s+(kar do|kardo|kr do|krdo|please|now)\b|\b(swap|exchange)\s+(my|meri|apni|the)\s+shift\b|\b(my|meri|apni)\s+shift\s+(badal do|change kar do|swap kar do)\b/,
  },
  {
    id: "fp_my_leave_balance",
    intent: "leave_balance",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.97,
    directMatch: true,
    domain: "leave",
    pattern:
      /^(show|check|tell me|what is|get)?\s*(my|meri)\s+(remaining\s+|available\s+)?(leave balance|leaves? balance|casual leaves?|earned leaves?|sick leaves?|paid leaves?)(\s+do i have)?$/,
  },
  {
    id: "fp_how_many_leaves_do_i_have",
    intent: "leave_balance",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.97,
    directMatch: true,
    domain: "leave",
    pattern:
      /^how many\s+(casual|earned|sick|paid|annual)?\s*leaves?\s+do i have$/,
  },
  {
    id: "fp_pending_leaves_exact",
    intent: "pending_leaves",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.96,
    directMatch: true,
    domain: "leave",
    pattern:
      /^(show|list|get|check|what are)?\s*(all\s+|my\s+team'?s?\s+)?(pending\s+leaves?|pending\s+leave\s+applications?|leave\s+applications?\s+pending)$/,
  },
  {
    id: "fp_pending_timesheets_exact",
    intent: "pending_timesheets",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.96,
    directMatch: true,
    domain: "timesheet",
    pattern:
      /^(show|list|get|check)?\s*(all\s+|my\s+team'?s?\s+)?(pending\s+timesheets?|unsubmitted\s+timesheets?)$/,
  },
  {
    id: "fp_pending_wfh_exact",
    intent: "pending_wfh",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.96,
    directMatch: true,
    domain: "wfh",
    pattern:
      /^(show|list|get|check)?\s*(all\s+|my\s+team'?s?\s+)?(pending\s+wfh|pending\s+work\s+from\s+home)$/,
  },
  {
    id: "fp_pending_compoff_exact",
    intent: "pending_compoff",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.96,
    directMatch: true,
    domain: "compoff",
    pattern:
      /^(show|list|get|check)?\s*(all\s+|my\s+team'?s?\s+)?(pending\s+compoff|pending\s+compensatory\s+off)$/,
  },
  {
    id: "fp_holiday_calendar_exact",
    intent: "holiday_calendar",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.96,
    directMatch: true,
    domain: "holiday",
    pattern:
      /^(show|list|get|what are)?\s*(the\s+)?(holiday list|holiday calendar|upcoming holidays|company holidays)$/,
  },
  {
    id: "fp_attendance_yesterday_exact",
    intent: "attendance_history",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.95,
    directMatch: true,
    domain: "attendance",
    pattern:
      /^(show|get|check)\s+(my\s+team'?s?\s+|team\s+|my\s+)?attendance\s+(for\s+)?(yesterday|today)$/,
  },

  // ==================================================
  // CATEGORY 2: DOMAIN-SPECIFIC CANDIDATE RULES
  // ==================================================
  // Timesheet domain
  {
    id: "dom_pending_timesheets",
    intent: "pending_timesheets",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "timesheet",
    pattern: /\b(pending timesheets?|unsubmitted timesheets?|timesheet not submitted|timesheets? pending|timesheet baaki)\b/,
  },
  {
    id: "dom_timesheet_reminders",
    intent: "timesheet_reminders",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "timesheet",
    pattern: /\b(timesheet reminders?|reminder acknowledgments?)\b/,
  },
  {
    id: "dom_timesheet_details",
    intent: "timesheet_details",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "timesheet",
    pattern: /\b(timesheets?|weekly timesheet|logged hours|work hours|working hours|project hours|task hours)\b/,
  },

  // Attendance domain
  {
    id: "dom_team_attendance_presence",
    intent: "team_attendance_presence",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.82,
    directMatch: false,
    domain: "attendance",
    pattern: /\b(who is present|who is absent|team attendance|today attendance|in office|outside|out of office|away from office|office me|office mein|office se bahar|late clock.?in|late aaya|early|on time|as per.*shift|before shift|after shift|present|absent)\b/,
  },
  {
    id: "dom_attendance_history",
    intent: "attendance_history",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.84,
    directMatch: false,
    domain: "attendance",
    pattern: /\b(attendance|punch|punches|punch.?in|punch.?out|clock.?in|clock.?out|break hours?|break time|effective hours?|gross hours?|outside hours?|out of office|away from office|in time|out time)\b/,
  },
  {
    id: "dom_attendance_regularization",
    intent: "attendance_regularization",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "attendance",
    pattern: /\b(regularization|attendance correction|missed punch|missing punch|punch bhool|punch miss)\b/,
  },
  {
    id: "dom_attendance_exceptions",
    intent: "attendance_exceptions",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "attendance",
    pattern: /\b(attendance exceptions?|exception logs?|early checkout)\b/,
  },
  {
    id: "dom_attendance_exception_config",
    intent: "attendance_exception_config",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "attendance",
    pattern: /\b(exception config|exception rules?|exception policy)\b/,
  },
  {
    id: "dom_attendance_addresses",
    intent: "attendance_addresses",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "attendance",
    pattern: /\b(attendance address|check.?in address|registered address)\b/,
  },
  {
    id: "dom_pending_same_day_actions",
    intent: "pending_same_day_actions",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.82,
    directMatch: false,
    domain: "attendance",
    pattern: /\b(same.?day actions?|pending attendance actions?)\b/,
  },
  {
    id: "dom_attendance_notifications",
    intent: "attendance_notifications",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.82,
    directMatch: false,
    domain: "attendance",
    pattern: /\b(attendance notifications?|shift notifications?|clock.?in reminders?|clock.?out reminders?|late clockin notification)\b/,
  },

  // Leave domain
  {
    id: "dom_pending_leaves",
    intent: "pending_leaves",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "leave",
    pattern: /\b(pending leaves?|leave pending|approve nahi hui|chutti.*pending)\b/,
  },
  {
    id: "dom_leave_balance",
    intent: "leave_balance",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.86,
    directMatch: false,
    domain: "leave",
    pattern: /\b(leave balance|remaining leaves?|available leaves?|leaves?\s+remaining|kitni chutti baki|chutti baaki)\b/,
  },
  {
    id: "dom_leave_history",
    intent: "leave_history",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.83,
    directMatch: false,
    domain: "leave",
    pattern: /\b(leave history|past leaves?|leave records?|pichli chutti)\b/,
  },
  {
    id: "dom_leave_policy",
    intent: "leave_policy",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.84,
    directMatch: false,
    domain: "leave",
    pattern: /\b(leave policy|leave rules?|carry forward|encashment|leave accrual)\b/,
  },
  {
    id: "dom_leave_details",
    intent: "leave_details",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.8,
    directMatch: false,
    domain: "leave",
    pattern: /\b(leave|leaves|chutti|on leave|leave application|leave status|leave details)\b/,
  },

  // WFH & Comp-off & Holiday
  {
    id: "dom_pending_wfh",
    intent: "pending_wfh",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "wfh",
    pattern: /\b(pending wfh|wfh pending)\b/,
  },
  {
    id: "dom_wfh_details",
    intent: "wfh_details",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.83,
    directMatch: false,
    domain: "wfh",
    pattern: /\b(wfh|work from home|remote work)\b/,
  },
  {
    id: "dom_pending_compoff",
    intent: "pending_compoff",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "compoff",
    pattern: /\b(pending compoff|compoff pending)\b/,
  },
  {
    id: "dom_compoff_details",
    intent: "compoff_details",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.83,
    directMatch: false,
    domain: "compoff",
    pattern: /\b(compoff|compensatory off)\b/,
  },
  {
    id: "dom_holiday_calendar",
    intent: "holiday_calendar",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "holiday",
    pattern: /\b(holidays?|holiday list|holiday calendar)\b/,
  },

  // Shift, Roster & Pattern domain
  {
    id: "dom_shift_details",
    intent: "shift_details",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.83,
    directMatch: false,
    domain: "shift",
    pattern: /\b(shift|shifts|shift timing|shift details)\b/,
  },
  {
    id: "dom_employee_shift_history",
    intent: "employee_shift_history",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.83,
    directMatch: false,
    domain: "shift",
    pattern: /\b(shift history|previous shift|old shift)\b/,
  },
  {
    id: "dom_employee_shift_config",
    intent: "employee_shift_config",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.83,
    directMatch: false,
    domain: "shift",
    pattern: /\b(shift config|shift configuration)\b/,
  },
  {
    id: "dom_team_roster",
    intent: "team_roster",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.82,
    directMatch: false,
    domain: "shift",
    pattern: /\b(team roster|roster|roster details|roster schedule)\b/,
  },
  {
    id: "dom_shift_swap",
    intent: "shift_swap",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.85,
    directMatch: false,
    domain: "shift",
    pattern: /\b(shift swap|shift exchange|swap request)\b/,
  },
  {
    id: "dom_roster_configuration",
    intent: "roster_configuration",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.82,
    directMatch: false,
    domain: "shift",
    pattern: /\b(roster config|roster configuration|roster rules?)\b/,
  },
  {
    id: "dom_shift_requirements",
    intent: "shift_requirements",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.82,
    directMatch: false,
    domain: "shift",
    pattern: /\b(shift requirements?|staffing requirements?|shift coverage)\b/,
  },
  {
    id: "dom_work_pattern",
    intent: "work_pattern",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.84,
    directMatch: false,
    domain: "pattern",
    pattern: /\b(work pattern|working pattern|weekly work pattern|same pattern|this pattern|break pattern|punch pattern|attendance pattern|following\s+(?:the\s+)?(?:same|this)\s+pattern)\b/,
  },
  {
    id: "dom_attendance_out_together",
    intent: "attendance_history",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.94,
    directMatch: true,
    domain: "attendance",
    pattern: /\b(out together|outside together|in office together)\b/,
  },
  {
    id: "dom_attendance_outside_metrics",
    intent: "attendance_history",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.86,
    directMatch: false,
    domain: "attendance",
    pattern: /\b(outside office|overlapping|break hours|outside minutes|gross hours|effective hours)\b/,
  },
  {
    id: "dom_attendance_late_early",
    intent: "team_attendance_presence",
    category: RULE_CATEGORIES.EXACT_FAST_PATH,
    specificity: "high",
    confidence: 0.93,
    directMatch: true,
    domain: "attendance",
    pattern: /\b(who was late(?: today)?|who came late(?: today)?|who is late(?: today)?|late today|who was early(?: today)?|early today|came early)\b/,
  },

  // Employee Directory & Profile domain
  {
    id: "dom_employee_directory_contact",
    intent: "employee_directory_contact",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.86,
    directMatch: false,
    domain: "directory",
    pattern: /\b(email|email id|email address|phone|phone number|mobile|mobile number|contact number|contact details?|employee code|emp code|emp id)\b/,
  },
  {
    id: "dom_employee_details",
    intent: "employee_details",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.82,
    directMatch: false,
    domain: "employee_profile",
    pattern: /\b(employee profile|employee details|employee master|date of joining|joining date|probation|confirmation date|designation|job title|employment type|work type|resignation date|relieving date)\b/,
  },

  // Projects, Team Hierarchy & Organization domain
  {
    id: "dom_project_details",
    intent: "project_details",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.83,
    directMatch: false,
    domain: "project",
    pattern: /\b(projects?|project details?|project status|client projects?)\b/,
  },
  {
    id: "dom_employee_project_allocation",
    intent: "employee_project_allocation",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.84,
    directMatch: false,
    domain: "project",
    pattern: /\b(project allocation|allocated to project|allocation percentage)\b/,
  },
  {
    id: "dom_team_hierarchy",
    intent: "team_hierarchy",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.83,
    directMatch: false,
    domain: "organization",
    pattern: /\b(team hierarchy|team levels?|reporting manager|reports to|team allocation|my team|team members?)\b/,
  },
  {
    id: "dom_organization_structure",
    intent: "organization_structure",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.83,
    directMatch: false,
    domain: "organization",
    pattern: /\b(business units?|departments?|office locations?|branch locations?|clients list)\b/,
  },
  {
    id: "dom_pending_all",
    intent: "pending_all",
    category: RULE_CATEGORIES.DOMAIN_CANDIDATE,
    specificity: "medium",
    confidence: 0.84,
    directMatch: false,
    domain: "pending",
    pattern: /\b(all pending|everything pending|overall pending|pending actions|all pending approvals)\b/,
  },

  // ==================================================
  // CATEGORY 3: BROAD CONVERSATIONAL RULES (NEVER FINALIZE)
  // ==================================================
  {
    id: "broad_tell_me_about",
    intent: "employee_details",
    category: RULE_CATEGORIES.BROAD_CONVERSATIONAL,
    specificity: "low",
    confidence: 0.3,
    directMatch: false,
    domain: "conversational",
    pattern: /\b(tell me about|details about|information about|info about|kaun hai)\b/,
  },
  {
    id: "broad_show_me_details",
    intent: "employee_details",
    category: RULE_CATEGORIES.BROAD_CONVERSATIONAL,
    specificity: "low",
    confidence: 0.3,
    directMatch: false,
    domain: "conversational",
    pattern: /\b(show me|give me details|profile of|details of|information of|details for)\b/,
  },
]);

/**
 * Evaluate all rules against the normalized query, extract candidate intents
 * and domain signals, and decide whether deterministic fast-path is safe
 * or whether the LLM classifier must be invoked.
 */
export function evaluateIntentRouting(query = "") {
  const { originalQuery, normalizedQuery } = normalizeIntentQuery(query);

  if (!normalizedQuery) {
    return {
      originalQuery,
      normalizedQuery,
      matchedRules: [],
      candidateIntents: [],
      detectedDomains: [],
      hasConflictingDomains: false,
      routingMode: "out_of_scope",
      fastPathIntent: null,
    };
  }

  const matchedRules = INTENT_RULES.filter((rule) =>
    rule.pattern.test(normalizedQuery)
  ).map((rule) => ({
    id: rule.id,
    intent: rule.intent,
    category: rule.category,
    specificity: rule.specificity,
    confidence: rule.confidence,
    directMatch: rule.directMatch,
    domain: rule.domain,
  }));

  const nonBroadRules = matchedRules.filter(
    (r) => r.category !== RULE_CATEGORIES.BROAD_CONVERSATIONAL
  );

  // Only expose valid intents from INTENT_TABLE_MAP as candidates
  const candidateIntents = [
    ...new Set(
      nonBroadRules
        .map((r) => r.intent)
        .filter((intent) => Object.prototype.hasOwnProperty.call(INTENT_TABLE_MAP, intent))
    ),
  ];

  // If ONLY broad conversational rules matched, keep employee_details as a low-confidence candidate
  if (candidateIntents.length === 0 && matchedRules.length > 0) {
    for (const r of matchedRules) {
      if (Object.prototype.hasOwnProperty.call(INTENT_TABLE_MAP, r.intent)) {
        candidateIntents.push(r.intent);
      }
    }
  }

  const detectedDomains = [
    ...new Set(
      nonBroadRules
        .map((r) => r.domain)
        .filter((d) => d && d !== "conversational")
    ),
  ];

  const fastPathMatches = matchedRules.filter(
    (r) => r.category === RULE_CATEGORIES.EXACT_FAST_PATH && r.directMatch
  );
  const uniqueFastPathIntents = [...new Set(fastPathMatches.map((r) => r.intent))];
  const hasConflictingDomains = detectedDomains.length > 1;

  // Mutation commands take immediate fast-path guard priority
  if (uniqueFastPathIntents.includes("mutation_attempt")) {
    return {
      originalQuery,
      normalizedQuery,
      matchedRules,
      candidateIntents: ["mutation_attempt"],
      detectedDomains,
      hasConflictingDomains: false,
      routingMode: "fast_path",
      fastPathIntent: "mutation_attempt",
    };
  }

  // Deterministic fast-path ONLY when there is 1 unambiguous exact fast-path intent
  // and no conflicting domain signals from other domains
  const canFastPath =
    uniqueFastPathIntents.length === 1 &&
    !hasConflictingDomains;

  return {
    originalQuery,
    normalizedQuery,
    matchedRules,
    candidateIntents: [...new Set(candidateIntents)],
    detectedDomains,
    hasConflictingDomains,
    routingMode: canFastPath ? "fast_path" : "llm_with_candidates",
    fastPathIntent: canFastPath ? uniqueFastPathIntents[0] : null,
  };
}
