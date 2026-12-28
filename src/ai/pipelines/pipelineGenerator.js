// // src/ai/pipelines/pipelineGenerator.js

// export default class PipelineGenerator {
//   constructor() {}

//   build(intent, entities = {}) {
//     // Ensure valid entity object
//     if (!entities || typeof entities !== "object") {
//       return this.defaultPipeline();
//     }

//     // Clean incoming entities
//     const e = this.sanitizeEntities(entities);

//     // Collect filters
//     const filters = [];

//     // Apply negative filters
//     this.applyNegativeFilters(filters, e);

//     // Apply positive filters
//     this.applyPositiveFilters(filters, intent, e);

//     // If NO filters → return ALL candidates
//     if (filters.length === 0) {
//       return this.defaultPipeline();
//     }

//     // Normal filtered search
//     return [
//       { $match: { $and: filters } },
//       { $sort: { updated_at: -1 } }
//     ];
//   }

//   // -----------------------------------------------------
//   // DEFAULT PIPELINE → return ALL candidates
//   // -----------------------------------------------------
//   defaultPipeline() {
//     return [
//       { $match: {} },
//       { $sort: { updated_at: -1 } }
//     ];
//   }

//   // -----------------------------------------------------
//   // SANITIZERS & HELPERS
//   // -----------------------------------------------------
//   sanitizeEntities(entities) {
//     const copy = { ...entities };

//     const arrFields = [
//       "role", "skills", "tools", "tech_keywords",
//       "location", "state", "country",
//       "status", "languages", "companies",
//       "education_keywords",
//       "exclude_location", "exclude_skills",
//       "exclude_role", "exclude_state", "exclude_country",
//       "date_filters"
//     ];

//     for (const f of arrFields) {
//       copy[f] = Array.isArray(copy[f])
//         ? copy[f].map(v => typeof v === "string" ? v.trim() : "").filter(Boolean)
//         : [];
//     }

//     copy.notice_period = copy.notice_period || { lte: null, gte: null };
//     copy.ctc = copy.ctc || { lte: null, gte: null };

//     return copy;
//   }

//   escapeRegexPattern(s) {
//     if (typeof s !== "string") return "";
//     return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
//   }

//   regexObjFromTerm(term) {
//     const pattern = this.escapeRegexPattern(term);
//     return pattern ? { $regex: pattern, $options: "i" } : null;
//   }

//   // -----------------------------------------------------
//   // NEGATIVE FILTERS
//   // -----------------------------------------------------
//   applyNegativeFilters(filters, e) {
//     const regexList = (arr) =>
//       arr.map(v => new RegExp(this.escapeRegexPattern(v), "i")).filter(Boolean);

//     if (e.exclude_location.length)
//       filters.push({ location: { $nin: regexList(e.exclude_location) } });

//     if (e.exclude_role.length)
//       filters.push({ role: { $nin: regexList(e.exclude_role) } });

//     if (e.exclude_skills.length) {
//       const joined = e.exclude_skills.map(s => this.escapeRegexPattern(s)).join("|");
//       if (joined) filters.push({ semantic_text: { $not: { $regex: joined, $options: "i" } } });
//     }

//     if (e.exclude_state.length)
//       filters.push({ state: { $nin: regexList(e.exclude_state) } });

//     if (e.exclude_country.length)
//       filters.push({ country: { $nin: regexList(e.exclude_country) } });
//   }

//   // -----------------------------------------------------
//   // POSITIVE FILTERS
//   // -----------------------------------------------------
//   applyPositiveFilters(filters, intent, e) {
//     const regexList = (arr) =>
//       arr.map(v => new RegExp(this.escapeRegexPattern(v), "i")).filter(Boolean);

//     // ROLE
//     if (e.role.length)
//       filters.push({ role: { $in: regexList(e.role) } });

//     // SKILLS, TOOLS, TECH, EDUCATION, COMPANIES, LANGUAGES
//     const multiTextFields = [
//       "skills",
//       "tools",
//       "tech_keywords",
//       "education_keywords",
//       "companies",
//       "languages"
//     ];

//     multiTextFields.forEach(field => {
//       e[field].forEach(val => {
//         const ro = this.regexObjFromTerm(val);
//         if (ro) filters.push({ semantic_text: ro });
//       });
//     });

//     // LOCATION
//     if (e.location.length)
//       filters.push({ location: { $in: regexList(e.location) } });

//     // STATE
//     if (e.state.length)
//       filters.push({ state: { $in: regexList(e.state) } });

//     // COUNTRY
//     if (e.country.length)
//       filters.push({ country: { $in: regexList(e.country) } });

//     // STATUS
//     if (e.status.length)
//       filters.push({ status: { $in: regexList(e.status) } });

//     // NOTICE PERIOD TARGETING KEYWORDS ONLY
//     if (e.notice_period.gte !== null || e.notice_period.lte !== null)
//       filters.push({ semantic_text: { $regex: "notice|period|days", $options: "i" } });

