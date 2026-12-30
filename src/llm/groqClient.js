// // src/llm/groqClient.js
// import Groq from "groq-sdk";

// export class GroqClient {
//     constructor() {
//         this.client = new Groq({
//             apiKey: process.env.GROQ_API_KEY
//         });
//         this.model = process.env.GROQ_LLM_MODEL || "llama3-8b-8192";
//     }

//     async generate(prompt, options = {}) {
//         try {
//             const response = await this.client.chat.completions.create({
//                 model: this.model,
//                 messages: [{ role: "user", content: prompt }],
//                 temperature: options.temperature ?? 0,
//                 max_tokens: options.max_tokens ?? 1024,
//             });

//             return {
//                 success: true,
//                 text: response.choices[0].message.content
//             };

//         } catch (err) {
//             return { success: false, error: err.message };
//         }
//     }

//     async *stream(prompt, options = {}) {
//         const stream = await this.client.chat.completions.create({
//             model: this.model,
//             messages: [{ role: "user", content: prompt }],
//             temperature: options.temperature ?? 0.2,
//             stream: true
//         });

//         for await (const chunk of stream) {
//             const token = chunk.choices?.[0]?.delta?.content;
//             if (token) yield token;
//         }
//     }
// }

// export default GroqClient;


// src/llm/groqClient.js
import Groq from "groq-sdk";

export class GroqClient {
  constructor() {
    this.provider = (process.env.LLM_PROVIDER || "groq").toLowerCase();

    if (this.provider === "local") {
      this.apiKey = process.env.LOCAL_LLM_API_KEY || "";
      this.model = process.env.LOCAL_LLM_MODEL || "qwen2.5:3b-instruct-q4_K_M";
      this.sqlModel = process.env.LOCAL_SQL_MODEL || this.model;
      this.baseUrl = String(process.env.LOCAL_LLM_BASE_URL || "http://localhost:11434/v1").replace(/\/+$/, "");
      this.client = null;
    } else if (this.provider === "cerebras") {
      this.apiKey = process.env.CEREBRAS_API_KEY;
      this.model = process.env.CEREBRAS_MODEL || "gpt-oss-120b";
      this.baseUrl = "https://api.cerebras.ai/v1";
      this.client = null;
    } else if (this.provider === "gemini") {
      this.apiKey = process.env.GEMINI_API_KEY;
      this.model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
      this.client = null;
    } else {
      this.client = new Groq({
        apiKey: process.env.GROQ_API_KEY
      });
      this.model = process.env.GROQ_LLM_MODEL || "llama3-8b-8192";
    }
  }

  // Normal non-streaming generate
  async generate(prompt, options = {}) {
    try {
      if (this.provider === "local") {
        if (!this.baseUrl) {
          return { success: false, error: "LOCAL_LLM_BASE_URL is missing in .env" };
        }
        const headers = { "Content-Type": "application/json" };
        if (this.apiKey) {
          headers.Authorization = `Bearer ${this.apiKey}`;
        }
        const selectedModel =
          options.model || (options.useSqlModel ? this.sqlModel : this.model);
        const body = {
          model: selectedModel,
          messages: [{ role: "user", content: prompt }],
          temperature: options.temperature ?? 0,
          max_tokens: options.max_tokens ?? 1024,
        };
        if (options.jsonMode) {
          body.response_format = { type: "json_object" };
        }
        const res = await fetch(`${this.baseUrl}/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        });
        const rawText = await res.text();
        let data = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch {
          data = null;
        }
        if (!res.ok) {
          return {
            success: false,
            error: data?.error?.message || rawText || `HTTP ${res.status}`,
          };
        }
        return {
          success: true,
          text: data?.choices?.[0]?.message?.content || "",
        };
      }

      if (this.provider === "gemini") {
        if (!this.apiKey) {
          return { success: false, error: "GEMINI_API_KEY is missing in .env" };
        }
        const body = {
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: options.temperature ?? 0,
            maxOutputTokens: options.max_tokens ?? 1024,
            ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        };

        let lastError = "Unable to reach Gemini.";
        for (let attempt = 0; attempt < 3; attempt++) {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const data = await res.json();
          if (res.ok) {
            const text =
              data?.candidates?.[0]?.content?.parts
                ?.map((p) => p?.text || "")
                .join("") || "";
            return { success: true, text };
          }
          lastError = data?.error?.message || JSON.stringify(data);
          const isTransient = res.status === 503 || res.status === 429 || /high demand|temporarily|unavailable/i.test(lastError);
          if (!isTransient || attempt === 2) break;
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        }

        return { success: false, error: lastError };
      }

      if (this.provider === "cerebras") {
        if (!this.apiKey) {
          return { success: false, error: "CEREBRAS_API_KEY is missing in .env" };
        }
        const body = {
          model: this.model,
          messages: [{ role: "user", content: prompt }],
          temperature: options.temperature ?? 0,
          max_tokens: options.max_tokens ?? 1024,
        };
        if (options.jsonMode) {
          body.response_format = { type: "json_object" };
        }
        const res = await fetch(`${this.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) {
          return {
            success: false,
            error: data?.error?.message || JSON.stringify(data),
          };
        }
        return {
          success: true,
          text: data.choices?.[0]?.message?.content || "",
        };
      }

      const requestedMaxTokens = options.max_tokens ?? 1024;
      const effectiveMaxTokens = this.model?.includes("gpt-oss")
        ? Math.max(requestedMaxTokens, 512)
        : requestedMaxTokens;
      const payload = {
        model: this.model,
        messages: [{ role: "user", content: prompt }],
        temperature: options.temperature ?? 0,
        max_tokens: effectiveMaxTokens,
      };
      if (options.jsonMode) {
        payload.response_format = { type: "json_object" };
      }
      const response = await this.client.chat.completions.create(payload);

      return {
        success: true,
        text: response.choices[0].message.content
      };

    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  // Streaming generator
  async *stream(prompt, options = {}) {
    if (this.provider === "local") {
      const headers = { "Content-Type": "application/json" };
      if (this.apiKey) {
        headers.Authorization = `Bearer ${this.apiKey}`;
      }
      const selectedModel =
        options.model || (options.useSqlModel ? this.sqlModel : this.model);
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        signal: options.signal,
        body: JSON.stringify({
          model: selectedModel,
          messages: [{ role: "user", content: prompt }],
          temperature: options.temperature ?? 0.2,
          stream: true,
        }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Local LLM stream failed with HTTP ${res.status}`);
      }
      const decoder = new TextDecoder();
      let buffer = "";
      for await (const chunk of res.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") return;
          try {
            const parsed = JSON.parse(payload);
            const token = parsed.choices?.[0]?.delta?.content;
            if (token) yield token;
          } catch {
            // ignore partial/non-JSON SSE lines
          }
        }
      }
      return;
    }

    const stream = await this.client.chat.completions.create({
      model: this.model,
      messages: [{ role: "user", content: prompt }],
      temperature: options.temperature ?? 0.2,
      stream: true
    });

    for await (const chunk of stream) {
      const token = chunk.choices?.[0]?.delta?.content;
      if (token) yield token;
    }
  }
}

export default GroqClient;