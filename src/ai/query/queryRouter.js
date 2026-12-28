// // src/ai/query/queryRouter.js

// import IntentClassifier from "../intelligence/intentClassifier.js";
// import EntityExtractor from "../intelligence/entityExtractor.js";
// import PipelineGenerator from "../pipelines/pipelineGenerator.js";
// import GroqClient from "../../llm/groqClient.js";
// import { getVectorStore } from "../../db/vector.js";
// import { MongoClient } from "mongodb";
// import dotenv from "dotenv";
// dotenv.config();

// const client = new MongoClient(process.env.MONGODB_URI);

// export default class QueryRouter {
//   constructor() {
//     this.intentEngine = new IntentClassifier();
//     this.entityEngine = new EntityExtractor();
//     this.pipelineEngine = new PipelineGenerator();
//     this.llm = new GroqClient();
//   }

//   /**
//    * Main method: process user query fully end-to-end.
//    */
//   async process(query) {
//     try {
//       // 1️⃣ Intent Classification
//       const intentResult = await this.intentEngine.classify(query);
//       const intent = intentResult.intent;
//       const confidence = intentResult.confidence;

//       // 2️⃣ Entity Extraction
//       const entities = await this.entityEngine.extract(query);

//       // 3️⃣ Build Mongo Pipeline
//       const pipeline = this.pipelineEngine.build(intent, entities);

//       // 4️⃣ Run Mongo Query
//       const mongoResults = await this.runMongoQuery(pipeline);

//       // 5️⃣ If Mongo returns nothing → use VECTOR SEARCH fallback
//       if (!mongoResults.length) {
//         const vectorResults = await this.runVectorFallback(query);

//         return {
//           source: "vector_fallback",
//           intent,
//           confidence,
//           entities,
//           results: vectorResults
//         };
//       }

//       // 6️⃣ LLM Summary (Optional)
//       const summary = await this.summarizeResults(query, mongoResults);

//       return {
//         source: "mongo",
//         intent,
//         confidence,
//         entities,
//         pipeline,
//         summary,
//         results: mongoResults
//       };

//     } catch (err) {
//       console.error("  queryRouter error:", err);

//       return {
//         error: true,
//         message: err.message
//       };
//     }
//   }

//   // -------------------------------------------------------
//   // Run Mongo pipeline
//   // -------------------------------------------------------
//   async runMongoQuery(pipeline) {
//     await client.connect();
//     const db = client.db(process.env.MONGO_DB_NAME);
//     const col = db.collection(process.env.MONGO_COLLECTION_NAME);

//     const results = await col.aggregate(pipeline).toArray();
//     return results || [];
//   }

//   // -------------------------------------------------------
//   // Vector fallback: semantic search on embeddings
//   // -------------------------------------------------------
//   async runVectorFallback(query) {
//     try {
//       const store = await getVectorStore();
//       const docs = await store.similaritySearch(query, 5);

//       return docs.map((d) => ({
//         id: d.metadata?.candidate_id,
//         score: d.score,
//         text: d.pageContent,
//         full: d.metadata
//       }));
//     } catch (err) {
//       console.error("  vector fallback failed:", err.message);
//       return [];
//     }
//   }

//   // -------------------------------------------------------
//   // Summarize results using Groq LLM
//   // -------------------------------------------------------
//   async summarizeResults(query, results) {
//     if (!results || results.length === 0) return "";

//     const names = results.map((r) => r.name || r.candidate_id).join(", ");

//     const prompt = `
// Summarize search results for query:
// "${query}"

// Candidates found:
// ${names}

// Write a short, clear summary for a recruiter.
// `;

//     const out = await this.llm.generate(prompt, { temperature: 0.2 });
//     return out.text || "";
//   }
// }

// src/ai/query/queryRouter.js

// import IntentClassifier from "../intelligence/intentClassifier.js";
// import EntityExtractor from "../intelligence/entityExtractor.js";
// import PipelineGenerator from "../pipelines/pipelineGenerator.js";
// import Explainer from "../explain/explainer.js";
// import GroqClient from "../../llm/groqClient.js";
// import { getVectorStore } from "../../db/vector.js";
// import { MongoClient } from "mongodb";
// import dotenv from "dotenv";
// dotenv.config();

// const client = new MongoClient(process.env.MONGODB_URI);

// export default class QueryRouter {
//   constructor() {
//     this.intentEngine = new IntentClassifier();
//     this.entityEngine = new EntityExtractor();
//     this.pipelineEngine = new PipelineGenerator();
//     this.llm = new GroqClient();
//     this.explainer = new Explainer();
//   }

//   async process(query) {
//     try {
//       // 1️⃣ CLASSIFY INTENT
//       const { intent, confidence } = await this.intentEngine.classify(query);

//       // SUBJECT OUT OF BOUND
//       if (intent === "subject_out_of_bound") {
//         return {
//           success: false,
//           source: "system",
//           intent,
//           confidence,
//           message:
//             "Your query is unrelated to hiring or candidates. Please ask a recruitment-related question."
//         };
//       }

//       // 2️⃣ ENTITY EXTRACTION
//       const entities = await this.entityEngine.extract(query);

//       // 3️⃣ PIPELINE BUILD
//       const pipeline = this.pipelineEngine.build(intent, entities);

//       // 4️⃣ EXECUTE MONGO SEARCH
//       const mongoResults = await this.runMongoQuery(pipeline);

//       let results = mongoResults;
//       let source = "mongo";

//       // 5️⃣ FALLBACK TO VECTOR SEARCH
//       if (!mongoResults.length) {
//         const vectorResults = await this.runVectorFallback(query);
//         results = vectorResults;
//         source = "vector_fallback";
//       }

//       // 6️⃣ HYBRID RANKING (simple version for now; upgrade later)
//       const { finalRanked, hybridScores } = this.hybridRank(results, source);

//       // 7️⃣ GENERATE EXPLANATION (Step 7)
//       const explanation = await this.explainer.generateExplanation({
//         query,
//         intent,
//         entities,
//         filters: pipeline,
//         ranking: hybridScores
//       });

//       // 8️⃣ CLEAN RESPONSE
//       const cleaned = this.cleanResults(finalRanked, source);

//       return {
//         success: true,
//         source,
//         intent,
//         confidence,
//         entities,
//         count: cleaned.length,
//         explanation,         // 👈 Step 7
//         filters: pipeline,   // for debugging
//         results: cleaned
//       };
//     } catch (err) {
//       console.error("  QueryRouter error:", err);
//       return {
//         success: false,
//         error: err.message
//       };
//     }
//   }

//   async runMongoQuery(pipeline) {
//     await client.connect();
//     const db = client.db(process.env.MONGO_DB_NAME);
//     const col = db.collection(process.env.MONGO_COLLECTION_NAME);
//     return await col.aggregate(pipeline).toArray();
//   }
//   async runVectorFallback(query) {
//     try {
//       const store = await getVectorStore();
//       const docs = await store.similaritySearch(query, 5);

//       return docs.map((d) => ({
//         id: d.metadata?.candidate_id,
//         name: d.metadata?.name,
//         role: d.metadata?.role,
//         location: d.metadata?.location,
//         state: d.metadata?.state,
//         country: d.metadata?.country,
//         score: d.score,
//         semantic_text: d.pageContent
//       }));
//     } catch (err) {
//       console.error("  Vector fallback failed:", err.message);
//       return [];
//     }
//   }

//   // --------------------------------------------------------------------
//   // HYBRID RANKING (Step 6 simplified)
//   // --------------------------------------------------------------------
//   hybridRank(results, source) {
//     if (!Array.isArray(results)) return { finalRanked: [], hybridScores: [] };

//     const scored = results.map((item) => ({
//       ...item,
//       semanticScore: item.score ?? 0,
//       fieldMatches: this.countFieldMatches(item),
//       hybridScore: (item.score ?? 0) + this.countFieldMatches(item) * 0.3
//     }));

//     scored.sort((a, b) => b.hybridScore - a.hybridScore);

//     return {
//       finalRanked: scored,
//       hybridScores: scored
//     };
//   }

//   /**
//    * Helper to calculate field match confidence.
//    */
//   countFieldMatches(item) {
//     let c = 0;
//     if (item.role) c++;
//     if (item.location) c++;
//     if (item.state) c++;
//     if (item.country) c++;
//     return c;
//   }

//   // --------------------------------------------------------------------
//   // CLEAN RESULT FOR FRONTEND
//   // --------------------------------------------------------------------
//   cleanResults(items, sourceType) {
//     if (!Array.isArray(items)) return [];

//     return items.map((item) => ({
//       id: item.candidate_id || item.id || item._id || null,
//       name: item.name || item.Name || null,
//       role: item.role || item.Role_Type || null,
//       location: item.location || null,
//       state: item.state || null,
//       country: item.country || null,
//       score: sourceType === "vector_fallback" ? item.score : undefined
//     }));
//   }
// }

// src/ai/routes/queryRouter.js


// import IntentClassifier from "../intelligence/intentClassifier.js";
// import EntityExtractor from "../intelligence/entityExtractor.js";
// import PipelineGenerator from "../pipelines/pipelineGenerator.js";
// import Explainer from "../explain/explainer.js";
// import GroqClient from "../../llm/groqClient.js";
// import { getVectorStore } from "../../db/vector.js";
// import dotenv from "dotenv";
// dotenv.config();

