import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import dotenv from "dotenv";

dotenv.config();

const TABLES = [
  "users",
  "assignments",
  "assignment_recipients",
  "notifications",
  "submission_audit_history",
  "student_preferences",
  "ai_study_plans",
  "ai_analytics_reports",
];

const DEFAULT_SQLITE_PATH =
  "D:/DEADLINEIQ/backend/data/deadlineiq.db";

function parseArgs(argv) {
  const args = {
    dryRun: true,
    checkTarget: false,
    allowEmptyTarget: false,
    sqlitePath: DEFAULT_SQLITE_PATH,
  };

  for (const arg of argv) {
    if (arg === "--import") args.dryRun = false;
    if (arg === "--dry-run") args.dryRun = true;
    if (arg === "--check-target") args.checkTarget = true;
    if (arg === "--allow-empty-target") args.allowEmptyTarget = true;
    if (arg.startsWith("--sqlite=")) {
      args.sqlitePath = arg.slice("--sqlite=".length);
    }
  }

  return args;
}

function fail(message) {
  console.error(`Migration aborted: ${message}`);
  process.exitCode = 1;
}

function normalizeTimestamp(value) {
  if (value === null || value === undefined || value === "") return null;
  const text = String(value).trim();
  if (/([zZ]|[+-]\d{2}:?\d{2})$/.test(text)) return text;
  return `${text}Z`;
}

function normalizeDate(value) {
  if (value === null || value === undefined || value === "") return null;
  return String(value).slice(0, 10);
}

function isValidDate(value) {
  const text = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidTimestamp(value) {
  if (value === null || value === undefined || value === "") return false;
  const text = String(value).trim();
  if (
    !/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(
      text
    )
  ) {
    return false;
  }
  return !Number.isNaN(Date.parse(normalizeTimestamp(text)));
}

function normalizeBoolean(value) {
  if (typeof value === "boolean") return value;
  return Number(value) === 1;
}

function normalizeBlob(value) {
  if (value === null || value === undefined) return null;
  return Buffer.from(value);
}

function duplicateRows(rows, field) {
  const groups = new Map();
  for (const row of rows) {
    const value = row[field];
    if (value === null || value === undefined || value === "") continue;
    const normalized = String(value).trim().toLowerCase();
    if (!groups.has(normalized)) groups.set(normalized, []);
    groups.get(normalized).push(row.id);
  }
  return [...groups.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([value, ids]) => ({ value, ids }));
}

function readSource(sqlitePath) {
  if (!fs.existsSync(sqlitePath)) {
    throw new Error("SQLite source database does not exist.");
  }

  const db = new Database(sqlitePath, {
    readonly: true,
    fileMustExist: true,
  });
  db.pragma("query_only = ON");

  const existingTables = new Set(
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table'"
      )
      .all()
      .map((row) => row.name)
  );

  const missing = TABLES.filter((table) => !existingTables.has(table));
  if (missing.length > 0) {
    db.close();
    throw new Error(`SQLite source is missing tables: ${missing.join(", ")}`);
  }

  const data = {};
  for (const table of TABLES) {
    data[table] = db.prepare(`SELECT * FROM ${table}`).all();
  }

  const fkViolations = db.prepare("PRAGMA foreign_key_check").all();
  db.close();

  return { data, fkViolations };
}

