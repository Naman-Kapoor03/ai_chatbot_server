// src/ai/sql/sqlExecutor.js
import { validateSql, normalizeRole, extractUserRoleInput } from "./sqlValidator.js";

const IST_TZ = "Asia/Kolkata";

function formatDateInIST(date) {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TZ,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).formatToParts(date);

  const get = (type) => parts.find((p) => p.type === type)?.value || "";
  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);

  const dateStr = `${get("day")} ${get("month")} ${get("year")}`;
  if (timeParts === "00:00:00") {
    return dateStr;
  }
  return `${dateStr}, ${get("hour")}:${get("minute")}:${get("second")} ${get("dayPeriod").toUpperCase()} IST`;
}

function normalizeRowsToIST(rows = []) {
  return rows.map((row) => {
    const out = {};
    for (const [k, v] of Object.entries(row)) {
      if (v instanceof Date && !Number.isNaN(v.getTime())) {
        out[k] = formatDateInIST(v);
      } else if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v)) {
        const d = new Date(v);
        out[k] = Number.isNaN(d.getTime()) ? v : formatDateInIST(d);
      } else {
        out[k] = v;
      }
    }
    return out;
  });
}

export default class SqlExecutor {
  constructor(llmClient = null, dbQueryFn = null) {
    this.llm = llmClient;
    this.dbQueryFn = dbQueryFn;
  }

  async getLLM() {
    if (!this.llm) {
      const { default: GroqClient } = await import("../../llm/groqClient.js");
      this.llm = new GroqClient();
    }
    return this.llm;
  }

  async getDbQuery() {
    if (!this.dbQueryFn) {
      const { query } = await import("../../db/postgres.js");
      this.dbQueryFn = query;
    }
    return this.dbQueryFn;
  }

  /**
   * Validate and execute a SELECT query, then format the rows into a human answer.
   */
  async executeAndFormat({ question, sql, user = null }) {
    const check = validateSql(sql, user);
    if (!check.valid) {
      return {
        success: false,
        blocked: true,
        message: check.error,
      };
    }

    let rows = [];
    try {
      const dbQuery = await this.getDbQuery();
      const result = await dbQuery(check.sql);
      rows = normalizeRowsToIST(result?.rows || []);
    } catch (err) {
      console.error("Postgres Q&A execution error:", err.message);
      return {
        success: false,
        blocked: false,
        message: "I encountered an error while fetching that information from the database.",
        error: err.message,
      };
    }

    if (!rows.length && normalizeRole(extractUserRoleInput(user)) === "manager") {
      const outOfTeamMsg = await this.checkOutOfTeamEmployee(check.sql, user);
      if (outOfTeamMsg) {
        return {
          success: true,
          blocked: false,
          rowCount: 0,
          data: [],
          message: outOfTeamMsg,
        };
      }
    }

    const answer = await this.formatAnswer(question, rows, user);
    return {
      success: true,
      blocked: false,
      rowCount: rows.length,
      data: rows,
      message: answer,
    };
  }

  async checkOutOfTeamEmployee(sql = "", user = null) {
    try {
      const match =
        sql.match(/(?:full_name|employeename)\s+ILIKE\s+'%([^%']+)%'/i) ||
        sql.match(/employee_code\s*(?:ILIKE|=)\s*'%?([^%']+)%?'/i);

      const searchTerm = match?.[1]?.trim();
      if (!searchTerm || searchTerm.length < 2) return null;

      const mgrId = Number(user?.emp_id ?? user?.empId ?? user?.id ?? process.env.DEFAULT_MANAGER_EMP_ID ?? 0);
      if (!mgrId) return null;

