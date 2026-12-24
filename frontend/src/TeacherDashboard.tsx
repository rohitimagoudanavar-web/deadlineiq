import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
  FilePlus2,
  ClipboardList,
  CheckSquare,
  Users,
  ChartNoAxesCombined,
  Bell,
  User,
  Settings,
  LogOut,
  Menu,
  X,
  Search,
  RefreshCw,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Pencil,
  Trash2,
  Send,
  BookOpen,
  Clock3,
  QrCode,
} from "lucide-react";
import {
  BRANCH_OPTIONS,
  SEMESTER_OPTIONS,
  apiFetch,
  formatDateTimeIST,
  formatShortDate,
  getFriendlyError,
  getInitials,
  getAssignmentReport,
  downloadAssignmentReportPdf,
  resolveQrToken,
  scanQrCode,
  type AuthUser,
  type NotificationItem,
} from "./api";
import ProfileSection from "./components/ProfileSection";
import NotificationsPanel from "./components/NotificationsPanel";
import ConfirmDialog from "./components/ConfirmDialog";
import QrScanner from "./components/QrScanner";
import "./Dashboard.css";
import "./Portal.css";

interface TeacherAssignment {
  id: number;
  title: string;
  subject: string;
  instructions: string;
  priority: "Low" | "Medium" | "High";
  deadline: string;
  targetType: "branch_semester" | "usn_list";
  targetBranch: string | null;
  targetSemester: number | null;
  totalRecipients: number;
  submittedCount: number;
  pendingCount: number;
  submissionRate: number;
  isOverdue: boolean;
  createdAt: string;
  totalMarks?: number;
  questionPdfName?: string | null;
  questionPdfSize?: number | null;
}

interface RecipientRecord {
  id: number;
  studentId: number;
  fullName: string;
  usn: string | null;
  email: string;
  branch: string | null;
  semester: number | null;
  status: "Submitted" | "Not Submitted";
  markedByName: string | null;
  markedAt: string | null;
}

interface UsnValidationResult {
  validStudents: AuthUser[];
  duplicateUsns: string[];
  invalidUsns: string[];
  unknownUsns: string[];
  inactiveUsns: string[];
}

interface TeacherDashboardProps {
  user: AuthUser;
  onUserUpdate: (user: AuthUser) => void;
  onLogout: () => void;
}

type NavTab =
  | "Overview"
  | "Create Assignment"
  | "Manage Assignments"
  | "Student Submissions"
  | "Students"
  | "Analytics"
  | "Notifications"
  | "QR Scan"
  | "Report"
  | "Profile"
  | "Settings";