function printSourceReport(data, fkViolations) {
  console.log("SQLite source read-only dry-run");
  for (const table of TABLES) {
    console.log(`${table}: ${data[table].length}`);
  }

  const duplicateEmails = duplicateRows(data.users, "email");
  const duplicateUsns = duplicateRows(data.users, "usn");
  const incompatibilities = [];

  const addIssue = (table, recordId, field, value, reason) => {
    incompatibilities.push({ table, recordId, field, value, reason });
  };

  for (const row of data.users) {
    if (
      row.semester !== null &&
      row.semester !== undefined &&
      (!Number.isInteger(Number(row.semester)) ||
        Number(row.semester) < 1 ||
        Number(row.semester) > 8)
    ) {
      addIssue(
        "users",
        row.id,
        "semester",
        row.semester,
        "expected integer from 1 through 8 or NULL"
      );
    }
  }

  for (const row of data.assignments) {
    if (!isValidDate(row.deadline)) {
      addIssue(
        "assignments",
        row.id,
        "deadline",
        row.deadline,
        "expected valid PostgreSQL DATE value in YYYY-MM-DD format"
      );
    }
    if (
      row.target_semester !== null &&
      row.target_semester !== undefined &&
      (!Number.isInteger(Number(row.target_semester)) ||
        Number(row.target_semester) < 1 ||
        Number(row.target_semester) > 8)
    ) {
      addIssue(
        "assignments",
        row.id,
        "target_semester",
        row.target_semester,
        "expected integer from 1 through 8 or NULL"
      );
    }
  }

  const assignmentIds = new Set(data.assignments.map((row) => row.id));
  for (const row of data.notifications) {
    if (
      row.assignment_id !== null &&
      row.assignment_id !== undefined &&
      !assignmentIds.has(row.assignment_id)
    ) {
      addIssue(
        "notifications",
        row.id,
        "assignment_id",
        row.assignment_id,
        "references a missing assignments record"
      );
    }
  }

  const timestampChecks = [
    ["users", data.users, "created_at", "id", false],
    ["assignments", data.assignments, "created_at", "id", false],
    ["assignment_recipients", data.assignment_recipients, "marked_at", "id", true],
    ["assignment_recipients", data.assignment_recipients, "created_at", "id", false],
    ["notifications", data.notifications, "created_at", "id", false],
    ["submission_audit_history", data.submission_audit_history, "changed_at", "id", false],
    ["student_preferences", data.student_preferences, "updated_at", "user_id", false],
    ["ai_study_plans", data.ai_study_plans, "created_at", "id", false],
    ["ai_analytics_reports", data.ai_analytics_reports, "created_at", "id", false],
  ];

  for (const [table, rows, field, idField, nullable] of timestampChecks) {
    for (const row of rows) {
      const value = row[field];
      if (nullable && (value === null || value === undefined || value === "")) {
        continue;
      }
      if (!isValidTimestamp(value)) {
        addIssue(
          table,
          row[idField],
          field,
          value,
          nullable
            ? "expected valid TIMESTAMPTZ value or NULL"
            : "expected valid non-NULL TIMESTAMPTZ value"
        );
      }
    }
  }

  console.log(`duplicate emails: ${duplicateEmails.length}`);
  console.log(`duplicate USNs: ${duplicateUsns.length}`);
  console.log(`SQLite foreign-key violations: ${fkViolations.length}`);
  console.log(`migration incompatibilities: ${incompatibilities.length}`);

  for (const issue of incompatibilities) {
    console.log(
      `INCOMPATIBILITY table=${issue.table} record_id=${issue.recordId} field=${issue.field} value=${JSON.stringify(issue.value)} reason=${issue.reason}`
    );
  }

  if (duplicateEmails.length > 0) {
    for (const duplicate of duplicateEmails) {
      console.log(
        `INCOMPATIBILITY table=users record_id=${duplicate.ids.join(",")} field=email value=${JSON.stringify(duplicate.value)} reason=duplicate email values`
      );
    }
  }
  if (duplicateUsns.length > 0) {
    for (const duplicate of duplicateUsns) {
      console.log(
        `INCOMPATIBILITY table=users record_id=${duplicate.ids.join(",")} field=usn value=${JSON.stringify(duplicate.value)} reason=duplicate USN values`
      );
    }
  }
  if (fkViolations.length > 0) {
    for (const violation of fkViolations) {
      console.log(
        `INCOMPATIBILITY table=${violation.table || "unknown"} record_id=${violation.rowid ?? "unknown"} field=foreign_key value=${JSON.stringify(violation)} reason=SQLite foreign-key violation`
      );
    }
  }

  if (
    incompatibilities.length > 0 ||
    duplicateEmails.length > 0 ||
    duplicateUsns.length > 0 ||
    fkViolations.length > 0
  ) {
    fail("source contains migration incompatibilities");
  }
}

async function createPostgresPool() {
  const connectionString =
    process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL_DIRECT or DATABASE_URL is not configured."
    );
  }

  const pgModule = await import("pg");
  const { Pool } = pgModule.default ?? pgModule;
  return new Pool({
    connectionString,
    ssl: /sslmode=disable/i.test(connectionString)
      ? false
      : { rejectUnauthorized: true },
    max: 5,
    connectionTimeoutMillis: 10_000,
  });
}

