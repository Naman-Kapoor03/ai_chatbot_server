// src/db/postgres.js
import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;

const useConnectionString = Boolean(process.env.DATABASE_URL);

const poolConfig = useConnectionString
  ? {
      connectionString: process.env.DATABASE_URL,
    }
  : {
      host: process.env.PGHOST || "localhost",
      port: Number(process.env.PGPORT || 5432),
      user: process.env.PGUSER || "postgres",
      password: process.env.PGPASSWORD || "",
      database: process.env.PGDATABASE || "postgres",
    };

if (process.env.PGSSL === "true") {
  poolConfig.ssl = { rejectUnauthorized: false };
}

const pool = new Pool(poolConfig);

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL pool error:", err.message);
});

/**
 * Execute a parameterized SQL query.
 */
export const query = (text, params = []) => pool.query(text, params);

/**
 * Verify PostgreSQL connectivity.
 */
export async function testConnection() {
  try {
    const res = await pool.query("SELECT NOW() AS now, current_database() AS db");
    console.log(
      `✅ PostgreSQL connected to "${res.rows[0].db}" at ${res.rows[0].now}`
    );
    return { success: true, ...res.rows[0] };
  } catch (err) {
    console.error("❌ PostgreSQL connection failed:", err.message);
    return { success: false, error: err.message };
  }
}

export default pool;
