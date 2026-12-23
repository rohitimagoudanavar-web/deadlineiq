
import jwt from "jsonwebtoken";
import { query } from "./postgres-connection.js";

// Generate a secure login token.
export function createAccessToken(user) {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error("JWT_SECRET is missing from backend .env");
  }

  return jwt.sign(
    {
      id: user.id,
      role: user.role,
    },
    secret,
    {
      expiresIn: "7d",
      issuer: "deadlineiq",
    }
  );
}

// Verify the token and identify the current user.
export async function authenticateToken(req, res, next) {
  const authorization = req.headers.authorization;

  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      error: "Authentication required. Please log in.",
    });
  }

  const token = authorization.split(" ")[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      error: "Invalid authentication token.",
    });
  }

  const secret = process.env.JWT_SECRET;

  if (!secret) {
    return res.status(500).json({
      success: false,
      error: "Authentication configuration is missing.",
    });
  }

  let decoded;

  // Verify JWT separately from the database lookup.
  try {
    decoded = jwt.verify(token, secret, {
      issuer: "deadlineiq",
    });
  } catch (error) {
    return res.status(401).json({
      success: false,
      error: "Your session is invalid or expired. Please log in again.",
    });
  }

  // Always check the database instead of trusting
  // user information stored in the token alone.
  try {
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
          is_active
        FROM users
        WHERE id = $1
      `,
      [decoded.id]
    );

    const user = result.rows[0];

    if (!user || user.is_active !== true) {
      return res.status(401).json({
        success: false,
        error:
          "Your account is unavailable. Please contact the administrator.",
      });
    }

    if (user.role !== decoded.role) {
      return res.status(401).json({
        success: false,
        error: "Authentication token is no longer valid.",
      });
    }

    delete user.is_active;

    req.user = user;

    return next();
  } catch (error) {
    console.error(
      "Authentication database error:",
      error.message || error
    );

    return res.status(500).json({
      success: false,
      error: "Unable to verify your account right now.",
    });
  }
}

// Restrict routes to selected account roles.
export function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: "Authentication required.",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: "You do not have permission to access this feature.",
      });
    }

    return next();
  };
}
