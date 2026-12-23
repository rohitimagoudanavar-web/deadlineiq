import { spawn } from "node:child_process";
import path from "node:path";

const root = path.resolve(process.cwd());

// Start the backend (Express + PostgreSQL + Gemini AI) on port 8000.
const backend = spawn(
  process.execPath,
  [path.join(root, "backend", "server.js")],
  {
    cwd: path.join(root, "backend"),
    env: { ...process.env, PORT: process.env.PORT || "8000" },
    stdio: ["ignore", "pipe", "pipe"],
  }
);

// Start the frontend (Vite dev server) on port 5173.
const frontend = spawn(
  process.execPath,
  [path.join(root, "frontend", "node_modules", ".bin", "vite")],
  {
    cwd: path.join(root, "frontend"),
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"],
  }
);

let shutdown = false;

function log(prefix, data) {
  const text = data.toString().replace(/\n$/, "");
  if (text.trim()) {
    process.stdout.write(`[${prefix}] ${text}\n`);
  }
}

backend.stdout.on("data", (d) => log("backend", d));
backend.stderr.on("data", (d) => log("backend", d));
frontend.stdout.on("data", (d) => log("frontend", d));
frontend.stderr.on("data", (d) => log("frontend", d));

function stop(code) {
  if (shutdown) return;
  shutdown = true;
  process.stdout.write("\nShutting down DEADLINEIQ...\n");
  for (const proc of [backend, frontend]) {
    try {
      proc.kill("SIGTERM");
    } catch {}
  }
  setTimeout(() => {
    for (const proc of [backend, frontend]) {
      try {
        proc.kill("SIGKILL");
      } catch {}
    }
    process.exit(code);
  }, 5000).unref();
}

backend.on("exit", (code) => {
  if (!shutdown) {
    process.stdout.write(`\nBackend exited with code ${code}\n`);
    stop(code !== null && code !== undefined ? code : 1);
  }
});

frontend.on("exit", (code) => {
  if (!shutdown) {
    process.stdout.write(`\nFrontend exited with code ${code}\n`);
    stop(code !== null && code !== undefined ? code : 1);
  }
});

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

process.stdout.write("DEADLINEIQ dev server starting...\n");
process.stdout.write("- Backend:   http://localhost:8000\n");
process.stdout.write("- Frontend:  http://localhost:5173\n");
