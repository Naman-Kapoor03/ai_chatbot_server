// src/ai/workflows/queryCompletenessChecker.js
import GroqLLMClient from "../../llm/groqClient.js";
import { getIntentParameterSpec } from "./intentParameterRegistry.js";

export const VALID_COMPLETENESS_STATUSES = Object.freeze([
  "READY",
  "NEEDS_CLARIFICATION",
  "INSUFFICIENT_CONTEXT",
]);

export const DEFAULT_CONFIDENCE_THRESHOLD = Number(
  process.env.COMPLETENESS_CONFIDENCE_THRESHOLD || 0.7
);

const COMPLETENESS_CHECK_PROMPT = `
You are the Query Completeness Checker for Taurus AI, an enterprise HR & Workforce chatbot.

Your job is ONLY to evaluate whether a Database Q&A request has all mandatory information needed to generate an accurate, unambiguous SQL query.
You must NEVER generate SQL and NEVER answer the HR question itself.

==================================================
INPUT CONTEXT
==================================================
Original Query: {{originalQuery}}
Contextualized Query: {{contextualizedQuery}}
Detected Intent: {{intent}}
Selected Tables: {{tables}}
Intent Description: {{intentDescription}}
Mandatory Parameters: {{requiredParams}}
Optional Parameters (do NOT ask unless materially required): {{optionalParams}}
Valid Application Defaults: {{applicationDefaults}}
Supports Self Resolution ("my/me"): {{supportsSelfResolution}}
Allows Team-Wide Queries ("my team/all"): {{allowTeamWide}}
Requires Analytical Clarity: {{requiresAnalyticalClarity}}

Authenticated User: {{userContext}}
Previously Resolved Entities: {{resolvedEntities}}
Pending Clarification State: {{pendingClarification}}
Authorized Team Employees (ONLY suggest/disambiguate from this list if needed): {{authorizedEmployees}}

Recent Conversation History:
{{historyText}}

==================================================
EVALUATION RULES
==================================================
1. Distinguish between:
   - Intent clarity: Do we know what the user wants?
   - Query completeness: Are all mandatory parameters present (or satisfied by valid application defaults or team-wide scope)?
   - Context completeness: Can missing info (employee, pronouns like "he/she/him/her", "same for Rahul", "this") be resolved from recent history or previously resolved entities?
   - Analytical clarity: For pattern/recurrence questions (e.g., "how long has she been following this pattern?"), is the recurrence criteria / time window defined, or is there only a single-day observation?
2. Never invent arbitrary default date ranges (e.g. do NOT assume "last 7 days" or "this month" for attendance_history if no date/range was given and Valid Application Defaults has no date_range).
3. If Supports Self Resolution is true and user says "my" / "me" / "mera", resolve target_scope to the authenticated user.
4. If Allows Team-Wide Queries is true and user asks about "my team" / "team" / "all employees" (or pending queues like pending_leaves / pending_timesheets), target_scope is satisfied as "team".
5. If a user follows up with "Show me the same for Rahul" (or similar), preserve previous filters (like date_range, metric) from history/resolvedEntities and replace the employee with Rahul.
6. If Pending Clarification State is active and the user's new message is completely unrelated to the pending question or HR database, return status "INSUFFICIENT_CONTEXT".
7. Never expose or suggest employee names outside the Authorized Team Employees list.
8. Only ask a single, clear, focused clarification_question when status is "NEEDS_CLARIFICATION".

==================================================
STRICT JSON OUTPUT CONTRACT
==================================================
Return ONLY valid JSON (no markdown, no explanation outside JSON) with this exact structure:
{
  "status": "READY | NEEDS_CLARIFICATION | INSUFFICIENT_CONTEXT",
  "intent": "{{intent}}",
  "confidence": 0.95,
  "resolved_parameters": {},
  "missing_parameters": [],
  "clarification_question": null,
  "context_used": [],
  "reason": "Brief explanation"
}
`;

