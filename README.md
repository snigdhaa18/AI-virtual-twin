# AI Virtual Twin

**An AI-Powered 3D Digital Mapping and Real-World Geospatial Intelligence Platform**

> *"Google Maps helps people navigate the world. AI Virtual Twin aims to help people understand, predict, simulate, and interact with the world."*

AI Virtual Twin combines a 3D CesiumJS Digital Earth, 2D MapLibre GL mapping, real-time OpenStreetMap / Nominatim / OSRM / Open-Meteo integrations, a Python FastAPI AI & Scikit-learn forecasting engine, citizen civic reporting, and an interactive Digital Twin simulation engine — starting with **Greater Noida, India** and extensible to any city worldwide.

---

## Core Architecture

```text
ai-virtual-twin/
├── frontend/          # React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, CesiumJS, Resium, MapLibre GL
├── backend/           # Node.js, Express, TypeScript, Socket.IO, SQLite/PostGIS adapter, JWT Auth
├── ai-engine/         # Python FastAPI, Scikit-learn traffic forecasting, Geospatial NLP tool orchestrator
├── database/          # PostgreSQL + PostGIS schema.sql and Greater Noida reference seed SQL
├── docs/              # Architecture, API reference, Database schema, Installation & Env guides
├── .env.example       # Environment variable template (no hardcoded secrets)
└── docker-compose.yml # Full-stack containerized deployment (PostGIS + Backend + AI Engine + Frontend)
```

---

## Key Features & Data Provenance

Every piece of telemetry displayed in the platform is tagged with an explicit provenance badge:

| Badge | Meaning | Source |
| :--- | :--- | :--- |
| **LIVE** | Real-time external API telemetry | Nominatim Geocoding, Overpass OSM POIs & Extruded Buildings, OSRM Routing, Open-Meteo Weather & Air Quality |
| **HISTORICAL** | Recorded past observations & milestones | Open-Meteo Historical Archive API + Public Greater Noida Infrastructure Milestones |
| **ML PREDICTED** | Machine learning forecasts | Python `RandomForestRegressor` (scikit-learn) 12h congestion horizon |
| **SIMULATED** | Hypothetical scenario / model output | BPR macroscopic traffic flow, Road Closure detours, Heavy Rainfall runoff zones, Proposed Infrastructure |
| **UNAVAILABLE** | Upstream service unreachable / unconfigured | Graceful fallback notice without synthetic substitution |

---

## Quick Start (Local Development)

### 1. Environment Configuration
Copy `.env.example` to `.env` at the project root:
```bash
cp .env.example .env
```
By default, the backend uses local SQLite (`backend/data/virtual_twin.sqlite`) so you can run the entire stack locally without installing PostgreSQL first. To enable PostgreSQL + PostGIS, set `DATABASE_URL` in `.env`.

### 2. Start the Node.js Backend (`:4000`)
```bash
cd backend
npm install
npm run dev
```

### 3. Start the Python FastAPI AI & ML Engine (`:8000`)
```bash
cd ai-engine
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 4. Start the React + CesiumJS Frontend (`:5173`)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### Demo Accounts (Seeded Locally)
- **Citizen Account**: `citizen@aivirtualtwin.local` / `Citizen@123`
- **City Operations Admin**: `admin@aivirtualtwin.local` / `Admin@123`

---

## Documentation Index

- [Architecture Guide](docs/ARCHITECTURE.md)
- [Installation & Environment Configuration](docs/INSTALLATION.md)
- [REST & WebSocket API Reference](docs/API.md)
- [PostgreSQL + PostGIS Database Schema](docs/DATABASE.md)
