
import { useMemo, useState } from "react";
import type { FormEvent, CSSProperties } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  LayoutDashboard, BookOpen, CalendarDays, BrainCircuit,
  ChartNoAxesCombined, Settings, Search, Bell, Plus,
  Clock3, CheckCircle2, Circle, ArrowUpRight, Sparkles,
  MoreHorizontal, Menu, X, Trash2, Zap, Target, Pencil,
  TrendingUp, ChevronLeft, ChevronRight, SlidersHorizontal,
  RefreshCw, AlertCircle
} from "lucide-react";
import "./Dashboard.css";

type Priority = "High" | "Medium" | "Low";
type AssignmentFilter = "All" | "Pending" | "Completed";

type Task = {
  id: number;
  title: string;
  subject: string;
  dueDate: string;
  priority: Priority;
  completed: boolean;
};

const API_URL = "http://localhost:8000";

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function getIndiaTimeContext() {
  const now = new Date();

  const indiaDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);

  const currentDateTime = now.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "full",
    timeStyle: "short"
  });

  return {
    today: indiaDate,
    currentDateTime
  };
}

function displayDue(date: string): string {
  const today = dateKey(new Date());
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);

  if (date === today) return "Today";
  if (date === dateKey(tomorrowDate)) return "Tomorrow";

  return new Date(date + "T12:00:00").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short"
  });
}

const initialTasks: Task[] = [
  {
    id: 1,
    title: "Machine Learning Assignment",
    subject: "Artificial Intelligence",
    dueDate: addDays(0),
    priority: "High",
    completed: false
  },
  {
    id: 2,
    title: "Java OOP Project Submission",
    subject: "Object Oriented Programming",
    dueDate: addDays(1),
    priority: "High",
    completed: false
  },
  {
    id: 3,
    title: "Data Structures Lab Record",
    subject: "Data Structures",
    dueDate: addDays(4),
    priority: "Medium",
    completed: false
  },
  {
    id: 4,
    title: "Python Practice Problems",
    subject: "Python Programming",
    dueDate: addDays(6),
    priority: "Low",
    completed: true
  }
];

const navigation = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Assignments", icon: BookOpen },
  { name: "Calendar", icon: CalendarDays },
  { name: "AI Planner", icon: BrainCircuit },
  { name: "Analytics", icon: ChartNoAxesCombined }
];

const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const monthNames = [
  "January", "February", "March", "April",
  "May", "June", "July", "August",
  "September", "October", "November", "December"
];