async function checkTargetCounts(pool) {
  for (const table of TABLES) {
    const result = await pool.query(
      `SELECT COUNT(*)::integer AS count FROM ${table}`
    );
    console.log(`PostgreSQL ${table}: ${result.rows[0].count}`);
  }
}

function sourceRows(data) {
  return {
    users: data.users.map((row) => [
      row.id,
      row.full_name,
      row.email,
      row.password_hash,
      row.role,
      row.usn ?? null,
      row.branch ?? null,
      row.semester ?? null,
      normalizeBoolean(row.is_active),
      normalizeBoolean(row.must_change_password),
      normalizeTimestamp(row.created_at),
    ]),
    assignments: data.assignments.map((row) => [
      row.id,
      row.title,
      row.subject,
      row.instructions ?? "",
      row.priority,
      normalizeDate(row.deadline),
      row.deadline_time ?? "23:59",
      row.target_type,
      row.target_branch ?? null,
      row.target_semester ?? null,
      normalizeBoolean(row.is_published),
      row.created_by,
      normalizeTimestamp(row.created_at),
      row.question_pdf_name ?? null,
      row.question_pdf_mime ?? null,
      row.question_pdf_size ?? null,
      normalizeBlob(row.question_pdf_data),
    ]),
    assignment_recipients: data.assignment_recipients.map((row) => [
      row.id,
      row.assignment_id,
      row.student_id,
      row.status,
      row.marked_by ?? null,
      normalizeTimestamp(row.marked_at),
      normalizeTimestamp(row.created_at),
    ]),
    notifications: data.notifications.map((row) => [
      row.id,
      row.user_id,
      row.title,
      row.message,
      row.assignment_id ?? null,
      normalizeBoolean(row.is_read),
      normalizeTimestamp(row.created_at),
    ]),
    submission_audit_history: data.submission_audit_history.map((row) => [
      row.id,
      row.assignment_id,
      row.student_id,
      row.previous_status,
      row.new_status,
      row.changed_by,
      normalizeTimestamp(row.changed_at),
    ]),
    student_preferences: data.student_preferences.map((row) => [
      row.user_id,
      row.daily_study_hours,
      row.preferred_start_time,
      row.preferred_end_time,
      normalizeTimestamp(row.updated_at),
    ]),
    ai_study_plans: data.ai_study_plans.map((row) => [
      row.id,
      row.user_id,
      row.model,
      normalizeBoolean(row.is_fallback),
      row.content,
      normalizeTimestamp(row.created_at),
    ]),
    ai_analytics_reports: data.ai_analytics_reports.map((row) => [
      row.id,
      row.user_id,
      row.model,
      normalizeBoolean(row.is_fallback),
      row.content,
      normalizeTimestamp(row.created_at),
    ]),
  };
}

const INSERT_SQL = {
  users:
    "INSERT INTO users (id, full_name, email, password_hash, role, usn, branch, semester, is_active, must_change_password, created_at) OVERRIDING SYSTEM VALUE VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
  assignments:
    "INSERT INTO assignments (id, title, subject, instructions, priority, deadline, deadline_time, target_type, target_branch, target_semester, is_published, created_by, created_at, question_pdf_name, question_pdf_mime, question_pdf_size, question_pdf_data) OVERRIDING SYSTEM VALUE VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)",
  assignment_recipients:
    "INSERT INTO assignment_recipients (id, assignment_id, student_id, status, marked_by, marked_at, created_at) OVERRIDING SYSTEM VALUE VALUES ($1,$2,$3,$4,$5,$6,$7)",
  notifications:
    "INSERT INTO notifications (id, user_id, title, message, assignment_id, is_read, created_at) OVERRIDING SYSTEM VALUE VALUES ($1,$2,$3,$4,$5,$6,$7)",
  submission_audit_history:
    "INSERT INTO submission_audit_history (id, assignment_id, student_id, previous_status, new_status, changed_by, changed_at) OVERRIDING SYSTEM VALUE VALUES ($1,$2,$3,$4,$5,$6,$7)",
  student_preferences:
    "INSERT INTO student_preferences (user_id, daily_study_hours, preferred_start_time, preferred_end_time, updated_at) VALUES ($1,$2,$3,$4,$5)",
  ai_study_plans:
    "INSERT INTO ai_study_plans (id, user_id, model, is_fallback, content, created_at) OVERRIDING SYSTEM VALUE VALUES ($1,$2,$3,$4,$5,$6)",
  ai_analytics_reports:
    "INSERT INTO ai_analytics_reports (id, user_id, model, is_fallback, content, created_at) OVERRIDING SYSTEM VALUE VALUES ($1,$2,$3,$4,$5,$6)",
};

