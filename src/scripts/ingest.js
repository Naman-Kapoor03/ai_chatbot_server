// src/scripts/ingest.js

import dotenv from "dotenv";
import fetch from "node-fetch";
import { MongoClient } from "mongodb";
import generateSemanticText from "../ai/semantic/semanticTextGenerator.js";
import { HFEmbeddings } from "../ai/embeddings/hfEmbeddings.js";

dotenv.config();

// ---------------- ENV VARS ----------------
const DJANGO_API_URL = process.env.DJANGO_API_URL;
const DJANGO_API_TOKEN = process.env.DJANGO_API_TOKEN;
const HF_EMBED_MODEL = process.env.HF_EMBED_MODEL;
const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.MONGO_DB_NAME;
const COLLECTION_NAME = process.env.MONGO_COLLECTION_NAME;
const VECTOR_FIELD = process.env.VECTOR_FIELD_NAME || "embedding";

const client = new MongoClient(MONGODB_URI);

// ---------------- FETCH DATA FROM DJANGO ----------------
async function fetchDjangoData() {
    console.log("🔵 Fetching data from Django API...");

    const res = await fetch(DJANGO_API_URL, {
        headers: {
            Authorization: `Bearer ${DJANGO_API_TOKEN}`
        }
    });

    if (!res.ok) throw new Error("Failed to fetch Django API: " + res.status);

    const json = await res.json();

    if (!json.data || !Array.isArray(json.data)) {
        throw new Error("Unexpected Django API structure — no data array");
    }

    console.log(`   ✔ Received ${json.data.length} candidates`);
    return json.data;
}

// ---------------- INGEST TO MONGODB ----------------
async function ingest() {
    try {
        await client.connect();
        const db = client.db(DB_NAME);
        const col = db.collection(COLLECTION_NAME);

        const embedder = new HFEmbeddings(process.env.HF_API_KEY, HF_EMBED_MODEL);

        // 1. Fetch data
        const records = await fetchDjangoData();

        console.log("\n🟦 Starting ingestion into MongoDB...\n");

        let count = 0;

        // 2. Loop through each candidate
        for (const rec of records) {
            const id = rec.id;
            const sub = rec.submission_data;

            if (!sub || typeof sub !== "object") {
                console.log(`⚠ Skipping candidate ${id}: missing submission_data`);
                continue;
            }

            // 2a. Generate semantic text
            const semanticText = generateSemanticText(sub);

            // 2b. Generate embedding
            let embedding;
            try {
                const vectors = await embedder.embedDocuments([semanticText]);
                embedding = vectors[0];
            } catch (err) {
                console.log(`  Embedding failed for ID ${id}:`, err.message);
                continue;
            }

            // 2c. Build document for vector DB
            const doc = {
                candidate_id: id,
                role: sub.Role_Type || null,
                name: sub.Name || null,
                status: sub.status || null,
                location: sub.Location || null,
                state: sub.State || null,
                country: sub.Country || null,
                submission_raw: sub, // optional: store full raw (can remove)
                semantic_text: semanticText,
                [VECTOR_FIELD]: embedding,
                updated_at: new Date()
            };

            // 2d. Upsert into MongoDB
            await col.updateOne(
                { candidate_id: id },
                { $set: doc },
                { upsert: true }
            );

            count++;
            console.log(`   ✔ Ingested candidate ID ${id}`);
        }

        console.log(`\n🎉 Ingestion completed. Total processed: ${count}`);

    } catch (err) {
        console.error("  Ingestion error:", err.message);

    } finally {
        await client.close();
    }
}

// ---------------- RUN SCRIPT ----------------
ingest();