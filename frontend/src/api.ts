export type UserRole = "student" | "teacher" | "admin";

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  usn: string | null;
  branch: string | null;
  semester: number | null;
  isActive?: boolean;
  createdAt?: string | null;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface QrCodeData {
  qrDataUrl: string;
  qrToken: string;
}

export interface QrRecipient {
  studentId: number;
  fullName: string;
  usn: string | null;
  qrToken: string;
  qrScanned: boolean;
  qrScannedAt: string | null;
}

export const BRANCH_OPTIONS = [
  "CSE",
  "ISE",
  "AIML",
  "AIDS",
  "ECE",
  "EEE",
  "ME",
  "CE",
  "Other",
];

export const SEMESTER_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8];

export const API_URL =
  import.meta.env.VITE_API_URL !== undefined &&
  import.meta.env.VITE_API_URL !== ""
    ? import.meta.env.VITE_API_URL
    : import.meta.env.DEV
      ? "http://localhost:8000"
      : "https://deadlineiq-i90t.onrender.com";

const TOKEN_KEY = "deadlineiq_token";
const USER_KEY = "deadlineiq_user";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function saveAuthSession(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function updateStoredUser(user: AuthUser): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function parseJsonResponse<T = Record<string, unknown>>(
  response: Response
): Promise<T> {
  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    throw new Error(
      "The backend returned an unexpected response instead of JSON. Please restart the DEADLINEIQ backend server."
    );
  }

  return (await response.json()) as T;
}

export function getFriendlyError(error: unknown, fallback: string): string {
  if (error instanceof TypeError) {
    return "Cannot connect to the DEADLINEIQ server. Make sure the backend is running.";
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const data = await parseJsonResponse<T & { success?: boolean; error?: string }>(
    response
  );

  if (response.status === 401 && !path.startsWith("/api/auth/login")) {
    clearAuthSession();
    throw new Error(data.error || "Your session expired. Please log in again.");
  }

  if (!response.ok || data.success === false) {
    throw new Error(data.error || "Request failed. Please try again.");
  }

  return data;
}

export function getHomeRouteForRole(role: UserRole): string {
  if (role === "teacher") return "/teacher";
  if (role === "admin") return "/admin";
  return "/dashboard";
}

export function getInitials(name?: string | null): string {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() || "").join("") || "U";
}

export function formatShortDate(date?: string | null): string {
  if (!date) return "—";
  const normalized = String(date).slice(0, 10);
  const parsed = new Date(`${normalized}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTimeIST(iso?: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getIndiaTimeContext() {
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const currentDateTime = now.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "full",
    timeStyle: "short",
  });

  return { today, currentDateTime };
}

export async function getStudentAssignmentQr(assignmentId: number): Promise<QrCodeData> {
  return apiFetch<QrCodeData>(`/api/student/assignments/${assignmentId}/qr`);
}

export async function getAssignmentQrCodes(assignmentId: number): Promise<{
  assignmentId: number;
  recipients: QrRecipient[];
}> {
  return apiFetch(`/api/teacher/assignments/${assignmentId}/qr-codes`);
}

export async function scanQrCode(
  assignmentId: number,
  qrToken: string,
  marksObtained?: number,
  totalMarks?: number
): Promise<{
  success: boolean;
  message: string;
  student: { studentId: number; fullName: string; usn: string | null };
  marks?: { obtained: number | null; total: number | null; percentage: number | null };
  markedAt: string;
}> {
  return apiFetch(`/api/teacher/assignments/${assignmentId}/scan-qr`, {
    method: "POST",
    body: JSON.stringify({ qrToken, marksObtained, totalMarks }),
  });
}

export async function resolveQrToken(qrToken: string): Promise<{
  success: boolean;
  assignmentId: number;
  assignmentTitle: string;
  assignmentNumber: string;
  totalMarks: number;
  studentName: string;
  usn: string | null;
}> {
  return apiFetch(
    `/api/teacher/resolve-qr/${encodeURIComponent(qrToken)}`
  );
}

export async function getAssignmentReport(assignmentId: number): Promise<{
  success: boolean;
  assignment: {
    id: number;
    title: string;
    subject: string;
    deadline: string;
    deadlineTime: string | null;
    totalMarks: number | null;
  };
  summary: {
    totalStudents: number;
    submittedCount: number;
    scannedCount: number;
    marksEnteredCount: number;
    pendingCount: number;
    classAverage: number | null;
  };
  report: Array<{
    studentId: number;
    fullName: string;
    usn: string | null;
    branch: string | null;
    semester: number | null;
    status: string;
    qrScanned: boolean;
    qrScannedAt: string | null;
    marksObtained: number | null;
    totalMarks: number | null;
    percentage: number | null;
    submittedAt: string | null;
  }>;
}> {
  return apiFetch(`/api/teacher/assignments/${assignmentId}/report`);
}

export async function downloadAssignmentReportPdf(assignmentId: number): Promise<void> {
  const token = getStoredToken();
  const response = await fetch(
    `${API_URL}/api/teacher/assignments/${assignmentId}/report/pdf`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }
  );

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "Unable to download the assignment report PDF.");
  }

  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") || "";
  const filenameMatch = disposition.match(/filename="([^"]+)"/i);
  const filename = filenameMatch?.[1] || "assignment-report.pdf";
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
