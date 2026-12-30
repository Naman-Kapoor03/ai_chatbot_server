// src/ai/sql/sqlValidator.js

const FORBIDDEN_KEYWORDS = [
  "INSERT",
  "UPDATE",
  "DELETE",
  "DROP",
  "ALTER",
  "TRUNCATE",
  "CREATE",
  "GRANT",
  "REVOKE",
  "EXEC",
  "EXECUTE",
  "COPY",
  "VACUUM",
  "COMMENT",
  "LOCK",
  "CALL",
  "DO",
];

const SENSITIVE_COLUMNS = [
  "password",
  "otp",
  "aadhar_number",
  "pan_number",
  "bank_account_number",
  "bank_ifsc_code",
  "passport_number",
  "pf_number",
  "uan_number",
  "uan_numver",
];

const ALLOWED_TABLES = new Set([
  "accounts_employee",
  "accounts_user",
  "accounts_designation",
  "accounts_employeeteamallocation",
  "Employeeattendanceaddress",
  "organization_team",
  "organization_teamlevel",
  "organization_employeeteamallocation",
  "organization_department",
  "organization_businessunit",
  "organization_location",
  "organization_project",
  "organization_projectallocation",
  "organization_employeeprojectallocation",
  "teams_client",
  "attendance",
  "attendance_shift",
  "attendance_leavebalance",
  "attendance_leavebalancehistory",
  "attendance_leaveapplication",
  "attendance_leavetype",
  "attendance_leavelog",
  "attendance_holiday",
  "attendance_exceptions",
  "attendance_exception_logs",
  "attendance_exception_configs",
  "attendance_attendanceregularization",
  "attendance_keka",
  "attendance_lateclockinnotification",
  "attendance_weeklytimesheetreminder",
  "attendance_timesheetreminderacknowledgment",
  "attendance_shiftendnotification",
  "attendance_dailyshiftremindernotification",
  "missing_start_time_notification_log",
  "weekly_timesheet",
  "timesheet_entry",
  "wfh_application",
  "compoff_application",
  "employee_shift_history",
  "roster_employee_shift_config",
  "roster_detail",
  "roster_shift_swap_request",
  "roster_schedule",
  "roster_configuration",
  "roster_shift_requirement",
  "roster_work_pattern",
]);

const RESTRICTED_EMPLOYEE_TABLES = [
  "accounts_employee",
  "accounts_user",
  "accounts_employeeteamallocation",
  "Employeeattendanceaddress",
  "organization_employeeteamallocation",
  "organization_employeeprojectallocation",
  "attendance_leavebalance",
  "attendance_leavebalancehistory",
  "attendance_leaveapplication",
  "attendance_exceptions",
  "attendance_attendanceregularization",
  "attendance_keka",
  "attendance_lateclockinnotification",
  "attendance_weeklytimesheetreminder",
  "attendance_timesheetreminderacknowledgment",
  "attendance_dailyshiftremindernotification",
  "missing_start_time_notification_log",
  "weekly_timesheet",
  "timesheet_entry",
  "wfh_application",
  "compoff_application",
  "employee_shift_history",
  "roster_employee_shift_config",
  "roster_detail",
  "roster_shift_swap_request",
];

export function getUserEmpId(user) {
  return user?.emp_id ?? user?.empId ?? user?.id ?? null;
}

const MAX_LIMIT = 50;

export function extractUserRoleInput(user) {
  if (!user) return "";
  if (typeof user === "string" || Array.isArray(user)) return user;
  return (
    user.role ??
    user.role_name ??
    user.user_role ??
    user.designation ??
    user.roles ??
    ""
  );
}

export function normalizeRole(roleInput = "") {
  let raw = roleInput;
  if (Array.isArray(raw)) {
    raw = raw.map((item) => (typeof item === "object" ? item?.name || item?.role || "" : item)).join(" ");
  } else if (raw && typeof raw === "object") {
    raw = raw.name ?? raw.role ?? raw.role_name ?? JSON.stringify(raw);
  }

  const r = String(raw || "").trim().toLowerCase();
  if (!r) return "employee";

  if (["admin", "superadmin", "hr", "super_admin", "super admin"].includes(r)) {
    return "admin";
  }
  if (r.includes("manager")) {
    return "manager";
  }
  if (r.includes("admin")) {
    return "admin";
  }
  return "employee";
}

/**
 * Validate and sanitize an LLM-generated SQL query.
 * Returns { valid: boolean, sql?: string, error?: string }
 */
