// src/routes/aiChatRoute.js
import express from "express";
import jwt from "jsonwebtoken";
import WorkflowManager from "../ai/workflows/workflowManager.js";
import sessionStore from "../ai/workflows/sessionStore.js";
import { normalizeScopePayload, fetchScopeFromErp } from "../ai/auth/scopeManager.js";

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

  const fallbackEmpId = body.emp_id ?? body.empId ?? body.user_id ?? null;
  if (!user && (fallbackEmpId || body.role)) {
    user = {
      ...(fallbackEmpId ? { emp_id: fallbackEmpId } : {}),
      ...(body.role ? { role: body.role } : {}),
    };
  }

  return user;
}

function extractScopeFromBody(body = {}) {
  const candidate =
    body.scope ||
    body.accessScope ||
    body.managedTeamsData ||
    body.managedTeams ||
    (body.managed_teams || body.accessible_employees ? body : null);

  return normalizeScopePayload(candidate);
}

/**
 * POST /ai/chat/init
 * Called when the user opens/clicks the chat widget.
 * Accepts optional ERP scope payload (from `/api/organization/managed-teams/`)
 * and/or fetches authoritative scope directly from Server 2 when ERP_BASE_URL is configured.
 */
router.post("/chat/init", async (req, res) => {
  try {
    const { token = null } = req.body || {};
    const authToken = token || req.headers.authorization || null;
    let user = resolveUserFromRequest(req);
    let scope = extractScopeFromBody(req.body || {});

    if (process.env.ERP_BASE_URL && (authToken || process.env.ERP_SERVICE_TOKEN)) {
      const erpRes = await fetchScopeFromErp({ token: authToken });
      if (!erpRes.ok) {
        return res.status(503).json({
          success: false,
          error: erpRes.error || "Unable to verify authorization scope with ERP.",
        });
      }
      scope = erpRes.scope;
    }

    if (scope) {
      user = {
        ...(user || {}),
        emp_id: scope.userId ?? user?.emp_id,
        role: scope.rawRole || user?.role,
      };
    }

    const result = workflowManager.initSession({ user, token: authToken, scope });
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
 */
router.post("/chat", async (req, res) => {
  try {
    const { sessionId, message, workflow, actionResult, token = null } = req.body || {};
    const authToken = token || req.headers.authorization || null;
    let user = resolveUserFromRequest(req);
    const scope = extractScopeFromBody(req.body || {});

    if (scope) {
      user = {
        ...(user || {}),
        emp_id: scope.userId ?? user?.emp_id,
        role: scope.rawRole || user?.role,
      };
    }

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
      scope,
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
 * POST /ai/scope/invalidate
 * Event endpoint for Server 2 (`MANAGER_SCOPE_UPDATED`) to invalidate cached manager sessions.
 */
router.post("/scope/invalidate", (req, res) => {
  try {
    const secret = process.env.ERP_WEBHOOK_SECRET;
    if (secret && req.headers["x-webhook-secret"] !== secret) {
      return res.status(401).json({ success: false, error: "Unauthorized webhook" });
    }

    const managerId = req.body?.manager_id ?? req.body?.user_id ?? null;
    if (!managerId) {
      return res.status(400).json({ success: false, error: "manager_id or user_id is required" });
    }

    const invalidatedSessions = sessionStore.invalidateManagerScope(managerId);
    return res.json({
      success: true,
      event: req.body?.event || "MANAGER_SCOPE_UPDATED",
      managerId: String(managerId),
      invalidatedSessions,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || "internal server error" });
  }
});

/**
 * GET /ai/chat/:sessionId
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
 */
router.delete("/chat/:sessionId", (req, res) => {
  const deleted = workflowManager.deleteSession(req.params.sessionId);
  return res.json({ success: true, deleted });
});

export default router;
