import express from "express";
import multer from "multer";
import ExcelJS from "exceljs";
import { z } from "zod";
import { query, withTransaction } from "./postgres-connection.js";
import { authenticateToken, authorizeRoles } from "./auth.js";
import {
  createNotification,
  createNotificationsForUsers,
  getFirstZodError,
  isDeadlineOverdue,
  normalizeDeadlineDate,
  normalizeDeadlineTime,
  recordAuditHistory,
  serializeUser,
  generateQRToken,
} from "./helpers.js";

const router = express.Router();

function getAssignmentDisplayNumber(title, fallbackId) {
  const match = String(title || "").match(
    /\b(?:assignment|assignement)\s*(?:[-#:no.]*\s*)?(\d+)\b/i
  );
  return match ? match[1] : String(fallbackId);
}

// Every teacher route requires a valid JWT AND role === 'teacher'.
router.use(authenticateToken, authorizeRoles("teacher"));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    const name = String(file.originalname || "").toLowerCase();
    const validExt =
      name.endsWith(".csv") || name.endsWith(".xlsx") || name.endsWith(".xls");
    if (!validExt) {
      return callback(
        new Error("Only .csv, .xlsx, and .xls files are supported.")
      );
    }
    return callback(null, true);
  },
});

const questionPdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    const name = String(file.originalname || "").toLowerCase();
    if (!name.endsWith(".pdf") || file.mimetype !== "application/pdf") {
      return callback(new Error("Only PDF files are supported."));
    }
    return callback(null, true);
  },
});

const createAssignmentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Assignment title must be at least 2 characters.")
    .max(150, "Assignment title must be 150 characters or fewer."),
  subject: z
    .string()
    .trim()
    .min(2, "Subject must be at least 2 characters.")
    .max(100, "Subject must be 100 characters or fewer."),
  instructions: z.string().trim().max(4000).optional().default(""),
  priority: z.enum(["Low", "Medium", "High", "Urgent"]),
  deadline: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Deadline must be a valid YYYY-MM-DD date."),
  deadlineTime: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/, "Deadline time must be HH:MM.")
    .optional()
    .default("23:59"),
  totalMarks: z.coerce.number().int().positive().optional().default(100),
  targetType: z.enum(["branch_semester", "usn_list"]),
  targetBranch: z.string().trim().optional().nullable(),
  targetSemester: z.coerce.number().int().min(1).max(8).optional().nullable(),
  usnList: z.array(z.string()).optional().default([]),
  isPublished: z.boolean().optional().default(true),
});

const updateAssignmentSchema = z.object({
  title: z.string().trim().min(2).max(150),
  subject: z.string().trim().min(2).max(100),
  instructions: z.string().trim().max(4000).optional().default(""),
  priority: z.enum(["Low", "Medium", "High", "Urgent"]),
  deadline: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Deadline must be a valid YYYY-MM-DD date."),
  deadlineTime: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/, "Deadline time must be HH:MM.")
    .optional()
    .default("23:59"),
});

const markStatusSchema = z.object({
  status: z.enum(["Submitted", "Not Submitted"]),
});

const bulkMarkSchema = z.object({
  studentIds: z.array(z.coerce.number().int().positive()).min(1),
  status: z.enum(["Submitted", "Not Submitted"]),
});

const USN_REGEX = /^[A-Z0-9_-]{3,30}$/;
const HEADER_SKIP_WORDS = new Set([
  "usn",
  "student_usn",
  "studentusn",
  "register_number",
  "registernumber",
  "reg_no",
  "regno",
  "roll_no",
  "rollno",
  "id",
  "sr_no",
  "sl_no",
  "sno",
]);

function cellToString(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || "").join("");
    }
    if ("result" in value) return String(value.result ?? "");
    return "";
  }
  return String(value);
}

function parseDelimitedText(text) {
  const tokens = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  let usnColumnIndex = -1;

  for (let rowIndex = 0; rowIndex < lines.length; rowIndex++) {
    const line = lines[rowIndex].trim();
    if (!line) continue;
    const columns = line
      .split(/[,;\t]/)
      .map((col) => col.trim().replace(/^["']|["']$/g, ""));

    if (rowIndex === 0) {
      const foundIndex = columns.findIndex((col) =>
        HEADER_SKIP_WORDS.has(col.toLowerCase().replace(/\s+/g, "_"))
      );
      if (foundIndex !== -1) {
        usnColumnIndex = foundIndex;
        continue;
      }
    }

    if (usnColumnIndex >= 0) {
      const val = columns[usnColumnIndex];
      if (val) tokens.push(val);
    } else {
      for (const col of columns) {
        if (col) tokens.push(col);
      }
    }
  }
  return tokens;
}

async function extractRawUsnsFromFile(file) {
  const filename = String(file.originalname || "").toLowerCase();

  if (filename.endsWith(".csv")) {
    return parseDelimitedText(file.buffer.toString("utf8"));
  }

  // Support both .xlsx and text/tab-delimited .xls files safely.
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file.buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return [];

    const tokens = [];
    let usnColumnIndex = -1;

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const values = [];
      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        values[colNumber - 1] = cellToString(cell.value).trim();
      });

      if (rowNumber === 1) {
        const foundIndex = values.findIndex((val) =>
          HEADER_SKIP_WORDS.has(
            String(val || "")
              .toLowerCase()
              .replace(/\s+/g, "_")
          )
        );
        if (foundIndex !== -1) {
          usnColumnIndex = foundIndex;
          return;
        }
      }

      if (usnColumnIndex >= 0) {
        const val = values[usnColumnIndex];
        if (val) tokens.push(val);
      } else {
        for (const val of values) {
          if (val) tokens.push(val);
        }
      }
    });

    return tokens;
  } catch {
    if (filename.endsWith(".xls")) {
      const asText = file.buffer.toString("utf8");
      const hasPrintableText = /^[ -~\t\r\n]+$/.test(asText.slice(0, 200));
      if (hasPrintableText) {
        return parseDelimitedText(asText);
      }
      throw new Error(
        "Legacy binary .xls format is not supported directly. Please save the sheet as .xlsx or .csv and upload again."
      );
    }
    throw new Error(
      "Could not read the Excel file. Please ensure it is a valid .xlsx or .csv file."
    );
  }
}