// export default class QueryRouter {
//   constructor() {
//     this.intentEngine = new IntentClassifier();
//     this.entityEngine = new EntityExtractor();
//     this.pipelineEngine = new PipelineGenerator();
//     this.llm = new GroqClient();
//     this.explainer = new Explainer();

//     this.PINECONE_TOP_K = 10;
//     this.FETCH_K = 50; // fetch more for soft filtering + hybrid ranking
//   }

//   async process(query) {
//     try {
//       // 1️⃣ Intent
//       const { intent, confidence } = await this.intentEngine.classify(query);

//       console.log("this is the intent and confidene==<<",intent,confidence)

//       if (intent === "subject_out_of_bound") {
//         return {
//           success: false,
//           source: "system",
//           intent,
//           confidence,
//           message:
//             "Your query is unrelated to hiring or candidates. Please ask a recruitment-related question."
//         };
//       }

//       // 2️⃣ Entity Extraction
//       const entities = await this.entityEngine.extract(query);

//       console.log("this is the entities==>>",entities)

//       // 3️⃣ Debugging only
//       const pipeline = this.pipelineEngine.build(intent, entities);

//       console.log("this is the entities==>>",pipeline)

//       // 4️⃣ Vector Search (Semantic only)
//       const vectorResults = await this.runVectorSearch(query, entities, {
//         topK: this.PINECONE_TOP_K,
//         fetchK: this.FETCH_K
//       });

//       console.log("this is the vector results",vectorResults)

//       let results = vectorResults;
//       let source = "pinecone_vector";

//       if (!results.length) {
//         results = await this.runVectorFallback(query);
//         source = "vector_fallback";
//       }

//       // 5️⃣ Hybrid Ranking
//       const { finalRanked, hybridScores } = this.hybridRank(results, source);

//       console.log("this si the finalRanked and hybridScore",finalRanked,hybridScores)

//       // 6️⃣ Explanation
//       const explanation = await this.explainer.generateExplanation({
//         query,
//         intent,
//         entities,
//         filters: pipeline,
//         ranking: hybridScores
//       });

//       console.log("this is the explanation",explanation)

//       // 7️⃣ Clean output
//       const cleaned = this.cleanResults(finalRanked, source);

//       return {
//         success: true,
//         source,
//         intent,
//         confidence,
//         entities,
//         count: cleaned.length,
//         explanation,
//         filters: pipeline,
//         results: cleaned
//       };
//     } catch (err) {
//       console.error("  QueryRouter error:", err);
//       return {
//         success: false,
//         error: err.message
//       };
//     }
//   }

//   // --------------------------------------------------------------
//   // PRIMARY VECTOR SEARCH USING PINECONE (semantic only)
//   // --------------------------------------------------------------
// async runVectorSearch(query, entities = {}, opts = {}) {
//   // console.log("this is the entities==>>>",entities)
//   try {
//     const fetchK = opts.fetchK ?? 50;

//     const store = await getVectorStore();

//     // 1️⃣ Create embedding using HF embeddings
//     const embedding = await store.embeddings.embedQuery(query);


//     // 2️⃣ Perform vector similarity search with new API
//     const docs = await store.similaritySearchVectorWithScore(
//       embedding,
//       fetchK
//     );


//     // 3️⃣ Map into unified form
//     const mapped = docs.map(([d, score]) => ({
//       id: d.metadata?.candidate_id ?? d.id ?? null,
//       candidate_id: d.metadata?.candidate_id ?? d.id ?? null,
//       name: d.metadata?.name ?? null,
//       role: d.metadata?.role ?? null,
//       location: d.metadata?.location ?? null,
//       state: d.metadata?.state ?? null,
//       country: d.metadata?.country ?? null,
//       status: d.metadata?.status ?? null,
//       semantic_text: d.metadata?.semantic_text ?? "",
//       text: d.metadata?.semantic_text.toLowerCase() ?? "",
//       score
//     }));

//     // 4️⃣ Soft filter

//     console.log("this is the apply soft filterssss---->>>",this.applySoftFilters(mapped, entities))
//     return this.applySoftFilters(mapped, entities);

//   } catch (err) {
//     console.error("  runVectorSearch failed:", err.message);
//     return [];
//   }
// }


//   // --------------------------------------------------------------
//   // NATURAL LANGUAGE SOFT FILTERS (Fuzzy match)
//   // --------------------------------------------------------------
//   applySoftFilters(results, entities) {
//     return results.filter((item) => {
//       // console.log("this is the item",item)
//       const text = (item.semantic_text || "").toLowerCase();

//       console.log('this is the texttt==>>',text)

//       // LOCATION
//       for (const loc of entities.location || []) {
//         if (!text.includes(loc.toLowerCase())) return false;
//       }

//       // ROLE
//       for (const r of entities.role || []) {
//         if (!text.includes(r.toLowerCase())) return false;
//       }

//       // SKILLS
//       for (const sk of entities.skills || []) {
//         if (!text.includes(sk.toLowerCase())) return false;
//       }

//       // STATE
//       for (const st of entities.state || []) {
//         if (!text.includes(st.toLowerCase())) return false;
//       }

//       // COUNTRY
//       for (const c of entities.country || []) {
//         if (!text.includes(c.toLowerCase())) return false;
//       }

//       // STATUS
//       for (const s of entities.status || []) {
//         if (!text.includes(s.toLowerCase())) return false;
//       }

//       return true;
//     });
//   }

//   // --------------------------------------------------------------
//   // VECTOR FALLBACK
//   // --------------------------------------------------------------
//   async runVectorFallback(query) {
//     const store = await getVectorStore();
//     const docs = await store.similaritySearch(query, 5);

//     return docs.map((d) => ({
//       id: d.metadata?.candidate_id,
//       name: d.metadata?.name,
//       role: d.metadata?.role,
//       location: d.metadata?.location,
//       state: d.metadata?.state,
//       country: d.metadata?.country,
//       score: d.score,
//       semantic_text: d.pageContent
//     }));
//   }

//   // --------------------------------------------------------------
//   // HYBRID RANKING
//   // --------------------------------------------------------------
//   hybridRank(results, source) {
//     const scored = results.map((item) => ({
//       ...item,
//       semanticScore: item.score ?? 0,
//       fieldMatches: this.countFieldMatches(item),
//       hybridScore: (item.score ?? 0) + this.countFieldMatches(item) * 0.3
//     }));

//     scored.sort((a, b) => b.hybridScore - a.hybridScore);
//     return { finalRanked: scored, hybridScores: scored };
//   }

//   countFieldMatches(item) {
//     let c = 0;
//     if (item.role) c++;
//     if (item.location) c++;
//     if (item.state) c++;
//     if (item.country) c++;
//     return c;
//   }

//   cleanResults(items) {
//     return items.map((i) => ({
//       id: i.candidate_id ?? i.id ?? null,
//       name: i.name ?? null,
//       role: i.role ?? null,
//       location: i.location ?? null,
//       state: i.state ?? null,
//       country: i.country ?? null,
//       score: i.score
//     }));
//   }
// }


// new code on 21 nov 2025

// src/ai/query/queryRouter.js

// src/ai/query/queryRouter.js

// import IntentClassifier from "../intelligence/intentClassifier.js";
// import EntityExtractor from "../intelligence/entityExtractor.js";
// import PipelineGenerator from "../pipelines/pipelineGenerator.js";
// import Explainer from "../explain/explainer.js";
// import GroqClient from "../../llm/groqClient.js";
// import { getVectorStore } from "../../db/vector.js";
// import { index as pineconeIndex } from "../../config/pinecone.js";
// import dotenv from "dotenv";
// dotenv.config();

// export default class QueryRouter {
//   constructor() {
//     this.intentEngine = new IntentClassifier();
//     this.entityEngine = new EntityExtractor();
//     this.pipelineEngine = new PipelineGenerator();
//     this.llm = new GroqClient();
//     this.explainer = new Explainer();

//     this.PINECONE_TOP_K = 15;
//     this.FETCH_K = 50;
//   }

//   // ----------------------------------------------------------------
//   // NEARBY LOCATION GROUPS
//   // ----------------------------------------------------------------
//   LOCATION_GROUPS = {
//     delhi: ["delhi", "new delhi", "delhi ncr", "noida", "gurgaon", "gurugram", "faridabad", "ghaziabad"],
//     mumbai: ["mumbai", "thane", "navi mumbai"],
//     bangalore: ["bangalore", "bengaluru"],
//     pune: ["pune"],
//   };

//   // STRICT status synonyms (Option A)
//   STATUS_EQUIVALENT = {
//     hired: ["hired", "joined", "onboarded"]
//   };

//   // ----------------------------------------------------------------
//   // MAIN PROCESS FUNCTION
//   // ----------------------------------------------------------------
//   async process(query) {
//     try {
//       // 1. Intent classification
//       const { intent, confidence } = await this.intentEngine.classify(query);

//       if (intent === "subject_out_of_bound") {
//         return {
//           success: false,
//           intent,
//           confidence,
//           message: "Your query is not related to HR or hiring. Please ask a hiring-related question."
//         };
//       }

//       // 2. Entity extraction
//       const entities = await this.entityEngine.extract(query);

//       // 3. Build normal metadata pipeline (for logs)
//       const pipeline = this.pipelineEngine.build(intent, entities);

