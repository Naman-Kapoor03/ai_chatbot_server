// import dotenv from "dotenv";
// import fs from "fs";
// import csv from "csv-parser";
// import generateSemanticText from "../ai/semantic/semanticTextGenerator.js";
// import { HFEmbeddings } from "../ai/embeddings/hfEmbeddings.js";
// import { Pinecone } from "@pinecone-database/pinecone";

// dotenv.config();

// // ---------------- CONFIG ----------------

// const BATCH_SIZE = 32;

// const CSV_PATH = "src/data/candidate_data_updated.csv"

// const PINECONE_API_KEY = process.env.PINECONE_API_KEY;
// const PINECONE_INDEX = process.env.PINECONE_INDEX;
// const HF_EMBED_MODEL = process.env.HF_EMBED_MODEL;

// let GLOBAL_ID = 1000;

// if (!PINECONE_API_KEY) throw new Error("Missing PINECONE_API_KEY");
// if (!PINECONE_INDEX) throw new Error("Missing PINECONE_INDEX");

// const pinecone = new Pinecone({ apiKey: PINECONE_API_KEY });
// const index = pinecone.index(PINECONE_INDEX);

// // ---------------- LOAD CSV ----------------
// async function loadCSV(path) {
//   return new Promise((resolve) => {
//     const rows = [];
//     fs.createReadStream(path)
//       .pipe(csv())
//       .on("data", (row) => rows.push(row))
//       .on("end", () => resolve(rows));
//   });
// }

// // ---------------- METADATA BUILDER ----------------
// function buildMetadata(row) {
// const safeLower = (v) => (v ? String(v).toLowerCase() : "");
//   const clean = (v) =>
//     ["not available", "n/a", "na", "none", "-", "", null, undefined].includes(
//       safeLower(v)
//     )
//       ? ""
//       : String(v).trim();

//   const cleanNumber = (v) => {
//     if (!v) return 0;
//     const n = Number(v);
//     return isNaN(n) ? "" : n;
//   };

//   return {
//     candidate_name: clean(row["Candidate Name"]),
//     job_title: clean(row["Job Title"]),
//     experience: cleanNumber(row["Experience"]), // number only
//     current_location: clean(row["Current Location"]),
//     email: clean(row["Email"]),
//     phone: clean(row["Phone"]),
//     expected_salary: clean(row["Expected Salary"]),

//     // ALWAYS return list of strings in Pinecone
//     skills:
//       safeLower(row["Skills"]) === "" ||
//       safeLower(row["Skills"]) === "not available"
//         ? []
//         : String(row["Skills"])
//             .split(",")
//             .map((s) => s.trim().toLowerCase())
//             .filter(Boolean),

//     applied_on: clean(row["Applied On"]),
//     school_college: clean(row["School/College"]),
//     gender: clean(row["Gender"]),
//     recruiter: clean(row["Recruiter"]),
//     previous_company: clean(row["Previous Company"]),
//     source: clean(row["Source"]),
//     current_stage: clean(row["Current Stage"]),
//     available_to_join: clean(row["Available to Join (in days)"]),
//     nationality: clean(row["Nationality"]),

//     updated_at: new Date().toISOString(),
//   };
// }

// // ---------------- MAIN INGEST FUNCTION ----------------
// async function ingestCSV() {
//   console.log("📥 Loading CSV:", CSV_PATH);
//   const rows = await loadCSV(CSV_PATH);
//   console.log(`📄 CSV Loaded: ${rows.length} rows`);

//   const embedder = new HFEmbeddings(process.env.HF_API_KEY, HF_EMBED_MODEL);

//   let totalInserted = 0;

//   // Process in batches
//   for (let i = 0; i < rows.length; i += BATCH_SIZE) {
//     const batch = rows.slice(i, i + BATCH_SIZE);

//     // STEP 1 — Build metadata + semantic text
//     const prepared = batch
//       .map((row) => {
//         const metadata = buildMetadata(row);

//         // skip if NO SKILLS

//         // console.log("this is meta",metadata)

//         // return

//         if (!metadata.skills.length) {
//           console.log(`⛔ Skipping "${metadata.candidate_name}" — no skills`);
//           return null;
//         }

//         const semanticText = generateSemanticText(metadata);

//         return {
//           id: String(GLOBAL_ID++),
//           metadata,
//           semanticText,
//         };
//       })
//       .filter(Boolean);

//     if (prepared.length === 0) continue;

//     // STEP 2 — Batch embed semantic text
//     const texts = prepared.map((p) => p.semanticText);
//     const embeddings = await embedder.embedDocumentsBatch(texts, BATCH_SIZE);

//     // STEP 3 — Attach embeddings to vectors
//     const vectors = prepared.map((p, idx) => ({
//       id: p.id,
//       values: embeddings[idx],
//       metadata: p.metadata,
//     }));

