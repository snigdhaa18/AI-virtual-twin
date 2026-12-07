# Installation & Environment Configuration Guide

## Prerequisites
- **Node.js**: v22+ (tested on Node v24.21.0)
- **Python**: 3.11+ (tested on Python 3.12.8)
- **PostgreSQL + PostGIS** *(optional for production; SQLite fallback is automatic locally)*
- **Docker & Docker Compose** *(optional for containerized deployment)*

---

## Environment Variables (`.env`)

Create `.env` from `.env.example`. All external API keys are optional for core local operation:

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `4000` | Node.js backend port |
| `JWT_SECRET` | Yes (Prod) | dev fallback | Secret used to sign JWT tokens |
| `DATABASE_URL` | No | empty (SQLite) | PostgreSQL/PostGIS connection URI |
| `AI_ENGINE_URL` | No | `http://localhost:8000` | FastAPI AI engine URL |
| `NOMINATIM_USER_AGENT` | Recommended | `AIVirtualTwin/1.0` | Required identifier for OSM Nominatim policy |
| `OPENAI_API_KEY` | No | empty | Enables optional LLM response polishing |
| `VITE_CESIUM_ION_TOKEN` | No | empty | Enables Cesium World Terrain & Cesium OSM Buildings |

---

## Containerized Setup (Docker Compose)

```bash
cp .env.example .env
docker compose up --build
```
Services started:
- `postgres`: PostGIS 16 (`:5432`) auto-initialized with `database/schema.sql` and `database/seed_greater_noida.sql`
- `backend`: Express + Socket.IO API (`:4000`)
- `ai-engine`: Python FastAPI + Scikit-learn (`:8000`)
- `frontend`: Vite React + CesiumJS (`:5173`)


---

## Deploying to Render (Blueprint)

This repository includes a root [`render.yaml`](../render.yaml) Blueprint that deploys all three services (`ai-virtual-twin-ai`, `ai-virtual-twin-backend`, and `ai-virtual-twin-frontend`) on Render:

1. Open: `https://dashboard.render.com/blueprint/new?repo=https://github.com/snigdhaa18/AI-virtual-twin`
2. Select a Blueprint name (e.g. `ai-virtual-twin`) and click **Apply**.
3. Render provisions:
   - `ai-virtual-twin-ai` (Python FastAPI + Scikit-learn)
   - `ai-virtual-twin-backend` (Node.js 24 Express + Socket.IO + auto-generated `JWT_SECRET`)
   - `ai-virtual-twin-frontend` (Static Vite/CesiumJS site with SPA routing and backend URL wiring)


---

## Deploying Frontend on Vercel (with Backend on Render)

Because the backend (`Express + Socket.IO + SQLite`) and Python ML engine (`FastAPI + scikit-learn`) require persistent server processes, deploy the **frontend** on Vercel and point it to your deployed backend URL:

1. Import `https://github.com/snigdhaa18/AI-virtual-twin` at **https://vercel.com/new**.
2. Root `vercel.json` automatically configures `cd frontend && npm install && npm run build` and `frontend/dist` (or set **Root Directory** to `frontend`).
3. Add Vercel Environment Variables:
   - `VITE_API_BASE_URL` = `https://<your-render-backend>.onrender.com`
   - `VITE_WS_URL` = `https://<your-render-backend>.onrender.com`
4. Click **Deploy**.
