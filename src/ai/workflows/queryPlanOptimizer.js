// src/ai/workflows/queryPlanOptimizer.js

/**
 * Group compatible validated sub-queries that share the exact same intent,
 * employee identity, date range, and status filter into a single optimized query
 * so we don't run redundant SQL queries for metrics from the same dataset.
 *
 * Never combines different intents, different employees, or non-READY queries.
 */
export function optimizeQueryPlan(validatedPlan) {
  if (!validatedPlan || !Array.isArray(validatedPlan.queries)) {
    return validatedPlan;
  }

  const optimized = [];
  const groupIndex = new Map();

  for (const q of validatedPlan.queries) {
    // Only group READY queries with no dependencies
    const canGroup =
      q.status === "READY" &&
      (!Array.isArray(q.dependsOn) || q.dependsOn.length === 0);

    if (!canGroup) {
      optimized.push({
        ...q,
        sourceIds: [q.id],
      });
      continue;
    }

    const groupKey = JSON.stringify({
      intent: q.intent,
      employeeId: q.employeeId ?? null,
      employee: q.employee ? String(q.employee).toLowerCase().trim() : null,
      dateRange: q.dateRange ? String(q.dateRange).toLowerCase().trim() : null,
      statusFilter: q.statusFilter ? String(q.statusFilter).toLowerCase().trim() : null,
    });

    if (groupIndex.has(groupKey)) {
      const existing = optimized[groupIndex.get(groupKey)];
      const mergedMetrics = [
        ...new Set([...(existing.requestedMetrics || []), ...(q.requestedMetrics || [])]),
      ];
      existing.requestedMetrics = mergedMetrics;
      existing.sourceIds = [...existing.sourceIds, q.id];
      if (q.question && !existing.question.toLowerCase().includes(q.question.toLowerCase())) {
        existing.question = `${existing.question}; also include ${q.question}`;
      }
    } else {
      groupIndex.set(groupKey, optimized.length);
      optimized.push({
        ...q,
        sourceIds: [q.id],
      });
    }
  }

  return {
    ...validatedPlan,
    queries: optimized,
    originalCount: validatedPlan.queries.length,
    optimizedCount: optimized.length,
  };
}
