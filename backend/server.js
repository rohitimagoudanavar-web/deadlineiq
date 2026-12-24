import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { query, closePool } from "./postgres-connection.js";
import { authenticateToken } from "./auth.js";
import {
  buildFallbackAnalytics,
  buildFallbackStudyPlan,
  getIndiaDateTimeString,
  getIndiaToday,
  getStudentPreferences,
  isDeadlineOverdue,
} from "./helpers.js";
import authRoutes, { seedInitialAdmin } from "./auth-routes.js";
import adminRoutes from "./admin-routes.js";
import teacherRoutes from "./teacher-routes.js";
import studentRoutes, { fetchStudentAssignments } from "./student-routes.js";

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const frontendDistPath = path.resolve(currentDirectory, "../frontend/dist");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8000;
const API_KEY = process.env.GEMINI_API_KEY;

// Preserve Gemini free-tier model; configurable via GEMINI_MODEL env var.
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const allowedOrigins = (
  process.env.FRONTEND_URL || "http://localhost:5173,http://127.0.0.1:5173"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Authentication uses Bearer tokens (not cookies), so reflecting the caller's
// origin is safe and prevents legitimate origins (Vercel preview URLs, the
// Render-hosted frontend, localhost, custom domains) from being rejected.
app.use(
  cors({
    origin(origin, callback) {
      return callback(null, true);
    },
  })
);
app.use(express.json({ limit: "2mb" }));

// Authentication & role-based portal routes
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/teacher", teacherRoutes);
app.use("/api/student", studentRoutes);

const ai = API_KEY
  ? new GoogleGenAI({ apiKey: API_KEY })
  : null;

// --------------------------------------------------
// DATE AND TIME CONTEXT
// --------------------------------------------------

function getTimeContext(today, currentDateTime) {
  return `
CURRENT DATE: ${today || "Not provided"}
CURRENT LOCAL DATE AND TIME: ${currentDateTime || "Not provided"}
TIME ZONE: Asia/Kolkata (India)

IMPORTANT DATE AND TIME RULES:
- Use the supplied current date and time as the reference.
- Never recommend a study session in the past.
- Prioritize overdue assignments and assignments due today.
- Do not invent deadlines or change assignment due dates.
- Do not assume the student is available at a particular time.
- Do not create exact clock-time schedules unless the student
  has explicitly provided their available study hours.
- When availability is unknown, provide an ordered study plan
  using durations instead of invented start and end times.
- Recommend realistic study durations and short breaks.
- If the current time is late, suggest a manageable plan.
`;
}

// --------------------------------------------------
// ASSIGNMENT DATA ANALYSIS
// --------------------------------------------------

function getAssignmentStatistics(tasks, today) {
  const completedTasks = tasks.filter(
    task => task.completed === true
  );

  const pendingTasks = tasks.filter(
    task => task.completed !== true
  );

  const total = tasks.length;
  const completed = completedTasks.length;
  const pending = pendingTasks.length;

  const completionRate = total > 0
    ? Math.round((completed / total) * 100)
    : 0;

  const overdueTasks = pendingTasks.filter(task => {
    if (!task.dueDate) return false;
    return isDeadlineOverdue(task.dueDate, task.deadlineTime || "23:59", false);
  });

  const dueTodayTasks = pendingTasks.filter(task => {
    if (!task.dueDate || !today) return false;

    return String(task.dueDate).slice(0, 10) === today;
  });

  const upcomingTasks = pendingTasks.filter(task => {
    if (!task.dueDate || !today) return false;

    return String(task.dueDate).slice(0, 10) > today;
  });

  function countPriorities(list) {
    return {
      urgent: list.filter(
        task => String(task.priority).toLowerCase() === "urgent"
      ).length,

      high: list.filter(
        task => String(task.priority).toLowerCase() === "high"
      ).length,

      medium: list.filter(
        task => String(task.priority).toLowerCase() === "medium"
      ).length,

      low: list.filter(
        task => String(task.priority).toLowerCase() === "low"
      ).length
    };
  }

  return {
    total,
    completed,
    pending,
    completionRate,

    overdueCount: overdueTasks.length,
    dueTodayCount: dueTodayTasks.length,
    upcomingCount: upcomingTasks.length,

    allPriorityDistribution: countPriorities(tasks),
    pendingPriorityDistribution: countPriorities(pendingTasks),

    overdueTasks,
    dueTodayTasks,
    upcomingTasks,
    completedTasks,
    pendingTasks
  };
}

// --------------------------------------------------
// GEMINI RESPONSE GENERATOR
// --------------------------------------------------

async function generateAIResponse(prompt) {
  if (!ai) {
    throw new Error(
      "GEMINI_API_KEY is missing. Check your backend .env file."
    );
  }

  let lastError;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      console.log(
        `Gemini request: ${MODEL} (attempt ${attempt}/3)`
      );

      const response = await ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
          maxOutputTokens: 2500,
          temperature: 0.4
        }
      });

      const result = response.text;

      if (!result || !result.trim()) {
        throw new Error("Gemini returned an empty response.");
      }

      console.log("Gemini response generated successfully.");

      return result.trim();

    } catch (error) {
      lastError = error;

      console.error(
        `Gemini attempt ${attempt} failed:`,
        error.message || error
      );

      const status = Number(
        error.status || error.statusCode
      );

      const retryable = [
        429, 500, 502, 503, 504
      ].includes(status);

      if (!retryable || attempt === 3) {
        break;
      }

      const delay = attempt * 2000;

      console.log(`Retrying Gemini in ${delay / 1000} seconds...`);

      await new Promise(resolve =>
        setTimeout(resolve, delay)
      );
    }
  }

  throw lastError || new Error("Gemini request failed.");
}

