
import crypto from "node:crypto";
import QRCode from "qrcode";
import { query } from "./postgres-connection.js";

// --------------------------------------------------
// USER SERIALIZATION
// --------------------------------------------------

export function serializeUser(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    usn: row.usn ?? null,
    branch: row.branch ?? null,
    semester: row.semester ?? null,
    isActive:
      row.is_active === undefined
        ? true
        : row.is_active === true || row.is_active === 1,
    mustChangePassword:
      row.must_change_password === true ||
      row.must_change_password === 1,
    createdAt: row.created_at ?? null,
  };
}

export function getFirstZodError(result) {
  return result.error?.issues?.[0]?.message || "Invalid input provided.";
}

// --------------------------------------------------
// INDIA DATE AND TIME HELPERS
// --------------------------------------------------

export function getIndiaToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function getIndiaDateTimeString() {
  return new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "full",
    timeStyle: "short",
  });
}

export function normalizeDeadlineDate(deadline) {
  if (deadline == null) return "";

  // PostgreSQL may return DATE/TIMESTAMPTZ columns as JS Date objects.
  if (deadline instanceof Date) {
    return deadline.toISOString().slice(0, 10);
  }

  return String(deadline).slice(0, 10);
}

export function normalizeDeadlineTime(deadlineTime) {
  const value = String(deadlineTime || "23:59").trim();
  return /^\d{2}:\d{2}$/.test(value) ? value : "23:59";
}

