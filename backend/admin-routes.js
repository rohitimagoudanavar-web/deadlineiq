import express from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "./postgres-connection.js";
import { authenticateToken, authorizeRoles } from "./auth.js";
import {
  generateTempPassword,
  getFirstZodError,
  isDeadlineOverdue,
  normalizeDeadlineDate,
  normalizeDeadlineTime,
  serializeUser,
} from "./helpers.js";

const router = express.Router();

// Every admin route requires a valid JWT AND role === 'admin'.
router.use(authenticateToken, authorizeRoles("admin"));

const createTeacherSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Full name must be 100 characters or fewer."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Please enter a valid email address.")),
  password: z
    .string()
    .max(128, "Password must be 128 characters or fewer.")
    .optional(),
  department: z
    .string()
    .trim()
    .min(2, "Department must be at least 2 characters.")
    .max(60, "Department must be 60 characters or fewer.")
    .optional(),
});

const createAdminSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Full name must be 100 characters or fewer."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Please enter a valid email address.")),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
});

const statusSchema = z.object({
  isActive: z.boolean(),
});

// --------------------------------------------------
// PLATFORM OVERVIEW & ANALYTICS
// --------------------------------------------------

router.get("/overview", async (req, res) => {
  try {
    const userCounts = (
      await query(`
        SELECT
          role,
          COUNT(*) AS total,
          SUM(CASE WHEN is_active THEN 1 ELSE 0 END) AS active
        FROM users
        GROUP BY role
      `)
    ).rows;

    const byRole = {
      student: { total: 0, active: 0 },
      teacher: { total: 0, active: 0 },
      admin: { total: 0, active: 0 },
    };

    for (const row of userCounts) {
      if (byRole[row.role]) {
        byRole[row.role] = {
          total: Number(row.total || 0),
          active: Number(row.active || 0),
        };
      }
    }

    const totalAssignments = Number(
      (await query("SELECT COUNT(*) AS count FROM assignments")).rows[0].count
    );

    const recipientRows = (
      await query(`
        SELECT ar.status, a.deadline, a.deadline_time
        FROM assignment_recipients ar
        JOIN assignments a ON a.id = ar.assignment_id
        WHERE a.is_published = true
      `)
    ).rows;

    const totalRecipients = recipientRows.length;
    const submittedCount = recipientRows.filter(
      (r) => r.status === "Submitted"
    ).length;
    const pendingCount = totalRecipients - submittedCount;
    const overdueCount = recipientRows.filter((r) =>
      isDeadlineOverdue(r.deadline, r.deadline_time, r.status === "Submitted")
    ).length;
    const completionRate =
      totalRecipients > 0
        ? Math.round((submittedCount / totalRecipients) * 100)
        : 0;

    const studentsByBranch = (
      await query(`
        SELECT COALESCE(branch, 'Unassigned') AS branch, COUNT(*) AS count
        FROM users
        WHERE role = 'student'
        GROUP BY COALESCE(branch, 'Unassigned')
        ORDER BY count DESC
      `)
    ).rows;

    const recentUsers = (
      await query(`
        SELECT id, full_name, email, role, usn, branch, semester, is_active, must_change_password, created_at
        FROM users
        ORDER BY created_at DESC
        LIMIT 8
      `)
    ).rows.map(serializeUser);

    return res.json({
      success: true,
      stats: {
        totalStudents: byRole.student.total,
        activeStudents: byRole.student.active,
        totalTeachers: byRole.teacher.total,
        activeTeachers: byRole.teacher.active,
        totalAdmins: byRole.admin.total,
        activeAccounts:
          byRole.student.active + byRole.teacher.active + byRole.admin.active,
        totalAssignments,
        totalRecipients,
        submittedCount,
        pendingCount,
        overdueCount,
        completionRate,
      },
      studentsByBranch,
      recentUsers,
    });
  } catch (error) {
    console.error("Admin overview failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load platform overview.",
    });
  }
});

// --------------------------------------------------
// LIST TEACHERS OR STUDENTS (WITH FILTERS)
// --------------------------------------------------

