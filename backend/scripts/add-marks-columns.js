import dotenv from "dotenv";
dotenv.config();
import { query } from "../postgres-connection.js";

async function main() {
  try {
    await query(`ALTER TABLE assignment_recipients ADD COLUMN IF NOT EXISTS marks_obtained INTEGER`);
    await query(`ALTER TABLE assignment_recipients ADD COLUMN IF NOT EXISTS total_marks INTEGER DEFAULT 100`);
    await query(`CREATE INDEX IF NOT EXISTS idx_assignment_recipients_marks ON assignment_recipients(marks_obtained)`);

    console.log("✅ Marks columns added to assignment_recipients.");
  } catch (e) {
    console.error("❌ Migration failed:", e.message);
    process.exit(1);
  }
}

main();
