// src/ai/workflows/dbQaWorkflow.js
import SqlBuilder from "../sql/sqlBuilder.js";
import SqlExecutor from "../sql/sqlExecutor.js";

export default class DbQaWorkflow {
  constructor(llmClient = null, dbQueryFn = null) {
    this.builder = new SqlBuilder(llmClient);
    this.executor = new SqlExecutor(llmClient, dbQueryFn);
  }

  async handleTurn(session, { message = "" } = {}) {
    const user = session.user || null;
    const built = await this.builder.build(message, user);

    if (!built.allowed) {
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: "db_qa",
        step: "blocked",
        message:
          built.reason ||
          "Sorry, you do not have permission to access that information.",
        data: [],
        rowCount: 0,
        blocked: true,
        options: [],
        pendingApiAction: null,
        completed: true,
      };
    }

    const result = await this.executor.executeAndFormat({
      question: message,
      sql: built.sql,
      user,
    });

    return {
      success: true,
      sessionId: session.sessionId,
      workflow: "db_qa",
      step: result.blocked ? "blocked" : "answered",
      message: result.message,
      data: result.data || [],
      rowCount: result.rowCount || 0,
      blocked: Boolean(result.blocked),
      options: [],
      pendingApiAction: null,
      completed: true,
    };
  }
}
