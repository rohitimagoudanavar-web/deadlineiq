import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { requireDirectPool } from "../postgres-connection.js";

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const schemaPath = path.resolve(
  currentDirectory,
  "../migrations/001_postgres_schema.sql"
);

const expectedTables = [
  "users",
  "assignments",
  "assignment_recipients",
  "notifications",
  "submission_audit_history",
  "student_preferences",
  "ai_study_plans",
  "ai_analytics_reports",
];

const expectedColumns = {
  users: [
    "id",
    "full_name",
    "email",
    "password_hash",
    "role",
    "usn",
    "branch",
    "semester",
    "is_active",
    "must_change_password",
    "created_at",
  ],
  assignments: [
    "id",
    "title",
    "subject",
    "instructions",
    "priority",
    "deadline",
    "deadline_time",
    "target_type",
    "target_branch",
    "target_semester",
    "is_published",
    "created_by",
    "created_at",
    "question_pdf_name",
    "question_pdf_mime",
    "question_pdf_size",
    "question_pdf_data",
    "total_marks",
  ],
  assignment_recipients: [
    "id",
    "assignment_id",
    "student_id",
    "status",
    "marked_by",
    "marked_at",
    "created_at",
    "qr_token",
    "qr_scanned",
    "qr_scanned_at",
    "marks_obtained",
    "total_marks",
  ],
  notifications: [
    "id",
    "user_id",
    "title",
    "message",
    "assignment_id",
    "is_read",
    "created_at",
  ],
  submission_audit_history: [
    "id",
    "assignment_id",
    "student_id",
    "previous_status",
    "new_status",
    "changed_by",
    "changed_at",
  ],
  student_preferences: [
    "user_id",
    "daily_study_hours",
    "preferred_start_time",
    "preferred_end_time",
    "updated_at",
  ],
  ai_study_plans: [
    "id",
    "user_id",
    "model",
    "is_fallback",
    "content",
    "created_at",
  ],
  ai_analytics_reports: [
    "id",
    "user_id",
    "model",
    "is_fallback",
    "content",
    "created_at",
  ],
};

let pool = null;
let client = null;

function getSchemaTableBlock(schemaSql, tableName) {
  const match = schemaSql.match(
    new RegExp(
      `CREATE TABLE IF NOT EXISTS ${tableName}\\s*\\(([\\s\\S]*?)\\s*\\);`,
      "i"
    )
  );
  return match?.[1] || "";
}

function hasSchemaColumn(tableBlock, columnName) {
  return new RegExp(
    `^\\s*${columnName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+`,
    "m"
  ).test(tableBlock);
}

try {
  pool = requireDirectPool();
  const sql = await fs.readFile(schemaPath, "utf8");
  client = await pool.connect();

  await client.query("BEGIN");

  for (const table of expectedTables) {
    const tableBlock = getSchemaTableBlock(sql, table);
    if (!tableBlock) {
      throw new Error(
        `Schema verification failed; could not find table ${table} in migration schema`
      );
    }
    const missingSchemaColumns = expectedColumns[table].filter(
      (column) => !hasSchemaColumn(tableBlock, column)
    );
    if (missingSchemaColumns.length > 0) {
      throw new Error(
        `Schema verification failed; migration schema ${table} is missing expected columns: ${missingSchemaColumns.join(", ")}`
      );
    }
  }

  await client.query(sql);

  const verification = await client.query(
    `
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename = ANY($1::text[])
    `,
    [expectedTables]
  );

  const foundTables = new Set(
    verification.rows.map((row) => row.tablename)
  );
  const missingTables = expectedTables.filter(
    (table) => !foundTables.has(table)
  );

  if (missingTables.length > 0) {
    throw new Error(
      `Schema verification failed; missing public tables: ${missingTables.join(", ")}`
    );
  }

  const columnVerification = await client.query(
    `
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])
    `,
    [expectedTables]
  );

  const foundColumns = new Map(
    expectedTables.map((table) => [table, new Set()])
  );
  for (const row of columnVerification.rows) {
    foundColumns.get(row.table_name)?.add(row.column_name);
  }

  const missingColumnsByTable = [];
  for (const table of expectedTables) {
    const missingColumns = expectedColumns[table].filter(
      (column) => !foundColumns.get(table)?.has(column)
    );
    if (missingColumns.length > 0) {
      missingColumnsByTable.push(
        `${table}: ${missingColumns.join(", ")}`
      );
    }
  }

  if (missingColumnsByTable.length > 0) {
    throw new Error(
      `Schema verification failed; missing columns: ${missingColumnsByTable.join("; ")}`
    );
  }

  await client.query("COMMIT");
  console.log("PostgreSQL schema applied and verified successfully.");
} catch (error) {
  if (client) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original schema application error.
    }
  }
  const detail =
    error instanceof Error ? error.message : String(error);
  const sanitizedDetail = detail
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, "postgresql://[redacted]@")
    .replace(/DATABASE_URL(?:_DIRECT)?=[^\s]+/gi, "DATABASE_URL=[redacted]");
  console.error(
    "PostgreSQL schema application failed:",
    sanitizedDetail
  );
  process.exitCode = 1;
} finally {
  if (client) client.release();
  if (pool) await pool.end();
}