// --------------------------------------------------
// ERROR HANDLER
// --------------------------------------------------

function sendError(res, error, feature) {
  const message =
    error?.message || "Unknown Gemini API error.";

  const errorStatus = Number(
    error?.status || error?.statusCode
  );

  const status = [
    400, 401, 403, 404, 429, 500, 502, 503, 504
  ].includes(errorStatus)
    ? errorStatus
    : 500;

  console.error(`${feature} failed:`, message);

  res.status(status).json({
    success: false,
    error: message,
    status,
    feature
  });
}

// --------------------------------------------------
// SERVER HEALTH
// --------------------------------------------------

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    geminiConfigured: Boolean(API_KEY),
    model: MODEL,
    features: ["study-plan", "analytics"]
  });
});

// --------------------------------------------------
// AI STUDY PLANNER (PROTECTED + REAL DB ASSIGNMENTS)
// --------------------------------------------------

app.post("/api/study-plan", authenticateToken, async (req, res) => {
  try {
    const today = req.body?.today || getIndiaToday();
    const currentDateTime =
      req.body?.currentDateTime || getIndiaDateTimeString();

    // Always use real database assignments for logged-in students.
    const preferences =
      req.user.role === "student"
        ? await getStudentPreferences(req.user.id)
        : null;

    const tasks =
      req.user.role === "student"
        ? (await fetchStudentAssignments(req.user.id)).map((task) => ({
            title: task.title,
            subject: task.subject,
            dueDate: task.dueDate,
            deadlineTime: task.deadlineTime,
            priority: task.priority,
            completed: task.completed,
            status: task.status,
            teacherName: task.teacherName,
          }))
        : Array.isArray(req.body?.tasks)
          ? req.body.tasks
          : null;

    if (!Array.isArray(tasks)) {
      return res.status(400).json({
        success: false,
        error: "Invalid request. Tasks must be an array.",
      });
    }

    const statistics = getAssignmentStatistics(tasks, today);
    const timeContext = getTimeContext(today, currentDateTime);
    const preferenceNote = preferences
      ? `STUDENT STUDY PREFERENCES:\n- Daily available study time: ${preferences.dailyStudyHours} hours\n- Preferred study window: ${preferences.preferredStartTime} to ${preferences.preferredEndTime} (IST)`
      : "";

    const prompt = `
You are DEADLINEIQ, an intelligent academic study planner
designed to help college students manage assignments.

Your job is to create a practical, realistic and personalized
study strategy using the student's actual assignment data.

${timeContext}

ASSIGNMENT STATISTICS:

Total assignments: ${statistics.total}
Completed assignments: ${statistics.completed}
Pending assignments: ${statistics.pending}
Completion rate: ${statistics.completionRate}%

Overdue pending assignments: ${statistics.overdueCount}
Assignments due today: ${statistics.dueTodayCount}
Upcoming pending assignments: ${statistics.upcomingCount}

PENDING PRIORITY DISTRIBUTION:

Urgent: ${statistics.pendingPriorityDistribution.urgent}
High: ${statistics.pendingPriorityDistribution.high}
Medium: ${statistics.pendingPriorityDistribution.medium}
Low: ${statistics.pendingPriorityDistribution.low}

${preferenceNote}

STUDENT ASSIGNMENTS:

${JSON.stringify(tasks, null, 2)}

YOUR TASK:

Create a study plan using the following structure.

## 1. Study Overview
- Summarize the current workload.
- Mention completed and pending assignments.
- Highlight the most urgent work.
- Keep the explanation concise and encouraging.

## 2. Priority Order
Rank pending assignments in a sensible order.

Use these rules:
- Overdue assignments should receive immediate attention.
- Assignments due today should receive high attention.
- High-priority assignments should generally come before
  medium and low-priority work when deadlines are comparable.
- Consider the actual deadline as well as the priority.
- Never include completed assignments as pending work.

## 3. Recommended Study Sessions
For each recommended session, provide:
- Assignment name
- Subject
- Suggested duration
- Clear study objective
- Expected outcome

IMPORTANT:
- Do not invent clock times such as 1 PM, 4 PM or 7 PM.
- The student's available hours have not been provided.
- Give an ordered sequence of sessions instead.
- Use realistic durations based on assignment urgency.
- Include short breaks between longer sessions.
- Do not promise that an assignment can be completed
  within a duration unless the supplied data supports it.

## 4. Immediate Next Action
Clearly identify the single most useful task the student
should start with and explain why.

## 5. Study Strategy
Give practical recommendations for:
- Breaking large assignments into smaller steps.
- Managing urgent deadlines.
- Avoiding unnecessary multitasking.
- Reviewing completed work.
- Maintaining a sustainable study routine.

## 6. Final Motivation
End with one short, positive and realistic message.

ACCURACY RULES:
- Use only the supplied assignment information.
- Never invent marks, grades, assignment descriptions,
  deadlines or available study hours.
- Never schedule completed assignments.
- Do not change the student's task names or subjects.
- If a detail is missing, clearly say it is not provided.
- Do not create an unrealistic or overloaded daily plan.
- Be supportive rather than judgmental.

FORMAT:
Use clean Markdown headings, bullet points and tables
where useful.

Make the response easy for a college student to understand.
`;

    try {
      const plan = await generateAIResponse(prompt);

      if (req.user.role === "student") {
        await query(
          `
            INSERT INTO ai_study_plans (user_id, model, is_fallback, content)
            VALUES ($1, $2, $3, $4)
          `,
          [req.user.id, MODEL, false, plan]
        );
      }

      return res.json({
        success: true,
        plan,
        model: MODEL,
        fallback: false,
        source: "gemini",
      });
    } catch (geminiError) {
      const reason = geminiError?.message || "Gemini API unavailable.";
      console.warn("Study plan Gemini failed, using labeled fallback:", reason);
      const fallbackPlan = buildFallbackStudyPlan(
        tasks,
        statistics,
        preferences
      );

      if (req.user.role === "student") {
        await query(
          `
            INSERT INTO ai_study_plans (user_id, model, is_fallback, content)
            VALUES ($1, $2, $3, $4)
          `,
          [req.user.id, "rule-based-fallback", true, fallbackPlan]
        );
      }

      return res.json({
        success: true,
        plan: fallbackPlan,
        model: "Rule-Based Fallback",
        fallback: true,
        source: "fallback",
        geminiError: reason,
      });
    }

  } catch (error) {
    sendError(res, error, "study-plan");
  }
});

