// src/scripts/ingestPolicies.js
import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { createRequire } from "module";
import { index as pineconeIndex } from "../config/pinecone.js";
import HFEmbeddings from "../ai/embeddings/hfEmbeddings.js";

dotenv.config();

const require = createRequire(import.meta.url);
const pdfParseModule = require("pdf-parse");

const POLICIES_DIR = path.resolve(process.cwd(), "src/data/policies");
const POLICY_NAMESPACE = process.env.PINECONE_POLICY_NAMESPACE || "hr-policies";
const CHUNK_SIZE = 900;
const CHUNK_OVERLAP = 150;
const UPSERT_BATCH_SIZE = 50;

/**
 * Extract plain text from a PDF buffer (supports both pdf-parse v1 and v2).
 */
async function extractPdfText(buffer) {
  if (typeof pdfParseModule === "function") {
    const data = await pdfParseModule(buffer);
    return data?.text || "";
  }
  if (typeof pdfParseModule?.default === "function") {
    const data = await pdfParseModule.default(buffer);
    return data?.text || "";
  }
  if (typeof pdfParseModule?.PDFParse === "function") {
    const parser = new pdfParseModule.PDFParse({ data: buffer });
    const data = await parser.getText();
    if (typeof parser.destroy === "function") await parser.destroy();
    return data?.text || "";
  }
  throw new Error("Unsupported pdf-parse export format.");
}

/**
 * Clean extracted PDF text and split into overlapping chunks.
 */
function chunkText(rawText, chunkSize = CHUNK_SIZE, overlap = CHUNK_OVERLAP) {
  const cleaned = String(rawText || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!cleaned) return [];

  const chunks = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);

    if (end < cleaned.length) {
      const lastParagraph = cleaned.lastIndexOf("\n\n", end);
      const lastSentence = cleaned.lastIndexOf(". ", end);
      const breakAt =
        lastParagraph > start + chunkSize * 0.5
          ? lastParagraph
          : lastSentence > start + chunkSize * 0.5
          ? lastSentence + 1
          : end;
      end = breakAt;
    }

    const piece = cleaned.slice(start, end).trim();
    if (piece.length >= 40) {
      chunks.push(piece);
    }

    if (end >= cleaned.length) break;
    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}

function makeVectorId(filename, chunkIdx) {
  const slug = filename
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `policy-${slug}-chunk-${chunkIdx}`;
}

async function run() {
  if (!fs.existsSync(POLICIES_DIR)) {
    throw new Error(`Policies directory not found: ${POLICIES_DIR}`);
  }

  const files = fs
    .readdirSync(POLICIES_DIR)
    .filter((f) => f.toLowerCase().endsWith(".pdf"))
    .sort();

  if (files.length === 0) {
    console.log("No PDF files found in", POLICIES_DIR);
    return;
  }

  console.log(`Found ${files.length} policy PDFs. Extracting and chunking...`);

  const allRecords = [];
  for (const file of files) {
    const fullPath = path.join(POLICIES_DIR, file);
    const buffer = fs.readFileSync(fullPath);
    const text = await extractPdfText(buffer);
    const chunks = chunkText(text);

    console.log(`- ${file}: ${chunks.length} chunks`);

    chunks.forEach((chunk, idx) => {
      allRecords.push({
        id: makeVectorId(file, idx),
        source: file,
        chunkIndex: idx,
        text: chunk,
      });
    });
  }

  if (allRecords.length === 0) {
    console.log("No text chunks extracted from PDFs.");
    return;
  }

  console.log(`\nEmbedding ${allRecords.length} total chunks using HFEmbeddings...`);
  const embeddings = new HFEmbeddings();
  const vectors = await embeddings.embedDocumentsBatch(
    allRecords.map((r) => `Policy Document: ${r.source}\n\n${r.text}`),
    16
  );

  const ns = pineconeIndex.namespace(POLICY_NAMESPACE);
  console.log(`Upserting ${allRecords.length} vectors to Pinecone namespace "${POLICY_NAMESPACE}"...`);

  for (let i = 0; i < allRecords.length; i += UPSERT_BATCH_SIZE) {
    const batch = allRecords.slice(i, i + UPSERT_BATCH_SIZE).map((rec, offset) => ({
      id: rec.id,
      values: vectors[i + offset],
      metadata: {
        source: rec.source,
        chunkIndex: rec.chunkIndex,
        text: rec.text,
      },
    }));

    await ns.upsert(batch);
    console.log(`  Upserted ${Math.min(i + UPSERT_BATCH_SIZE, allRecords.length)}/${allRecords.length}`);
  }

  console.log("\nPolicy ingestion complete!");
}

run().catch((err) => {
  console.error("Policy ingestion failed:", err);
  process.exit(1);
});
