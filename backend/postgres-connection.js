
import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const { Pool } = pg;

const connectionString =
  process.env.DATABASE_URL ||
  process.env.DATABASE_URL_DIRECT ||
  null;

function buildPool(url) {
  if (!url) return null;

  return new Pool({
    connectionString: url,
    ssl: {
      rejectUnauthorized: true,
    },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
}

export const pool = buildPool(connectionString);

export const directPool = process.env.DATABASE_URL_DIRECT
  ? buildPool(process.env.DATABASE_URL_DIRECT)
  : null;

// Log pooled connection errors without crashing the application.
if (pool) {
  pool.on("error", (error) => {
    console.error("PostgreSQL pool idle client error:", error.message || error);
  });
}

export function requirePool() {
  if (!pool) {
    throw new Error(
      "DATABASE_URL or DATABASE_URL_DIRECT is not configured."
    );
  }

  return pool;
}

export function requireDirectPool() {
  if (!directPool) {
    throw new Error(
      "DATABASE_URL_DIRECT is not configured."
    );
  }

  return directPool;
}

export async function query(text, params = []) {
  return requirePool().query(text, params);
}

export async function withTransaction(callback) {
  const client = await requirePool().connect();

  try {
    await client.query("BEGIN");

    const result = await callback(client);

    await client.query("COMMIT");

    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
  }
}
