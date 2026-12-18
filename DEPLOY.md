# Deploying GCC Lens

GCC Lens is a monorepo with two parts:
- **`api/`**: Node.js + Express backend running real `gcc`, `g++`, and `objdump` inside a Debian Docker container (Render or Railway).
- **`web/`**: React + Vite + Tailwind CSS frontend deployed as a static site on Vercel.

Vercel serverless functions do not ship with `gcc`, so deploy **`api/` first**, then deploy **`web/`**, then lock down CORS on **`api/`**.

---

## Step 1 — Push to GitHub

Make sure your latest commits are pushed to `https://github.com/SIDDHARTHXMEUR/GCC-Lens` on the `main` branch:

```bash
git push -u origin main
```

---

## Step 2 — Deploy the Backend API (`api/`) on Render

1. Sign in to [Render](https://render.com) and click **New +** -> **Blueprint** (or **Web Service**).
2. Connect the `SIDDHARTHXMEUR/GCC-Lens` GitHub repository.
3. If using the included `render.yaml` Blueprint:
   - Render detects the `gcc-lens-api` Docker service automatically (`rootDir: api`, `dockerfilePath: ./Dockerfile`, `healthCheckPath: /health`).
   - Click **Apply** and wait for the Docker image (`node:20-bookworm-slim` + `gcc`, `g++`, `binutils`) to build and pass `/health`.
4. If creating a **Web Service** manually instead of Blueprint:
   - **Runtime**: `Docker`
   - **Root Directory**: `api`
   - **Dockerfile Path**: `./Dockerfile`
   - **Health Check Path**: `/health`
   - **Environment Variables**: `NODE_ENV=production`
5. Once live, copy your Render service URL (for example, `https://gcc-lens-api.onrender.com`).
6. Verify `https://<your-api-url>/health` returns `{"ok":true}`.

> **Alternative (Railway):** Create a new Railway project from the GitHub repo, set **Root Directory** to `api`, Railway builds `api/Dockerfile` automatically, exposes `PORT`, and generates a public domain.

---

## Step 3 — Deploy the Frontend (`web/`) on Vercel

1. Sign in to [Vercel](https://vercel.com) and click **Add New...** -> **Project**.
2. Import the `SIDDHARTHXMEUR/GCC-Lens` repository.
3. Under **Configure Project**:
   - **Root Directory**: click **Edit** and set it to `web`.
   - **Framework Preset**: `Vite` (auto-detected).
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Open **Environment Variables** and add:
   - **Name**: `VITE_API_URL`
   - **Value**: your Render/Railway API URL from Step 2 (no trailing slash, e.g. `https://gcc-lens-api.onrender.com`)
5. Click **Deploy** and wait for the build to complete.
6. Copy your Vercel production URL (for example, `https://gcc-lens.vercel.app`).

---

## Step 4 — Lock Down CORS on the API

1. Return to your Render (or Railway) service dashboard for `gcc-lens-api`.
2. Open **Environment** -> **Environment Variables**.
3. Set `ALLOWED_ORIGIN` to your exact Vercel URL:
   - `ALLOWED_ORIGIN=https://gcc-lens.vercel.app`
   - (If you have multiple domains, separate them with commas: `https://gcc-lens.vercel.app,https://custom-domain.com`.)
4. Save and allow the API service to redeploy/restart.

---

## Step 5 — Smoke Test Production

1. Open your Vercel URL in a browser.
2. Select **Loop sum** and click **Compile** (the first request on Render's free tier may show `"Waking the compiler..."` for ~30–50 seconds while the container wakes up).
3. Switch between **O0** and **O3**, then check the **Flow map**, **What changed?**, and **Optimizer step by step** tabs.
