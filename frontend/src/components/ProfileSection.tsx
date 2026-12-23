import { useState, type FormEvent } from "react";
import {
  User,
  Mail,
  Hash,
  Building2,
  CalendarRange,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  LogOut,
  Save,
} from "lucide-react";
import {
  apiFetch,
  formatShortDate,
  getFriendlyError,
  getInitials,
  type AuthUser,
} from "../api";

interface ProfileSectionProps {
  user: AuthUser;
  onUserUpdate: (user: AuthUser) => void;
  onLogout: () => void;
  mode?: "profile" | "settings";
}

export default function ProfileSection({
  user,
  onUserUpdate,
  onLogout,
  mode = "profile",
}: ProfileSectionProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [branch, setBranch] = useState(user.branch || "");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState("");
  const [pwError, setPwError] = useState("");

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileMessage("");
    setProfileError("");
    setProfileSaving(true);

    try {
      const payload: { fullName: string; branch?: string } = {
        fullName: fullName.trim(),
      };
      if (user.role === "teacher" && branch.trim()) {
        payload.branch = branch.trim();
      }

      const data = await apiFetch<{ user: AuthUser; message?: string }>(
        "/api/auth/profile",
        {
          method: "PUT",
          body: JSON.stringify(payload),
        }
      );

      onUserUpdate(data.user);
      setProfileMessage(data.message || "Profile updated successfully.");
    } catch (error) {
      setProfileError(getFriendlyError(error, "Unable to update profile."));
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPwMessage("");
    setPwError("");

    if (newPassword.length < 6) {
      setPwError("New password must be at least 6 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwError("New passwords do not match.");
      return;
    }

    setPwSaving(true);

    try {
      const data = await apiFetch<{ message?: string }>("/api/auth/password", {
        method: "PUT",
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwMessage(data.message || "Password updated successfully.");
    } catch (error) {
      setPwError(getFriendlyError(error, "Unable to change password."));
    } finally {
      setPwSaving(false);
    }
  }

  const roleLabel =
    user.role === "admin"
      ? "Administrator"
      : user.role === "teacher"
        ? "Teacher"
        : "Student";

  return (
    <section className="as-page">
      <div className="as-heading">
        <div>
          <div className="cv-kicker">
            <User size={14} />{" "}
            {mode === "settings" ? "ACCOUNT SETTINGS" : "FULL ACCOUNT PROFILE"}
          </div>
          <h1>
            {mode === "settings" ? "Account " : "Your "}
            <span>{mode === "settings" ? "settings." : "profile."}</span>
          </h1>
          <p>
            {mode === "settings"
              ? "Update your profile details, security credentials, and session."
              : "View your complete verified DEADLINEIQ account information."}
          </p>
        </div>

        <button className="pt-btn pt-btn-danger" onClick={onLogout}>
          <LogOut size={16} /> Sign out
        </button>
      </div>

      <div className="pt-card" style={{ marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18,
            flexWrap: "wrap",
            marginBottom: 24,
          }}
        >
          <div
            className="di-avatar"
            style={{ width: 68, height: 68, fontSize: 24, borderRadius: 18 }}
          >
            {getInitials(user.fullName)}
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h2
              style={{
                margin: "0 0 8px",
                font: "700 24px 'Space Grotesk', sans-serif",
                color: "#f4f5ff",
              }}
            >
              {user.fullName}
            </h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className={`pt-role-badge ${user.role}`}>
                <ShieldCheck size={12} /> {roleLabel}
              </span>
              <span
                className={`pt-status-pill ${user.isActive === false ? "inactive" : "active"}`}
              >
                <CheckCircle2 size={12} />{" "}
                {user.isActive === false ? "Inactive" : "Active Account"}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-info-grid">
          <div className="pt-info-item">
            <span>
              <User size={11} style={{ verticalAlign: "middle" }} /> Full Name
            </span>
            <strong>{user.fullName}</strong>
          </div>

          <div className="pt-info-item">
            <span>
              <Mail size={11} style={{ verticalAlign: "middle" }} /> Email Address
            </span>
            <strong>{user.email}</strong>
          </div>

          {user.role === "student" && (
            <div className="pt-info-item">
              <span>
                <Hash size={11} style={{ verticalAlign: "middle" }} /> USN
              </span>
              <strong>{user.usn || "—"}</strong>
            </div>
          )}

          <div className="pt-info-item">
            <span>
              <Building2 size={11} style={{ verticalAlign: "middle" }} />{" "}
              {user.role === "teacher" ? "Department" : "Branch"}
            </span>
            <strong>
              {user.branch ||
                (user.role === "admin" ? "Administration" : "—")}
            </strong>
          </div>

          {user.role === "student" && (
            <div className="pt-info-item">
              <span>
                <CalendarRange size={11} style={{ verticalAlign: "middle" }} />{" "}
                Semester
              </span>
              <strong>
                {user.semester ? `Semester ${user.semester}` : "—"}
              </strong>
            </div>
          )}

          <div className="pt-info-item">
            <span>
              <ShieldCheck size={11} style={{ verticalAlign: "middle" }} /> Account
              Role
            </span>
            <strong>{roleLabel}</strong>
          </div>

          <div className="pt-info-item">
            <span>Member Since</span>
            <strong>{formatShortDate(user.createdAt)}</strong>
          </div>
        </div>
      </div>

      <div className="pt-grid-2">
        <div className="pt-card">
          <div className="pt-card-head">
            <div>
              <span className="cv-kicker">PROFILE INFORMATION</span>
              <h2>Edit details</h2>
              <p>
                {user.role === "student"
                  ? "Email, USN, branch, and semester are locked for academic integrity."
                  : "Update your display name and department information."}
              </p>
            </div>
          </div>

          {profileError && (
            <div className="pt-alert error">
              <AlertCircle size={16} /> {profileError}
            </div>
          )}
          {profileMessage && (
            <div className="pt-alert success">
              <CheckCircle2 size={16} /> {profileMessage}
            </div>
          )}

          <form className="pt-form" onSubmit={handleSaveProfile}>
            <div className="pt-field">
              <label htmlFor="prof-name">Full Name</label>
              <input
                id="prof-name"
                className="pt-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            <div className="pt-field">
              <label>Email Address</label>
              <input className="pt-input" value={user.email} disabled />
            </div>

            {user.role === "teacher" && (
              <div className="pt-field">
                <label htmlFor="prof-dept">Department</label>
                <input
                  id="prof-dept"
                  className="pt-input"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="e.g. Computer Science"
                />
              </div>
            )}

            <button
              type="submit"
              className="pt-btn pt-btn-primary"
              disabled={profileSaving}
            >
              <Save size={16} />{" "}
              {profileSaving ? "Saving..." : "Save profile changes"}
            </button>
          </form>
        </div>

        <div className="pt-card">
          <div className="pt-card-head">
            <div>
              <span className="cv-kicker">SECURITY</span>
              <h2>Change password</h2>
              <p>Use a strong password you don&apos;t use anywhere else.</p>
            </div>
            <KeyRound size={22} color="#a994ff" />
          </div>

          {pwError && (
            <div className="pt-alert error">
              <AlertCircle size={16} /> {pwError}
            </div>
          )}
          {pwMessage && (
            <div className="pt-alert success">
              <CheckCircle2 size={16} /> {pwMessage}
            </div>
          )}

          <form className="pt-form" onSubmit={handleChangePassword}>
            <div className="pt-field">
              <label htmlFor="pw-current">Current Password</label>
              <input
                id="pw-current"
                type="password"
                className="pt-input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>

            <div className="pt-field">
              <label htmlFor="pw-new">New Password</label>
              <input
                id="pw-new"
                type="password"
                className="pt-input"
                placeholder="Minimum 6 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>

            <div className="pt-field">
              <label htmlFor="pw-confirm">Confirm New Password</label>
              <input
                id="pw-confirm"
                type="password"
                className="pt-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="pt-btn pt-btn-secondary"
              disabled={pwSaving}
            >
              <KeyRound size={16} />{" "}
              {pwSaving ? "Updating..." : "Update password"}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
