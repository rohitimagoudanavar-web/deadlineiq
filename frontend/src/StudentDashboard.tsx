import { useCallback, useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  LayoutDashboard,
  BookOpen,
  CalendarDays,
  BrainCircuit,
  ChartNoAxesCombined,
  Bell,
  User,
  Settings,
  Search,
  Clock3,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  RefreshCw,
  LogOut,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  Target,
  Zap,
  Eye,
  GraduationCap,
  QrCode,
} from "lucide-react";
import {
  API_URL,
  getStoredToken,
  apiFetch,
  formatDateTimeIST,
  formatShortDate,
  getFriendlyError,
  getIndiaTimeContext,
  getInitials,
  getStudentAssignmentQr,
  type AuthUser,
  type NotificationItem,
  type QrCodeData,
} from "./api";
import ProfileSection from "./components/ProfileSection";
import NotificationsPanel from "./components/NotificationsPanel";
import "./Dashboard.css";
import "./Portal.css";

interface StudentAssignment {
  id: number;
  title: string;
  subject: string;
  instructions: string;
  priority: "High" | "Medium" | "Low";
  dueDate: string;
  deadline: string;
  status: "Submitted" | "Not Submitted";
  completed: boolean;
  isOverdue: boolean;
  isDueToday: boolean;
  teacherName: string;
  teacherEmail: string;
  teacherDepartment: string | null;
  markedByName: string | null;
  markedAt: string | null;
  createdAt: string;
  questionPdfName?: string | null;
  qrToken?: string | null;
}

interface StudentDashboardProps {
  user: AuthUser;
  onUserUpdate: (user: AuthUser) => void;
  onLogout: () => void;
}

type NavTab =
  | "Overview"
  | "Assignments"
  | "Calendar"
  | "AI Planner"
  | "AI Analytics"
  | "Notifications"
  | "Profile"
  | "Settings";