async function validateAndMatchUsns(rawTokens) {
  const seen = new Set();
  const duplicateUsns = [];
  const invalidUsns = [];
  const unknownUsns = [];
  const inactiveUsns = [];
  const validStudents = [];

  const findStudent = async (usn) => {
    const result = await query(
      `
        SELECT id, full_name, email, role, usn, branch, semester, is_active, created_at
        FROM users
        WHERE role = 'student' AND usn = $1
      `,
      [usn]
    );
    return result.rows[0];
  };

  for (const raw of rawTokens) {
    const cleaned = String(raw || "")
      .trim()
      .toUpperCase();
    if (!cleaned) continue;
    if (HEADER_SKIP_WORDS.has(cleaned.toLowerCase().replace(/\s+/g, "_"))) {
      continue;
    }

    if (!USN_REGEX.test(cleaned)) {
      invalidUsns.push(cleaned);
      continue;
    }

    if (seen.has(cleaned)) {
      duplicateUsns.push(cleaned);
      continue;
    }

    seen.add(cleaned);
    const student = await findStudent(cleaned);

    if (!student) {
      unknownUsns.push(cleaned);
      continue;
    }

    if (student.is_active !== true) {
      inactiveUsns.push(cleaned);
      continue;
    }

    validStudents.push(serializeUser(student));
  }

  return {
    validStudents,
    duplicateUsns,
    invalidUsns,
    unknownUsns,
    inactiveUsns,
  };
}

function mapAssignmentRow(row) {
  const totalRecipients = Number(row.total_recipients || 0);
  const submittedCount = Number(row.submitted_count || 0);
  const pendingCount = Number(row.pending_count || 0);
  const deadline = normalizeDeadlineDate(row.deadline);
  const deadlineTime = normalizeDeadlineTime(row.deadline_time);
  const isPublished = row.is_published === true;
  const isOverdue =
    isPublished &&
    pendingCount > 0 &&
    isDeadlineOverdue(deadline, deadlineTime, false);
  const submissionRate =
    totalRecipients > 0
      ? Math.round((submittedCount / totalRecipients) * 100)
      : 0;

  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    instructions: row.instructions || "",
    priority: row.priority,
    deadline,
    deadlineTime,
    targetType: row.target_type,
    targetBranch: row.target_branch,
    targetSemester: row.target_semester,
    isPublished,
    createdBy: row.created_by,
    createdAt: row.created_at,
    totalMarks: row.total_marks !== null && row.total_marks !== undefined
      ? Number(row.total_marks)
      : 100,
    totalRecipients,
    submittedCount,
    pendingCount,
    submissionRate,
    isOverdue,
    questionPdfName: row.question_pdf_name || null,
    questionPdfSize: row.question_pdf_size
      ? Number(row.question_pdf_size)
      : null,
  };
}

async function getAssignmentWithStats(assignmentId, teacherId) {
  const result = await query(
    `
      SELECT
        a.*,
        COUNT(ar.id) AS total_recipients,
        SUM(CASE WHEN ar.status = 'Submitted' THEN 1 ELSE 0 END) AS submitted_count,
        SUM(CASE WHEN ar.status = 'Not Submitted' THEN 1 ELSE 0 END) AS pending_count
      FROM assignments a
      LEFT JOIN assignment_recipients ar ON ar.assignment_id = a.id
      WHERE a.id = $1 AND a.created_by = $2
      GROUP BY a.id
    `,
    [assignmentId, teacherId]
  );

  return result.rows[0];
}

// --------------------------------------------------
// TEACHER OVERVIEW
// --------------------------------------------------

router.get("/overview", async (req, res) => {
  try {
    const rows = (
      await query(
        `
        SELECT
          a.*,
          COUNT(ar.id) AS total_recipients,
          SUM(CASE WHEN ar.status = 'Submitted' THEN 1 ELSE 0 END) AS submitted_count,
          SUM(CASE WHEN ar.status = 'Not Submitted' THEN 1 ELSE 0 END) AS pending_count
        FROM assignments a
        LEFT JOIN assignment_recipients ar ON ar.assignment_id = a.id
        WHERE a.created_by = $1
        GROUP BY a.id
        ORDER BY a.deadline ASC, a.created_at DESC
      `,
        [req.user.id]
      )
    ).rows.map(mapAssignmentRow);

    const published = rows.filter((a) => a.isPublished);
    const drafts = rows.filter((a) => !a.isPublished);

    const totalRecipients = published.reduce(
      (sum, a) => sum + a.totalRecipients,
      0
    );
    const submittedCount = published.reduce(
      (sum, a) => sum + a.submittedCount,
      0
    );
    const pendingCount = published.reduce((sum, a) => sum + a.pendingCount, 0);
    const overdueStudents = published
      .filter((a) => a.isOverdue)
      .reduce((sum, a) => sum + a.pendingCount, 0);

    const registeredStudents = Number(
      (
        await query(
          "SELECT COUNT(*) AS count FROM users WHERE role = 'student' AND is_active = true"
        )
      ).rows[0].count
    );

    return res.json({
      success: true,
      stats: {
        totalAssignments: rows.length,
        publishedAssignments: published.length,
        draftAssignments: drafts.length,
        totalRecipients,
        submittedCount,
        pendingCount,
        overdueStudents,
        registeredStudents,
        completionRate:
          totalRecipients > 0
            ? Math.round((submittedCount / totalRecipients) * 100)
            : 0,
      },
      assignments: rows,
    });
  } catch (error) {
    console.error("Teacher overview failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load teacher overview.",
    });
  }
});

// --------------------------------------------------
// STUDENTS DIRECTORY
// --------------------------------------------------

