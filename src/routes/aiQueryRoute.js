// src/routes/aiQueryRoute.js

import express from "express";
import QueryRouter from "../ai/query/queryRouter.js";

const router = express.Router();
const queryRouter = new QueryRouter();

/**
 * POST /ai/query
 * Body: { "query": "Find SDE Python candidates from Delhi" }
 */
router.post("/query", async (req, res) => {
  try {
    const { query } = req.body;

    if (!query || query.trim().length < 2) {
      return res.status(400).json({
        error: "Query must be at least 2 characters"
      });
    }

    console.log("\n🔵 Incoming AI Query:", query);

    const result = await queryRouter.process(query);

    return res.json({
      success: true,
      ...result
    });

  } catch (err) {
    console.error("  /ai/query route error:", err);
    return res.status(500).json({
      success: false,
      error: err.message || "internal server error"
    });
  }
});

export default router;