export function validateSql(rawSql, user = null, scope = null, intent = null) {
  if (!rawSql || typeof rawSql !== "string") {
    return { valid: false, error: "Empty SQL query." };
  }

  // Strip trailing semicolon and whitespace
  let sql = rawSql.trim().replace(/;+\s*$/, "").trim();

  // Block multi-statement queries
  if (sql.includes(";")) {
    return { valid: false, error: "Multiple SQL statements are not allowed." };
  }

  // Block SQL comments that might hide injections
  if (/--|\/\*/.test(sql)) {
    return { valid: false, error: "SQL comments are not allowed." };
  }

  // Must start with SELECT or WITH
  if (!/^(SELECT|WITH)\b/i.test(sql)) {
    return { valid: false, error: "Only SELECT queries are allowed." };
  }

  // Block any write/DDL keywords
  for (const kw of FORBIDDEN_KEYWORDS) {
    const regex = new RegExp(`\\b${kw}\\b`, "i");
    if (regex.test(sql)) {
      return { valid: false, error: `Forbidden SQL keyword: ${kw}` };
    }
  }

  // Block sensitive PII/auth columns
  for (const col of SENSITIVE_COLUMNS) {
    const regex = new RegExp(`\\b${col}\\b`, "i");
    if (regex.test(sql)) {
      return { valid: false, error: `Access to sensitive column "${col}" is blocked.` };
    }
  }

  // Block SELECT * on user/employee tables so sensitive columns cannot leak
  if (/\bSELECT\s+\*/i.test(sql) || /\.\*/.test(sql)) {
    if (/\b(accounts_user|accounts_employee)\b/i.test(sql)) {
      return {
        valid: false,
        error: "SELECT * is not allowed on user or employee tables; specify safe columns.",
      };
    }
  }

  // Collect CTE names (WITH cte_name AS (...)) so they are allowed in FROM/JOIN
  const cteNames = new Set();
  const cteMatches = [...sql.matchAll(/(?:WITH|,)\s*([a-zA-Z_][a-zA-Z0-9_]*)\s+AS\s*\(/gi)];
  for (const m of cteMatches) {
    cteNames.add(m[1].toLowerCase());
  }

  // Verify referenced tables in FROM / JOIN are whitelisted (or defined CTEs)
  const tableMatches = [...sql.matchAll(/\b(?:FROM|JOIN)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi)];
  for (const match of tableMatches) {
    const tbl = match[1].toLowerCase();
    if (!ALLOWED_TABLES.has(tbl) && !cteNames.has(tbl)) {
      return { valid: false, error: `Table "${tbl}" is not permitted for AI queries.` };
    }
  }

  // Role-based guardrail on employee-scoped tables
  const role = normalizeRole(extractUserRoleInput(user));
  const empId = getUserEmpId(user);
  const touchesRestricted = RESTRICTED_EMPLOYEE_TABLES.some((tbl) =>
    new RegExp(`\\b${tbl}\\b`, "i").test(sql)
  );

  if (intent === "employee_directory_contact") {
    if (
      /\b(personal_email|emergency_contact_phone|emergency_contact_name|current_address|permanent_address|date_of_birth|salary|ctc|bank_name)\b/i.test(
        sql
      )
    ) {
      return {
        valid: false,
        error: "Directory lookup only permits work email and work mobile number.",
      };
    }
  } else if (touchesRestricted && role !== "admin") {
    if (scope && Array.isArray(scope.accessibleEmployeeIds) && scope.accessibleEmployeeIds.length > 0) {
      const allowedSet = new Set(scope.accessibleEmployeeIds.map(Number));
      const inMatches = [
        ...sql.matchAll(/\b(?:e\.id|ae\.id|emp\.id|e_scope\.id|[a-z_][a-z0-9_]*\.employee_id)\s+IN\s*\(([^)]+)\)/gi),
      ].filter((m) => !/\bSELECT\b/i.test(m[1]));

      if (inMatches.length > 0) {
        const hasUnauthorizedId = inMatches.some((m) => {
          const usedIds = m[1]
            .split(",")
            .map((s) => Number(s.trim()))
            .filter((n) => Number.isInteger(n) && n > 0);
          return usedIds.length === 0 || usedIds.some((id) => !allowedSet.has(id));
        });
        if (hasUnauthorizedId) {
          return {
            valid: false,
            error: "Permission guardrail: query references employee IDs outside your authorized scope.",
          };
        }
      } else {
        if (!empId || !new RegExp(`\\b${Number(empId)}\\b`).test(sql)) {
          return {
            valid: false,
            error: "Permission guardrail: query must be scoped to your authorized employee IDs.",
          };
        }
      }
    } else {
      if (!empId) {
        return {
          valid: false,
          error: "Employee ID is required to query employee or team records.",
        };
      }
      const empIdRegex = new RegExp(`\\b${Number(empId)}\\b`);
      if (!empIdRegex.test(sql)) {
        return {
          valid: false,
          error: "Permission guardrail: query must be scoped to your own employee/team ID.",
        };
      }
    }
  }

  // Enforce LIMIT cap
  const limitMatch = sql.match(/\bLIMIT\s+(\d+)\b/i);
  if (limitMatch) {
    const requested = Number(limitMatch[1]);
    if (requested > MAX_LIMIT) {
      sql = sql.replace(/\bLIMIT\s+\d+\b/i, `LIMIT ${MAX_LIMIT}`);
    }
  } else {
    sql = `${sql} LIMIT ${MAX_LIMIT}`;
  }

  return { valid: true, sql };
}
