// // src/ai/intelligence/entityExtractor.js

// import GroqClient from "../../llm/groqClient.js";

// export default class EntityExtractor {
//   constructor() {
//     this.client = new GroqClient();

//     this.skillBank = [
//       "python", "java", "javascript", "js", "node", "fastapi", "django", "flask",
//       "rdbms", "sql", "mysql", "postgres", "mongodb",
//       "machine learning", "ml", "data analytics",
//       "graphics", "graphic", "design", "ui", "ux", "figma", "illustrator",
//       "power bi", "tableau", "excel",
//       "jira", "confluence", "trello", "asana",
//       "jenkins", "gitlab", "docker", "devops"
//     ];

//     this.locationBank = [
//       "delhi", "noida", "gurgaon", "mumbai", "pune", "bangalore",
//       "hyderabad", "kolkata", "chennai"
//     ];

//     this.countryBank = [
//       "india", "germany", "united states", "usa", "uk", "singapore",
//       "canada"
//     ];
//   }

//   // -----------------------------
//   // Utility — sanitize arrays
//   // -----------------------------
//   sanitizeArray(arr) {
//     if (!Array.isArray(arr)) return [];
//     return arr
//       .filter(x => typeof x === "string" && x.trim().length > 0)
//       .map(x => x.trim().toLowerCase());
//   }

//   // -----------------------------
//   // MAIN EXTRACTION
//   // -----------------------------
//   async extract(query) {
//     const prompt = `
// You extract candidate filters for a hiring intelligence system.
// Return STRICT JSON ONLY.

// If query is unrelated (food, cricket, movies, life advice, math, weather etc):
// Return:
// { "error": "subject_out_of_bound" }

// Support NEGATION:
// - "not from delhi" → exclude_location: ["delhi"]
// - "outside india" → exclude_country: ["india"]
// - "exclude python" → exclude_skills: ["python"]

// JSON structure:

// {
//   "role": [],
//   "skills": [],
//   "tools": [],
//   "tech_keywords": [],
//   "location": [],
//   "state": [],
//   "country": [],
//   "status": [],
//   "languages": [],
//   "companies": [],
//   "education_keywords": [],
//   "notice_period": { "lte": null, "gte": null },
//   "ctc": { "lte": null, "gte": null },
//   "date_filters": [],
//   "raw_numbers": [],
//   "exclude_location": [],
//   "exclude_skills": [],
//   "exclude_role": [],
//   "exclude_state": [],
//   "exclude_country": []
// }

// USER QUERY:
// "${query}"

// Return VALID JSON only.
// `.trim();

//     const result = await this.client.generate(prompt, {
//       temperature: 0,
//       max_tokens: 350
//     });

//     if (!result.success) return this.fallbackExtract(query);

//     let parsed;
//     try {
//       parsed = JSON.parse(result.text);
//     } catch (_) {
//       return this.fallbackExtract(query);
//     }

//     if (parsed.error === "subject_out_of_bound") {
//       return parsed;
//     }

//     // -------- SANITIZE --------
//     parsed = this.sanitizeAll(parsed);

//     // -------- APPLY FALLBACK DETECTIONS --------
//     parsed = this.applyFallbackDetections(query, parsed);

//     // -------- FINAL SANITIZE after fallback --------
//     parsed = this.sanitizeAll(parsed);

//     return parsed;
//   }

//   // -----------------------------
//   // Sanitize all fields
//   // -----------------------------
//   sanitizeAll(entities) {
//     const fields = [
//       "role", "skills", "tools", "tech_keywords",
//       "location", "state", "country",
//       "status", "languages", "companies",
//       "education_keywords", "date_filters",

//       "exclude_location", "exclude_skills",
//       "exclude_role", "exclude_state",
//       "exclude_country"
//     ];

//     for (const f of fields) {
//       entities[f] = this.sanitizeArray(entities[f]);
//     }

//     return entities;
//   }

//   // -----------------------------
//   // FALLBACK EXTRACTION
//   // -----------------------------
//   fallbackExtract(query) {
//     let entities = {
//       role: [],
//       skills: [],
//       tools: [],
//       tech_keywords: [],
//       location: [],
//       state: [],
//       country: [],
//       status: [],
//       languages: [],
//       companies: [],
//       education_keywords: [],
//       notice_period: { lte: null, gte: null },
//       ctc: { lte: null, gte: null },
//       date_filters: [],
//       raw_numbers: this.extractNumbers(query),
//       exclude_location: [],
//       exclude_skills: [],
//       exclude_role: [],
//       exclude_state: [],
//       exclude_country: []
//     };

//     // fallback NLP
//     entities = this.applyFallbackDetections(query, entities);

//     return this.sanitizeAll(entities);
//   }

//   // -----------------------------
//   // FALLBACK DETECTIONS (skills, location, country, negation)
//   // -----------------------------
//   applyFallbackDetections(query, entities) {
//     const q = query.toLowerCase();

//     // skills
//     const foundSkills = this.skillBank.filter(skill =>
//       q.includes(skill.toLowerCase())
//     );
//     entities.skills = [...new Set([...entities.skills, ...foundSkills])];

//     // locations
//     const foundLoc = this.locationBank.filter(loc =>
//       q.includes(loc.toLowerCase())
//     );
//     entities.location = [...new Set([...entities.location, ...foundLoc])];

//     // country fallback
//     const foundCountry = this.countryBank.filter(c =>
//       q.includes(c.toLowerCase())
//     );
//     entities.country = [...new Set([...entities.country, ...foundCountry])];

//     // negation
//     this.applyNegationRegex(q, entities);

//     return entities;
//   }

//   // -----------------------------
//   // NEGATION REGEX HANDLING
//   // -----------------------------
//   applyNegationRegex(q, entities) {
//     // outside country
//     const m1 = q.match(/outside(?: of)? ([a-zA-Z ]+)/);
//     if (m1) {
//       const place = m1[1].trim().toLowerCase();
//       if (this.countryBank.includes(place)) {
//         entities.exclude_country.push(place);
//       } else {
//         entities.exclude_location.push(place);
//       }
//     }

//     // "not from X", "not in X"
//     const m2 = q.match(/not (?:from|in) ([a-zA-Z ]+)/);
//     if (m2) {
//       entities.exclude_location.push(m2[1].trim().toLowerCase());
//     }

//     // "without X"
//     const m3 = q.match(/without ([a-zA-Z ]+)/);
//     if (m3) {
//       entities.exclude_skills.push(m3[1].trim().toLowerCase());
//     }