//     // CTC TARGET
//     if (e.ctc.gte !== null || e.ctc.lte !== null)
//       filters.push({ semantic_text: { $regex: "ctc|salary", $options: "i" } });

//     // DATE FILTERS
//     if (e.date_filters.length) {
//       const joined = e.date_filters.map(d => this.escapeRegexPattern(d)).join("|");
//       filters.push({ semantic_text: { $regex: joined, $options: "i" } });
//     }
//   }
// }

// src/ai/pipelines/pipelineGenerator.js

// export default class PipelineGenerator {
//   constructor() {}

//   build(intent, entities = {}) {
//     if (!entities || typeof entities !== "object") {
//       return this.defaultPipeline();
//     }

//     const e = this.sanitizeEntities(entities);
//     const filters = [];

//     this.applyNegativeFilters(filters, e);
//     this.applyPositiveFilters(filters, intent, e);

//     if (filters.length === 0) {
//       return this.defaultPipeline();
//     }

//     return [
//       { $match: { $and: filters } },
//       { $sort: { updated_at: -1 } }
//     ];
//   }

//   defaultPipeline() {
//     return [
//       { $match: {} },
//       { $sort: { updated_at: -1 } }
//     ];
//   }

//   sanitizeEntities(entities) {
//     const copy = { ...entities };

//     const arr = [
//       "role", "skills", "tools", "tech_keywords",
//       "location", "state", "country",
//       "status", "languages", "companies",
//       "education_keywords",
//       "exclude_location", "exclude_skills",
//       "exclude_role", "exclude_state", "exclude_country",
//       "date_filters"
//     ];

//     for (const f of arr) {
//       copy[f] = Array.isArray(copy[f])
//         ? copy[f].map((v) => (typeof v === "string" ? v.trim() : "")).filter(Boolean)
//         : [];
//     }

//     copy.notice_period = copy.notice_period || { gte: null, lte: null };
//     copy.ctc = copy.ctc || { gte: null, lte: null };

//     return copy;
//   }

//   escapeRegexPattern(s) {
//     if (typeof s !== "string") return "";
//     return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
//   }

//   regexObjFromTerm(term) {
//     const pattern = this.escapeRegexPattern(term);
//     return pattern ? { $regex: pattern, $options: "i" } : null;
//   }

//   // -------- MONGO NEGATIVE FILTERS (FOR DEBUG) --------
//   applyNegativeFilters(filters, e) {
//     const regexList = (arr) =>
//       arr.map((v) => new RegExp(this.escapeRegexPattern(v), "i")).filter(Boolean);

//     if (e.exclude_location.length)
//       filters.push({ location: { $nin: regexList(e.exclude_location) } });

//     if (e.exclude_role.length)
//       filters.push({ role: { $nin: regexList(e.exclude_role) } });

//     if (e.exclude_skills.length) {
//       const joined = e.exclude_skills.map((s) => this.escapeRegexPattern(s)).join("|");
//       if (joined)
//         filters.push({ semantic_text: { $not: { $regex: joined, $options: "i" } } });
//     }

//     if (e.exclude_state.length)
//       filters.push({ state: { $nin: regexList(e.exclude_state) } });

//     if (e.exclude_country.length)
//       filters.push({ country: { $nin: regexList(e.exclude_country) } });
//   }

//   // -------- MONGO POSITIVE FILTERS (FOR DEBUG) --------
//   applyPositiveFilters(filters, intent, e) {
//     const regexList = (arr) =>
//       arr.map((v) => new RegExp(this.escapeRegexPattern(v), "i")).filter(Boolean);

//     if (e.role.length) filters.push({ role: { $in: regexList(e.role) } });

//     const multi = [
//       "skills",
//       "tools",
//       "tech_keywords",
//       "education_keywords",
//       "companies",
//       "languages"
//     ];

//     multi.forEach((field) => {
//       e[field].forEach((val) => {
//         const ro = this.regexObjFromTerm(val);
//         if (ro) filters.push({ semantic_text: ro });
//       });
//     });

//     if (e.location.length) filters.push({ location: { $in: regexList(e.location) } });
//     if (e.state.length) filters.push({ state: { $in: regexList(e.state) } });
//     if (e.country.length) filters.push({ country: { $in: regexList(e.country) } });
//     if (e.status.length) filters.push({ status: { $in: regexList(e.status) } });

//     if (e.notice_period.gte !== null || e.notice_period.lte !== null)
//       filters.push({ semantic_text: { $regex: "notice|period|days", $options: "i" } });

//     if (e.ctc.gte !== null || e.ctc.lte !== null)
//       filters.push({ semantic_text: { $regex: "ctc|salary", $options: "i" } });

