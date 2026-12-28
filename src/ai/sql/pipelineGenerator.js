// // src/ai/sql/pipelineGenerator.js
// import fs from "fs";
// import path from "path";
// import LLM from "../llm.js"; // non-streaming LLM wrapper
// import logger from "../../config/logger.js";

// export class PipelineGenerator {
//   constructor() {
//     this.llm = new LLM();

//     // Load prompt template
//     const promptPath = path.resolve(
//       "src/ai/sql/prompts/pipelineGeneration.prompt"
//     );
//     this.basePrompt = fs.readFileSync(promptPath, "utf8");
//   }

//   /**
//    * Build final LLM prompt with user query + role + schema metadata
//    */
//   buildPrompt(query, role, schemaEmbeddingText) {
//     return `
// ${this.basePrompt}

// User Query: "${query}"
// Role: ${role}

// Schema Context:
// ${schemaEmbeddingText}

// Generate the MongoDB Aggregation Pipeline AST now.
// Output ONLY JSON.
//     `;
//   }

//   /**
//    * Safe JSON parser with fallback
//    */
//   tryParse(jsonStr) {
//     try {
//       return JSON.parse(jsonStr);
//     } catch (err) {
//       logger.error("Pipeline AST JSON parse error:", err);
//       return {
//         error: "Invalid JSON returned from LLM",
//         raw: jsonStr
//       };
//     }
//   }

//   /**
//    * Generate the AST from LLM
//    */
//   async generateAST(query, role, schemaEmbeddingText = "") {
//     const prompt = this.buildPrompt(query, role, schemaEmbeddingText);

//     const response = await this.llm.generateSafe(prompt, {
//       temperature: 0.0,
//       max_new_tokens: 300
//     });

//     if (!response.success) {
//       return {
//         error: "LLM failed to generate pipeline",
//         detail: response.error
//       };
//     }

//     const ast = this.tryParse(response.text);

//     return ast;
//   }
// }

// export default PipelineGenerator;