//       // 4. Pinecone vector + filter search
//       let results = await this.runVectorSearch(query, entities, {
//         fetchK: this.FETCH_K
//       });
//       let source = "pinecone_vector";

//       // 5. STRICT FILTERING (status strict, location strict)
//       let strictMatches = this.applyStrictFilters(results, entities);

//       // If strict matches exist → finish
//       if (strictMatches.length > 0) {
//         const ranked = this.hybridRank(strictMatches);
//         return await this.finalResponse(query, intent, confidence, entities, pipeline, ranked.finalRanked, source);
//       }

//       // 6. INTELLIGENT LOCATION FALLBACK ONLY (status strict)
//       let fallback = this.applyLocationFallbackStrictStatus(results, entities);

//       if (fallback.length > 0) {
//         source = "intelligent_fallback";
//         const ranked = this.hybridRank(fallback);
//         return await this.finalResponse(query, intent, confidence, entities, pipeline, ranked.finalRanked, source);
//       }

//       // 7. FINAL fallback → return empty (strict status)
//       return {
//         success: true,
//         source: "no_match_strict_status",
//         intent,
//         confidence,
//         entities,
//         count: 0,
//         explanation: "No candidates matched the strict status requirement.",
//         summary: "No candidates were found with status 'hired' or joined/onboarded.",
//         filters: pipeline,
//         results: []
//       };

//     } catch (err) {
//       console.error("  QueryRouter error:", err);
//       return { success: false, error: err.message };
//     }
//   }

//   // ----------------------------------------------------------------
//   // VECTOR SEARCH (Pinecone)
//   // ----------------------------------------------------------------
//   async runVectorSearch(query, entities = {}, opts = {}) {
//     try {
//       const fetchK = opts.fetchK ?? 50;
//       const store = await getVectorStore();

//       const embedding = await store.embeddings.embedQuery(query);

//       // Metadata filter
//       const filter = this.pipelineEngine.buildMetadataFilter(entities);
//       const hasFilter = filter && Object.keys(filter).length > 0;

//       let docs = [];

//       if (hasFilter) {
//         const resp = await pineconeIndex.query({
//           vector: embedding,
//           topK: fetchK,
//           includeMetadata: true,
//           includeValues: false,
//           filter
//         });

//         if (resp.matches?.length) {
//           docs = resp.matches.map(m => [
//             { id: m.id, metadata: m.metadata || {}, pageContent: m.metadata?.semantic_text || "" },
//             m.score
//           ]);
//         }
//       }

//       if (!docs.length) {
//         docs = await store.similaritySearchVectorWithScore(embedding, fetchK);
//       }

//       return docs.map(([d, score]) => {
//         const md = d.metadata;
//         return {
//           id: md.candidate_id,
//           candidate_id: md.candidate_id,
//           name: md.name,
//           role: md.role,
//           location: md.location_norm,
//           state: md.state_norm,
//           country: md.country_norm,
//           status: md.status,
//           skills: md.skills,
//           semantic_text: md.semantic_text,
//           score
//         };
//       });

//     } catch (err) {
//       console.error("  runVectorSearch:", err);
//       return [];
//     }
//   }

//   // ----------------------------------------------------------------
//   // STRICT FILTERS (skills, location, status)
//   // ----------------------------------------------------------------
//   applyStrictFilters(results, entities) {
//     const skills = entities.skills?.map(s => s.toLowerCase()) || [];
//     const loc = entities.location || [];
//     const status = entities.status?.[0]?.toLowerCase();

//     return results.filter(c => {
//       const text = (c.semantic_text || "").toLowerCase();
//       const locMeta = (c.location || "").toLowerCase();
//       const statusMeta = (c.status || "").toLowerCase();

//       // Skills strict
//       for (const sk of skills) {
//         if (!text.includes(sk)) return false;
//       }

//       // Location strict
//       for (const l of loc) {
//         const term = l.toLowerCase();
//         if (!text.includes(term) && !locMeta.includes(term)) return false;
//       }

//       // STATUS STRICT (option A)
//       if (status) {
//         const allowed = this.STATUS_EQUIVALENT[status] || [status];
//         if (!allowed.includes(statusMeta)) return false;
//       }

//       return true;
//     });
//   }

//   // ----------------------------------------------------------------
//   // LOCATION FALLBACK (status still strict)
//   // ----------------------------------------------------------------
//   applyLocationFallbackStrictStatus(results, entities) {
//     const loc = entities.location?.[0]?.toLowerCase();
//     const status = entities.status?.[0]?.toLowerCase();

//     return results.filter(c => {
//       const locMeta = (c.location || "").toLowerCase();
//       const statusMeta = (c.status || "").toLowerCase();

//       // status strict
//       if (status) {
//         const allowed = this.STATUS_EQUIVALENT[status] || [status];
//         if (!allowed.includes(statusMeta)) return false;
//       }

//       // location fallback only
//       if (loc && this.LOCATION_GROUPS[loc]) {
//         return this.LOCATION_GROUPS[loc].includes(locMeta);
//       }

//       return false;
//     });
//   }

//   // ----------------------------------------------------------------
//   // RANKING
//   // ----------------------------------------------------------------
//   hybridRank(results) {
//     const scored = results.map(r => ({
//       ...r,
//       hybridScore: (r.score || 0) + 0.2
//     }));
//     scored.sort((a, b) => b.hybridScore - a.hybridScore);
//     return { finalRanked: scored, hybridScores: scored };
//   }

//   // ----------------------------------------------------------------
//   // FINAL RESPONSE BUILDER
//   // ----------------------------------------------------------------
//   async finalResponse(query, intent, confidence, entities, pipeline, results, source) {
//     const explanation = await this.explainer.generateExplanation({
//       query,
//       intent,
//       entities,
//       filters: pipeline,
//       ranking: results
//     });

//     const summary = await this.generateSummary(query, results, source, entities);

//     const cleaned = results.map(r => ({
//       id: r.candidate_id,
//       name: r.name,
//       role: r.role,
//       location: r.location,
//       state: r.state,
//       country: r.country,
//       status: r.status,
//       score: r.score
//     }));

//     return {
//       success: true,
//       source,
//       intent,
//       confidence,
//       entities,
//       count: cleaned.length,
//       explanation,
//       summary,
//       filters: pipeline,
//       results: cleaned
//     };
//   }

//   // ----------------------------------------------------------------
//   // SUMMARY
//   // ----------------------------------------------------------------
//   async generateSummary(query, results, source, entities) {
//     if (!results.length) {
//       return `No candidates matched your strict filters.`;
//     }

//     if (source === "intelligent_fallback") {
//       return `No exact matches found, but here are candidates near your requested location who match the strict status filter.`;
//     }

//     const p = `
// Create a short summary (2-3 sentences) for these results.

// Query: "${query}"
// Entities: ${JSON.stringify(entities)}
// Source: ${source}

// Candidates:
// ${results.slice(0, 5).map(c => `- ${c.name} (${c.location}, status: ${c.status})`).join("\n")}
//     `.trim();

//     const resp = await this.llm.generate(p, { temperature: 0.2 });
//     return resp.text?.trim() || "";
//   }
// }

// 26 nov 2025

// src/intelligence/queryRouter.js

// import IntentClassifier from "../intelligence/intentClassifier.js";
// import EntityExtractor from "../intelligence/entityExtractor.js";
// import PipelineGenerator from "../pipelines/pipelineGenerator.js";
// import Explainer from "../explain/explainer.js";
// import GroqClient from "../../llm/groqClient.js";
// import { getVectorStore } from "../../db/vector.js";
// import { index as pineconeIndex } from "../../config/pinecone.js";

// export default class QueryRouter {
//   constructor() {
//     this.intentEngine = new IntentClassifier();
//     this.entityEngine = new EntityExtractor();
//     this.pipelineEngine = new PipelineGenerator();
//     this.llm = new GroqClient();
//     this.explainer = new Explainer();

//     this.PINECONE_TOP_K = 15;
//     this.FETCH_K = 50;

//     this.LOCATION_GROUPS = {
//       delhi: ["delhi", "new delhi", "delhi ncr", "noida", "gurgaon", "gurugram", "faridabad", "ghaziabad"],
//       mumbai: ["mumbai", "thane", "navi mumbai"],
//       bangalore: ["bangalore", "bengaluru"],
//       pune: ["pune"],
//     };

//     this.STATUS_EQUIVALENT = {
//       hired: ["hired", "joined", "onboarded"],
//     };
//   }

//   // ---------------- MAIN PROCESS ----------------
//   async process(query) {
//     try {
//       const { intent, confidence } = await this.intentEngine.classify(query);
//       const entities = await this.entityEngine.extract(query);
//       const pipeline = this.pipelineEngine.build(intent, entities);

//       let results = await this.runVectorSearch(query, entities);
//       let source = "pinecone_vector";

//       let strictMatches = this.applyStrictFilters(results, entities);
//       if (strictMatches.length) {
//         const ranked = this.hybridRank(strictMatches);
//         return await this.finalResponse(query, intent, confidence, entities, pipeline, ranked.finalRanked, source);
//       }

//       let fallback = this.applyLocationFallbackStrictStatus(results, entities);
//       if (fallback.length) {
//         const ranked = this.hybridRank(fallback);
//         return await this.finalResponse(query, intent, confidence, entities, pipeline, ranked.finalRanked, "intelligent_fallback");
//       }

