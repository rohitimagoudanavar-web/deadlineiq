import { useEffect } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import App from "./App.tsx";
import Login from "./Login.tsx";
import Register from "./Register.tsx";
import StudentDashboard from "./StudentDashboard.tsx";
import TeacherDashboard from "./TeacherDashboard.tsx";
import AdminDashboard from "./AdminDashboard.tsx";
import ProtectedRoute from "./components/ProtectedRoute.tsx";
import {
  getHomeRouteForRole,
  getStoredToken,
  getStoredUser,
} from "./api.ts";

const PENDING_SCAN_KEY = "deadlineiq_pending_scan";

// QR codes encode https://<frontend>/scan?token=...&assignmentId=...
// Save the scanned token and send the user to the right place.
function ScanLanding() {
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = (params.get("token") || "").trim();
    const assignmentIdRaw = Number(params.get("assignmentId"));

    const storedToken = getStoredToken();
    const storedUser = getStoredUser();

    if (storedUser?.role && storedUser.role !== "teacher") {
      try {
        localStorage.removeItem(PENDING_SCAN_KEY);
      } catch {
        // ignore storage errors
      }
    }

    if (
      token &&
      ((!storedToken && !storedUser) || storedUser?.role === "teacher")
    ) {
      try {
        localStorage.setItem(
          PENDING_SCAN_KEY,
          JSON.stringify({
            token,
            assignmentId:
              Number.isFinite(assignmentIdRaw) && assignmentIdRaw > 0
                ? assignmentIdRaw
                : null,
          })
        );
      } catch {
        // ignore storage errors
      }
    } else if (storedUser?.role && storedUser.role !== "teacher") {
      try {
        localStorage.removeItem(PENDING_SCAN_KEY);
      } catch {
        // ignore storage errors
      }
    }

    if (storedToken && storedUser?.role === "teacher") {
      navigate("/teacher", { replace: true });
    } else if (storedToken && storedUser) {
      navigate(getHomeRouteForRole(storedUser.role), { replace: true });
    } else {
      navigate("/login", { replace: true });
    }
  }, [navigate]);

  return (
    <main className="pt-loading-screen">
      <p style={{ color: "#9ba7c2", fontSize: 14 }}>Opening QR scanner...</p>
    </main>
  );
}

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/scan" element={<ScanLanding />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute allowedRole="student">
              {({ user, onUserUpdate, onLogout }) => (
                <StudentDashboard
                  user={user}
                  onUserUpdate={onUserUpdate}
                  onLogout={onLogout}
                />
              )}
            </ProtectedRoute>
          }
        />
        <Route
          path="/teacher"
          element={
            <ProtectedRoute allowedRole="teacher">
              {({ user, onUserUpdate, onLogout }) => (
                <TeacherDashboard
                  user={user}
                  onUserUpdate={onUserUpdate}
                  onLogout={onLogout}
                />
              )}
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRole="admin">
              {({ user, onUserUpdate, onLogout }) => (
                <AdminDashboard
                  user={user}
                  onUserUpdate={onUserUpdate}
                  onLogout={onLogout}
                />
              )}
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