//     // "except X" / "other than X" / "exclude X"
//     const m4 = q.match(/(?:except|exclude|other than) ([a-zA-Z ]+)/);
//     if (m4) {
//       entities.exclude_location.push(m4[1].trim().toLowerCase());
//     }
//   }

//   extractNumbers(query) {
//     return (query.match(/\d+/g) || []).map(n => Number(n));
//   }
// }

// src/ai/intelligence/entityExtractor.js

// import GroqClient from "../../llm/groqClient.js";

// export default class EntityExtractor {
//   constructor() {
//     this.client = new GroqClient();

//     // Unified dictionary for fallback NLP extraction
//     this.skillBank = [
//       "python", "java", "javascript", "js", "node", "fastapi", "django",
//       "flask", "rdbms", "sql", "mysql", "postgres", "mongodb",
//       "machine learning", "ml", "deep learning",
//       "data analytics", "data science",
//       "graphics", "design", "ui", "ux", "figma", "illustrator",
//       "power bi", "tableau", "excel",
//       "jira", "confluence", "trello", "asana",
//       "jenkins", "gitlab", "docker", "devops"
//     ];

//     this.locationBank = [
//       "delhi", "new delhi", "noida", "gurgaon", "mumbai", "pune",
//       "bangalore", "hyderabad", "kolkata", "chennai", "ahmedabad",
//       "jaipur", "lucknow", "patna"
//     ];

//     this.countryBank = [
//       "india", "germany", "united states", "usa", "uk",
//       "england", "canada", "singapore", "australia"
//     ];

//     this.statusBank = [
//       "scouting", "applied", "processing", "reviewing",
//       "shortlisted", "screening", "interviewing", "interview",
//       "scheduled", "rejected", "selected", "offered",
//       "hired", "on hold", "hold", "joined", "in progress"
//     ];
//   }

//   // ------------------------------------
//   // Utility — sanitize arrays
//   // ------------------------------------
//   sanitizeArray(arr) {
//     if (!Array.isArray(arr)) return [];
//     return arr
//       .filter(x => typeof x === "string" && x.trim().length > 0)
//       .map(x => x.trim().toLowerCase());
//   }

//   // ------------------------------------
//   // MAIN EXTRACTION
//   // ------------------------------------
//   async extract(query) {
//     const prompt = `
// You extract structured filters for a hiring intelligence system.
// Return STRICT JSON ONLY — no commentary, no explanations.

// If the query is unrelated (food, cricket, personal problems, movies, math, weather):
// Return:
// { "error": "subject_out_of_bound" }

// You must extract any entities mentioned in the query.

// STATUS FIELD:
// Extract statuses like:
// scouting, selected, rejected, interviewing, scheduled, offered,
// shortlisted, on hold, joined, hired, in progress.

// NEGATION:
// Detect exclusions:
// - "not from delhi" → exclude_location: ["delhi"]
// - "outside india" → exclude_country: ["india"]
// - "exclude python" → exclude_skills: ["python"]
// - "not skilled in java" → exclude_skills: ["java"]

// OUTPUT JSON STRUCTURE:
// {
//   "role": [],
//   "skills": [],
//   "tools": [],
//   "tech_keywords": [],
//   "location": [],
//   "state": [],
//   "country": [],
//   "status": [],
//   "languages": [],
//   "companies": [],
//   "education_keywords": [],

//   "notice_period": { "lte": null, "gte": null },
//   "ctc": { "lte": null, "gte": null },

//   "date_filters": [],
//   "raw_numbers": [],

//   "exclude_location": [],
//   "exclude_skills": [],
//   "exclude_role": [],
//   "exclude_state": [],
//   "exclude_country": []
// }

// USER QUERY:
// "${query}"

// Return VALID JSON only.
// `.trim();

//     // -----------------------------
//     // LLM call
//     // -----------------------------
//     const result = await this.client.generate(prompt, {
//       temperature: 0,
//       max_tokens: 400
//     });

//     if (!result.success) return this.fallbackExtract(query);

//     let parsed;
//     try {
//       const clean = result.text.trim();
//       const match = clean.match(/\{[\s\S]*\}/);
//       if (!match) throw new Error("Invalid JSON");
//       parsed = JSON.parse(match[0]);
//     } catch (err) {
//       return this.fallbackExtract(query);
//     }

//     if (parsed.error === "subject_out_of_bound") {
//       return parsed;
//     }

//     // -----------------------------
//     // SANITIZE + FALLBACK BOOST
//     // -----------------------------
//     parsed = this.sanitizeAll(parsed);
//     parsed = this.applyFallbackDetections(query, parsed);
//     parsed = this.sanitizeAll(parsed);

//     return parsed;
//   }

//   // ------------------------------------
//   // Sanitize all JSON fields
//   // ------------------------------------
//   sanitizeAll(entities) {
//     const fields = [
//       "role", "skills", "tools", "tech_keywords",
//       "location", "state", "country",
//       "status", "languages", "companies",
//       "education_keywords", "date_filters",
//       "exclude_location", "exclude_skills",
//       "exclude_role", "exclude_state",
//       "exclude_country"
//     ];

//     for (const f of fields) {
//       entities[f] = this.sanitizeArray(entities[f]);
//     }

//     return entities;
//   }

//   // ------------------------------------
//   // FALLBACK EXTRACTION
//   // ------------------------------------
//   fallbackExtract(query) {
//     let entities = {
//       role: [],
//       skills: [],
//       tools: [],
//       tech_keywords: [],
//       location: [],
//       state: [],
//       country: [],
//       status: [],
//       languages: [],
//       companies: [],
//       education_keywords: [],

//       notice_period: { lte: null, gte: null },
//       ctc: { lte: null, gte: null },

//       date_filters: [],
//       raw_numbers: this.extractNumbers(query),

//       exclude_location: [],
//       exclude_skills: [],
//       exclude_role: [],
//       exclude_state: [],
//       exclude_country: []
//     };

//     // Fallback pipeline
//     entities = this.applyFallbackDetections(query, entities);

//     return this.sanitizeAll(entities);
//   }

//   // ------------------------------------
//   // FALLBACK NLP DETECTIONS
//   // ------------------------------------
//   applyFallbackDetections(query, entities) {
//     const q = query.toLowerCase();

//     // detect skills
//     const skills = this.skillBank.filter(s => q.includes(s));
//     entities.skills = [...new Set([...entities.skills, ...skills])];

//     // detect location
//     const locations = this.locationBank.filter(l => q.includes(l));
//     entities.location = [...new Set([...entities.location, ...locations])];