//       return {
//         success: true,
//         source: "no_match_strict_status",
//         intent,
//         confidence,
//         entities,
//         count: 0,
//         explanation: "No candidates match your strict filters.",
//         summary: "No strict match found.",
//         filters: pipeline,
//         results: []
//       };

//     } catch (err) {
//       console.error("  QueryRouter error:", err);
//       return { success: false, error: err.message };
//     }
//   }

//   // ---------------- VECTOR SEARCH ----------------
//   async runVectorSearch(query, entities = {}) {
//     try {
//       const store = await getVectorStore();
//       const embedding = await store.embeddings.embedQuery(query);

//       const filter = this.pipelineEngine.buildMetadataFilter(entities);
//       let docs = [];

//       if (Object.keys(filter).length) {
//         const resp = await pineconeIndex.query({
//           vector: embedding,
//           topK: this.FETCH_K,
//           includeMetadata: true,
//           filter,
//         });

//         if (resp.matches?.length) {
//           docs = resp.matches.map((m) => [
//             {
//               id: m.id,
//               metadata: m.metadata,
//               pageContent: m.metadata?.semantic_text || "",
//             },
//             m.score,
//           ]);
//         }
//       }

//       if (!docs.length) {
//         docs = await store.similaritySearchVectorWithScore(embedding, this.FETCH_K);
//       }

//       return docs.map(([d, score]) => {
//         const md = d.metadata;
//         return {
//           id: d.id,
//           name: md.candidate_name,
//           role: md.job_title,
//           location: md.current_location,
//           status: md.current_stage,
//           skills: md.skills,
//           previous_company: md.previous_company,
//           school_college: md.school_college,
//           experience: md.experience,
//           semantic_text: md.semantic_text || "",
//           score,
//         };
//       });
//     } catch (err) {
//       console.error("  runVectorSearch:", err);
//       return [];
//     }
//   }

//   // ---------------- STRICT FILTERS ----------------
//   applyStrictFilters(results, entities) {
//     const skills = entities.skills || [];
//     const loc = entities.location || [];
//     const status = entities.status?.[0];

//     return results.filter((c) => {
//       const text = c.semantic_text.toLowerCase();
//       const locMeta = (c.location || "").toLowerCase();
//       const statusMeta = (c.status || "").toLowerCase();

//       for (const sk of skills) if (!text.includes(sk)) return false;
//       for (const l of loc) if (!text.includes(l) && !locMeta.includes(l)) return false;

//       if (status) {
//         const allowed = this.STATUS_EQUIVALENT[status] || [status];
//         if (!allowed.includes(statusMeta)) return false;
//       }

//       return true;
//     });
//   }

//   // ---------------- LOCATION FALLBACK ----------------
//   applyLocationFallbackStrictStatus(results, entities) {
//     const loc = entities.location?.[0];
//     const status = entities.status?.[0];

//     return results.filter((c) => {
//       const locMeta = (c.location || "").toLowerCase();
//       const statusMeta = (c.status || "").toLowerCase();

//       if (status) {
//         const allowed = this.STATUS_EQUIVALENT[status] || [status];
//         if (!allowed.includes(statusMeta)) return false;
//       }

//       if (loc && this.LOCATION_GROUPS[loc]) {
//         return this.LOCATION_GROUPS[loc].includes(locMeta);
//       }

//       return false;
//     });
//   }

//   // ---------------- RANKING ----------------
//   hybridRank(results) {
//     const scored = results.map((r) => ({
//       ...r,
//       hybridScore: (r.score || 0) + 0.2,
//     }));

//     scored.sort((a, b) => b.hybridScore - a.hybridScore);
//     return { finalRanked: scored };
//   }

//   // ---------------- FINAL RESPONSE ----------------
//   async finalResponse(query, intent, confidence, entities, pipeline, results, source) {
//     const explanation = await this.explainer.generateExplanation({
//       query, intent, entities, filters: pipeline, ranking: results,
//     });

//     const summary = await this.generateSummary(query, results, source, entities);

//     const cleaned = results.map((r) => ({
//       id: r.id,
//       name: r.name,
//       role: r.role,
//       location: r.location,
//       status: r.status,
//       score: r.score,
//     }));

//     return {
//       success: true,
//       source,
//       intent,
//       confidence,
//       entities,
//       count: cleaned.length,
//       explanation,
//       summary,
//       filters: pipeline,
//       results: cleaned,
//     };
//   }

//   // ---------------- SUMMARY ----------------
//   async generateSummary(query, results, source, entities) {
//     if (!results.length) return `No candidates matched your strict filters.`;

//     const p = `
// Create a short summary (2-3 sentences) about these results.
// Query: "${query}"
// Entities: ${JSON.stringify(entities)}
// Source: ${source}
// Top Candidates:
// ${results.slice(0, 5).map((c) => `- ${c.name} (${c.role}, ${c.location})`).join("\n")}
//     `.trim();

//     const resp = await this.llm.generate(p, { temperature: 0.2 });
//     return resp.text?.trim() || "";
//   }
// }

// 27 nov 2025

// import IntentClassifier from "../intelligence/intentClassifier.js";
// import EntityExtractor from "../intelligence/entityExtractor.js";
// import PipelineGenerator from "../pipelines/pipelineGenerator.js";
// import Explainer from "../explain/explainer.js";
// import GroqClient from "../../llm/groqClient.js";
// import { getVectorStore } from "../../db/vector.js";
// import { index as pineconeIndex } from "../../config/pinecone.js";

// export default class QueryRouter {
//   constructor() {
//     this.intentEngine = new IntentClassifier();
//     this.entityEngine = new EntityExtractor();
//     this.pipelineEngine = new PipelineGenerator();
//     this.llm = new GroqClient();
//     this.explainer = new Explainer();

//     this.PINECONE_TOP_K = 50;
//     this.FETCH_K = 50;
//   }

//   // =======================
//   // MAIN PROCESS
//   // =======================
//   async process(query) {
//     try {
//       const { intent, confidence } = await this.intentEngine.classify(query);
//       const entities = await this.entityEngine.extract(query);

//       // ================================================
//       // DETECT AND / OR BASED ON USER QUERY
//       // ================================================
//       const operator = this.pipelineEngine.detectOperator(query);

//       // --------------------------------------------
//       // STRICT NAME SEARCH OVERRIDE
//       // --------------------------------------------
//       if (entities.person_name?.length > 0) {
//         return await this.nameSearch(entities.person_name[0]);
//       }

//       // Build Mongo-like pipeline
//       const pipeline = this.pipelineEngine.build(intent, entities, operator);

//       // Pinecone search
//       let results = await this.runVectorSearch(query, entities, operator);
//       let source = "pinecone_vector";

//       // STRICT AND FILTERING after vector search
//       let strictMatches = this.applyStrictFilters(results, entities);

//       // AND logic applies only when operator = AND
//       const finalSet =
//         operator === "AND" && strictMatches.length > 0
//           ? strictMatches
//           : results;

//       const ranked = this.hybridRank(finalSet);

//       return await this.finalResponse(
//         query,
//         intent,
//         confidence,
//         entities,
//         pipeline,
//         ranked.finalRanked,
//         source
//       );

//     } catch (err) {
//       console.error("  QueryRouter error:", err);
//       return { success: false, error: err.message };
//     }
//   }

//   // =======================================
//   // NAME SEARCH
//   // =======================================
//   async nameSearch(nameToken) {
//     const name = nameToken.toLowerCase();

//     const resp = await pineconeIndex.query({
//       vector: Array(384).fill(0),
//       topK: 400,
//       includeMetadata: true,
//       includeValues: false
//     });

//     const matches = resp.matches || [];

//     const filtered = matches.filter(m => {
//       const raw = m.metadata?.candidate_name || "";
//       const first = raw.split(" ")[0].trim().toLowerCase();
//       return first === name;
//     });

//     const results = filtered.map(m => ({
//       id: m.id,
//       name: m.metadata?.candidate_name,
//       role: m.metadata?.job_title,
//       location: m.metadata?.current_location,
//       status: m.metadata?.current_stage,
//       score: m.score
//     }));

//     return {
//       success: true,
//       source: "strict_name_match",
//       intent: "search_by_name",
//       confidence: 1,
//       entities: { person_name: [name] },
//       count: results.length,
//       results
//     };
//   }

//   // =======================================
//   // VECTOR SEARCH (Pinecone-safe)
//   // =======================================
//   async runVectorSearch(query, entities = {}, operator = "AND") {
//     try {
//       const store = await getVectorStore();
//       const embedding = await store.embeddings.embedQuery(query);

//       const filter = this.pipelineEngine.buildMetadataFilter(entities, operator);
//       let docs = [];

//       if (Object.keys(filter).length > 0) {
//         const resp = await pineconeIndex.query({
//           vector: embedding,
//           topK: this.FETCH_K,
//           includeMetadata: true,
//           filter
//         });

//         if (resp.matches?.length) {
//           docs = resp.matches.map(m => [
//             {
//               id: m.id,
//               metadata: m.metadata,
//               pageContent: m.metadata?.semantic_text || ""
//             },
//             m.score
//           ]);
//         }
//       }

//       if (!docs.length) {
//         docs = await store.similaritySearchVectorWithScore(
//           embedding,
//           this.FETCH_K
//         );
//       }