router.get("/students", async (req, res) => {
  try {
    const branch = String(req.query.branch || "").trim();
    const semester = String(req.query.semester || "").trim();
    const search = String(req.query.search || "").trim().toLowerCase();

    const conditions = ["role = 'student'", "is_active = true"];
    const params = [];
    let paramIndex = 1;

    const addParam = (value) => {
      params.push(value);
      return `$${paramIndex++}`;
    };

    if (branch && branch !== "All") {
      conditions.push(`LOWER(COALESCE(branch, '')) = LOWER(${addParam(branch)})`);
    }

    if (semester && semester !== "All") {
      conditions.push(`semester = ${addParam(Number(semester))}`);
    }

    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        `(LOWER(full_name) LIKE ${addParam(pattern)} OR LOWER(COALESCE(usn, '')) LIKE ${addParam(pattern)} OR LOWER(email) LIKE ${addParam(pattern)})`
      );
    }

    const whereClause = conditions.join(" AND ");

    const students = (
      await query(
        `
        SELECT id, full_name, email, role, usn, branch, semester, is_active, created_at
        FROM users
        WHERE ${whereClause}
        ORDER BY branch ASC, semester ASC, usn ASC
      `,
        params
      )
    ).rows.map(serializeUser);

    return res.json({ success: true, students });
  } catch (error) {
    console.error("Teacher students fetch failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load students.",
    });
  }
});

// --------------------------------------------------
// PREVIEW RECIPIENTS: BRANCH + SEMESTER
// --------------------------------------------------

router.post("/assignments/preview-branch", async (req, res) => {
  try {
    const branch = String(req.body.branch || "").trim();
    const semester = Number(req.body.semester);

    if (!branch || !Number.isInteger(semester) || semester < 1 || semester > 8) {
      return res.status(400).json({
        success: false,
        error: "Please select a valid branch and semester (1-8).",
      });
    }

    const students = (
      await query(
        `
        SELECT id, full_name, email, role, usn, branch, semester, is_active, created_at
        FROM users
        WHERE role = 'student' AND is_active = true AND LOWER(branch) = LOWER($1) AND semester = $2
        ORDER BY usn ASC
      `,
        [branch, semester]
      )
    ).rows.map(serializeUser);

    return res.json({ success: true, students });
  } catch (error) {
    console.error("Branch preview failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to preview students for this branch and semester.",
    });
  }
});

// --------------------------------------------------
// PARSE & VALIDATE CSV / EXCEL USN LIST
// --------------------------------------------------

router.post("/assignments/parse-usns", (req, res, next) => {
  upload.single("file")(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({
        success: false,
        error: uploadErr.message || "Invalid file upload.",
      });
    }

    try {
      let rawTokens = [];

      if (req.file) {
        rawTokens = await extractRawUsnsFromFile(req.file);
      } else if (typeof req.body?.rawText === "string") {
        rawTokens = req.body.rawText.split(/[\r\n,;\t]+/);
      } else if (Array.isArray(req.body?.usns)) {
        rawTokens = req.body.usns;
      } else {
        return res.status(400).json({
          success: false,
          error: "Please upload a .csv, .xlsx, or .xls file or provide USNs.",
        });
      }

      return res.json({
        success: true,
        ...(await validateAndMatchUsns(rawTokens)),
      });
    } catch (error) {
      return res.status(400).json({
        success: false,
        error: error.message || "Could not read the uploaded file.",
      });
    }
  });
});

// --------------------------------------------------
// CREATE ASSIGNMENT (DRAFT OR PUBLISHED)
// --------------------------------------------------

router.post("/assignments", async (req, res) => {
  try {
    const parsed = createAssignmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: getFirstZodError(parsed),
      });
    }

    const {
      title,
      subject,
      instructions,
      priority,
      deadline,
      deadlineTime,
      totalMarks,
      targetType,
      targetBranch,
      targetSemester,
      usnList,
      isPublished,
    } = parsed.data;

    let recipientStudents = [];
    let finalBranch = null;
    let finalSemester = null;

    if (targetType === "branch_semester") {
      if (!targetBranch || !targetSemester) {
        return res.status(400).json({
          success: false,
          error: "Please select both branch and semester.",
        });
      }
      finalBranch = targetBranch;
      finalSemester = targetSemester;
      recipientStudents = (
        await query(
          `
          SELECT id, full_name, usn
          FROM users
          WHERE role = 'student' AND is_active = true
            AND LOWER(branch) = LOWER($1) AND semester = $2
        `,
          [targetBranch, targetSemester]
        )
      ).rows;
    } else {
      const validation = await validateAndMatchUsns(usnList);
      recipientStudents = validation.validStudents;
    }

    if (recipientStudents.length === 0) {
      return res.status(400).json({
        success: false,
        error: "No matching active students found for this assignment. Please review recipients first.",
      });
    }

    const assignmentId = await withTransaction(async (client) => {
      const insertAssignment = await client.query(
        `
          INSERT INTO assignments (
            title, subject, instructions, priority, deadline, deadline_time,
            target_type, target_branch, target_semester, is_published, created_by, total_marks
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          RETURNING id
        `,
        [
          title,
          subject,
          instructions,
          priority,
          deadline,
          deadlineTime,
          targetType,
          finalBranch,
          finalSemester,
          isPublished === true,
          req.user.id,
          totalMarks,
        ]
      );

      const id = Number(insertAssignment.rows[0].id);

      // Save recipient list now (for both published and draft preview)
      const insertRecipient = `
        INSERT INTO assignment_recipients (
          assignment_id, student_id, status, qr_token
        )
        VALUES ($1, $2, 'Not Submitted', $3)
        ON CONFLICT (assignment_id, student_id) DO NOTHING
      `;

      for (const student of recipientStudents) {
        const qrToken = generateQRToken();
        await client.query(insertRecipient, [id, student.id, qrToken]);
      }

      return id;
    });

    if (isPublished === true) {
      await createNotificationsForUsers(
        recipientStudents.map((s) => s.id),
        `New Assignment: ${title}`,
        `${req.user.full_name} assigned "${title}" (${subject}) due on ${deadline} at ${deadlineTime} IST.`,
        assignmentId
      );
    }

    const created = await getAssignmentWithStats(assignmentId, req.user.id);

    return res.status(201).json({
      success: true,
      message: isPublished
        ? `Assignment published to ${recipientStudents.length} student${recipientStudents.length === 1 ? "" : "s"}.`
        : `Draft saved with ${recipientStudents.length} selected recipient${recipientStudents.length === 1 ? "" : "s"}.`,
      assignment: mapAssignmentRow(created),
    });
  } catch (error) {
    console.error("Create assignment failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to create assignment.",
    });
  }
});