//     // detect country
//     const countries = this.countryBank.filter(c => q.includes(c));
//     entities.country = [...new Set([...entities.country, ...countries])];

//     // detect status
//     const statuses = this.statusBank.filter(s => q.includes(s));
//     entities.status = [...new Set([...entities.status, ...statuses])];

//     // detect negation patterns
//     this.applyNegationRegex(q, entities);

//     return entities;
//   }

//   // ------------------------------------
//   // NEGATION HANDLING
//   // ------------------------------------
//   applyNegationRegex(q, entities) {
//     // outside/ outside of
//     const outside = q.match(/outside(?: of)? ([a-zA-Z ]+)/);
//     if (outside) {
//       const place = outside[1].trim().toLowerCase();
//       if (this.countryBank.includes(place)) {
//         entities.exclude_country.push(place);
//       } else {
//         entities.exclude_location.push(place);
//       }
//     }

//     // not from/in
//     const notFrom = q.match(/not (?:from|in) ([a-zA-Z ]+)/);
//     if (notFrom) {
//       entities.exclude_location.push(notFrom[1].trim().toLowerCase());
//     }

//     // without X
//     const without = q.match(/without ([a-zA-Z ]+)/);
//     if (without) {
//       entities.exclude_skills.push(without[1].trim().toLowerCase());
//     }

//     // except / exclude / other than
//     const except = q.match(/(?:except|exclude|other than) ([a-zA-Z ]+)/);
//     if (except) {
//       entities.exclude_location.push(except[1].trim().toLowerCase());
//     }

//     // "not skilled in X"
//     const notSkilled = q.match(/not skilled in ([a-zA-Z ]+)/);
//     if (notSkilled) {
//       entities.exclude_skills.push(notSkilled[1].trim().toLowerCase());
//     }
//   }

//   // ------------------------------------
//   // NUMBER extractor
//   // ------------------------------------
//   extractNumbers(query) {
//     return (query.match(/\d+/g) || []).map(n => Number(n));
//   }
// }

// new code 21 nov 2025

// src/ai/intelligence/entityExtractor.js
// src/ai/intelligence/entityExtractor.js
// import GroqClient from "../../llm/groqClient.js";

// export default class EntityExtractor {
//   constructor() {
//     this.client = new GroqClient();

//     // Unified dictionary for fallback NLP extraction
//     this.skillBank = [
//       "python", "java", "javascript", "js", "node", "fastapi", "django",
//       "flask", "rdbms", "sql", "mysql", "postgres", "mongodb",
//       "machine learning", "ml", "deep learning",
//       "data analytics", "data science",
//       "graphics", "design", "ui", "ux", "figma", "illustrator",
//       "power bi", "tableau", "excel",
//       "jira", "confluence", "trello", "asana",
//       "jenkins", "gitlab", "docker", "devops",
//       "oracle", "postgresql", "hadoop", "spark"
//     ];

//     this.locationBank = [
//       "delhi", "new delhi", "noida", "gurgaon", "gurugram", "mumbai", "pune",
//       "bangalore", "hyderabad", "kolkata", "chennai", "ahmedabad",
//       "jaipur", "lucknow", "patna", "bengaluru"
//     ];

//     this.countryBank = [
//       "india", "germany", "united states", "usa", "uk",
//       "england", "canada", "singapore", "australia"
//     ];

//     this.statusBank = [
//       "scouting", "applied", "processing", "reviewing",
//       "shortlisted", "screening", "interviewing", "interview",
//       "scheduled", "rejected", "selected", "offered",
//       "hired", "on hold", "hold", "joined", "in progress",
//       "ongoing", "active", "in pipeline", "sourced"
//     ];
//   }

//   sanitizeArray(arr) {
//     if (!Array.isArray(arr)) return [];
//     return arr
//       .filter(x => typeof x === "string" && x.trim().length > 0)
//       .map(x => x.trim().toLowerCase());
//   }

//   async extract(query) {
//     const prompt = `
// You extract structured filters for a hiring intelligence system.
// Return STRICT JSON ONLY — no commentary, no explanations.

// If the query is unrelated (food, cricket, personal problems, movies, math, weather):
// Return:
// { "error": "subject_out_of_bound" }

// You must extract any entities mentioned in the query.

// STATUS FIELD:
// Extract statuses like:
// scouting, selected, rejected, interviewing, scheduled, offered,
// shortlisted, on hold, joined, hired, in progress, ongoing.

// NEGATION:
// Detect exclusions:
// - "not from delhi" → exclude_location: ["delhi"]
// - "outside india" → exclude_country: ["india"]
// - "exclude python" → exclude_skills: ["python"]
// - "not skilled in java" → exclude_skills: ["java"]

// OUTPUT JSON STRUCTURE:
// {
//   "role": [], "skills": [], "tools": [], "tech_keywords": [],
//   "location": [], "state": [], "country": [], "status": [],
//   "languages": [], "companies": [], "education_keywords": [],
//   "notice_period": { "lte": null, "gte": null },
//   "ctc": { "lte": null, "gte": null },
//   "date_filters": [], "raw_numbers": [],
//   "exclude_location": [], "exclude_skills": [], "exclude_role": [], "exclude_state": [], "exclude_country": []
// }

// USER QUERY:
// "${query}"

// Return VALID JSON only.
// `.trim();

//     const result = await this.client.generate(prompt, {
//       temperature: 0,
//       max_tokens: 400
//     });

//     if (!result.success) return this.fallbackExtract(query);

//     let parsed;
//     try {
//       const clean = result.text.trim();
//       const match = clean.match(/\{[\s\S]*\}/);
//       if (!match) throw new Error("Invalid JSON");
//       parsed = JSON.parse(match[0]);
//     } catch (err) {
//       return this.fallbackExtract(query);
//     }

//     if (parsed.error === "subject_out_of_bound") {
//       return parsed;
//     }

//     parsed = this.sanitizeAll(parsed);
//     parsed = this.applyFallbackDetections(query, parsed);
//     parsed = this.sanitizeAll(parsed);

//     return parsed;
//   }

//   sanitizeAll(entities) {
//     const fields = [
//       "role", "skills", "tools", "tech_keywords",
//       "location", "state", "country",
//       "status", "languages", "companies",
//       "education_keywords", "date_filters",
//       "exclude_location", "exclude_skills",
//       "exclude_role", "exclude_state",
//       "exclude_country"
//     ];

//     for (const f of fields) {
//       entities[f] = this.sanitizeArray(entities[f]);
//     }

//     return entities;
//   }