//     if (e.date_filters.length) {
//       const joined = e.date_filters.map((d) => this.escapeRegexPattern(d)).join("|");
//       filters.push({ semantic_text: { $regex: joined, $options: "i" } });
//     }
//   }

//   // ------------------------------------------------------------
//   // FINAL: BUILD PINECONE METADATA FILTER
//   // ------------------------------------------------------------
//   buildMetadataFilter(entities = {}) {
//     const e = this.sanitizeEntities(entities);
//     const and = [];

//     const norm = (arr) =>
//       arr.map((v) => (typeof v === "string" ? v.trim() : v)).filter(Boolean);

//     if (e.role.length) and.push({ role: { $in: norm(e.role) } });
//     if (e.location.length) and.push({ location: { $in: norm(e.location) } });
//     if (e.state.length) and.push({ state: { $in: norm(e.state) } });
//     if (e.country.length) and.push({ country: { $in: norm(e.country) } });
//     if (e.status.length) and.push({ status: { $in: norm(e.status) } });

//     if (e.notice_period.gte !== null || e.notice_period.lte !== null) {
//       const np = {};
//       if (e.notice_period.gte !== null) np.$gte = e.notice_period.gte;
//       if (e.notice_period.lte !== null) np.$lte = e.notice_period.lte;
//       and.push({ "Notice Period Days": np });
//     }

//     if (e.ctc.gte !== null || e.ctc.lte !== null) {
//       const range = {};
//       if (e.ctc.gte !== null) range.$gte = e.ctc.gte;
//       if (e.ctc.lte !== null) range.$lte = e.ctc.lte;
//       and.push({ CTC_INR: range });
//     }

//     if (e.languages.length) {
//       and.push({ languages: { $in: norm(e.languages) } });
//     }

//     if (and.length === 0) return {};
//     return { $and: and };
//   }
// }

// 21 nov 2025

// src/ai/pipelines/pipelineGenerator.js

// export default class PipelineGenerator {
//   constructor() {}

//   build(intent, entities = {}) {
//     if (!entities || typeof entities !== "object") {
//       return this.defaultPipeline();
//     }

//     const e = this.sanitizeEntities(entities);
//     const filters = [];

//     this.applyNegativeFilters(filters, e);
//     this.applyPositiveFilters(filters, intent, e);

//     if (filters.length === 0) {
//       return this.defaultPipeline();
//     }

//     return [
//       { $match: { $and: filters } },
//       { $sort: { updated_at: -1 } }
//     ];
//   }

//   defaultPipeline() {
//     return [
//       { $match: {} },
//       { $sort: { updated_at: -1 } }
//     ];
//   }

//   sanitizeEntities(entities) {
//     const copy = { ...entities };

//     const arr = [
//       "role", "skills", "tools", "tech_keywords",
//       "location", "state", "country",
//       "status", "languages", "companies",
//       "education_keywords",
//       "exclude_location", "exclude_skills",
//       "exclude_role", "exclude_state", "exclude_country",
//       "date_filters"
//     ];

//     for (const f of arr) {
//       copy[f] = Array.isArray(copy[f])
//         ? copy[f].map((v) => (typeof v === "string" ? v.trim() : "")).filter(Boolean)
//         : [];
//     }

//     copy.notice_period = copy.notice_period || { gte: null, lte: null };
//     copy.ctc = copy.ctc || { gte: null, lte: null };

//     return copy;
//   }

//   escapeRegexPattern(s) {
//     if (typeof s !== "string") return "";
//     return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
//   }

//   regexObjFromTerm(term) {
//     const pattern = this.escapeRegexPattern(term);
//     return pattern ? { $regex: pattern, $options: "i" } : null;
//   }

//   // -------- MONGO NEGATIVE FILTERS (FOR DEBUG) --------
//   applyNegativeFilters(filters, e) {
//     const regexList = (arr) =>
//       arr.map((v) => new RegExp(this.escapeRegexPattern(v), "i")).filter(Boolean);

//     if (e.exclude_location.length)
//       filters.push({ location: { $nin: regexList(e.exclude_location) } });

//     if (e.exclude_role.length)
//       filters.push({ role: { $nin: regexList(e.exclude_role) } });

//     if (e.exclude_skills.length) {
//       const joined = e.exclude_skills.map((s) => this.escapeRegexPattern(s)).join("|");
//       if (joined)
//         filters.push({ semantic_text: { $not: { $regex: joined, $options: "i" } } });
//     }

//     if (e.exclude_state.length)
//       filters.push({ state: { $nin: regexList(e.exclude_state) } });

//     if (e.exclude_country.length)
//       filters.push({ country: { $nin: regexList(e.exclude_country) } });
//   }

//   // -------- MONGO POSITIVE FILTERS (FOR DEBUG) --------
//   applyPositiveFilters(filters, intent, e) {
//     const regexList = (arr) =>
//       arr.map((v) => new RegExp(this.escapeRegexPattern(v), "i")).filter(Boolean);

