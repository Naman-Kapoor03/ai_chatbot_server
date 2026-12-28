// src/ai/explain/explainer.js

import GroqClient from "../../llm/groqClient.js";

export default class Explainer {
  constructor() {
    this.client = new GroqClient();
  }

  /**
   * Generate a short human-readable explanation of:
   * - user query
   * - extracted entities
   * - filters applied
   * - ranking logic
   *
   * This is OPTIONAL — if it fails, system continues normally.
   */
 async generateExplanation({ query, intent, entities, filters = [], ranking = [] }) {
    try {
      const prompt = `
You are an explanation generator for a hiring intelligence system.

Summarize **why these specific candidates were selected**, based on:

USER QUERY:
"${query}"

INTENT:
${intent}

ENTITIES EXTRACTED:
${JSON.stringify(entities, null, 2)}

MONGO FILTERS APPLIED:
${JSON.stringify(filters, null, 2)}

RANKING DETAIL (each item has semantic score, field matches):
${JSON.stringify(ranking.slice(0, 5), null, 2)}

RULES:
- Explanation must be SHORT and CRISP (3–5 sentences).
- Explain how filters affected selection.
- Mention why top candidates ranked higher.
- Avoid unnecessary technical details.
- Do NOT output JSON. Output plain text.
- Tone: professional recruiter note.

Now write the explanation:
      `.trim();

      const out = await this.client.generate(prompt, {
        temperature: 0.2,
        max_tokens: 250,
      });

      if (!out.success) return "Explanation unavailable.";

      return out.text.trim();
    } catch (err) {
      return "Explanation unavailable due to internal error.";
    }
  }
}