//   fallbackExtract(query) {
//     let entities = {
//       role: [],
//       skills: [],
//       tools: [],
//       tech_keywords: [],
//       location: [],
//       state: [],
//       country: [],
//       status: [],
//       languages: [],
//       companies: [],
//       education_keywords: [],
//       notice_period: { lte: null, gte: null },
//       ctc: { lte: null, gte: null },
//       date_filters: [],
//       raw_numbers: this.extractNumbers(query),
//       exclude_location: [],
//       exclude_skills: [],
//       exclude_role: [],
//       exclude_state: [],
//       exclude_country: []
//     };

//     entities = this.applyFallbackDetections(query, entities);

//     return this.sanitizeAll(entities);
//   }

//   applyFallbackDetections(query, entities) {
//     const q = query.toLowerCase();

//     const skills = this.skillBank.filter(s => q.includes(s));
//     entities.skills = [...new Set([...entities.skills, ...skills])];

//     const locations = this.locationBank.filter(l => q.includes(l));
//     entities.location = [...new Set([...entities.location, ...locations])];

//     const countries = this.countryBank.filter(c => q.includes(c));
//     entities.country = [...new Set([...entities.country, ...countries])];

//     const statuses = this.statusBank.filter(s => q.includes(s));
//     entities.status = [...new Set([...entities.status, ...statuses])];

//     this.applyNegationRegex(q, entities);

//     return entities;
//   }

//   applyNegationRegex(q, entities) {
//     const outside = q.match(/outside(?: of)? ([a-zA-Z ]+)/);
//     if (outside) {
//       const place = outside[1].trim().toLowerCase();
//       if (this.countryBank.includes(place)) {
//         entities.exclude_country.push(place);
//       } else {
//         entities.exclude_location.push(place);
//       }
//     }

//     const notFrom = q.match(/not (?:from|in) ([a-zA-Z ]+)/);
//     if (notFrom) {
//       entities.exclude_location.push(notFrom[1].trim().toLowerCase());
//     }

//     const without = q.match(/without ([a-zA-Z ]+)/);
//     if (without) {
//       entities.exclude_skills.push(without[1].trim().toLowerCase());
//     }

//     const except = q.match(/(?:except|exclude|other than) ([a-zA-Z ]+)/);
//     if (except) {
//       entities.exclude_location.push(except[1].trim().toLowerCase());
//     }

//     const notSkilled = q.match(/not skilled in ([a-zA-Z ]+)/);
//     if (notSkilled) {
//       entities.exclude_skills.push(notSkilled[1].trim().toLowerCase());
//     }
//   }

//   extractNumbers(query) {
//     return (query.match(/\d+/g) || []).map(n => Number(n));
//   }
// }


// new code 27 nov 2025

// import GroqClient from "../../llm/groqClient.js";

// export default class EntityExtractor {
//   constructor() {
//     this.client = new GroqClient();

//     this.skillBank = [
//       "python", "java", "javascript", "js", "node", "fastapi", "django",
//       "flask", "rdbms", "sql", "mysql", "postgres", "mongodb",
//       "machine learning", "ml", "deep learning",
//       "data analytics", "data science",
//       "graphics", "design", "ui", "ux", "figma", "illustrator",
//       "power bi", "tableau", "excel",
//       "jira", "confluence", "trello", "asana",
//       "jenkins", "gitlab", "docker", "devops",
//       "oracle", "postgresql", "hadoop", "spark"
//     ];

//     this.locationBank = [
//       "delhi", "new delhi", "noida", "gurgaon", "gurugram",
//       "mumbai", "pune", "bangalore", "hyderabad", "kolkata",
//       "chennai", "ahmedabad", "jaipur", "lucknow", "patna", "bengaluru"
//     ];

//     this.countryBank = [
//       "india", "germany", "united states", "usa", "uk", "england",
//       "canada", "singapore", "australia"
//     ];

//     this.statusBank = [
//       "scouting", "applied", "processing", "reviewing",
//       "shortlisted", "screening", "interviewing", "interview",
//       "scheduled", "rejected", "selected", "offered",
//       "hired", "on hold", "hold", "joined", "in progress",
//       "ongoing", "active", "in pipeline", "sourced"
//     ];
//   }

//   sanitizeArray(arr) {
//     if (!Array.isArray(arr)) return [];
//     return arr
//       .filter(x => typeof x === "string" && x.trim().length > 0)
//       .map(x => x.trim().toLowerCase());
//   }

//   async extract(query) {
//     const prompt = `
// Extract only structured JSON. If off-topic, return { "error": "subject_out_of_bound" }.

// Query: "${query}"

// JSON structure:
// {
//   "role": [], "skills": [], "tools": [], "tech_keywords": [],
//   "location": [], "state": [], "country": [], "status": [],
//   "languages": [], "companies": [], "education_keywords": [],
//   "notice_period": { "lte": null, "gte": null },
//   "ctc": { "lte": null, "gte": null },
//   "date_filters": [], "raw_numbers": [],
//   "exclude_location": [], "exclude_skills": [], "exclude_role": [],
//   "exclude_state": [], "exclude_country": [],
//   "person_name": []
// }
// `.trim();

//     let parsed;

//     const result = await this.client.generate(prompt, {
//       temperature: 0,
//       max_tokens: 400
//     });

//     try {
//       const text = result.text.trim();
//       const match = text.match(/\{[\s\S]*\}/);
//       parsed = match ? JSON.parse(match[0]) : {};
//     } catch {
//       parsed = {};
//     }

//     // fallback if subject_out_of_bound
//     if (parsed.error === "subject_out_of_bound") return parsed;

//     parsed = this.sanitizeAll(parsed);
//     parsed = this.applyFallbackDetections(query, parsed);

//     // ----------------------------------------------------------
//     // NAME EXTRACTION (STRICT)
//     // ----------------------------------------------------------
//     const q = query.toLowerCase();

//     // Pattern: "name is rahul", "name as rahul", "candidate name rahul"
//     const nameRegex =
//       /(?:candidate\s+name|name\s+(?:is|as|equals|=)?|named)\s*([a-zA-Z ]+)/i;

//     const match = q.match(nameRegex);
//     if (match) {
//       parsed.person_name = [match[1].trim().toLowerCase()];
//     }

//     // Also detect single-word queries like "rahul?"
//     const singleWord = q.trim().toLowerCase();
//     if (!parsed.person_name.length && singleWord.split(" ").length === 1) {
//       if (singleWord.length > 2) {
//         parsed.person_name = [singleWord];
//       }
//     }

//     parsed = this.sanitizeAll(parsed);
//     return parsed;
//   }