// Parse deadline in IST (+05:30) and return Date object.
export function getDeadlineInstant(deadline, deadlineTime = "23:59") {
  const d = normalizeDeadlineDate(deadline);
  const t = normalizeDeadlineTime(deadlineTime);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;

  const parsed = new Date(`${d}T${t}:00+05:30`);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isDeadlineOverdue(deadline, deadlineTime, isSubmitted) {
  if (isSubmitted) return false;

  const instant = getDeadlineInstant(deadline, deadlineTime);

  if (!instant) return false;

  return instant.getTime() < Date.now();
}

export function getTimeRemainingLabel(deadline, deadlineTime, isSubmitted) {
  if (isSubmitted) return "Completed";

  const instant = getDeadlineInstant(deadline, deadlineTime);

  if (!instant) return "No deadline";

  const diffMs = instant.getTime() - Date.now();

  if (diffMs < 0) {
    const overdueHours = Math.max(
      1,
      Math.floor(Math.abs(diffMs) / 3600000)
    );

    const overdueDays = Math.floor(overdueHours / 24);

    if (overdueDays >= 1) return `Overdue by ${overdueDays}d`;

    return `Overdue by ${overdueHours}h`;
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);

  if (days > 0) return `${days}d ${hours}h left`;

  if (hours > 0) {
    return `${hours}h ${totalMinutes % 60}m left`;
  }

  return `${Math.max(1, totalMinutes)}m left`;
}

// --------------------------------------------------
// POSTGRESQL DATABASE HELPERS
// --------------------------------------------------

// Use the supplied transaction client when available.
// Otherwise, use the shared PostgreSQL connection pool.

function executeQuery(client, sql, params = []) {
  if (client) {
    return client.query(sql, params);
  }

  return query(sql, params);
}

// --------------------------------------------------
// CREATE ONE NOTIFICATION
// --------------------------------------------------

// Notification delivery is best-effort: a database failure here must never
// crash the server or fail the request that triggered it. Errors are logged
// and swallowed so the caller's primary operation still succeeds.
export async function createNotification(
  userId,
  title,
  message,
  assignmentId = null,
  client = null
) {
  try {
    await executeQuery(
      client,
      `
      INSERT INTO notifications (
        user_id,
        title,
        message,
        assignment_id,
        is_read
      )
      VALUES ($1, $2, $3, $4, FALSE)
    `,
      [userId, title, message, assignmentId]
    );
  } catch (error) {
    console.error(
      `createNotification failed for user ${userId}:`,
      error.message || error
    );
  }
}

// --------------------------------------------------
// CREATE NOTIFICATIONS FOR MULTIPLE USERS
// --------------------------------------------------

export async function createNotificationsForUsers(
  userIds,
  title,
  message,
  assignmentId = null,
  client = null
) {
  if (!Array.isArray(userIds) || userIds.length === 0) {
    return;
  }

  for (const userId of userIds) {
    await createNotification(userId, title, message, assignmentId, client);
  }
}

// --------------------------------------------------
// RECORD SUBMISSION AUDIT HISTORY
// --------------------------------------------------

export async function recordAuditHistory(
  assignmentId,
  studentId,
  previousStatus,
  newStatus,
  changedBy,
  client = null
) {
  await executeQuery(
    client,
    `
      INSERT INTO submission_audit_history (
        assignment_id,
        student_id,
        previous_status,
        new_status,
        changed_by
      )
      VALUES ($1, $2, $3, $4, $5)
    `,
    [
      assignmentId,
      studentId,
      previousStatus,
      newStatus,
      changedBy,
    ]
  );
}

// --------------------------------------------------
// QR CODE HELPERS
// --------------------------------------------------

export function generateQRToken() {
  return crypto.randomBytes(16).toString("hex");
}

export async function generateQRDataURL(text) {
  return await QRCode.toDataURL(text, {
    width: 300,
    margin: 2,
    color: { dark: "#000000", light: "#ffffff" },
  });
}

// --------------------------------------------------
// TEMPORARY PASSWORD GENERATOR
// --------------------------------------------------

export function generateTempPassword() {
  const random = crypto.randomBytes(5).toString("hex");

  return `Diq@${random}`;
}

// --------------------------------------------------
// GET STUDENT PREFERENCES
// --------------------------------------------------

export async function getStudentPreferences(userId) {
  const result = await query(
    `
      SELECT
        daily_study_hours,
        preferred_start_time,
        preferred_end_time,
        updated_at
      FROM student_preferences
      WHERE user_id = $1
    `,
    [userId]
  );

  const row = result.rows[0];

  if (!row) {
    return {
      dailyStudyHours: 4,
      preferredStartTime: "18:00",
      preferredEndTime: "22:00",
      updatedAt: null,
    };
  }

  return {
    dailyStudyHours: Number(row.daily_study_hours),
    preferredStartTime: row.preferred_start_time,
    preferredEndTime: row.preferred_end_time,
    updatedAt: row.updated_at,
  };
}

// --------------------------------------------------
// LIGHTWEIGHT IN-MEMORY RATE LIMITER
// --------------------------------------------------

export function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();

  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now > record.resetAt) {
      hits.set(key, {
        count: 1,
        resetAt: now + windowMs,
      });

      return next();
    }

    if (record.count >= max) {
      return res.status(429).json({
        success: false,
        error:
          message ||
          "Too many requests. Please wait and try again.",
      });
    }

    record.count += 1;

    return next();
  };
}

// --------------------------------------------------
// RULE-BASED FALLBACK STUDY PLAN
// --------------------------------------------------

