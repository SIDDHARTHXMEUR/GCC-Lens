# Deploying GCC Lens (Railway + Vercel)

GCC Lens is a monorepo with two services:
- **`api/`**: Node.js + Express backend running real `gcc`, `g++`, and `objdump` inside a Debian Docker container (**Railway**).
- **`web/`**: React + Vite + Tailwind CSS frontend deployed as a static site (**Vercel**).

Vercel serverless functions do not include `gcc`, `g++`, or `objdump`, so deploy **`api/` on Railway first**, connect **`web/` on Vercel**, and then set **`ALLOWED_ORIGIN` on Railway**.

---

## Step 1 — Ensure Latest Changes Are on GitHub

Confirm your latest commits are pushed to your GitHub repository on `main`:

```bash
git push -u origin main
```

---

## Step 2 — Connect GitHub Repository to Railway

1. Sign in to [Railway](https://railway.app) and click **New Project** -> **Deploy from GitHub repo**.
2. Select `SIDDHARTHXMEUR/GCC-Lens`.
3. If Railway creates a service immediately, open that service's **Settings** tab before relying on the first deploy.

---

## Step 3 — Set Backend Root Directory to `/api` and Configure Docker

1. In your Railway service **Settings** -> **Source**:
   - Set **Root Directory** to `api` (or `/api`).
2. Railway will automatically detect [api/railway.json](api/railway.json) and [api/Dockerfile](api/Dockerfile):
   - **Builder**: `DOCKERFILE` (`node:20-bookworm-slim` with `gcc`, `g++`, `binutils`, non-root `appuser`).
   - **Healthcheck Path**: `/health`.
   - **Port**: Express reads `process.env.PORT` dynamically and binds to `0.0.0.0`.

---

## Step 4 — Set Initial Environment Variables in Railway

1. Open your Railway service **Variables** tab.
2. Add:
   - `NODE_ENV` = `production`
3. Do **not** set `GCC_BIN_DIR` on Railway (the Debian container already installs `gcc`, `g++`, and `objdump` on the default system `PATH`).
4. Trigger a deploy if needed and wait for `/health` to pass.

---

## Step 5 — Generate the Railway Public Domain

1. In your Railway service **Settings** -> **Networking** -> **Public Networking**, click **Generate Domain**.
2. Copy the generated URL (for example, `https://your-service.up.railway.app`).
3. Verify `https://<your-railway-domain>/health` returns JSON with `"ok": true` and the container's `gccVersion`.

---

## Step 6 — Add `VITE_API_URL` to Vercel

1. Open your project on [Vercel](https://vercel.com) (or import `SIDDHARTHXMEUR/GCC-Lens` with **Root Directory** = `web`, **Framework Preset** = `Vite`, **Build Command** = `npm run build`, **Output Directory** = `dist`).
2. Go to **Settings** -> **Environment Variables**.
3. Add:
   - **Name**: `VITE_API_URL`
   - **Value**: `https://<your-railway-domain>` (your exact Railway URL from Step 5, **no trailing slash**)
   - **Environment**: Production (and Preview if desired)

---

## Step 7 — Set `ALLOWED_ORIGIN` in Railway

1. Copy your Vercel production URL (for example, `https://your-app.vercel.app`).
2. Return to your Railway service **Variables** tab.
3. Add:
   - **Name**: `ALLOWED_ORIGIN`
   - **Value**: `https://<your-vercel-domain>` (your exact Vercel URL, no trailing slash; if you have multiple domains, separate them with commas).

---

## Step 8 — Redeploy Both Frontend and Backend

1. On **Vercel**, go to **Deployments** -> **Redeploy** so Vite rebuilds the production bundle with `VITE_API_URL` baked in.
2. On **Railway**, verify the service restarted/redeployed after adding `ALLOWED_ORIGIN`.

---

## Step 9 — Test the Live Application

1. Open your Vercel URL in a browser.
2. Select **Loop sum** and click **Compile ->** (confirm no CORS or network errors in DevTools).
3. Switch between **-O0** and **-O3**, then check:
   - **Stages** (Preprocess, GIMPLE, RTL, Assembly 3-Column Guide, Object)
   - **Watch it run** (player & Instruction Count)
   - **Flow map** (2D SVG flowchart)
   - **What changed?** (story cards & diff)
   - **Optimizer step by step** (5-phase pass stepper)
4. Switch language to **C++** and compile a small C++ snippet to verify `g++` works in production.

---

> **Optional alternative:** [render.yaml](render.yaml) is still included in the repository if you ever choose to deploy `/api` on Render instead.