//   sanitizeAll(entities) {
//     const fields = [
//       "role", "skills", "tools", "tech_keywords",
//       "location", "state", "country", "status",
//       "languages", "companies", "education_keywords",
//       "date_filters", "exclude_location", "exclude_skills",
//       "exclude_role", "exclude_state", "exclude_country",
//       "person_name"
//     ];

//     for (const f of fields) {
//       entities[f] = this.sanitizeArray(entities[f]);
//     }

//     return entities;
//   }

//   fallbackExtract(query) {
//     let entities = {
//       role: [], skills: [], tools: [], tech_keywords: [],
//       location: [], state: [], country: [], status: [],
//       languages: [], companies: [], education_keywords: [],
//       notice_period: { gte: null, lte: null },
//       ctc: { gte: null, lte: null },
//       date_filters: [], raw_numbers: this.extractNumbers(query),
//       exclude_location: [], exclude_skills: [],
//       exclude_role: [], exclude_state: [],
//       exclude_country: [], person_name: []
//     };

//     entities = this.applyFallbackDetections(query, entities);
//     return this.sanitizeAll(entities);
//   }

//   applyFallbackDetections(q, entities) {
//     const lower = q.toLowerCase();

//     const skills = this.skillBank.filter(s => lower.includes(s));
//     entities.skills = [...new Set([...entities.skills, ...skills])];

//     const locations = this.locationBank.filter(l => lower.includes(l));
//     entities.location = [...new Set([...entities.location, ...locations])];

//     const countries = this.countryBank.filter(c => lower.includes(c));
//     entities.country = [...new Set([...entities.country, ...countries])];

//     const statuses = this.statusBank.filter(s => lower.includes(s));
//     entities.status = [...new Set([...entities.status, ...statuses])];

//     return entities;
//   }

//   extractNumbers(query) {
//     return (query.match(/\d+/g) || []).map(n => Number(n));
//   }
// }


// hariom code today

// import GroqClient from "../../llm/groqClient.js";
 
// export default class EntityExtractor {
//   constructor() {
//     this.client = new GroqClient();
 
//     this.skillBank = [
//       "python", "java", "javascript", "js", "node", "fastapi", "django",
//       "flask", "rdbms", "sql", "mysql", "postgres", "mongodb",
//       "machine learning", "ml", "deep learning",
//       "data analytics", "data science", "aws", "azure", "gcp",
//       "rave", "devops", "docker", "kubernetes",
//       "graphics", "design", "ui", "ux", "figma", "illustrator",
//       "power bi", "tableau", "excel",
//       "jira", "confluence", "trello", "asana",
//       "jenkins", "gitlab", "vmware", "spark", "hadoop"
//     ];
 
//     this.locationBank = [
//       "delhi", "new delhi", "noida", "gurgaon", "gurugram",
//       "mumbai", "pune", "bangalore", "hyderabad", "kolkata",
//       "chennai", "ahmedabad", "jaipur", "lucknow", "patna", "bengaluru"
//     ];
 
//     this.countryBank = [
//       "india", "germany", "united states", "usa", "uk", "england",
//       "canada", "singapore", "australia"
//     ];
 
//     this.statusBank = [
//       "scouting", "applied", "processing", "reviewing",
//       "shortlisted", "screening", "interviewing", "interview",
//       "scheduled", "rejected", "selected", "offered",
//       "hired", "on hold", "hold", "joined", "in progress",
//       "ongoing", "active", "in pipeline", "sourced"
//     ];
//   }
 
//   sanitizeArray(arr) {
//     if (!Array.isArray(arr)) return [];
//     return arr
//       .filter(x => typeof x === "string" && x.trim().length > 0)
//       .map(x => x.trim().toLowerCase());
//   }
 
//   // Normalize & format a phone string into canonical +91XXXXXXXXXX-like form
//   formatNormalizePhone(raw) {
//     if (!raw) return "";
//     // keep digits only
//     const digits = (raw + "").replace(/\D+/g, "");
//     // if digits length less than 10 -> discard
//     if (digits.length < 10) return "";
//     // take last 10 digits as the national number
//     const last10 = digits.slice(-10);
//     // if original had country code and it's not 91, we still fallback to +91 (system is India-centric)
//     return "+91" + last10;
//   }
 
//   // ============================================================
//   // MAIN EXTRACTION LOGIC
//   // ============================================================
//   async extract(query) {
//     const prompt = `
// Extract only structured JSON. If off-topic, return { "error": "subject_out_of_bound" }.
 
// Query: "${query}"
 
// JSON structure:
// {
//   "role": [], "skills": [], "tools": [], "tech_keywords": [],
//   "location": [], "state": [], "country": [], "status": [],
//   "languages": [], "companies": [], "education_keywords": [],
//   "notice_period": { "lte": null, "gte": null },
//   "ctc": { "lte": null, "gte": null },
//   "date_filters": [], "raw_numbers": [],
//   "exclude_location": [], "exclude_skills": [], "exclude_role": [],
//   "exclude_state": [], "exclude_country": [],
//   "person_name": []
// }
// `.trim();
 
//     // ---------------------------------------------
//     // RAW EMAIL EXTRACTION (before LLM)
//     // ---------------------------------------------
//     const emailRegex =
//       /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi;
 
//     const rawEmails = (query.match(emailRegex) || [])
//       .map(e => e.toLowerCase().trim());
 
//     // ---------------------------------------------
//     // RAW PHONE EXTRACTION (before LLM)
//     // Supports: +91 XXXXX, 9876543210, 091..., spaced/hyphen variants
//     // ---------------------------------------------
//     const phoneRegex =
//       /(?:\+?\d{1,3}[-\s]?)?(?:\d{10}|\d{3}[-\s]\d{3}[-\s]\d{4}|\d{2}[-\s]\d{4}[-\s]\d{4})/g;
 
//     const rawPhones = (query.match(phoneRegex) || [])
//       .map(p => p.trim());
 
//     // Clean accidental matches like short years and normalize to canonical form
//     const cleanPhones = rawPhones
//       .map(p => this.formatNormalizePhone(p))
//       .filter(Boolean); // remove empty
 
//     // ---------------------------------------------
//     // RUN LLM EXTRACTOR
//     // ---------------------------------------------
//     let parsed;
//     const result = await this.client.generate(prompt, {
//       temperature: 0,
//       max_tokens: 400
//     });
 
//     try {
//       const txt = result.text.trim();
//       const match = txt.match(/\{[\s\S]*\}/);
//       parsed = match ? JSON.parse(match[0]) : {};
//     } catch {
//       parsed = {};
//     }
 