export default function Dashboard() {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [active, setActive] = useState("Overview");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [assignmentFilter, setAssignmentFilter] =
    useState<AssignmentFilter>("All");

  const [priorityFilter, setPriorityFilter] =
    useState<"All" | Priority>("All");

  const [mobileMenu, setMobileMenu] = useState(false);
  const [search, setSearch] = useState("");

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [due, setDue] = useState(dateKey(new Date()));
  const [priority, setPriority] = useState<Priority>("Medium");

  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date()));

  // GEMINI AI STATES
  const [aiPlan, setAiPlan] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiPlanModel, setAiPlanModel] = useState("");

  const [aiAnalytics, setAiAnalytics] = useState("");
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const [analyticsModel, setAnalyticsModel] = useState("");
  const [analyticsGeneratedAt, setAnalyticsGeneratedAt] = useState("");

  const completed = tasks.filter(task => task.completed).length;
  const pending = tasks.length - completed;

  const completionRate = tasks.length
    ? Math.round((completed / tasks.length) * 100)
    : 0;

  const filteredTasks = useMemo(
    () =>
      tasks.filter(task =>
        `${task.title} ${task.subject}`
          .toLowerCase()
          .includes(search.toLowerCase())
      ),
    [tasks, search]
  );

  const plannerTasks = useMemo(() => {
    const priorityScore: Record<Priority, number> = {
      High: 3,
      Medium: 2,
      Low: 1
    };

    return tasks
      .filter(task => !task.completed)
      .sort((a, b) => {
        const dateDifference = a.dueDate.localeCompare(b.dueDate);
        if (dateDifference !== 0) return dateDifference;
        return priorityScore[b.priority] - priorityScore[a.priority];
      });
  }, [tasks]);

  function recommendedMinutes(taskPriority: Priority): number {
    if (taskPriority === "High") return 90;
    if (taskPriority === "Medium") return 60;
    return 30;
  }

  function formatStudyTime(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    if (hours === 0) return `${remainingMinutes} min`;
    if (remainingMinutes === 0) return `${hours} hr`;
    return `${hours} hr ${remainingMinutes} min`;
  }

  const totalStudyMinutes = plannerTasks.reduce(
    (total, task) => total + recommendedMinutes(task.priority),
    0
  );

  const urgentTasks = plannerTasks.filter(
    task => task.dueDate <= getIndiaTimeContext().today
  );

  // REAL GEMINI AI STUDY PLAN
  async function generateStudyPlan() {
    setAiLoading(true);
    setAiError("");
    setAiPlan("");
    setAiPlanModel("");

    try {
      const timeContext = getIndiaTimeContext();

      const response = await fetch(`${API_URL}/api/study-plan`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          today: timeContext.today,
          currentDateTime: timeContext.currentDateTime,
          tasks: tasks.map(task => ({
            title: task.title,
            subject: task.subject,
            dueDate: task.dueDate,
            priority: task.priority,
            completed: task.completed
          }))
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Gemini could not generate your study plan."
        );
      }

      if (!data.plan) {
        throw new Error("The AI server returned an empty study plan.");
      }

      setAiPlan(data.plan);
      setAiPlanModel(data.model || "Google Gemini");
    } catch (error) {
      setAiError(
        error instanceof Error
          ? error.message
          : "Could not connect to the AI server."
      );
    } finally {
      setAiLoading(false);
    }
  }

  // REAL GEMINI AI ANALYTICS
  async function generateAnalytics() {
    setAnalyticsLoading(true);
    setAnalyticsError("");
    setAiAnalytics("");
    setAnalyticsModel("");
    setAnalyticsGeneratedAt("");

    try {
      const timeContext = getIndiaTimeContext();

      const response = await fetch(`${API_URL}/api/analytics`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          today: timeContext.today,
          currentDateTime: timeContext.currentDateTime,
          completed,
          pending,
          completionRate,
          tasks: tasks.map(task => ({
            title: task.title,
            subject: task.subject,
            dueDate: task.dueDate,
            priority: task.priority,
            completed: task.completed
          }))
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Gemini could not analyze your performance."
        );
      }

      if (!data.analysis) {
        throw new Error("The AI server returned an empty analysis.");
      }

      setAiAnalytics(data.analysis);
      setAnalyticsModel(data.model || "Google Gemini");

      setAnalyticsGeneratedAt(
        new Date().toLocaleString("en-IN", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Kolkata"
        })
      );

    } catch (error) {
      setAnalyticsError(
        error instanceof Error
          ? error.message
          : "Could not connect to the AI server."
      );
    } finally {
      setAnalyticsLoading(false);
    }
  }

  function addTask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!title.trim() || !subject.trim() || !due) return;

    const newTask: Task = {
      id: editingId ?? Date.now(),
      title: title.trim(),
      subject: subject.trim(),
      dueDate: due,
      priority,
      completed: false
    };

    if (editingId !== null) {
      setTasks(current =>
        current.map(task =>
          task.id === editingId
            ? { ...newTask, completed: task.completed }
            : task
        )
      );
    } else {
      setTasks(current => [...current, newTask]);
    }

    setTitle("");
    setSubject("");
    setDue(selectedDate);
    setPriority("Medium");
    setEditingId(null);
    setShowForm(false);

    setAiPlan("");
    setAiAnalytics("");
    setAiPlanModel("");
    setAnalyticsModel("");
    setAnalyticsGeneratedAt("");
    setAnalyticsError("");
  }

  function openAddForm(date?: string) {
    setEditingId(null);
    setTitle("");
    setSubject("");
    setPriority("Medium");
    setDue(date || selectedDate);
    setShowForm(true);
  }

  function openEditForm(task: Task) {
    setEditingId(task.id);
    setTitle(task.title);
    setSubject(task.subject);
    setDue(task.dueDate);
    setPriority(task.priority);
    setShowForm(true);
  }

  const assignmentTasks = filteredTasks.filter(task => {
    const statusMatches =
      assignmentFilter === "All" ||
      (assignmentFilter === "Pending" && !task.completed) ||
      (assignmentFilter === "Completed" && task.completed);

    const priorityMatches =
      priorityFilter === "All" || task.priority === priorityFilter;

    return statusMatches && priorityMatches;
  });

  function toggleTask(id: number) {
    setTasks(current =>
      current.map(task =>
        task.id === id
          ? { ...task, completed: !task.completed }
          : task
      )
    );

    setAiPlan("");
    setAiAnalytics("");
    setAiPlanModel("");
    setAnalyticsModel("");
    setAnalyticsGeneratedAt("");
    setAnalyticsError("");
  }

  function deleteTask(id: number) {
    setTasks(current => current.filter(task => task.id !== id));

    setAiPlan("");
    setAiAnalytics("");
    setAiPlanModel("");
    setAnalyticsModel("");
    setAnalyticsGeneratedAt("");
    setAnalyticsError("");
  }

  function changeMonth(direction: number) {
    setCurrentDate(
      new Date(
        currentDate.getFullYear(),
        currentDate.getMonth() + direction,
        1
      )
    );
  }

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  function calendarDate(day: number): string {
    return dateKey(new Date(year, month, day));
  }

  const selectedEvents = tasks.filter(
    task => task.dueDate === selectedDate
  );

  const highPriorityCount = tasks.filter(
    task => task.priority === "High" && !task.completed
  ).length;

  const mediumPriorityCount = tasks.filter(
    task => task.priority === "Medium" && !task.completed
  ).length;

  const lowPriorityCount = tasks.filter(
    task => task.priority === "Low" && !task.completed
  ).length;

  const upcomingTasks = tasks
    .filter(task => !task.completed)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 3);

  return (
    <div className="di-app">

      {/* SIDEBAR */}

      <aside className={`di-sidebar ${mobileMenu ? "di-sidebar-open" : ""}`}>
        <div className="di-brand">
          <div className="di-brand-icon">
            <BrainCircuit size={23} />
          </div>

          <div>
            <strong>DEADLINE<span>IQ</span></strong>
            <small>ACADEMIC INTELLIGENCE</small>
          </div>

          <button
            className="di-close-menu"
            onClick={() => setMobileMenu(false)}
            aria-label="Close menu"
          >
            <X />
          </button>
        </div>

        <div className="di-workspace-label">WORKSPACE</div>

        <nav className="di-nav">
          {navigation.map(item => {
            const Icon = item.icon;

            return (
              <button
                key={item.name}
                className={active === item.name ? "di-nav-item active" : "di-nav-item"}
                onClick={() => {
                  setActive(item.name);
                  setMobileMenu(false);
                }}
              >
                <Icon size={19} />
                <span>{item.name}</span>
                {item.name === "AI Planner" && <span className="di-new">AI</span>}
              </button>
            );
          })}
        </nav>

        <div className="di-sidebar-bottom">
          <div className="di-ai-card">
            <div className="di-ai-glow">
              <Sparkles size={20} />
            </div>
            <strong>Your AI assistant</strong>
            <p>Stay ahead of every deadline with intelligent planning.</p>
            <button onClick={() => setActive("AI Planner")}>
              Explore AI <ArrowUpRight size={15} />
            </button>
          </div>

          <button
            className="di-nav-item"
            onClick={() => {
              setActive("Settings");
              setMobileMenu(false);
            }}
          >
            <Settings size={19} />
            <span>Settings</span>
          </button>

          <div className="di-profile">
            <div className="di-avatar">R</div>
            <div>
              <strong>Student Workspace</strong>
              <small>Free account</small>
            </div>
            <MoreHorizontal size={20} />
          </div>
        </div>
      </aside>

      {mobileMenu && (
        <div className="di-overlay" onClick={() => setMobileMenu(false)} />
      )}

      {/* MAIN AREA */}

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
              Workspace <span>/</span> <strong>{active}</strong>
            </div>
          </div>

          <div className="di-top-actions">
            <div className="di-search">
              <Search size={17} />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search assignments..."
              />
            </div>

            <button
              className="di-icon-button"
              aria-label="Notifications"
              title="Notifications"
            >
              <Bell size={19} />
              <i />
            </button>

            <div className="di-avatar top-avatar">R</div>
          </div>
        </header>

        <div className="di-content">

          {/* CALENDAR */}

          {active === "Calendar" ? (
            <section className="cv-page">
              <div className="cv-heading">
                <div>
                  <div className="cv-kicker">
                    <CalendarDays size={14} /> DEADLINE MANAGEMENT
                  </div>
                  <h1>Your academic <span>calendar.</span></h1>
                  <p>Every deadline in one place. Plan ahead and stay in control.</p>
                </div>

                <button className="cv-add-button" onClick={() => openAddForm(selectedDate)}>
                  <Plus size={17} /> Add deadline
                </button>
              </div>

              <div className="cv-layout">
                <section className="cv-calendar-card">
                  <div className="cv-month-header">
                    <div>
                      <span className="cv-kicker">YOUR SCHEDULE</span>
                      <h2>{monthNames[month]} <span>{year}</span></h2>
                    </div>

                    <div className="cv-month-actions">
                      <button onClick={() => changeMonth(-1)} aria-label="Previous month">
                        <ChevronLeft />
                      </button>
                      <button onClick={() => changeMonth(1)} aria-label="Next month">
                        <ChevronRight />
                      </button>
                    </div>
                  </div>

                  <div className="cv-week-grid">
                    {weekDays.map(day => (
                      <div className="cv-weekday" key={day}>{day}</div>
                    ))}

                    {Array.from({ length: firstDay }, (_, index) => (
                      <div className="cv-day cv-blank" key={`blank-${index}`} />
                    ))}

                    {Array.from({ length: daysInMonth }, (_, index) => {
                      const day = index + 1;
                      const key = calendarDate(day);
                      const dayEvents = tasks.filter(task => task.dueDate === key);
                      const isSelected = selectedDate === key;
                      const isToday = dateKey(new Date()) === key;

                      return (
                        <button
                          key={key}
                          className={`cv-day ${isSelected ? "cv-selected" : ""} ${isToday ? "cv-today" : ""}`}
                          onClick={() => setSelectedDate(key)}
                        >
                          <span className="cv-day-number">{day}</span>
                          <span className="cv-dots">
                            {dayEvents.slice(0, 3).map(event => (
                              <i key={event.id} className={`cv-dot ${event.priority.toLowerCase()}`} />
                            ))}
                          </span>
                          {dayEvents.length > 0 && (
                            <span className="cv-event-count">
                              {dayEvents.length} task{dayEvents.length > 1 ? "s" : ""}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="cv-legend">
                    <span><i className="cv-dot high" /> High priority</span>
                    <span><i className="cv-dot medium" /> Medium priority</span>
                    <span><i className="cv-dot low" /> Low priority</span>
                  </div>
                </section>

                <aside className="cv-agenda">
                  <div className="cv-agenda-heading">
                    <span className="cv-kicker">DAILY AGENDA</span>
                    <h2>{new Date(selectedDate + "T12:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long" })}</h2>
                    <p>{new Date(selectedDate + "T12:00:00").toLocaleDateString("en-IN", { weekday: "long", year: "numeric" })}</p>
                  </div>

                  <div className="cv-agenda-list">
                    {selectedEvents.length === 0 ? (
                      <div className="cv-no-events">
                        <CalendarDays size={30} />
                        <strong>No deadlines here</strong>
                        <span>Enjoy the free time or add a new task.</span>
                      </div>
                    ) : (
                      selectedEvents.map(task => (
                        <div className="cv-event" key={task.id}>
                          <div className={`cv-event-line ${task.priority.toLowerCase()}`} />
                          <div className="cv-event-content">
                            <strong>{task.title}</strong>
                            <span><Clock3 size={13} /> {task.subject}</span>
                            <small className={`cv-priority ${task.priority.toLowerCase()}`}>{task.priority} priority</small>
                            {task.completed && <small className="cv-completed">Completed</small>}
                          </div>
                          <button className="cv-remove" onClick={() => deleteTask(task.id)} aria-label="Remove deadline">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <button className="cv-agenda-add" onClick={() => openAddForm(selectedDate)}>
                    <Plus size={16} /> Add to this date
                  </button>
                </aside>
              </div>

              <div className="cv-calendar-footer">
                <div><span className="cv-online-dot" /> CALENDAR SYSTEM ONLINE</div>
                <span>{tasks.length} scheduled deadlines</span>
              </div>
            </section>

          ) : active === "Assignments" ? (

            /* ASSIGNMENTS */

            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker"><BookOpen size={14} /> WORKLOAD MANAGEMENT</div>
                  <h1>All your <span>assignments.</span></h1>
                  <p>Organize tasks, track progress, and keep every submission on schedule.</p>
                </div>
                <button className="cv-add-button" onClick={() => openAddForm()}>
                  <Plus size={17} /> Add assignment
                </button>
              </div>

              <div className="as-summary-grid">
                <div className="as-summary-card"><span>Total assignments</span><strong>{tasks.length.toString().padStart(2, "0")}</strong><small>Across all subjects</small></div>
                <div className="as-summary-card"><span>Pending</span><strong>{pending.toString().padStart(2, "0")}</strong><small>Still to complete</small></div>
                <div className="as-summary-card"><span>Completed</span><strong>{completed.toString().padStart(2, "0")}</strong><small>Successfully finished</small></div>
                <div className="as-summary-card"><span>Completion</span><strong>{completionRate}%</strong><small>Your current progress</small></div>
              </div>

              <div className="as-toolbar">
                <div>
                  <span className="cv-kicker"><SlidersHorizontal size={13} /> FILTER WORKLOAD</span>
                  <div className="as-status-tabs">
                    {(["All", "Pending", "Completed"] as const).map(filter => (
                      <button
                        key={filter}
                        className={assignmentFilter === filter ? "active" : ""}
                        onClick={() => setAssignmentFilter(filter)}
                      >
                        {filter}
                        <span>{filter === "All" ? tasks.length : filter === "Pending" ? pending : completed}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <label className="as-priority-select">
                  Priority
                  <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value as "All" | Priority)}>
                    <option value="All">All priorities</option>
                    <option value="High">High priority</option>
                    <option value="Medium">Medium priority</option>
                    <option value="Low">Low priority</option>
                  </select>
                </label>
              </div>

              <div className="as-list-card">
                <div className="as-list-header">
                  <div>
                    <span className="cv-kicker">YOUR TASK REGISTER</span>
                    <h2>Assignment list <span>{assignmentTasks.length}</span></h2>
                  </div>
                  <span className="as-search-hint"><Search size={14} /> Use the search bar above</span>
                </div>

                {assignmentTasks.length === 0 ? (
                  <div className="as-empty">
                    <BookOpen size={30} />
                    <strong>No matching assignments</strong>
                    <span>Try changing your filters or add a new assignment.</span>
                  </div>
                ) : (
                  <div className="as-table">
                    {assignmentTasks.map(task => (
                      <article className={`as-task-row ${task.completed ? "is-complete" : ""}`} key={task.id}>
                        <button className="di-check" onClick={() => toggleTask(task.id)} aria-label="Toggle completion">
                          {task.completed ? <CheckCircle2 size={22} /> : <Circle size={22} />}
                        </button>

                        <div className="as-task-main">
                          <strong>{task.title}</strong>
                          <span>{task.subject}</span>
                          <small><Clock3 size={13} /> Due {displayDue(task.dueDate)} · {new Date(task.dueDate + "T12:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</small>
                        </div>

                        <span className={`di-priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                        <span className={`as-status ${task.completed ? "complete" : "pending"}`}>{task.completed ? "Completed" : "Pending"}</span>

                        <div className="as-actions">
                          <button onClick={() => openEditForm(task)} aria-label="Edit assignment"><Pencil size={16} /></button>
                          <button onClick={() => deleteTask(task.id)} aria-label="Delete assignment"><Trash2 size={16} /></button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <div className="as-footer-note"><Sparkles size={15} /> Changes sync instantly with your Overview and Calendar while this page is open.</div>
              <footer className="di-footer"><span>© 2026 DEADLINEIQ</span><span>Built for students, powered by intelligence.</span><span><span className="di-live-dot" /> SYSTEM ONLINE</span></footer>
            </section>

          ) : active === "AI Planner" ? (

            /* GEMINI AI PLANNER */

            <section className="ap-page">
              <div className="ap-heading">
                <div>
                  <div className="cv-kicker"><BrainCircuit size={15} /> DEADLINEIQ INTELLIGENCE ENGINE</div>
                  <h1>Your study plan, <span>optimized.</span></h1>
                  <p>Turn your deadlines into a smarter daily study strategy.</p>
                </div>
                <div className="ap-status"><span className="di-live-dot" /> GEMINI AI READY</div>
              </div>

              <div className="ap-hero">
                <div className="ap-hero-content">
                  <span className="ap-label"><Sparkles size={15} /> POWERED BY GOOGLE GEMINI AI</span>
                  <h2>Study smarter.<br /><span>Finish stronger.</span></h2>
                  <p>Gemini analyzes your real assignments, deadlines and priorities to build your personalized study strategy.</p>

                  <button
                    className="ap-generate-button"
                    onClick={generateStudyPlan}
                    disabled={aiLoading}
                  >
                    {aiLoading ? <RefreshCw size={17} /> : <Zap size={17} />}
                    {aiLoading ? "Gemini is thinking..." : "Generate AI study plan"}
                  </button>
                </div>

                <div className="ap-hero-visual">
                  <div className="ap-orbit ap-orbit-one" />
                  <div className="ap-orbit ap-orbit-two" />
                  <div className="ap-brain"><BrainCircuit size={65} /></div>
                  <div className="ap-floating ap-floating-one"><Target size={17} /><span>Focus</span></div>
                  <div className="ap-floating ap-floating-two"><CheckCircle2 size={17} /><span>Progress</span></div>
                </div>
              </div>

              <div className="ap-stats">
                <div className="ap-stat-card">
                  <div className="ap-stat-icon purple"><BookOpen size={20} /></div>
                  <span>Tasks to complete</span>
                  <strong>{plannerTasks.length}</strong>
                  <small>Pending assignments</small>
                </div>
                <div className="ap-stat-card">
                  <div className="ap-stat-icon orange"><Clock3 size={20} /></div>
                  <span>Recommended study time</span>
                  <strong>{formatStudyTime(totalStudyMinutes)}</strong>
                  <small>Estimated total workload</small>
                </div>
                <div className="ap-stat-card">
                  <div className="ap-stat-icon red"><Zap size={20} /></div>
                  <span>Urgent assignments</span>
                  <strong>{urgentTasks.length}</strong>
                  <small>Due today or overdue</small>
                </div>
                <div className="ap-stat-card">
                  <div className="ap-stat-icon green"><CheckCircle2 size={20} /></div>
                  <span>Completed assignments</span>
                  <strong>{completed}</strong>
                  <small>Already finished</small>
                </div>
              </div>

              {/* GEMINI RESPONSE */}

              {aiLoading && (
                <div className="ap-plan-card" style={{ marginBottom: 22 }}>
                  <div className="ap-card-heading">
                    <div>
                      <span className="cv-kicker"><Sparkles size={13} /> GEMINI AI PROCESSING</span>
                      <h2>Building your personalized study plan...</h2>
                      <p>Analyzing your assignments and deadlines. This may take a few seconds.</p>
                    </div>
                  </div>
                </div>
              )}

              {aiError && (
                <div className="ap-plan-card" style={{ marginBottom: 22 }}>
                  <div style={{ color: "#ff7777", display: "flex", gap: 12, alignItems: "center" }}>
                    <AlertCircle size={23} />
                    <div>
                      <strong>AI connection problem</strong>
                      <p>{aiError}</p>
                    </div>
                  </div>
                  <button className="ap-generate-button" onClick={generateStudyPlan} disabled={aiLoading}>
                    <RefreshCw size={16} /> Try again
                  </button>
                </div>
              )}

              {aiPlan && (
                <div className="ap-plan-card ai-response-card" style={{ marginBottom: 22 }}>
                  <div className="ap-card-heading">
                    <div>
                      <span className="cv-kicker"><Sparkles size={13} /> GEMINI GENERATED RESULT</span>
                      <h2>Your personalized AI study plan</h2>
                      <p>Generated using your current assignments and deadlines.</p>
                      {aiPlanModel && <small>AI model: {aiPlanModel}</small>}
                    </div>
                    <div className="ap-heading-icon"><BrainCircuit size={22} /></div>
                  </div>

                  <div className="ai-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {aiPlan}
                    </ReactMarkdown>
                  </div>

                  <button className="ap-generate-button" onClick={generateStudyPlan} disabled={aiLoading}>
                    <RefreshCw size={16} /> Regenerate study plan
                  </button>
                </div>
              )}

              <div className="ap-grid">
                <div className="ap-plan-card">
                  <div className="ap-card-heading">
                    <div>
                      <span className="cv-kicker"><Sparkles size={13} /> INTELLIGENT PRIORITIZATION</span>
                      <h2>Your recommended tasks</h2>
                      <p>Tasks are ordered by deadline and priority.</p>
                    </div>
                    <div className="ap-heading-icon"><BrainCircuit size={22} /></div>
                  </div>

                  {plannerTasks.length === 0 ? (
                    <div className="ap-empty">
                      <CheckCircle2 size={40} />
                      <h3>You're all caught up!</h3>
                      <p>There are no pending assignments. Add a new assignment to generate another study plan.</p>
                      <button onClick={() => openAddForm()}><Plus size={16} /> Add assignment</button>
                    </div>
                  ) : (
                    <div className="ap-task-list">
                      {plannerTasks.map((task, index) => {
                        const minutes = recommendedMinutes(task.priority);
                        const isUrgent = task.dueDate <= getIndiaTimeContext().today;

                        return (
                          <article className="ap-task" key={task.id}>
                            <div className="ap-task-number">{String(index + 1).padStart(2, "0")}</div>
                            <div className="ap-task-details">
                              <strong>{task.title}</strong>
                              <span>{task.subject}</span>
                              <div className="ap-task-meta">
                                <span><Clock3 size={13} /> {formatStudyTime(minutes)}</span>
                                <span className={`di-priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                                <span className={isUrgent ? "ap-urgent" : "ap-due"}>{isUrgent ? "Needs attention" : `Due ${displayDue(task.dueDate)}`}</span>
                              </div>
                            </div>
                            <button className="ap-complete-button" onClick={() => toggleTask(task.id)} title="Mark as completed" aria-label="Mark as completed">
                              <CheckCircle2 size={19} />
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

                <aside className="ap-side-column">
                  <div className="ap-recommendation">
                    <div className="ap-recommend-icon"><Zap size={21} /></div>
                    <span className="cv-kicker">SMART RECOMMENDATION</span>
                    <h2>Your next move.</h2>

                    {plannerTasks.length > 0 ? (
                      <>
                        <p>Focus on this assignment first:</p>
                        <strong className="ap-next-task">{plannerTasks[0].title}</strong>
                        <div className="ap-recommend-meta">
                          <span><Clock3 size={14} /> {formatStudyTime(recommendedMinutes(plannerTasks[0].priority))}</span>
                          <span className={`di-priority ${plannerTasks[0].priority.toLowerCase()}`}>{plannerTasks[0].priority} priority</span>
                        </div>
                      </>
                    ) : (
                      <p>All assignments are completed. Great work!</p>
                    )}

                    <div className="ap-tip">
                      <Sparkles size={17} />
                      <span>Try a focused 25-minute study session followed by a short break.</span>
                    </div>
                  </div>

                  <div className="ap-method">
                    <span className="cv-kicker">YOUR STUDY METHOD</span>
                    <h2>Make every session count.</h2>
                    <div className="ap-method-step"><span>01</span><div><strong>Prioritize</strong><small>Choose your most urgent task.</small></div></div>
                    <div className="ap-method-step"><span>02</span><div><strong>Focus</strong><small>Study without distractions.</small></div></div>
                    <div className="ap-method-step"><span>03</span><div><strong>Complete</strong><small>Mark your assignment finished.</small></div></div>
                  </div>
                </aside>
              </div>

              <footer className="di-footer"><span>© 2026 DEADLINEIQ</span><span>Built for students, powered by intelligence.</span><span><span className="di-live-dot" /> SYSTEM ONLINE</span></footer>
            </section>

          ) : active === "Analytics" ? (

            /* ANALYTICS */

            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker"><ChartNoAxesCombined size={15} /> ACADEMIC PERFORMANCE</div>
                  <h1>Your progress, <span>visualized.</span></h1>
                  <p>Understand your workload, completion rate, and assignment priorities.</p>
                </div>
              </div>

              <div className="as-summary-grid">
                <div className="as-summary-card"><span>Total assignments</span><strong>{tasks.length}</strong><small>All registered tasks</small></div>
                <div className="as-summary-card"><span>Completed</span><strong>{completed}</strong><small>Successfully finished</small></div>
                <div className="as-summary-card"><span>Pending</span><strong>{pending}</strong><small>Still in your workload</small></div>
                <div className="as-summary-card"><span>Completion rate</span><strong>{completionRate}%</strong><small>Overall progress</small></div>
              </div>

              <div className="ap-grid">
                <div className="ap-plan-card">
                  <div className="ap-card-heading">
                    <div>
                      <span className="cv-kicker"><TrendingUp size={14} /> COMPLETION OVERVIEW</span>
                      <h2>Assignment progress</h2>
                      <p>Your current completion breakdown.</p>
                    </div>
                  </div>

                  <div className="di-progress-row">
                    <div className="di-progress-ring" style={{ "--progress": `${completionRate}%` } as CSSProperties}>
                      <div><strong>{completionRate}%</strong><small>Done</small></div>
                    </div>
                    <div className="di-progress-legend">
                      <div><i className="done-dot" /> Completed <strong>{completed}</strong></div>
                      <div><i className="pending-dot" /> Pending <strong>{pending}</strong></div>
                    </div>
                  </div>
                </div>

                <div className="ap-plan-card">
                  <div className="ap-card-heading">
                    <div>
                      <span className="cv-kicker"><Target size={14} /> PRIORITY BREAKDOWN</span>
                      <h2>Pending priorities</h2>
                      <p>See where your attention is needed.</p>
                    </div>
                  </div>

                  <div className="ap-method-step"><span>H</span><div><strong>High priority</strong><small>{highPriorityCount} pending assignments</small></div></div>
                  <div className="ap-method-step"><span>M</span><div><strong>Medium priority</strong><small>{mediumPriorityCount} pending assignments</small></div></div>
                  <div className="ap-method-step"><span>L</span><div><strong>Low priority</strong><small>{lowPriorityCount} pending assignments</small></div></div>
                </div>
              </div>

              {/* GEMINI AI ANALYTICS */}

              <div className="ap-plan-card" style={{ marginBottom: 22 }}>
                <div className="ap-card-heading">
                  <div>
                    <span className="cv-kicker"><Sparkles size={13} /> AI PERFORMANCE ANALYSIS</span>
                    <h2>Ask Gemini to analyze your performance</h2>
                    <p>Get AI recommendations based on your current assignments and progress.</p>
                  </div>
                </div>

                <button
                  className="ap-generate-button"
                  onClick={generateAnalytics}
                  disabled={analyticsLoading}
                >
                  {analyticsLoading ? (
                    <RefreshCw size={17} />
                  ) : (
                    <BrainCircuit size={17} />
                  )}

                  {analyticsLoading
                    ? "Analyzing your progress..."
                    : aiAnalytics
                      ? "Regenerate AI analytics"
                      : "Generate AI analytics"}
                </button>

                {analyticsLoading && (
                  <div style={{ marginTop: 20 }}>
                    <span className="cv-kicker">GEMINI IS ANALYZING YOUR DATA</span>
                    <p>Reviewing your completion rate, pending work, deadlines and priorities...</p>
                  </div>
                )}

                {analyticsError && (
                  <div
                    style={{
                      color: "#ff7777",
                      marginTop: 16,
                      display: "flex",
                      flexDirection: "column",
                      gap: 12
                    }}
                  >
                    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      <AlertCircle size={20} />
                      <span>{analyticsError}</span>
                    </div>

                    <button
                      className="ap-generate-button"
                      onClick={generateAnalytics}
                      disabled={analyticsLoading}
                    >
                      <RefreshCw size={16} />
                      Try again
                    </button>
                  </div>
                )}

                {aiAnalytics && (
                  <div className="ai-response-card" style={{ marginTop: 22 }}>
                    <div className="ap-card-heading">
                      <div>
                        <span className="cv-kicker"><Sparkles size={13} /> GEMINI GENERATED RESULT</span>
                        <h2>Your academic performance analysis</h2>

                        {analyticsModel && (
                          <small>AI model: {analyticsModel}</small>
                        )}

                        {analyticsGeneratedAt && (
                          <small style={{ display: "block", marginTop: 7 }}>
                            <Clock3 size={13} style={{ display: "inline", verticalAlign: "middle" }} />
                            {" "}Generated on {analyticsGeneratedAt} (IST)
                          </small>
                        )}
                      </div>
                    </div>

                    <div className="ai-markdown">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {aiAnalytics}
                      </ReactMarkdown>
                    </div>
                  </div>
                )}
              </div>

              <div className="ap-plan-card">
                <div className="ap-card-heading">
                  <div>
                    <span className="cv-kicker"><CalendarDays size={14} /> UPCOMING WORKLOAD</span>
                    <h2>Next deadlines</h2>
                    <p>Your next three pending assignments.</p>
                  </div>
                </div>

                {upcomingTasks.length === 0 ? (
                  <div className="ap-empty"><CheckCircle2 size={35} /><h3>Nothing pending</h3><p>You have completed all your assignments.</p></div>
                ) : (
                  <div className="ap-task-list">
                    {upcomingTasks.map((task, index) => (
                      <article className="ap-task" key={task.id}>
                        <div className="ap-task-number">{String(index + 1).padStart(2, "0")}</div>
                        <div className="ap-task-details">
                          <strong>{task.title}</strong>
                          <span>{task.subject}</span>
                          <div className="ap-task-meta">
                            <span><Clock3 size={13} /> Due {displayDue(task.dueDate)}</span>
                            <span className={`di-priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                          </div>
                        </div>
                        <button className="ap-complete-button" onClick={() => toggleTask(task.id)} aria-label="Mark as completed"><CheckCircle2 size={19} /></button>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <footer className="di-footer"><span>© 2026 DEADLINEIQ</span><span>Built for students, powered by intelligence.</span><span><span className="di-live-dot" /> SYSTEM ONLINE</span></footer>
            </section>

          ) : active === "Settings" ? (

            /* SETTINGS */

            <section className="as-page">
              <div className="as-heading">
                <div>
                  <div className="cv-kicker"><Settings size={15} /> WORKSPACE PREFERENCES</div>
                  <h1>Workspace <span>settings.</span></h1>
                  <p>Manage your DEADLINEIQ workspace.</p>
                </div>
              </div>

              <div className="ap-plan-card">
                <div className="ap-card-heading">
                  <div><span className="cv-kicker">YOUR PROFILE</span><h2>Student Workspace</h2><p>Free account · DEADLINEIQ</p></div>
                  <div className="di-avatar">R</div>
                </div>
                <div className="ap-method-step"><span><BookOpen size={17} /></span><div><strong>Assignment management</strong><small>{tasks.length} assignments in your workspace.</small></div></div>
                <div className="ap-method-step"><span><CheckCircle2 size={17} /></span><div><strong>Completed assignments</strong><small>{completed} assignments completed so far.</small></div></div>
                <div className="ap-method-step"><span><Clock3 size={17} /></span><div><strong>Pending assignments</strong><small>{pending} assignments still need attention.</small></div></div>
              </div>

              <div className="ap-plan-card">
                <div className="ap-card-heading">
                  <div><span className="cv-kicker">DATA MANAGEMENT</span><h2>Workspace data</h2><p>Your current assignments are stored in page memory. They will reset when the page is refreshed.</p></div>
                </div>
                <button className="cv-add-button" onClick={() => openAddForm()}><Plus size={17} /> Add assignment</button>
              </div>

              <footer className="di-footer"><span>© 2026 DEADLINEIQ</span><span>Built for students, powered by intelligence.</span><span><span className="di-live-dot" /> SYSTEM ONLINE</span></footer>
            </section>

          ) : (

            /* OVERVIEW */

            <>
              <section className="di-welcome">
                <div>
                  <div className="di-eyebrow"><span className="di-live-dot" /> YOUR ACADEMIC COMMAND CENTER</div>
                  <h1>Stay ahead.<br /><span>Own your deadlines.</span></h1>
                  <p>Your academic life, organized intelligently. Let's make today count.</p>
                </div>

                <div className="di-date-card">
                  <CalendarDays size={19} />
                  <div><small>TODAY</small><strong>{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</strong></div>
                </div>
              </section>

              <section className="di-stats">
                <div className="di-stat-card"><div className="di-stat-top"><span>Total assignments</span><div className="di-stat-icon purple"><BookOpen /></div></div><strong>{tasks.length.toString().padStart(2, "0")}</strong><small><TrendingUp size={14} /> Your current workload</small></div>
                <div className="di-stat-card"><div className="di-stat-top"><span>Pending tasks</span><div className="di-stat-icon orange"><Clock3 /></div></div><strong>{pending.toString().padStart(2, "0")}</strong><small>Need your attention</small></div>
                <div className="di-stat-card"><div className="di-stat-top"><span>Completed</span><div className="di-stat-icon green"><CheckCircle2 /></div></div><strong>{completed.toString().padStart(2, "0")}</strong><small>Tasks finished</small></div>
                <div className="di-stat-card"><div className="di-stat-top"><span>Completion rate</span><div className="di-stat-icon blue"><Target /></div></div><strong>{completionRate}%</strong><small>Based on your assignments</small></div>
              </section>

              <section className="di-dashboard-grid">
                <div className="di-panel di-tasks-panel">
                  <div className="di-panel-heading">
                    <div><span className="di-section-kicker">YOUR WORKLOAD</span><h2>Assignments <span className="di-count">{tasks.length}</span></h2></div>
                    <button className="di-primary-button" onClick={() => openAddForm()}><Plus size={17} /> Add assignment</button>
                  </div>

                  <div className="di-task-filters">
                    <span className="di-filter-active">All tasks</span>
                    <span>Pending {pending}</span>
                    <span>Completed {completed}</span>
                  </div>

                  <div className="di-task-list">
                    {filteredTasks.length === 0 && <div className="di-empty">No assignments found.</div>}
                    {filteredTasks.map(task => (
                      <div className={`di-task ${task.completed ? "is-complete" : ""}`} key={task.id}>
                        <button className="di-check" onClick={() => toggleTask(task.id)} aria-label="Toggle completion">
                          {task.completed ? <CheckCircle2 size={21} /> : <Circle size={21} />}
                        </button>
                        <div className="di-task-info"><strong>{task.title}</strong><small>{task.subject}</small></div>
                        <span className={`di-priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                        <span className="di-due"><Clock3 size={14} /> {displayDue(task.dueDate)}</span>
                        <button className="di-delete" onClick={() => deleteTask(task.id)} aria-label="Delete assignment"><Trash2 size={16} /></button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="di-right-column">
                  <div className="di-panel di-ai-insight">
                    <div className="di-insight-heading"><div className="di-insight-icon"><Sparkles size={20} /></div><span>DEADLINEIQ INTELLIGENCE</span></div>
                    <h2>Your next move,<br /><span>made clearer.</span></h2>
                    <p>{pending > 0 ? `You have ${pending} pending assignments. Start with your highest-priority task to stay in control.` : "Great work! All your current assignments are completed."}</p>
                    <div className="di-insight-tip"><Zap size={17} /><span>Focus tip: Break large assignments into smaller, manageable sessions.</span></div>
                    <button onClick={() => setActive("AI Planner")}>Open AI planner <ArrowUpRight size={16} /></button>
                  </div>

                  <div className="di-panel di-progress-panel">
                    <div className="di-panel-heading"><div><span className="di-section-kicker">YOUR PERFORMANCE</span><h2>Progress overview</h2></div></div>
                    <div className="di-progress-row">
                      <div className="di-progress-ring" style={{ "--progress": `${completionRate}%` } as CSSProperties}>
                        <div><strong>{completionRate}%</strong><small>Done</small></div>
                      </div>
                      <div className="di-progress-legend">
                        <div><i className="done-dot" /> Completed <strong>{completed}</strong></div>
                        <div><i className="pending-dot" /> Pending <strong>{pending}</strong></div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <section className="di-bottom-row">
                <div className="di-panel di-deadline-panel">
                  <div className="di-panel-heading"><div><span className="di-section-kicker">DON'T MISS A THING</span><h2>Upcoming deadlines</h2></div><CalendarDays size={20} /></div>
                  {upcomingTasks.map(task => (
                    <div className="di-upcoming" key={task.id}>
                      <div className="di-upcoming-date"><strong>{new Date(task.dueDate + "T12:00:00").toLocaleDateString("en-IN", { day: "2-digit" })}</strong><small>{displayDue(task.dueDate)}</small></div>
                      <div><strong>{task.title}</strong><small>{task.subject}</small></div>
                      <span className={`di-priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                    </div>
                  ))}
                  {pending === 0 && <p className="di-empty">No pending deadlines.</p>}
                </div>

                <div className="di-panel di-focus-panel">
                  <div className="di-focus-orb"><BrainCircuit size={30} /></div>
                  <span className="di-section-kicker">THE DEADLINEIQ METHOD</span>
                  <h2>Plan smart.<br /><span>Submit on time.</span></h2>
                  <p>One organized workspace can make every semester feel more manageable.</p>
                  <div className="di-focus-tags"><span>01 · Organize</span><span>02 · Prioritize</span><span>03 · Complete</span></div>
                </div>
              </section>

              <footer className="di-footer"><span>© 2026 DEADLINEIQ</span><span>Built for students, powered by intelligence.</span><span><span className="di-live-dot" /> SYSTEM ONLINE</span></footer>
            </>
          )}
        </div>
      </main>

      {/* ADD / EDIT MODAL */}

      {showForm && (
        <div className="di-modal-backdrop" onClick={() => { setShowForm(false); setEditingId(null); }}>
          <form
            className="di-modal"
            onSubmit={addTask}
            onClick={e => e.stopPropagation()}
          >
            <div className="di-modal-heading">
              <div>
                <span className="di-section-kicker">BUILD YOUR WORKLOAD</span>
                <h2>{editingId !== null ? "Edit assignment" : "New assignment"}</h2>
              </div>
              <button type="button" onClick={() => { setShowForm(false); setEditingId(null); }} aria-label="Close form"><X /></button>
            </div>

            <label>
              Assignment title
              <input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Machine Learning report" required />
            </label>

            <label>
              Subject
              <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. Artificial Intelligence" required />
            </label>

            <label>
              Due date
              <input type="date" value={due} onChange={e => setDue(e.target.value)} required />
            </label>

            <label>
              Priority
              <select value={priority} onChange={e => setPriority(e.target.value as Priority)}>
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
            </label>

            <button className="di-primary-button di-submit" type="submit">
              {editingId !== null ? <><Pencil size={16} /> Save changes</> : <><Plus size={17} /> Create assignment</>}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
