# System Architecture — AI Virtual Twin

## 1. High-Level Topology

AI Virtual Twin separates presentation, geospatial aggregation, machine learning/AI orchestration, and spatial persistence across four modular tiers:

1. **Frontend (`frontend/`)**:
   - **3D Digital Earth (`GlobeCanvas.tsx`)**: Built with **CesiumJS** and **Resium**, supporting smooth camera tilt, zoom, multi-scale presets (Global, National, City, District, Street), Satellite (ESRI World Imagery), Terrain (OpenTopoMap), Dark Digital Twin basemap (CartoDB Dark Matter), and extruded OSM 3D building footprints.
   - **2D Map Mode**: Integrated **MapLibre GL JS** synchronized with the same coordinate state, markers, navigation polylines, and traffic layers.
   - **Command HUD**: Top search/telemetry bar, expandable 12-module left sidebar, contextual right location intelligence panel, bottom telemetry bar, and floating AI Assistant drawer.

2. **Geospatial API & Real-Time Gateway (`backend/`)**:
   - Express.js REST APIs with Helmet security headers, CORS, express-rate-limit, Zod schema validation, JWT authentication, and Multer image upload handling.
   - **Socket.IO** broadcasts new citizen reports, report verification status changes, infrastructure inspections, and completed simulations in real time.
   - **External Geo Service (`externalGeoService.ts`)**: Polite rate-limited Nominatim client (1.1s spacing + TTL cache), Overpass API query engine (POIs, emergency facilities, infrastructure, building footprints), OSRM multi-profile router (`driving`, `walking`, `cycling`) with closure detour logic, and Open-Meteo Weather / Air Quality / Historical Archive clients.

3. **AI & Machine Learning Engine (`ai-engine/`)**:
   - **FastAPI** microservice exposing `/ml/traffic-forecast` and `/ai/chat`.
   - **Scikit-learn Pipeline (`ml_traffic.py`)**: Trains a `RandomForestRegressor` on diurnal rush-hour profiles, weekday/weekend indicators, ambient temperature, and rainfall intensity to output a 12-hour congestion forecast with validation $R^2$ score.
   - **Tool-Calling Assistant (`assistant.py`)**: Extracts spatial entities, radii, and intent from natural language queries, invokes real backend geospatial endpoints (`search_locations`, `find_nearby_places`, `calculate_route`, `get_weather`, `get_traffic_information`, `get_reports`), and returns grounded explanations plus structured `mapActions`. Optionally enhances phrasing via `OPENAI_API_KEY` without inventing facts.

4. **Database (`database/` & `backend/src/db/`)**:
   - Production schema in `database/schema.sql` targeting **PostgreSQL 16 + PostGIS 3.4** with `GIST` spatial indexes (`GEOGRAPHY(POINT, 4326)`, `GEOGRAPHY(LINESTRING, 4326)`, `GEOGRAPHY(POLYGON, 4326)`).
   - Zero-config local runtime fallback using Node.js built-in `node:sqlite` (`DatabaseSync`) so developers can run and test immediately without external database setup.
