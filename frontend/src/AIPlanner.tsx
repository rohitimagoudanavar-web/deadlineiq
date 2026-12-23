import { useMemo, useState } from "react";
import {
  BrainCircuit,
  Sparkles,
  Zap,
  Clock3,
  Target,
  CheckCircle2,
  Circle,
  RefreshCw,
  BookOpen,
  CalendarDays,
  TrendingUp
} from "lucide-react";

type Priority = "High" | "Medium" | "Low";

type Task = {
  id: number;
  title: string;
  subject: string;
  dueDate: string;
  priority: Priority;
  completed: boolean;
};

type AIPlannerProps = {
  tasks: Task[];
};

export default function AIPlanner({ tasks }: AIPlannerProps) {
  const [studyHours, setStudyHours] = useState(4);
  const [refreshed, setRefreshed] = useState(false);

  const pendingTasks = useMemo(() => {
    return tasks
      .filter(task => !task.completed)
      .sort((a, b) => {
        const priorityValue = { High: 1, Medium: 2, Low: 3 };
        const priorityDifference =
          priorityValue[a.priority] - priorityValue[b.priority];

        if (priorityDifference !== 0) return priorityDifference;
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [tasks]);

  const urgentTasks = pendingTasks.filter(task => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dueDate = new Date(task.dueDate + "T00:00:00");
    return dueDate <= today;
  });

  const totalMinutes = studyHours * 60;
  const minutesPerTask = pendingTasks.length
    ? Math.floor(totalMinutes / pendingTasks.length)
    : 0;

  const completionRate = tasks.length
    ? Math.round(
        (tasks.filter(task => task.completed).length / tasks.length) * 100
      )
    : 0;

  function formatDate(date: string) {
    return new Date(date + "T12:00:00").toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short"
    });
  }

  function refreshPlan() {
    setRefreshed(true);
    window.setTimeout(() => setRefreshed(false), 1800);
  }

  const styles = {
    page: {
      color: "#f1f2ff",
      maxWidth: "1450px",
      margin: "0 auto",
      padding: "25px 0 35px"
    },
    card: {
      background: "linear-gradient(145deg,#151a2d,#101525)",
      border: "1px solid #252d49",
      borderRadius: "18px",
      padding: "24px",
      boxShadow: "0 12px 35px rgba(0,0,0,.16)"
    } as React.CSSProperties,
    muted: { color: "#929bb5" },
    purple: { color: "#a995ff" }
  };

  return (
    <section style={styles.page}>
      {/* HEADER */}
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 20,
        marginBottom: 30
      }}>
        <div>
          <div style={{
            color: "#a995ff",
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: 2,
            display: "flex",
            alignItems: "center",
            gap: 9,
            marginBottom: 15
          }}>
            <BrainCircuit size={17} />
            DEADLINEIQ INTELLIGENCE ENGINE
          </div>

          <h1 style={{
            fontSize: "clamp(28px,4vw,38px)",
            margin: "0 0 10px",
            fontWeight: 800
          }}>
            Your study plan, <span style={styles.purple}>optimized.</span>
          </h1>

          <p style={{ ...styles.muted, margin: 0, fontSize: 14 }}>
            Turn your deadlines into a smarter daily study strategy.
          </p>
        </div>

        <button
          onClick={refreshPlan}
          style={{
            background: "#8065ee",
            color: "white",
            border: 0,
            padding: "13px 18px",
            borderRadius: 10,
            fontWeight: 700,
            cursor: "pointer",
            display: "flex",
            gap: 9,
            alignItems: "center"
          }}
        >
          <RefreshCw size={16} />
          {refreshed ? "Plan refreshed!" : "Refresh study plan"}
        </button>
      </div>

      {/* INTRO BANNER */}
      <div style={{
        ...styles.card,
        background: "radial-gradient(circle at 90% 20%,#39306c 0%,#191b37 38%,#111729 100%)",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 25,
        flexWrap: "wrap",
        marginBottom: 22
      }}>
        <div style={{ flex: 1, minWidth: 230 }}>
          <div style={{
            display: "inline-flex",
            gap: 8,
            alignItems: "center",
            color: "#75e5c3",
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: 1.3,
            marginBottom: 17
          }}>
            <span>●</span> PLANNER ACTIVE
          </div>

          <h2 style={{ fontSize: 25, margin: "0 0 10px" }}>
            Study smarter.<br />Finish stronger.
          </h2>

          <p style={{
            ...styles.muted,
            maxWidth: 540,
            lineHeight: 1.7,
            fontSize: 14,
            margin: 0
          }}>
            Your planner analyzes your pending assignments, deadlines,
            and priorities to organize your next steps.
          </p>
        </div>

        <div style={{
          width: 115,
          height: 115,
          borderRadius: "50%",
          background: "rgba(166,139,255,.13)",
          border: "1px solid rgba(166,139,255,.35)",
          display: "grid",
          placeItems: "center",
          color: "#b5a4ff"
        }}>
          <BrainCircuit size={65} />
        </div>
      </div>

      {/* SUMMARY CARDS */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))",
        gap: 15,
        marginBottom: 22
      }}>
        {[
          {
            icon: <BookOpen size={21} />,
            label: "Tasks to complete",
            value: pendingTasks.length,
            note: "Pending assignments",
            color: "#a995ff"
          },
          {
            icon: <Clock3 size={21} />,
            label: "Recommended study time",
            value: `${studyHours} hrs`,
            note: "Your daily study target",
            color: "#66caff"
          },
          {
            icon: <Zap size={21} />,
            label: "Urgent assignments",
            value: urgentTasks.length,
            note: "Due today or overdue",
            color: "#ffad75"
          },
          {
            icon: <TrendingUp size={21} />,
            label: "Overall progress",
            value: `${completionRate}%`,
            note: "Completed assignments",
            color: "#67dfb2"
          }
        ].map((item, index) => (
          <div key={index} style={styles.card}>
            <div style={{
              color: item.color,
              marginBottom: 17
            }}>
              {item.icon}
            </div>
            <div style={{ ...styles.muted, fontSize: 12 }}>
              {item.label}
            </div>
            <div style={{
              fontSize: 27,
              fontWeight: 800,
              margin: "8px 0"
            }}>
              {item.value}
            </div>
            <div style={{ ...styles.muted, fontSize: 11 }}>
              {item.note}
            </div>
          </div>
        ))}
      </div>

      {/* MAIN CONTENT */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "minmax(0,1.5fr) minmax(260px,1fr)",
        gap: 20,
        alignItems: "start"
      }}>
        {/* PRIORITY TASKS */}
        <div style={styles.card}>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 22
          }}>
            <div>
              <div style={{
                ...styles.purple,
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: 1.5
              }}>
                SMART PRIORITIZATION
              </div>
              <h2 style={{ fontSize: 20, margin: "8px 0 0" }}>
                Your priority tasks
              </h2>
            </div>
            <Target size={23} color="#a995ff" />
          </div>

          {pendingTasks.length === 0 ? (
            <div style={{
              textAlign: "center",
              padding: "35px 10px",
              color: "#75dfb5"
            }}>
              <CheckCircle2 size={38} />
              <h3>Everything is completed!</h3>
              <p style={styles.muted}>
                Add another assignment whenever you need.
              </p>
            </div>
          ) : (
            pendingTasks.map((task, index) => {
              const priorityColor =
                task.priority === "High" ? "#ff8d8d" :
                task.priority === "Medium" ? "#ffc477" : "#70dcb4";

              return (
                <div key={task.id} style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 13,
                  padding: "16px 0",
                  borderBottom: "1px solid #252d43"
                }}>
                  <div style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: "#292447",
                    color: "#b5a4ff",
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                    fontWeight: 800,
                    fontSize: 13
                  }}>
                    {String(index + 1).padStart(2, "0")}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{
                      display: "block",
                      fontSize: 13,
                      marginBottom: 5
                    }}>
                      {task.title}
                    </strong>
                    <span style={{
                      ...styles.muted,
                      fontSize: 11
                    }}>
                      {task.subject} · Due {formatDate(task.dueDate)}
                    </span>
                  </div>

                  <span style={{
                    color: priorityColor,
                    background: `${priorityColor}18`,
                    border: `1px solid ${priorityColor}44`,
                    borderRadius: 20,
                    padding: "5px 9px",
                    fontSize: 10,
                    fontWeight: 800,
                    whiteSpace: "nowrap"
                  }}>
                    {task.priority}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* STUDY SETTINGS */}
        <div style={{ display: "grid", gap: 20 }}>
          <div style={styles.card}>
            <div style={{
              ...styles.purple,
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: 1.5
            }}>
              PERSONALIZE YOUR PLAN
            </div>

            <h2 style={{ fontSize: 19, margin: "9px 0" }}>
              Daily study hours
            </h2>

            <p style={{
              ...styles.muted,
              fontSize: 12,
              lineHeight: 1.6
            }}>
              Set how much time you can dedicate to studying every day.
            </p>

            <div style={{
              fontSize: 35,
              fontWeight: 800,
              color: "#ad9aff",
              margin: "20px 0 8px"
            }}>
              {studyHours} <span style={{ fontSize: 15 }}>hours</span>
            </div>

            <input
              type="range"
              min="1"
              max="12"
              value={studyHours}
              onChange={e => setStudyHours(Number(e.target.value))}
              style={{
                width: "100%",
                accentColor: "#9678ff",
                cursor: "pointer"
              }}
            />

            <div style={{
              display: "flex",
              justifyContent: "space-between",
              ...styles.muted,
              fontSize: 11
            }}>
              <span>1 hour</span>
              <span>12 hours</span>
            </div>

            <div style={{
              background: "#25213e",
              padding: 14,
              borderRadius: 11,
              marginTop: 20
            }}>
              <div style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: "#c1b2ff",
                fontSize: 12,
                fontWeight: 700
              }}>
                <Clock3 size={16} />
                Estimated study allocation
              </div>
              <strong style={{
                display: "block",
                fontSize: 22,
                marginTop: 9
              }}>
                {Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m
              </strong>
              <small style={styles.muted}>
                {pendingTasks.length
                  ? `${minutesPerTask} minutes per pending task`
                  : "No pending tasks right now"}
              </small>
            </div>
          </div>

          <div style={{
            ...styles.card,
            background: "linear-gradient(145deg,#192c32,#121c2b)"
          }}>
            <div style={{
              display: "flex",
              gap: 9,
              alignItems: "center",
              color: "#76e0bd",
              fontWeight: 800,
              fontSize: 11,
              letterSpacing: 1
            }}>
              <Sparkles size={17} />
              SMART STUDY TIP
            </div>

            <h3 style={{ fontSize: 17, margin: "15px 0 8px" }}>
              Focus on one task at a time.
            </h3>

            <p style={{
              ...styles.muted,
              fontSize: 12,
              lineHeight: 1.7,
              margin: 0
            }}>
              Start with your highest-priority assignment. Divide large
              tasks into smaller sessions and take short breaks.
            </p>
          </div>
        </div>
      </div>

      {/* STUDY SESSION PLAN */}
      <div style={{ ...styles.card, marginTop: 22 }}>
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginBottom: 20
        }}>
          <CalendarDays color="#a995ff" size={21} />
          <div>
            <div style={{
              ...styles.purple,
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: 1.4
            }}>
              YOUR DAILY ROUTINE
            </div>
            <h2 style={{ fontSize: 19, margin: "5px 0 0" }}>
              Recommended study sessions
            </h2>
          </div>
        </div>

        {pendingTasks.length === 0 ? (
          <p style={styles.muted}>
            Add pending assignments to generate your study sessions.
          </p>
        ) : (
          pendingTasks.slice(0, 4).map((task, index) => (
            <div key={task.id} style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              padding: "14px 0",
              borderBottom: "1px solid #252d43"
            }}>
              <div style={{
                color: "#a995ff",
                background: "#292447",
                padding: 10,
                borderRadius: 10
              }}>
                {index === 0 ? <Zap size={19} /> : <Circle size={19} />}
              </div>

              <div style={{ flex: 1 }}>
                <strong style={{ fontSize: 13 }}>
                  {task.title}
                </strong>
                <div style={{
                  ...styles.muted,
                  fontSize: 11,
                  marginTop: 5
                }}>
                  {task.subject}
                </div>
              </div>

              <span style={{
                color: "#b5a4ff",
                fontSize: 12,
                fontWeight: 700
              }}>
                {minutesPerTask} min
              </span>
            </div>
          ))
        )}
      </div>

      <div style={{
        display: "flex",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: 10,
        color: "#68738e",
        fontSize: 10,
        letterSpacing: 1,
        marginTop: 25
      }}>
        <span>© 2026 DEADLINEIQ</span>
        <span>STUDY PLANNER ACTIVE</span>
      </div>
    </section>
  );
}