function formatHistoryForChecker(history = [], limit = 6) {
  if (!Array.isArray(history) || history.length === 0) return "None";
  return history
    .slice(-limit)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${String(m.content || "").trim()}`)
    .join("\n");
}

function stripJsonFences(rawText = "") {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return "";
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) return fenceMatch[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function buildFallbackClarificationQuestion(intent, missingParams = [], resolved = {}) {
  const target = resolved.employee_name || resolved.target_scope || "";
  const targetLabel = target && target !== "team" && target !== "self" ? `${target}'s ` : "";

  if (missingParams.includes("date_range") && missingParams.includes("target_scope")) {
    return "Which employee (or your team) and which date or date range would you like me to check?";
  }
  if (missingParams.includes("date_range")) {
    if (intent === "attendance_history") {
      return `Which date or date range would you like to check ${targetLabel}attendance for?`;
    }
    if (intent === "timesheet_details") {
      return `Which date or week would you like to check ${targetLabel}timesheet details for?`;
    }
    return "Which date or date range would you like me to check?";
  }
  if (missingParams.includes("target_scope")) {
    return "Which employee or team would you like me to check this for?";
  }
  if (missingParams.includes("analytical_criteria")) {
    return "Would you like me to check how frequently this happens, or identify when this behavior first started?";
  }
  return "Could you please provide the missing details so I can run this query accurately?";
}

/**
 * Find matching authorized employees in `scope.employeeMap` without ever exposing
 * employees outside the user's authorized ReBAC scope.
 * Also tracks whether any single token is ambiguous (e.g., "Rahul" -> Rahul Singh & Rahul Verma)
 * vs. multiple distinct employees in a comparison query (e.g., "Vinod and Naman").
 */
export function findAuthorizedEmployeeMatches(queryText = "", scope = null) {
  if (!scope?.employeeMap || typeof scope.employeeMap !== "object") {
    return [];
  }
  const lowerQuery = String(queryText || "").toLowerCase();
  if (!lowerQuery) return [];

  const entries = Object.entries(scope.employeeMap).map(([id, name]) => ({
    id: Number(id),
    name: String(name || "").trim(),
  }));

  // Exact full-name matches first
  const fullMatches = entries.filter(
    (e) => e.name && lowerQuery.includes(e.name.toLowerCase())
  );
  if (fullMatches.length > 0) {
    return fullMatches.map((m) => ({ ...m, ambiguous: false }));
  }

  // Token/first-name match (ignoring common words < 3 chars)
  const tokens = [
    ...new Set(
      lowerQuery
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 3)
    ),
  ];

  const matched = [];
  const seenIds = new Set();
  for (const token of tokens) {
    const tokenHits = entries.filter((emp) => {
      const firstName = emp.name.split(/\s+/)[0]?.toLowerCase();
      return firstName && firstName.length >= 3 && firstName === token;
    });
    const isAmbiguousToken = tokenHits.length > 1;
    for (const hit of tokenHits) {
      if (!seenIds.has(hit.id)) {
        seenIds.add(hit.id);
        matched.push({ ...hit, ambiguous: isAmbiguousToken, matchedToken: token });
      }
    }
  }
  return matched;
}

/**
 * Validate and normalize the raw JSON response from the completeness LLM.
 * Fails safely if JSON is malformed or violates the output contract.
 */
