// // src/ai/llmStream.js
// /**
//  * Streaming wrapper for Groq
//  * - SSE support (res.write)
//  * - token-level streaming via GroqClient.stream()
//  * - retries + exponential backoff
//  * - timeout protection
//  */

// import GroqClient from "../llm/groqClient.js";
// import logger from "../config/logger.js";

// const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// export default class LLMStream {
//     constructor(options = {}) {
//         this.opts = {
//             retry: 3,
//             retryBaseMs: 300,
//             timeoutMs: 60_000,
//             ...options,
//         };

//         this.client = new GroqClient();
//     }

//     /**
//      * streamToResponse(prompt, res)
//      * - streams token-by-token to an SSE HTTP response
//      */
//     async streamToResponse(prompt, res) {
//         if (!prompt || typeof prompt !== "string") {
//             throw new Error("Prompt must be a non-empty string");
//         }

//         res.setHeader("Content-Type", "text/event-stream");
//         res.setHeader("Cache-Control", "no-cache");
//         res.setHeader("Connection", "keep-alive");

//         let attempts = 0;
//         let lastError = null;

//         while (attempts <= this.opts.retry) {
//             try {
//                 const controller = new AbortController();
//                 const timeoutId = setTimeout(
//                     () => controller.abort(),
//                     this.opts.timeoutMs
//                 );

//                 const stream = this.client.stream(prompt, {
//                     signal: controller.signal,
//                 });

//                 for await (const token of stream) {
//                     res.write(`data: ${token}\n\n`);
//                 }

//                 clearTimeout(timeoutId);

//                 res.write("data: [DONE]\n\n");
//                 res.end();

//                 return; // SUCCESS
//             } catch (err) {
//                 lastError = err;
//                 attempts++;

//                 if (attempts > this.opts.retry) {
//                     logger.error("Groq streaming failed permanently:", err);
//                     res.write(`data: [ERROR] ${err.message}\n\n`);
//                     res.end();
//                     return;
//                 }

//                 const backoff = this.opts.retryBaseMs * Math.pow(2, attempts);
//                 logger.error(
//                     `Groq stream error attempt ${attempts}: ${err.message}. Retrying in ${backoff}ms`
//                 );
//                 await sleep(backoff);
//             }
//         }

//         // fallback (very unlikely to hit)
//         res.write(`data: [ERROR] ${lastError?.message}\n\n`);
//         res.end();
//     }

//     /**
//      * generate() — simple non-streaming fallback
//      */
//     async generate(prompt, options = {}) {
//         try {
//             const res = await this.client.generate(prompt, options);
//             return {
//                 success: true,
//                 text: res?.text || "",
//                 raw: res,
//             };
//         } catch (err) {
//             return {
//                 success: false,
//                 text: "",
//                 error: err.message,
//             };
//         }
//     }
// }

// src/ai/llmStream.js

import GroqClient from "../llm/groqClient.js";
import logger from "../config/logger.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default class LLMStream {
  constructor(options = {}) {
    this.opts = {
      retry: 3,
      retryBaseMs: 300,
      timeoutMs: 60_000,
      ...options,
    };

    this.client = new GroqClient();
  }

  // ADD THIS NEW METHOD — FIXES YOUR ERROR
  async *stream(prompt, options = {}) {
    yield* this.client.stream(prompt, options);
  }

  async streamToResponse(prompt, res) {
    if (!prompt || typeof prompt !== "string") {
      throw new Error("Prompt must be a non-empty string");
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    let attempts = 0;
    let lastError = null;

    while (attempts <= this.opts.retry) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.opts.timeoutMs);

        const stream = this.client.stream(prompt, { signal: controller.signal });

        for await (const token of stream) {
          res.write(`data: ${token}\n\n`);
        }

        clearTimeout(timeoutId);

        res.write("data: [DONE]\n\n");
        res.end();

        return;
      } catch (err) {
        lastError = err;
        attempts++;

        if (attempts > this.opts.retry) {
          logger.error("Groq streaming failed permanently:", err);
          res.write(`data: [ERROR] ${err.message}\n\n`);
          res.end();
          return;
        }

        const backoff = this.opts.retryBaseMs * Math.pow(2, attempts);
        logger.error(`Groq stream error attempt ${attempts}: ${err.message}. Retrying in ${backoff}ms`);
        await sleep(backoff);
      }
    }

    res.write(`data: [ERROR] ${lastError?.message}\n\n`);
    res.end();
  }
}