router.get("/users", async (req, res) => {
  try {
    const role = String(req.query.role || "").trim().toLowerCase();
    const branch = String(req.query.branch || "").trim();
    const semester = String(req.query.semester || "").trim();
    const search = String(req.query.search || "").trim().toLowerCase();

    const conditions = [];
    const params = [];
    let paramIndex = 1;

    const addParam = (value) => {
      params.push(value);
      return `$${paramIndex++}`;
    };

    if (role === "teacher" || role === "student" || role === "admin") {
      conditions.push(`role = ${addParam(role)}`);
    }

    if (branch && branch !== "All") {
      conditions.push(`LOWER(COALESCE(branch, '')) = LOWER(${addParam(branch)})`);
    }

    if (semester && semester !== "All") {
      conditions.push(`semester = ${addParam(Number(semester))}`);
    }

    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        `(LOWER(full_name) LIKE ${addParam(pattern)} OR LOWER(email) LIKE ${addParam(pattern)} OR LOWER(COALESCE(usn, '')) LIKE ${addParam(pattern)} OR LOWER(COALESCE(branch, '')) LIKE ${addParam(pattern)})`
      );
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const users = (
      await query(
        `
        SELECT id, full_name, email, role, usn, branch, semester, is_active, must_change_password, created_at
        FROM users
        ${whereClause}
        ORDER BY created_at DESC
      `,
        params
      )
    ).rows.map(serializeUser);

    return res.json({
      success: true,
      users,
    });
  } catch (error) {
    console.error("Admin users list failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load users.",
    });
  }
});

// --------------------------------------------------
// PLATFORM ASSIGNMENTS LIST
// --------------------------------------------------

router.get("/assignments", async (req, res) => {
  try {
    const rows = (
      await query(`
        SELECT
          a.*,
          t.full_name AS teacher_name,
          COUNT(ar.id) AS total_recipients,
          SUM(CASE WHEN ar.status = 'Submitted' THEN 1 ELSE 0 END) AS submitted_count,
          SUM(CASE WHEN ar.status = 'Not Submitted' THEN 1 ELSE 0 END) AS pending_count
        FROM assignments a
        JOIN users t ON t.id = a.created_by
        LEFT JOIN assignment_recipients ar ON ar.assignment_id = a.id
        GROUP BY a.id, t.full_name
        ORDER BY a.created_at DESC
      `)
    ).rows.map((row) => ({
      id: row.id,
      title: row.title,
      subject: row.subject,
      priority: row.priority,
      deadline: normalizeDeadlineDate(row.deadline),
      deadlineTime: normalizeDeadlineTime(row.deadline_time),
      targetType: row.target_type,
      targetBranch: row.target_branch,
      targetSemester: row.target_semester,
      isPublished: row.is_published === true,
      teacherName: row.teacher_name,
      totalRecipients: Number(row.total_recipients || 0),
      submittedCount: Number(row.submitted_count || 0),
      pendingCount: Number(row.pending_count || 0),
      createdAt: row.created_at,
    }));

    return res.json({ success: true, assignments: rows });
  } catch (error) {
    console.error("Admin assignments list failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load platform assignments.",
    });
  }
});

// --------------------------------------------------
// PLATFORM ACTIVITY & AUDIT LOG
// --------------------------------------------------

router.get("/activity", async (req, res) => {
  try {
    const auditLogs = (
      await query(`
        SELECT
          h.id,
          h.previous_status,
          h.new_status,
          h.changed_at,
          a.title AS assignment_title,
          s.full_name AS student_name,
          s.usn AS student_usn,
          t.full_name AS changed_by_name
        FROM submission_audit_history h
        JOIN assignments a ON a.id = h.assignment_id
        JOIN users s ON s.id = h.student_id
        JOIN users t ON t.id = h.changed_by
        ORDER BY h.changed_at DESC
        LIMIT 30
      `)
    ).rows;

    const recentUsers = (
      await query(`
        SELECT id, full_name, email, role, usn, branch, semester, created_at
        FROM users
        ORDER BY created_at DESC
        LIMIT 10
      `)
    ).rows.map(serializeUser);

    return res.json({
      success: true,
      auditLogs,
      recentUsers,
    });
  } catch (error) {
    console.error("Admin activity fetch failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load platform activity.",
    });
  }
});

