import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { LoaderCircle } from "lucide-react";
import {
  apiFetch,
  clearAuthSession,
  getHomeRouteForRole,
  getStoredToken,
  updateStoredUser,
  type AuthUser,
  type UserRole,
} from "../api";
import "../Portal.css";

interface ProtectedRouteProps {
  allowedRole: UserRole;
  children: (props: {
    user: AuthUser;
    onUserUpdate: (user: AuthUser) => void;
    onLogout: () => void;
  }) => ReactNode;
}

export default function ProtectedRoute({
  allowedRole,
  children,
}: ProtectedRouteProps) {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      const token = getStoredToken();
      if (!token) {
        navigate("/login", { replace: true });
        return;
      }

      try {
        const data = await apiFetch<{ user: AuthUser }>("/api/auth/me");
        if (!active) return;

        if (data.user.role !== allowedRole) {
          navigate(getHomeRouteForRole(data.user.role), { replace: true });
          return;
        }

        updateStoredUser(data.user);
        setUser(data.user);
      } catch {
        if (!active) return;
        clearAuthSession();
        navigate("/login", { replace: true });
      } finally {
        if (active) setChecking(false);
      }
    }

    verifySession();
    return () => {
      active = false;
    };
  }, [allowedRole, navigate]);

  function handleUserUpdate(nextUser: AuthUser) {
    updateStoredUser(nextUser);
    setUser(nextUser);
  }

  function handleLogout() {
    clearAuthSession();
    navigate("/login", { replace: true });
  }

  if (checking) {
    return (
      <main className="pt-loading-screen">
        <div style={{ display: "grid", justifyItems: "center", gap: 12 }}>
          <LoaderCircle size={32} className="pt-spin" />
          <p style={{ margin: 0, color: "#9ba7c2", fontSize: 13 }}>
            Loading your DEADLINEIQ workspace...
          </p>
        </div>
      </main>
    );
  }

  if (!user) return null;

  return <>{children({ user, onUserUpdate: handleUserUpdate, onLogout: handleLogout })}</>;
}