//     if (parsed.error === "subject_out_of_bound") {
//       return { error: "subject_out_of_bound" };
//     }
 
//     parsed = this.sanitizeAll(parsed);
 
//     // ---------------- OR / AND operator detection ----------------
//     parsed.operator = this.detectOperator(query);
 
//     // ---------------- Fallback detections ----------------
//     parsed = this.applyFallbackDetections(query, parsed);
 
//     // Attach raw email + phone (normalized forms)
//     parsed.email = rawEmails;
//     parsed.phone = cleanPhones;
 
//     // ---------------- Name extraction ----------------
//     const qlower = query.toLowerCase();
//     const nameRegex =
//       /(?:candidate\s+name|name\s+(?:is|as|equals|=)?|named)\s*([a-zA-Z ]+)/i;
//     const nmMatch = qlower.match(nameRegex);
//     if (nmMatch) {
//       const nm = nmMatch[1].trim().toLowerCase();
//       if (!nm.includes("@")) parsed.person_name = [nm];
//     }
 
//     // ---------------- Single-word fallback for name ----------------
//     const sw = qlower.trim().toLowerCase();
//     if (
//       !parsed.person_name.length &&
//       sw.split(" ").length === 1 &&
//       sw.length > 2 &&
//       sw.length < 40 &&
//       !sw.includes("@")
//     ) {
//       parsed.person_name = [sw];
//     }
 
//     return this.sanitizeAll(parsed);
//   }
 
//   // ============================================================
//   // OPERATOR DETECTOR (OR / AND)
//   // ============================================================
//   detectOperator(query) {
//     const q = query.toLowerCase();
 
//     // OR patterns
//     if (
//       q.includes(" or ") ||
//       q.includes(" / ") ||
//       q.includes(" | ") ||
//       q.includes(" either ") ||
//       q.match(/\bor\b/g)?.length >= 1 ||
//       q.includes(",") // comma = OR in skill listing
//     ) {
//       return "OR";
//     }
 
//     // AND patterns
//     if (
//       q.includes(" and ") ||
//       q.includes(" all ") ||
//       q.includes(" both ") ||
//       q.includes(" every ")
//     ) {
//       return "AND";
//     }
 
//     return "AND"; // default safe fallback
//   }
 
//   // ============================================================
//   // SANITIZATION
//   // ============================================================
//   sanitizeAll(entities) {
//     if (!entities || typeof entities !== "object") entities = {};
 
//     const fields = [
//       "role", "skills", "tools", "tech_keywords",
//       "location", "state", "country", "status",
//       "languages", "companies", "education_keywords",
//       "date_filters", "exclude_location", "exclude_skills",
//       "exclude_role", "exclude_state", "exclude_country",
//       "person_name"
//     ];
 
//     for (const f of fields) {
//       entities[f] = this.sanitizeArray(entities[f]);
//     }
 
//     // email always array
//     if (!Array.isArray(entities.email)) {
//       entities.email = entities.email ? [entities.email] : [];
//     }
//     entities.email = entities.email
//       .filter(e => typeof e === "string" && e.trim().length > 0)
//       .map(e => e.toLowerCase().trim());
 
//     // phone always array, and normalize formatting
//     if (!Array.isArray(entities.phone)) {
//       entities.phone = entities.phone ? [entities.phone] : [];
//     }
 
//     entities.phone = entities.phone
//       .map(p => this.formatNormalizePhone(p))
//       .filter(Boolean);
 
//     return entities;
//   }
//   fallbackExtract(query) {
//     let entities = {
//       role: [], skills: [], tools: [], tech_keywords: [],
//       location: [], state: [], country: [], status: [],
//       languages: [], companies: [], education_keywords: [],
//       notice_period: { gte: null, lte: null },
//       ctc: { gte: null, lte: null },
//       date_filters: [], raw_numbers: this.extractNumbers(query),
//       exclude_location: [], exclude_skills: [],
//       exclude_role: [], exclude_state: [],
//       exclude_country: [], person_name: [],
//       email: [], phone: []
//     };
 
//     entities = this.applyFallbackDetections(query, entities);
//     return this.sanitizeAll(entities);
//   }
 
//   applyFallbackDetections(q, entities) {
//     const lower = q.toLowerCase();
 
//     const foundSkills = this.skillBank.filter(s =>
//       lower.includes(s.toLowerCase())
//     );
 
//     entities.skills = [...new Set([...entities.skills, ...foundSkills])];
 
//     // locations
//     const foundLoc = this.locationBank.filter(l =>
//       lower.includes(l.toLowerCase())
//     );
//     entities.location = [...new Set([...entities.location, ...foundLoc])];
 
//     // countries
//     const foundCountry = this.countryBank.filter(c =>
//       lower.includes(c.toLowerCase())
//     );
//     entities.country = [...new Set([...entities.country, ...foundCountry])];
 
//     // statuses
//     const foundStatus = this.statusBank.filter(s =>
//       lower.includes(s.toLowerCase())
//     );
//     entities.status = [...new Set([...entities.status, ...foundStatus])];
 
//     return entities;
//   }
 
//   extractNumbers(query) {
//     return (query.match(/\d+/g) || []).map(n => Number(n));
//   }
// }

// hariom 28 code

import GroqClient from "../../llm/groqClient.js";
 
export default class EntityExtractor {
  constructor() {
    this.client = new GroqClient();
 
    this.skillBank = [
      "python", "java", "javascript", "js", "node", "fastapi", "django",
      "flask", "rdbms", "sql", "mysql", "postgres", "mongodb",
      "machine learning", "ml", "deep learning",
      "data analytics", "data science", "aws", "azure", "gcp",
      "rave", "devops", "docker", "kubernetes",
      "graphics", "design", "ui", "ux", "figma", "illustrator",
      "power bi", "tableau", "excel",
      "jira", "confluence", "trello", "asana",
      "jenkins", "gitlab", "vmware", "spark", "hadoop"
    ];
 
    this.locationBank = [
      "delhi", "new delhi", "noida", "gurgaon", "gurugram",
      "mumbai", "pune", "bangalore", "hyderabad", "kolkata",
      "chennai", "ahmedabad", "jaipur", "lucknow", "patna", "bengaluru"
    ];
 
    this.countryBank = [
      "india", "germany", "united states", "usa", "uk", "england",
      "canada", "singapore", "australia"
    ];
 
    this.statusBank = [
      "scouting", "applied", "processing", "reviewing",
      "shortlisted", "screening", "interviewing", "interview",
      "scheduled", "rejected", "selected", "offered",
      "hired", "on hold", "hold", "joined", "in progress",
      "ongoing", "active", "in pipeline", "sourced"
    ];
  }
 