export function validateCompletenessResponse(
  rawText,
  expectedIntent,
  { confidenceThreshold = DEFAULT_CONFIDENCE_THRESHOLD } = {}
) {
  const safeFailure = (reason) => ({
    status: "INSUFFICIENT_CONTEXT",
    intent: expectedIntent || "unknown",
    confidence: 0,
    resolved_parameters: {},
    missing_parameters: [],
    clarification_question: null,
    context_used: [],
    reason,
    invalidResponse: true,
  });

  if (!rawText || typeof rawText !== "string") {
    return safeFailure("Empty response from Query Completeness Checker.");
  }

  let parsed;
  try {
    parsed = JSON.parse(stripJsonFences(rawText));
  } catch {
    return safeFailure("Malformed JSON returned by Query Completeness Checker.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return safeFailure("Query Completeness Checker output must be a JSON object.");
  }

  const status = String(parsed.status || "").trim().toUpperCase();
  if (!VALID_COMPLETENESS_STATUSES.includes(status)) {
    return safeFailure(`Invalid completeness status: "${parsed.status}".`);
  }

  const confidence = Number(parsed.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    return safeFailure("Invalid confidence score in Query Completeness Checker response.");
  }

  const resolvedParameters =
    parsed.resolved_parameters &&
    typeof parsed.resolved_parameters === "object" &&
    !Array.isArray(parsed.resolved_parameters)
      ? parsed.resolved_parameters
      : {};

  const missingParameters = Array.isArray(parsed.missing_parameters)
    ? parsed.missing_parameters.map((p) => String(p).trim()).filter(Boolean)
    : [];

  const contextUsed = Array.isArray(parsed.context_used)
    ? parsed.context_used.map((c) => String(c).trim()).filter(Boolean)
    : [];

  let finalStatus = status;
  let clarificationQuestion =
    typeof parsed.clarification_question === "string" && parsed.clarification_question.trim()
      ? parsed.clarification_question.trim()
      : null;

  // Never rely on confidence alone: missing mandatory parameters must trigger clarification
  if (finalStatus === "READY" && missingParameters.length > 0) {
    finalStatus = "NEEDS_CLARIFICATION";
    if (!clarificationQuestion) {
      clarificationQuestion = buildFallbackClarificationQuestion(
        expectedIntent,
        missingParameters,
        resolvedParameters
      );
    }
  }

  // Enforce confidence threshold
  if (finalStatus === "READY" && confidence < confidenceThreshold) {
    finalStatus = missingParameters.length > 0 ? "NEEDS_CLARIFICATION" : "INSUFFICIENT_CONTEXT";
    if (finalStatus === "NEEDS_CLARIFICATION" && !clarificationQuestion) {
      clarificationQuestion = buildFallbackClarificationQuestion(
        expectedIntent,
        missingParameters,
        resolvedParameters
      );
    }
  }

  if (finalStatus === "NEEDS_CLARIFICATION" && !clarificationQuestion) {
    clarificationQuestion = buildFallbackClarificationQuestion(
      expectedIntent,
      missingParameters,
      resolvedParameters
    );
  }

  return {
    status: finalStatus,
    intent: String(parsed.intent || expectedIntent || "unknown"),
    confidence,
    resolved_parameters: resolvedParameters,
    missing_parameters: missingParameters,
    clarification_question: finalStatus === "READY" ? null : clarificationQuestion,
    context_used: contextUsed,
    reason: typeof parsed.reason === "string" ? parsed.reason.trim() : "",
  };
}

const DETERMINISTIC_DATE_RE =
  /\b(today|yesterday|tomorrow|aaj|kal|parso|day before yesterday|this week|last week|this month|last month|past\s+(?:few|\d+|two|three|four|five|six|seven|ten|fifteen|thirty)\s+(?:days?|weeks?|months?)|last\s+(?:few|\d+|two|three|four|five|six|seven|ten|fifteen|thirty)\s+(?:days?|weeks?|months?)|\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)|(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}|(?:in|for|of)\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)|from\s+.+?\s+to\s+.+?)\b/i;

function resolveParametersDeterministically({
  query = "",
  spec = {},
  scope = null,
  resolvedEntities = null,
} = {}) {
  const resolved = {};
  const q = String(query || "").trim();
  const lower = q.toLowerCase();

  // 1. Resolve target_scope
  if (scope?.employeeMap) {
    const matches = findAuthorizedEmployeeMatches(q, scope).filter((m) => !m.ambiguous);
    if (matches.length === 1) {
      resolved.employee_name = matches[0].name;
      resolved.target_scope = matches[0].name;
    } else if (matches.length > 1) {
      resolved.employee_names = matches.map((m) => m.name);
      resolved.target_scope = matches.map((m) => m.name).join(", ");
    }
  }

  if (!resolved.target_scope && spec.allowTeamWide && /\b(my team|team|all employees?|everyone|sabhi)\b/i.test(lower)) {
    resolved.target_scope = "team";
  }
  if (!resolved.target_scope && spec.supportsSelfResolution && /\b(my|me|mera|meri|mujhe|i)\b/i.test(lower)) {
    resolved.target_scope = "self";
  }
  if (!resolved.target_scope && (resolvedEntities?.employee_name || resolvedEntities?.target_scope)) {
    if (resolvedEntities.employee_name) resolved.employee_name = resolvedEntities.employee_name;
    resolved.target_scope = resolvedEntities.target_scope || resolvedEntities.employee_name;
  }

  // 2. Resolve date_range
  const dateMatch = q.match(DETERMINISTIC_DATE_RE);
  if (dateMatch) {
    resolved.date_range = dateMatch[0].replace(/^(?:in|for|of)\s+/i, "").trim();
  } else if (resolvedEntities?.date_range) {
    resolved.date_range = resolvedEntities.date_range;
  } else if (spec.defaults?.date_range) {
    resolved.date_range = spec.defaults.date_range;
  }

  const missing = (spec.required || []).filter((req) => {
    if (req === "target_scope") {
      return !resolved.target_scope && !resolved.employee_name;
    }
    return !resolved[req];
  });

  return { resolved, missing };
}

