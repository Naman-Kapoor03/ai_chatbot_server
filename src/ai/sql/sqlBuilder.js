// src/ai/sql/sqlBuilder.js
import { getUserEmpId, normalizeRole, extractUserRoleInput } from "./sqlValidator.js";
import { INTENT_TABLE_MAP, formatSelectedSchemas } from "./schemaRegistry.js";

function parseJsonSafe(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function resolveEffectiveAccess(user) {
  const rawRole = extractUserRoleInput(user);
  let empId = getUserEmpId(user);
  let role = normalizeRole(rawRole);

  // If caller passed empId without a role field (no token/role in payload), allow as manager
  if (!rawRole && empId) {
    role = "manager";
  }

  // Optional .env fallback when UI sends neither user nor token
  if (!rawRole && !empId) {
    if (process.env.DEFAULT_MANAGER_EMP_ID) {
      empId = Number(process.env.DEFAULT_MANAGER_EMP_ID);
      role = "manager";
    } else if (String(process.env.DEFAULT_BOT_ROLE || "").toLowerCase() === "admin") {
      role = "admin";
    }
  }

  return { role, empId };
}

export default class SqlBuilder {
  constructor(llmClient = null) {
    this.llm = llmClient;
  }

  async getLLM() {
    if (!this.llm) {
      const { default: GroqClient } = await import("../../llm/groqClient.js");
      this.llm = new GroqClient();
    }
    return this.llm;
  }

  /**
   * Stage 1: Classify intent + guardrails (out_of_scope / mutation_attempt) -> pick relevant tables.
   */
async classifyIntentAndTables(question) {
    const normalizedQuestion = String(question ?? "")
        .trim()
        .toLowerCase()
        .replace(/[’']/g, "'")
        .replace(/\s+/g, " ");

    const outOfScope = {
        intent: "out_of_scope",
        tables: [],
    };

    if (!normalizedQuestion) {
        return outOfScope;
    }

    // --------------------------------------------------
    // 1. Detect actual modification commands only
    // --------------------------------------------------

    const mutationPatterns = [
        /\b(approve|reject|deny|delete|remove|update|modify|edit|insert|create|add|assign|unassign|cancel|withdraw)\b(?:\s+\S+){0,3}\s+\b(it|this|that|the|my|meri|apni|request|application|leave|wfh|comp\s*off|compoff|timesheet|shift|roster|record)\b/,

        /\b(approve|reject|deny|submit|regularize|resolve|cancel|delete|remove|update|modify|edit|assign|create)\s+(kar do|kardo|kr do|krdo|please|now)\b/,

        /\b(kar do|kardo|kr do|krdo|badal do|hata do|bhej do|submit kar do|approve kar do|reject kar do|regularize kar do|resolve kar do|cancel kar do|delete kar do|update kar do|modify kar do)\b/,

        /\b(swap|exchange)\s+(my|meri|apni|the)\s+shift\b/,

        /\b(my|meri|apni)\s+shift\s+(badal do|change kar do|swap kar do)\b/,
    ];

    const isMutationAttempt = mutationPatterns.some((pattern) =>
        pattern.test(normalizedQuestion)
    );

    if (isMutationAttempt) {
        return {
            intent: "mutation_attempt",
            tables: [],
        };
    }

    // --------------------------------------------------
    // 2. Deterministic English + Hinglish rules
    // --------------------------------------------------

    const rules = [
        {
            intent: "pending_leaves",
            patterns: [
                /\b(pending leave|pending leaves|leave pending|leaves pending)\b/,
                /\b(kiski|kis kis ki|kin employees ki).*(chutti|leave).*(pending|baaki)\b/,
                /\b(leave|chutti).*(approve nahi hui|pending hai|pending hain)\b/,
                /\b(leave applications? pending)\b/,
            ],
        },
        {
            intent: "leave_balance",
            patterns: [
                /\b(leave balance|remaining leaves?|available leaves?)\b/,
                /\b(chutti|leaves?).*(kitni|kitne).*(baki|baaki|bachi|bache)\b/,
                /\b(meri|my).*(leave|chutti).*(balance|baki|baaki|bachi)\b/,
            ],
        },
        {
            intent: "leave_history",
            patterns: [
                /\b(leave history|leave records?|past leaves?)\b/,
                /\b(pichli|purani).*(chutti|leave)\b/,
            ],
        },
        {
            intent: "leave_policy",
            patterns: [
                /\b(leave policy|carry forward|encashment|leave accrual)\b/,
                /\b(leave rules|chutti ke rules)\b/,
            ],
        },
        {
            intent: "leave_details",
            patterns: [
                /\b(leave details|leave status|application details)\b/,
                /\b(on leave|took leave|taking leave|leave on|leave today|leave yesterday|leave tomorrow|chutti par|chutti pe)\b/,
                /\b(meri leave|my leave|leave application)\b/,
            ],
        },
        {
            intent: "pending_wfh",
            patterns: [
                /\b(pending wfh|wfh pending|pending work from home)\b/,
                /\b(kiska|kis kis ka).*(wfh).*(pending)\b/,
            ],
        },
        {
            intent: "wfh_details",
            patterns: [
                /\b(wfh details|wfh history|work from home details)\b/,
                /\b(remote work|work from home records?)\b/,
            ],
        },
        {
            intent: "pending_compoff",
            patterns: [
                /\b(pending comp.?off|compoff pending|compensatory off pending)\b/,
            ],
        },
        {
            intent: "compoff_details",
            patterns: [
                /\b(compoff details|comp.?off balance|compensatory off)\b/,
                /\b(extra working day|extra day off)\b/,
            ],
        },
        {
            intent: "holiday_calendar",
            patterns: [
                /\b(holiday list|holiday calendar|upcoming holidays|company holidays)\b/,
                /\b(chuttiyon ki list|holidays kab hain)\b/,
            ],
        },
        {
            intent: "attendance_regularization",
            patterns: [
                /\b(regularization|regularisation|attendance correction|missed punch|missing punch)\b/,
                /\b(punch bhool|punch nahi kiya|punch miss|attendance regularize)\b/,
                /\b(regularize request|regularization request|regularisation request)\b/,
            ],
        },
        {
            intent: "team_attendance_presence",
            patterns: [
                /\b(who is present|who is absent|team attendance|today attendance)\b/,
                /\b(in office|outside|office me|office mein|office aaya|office se bahar)\b/,
                /\b(kaun present|kaun absent|aaj ka attendance)\b/,
                /\b(late aaya|late aya|late aaye|late clock.?in)\b/,
                /\b(attendance status today|employee presence)\b/,
            ],
        },
        {
            intent: "attendance_history",
            patterns: [
                /\b(attendance history|punch history|attendance records?)\b/,
                /\b(in time|out time|clock.?in history|clock.?out history)\b/,
            ],
        },
        {
            intent: "attendance_addresses",
            patterns: [
                /\b(attendance address|punch location|attendance location|geo location)\b/,
                /\b(where did.*punch|location of.*attendance)\b/,
            ],
        },
        {
            intent: "attendance_exceptions",
            patterns: [
                /\b(attendance exceptions?|exception records?|early checkout|early check.?out)\b/,
                /\b(late punch record|short hours|missed checkout)\b/,
                /\b(which exceptions? resolved|exceptions? resolved|resolve hue)\b/,
            ],
        },
        {
            intent: "attendance_exception_config",
            patterns: [
                /\b(exception policy|exception configuration|grace period|attendance threshold)\b/,
            ],
        },
        {
            intent: "pending_timesheets",
            patterns: [
                /\b(pending timesheets?|timesheets? pending)\b/,
                /\b(kiski|kin employees ki).*(timesheet).*(pending|submit nahi hui|submitted nahi)\b/,
                /\b(timesheet submit nahi hui|timesheet not submitted)\b/,
            ],
        },
        {
            intent: "timesheet_details",
            patterns: [
                /\b(timesheet details|timesheet hours|working hours|logged hours)\b/,
                /\b(kitne hours|hours worked|work hours)\b/,
            ],
        },
        {
            intent: "timesheet_reminders",
            patterns: [
                /\b(timesheet reminders?|timesheet reminder logs?|reminder acknowledgments?)\b/,
            ],
        },
        {
            intent: "shift_swap",
            patterns: [
                /\b(shift swap|shift exchange|swap request|shift change request)\b/,
                /\b(meri shift.*swap|shift.*swap pending)\b/,
            ],
        },
        {
            intent: "employee_shift_history",
            patterns: [
                /\b(shift history|previous shifts?|past shifts?|employee shift history)\b/,
            ],
        },
        {
            intent: "shift_details",
            patterns: [
                /\b(shift details|shift timing|shift timings|shift start|shift end)\b/,
                /\b(meri shift|my shift|employee shift)\b/,
            ],
        },
        {
            intent: "employee_shift_config",
            patterns: [
                /\b(employee shift config|shift eligibility|shift assignment config)\b/,
            ],
        },
        {
            intent: "roster_details",
            patterns: [
                /\b(roster details|roster schedule|duty schedule|employee roster)\b/,
                /\b(kiska roster|meri duty|shift roster)\b/,
            ],
        },
        {
            intent: "team_roster",
            patterns: [
                /\b(team roster|team schedule|team duty|weekly roster)\b/,
                /\b(team ki shift|team ka roster)\b/,
            ],
        },
        {
            intent: "roster_configuration",
            patterns: [
                /\b(roster configuration|roster policy|roster settings)\b/,
            ],
        },
        {
            intent: "shift_requirements",
            patterns: [
                /\b(shift requirements?|staffing requirements?|shift coverage)\b/,
            ],
        },
        {
            intent: "work_pattern",
            patterns: [
                /\b(work pattern|working pattern|weekly work pattern)\b/,
            ],
        },
        {
            intent: "attendance_notifications",
            patterns: [
                /\b(attendance notifications?|shift notifications?|clock.?in reminders?|clock.?out reminders?)\b/,
                /\b(missing start notification|late clock.?in notification)\b/,
            ],
        },
        {
            intent: "employee_details",
            patterns: [
                /\b(employee details|employee information|employee profile|employee directory)\b/,
                /\b(kaun hai|employee ka details|employee ki details)\b/,
            ],
        },
        {
            intent: "pending_all",
            patterns: [
                /\b(all pending|everything pending|overall pending|pending actions)\b/,
                /\b(kiski kya pending hai|sabki pending requests)\b/,
                /\b(all pending approvals|pending approvals across)\b/,
            ],
        },
    ];

    const matchedRule = rules.find((rule) =>
        rule.patterns.some((pattern) => pattern.test(normalizedQuestion))
    );

    // --------------------------------------------------
    // 3. Lean LLM classification prompt
    // --------------------------------------------------

    const intentDefinitions = {
        pending_timesheets: "Employees whose timesheets are not submitted or are awaiting action.",
        timesheet_details: "Timesheet entries, logged hours and working-hour details.",
        timesheet_reminders: "Timesheet reminder and acknowledgment information.",
        team_attendance_presence: "Employee or team attendance presence, absence and late arrival.",
        attendance_history: "Historical attendance and punch records.",
        attendance_regularization: "Attendance regularization requests and missed-punch corrections.",
        attendance_addresses: "Attendance punch locations and employee attendance addresses.",
        pending_same_day_actions: "Same-day attendance actions requiring attention.",
        attendance_exceptions: "Attendance exceptions, early checkout and resolved exception records.",
        attendance_exception_config: "Global attendance exception configuration and policy.",
        pending_leaves: "Leave applications awaiting approval or action.",
        leave_balance: "Available, remaining and used leave balances.",
        leave_history: "Historical leave applications and leave transactions.",
        leave_details: "Individual leave application details and status.",
        leave_policy: "Global leave types, leave rules and policy.",
        pending_wfh: "Work-from-home applications awaiting action.",
        wfh_details: "Work-from-home application details and history.",
        pending_compoff: "Comp-off applications awaiting action.",
        compoff_details: "Comp-off details and balances.",
        holiday_calendar: "Company holiday calendar and holiday dates.",
        team_roster: "Team roster and team duty schedule.",
        shift_details: "Employee shift timing and shift information.",
        employee_shift_history: "Historical employee shift assignments.",
        employee_shift_config: "Employee-specific shift configuration.",
        shift_swap: "Shift swap and shift exchange requests.",
        roster_details: "Employee roster and duty schedule details.",
        roster_configuration: "Global roster configuration and policy.",
        shift_requirements: "Global shift staffing and coverage requirements.",
        work_pattern: "Global work patterns and weekly working patterns.",
        attendance_notifications: "Attendance and shift-related notification records.",
        employee_details: "Employee profile and directory information.",
        pending_all: "All pending employee-related requests and actions.",
        mutation_attempt: "A request to create, update, approve, reject, delete or otherwise modify data.",
        out_of_scope: "A question unrelated to the supported HR, attendance, leave, shift or timesheet data.",
    };

    const intentList = Object.entries(intentDefinitions)
        .map(([intent, definition]) => `- ${intent}: ${definition}`)
        .join("\n");

    const prompt = `
You are an intent classifier for an HRMS attendance and workforce management system.

Classify the user's question into exactly one supported intent.

Supported intents:
${intentList}

Rules:
1. Understand English, Hindi and Hinglish.
2. Classify questions asking for information as read-only intents.
3. Words such as submit, approve, reject, resolve and regularize do not
   automatically mean the user wants to modify data.
4. Use mutation_attempt only when the user explicitly requests an action
   that changes, creates, deletes, approves, rejects or updates data.
5. If the question is unrelated to the supported HRMS domain, use out_of_scope.
6. Return only valid JSON with the exact intent name.

Return format:
{ "intent": "exact_intent" }

User question:
${normalizedQuestion}
`;

    // --------------------------------------------------
    // 4. LLM classification
    // --------------------------------------------------

    let llmIntent = null;

    try {
        const llm = await this.getLLM();

        const response = await llm.generate(prompt, {
            temperature: 0,
            max_tokens: 150,
        });

        const parsed = parseJsonSafe(response?.text);

        const candidateIntent = parsed?.intent;

        if (
            typeof candidateIntent === "string" &&
            Object.prototype.hasOwnProperty.call(
                INTENT_TABLE_MAP,
                candidateIntent
            )
        ) {
            llmIntent = candidateIntent;
        }
    } catch (error) {
        console.error(
            "[classifyIntentAndTables] LLM classification failed:",
            error
        );
    }

    // --------------------------------------------------
    // 5. Resolve final intent and deterministic tables
    // --------------------------------------------------

    // Explicit regex matches take priority for high-confidence phrases.
    const finalIntent = matchedRule?.intent ?? llmIntent ?? "out_of_scope";

    const tables = INTENT_TABLE_MAP[finalIntent] ?? [];

    return {
        intent: finalIntent,
        tables: [...new Set(tables)],
    };
}

  /**
   * Stage 2: Given ONLY the selected tables & columns, generate a safe read-only SELECT query.
   */
async generateSqlForTables(question, user, intent, tables) {
  const { role, empId } = resolveEffectiveAccess(user);
  const selectedSchema = formatSelectedSchemas(tables);
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });

  const baseResult = {
    allowed: false,
    sql: "",
    reason: "",
    intent,
    tables,
  };

  // Validate role and employee identity before generating SQL.
  if (!["admin", "manager"].includes(role)) {
    return {
      ...baseResult,
      reason: "Your role is not authorized to access attendance data.",
    };
  }

  if (role === "manager" && (!Number.isInteger(Number(empId)) || Number(empId) <= 0)) {
    return {
      ...baseResult,
      reason: "Manager employee ID is missing or invalid.",
    };
  }

  if (!Array.isArray(tables) || tables.length === 0) {
    return {
      ...baseResult,
      reason: "No database tables were selected for this question.",
    };
  }

  if (typeof question !== "string" || !question.trim()) {
    return {
      ...baseResult,
      reason: "Please provide a valid database question.",
    };
  }

  if (typeof selectedSchema !== "string" || !selectedSchema.trim()) {
    return {
      ...baseResult,
      reason: "Unable to load the selected database schema.",
    };
  }

  const managerScope = `
STRICT MANAGER RBAC — NON-NEGOTIABLE:
The current manager employee ID is ${Number(empId)}.

For EVERY employee-specific or team-specific query:
1. The result MUST contain only employees who either:
   - Directly report to manager ${Number(empId)}, OR
   - Belong to a team managed by manager ${Number(empId)}.
2. Apply this mandatory condition:
   (e.manager_id = ${Number(empId)} OR t.default_manager_id = ${Number(empId)})
3. Whenever an employee-specific query uses accounts_employee e, ALWAYS join:
   LEFT JOIN organization_employeeteamallocation oeta
     ON oeta.employee_id = e.id
   LEFT JOIN organization_team t
     ON t.id = oeta.team_id
4. Apply the mandatory scope condition in the query's WHERE clause.
5. Do not remove, weaken, replace, or bypass this condition when the user asks for:
   - A specific employee by name or employee code.
   - All employees.
   - Team attendance or team reports.
   - Pending requests, approvals, exceptions, timesheets, leave, WFH, comp-off, or punch records.
6. When querying attendance_exceptions ae, the following additional condition is permitted:
   OR ae.manager_id = ${Number(empId)}
   The employee scope must still be applied whenever employee records are joined.
7. When using CTEs, apply the scope inside the CTE that retrieves employee-specific records.
8. Do not use an unscoped employee CTE and attempt to filter it only in a later outer query.
9. Do not return employee-specific records if the employee cannot be verified as within this manager's scope.

Global/configuration-only intents do not require employee scoping:
- holiday_calendar
- leave_policy
- roster_configuration
- shift_requirements
- work_pattern
- attendance_exception_config

For global/configuration-only queries, do not introduce unnecessary employee joins.
`;

  const adminScope = `
ADMIN RBAC:
The current user is an administrator.
The administrator may query all records from the selected tables.
No manager team restriction is required.
Still apply all PII restrictions, schema restrictions, and SQL safety rules.
`;

  const scopeRule = role === "admin" ? adminScope : managerScope;

  const prompt = `
You are the Stage 2 PostgreSQL SQL Generator for Taurus HRMS (GXI).

Your responsibility is to generate safe, read-only PostgreSQL queries
for the Taurus HRMS and Attendance chatbot.

CURRENT CONTEXT:
- Today's date: ${today}
- Timezone: Asia/Kolkata
- User role: ${role}
- Manager employee ID: ${role === "manager" ? Number(empId) : "N/A"}
- Intent: ${intent}

SELECTED DATABASE TABLES AND ALLOWED COLUMNS:
${selectedSchema}

IMPORTANT:
- Use ONLY the tables and columns present in the selected schema above.
- Do not invent table names, columns, relationships, or foreign keys.
- If the question cannot be answered using the selected schema, return allowed=false.
- If the requested information is sensitive or prohibited, return allowed=false.
- Do not query tables that are not included in the selected schema.

${scopeRule}

==================================================
SECURITY AND PII RESTRICTIONS
==================================================

1. Generate read-only SQL only.
2. Never generate INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE,
   CREATE, GRANT, REVOKE, EXECUTE, CALL, or any other mutation.
3. Only one PostgreSQL SELECT statement is permitted.
4. A WITH ... SELECT query is permitted.
5. Never include multiple SQL statements.
6. Never include semicolons.
7. Never include SQL comments:
   - --
   - /*
   - */
8. Always include LIMIT 50 in the final query.
9. Never use SELECT * on accounts_user or accounts_employee.
10. Prefer explicit, safe columns such as:
    - u.full_name
    - e.employee_code
    - e.mobile only when explicitly required and authorized
    - e.date_of_joining
    - e.is_active
    - e.work_type
    - e.department_id
    - e.designation_id
11. NEVER select, filter, expose, aggregate, or otherwise access these
    sensitive columns:
    - pan_number
    - aadhar_number
    - passport_number
    - bank_account_number
    - bank_ifsc_code
    - pf_number
    - uan_number
    - password
    - otp
12. Do not retrieve sensitive PII indirectly through JSON, concatenation,
    casts, functions, or other expressions.
13. Do not expose authentication credentials or financial account information.
14. Use ILIKE for employee-name matching.
15. Example:
    u.full_name ILIKE '%naman%'
    OR ak.employeename ILIKE '%naman%'
16. Do not use untrusted user input as SQL identifiers or SQL fragments.
17. Use only literal values derived from the question when needed.
18. Prefer CTEs over nested FROM subqueries.
19. Never reference an inner CTE or subquery alias outside its scope.
20. Use clear and unique aliases.

==================================================
TIMEZONE AND ATTENDANCE KEKA RULES
==================================================

The attendance_keka table is the preferred source for employee-level
attendance punch information.

The attendance table does not have an employee_id foreign key.
It contains device/GPS-related information and must not be treated
as an employee-level punch source.

Direction values:
- direction = 0 means PUNCH IN (inside office).
- direction = 1 means PUNCH OUT (outside office).

DATE FILTERING:
For today's attendance:
(ak.logtime AT TIME ZONE 'Asia/Kolkata')::date = CURRENT_DATE

For a requested date:
(ak.logtime AT TIME ZONE 'Asia/Kolkata')::date = DATE 'YYYY-MM-DD'

For a requested date range, apply the same Asia/Kolkata conversion
to the date range boundaries.

Do not use a UTC date cast for attendance_keka date filtering.

SELECT TIMESTAMPS:
When returning timestamps, select the raw timestamptz value:
- ak.logtime
- MIN(ak.logtime)
- MAX(ak.logtime)

Do not apply AT TIME ZONE in the SELECT output.
The server is responsible for formatting the raw timestamp for IST display.

REQUIRED ATTENDANCE CALCULATIONS:

A. First punch IN:
MIN(ak.logtime) FILTER (WHERE ak.direction = 0) AS first_punch_in

B. Last punch:
MAX(ak.logtime) AS last_punch

When the latest punch direction is required inside a GROUP BY query, use:
(ARRAY_AGG(ak.direction ORDER BY ak.logtime DESC, ak.id DESC))[1] AS latest_direction
Do not select or order by raw ak.id or ak.direction in a GROUP BY query without aggregating them, and do not use MAX(direction).

C. Gross hours:
ROUND(
  (
    EXTRACT(
      EPOCH FROM (
        MAX(ak.logtime) -
        MIN(ak.logtime) FILTER (WHERE ak.direction = 0)
      )
    ) / 3600.0
  )::numeric,
  2
) AS gross_hours

D. Outside minutes:
Use a CTE with LEAD:

LEAD(ak.logtime) OVER (
  PARTITION BY ak.employee_id
  ORDER BY ak.logtime
) AS next_time

LEAD(ak.direction) OVER (
  PARTITION BY ak.employee_id
  ORDER BY ak.logtime
) AS next_dir

Calculate outside minutes by summing only gaps where:
ak.direction = 1 AND next_dir = 0

Use:
ROUND(
  (
    SUM(
      EXTRACT(EPOCH FROM (next_time - ak.logtime)) / 60.0
    ) FILTER (
      WHERE ak.direction = 1 AND next_dir = 0
    )
  )::numeric,
  1
) AS outside_minutes

E. Effective office hours:
gross_hours -
ROUND((COALESCE(outside_minutes, 0) / 60.0)::numeric, 2)
AS effective_office_hours

Avoid calculating outside time across different employees or across
different dates. Partition by employee and filter the requested date
before calculating LEAD. If a query needs accurate outside-time
calculation, include the relevant punch sequence for that employee
and date.

F. Full-day punch logs:
When the user asks for all punches, in/out logs, today's logs,
or a specific day's punch history, select:

ak.employeename,
e.employee_code,
ak.logtime,
CASE
  WHEN ak.direction = 0 THEN 'IN'
  ELSE 'OUT'
END AS punch_type,
ak.punch_source,
ak.location_name

Order by:
ak.logtime ASC

For manager queries, apply the mandatory team scope.

==================================================
EXACT STATUS VALUES AND TABLE RULES
==================================================

1. WEEKLY TIMESHEET AND TIMESHEET ENTRY

Tables:
- weekly_timesheet
- timesheet_entry

Allowed status values are lowercase:
'draft', 'submitted', 'approved', 'rejected'

Pending timesheet means:
status = 'submitted'

Do not use uppercase values for these tables.

2. LEAVE APPLICATION

Table:
attendance_leaveapplication

Allowed status values:
'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'

3. WFH APPLICATION

Table:
wfh_application

Allowed status values:
'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'

4. COMPOFF APPLICATION

Table:
compoff_application

Allowed status values:
'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'

5. ATTENDANCE REGULARIZATION

Table:
attendance_attendanceregularization

Allowed status values:
'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'

6. ROSTER SHIFT SWAP REQUEST

Table:
roster_shift_swap_request

Allowed status values:
'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED'

7. ATTENDANCE EXCEPTIONS

Table:
attendance_exceptions

Allowed status values:
'PENDING',
'UNDER_REVIEW',
'CLARIFICATION_REQUESTED',
'APPROVED',
'REJECTED',
'RESOLVED'

8. ROSTER DETAIL

Table:
roster_detail

Allowed status values:
'SCHEDULED', 'OFF', 'SWAPPED', 'CANCELLED'

9. ROSTER SCHEDULE

Table:
roster_schedule

Allowed status values:
'DRAFT', 'GENERATED', 'PUBLISHED', 'CANCELLED'

10. ROSTER EMPLOYEE SHIFT CONFIG

Table:
roster_employee_shift_config

Allowed status values:
'RUNNING', 'DRAFT', 'COMPLETED', 'CANCELLED'

11. LEAVE BALANCE

Table:
attendance_leavebalance

Remaining leave balance:
(total_days - used_days)

Never report total_days as the remaining balance.

12. COMING AND BACKDATED LEAVES

Coming leaves:
start_date >= CURRENT_DATE

Backdated or past leaves:
end_date < CURRENT_DATE

For date-range questions, apply the requested date range rather
than incorrectly classifying every record as coming or backdated.

13. MIXED-CASE TABLE NAME

The PostgreSQL table Employeeattendanceaddress is case-sensitive.

Always use:
"Employeeattendanceaddress"

Never reference it without double quotes.

==================================================
EMPLOYEE AND TEAM QUERY RULES
==================================================

1. For employee-specific queries, join accounts_employee e when needed.
2. For employee names, join accounts_user u using the actual foreign key
   available in the selected schema.
3. Use the employee name field only if it exists in the selected schema.
4. Use ILIKE for partial name matching.
5. When using attendance_keka, join employees using the actual
   employee_id relationship available in the selected schema.
6. Do not assume that attendance.employee_id exists.
7. For manager queries, always use the mandatory organization team joins
   and mandatory manager scope.
8. Use DISTINCT or appropriate aggregation when team joins could duplicate
   employee rows.
9. Do not expose employees outside the manager's permitted scope.
10. When the question names an employee who is outside the manager's
    scope, return allowed=false with a short reason.
11. When the question asks for all employees, return only employees
    inside the manager's permitted scope.
12. If the query uses attendance_exceptions ae, the manager may also
    access records where ae.manager_id = the current manager employee ID,
    but do not use this exception to expose unrelated employee records.

==================================================
QUERY DESIGN RULES
==================================================

1. Use only selected tables and their declared columns.
2. Use actual foreign-key relationships from the selected schema.
3. Use INNER JOIN when a related record is mandatory.
4. Use LEFT JOIN when the related record is optional.
5. Use aggregate functions appropriately.
6. Group by all non-aggregated selected columns. Every column in SELECT or ORDER BY of a GROUP BY query (including ak.id, ak.direction, ak.logtime) MUST be in GROUP BY or inside an aggregate function (MIN, MAX, SUM, COUNT, ARRAY_AGG).
7. Avoid duplicate rows caused by one-to-many joins.
8. Use COUNT(*) only when counting rows is appropriate.
9. Use COUNT(DISTINCT e.id) when counting employees after team joins.
10. Use COALESCE for nullable numeric values where appropriate.
11. For date comparisons, use PostgreSQL DATE values and CURRENT_DATE.
12. Use the Asia/Kolkata timezone for attendance_keka date filtering.
13. Use aliases consistently.
14. Do not generate a query that references a column not present in
    the selected schema.
15. Do not assume a relationship merely because two columns have
    similar names.
16. For employee-specific results, include enough employee identification
    to make the result understandable, such as employee name and code,
    where those columns are available and safe.
17. If the requested calculation cannot be accurately computed using
    the selected tables, return allowed=false.
18. Do not fabricate attendance, leave, timesheet, roster, or employee data.

==================================================
OUTPUT REQUIREMENTS
==================================================

Return ONLY valid JSON.
Do not wrap the JSON in Markdown.
Do not include explanations outside the JSON.

The JSON structure must be exactly:

{
  "allowed": true,
  "reason": "",
  "sql": "single PostgreSQL SELECT query"
}

When not allowed:

{
  "allowed": false,
  "reason": "Short explanation",
  "sql": ""
}

Intent: ${intent}

User question:
${JSON.stringify(question)}
`;

  try {
    const llm = await this.getLLM();

    if (!llm || typeof llm.generate !== "function") {
      return {
        ...baseResult,
        reason: "AI service is not configured correctly.",
      };
    }

    const res = await llm.generate(prompt, {
      temperature: 0,
      max_tokens: 1024,
    });

    if (!res?.success || typeof res.text !== "string") {
      return {
        ...baseResult,
        reason: `AI service error: ${res?.error || "Unable to reach LLM."}`,
      };
    }

    const parsed = parseJsonSafe(res.text);

    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.allowed !== "boolean" ||
      typeof parsed.reason !== "string" ||
      typeof parsed.sql !== "string"
    ) {
      return {
        ...baseResult,
        reason: "The SQL generator returned an invalid response.",
      };
    }

    if (!parsed.allowed) {
      return {
        ...baseResult,
        reason: parsed.reason.trim() || "This database request is not permitted.",
      };
    }

    const sql = parsed.sql.trim();

    // Enforce basic SQL safety independently of the LLM.
    if (!sql) {
      return {
        ...baseResult,
        reason: "The SQL generator returned an empty query.",
      };
    }

    if (sql.includes(";") || /--|\/\*|\*\//.test(sql)) {
      return {
        ...baseResult,
        reason: "Generated SQL contains prohibited statements or comments.",
      };
    }

    if (!/^(WITH\b[\s\S]*?\bSELECT\b|SELECT\b)/i.test(sql)) {
      return {
        ...baseResult,
        reason: "Only a single read-only SELECT query is permitted.",
      };
    }

    if (
      /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|EXECUTE|CALL|COPY|MERGE)\b/i.test(
        sql
      )
    ) {
      return {
        ...baseResult,
        reason: "Generated SQL contains a prohibited database operation.",
      };
    }

    if (/\bSELECT\s+\*/i.test(sql)) {
      return {
        ...baseResult,
        reason: "SELECT * is not permitted. Select explicit columns.",
      };
    }

    const prohibitedColumns = [
      "pan_number",
      "aadhar_number",
      "passport_number",
      "bank_account_number",
      "bank_ifsc_code",
      "pf_number",
      "uan_number",
      "password",
      "otp",
    ];

    const prohibitedColumnPattern = new RegExp(
      `\\b(${prohibitedColumns.join("|")})\\b`,
      "i"
    );

    if (prohibitedColumnPattern.test(sql)) {
      return {
        ...baseResult,
        reason: "Generated SQL references a restricted sensitive column.",
      };
    }

    if (!/\bLIMIT\s+\d+\b/i.test(sql)) {
      return {
        ...baseResult,
        reason: "Generated SQL must include LIMIT.",
      };
    }

    // Manager queries must contain a verifiable scope condition.
    // This is a defensive check; the prompt remains responsible for
    // ensuring that the condition is applied to the correct employee rows.
    if (role === "manager") {
      const hasManagerScope =
        new RegExp(
          `e\\.manager_id\\s*=\\s*${Number(empId)}`,
          "i"
        ).test(sql) &&
        new RegExp(
          `t\\.default_manager_id\\s*=\\s*${Number(empId)}`,
          "i"
        ).test(sql);

      const isGlobalIntent = [
        "holiday_calendar",
        "leave_policy",
        "roster_configuration",
        "shift_requirements",
        "work_pattern",
        "attendance_exception_config",
      ].includes(String(intent).toLowerCase());

      if (!isGlobalIntent && !hasManagerScope) {
        return {
          ...baseResult,
          reason: "Generated SQL does not satisfy mandatory manager team scoping.",
        };
      }

      if (
        !isGlobalIntent &&
        !/LEFT\s+JOIN\s+organization_employeeteamallocation\s+(?:AS\s+)?oeta\s+ON\s+(?:oeta\.employee_id\s*=\s*e\.id|e\.id\s*=\s*oeta\.employee_id)/i.test(
          sql
        )
      ) {
        return {
          ...baseResult,
          reason: "Generated SQL is missing the mandatory employee-team allocation join.",
        };
      }

      if (
        !isGlobalIntent &&
        !/LEFT\s+JOIN\s+organization_team\s+(?:AS\s+)?t\s+ON\s+(?:t\.id\s*=\s*oeta\.team_id|oeta\.team_id\s*=\s*t\.id)/i.test(
          sql
        )
      ) {
        return {
          ...baseResult,
          reason: "Generated SQL is missing the mandatory team join.",
        };
      }
    }

    return {
      allowed: true,
      sql,
      reason: "",
      intent,
      tables,
    };
  } catch (error) {
    return {
      ...baseResult,
      reason: `SQL generation failed: ${
        error instanceof Error ? error.message : "Unexpected error."
      }`,
    };
  }
}

  /**
   * Full 2-stage entry point: Guardrails -> Intent & Table Classification -> Column & SQL Generation.
   */
  async build(question, user = null) {
    const { role, empId } = resolveEffectiveAccess(user);

    if (role === "employee") {
      console.warn("[SqlBuilder] Blocked non-manager user:", {
        roleInput: extractUserRoleInput(user),
        empId,
      });
      return {
        allowed: false,
        reason: "This assistant is currently enabled for Team Managers only.",
      };
    }

    if (role !== "admin" && !empId) {
      return {
        allowed: false,
        reason: "Your employee ID is missing in this session. Please re-open the chat.",
      };
    }

    const stage1 = await this.classifyIntentAndTables(question);
    if (stage1.error) {
      return { allowed: false, reason: stage1.error };
    }

    if (stage1.intent === "out_of_scope") {
      return {
        allowed: false,
        reason: "Please ask questions related to your team, tasks, leaves, timesheets, WFH, or attendance.",
      };
    }

    if (stage1.intent === "mutation_attempt") {
      return {
        allowed: false,
        reason: "I currently only have read-only access and cannot modify or approve any records.",
      };
    }

    if (!stage1.tables || stage1.tables.length === 0) {
      return {
        allowed: false,
        reason: "Please ask questions related to your team, tasks, leaves, timesheets, WFH, or attendance.",
      };
    }

    return this.generateSqlForTables(question, user, stage1.intent, stage1.tables);
  }
}
