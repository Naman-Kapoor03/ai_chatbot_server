// import { Pinecone } from "@pinecone-database/pinecone";
// import dotenv from "dotenv";
// dotenv.config();

// const pc = new Pinecone({
//   apiKey: process.env.PINECONE_API_KEY,
// });

// const index = pc.index(
//   process.env.PINECONE_INDEX,
//   process.env.PINECONE_HOST
// );

// // test
// const info = await index.describeIndexStats();
// console.log(info);

// src/db/pinecone.js

// import { Pinecone } from "@pinecone-database/pinecone";
// import dotenv from "dotenv";
// dotenv.config();

// const pc = new Pinecone({
//   apiKey: process.env.PINECONE_API_KEY,
// });

// console.log("this is the pc==>",pc)

// export const index = pc.index(process.env.PINECONE_INDEX);

// try {
//   const info = await index.describeIndexStats();
//   console.log("Pinecone index stats:", info);
// } catch (err) {
//   console.error("Pinecone connection error:", err.message);
// }

// src/db/pinecone.js
import { Pinecone } from "@pinecone-database/pinecone";
import dotenv from "dotenv";
dotenv.config();

if (!process.env.PINECONE_API_KEY) {
  throw new Error("Missing PINECONE_API_KEY");
}
if (!process.env.PINECONE_INDEX) {
  throw new Error("Missing PINECONE_INDEX");
}

const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
export const index = pc.index(process.env.PINECONE_INDEX);


