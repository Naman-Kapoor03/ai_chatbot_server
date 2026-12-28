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

    if (this.provider === "cerebras") {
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
      if (this.provider === "gemini") {
        if (!this.apiKey) {
          return { success: false, error: "GEMINI_API_KEY is missing in .env" };
        }
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
        const body = {
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: options.temperature ?? 0,
            maxOutputTokens: options.max_tokens ?? 1024,
            ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        };
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) {
          return {
            success: false,
            error: data?.error?.message || JSON.stringify(data),
          };
        }
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p?.text || "")
            .join("") || "";
        return { success: true, text };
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

      const payload = {
        model: this.model,
        messages: [{ role: "user", content: prompt }],
        temperature: options.temperature ?? 0,
        max_tokens: options.max_tokens ?? 1024,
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