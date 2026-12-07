# REST & WebSocket API Documentation

Base URL: `http://localhost:4000/api`

## Authentication
- `POST /auth/register` — Register a citizen account (`{ email, password, fullName }`)
- `POST /auth/login` — Sign in (`{ email, password }`) -> returns `{ token, user }`
- `GET /auth/me` — Verify bearer token (`Authorization: Bearer <token>`)

## Locations & Geocoding
- `GET /locations/search?q=<query>&lat=<lat>&lon=<lon>&limit=8` — Nominatim geocoding + local reference fallback
- `GET /locations/reverse?lat=<lat>&lon=<lon>` — Reverse geocode coordinates
- `GET /locations/nearby?lat=<lat>&lon=<lon>&category=<cat>&radius=5000` — Overpass OSM POI query
- `GET /locations/buildings?lat=<lat>&lon=<lon>&radius=750` — OSM extruded building footprints
- `GET /locations/history` — Recent search history and Greater Noida reference anchors
- `GET /locations/:id` — Detailed location + weather + nearby facilities

## Navigation
- `POST /routes/calculate` — Calculates multi-alternative OSRM routes (`driving`, `walking`, `cycling`), checks weather & active verified citizen hazards, and attaches AI route recommendation reasoning.

## Traffic, Weather & Historical
- `GET /traffic?lat=<lat>&lon=<lon>&hour=<0-23>&multiplier=<float>` — Returns simulated BPR corridor traffic + Scikit-learn ML 12h forecast
- `GET /weather?lat=<lat>&lon=<lon>` — Open-Meteo live weather + air quality (US AQI, PM2.5, PM10, NO₂) + advisories
- `GET /weather/historical?lat=<lat>&lon=<lon>&start=YYYY-MM-DD&end=YYYY-MM-DD` — Open-Meteo historical archive series
- `GET /historical?city=Greater%20Noida&year=2024` — Historical milestones + archive climate comparison

## Infrastructure & Emergency
- `GET /infrastructure?lat=<lat>&lon=<lon>&radius=6000` — OSM infrastructure assets + logged inspections
- `POST /infrastructure/issues` *(Admin / Analyst JWT)* — Log official infrastructure damage/construction/waterlogging inspection
- `GET /emergency?lat=<lat>&lon=<lon>&radius=8000` — Hospitals, fire stations, police stations, and active hazards

## Citizen Reporting
- `GET /reports?status=<optional>` — List citizen reports
- `POST /reports` *(Authenticated JWT, `multipart/form-data`)* — Submit issue with optional `photo` upload
- `PATCH /reports/:id/status` *(Admin JWT)* — Update verification status (`pending`, `under_review`, `verified`, `rejected`, `resolved`)

## Digital Twin Simulations
- `GET /simulations` / `GET /simulations/:id` — Retrieve simulation runs
- `POST /simulations` — Execute scenario:
  - `scenarioType: "road_closure"`
  - `scenarioType: "traffic_increase"`
  - `scenarioType: "heavy_rainfall"`
  - `scenarioType: "infrastructure_development"`

## AI Conversational Assistant
- `POST /ai/chat` — `{ message, context: { lat, lon, cityName } }` -> returns `{ reply, toolCalls, mapActions, dataStatus }`

## WebSocket Events (Socket.IO)
- `system:connected`
- `report:created` / `report:updated`
- `infrastructure:issue`
- `simulation:completed`