//     if (e.role.length) filters.push({ role: { $in: regexList(e.role) } });

//     const multi = [
//       "skills",
//       "tools",
//       "tech_keywords",
//       "education_keywords",
//       "companies",
//       "languages"
//     ];

//     multi.forEach((field) => {
//       e[field].forEach((val) => {
//         const ro = this.regexObjFromTerm(val);
//         if (ro) filters.push({ semantic_text: ro });
//       });
//     });

//     if (e.location.length) filters.push({ location: { $in: regexList(e.location) } });
//     if (e.state.length) filters.push({ state: { $in: regexList(e.state) } });
//     if (e.country.length) filters.push({ country: { $in: regexList(e.country) } });
//     if (e.status.length) filters.push({ status: { $in: regexList(e.status) } });

//     if (e.notice_period.gte !== null || e.notice_period.lte !== null)
//       filters.push({ semantic_text: { $regex: "notice|period|days", $options: "i" } });

//     if (e.ctc.gte !== null || e.ctc.lte !== null)
//       filters.push({ semantic_text: { $regex: "ctc|salary", $options: "i" } });

//     if (e.date_filters.length) {
//       const joined = e.date_filters.map((d) => this.escapeRegexPattern(d)).join("|");
//       filters.push({ semantic_text: { $regex: joined, $options: "i" } });
//     }
//   }

//   // ------------------------------------------------------------
//   // FINAL: BUILD PINECONE METADATA FILTER
//   // ------------------------------------------------------------
//   buildMetadataFilter(entities = {}) {
//     const e = this.sanitizeEntities(entities);

//     // Build an array of simple equality/in checks that Pinecone can use.
//     // We'll return an object that contains $and: [ { field: { $in: [...] } }, ... ]
//     const and = [];

//     const norm = (arr) =>
//       arr.map((v) => (typeof v === "string" ? v.trim() : v)).filter(Boolean);

//     if (e.role.length) and.push({ role: { $in: norm(e.role) } });
//     if (e.location.length) and.push({ location_norm: { $in: norm(e.location).map(s => s.toLowerCase()) } });
//     if (e.state.length) and.push({ state_norm: { $in: norm(e.state).map(s => s.toLowerCase()) } });
//     if (e.country.length) and.push({ country_norm: { $in: norm(e.country).map(s => s.toLowerCase()) } });
//     if (e.status.length) and.push({ status: { $in: norm(e.status).map(s => s.toLowerCase()) } });

//     if (e.skills.length) {
//       // match any of the skills exactly within metadata array field "skills"
//       and.push({ skills: { $in: norm(e.skills).map(s => s.toLowerCase()) } });
//     }

//     if (e.notice_period.gte !== null || e.notice_period.lte !== null) {
//       const np = {};
//       if (e.notice_period.gte !== null) np.$gte = e.notice_period.gte;
//       if (e.notice_period.lte !== null) np.$lte = e.notice_period.lte;
//       and.push({ "Notice Period Days": np });
//     }

//     if (e.ctc.gte !== null || e.ctc.lte !== null) {
//       const range = {};
//       if (e.ctc.gte !== null) range.$gte = e.ctc.gte;
//       if (e.ctc.lte !== null) range.$lte = e.ctc.lte;
//       and.push({ CTC_INR: range });
//     }

//     if (and.length === 0) return {};
//     return { $and: and };
//   }
// }

// src/ai/pipelines/pipelineGenerator.js

// export default class PipelineGenerator {
//   constructor() {}

//   build(intent, entities = {}) {
//     if (!entities || typeof entities !== "object") {
//       return this.defaultPipeline();
//     }

//     const e = this.sanitizeEntities(entities);
//     const filters = [];

//     this.applyNegativeFilters(filters, e);
//     this.applyPositiveFilters(filters, intent, e);

//     if (filters.length === 0) {
//       return this.defaultPipeline();
//     }

//     return [
//       { $match: { $and: filters } },
//       { $sort: { updated_at: -1 } }
//     ];
//   }

//   defaultPipeline() {
//     return [
//       { $match: {} },
//       { $sort: { updated_at: -1 } }
//     ];
//   }

//   sanitizeEntities(entities) {
//     const copy = { ...entities };

//     const fields = [
//       "role", "Skills", "tools", "tech_keywords",
//       "location", "state", "country",
//       "status", "languages", "companies",
//       "education_keywords",
//       "exclude_location", "exclude_skills",
//       "exclude_role", "exclude_state", "exclude_country",
//       "date_filters"
//     ];

//     for (const f of fields) {
//       copy[f] = Array.isArray(copy[f])
//         ? copy[f].map((v) => (typeof v === "string" ? v.trim().toLowerCase() : "")).filter(Boolean)
//         : [];
//     }

