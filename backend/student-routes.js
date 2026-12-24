import express from "express";
import { z } from "zod";
import { query } from "./postgres-connection.js";
import { authenticateToken, authorizeRoles } from "./auth.js";
import {
  createNotification,
  getDeadlineInstant,
  getFirstZodError,
  getIndiaToday,
  getStudentPreferences,
  getTimeRemainingLabel,
  isDeadlineOverdue,
  normalizeDeadlineDate,
  normalizeDeadlineTime,
  generateQRDataURL,
  generateQRToken,
} from "./helpers.js";

const router = express.Router();

// Every student route requires a valid JWT AND role === 'student'.
// Students can ONLY read their own published distributed assignments and notifications.
// Official submission status can NEVER be modified by a student.
router.use(authenticateToken, authorizeRoles("student"));

const preferencesSchema = z.object({
  dailyStudyHours: z.coerce.number().min(0.5).max(14),
  preferredStartTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Start time must be HH:MM."),
  preferredEndTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "End time must be HH:MM."),
});

export async function fetchStudentAssignments(studentId) {
  const today = getIndiaToday();

  const result = await query(
    `
      SELECT
        a.id,
        a.title,
        a.subject,
        a.instructions,
        a.priority,
        a.deadline,
        a.deadline_time,
        a.target_type,
        a.target_branch,
        a.target_semester,
        a.created_at,
        a.question_pdf_name,
        t.full_name AS teacher_name,
        t.email AS teacher_email,
        t.branch AS teacher_department,
        ar.status,
        ar.qr_token,
        ar.marked_at,
        m.full_name AS marked_by_name
      FROM assignment_recipients ar
      JOIN assignments a ON a.id = ar.assignment_id
      JOIN users t ON t.id = a.created_by
      LEFT JOIN users m ON m.id = ar.marked_by
      WHERE ar.student_id = $1 AND a.is_published = true
      ORDER BY a.deadline ASC, a.deadline_time ASC, a.created_at DESC
    `,
    [studentId]
  );

  return result.rows.map((row) => {
    const dueDate = normalizeDeadlineDate(row.deadline);
    const deadlineTime = normalizeDeadlineTime(row.deadline_time);
    const completed = row.status === "Submitted";
    const isOverdue = isDeadlineOverdue(dueDate, deadlineTime, completed);
    const isDueToday = !completed && Boolean(dueDate) && dueDate === today;
    const timeRemaining = getTimeRemainingLabel(
      dueDate,
      deadlineTime,
      completed
    );

    return {
      id: row.id,
      title: row.title,
      subject: row.subject,
      instructions: row.instructions || "",
      priority: row.priority,
      dueDate,
      deadline: dueDate,
      deadlineTime,
      status: row.status,
      completed,
      isOverdue,
      isDueToday,
      timeRemaining,
      teacherName: row.teacher_name,
      teacherEmail: row.teacher_email,
      teacherDepartment: row.teacher_department || null,
      markedByName: row.marked_by_name || null,
      markedAt: row.marked_at,
      createdAt: row.created_at,
      questionPdfName: row.question_pdf_name || null,
      qrToken: row.qr_token || null,
    };
  });
}

// Create idempotent in-app reminder notifications for deadlines within 24 hours
export async function ensureUpcomingReminders(studentId, assignments) {
  const now = Date.now();
  const hasReminderStmt = `
    SELECT id FROM notifications
    WHERE user_id = $1 AND assignment_id = $2 AND title LIKE 'Deadline Reminder:%'
    LIMIT 1
  `;

  for (const a of assignments) {
    if (a.completed) continue;
    const instant = getDeadlineInstant(a.dueDate, a.deadlineTime);
    if (!instant) continue;
    const diffMs = instant.getTime() - now;
    if (diffMs > 0 && diffMs <= 24 * 60 * 60 * 1000) {
      const existing = (
        await query(hasReminderStmt, [studentId, a.id])
      ).rows[0];
      if (!existing) {
        await createNotification(
          studentId,
          `Deadline Reminder: ${a.title}`,
          `"${a.title}" (${a.subject}) is due soon (${a.dueDate} at ${a.deadlineTime} IST).`,
          a.id
        );
      }
    }
  }
}

router.get("/assignments", async (req, res) => {
  try {
    const assignments = await fetchStudentAssignments(req.user.id);
    await ensureUpcomingReminders(req.user.id, assignments);
    return res.json({ success: true, assignments });
  } catch (error) {
    console.error("Student assignments fetch failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load your assignments.",
    });
  }
});

router.get("/assignments/:id/question-pdf", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    const assignment = (
      await query(
        `
          SELECT a.question_pdf_name, a.question_pdf_mime, a.question_pdf_data
          FROM assignments a
          JOIN assignment_recipients ar ON ar.assignment_id = a.id
          WHERE a.id = $1 AND ar.student_id = $2 AND a.is_published = true
        `,
        [assignmentId, req.user.id]
      )
    ).rows[0];

    if (!assignment?.question_pdf_data) {
      return res.status(404).json({
        success: false,
        error: "Question PDF not found.",
      });
    }

    res.setHeader("Content-Type", assignment.question_pdf_mime || "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${String(assignment.question_pdf_name || "assignment-questions.pdf").replace(/"/g, "")}"`
    );
    return res.send(Buffer.from(assignment.question_pdf_data));
  } catch (error) {
    console.error("Student question PDF fetch failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load the question PDF.",
    });
  }
});