//       return docs.map(([d, score]) => {
//         const md = d.metadata;
//         return {
//           id: d.id,
//           name: md.candidate_name,
//           role: md.job_title,
//           location: md.current_location,
//           status: md.current_stage,
//           skills: md.skills,
//           semantic_text: md.semantic_text,
//           score
//         };
//       });
//     } catch (err) {
//       console.error("  runVectorSearch:", err);
//       return [];
//     }
//   }

//   // =======================================
//   // STRICT AND MATCHING
//   // =======================================
//   applyStrictFilters(results, entities) {
//     const skills = (entities.skills || []).map(s => s.toLowerCase());

//     return results.filter(c => {
//       const candidateSkills = (c.skills || []).map(s => s.toLowerCase());

//       if (skills.length > 0) {
//         const hasAllSkills = skills.every(sk =>
//           candidateSkills.some(cs => cs.includes(sk))
//         );
//         if (!hasAllSkills) return false;
//       }

//       return true;
//     });
//   }

//   hybridRank(results) {
//     const scored = results.map(r => ({
//       ...r,
//       hybridScore: (r.score || 0) + 0.2
//     }));

//     scored.sort((a, b) => b.hybridScore - a.hybridScore);
//     return { finalRanked: scored };
//   }

//   async finalResponse(
//     query,
//     intent,
//     confidence,
//     entities,
//     pipeline,
//     results,
//     source
//   ) {
//     return {
//       success: true,
//       source,
//       intent,
//       confidence,
//       entities,
//       count: results.length,
//       filters: pipeline,
//       results
//     };
//   }
// }


//hariom code today
// import IntentClassifier from "../intelligence/intentClassifier.js";
// import EntityExtractor from "../intelligence/entityExtractor.js";
// import PipelineGenerator from "../pipelines/pipelineGenerator.js";
// import Explainer from "../explain/explainer.js";
// import GroqClient from "../../llm/groqClient.js";
// import { getVectorStore } from "../../db/vector.js";
// import { index as pineconeIndex } from "../../config/pinecone.js";

// export default class QueryRouter {
//   constructor() {
//     this.intentEngine = new IntentClassifier();
//     this.entityEngine = new EntityExtractor();
//     this.pipelineEngine = new PipelineGenerator();
//     this.llm = new GroqClient();
//     this.explainer = new Explainer();

//     this.PINECONE_TOP_K = 500;
//     this.FETCH_K = 500;
//   }

//   normalizePhone(raw) {
//     if (!raw) return "";
//     const digits = (raw + "").replace(/\D+/g, "");
//     if (digits.length < 10) return "";
//     const last10 = digits.slice(-10);
//     return "+91" + last10;
//   }

//   // =======================
//   // MAIN PROCESS
//   // =======================
//   async process(query) {
//     try {
//       const { intent, confidence } = await this.intentEngine.classify(query);
//       const entities = await this.entityEngine.extract(query);

//       // ⭐ Detect AND / OR operator
//       const operator = this.pipelineEngine.detectOperator(query);
//       entities.operator = operator;

//       // ============= HARD OVERRIDES: EMAIL → NAME → PHONE =============
//       if (entities.email?.length > 0) {
//         return await this.emailSearch(entities.email[0]);
//       }

//       if (entities.person_name?.length > 0) {
//         const pn = entities.person_name[0];
//         if (pn.includes("@")) return await this.emailSearch(pn);
//         return await this.nameSearch(pn);
//       }

//       if (entities.phone?.length > 0) {
//         return await this.phoneSearch(entities.phone[0]);
//       }

//       // ================= NORMAL VECTOR FLOW =================
//       const pipeline = this.pipelineEngine.build(intent, entities, operator);

//       let results = await this.runVectorSearch(query, entities, operator);
//       let source = "pinecone_vector";

//       let strictMatches = this.applyStrictFilters(results, entities);
//       if (strictMatches.length > 0) {
//         const ranked = this.hybridRank(strictMatches);
//         return await this.finalResponse(
//           query, intent, confidence, entities, pipeline, ranked.finalRanked, source
//         );
//       }

// // ⭐ Fallback should run ONLY when location is present
// if (entities.location?.length > 0) {
//   const fallback = this.applyLocationFallbackStrictStatus(results, entities);
//   if (fallback.length > 0) {
//     const ranked = this.hybridRank(fallback);
//     return await this.finalResponse(
//       query,
//       intent,
//       confidence,
//       entities,
//       pipeline,
//       ranked.finalRanked,
//       "intelligent_fallback"
//     );
//   }
// }

// // ⭐ If skills AND gives no results → return empty
// return {
//   success: true,
//   source: "no_match_strict",
//   intent,
//   confidence,
//   entities,
//   count: 0,
//   explanation: "No candidates matched the strict skill filters.",
//   summary: "No candidates found.",
//   filters: pipeline,
//   results: []
// };

//     } catch (err) {
//       console.error("  QueryRouter error:", err);
//       return { success: false, error: err.message };
//     }
//   }

//   // =======================================
//   // NAME SEARCH
//   // =======================================
//   async nameSearch(nameToken) {
//     const normalize = s => (s || "").replace(/\s+/g, " ").trim().toLowerCase();
//     const query = normalize(nameToken);

//     const resp = await pineconeIndex.query({
//       vector: Array(384).fill(0),
//       topK: 400,
//       includeMetadata: true,
//       includeValues: false
//     });

//     const matches = resp.matches || [];
//     const mapMatches = arr =>
//       arr.map(m => ({
//         id: m.id,
//         name: m.metadata?.candidate_name,
//         role: m.metadata?.job_title,
//         location: m.metadata?.current_location,
//         status: m.metadata?.current_stage,
//         score: m.score
//       }));

//     const exact = matches.filter(m => normalize(m.metadata?.candidate_name) === query);
//     if (exact.length > 0) {
//       const results = mapMatches(exact);
//       return {
//         success: true,
//         source: "strict_full_name_match",
//         intent: "search_by_name",
//         confidence: 1,
//         entities: { person_name: [query] },
//         count: results.length,
//         results
//       };
//     }

//     const tokens = query.split(" ").filter(Boolean);
//     if (tokens.length > 1) {
//       const tokenMatches = matches.filter(m =>
//         tokens.every(t => normalize(m.metadata?.candidate_name).includes(t))
//       );

//       if (tokenMatches.length > 0) {
//         const results = mapMatches(tokenMatches);
//         return {
//           success: true,
//           source: "strict_partial_name_match",
//           intent: "search_by_name",
//           confidence: 1,
//           entities: { person_name: [query] },
//           count: results.length,
//           results
//         };
//       }
//     }

//     const firstName = tokens[0] || query;
//     const firstMatches = matches.filter(m => {
//       const raw = m.metadata?.candidate_name || "";
//       const first = normalize(raw).split(" ")[0] || "";
//       return first === firstName;
//     });

//     const results = mapMatches(firstMatches);
//     return {
//       success: true,
//       source: "strict_first_name_match",
//       intent: "search_by_name",
//       confidence: 1,
//       entities: { person_name: [query] },
//       count: results.length,
//       results
//     };
//   }

//   // =======================================
//   // EMAIL SEARCH
//   // =======================================
//   async emailSearch(email) {
//     const query = (email || "").toLowerCase().trim();

//     try {
//       const resp = await pineconeIndex.query({
//         vector: Array(384).fill(0),
//         topK: 10,
//         includeMetadata: true,
//         includeValues: false,
//         filter: { email: query }
//       });

//       const matches = resp.matches || [];

//       if (matches.length > 0) {
//         const results = matches.map(m => ({
//           id: m.id,
//           name: m.metadata?.candidate_name,
//           role: m.metadata?.job_title,
//           location: m.metadata?.current_location,
//           status: m.metadata?.current_stage,
//           email: m.metadata?.email,
//           score: m.score
//         }));

//         return {
//           success: true,
//           source: "strict_email_match",
//           intent: "search_by_email",
//           confidence: 1,
//           entities: { email: query },
//           count: results.length,
//           results
//         };
//       }
//     } catch (err) {
//       console.warn("emailSearch filter failed:", err.message);
//     }

//     const resp = await pineconeIndex.query({
//       vector: Array(384).fill(0),
//       topK: 400,
//       includeMetadata: true
//     });

//     const matches = resp.matches || [];
//     const filtered = matches.filter(
//       m => (m.metadata?.email || "").toLowerCase().trim() === query
//     );

//     const results = filtered.map(m => ({
//       id: m.id,
//       name: m.metadata?.candidate_name,
//       role: m.metadata?.job_title,
//       location: m.metadata?.current_location,
//       status: m.metadata?.current_stage,
//       email: m.metadata?.email,
//       score: m.score
//     }));

//     return {
//       success: true,
//       source: "strict_email_match_scan",
//       intent: "search_by_email",
//       confidence: 1,
//       entities: { email: query },
//       count: results.length,
//       results
//     };
//   }

//   // =======================================
//   // PHONE SEARCH
//   // =======================================
//   async phoneSearch(phone) {
//     const normalizedQuery = this.normalizePhone(phone);
//     if (!normalizedQuery) {
//       return {
//         success: true,
//         source: "strict_phone_match_scan",
//         intent: "search_by_phone",
//         confidence: 1,
//         entities: { phone },
//         count: 0,
//         results: []
//       };
//     }

//     try {
//       const resp = await pineconeIndex.query({
//         vector: Array(384).fill(0),
//         topK: 10,
//         includeMetadata: true,
//         includeValues: false,
//         filter: { phone: normalizedQuery }
//       });