export default class QueryCompletenessChecker {
  constructor(llmClient = null, options = {}) {
    this.llm = llmClient || new GroqLLMClient();
    this.confidenceThreshold =
      options.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD;
    this.applicationDefaults = options.applicationDefaults || {};
  }

  /**
   * Evaluate whether a DB Q&A query has all mandatory parameters and analytical clarity.
   */
  async check({
    originalQuery = "",
    contextualizedQuery = "",
    intent = "",
    tables = [],
    history = [],
    user = null,
    scope = null,
    resolvedEntities = null,
    applicationDefaults = {},
    pendingClarification = null,
  } = {}) {
    const queryToAnalyze = String(contextualizedQuery || originalQuery || "").trim();
    const spec = getIntentParameterSpec(intent, {
      ...this.applicationDefaults,
      ...applicationDefaults,
    });

    // 1. Deterministic authorized-employee disambiguation (ReBAC-safe)
    // Only trigger when a single name token ambiguously matches 2+ employees (e.g. "Rahul" -> Rahul Singh, Rahul Verma),
    // NOT when the user explicitly names 2 distinct employees (e.g. "Vinod and Naman").
    if (intent !== "employee_directory_contact" && scope?.employeeMap) {
      const matches = findAuthorizedEmployeeMatches(queryToAnalyze, scope);
      const ambiguousMatches = matches.filter((m) => m.ambiguous);
      if (ambiguousMatches.length > 1) {
        const names = ambiguousMatches.map((m) => m.name).join(", ");
        return {
          status: "NEEDS_CLARIFICATION",
          intent,
          confidence: 0.95,
          resolved_parameters: {
            candidate_employees: ambiguousMatches.map((m) => m.name),
          },
          missing_parameters: ["target_scope"],
          clarification_question: `Multiple employees in your team match that name (${names}). Which employee would you like to check?`,
          context_used: [],
          reason: "Multiple authorized team members match the provided name.",
        };
      }
    }

    // 2. Deterministic analytical & domain clarity guard for ambiguous pattern queries
    if (
      intent === "work_pattern" &&
      /\b(pattern|this pattern|same pattern|how long|kab se|kitne din se)\b/i.test(queryToAnalyze) &&
      !pendingClarification?.resolvedParameters?.analytical_criteria
    ) {
      const hasSpecificPatternDomain =
        /\b(punch|break|outside|out of office|late|early|absent|leave|chutti|wfh|remote|timesheet|regularization|missed punch|shift|roster|swap|compoff|work pattern|weekly hours)\b/i.test(
          queryToAnalyze
        ) || history.length > 0;

      if (!hasSpecificPatternDomain) {
        return {
          status: "NEEDS_CLARIFICATION",
          intent,
          confidence: 0.9,
          resolved_parameters: {
            ...(resolvedEntities || {}),
          },
          missing_parameters: ["pattern_domain", "analytical_criteria"],
          clarification_question:
            "Which pattern would you like me to check (for example: attendance/punch & break timings, late arrivals/missed punches, leave/WFH trends, timesheet submissions, or shift/roster rotation), and for which timeframe?",
          context_used: [],
          reason: "Pattern query does not specify which HR domain or timeframe to analyze.",
        };
      }

      if (
        !/\b(frequency|frequently|first started|since|last \d+|past \d+|days|weeks|months|count|average)\b/i.test(
          originalQuery
        )
      ) {
        return {
          status: "NEEDS_CLARIFICATION",
          intent,
          confidence: 0.9,
          resolved_parameters: {
            ...(resolvedEntities || {}),
          },
          missing_parameters: ["analytical_criteria"],
          clarification_question:
            "Would you like me to check how frequently this happens, or identify when this behavior first started?",
          context_used: history.length > 0 ? ["recent_history"] : [],
          reason: "Pattern query lacks recurrence criteria or historical baseline.",
        };
      }
    }

    // 2b. Deterministic fast-path: if all mandatory parameters are already satisfied
    // (e.g. "tell me naman's yesterday attendance logs" has both Naman + yesterday),
    // skip the 3B LLM completeness call so small models don't falsely ask for already-provided params.
    const det = resolveParametersDeterministically({
      query: queryToAnalyze,
      spec,
      scope,
      resolvedEntities,
    });

    if (det.missing.length === 0 && !spec.requiresAnalyticalClarity) {
      return {
        status: "READY",
        intent,
        confidence: 0.96,
        resolved_parameters: det.resolved,
        missing_parameters: [],
        clarification_question: null,
        context_used: resolvedEntities ? ["resolved_entities"] : [],
        reason: "All mandatory parameters resolved deterministically.",
      };
    }

    // 3. Build LLM evaluation prompt
    const safeUserContext = user
      ? {
          name: user.name || null,
          role: scope?.role || user.role || null,
          empId: user.employee_id ?? user.emp_id ?? user.empId ?? null,
        }
      : null;

    const authorizedEmployeeNames = scope?.employeeMap
      ? Object.values(scope.employeeMap).slice(0, 50)
      : [];

    const prompt = COMPLETENESS_CHECK_PROMPT.replace("{{originalQuery}}", originalQuery || "")
      .replace("{{contextualizedQuery}}", queryToAnalyze)
      .replace(/\{\{intent\}\}/g, intent || "unknown")
      .replace("{{tables}}", JSON.stringify(tables || []))
      .replace("{{intentDescription}}", spec.description)
      .replace("{{requiredParams}}", JSON.stringify(spec.required))
      .replace("{{optionalParams}}", JSON.stringify(spec.optional))
      .replace("{{applicationDefaults}}", JSON.stringify(spec.defaults))
      .replace("{{supportsSelfResolution}}", String(spec.supportsSelfResolution))
      .replace("{{allowTeamWide}}", String(spec.allowTeamWide))
      .replace("{{requiresAnalyticalClarity}}", String(spec.requiresAnalyticalClarity))
      .replace("{{userContext}}", JSON.stringify(safeUserContext))
      .replace("{{resolvedEntities}}", JSON.stringify(resolvedEntities || {}))
      .replace("{{pendingClarification}}", JSON.stringify(pendingClarification || null))
      .replace("{{authorizedEmployees}}", JSON.stringify(authorizedEmployeeNames))
      .replace("{{historyText}}", formatHistoryForChecker(history, 6));

    try {
      const llmRes = await this.llm.generate(prompt, {
        temperature: 0,
        max_tokens: 512,
        jsonMode: true,
      });

      if (!llmRes?.success || !llmRes?.text) {
        return {
          status: "INSUFFICIENT_CONTEXT",
          intent,
          confidence: 0,
          resolved_parameters: {},
          missing_parameters: [],
          clarification_question: null,
          context_used: [],
          reason: llmRes?.error || "Query Completeness Checker LLM call failed.",
          invalidResponse: true,
        };
      }

      const validated = validateCompletenessResponse(llmRes.text, intent, {
        confidenceThreshold: this.confidenceThreshold,
      });

      // Merge deterministic resolutions so 3B model cannot mark already-present params as missing
      if (!validated.invalidResponse) {
        validated.resolved_parameters = {
          ...det.resolved,
          ...(validated.resolved_parameters || {}),
        };
        if (Array.isArray(validated.missing_parameters) && validated.missing_parameters.length > 0) {
          validated.missing_parameters = validated.missing_parameters.filter((p) => {
            if (p === "target_scope") {
              return !validated.resolved_parameters.target_scope && !validated.resolved_parameters.employee_name;
            }
            return !validated.resolved_parameters[p];
          });
          if (validated.missing_parameters.length === 0 && validated.status === "NEEDS_CLARIFICATION") {
            validated.status = "READY";
            validated.clarification_question = null;
          }
        }
      }

      return validated;
    } catch (err) {
      return {
        status: "INSUFFICIENT_CONTEXT",
        intent,
        confidence: 0,
        resolved_parameters: {},
        missing_parameters: [],
        clarification_question: null,
        context_used: [],
        reason: err?.message || "Query Completeness Checker encountered an error.",
        invalidResponse: true,
      };
    }
  }
}