//     // STEP 4 — Upsert into Pinecone
//     try {
//       await index.upsert(vectors);
//       totalInserted += vectors.length;
//       console.log(`✔ Inserted batch of ${vectors.length}`);
//     } catch (err) {
//       console.log("  Pinecone batch insert failed:", err.message);
//     }
//   }

//   console.log(`\n🎉 Completed — Total Inserted: ${totalInserted}`);
// }

// // RUN
// ingestCSV().catch((err) => {
//   console.error("Fatal Error:", err);
// });

// src/scripts/ingest_data_csv.js

import dotenv from "dotenv";
import fs from "fs";
import csv from "csv-parser";
import generateSemanticText from "../ai/semantic/semanticTextGenerator.js";
import { HFEmbeddings } from "../ai/embeddings/hfEmbeddings.js";
import { Pinecone } from "@pinecone-database/pinecone";

dotenv.config();

const BATCH_SIZE = 32;
const CSV_PATH = "src/data/candidate_data_updated.csv";

const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
const index = pinecone.index(process.env.PINECONE_INDEX);

let GLOBAL_ID = 1000;

// ---------------- UTILS ----------------
async function loadCSV(path) {
  return new Promise((resolve) => {
    const rows = [];
    fs.createReadStream(path)
      .pipe(csv())
      .on("data", (row) => rows.push(row))
      .on("end", () => resolve(rows));
  });
}

function buildMetadata(row) {
  const safeLower = (v) => (v ? String(v).toLowerCase() : "");

  const clean = (v) =>
    ["not available", "n/a", "na", "none", "-", "", null, undefined].includes(
      safeLower(v)
    )
      ? ""
      : String(v).trim();

  const cleanNumber = (v) => {
    if (!v) return 0;
    const n = Number(v);
    return isNaN(n) ? 0 : n;
  };

  return {
    candidate_name: clean(row["Candidate Name"]).toLowerCase(),
    job_title: clean(row["Job Title"]).toLowerCase(),
    experience: cleanNumber(row["Experience"]),
    current_location: clean(row["Current Location"]).toLowerCase(),
    email: clean(row["Email"]),
    phone: clean(row["Phone"]),
    expected_salary: clean(row["Expected Salary"]),

    skills:
      safeLower(row["Skills"]) === "" ||
      safeLower(row["Skills"]) === "not available"
        ? []
        : String(row["Skills"])
            .split(",")
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean),

    applied_on: clean(row["Applied On"]),
    school_college: clean(row["School/College"]).toLowerCase(),
    gender: clean(row["Gender"]).toLowerCase(),
    recruiter: clean(row["Recruiter"]).toLowerCase(),
    previous_company: clean(row["Previous Company"]).toLowerCase(),
    source: clean(row["Source"]).toLowerCase(),
    current_stage: clean(row["Current Stage"]).toLowerCase(),
    available_to_join: clean(row["Available to Join (in days)"]),
    nationality: clean(row["Nationality"]).toLowerCase(),

    updated_at: new Date().toISOString(),
  };
}

// ---------------- INGEST FUNCTION ----------------
async function ingestCSV() {
  console.log("📥 Loading CSV:", CSV_PATH);
  const rows = await loadCSV(CSV_PATH);
  console.log(`📄 Loaded ${rows.length} rows`);

  const embedder = new HFEmbeddings(process.env.HF_API_KEY, process.env.HF_EMBED_MODEL);
  let total = 0;

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);

    const prepared = batch
      .map((row) => {
        const metadata = buildMetadata(row);

        if (!metadata.skills.length) {
          console.log(`⛔ Skipping "${metadata.candidate_name}" — no skills`);
          return null;
        }

        const semanticText = generateSemanticText(metadata);

        return {
          id: String(GLOBAL_ID++),
          metadata,
          semanticText,
        };
      })
      .filter(Boolean);

    if (!prepared.length) continue;

    const texts = prepared.map((p) => p.semanticText);
    const embeddings = await embedder.embedDocumentsBatch(texts, BATCH_SIZE);

    const vectors = prepared.map((p, idx) => ({
      id: p.id,
      values: embeddings[idx],
      metadata: {
        ...p.metadata,
        semantic_text: p.semanticText, // compressed optimized semantic text
      },
    }));

    try {
      await index.upsert(vectors);
      total += vectors.length;
      console.log(`✔ Inserted batch of ${vectors.length}`);
    } catch (err) {
      console.log("  Pinecone insert failed:", err.message);
    }
  }

  console.log(`\n🎉 Completed ingestion. Total inserted: ${total}`);
}

ingestCSV().catch((err) => console.error("Fatal Error:", err));

