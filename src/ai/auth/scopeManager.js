// src/ai/auth/scopeManager.js
import crypto from "crypto";
import { normalizeRole } from "../sql/sqlValidator.js";

export const GLOBAL_INTENTS = new Set([
  "holiday_calendar",
  "leave_policy",
  "roster_configuration",
  "shift_requirements",
  "attendance_exception_config",
  "organization_structure",
]);

export const DIRECTORY_INTENTS = new Set([
  "employee_directory_contact",
]);

const SCOPE_REFRESH_TTL_MS = Number(process.env.SCOPE_CACHE_TTL_MS || 5 * 60 * 1000);
const ERP_TIMEOUT_MS = Number(process.env.ERP_API_TIMEOUT_MS || 5000);

function toNumericIds(list = []) {
  const out = [];
  for (const val of list) {
    const n = Number(val);
    if (Number.isInteger(n) && n > 0) {
      out.push(n);
    }
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

function computeScopeVersion(payload) {
  const canonical = JSON.stringify({
    userId: payload.userId,
    role: payload.role,
    managedTeamIds: payload.managedTeamIds,
    accessibleEmployeeIds: payload.accessibleEmployeeIds,
  });
  return crypto.createHash("sha256").update(canonical).digest("hex").slice(0, 12);
}

/**
 * Normalize the ERP `/api/organization/managed-teams/` response (or frontend-forwarded payload)
 * into a structured RBAC + ReBAC scope object.
 */
export function normalizeScopePayload(raw) {
  if (!raw || typeof raw !== "object") return null;

  // Must look like an ERP scope payload
  const hasManagedTeams = Array.isArray(raw.managed_teams);
  const hasAccessibleEmployees =
    raw.accessible_employees && typeof raw.accessible_employees === "object";
  if (!hasManagedTeams && !hasAccessibleEmployees && !Array.isArray(raw.accessible_employee_ids)) {
    return null;
  }

  const userId = raw.user_id ?? raw.manager_id ?? raw.emp_id ?? raw.empId ?? null;
  const rawRole = raw.role ?? "";
  const role = normalizeRole(rawRole);

  const managedTeams = (raw.managed_teams || []).map((t) => {
    const empObj = t?.employees && typeof t.employees === "object" ? t.employees : {};
    return {
      teamId: Number(t.team_id ?? t.id),
      teamName: String(t.team_name ?? t.name ?? ""),
      employeeIds: toNumericIds(Object.keys(empObj)),
      employees: empObj,
    };
  });

  const managedTeamIds = toNumericIds(managedTeams.map((t) => t.teamId));
  const teamEmployeeIds = toNumericIds(managedTeams.flatMap((t) => t.employeeIds));
  const teamEmployeeSet = new Set(teamEmployeeIds);

  const employeeMap = {};
  for (const t of managedTeams) {
    Object.assign(employeeMap, t.employees);
  }
  if (hasAccessibleEmployees) {
    Object.assign(employeeMap, raw.accessible_employees);
  }

  const accessibleFromMap = hasAccessibleEmployees
    ? Object.keys(raw.accessible_employees)
    : raw.accessible_employee_ids || [];

  const accessibleEmployeeIds = toNumericIds([
    ...accessibleFromMap,
    ...teamEmployeeIds,
    ...(Array.isArray(raw.direct_reporting_employee_ids) ? raw.direct_reporting_employee_ids : []),
  ]);

  const directReportingEmployeeIds = Array.isArray(raw.direct_reporting_employee_ids)
    ? toNumericIds(raw.direct_reporting_employee_ids)
    : accessibleEmployeeIds.filter((id) => !teamEmployeeSet.has(id));

  const normalized = {
    userId: userId !== null ? String(userId) : null,
    rawRole: String(rawRole),
    role,
    managedTeamIds,
    managedTeams,
    teamEmployeeIds,
    directReportingEmployeeIds,
    accessibleEmployeeIds,
    employeeMap,
    fetchedAt: Date.now(),
  };

  normalized.scopeVersion =
    raw.scope_version !== undefined && raw.scope_version !== null
      ? String(raw.scope_version)
      : computeScopeVersion(normalized);

  return normalized;
}

/**
 * Fetch authoritative manager scope from Server 2 (`/api/organization/managed-teams/`).
 */
export async function fetchScopeFromErp({ token = null, baseUrl = process.env.ERP_BASE_URL } = {}) {
  if (!baseUrl) {
    return { configured: false, ok: false, scope: null, error: "ERP_BASE_URL not configured" };
  }

  const cleanBase = String(baseUrl).replace(/\/+$/, "");
  const url = `${cleanBase}/api/organization/managed-teams/`;

  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = /^Bearer\s+/i.test(token) ? token : `Bearer ${token}`;
  }
  if (process.env.ERP_SERVICE_TOKEN) {
    headers["X-Service-Token"] = process.env.ERP_SERVICE_TOKEN;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ERP_TIMEOUT_MS);

  try {
    const res = await fetch(url, { method: "GET", headers, signal: controller.signal });
    if (!res.ok) {
      return {
        configured: true,
        ok: false,
        scope: null,
        error: `ERP scope API returned HTTP ${res.status}`,
      };
    }
    const data = await res.json();
    const scope = normalizeScopePayload(data);
    if (!scope) {
      return {
        configured: true,
        ok: false,
        scope: null,
        error: "ERP scope API returned an invalid scope payload.",
      };
    }
    return { configured: true, ok: true, scope, error: "" };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      scope: null,
      error: `Failed to reach ERP scope API: ${err?.message || "timeout"}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ensure the session has a valid, non-stale scope when ERP is configured or scope was invalidated.
 * Fails closed if ERP is configured and unreachable.
 */
export async function ensureFreshScope(session, { forceRefresh = false } = {}) {
  const erpConfigured = Boolean(process.env.ERP_BASE_URL);
  const existing = session?.scope || null;
  const isExpired =
    existing && Date.now() - (existing.fetchedAt || 0) > SCOPE_REFRESH_TTL_MS;
  const needsRefresh = forceRefresh || Boolean(session?.scopeInvalidated) || !existing || isExpired;

  if (!needsRefresh && existing) {
    return { ok: true, scope: existing, refreshed: false };
  }

  if (erpConfigured && (session?.token || process.env.ERP_SERVICE_TOKEN)) {
    const erpRes = await fetchScopeFromErp({ token: session?.token });
    if (!erpRes.ok) {
      // Fail closed when Server 2 is configured but unavailable
      return {
        ok: false,
        scope: null,
        refreshed: false,
        error: erpRes.error || "Unable to verify authorization scope with ERP.",
      };
    }
    session.scope = erpRes.scope;
    session.scopeInvalidated = false;
    // Sync authoritative role & user_id into session.user
    session.user = {
      ...(session.user || {}),
      emp_id: erpRes.scope.userId ?? session.user?.emp_id,
      role: erpRes.scope.rawRole || session.user?.role,
    };
    return { ok: true, scope: erpRes.scope, refreshed: true };
  }

  // If ERP_BASE_URL is not configured yet and we have a frontend-supplied scope that wasn't invalidated
  if (existing && !session?.scopeInvalidated) {
    return { ok: true, scope: existing, refreshed: false };
  }

  // If scope was explicitly invalidated by an event and we have no ERP_BASE_URL to re-fetch
  if (session?.scopeInvalidated) {
    return {
      ok: false,
      scope: null,
      refreshed: false,
      error: "Your access scope was updated. Please start a new chat session.",
    };
  }

  return { ok: true, scope: null, refreshed: false };
}

/**
 * Pre-query RBAC + ReBAC authorization check before SQL generation/execution.
 */
export async function checkPreQueryAuthorization({ session, intent, user }) {
  const scopeCheck = await ensureFreshScope(session);
  if (!scopeCheck.ok) {
    return { allowed: false, reason: scopeCheck.error, scope: null };
  }

  const scope = scopeCheck.scope;
  const effectiveRole = scope?.role || normalizeRole(user?.role || "");

  if (DIRECTORY_INTENTS.has(String(intent).toLowerCase())) {
    return { allowed: true, reason: "", scope };
  }

  if (effectiveRole === "employee") {
    return {
      allowed: false,
      reason: "This assistant is currently enabled for Team Managers only.",
      scope,
    };
  }

  if (effectiveRole === "manager" && scope && !GLOBAL_INTENTS.has(String(intent).toLowerCase())) {
    if (
      scope.accessibleEmployeeIds.length === 0 &&
      scope.managedTeamIds.length === 0
    ) {
      return {
        allowed: false,
        reason: "You currently have no accessible employees or managed teams in your scope.",
        scope,
      };
    }
  }

  return { allowed: true, reason: "", scope };
}

/**
 * Post-query authorization check before passing rows to the LLM.
 * Verifies returned employee/team IDs are within the authorized ReBAC scope.
 */
export async function checkPostQueryAuthorization({ session, intent, rows = [], user }) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { allowed: true, rows };
  }

  const isGlobal =
    GLOBAL_INTENTS.has(String(intent).toLowerCase()) ||
    DIRECTORY_INTENTS.has(String(intent).toLowerCase());
  if (isGlobal) {
    return { allowed: true, rows };
  }

  const scope = session?.scope || null;
  const effectiveRole = scope?.role || normalizeRole(user?.role || "");

  if (effectiveRole === "admin") {
    return { allowed: true, rows };
  }

  if (!scope) {
    // Fallback mode (no ERP scope attached); SQL-level manager scoping already validated.
    return { allowed: true, rows };
  }

  // If ERP is configured, verify scope version hasn't changed while query ran
  const prevVersion = scope.scopeVersion;
  if (process.env.ERP_BASE_URL && (session?.token || process.env.ERP_SERVICE_TOKEN)) {
    const refreshCheck = await ensureFreshScope(session, { forceRefresh: true });
    if (!refreshCheck.ok) {
      return {
        allowed: false,
        staleScope: false,
        reason: refreshCheck.error || "Post-query authorization check failed.",
      };
    }
    if (refreshCheck.scope.scopeVersion !== prevVersion) {
      return {
        allowed: false,
        staleScope: true,
        reason: "Your access scope changed during query execution.",
      };
    }
  }

  const allowedEmpSet = new Set(scope.accessibleEmployeeIds.map(String));
  const allowedTeamSet = new Set(scope.managedTeamIds.map(String));

  for (const row of rows) {
    const rowEmpId = row.employee_id ?? row.emp_id ?? null;
    if (rowEmpId !== null && rowEmpId !== undefined && !allowedEmpSet.has(String(rowEmpId))) {
      return {
        allowed: false,
        staleScope: false,
        reason: "Query returned employee records outside your authorized scope.",
      };
    }
    const rowTeamId = row.team_id ?? null;
    if (rowTeamId !== null && rowTeamId !== undefined && !allowedTeamSet.has(String(rowTeamId))) {
      return {
        allowed: false,
        staleScope: false,
        reason: "Query returned team records outside your authorized scope.",
      };
    }
  }

  return { allowed: true, rows };
}
