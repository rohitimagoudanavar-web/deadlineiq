import dotenv from "dotenv";
dotenv.config();
import { query } from "../postgres-connection.js";
import crypto from "node:crypto";

async function main() {
  try {
    await query(`ALTER TABLE assignment_recipients ADD COLUMN IF NOT EXISTS qr_token TEXT UNIQUE`);
    await query(`ALTER TABLE assignment_recipients ADD COLUMN IF NOT EXISTS qr_scanned BOOLEAN DEFAULT FALSE`);
    await query(`ALTER TABLE assignment_recipients ADD COLUMN IF NOT EXISTS qr_scanned_at TIMESTAMPTZ`);
    await query(`CREATE INDEX IF NOT EXISTS idx_assignment_recipients_qr_token ON assignment_recipients(qr_token)`);

    const recipients = await query(`SELECT id FROM assignment_recipients WHERE qr_token IS NULL`);
    for (const r of recipients.rows) {
      const token = crypto.randomBytes(16).toString("hex");
      await query(`UPDATE assignment_recipients SET qr_token = $1 WHERE id = $2`, [token, r.id]);
    }

    console.log("✅ QR columns added and tokens generated.");
  } catch (e) {
    console.error("❌ Migration failed:", e.message);
    process.exit(1);
  }
}

main();
