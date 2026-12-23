import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  LayoutDashboard,
  Users,
  BookOpen,
  UserPlus,
  ChartNoAxesCombined,
  User,
  Settings,
  LogOut,
  Menu,
  X,
  Search,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Power,
} from "lucide-react";
import {
  apiFetch,
  formatShortDate,
  getFriendlyError,
  getInitials,
  type AuthUser,
} from "./api";
import ProfileSection from "./components/ProfileSection";
import ConfirmDialog from "./components/ConfirmDialog";
import "./Dashboard.css";
import "./Portal.css";

interface AdminStats {
  totalStudents: number;
  activeStudents: number;
  totalTeachers: number;
  activeTeachers: number;
  totalAdmins: number;
  totalAssignments: number;
  totalRecipients: number;
  submittedCount: number;
  pendingCount: number;
  overdueCount: number;
  completionRate: number;
}

interface BranchCount {
  branch: string;
  count: number;
}

interface AdminDashboardProps {
  user: AuthUser;
  onUserUpdate: (user: AuthUser) => void;
  onLogout: () => void;
}

type NavTab =
  | "Overview"
  | "Teachers"
  | "Students"
  | "Create Teacher"
  | "Create Admin"
  | "Platform Analytics"
  | "Profile"
  | "Settings";

export default function AdminDashboard({
  user,
  onUserUpdate,
  onLogout,
}: AdminDashboardProps) {
  const [active, setActive] = useState<NavTab>("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [studentsByBranch, setStudentsByBranch] = useState<BranchCount[]>([]);
  const [teachers, setTeachers] = useState<AuthUser[]>([]);
  const [students, setStudents] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [search, setSearch] = useState("");

  // Create teacher form
  const [tName, setTName] = useState("");
  const [tEmail, setTEmail] = useState("");
  const [tPassword, setTPassword] = useState("");
  const [tDept, setTDept] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // Create admin form
  const [aName, setAName] = useState("");
  const [aEmail, setAEmail] = useState("");
  const [aPassword, setAPassword] = useState("");

  const [statusTarget, setStatusTarget] = useState<AuthUser | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(""), 3500);
  }

  const loadAll = useCallback(async () => {
    setError("");
    try {
      const [overviewRes, teachersRes, studentsRes] = await Promise.all([
        apiFetch<{ stats: AdminStats; studentsByBranch: BranchCount[] }>(
          "/api/admin/overview"
        ),
        apiFetch<{ users: AuthUser[] }>("/api/admin/users?role=teacher"),
        apiFetch<{ users: AuthUser[] }>("/api/admin/users?role=student"),
      ]);
      setStats(overviewRes.stats);
      setStudentsByBranch(overviewRes.studentsByBranch || []);
      setTeachers(teachersRes.users || []);
      setStudents(studentsRes.users || []);
    } catch (err) {
      setError(getFriendlyError(err, "Unable to load admin data."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        const [overviewRes, teachersRes, studentsRes] = await Promise.all([
          apiFetch<{ stats: AdminStats; studentsByBranch: BranchCount[] }>(
            "/api/admin/overview"
          ),
          apiFetch<{ users: AuthUser[] }>("/api/admin/users?role=teacher"),
          apiFetch<{ users: AuthUser[] }>("/api/admin/users?role=student"),
        ]);
        if (!mounted) return;
        setStats(overviewRes.stats);
        setStudentsByBranch(overviewRes.studentsByBranch || []);
        setTeachers(teachersRes.users || []);
        setStudents(studentsRes.users || []);
      } catch (err) {
        if (!mounted) return;
        setError(getFriendlyError(err, "Unable to load admin data."));
      } finally {
        if (mounted) setLoading(false);
      }
    }
    init();
    return () => {
      mounted = false;
    };
  }, []);

  async function handleCreateTeacher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError("");
    setCreating(true);
    try {
      const data = await apiFetch<{ message: string }>("/api/admin/teachers", {
        method: "POST",
        body: JSON.stringify({
          fullName: tName.trim(),
          email: tEmail.trim(),
          password: tPassword,
          department: tDept.trim() || "General",
        }),
      });
      setTName("");
      setTEmail("");
      setTPassword("");
      setTDept("");
      showToast(data.message);
      await loadAll();
      setActive("Teachers");
    } catch (err) {
      setCreateError(getFriendlyError(err, "Unable to create teacher account."));
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError("");
    setCreating(true);
    try {
      const data = await apiFetch<{ message: string }>("/api/admin/admins", {
        method: "POST",
        body: JSON.stringify({
          fullName: aName.trim(),
          email: aEmail.trim(),
          password: aPassword,
        }),
      });
      setAName("");
      setAEmail("");
      setAPassword("");
      showToast(data.message);
      await loadAll();
    } catch (err) {
      setCreateError(
        getFriendlyError(err, "Unable to create administrator account.")
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleConfirmStatusToggle() {
    if (!statusTarget) return;
    const nextActive = !(statusTarget.isActive !== false);
    try {
      const data = await apiFetch<{ message: string }>(
        `/api/admin/users/${statusTarget.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ isActive: nextActive }),
        }
      );
      setStatusTarget(null);
      showToast(data.message);
      loadAll();
    } catch (err) {
      setError(getFriendlyError(err, "Unable to update account status."));
    }
  }

  const navItems: { name: NavTab; icon: typeof LayoutDashboard }[] = [
    { name: "Overview", icon: LayoutDashboard },
    { name: "Teachers", icon: BookOpen },
    { name: "Students", icon: Users },
    { name: "Create Teacher", icon: UserPlus },
    { name: "Create Admin", icon: ShieldCheck },
    { name: "Platform Analytics", icon: ChartNoAxesCombined },
    { name: "Profile", icon: User },
    { name: "Settings", icon: Settings },
  ];

  const q = search.trim().toLowerCase();
  const visibleTeachers = teachers.filter(
    (t) =>
      !q ||
      `${t.fullName} ${t.email} ${t.branch || ""}`.toLowerCase().includes(q)
  );
  const visibleStudents = students.filter(
    (s) =>
      !q ||
      `${s.fullName} ${s.usn || ""} ${s.email} ${s.branch || ""}`
        .toLowerCase()
        .includes(q)
  );

  const subPie = stats
    ? [
        { name: "Submitted", value: stats.submittedCount, color: "#34d399" },
        { name: "Pending", value: stats.pendingCount, color: "#fbbf24" },
      ].filter((d) => d.value > 0)
    : [];

  return (
    <div className="di-app">
      <aside className={`di-sidebar ${mobileMenu ? "di-sidebar-open" : ""}`}>
        <div className="di-brand">
          <div className="di-brand-icon">
            <ShieldCheck size={23} />
          </div>
          <div>
            <strong>
              DEADLINE<span>IQ</span>
            </strong>
            <small>ADMIN PORTAL</small>
          </div>
          <button
            className="di-close-menu"
            onClick={() => setMobileMenu(false)}
          >
            <X />
          </button>
        </div>

        <div className="di-workspace-label">ADMINISTRATION</div>

        <nav className="di-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.name}
                className={
                  active === item.name ? "di-nav-item active" : "di-nav-item"
                }
                onClick={() => {
                  setActive(item.name);
                  setMobileMenu(false);
                }}
              >
                <Icon size={18} />
                <span>{item.name}</span>
              </button>
            );
          })}
        </nav>

        <div className="di-sidebar-bottom">
          <div
            className="pt-profile-chip"
            onClick={() => {
              setActive("Profile");
              setMobileMenu(false);
            }}
          >
            <div className="di-avatar">{getInitials(user.fullName)}</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <strong>{user.fullName}</strong>
              <small>Administrator</small>
            </div>
          </div>

          <button className="pt-logout-btn" onClick={onLogout}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>

      {mobileMenu && (
        <div className="di-overlay" onClick={() => setMobileMenu(false)} />
      )}

      <main className="di-main">
        <header className="di-topbar">
          <div className="di-top-left">
            <button
              className="di-menu-button"
              onClick={() => setMobileMenu(true)}
            >
              <Menu />
            </button>
            <div className="di-breadcrumb">
              Admin Portal <span>/</span> <strong>{active}</strong>
            </div>
          </div>

          <div className="di-top-actions">
            <div className="di-search">
              <Search size={17} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search users..."
              />
            </div>
            <button className="di-icon-button" onClick={loadAll} title="Refresh">
              <RefreshCw size={17} />
            </button>
            <button
              className="di-avatar top-avatar"
              onClick={() => setActive("Profile")}
              style={{ border: 0 }}
            >
              {getInitials(user.fullName)}
            </button>
          </div>
        </header>

        <div className="di-content">
          {toast && (
            <div className="pt-alert success">
              <CheckCircle2 size={16} /> {toast}
            </div>
          )}
          {error && (
            <div className="pt-alert error">
              <AlertCircle size={16} /> {error}
            </div>
          )}

          {loading ? (
            <div className="pt-card" style={{ textAlign: "center", padding: 60 }}>
              <RefreshCw size={28} className="pt-spin" color="#a994ff" />
              <p style={{ color: "#98a4bc", marginTop: 12 }}>
                Loading platform analytics...
              </p>
            </div>
          ) : active === "Profile" ? (
            <ProfileSection
              user={user}
              onUserUpdate={onUserUpdate}
              onLogout={onLogout}
              mode="profile"
            />
          ) : active === "Settings" ? (
            <ProfileSection
              user={user}
              onUserUpdate={onUserUpdate}
              onLogout={onLogout}
              mode="settings"
            />
          ) : active === "Create Admin" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <ShieldCheck size={14} /> ADMINISTRATOR PROVISIONING
                  </div>
                  <h1>
                    Create <span>admin account.</span>
                  </h1>
                  <p>
                    Only existing administrators can create new administrator
                    accounts. Share the credentials securely. The account is
                    marked for a password change.
                  </p>
                </div>
              </div>

              {createError && (
                <div className="pt-alert error">
                  <AlertCircle size={16} /> {createError}
                </div>
              )}

              <form
                className="pt-card pt-form"
                style={{ maxWidth: 640 }}
                onSubmit={handleCreateAdmin}
              >
                <div className="pt-field">
                  <label htmlFor="aa-name">Full Name</label>
                  <input
                    id="aa-name"
                    className="pt-input"
                    placeholder="e.g. System Administrator"
                    value={aName}
                    onChange={(e) => setAName(e.target.value)}
                    required
                  />
                </div>
                <div className="pt-field">
                  <label htmlFor="aa-email">Email Address</label>
                  <input
                    id="aa-email"
                    type="email"
                    className="pt-input"
                    placeholder="admin@college.edu"
                    value={aEmail}
                    onChange={(e) => setAEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="pt-field">
                  <label htmlFor="aa-pass">Initial Password</label>
                  <input
                    id="aa-pass"
                    type="password"
                    className="pt-input"
                    placeholder="Min. 8 characters"
                    value={aPassword}
                    onChange={(e) => setAPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="pt-btn pt-btn-primary"
                  style={{ width: "fit-content" }}
                  disabled={creating}
                >
                  <ShieldCheck size={16} />{" "}
                  {creating ? "Creating..." : "Create admin account"}
                </button>
              </form>
            </section>
          ) : active === "Create Teacher" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <UserPlus size={14} /> FACULTY PROVISIONING
                  </div>
                  <h1>
                    Create <span>teacher account.</span>
                  </h1>
                  <p>
                    Only administrators can create teacher accounts. Share the
                    email and initial password securely with the faculty member.
                  </p>
                </div>
              </div>

              {createError && (
                <div className="pt-alert error">
                  <AlertCircle size={16} /> {createError}
                </div>
              )}

              <form
                className="pt-card pt-form"
                style={{ maxWidth: 640 }}
                onSubmit={handleCreateTeacher}
              >
                <div className="pt-field">
                  <label htmlFor="at-name">Full Name</label>
                  <input
                    id="at-name"
                    className="pt-input"
                    placeholder="e.g. Dr. Priya Sharma"
                    value={tName}
                    onChange={(e) => setTName(e.target.value)}
                    required
                  />
                </div>
                <div className="pt-field">
                  <label htmlFor="at-email">Email Address</label>
                  <input
                    id="at-email"
                    type="email"
                    className="pt-input"
                    placeholder="priya.sharma@college.edu"
                    value={tEmail}
                    onChange={(e) => setTEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="pt-grid-2">
                  <div className="pt-field">
                    <label htmlFor="at-dept">Department</label>
                    <input
                      id="at-dept"
                      className="pt-input"
                      placeholder="e.g. CSE"
                      value={tDept}
                      onChange={(e) => setTDept(e.target.value)}
                    />
                  </div>
                  <div className="pt-field">
                    <label htmlFor="at-pass">Temporary Password</label>
                    <input
                      id="at-pass"
                      type="password"
                      className="pt-input"
                      placeholder="Min. 6 characters"
                      value={tPassword}
                      onChange={(e) => setTPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="pt-btn pt-btn-primary"
                  style={{ width: "fit-content" }}
                  disabled={creating}
                >
                  <UserPlus size={16} />{" "}
                  {creating ? "Creating..." : "Create teacher account"}
                </button>
              </form>
            </section>
          ) : active === "Teachers" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <BookOpen size={14} /> FACULTY MANAGEMENT
                  </div>
                  <h1>
                    Teachers <span>({visibleTeachers.length}).</span>
                  </h1>
                  <p>View and manage all teacher accounts.</p>
                </div>
                <button
                  className="pt-btn pt-btn-primary"
                  onClick={() => setActive("Create Teacher")}
                >
                  <UserPlus size={16} /> Add Teacher
                </button>
              </div>

              <div className="pt-card">
                {visibleTeachers.length === 0 ? (
                  <div className="pt-empty">
                    <BookOpen size={30} color="#a994ff" />
                    <strong>No teachers found</strong>
                  </div>
                ) : (
                  <div className="pt-table-wrap">
                    <table className="pt-table">
                      <thead>
                        <tr>
                          <th>Full Name</th>
                          <th>Email</th>
                          <th>Department</th>
                          <th>Joined</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleTeachers.map((t) => (
                          <tr key={t.id}>
                            <td>
                              <strong>{t.fullName}</strong>
                            </td>
                            <td>{t.email}</td>
                            <td>{t.branch || "General"}</td>
                            <td>{formatShortDate(t.createdAt)}</td>
                            <td>
                              <span
                                className={`pt-status-pill ${t.isActive !== false ? "active" : "inactive"}`}
                              >
                                {t.isActive !== false ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td>
                              <button
                                className={`pt-btn pt-btn-sm ${
                                  t.isActive !== false
                                    ? "pt-btn-danger"
                                    : "pt-btn-success"
                                }`}
                                onClick={() => setStatusTarget(t)}
                              >
                                <Power size={13} />{" "}
                                {t.isActive !== false ? "Deactivate" : "Activate"}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          ) : active === "Students" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <Users size={14} /> STUDENT DIRECTORY
                  </div>
                  <h1>
                    Registered <span>students ({visibleStudents.length}).</span>
                  </h1>
                  <p>Review all student accounts and control account access.</p>
                </div>
              </div>

              <div className="pt-card">
                {visibleStudents.length === 0 ? (
                  <div className="pt-empty">
                    <Users size={30} color="#a994ff" />
                    <strong>No students found</strong>
                  </div>
                ) : (
                  <div className="pt-table-wrap">
                    <table className="pt-table">
                      <thead>
                        <tr>
                          <th>Full Name</th>
                          <th>USN</th>
                          <th>Email</th>
                          <th>Branch / Sem</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleStudents.map((s) => (
                          <tr key={s.id}>
                            <td>
                              <strong>{s.fullName}</strong>
                            </td>
                            <td>{s.usn || "—"}</td>
                            <td>{s.email}</td>
                            <td>
                              {s.branch || "—"} · Sem {s.semester || "—"}
                            </td>
                            <td>
                              <span
                                className={`pt-status-pill ${s.isActive !== false ? "active" : "inactive"}`}
                              >
                                {s.isActive !== false ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td>
                              <button
                                className={`pt-btn pt-btn-sm ${
                                  s.isActive !== false
                                    ? "pt-btn-danger"
                                    : "pt-btn-success"
                                }`}
                                onClick={() => setStatusTarget(s)}
                              >
                                <Power size={13} />{" "}
                                {s.isActive !== false ? "Deactivate" : "Activate"}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          ) : active === "Platform Analytics" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <ChartNoAxesCombined size={14} /> SYSTEM METRICS
                  </div>
                  <h1>
                    Platform <span>analytics.</span>
                  </h1>
                  <p>Live distribution of students and assignment completion.</p>
                </div>
              </div>

              <div className="pt-grid-2">
                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">ENROLLMENT</span>
                      <h2>Students by branch</h2>
                    </div>
                  </div>
                  <div className="pt-chart-box">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={studentsByBranch}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="branch" stroke="#94a3b8" />
                        <YAxis allowDecimals={false} stroke="#94a3b8" />
                        <Tooltip />
                        <Bar
                          dataKey="count"
                          name="Students"
                          fill="#8b5cf6"
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">SUBMISSIONS</span>
                      <h2>Platform completion</h2>
                    </div>
                  </div>
                  <div className="pt-chart-box">
                    {subPie.length === 0 ? (
                      <div className="pt-empty">
                        <span>No submissions yet</span>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={subPie}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={55}
                            outerRadius={88}
                            paddingAngle={4}
                          >
                            {subPie.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>
            </section>
          ) : (
            /* OVERVIEW */
            <>
              <section className="di-welcome">
                <div>
                  <div className="di-eyebrow">
                    <span className="di-live-dot" /> SYSTEM ADMINISTRATION
                  </div>
                  <h1>
                    Welcome,
                    <br />
                    <span>{user.fullName}.</span>
                  </h1>
                  <p>Manage faculty accounts, students, and platform health.</p>
                </div>
                <button
                  className="pt-btn pt-btn-primary"
                  onClick={() => setActive("Create Teacher")}
                >
                  <UserPlus size={17} /> Create Teacher Account
                </button>
              </section>

              <div className="pt-grid-4">
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Total Students
                    <div className="pt-icon-box purple">
                      <Users size={18} />
                    </div>
                  </div>
                  <strong>{stats?.totalStudents ?? 0}</strong>
                  <small>{stats?.activeStudents ?? 0} active</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Total Teachers
                    <div className="pt-icon-box blue">
                      <BookOpen size={18} />
                    </div>
                  </div>
                  <strong>{stats?.totalTeachers ?? 0}</strong>
                  <small>{stats?.activeTeachers ?? 0} active</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Assignments
                    <div className="pt-icon-box orange">
                      <ShieldCheck size={18} />
                    </div>
                  </div>
                  <strong>{stats?.totalAssignments ?? 0}</strong>
                  <small>{stats?.totalRecipients ?? 0} student slots</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Completion Rate
                    <div className="pt-icon-box green">
                      <CheckCircle2 size={18} />
                    </div>
                  </div>
                  <strong>{stats?.completionRate ?? 0}%</strong>
                  <small>{stats?.submittedCount ?? 0} verified submissions</small>
                </div>
              </div>

              <div className="pt-grid-2">
                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">QUICK ACTIONS</span>
                      <h2>Platform controls</h2>
                    </div>
                  </div>
                  <div style={{ display: "grid", gap: 10 }}>
                    <button
                      className="pt-btn pt-btn-primary"
                      onClick={() => setActive("Create Teacher")}
                    >
                      <UserPlus size={16} /> Create Teacher Account
                    </button>
                    <button
                      className="pt-btn pt-btn-secondary"
                      onClick={() => setActive("Teachers")}
                    >
                      <BookOpen size={16} /> Manage Teachers ({teachers.length})
                    </button>
                    <button
                      className="pt-btn pt-btn-secondary"
                      onClick={() => setActive("Students")}
                    >
                      <Users size={16} /> Manage Students ({students.length})
                    </button>
                  </div>
                </div>

                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">ADMIN PROFILE</span>
                      <h2>Your account</h2>
                    </div>
                    <button
                      className="pt-btn pt-btn-secondary pt-btn-sm"
                      onClick={() => setActive("Profile")}
                    >
                      Full profile
                    </button>
                  </div>
                  <div className="pt-info-grid">
                    <div className="pt-info-item">
                      <span>Full Name</span>
                      <strong>{user.fullName}</strong>
                    </div>
                    <div className="pt-info-item">
                      <span>Email</span>
                      <strong>{user.email}</strong>
                    </div>
                    <div className="pt-info-item">
                      <span>Role</span>
                      <strong>Administrator</strong>
                    </div>
                    <div className="pt-info-item">
                      <span>Status</span>
                      <strong style={{ color: "#6ee7b7" }}>Active</strong>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {statusTarget && (
        <ConfirmDialog
          title={
            statusTarget.isActive !== false
              ? "Deactivate account?"
              : "Activate account?"
          }
          message={`Are you sure you want to ${
            statusTarget.isActive !== false ? "deactivate" : "activate"
          } ${statusTarget.fullName} (${statusTarget.email})?`}
          confirmLabel={
            statusTarget.isActive !== false ? "Deactivate" : "Activate"
          }
          danger={statusTarget.isActive !== false}
          onConfirm={handleConfirmStatusToggle}
          onCancel={() => setStatusTarget(null)}
        />
      )}
    </div>
  );
}