//     copy.notice_period = copy.notice_period || { gte: null, lte: null };
//     copy.ctc = copy.ctc || { gte: null, lte: null };

//     return copy;
//   }

//   escapeRegexPattern(s) {
//     if (typeof s !== "string") return "";
//     return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
//   }

//   regexObjFromTerm(term) {
//     const pattern = this.escapeRegexPattern(term);
//     return pattern ? { $regex: pattern, $options: "i" } : null;
//   }

//   applyNegativeFilters(filters, e) {
//     const regexList = (arr) =>
//       arr.map((v) => new RegExp(this.escapeRegexPattern(v), "i")).filter(Boolean);

//     if (e.exclude_location.length)
//       filters.push({ location: { $nin: regexList(e.exclude_location) } });

//     if (e.exclude_role.length)
//       filters.push({ role: { $nin: regexList(e.exclude_role) } });

//     if (e.exclude_skills.length) {
//       const joined = e.exclude_skills.map((s) => this.escapeRegexPattern(s)).join("|");
//       if (joined)
//         filters.push({ semantic_text: { $not: { $regex: joined, $options: "i" } } });
//     }

//     if (e.exclude_state.length)
//       filters.push({ state: { $nin: regexList(e.exclude_state) } });

//     if (e.exclude_country.length)
//       filters.push({ country: { $nin: regexList(e.exclude_country) } });
//   }

//   applyPositiveFilters(filters, intent, e) {
//     const regexList = (arr) =>
//       arr.map((v) => new RegExp(this.escapeRegexPattern(v), "i")).filter(Boolean);

//     // ROLE
//     if (e.role.length) filters.push({ role: { $in: regexList(e.role) } });

//     // MULTI-TERM semantic filters
//     const multi = [
//       "skills",
//       "tools",
//       "tech_keywords",
//       "education_keywords",
//       "companies",
//       "languages"
//     ];

//     multi.forEach((field) => {
//       e[field].forEach((val) => {
//         const ro = this.regexObjFromTerm(val);
//         if (ro) filters.push({ semantic_text: ro });
//       });
//     });

//     // LOCATION (SOFT)
//     if (e.location.length) {
//       filters.push({
//         semantic_text: { $regex: e.location.join("|"), $options: "i" }
//       });
//     }

//     // STATE and COUNTRY (reliable)
//     if (e.state.length) filters.push({ state: { $in: regexList(e.state) } });
//     if (e.country.length) filters.push({ country: { $in: regexList(e.country) } });

//     // STATUS soft match
//     if (e.status.length) {
//       filters.push({ status: { $in: regexList(e.status) } });
//     }

//     if (e.notice_period.gte !== null || e.notice_period.lte !== null) {
//       filters.push({ semantic_text: { $regex: "notice|period|days", $options: "i" } });
//     }

//     if (e.ctc.gte !== null || e.ctc.lte !== null) {
//       filters.push({ semantic_text: { $regex: "ctc|salary", $options: "i" } });
//     }

//     if (e.date_filters.length) {
//       const joined = e.date_filters.map((d) => this.escapeRegexPattern(d)).join("|");
//       filters.push({ semantic_text: { $regex: joined, $options: "i" } });
//     }
//   }

//   // ---------------------------
//   // PINECONE METADATA FILTER
//   // ---------------------------
//   buildMetadataFilter(entities = {}) {
//     const e = this.sanitizeEntities(entities);
//     const and = [];

//     const norm = (arr) =>
//       arr.map((v) => (typeof v === "string" ? v.trim().toLowerCase() : "")).filter(Boolean);

//     // STRONG METADATA FILTERS ONLY

//     if (e.role.length) and.push({ role: { $in: norm(e.role) } });

//     if (e.skills.length) {
//       and.push({ skills: { $in: norm(e.skills) } });
//     }

//     if (e.country.length)
//       and.push({ country_norm: { $in: norm(e.country) } });

//     if (e.state.length)
//       and.push({ state_norm: { $in: norm(e.state) } });

//     if (e.notice_period.gte !== null || e.notice_period.lte !== null) {
//       const np = {};
//       if (e.notice_period.gte !== null) np.$gte = e.notice_period.gte;
//       if (e.notice_period.lte !== null) np.$lte = e.notice_period.lte;
//       and.push({ "Notice Period Days": np });
//     }

//     if (e.ctc.gte !== null || e.ctc.lte !== null) {
//       const range = {};
//       if (e.ctc.gte !== null) range.$gte = e.ctc.gte;
//       if (e.ctc.lte !== null) range.$lte = e.ctc.lte;
//       and.push({ CTC_INR: range });
//     }

//     if (and.length === 0) return {};
//     return { $and: and };
//   }
// }


// 26 nov 2025

// src/pipelines/pipelineGenerator.js

// export default class PipelineGenerator {
//   constructor() {}

