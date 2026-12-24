import dotenv from "dotenv";
dotenv.config();
import { query } from "../postgres-connection.js";

async function main() {
  try {
    await query(`ALTER TABLE assignments ADD COLUMN IF NOT EXISTS total_marks INTEGER DEFAULT 100`);
    console.log("✅ total_marks column added to assignments.");
  } catch (e) {
    console.error("❌ Migration failed:", e.message);
    process.exit(1);
  }
}

main();
