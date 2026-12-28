// import { MongoClient } from "mongodb";
// import dotenv from "dotenv";
// import { MongoDBAtlasVectorSearch } from "@langchain/mongodb";
// import { HFEmbeddings } from "../embeddings/hfEmbeddings.js";

// dotenv.config();

// let client;

// export const getMongoClient = async () => {
//     if (!client) {
//         client = new MongoClient(process.env.MONGODB_URI);
//         await client.connect();
//     }
//     return client;
// };

// export const getVectorStore = async () => {
//     const mongo = await getMongoClient();
//     const db = mongo.db(process.env.MONGO_DB_NAME);
//     const collection = db.collection(process.env.MONGO_COLLECTION_NAME);

//     const embeddings = new HFEmbeddings(process.env.HF_API_KEY);

//     return MongoDBAtlasVectorSearch.fromExistingCollection(embeddings, {
//         collection,
//         indexName: process.env.MONGO_ATLAS_INDEX_NAME,
//         vectorFieldName: process.env.VECTOR_FIELD_NAME,
//     });
// };