//   build(intent, entities = {}) {
//     if (!entities || typeof entities !== "object") {
//       return this.defaultPipeline();
//     }

//     const e = this.sanitizeEntities(entities);
//     const filters = [];

//     this.applyNegative(filters, e);
//     this.applyPositive(filters, e);

//     if (!filters.length) return this.defaultPipeline();

//     return [
//       { $match: { $and: filters } },
//       { $sort: { updated_at: -1 } },
//     ];
//   }

//   defaultPipeline() {
//     return [{ $match: {} }, { $sort: { updated_at: -1 } }];
//   }

//   sanitizeEntities(entities) {
//     const copy = { ...entities };

//     const fields = [
//       "role",
//       "skills",
//       "location",
//       "status",
//       "companies",
//       "education_keywords",
//       "exclude_location",
//       "exclude_skills",
//       "exclude_role",
//       "exclude_country",
//     ];

//     for (const f of fields) {
//       copy[f] = Array.isArray(copy[f])
//         ? copy[f].map((v) => v.toLowerCase().trim()).filter(Boolean)
//         : [];
//     }

//     copy.ctc = copy.ctc || { gte: null, lte: null };

//     return copy;
//   }

//   // ---------------- NEGATIVE FILTERS ----------------
//   applyNegative(filters, e) {
//     const regexList = (arr) =>
//       arr.map((v) => new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));

//     if (e.exclude_location.length)
//       filters.push({ current_location: { $nin: regexList(e.exclude_location) } });

//     if (e.exclude_role.length)
//       filters.push({ job_title: { $nin: regexList(e.exclude_role) } });

//     if (e.exclude_skills.length)
//       filters.push({ skills: { $nin: e.exclude_skills } });

//     if (e.exclude_country.length)
//       filters.push({ nationality: { $nin: regexList(e.exclude_country) } });
//   }

//   // ---------------- POSITIVE FILTERS ----------------
//   applyPositive(filters, e) {
//     const regexObj = (v) => ({
//       $regex: v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
//       $options: "i",
//     });

//     if (e.role.length)
//       filters.push({ job_title: { $in: e.role.map(regexObj) } });

//     if (e.skills.length)
//       filters.push({ skills: { $in: e.skills } });

//     if (e.location.length)
//       filters.push({ current_location: { $in: e.location.map(regexObj) } });

//     if (e.status.length)
//       filters.push({ current_stage: { $in: e.status.map(regexObj) } });

//     if (e.companies.length)
//       filters.push({ previous_company: { $in: e.companies.map(regexObj) } });

//     if (e.education_keywords.length)
//       filters.push({ school_college: { $in: e.education_keywords.map(regexObj) } });

//     if (e.ctc.lte || e.ctc.gte) {
//       const range = {};
//       if (e.ctc.gte) range.$gte = e.ctc.gte;
//       if (e.ctc.lte) range.$lte = e.ctc.lte;
//       filters.push({ expected_salary: range });
//     }
//   }

//   // ---------------- PINECONE METADATA FILTER ----------------
//   buildMetadataFilter(entities = {}) {
//     const e = this.sanitizeEntities(entities);
//     const and = [];

//     const norm = (arr) => arr.map((v) => v.toLowerCase());

//     if (e.role.length)
//       and.push({ job_title: { $in: norm(e.role) } });

//     if (e.skills.length)
//       and.push({ skills: { $in: norm(e.skills) } });

//     if (e.location.length)
//       and.push({ current_location: { $in: norm(e.location) } });

//     if (e.status.length)
//       and.push({ current_stage: { $in: norm(e.status) } });

//     if (e.companies.length)
//       and.push({ previous_company: { $in: norm(e.companies) } });

//     if (e.education_keywords.length)
//       and.push({ school_college: { $in: norm(e.education_keywords) } });

//     if (!and.length) return {};
//     return { $and: and };
//   }
// }

// export default class PipelineGenerator {
//   constructor() {}

//   // ==========================================================
//   // DETECT AND / OR BASED ON QUERY
//   // ==========================================================
//   detectOperator(rawQuery = "") {
//     const q = rawQuery.toLowerCase();

//     if (q.includes(" and ") || q.includes(" all ") || q.includes(" both "))
//       return "AND";

//     if (
//       q.includes(" or ") ||
//       q.includes(" either ") ||
//       q.includes(" / ") ||
//       q.includes(" | ")
//     )
//       return "OR";

//     // Default safest behavior
//     return "AND";
//   }

//   // ==========================================================
//   // BUILD PIPELINE (Mongo-like)
//   // ==========================================================
//   build(intent, entities = {}, operator = "AND") {
//     if (!entities || typeof entities !== "object") {
//       return this.defaultPipeline();
//     }

//     const e = this.sanitizeEntities(entities);
//     const filters = [];

//     this.applyNegative(filters, e);
//     this.applyPositive(filters, e, operator);

