import GroqClient from "../llm/groqClient.js";
import logger from "../config/logger.js";

const DEFAULTS = {
  model: process.env.GROQ_MODEL || process.env.LLM_MODEL || "gpt-like-model",
  apiKey: process.env.GROQ_API_KEY || process.env.LLM_API_KEY,
  temperature: 0.0,
  max_tokens: 512,
  maxRetries: 3,
  retryBaseMs: 300,
  timeoutMs: 60_000,
};

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

export default class LLM {
  /**
   * options: { model, apiKey, temperature, max_tokens, maxRetries, timeoutMs }
   */
  constructor(options = {}) {
    this.opts = { ...DEFAULTS, ...options };

    if (!this.opts.apiKey) {
      logger.info("LLM: warning - GROQ API key not provided; calls may fail if required by client.");
    }

    // Pass basic options through to the GroqClient if it accepts them.
    // GroqClient implementation may ignore unknown keys — that's fine.
    try {
      this.client = new GroqClient({ apiKey: this.opts.apiKey, model: this.opts.model });
    } catch (err) {
      logger.error("LLM: failed to instantiate GroqClient:", err?.message || err);
      // Keep the error visible but allow the instance to exist for later inspection/tests
      this.client = null;
    }
  }

  /**
   * Single call to the underlying Groq client.
   * Returns raw client response or throws on error.
   */
  async _callOnce(prompt, callOptions = {}) {
    if (!this.client || typeof this.client.generate !== "function") {
      throw new Error("GroqClient is not initialized or does not implement .generate()");
    }

    const opts = {
      temperature: callOptions.temperature ?? this.opts.temperature,
      max_tokens: callOptions.max_tokens ?? this.opts.max_tokens,
      stop: callOptions.stop,
      ...callOptions,
    };

    // Expectation: GroqClient.generate(prompt, opts) -> may return string or object
    const raw = await this.client.generate(prompt, opts);
    return raw;
  }

  /**
   * generate(prompt, options)
   * - options: { temperature, max_tokens, stop, maxRetries, timeoutMs }
   * Returns standardized result object: { success, text, raw, meta } or { success:false, error }
   */
  async generate(prompt, options = {}) {
    if (!prompt || typeof prompt !== "string") {
      return { success: false, text: "", error: "prompt must be a non-empty string" };
    }

    const maxRetries = options.maxRetries ?? this.opts.maxRetries;
    let attempt = 0;
    let lastErr = null;

    while (attempt <= maxRetries) {
      try {
        const callOpts = {
          temperature: options.temperature ?? this.opts.temperature,
          max_tokens: options.max_tokens ?? this.opts.max_tokens,
          stop: options.stop,
          ...options,
        };

        const raw = await Promise.race([
          this._callOnce(prompt, callOpts),
          new Promise((_, rej) =>
            setTimeout(() => rej(new Error("LLM call timed out")), options.timeoutMs ?? this.opts.timeoutMs)
          ),
        ]);

        // Normalise common response shapes into `text`.
        let text = "";

        if (typeof raw === "string") {
          text = raw;
        } else if (raw == null) {
          text = "";
        } else if (typeof raw === "object") {
          // Common extraction strategies (try multiple shapes)
          // 1) raw.text
          if (typeof raw.text === "string") {
            text = raw.text;
          }
          // 2) raw.output -> array -> content / text
          else if (Array.isArray(raw.output) && raw.output[0] && typeof raw.output[0].content === "string") {
            text = raw.output[0].content;
          }
          // 3) raw.generations -> nested arrays used by some wrappers
          else if (raw.generations && Array.isArray(raw.generations) && raw.generations[0]) {
            const g0 = raw.generations[0];
            if (Array.isArray(g0) && g0[0] && typeof g0[0].text === "string") text = g0[0].text;
            else if (g0[0] && typeof g0[0].text === "string") text = g0[0].text;
          }
          // 4) raw.choices[0].text (openai style)
          else if (Array.isArray(raw.choices) && raw.choices[0] && typeof raw.choices[0].text === "string") {
            text = raw.choices[0].text;
          }
          // fallback: stringify
          else {
            try {
              text = JSON.stringify(raw);
            } catch (e) {
              text = String(raw);
            }
          }
        }

        return {
          success: true,
          text,
          raw,
          meta: { model: this.opts.model, attempt },
        };
      } catch (err) {
        lastErr = err;
        attempt += 1;
        const backoff = this.opts.retryBaseMs * Math.pow(2, attempt);
        logger.error(`LLM generate attempt ${attempt} failed: ${err?.message || err}. retrying in ${backoff}ms`);
        if (attempt > maxRetries) break;
        await sleep(backoff);
      }
    }

    return {
      success: false,
      text: "",
      error: lastErr ? lastErr.message || String(lastErr) : "unknown error",
      meta: { model: this.opts.model, attempts: attempt },
    };
  }

  /**
   * generateSafe(prompt, options)
   * - sanitizes prompt (trim, length check) and applies small heuristics
   */
  async generateSafe(prompt, options = {}) {
    const trimmed = (prompt || "").trim();
    if (trimmed.length === 0) {
      return { success: false, text: "", error: "empty prompt after trimming" };
    }
    if (trimmed.length > 50_000) {
      return { success: false, text: "", error: "prompt too long" };
    }
    return this.generate(trimmed, options);
  }

  /*
   * Note: streaming token-by-token is not implemented here.
   * If needed, add a separate streaming implementation that uses the
   * GroqClient streaming API (if provided) or a direct websocket/event-stream.
   */
}