      const dbQuery = await this.getDbQuery();
      const lookupSql = `
        SELECT
          u.full_name,
          e.employee_code,
          BOOL_OR(e.manager_id = $2 OR t.default_manager_id = $2) AS in_my_team,
          COALESCE(NULLIF(STRING_AGG(DISTINCT t.name, ', '), ''), 'Unassigned') AS team_name
        FROM accounts_employee e
        JOIN accounts_user u ON u.id = e.user_id
        LEFT JOIN organization_employeeteamallocation oeta ON oeta.employee_id = e.id
        LEFT JOIN organization_team t ON t.id = oeta.team_id
        WHERE (u.full_name ILIKE $1 OR e.employee_code ILIKE $1)
          AND e.is_active = true
        GROUP BY e.id, u.full_name, e.employee_code
        LIMIT 5
      `;
      const res = await dbQuery(lookupSql, [`%${searchTerm}%`, mgrId]);
      const found = res?.rows || [];
      if (!found.length) return null;

      // If any matched employee IS in the manager's team, they simply have 0 matching records (e.g. 0 pending leaves)
      const inTeamMatches = found.filter((emp) => emp.in_my_team);
      if (inTeamMatches.length > 0) {
        return null;
      }

      if (found.length === 1) {
        const emp = found[0];
        const label = emp.employee_code ? `${emp.full_name} (${emp.employee_code})` : emp.full_name;
        if (emp.team_name === "Unassigned") {
          return `${label} is not in your team, and they are currently not assigned to any team.`;
        }
        return `${label} is not in your team. Currently, they are in the **${emp.team_name}** team.`;
      }

      const lines = found.map((emp) => {
        const label = emp.employee_code ? `${emp.full_name} (${emp.employee_code})` : emp.full_name;
        return `- ${label} → **${emp.team_name}**`;
      });
      return `The matching employee(s) are not in your team. Their current team(s):\n${lines.join("\n")}`;
    } catch {
      return null;
    }
  }

  async formatAnswer(question, rows, user) {
    if (!rows.length) {
      return "I couldn't find any matching records for your question.";
    }

    const prompt = `You are Taurus AI assistant. Answer the employee's question clearly and concisely using ONLY the database rows below.

Employee asking: ${user?.name || "Employee"} (Role: ${user?.role || "employee"})
Question: "${question}"

Database Result (${rows.length} row(s)):
${JSON.stringify(rows.slice(0, 25), null, 2)}

Rules:
- Be concise, friendly, and accurate.
- All dates and times in the rows are already in IST (Asia/Kolkata). Always show dates/times in IST, never UTC.
- Never invent or guess any values not present in the rows.
- If a row has full_name or employee_code and team_name is null, still list those employees (they are direct reports).
- Note: if a row has punch direction, 0 = Punch IN (In Office) and 1 = Punch OUT (Outside).
- If the rows are daily punch logs (punch_type / direction + logtime), list every IN and OUT punch chronologically with its IST time, source/location, and clearly state the current status.
- Format lists cleanly if there are multiple items.`;

function formatRowsAsReadableList(rows = [], maxRows = 15) {
  const headerKeys = Object.keys(rows[0] || {});
  const lines = rows.slice(0, maxRows).map((row, idx) => {
    const title = row.full_name || row.employeename || row.name || null;
    const code = row.employee_code || row.employeecode || null;
    const prefix = title
      ? `**${title}**${code ? ` (${code})` : ""}`
      : `Record ${idx + 1}`;

    const details = headerKeys
      .filter((k) => !["full_name", "employeename", "name", "employee_code", "employeecode"].includes(k))
      .filter((k) => row[k] !== null && row[k] !== undefined && row[k] !== "")
      .map((k) => {
        const label = k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        return `${label}: ${row[k]}`;
      })
      .join(" | ");

    return details ? `${idx + 1}. ${prefix} — ${details}` : `${idx + 1}. ${prefix}`;
  });

  const extra = rows.length > maxRows ? `\n\n_...and ${rows.length - maxRows} more record(s)._` : "";
  return `Found **${rows.length} record(s)**:\n\n${lines.join("\n")}${extra}`;
}

    // Fallback clean bullet summary if LLM formatting fails
    const llm = await this.getLLM();
    const res = await llm.generate(prompt, { temperature: 0.1, max_tokens: 1500 });
    if (res?.success && res.text?.trim()) {
      return res.text.trim();
    }

    return formatRowsAsReadableList(rows, 15);
  }
}