// --------------------------------------------------
// AI ACADEMIC ANALYTICS (PROTECTED + REAL DB ASSIGNMENTS)
// --------------------------------------------------

app.post("/api/analytics", authenticateToken, async (req, res) => {
  try {
    const today = req.body?.today || getIndiaToday();
    const currentDateTime =
      req.body?.currentDateTime || getIndiaDateTimeString();

    // Always use real database assignments for logged-in students.
    const tasks =
      req.user.role === "student"
        ? (await fetchStudentAssignments(req.user.id)).map((task) => ({
            title: task.title,
            subject: task.subject,
            dueDate: task.dueDate,
            priority: task.priority,
            completed: task.completed,
            status: task.status,
            teacherName: task.teacherName,
          }))
        : Array.isArray(req.body?.tasks)
          ? req.body.tasks
          : null;

    if (!Array.isArray(tasks)) {
      return res.status(400).json({
        success: false,
        error: "Invalid request. Tasks must be an array.",
      });
    }

    // Calculate statistics from actual task data.
    // Do not rely on potentially inconsistent frontend totals.
    const statistics = getAssignmentStatistics(
      tasks,
      today
    );

    const timeContext = getTimeContext(
      today,
      currentDateTime
    );

    const prompt = `
You are DEADLINEIQ, an intelligent academic performance
analyst for college students.

Analyze the student's actual assignment data and provide
a clear, accurate and constructive performance report.

${timeContext}

CALCULATED PERFORMANCE SUMMARY:

Total assignments: ${statistics.total}
Completed assignments: ${statistics.completed}
Pending assignments: ${statistics.pending}
Completion rate: ${statistics.completionRate}%

Overdue pending assignments: ${statistics.overdueCount}
Pending assignments due today: ${statistics.dueTodayCount}
Upcoming pending assignments: ${statistics.upcomingCount}

PRIORITY DISTRIBUTION OF ALL ASSIGNMENTS:

High: ${statistics.allPriorityDistribution.high}
Medium: ${statistics.allPriorityDistribution.medium}
Low: ${statistics.allPriorityDistribution.low}

PRIORITY DISTRIBUTION OF PENDING ASSIGNMENTS ONLY:

High: ${statistics.pendingPriorityDistribution.high}
Medium: ${statistics.pendingPriorityDistribution.medium}
Low: ${statistics.pendingPriorityDistribution.low}

OVERDUE ASSIGNMENTS:

${JSON.stringify(statistics.overdueTasks, null, 2)}

ASSIGNMENTS DUE TODAY:

${JSON.stringify(statistics.dueTodayTasks, null, 2)}

COMPLETED ASSIGNMENTS:

${JSON.stringify(statistics.completedTasks, null, 2)}

PENDING ASSIGNMENTS:

${JSON.stringify(statistics.pendingTasks, null, 2)}

ALL ORIGINAL ASSIGNMENT DATA:

${JSON.stringify(tasks, null, 2)}

GENERATE THE REPORT USING THIS STRUCTURE:

## 1. Overall Academic Performance

Explain:
- Total workload.
- Completed assignments.
- Remaining assignments.
- Current completion percentage.
- A brief, objective interpretation of the current workload.

Do not label the student as unsuccessful, lazy,
unhealthy or poor because of a low completion percentage.

A completion percentage is only a snapshot of current
assignment progress, not a complete measure of academic ability.

## 2. Progress and Strengths

Identify genuine positive points from the data.

Examples:
- Assignments already completed.
- Subjects where progress is visible.
- Successful completion of lower or higher priority work.

Only mention strengths supported by the supplied data.
Do not invent academic achievements.

## 3. Workload and Deadline Risks

Identify:
- Overdue assignments.
- Assignments due today.
- Upcoming deadlines.
- High-priority pending work.

Clearly distinguish overdue work from upcoming work.

If there are no overdue assignments, say so.

If deadline information is missing, mention that
the risk assessment is limited by missing dates.

## 4. Priority Distribution

Show two separate distributions:

A. All assignments:
Use the supplied all-assignment priority counts.

B. Pending assignments only:
Use the pending priority counts.

Do not mix completed assignments into pending workload
percentages.

When calculating a percentage, use the correct group
as the denominator.

If a group has zero assignments, state that the
distribution is not applicable.

## 5. Three Most Useful Next Actions

Recommend exactly three practical next actions.

Each action should include:
- What to do.
- Which assignment it concerns.
- Why it matters.

Prioritize overdue and urgent assignments first.

If fewer than three pending assignments exist,
do not invent extra assignments. Give useful progress
or maintenance actions instead.

## 6. Improvement Strategy

Suggest a realistic approach for:
- Managing assignment deadlines.
- Dividing large tasks into smaller parts.
- Using focused study sessions.
- Taking short breaks.
- Tracking completion progress.

Do not assume the student's daily availability.

Do not suggest exact clock-time study schedules
unless availability has been provided.

## 7. Final Assessment

End with:
- One short summary of the current situation.
- One clear immediate recommendation.
- An encouraging and constructive closing statement.

IMPORTANT ACCURACY RULES:

1. Use the calculated statistics as the source of truth.
2. Do not invent assignment details, marks or grades.
3. Do not confuse completed and pending assignments.
4. Do not miscalculate completion percentages.
5. Do not invent deadlines or study availability.
6. Do not exaggerate workload risks.
7. Do not make unsupported claims about the student's
   academic ability or performance.
8. Be constructive, respectful and specific.
9. If there are no assignments, explain that there is
   no assignment data available for analysis.
10. Do not claim that a student is falling behind unless
    the actual deadlines and task statuses support it.

Use clear Markdown headings, bullet points and tables.
Keep the report detailed but easy to understand.
`;

    try {
      const analysis = await generateAIResponse(prompt);

      if (req.user.role === "student") {
        await query(
          `
            INSERT INTO ai_analytics_reports (user_id, model, is_fallback, content)
            VALUES ($1, $2, $3, $4)
          `,
          [req.user.id, MODEL, false, analysis]
        );
      }

      return res.json({
        success: true,
        analysis,
        model: MODEL,
        fallback: false,
        source: "gemini",
      });
    } catch (geminiError) {
      const reason = geminiError?.message || "Gemini API unavailable.";
      console.warn("Analytics Gemini failed, using labeled fallback:", reason);
      const fallbackAnalysis = buildFallbackAnalytics(statistics);

      if (req.user.role === "student") {
        await query(
          `
            INSERT INTO ai_analytics_reports (user_id, model, is_fallback, content)
            VALUES ($1, $2, $3, $4)
          `,
          [req.user.id, "rule-based-fallback", true, fallbackAnalysis]
        );
      }

      return res.json({
        success: true,
        analysis: fallbackAnalysis,
        model: "Rule-Based Fallback",
        fallback: true,
        source: "fallback",
        geminiError: reason,
      });
    }

  } catch (error) {
    sendError(res, error, "analytics");
  }
});