//     if (!filters.length) return this.defaultPipeline();

//     return [
//       { $match: { $and: filters } },
//       { $sort: { updated_at: -1 } }
//     ];
//   }

//   defaultPipeline() {
//     return [{ $match: {} }, { $sort: { updated_at: -1 } }];
//   }

//   // ==========================================================
//   // SANITIZE ENTITIES
//   // ==========================================================
//   sanitizeEntities(entities) {
//     const copy = { ...entities };

//     const fields = [
//       "role",
//       "skills",
//       "location",
//       "status",
//       "companies",
//       "education_keywords",
//       "exclude_location",
//       "exclude_skills",
//       "exclude_role",
//       "exclude_country"
//     ];

//     for (const f of fields) {
//       copy[f] = Array.isArray(copy[f])
//         ? copy[f].map(v => v.toLowerCase().trim()).filter(Boolean)
//         : [];
//     }

//     copy.ctc = copy.ctc || { gte: null, lte: null };
//     return copy;
//   }

//   // ==========================================================
//   // NEGATIVE FILTERS
//   // ==========================================================
//   applyNegative(filters, e) {
//     const regexList = arr =>
//       arr.map(v => new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));

//     if (e.exclude_location.length)
//       filters.push({ current_location: { $nin: regexList(e.exclude_location) } });

//     if (e.exclude_role.length)
//       filters.push({ job_title: { $nin: regexList(e.exclude_role) } });

//     if (e.exclude_skills.length)
//       filters.push({ skills: { $nin: e.exclude_skills } });

//     if (e.exclude_country.length)
//       filters.push({ nationality: { $nin: regexList(e.exclude_country) } });
//   }

//   // ==========================================================
//   // POSITIVE FILTERS (Mongo pipeline only)
//   // ==========================================================
//   applyPositive(filters, e, operator = "AND") {
//     const regexObj = v => ({
//       $regex: v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
//       $options: "i"
//     });

//     const buildCondition = arr =>
//       operator === "AND" ? { $all: arr } : { $in: arr };

//     if (e.role.length)
//       filters.push({ job_title: buildCondition(e.role.map(regexObj)) });

//     if (e.skills.length)
//       filters.push({ skills: buildCondition(e.skills) });

//     if (e.location.length)
//       filters.push({ current_location: buildCondition(e.location.map(regexObj)) });

//     if (e.status.length)
//       filters.push({ current_stage: buildCondition(e.status.map(regexObj)) });

//     if (e.companies.length)
//       filters.push({ previous_company: buildCondition(e.companies.map(regexObj)) });

//     if (e.education_keywords.length)
//       filters.push({ school_college: buildCondition(e.education_keywords.map(regexObj)) });

//     if (e.ctc.lte || e.ctc.gte) {
//       const range = {};
//       if (e.ctc.gte) range.$gte = e.ctc.gte;
//       if (e.ctc.lte) range.$lte = e.ctc.lte;
//       filters.push({ expected_salary: range });
//     }
//   }

//   // ==========================================================
//   // PINECONE METADATA FILTER (NO $all ALLOWED)
//   // ==========================================================
//   buildMetadataFilter(entities = {}, operator = "AND") {
//     const e = this.sanitizeEntities(entities);
//     const and = [];

//     const norm = arr => arr.map(v => v.toLowerCase());

//     // Pinecone supports only OR filtering → ALWAYS USE $in
//     if (e.role.length)
//       and.push({ job_title: { $in: norm(e.role) } });

//     if (e.skills.length)
//       and.push({ skills: { $in: norm(e.skills) } });

//     if (e.location.length)
//       and.push({ current_location: { $in: norm(e.location) } });

//     if (e.status.length)
//       and.push({ current_stage: { $in: norm(e.status) } });

//     if (e.companies.length)
//       and.push({ previous_company: { $in: norm(e.companies) } });

//     if (e.education_keywords.length)
//       and.push({ school_college: { $in: norm(e.education_keywords) } });

//     if (!and.length) return {};
//     return { $and: and };
//   }
// }

export default class PipelineGenerator {
  constructor() {}

