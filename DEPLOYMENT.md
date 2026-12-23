# Hosting DEADLINEIQ (Full-Stack Deployment Guide)

DEADLINEIQ is configured so a **single Node.js server** can host both the React frontend (`frontend/dist`) and the Express + SQLite + Gemini AI backend (`/api/*`).

## Option 1: Deploy on Render (Easiest for Beginners)

1. Push `D:\DEADLINEIQ` to a **GitHub** repository (make sure `backend/.env` and `backend/data/` stay ignored — `.gitignore` already excludes them).
2. Create a free account at [https://render.com](https://render.com).
3. Click **New → Web Service** (or **Blueprint** using `render.yaml`) and connect your GitHub repository.
4. Use these settings:
   - **Runtime:** Node
   - **Build Command:** `npm --prefix backend install && npm --prefix frontend install && npm --prefix frontend run build`
   - **Start Command:** `npm --prefix backend start`
   - **Health Check Path:** `/api/health`
5. Add these **Environment Variables** in Render:
   - `NODE_ENV` = `production`
   - `SERVE_FRONTEND` = `true`
   - `JWT_SECRET` = *(a long random secret string)*
   - `GEMINI_API_KEY` = *(your Google Gemini API key)*
   - `INITIAL_ADMIN_NAME` = `System Administrator`
   - `INITIAL_ADMIN_EMAIL` = *(your admin email)*
   - `INITIAL_ADMIN_PASSWORD` = *(your strong 8+ character admin password)*
6. Click **Deploy**. Your full-stack app will be live on a public `https://...onrender.com` URL.

> **Important Note About SQLite Data Persistence:** On free tiers of Render/cloud hosts, the container filesystem resets on redeploy/restart. For permanent production data across redeploys, attach a **Persistent Disk** mounted at `/opt/render/project/src/backend/data` (or migrate to a managed database later).

## Option 2: Run Production Mode Locally

```bash
cd D:\DEADLINEIQ
npm run build
set NODE_ENV=production
set SERVE_FRONTEND=true
npm start
```

Then open `http://localhost:8000` — both the website and API run from one URL!
