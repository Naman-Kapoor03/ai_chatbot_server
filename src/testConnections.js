// src/testConnections.js
import dotenv from "dotenv";
import fetch from "node-fetch";
import { MongoClient } from "mongodb";
import { InferenceClient } from "@huggingface/inference";
import GroqClient from "./llm/groqClient.js";

dotenv.config();

// ---------------- ENV VARS ----------------
const DJANGO_API_URL = process.env.DJANGO_API_URL;
const DJANGO_API_TOKEN = process.env.DJANGO_API_TOKEN;

const MONGODB_URI = process.env.MONGODB_URI;

const HF_API_KEY = process.env.HF_API_KEY;
const HF_EMBED_MODEL = process.env.HF_EMBED_MODEL;
const HF_LLM_MODEL = process.env.HF_LLM_MODEL;
const HF_PROVIDER = process.env.HF_PROVIDER;

async function testDjangoAPI() {
    console.log("\n🔵 Testing Django API connection...");

    try {
        const res = await fetch(DJANGO_API_URL, {
            headers: {
                Authorization: `Bearer ${DJANGO_API_TOKEN}`
            }
        });

        if (!res.ok) throw new Error("API returned status " + res.status);

        const data = await res.json();
        console.log("   ✔ Django API connected.");
        console.log("   Total Records:", data.total_records);
    } catch (err) {
        console.error("     Django API ERROR:", err.message);
    }
}

// ---------------- TEST: MONGODB ----------------
async function testMongoDB() {
    console.log("\n🔵 Testing MongoDB Atlas connection...");

    const client = new MongoClient(MONGODB_URI);

    try {
        await client.connect();
        const db = client.db(process.env.MONGO_DB_NAME);
        const col = db.collection(process.env.MONGO_COLLECTION_NAME);

        await col.insertOne({
            test: true,
            tested_at: new Date()
        });

        console.log("   ✔ MongoDB connection OK & test document inserted.");
    } catch (err) {
        console.error("     MongoDB ERROR:", err.message);
    } finally {
        await client.close();
    }
}

async function testHFEmbeddings() {
    console.log("\n🔵 Testing HuggingFace Embeddings...");

    try {
        const client = new InferenceClient(HF_API_KEY);

        const result = await client.featureExtraction({
            model: HF_EMBED_MODEL,
            provider: HF_PROVIDER,
            inputs: "hello world"
        });

        if (!result) throw new Error("Empty embedding response");

        console.log("   ✔ HF Embeddings working.");
        console.log("   Vector length:", Array.isArray(result[0]) ? result[0].length : result.length);

    } catch (err) {
        console.error("     HF EMBEDDING ERROR:", err.message);
    }
}


async function testGroqLLM() {
    console.log("\n🔵 Testing Groq LLM Streaming...");

    try {
        const client = new GroqClient();

        console.log("   ✔ Streaming started...\n");

        for await (const token of client.stream("Say hello in a funny way:")) {
            process.stdout.write(token);
        }

        console.log("\n\n   ✔ Groq streaming working.");

    } catch (err) {
        console.error("\n     GROQ STREAM ERROR:", err.message);
    }
}


async function runTests() {
    console.log("\n==============================");
    console.log("🚀 Running Tauras Connection Tests");
    console.log("==============================");

    await testDjangoAPI();
    await testMongoDB();
    await testHFEmbeddings();
    await testGroqLLM();

    console.log("\n==============================");
    console.log("🏁 All tests finished.");
    console.log("==============================\n");
}

runTests();