// src/ai/workflows/multiQueryAggregator.js

function formatIntentTitle(intent = "") {
  return String(intent || "Details")
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Aggregate verified multi-query sub-results into one clean, grounded response.
 * Never invents data, never exposes raw SQL or internal errors, and clearly
 * separates completed answers, unsupported/unauthorized notices, and pending clarifications.
 */
export function aggregateMultiQueryResults({
  executionResult,
  sharedContext = {},
  preCompletedResults = [],
} = {}) {
  const completed = [
    ...preCompletedResults,
    ...(executionResult?.completedResults || []),
  ];
  const pendingClarifications = executionResult?.pendingClarifications || [];
  const failedOrUnsupported = executionResult?.failedOrUnsupported || [];

  const sections = [];
  const seenBlocks = new Set();

  if (sharedContext?.employee) {
    const headerParts = [sharedContext.employee, sharedContext.dateRange].filter(Boolean);
    if (headerParts.length > 0) {
      sections.push(`**${headerParts.join(" — ")}**`);
    }
  }

  for (const item of completed) {
    const title = formatIntentTitle(item.intent);
    const empSuffix =
      item.employee &&
      item.employee !== "self" &&
      item.employee !== "team" &&
      item.employee !== sharedContext?.employee
        ? ` (${item.employee})`
        : "";
    const heading = `**${title}${empSuffix}**`;
    const body = String(item.message || "").trim();
    const cleanBody = body.startsWith(heading) ? body.slice(heading.length).trim() : body;
    const block = `${heading}\n${cleanBody}`;
    if (!seenBlocks.has(block)) {
      seenBlocks.add(block);
      sections.push(block);
    }
  }

  for (const item of failedOrUnsupported) {
    const title = formatIntentTitle(item.intent);
    const label = item.status === "UNAUTHORIZED" ? "Access Restricted" : "Unavailable";
    sections.push(`**${title} (${label})**\n${item.message}`);
  }

  if (pendingClarifications.length > 0) {
    const firstPending = pendingClarifications[0];
    const qText =
      firstPending.clarificationQuestion ||
      firstPending.message ||
      "Could you please provide the missing details?";
    sections.push(`**Clarification Needed (${formatIntentTitle(firstPending.intent)})**\n${qText}`);
  }

  const combinedData = completed.flatMap((c) => (Array.isArray(c.data) ? c.data : []));
  const hasPending = pendingClarifications.length > 0;
  const allUnauthorized =
    completed.length === 0 &&
    pendingClarifications.length === 0 &&
    failedOrUnsupported.length > 0 &&
    failedOrUnsupported.every((f) => f.status === "UNAUTHORIZED");

  return {
    message: sections.join("\n\n") || "Your query is not clear enough. Please be clear with your query (include the specific employee/team, date range, and metric).",
    data: combinedData,
    rowCount: combinedData.length,
    step: hasPending ? "clarifying" : allUnauthorized ? "blocked" : "answered",
    blocked: allUnauthorized,
    completed: !hasPending,
    hasPartialClarification: hasPending,
  };
}