async function importData(data) {
  const pool = await createPostgresPool();
  const client = await pool.connect();

  try {
    const counts = {};
    for (const table of TABLES) {
      const result = await client.query(
        `SELECT COUNT(*)::integer AS count FROM ${table}`
      );
      counts[table] = result.rows[0].count;
    }
    const nonEmpty = TABLES.filter((table) => counts[table] > 0);
    if (nonEmpty.length > 0) {
      throw new Error(
        `target PostgreSQL tables are not empty: ${nonEmpty.join(", ")}`
      );
    }

    const rows = sourceRows(data);
    await client.query("BEGIN");

    for (const table of TABLES) {
      for (const values of rows[table]) {
        await client.query(INSERT_SQL[table], values);
      }
    }

    for (const table of [
      "users",
      "assignments",
      "assignment_recipients",
      "notifications",
      "submission_audit_history",
      "ai_study_plans",
      "ai_analytics_reports",
    ]) {
      await client.query(
        `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM ${table}`
      );
    }

    for (const table of TABLES) {
      const sourceCount = data[table].length;
      const target = await client.query(
        `SELECT COUNT(*)::integer AS count FROM ${table}`
      );
      if (target.rows[0].count !== sourceCount) {
        throw new Error(
          `post-import count mismatch for ${table}: source=${sourceCount}, target=${target.rows[0].count}`
        );
      }
    }

    const fkChecks = [
      "SELECT 1 FROM assignments a LEFT JOIN users u ON u.id = a.created_by WHERE u.id IS NULL LIMIT 1",
      "SELECT 1 FROM assignment_recipients r LEFT JOIN assignments a ON a.id = r.assignment_id LEFT JOIN users u ON u.id = r.student_id WHERE a.id IS NULL OR u.id IS NULL LIMIT 1",
      "SELECT 1 FROM notifications n LEFT JOIN users u ON u.id = n.user_id WHERE u.id IS NULL LIMIT 1",
      "SELECT 1 FROM submission_audit_history h LEFT JOIN assignments a ON a.id = h.assignment_id LEFT JOIN users s ON s.id = h.student_id LEFT JOIN users c ON c.id = h.changed_by WHERE a.id IS NULL OR s.id IS NULL OR c.id IS NULL LIMIT 1",
      "SELECT 1 FROM student_preferences p LEFT JOIN users u ON u.id = p.user_id WHERE u.id IS NULL LIMIT 1",
      "SELECT 1 FROM ai_study_plans p LEFT JOIN users u ON u.id = p.user_id WHERE u.id IS NULL LIMIT 1",
      "SELECT 1 FROM ai_analytics_reports r LEFT JOIN users u ON u.id = r.user_id WHERE u.id IS NULL LIMIT 1",
    ];
    for (const check of fkChecks) {
      const result = await client.query(check);
      if (result.rowCount > 0) {
        throw new Error("post-import foreign-key integrity check failed");
      }
    }

    await client.query("COMMIT");

    console.log("SQLite-to-Neon import completed and row counts verified.");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sqlitePath = path.resolve(args.sqlitePath);

  let source;
  try {
    source = readSource(sqlitePath);
  } catch (error) {
    fail(error.message);
    return;
  }

  printSourceReport(source.data, source.fkViolations);
  if (process.exitCode) return;

  if (args.dryRun) {
    if (args.checkTarget) {
      let pool;
      try {
        pool = await createPostgresPool();
        await checkTargetCounts(pool);
      } catch (error) {
        fail(error.message);
        return;
      } finally {
        await pool?.end();
      }
    }
    console.log("Dry-run completed. No PostgreSQL writes performed.");
    return;
  }

  if (!args.allowEmptyTarget) {
    fail(
      "import requires --allow-empty-target and an explicitly empty PostgreSQL target"
    );
    return;
  }

  try {
    await importData(source.data);
  } catch (error) {
    fail(error.message);
  }
}

main();