// --------------------------------------------------
// UNKNOWN API ROUTE HANDLER
// --------------------------------------------------

app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
  });
});

// --------------------------------------------------
// CENTRAL EXPRESS ERROR MIDDLEWARE
// --------------------------------------------------

app.use((err, req, res, next) => {
  console.error(
    "Unhandled server error:",
    err?.message || err
  );

  res.status(500).json({
    success: false,
    error: "Internal server error.",
  });
});

// --------------------------------------------------
// PRODUCTION FRONTEND HOSTING (WHEN BUILT)
// --------------------------------------------------

const shouldServeFrontend =
  (process.env.NODE_ENV === "production" ||
    process.env.SERVE_FRONTEND === "true") &&
  fs.existsSync(frontendDistPath);

if (shouldServeFrontend) {
  app.use((req, res, next) => {
    const isHtmlOrRoute =
      req.path === "/" ||
      req.path.endsWith(".html") ||
      !path.extname(req.path);
    if (isHtmlOrRoute) {
      res.setHeader(
        "Cache-Control",
        "no-cache, no-store, must-revalidate"
      );
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
    }
    next();
  });
  app.use(
    express.static(frontendDistPath, {
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    })
  );

  app.get("/{*path}", (req, res) => {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.sendFile(path.join(frontendDistPath, "index.html"));
  });
}

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

