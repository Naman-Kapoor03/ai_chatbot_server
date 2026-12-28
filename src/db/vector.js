// import { Pinecone } from "@pinecone-database/pinecone";
// import { PineconeStore } from "@langchain/pinecone";
// import { HFEmbeddings } from "../ai/embeddings/hfEmbeddings.js";
// import dotenv from "dotenv";
// dotenv.config();

// let vectorStore = null;

// const pc = new Pinecone({
//   apiKey: process.env.PINECONE_API_KEY,
// });

// const index = pc.index(process.env.PINECONE_INDEX);

// export async function getVectorStore() {
//   if (vectorStore) return vectorStore;

//   const embeddings = new HFEmbeddings(
//     process.env.HF_API_KEY,
//     process.env.HF_EMBED_MODEL
//   );

//   vectorStore = await PineconeStore.fromExistingIndex(embeddings, {
//     pineconeIndex: index,
//   });

//   return vectorStore;
// }


// src/db/vector.js
import { Pinecone } from "@pinecone-database/pinecone";
import { PineconeStore } from "@langchain/pinecone";
import { HFEmbeddings } from "../ai/embeddings/hfEmbeddings.js";
import dotenv from "dotenv";
dotenv.config();

let vectorStore = null;

const pc = new Pinecone({
  apiKey: process.env.PINECONE_API_KEY,
});

const index = pc.index(process.env.PINECONE_INDEX);

export async function getVectorStore() {
  if (vectorStore) return vectorStore;

  const embeddings = new HFEmbeddings(
    process.env.HF_API_KEY,
    process.env.HF_EMBED_MODEL
  );

  vectorStore = await PineconeStore.fromExistingIndex(embeddings, {
    pineconeIndex: index,
  });

  return vectorStore;
}