//       const matches = resp.matches || [];
//       if (matches.length > 0) {
//         const results = matches.map(m => ({
//           id: m.id,
//           name: m.metadata?.candidate_name,
//           role: m.metadata?.job_title,
//           location: m.metadata?.current_location,
//           status: m.metadata?.current_stage,
//           phone: m.metadata?.phone,
//           score: m.score
//         }));

//         return {
//           success: true,
//           source: "strict_phone_match",
//           intent: "search_by_phone",
//           confidence: 1,
//           entities: { phone: normalizedQuery },
//           count: results.length,
//           results
//         };
//       }
//     } catch (err) {
//       console.warn("phoneSearch filter failed:", err.message);
//     }

//     try {
//       const resp = await pineconeIndex.query({
//         vector: Array(384).fill(0),
//         topK: 400,
//         includeMetadata: true,
//         includeValues: false
//       });

//       const matches = resp.matches || [];
//       const filtered = matches.filter(m =>
//         this.normalizePhone(m.metadata?.phone || "") === normalizedQuery
//       );

//       const results = filtered.map(m => ({
//         id: m.id,
//         name: m.metadata?.candidate_name,
//         role: m.metadata?.job_title,
//         location: m.metadata?.current_location,
//         status: m.metadata?.current_stage,
//         phone: m.metadata?.phone,
//         score: m.score
//       }));

//       return {
//         success: true,
//         source: "strict_phone_match_scan",
//         intent: "search_by_phone",
//         confidence: 1,
//         entities: { phone: normalizedQuery },
//         count: results.length,
//         results
//       };
//     } catch (err) {
//       return { success: false, error: err.message };
//     }
//   }

//   // =======================================
//   // VECTOR SEARCH
//   // =======================================
//   async runVectorSearch(query, entities, operator) {
//     try {
//       const store = await getVectorStore();
//       const embedding = await store.embeddings.embedQuery(query);

//       let filter = this.pipelineEngine.buildMetadataFilter(entities, operator);

//       let docs = [];

//       if (Object.keys(filter).length > 0) {
//         const resp = await pineconeIndex.query({
//           vector: embedding,
//           topK: this.FETCH_K,
//           includeMetadata: true,
//           filter
//         });

//         if (resp.matches?.length) {
//           docs = resp.matches.map(m => [
//             {
//               id: m.id,
//               metadata: m.metadata,
//               pageContent: m.metadata?.semantic_text || ""
//             },
//             m.score
//           ]);
//         }
//       }

//       if (!docs.length) {
//         docs = await store.similaritySearchVectorWithScore(
//           embedding,
//           this.FETCH_K
//         );
//       }

//       return docs.map(([d, score]) => {
//         const md = d.metadata;
//         return {
//           id: d.id,
//           name: md.candidate_name,
//           role: md.job_title,
//           location: md.current_location,
//           status: md.current_stage,
//           skills: md.skills,
//           semantic_text: md.semantic_text,
//           score
//         };
//       });

//     } catch (err) {
//       console.error("  runVectorSearch:", err);
//       return [];
//     }
//   }

//   // =======================================
//   // STRICT SKILL + LOCATION + STATUS
//   // =======================================
// // =======================================
// // STRICT SKILL + LOCATION + STATUS
// // =======================================
// applyStrictFilters(results, entities) {
//   const operator = (entities.operator || "AND").toUpperCase();

//   // incoming entities normalized earlier: ensure lowercase
//   const skills = (entities.skills || []).map(s => (s || "").toLowerCase().trim());
//   const loc = (entities.location || []).map(l => (l || "").toLowerCase().trim());
//   const status = (entities.status || [])[0]?.toLowerCase();

//   // Helper: normalize candidate skill strings into stable tokens
//   // - keep a-z, 0-9 and plus sign (+) (so "c++" stays "c++")
//   // - replace other chars with spaces, collapse multi-space
//   const normalize = str =>
//     (str || "")
//       .toLowerCase()
//       .replace(/[^a-z0-9+]/g, " ")
//       .replace(/\s+/g, " ")
//       .trim();

//   return results.filter(c => {
//     const candidateSkillsRaw = c.skills || [];
//     const candidateSkills = candidateSkillsRaw
//       .map(s => (typeof s === "string" ? normalize(s) : ""))
//       .filter(Boolean); // e.g. ["core java", "javascript", "c++"]

//     const locMetaRaw = (c.location || "").toLowerCase();
//     const locMeta = locMetaRaw.replace(/[^a-z\s]/g, ""); // "lucknow, up" -> "lucknow up"
//     const statusMeta = (c.status || "").toLowerCase();

//     // ---------- SKILLS ----------
//     if (skills.length > 0) {
//       // Normalize query skills the same way (so "Core Java" -> "core java")
//       const querySkills = skills.map(s => normalize(s));

//       const candidateHasToken = (querySkill) => {
//         // for a single querySkill, consider it matched if:
//         // 1) there's an exact phrase match (candidate token === querySkill)
//         // 2) OR any candidate token split contains the querySkill as a token
//         // Example: candidate token "core java" -> ["core","java"] includes "java"
//         return candidateSkills.some(csToken => {
//           if (csToken === querySkill) return true;
//           const csTokens = csToken.split(" ").filter(Boolean);
//           if (csTokens.includes(querySkill)) return true;
//           return false;
//         });
//       };

//       if (operator === "OR") {
//         // at least one query skill must match
//         const hasAny = querySkills.some(qs => candidateHasToken(qs));
//         if (!hasAny) return false;
//       } else {
//         // AND (default) -> every query skill must match
//         const hasAll = querySkills.every(qs => candidateHasToken(qs));
//         if (!hasAll) return false;
//       }
//     }

//     // ---------- LOCATION ----------
//     if (loc.length > 0) {
//       // require all requested locations to be present (keep original behavior)
//       const hasLocation = loc.every(l => {
//         const lnorm = l.toLowerCase();
//         return locMeta.includes(lnorm) || locMetaRaw.includes(lnorm);
//       });
//       if (!hasLocation) return false;
//     }

//     // ---------- STATUS ----------
//     if (status && status !== statusMeta) return false;

//     return true;
//   });
// }


//   // applyLocationFallbackStrictStatus(results, entities) {
//   //   const loc = entities.location?.[0];
//   //   const status = entities.status?.[0];

//   //   return results.filter(c => {
//   //     const locMeta = (c.location || "").toLowerCase();
//   //     const statusMeta = (c.status || "").toLowerCase();

//   //     if (status && status !== statusMeta) return false;
//   //     if (loc) return locMeta.includes(loc);

//   //     return true;
//   //   });
//   // }

//   // old

//   applyLocationFallbackStrictStatus(results, entities) {
//   const loc = entities.location?.[0] || null;
//   const status = entities.status?.[0] || null;

//   //   If a skill/role/tool/etc is present → do NOT use fallback at all
//   const hasNonLocationEntities =
//     (entities.skills && entities.skills.length > 0) ||
//     (entities.role && entities.role.length > 0) ||
//     (entities.tools && entities.tools.length > 0) ||
//     (entities.tech_keywords && entities.tech_keywords.length > 0) ||
//     (entities.state && entities.state.length > 0) ||
//     (entities.country && entities.country.length > 0);

//   if (hasNonLocationEntities) {
//     // strict: fallback is ONLY for location
//     return [];
//   }

//   // If no location provided → return empty for strict fallback
//   if (!loc) {
//     return [];
//   }

//   return results.filter((c) => {
//     const locMeta = (c.location || "").toLowerCase();
//     const statusMeta = (c.status || "").toLowerCase();

//     // strict match on status if provided
//     if (status && statusMeta !== status.toLowerCase()) return false;

//     // strict location contains match
//     return locMeta.includes(loc.toLowerCase());
//   });
// }

//   hybridRank(results) {
//     const scored = results.map(r => ({
//       ...r,
//       hybridScore: (r.score || 0) + 0.2
//     }));

//     scored.sort((a, b) => b.hybridScore - a.hybridScore);

//     return { finalRanked: scored };
//   }

//   async finalResponse(
//     query,
//     intent,
//     confidence,
//     entities,
//     pipeline,
//     results,
//     source
//   ) {
//     const explanation = await this.explainer.generateExplanation({
//       query,
//       intent,
//       entities,
//       filters: pipeline,
//       ranking: results
//     });

//     const summary = await this.generateSummary(
//       query,
//       results,
//       source,
//       entities
//     );

//     return {
//       success: true,
//       source,
//       intent,
//       confidence,
//       entities,
//       count: results.length,
//       explanation,
//       summary,
//       filters: pipeline,
//       results
//     };
//   }

//   async generateSummary(query, results, source) {
//     if (!results.length) return "No candidates matched.";
//     return `Top results for "${query}" based on ${source}.`;
//   }
// }

// hariom 28

import IntentClassifier from "../intelligence/intentClassifier.js";
import EntityExtractor from "../intelligence/entityExtractor.js";
import PipelineGenerator from "../pipelines/pipelineGenerator.js";
import Explainer from "../explain/explainer.js";
import GroqClient from "../../llm/groqClient.js";
import { getVectorStore } from "../../db/vector.js";
import { index as pineconeIndex } from "../../config/pinecone.js";
 
