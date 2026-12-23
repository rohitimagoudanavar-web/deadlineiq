import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);

const dataDirectory = path.join(currentDirectory, "data");

if (!fs.existsSync(dataDirectory)) {
  fs.mkdirSync(dataDirectory, { recursive: true });
}

const databasePath = path.join(dataDirectory, "deadlineiq.db");

const db = new Database(databasePath);

// Database configuration
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

// Core database tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'student')),
    usn TEXT UNIQUE COLLATE NOCASE,
    branch TEXT,
    semester INTEGER,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
    deadline TEXT NOT NULL,
    deadline_time TEXT NOT NULL DEFAULT '23:59',
    target_type TEXT NOT NULL CHECK (target_type IN ('branch_semester', 'usn_list')),
    target_branch TEXT,
    target_semester INTEGER,
    is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
    created_by INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (created_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS assignment_recipients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'Not Submitted' CHECK (status IN ('Submitted', 'Not Submitted')),
    marked_by INTEGER,
    marked_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (assignment_id, student_id),
    FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id),
    FOREIGN KEY (marked_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    assignment_id INTEGER,
    is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS submission_audit_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    previous_status TEXT NOT NULL,
    new_status TEXT NOT NULL CHECK (new_status IN ('Submitted', 'Not Submitted')),
    changed_by INTEGER NOT NULL,
    changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id),
    FOREIGN KEY (changed_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS student_preferences (
    user_id INTEGER PRIMARY KEY,
    daily_study_hours REAL NOT NULL DEFAULT 4,
    preferred_start_time TEXT NOT NULL DEFAULT '18:00',
    preferred_end_time TEXT NOT NULL DEFAULT '22:00',
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_study_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    model TEXT NOT NULL,
    is_fallback INTEGER NOT NULL DEFAULT 0 CHECK (is_fallback IN (0, 1)),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_analytics_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    model TEXT NOT NULL,
    is_fallback INTEGER NOT NULL DEFAULT 0 CHECK (is_fallback IN (0, 1)),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

// Safe additive migrations for existing databases (never drops existing data)
function ensureColumn(tableName, columnName, columnDef) {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
  const exists = columns.some((col) => col.name === columnName);
  if (!exists) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
    console.log(`Migration: added ${tableName}.${columnName}`);
  }
}

ensureColumn(
  "users",
  "must_change_password",
  "INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1))"
);
ensureColumn("notifications", "assignment_id", "INTEGER");

// Check whether assignments table needs safe upgrade for 'Urgent' priority,
// deadline_time, and is_published.
const assignmentTableMeta = db
  .prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'assignments'"
  )
  .get();

if (assignmentTableMeta?.sql && !assignmentTableMeta.sql.includes("'Urgent'")) {
  console.log("Migration: upgrading assignments table to support Urgent priority, deadline_time, and drafts...");
  const existingCols = new Set(
    db
      .prepare("PRAGMA table_info(assignments)")
      .all()
      .map((c) => c.name)
  );
  const timeExpr = existingCols.has("deadline_time")
    ? "COALESCE(deadline_time, '23:59')"
    : "'23:59'";
  const pubExpr = existingCols.has("is_published")
    ? "COALESCE(is_published, 1)"
    : "1";

  db.pragma("foreign_keys = OFF");
  const migrateTx = db.transaction(() => {
    db.exec(`
      CREATE TABLE assignments_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        subject TEXT NOT NULL,
        instructions TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
        deadline TEXT NOT NULL,
        deadline_time TEXT NOT NULL DEFAULT '23:59',
        target_type TEXT NOT NULL CHECK (target_type IN ('branch_semester', 'usn_list')),
        target_branch TEXT,
        target_semester INTEGER,
        is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
        created_by INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (created_by) REFERENCES users(id)
      );

      INSERT INTO assignments_new (
        id, title, subject, instructions, priority, deadline, deadline_time,
        target_type, target_branch, target_semester, is_published, created_by, created_at
      )
      SELECT
        id, title, subject, instructions, priority, deadline, ${timeExpr},
        target_type, target_branch, target_semester, ${pubExpr}, created_by, created_at
      FROM assignments;

      DROP TABLE assignments;
      ALTER TABLE assignments_new RENAME TO assignments;
    `);
  });
  try {
    migrateTx();
    console.log("Migration: assignments table upgraded successfully (all records preserved).");
  } finally {
    db.pragma("foreign_keys = ON");
  }
} else {
  ensureColumn("assignments", "deadline_time", "TEXT NOT NULL DEFAULT '23:59'");
  ensureColumn(
    "assignments",
    "is_published",
    "INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1))"
  );
}

ensureColumn("assignments", "question_pdf_name", "TEXT");
ensureColumn("assignments", "question_pdf_mime", "TEXT");
ensureColumn("assignments", "question_pdf_size", "INTEGER");
ensureColumn("assignments", "question_pdf_data", "BLOB");

// Indexes
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
  CREATE INDEX IF NOT EXISTS idx_users_branch_semester ON users(branch, semester);
  CREATE INDEX IF NOT EXISTS idx_assignments_created_by ON assignments(created_by);
  CREATE INDEX IF NOT EXISTS idx_assignments_published ON assignments(is_published);
  CREATE INDEX IF NOT EXISTS idx_assignment_recipients_student ON assignment_recipients(student_id);
  CREATE INDEX IF NOT EXISTS idx_assignment_recipients_assignment ON assignment_recipients(assignment_id);
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
  CREATE INDEX IF NOT EXISTS idx_audit_assignment ON submission_audit_history(assignment_id);
  CREATE INDEX IF NOT EXISTS idx_audit_changed_at ON submission_audit_history(changed_at);
  CREATE INDEX IF NOT EXISTS idx_ai_plans_user ON ai_study_plans(user_id);
  CREATE INDEX IF NOT EXISTS idx_ai_reports_user ON ai_analytics_reports(user_id);
`);

console.log("DEADLINEIQ database initialized.");
console.log(`Database location: ${databasePath}`);

export default db;
