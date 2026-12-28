// import dotenv from "dotenv";
// import fs from "fs/promises";
// import generateSemanticText from "../ai/semantic/semanticTextGenerator.js";
// import { HFEmbeddings } from "../ai/embeddings/hfEmbeddings.js";
// import { Pinecone } from "@pinecone-database/pinecone";
// import myJson from "../fake_candidates_200_nonnull.json" with { type: "json" };

// dotenv.config();

// // ---------------- ENV VARS ----------------
// const HF_EMBED_MODEL = process.env.HF_EMBED_MODEL;
// const PINECONE_API_KEY = process.env.PINECONE_API_KEY;
// const PINECONE_INDEX = process.env.PINECONE_INDEX_NAME;    
// // const VECTOR_FIELD = process.env.VECTOR_FIELD_NAME || "embedding";

// // ---------------- INIT PINECONE ----------------
// if (!PINECONE_API_KEY) throw new Error("Missing PINECONE_API_KEY");
// if (!PINECONE_INDEX) throw new Error("Missing PINECONE_INDEX");

// const pc = new Pinecone({ apiKey: PINECONE_API_KEY });
// const index = pc.index(PINECONE_INDEX);

// // ---------------- INGEST USING HF + PINECONE ----------------
// async function ingest() {
//   console.log("🟦 Starting ingestion into Pinecone...\n");

//   const embedder = new HFEmbeddings(
//     process.env.HF_API_KEY,
//     HF_EMBED_MODEL
//   );

//   const records = myJson.data;
//   if (!records || !Array.isArray(records)) {
//     throw new Error("Invalid local JSON structure: expected data[]");
//   }

//   let count = 0;

//   for (const rec of records) {
//     const id = rec.id;
//     const sub = rec.submission_data;

//     if (!sub || typeof sub !== "object") {
//       console.log(`⚠ Skipping candidate ${id}: missing submission_data`);
//       continue;
//     }

//     // Generate semantic text
//     const semanticText = generateSemanticText(sub);

//     // Embed with HF (free)
//     let embedding;
//     try {
//       const vectors = await embedder.embedDocuments([semanticText]);
//       embedding = vectors[0];
//     } catch (err) {
//       console.log(`  Embedding failed for ID ${id}`, err.message);
//       continue;
//     }

//     // Build Pinecone vector
//     const vector = {
//       id: String(id),
//       values: embedding,
//       metadata: {
//         candidate_id: id,
//         role: sub.Role_Type || null,
//         name: sub.Name || null,
//         status: sub.status || null,
//         location: sub.Location || null,
//         state: sub.State || null,
//         country: sub.Country || null,
//         submission_raw: JSON.stringify(sub) || null,
//         semantic_text: semanticText,
//         updated_at: new Date().toISOString(),
//       }
//     };

//     // Upsert into Pinecone
//     try {
//       const vecCheck = await index.upsert([vector]);
//       console.log(`   ✔ Upserted vecCheck`,vecCheck);
//       count++;
//     } catch (err) {
//       console.log(`  Pinecone upsert failed for ${id}:`, err.message);
//     }
//   }

//   console.log(`\n🎉 Pinecone ingestion completed: ${count} records processed`);
// }

// // ---------------- RUN SCRIPT ----------------
// ingest();

// new code 21 nov 2025

// scripts/embedding_ingestion.js
// import dotenv from "dotenv";
// import fs from "fs/promises";
// import generateSemanticText from "../ai/semantic/semanticTextGenerator.js";
// import { HFEmbeddings } from "../ai/embeddings/hfEmbeddings.js";
// import { Pinecone } from "@pinecone-database/pinecone";
// import myJson from "../fake_candidates_200_nonnull.json" assert { type: "json" };

// dotenv.config();

// // ---------------- ENV VARS ----------------
// const HF_EMBED_MODEL = process.env.HF_EMBED_MODEL;
// const PINECONE_API_KEY = process.env.PINECONE_API_KEY;
// const PINECONE_INDEX = process.env.PINECONE_INDEX_NAME || process.env.PINECONE_INDEX;