// --------------------------------------------------
// ASSIGNMENT QUESTION PDF
// --------------------------------------------------

router.post(
  "/assignments/:id/question-pdf",
  questionPdfUpload.single("questionPdf"),
  async (req, res) => {
    try {
      const assignmentId = Number(req.params.id);
      const assignment = (
        await query(
          "SELECT id FROM assignments WHERE id = $1 AND created_by = $2",
          [assignmentId, req.user.id]
        )
      ).rows[0];

      if (!assignment) {
        return res.status(404).json({
          success: false,
          error: "Assignment not found or you do not have permission to modify it.",
        });
      }

      if (!req.file) {
        return res.status(400).json({
          success: false,
          error: "Please select a PDF file.",
        });
      }

      await query(
        `
          UPDATE assignments
          SET question_pdf_name = $1, question_pdf_mime = $2, question_pdf_size = $3, question_pdf_data = $4
          WHERE id = $5
        `,
        [
          req.file.originalname,
          "application/pdf",
          req.file.size,
          req.file.buffer,
          assignmentId,
        ]
      );

      return res.json({
        success: true,
        message: "Assignment question PDF uploaded successfully.",
        questionPdfName: req.file.originalname,
        questionPdfSize: req.file.size,
      });
    } catch (error) {
      console.error("Question PDF upload failed:", error.message || error);
      return res.status(500).json({
        success: false,
        error: "Unable to upload the assignment question PDF.",
      });
    }
  }
);

router.get("/assignments/:id/question-pdf", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    const assignment = (
      await query(
        `
          SELECT question_pdf_name, question_pdf_mime, question_pdf_data
          FROM assignments
          WHERE id = $1 AND created_by = $2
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

    const pdfBuffer =
      assignment.question_pdf_data instanceof Buffer
        ? assignment.question_pdf_data
        : Buffer.from(assignment.question_pdf_data);

    res.setHeader("Content-Type", assignment.question_pdf_mime || "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${String(assignment.question_pdf_name || "assignment-questions.pdf").replace(/"/g, "")}"`
    );
    return res.send(pdfBuffer);
  } catch (error) {
    console.error("Question PDF download failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to download the assignment question PDF.",
    });
  }
});

// --------------------------------------------------
// PUBLISH A SAVED DRAFT
// --------------------------------------------------

router.post("/assignments/:id/publish", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    const existing = (
      await query(
        "SELECT * FROM assignments WHERE id = $1 AND created_by = $2",
        [assignmentId, req.user.id]
      )
    ).rows[0];

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: "Assignment not found.",
      });
    }

    if (existing.is_published === true) {
      return res.status(400).json({
        success: false,
        error: "This assignment is already published.",
      });
    }

    await query("UPDATE assignments SET is_published = true WHERE id = $1", [
      assignmentId,
    ]);

    const recipients = (
      await query(
        "SELECT student_id FROM assignment_recipients WHERE assignment_id = $1",
        [assignmentId]
      )
    ).rows;

    if (recipients.length > 0) {
      await createNotificationsForUsers(
        recipients.map((r) => r.student_id),
        `New Assignment: ${existing.title}`,
        `${req.user.full_name} assigned "${existing.title}" (${existing.subject}) due on ${normalizeDeadlineDate(existing.deadline)} at ${normalizeDeadlineTime(existing.deadline_time)} IST.`,
        assignmentId
      );
    }

    const updated = await getAssignmentWithStats(assignmentId, req.user.id);

    return res.json({
      success: true,
      message: `Draft published to ${recipients.length} student${recipients.length === 1 ? "" : "s"}.`,
      assignment: mapAssignmentRow(updated),
    });
  } catch (error) {
    console.error("Publish draft failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to publish draft.",
    });
  }
});

// --------------------------------------------------
// LIST TEACHER ASSIGNMENTS
// --------------------------------------------------

router.get("/assignments", async (req, res) => {
  try {
    const rows = (
      await query(
        `
        SELECT
          a.*,
          COUNT(ar.id) AS total_recipients,
          SUM(CASE WHEN ar.status = 'Submitted' THEN 1 ELSE 0 END) AS submitted_count,
          SUM(CASE WHEN ar.status = 'Not Submitted' THEN 1 ELSE 0 END) AS pending_count
        FROM assignments a
        LEFT JOIN assignment_recipients ar ON ar.assignment_id = a.id
        WHERE a.created_by = $1
        GROUP BY a.id
        ORDER BY a.created_at DESC
      `,
        [req.user.id]
      )
    ).rows.map(mapAssignmentRow);

    return res.json({ success: true, assignments: rows });
  } catch (error) {
    console.error("Teacher list assignments failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load assignments.",
    });
  }
});

// --------------------------------------------------
// ASSIGNMENT DETAIL + RECIPIENTS + AUDIT HISTORY
// --------------------------------------------------