export default function TeacherDashboard({
  user,
  onUserUpdate,
  onLogout,
}: TeacherDashboardProps) {
  const [active, setActive] = useState<NavTab>("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);

  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [students, setStudents] = useState<AuthUser[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  // Create Assignment form
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [instructions, setInstructions] = useState("");
  const [priority, setPriority] = useState<"Low" | "Medium" | "High">("Medium");
  const [deadline, setDeadline] = useState("");
  const [createTotalMarks, setCreateTotalMarks] = useState("100");
  const [targetType, setTargetType] = useState<"branch_semester" | "usn_list">(
    "branch_semester"
  );
  const [targetBranch, setTargetBranch] = useState("CSE");
  const [targetSemester, setTargetSemester] = useState("1");
  const [branchPreview, setBranchPreview] = useState<AuthUser[] | null>(null);
  const [usnRawText, setUsnRawText] = useState("");
  const [usnValidation, setUsnValidation] =
    useState<UsnValidationResult | null>(null);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState("");
  const [questionPdf, setQuestionPdf] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const questionPdfInputRef = useRef<HTMLInputElement>(null);

  // Edit / Delete modals
  const [editing, setEditing] = useState<TeacherAssignment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TeacherAssignment | null>(
    null
  );

  // Submissions manager
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<
    number | null
  >(null);
  const [selectedDetail, setSelectedDetail] =
    useState<TeacherAssignment | null>(null);
  const [recipients, setRecipients] = useState<RecipientRecord[]>([]);
  const [recipientsLoading, setRecipientsLoading] = useState(false);
  const [subFilter, setSubFilter] = useState<
    "All" | "Submitted" | "Not Submitted"
  >("All");
  const [subSearch, setSubSearch] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);

  // Students directory filters
  const [stuBranch, setStuBranch] = useState("All");
  const [stuSem, setStuSem] = useState("All");
  const [stuSearch, setStuSearch] = useState("");

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(""), 3500);
  }

  // Pick up a QR token opened from a /scan?token=... link.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("deadlineiq_pending_scan");
      if (!raw) return;
      localStorage.removeItem("deadlineiq_pending_scan");
      const pending = JSON.parse(raw) as {
        token?: string;
        assignmentId?: number | null;
      };
      if (pending?.token) {
        setActive("QR Scan");
        setQrTokenInput(String(pending.token));
        if (pending.assignmentId) {
          setSelectedAssignmentId(Number(pending.assignmentId));
        }
        showToast(
          "Scanned QR loaded. Enter marks and click Verify QR & Save Marks."
        );
      }
    } catch {
      // ignore invalid pending scan data
    }
  }, []);

  const loadAll = useCallback(async () => {
    setError("");
    try {
      const [aRes, sRes, nRes] = await Promise.all([
        apiFetch<{ assignments: TeacherAssignment[] }>("/api/teacher/assignments"),
        apiFetch<{ students: AuthUser[] }>("/api/teacher/students"),
        apiFetch<{ notifications: NotificationItem[] }>(
          "/api/teacher/notifications"
        ),
      ]);
      const list = aRes.assignments || [];
      setAssignments(list);
      setStudents(sRes.students || []);
      setNotifications(nRes.notifications || []);
      setSelectedAssignmentId((prev) => prev ?? list[0]?.id ?? null);
    } catch (err) {
      setError(getFriendlyError(err, "Unable to load teacher portal data."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        const [aRes, sRes, nRes] = await Promise.all([
          apiFetch<{ assignments: TeacherAssignment[] }>("/api/teacher/assignments"),
          apiFetch<{ students: AuthUser[] }>("/api/teacher/students"),
          apiFetch<{ notifications: NotificationItem[] }>(
            "/api/teacher/notifications"
          ),
        ]);
        if (!mounted) return;
        const list = aRes.assignments || [];
        setAssignments(list);
        setStudents(sRes.students || []);
        setNotifications(nRes.notifications || []);
        setSelectedAssignmentId((prev) => prev ?? list[0]?.id ?? null);
      } catch (err) {
        if (!mounted) return;
        setError(getFriendlyError(err, "Unable to load teacher portal data."));
      } finally {
        if (mounted) setLoading(false);
      }
    }
    init();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (active !== "Student Submissions" || !selectedAssignmentId) return;
    let mounted = true;
    async function fetchDetail() {
      try {
        const data = await apiFetch<{
          assignment: TeacherAssignment;
          recipients: RecipientRecord[];
        }>(`/api/teacher/assignments/${selectedAssignmentId}`);
        if (!mounted) return;
        setSelectedDetail(data.assignment);
        setRecipients(data.recipients || []);
        setSelectedStudentIds([]);
      } catch (err) {
        if (!mounted) return;
        setError(getFriendlyError(err, "Unable to load assignment recipients."));
      } finally {
        if (mounted) setRecipientsLoading(false);
      }
    }
    fetchDetail();
    return () => {
      mounted = false;
    };
  }, [active, selectedAssignmentId]);

  const stats = useMemo(() => {
    const totalAssignments = assignments.length;
    const totalRecipients = assignments.reduce(
      (s, a) => s + a.totalRecipients,
      0
    );
    const submittedCount = assignments.reduce(
      (s, a) => s + a.submittedCount,
      0
    );
    const pendingCount = assignments.reduce((s, a) => s + a.pendingCount, 0);
    const overdueCount = assignments.filter(
      (a) => a.isOverdue && a.pendingCount > 0
    ).length;
    const completionRate =
      totalRecipients > 0
        ? Math.round((submittedCount / totalRecipients) * 100)
        : 0;
    return {
      totalAssignments,
      totalRecipients,
      submittedCount,
      pendingCount,
      overdueCount,
      completionRate,
    };
  }, [assignments]);

  async function handlePreviewBranch() {
    setCreateError("");
    try {
      const data = await apiFetch<{ students: AuthUser[] }>(
        "/api/teacher/assignments/preview-branch",
        {
          method: "POST",
          body: JSON.stringify({
            branch: targetBranch,
            semester: Number(targetSemester),
          }),
        }
      );
      setBranchPreview(data.students || []);
    } catch (err) {
      setCreateError(getFriendlyError(err, "Unable to preview students."));
    }
  }

  async function handleFileUpload(file: File) {
    setCreateError("");
    const formData = new FormData();
    formData.append("file", file);
    try {
      const data = await apiFetch<UsnValidationResult>(
        "/api/teacher/assignments/parse-usns",
        {
          method: "POST",
          body: formData,
        }
      );
      setUsnValidation(data);
    } catch (err) {
      setCreateError(getFriendlyError(err, "Unable to parse USN file."));
    }
  }

  async function handleValidateRawUsns() {
    setCreateError("");
    try {
      const data = await apiFetch<UsnValidationResult>(
        "/api/teacher/assignments/parse-usns",
        {
          method: "POST",
          body: JSON.stringify({ rawText: usnRawText }),
        }
      );
      setUsnValidation(data);
    } catch (err) {
      setCreateError(getFriendlyError(err, "Unable to validate USNs."));
    }
  }

  async function handleCreateAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError("");

    if (!title.trim() || !subject.trim() || !deadline) {
      setCreateError("Please fill in title, subject, and deadline.");
      return;
    }

    if (
      targetType === "usn_list" &&
      (!usnValidation || usnValidation.validStudents.length === 0)
    ) {
      setCreateError(
        "Please upload a CSV/Excel file or validate USNs first so there is at least one valid recipient."
      );
      return;
    }

    setCreateLoading(true);
    try {
      const payload =
        targetType === "branch_semester"
          ? {
              title: title.trim(),
              subject: subject.trim(),
              instructions: instructions.trim(),
              priority,
              deadline,
              totalMarks: Number(createTotalMarks) || 100,
              targetType,
              targetBranch,
              targetSemester: Number(targetSemester),
            }
          : {
              title: title.trim(),
              subject: subject.trim(),
              instructions: instructions.trim(),
              priority,
              deadline,
              totalMarks: Number(createTotalMarks) || 100,
              targetType,
              usnList: usnValidation!.validStudents
                .map((s) => s.usn)
                .filter(Boolean),
            };

      const data = await apiFetch<{
        message: string;
        assignment: TeacherAssignment;
      }>("/api/teacher/assignments", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (questionPdf) {
        const pdfForm = new FormData();
        pdfForm.append("questionPdf", questionPdf);
        await apiFetch(
          `/api/teacher/assignments/${data.assignment.id}/question-pdf`,
          {
            method: "POST",
            body: pdfForm,
          }
        );
      }

      setTitle("");
      setSubject("");
      setInstructions("");
      setDeadline("");
      setCreateTotalMarks("100");
      setPriority("Medium");
      setQuestionPdf(null);
      setBranchPreview(null);
      setUsnRawText("");
      setUsnValidation(null);
      showToast(data.message);
      await loadAll();
      setSelectedAssignmentId(data.assignment.id);
      setActive("Manage Assignments");
    } catch (err) {
      setCreateError(getFriendlyError(err, "Unable to publish assignment."));
    } finally {
      setCreateLoading(false);
    }
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(`/api/teacher/assignments/${editing.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editing.title,
          subject: editing.subject,
          instructions: editing.instructions,
          priority: editing.priority,
          deadline: editing.deadline,
        }),
      });
      setEditing(null);
      showToast("Assignment updated successfully.");
      loadAll();
    } catch (err) {
      setError(getFriendlyError(err, "Unable to update assignment."));
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/teacher/assignments/${deleteTarget.id}`, {
        method: "DELETE",
      });
      setDeleteTarget(null);
      showToast("Assignment deleted.");
      if (selectedAssignmentId === deleteTarget.id) {
        setSelectedAssignmentId(null);
        setSelectedDetail(null);
        setRecipients([]);
      }
      loadAll();
    } catch (err) {
      setError(getFriendlyError(err, "Unable to delete assignment."));
    }
  }

  async function handleToggleSubmission(recipient: RecipientRecord) {
    if (!selectedAssignmentId) return;
    const nextStatus =
      recipient.status === "Submitted" ? "Not Submitted" : "Submitted";

    try {
      const data = await apiFetch<{
        assignment: TeacherAssignment;
        recipient: {
          studentId: number;
          status: "Submitted" | "Not Submitted";
          markedByName: string;
          markedAt: string;
        };
      }>(
        `/api/teacher/assignments/${selectedAssignmentId}/recipients/${recipient.studentId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        }
      );

      setRecipients((prev) =>
        prev.map((r) =>
          r.studentId === recipient.studentId
            ? {
                ...r,
                status: data.recipient.status,
                markedByName: data.recipient.markedByName,
                markedAt: data.recipient.markedAt,
              }
            : r
        )
      );
      setSelectedDetail(data.assignment);
      setAssignments((prev) =>
        prev.map((a) => (a.id === data.assignment.id ? data.assignment : a))
      );
      showToast(`${recipient.fullName} marked as ${nextStatus}.`);
    } catch (err) {
      setError(getFriendlyError(err, "Unable to update submission status."));
    }
  }

  async function handleBulkMark(status: "Submitted" | "Not Submitted") {
    if (!selectedAssignmentId || selectedStudentIds.length === 0) return;
    try {
      const data = await apiFetch<{
        message: string;
        markedByName: string;
        markedAt: string;
        assignment: TeacherAssignment;
      }>(`/api/teacher/assignments/${selectedAssignmentId}/recipients/bulk`, {
        method: "PATCH",
        body: JSON.stringify({ studentIds: selectedStudentIds, status }),
      });

      setRecipients((prev) =>
        prev.map((r) =>
          selectedStudentIds.includes(r.studentId)
            ? {
                ...r,
                status,
                markedByName: data.markedByName,
                markedAt: data.markedAt,
              }
            : r
        )
      );
      setSelectedDetail(data.assignment);
      setAssignments((prev) =>
        prev.map((a) => (a.id === data.assignment.id ? data.assignment : a))
      );
      setSelectedStudentIds([]);
      showToast(data.message);
    } catch (err) {
      setError(getFriendlyError(err, "Unable to bulk update submissions."));
    }
  }

  async function markNotificationRead(id: number) {
    await apiFetch(`/api/teacher/notifications/${id}/read`, { method: "PATCH" });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
  }

  async function markAllNotificationsRead() {
    await apiFetch("/api/teacher/notifications/read-all", { method: "PATCH" });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }

  const filteredRecipients = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return recipients.filter((r) => {
      const matchesStatus = subFilter === "All" || r.status === subFilter;
      const matchesSearch =
        !q ||
        `${r.fullName} ${r.usn || ""} ${r.email}`.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [recipients, subFilter, subSearch]);

  const filteredStudents = useMemo(() => {
    const q = stuSearch.trim().toLowerCase();
    return students.filter((s) => {
      const matchesBranch = stuBranch === "All" || s.branch === stuBranch;
      const matchesSem =
        stuSem === "All" || String(s.semester) === stuSem;
      const matchesSearch =
        !q ||
        `${s.fullName} ${s.usn || ""} ${s.email}`.toLowerCase().includes(q);
      return matchesBranch && matchesSem && matchesSearch;
    });
  }, [students, stuBranch, stuSem, stuSearch]);

  const [qrScanResult, setQrScanResult] = useState<{
    success: boolean;
    message: string;
    student: { studentId: number; fullName: string; usn: string | null };
    marks?: { obtained: number | null; total: number | null; percentage: number | null };
  } | null>(null);
  const [qrScanLoading, setQrScanLoading] = useState(false);
  const [qrTokenInput, setQrTokenInput] = useState("");
  const [marksObtainedInput, setMarksObtainedInput] = useState("");
  const [totalMarksInput, setTotalMarksInput] = useState("");

  const [report, setReport] = useState<any>(null);
  const [reportLoading, setReportLoading] = useState(false);

  async function handleQrDecoded(text: string) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return;

    let token = trimmed;
    let scannedAssignmentId: number | null = null;
    try {
      if (/^https?:\/\//i.test(trimmed)) {
        const url = new URL(trimmed);
        token = (url.searchParams.get("token") || trimmed).trim();
        const aid = Number(url.searchParams.get("assignmentId"));
        if (Number.isFinite(aid) && aid > 0) scannedAssignmentId = aid;
      } else if (trimmed.includes("token=")) {
        const params = new URLSearchParams(trimmed.split("?")[1] || trimmed);
        token = (params.get("token") || trimmed).trim();
        const aid = Number(params.get("assignmentId"));
        if (Number.isFinite(aid) && aid > 0) scannedAssignmentId = aid;
      }
    } catch {
      token = trimmed;
    }

    if (!token) {
      setError("That QR code did not contain a valid token.");
      return;
    }

    setQrTokenInput(token);
    setQrScanResult(null);

    if (scannedAssignmentId) {
      const match = assignments.find((a) => a.id === scannedAssignmentId);
      if (match) {
        setSelectedAssignmentId(match.id);
        setTotalMarksInput(String(match.totalMarks ?? 100));
        setMarksObtainedInput("");
        showToast(`${match.title} selected. Enter marks and save.`);
      } else {
        setError(
          "This QR belongs to an assignment not available in this teacher account."
        );
      }
    } else {
      try {
        const resolved = await resolveQrToken(token);
        const match = assignments.find((a) => a.id === resolved.assignmentId);
        if (match) {
          setSelectedAssignmentId(match.id);
          setTotalMarksInput(String(resolved.totalMarks || match.totalMarks || 100));
          setMarksObtainedInput("");
          showToast(`${resolved.assignmentTitle} selected. Enter marks and save.`);
        } else {
          setError("This QR belongs to an assignment unavailable in this account.");
        }
      } catch (err) {
        setError(getFriendlyError(err, "Unable to resolve this QR code."));
      }
    }
  }

  function extractQrTokenAndAssignmentId(text: string): {
    token: string;
    assignmentId: number | null;
  } {
    const trimmed = String(text || "").trim();
    if (!trimmed) return { token: "", assignmentId: null };

    let token = trimmed;
    let assignmentId: number | null = null;
    try {
      if (/^https?:\/\//i.test(trimmed)) {
        const url = new URL(trimmed);
        token = (url.searchParams.get("token") || "").trim();
        const aid = Number(url.searchParams.get("assignmentId"));
        if (Number.isFinite(aid) && aid > 0) assignmentId = aid;
      } else if (trimmed.includes("token=")) {
        const params = new URLSearchParams(trimmed.split("?")[1] || trimmed);
        token = (params.get("token") || "").trim();
        const aid = Number(params.get("assignmentId"));
        if (Number.isFinite(aid) && aid > 0) assignmentId = aid;
      }
    } catch {
      token = trimmed;
    }
    return { token, assignmentId };
  }

  async function resolveManualQrInput(text: string) {
    const { token, assignmentId } = extractQrTokenAndAssignmentId(text);
    if (!token) return;

    if (assignmentId) {
      const match = assignments.find((a) => a.id === assignmentId);
      if (match) {
        setSelectedAssignmentId(match.id);
        setTotalMarksInput(String(match.totalMarks ?? 100));
        showToast(`${match.title} selected from QR.`);
        return;
      }
    }

    try {
      const resolved = await resolveQrToken(token);
      const match = assignments.find((a) => a.id === resolved.assignmentId);
      if (match) {
        setSelectedAssignmentId(match.id);
        setTotalMarksInput(String(resolved.totalMarks || match.totalMarks || 100));
        showToast(`${resolved.assignmentTitle} selected. Enter marks and save.`);
      }
    } catch (err) {
      setError(getFriendlyError(err, "Unable to resolve this QR code."));
    }
  }

  // Load report when assignment changes and Report tab is active
  useEffect(() => {
    if (active === "Report" && selectedAssignmentId) {
      setReportLoading(true);
      getAssignmentReport(selectedAssignmentId)
        .then((data) => {
          setReport(data);
        })
        .catch((err) => {
          console.error("Report load failed:", err.message || err);
          setReport(null);
        })
        .finally(() => setReportLoading(false));
    }
  }, [selectedAssignmentId, active, getAssignmentReport]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const navItems: { name: NavTab; icon: typeof LayoutDashboard; badge?: number }[] = [
    { name: "Overview", icon: LayoutDashboard },
    { name: "Create Assignment", icon: FilePlus2 },
    { name: "Manage Assignments", icon: ClipboardList },
    { name: "Student Submissions", icon: CheckSquare },
    { name: "Students", icon: Users },
    { name: "Analytics", icon: ChartNoAxesCombined },
    { name: "Notifications", icon: Bell, badge: unreadCount },
    { name: "QR Scan", icon: QrCode },
    { name: "Report", icon: ChartNoAxesCombined },
    { name: "Profile", icon: User },
    { name: "Settings", icon: Settings },
  ];

  const submissionPie = [
    { name: "Submitted", value: stats.submittedCount, color: "#34d399" },
    { name: "Not Submitted", value: stats.pendingCount, color: "#fbbf24" },
  ].filter((d) => d.value > 0);

  return (
    <div className="di-app">
      <aside className={`di-sidebar ${mobileMenu ? "di-sidebar-open" : ""}`}>
        <div className="di-brand">
          <div className="di-brand-icon">
            <BookOpen size={23} />
          </div>
          <div>
            <strong>
              DEADLINE<span>IQ</span>
            </strong>
            <small>TEACHER PORTAL</small>
          </div>
          <button
            className="di-close-menu"
            onClick={() => setMobileMenu(false)}
          >
            <X />
          </button>
        </div>

        <div className="di-workspace-label">FACULTY WORKSPACE</div>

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
              <small>Teacher · {user.branch || "Faculty"}</small>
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
              Teacher Portal <span>/</span> <strong>{active}</strong>
            </div>
          </div>

          <div className="di-top-actions">
            <button
              className="pt-btn pt-btn-primary pt-btn-sm"
              onClick={() => setActive("Create Assignment")}
            >
              <FilePlus2 size={15} /> New Assignment
            </button>
            <button
              className="di-icon-button"
              onClick={() => loadAll()}
              title="Refresh"
            >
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
                Loading teacher workspace...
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
          ) : active === "QR Scan" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker"><QrCode size={14} /> QR SUBMISSION SCANNER</div>
                  <h1>Scan <span>Student QR.</span></h1>
                  <p>Scan the student's QR code or enter the token manually to verify submission and add marks.</p>
                </div>
              </div>

              <div className="pt-card" style={{ marginBottom: 20 }}>
                <div className="pt-field" style={{ marginBottom: 16 }}>
                  <label>Select Assignment</label>
                  <select
                    className="pt-select"
                    value={selectedAssignmentId ?? ""}
                    onChange={(e) => {
                      const assignmentId = Number(e.target.value) || null;
                      setSelectedAssignmentId(assignmentId);
                      const assignment = assignments.find((item) => item.id === assignmentId);
                      setTotalMarksInput(
                        assignment ? String(assignment.totalMarks ?? 100) : ""
                      );
                    }}
                  >
                    {assignments.length === 0 && (
                      <option value="">No assignments yet</option>
                    )}
                    {assignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.subject}) — {a.totalRecipients} student(s)
                      </option>
                    ))}
                  </select>
                </div>

                <QrScanner onDecoded={handleQrDecoded} />

                <div className="pt-grid-2">
                  <div className="pt-field">
                    <label>QR Token (auto-filled after scan)</label>
                    <input
                      className="pt-input"
                      placeholder="Scan QR or paste token here..."
                      value={qrTokenInput}
                      onChange={(e) => setQrTokenInput(e.target.value)}
                      onBlur={() => {
                        void resolveManualQrInput(qrTokenInput);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void resolveManualQrInput(qrTokenInput);
                        }
                      }}
                    />
                  </div>
                  <div className="pt-field">
                    <label>Marks Obtained</label>
                    <input
                      className="pt-input"
                      type="number"
                      min={0}
                      placeholder="e.g. 85"
                      value={marksObtainedInput}
                      onChange={(e) => setMarksObtainedInput(e.target.value)}
                    />
                  </div>
                  <div className="pt-field">
                    <label>Total Marks</label>
                    <input
                      className="pt-input"
                      type="number"
                      min={1}
                      placeholder="e.g. 100 (defaults to 100)"
                      value={totalMarksInput}
                      readOnly
                    />
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                  <button
                    className="pt-btn pt-btn-primary"
                    onClick={() => {
                      if (!selectedAssignmentId) {
                        setError("Please select an assignment first.");
                        return;
                      }
                      const token = qrTokenInput.trim();
                      if (!token) {
                        setError("Please scan a QR code or paste the token.");
                        return;
                      }
                      setError("");
                      setQrScanLoading(true);
                      scanQrCode(
                        selectedAssignmentId,
                        token,
                        marksObtainedInput !== ""
                          ? Number(marksObtainedInput)
                          : undefined,
                        totalMarksInput !== ""
                          ? Number(totalMarksInput)
                          : undefined
                      )
                        .then((res) => {
                          setQrScanResult(res);
                          setQrTokenInput("");
                          setMarksObtainedInput("");
                          setTotalMarksInput("");
                          loadAll();
                        })
                        .catch((err) => setError(getFriendlyError(err, "QR scan failed.")))
                        .finally(() => setQrScanLoading(false));
                    }}
                    disabled={qrScanLoading}
                  >
                    {qrScanLoading ? "Verifying..." : "Verify QR & Save Marks"}
                  </button>
                  <button
                    type="button"
                    className="pt-btn pt-btn-secondary"
                    onClick={() => {
                      setQrTokenInput("");
                      setMarksObtainedInput("");
                      setTotalMarksInput("");
                      setQrScanResult(null);
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>

              {qrScanResult && (
                <div className={`pt-alert ${qrScanResult.success ? "success" : "error"}`}>
                  <CheckCircle2 size={16} /> {qrScanResult.message}
                  {qrScanResult.marks && qrScanResult.marks.obtained !== null && (
                    <>
                      <br />
                      <strong>Marks:</strong> {qrScanResult.marks.obtained}/{qrScanResult.marks.total} ({qrScanResult.marks.percentage}%)
                    </>
                  )}
                  <br />
                  <strong>Student:</strong> {qrScanResult.student.fullName} ({qrScanResult.student.usn})
                </div>
              )}
            </section>
          ) : active === "Report" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker"><ChartNoAxesCombined size={14} /> ASSIGNMENT REPORT</div>
                  <h1>All <span>Student Report.</span></h1>
                  <p>View every student's submission status, marks, and dates for the selected assignment.</p>
                </div>
              </div>

              <div className="pt-card" style={{ marginBottom: 18 }}>
                <div className="pt-field">
                  <label>Select Assignment</label>
                  <select
                    className="pt-select"
                    value={selectedAssignmentId ?? ""}
                    onChange={(e) => {
                      setSelectedAssignmentId(Number(e.target.value) || null);
                      setReport(null);
                    }}
                  >
                    {assignments.length === 0 && (
                      <option value="">No assignments yet</option>
                    )}
                    {assignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.subject}) — {a.totalRecipients} student(s)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {reportLoading ? (
                <div className="pt-card" style={{ textAlign: "center", padding: 40 }}>
                  <RefreshCw size={28} className="pt-spin" />
                  <p style={{ marginTop: 12, color: "#8f9bb4" }}>Loading report...</p>
                </div>
              ) : !selectedAssignmentId ? (
                <div className="pt-card" style={{ textAlign: "center", padding: 40, color: "#8f9bb4" }}>
                  Select an assignment to view the student report.
                </div>
              ) : report && (
                <>
                  <div className="pt-grid-4" style={{ marginBottom: 20 }}>
                    <div className="pt-stat">
                      <div className="pt-stat-top">Total Students</div>
                      <strong>{report.summary.totalStudents}</strong>
                    </div>
                    <div className="pt-stat">
                      <div className="pt-stat-top">Submitted</div>
                      <strong style={{ color: "#34d399" }}>{report.summary.submittedCount}</strong>
                    </div>
                    <div className="pt-stat">
                      <div className="pt-stat-top">Marks Entered</div>
                      <strong style={{ color: "#6ee7b7" }}>{report.summary.marksEnteredCount}</strong>
                    </div>
                    <div className="pt-stat">
                      <div className="pt-stat-top">Class Average</div>
                      <strong style={{ color: "#fbbf24" }}>
                        {report.summary.classAverage !== null ? report.summary.classAverage + "%" : "—"}
                      </strong>
                    </div>
                  </div>

                  <div className="pt-card">
                    <div className="pt-table-wrap">
                      <table className="pt-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Student</th>
                            <th>USN</th>
                            <th>Branch / Sem</th>
                            <th>Status</th>
                            <th>QR Scanned</th>
                            <th>Marks</th>
                            <th>Percentage</th>
                            <th>Submitted At</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.report.length === 0 ? (
                            <tr>
                              <td colSpan={9} style={{ textAlign: "center", color: "#8f9bb4", padding: 20 }}>
                                No students assigned to this assignment yet.
                              </td>
                            </tr>
                          ) : (
                            report.report.map((r: any, idx: number) => (
                              <tr key={r.studentId}>
                                <td>{idx + 1}</td>
                                <td>
                                  <strong>{r.fullName}</strong>
                                </td>
                                <td>{r.usn || "—"}</td>
                                <td>{r.branch || "—"} / Sem {r.semester || "—"}</td>
                                <td>
                                  <span
                                    className={`pt-status-pill ${r.status === "Submitted" ? "submitted" : "not-submitted"}`}
                                    style={{ textTransform: "lowercase" }}
                                  >{r.status}</span
                                  >
                                </td>
                                <td>
                                  {r.qrScanned ? (
                                    <span className="pt-status-pill submitted">Yes</span>
                                  ) : (
                                    <span className="pt-status-pill not-submitted">No</span>
                                  )}
                                </td>
                                <td>
                                  {r.marksObtained !== null
                                    ? `${r.marksObtained}/${r.totalMarks || 100}`
                                    : "—"}
                                </td>
                                <td>
                                  {r.percentage !== null ? r.percentage + "%" : "—"}
                                </td>
                                <td>
                                  {r.submittedAt ? (
                                    <small>{new Date(r.submittedAt).toLocaleString("en-IN", {
                                      day: "numeric",
                                      month: "short",
                                      year: "numeric",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}</small>
                                  ) : (
                                    <span style={{ color: "#8f9bb4" }}>—</span>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div style={{ marginTop: 20, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <button
                        className="pt-btn pt-btn-secondary"
                        onClick={() => {
                          setReportLoading(true);
                          getAssignmentReport(selectedAssignmentId || 0)
                            .then((data) => {
                              setReport(data);
                            })
                            .finally(() => setReportLoading(false));
                        }}
                      >
                        <RefreshCw size={16} /> Refresh Report
                      </button>
                      <button
                        className="pt-btn pt-btn-primary"
                        disabled={
                          report.summary.totalStudents === 0 ||
                          report.summary.pendingCount > 0
                        }
                        title={
                          report.summary.pendingCount > 0
                            ? `Available after ${report.summary.pendingCount} student(s) submit`
                            : "Download completed assignment report"
                        }
                        onClick={() => {
                          void downloadAssignmentReportPdf(selectedAssignmentId || 0).catch((error) =>
                            setError(getFriendlyError(error, "Unable to download report PDF"))
                          );
                        }}
                      >
                        <UploadCloud size={16} /> Download Report PDF
                      </button>
                    </div>
                    <small style={{ color: "#8f9bb4" }}>
                      {report.summary.pendingCount > 0
                        ? `Pending: ${report.summary.pendingCount} student(s)`
                        : "All students submitted"}
                    </small>
                  </div>
                </>
              )}
            </section>
          ) : active === "Create Assignment" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <FilePlus2 size={14} /> PUBLISH & DISTRIBUTE
                  </div>
                  <h1>
                    Create <span>assignment.</span>
                  </h1>
                  <p>
                    Distribute to an entire Branch &amp; Semester or upload a
                    specific USN list (.csv / .xlsx).
                  </p>
                </div>
              </div>

              {createError && (
                <div className="pt-alert error">
                  <AlertCircle size={16} /> {createError}
                </div>
              )}

              <form className="pt-card pt-form" onSubmit={handleCreateAssignment}>
                <div className="pt-grid-2">
                  <div className="pt-field">
                    <label htmlFor="t-title">Assignment Title</label>
                    <input
                      id="t-title"
                      className="pt-input"
                      placeholder="e.g. DBMS Normalization Lab"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                    />
                  </div>
                  <div className="pt-field">
                    <label htmlFor="t-subject">Subject</label>
                    <input
                      id="t-subject"
                      className="pt-input"
                      placeholder="e.g. Database Management Systems"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="pt-field">
                  <label htmlFor="t-inst">Instructions / Description</label>
                  <textarea
                    id="t-inst"
                    className="pt-textarea"
                    placeholder="Write clear instructions for students..."
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                  />
                </div>

                <div className="pt-grid-2">
                  <div className="pt-field">
                    <label htmlFor="t-prio">Priority</label>
                    <select
                      id="t-prio"
                      className="pt-select"
                      value={priority}
                      onChange={(e) =>
                        setPriority(e.target.value as "Low" | "Medium" | "High")
                      }
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                  <div className="pt-field">
                    <label htmlFor="t-deadline">Deadline Date</label>
                    <input
                      id="t-deadline"
                      type="date"
                      className="pt-input"
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                      required
                    />
                  </div>
                  <div className="pt-field">
                    <label htmlFor="t-total-marks">Total Marks</label>
                    <input
                      id="t-total-marks"
                      type="number"
                      min={1}
                      className="pt-input"
                      value={createTotalMarks}
                      onChange={(e) => setCreateTotalMarks(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="pt-field">
                  <label htmlFor="t-question-pdf">Assignment Questions PDF</label>
                  <div className="pt-card" style={{ background: "#0d1324" }}>
                    <input
                      ref={questionPdfInputRef}
                      id="t-question-pdf"
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        if (file && file.type !== "application/pdf") {
                          setCreateError("Please select a PDF file.");
                          setQuestionPdf(null);
                          e.target.value = "";
                          return;
                        }
                        setCreateError("");
                        setQuestionPdf(file);
                      }}
                    />
                    {questionPdf ? (
                      <small style={{ color: "#6ee7b7", display: "block", marginTop: 8 }}>
                        Selected: {questionPdf.name} ({Math.ceil(questionPdf.size / 1024)} KB)
                      </small>
                    ) : (
                      <small style={{ color: "#8f9bb4", display: "block", marginTop: 8 }}>
                        Optional · PDF only · Maximum 10 MB
                      </small>
                    )}
                  </div>
                </div>

                <div className="pt-field">
                  <label>Distribution Method</label>
                  <div className="pt-tabs">
                    <button
                      type="button"
                      className={`pt-tab ${targetType === "branch_semester" ? "active" : ""}`}
                      onClick={() => setTargetType("branch_semester")}
                    >
                      Branch &amp; Semester
                    </button>
                    <button
                      type="button"
                      className={`pt-tab ${targetType === "usn_list" ? "active" : ""}`}
                      onClick={() => setTargetType("usn_list")}
                    >
                      Specific USN List (CSV / Excel)
                    </button>
                  </div>
                </div>

                {targetType === "branch_semester" ? (
                  <div className="pt-card" style={{ background: "#0d1324" }}>
                    <div className="pt-grid-2" style={{ alignItems: "end" }}>
                      <div className="pt-field">
                        <label>Branch</label>
                        <select
                          className="pt-select"
                          value={targetBranch}
                          onChange={(e) => {
                            setTargetBranch(e.target.value);
                            setBranchPreview(null);
                          }}
                        >
                          {BRANCH_OPTIONS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="pt-field">
                        <label>Semester</label>
                        <select
                          className="pt-select"
                          value={targetSemester}
                          onChange={(e) => {
                            setTargetSemester(e.target.value);
                            setBranchPreview(null);
                          }}
                        >
                          {SEMESTER_OPTIONS.map((s) => (
                            <option key={s} value={String(s)}>
                              Semester {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="pt-btn pt-btn-secondary pt-btn-sm"
                      style={{ marginTop: 14 }}
                      onClick={handlePreviewBranch}
                    >
                      <Users size={15} /> Preview matching students
                    </button>

                    {branchPreview && (
                      <div style={{ marginTop: 14 }}>
                        <strong style={{ color: "#c8b5ff", fontSize: 13 }}>
                          {branchPreview.length} matching active student
                          {branchPreview.length === 1 ? "" : "s"}
                        </strong>
                        {branchPreview.length > 0 && (
                          <div className="pt-chip-list">
                            {branchPreview.map((s) => (
                              <span className="pt-chip ok" key={s.id}>
                                {s.usn} — {s.fullName}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="pt-card" style={{ background: "#0d1324" }}>
                    <div
                      className="pt-dropzone"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <UploadCloud size={28} color="#a994ff" />
                      <strong
                        style={{
                          display: "block",
                          marginTop: 8,
                          color: "#eef2ff",
                        }}
                      >
                        Upload CSV or Excel (.xlsx) file with USNs
                      </strong>
                      <small style={{ color: "#8f9bb4" }}>
                        Max 5 MB · Automatically detects a &quot;USN&quot; column
                        and validates duplicates &amp; unknown USNs
                      </small>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.xlsx"
                        hidden
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileUpload(file);
                          e.target.value = "";
                        }}
                      />
                    </div>

                    <div className="pt-field" style={{ marginTop: 16 }}>
                      <label>Or paste USNs (comma or newline separated)</label>
                      <textarea
                        className="pt-textarea"
                        style={{ minHeight: 80 }}
                        placeholder="1RV23CS001, 1RV23CS002"
                        value={usnRawText}
                        onChange={(e) => setUsnRawText(e.target.value)}
                      />
                      <button
                        type="button"
                        className="pt-btn pt-btn-secondary pt-btn-sm"
                        style={{ width: "fit-content" }}
                        onClick={handleValidateRawUsns}
                      >
                        Validate USN list
                      </button>
                    </div>

                    {usnValidation && (
                      <div style={{ marginTop: 16, display: "grid", gap: 10 }}>
                        <div>
                          <strong style={{ color: "#6ee7b7", fontSize: 13 }}>
                            Valid matched students (
                            {usnValidation.validStudents.length})
                          </strong>
                          <div className="pt-chip-list">
                            {usnValidation.validStudents.map((s) => (
                              <span className="pt-chip ok" key={s.id}>
                                {s.usn} — {s.fullName}
                              </span>
                            ))}
                          </div>
                        </div>

                        {usnValidation.duplicateUsns.length > 0 && (
                          <div>
                            <strong style={{ color: "#fdba74", fontSize: 12 }}>
                              Duplicates ignored (
                              {usnValidation.duplicateUsns.length})
                            </strong>
                            <div className="pt-chip-list">
                              {usnValidation.duplicateUsns.map((u, i) => (
                                <span className="pt-chip warn" key={`${u}-${i}`}>
                                  {u}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {usnValidation.unknownUsns.length > 0 && (
                          <div>
                            <strong style={{ color: "#fda4af", fontSize: 12 }}>
                              Unknown USNs not registered (
                              {usnValidation.unknownUsns.length})
                            </strong>
                            <div className="pt-chip-list">
                              {usnValidation.unknownUsns.map((u) => (
                                <span className="pt-chip error" key={u}>
                                  {u}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {usnValidation.invalidUsns.length > 0 && (
                          <div>
                            <strong style={{ color: "#fda4af", fontSize: 12 }}>
                              Invalid format ({usnValidation.invalidUsns.length})
                            </strong>
                            <div className="pt-chip-list">
                              {usnValidation.invalidUsns.map((u, i) => (
                                <span className="pt-chip error" key={`${u}-${i}`}>
                                  {u}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  className="pt-btn pt-btn-primary"
                  style={{ width: "fit-content" }}
                  disabled={createLoading}
                >
                  <Send size={16} />{" "}
                  {createLoading ? "Publishing..." : "Publish & distribute"}
                </button>
              </form>
            </section>
          ) : active === "Manage Assignments" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <ClipboardList size={14} /> YOUR COURSEWORK
                  </div>
                  <h1>
                    Manage <span>assignments.</span>
                  </h1>
                  <p>
                    Edit instructions, monitor completion progress, or jump to
                    student submission tracking.
                  </p>
                </div>
                <button
                  className="pt-btn pt-btn-primary"
                  onClick={() => setActive("Create Assignment")}
                >
                  <FilePlus2 size={16} /> Create assignment
                </button>
              </div>

              <div className="pt-card">
                {assignments.length === 0 ? (
                  <div className="pt-empty">
                    <ClipboardList size={32} color="#a994ff" />
                    <strong>No assignments published yet</strong>
                    <span>Create your first assignment to distribute it to students.</span>
                  </div>
                ) : (
                  <div className="pt-table-wrap">
                    <table className="pt-table">
                      <thead>
                        <tr>
                          <th>Assignment</th>
                          <th>Target</th>
                          <th>Deadline</th>
                          <th>Progress</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {assignments.map((a) => (
                          <tr key={a.id}>
                            <td>
                              <strong style={{ display: "block" }}>
                                {a.title}
                              </strong>
                              <small style={{ color: "#8f9bb4" }}>
                                {a.subject} · {a.priority}
                              </small>
                              {a.questionPdfName && (
                                <small
                                  style={{
                                    display: "block",
                                    color: "#6ee7b7",
                                    marginTop: 4,
                                  }}
                                >
                                  PDF: {a.questionPdfName}
                                </small>
                              )}
                            </td>
                            <td>
                              {a.targetType === "branch_semester"
                                ? `${a.targetBranch} · Sem ${a.targetSemester}`
                                : "USN List"}
                            </td>
                            <td>{formatShortDate(a.deadline)}</td>
                            <td style={{ minWidth: 160 }}>
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  fontSize: 11,
                                  marginBottom: 5,
                                }}
                              >
                                <span>
                                  {a.submittedCount}/{a.totalRecipients} submitted
                                </span>
                                <strong>{a.submissionRate}%</strong>
                              </div>
                              <div className="pt-progress-bar">
                                <div
                                  className="pt-progress-fill"
                                  style={{ width: `${a.submissionRate}%` }}
                                />
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 6 }}>
                                <button
                                  className="pt-btn pt-btn-secondary pt-btn-sm"
                                  onClick={() => {
                                    setSelectedAssignmentId(a.id);
                                    setActive("Student Submissions");
                                  }}
                                >
                                  <CheckSquare size={14} /> Track
                                </button>
                                <button
                                  className="pt-btn pt-btn-secondary pt-btn-sm"
                                  onClick={() => setEditing(a)}
                                  aria-label="Edit"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  className="pt-btn pt-btn-danger pt-btn-sm"
                                  onClick={() => setDeleteTarget(a)}
                                  aria-label="Delete"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          ) : active === "Student Submissions" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <CheckSquare size={14} /> MANUAL VERIFICATION
                  </div>
                  <h1>
                    Student <span>submissions.</span>
                  </h1>
                  <p>
                    Manually verify submissions and mark each student as
                    Submitted or Not Submitted. Changes sync immediately.
                  </p>
                </div>
                <button
                  type="button"
                  className="pt-btn pt-btn-primary"
                  onClick={() => setActive("QR Scan")}
                >
                  <QrCode size={16} /> Scan QR & Add Marks
                </button>
              </div>

              <div className="pt-card" style={{ marginBottom: 18 }}>
                <div className="pt-field">
                  <label>Select Assignment</label>
                  <select
                    className="pt-select"
                    value={selectedAssignmentId ?? ""}
                    onChange={(e) =>
                      setSelectedAssignmentId(Number(e.target.value) || null)
                    }
                  >
                    {assignments.length === 0 && (
                      <option value="">No assignments yet</option>
                    )}
                    {assignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.subject}) — {a.submittedCount}/
                        {a.totalRecipients} submitted
                      </option>
                    ))}
                  </select>
                </div>

                {selectedDetail && (
                  <div
                    className="pt-grid-4"
                    style={{ marginTop: 18, marginBottom: 0 }}
                  >
                    <div className="pt-info-item">
                      <span>Total Recipients</span>
                      <strong>{selectedDetail.totalRecipients}</strong>
                    </div>
                    <div className="pt-info-item">
                      <span>Submitted</span>
                      <strong style={{ color: "#6ee7b7" }}>
                        {selectedDetail.submittedCount}
                      </strong>
                    </div>
                    <div className="pt-info-item">
                      <span>Not Submitted</span>
                      <strong style={{ color: "#fdba74" }}>
                        {selectedDetail.pendingCount}
                      </strong>
                    </div>
                    <div className="pt-info-item">
                      <span>Completion Rate</span>
                      <strong>{selectedDetail.submissionRate}%</strong>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-card">
                <div className="pt-toolbar">
                  <div className="pt-tabs">
                    {(["All", "Submitted", "Not Submitted"] as const).map((t) => (
                      <button
                        key={t}
                        className={`pt-tab ${subFilter === t ? "active" : ""}`}
                        onClick={() => setSubFilter(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input
                      className="pt-input"
                      style={{ width: 210, padding: "8px 12px" }}
                      placeholder="Search name or USN..."
                      value={subSearch}
                      onChange={(e) => setSubSearch(e.target.value)}
                    />
                    {selectedStudentIds.length > 0 && (
                      <>
                        <button
                          className="pt-btn pt-btn-success pt-btn-sm"
                          onClick={() => handleBulkMark("Submitted")}
                        >
                          Mark {selectedStudentIds.length} Submitted
                        </button>
                        <button
                          className="pt-btn pt-btn-secondary pt-btn-sm"
                          onClick={() => handleBulkMark("Not Submitted")}
                        >
                          Mark {selectedStudentIds.length} Not Submitted
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {recipientsLoading ? (
                  <div className="pt-empty">
                    <RefreshCw size={24} className="pt-spin" />
                    <span>Loading recipients...</span>
                  </div>
                ) : filteredRecipients.length === 0 ? (
                  <div className="pt-empty">
                    <Users size={30} color="#a994ff" />
                    <strong>No matching recipients</strong>
                  </div>
                ) : (
                  <div className="pt-table-wrap">
                    <table className="pt-table">
                      <thead>
                        <tr>
                          <th style={{ width: 38 }}>
                            <input
                              type="checkbox"
                              checked={
                                filteredRecipients.length > 0 &&
                                filteredRecipients.every((r) =>
                                  selectedStudentIds.includes(r.studentId)
                                )
                              }
                              onChange={(e) =>
                                setSelectedStudentIds(
                                  e.target.checked
                                    ? filteredRecipients.map((r) => r.studentId)
                                    : []
                                )
                              }
                            />
                          </th>
                          <th>Student</th>
                          <th>USN</th>
                          <th>Branch / Sem</th>
                          <th>Status</th>
                          <th>Last Verified</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRecipients.map((r) => (
                          <tr key={r.studentId}>
                            <td>
                              <input
                                type="checkbox"
                                checked={selectedStudentIds.includes(
                                  r.studentId
                                )}
                                onChange={(e) =>
                                  setSelectedStudentIds((prev) =>
                                    e.target.checked
                                      ? [...prev, r.studentId]
                                      : prev.filter((id) => id !== r.studentId)
                                  )
                                }
                              />
                            </td>
                            <td>
                              <strong style={{ display: "block" }}>
                                {r.fullName}
                              </strong>
                              <small style={{ color: "#8f9bb4" }}>
                                {r.email}
                              </small>
                            </td>
                            <td>{r.usn || "—"}</td>
                            <td>
                              {r.branch || "—"} · Sem {r.semester || "—"}
                            </td>
                            <td>
                              <span
                                className={`pt-status-pill ${r.status === "Submitted" ? "submitted" : "not-submitted"}`}
                              >
                                {r.status}
                              </span>
                            </td>
                            <td>
                              {r.markedByName ? (
                                <small style={{ color: "#9aa5be" }}>
                                  {r.markedByName}
                                  <br />
                                  {formatDateTimeIST(r.markedAt)}
                                </small>
                              ) : (
                                <small style={{ color: "#64748b" }}>—</small>
                              )}
                            </td>
                            <td>
                              <button
                                className={`pt-btn pt-btn-sm ${
                                  r.status === "Submitted"
                                    ? "pt-btn-secondary"
                                    : "pt-btn-success"
                                }`}
                                onClick={() => handleToggleSubmission(r)}
                              >
                                {r.status === "Submitted"
                                  ? "Mark Not Submitted"
                                  : "Mark Submitted"}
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
                    <Users size={14} /> REGISTERED DIRECTORY
                  </div>
                  <h1>
                    Active <span>students.</span>
                  </h1>
                  <p>Browse registered students across branches and semesters.</p>
                </div>
              </div>

              <div className="pt-card">
                <div className="pt-toolbar">
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <select
                      className="pt-select"
                      style={{ width: 140 }}
                      value={stuBranch}
                      onChange={(e) => setStuBranch(e.target.value)}
                    >
                      <option value="All">All Branches</option>
                      {BRANCH_OPTIONS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                    <select
                      className="pt-select"
                      style={{ width: 140 }}
                      value={stuSem}
                      onChange={(e) => setStuSem(e.target.value)}
                    >
                      <option value="All">All Semesters</option>
                      {SEMESTER_OPTIONS.map((s) => (
                        <option key={s} value={String(s)}>
                          Semester {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="di-search">
                    <Search size={16} />
                    <input
                      value={stuSearch}
                      onChange={(e) => setStuSearch(e.target.value)}
                      placeholder="Search student or USN..."
                    />
                  </div>
                </div>

                {filteredStudents.length === 0 ? (
                  <div className="pt-empty">
                    <Users size={30} color="#a994ff" />
                    <strong>No matching students</strong>
                  </div>
                ) : (
                  <div className="pt-table-wrap">
                    <table className="pt-table">
                      <thead>
                        <tr>
                          <th>Full Name</th>
                          <th>USN</th>
                          <th>Email</th>
                          <th>Branch</th>
                          <th>Semester</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredStudents.map((s) => (
                          <tr key={s.id}>
                            <td>
                              <strong>{s.fullName}</strong>
                            </td>
                            <td>{s.usn || "—"}</td>
                            <td>{s.email}</td>
                            <td>{s.branch || "—"}</td>
                            <td>Sem {s.semester || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          ) : active === "Analytics" ? (
            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker">
                    <ChartNoAxesCombined size={14} /> SUBMISSION INSIGHTS
                  </div>
                  <h1>
                    Assignment <span>analytics.</span>
                  </h1>
                  <p>Track submission rates across every published assignment.</p>
                </div>
              </div>

              <div className="pt-grid-2">
                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">OVERALL RATIO</span>
                      <h2>Submitted vs Pending</h2>
                    </div>
                  </div>
                  <div className="pt-chart-box">
                    {submissionPie.length === 0 ? (
                      <div className="pt-empty">
                        <span>No submissions data yet</span>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={submissionPie}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={55}
                            outerRadius={88}
                            paddingAngle={4}
                          >
                            {submissionPie.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">BY ASSIGNMENT</span>
                      <h2>Submission counts</h2>
                    </div>
                  </div>
                  <div className="pt-chart-box">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={assignments.slice(0, 6)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          dataKey="title"
                          stroke="#94a3b8"
                          tickFormatter={(v) =>
                            String(v).length > 10
                              ? `${String(v).slice(0, 10)}…`
                              : String(v)
                          }
                        />
                        <YAxis allowDecimals={false} stroke="#94a3b8" />
                        <Tooltip />
                        <Bar
                          dataKey="submittedCount"
                          name="Submitted"
                          fill="#34d399"
                          radius={[6, 6, 0, 0]}
                        />
                        <Bar
                          dataKey="pendingCount"
                          name="Pending"
                          fill="#fbbf24"
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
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
                    <span className="di-live-dot" /> FACULTY COMMAND CENTER
                  </div>
                  <h1>
                    Welcome,
                    <br />
                    <span>{user.fullName}.</span>
                  </h1>
                  <p>
                    Department: {user.branch || "Faculty"} · {user.email}
                  </p>
                </div>
                <div className="di-welcome-actions">
                  <button
                    className="pt-btn pt-btn-primary"
                    onClick={() => setActive("Create Assignment")}
                  >
                    <FilePlus2 size={17} /> Create &amp; distribute assignment
                  </button>
                  <button
                    className="pt-btn pt-btn-secondary"
                    onClick={() => setActive("QR Scan")}
                  >
                    <QrCode size={17} /> Scan QR
                  </button>
                </div>
              </section>

              <div className="pt-grid-4">
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Assignments created
                    <div className="pt-icon-box purple">
                      <ClipboardList size={18} />
                    </div>
                  </div>
                  <strong>{stats.totalAssignments}</strong>
                  <small>Active coursework</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Submissions verified
                    <div className="pt-icon-box green">
                      <CheckCircle2 size={18} />
                    </div>
                  </div>
                  <strong>{stats.submittedCount}</strong>
                  <small>Out of {stats.totalRecipients} total</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Pending verification
                    <div className="pt-icon-box orange">
                      <Clock3 size={18} />
                    </div>
                  </div>
                  <strong>{stats.pendingCount}</strong>
                  <small>{stats.overdueCount} overdue assignments</small>
                </div>
                <div className="pt-stat">
                  <div className="pt-stat-top">
                    Active students
                    <div className="pt-icon-box blue">
                      <Users size={18} />
                    </div>
                  </div>
                  <strong>{students.length}</strong>
                  <small>Across all branches</small>
                </div>
              </div>

              <div className="pt-grid-2">
                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">RECENT ASSIGNMENTS</span>
                      <h2>Submission monitor</h2>
                    </div>
                    <button
                      className="pt-btn pt-btn-secondary pt-btn-sm"
                      onClick={() => setActive("Manage Assignments")}
                    >
                      Manage all
                    </button>
                  </div>
                  {assignments.length === 0 ? (
                    <div className="pt-empty">
                      <FilePlus2 size={30} color="#a994ff" />
                      <strong>No assignments yet</strong>
                      <span>Click &quot;Create &amp; distribute assignment&quot; to get started.</span>
                    </div>
                  ) : (
                    assignments.slice(0, 5).map((a) => (
                      <div className="ap-task" key={a.id}>
                        <div className="ap-task-details">
                          <strong>{a.title}</strong>
                          <span>
                            {a.subject} · Due {formatShortDate(a.deadline)}
                          </span>
                        </div>
                        <button
                          className="pt-btn pt-btn-secondary pt-btn-sm"
                          onClick={() => {
                            setSelectedAssignmentId(a.id);
                            setActive("Student Submissions");
                          }}
                        >
                          {a.submittedCount}/{a.totalRecipients}
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="pt-card">
                  <div className="pt-card-head">
                    <div>
                      <span className="cv-kicker">YOUR PROFILE SUMMARY</span>
                      <h2>Teacher details</h2>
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
                      <span>Department</span>
                      <strong>{user.branch || "General"}</strong>
                    </div>
                    <div className="pt-info-item">
                      <span>Role</span>
                      <strong>Teacher</strong>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {editing && (
        <div className="pt-modal-backdrop" onClick={() => setEditing(null)}>
          <form
            className="pt-modal pt-form"
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ margin: 0, font: "700 20px 'Space Grotesk'" }}>
              Edit assignment
            </h2>
            <div className="pt-field">
              <label>Title</label>
              <input
                className="pt-input"
                value={editing.title}
                onChange={(e) =>
                  setEditing({ ...editing, title: e.target.value })
                }
                required
              />
            </div>
            <div className="pt-field">
              <label>Subject</label>
              <input
                className="pt-input"
                value={editing.subject}
                onChange={(e) =>
                  setEditing({ ...editing, subject: e.target.value })
                }
                required
              />
            </div>
            <div className="pt-field">
              <label>Instructions</label>
              <textarea
                className="pt-textarea"
                value={editing.instructions}
                onChange={(e) =>
                  setEditing({ ...editing, instructions: e.target.value })
                }
              />
            </div>
            <div className="pt-grid-2">
              <div className="pt-field">
                <label>Priority</label>
                <select
                  className="pt-select"
                  value={editing.priority}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      priority: e.target.value as "Low" | "Medium" | "High",
                    })
                  }
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
              <div className="pt-field">
                <label>Deadline</label>
                <input
                  type="date"
                  className="pt-input"
                  value={editing.deadline}
                  onChange={(e) =>
                    setEditing({ ...editing, deadline: e.target.value })
                  }
                  required
                />
              </div>
            </div>
            <div className="pt-modal-actions">
              <button
                type="button"
                className="pt-btn pt-btn-secondary"
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
              <button type="submit" className="pt-btn pt-btn-primary">
                Save changes
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete assignment?"
          message={`Are you sure you want to delete "${deleteTarget.title}"? All recipient submission tracking records for this assignment will also be removed.`}
          confirmLabel="Delete assignment"
          danger
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
