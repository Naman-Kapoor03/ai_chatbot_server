// src/routes/aiStreamRoute.js
import express from "express";
import QueryRouter from "../ai/query/queryRouter.js";
import LLMStream from "../ai/llmStream.js";

const router = express.Router();
const queryRouter = new QueryRouter();
const streamer = new LLMStream();

router.get("/stream", async (req, res) => {
  try {
    const query = req.query.query;

    if (!query || query.trim().length < 2) {
      return res.status(400).json({ error: "Query must be at least 2 characters" });
    }

    console.log("\n🔵 Streaming AI Query:", query);

    // ----------------------------------------------------------
    // 🔧 REQUIRED HEADERS FOR SSE + CORS
    // ----------------------------------------------------------
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET");

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");

    res.flushHeaders(); // CRITICAL for SSE

    // ----------------------------------------------------------
    // 1️⃣ PROCESS THE QUERY WITH FULL PIPELINE
    // ----------------------------------------------------------
    const result = await queryRouter.process(query);

    const metadata = {
      intent: result.intent,
      entities: result.entities,
      count: result.count,
      source: result.source
    };

    // ----------------------------------------------------------
    // 2️⃣ SEND METADATA FIRST
    // ----------------------------------------------------------
    res.write(`event: metadata\n`);
    res.write(`data: ${JSON.stringify(metadata)}\n\n`);

    // ----------------------------------------------------------
    // 3️⃣ Create explanation prompt
    // ----------------------------------------------------------
    const prompt = `
Recruiter Query: "${query}"

Candidate Count: ${result.count}
Source: ${result.source}
Intent: ${result.intent}

Entities:
${JSON.stringify(result.entities, null, 2)}

Write a concise recruiter-friendly explanation of:
1. Why these candidates were selected
2. What filters/ranking applied
3. Summary of top candidates
Keep it very short.
    `.trim();

    // ----------------------------------------------------------
    // 4️⃣ STREAM EXPLANATION TOKENS
    // ----------------------------------------------------------
    res.write(`event: explanation\n`);

    // ❗ FIXED — DO NOT STORE STREAM IN VARIABLE
    for await (const token of streamer.stream(prompt)) {
      if (token) {
        res.write(`data: ${token}\n\n`);
      }
    }

    // ----------------------------------------------------------
    // 5️⃣ END THE STREAM
    // ----------------------------------------------------------
    res.write(`event: done\n`);
    res.write(`data: [DONE]\n\n`);
    res.end();

  } catch (err) {
    console.error("  Streaming error:", err);

    res.write(`event: error\n`);
    res.write(`data: ${err.message}\n\n`);
    res.end();
  }
});

export default router;