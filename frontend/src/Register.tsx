import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  BrainCircuit,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  GraduationCap,
  Mail,
  LockKeyhole,
  User,
  Hash,
  Building2,
  CalendarRange,
  Sparkles,
  CheckCircle2,
  LoaderCircle,
} from "lucide-react";
import {
  API_URL,
  getFriendlyError,
  parseJsonResponse,
  saveAuthSession,
  type AuthUser,
} from "./api";
import "./Login.css";

const BRANCH_OPTIONS = [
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

const SEMESTER_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8];

export default function Register() {
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [usn, setUsn] = useState("");
  const [email, setEmail] = useState("");
  const [branch, setBranch] = useState("CSE");
  const [semester, setSemester] = useState("1");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!fullName.trim() || !usn.trim() || !email.trim() || !password) {
      setError("Please fill in all required fields.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          usn: usn.trim().toUpperCase(),
          email: email.trim().toLowerCase(),
          branch,
          semester: Number(semester),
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
        throw new Error(data.error || "Unable to create your account.");
      }

      saveAuthSession(data.token, data.user);
      setSuccess("Account created successfully! Redirecting to your workspace...");

      window.setTimeout(() => {
        navigate("/dashboard", { replace: true });
      }, 650);
    } catch (err) {
      setError(
        getFriendlyError(err, "Unable to create account. Please try again.")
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

      <div className="login-layout register-layout">
        <motion.section
          className="login-visual"
          initial={{ opacity: 0, x: -35 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.8 }}
        >
          <div className="visual-eyebrow">
            <span className="visual-live-dot" />
            STUDENT REGISTRATION
          </div>

          <h1>
            Start smart.
            <br />
            <span>Stay on time.</span>
          </h1>

          <p className="visual-description">
            Create your student account to track distributed assignments,
            monitor submission status, and plan smarter with Gemini AI.
          </p>

          <div className="orbital-stage">
            <div className="orbit orbit-outer" />
            <div className="orbit orbit-middle" />
            <div className="orbit orbit-inner" />

            <div className="orbit-node node-one">
              <GraduationCap size={18} />
            </div>
            <div className="orbit-node node-two">
              <BrainCircuit size={18} />
            </div>
            <div className="orbit-node node-three">
              <Sparkles size={18} />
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
                <GraduationCap size={48} />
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
          </div>

          <div className="visual-stats">
            <div>
              <Sparkles size={17} />
              <span>AI study plans & analytics</span>
            </div>
            <div>
              <ShieldCheck size={17} />
              <span>Unique USN verification</span>
            </div>
          </div>
        </motion.section>

        <motion.section
          className="login-panel register-panel"
          initial={{ opacity: 0, y: 25, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.15 }}
        >
          <div className="panel-topline">
            <span className="panel-indicator" />
            STUDENT ACCOUNT SETUP
            <span className="panel-version">v1.0</span>
          </div>

          <div className="panel-heading register-heading">
            <span className="panel-icon">
              <GraduationCap size={21} />
            </span>
            <h2>Create account.</h2>
            <p>
              Register as a student. Teacher and admin accounts are created by
              your administrator.
            </p>
          </div>

          <form className="login-form register-form" onSubmit={handleRegister}>
            <div className="register-grid">
              <div className="register-field">
                <label htmlFor="reg-name">FULL NAME</label>
                <div className="login-input-wrap">
                  <User size={17} />
                  <input
                    id="reg-name"
                    type="text"
                    placeholder="e.g. Rohit Kumar"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    autoComplete="name"
                    required
                  />
                </div>
              </div>

              <div className="register-field">
                <label htmlFor="reg-usn">USN</label>
                <div className="login-input-wrap">
                  <Hash size={17} />
                  <input
                    id="reg-usn"
                    type="text"
                    placeholder="e.g. 1RV23CS001"
                    value={usn}
                    onChange={(event) =>
                      setUsn(event.target.value.toUpperCase())
                    }
                    required
                  />
                </div>
              </div>
            </div>

            <div className="register-field">
              <label htmlFor="reg-email">EMAIL ADDRESS</label>
              <div className="login-input-wrap">
                <Mail size={17} />
                <input
                  id="reg-email"
                  type="email"
                  placeholder="Enter your email address"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div className="register-grid">
              <div className="register-field">
                <label htmlFor="reg-branch">BRANCH</label>
                <div className="login-input-wrap">
                  <Building2 size={17} />
                  <select
                    id="reg-branch"
                    className="login-select"
                    value={branch}
                    onChange={(event) => setBranch(event.target.value)}
                  >
                    {BRANCH_OPTIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="register-field">
                <label htmlFor="reg-semester">SEMESTER</label>
                <div className="login-input-wrap">
                  <CalendarRange size={17} />
                  <select
                    id="reg-semester"
                    className="login-select"
                    value={semester}
                    onChange={(event) => setSemester(event.target.value)}
                  >
                    {SEMESTER_OPTIONS.map((sem) => (
                      <option key={sem} value={String(sem)}>
                        Semester {sem}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="register-grid">
              <div className="register-field">
                <label htmlFor="reg-password">PASSWORD</label>
                <div className="login-input-wrap">
                  <LockKeyhole size={17} />
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Min. 6 characters"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div className="register-field">
                <label htmlFor="reg-confirm">CONFIRM PASSWORD</label>
                <div className="login-input-wrap">
                  <LockKeyhole size={17} />
                  <input
                    id="reg-confirm"
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() =>
                      setShowConfirmPassword(!showConfirmPassword)
                    }
                    aria-label={
                      showConfirmPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={17} />
                    ) : (
                      <Eye size={17} />
                    )}
                  </button>
                </div>
              </div>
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

              {success && (
                <motion.div
                  className="login-success"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  {success}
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
                  Creating account...
                </>
              ) : (
                <>
                  Create student account
                  <ArrowRight size={19} />
                </>
              )}
            </motion.button>
          </form>

          <div className="login-divider">
            <span />
            <small>ALREADY REGISTERED?</small>
            <span />
          </div>

          <p className="register-prompt">
            Already have an account?
            <Link to="/login">
              Sign in <ArrowRight size={14} />
            </Link>
          </p>

          <div className="panel-security">
            <ShieldCheck size={15} />
            Your password is encrypted and stored securely.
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
