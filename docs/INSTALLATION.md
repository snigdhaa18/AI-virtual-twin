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
