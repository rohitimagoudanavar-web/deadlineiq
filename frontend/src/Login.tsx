
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  BrainCircuit,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  GraduationCap,
  BookOpen,
  LockKeyhole,
  Mail,
  Sparkles,
  ArrowLeft,
  CheckCircle2,
  LoaderCircle,
} from "lucide-react";
import {
  API_URL,
  getFriendlyError,
  parseJsonResponse,
  saveAuthSession,
  type AuthUser,
  type UserRole,
} from "./api";
import "./Login.css";

const roles: {
  id: UserRole;
  label: string;
  icon: typeof GraduationCap;
}[] = [
  { id: "student", label: "Student", icon: GraduationCap },
  { id: "teacher", label: "Teacher", icon: BookOpen },
  { id: "admin", label: "Admin", icon: ShieldCheck },
];

function Login() {
  const navigate = useNavigate();
  const [role, setRole] = useState<UserRole>("student");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const data = await parseJsonResponse<{
        success?: boolean;
        error?: string;
        token?: string;
        user?: AuthUser;
      }>(response);

      if (!response.ok || !data.success || !data.token || !data.user) {
        throw new Error(data.error || "Unable to log in.");
      }

      if (data.user.role !== role) {
        throw new Error(
          `This account is registered as ${data.user.role}. Please select the correct login type.`
        );
      }

      saveAuthSession(data.token, data.user);

      if (role === "student") {
        navigate("/dashboard", { replace: true });
      } else if (role === "teacher") {
        navigate("/teacher", { replace: true });
      } else {
        navigate("/admin", { replace: true });
      }
    } catch (err) {
      setError(
        getFriendlyError(err, "Something went wrong. Please try again.")
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-noise" />
      <div className="login-grid" />

      <div className="login-orb login-orb-one" />
      <div className="login-orb login-orb-two" />
      <div className="login-orb login-orb-three" />

      <Link to="/" className="login-brand">
        <span className="login-brand-icon">
          <BrainCircuit size={23} />
        </span>
        <span>
          DEADLINE<span>IQ</span>
          <small>ACADEMIC INTELLIGENCE</small>
        </span>
      </Link>

      <div className="login-layout">
        <motion.section
          className="login-visual"
          initial={{ opacity: 0, x: -35 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.8 }}
        >
          <div className="visual-eyebrow">
            <span className="visual-live-dot" />
            YOUR ACADEMIC INTELLIGENCE SYSTEM
          </div>

          <h1>
            Think ahead.
            <br />
            <span>Stay ahead.</span>
          </h1>

          <p className="visual-description">
            Your academic world, intelligently connected.
            Track assignments, manage deadlines and turn
            every challenge into measurable progress.
          </p>

          <div className="orbital-stage">
            <div className="orbit orbit-outer" />
            <div className="orbit orbit-middle" />
            <div className="orbit orbit-inner" />

            <div className="orbit-node node-one">
              <BrainCircuit size={18} />
            </div>
            <div className="orbit-node node-two">
              <CalendarDaysIcon />
            </div>
            <div className="orbit-node node-three">
              <TargetIcon />
            </div>

            <motion.div
              className="core-glow"
              animate={{
                scale: [1, 1.07, 1],
                rotate: [0, 8, -8, 0],
              }}
              transition={{
                duration: 7,
                repeat: Infinity,
                ease: "easeInOut",
              }}
            >
              <div className="core-inner">
                <BrainCircuit size={55} />
                <span>IQ</span>
              </div>
            </motion.div>

            <motion.div
              className="visual-particle particle-one"
              animate={{ y: [0, -18, 0], opacity: [0.4, 1, 0.4] }}
              transition={{ duration: 3.5, repeat: Infinity }}
            />
            <motion.div
              className="visual-particle particle-two"
              animate={{ y: [0, 15, 0], opacity: [0.3, 1, 0.3] }}
              transition={{ duration: 4, repeat: Infinity }}
            />
            <motion.div
              className="visual-particle particle-three"
              animate={{ x: [0, 12, 0], opacity: [0.3, 1, 0.3] }}
              transition={{ duration: 3, repeat: Infinity }}
            />
          </div>

          <div className="visual-stats">
            <div>
              <Sparkles size={17} />
              <span>AI-powered planning</span>
            </div>
            <div>
              <ShieldCheck size={17} />
              <span>Secure academic workspace</span>
            </div>
          </div>
        </motion.section>

        <motion.section
          className="login-panel"
          initial={{ opacity: 0, y: 25, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.15 }}
        >
          <div className="panel-topline">
            <span className="panel-indicator" />
            SECURE ACCESS PORTAL
            <span className="panel-version">v1.0</span>
          </div>

          <div className="panel-heading">
            <span className="panel-icon">
              <LockKeyhole size={21} />
            </span>
            <h2>Welcome back.</h2>
            <p>Sign in to continue to your workspace.</p>
          </div>

          <div className="role-heading">
            <span>SELECT YOUR ACCOUNT</span>
            <span>01 / 03</span>
          </div>

          <div className="role-selector">
            {roles.map((item) => {
              const Icon = item.icon;

              return (
                <button
                  type="button"
                  key={item.id}
                  className={`role-option ${
                    role === item.id ? "active" : ""
                  }`}
                  onClick={() => {
                    setRole(item.id);
                    setError("");
                  }}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <form className="login-form" onSubmit={handleLogin}>
            <label htmlFor="login-email">EMAIL ADDRESS</label>
            <div className="login-input-wrap">
              <Mail size={18} />
              <input
                id="login-email"
                type="email"
                placeholder="Enter your email address"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </div>

            <div className="password-label-row">
              <label htmlFor="login-password">PASSWORD</label>
              <span>Protected access</span>
            </div>

            <div className="login-input-wrap">
              <LockKeyhole size={18} />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  className="login-error"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              type="submit"
              className="login-submit"
              disabled={loading}
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
            >
              {loading ? (
                <>
                  <LoaderCircle className="login-spinner" size={19} />
                  Authenticating...
                </>
              ) : (
                <>
                  Access workspace
                  <ArrowRight size={19} />
                </>
              )}
            </motion.button>
          </form>

          <div className="login-divider">
            <span />
            <small>DEADLINEIQ ACCESS</small>
            <span />
          </div>

          {role === "student" ? (
            <p className="register-prompt">
              New to DEADLINEIQ?
              <Link to="/register">
                Create student account <ArrowRight size={14} />
              </Link>
            </p>
          ) : (
            <p className="register-prompt role-notice">
              {role === "teacher"
                ? "Teacher accounts are provided by your administrator."
                : "Administrator access is restricted to authorized accounts."}
            </p>
          )}

          <div className="panel-security">
            <ShieldCheck size={15} />
            Your account is protected with secure authentication.
          </div>
        </motion.section>
      </div>

      <footer className="login-footer">
        <Link to="/" className="back-home">
          <ArrowLeft size={15} /> Back to home
        </Link>
        <span>© 2026 DEADLINEIQ · BUILT FOR SMARTER ACADEMICS</span>
        <span className="footer-secure">
          <CheckCircle2 size={14} /> SYSTEM SECURE
        </span>
      </footer>
    </main>
  );
}

function CalendarDaysIcon() {
  return <BookOpen size={18} />;
}

function TargetIcon() {
  return <Sparkles size={18} />;
}

export default Login;
