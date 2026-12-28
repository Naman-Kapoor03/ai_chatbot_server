// src/ai/embeddings/hfEmbeddings.js
import { pipeline } from "@huggingface/transformers";

const DEFAULT_LOCAL_MODEL =
  process.env.LOCAL_EMBED_MODEL || "Xenova/bge-small-en-v1.5";

let cachedExtractorPromise = null;
let cachedModelName = null;

async function getExtractor(modelName) {
  if (!cachedExtractorPromise || cachedModelName !== modelName) {
    cachedModelName = modelName;
    cachedExtractorPromise = pipeline("feature-extraction", modelName, {
      dtype: "fp32",
    });
  }
  return cachedExtractorPromise;
}

export class HFEmbeddings {
  constructor(_apiKey = null, model = DEFAULT_LOCAL_MODEL) {
    // Keep constructor signature compatible with existing callers;
    // runs 100% locally via @huggingface/transformers (384-dim, zero API cost).
    this.model = model || DEFAULT_LOCAL_MODEL;
  }

  _l2Normalize(vec) {
    const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0)) || 1;
    return vec.map((v) => v / norm);
  }

  async embedDocuments(texts) {
    if (!Array.isArray(texts)) {
      throw new Error("embedDocuments(texts[]) required");
    }
    if (texts.length === 0) return [];

    const extractor = await getExtractor(this.model);
    const output = await extractor(texts, {
      pooling: "mean",
      normalize: true,
    });

    const rows = output.tolist();
    return rows.map((vec) => this._l2Normalize(Array.from(vec)));
  }

  async embedQuery(text) {
    const [vec] = await this.embedDocuments([String(text || "")]);
    return vec;
  }

  async embedDocumentsBatch(texts, batchSize = 16) {
    if (!Array.isArray(texts)) {
      throw new Error("embedDocumentsBatch(texts[]) required");
    }

    const results = [];
    for (let i = 0; i < texts.length; i += batchSize) {
      const chunk = texts.slice(i, i + batchSize);
      const batchVectors = await this.embedDocuments(chunk);
      results.push(...batchVectors);
    }
    return results;
  }
}

export default HFEmbeddings;