const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function StudentDashboard({
  user,
  onUserUpdate,
  onLogout,
}: StudentDashboardProps) {
  const [active, setActive] = useState<NavTab>("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);

  const [assignments, setAssignments] = useState<StudentAssignment[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "All" | "Submitted" | "Not Submitted" | "Overdue"
  >("All");
  const [priorityFilter, setPriorityFilter] = useState<
    "All" | "High" | "Medium" | "Low"
  >("All");
  const [selectedAssignment, setSelectedAssignment] =
    useState<StudentAssignment | null>(null);

  const [qrCodeData, setQrCodeData] = useState<QrCodeData | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [selectedAssignmentQrLoading, setSelectedAssignmentQrLoading] = useState(false);

  // Calendar state
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(getIndiaTimeContext().today);

  // Gemini AI states
  const [aiPlan, setAiPlan] = useState("");
  const [aiPlanModel, setAiPlanModel] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");

  const [aiAnalytics, setAiAnalytics] = useState("");
  const [analyticsModel, setAnalyticsModel] = useState("");
  const [analyticsGeneratedAt, setAnalyticsGeneratedAt] = useState("");
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");

  async function openQuestionPdf(assignmentId: number) {
    const popup = window.open("", "_blank");
    const token = getStoredToken();
    const response = await fetch(
      `${API_URL}/api/student/assignments/${assignmentId}/question-pdf`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    );
    if (!response.ok) {
      popup?.close();
      throw new Error("Unable to open the assignment question PDF.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    if (popup) {
      popup.location.href = url;
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const loadData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError("");
    try {
      const [overviewRes, notifRes] = await Promise.all([
        apiFetch<{ assignments: StudentAssignment[] }>("/api/student/overview"),
        apiFetch<{ notifications: NotificationItem[] }>(
          "/api/student/notifications"
        ),
      ]);
      setAssignments(overviewRes.assignments || []);
      setNotifications(notifRes.notifications || []);
    } catch (err) {
      setError(getFriendlyError(err, "Unable to load your assignments."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        const [overviewRes, notifRes] = await Promise.all([
          apiFetch<{ assignments: StudentAssignment[] }>("/api/student/overview"),
          apiFetch<{ notifications: NotificationItem[] }>(
            "/api/student/notifications"
          ),
        ]);
        if (!mounted) return;
        setAssignments(overviewRes.assignments || []);
        setNotifications(notifRes.notifications || []);
      } catch (err) {
        if (!mounted) return;
        setError(getFriendlyError(err, "Unable to load your assignments."));
      } finally {
        if (mounted) setLoading(false);
      }
    }
    init();
    const onFocus = () => loadData(false);
    window.addEventListener("focus", onFocus);
    return () => {
      mounted = false;
      window.removeEventListener("focus", onFocus);
    };
  }, [loadData]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const stats = useMemo(() => {
    const total = assignments.length;
    const submitted = assignments.filter((a) => a.completed).length;
    const pending = total - submitted;
    const overdue = assignments.filter((a) => a.isOverdue).length;
    const dueToday = assignments.filter((a) => a.isDueToday).length;
    const completionRate = total > 0 ? Math.round((submitted / total) * 100) : 0;
    return { total, submitted, pending, overdue, dueToday, completionRate };
  }, [assignments]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      const matchesSearch =
        !q ||
        `${a.title} ${a.subject} ${a.teacherName}`.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === "All" ||
        (statusFilter === "Submitted" && a.completed) ||
        (statusFilter === "Not Submitted" && !a.completed) ||
        (statusFilter === "Overdue" && a.isOverdue);
      const matchesPriority =
        priorityFilter === "All" || a.priority === priorityFilter;
      return matchesSearch && matchesStatus && matchesPriority;
    });
  }, [assignments, search, statusFilter, priorityFilter]);

  const pendingSorted = useMemo(() => {
    const score = { High: 3, Medium: 2, Low: 1 };
    return assignments
      .filter((a) => !a.completed)
      .sort((a, b) => {
        const diff = a.dueDate.localeCompare(b.dueDate);
        if (diff !== 0) return diff;
        return score[b.priority] - score[a.priority];
      });
  }, [assignments]);

  const completionChartData = [
    { name: "Submitted", value: stats.submitted, color: "#34d399" },
    { name: "Pending", value: Math.max(0, stats.pending - stats.overdue), color: "#fbbf24" },
    { name: "Overdue", value: stats.overdue, color: "#fb7185" },
  ].filter((d) => d.value > 0);

  const priorityChartData = [
    {
      name: "High",
      Pending: assignments.filter((a) => !a.completed && a.priority === "High").length,
      Submitted: assignments.filter((a) => a.completed && a.priority === "High").length,
    },
    {
      name: "Medium",
      Pending: assignments.filter((a) => !a.completed && a.priority === "Medium").length,
      Submitted: assignments.filter((a) => a.completed && a.priority === "Medium").length,
    },
    {
      name: "Low",
      Pending: assignments.filter((a) => !a.completed && a.priority === "Low").length,
      Submitted: assignments.filter((a) => a.completed && a.priority === "Low").length,
    },
  ];

  async function generateStudyPlan() {
    setAiLoading(true);
    setAiError("");
    setAiPlan("");
    try {
      const timeContext = getIndiaTimeContext();
      const data = await apiFetch<{ plan: string; model?: string }>(
        "/api/study-plan",
        {
          method: "POST",
          body: JSON.stringify(timeContext),
        }
      );
      setAiPlan(data.plan);
      setAiPlanModel(data.model || "Google Gemini");
    } catch (err) {
      setAiError(getFriendlyError(err, "Could not generate study plan."));
    } finally {
      setAiLoading(false);
    }
  }

  async function generateAnalytics() {
    setAnalyticsLoading(true);
    setAnalyticsError("");
    setAiAnalytics("");
    try {
      const timeContext = getIndiaTimeContext();
      const data = await apiFetch<{ analysis: string; model?: string }>(
        "/api/analytics",
        {
          method: "POST",
          body: JSON.stringify(timeContext),
        }
      );
      setAiAnalytics(data.analysis);
      setAnalyticsModel(data.model || "Google Gemini");
      setAnalyticsGeneratedAt(
        new Date().toLocaleString("en-IN", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Kolkata",
        })
      );
    } catch (err) {
      setAnalyticsError(
        getFriendlyError(err, "Could not generate AI analytics.")
      );
    } finally {
      setAnalyticsLoading(false);
    }
  }

  async function markNotificationRead(id: number) {
    await apiFetch(`/api/student/notifications/${id}/read`, { method: "PATCH" });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
  }

  async function markAllNotificationsRead() {
    await apiFetch("/api/student/notifications/read-all", { method: "PATCH" });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }

  const navItems: { name: NavTab; icon: typeof LayoutDashboard; badge?: number; tag?: string }[] = [
    { name: "Overview", icon: LayoutDashboard },
    { name: "Assignments", icon: BookOpen },
    { name: "Calendar", icon: CalendarDays },
    { name: "AI Planner", icon: BrainCircuit, tag: "AI" },
    { name: "AI Analytics", icon: ChartNoAxesCombined },
    { name: "Notifications", icon: Bell, badge: unreadCount },
    { name: "Profile", icon: User },
    { name: "Settings", icon: Settings },
  ];

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const selectedDayAssignments = assignments.filter(
    (a) => a.dueDate === selectedDate
  );

  function renderStatusBadge(assignment: StudentAssignment) {
    if (assignment.completed) {
      return (
        <span className="pt-status-pill submitted">
          <CheckCircle2 size={12} /> Submitted
        </span>
      );
    }
    if (assignment.isOverdue) {
      return (
        <span className="pt-status-pill overdue">
          <AlertCircle size={12} /> Overdue
        </span>
      );
    }
    return (
      <span className="pt-status-pill not-submitted">
        <Clock3 size={12} /> Not Submitted
      </span>
    );
  }

  return (
    <div className="di-app">
      <aside className={`di-sidebar ${mobileMenu ? "di-sidebar-open" : ""}`}>
        <div className="di-brand">
          <div className="di-brand-icon">
            <GraduationCap size={23} />
          </div>
          <div>
            <strong>
              DEADLINE<span>IQ</span>
            </strong>
            <small>STUDENT PORTAL</small>
          </div>
          <button
            className="di-close-menu"
            onClick={() => setMobileMenu(false)}
            aria-label="Close menu"
          >
            <X />
          </button>
        </div>

        <div className="di-workspace-label">STUDENT WORKSPACE</div>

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
                {item.tag && <span className="di-new">{item.tag}</span>}
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="pt-badge-count">{item.badge}</span>
                )}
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
              <small>
                {user.usn || "Student"} · {user.branch || "—"} Sem{" "}
                {user.semester || "—"}
              </small>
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
              aria-label="Open menu"
            >
              <Menu />
            </button>
            <div className="di-breadcrumb">
              Student Portal <span>/</span> <strong>{active}</strong>
            </div>
          </div>

          <div className="di-top-actions">
            <div className="di-search">
              <Search size={17} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search assignments..."
              />
            </div>

            <button
              className="di-icon-button"
              onClick={() => loadData(true)}
              title="Refresh assignments & submission status"
              aria-label="Refresh"
            >
              <RefreshCw size={17} className={refreshing ? "pt-spin" : ""} />
            </button>

            <button
              className="di-icon-button"
              onClick={() => setActive("Notifications")}
              aria-label="Notifications"
            >
              <Bell size={18} />
              {unreadCount > 0 && <i />}
            </button>

            <button
              className="di-avatar top-avatar"
              onClick={() => setActive("Profile")}
              title={user.fullName}
              style={{ border: 0 }}
            >
              {getInitials(user.fullName)}
            </button>
          </div>
        </header>

        <div className="di-content">
          {error && (
            <div className="pt-alert error">
              <AlertCircle size={17} /> {error}
            </div>
          )}

          {loading ? (
            <div className="pt-card" style={{ textAlign: "center", padding: 60 }}>
              <RefreshCw size={28} className="pt-spin" color="#a994ff" />
              <p style={{ color: "#98a4bc", marginTop: 12 }}>
                Loading your assignments and status...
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
          ) : active === "Notifications" ? (
            <NotificationsPanel
              notifications={notifications}
              onMarkRead={markNotificationRead}
              onMarkAllRead={markAllNotificationsRead}
            />
          ) : active === "Assignments" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <BookOpen size={14} /> DISTRIBUTED TO YOU
                  </div>
                  <h1>
                    Your <span>assignments.</span>
                  </h1>
                  <p>
                    Official submission status is verified and updated by your
                    teachers. Click Refresh anytime to sync latest updates.
                  </p>
                </div>
                <button
                  className="pt-btn pt-btn-secondary"
                  onClick={() => loadData(true)}
                  disabled={refreshing}
                >
                  <RefreshCw size={16} className={refreshing ? "pt-spin" : ""} />{" "}
                  Sync status
                </button>
              </div>

              <div className="pt-toolbar">
                <div className="pt-tabs">
                  {(
                    ["All", "Not Submitted", "Submitted", "Overdue"] as const
                  ).map((tab) => (
                    <button
                      key={tab}
                      className={`pt-tab ${statusFilter === tab ? "active" : ""}`}
                      onClick={() => setStatusFilter(tab)}
                    >
                      {tab}
                    </button>
                  ))}
                </div>

                <select
                  className="pt-select"
                  style={{ width: "auto", minWidth: 160 }}
                  value={priorityFilter}
                  onChange={(e) =>
                    setPriorityFilter(
                      e.target.value as "All" | "High" | "Medium" | "Low"
                    )
                  }
                >
                  <option value="All">All priorities</option>
                  <option value="High">High priority</option>
                  <option value="Medium">Medium priority</option>
                  <option value="Low">Low priority</option>
                </select>
              </div>

              <div className="pt-card">
                {filteredAssignments.length === 0 ? (
                  <div className="pt-empty">
                    <BookOpen size={32} color="#a994ff" />
                    <strong>No assignments found</strong>
                    <span>
                      {assignments.length === 0
                        ? "Assignments distributed by your teachers will appear here."
                        : "Try changing your search or filters."}
                    </span>
                  </div>
                ) : (
                  <div className="pt-table-wrap">
                    <table className="pt-table">
                      <thead>
                        <tr>
                          <th>Assignment</th>
                          <th>Teacher</th>
                          <th>Deadline</th>
                          <th>Priority</th>
                          <th>Official Status</th>
                          <th>Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAssignments.map((a) => (
                          <tr key={a.id}>
                            <td>
                              <strong style={{ display: "block", color: "#f3f4ff" }}>
                                {a.title}
                              </strong>
                              <small style={{ color: "#8f9bb4" }}>{a.subject}</small>
                            </td>
                            <td>{a.teacherName}</td>
                            <td>{formatShortDate(a.dueDate)}</td>
                            <td>
                              <span
                                className={`di-priority ${a.priority.toLowerCase()}`}
                              >
                                {a.priority}
                              </span>
                            </td>
                            <td>
                              {renderStatusBadge(a)}
                              {a.markedByName && (
                                <small
                                  style={{
                                    display: "block",
                                    color: "#7f8ca6",
                                    fontSize: 10,
                                    marginTop: 5,
                                  }}
                                >
                                  Updated by {a.markedByName}
                                </small>
                              )}
                            </td>
                            <td>
                              <button
                                className="pt-btn pt-btn-secondary pt-btn-sm"
                                onClick={() => setSelectedAssignment(a)}
                              >
                                <Eye size={14} /> View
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
          ) : active === "Calendar" ? (
            <section className="cv-page">
              <div className="cv-heading">
                <div>
                  <div className="cv-kicker">
                    <CalendarDays size={14} /> DEADLINE CALENDAR
                  </div>
                  <h1>
                    Academic <span>calendar.</span>
                  </h1>
                  <p>View every teacher-assigned deadline across the month.</p>
                </div>
              </div>

              <div className="cv-layout">
                <section className="cv-calendar-card">
                  <div className="cv-month-header">
                    <div>
                      <span className="cv-kicker">YOUR SCHEDULE</span>
                      <h2>
                        {MONTH_NAMES[month]} <span>{year}</span>
                      </h2>
                    </div>
                    <div className="cv-month-actions">
                      <button
                        onClick={() =>
                          setCurrentDate(new Date(year, month - 1, 1))
                        }
                        aria-label="Previous month"
                      >
                        <ChevronLeft />
                      </button>
                      <button
                        onClick={() =>
                          setCurrentDate(new Date(year, month + 1, 1))
                        }
                        aria-label="Next month"
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  </div>

                  <div className="cv-week-grid">
                    {WEEK_DAYS.map((d) => (
                      <div className="cv-weekday" key={d}>
                        {d}
                      </div>
                    ))}
                    {Array.from({ length: firstDay }, (_, i) => (
                      <div className="cv-day cv-blank" key={`blank-${i}`} />
                    ))}
                    {Array.from({ length: daysInMonth }, (_, i) => {
                      const day = i + 1;
                      const key = dateKey(new Date(year, month, day));
                      const dayItems = assignments.filter(
                        (a) => a.dueDate === key
                      );
                      const isSelected = selectedDate === key;
                      const isToday = getIndiaTimeContext().today === key;

                      return (
                        <button
                          key={key}
                          className={`cv-day ${isSelected ? "cv-selected" : ""} ${isToday ? "cv-today" : ""}`}
                          onClick={() => setSelectedDate(key)}
                        >
                          <span className="cv-day-number">{day}</span>
                          <span className="cv-dots">
                            {dayItems.slice(0, 3).map((ev) => (
                              <i
                                key={ev.id}
                                className={`cv-dot ${ev.priority.toLowerCase()}`}
                              />
                            ))}
                          </span>
                          {dayItems.length > 0 && (
                            <span className="cv-event-count">
                              {dayItems.length} task
                              {dayItems.length > 1 ? "s" : ""}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <aside className="cv-agenda">
                  <div className="cv-agenda-heading">
                    <span className="cv-kicker">DAILY AGENDA</span>
                    <h2>{formatShortDate(selectedDate)}</h2>
                  </div>

                  <div className="cv-agenda-list">
                    {selectedDayAssignments.length === 0 ? (
                      <div className="cv-no-events">
                        <CalendarDays size={30} />
                        <strong>No deadlines on this date</strong>
                        <span>Enjoy your free day or review upcoming work.</span>
                      </div>
                    ) : (
                      selectedDayAssignments.map((a) => (
                        <div className="cv-event" key={a.id}>
                          <div
                            className={`cv-event-line ${a.priority.toLowerCase()}`}
                          />
                          <div className="cv-event-content">
                            <strong>{a.title}</strong>
                            <span>
                              <Clock3 size={13} /> {a.subject} · {a.teacherName}
                            </span>
                            <div style={{ marginTop: 8 }}>
                              {renderStatusBadge(a)}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </aside>
              </div>
            </section>
          ) : active === "AI Planner" ? (
            <section className="ap-page">
              <div className="ap-heading">
                <div>
                  <div className="cv-kicker">
                    <BrainCircuit size={15} /> POWERED BY GOOGLE GEMINI AI
                  </div>
                  <h1>
                    AI Study <span>Planner.</span>
                  </h1>
                  <p>
                    Generates a personalized study plan from your actual
                    assigned coursework in the database.
                  </p>
                </div>
                <button
                  className="pt-btn pt-btn-primary"
                  onClick={generateStudyPlan}
                  disabled={aiLoading}
                >
                  {aiLoading ? (
                    <RefreshCw size={16} className="pt-spin" />
                  ) : (
                    <Zap size={16} />
                  )}
                  {aiLoading ? "Generating..." : "Generate AI study plan"}
                </button>
              </div>

              <div className="pt-grid-4">
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Pending tasks
                    <div className="pt-icon-box purple">
                      <BookOpen size={18} />
                    </div>
                  </div>
                  <strong>{stats.pending}</strong>
                  <small>Not yet submitted</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Overdue
                    <div className="pt-icon-box red">
                      <AlertCircle size={18} />
                    </div>
                  </div>
                  <strong>{stats.overdue}</strong>
                  <small>Immediate priority</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Due today
                    <div className="pt-icon-box orange">
                      <Clock3 size={18} />
                    </div>
                  </div>
                  <strong>{stats.dueToday}</strong>
                  <small>Focus today</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Submitted
                    <div className="pt-icon-box green">
                      <CheckCircle2 size={18} />
                    </div>
                  </div>
                  <strong>{stats.submitted}</strong>
                  <small>Verified by teachers</small>
                </div>
              </div>

              {aiError && (
                <div className="pt-alert error">
                  <AlertCircle size={17} /> {aiError}
                </div>
              )}

              {aiPlan && (
                <div className="pt-card" style={{ marginBottom: 20 }}>
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">
                        <Sparkles size={13} /> GEMINI GENERATED PLAN
                      </span>
                      <h2>Your personalized study schedule</h2>
                      {aiPlanModel && (
                        <small style={{ color: "#8f9bb4" }}>
                          Model: {aiPlanModel}
                        </small>
                      )}
                    </div>
                  </div>
                  <div className="ai-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {aiPlan}
                    </ReactMarkdown>
                  </div>
                </div>
              )}

              <div className="pt-card">
                <div className="pt-card-head">
                  <div>
                    <span className="cv-kicker">PRIORITY ORDER</span>
                    <h2>Pending assignments</h2>
                    <p>Sorted by nearest deadline and highest priority.</p>
                  </div>
                </div>
                {pendingSorted.length === 0 ? (
                  <div className="pt-empty">
                    <CheckCircle2 size={32} color="#34d399" />
                    <strong>You&apos;re all caught up!</strong>
                    <span>No pending assignments right now.</span>
                  </div>
                ) : (
                  pendingSorted.map((task, idx) => (
                    <div className="ap-task" key={task.id}>
                      <div className="ap-task-number">
                        {String(idx + 1).padStart(2, "0")}
                      </div>
                      <div className="ap-task-details">
                        <strong>{task.title}</strong>
                        <span>
                          {task.subject} · {task.teacherName}
                        </span>
                        <div className="ap-task-meta">
                          <span
                            className={`di-priority ${task.priority.toLowerCase()}`}
                          >
                            {task.priority}
                          </span>
                          <span>Due {formatShortDate(task.dueDate)}</span>
                        </div>
                      </div>
                      {renderStatusBadge(task)}
                    </div>
                  ))
                )}
              </div>
            </section>
          ) : active === "AI Analytics" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <ChartNoAxesCombined size={15} /> ACADEMIC PERFORMANCE
                  </div>
                  <h1>
                    AI <span>Analytics.</span>
                  </h1>
                  <p>
                    Real-time metrics and Gemini AI insights from your actual
                    assignments.
                  </p>
                </div>
                <button
                  className="pt-btn pt-btn-primary"
                  onClick={generateAnalytics}
                  disabled={analyticsLoading}
                >
                  {analyticsLoading ? (
                    <RefreshCw size={16} className="pt-spin" />
                  ) : (
                    <BrainCircuit size={16} />
                  )}
                  {analyticsLoading
                    ? "Analyzing..."
                    : "Generate AI analytics"}
                </button>
              </div>

              <div className="pt-grid-2" style={{ marginBottom: 20 }}>
                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">STATUS BREAKDOWN</span>
                      <h2>Submission progress</h2>
                    </div>
                  </div>
                  <div className="pt-chart-box">
                    {completionChartData.length === 0 ? (
                      <div className="pt-empty">
                        <span>No assignment data yet</span>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={completionChartData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={55}
                            outerRadius={88}
                            paddingAngle={4}
                          >
                            {completionChartData.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              background: "#12192b",
                              border: "1px solid #334155",
                              borderRadius: 10,
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">PRIORITY DISTRIBUTION</span>
                      <h2>Workload by priority</h2>
                    </div>
                  </div>
                  <div className="pt-chart-box">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={priorityChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="name" stroke="#94a3b8" />
                        <YAxis allowDecimals={false} stroke="#94a3b8" />
                        <Tooltip
                          contentStyle={{
                            background: "#12192b",
                            border: "1px solid #334155",
                            borderRadius: 10,
                          }}
                        />
                        <Bar dataKey="Submitted" fill="#34d399" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="Pending" fill="#a78bfa" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {analyticsError && (
                <div className="pt-alert error">
                  <AlertCircle size={17} /> {analyticsError}
                </div>
              )}

              {aiAnalytics && (
                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">
                        <Sparkles size={13} /> GEMINI AI INSIGHTS
                      </span>
                      <h2>Academic performance analysis</h2>
                      <small style={{ color: "#8f9bb4" }}>
                        {analyticsModel}
                        {analyticsGeneratedAt
                          ? ` · Generated ${analyticsGeneratedAt} IST`
                          : ""}
                      </small>
                    </div>
                  </div>
                  <div className="ai-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {aiAnalytics}
                    </ReactMarkdown>
                  </div>
                </div>
              )}
            </section>
          ) : (
            /* OVERVIEW */
            <>
              <section className="di-welcome">
                <div>
                  <div className="di-eyebrow">
                    <span className="di-live-dot" /> WELCOME BACK,{" "}
                    {user.fullName.toUpperCase()}
                  </div>
                  <h1>
                    Stay ahead.
                    <br />
                    <span>Own your deadlines.</span>
                  </h1>
                  <p>
                    {user.usn ? `${user.usn} · ` : ""}
                    {user.branch || "Student"} · Semester {user.semester || "—"}
                    {" · "}Official submission statuses are updated by your teachers.
                  </p>
                </div>

                <div className="di-date-card">
                  <CalendarDays size={19} />
                  <div>
                    <small>TODAY</small>
                    <strong>
                      {new Date().toLocaleDateString("en-IN", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      })}
                    </strong>
                  </div>
                </div>
              </section>

              <div className="pt-grid-4">
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Total assignments
                    <div className="pt-icon-box purple">
                      <BookOpen size={18} />
                    </div>
                  </div>
                  <strong>{stats.total}</strong>
                  <small>Distributed to your account</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Submitted
                    <div className="pt-icon-box green">
                      <CheckCircle2 size={18} />
                    </div>
                  </div>
                  <strong>{stats.submitted}</strong>
                  <small>Verified by teachers</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Pending / Overdue
                    <div className="pt-icon-box orange">
                      <Clock3 size={18} />
                    </div>
                  </div>
                  <strong>
                    {stats.pending}
                    {stats.overdue > 0 && (
                      <span style={{ fontSize: 14, color: "#fda4af" }}>
                        {" "}
                        ({stats.overdue} overdue)
                      </span>
                    )}
                  </strong>
                  <small>Awaiting submission</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Completion rate
                    <div className="pt-icon-box blue">
                      <Target size={18} />
                    </div>
                  </div>
                  <strong>{stats.completionRate}%</strong>
                  <small>Overall academic progress</small>
                </div>
              </div>

              <div className="pt-grid-2">
                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">UPCOMING DEADLINES</span>
                      <h2>Next assignments</h2>
                    </div>
                    <button
                      className="pt-btn pt-btn-secondary pt-btn-sm"
                      onClick={() => setActive("Assignments")}
                    >
                      View all
                    </button>
                  </div>

                  {pendingSorted.length === 0 ? (
                    <div className="pt-empty">
                      <CheckCircle2 size={30} color="#34d399" />
                      <strong>No pending assignments</strong>
                      <span>
                        {assignments.length === 0
                          ? "When a teacher distributes an assignment to your branch/semester or USN, it will appear here."
                          : "Great job! All your assignments are verified as submitted."}
                      </span>
                    </div>
                  ) : (
                    pendingSorted.slice(0, 5).map((a) => (
                      <div className="ap-task" key={a.id}>
                        <div className="ap-task-details">
                          <strong>{a.title}</strong>
                          <span>
                            {a.subject} · {a.teacherName}
                          </span>
                          <div className="ap-task-meta">
                            <span>Due {formatShortDate(a.dueDate)}</span>
                            <span
                              className={`di-priority ${a.priority.toLowerCase()}`}
                            >
                              {a.priority}
                            </span>
                          </div>
                        </div>
                        {renderStatusBadge(a)}
                      </div>
                    ))
                  )}
                </div>

                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">YOUR PROFILE SUMMARY</span>
                      <h2>Student details</h2>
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
                      <span>USN</span>
                      <strong>{user.usn || "—"}</strong>
                    </div>
                    <div className="pt-info-item">
                      <span>Branch</span>
                      <strong>{user.branch || "—"}</strong>
                    </div>
                    <div className="pt-info-item">
                      <span>Semester</span>
                      <strong>
                        {user.semester ? `Semester ${user.semester}` : "—"}
                      </strong>
                    </div>
                  </div>

                  <button
                    className="pt-btn pt-btn-primary"
                    style={{ width: "100%", marginTop: 18 }}
                    onClick={() => setActive("AI Planner")}
                  >
                    <Sparkles size={16} /> Open Gemini AI Study Planner
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {selectedAssignment && (
        <div
          className="pt-modal-backdrop"
          onClick={() => setSelectedAssignment(null)}
        >
          <div className="pt-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pt-card-head" style={{ marginBottom: 14 }}>
              <div>
                <span className="cv-kicker">ASSIGNMENT DETAILS</span>
                <h2>{selectedAssignment.title}</h2>
                <p>{selectedAssignment.subject}</p>
              </div>
              <button
                onClick={() => setSelectedAssignment(null)}
                style={{
                  background: "transparent",
                  border: 0,
                  color: "#9aa5be",
                  cursor: "pointer",
                }}
              >
                <X />
              </button>
            </div>

            <div className="pt-info-grid" style={{ marginBottom: 16 }}>
              <div className="pt-info-item">
                <span>Deadline</span>
                <strong>{formatShortDate(selectedAssignment.dueDate)}</strong>
              </div>
              <div className="pt-info-item">
                <span>Priority</span>
                <strong>{selectedAssignment.priority}</strong>
              </div>
              <div className="pt-info-item">
                <span>Teacher</span>
                <strong>{selectedAssignment.teacherName}</strong>
              </div>
              <div className="pt-info-item">
                <span>Official Status</span>
                <strong>{selectedAssignment.status}</strong>
              </div>
            </div>

            <div className="pt-info-item" style={{ marginBottom: 14 }}>
              <span>Instructions</span>
              <p
                style={{
                  margin: "6px 0 0",
                  color: "#dce3f4",
                  fontSize: 13,
                  lineHeight: 1.7,
                  whiteSpace: "pre-wrap",
                }}
              >
                {selectedAssignment.instructions ||
                  "No extra instructions provided by the teacher."}
              </p>
            </div>

            {selectedAssignment.questionPdfName && (
              <button
                type="button"
                className="pt-btn pt-btn-secondary"
                style={{ marginBottom: 14 }}
                onClick={() => {
                  openQuestionPdf(selectedAssignment.id).catch((err) =>
                    setError(getFriendlyError(err, "Unable to open question PDF."))
                  );
                }}
              >
                <Eye size={16} /> View questions PDF:{" "}
                {selectedAssignment.questionPdfName}
              </button>
            )}

            {selectedAssignment.qrToken && (
              <button
                type="button"
                className="pt-btn pt-btn-secondary"
                style={{ marginBottom: 14 }}
                onClick={() => {
                  setSelectedAssignmentQrLoading(true);
                  getStudentAssignmentQr(selectedAssignment.id)
                    .then((data) => {
                      setQrCodeData(data);
                      setShowQrModal(true);
                    })
                    .catch((err) => setError(getFriendlyError(err, "Unable to load QR code.")))
                    .finally(() => setSelectedAssignmentQrLoading(false));
                }}
              >
                <QrCode size={16} /> Show My QR Code
              </button>
            )}

            {selectedAssignment.markedByName && (
              <div className="pt-alert info" style={{ marginBottom: 0 }}>
                <CheckCircle2 size={16} /> Marked as{" "}
                <strong>{selectedAssignment.status}</strong> by{" "}
                {selectedAssignment.markedByName} on{" "}
                {formatDateTimeIST(selectedAssignment.markedAt)}.
              </div>
            )}

            <div className="pt-modal-actions">
              <button
                className="pt-btn pt-btn-secondary"
                onClick={() => setSelectedAssignment(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showQrModal && qrCodeData && (
        <div
          className="pt-modal-backdrop"
          onClick={() => setShowQrModal(false)}
        >
          <div className="pt-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pt-card-head" style={{ marginBottom: 14 }}>
              <div>
                <span className="cv-kicker">YOUR QR CODE</span>
                <h2>{selectedAssignment?.title}</h2>
                <p>Show this QR to your teacher for submission.</p>
              </div>
              <button
                onClick={() => setShowQrModal(false)}
                style={{ background: "transparent", border: 0, color: "#9aa5be", cursor: "pointer" }}
              >
                <X />
              </button>
            </div>
            <div style={{ textAlign: "center", padding: 20 }}>
              <img src={qrCodeData.qrDataUrl} alt="QR Code" style={{ width: 200, height: 200 }} />
              <p style={{ marginTop: 12, color: "#8f9bb4", wordBreak: "break-all" }}>Token: {qrCodeData.qrToken}</p>
            </div>
            <div className="pt-modal-actions">
              <button className="pt-btn pt-btn-secondary" onClick={() => setShowQrModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
