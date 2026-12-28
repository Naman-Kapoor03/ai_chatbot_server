// src/routes/aiChatRoute.js
import express from "express";
import jwt from "jsonwebtoken";
import WorkflowManager from "../ai/workflows/workflowManager.js";

const router = express.Router();
const workflowManager = new WorkflowManager();

function resolveUserFromRequest(req) {
  const body = req.body || {};
  let user = body.user && typeof body.user === "object" ? { ...body.user } : null;

  const rawToken = body.token || req.headers.authorization || null;
  if (rawToken && typeof rawToken === "string") {
    const cleanToken = rawToken.replace(/^Bearer\s+/i, "").trim();
    const decoded = jwt.decode(cleanToken);
    if (decoded && typeof decoded === "object") {
      user = { ...decoded, ...(user || {}) };
    }
  }

  if (!user && (body.emp_id || body.empId || body.role)) {
    user = {
      ...(body.emp_id ? { emp_id: body.emp_id } : {}),
      ...(body.empId ? { empId: body.empId } : {}),
      ...(body.role ? { role: body.role } : {}),
    };
  }

  return user;
}

/**
 * POST /ai/chat/init
 * Called when the user opens/clicks the chat widget.
 * Body: { "user": { "empId": 101, "name": "Priya Sharma", ... }, "token": "..." }
 */
router.post("/chat/init", (req, res) => {
  try {
    const { token = null } = req.body || {};
    const authToken = token || req.headers.authorization || null;
    const user = resolveUserFromRequest(req);
    const result = workflowManager.initSession({ user, token: authToken });
    return res.json(result);
  } catch (err) {
    console.error("/ai/chat/init route error:", err);
    return res.status(500).json({
      success: false,
      error: err.message || "internal server error",
    });
  }
});

/**
 * POST /ai/chat
 * Body: {
 *   "sessionId": "optional-uuid",
 *   "message": "Create a team \"Taurus\" and keep two levels and keep Rahul Singh as a Manager.",
 *   "workflow": "optional-workflow-key",
 *   "user": { "empId": 101, "name": "Priya Sharma" },
 *   "token": "optional-bearer-token",
 *   "actionResult": { "action": "CREATE_DEPARTMENT", "success": true, "data": { "id": "1", "name": "Operations" } }
 * }
 */
router.post("/chat", async (req, res) => {
  try {
    const { sessionId, message, workflow, actionResult, token = null } = req.body || {};
    const authToken = token || req.headers.authorization || null;
    const user = resolveUserFromRequest(req);

    if ((!message || !String(message).trim()) && !actionResult) {
      return res.status(400).json({
        success: false,
        error: "Either 'message' or 'actionResult' is required.",
      });
    }

    const result = await workflowManager.processTurn({
      sessionId,
      message: message || "",
      workflow,
      actionResult,
      user,
      token: authToken,
    });

    return res.json(result);
  } catch (err) {
    console.error("/ai/chat route error:", err);
    return res.status(500).json({
      success: false,
      error: err.message || "internal server error",
    });
  }
});

/**
 * GET /ai/chat/:sessionId
 * Inspect current session state.
 */
router.get("/chat/:sessionId", (req, res) => {
  const session = workflowManager.getSession(req.params.sessionId);
  if (!session) {
    return res.status(404).json({ success: false, error: "Session not found" });
  }
  return res.json({ success: true, session });
});

/**
 * DELETE /ai/chat/:sessionId
 * Clear/reset a session.
 */
router.delete("/chat/:sessionId", (req, res) => {
  const deleted = workflowManager.deleteSession(req.params.sessionId);
  return res.json({ success: true, deleted });
});

export default router;