router.get("/assignments/:id", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
      return res.status(400).json({ success: false, error: "Invalid assignment ID." });
    }

    const row = await getAssignmentWithStats(assignmentId, req.user.id);
    if (!row) {
      return res.status(404).json({ success: false, error: "Assignment not found." });
    }

    const recipients = (
      await query(
        `
          SELECT
            ar.id,
            ar.student_id,
            ar.status,
            ar.marked_at,
            u.full_name,
            u.usn,
            u.email,
            u.branch,
            u.semester,
            m.full_name AS marked_by_name
          FROM assignment_recipients ar
          JOIN users u ON u.id = ar.student_id
          LEFT JOIN users m ON m.id = ar.marked_by
          WHERE ar.assignment_id = $1
          ORDER BY u.usn ASC, u.full_name ASC
        `,
        [assignmentId]
      )
    ).rows.map((r) => ({
      id: r.id,
      studentId: r.student_id,
      fullName: r.full_name,
      usn: r.usn,
      email: r.email,
      branch: r.branch,
      semester: r.semester,
      status: r.status,
      markedByName: r.marked_by_name || null,
      markedAt: r.marked_at,
    }));

    const auditHistory = (
      await query(
        `
          SELECT
            h.id,
            h.previous_status,
            h.new_status,
            h.changed_at,
            s.full_name AS student_name,
            s.usn AS student_usn,
            t.full_name AS changed_by_name
          FROM submission_audit_history h
          JOIN users s ON s.id = h.student_id
          JOIN users t ON t.id = h.changed_by
          WHERE h.assignment_id = $1
          ORDER BY h.changed_at DESC
          LIMIT 50
        `,
        [assignmentId]
      )
    ).rows;

    return res.json({
      success: true,
      assignment: mapAssignmentRow(row),
      recipients,
      auditHistory,
    });
  } catch (error) {
    console.error("Teacher assignment detail failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to load assignment details.",
    });
  }
});

// --------------------------------------------------
// EDIT ASSIGNMENT
// --------------------------------------------------

router.put("/assignments/:id", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    const parsed = updateAssignmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: getFirstZodError(parsed),
      });
    }

    const existing = (
      await query(
        "SELECT * FROM assignments WHERE id = $1 AND created_by = $2",
        [assignmentId, req.user.id]
      )
    ).rows[0];
    if (!existing) {
      return res.status(404).json({ success: false, error: "Assignment not found." });
    }

    const { title, subject, instructions, priority, deadline, deadlineTime } =
      parsed.data;

    await query(
      `
        UPDATE assignments
        SET title = $1, subject = $2, instructions = $3, priority = $4, deadline = $5, deadline_time = $6
        WHERE id = $7 AND created_by = $8
      `,
      [title, subject, instructions, priority, deadline, deadlineTime, assignmentId, req.user.id]
    );

    if (existing.is_published === true) {
      const recipients = (
        await query(
          "SELECT student_id FROM assignment_recipients WHERE assignment_id = $1",
          [assignmentId]
        )
      ).rows;
      if (recipients.length > 0) {
        await createNotificationsForUsers(
          recipients.map((r) => r.student_id),
          `Assignment Updated: ${title}`,
          `${req.user.full_name} updated "${title}" (due ${deadline} at ${deadlineTime} IST).`,
          assignmentId
        );
      }
    }

    const updated = await getAssignmentWithStats(assignmentId, req.user.id);
    return res.json({
      success: true,
      message: "Assignment updated successfully.",
      assignment: mapAssignmentRow(updated),
    });
  } catch (error) {
    console.error("Update assignment failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to update assignment.",
    });
  }
});

// --------------------------------------------------
// DELETE ASSIGNMENT
// --------------------------------------------------

router.delete("/assignments/:id", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    const result = await query(
      "DELETE FROM assignments WHERE id = $1 AND created_by = $2 RETURNING id",
      [assignmentId, req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, error: "Assignment not found." });
    }

    return res.json({
      success: true,
      message: "Assignment deleted successfully.",
    });
  } catch (error) {
    console.error("Delete assignment failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to delete assignment.",
    });
  }
});

// --------------------------------------------------
// MARK INDIVIDUAL STUDENT SUBMISSION (+ AUDIT HISTORY)
// --------------------------------------------------

router.patch("/assignments/:assignmentId/recipients/:studentId", async (req, res) => {
  try {
    const assignmentId = Number(req.params.assignmentId);
    const studentId = Number(req.params.studentId);

    const parsed = markStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: "Status must be 'Submitted' or 'Not Submitted'.",
      });
    }

    const assignment = (
      await query(
        "SELECT id, title FROM assignments WHERE id = $1 AND created_by = $2",
        [assignmentId, req.user.id]
      )
    ).rows[0];

    if (!assignment) {
      return res.status(404).json({
        success: false,
        error: "Assignment not found or you do not have permission to manage it.",
      });
    }

    const currentRecipient = (
      await query(
        "SELECT status FROM assignment_recipients WHERE assignment_id = $1 AND student_id = $2",
        [assignmentId, studentId]
      )
    ).rows[0];

    if (!currentRecipient) {
      return res.status(404).json({
        success: false,
        error: "Student recipient record not found.",
      });
    }

    const nowIso = new Date().toISOString();

    await withTransaction(async (client) => {
      await client.query(
        `
          UPDATE assignment_recipients
          SET status = $1, marked_by = $2, marked_at = $3
          WHERE assignment_id = $4 AND student_id = $5
        `,
        [parsed.data.status, req.user.id, nowIso, assignmentId, studentId]
      );

      await recordAuditHistory(
        assignmentId,
        studentId,
        currentRecipient.status,
        parsed.data.status,
        req.user.id,
        client
      );
    });

    // Notifications are best-effort and must never fail the status update.
    await createNotification(
      studentId,
      `Submission Updated: ${assignment.title}`,
      `${req.user.full_name} marked your submission as "${parsed.data.status}".`,
      assignmentId
    );

    const updatedStats = await getAssignmentWithStats(assignmentId, req.user.id);

    return res.json({
      success: true,
      message: `Marked as ${parsed.data.status}.`,
      recipient: {
        studentId,
        status: parsed.data.status,
        markedByName: req.user.full_name,
        markedAt: nowIso,
      },
      assignment: mapAssignmentRow(updatedStats),
    });
  } catch (error) {
    console.error("Mark submission failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to update submission status.",
    });
  }
});

