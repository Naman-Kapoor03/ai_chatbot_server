import { Pinecone } from "@pinecone-database/pinecone";
import { HFEmbeddings } from "../ai/embeddings/hfEmbeddings.js";
import dotenv from "dotenv";

dotenv.config();

const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
const index = pc.index(process.env.PINECONE_INDEX);

async function debug() {
  const embedder = new HFEmbeddings(process.env.HF_API_KEY, process.env.HF_EMBED_MODEL);

  const result = await index.query({
    vector: await embedder.embedQuery("developer"),
    topK: 3,
    includeMetadata: true
  });

  console.log(JSON.stringify(result, null, 2));
}

debug();