export default class QueryRouter {
  constructor() {
    this.intentEngine = new IntentClassifier();
    this.entityEngine = new EntityExtractor();
    this.pipelineEngine = new PipelineGenerator();
    this.llm = new GroqClient();
    this.explainer = new Explainer();
 
    this.PINECONE_TOP_K = 500;
    this.FETCH_K = 500;
  }
 
  normalizePhone(raw) {
    if (!raw) return "";
    const digits = (raw + "").replace(/\D+/g, "");
    if (digits.length < 10) return "";
    const last10 = digits.slice(-10);
    return "+91" + last10;
  }
 
  // =======================
  // MAIN PROCESS
  // =======================
  async process(query) {
    try {
      const { intent, confidence } = await this.intentEngine.classify(query);
      const entities = await this.entityEngine.extract(query);
 
      // ⭐ Detect AND / OR operator
      const operator = this.pipelineEngine.detectOperator(query);
      entities.operator = operator;
 
      // ============= HARD OVERRIDES: EMAIL → NAME → PHONE =============
      if (entities.email?.length > 0) {
        return await this.emailSearch(entities.email[0]);
      }
 
// Only run strict name search when query is ONLY name
const hasSkills = entities.skills && entities.skills.length > 0;
const hasRole = entities.role && entities.role.length > 0;
const hasLocation = entities.location && entities.location.length > 0;

if (entities.person_name?.length > 0 && !hasSkills && !hasRole && !hasLocation) {
  const pn = entities.person_name[0];
  if (pn.includes("@")) return await this.emailSearch(pn);
  return await this.nameSearch(pn);
}
 
      if (entities.phone?.length > 0) {
        return await this.phoneSearch(entities.phone[0]);
      }
 
      // ================= NORMAL VECTOR FLOW =================
      const pipeline = this.pipelineEngine.build(intent, entities, operator);
 
      let results = await this.runVectorSearch(query, entities, operator);
      let source = "pinecone_vector";
 
      let strictMatches = this.applyStrictFilters(results, entities);
      if (strictMatches.length > 0) {
        const ranked = this.hybridRank(strictMatches);
        return await this.finalResponse(
          query, intent, confidence, entities, pipeline, ranked.finalRanked, source
        );
      }
 
if (entities.location?.length > 0) {
  const fallback = this.applyLocationFallbackStrictStatus(results, entities);
  if (fallback.length > 0) {
    const ranked = this.hybridRank(fallback);
    return await this.finalResponse(
      query,
      intent,
      confidence,
      entities,
      pipeline,
      ranked.finalRanked,
      "intelligent_fallback"
    );
  }
}
 
// ⭐ If skills AND gives no results → return empty
return {
  success: true,
  source: "no_match_strict",
  intent,
  confidence,
  entities,
  count: 0,
        explanation: "No candidates matched the strict filters.",
        summary: "No exact matches found.",
  filters: pipeline,
  results: []
};
 
    } catch (err) {
      console.error("  QueryRouter error:", err);
      return { success: false, error: err.message };
    }
  }
 
  // =======================================
  // NAME SEARCH
  // =======================================
  async nameSearch(nameToken) {
    const normalize = s =>
      (s || "").replace(/\s+/g, " ").trim().toLowerCase();
    const query = normalize(nameToken);
 
    const resp = await pineconeIndex.query({
      vector: Array(384).fill(0),
      topK: 400,
      includeMetadata: true,
      includeValues: false
    });
 
const matches = resp.matches || [];
const mapMatches = arr =>
  arr.map(m => ({
    id: m.id,
    name: m.metadata?.candidate_name,
    role: m.metadata?.job_title,
    location: m.metadata?.current_location,
    status: m.metadata?.current_stage,
    phone: m.metadata?.phone || null,
    email: m.metadata?.email || null,
    score: m.score
  }));
 
    const exact = matches.filter(
      m => normalize(m.metadata?.candidate_name) === query
    );
    if (exact.length > 0) {
      const results = mapMatches(exact);
      return {
        success: true,
        source: "strict_full_name_match",
        intent: "search_by_name",
        confidence: 1,
        entities: { person_name: [query] },
        count: results.length,
        filters: [],
        explanation: `Strict full-name matching applied for "${query}".`,
        summary: `Found ${results.length} candidate(s) with the full name "${query}".`,
        results
      };
    }
 
    const tokens = query.split(" ").filter(Boolean);
    if (tokens.length > 1) {
      const tokenMatches = matches.filter(m =>
        tokens.every(t => normalize(m.metadata?.candidate_name).includes(t))
      );
 
      if (tokenMatches.length > 0) {
        const results = mapMatches(tokenMatches);
        return {
          success: true,
          source: "strict_partial_name_match",
          intent: "search_by_name",
          confidence: 1,
          entities: { person_name: [query] },
          count: results.length,
          filters: [],
          explanation: `Token-based name matching applied for "${query}".`,
          summary: `Found ${results.length} candidate(s) matching "${query}".`,
          results
        };
      }
    }
 
    const firstName = tokens[0] || query;
    const firstMatches = matches.filter(m => {
      const raw = m.metadata?.candidate_name || "";
      const first = normalize(raw).split(" ")[0] || "";
      return first === firstName;
    });
 
    const results = mapMatches(firstMatches);
    return {
      success: true,
      source: "strict_first_name_match",
      intent: "search_by_name",
      confidence: 1,
      entities: { person_name: [query] },
      count: results.length,
      filters: [],
      explanation: `Strict first-name matching applied for "${query}".`,
      summary: `Found ${results.length} candidates with first name "${query}".`,
      results
    };
  }
 
  // =======================================
  // EMAIL SEARCH
  // =======================================
  async emailSearch(email) {
    const query = (email || "").toLowerCase().trim();
 
    try {
      const resp = await pineconeIndex.query({
        vector: Array(384).fill(0),
        topK: 10,
        includeMetadata: true,
        includeValues: false,
        filter: { email: query }
      });
 
      const matches = resp.matches || [];
 
      if (matches.length > 0) {
      const results = matches.map(m => ({
        id: m.id,
        name: m.metadata?.candidate_name,
        role: m.metadata?.job_title,
        location: m.metadata?.current_location,
        status: m.metadata?.current_stage,
        phone: m.metadata?.phone || null,
        email: m.metadata?.email || null,
        score: m.score
      }));

 
        return {
          success: true,
          source: "strict_email_match",
          intent: "search_by_email",
          confidence: 1,
          entities: { email: query },
          count: results.length,
          filters: [],
          explanation: `Strict email match applied for "${query}".`,
          summary: `Found ${results.length} candidate(s) with email "${query}".`,
          results
        };
      }
    } catch (err) {
      console.warn("emailSearch filter failed:", err.message);
    }
 
    const resp = await pineconeIndex.query({
      vector: Array(384).fill(0),
      topK: 400,
      includeMetadata: true
    });
 
    const matches = resp.matches || [];
    const filtered = matches.filter(
      m => (m.metadata?.email || "").toLowerCase().trim() === query
    );
 
    const results = filtered.map(m => ({
      id: m.id,
      name: m.metadata?.candidate_name,
      role: m.metadata?.job_title,
      location: m.metadata?.current_location,
      status: m.metadata?.current_stage,
      email: m.metadata?.email,
      score: m.score
    }));
 
    return {
      success: true,
      source: "strict_email_match_scan",
      intent: "search_by_email",
      confidence: 1,
      entities: { email: query },
      count: results.length,
      filters: [],
      explanation: `Fallback strict email match applied for "${query}".`,
      summary: `Found ${results.length} candidate(s) with email "${query}".`,
      results
    };
  }
 
  // =======================================
  // PHONE SEARCH
  // =======================================
  async phoneSearch(phone) {
    const normalizedQuery = this.normalizePhone(phone);
    if (!normalizedQuery) {
      return {
        success: true,
        source: "strict_phone_match_scan",
        intent: "search_by_phone",
        confidence: 1,
        entities: { phone },
        count: 0,
        filters: [],
        explanation: `Invalid phone "${phone}".`,
        summary: `Found 0 candidate(s) with phone "${phone}".`,
        results: []
      };
    }
 
    try {
      const resp = await pineconeIndex.query({
        vector: Array(384).fill(0),
        topK: 10,
        includeMetadata: true,
        includeValues: false,
        filter: { phone: normalizedQuery }
      });
 
      const matches = resp.matches || [];
      if (matches.length > 0) {
        const results = matches.map(m => ({
        id: m.id,
        name: m.metadata?.candidate_name,
        role: m.metadata?.job_title,
        location: m.metadata?.current_location,
        status: m.metadata?.current_stage,
        phone: m.metadata?.phone || null,
        email: m.metadata?.email || null,   // <-- ADD THIS
        score: m.score
        }));
 
        return {
          success: true,
          source: "strict_phone_match",
          intent: "search_by_phone",
          confidence: 1,
          entities: { phone: normalizedQuery },
          count: results.length,
          filters: [],
          explanation: `Strict phone match applied for "${normalizedQuery}".`,
          summary: `Found ${results.length} candidate(s) with phone "${normalizedQuery}".`,
          results
        };
      }
    } catch (err) {
      console.warn("phoneSearch filter failed:", err.message);
    }
 
    try {
      const resp = await pineconeIndex.query({
        vector: Array(384).fill(0),
        topK: 400,
        includeMetadata: true,
        includeValues: false
      });
 
      const matches = resp.matches || [];
 
      const filtered = matches.filter(m => {
        const mdPhone = m.metadata?.phone || "";
        return this.normalizePhone(mdPhone) === normalizedQuery;
      });
 
      const results = filtered.map(m => ({
        id: m.id,
        name: m.metadata?.candidate_name,
        role: m.metadata?.job_title,
        location: m.metadata?.current_location,
        status: m.metadata?.current_stage,
        phone: m.metadata?.phone,
        score: m.score
      }));
 
      return {
        success: true,
        source: "strict_phone_match_scan",
        intent: "search_by_phone",
        confidence: 1,
        entities: { phone: normalizedQuery },
        count: results.length,
        filters: [],
        explanation: `Fallback strict phone match applied for "${normalizedQuery}".`,
        summary: `Found ${results.length} candidate(s) with phone "${normalizedQuery}".`,
        results
      };
    } catch (err) {
      console.error("phoneSearch scan error:", err);
      return {
        success: false,
        source: "strict_phone_match_error",
        intent: "search_by_phone",
        error: err.message
      };
    }
  }