// --------------------------------------------------
// CREATE TEACHER ACCOUNT (ADMIN ONLY)
// --------------------------------------------------

router.post("/teachers", async (req, res) => {
  try {
    const parsed = createTeacherSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: getFirstZodError(parsed),
      });
    }

    const { fullName, email, password, department } = parsed.data;

    if (password && password.length < 6) {
      return res.status(400).json({
        success: false,
        error: "Password must be at least 6 characters.",
      });
    }

    const existing = (
      await query("SELECT id FROM users WHERE email = $1", [email])
    ).rows[0];

    if (existing) {
      return res.status(409).json({
        success: false,
        error: "An account with this email address already exists.",
      });
    }

    const tempPassword =
      password && password.length >= 6 ? password : generateTempPassword();
    const passwordHash = await bcrypt.hash(tempPassword, 12);

    await query(
      `
        INSERT INTO users (
          full_name,
          email,
          password_hash,
          role,
          branch,
          is_active,
          must_change_password
        )
        VALUES ($1, $2, $3, 'teacher', $4, true, true)
      `,
      [fullName, email, passwordHash, department || "General"]
    );

    const teacher = (
      await query(
        `
        SELECT id, full_name, email, role, usn, branch, semester, is_active, must_change_password, created_at
        FROM users
        WHERE email = $1
      `,
        [email]
      )
    ).rows[0];

    return res.status(201).json({
      success: true,
      message:
        "Teacher account created. They will be asked to change this temporary password on first login.",
      temporaryPassword: tempPassword,
      user: serializeUser(teacher),
    });
  } catch (error) {
    console.error("Create teacher failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to create teacher account.",
    });
  }
});

// --------------------------------------------------
// CREATE ADMIN ACCOUNT (ADMIN ONLY)
// --------------------------------------------------

router.post("/admins", async (req, res) => {
  try {
    const parsed = createAdminSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: getFirstZodError(parsed),
      });
    }

    const { fullName, email, password } = parsed.data;
    const existing = (
      await query("SELECT id FROM users WHERE email = $1", [email])
    ).rows[0];

    if (existing) {
      return res.status(409).json({
        success: false,
        error: "An account with this email address already exists.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await query(
      `
        INSERT INTO users (
          full_name,
          email,
          password_hash,
          role,
          is_active,
          must_change_password
        )
        VALUES ($1, $2, $3, 'admin', true, true)
      `,
      [fullName, email, passwordHash]
    );

    const admin = (
      await query(
        `
        SELECT id, full_name, email, role, usn, branch, semester, is_active, must_change_password, created_at
        FROM users
        WHERE email = $1
      `,
        [email]
      )
    ).rows[0];

    return res.status(201).json({
      success: true,
      message: "Administrator account created successfully.",
      user: serializeUser(admin),
    });
  } catch (error) {
    console.error("Create admin failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to create administrator account.",
    });
  }
});

// --------------------------------------------------
// ACTIVATE / DEACTIVATE ACCOUNT
// --------------------------------------------------

router.patch("/users/:id/status", async (req, res) => {
  try {
    const userId = Number(req.params.id);

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({
        success: false,
        error: "Invalid user ID.",
      });
    }

    const parsed = statusSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: "isActive must be a boolean value.",
      });
    }

    if (userId === req.user.id && !parsed.data.isActive) {
      return res.status(400).json({
        success: false,
        error: "You cannot deactivate your own administrator account.",
      });
    }

    const existing = (
      await query("SELECT id, role FROM users WHERE id = $1", [userId])
    ).rows[0];

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: "User account not found.",
      });
    }

    await query("UPDATE users SET is_active = $1 WHERE id = $2", [
      parsed.data.isActive,
      userId,
    ]);

    const updated = (
      await query(`
        SELECT id, full_name, email, role, usn, branch, semester, is_active, must_change_password, created_at
        FROM users
        WHERE id = $1
      `, [userId])
    ).rows[0];

    return res.json({
      success: true,
      message: parsed.data.isActive
        ? "Account activated successfully."
        : "Account deactivated successfully.",
      user: serializeUser(updated),
    });
  } catch (error) {
    console.error("Update user status failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to update account status.",
    });
  }
});

export default router;