// // ---------------- INIT PINECONE ----------------
// if (!PINECONE_API_KEY) throw new Error("Missing PINECONE_API_KEY");
// if (!PINECONE_INDEX) throw new Error("Missing PINECONE_INDEX");

// const pc = new Pinecone({ apiKey: PINECONE_API_KEY });
// const index = pc.index(PINECONE_INDEX);

// // ---------------- INGEST USING HF + PINECONE ----------------
// async function ingest() {
//   console.log("🟦 Starting ingestion into Pinecone...\n");

//   const embedder = new HFEmbeddings(
//     process.env.HF_API_KEY,
//     HF_EMBED_MODEL
//   );

//   const records = myJson.data;
//   if (!records || !Array.isArray(records)) {
//     throw new Error("Invalid local JSON structure: expected data[]");
//   }

//   let count = 0;

//   for (const rec of records) {
//     const id = rec.id;
//     const sub = rec.submission_data || rec.submission_raw || rec;

//     if (!sub || typeof sub !== "object") {
//       console.log(`⚠ Skipping candidate ${id}: missing submission_data`);
//       continue;
//     }

//     // Generate semantic text
//     const semanticText = generateSemanticText(sub);

//     // Embed with HF (free)
//     let embedding;
//     try {
//       const vectors = await embedder.embedDocuments([semanticText]);
//       embedding = vectors[0];
//     } catch (err) {
//       console.log(`  Embedding failed for ID ${id}`, err.message);
//       continue;
//     }

//     // Normalize fields and extract skills
//     const statusRaw = (sub.status || sub.Status || "").toString();
//     const locationRaw = (sub.Location || sub.location || "").toString();
//     const stateRaw = (sub.State || sub.state || "").toString();
//     const countryRaw = (sub.Country || sub.country || "India").toString();

//     // Extract skills from Tech_Experience keys (if present)
//     const techExp = sub.Tech_Experience || sub.Tech_Experience || sub.tech_experience || sub.TechExperience || sub.TechExp || {};
//     let skillsArr = [];
//     if (techExp && typeof techExp === "object") {
//       skillsArr = Object.keys(techExp).map(k => k.toString().trim()).filter(Boolean);
//     }

//     // Build normalized metadata
//     const metadata = {
//       candidate_id: id,
//       role: (sub.Role_Type || sub.Role || "").toString(),
//       name: (sub.Name || sub.FullName || "").toString(),
//       status: (statusRaw).toString().toLowerCase(),
//       status_raw: statusRaw,
//       location: locationRaw.toString(),
//       location_norm: locationRaw.toString().toLowerCase(),
//       state: stateRaw.toString(),
//       state_norm: stateRaw.toString().toLowerCase(),
//       country: countryRaw.toString(),
//       country_norm: countryRaw.toString().toLowerCase(),
//       skills: skillsArr,
//       submission_raw: JSON.stringify(sub) || null,
//       semantic_text: semanticText,
//       updated_at: new Date().toISOString(),
//       "Notice Period Days": Number(sub["Notice Period Days"] || sub.notice_period || sub.noticePeriod || 0),
//       CTC_INR: Number(sub.Expected_CTC_INR || sub.CTC || sub.Expected_CTC || 0)
//     };

//     // Build Pinecone vector
//     const vector = {
//       id: String(id),
//       values: embedding,
//       metadata
//     };

//     // Upsert into Pinecone
//     try {
//       const vecCheck = await index.upsert({ upsertRequest: { vectors: [vector] } });
//       console.log(`   ✔ Upserted ID=${id}`);
//       count++;
//     } catch (err) {
//       console.log(`  Pinecone upsert failed for ${id}:`, err.message);
//     }
//   }

//   console.log(`\n🎉 Pinecone ingestion completed: ${count} records processed`);
// }

// // ---------------- RUN SCRIPT ----------------
// ingest().catch(err => {
//   console.error("Ingestion failed:", err);
//   process.exit(1);
// });


