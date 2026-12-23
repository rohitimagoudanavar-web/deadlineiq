import express from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "./postgres-connection.js";
import { createAccessToken, authenticateToken } from "./auth.js";
import {
  createRateLimiter,
  getFirstZodError,
  serializeUser,
} from "./helpers.js";

const router = express.Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: "Too many authentication attempts. Please try again in a few minutes.",
});

const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Full name must be 100 characters or fewer."),
  usn: z
    .string()
    .trim()
    .min(3, "USN must be at least 3 characters.")
    .max(30, "USN must be 30 characters or fewer.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "USN can only contain letters, numbers, hyphens, and underscores."
    )
    .transform((value) => value.toUpperCase()),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Please enter a valid email address.")),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  branch: z
    .string()
    .trim()
    .min(2, "Please select or enter your branch.")
    .max(50, "Branch must be 50 characters or fewer."),
  semester: z.coerce
    .number()
    .int("Semester must be a whole number.")
    .min(1, "Semester must be between 1 and 8.")
    .max(8, "Semester must be between 1 and 8."),
});

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Please enter a valid email address.")),
  password: z.string().min(1, "Please enter your password."),
});

const updateProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Full name must be 100 characters or fewer."),
  branch: z
    .string()
    .trim()
    .min(2, "Department/Branch must be at least 2 characters.")
    .max(60, "Department/Branch must be 60 characters or fewer.")
    .optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Please enter your current password."),
  newPassword: z
    .string()
    .min(6, "New password must be at least 6 characters.")
    .max(128, "New password must be 128 characters or fewer."),
});

async function getUserById(id) {
  const result = await query(
    `
      SELECT
        id,
        full_name,
        email,
        role,
        usn,
        branch,
        semester,
        is_active,
        must_change_password,
        created_at
      FROM users
      WHERE id = $1
    `,
    [id]
  );

  return result.rows[0];
}

// --------------------------------------------------
// PUBLIC STUDENT REGISTRATION
// --------------------------------------------------

router.post("/register", authLimiter, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: getFirstZodError(parsed),
      });
    }

    const { fullName, usn, email, password, branch, semester } = parsed.data;

    const existingEmail = (
      await query("SELECT id FROM users WHERE email = $1", [email])
    ).rows[0];

    if (existingEmail) {
      return res.status(409).json({
        success: false,
        error: "An account with this email address already exists.",
      });
    }

    const existingUsn = (
      await query("SELECT id FROM users WHERE usn = $1", [usn])
    ).rows[0];

    if (existingUsn) {
      return res.status(409).json({
        success: false,
        error: "This USN is already registered.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // Public registration is strictly restricted to students.
    const insertResult = await query(
      `
        INSERT INTO users (
          full_name,
          email,
          password_hash,
          role,
          usn,
          branch,
          semester,
          is_active
        )
        VALUES ($1, $2, $3, 'student', $4, $5, $6, true)
        RETURNING id
      `,
      [fullName, email, passwordHash, usn, branch, semester]
    );

    const createdUser = await getUserById(Number(insertResult.rows[0].id));
    const token = createAccessToken(createdUser);

    return res.status(201).json({
      success: true,
      message: "Student account created successfully.",
      token,
      user: serializeUser(createdUser),
    });
  } catch (error) {
    const message = String(error.message || "").toLowerCase();

    if (
      message.includes("unique") ||
      message.includes("already exists") ||
      message.includes("duplicate")
    ) {
      return res.status(409).json({
        success: false,
        error: message.includes("usn")
          ? "This USN is already registered."
          : "An account with this email address already exists.",
      });
    }

    console.error("Student registration failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to create account right now. Please try again.",
    });
  }
});

// --------------------------------------------------
// LOGIN (STUDENT / TEACHER / ADMIN)
// --------------------------------------------------

router.post("/login", authLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: getFirstZodError(parsed),
      });
    }

    const { email, password } = parsed.data;

    const result = await query(
      `
        SELECT
          id,
          full_name,
          email,
          password_hash,
          role,
          usn,
          branch,
          semester,
          is_active,
          must_change_password,
          created_at
        FROM users
        WHERE email = $1
      `,
      [email]
    );

    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({
        success: false,
        error: "Invalid email or password.",
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        error: "Invalid email or password.",
      });
    }

    if (user.is_active !== true) {
      return res.status(403).json({
        success: false,
        error: "Your account has been deactivated. Please contact the administrator.",
      });
    }

    const token = createAccessToken(user);

    return res.json({
      success: true,
      token,
      user: serializeUser(user),
    });
  } catch (error) {
    console.error("Login failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to log in right now. Please try again.",
    });
  }
});