  // =======================================
// PINECONE METADATA FILTER (EXPERIENCE ONLY - SAFE)
// =======================================
buildPineconeFilter(entities, operator = "AND") {
  const filter = {};


  // Only experience filter should be applied at metadata level
  if (entities.experience?.gte !== null) {
    filter.experience = { ...(filter.experience || {}), $gte: entities.experience.gte };
  }

  if (entities.experience?.lte !== null) {
    filter.experience = { ...(filter.experience || {}), $lte: entities.experience.lte };
  }
  

// NOTICE PERIOD → available_to_join filter in Pinecone
if (entities.notice_period?.gte !== null) {
  filter.available_to_join = {
    ...(filter.available_to_join || {}),
    $gte: entities.notice_period.gte
  };
}

if (entities.notice_period?.lte !== null) {
  filter.available_to_join = {
    ...(filter.available_to_join || {}),
    $lte: entities.notice_period.lte
  };
}

  return filter; // DO NOT ADD skills/location/status — SAFE, NON-BREAKING
}
 
  // =======================================
  // VECTOR SEARCH
  // =======================================
async runVectorSearch(query, entities, operator) {
try {
   const store = await getVectorStore();
   const embedding = await store.embeddings.embedQuery(query);

// let filter = this.pipelineEngine.buildMetadataFilter(entities, operator);

// // ⭐ For role queries → NO Pinecone metadata filter (semantic match only)
// if (entities.role && entities.role.length > 0) {
//   filter = {};
// }

let filter = this.buildPineconeFilter(entities, operator);

      let docs = [];
 
      if (Object.keys(filter).length > 0) {
        const resp = await pineconeIndex.query({
          vector: embedding,
          topK: this.FETCH_K,
          includeMetadata: true,
          filter
        });
 
        if (resp.matches?.length) {
          docs = resp.matches.map(m => [
            {
              id: m.id,
              metadata: m.metadata,
              pageContent: m.metadata?.semantic_text || ""
            },
            m.score
          ]);
        }
      }
 
      if (!docs.length) {
        docs = await store.similaritySearchVectorWithScore(
          embedding,
          this.FETCH_K
        );
      }

// ⭐ Add This Manual Notice Period Filtering: (need to remove this part of code when we will fix the ingestion of data/ )
if (entities.notice_period?.gte !== null || entities.notice_period?.lte !== null) {
  docs = docs.filter(([d, score]) => {
    const raw = d.metadata?.available_to_join;

    if (!raw) return false;

    const num = Number(raw);
    if (isNaN(num)) return false;

    if (entities.notice_period.gte !== null && num < entities.notice_period.gte)
      return false;

    if (entities.notice_period.lte !== null && num > entities.notice_period.lte)
      return false;

    return true;
  });
}
 
return docs.map(([d, score]) => {
  const md = d.metadata;
  return {
    id: d.id,
    name: md.candidate_name,
    role: md.job_title,
    location: md.current_location,
    status: md.current_stage,
    phone: md.phone || null,
    email: md.email || null,
    skills: md.skills,
    semantic_text: md.semantic_text,
    score
  };
});
    } catch (err) {
      console.error("❌ runVectorSearch:", err);
      return [];
    }
  }
 
  // =======================================
  // STRICT SKILL+LOCATION+STATUS
  // =======================================
applyStrictFilters(results, entities) {
  const operator = (entities.operator || "AND").toUpperCase();
 
  const skills = (entities.skills || []).map(s => (s || "").toLowerCase().trim());
  const loc = (entities.location || []).map(l => (l || "").toLowerCase().trim());
  const status = (entities.status || [])[0]?.toLowerCase();
 
  const normalize = str =>
    (str || "")
      .toLowerCase()
      .replace(/[^a-z0-9+]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
 
  return results.filter(c => {
    const candidateSkillsRaw = c.skills || [];
    const candidateSkills = candidateSkillsRaw
      .map(s => (typeof s === "string" ? normalize(s) : ""))
      .filter(Boolean); // e.g. ["core java", "javascript", "c++"]
 
    const locMetaRaw = (c.location || "").toLowerCase();
    const locMeta = locMetaRaw.replace(/[^a-z\s]/g, ""); // "lucknow, up" -> "lucknow up"


    
    // ---------- STRICT NAME FILTER ----------
if (entities.person_name?.length > 0) {
  const userName = entities.person_name[0].toLowerCase();
  const candName = (c.name || "").toLowerCase();

  // Match only first name or full name safely
  if (!candName.includes(userName)) return false;
}
    const statusMeta = (c.status || "").toLowerCase();

// ---------- STRICT ROLE FILTER (full phrase match) ----------
const roleQuery = (entities.role || [])[0]?.toLowerCase()?.trim() || null;
if (roleQuery) {
  const rq = normalize(roleQuery);

  const jobTitle = normalize(c.role || c.job_title || "");
  const semantic = normalize(c.semantic_text || "");

  // FULL PHRASE MATCH REQUIRED
  const fullMatch =
    jobTitle.includes(rq) ||
    semantic.includes(rq);

  if (!fullMatch) return false;
}



 
    // ---------- SKILLS ----------
    if (skills.length > 0) {
      // Normalize query skills the same way (so "Core Java" -> "core java")
      const querySkills = skills.map(s => normalize(s));
 
      const candidateHasToken = (querySkill) => {
        return candidateSkills.some(csToken => {
          if (csToken === querySkill) return true;
          const csTokens = csToken.split(" ").filter(Boolean);
          if (csTokens.includes(querySkill)) return true;
          return false;
        });
      };
 
      if (operator === "OR") {
        // at least one query skill must match
        const hasAny = querySkills.some(qs => candidateHasToken(qs));
        if (!hasAny) return false;
      } else {
        // AND (default) -> every query skill must match
        const hasAll = querySkills.every(qs => candidateHasToken(qs));
        if (!hasAll) return false;
      }
    }
 
    // ---------- LOCATION ----------
    if (loc.length > 0) {
      // require all requested locations to be present (keep original behavior)
      const hasLocation = loc.every(l => {
        const lnorm = l.toLowerCase();
        return locMeta.includes(lnorm) || locMetaRaw.includes(lnorm);
      });
      if (!hasLocation) return false;
    }
 
    // ---------- STATUS ----------
    // Ignore strict-status if roleQuery is present
if (!roleQuery && status && !statusMeta.includes(status)) return false;

 
    return true;
  });
}
 
applyLocationFallbackStrictStatus(results, entities) {
  const locations = entities.location || [];
  const status = entities.status?.[0] || null;

  // If skill/role etc. present → disable fallback
  const hasNonLocationEntities =
    (entities.skills?.length > 0) ||
    (entities.role?.length > 0) ||
    (entities.tools?.length > 0) ||
    (entities.tech_keywords?.length > 0) ||
    (entities.state?.length > 0) ||
    (entities.country?.length > 0);

  if (hasNonLocationEntities) {
    return [];
  }

  // If no locations, fallback disabled
  if (!locations.length) return [];

  const normalizedLocations = locations.map(l => l.toLowerCase());

  return results.filter((c) => {
    const locMeta = (c.location || "").toLowerCase();
    const statusMeta = (c.status || "").toLowerCase();

    // strict status
    if (status && statusMeta !== status.toLowerCase()) return false;

    // OR behavior → location match if ANY requested location is present
    return normalizedLocations.some(loc => locMeta.includes(loc));
  });
}
 
  hybridRank(results) {
    const scored = results.map(r => ({
      ...r,
      hybridScore: (r.score || 0) + 0.2
    }));
 
    scored.sort((a, b) => b.hybridScore - a.hybridScore);
 
    return { finalRanked: scored };
  }
 
  async finalResponse(
    query,
    intent,
    confidence,
    entities,
    pipeline,
    results,
    source
  ) {
    const explanation = await this.explainer.generateExplanation({
      query,
      intent,
      entities,
      filters: pipeline,
      ranking: results
    });
 
    const summary = await this.generateSummary(query, results, source, entities);
 
    return {
      success: true,
      source,
      intent,
      confidence,
      entities,
      count: results.length,
      explanation,
      summary,
      filters: pipeline,
      results
    };
  }
 
  async generateSummary(query, results, source) {
    if (!results.length) return "No candidates matched.";
    return `Top results for "${query}" based on ${source}.`;
  }
}
 
