// --------------------------------------------------
// BULK MARK SUBMISSION STATUS (+ AUDIT HISTORY)
// --------------------------------------------------

router.patch("/assignments/:assignmentId/recipients/bulk", async (req, res) => {
  try {
    const assignmentId = Number(req.params.assignmentId);
    const parsed = bulkMarkSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: "Please select at least one student and a valid status.",
      });
    }

    const assignment = (
      await query(
        "SELECT id, title FROM assignments WHERE id = $1 AND created_by = $2",
        [assignmentId, req.user.id]
      )
    ).rows[0];
    if (!assignment) {
      return res.status(404).json({ success: false, error: "Assignment not found." });
    }

    const nowIso = new Date().toISOString();
    const changedIds = [];

    await withTransaction(async (client) => {
      for (const sid of parsed.data.studentIds) {
        const current = (
          await client.query(
            "SELECT status FROM assignment_recipients WHERE assignment_id = $1 AND student_id = $2",
            [assignmentId, sid]
          )
        ).rows[0];
        if (!current) continue;
        await client.query(
          `
            UPDATE assignment_recipients
            SET status = $1, marked_by = $2, marked_at = $3
            WHERE assignment_id = $4 AND student_id = $5
          `,
          [parsed.data.status, req.user.id, nowIso, assignmentId, sid]
        );
        await recordAuditHistory(
          assignmentId,
          sid,
          current.status,
          parsed.data.status,
          req.user.id,
          client
        );
        changedIds.push(sid);
      }
    });

    if (changedIds.length > 0) {
      await createNotificationsForUsers(
        changedIds,
        `Submission Updated: ${assignment.title}`,
        `${req.user.full_name} marked your submission as "${parsed.data.status}".`,
        assignmentId
      );
    }

    const updatedStats = await getAssignmentWithStats(assignmentId, req.user.id);
    return res.json({
      success: true,
      message: `Updated ${changedIds.length} student record${changedIds.length === 1 ? "" : "s"} to ${parsed.data.status}.`,
      markedByName: req.user.full_name,
      markedAt: nowIso,
      assignment: mapAssignmentRow(updatedStats),
    });
  } catch (error) {
    console.error("Bulk mark failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to bulk update submissions.",
    });
  }
});

// --------------------------------------------------
// TEACHER NOTIFICATIONS
// --------------------------------------------------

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
    console.error("Teacher notifications fetch failed:", error.message || error);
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
// GET QR CODES FOR ALL RECIPIENTS OF AN ASSIGNMENT (TEACHER)
// --------------------------------------------------

router.get("/assignments/:id/qr-codes", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    const assignment = (
      await query(
        "SELECT id FROM assignments WHERE id = $1 AND created_by = $2",
        [assignmentId, req.user.id]
      )
    ).rows[0];

    if (!assignment) {
      return res.status(404).json({ success: false, error: "Assignment not found." });
    }

    const recipients = (
      await query(
        `
          SELECT
            ar.student_id,
            ar.qr_token,
            ar.qr_scanned,
            ar.qr_scanned_at,
            u.full_name,
            u.usn
          FROM assignment_recipients ar
          JOIN users u ON u.id = ar.student_id
          WHERE ar.assignment_id = $1
          ORDER BY u.usn ASC
        `,
        [assignmentId]
      )
    ).rows;

    return res.json({
      success: true,
      assignmentId,
      recipients: recipients.map((r) => ({
        studentId: r.student_id,
        fullName: r.full_name,
        usn: r.usn,
        qrToken: r.qr_token,
        qrScanned: r.qr_scanned === true,
        qrScannedAt: r.qr_scanned_at,
      })),
    });
  } catch (error) {
    console.error("QR codes fetch failed:", error.message || error);
    return res.status(500).json({ success: false, error: "Unable to load QR codes." });
  }
});

// --------------------------------------------------
// SCAN QR CODE - MARK SUBMISSION + MARKS (TEACHER)
// --------------------------------------------------

router.get("/resolve-qr/:qrToken", async (req, res) => {
  try {
    const qrToken = String(req.params.qrToken || "").trim();
    if (!qrToken) {
      return res.status(400).json({ success: false, error: "QR token is required." });
    }

    const match = (
      await query(
        `
          SELECT a.id AS assignment_id, a.title, a.total_marks,
                 u.full_name AS student_name, u.usn
          FROM assignment_recipients ar
          JOIN assignments a ON a.id = ar.assignment_id
          JOIN users u ON u.id = ar.student_id
          WHERE ar.qr_token = $1 AND a.created_by = $2
          LIMIT 1
        `,
        [qrToken, req.user.id]
      )
    ).rows[0];

    if (!match) {
      return res.status(404).json({ success: false, error: "Invalid QR code." });
    }

    return res.json({
      success: true,
      assignmentId: Number(match.assignment_id),
      assignmentTitle: match.title,
      assignmentNumber: getAssignmentDisplayNumber(
        match.title,
        Number(match.assignment_id)
      ),
      totalMarks: match.total_marks !== null ? Number(match.total_marks) : 100,
      studentName: match.student_name,
      usn: match.usn,
    });
  } catch (error) {
    console.error("QR resolve failed:", error.message || error);
    return res.status(500).json({ success: false, error: "Unable to resolve QR code." });
  }
});