  sanitizeArray(arr) {
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(x => typeof x === "string" && x.trim().length > 0)
      .map(x => x.trim().toLowerCase());
  }
 
  // Normalize & format a phone string into canonical +91XXXXXXXXXX-like form
  formatNormalizePhone(raw) {
    if (!raw) return "";
    // keep digits only
    const digits = (raw + "").replace(/\D+/g, "");
    // if digits length less than 10 -> discard
    if (digits.length < 10) return "";
    // take last 10 digits as the national number
    const last10 = digits.slice(-10);
    // if original had country code and it's not 91, we still fallback to +91 (system is India-centric)
    return "+91" + last10;
  }

  // ==============================================
// UNIVERSAL ROLE FALLBACK EXTRACTION
// ==============================================
extractRoleFallback(query, parsed) {
  const q = query.toLowerCase().trim();

  let m;

  // "applied for X" or "applied to X"
  m = q.match(/applied\s+(?:for|to)\s+([a-z0-9 .&\-_/]+)/i);
  if (m) {
    parsed.role = [m[1].trim()];
    return parsed;
  }

  // "role of X"
  m = q.match(/role\s+of\s+([a-z0-9 .&\-_/]+)/i);
  if (m) {
    parsed.role = [m[1].trim()];
    return parsed;
  }

  // "for X role"
  m = q.match(/for\s+([a-z0-9 .&\-_/]+)\s+role/i);
  if (m) {
    parsed.role = [m[1].trim()];
    return parsed;
  }

  // "as a X"
  m = q.match(/as\s+(?:a|an)\s+([a-z0-9 .&\-_/]+)/i);
  if (m) {
    parsed.role = [m[1].trim()];
    return parsed;
  }

  // generic fallback: "<text> engineer|developer|architect|tester..."
  m = q.match(/([a-z0-9 .&\-_/]+)\s+(engineer|developer|architect|administrator|tester|consultant|specialist)/i);
  if (m) {
    parsed.role = [m[0].trim()];
    return parsed;
  }

  return parsed;
}

 
  // ============================================================
  // MAIN EXTRACTION LOGIC
  // ============================================================
  async extract(query) {
    const prompt = `
Extract only structured JSON. If off-topic, return { "error": "subject_out_of_bound" }.
 
Query: "${query}"
 
JSON structure:
{
  "role": [], "skills": [], "tools": [], "tech_keywords": [],
  "location": [], "state": [], "country": [], "status": [],
  "languages": [], "companies": [], "education_keywords": [],
  "ctc": { "lte": null, "gte": null },
  "date_filters": [], "raw_numbers": [],
  "exclude_location": [], "exclude_skills": [], "exclude_role": [],
  "exclude_state": [], "exclude_country": [],
  "person_name": [],"experience": { "lte": null, "gte": null },"notice_period": { "lte": null, "gte": null }
}
`.trim();
 
    // ---------------------------------------------
    // RAW EMAIL EXTRACTION (before LLM)
    // ---------------------------------------------
    const emailRegex =
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi;
 
    const rawEmails = (query.match(emailRegex) || [])
      .map(e => e.toLowerCase().trim());
 
    // ---------------------------------------------
    // RAW PHONE EXTRACTION (before LLM)
    // Supports: +91 XXXXX, 9876543210, 091..., spaced/hyphen variants
    // ---------------------------------------------
    const phoneRegex =
      /(?:\+?\d{1,3}[-\s]?)?(?:\d{10}|\d{3}[-\s]\d{3}[-\s]\d{4}|\d{2}[-\s]\d{4}[-\s]\d{4})/g;
 
    const rawPhones = (query.match(phoneRegex) || [])
      .map(p => p.trim());
 
    // Clean accidental matches like short years and normalize to canonical form
    const cleanPhones = rawPhones
      .map(p => this.formatNormalizePhone(p))
      .filter(Boolean); // remove empty
 
    // ---------------------------------------------
    // RUN LLM EXTRACTOR
    // ---------------------------------------------
    let parsed;
    const result = await this.client.generate(prompt, {
      temperature: 0,
      max_tokens: 400
    });
 
    try {
      const txt = result.text.trim();
      const match = txt.match(/\{[\s\S]*\}/);
      parsed = match ? JSON.parse(match[0]) : {};
    } catch {
      parsed = {};
    }
 
    if (parsed.error === "subject_out_of_bound") {
      return { error: "subject_out_of_bound" };
    }


    // --------------------------------------------
    // ⭐ MANUAL NOTICE PERIOD EXTRACTION (ADD HERE)
    // --------------------------------------------
    const lower = query.toLowerCase();
    
    // Matches: "notice period 30"
    const npMatch = lower.match(/notice\s*period\s*(\d{1,3})/);
    
    // Matches: "30 days notice"
    const daysMatch = lower.match(/(\d{1,3})\s*(day|days)\s*notice/);
    
    if (!parsed.notice_period) {
      parsed.notice_period = { gte: null, lte: null };
    }
    
    if (npMatch) {
      parsed.notice_period.lte = Number(npMatch[1]);
    }
    
    if (daysMatch) {
      parsed.notice_period.lte = Number(daysMatch[1]);
    }
 
    parsed = this.sanitizeAll(parsed);
 
    // ---------------- OR / AND operator detection ----------------
    parsed.operator = this.detectOperator(query);
 
    // ---------------- Fallback detections ----------------
    parsed = this.applyFallbackDetections(query, parsed);
 
    // Attach raw email + phone (normalized forms)
    parsed.email = rawEmails;
    parsed.phone = cleanPhones;
 
    // ---------------- Name extraction ----------------
    const qlower = query.toLowerCase();

    // ========= CLEAN QUERY BEFORE NAME EXTRACTION =========
// Remove skill phrases so name extraction is correct
let cleanQueryForName = query.toLowerCase();

if (parsed.skills?.length > 0) {
  for (const sk of parsed.skills) {
    const esc = sk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    cleanQueryForName = cleanQueryForName
      .replace(new RegExp(`having skill as ${esc}`, "gi"), "")
      .replace(new RegExp(`skill as ${esc}`, "gi"), "")
      .replace(new RegExp(`skill ${esc}`, "gi"), "")
      .replace(new RegExp(`${esc}`, "gi"), "");
  }
}

// Also remove filler words
cleanQueryForName = cleanQueryForName
  .replace(/\band\b|\bwith\b|\bhaving\b|\bskill\b|\bskills\b/gi, " ")
  .replace(/\s+/g, " ")
  .trim();
    const nameRegex =
      /(?:candidate\s+name|name\s+(?:is|as|equals|=)?|named)\s*([a-zA-Z ]+)/i;
    const nmMatch = qlower.match(nameRegex);
if (nmMatch) {
  let nm = nmMatch[1].trim().toLowerCase();

  // Keep only 1 or 2 tokens (safe)
  const tokens = nm.split(/\s+/).filter(Boolean);
  if (tokens.length >= 1 && tokens.length <= 2) {
    parsed.person_name = [tokens.join(" ")];
  }
}
 
    // ---------------- Single-word fallback for name ----------------
    const sw = qlower.trim().toLowerCase();
    if (
      !parsed.person_name.length &&
      sw.split(" ").length === 1 &&
      sw.length > 2 &&
      sw.length < 40 &&
      !sw.includes("@")
    ) {
      parsed.person_name = [sw];
    }

    parsed = this.extractRoleFallback(query, parsed);

    if (parsed.role && parsed.role.length > 0) {
  parsed.role = parsed.role.map(r => {
    return r
      .replace(/role of\s+/i, "")
      .replace(/for role of\s+/i, "")
      .replace(/position of\s+/i, "")
      .trim();
  });
}   
    parsed.raw_query = query;
    return this.sanitizeAll(parsed);
  }
 
