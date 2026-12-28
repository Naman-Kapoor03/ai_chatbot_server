import fs from "fs";
import csv from "csv-parser";
import { MongoClient } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

// ------------------------------
// CONFIG
// ------------------------------
const CSV_PATH = "./src/data/candidate_data_updated.csv";
const BATCH_SIZE = 500;

// ------------------------------
// READ CSV AS STREAM + CLEAN DATA
// ------------------------------
function readCsv(filePath) {
  return new Promise((resolve, reject) => {
    const rows = [];

    fs.createReadStream(filePath)
      .pipe(csv())
      .on("data", (row) => {
        // Convert "not available" → ""
        for (let key in row) {
          if (typeof row[key] === "string") {
            const value = row[key].trim().toLowerCase();
            if (
              value === "not available" ||
              value === "not_available" ||
              value === "n/a" ||
              value === "na" ||
              value === "none" ||
              value === "null"
            ) {
              row[key] = "";
            }
          }
        }

        // Filter only those with Skills != empty
        const skills = row["Skills"] || row["skills"] || "";

        if (String(skills).trim() !== "") {
          rows.push(row);
        }
      })
      .on("end", () => resolve(rows))
      .on("error", (err) => reject(err));
  });
}

// ------------------------------
// INSERT INTO MONGODB
// ------------------------------
async function insertIntoMongo(data) {
  const client = new MongoClient(process.env.MONGODB_URI);

  try {
    await client.connect();
    console.log("🚀 MongoDB connected!");

    const db = client.db(process.env.MONGO_DB_NAME);
    const collection = db.collection("candidates");

    console.log(`📦 Preparing to insert ${data.length} records...`);

    for (let i = 0; i < data.length; i += BATCH_SIZE) {
      const batch = data.slice(i, i + BATCH_SIZE);

      await collection.insertMany(batch);
      console.log(`✔ Inserted batch: ${i} → ${i + batch.length}`);
    }

    console.log("🎉 All CSV data inserted successfully!");
  } catch (err) {
    console.error("  MongoDB Insert Error:", err);
  } finally {
    await client.close();
  }
}

// ------------------------------
// MAIN
// ------------------------------
async function start() {
  console.log("📄 Reading CSV...");
  const rows = await readCsv(CSV_PATH);

  console.log(`📊 Total Filtered Rows (Skill not empty): ${rows.length}`);

  await insertIntoMongo(rows);
}

start();