export function buildFallbackStudyPlan(
  tasks,
  statistics,
  preferences
) {
  const priorityScore = {
    urgent: 4,
    high: 3,
    medium: 2,
    low: 1,
  };

  const pending = [...statistics.pendingTasks].sort((a, b) => {
    const dateDiff = String(a.dueDate || "").localeCompare(
      String(b.dueDate || "")
    );

    if (dateDiff !== 0) return dateDiff;

    return (
      (priorityScore[String(b.priority).toLowerCase()] || 0) -
      (priorityScore[String(a.priority).toLowerCase()] || 0)
    );
  });

  const hours = preferences?.dailyStudyHours || 4;
  const totalMins = Math.round(hours * 60);

  const perTask = pending.length
    ? Math.max(
        25,
        Math.min(90, Math.floor(totalMins / pending.length))
      )
    : 0;

  const lines = [
    "> **Rule-Based Fallback Notice:** Google Gemini AI was temporarily unavailable, so this plan was calculated directly from your real DEADLINEIQ database records using priority and deadline rules.",
    "",
    "## 1. Overall Workload Summary",
    `- **Total assignments:** ${statistics.total}`,
    `- **Submitted:** ${statistics.completed} (${statistics.completionRate}%)`,
    `- **Pending:** ${statistics.pending}`,
    `- **Overdue:** ${statistics.overdueCount}`,
    `- **Due today:** ${statistics.dueTodayCount}`,
    `- **Configured daily study target:** ${hours} hours (${preferences?.preferredStartTime || "18:00"} – ${preferences?.preferredEndTime || "22:00"} IST)`,
    "",
    "## 2. Priority Order & Recommended Sessions",
  ];

  if (pending.length === 0) {
    lines.push(
      "You have no pending assignments right now. All assigned coursework is verified as Submitted!"
    );
  } else {
    lines.push(
      "| Order | Assignment | Subject | Priority | Deadline | Suggested Duration |",
      "| --- | --- | --- | --- | --- | --- |"
    );

    pending.forEach((task, idx) => {
      lines.push(
        `| ${idx + 1} | ${task.title} | ${task.subject} | ${task.priority} | ${task.dueDate || "Not set"} | ${perTask} min |`
      );
    });

    lines.push(
      "",
      "## 3. Immediate Next Action",
      `Start with **${pending[0].title}** (${pending[0].subject}, Priority: **${pending[0].priority}**, Due: **${pending[0].dueDate || "Not set"}**). Work for 25–45 minutes with short 5–10 minute breaks.`,
      "",
      "## 4. Study Tips",
      "- Complete overdue and Urgent/High priority assignments before moving to lower-priority tasks.",
      "- Break large tasks into clear milestones (outline, draft, review).",
      "- Once you finish an assignment outside the app, submit it to your teacher so they can update your status to **Submitted**."
    );
  }

  return lines.join("\n");
}

// --------------------------------------------------
// RULE-BASED FALLBACK ANALYTICS
// --------------------------------------------------

export function buildFallbackAnalytics(statistics) {
  const lines = [
    "> **Rule-Based Fallback Notice:** Google Gemini AI was temporarily unavailable, so this summary was calculated directly from your real DEADLINEIQ database records.",
    "",
    "## 1. Overall Academic Performance",
    `- **Total assignments:** ${statistics.total}`,
    `- **Submitted:** ${statistics.completed}`,
    `- **Pending:** ${statistics.pending}`,
    `- **Completion rate:** ${statistics.completionRate}%`,
    "",
    "## 2. Deadline Risk Summary",
    `- **Overdue (Not Submitted):** ${statistics.overdueCount}`,
    `- **Due today:** ${statistics.dueTodayCount}`,
    `- **Upcoming:** ${statistics.upcomingCount}`,
    "",
    "## 3. Priority Distribution (Pending Only)",
    `- **Urgent:** ${statistics.pendingPriorityDistribution.urgent}`,
    `- **High:** ${statistics.pendingPriorityDistribution.high}`,
    `- **Medium:** ${statistics.pendingPriorityDistribution.medium}`,
    `- **Low:** ${statistics.pendingPriorityDistribution.low}`,
    "",
    "## 4. Recommended Next Actions",
  ];

  if (statistics.overdueTasks.length > 0) {
    lines.push(
      `- Immediately address overdue assignment **${statistics.overdueTasks[0].title}** (${statistics.overdueTasks[0].subject}).`
    );
  }

  if (statistics.dueTodayTasks.length > 0) {
    lines.push(
      `- Prioritize **${statistics.dueTodayTasks[0].title}**, which is due today.`
    );
  }

  if (statistics.pendingTasks.length === 0) {
    lines.push(
      "- All assigned work is verified as Submitted. Great consistency!"
    );
  } else {
    lines.push(
      "- Review instructions for your highest-priority pending assignments and schedule focused study blocks."
    );
  }

  return lines.join("\n");
}
