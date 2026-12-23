
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  FileText,
  Menu,
  ShieldCheck,
  Sparkles,
  Target,
  Zap,
} from "lucide-react";
import Scene3D from "./Scene3D";
import "./index.css";

const features = [
  {
    icon: FileText,
    number: "01",
    title: "AI Assignment Scanner",
    description: "Transform assignment PDFs and notices into organized academic tasks.",
  },
  {
    icon: BrainCircuit,
    number: "02",
    title: "Intelligent AI Planner",
    description: "Create personalized schedules and break complex work into smaller steps.",
  },
  {
    icon: Target,
    number: "03",
    title: "Predictive Risk Engine",
    description: "Identify deadline risks and prioritize the work that matters.",
  },
  {
    icon: CalendarDays,
    number: "04",
    title: "Smart Calendar",
    description: "See your entire academic workload in one intelligent workspace.",
  },
  {
    icon: Zap,
    number: "05",
    title: "Smart Automation",
    description: "Adapt reminders and schedules as your academic workload changes.",
  },
  {
    icon: ShieldCheck,
    number: "06",
    title: "Submission Vault",
    description: "Keep your submission receipts and academic history organized.",
  },
];

function App() {
  return (
    <main>
      <nav className="navbar">
        <a href="#" className="brand">
          <span className="brand-symbol"><BrainCircuit size={23} /></span>
          DEADLINE<span className="brand-purple">IQ</span>
        </a>

        <div className="nav-links">
          <a href="#features">Platform</a>
          <a href="#workflow">How it works</a>
          <a href="#about">Our vision</a>
        </div>

        <div className="nav-right">
          <Link to="/login" className="nav-login">Sign in</Link>
          <Link to="/register" className="nav-start">
            Get Started <ArrowUpRight size={15} />
          </Link>
        </div>

        <button className="mobile-menu" aria-label="Menu">
          <Menu />
        </button>
      </nav>

      <section className="hero">
        <div className="hero-grid" />
        <div className="hero-glow" />

        <motion.div
          className="hero-content"
          initial={{ opacity: 0, y: 35 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9 }}
        >
          <div className="hero-tag">
            <span className="live-dot" />
            NEXT GENERATION ACADEMIC INTELLIGENCE
          </div>

          <h1>
            Your deadlines.
            <br />
            <span>Under control.</span>
          </h1>

          <p className="hero-description">
            An intelligent academic command center that understands
            your assignments, predicts deadline risks and turns
            academic chaos into a clear plan.
          </p>

          <div className="hero-actions">
            <Link to="/register" className="hero-primary">
              Create student account <ArrowRight size={18} />
            </Link>
            <Link to="/login" className="hero-secondary">
              <span className="play-icon">↗</span>
              Sign in to workspace
            </Link>
          </div>

          <div className="hero-proof">
            <div><CheckCircle2 /> AI powered intelligence</div>
            <div><CheckCircle2 /> Smart academic planning</div>
          </div>
        </motion.div>

        <div className="visual-area">
          <Scene3D />

          <motion.div
            className="floating-card card-top"
            animate={{ y: [0, -12, 0] }}
            transition={{ duration: 4, repeat: Infinity }}
          >
            <div className="floating-icon purple"><BrainCircuit /></div>
            <div>
              <small>AI INTELLIGENCE</small>
              <strong>Analyzing workload</strong>
            </div>
            <span className="online-dot" />
          </motion.div>

          <motion.div
            className="floating-card card-left"
            animate={{ y: [0, 10, 0] }}
            transition={{ duration: 5, repeat: Infinity }}
          >
            <div className="floating-icon blue"><CalendarDays /></div>
            <div>
              <small>NEXT DEADLINE</small>
              <strong>Java Assignment</strong>
              <span>Tomorrow · 11:59 PM</span>
            </div>
          </motion.div>

          <motion.div
            className="floating-card card-right"
            animate={{ y: [0, -9, 0] }}
            transition={{ duration: 4.5, repeat: Infinity }}
          >
            <div className="risk-number">82</div>
            <div>
              <small>DEADLINE RISK</small>
              <strong>Needs attention</strong>
            </div>
          </motion.div>

          <motion.div
            className="floating-card card-bottom"
            animate={{ y: [0, 8, 0] }}
            transition={{ duration: 5, repeat: Infinity }}
          >
            <Sparkles size={17} />
            <span>AI has prepared your daily action plan.</span>
          </motion.div>
        </div>

        <div className="hero-bottom-label">
          <span>01 / INTELLIGENCE</span>
          <span>DESIGNED FOR ACADEMIC SUCCESS</span>
        </div>
      </section>

      <section className="features-section" id="features">
        <div className="section-intro">
          <div>
            <span className="section-label">THE DEADLINEIQ ECOSYSTEM</span>
            <h2>
              Not another reminder.
              <br />
              <span>An intelligent advantage.</span>
            </h2>
          </div>
          <p>
            Everything you need to manage academic commitments,
            understand priorities and stay ahead of every deadline.
          </p>
        </div>

        <div className="feature-grid">
          {features.map((feature, index) => {
            const Icon = feature.icon;

            return (
              <motion.article
                className="feature-card"
                key={feature.number}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1 }}
                whileHover={{ y: -9 }}
              >
                <div className="feature-top">
                  <div className="feature-icon"><Icon /></div>
                  <span>{feature.number}</span>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
                <ArrowUpRight className="feature-arrow" />
              </motion.article>
            );
          })}
        </div>
      </section>

      <section className="workflow-section" id="workflow">
        <span className="section-label">A SMARTER WAY TO WORK</span>
        <h2>From academic chaos to clarity.</h2>

        <div className="workflow-grid">
          <div><span>01</span><FileText /><h3>Capture</h3><p>Upload an assignment or notice.</p></div>
          <div><span>02</span><BrainCircuit /><h3>Understand</h3><p>AI extracts important details.</p></div>
          <div><span>03</span><Target /><h3>Prioritize</h3><p>Understand workload and risk.</p></div>
          <div><span>04</span><CheckCircle2 /><h3>Complete</h3><p>Follow the plan and track submissions.</p></div>
        </div>
      </section>

      <section className="final-section" id="about">
        <div className="final-glow" />
        <Sparkles size={30} />
        <span className="section-label">YOUR ACADEMIC FUTURE STARTS HERE</span>
        <h2>Make every deadline<br /><span>an opportunity.</span></h2>
        <p>Less last-minute stress. More intelligent progress.</p>
        <a href="#features" className="hero-primary">
          Explore DEADLINEIQ <ArrowRight size={18} />
        </a>
      </section>

      <footer>
        <a href="#" className="brand">
          <span className="brand-symbol"><BrainCircuit size={21} /></span>
          DEADLINE<span className="brand-purple">IQ</span>
        </a>
        <span>© 2026 DEADLINEIQ · Academic Intelligence Platform</span>
      </footer>
    </main>
  );
}

export default App;