import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import App from "./App.tsx";
import Login from "./Login.tsx";
import Register from "./Register.tsx";
import StudentDashboard from "./StudentDashboard.tsx";
import TeacherDashboard from "./TeacherDashboard.tsx";
import AdminDashboard from "./AdminDashboard.tsx";
import ProtectedRoute from "./components/ProtectedRoute.tsx";

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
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