// --------------------------------------------------
// CURRENT AUTHENTICATED USER (FULL PROFILE)
// --------------------------------------------------

router.get("/me", authenticateToken, async (req, res) => {
  const fullUser = await getUserById(req.user.id);

  if (!fullUser) {
    return res.status(404).json({
      success: false,
      error: "Account not found.",
    });
  }

  return res.json({
    success: true,
    user: serializeUser(fullUser),
  });
});

// --------------------------------------------------
// UPDATE OWN PROFILE
// --------------------------------------------------

router.put("/profile", authenticateToken, async (req, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: getFirstZodError(parsed),
      });
    }

    const { fullName, branch } = parsed.data;

    // Students keep USN/Branch/Semester controlled unless explicitly updated?
    // Teachers/Admins can update their fullName and Department/Branch label.
    if (req.user.role === "teacher" && branch !== undefined) {
      await query(
        `
          UPDATE users
          SET full_name = $1, branch = $2
          WHERE id = $3
        `,
        [fullName, branch, req.user.id]
      );
    } else {
      await query(
        `
          UPDATE users
          SET full_name = $1
          WHERE id = $2
        `,
        [fullName, req.user.id]
      );
    }

    const updatedUser = await getUserById(req.user.id);

    return res.json({
      success: true,
      message: "Profile updated successfully.",
      user: serializeUser(updatedUser),
    });
  } catch (error) {
    console.error("Profile update failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to update profile right now.",
    });
  }
});

// --------------------------------------------------
// CHANGE OWN PASSWORD
// --------------------------------------------------

router.put("/password", authenticateToken, async (req, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: getFirstZodError(parsed),
      });
    }

    const { currentPassword, newPassword } = parsed.data;

    const record = (
      await query("SELECT password_hash FROM users WHERE id = $1", [
        req.user.id,
      ])
    ).rows[0];

    if (!record) {
      return res.status(404).json({
        success: false,
        error: "Account not found.",
      });
    }

    const matches = await bcrypt.compare(currentPassword, record.password_hash);

    if (!matches) {
      return res.status(400).json({
        success: false,
        error: "Current password is incorrect.",
      });
    }

    const newHash = await bcrypt.hash(newPassword, 12);

    await query(
      "UPDATE users SET password_hash = $1, must_change_password = false WHERE id = $2",
      [newHash, req.user.id]
    );

    const updatedUser = await getUserById(req.user.id);

    return res.json({
      success: true,
      message: "Password updated successfully.",
      user: serializeUser(updatedUser),
    });
  } catch (error) {
    console.error("Password change failed:", error.message || error);
    return res.status(500).json({
      success: false,
      error: "Unable to change password right now.",
    });
  }
});

// --------------------------------------------------
// SECURE INITIAL ADMIN BOOTSTRAP (ENV-BASED)
// --------------------------------------------------

export async function seedInitialAdmin() {
  try {
    const adminEmail = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.INITIAL_ADMIN_PASSWORD;
    const adminName =
      process.env.INITIAL_ADMIN_NAME?.trim() || "System Administrator";

    if (!adminEmail || !adminPassword) {
      return;
    }

    const existingAdmin = (
      await query("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    ).rows[0];

    if (existingAdmin) {
      return;
    }

    const emailTaken = (
      await query("SELECT id FROM users WHERE email = $1", [adminEmail])
    ).rows[0];

    if (emailTaken) {
      console.warn(
        "Initial admin skipped: INITIAL_ADMIN_EMAIL is already in use."
      );
      return;
    }

    if (adminPassword.length < 8) {
      console.warn(
        "Initial admin skipped: INITIAL_ADMIN_PASSWORD must be at least 8 characters."
      );
      return;
    }

    const passwordHash = await bcrypt.hash(adminPassword, 12);

    await query(
      `
      INSERT INTO users (full_name, email, password_hash, role, is_active)
      VALUES ($1, $2, $3, 'admin', true)
    `,
      [adminName, adminEmail, passwordHash]
    );

    console.log(`Initial administrator account created for ${adminEmail}.`);
  } catch (error) {
    console.error("Initial admin setup failed:", error.message || error);
  }
}

export default router;