let server = null;

async function shutdown(signal) {
  console.log(`\n${signal} received, shutting down gracefully...`);
  if (server) {
    server.close(() => {
      closePool().then(() => {
        console.log("DEADLINEIQ backend stopped.");
        process.exit(0);
      });
    });
  } else {
    await closePool().catch(() => {});
    console.log("DEADLINEIQ backend stopped.");
    process.exit(0);
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Safety net: log unexpected unhandled rejections without silently
// swallowing them. Root causes are fixed in route handlers and middleware.
process.on("unhandledRejection", (reason) => {
  console.error(
    "Unhandled promise rejection:",
    reason instanceof Error ? reason.message || reason : String(reason)
  );
});

async function startServer() {
  await seedInitialAdmin();

  server = app.listen(PORT, "0.0.0.0", () => {
    console.log("------------------------------------");
    console.log("DEADLINEIQ backend is running");
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`Allowed origins: ${allowedOrigins.join(", ")}`);
    console.log(`Gemini configured: ${Boolean(API_KEY)}`);
    console.log(`Gemini model: ${MODEL}`);
    console.log(`Serving built frontend: ${shouldServeFrontend}`);
    console.log("Auth API: /api/auth/*");
    console.log("Admin API: /api/admin/*");
    console.log("Teacher API: /api/teacher/*");
    console.log("Student API: /api/student/*");
    console.log("AI Study Planner: /api/study-plan");
    console.log("AI Analytics: /api/analytics");
    console.log("------------------------------------");
  });
}

startServer();