  // ==========================================================
  // IMPROVED AND/OR DETECTION
  // ==========================================================
  detectOperator(rawQuery = "") {
    const q = rawQuery.toLowerCase();

    // OR patterns
    if (
      q.includes(" or ") ||
      q.includes(" / ") ||
      q.includes(" | ") ||
      q.includes(" either ") ||
      q.includes(",") ||                          // comma means OR in skill listing
      (q.match(/\bor\b/g) || []).length >= 1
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

    return "AND";
  }

  // ==========================================================
  // BUILD MONGO-LIKE PIPELINE (UI only)
  // ==========================================================
  build(intent, entities = {}, operator = "AND") {
    if (!entities || typeof entities !== "object") {
      return this.defaultPipeline();
    }

    const e = this.sanitizeEntities(entities);
    const filters = [];

    this.applyNegative(filters, e);
    this.applyPositive(filters, e, operator);

    if (!filters.length) return this.defaultPipeline();

    return [{ $match: { $and: filters } }, { $sort: { updated_at: -1 } }];
  }

  defaultPipeline() {
    return [{ $match: {} }, { $sort: { updated_at: -1 } }];
  }

  // ==========================================================
  // SANITIZE
  // ==========================================================
  sanitizeEntities(entities) {
    const copy = { ...entities };

    const fields = [
      "role",
      "skills",
      "location",
      "status",
      "companies",
      "education_keywords",
      "exclude_location",
      "exclude_skills",
      "exclude_role",
      "exclude_country"
    ];

    for (const f of fields) {
      copy[f] = Array.isArray(copy[f])
        ? copy[f].map(v => v.toLowerCase().trim()).filter(Boolean)
        : [];
    }

    copy.ctc = copy.ctc || { gte: null, lte: null };

    copy.experience = copy.experience || { gte: null, lte: null };

    return copy;
  }

  // ==========================================================
  // NEGATIVE FILTERS (Mongo)
  // ==========================================================
  applyNegative(filters, e) {
    const regexList = arr =>
      arr.map(v => new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));

    if (e.exclude_location.length)
      filters.push({
        current_location: { $nin: regexList(e.exclude_location) }
      });

    if (e.exclude_role.length)
      filters.push({ job_title: { $nin: regexList(e.exclude_role) } });

    if (e.exclude_skills.length)
      filters.push({ skills: { $nin: e.exclude_skills } });

    if (e.exclude_country.length)
      filters.push({ nationality: { $nin: regexList(e.exclude_country) } });
  }

  // ==========================================================
  // POSITIVE FILTERS (Mongo)
  // ==========================================================
  applyPositive(filters, e, operator = "AND") {
    const regexObj = v => ({
      $regex: v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i"
    });

    // AND → must match all values
    // OR → any of the values is enough
    const buildCondition = arr =>
      operator === "AND" ? { $all: arr } : { $in: arr };

    // ROLE
    if (e.role.length)
      filters.push({
        job_title: buildCondition(e.role.map(regexObj))
      });

    // SKILLS (FULLY FIXED)
    if (e.skills.length) {
      if (operator === "OR") {
        filters.push({
          skills: { $in: e.skills }
        });
      } else {
        filters.push({
          skills: { $all: e.skills }
        });
      }
    }

    // LOCATION (regex based)
    if (e.location.length)
      filters.push({
        current_location: buildCondition(e.location.map(regexObj))
      });

    // STATUS
    if (e.status.length)
      filters.push({
        current_stage: buildCondition(e.status.map(regexObj))
      });

    // COMPANIES
    if (e.companies.length)
      filters.push({
        previous_company: buildCondition(e.companies.map(regexObj))
      });

    // EDUCATION
    if (e.education_keywords.length)
      filters.push({
        school_college: buildCondition(e.education_keywords.map(regexObj))
      });

    // CTC
    if (e.ctc.lte || e.ctc.gte) {
      const range = {};
      if (e.ctc.gte) range.$gte = e.ctc.gte;
      if (e.ctc.lte) range.$lte = e.ctc.lte;
      filters.push({ expected_salary: range });
    }

    //Experience
   if (e.experience.gte || e.experience.lte) {
  const range = {};
  if (e.experience.gte) range.$gte = e.experience.gte;
  if (e.experience.lte) range.$lte = e.experience.lte;
  filters.push({ experience: range });
}
  }

  // ==========================================================
  // PINECONE METADATA FILTER (NO LOCATION)
  // ==========================================================
  buildMetadataFilter(entities = {}, operator = "AND") {
    const e = this.sanitizeEntities(entities);
    const and = [];

    // EXPERIENCE
if (entities.experience?.gte !== null || entities.experience?.lte !== null) {
  const range = {};
  if (entities.experience.gte !== null) range.$gte = entities.experience.gte;
  if (entities.experience.lte !== null) range.$lte = entities.experience.lte;
  and.push({ experience: range });
  
}
    const norm = arr => arr.map(v => v.toLowerCase());

    // ROLE
    if (e.role.length)
      and.push({ job_title: { $in: norm(e.role) } });

    // SKILLS (OR BEHAVIOR)
    if (e.skills.length)
      and.push({ skills: { $in: norm(e.skills) } });

    // STATUS
    if (e.status.length)
      and.push({ current_stage: { $in: norm(e.status) } });

    // COMPANIES
    if (e.companies.length)
      and.push({ previous_company: { $in: norm(e.companies) } });

    // EDUCATION
    if (e.education_keywords.length)
      and.push({ school_college: { $in: norm(e.education_keywords) } });

    if (!and.length) return {};

    return { $and: and };
  }
}