router.post("/assignments/:assignmentId/scan-qr", async (req, res) => {
  try {
    const assignmentId = Number(req.params.assignmentId);
    const { marksObtained, totalMarks } = req.body;
    let qrToken = typeof req.body.qrToken === "string" ? req.body.qrToken.trim() : "";

    // Also accept a pasted/decoded QR payload (a full /scan URL or token query)
    // instead of requiring the scanner UI to extract the token first.
    if (/^https?:\/\//i.test(qrToken) || qrToken.includes("token=")) {
      try {
        const payloadUrl = /^https?:\/\//i.test(qrToken)
          ? new URL(qrToken)
          : null;
        if (payloadUrl) {
          qrToken = (payloadUrl.searchParams.get("token") || "").trim();
        } else {
          const queryString = qrToken.includes("?")
            ? qrToken.slice(qrToken.indexOf("?") + 1)
            : qrToken;
          qrToken = (new URLSearchParams(queryString).get("token") || "").trim();
        }
      } catch {
        qrToken = "";
      }
    }

    if (!qrToken) {
      return res.status(400).json({ success: false, error: "QR token is required." });
    }

    const assignment = (
      await query(
        "SELECT id, title, total_marks FROM assignments WHERE id = $1 AND created_by = $2",
        [assignmentId, req.user.id]
      )
    ).rows[0];

    if (!assignment) {
      return res.status(404).json({ success: false, error: "Assignment not found." });
    }

    const recipient = (
      await query(
        `
          SELECT ar.student_id, ar.status, ar.marks_obtained, ar.total_marks, u.full_name, u.usn
          FROM assignment_recipients ar
          JOIN users u ON u.id = ar.student_id
          WHERE ar.assignment_id = $1 AND ar.qr_token = $2
        `,
        [assignmentId, qrToken]
      )
    ).rows[0];

    if (!recipient) {
      const otherAssignment = (
        await query(
          `
            SELECT a.id, a.title
            FROM assignment_recipients ar
            JOIN assignments a ON a.id = ar.assignment_id
            WHERE ar.qr_token = $1 AND a.created_by = $2
            LIMIT 1
          `,
          [qrToken, req.user.id]
        )
      ).rows[0];

      if (otherAssignment) {
        return res.status(404).json({
          success: false,
          error: `This QR code belongs to "${otherAssignment.title}". Select that assignment first.`,
        });
      }
      return res.status(404).json({ success: false, error: "Invalid QR code." });
    }

    const hasMarks =
      marksObtained !== undefined && marksObtained !== null && marksObtained !== "";
    const hasTotal =
      totalMarks !== undefined && totalMarks !== null && totalMarks !== "";

    let finalObtained = null;
    let finalTotal = null;

    if (hasMarks) {
      finalObtained = Number(marksObtained);
      if (!Number.isFinite(finalObtained) || finalObtained < 0) {
        return res
          .status(400)
          .json({ success: false, error: "Marks obtained must be a non-negative number." });
      }
      finalTotal = hasTotal
        ? Number(totalMarks)
        : Number(assignment.total_marks || 100);
      if (!Number.isFinite(finalTotal) || finalTotal <= 0) {
        return res
          .status(400)
          .json({ success: false, error: "Total marks must be greater than zero." });
      }
      if (finalObtained > finalTotal) {
        return res
          .status(400)
          .json({ success: false, error: "Marks obtained cannot exceed total marks." });
      }
    } else if (hasTotal) {
      finalTotal = Number(totalMarks);
      if (!Number.isFinite(finalTotal) || finalTotal <= 0) {
        return res
          .status(400)
          .json({ success: false, error: "Total marks must be greater than zero." });
      }
    }

    const nowIso = new Date().toISOString();
    const previousStatus = recipient.status;

    await withTransaction(async (client) => {
      await client.query(
        `
          UPDATE assignment_recipients
          SET status = $1, marked_by = $2, marked_at = $3, qr_scanned = true, qr_scanned_at = $3,
              marks_obtained = COALESCE($4, marks_obtained), total_marks = COALESCE($5, total_marks)
          WHERE assignment_id = $6 AND student_id = $7
        `,
        [
          "Submitted",
          req.user.id,
          nowIso,
          finalObtained,
          finalTotal,
          assignmentId,
          recipient.student_id,
        ]
      );

      await client.query(
        `
          INSERT INTO submission_audit_history (
            assignment_id, student_id, previous_status, new_status, changed_by, changed_at
          )
          VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [assignmentId, recipient.student_id, previousStatus, "Submitted", req.user.id, nowIso]
      );
    });

    const storedObtained =
      finalObtained !== null ? finalObtained : recipient.marks_obtained;
    const storedTotal = finalTotal !== null ? finalTotal : recipient.total_marks;
    const percentage =
      storedObtained !== null &&
      storedObtained !== undefined &&
      storedTotal !== null &&
      storedTotal !== undefined &&
      Number(storedTotal) > 0
        ? Math.round((Number(storedObtained) / Number(storedTotal)) * 100)
        : null;

    return res.json({
      success: true,
      message: `${recipient.full_name} marked as Submitted via QR scan.${
        percentage !== null
          ? ` Marks: ${storedObtained}/${storedTotal} (${percentage}%)`
          : ""
      }`,
      student: {
        studentId: recipient.student_id,
        fullName: recipient.full_name,
        usn: recipient.usn,
      },
      marks: {
        obtained: storedObtained !== undefined ? storedObtained : null,
        total: storedTotal !== undefined ? storedTotal : null,
        percentage,
      },
      markedAt: nowIso,
    });
  } catch (error) {
    console.error("QR scan failed:", error.message || error);
    return res.status(500).json({ success: false, error: "Unable to process QR scan." });
  }
});

// --------------------------------------------------
// ASSIGNMENT REPORT PDF
// --------------------------------------------------

function pdfSafeText(value) {
  return String(value ?? "")
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function buildSimplePdf(pages) {
  const objects = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "<< /Type /Pages /Kids [${kids}] /Count ${count} >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  const pageObjects = [];
  for (let i = 0; i < pages.length; i += 1) {
    const pageObjectNumber = 4 + i * 2;
    const streamObjectNumber = pageObjectNumber + 1;
    pageObjects.push(pageObjectNumber);
    const stream = pages[i]
      .map((line, index) => {
        const size = index === 0 ? 16 : 10;
        const y = index === 0 ? 770 : 740 - (index - 1) * 18;
        return `BT /F1 ${size} Tf 50 ${y} Td (${pdfSafeText(line)}) Tj ET`;
      })
      .join("\n");
    const streamBuffer = Buffer.from(stream, "ascii");
    objects[pageObjectNumber] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamObjectNumber} 0 R >>`;
    objects[streamObjectNumber] =
      `<< /Length ${streamBuffer.length} >>\nstream\n${stream}\nendstream`;
  }

  objects[2] = `<< /Type /Pages /Kids [${pageObjects.map((number) => `${number} 0 R`).join(" ")}] /Count ${pages.length} >>`;

  let pdf = Buffer.from("%PDF-1.4\n", "ascii");
  const offsets = [0];
  for (let i = 1; i < objects.length; i += 1) {
    offsets[i] = pdf.length;
    pdf = Buffer.concat([pdf, Buffer.from(`${i} 0 obj\n${objects[i]}\nendobj\n`, "ascii")]);
  }

  const xrefOffset = pdf.length;
  let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.concat([pdf, Buffer.from(xref, "ascii")]);
}

router.get("/assignments/:id/report/pdf", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    const assignment = (
      await query(
        "SELECT id, title, subject, total_marks FROM assignments WHERE id = $1 AND created_by = $2",
        [assignmentId, req.user.id]
      )
    ).rows[0];

    if (!assignment) {
      return res.status(404).json({ success: false, error: "Assignment not found." });
    }

    const recipients = (
      await query(
        `
          SELECT ar.status, ar.marks_obtained, ar.total_marks,
                 u.full_name, u.usn
          FROM assignment_recipients ar
          JOIN users u ON u.id = ar.student_id
          WHERE ar.assignment_id = $1
          ORDER BY u.usn ASC NULLS LAST, u.full_name ASC
        `,
        [assignmentId]
      )
    ).rows;

    const pendingCount = recipients.filter((recipient) => recipient.status !== "Submitted").length;
    if (recipients.length === 0 || pendingCount > 0) {
      return res.status(409).json({
        success: false,
        error: "The report PDF is available only after all assigned students have submitted.",
      });
    }

    const lines = [
      `Assignment Report: ${assignment.title}`,
      `Subject: ${assignment.subject}`,
      `Total Marks: ${assignment.total_marks || 100}`,
      "",
      "Student Name | USN | Marks Obtained | Out Of",
      "------------------------------------------------",
    ];

    for (const recipient of recipients) {
      const total = recipient.total_marks ?? assignment.total_marks ?? 100;
      lines.push(
        `${recipient.full_name || "Unknown"} | ${recipient.usn || "-"} | ${recipient.marks_obtained ?? "-"} | ${total}`
      );
    }

    const pages = [];
    const pageSize = 38;
    for (let index = 0; index < lines.length; index += pageSize) {
      pages.push(lines.slice(index, index + pageSize));
    }

    const pdf = buildSimplePdf(pages.length > 0 ? pages : [["Assignment Report", "No students assigned"]]);
    const safeFilename = String(assignment.title)
      .replace(/[^a-z0-9_-]+/gi, "-")
      .replace(/^-+|-+$/g, "") || "assignment";

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeFilename}-report.pdf"`
    );
    return res.send(pdf);
  } catch (error) {
    console.error("Assignment report PDF failed:", error.message || error);
    return res.status(500).json({ success: false, error: "Unable to generate report PDF." });
  }
});