router.get("/overview", async (req, res) => {
  try {
    const assignments = await fetchStudentAssignments(req.user.id);
    await ensureUpcomingReminders(req.user.id, assignments);

    const total = assignments.length;
    const completed = assignments.filter((a) => a.completed).length;
    const pending = total - completed;
    const overdue = assignments.filter((a) => a.isOverdue).length;
    const dueToday = assignments.filter((a) => a.isDueToday).length;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    const unreadResult = await query(
      "SELECT COUNT(*) AS count FROM notifications WHERE user_id = $1 AND is_read = false",
      [req.user.id]
    );
    const unreadNotifications = Number(unreadResult.rows[0].count || 0);

    return res.json({
      success: true,
      stats: {
        total,
        completed,
        pending,
        overdue,
        dueToday,
        completionRate,
        unreadNotifications,
      },
      assignments,
      preferences: await getStudentPreferences(req.user.id),
    });
  } catch (error) {
    console.error("Student overview fetch failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load your dashboard overview.",
    });
  }
});

router.get("/preferences", async (req, res) => {
  return res.json({
    success: true,
    preferences: await getStudentPreferences(req.user.id),
  });
});

router.put("/preferences", async (req, res) => {
  const parsed = preferencesSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: getFirstZodError(parsed),
    });
  }

  const { dailyStudyHours, preferredStartTime, preferredEndTime } = parsed.data;
  const nowIso = new Date().toISOString();

  await query(
    `
      INSERT INTO student_preferences (
        user_id, daily_study_hours, preferred_start_time, preferred_end_time, updated_at
      )
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT(user_id) DO UPDATE SET
        daily_study_hours = excluded.daily_study_hours,
        preferred_start_time = excluded.preferred_start_time,
        preferred_end_time = excluded.preferred_end_time,
        updated_at = excluded.updated_at
    `,
    [req.user.id, dailyStudyHours, preferredStartTime, preferredEndTime, nowIso]
  );

  return res.json({
    success: true,
    message: "Study preferences saved.",
    preferences: await getStudentPreferences(req.user.id),
  });
});

router.get("/ai-history", async (req, res) => {
  const latestPlan = (
    await query(
      `
        SELECT id, model, is_fallback, content, created_at
        FROM ai_study_plans
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [req.user.id]
    )
  ).rows[0];

  const latestAnalytics = (
    await query(
      `
        SELECT id, model, is_fallback, content, created_at
        FROM ai_analytics_reports
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [req.user.id]
    )
  ).rows[0];

  return res.json({
    success: true,
    latestPlan: latestPlan
      ? {
          plan: latestPlan.content,
          model: latestPlan.model,
          fallback: latestPlan.is_fallback === true,
          createdAt: latestPlan.created_at,
        }
      : null,
    latestAnalytics: latestAnalytics
      ? {
          analysis: latestAnalytics.content,
          model: latestAnalytics.model,
          fallback: latestAnalytics.is_fallback === true,
          createdAt: latestAnalytics.created_at,
        }
      : null,
  });
});

router.get("/notifications", async (req, res) => {
  try {
    const notifications = (
      await query(
        `
          SELECT id, title, message, assignment_id, is_read, created_at
          FROM notifications
          WHERE user_id = $1
          ORDER BY created_at DESC
          LIMIT 50
        `,
        [req.user.id]
      )
    ).rows.map((n) => ({
      id: n.id,
      title: n.title,
      message: n.message,
      assignmentId: n.assignment_id ?? null,
      isRead: n.is_read === true,
      createdAt: n.created_at,
    }));

    return res.json({
      success: true,
      notifications,
      unreadCount: notifications.filter((n) => !n.isRead).length,
    });
  } catch (error) {
    console.error("Student notifications fetch failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load notifications.",
    });
  }
});

router.patch("/notifications/:id/read", async (req, res) => {
  await query(
    "UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2",
    [Number(req.params.id), req.user.id]
  );
  return res.json({ success: true });
});

router.patch("/notifications/read-all", async (req, res) => {
  await query("UPDATE notifications SET is_read = true WHERE user_id = $1", [
    req.user.id,
  ]);
  return res.json({ success: true });
});

// --------------------------------------------------
// GET QR CODE FOR CURRENT STUDENT'S ASSIGNMENT
// --------------------------------------------------

router.get("/assignments/:id/qr", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    const recipient = (
      await query(
        `
          SELECT ar.qr_token
          FROM assignment_recipients ar
          JOIN assignments a ON a.id = ar.assignment_id
          WHERE ar.student_id = $1 AND ar.assignment_id = $2 AND a.is_published = true
        `,
        [req.user.id, assignmentId]
      )
    ).rows[0];

    if (!recipient) {
      return res.status(404).json({ success: false, error: "QR code not found for this assignment." });
    }

    // Earlier assignments may have recipient rows without a token yet.
    // Generate one lazily so every student always gets a usable QR.
    let qrToken = recipient.qr_token;
    if (!qrToken) {
      qrToken = generateQRToken();
      await query(
        "UPDATE assignment_recipients SET qr_token = $1 WHERE student_id = $2 AND assignment_id = $3",
        [qrToken, req.user.id, assignmentId]
      );
    }

    const frontendOrigin = (
      process.env.FRONTEND_URL || "http://localhost:5173"
    )
      .split(",")[0]
      .trim()
      .replace(/\/+$/, "");

    const qrDataURL = await generateQRDataURL(
      `${frontendOrigin}/scan?token=${qrToken}&assignmentId=${assignmentId}`
    );

    return res.json({
      success: true,
      qrDataUrl: qrDataURL,
      qrToken: qrToken,
    });
  } catch (error) {
    console.error("Student QR fetch failed:", error.message || error);
    return res.status(500).json({ success: false, error: "Unable to load QR code." });
  }
});

export default router;