// scripts/embedding_ingestion.js
import dotenv from "dotenv";
import fs from "fs/promises";
import generateSemanticText from "../ai/semantic/semanticTextGenerator.js";
import { HFEmbeddings } from "../ai/embeddings/hfEmbeddings.js";
import { Pinecone } from "@pinecone-database/pinecone";
import myJson from "../fake_candidates_200_nonnull.json" assert { type: "json" };

dotenv.config();

const HF_EMBED_MODEL = process.env.HF_EMBED_MODEL;
const PINECONE_API_KEY = process.env.PINECONE_API_KEY;
const PINECONE_INDEX = process.env.PINECONE_INDEX_NAME || process.env.PINECONE_INDEX;

if (!PINECONE_API_KEY) throw new Error("Missing PINECONE_API_KEY");
if (!PINECONE_INDEX) throw new Error("Missing PINECONE_INDEX");

const pc = new Pinecone({ apiKey: PINECONE_API_KEY });
const index = pc.index(PINECONE_INDEX);

async function ingest() {
  console.log("🟦 Starting ingestion into Pinecone...\n");

  const embedder = new HFEmbeddings(
    process.env.HF_API_KEY,
    HF_EMBED_MODEL
  );

  const records = myJson.data;
  if (!records || !Array.isArray(records)) {
    throw new Error("Invalid local JSON structure: expected data[]");
  }

  let count = 0;

  for (const rec of records) {
    const id = rec.id;
    const sub = rec.submission_data || rec.submission_raw || rec;

    if (!sub || typeof sub !== "object") {
      console.log(`⚠ Skipping candidate ${id}: missing submission_data`);
      continue;
    }

    const semanticText = generateSemanticText(sub);

    let embedding;
    try {
      const vectors = await embedder.embedDocuments([semanticText]);
      embedding = vectors[0];
    } catch (err) {
      console.log(`  Embedding failed for ID ${id}`, err.message);
      continue;
    }

    const statusRaw = (sub.status || sub.Status || "").toString();
    const locationRaw = (sub.Location || sub.location || "").toString();
    const stateRaw = (sub.State || sub.state || "").toString();
    const countryRaw = (sub.Country || sub.country || "India").toString();

    const techExp = sub.Tech_Experience || sub.tech_experience || sub.TechExperience || sub.TechExp || {};
    let skillsArr = [];
    if (techExp && typeof techExp === "object") {
      skillsArr = Object.keys(techExp).map(k => k.toString().trim()).filter(Boolean);
    }

    const metadata = {
      candidate_id: id,
      role: (sub.Role_Type || sub.Role || "").toString(),
      name: (sub.Name || sub.FullName || "").toString(),
      status: (statusRaw).toString().toLowerCase(),
      status_raw: statusRaw,
      location: locationRaw.toString(),
      location_norm: locationRaw.toString().toLowerCase(),
      state: stateRaw.toString(),
      state_norm: stateRaw.toString().toLowerCase(),
      country: countryRaw.toString(),
      country_norm: countryRaw.toString().toLowerCase(),
      skills: skillsArr,
      submission_raw: JSON.stringify(sub) || null,
      semantic_text: semanticText,
      updated_at: new Date().toISOString(),
      "Notice Period Days": Number(sub["Notice Period Days"] || sub.notice_period || sub.noticePeriod || 0),
      CTC_INR: Number(sub.Expected_CTC_INR || sub.CTC || sub.Expected_CTC || 0)
    };

    console.log("this is the data meta==>>",metadata)

    const vector = {
      id: String(id),
      values: embedding,
      metadata
    };

    console.log("this is the data vectorrrrr==>>",vector)

try {
  await index.upsert([vector]);   // <-- Correct format
  console.log(`✔ Upserted ID=${id}`);
  count++;
} catch (err) {
  console.log(`  Pinecone upsert failed for ${id}:`, err.message);
}
  }

  console.log(`\n🎉 Pinecone ingestion completed: ${count} records processed`);
}

ingest().catch(err => {
  console.error("Ingestion failed:", err);
  process.exit(1);
});