// --------------------------------------------------
// ASSIGNMENT REPORT - ALL STUDENTS WITH MARKS (TEACHER)
// --------------------------------------------------

router.get("/assignments/:id/report", async (req, res) => {
  try {
    const assignmentId = Number(req.params.id);
    const assignment = (
      await query(
        "SELECT id, title, subject, deadline, deadline_time, total_marks FROM assignments WHERE id = $1 AND created_by = $2",
        [assignmentId, req.user.id]
      )
    ).rows[0];

    if (!assignment) {
      return res.status(404).json({ success: false, error: "Assignment not found." });
    }

    const recipients = (
      await query(
        `
          SELECT
            ar.student_id,
            ar.qr_token,
            ar.qr_scanned,
            ar.qr_scanned_at,
            ar.status,
            ar.marks_obtained,
            ar.total_marks,
            ar.marked_at,
            u.full_name,
            u.usn,
            u.branch,
            u.semester
          FROM assignment_recipients ar
          JOIN users u ON u.id = ar.student_id
          WHERE ar.assignment_id = $1
          ORDER BY u.usn ASC
        `,
        [assignmentId]
      )
    ).rows;

    const totalStudents = recipients.length;
    const submittedCount = recipients.filter((r) => r.status === "Submitted").length;
    const scannedCount = recipients.filter((r) => r.qr_scanned === true).length;
    const marksEnteredCount = recipients.filter((r) => r.marks_obtained !== null).length;

    const report = recipients.map((r) => ({
      studentId: r.student_id,
      fullName: r.full_name,
      usn: r.usn,
      branch: r.branch,
      semester: r.semester,
      status: r.status,
      qrScanned: r.qr_scanned === true,
      qrScannedAt: r.qr_scanned_at,
      marksObtained: r.marks_obtained,
      totalMarks: r.total_marks,
      percentage:
        r.marks_obtained !== null && r.total_marks
          ? Math.round((r.marks_obtained / r.total_marks) * 100)
          : null,
      submittedAt: r.marked_at,
    }));

    const percentages = report
      .map((r) => r.percentage)
      .filter((p) => p !== null);
    const classAverage =
      percentages.length > 0
        ? Math.round(
            (percentages.reduce((sum, p) => sum + p, 0) /
              percentages.length) *
              100
          ) / 100
        : null;

    return res.json({
      success: true,
      assignment: {
        id: assignment.id,
        title: assignment.title,
        subject: assignment.subject,
        deadline: assignment.deadline,
        deadlineTime: assignment.deadline_time,
        totalMarks: assignment.total_marks,
      },
      summary: {
        totalStudents,
        submittedCount,
        scannedCount,
        marksEnteredCount,
        pendingCount: totalStudents - submittedCount,
        classAverage,
      },
      report,
    });
  } catch (error) {
    console.error("Assignment report failed:", error.message || error);
    return res.status(500).json({ success: false, error: "Unable to generate report." });
  }
});

export default router;