  // ============================================================
  // OPERATOR DETECTOR (OR / AND)
  // ============================================================
  detectOperator(query) {
    const q = query.toLowerCase();
 
    // OR patterns
    if (
      q.includes(" or ") ||
      q.includes(" / ") ||
      q.includes(" | ") ||
      q.includes(" either ") ||
      q.match(/\bor\b/g)?.length >= 1 ||
      q.includes(",") // comma = OR in skill listing
    ) {
      return "OR";
    }
 
    // AND patterns
    if (
      q.includes(" and ") ||
      q.includes(" all ") ||
      q.includes(" both ") ||
      q.includes(" every ")
    ) {
      return "AND";
    }
 
    return "AND"; // default safe fallback
  }
 
  // ============================================================
  // SANITIZATION
  // ============================================================
  sanitizeAll(entities) {
    if (!entities || typeof entities !== "object") entities = {};
 
    const fields = [
      "role", "skills", "tools", "tech_keywords",
      "location", "state", "country", "status",
      "languages", "companies", "education_keywords",
      "date_filters", "exclude_location", "exclude_skills",
      "exclude_role", "exclude_state", "exclude_country",
      "person_name"
    ];

    
 
    for (const f of fields) {
      entities[f] = this.sanitizeArray(entities[f]);
    }
 
    // email always array
    if (!Array.isArray(entities.email)) {
      entities.email = entities.email ? [entities.email] : [];
    }
    entities.email = entities.email
      .filter(e => typeof e === "string" && e.trim().length > 0)
      .map(e => e.toLowerCase().trim());
 
    // phone always array, and normalize formatting
    if (!Array.isArray(entities.phone)) {
      entities.phone = entities.phone ? [entities.phone] : [];
    }
 
    entities.phone = entities.phone
      .map(p => this.formatNormalizePhone(p))
      .filter(Boolean);

    // ---- EXPERIENCE NORMALIZATION ----
if (!entities.experience || typeof entities.experience !== "object") {
  entities.experience = { gte: null, lte: null };
} else {

  const q = (entities.raw_query || "").toLowerCase();

  // Check if query explicitly mentions years (3 years, 3 yrs, 3 y, etc)
  const yearsMentioned =
    q.includes("year") ||
    q.includes("yrs") ||
    q.includes("yr") ||
    q.includes("y/o") ||
    q.includes("years");

  // Convert gte
  if (entities.experience.gte !== null) {
    let val = Number(entities.experience.gte);
    if (!isNaN(val)) {
      if (yearsMentioned) val = val * 12;   // convert years → months
      entities.experience.gte = val;
    } else {
      entities.experience.gte = null;
    }
  }

  // Convert lte
  if (entities.experience.lte !== null) {
    let val = Number(entities.experience.lte);
    if (!isNaN(val)) {
      if (yearsMentioned) val = val * 12;   // convert years → months
      entities.experience.lte = val;
    } else {
      entities.experience.lte = null;
    }
  }
}


// ---- NOTICE PERIOD NORMALIZATION ----
if (!entities.notice_period || typeof entities.notice_period !== "object") {
  entities.notice_period = { gte: null, lte: null };
} else {
  if (entities.notice_period.gte !== null) {
    entities.notice_period.gte = Number(entities.notice_period.gte);
    if (isNaN(entities.notice_period.gte)) entities.notice_period.gte = null;
  }
  if (entities.notice_period.lte !== null) {
    entities.notice_period.lte = Number(entities.notice_period.lte);
    if (isNaN(entities.notice_period.lte)) entities.notice_period.lte = null;
  }
}

 
    return entities;
  }
  fallbackExtract(query) {
    let entities = {
      role: [], skills: [], tools: [], tech_keywords: [],
      location: [], state: [], country: [], status: [],
      languages: [], companies: [], education_keywords: [],
      notice_period: { gte: null, lte: null },
      ctc: { gte: null, lte: null },
      date_filters: [], raw_numbers: this.extractNumbers(query),
      exclude_location: [], exclude_skills: [],
      exclude_role: [], exclude_state: [],
      exclude_country: [], person_name: [],
      email: [], phone: []
    };
 
    entities = this.applyFallbackDetections(query, entities);
    return this.sanitizeAll(entities);
  }
 
  applyFallbackDetections(q, entities) {
    const lower = q.toLowerCase();
 
const foundSkills = this.skillBank.filter(s => {
  const pattern = new RegExp(`\\b${s}\\b`, "i");
  return pattern.test(lower);
});
 
    entities.skills = [...new Set([...entities.skills, ...foundSkills])];
 
    // locations
    const foundLoc = this.locationBank.filter(l =>
      lower.includes(l.toLowerCase())
    );
    entities.location = [...new Set([...entities.location, ...foundLoc])];
 
    // countries
    const foundCountry = this.countryBank.filter(c =>
      lower.includes(c.toLowerCase())
    );
    entities.country = [...new Set([...entities.country, ...foundCountry])];
 
    // statuses
    const foundStatus = this.statusBank.filter(s =>
      lower.includes(s.toLowerCase())
    );
    entities.status = [...new Set([...entities.status, ...foundStatus])];
 
    return entities;
  }
 
  extractNumbers(query) {
    return (query.match(/\d+/g) || []).map(n => Number(n));
  }
}




