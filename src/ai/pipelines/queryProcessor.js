// import { HuggingFaceInference } from "@langchain/community/llms/hf";
// import { getVectorStore } from "../semantic/vectorStore.js";

// export const handleAIQuery = async (query, role) => {
//     const vectorStore = await getVectorStore();
//     const retriever = vectorStore.asRetriever(5);

//     const systemTemplate = `
// You are an AI assistant for a company database.
// Rules (strict):
// - Provide accurate, helpful information based on retrieved context.
// - Current user role: ${role}.
// `;

//     const model = new HuggingFaceInference({
//         model: "sentence-transformers/all-MiniLM-L6-v2",
//         apiKey: process.env.HF_API_KEY,
//         temperature: 0.1,
//     });

//     const docs = await retriever.getRelevantDocuments(query);
//     const context = docs.map(doc => doc.pageContent).join('\n\n');

//     const prompt = `${systemTemplate}\nContext:\n${context}\n\nQuestion: ${query}\n\nAnswer:`;

//     const answer = await model.call(prompt);
//     return answer;
// };