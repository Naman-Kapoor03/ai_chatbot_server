// src/tests/dbQa.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { validateSql } from "../ai/sql/sqlValidator.js";
import WorkflowManager from "../ai/workflows/workflowManager.js";

test("validateSql blocks writes, sensitive columns, SELECT *, and unpermitted tables", () => {
  const admin = { emp_id: 1, role: "admin" };

  assert.equal(validateSql("DELETE FROM accounts_employee WHERE id = 1", admin).valid, false);
  assert.equal(validateSql("DROP TABLE organization_team", admin).valid, false);
  assert.equal(validateSql("SELECT id FROM accounts_user; DROP TABLE accounts_user", admin).valid, false);
  assert.equal(validateSql("SELECT password FROM accounts_user WHERE id = 1", admin).valid, false);
  assert.equal(validateSql("SELECT aadhar_number FROM accounts_employee WHERE id = 1", admin).valid, false);
  assert.equal(validateSql("SELECT * FROM accounts_employee WHERE id = 1", admin).valid, false);
  assert.equal(validateSql("SELECT id FROM django_migrations", admin).valid, false);
});

test("validateSql enforces manager emp_id scoping and LIMIT cap", () => {
  const emp = { emp_id: 101, role: "employee" };
  const mgr = { emp_id: 205, role: "Team Manager" };

  const noScope = validateSql("SELECT id, employee_code FROM accounts_employee", emp);
  assert.equal(noScope.valid, false);

  const mgrOk = validateSql(
    "SELECT t.id, t.name FROM organization_team t WHERE t.default_manager_id = 205 LIMIT 500",
    mgr
  );
  assert.equal(mgrOk.valid, true);
  assert.match(mgrOk.sql, /LIMIT 50$/);
});

test("Manager-only guardrails: blocks non-managers, out-of-scope, and mutation attempts", async () => {
  const mockLLM = {
    async generate(prompt) {
      if (prompt.includes("Stage 1 Intent & Table Classifier")) {
        if (prompt.includes('User question: "What is the weather?"')) {
          return { success: true, text: JSON.stringify({ intent: "out_of_scope", tables: [] }) };
        }
        if (prompt.includes('User question: "Approve')) {
          return { success: true, text: JSON.stringify({ intent: "mutation_attempt", tables: [] }) };
        }
        if (prompt.includes('User question: "Is Naman')) {
          return {
            success: true,
            text: JSON.stringify({
              intent: "team_attendance_presence",
              tables: ["attendance_keka", "accounts_employee", "accounts_user"],
            }),
          };
        }
      }
      if (prompt.includes("Stage 2 PostgreSQL Column & Query Generator")) {
        return {
          success: true,
          text: JSON.stringify({
            allowed: true,
            reason: "",
            sql: "SELECT ak.employeename, ak.direction, ak.logtime FROM attendance_keka ak JOIN accounts_employee e ON ak.employee_id = e.id WHERE e.manager_id = 205 AND ak.employeename ILIKE '%naman%' ORDER BY ak.logtime DESC LIMIT 10",
          }),
        };
      }
      if (prompt.includes("Database Result")) {
        return { success: true, text: "Naman is currently in the office (last punch IN at 09:30 AM)." };
      }
      return { success: true, text: "db_qa" };
    },
  };

  const mockDbQuery = async () => ({
    rows: [{ employeename: "Naman", direction: 0, logtime: "2026-12-21T09:30:00+05:30" }],
  });

  const manager = new WorkflowManager(mockLLM, mockDbQuery);

  // 1. Non-manager is blocked
  const empInit = manager.initSession({ user: { emp_id: 101, name: "Priya", role: "Employee" } });
  const rEmp = await manager.processTurn({ sessionId: empInit.sessionId, message: "Who is in my team?" });
  assert.equal(rEmp.blocked, true);
  assert.match(rEmp.message, /Team Managers only/i);

  // 2. Manager: out-of-scope blocked
  const mgrInit = manager.initSession({ user: { emp_id: 205, name: "Rahul", role: "Team Manager" } });
  const rScope = await manager.processTurn({ sessionId: mgrInit.sessionId, message: "What is the weather?" });
  assert.equal(rScope.blocked, true);
  assert.match(rScope.message, /team, tasks, leaves, timesheets/i);

  // 3. Manager: mutation blocked
  const rMut = await manager.processTurn({ sessionId: mgrInit.sessionId, message: "Approve Naman's leave" });
  assert.equal(rMut.blocked, true);
  assert.match(rMut.message, /read-only/i);

  // 4. Manager: valid team attendance presence query succeeds
  const rOk = await manager.processTurn({ sessionId: mgrInit.sessionId, message: "Is Naman in office?" });
  assert.equal(rOk.blocked, false);
  assert.equal(rOk.rowCount, 1);
  assert.match(rOk.message, /Naman is currently in the office/i);
});
