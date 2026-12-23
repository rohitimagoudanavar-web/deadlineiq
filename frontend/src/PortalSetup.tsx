import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  clearAuthSession,
  getStoredToken,
  getStoredUser,
  type UserRole,
} from "./api";

interface PortalSetupProps {
  role: Extract<UserRole, "teacher" | "admin">;
}

export default function PortalSetup({ role }: PortalSetupProps) {
  const navigate = useNavigate();
  const token = getStoredToken();
  const user = getStoredUser();

  useEffect(() => {
    if (!token || !user || user.role !== role) {
      navigate("/login", { replace: true });
    }
  }, [navigate, role, token, user]);

  function logout() {
    clearAuthSession();
    navigate("/login", { replace: true });
  }

  if (!token || !user || user.role !== role) {
    return null;
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#080817",
        color: "white",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        fontFamily: "Inter, sans-serif",
        textAlign: "center",
      }}
    >
      <section
        style={{
          maxWidth: "500px",
          padding: "45px",
          border: "1px solid rgba(160,130,255,.3)",
          borderRadius: "22px",
          background: "rgba(35,30,68,.65)",
        }}
      >
        <h1 style={{ color: "#bca6ff" }}>DEADLINEIQ</h1>
        <h2>Welcome, {user.fullName}!</h2>
        <p style={{ color: "#aaa7c1", lineHeight: 1.8 }}>
          Your {role} account is authenticated successfully. We&apos;re
          preparing your dedicated {role} workspace.
        </p>
        <button
          onClick={logout}
          style={{
            padding: "13px 24px",
            marginTop: "20px",
            border: 0,
            borderRadius: "10px",
            color: "white",
            background: "#7557dc",
            cursor: "pointer",
          }}
        >
          Logout
        </button>
      </section>
    </main>
  );
}
