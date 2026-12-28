// src/tests/teamWorkflow.test.js
import test from "node:test";
import assert from "node:assert/strict";
import WorkflowManager from "../ai/workflows/workflowManager.js";

// Deterministic mock LLM so tests run offline without Groq API calls
class MockLLM {
  async generate(prompt) {
    if (prompt.includes("Extract team creation details")) {
      if (prompt.includes('Create a team "Taurus"')) {
        return {
          success: true,
          text: JSON.stringify({
            teamName: "Taurus",
            levels: 2,
            manager: "Rahul Singh",
            department: null,
            location: null,
            client: null,
          }),
        };
      }
      if (prompt.includes('Create team "Alpha"')) {
        return {
          success: true,
          text: JSON.stringify({
            teamName: "Alpha",
            levels: 3,
            manager: "Current User",
            department: null,
            location: null,
            client: null,
          }),
        };
      }
      return { success: true, text: "{}" };
    }
    if (prompt.includes("Extract shift details")) {
      return { success: true, text: "{}" };
    }
    return { success: true, text: "team_creation" };
  }
}

test("Init session + FETCH_MANAGERS (employee ID) + Create Department + Create Shift + Skip optional + CREATE_TEAM IDs", async () => {
  const manager = new WorkflowManager(new MockLLM());

  // 0. Init session on chat icon click
  const initRes = manager.initSession({
    user: { empId: 101, name: "Priya Sharma", role: "admin" },
    token: "Bearer test-token",
  });
  const sid = initRes.sessionId;
  assert.match(initRes.message, /Hello Priya Sharma/);

  // 1. Initial user message -> asks for Level 1 name (since levels = 2)
  let res = await manager.processTurn({
    sessionId: sid,
    message: 'Create a team "Taurus" and keep two levels and keep Rahul Singh as a Manager.',
  });
  assert.equal(res.workflow, "team_creation");
  assert.equal(res.step, "collect_core");
  assert.match(res.message, /Level 1 \(of 2\)/);

  // Provide Level 1 and Level 2 names one by one
  res = await manager.processTurn({ sessionId: sid, message: "L1 Support" });
  assert.equal(res.step, "collect_core");
  assert.match(res.message, /Level 2 \(of 2\)/);

  res = await manager.processTurn({ sessionId: sid, message: "L2 Support" });
  assert.equal(res.step, "manager_select");
  assert.deepEqual(res.captured.levelNames, ["L1 Support", "L2 Support"]);
  assert.equal(res.pendingApiAction?.action, "FETCH_MANAGERS");
  assert.deepEqual(res.pendingApiAction?.payload, { search: "Rahul Singh" });

  // 2. Client returns matching employee -> auto-selects manager ID & moves to department
  res = await manager.processTurn({
    sessionId: sid,
    actionResult: {
      action: "FETCH_MANAGERS",
      success: true,
      data: [{ id: 205, name: "Rahul Singh" }],
    },
  });
  assert.equal(res.step, "department");
  assert.equal(res.captured.manager, "Rahul Singh");
  assert.equal(res.captured.managerId, 205);

  // 3. Create New Department
  res = await manager.processTurn({ sessionId: sid, message: "create_department" });
  res = await manager.processTurn({ sessionId: sid, message: "Operations" });
  assert.equal(res.pendingApiAction?.action, "CREATE_DEPARTMENT");

  res = await manager.processTurn({
    sessionId: sid,
    actionResult: {
      action: "CREATE_DEPARTMENT",
      success: true,
      data: { id: 12, name: "Operations" },
    },
  });
  assert.equal(res.step, "shift");
  assert.equal(res.captured.departmentId, 12);

  // 4. Create New Shift (5 steps + edit)
  res = await manager.processTurn({ sessionId: sid, message: "create_shift" });
  res = await manager.processTurn({ sessionId: sid, message: "Night Shift" });
  res = await manager.processTurn({ sessionId: sid, message: "10:00 PM" });
  res = await manager.processTurn({ sessionId: sid, message: "9 Hours" });
  res = await manager.processTurn({ sessionId: sid, message: "Monday" });
  res = await manager.processTurn({ sessionId: sid, message: "5 Days" });
  res = await manager.processTurn({ sessionId: sid, message: "confirm_create_shift" });
  assert.equal(res.pendingApiAction?.action, "CREATE_SHIFT");

  res = await manager.processTurn({
    sessionId: sid,
    actionResult: {
      action: "CREATE_SHIFT",
      success: true,
      data: { id: 77, name: "Night Shift" },
    },
  });
  assert.equal(res.step, "client");
  assert.equal(res.captured.shiftId, 77);

  // 5. Skip Client & Location -> CREATE_TEAM with all IDs
  res = await manager.processTurn({ sessionId: sid, message: "skip_client" });
  res = await manager.processTurn({ sessionId: sid, message: "skip_location" });
  assert.equal(res.pendingApiAction?.action, "CREATE_TEAM");
  assert.deepEqual(res.pendingApiAction?.payload.levelNames, ["L1 Support", "L2 Support"]);
  assert.equal(res.pendingApiAction?.payload.managerId, 205);
  assert.equal(res.pendingApiAction?.payload.departmentId, 12);
  assert.equal(res.pendingApiAction?.payload.shiftId, 77);
  assert.equal(res.pendingApiAction?.payload.createdByEmpId, 101);

  res = await manager.processTurn({
    sessionId: sid,
    actionResult: {
      action: "CREATE_TEAM",
      success: true,
      data: { id: 99, teamName: "Taurus" },
    },
  });
  assert.equal(res.completed, true);
});

test("Logged-in user as manager + Existing Department ID + General Shift ID 44", async () => {
  const manager = new WorkflowManager(new MockLLM());

  const initRes = manager.initSession({
    user: { empId: 101, name: "Priya Sharma" },
    token: "Bearer abc",
  });
  const sid = initRes.sessionId;

  // "keep me as manager" resolves directly from session.user, asks for 3 level names
  let res = await manager.processTurn({
    sessionId: sid,
    message: 'Create team "Alpha" with 3 levels and keep me as manager',
  });
  assert.equal(res.step, "collect_core");
  assert.match(res.message, /Level 1 \(of 3\)/);

  // User can also provide comma-separated level names in one message
  res = await manager.processTurn({
    sessionId: sid,
    message: "Junior, Mid, Senior",
  });
  assert.equal(res.step, "department");
  assert.deepEqual(res.captured.levelNames, ["Junior", "Mid", "Senior"]);
  assert.equal(res.captured.manager, "Priya Sharma");
  assert.equal(res.captured.managerId, 101);

  // Select existing department
  res = await manager.processTurn({ sessionId: sid, message: "select_department" });
  assert.equal(res.pendingApiAction?.action, "FETCH_DEPARTMENTS");

  res = await manager.processTurn({
    sessionId: sid,
    actionResult: {
      action: "FETCH_DEPARTMENTS",
      success: true,
      data: [
        { id: 5, name: "Engineering" },
        { id: 8, name: "Operations" },
      ],
    },
  });
  res = await manager.processTurn({ sessionId: sid, message: "Engineering" });
  assert.equal(res.step, "shift");
  assert.equal(res.captured.departmentId, 5);

  // Pick General Shift -> must have id: 44
  res = await manager.processTurn({ sessionId: sid, message: "general_shift" });
  assert.equal(res.step, "client");
  assert.equal(res.captured.shift, "General Shift");
  assert.equal(res.captured.shiftId, 44);
});
