import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { z } from 'zod';
import type { Server as SocketIOServer } from 'socket.io';
import { db, activeDbMode } from '../db/database.js';
import { env } from '../config/env.js';
import {
  optionalAuth,
  requireAuth,
  requireRole,
  signToken,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import {
  calculateSmartRoutes,
  fetchBuildingsOSM,
  fetchHistoricalWeather,
  fetchNearbyOSM,
  fetchWeatherAndAQI,
  geocodeSearch,
  reverseGeocode,
} from '../services/externalGeoService.js';
import {
  getSimulatedTrafficState,
  runHeavyRainfallSimulation,
  runInfrastructureDevelopmentSimulation,
  runRoadClosureSimulation,
  runTrafficIncreaseSimulation,
} from '../services/simulationService.js';
import { haversineDistanceMeters, isValidCoordinate } from '../utils/geo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, '../../uploads');

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.jpg';
    cb(null, `report-${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image uploads are allowed'));
  },
});

export function createApiRouter(io: SocketIOServer): express.Router {
  const router = express.Router();

  // ---------------- HEALTH ----------------
  router.get('/health', async (_req, res) => {
    let aiEngineStatus: 'online' | 'offline' = 'offline';
    try {
      const resp = await fetch(`${env.aiEngineUrl}/health`, { signal: AbortSignal.timeout(1500) });
      if (resp.ok) aiEngineStatus = 'online';
    } catch {
      aiEngineStatus = 'offline';
    }

    res.json({
      status: 'ok',
      service: 'ai-virtual-twin-backend',
      dbMode: activeDbMode,
      aiEngineStatus,
      timestamp: new Date().toISOString(),
    });
  });

  // ---------------- AUTHENTICATION ----------------
  const registerSchema = z.object({
    email: z.string().email(),
    password: z.string().min(6),
    fullName: z.string().min(2).max(120),
  });

  router.post('/auth/register', (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid registration input', details: parsed.error.flatten() });
      return;
    }

    const { email, password, fullName } = parsed.data;
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email.toLowerCase());
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const id = crypto.randomUUID();
    const passwordHash = bcrypt.hashSync(password, 10);
    db.prepare(
      'INSERT INTO users (id, email, password_hash, full_name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, email.toLowerCase(), passwordHash, fullName, 'citizen', new Date().toISOString());

    const token = signToken({ userId: id, email: email.toLowerCase(), fullName, role: 'citizen' });
    res.status(201).json({
      token,
      user: { id, email: email.toLowerCase(), fullName, role: 'citizen' },
    });
  });

  const loginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });

  router.post('/auth/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }
    const { email, password } = parsed.data;
    const user = db
      .prepare('SELECT id, email, password_hash, full_name, role FROM users WHERE LOWER(email) = ?')
      .get(email.toLowerCase()) as
      | { id: string; email: string; password_hash: string; full_name: string; role: 'citizen' | 'analyst' | 'admin' }
      | undefined;

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signToken({
      userId: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    });
    res.json({
      token,
      user: { id: user.id, email: user.email, fullName: user.full_name, role: user.role },
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // ---------------- LOCATIONS & GEOCODING ----------------
  router.get('/locations/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const limit = Math.min(Number(req.query.limit || 8), 20);
    const lat = Number(req.query.lat ?? 28.4744);
    const lon = Number(req.query.lon ?? 77.504);

    if (!q) {
      res.status(400).json({ error: 'Query parameter "q" is required.' });
      return;
    }

    const result = await geocodeSearch(q, limit, isValidCoordinate(lat, lon) ? lat : 28.4744, isValidCoordinate(lat, lon) ? lon : 77.504);

    // Record search history
    const first = result.results[0];
    db.prepare(
      'INSERT INTO search_history (id, query, selected_name, lat, lon, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), q, first?.name || null, first?.lat || null, first?.lon || null, new Date().toISOString());

    res.json(result);
  });

  router.get('/locations/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!isValidCoordinate(lat, lon)) {
      res.status(400).json({ error: 'Valid lat and lon parameters are required.' });
      return;
    }
    const result = await reverseGeocode(lat, lon);
    res.json(result);
  });

  router.get('/locations/nearby', async (req, res) => {
    const lat = Number(req.query.lat ?? 28.4744);
    const lon = Number(req.query.lon ?? 77.504);
    const radius = Number(req.query.radius ?? 5000);
    const category = String(req.query.category || 'all');

    if (!isValidCoordinate(lat, lon)) {
      res.status(400).json({ error: 'Invalid coordinates.' });
      return;
    }

    const result = await fetchNearbyOSM(lat, lon, radius, category);
    res.json(result);
  });

  router.get('/locations/buildings', async (req, res) => {
    const lat = Number(req.query.lat ?? 28.4652);
    const lon = Number(req.query.lon ?? 77.5165);
    const radius = Number(req.query.radius ?? 750);
    if (!isValidCoordinate(lat, lon)) {
      res.status(400).json({ error: 'Invalid coordinates.' });
      return;
    }
    const result = await fetchBuildingsOSM(lat, lon, radius);
    res.json(result);
  });

  router.get('/locations/history', (_req, res) => {
    const history = db
      .prepare('SELECT id, query, selected_name, lat, lon, created_at FROM search_history ORDER BY created_at DESC LIMIT 15')
      .all();
    const anchors = db
      .prepare('SELECT id, name, category, city, state, country, address, lat, lon, data_source, provenance_status FROM locations')
      .all();
    res.json({ history, anchors });
  });

  router.get('/locations/:id', async (req, res) => {
    const id = req.params.id;
    const local = db
      .prepare('SELECT * FROM locations WHERE id = ?')
      .get(id) as
      | {
          id: string;
          name: string;
          category: string;
          city: string;
          state: string;
          country: string;
          address: string;
          lat: number;
          lon: number;
          metadata_json: string;
          data_source: string;
          provenance_status: string;
        }
      | undefined;

    if (!local) {
      res.status(404).json({ error: 'Location not found in indexed store.' });
      return;
    }

    const [weather, nearby] = await Promise.all([
      fetchWeatherAndAQI(local.lat, local.lon),
      fetchNearbyOSM(local.lat, local.lon, 3000, 'all'),
    ]);

    res.json({
      location: {
        ...local,
        metadata: JSON.parse(local.metadata_json || '{}'),
      },
      weather,
      nearby: nearby.places.slice(0, 12),
    });
  });

  // ---------------- INTELLIGENT NAVIGATION ----------------
  const routeSchema = z.object({
    origin: z.object({ lat: z.number(), lon: z.number(), name: z.string().optional() }),
    destination: z.object({ lat: z.number(), lon: z.number(), name: z.string().optional() }),
    profile: z.enum(['driving', 'walking', 'cycling']).default('driving'),
    avoidPoints: z
      .array(z.object({ lat: z.number(), lon: z.number(), label: z.string() }))
      .optional(),
  });

  router.post('/routes/calculate', async (req, res) => {
    const parsed = routeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid route parameters', details: parsed.error.flatten() });
      return;
    }

    const { origin, destination, profile, avoidPoints } = parsed.data;
    if (!isValidCoordinate(origin.lat, origin.lon) || !isValidCoordinate(destination.lat, destination.lon)) {
      res.status(400).json({ error: 'Invalid origin or destination coordinates.' });
      return;
    }

    // Check weather & verified citizen road closures/hazards
    const weatherData = await fetchWeatherAndAQI(origin.lat, origin.lon);
    const activeHazards = db
      .prepare(
        `SELECT title, category, lat, lon FROM citizen_reports
         WHERE status IN ('verified', 'under_review') AND category IN ('road_closure', 'accident', 'waterlogging')`
      )
      .all() as Array<{ title: string; category: string; lat: number; lon: number }>;

    const combinedAvoid = [
      ...(avoidPoints || []),
      ...activeHazards.map((h) => ({ lat: h.lat, lon: h.lon, label: `${h.category}: ${h.title}` })),
    ];

    const result = await calculateSmartRoutes({
      origin,
      destination,
      profile,
      avoidPoints: combinedAvoid,
      weatherRainfallMm: weatherData.weather.rainfallMm,
    });

    const primary = result.routes[0];
    if (primary) {
      db.prepare(
        `INSERT INTO route_history (id, origin_name, destination_name, origin_lat, origin_lon, dest_lat, dest_lon, profile, distance_m, duration_s, ai_reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        origin.name || `${origin.lat.toFixed(4)}, ${origin.lon.toFixed(4)}`,
        destination.name || `${destination.lat.toFixed(4)}, ${destination.lon.toFixed(4)}`,
        origin.lat,
        origin.lon,
        destination.lat,
        destination.lon,
        profile,
        primary.distanceMeters,
        primary.durationSeconds,
        primary.aiExplanation,
        new Date().toISOString()
      );
    }

    res.json({
      ...result,
      weatherContext: {
        rainfallMm: weatherData.weather.rainfallMm,
        description: weatherData.weather.weatherDescription,
      },
      activeHazardsConsidered: activeHazards.length,
    });
  });

  // ---------------- TRAFFIC INTELLIGENCE ----------------
  router.get('/traffic', async (req, res) => {
    const hour = req.query.hour !== undefined ? Number(req.query.hour) : undefined;
    const multiplier = req.query.multiplier !== undefined ? Number(req.query.multiplier) : 1.0;
    const lat = Number(req.query.lat ?? 28.4744);
    const lon = Number(req.query.lon ?? 77.504);

    const simulated = getSimulatedTrafficState(
      Number.isFinite(hour) ? hour : undefined,
      Number.isFinite(multiplier) ? multiplier : 1.0
    );

    // Fetch live weather to feed ML forecast if AI engine is running
    const weather = await fetchWeatherAndAQI(lat, lon);
    let mlForecast: unknown = null;
    let mlStatus: 'predicted' | 'unavailable' = 'unavailable';

    try {
      const mlRes = await fetch(`${env.aiEngineUrl}/ml/traffic-forecast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hour: hour ?? new Date().getHours(),
          day_of_week: new Date().getDay(),
          temperature_c: weather.weather.temperatureC ?? 26,
          rainfall_mm: weather.weather.rainfallMm ?? 0,
        }),
        signal: AbortSignal.timeout(2500),
      });
      if (mlRes.ok) {
        mlForecast = await mlRes.json();
        mlStatus = 'predicted';
      }
    } catch {
      mlStatus = 'unavailable';
    }

    const reportedIncidents = db
      .prepare(
        `SELECT id, category, title, description, lat, lon, status, created_at
         FROM citizen_reports
         WHERE status != 'rejected'
         ORDER BY created_at DESC LIMIT 25`
      )
      .all();

    res.json({
      ...simulated,
      mlForecast,
      mlStatus,
      reportedIncidents,
    });
  });

  // ---------------- WEATHER & ENVIRONMENT ----------------
  router.get('/weather', async (req, res) => {
    const lat = Number(req.query.lat ?? 28.4744);
    const lon = Number(req.query.lon ?? 77.504);
    if (!isValidCoordinate(lat, lon)) {
      res.status(400).json({ error: 'Invalid coordinates.' });
      return;
    }
    const data = await fetchWeatherAndAQI(lat, lon);
    res.json(data);
  });

  router.get('/weather/historical', async (req, res) => {
    const lat = Number(req.query.lat ?? 28.4744);
    const lon = Number(req.query.lon ?? 77.504);
    const startDate = String(req.query.start || '2024-01-01');
    const endDate = String(req.query.end || '2024-01-31');

    if (!isValidCoordinate(lat, lon)) {
      res.status(400).json({ error: 'Invalid coordinates.' });
      return;
    }
    const data = await fetchHistoricalWeather(lat, lon, startDate, endDate);
    res.json(data);
  });

  // ---------------- HISTORICAL GEOGRAPHICAL ANALYSIS ----------------
  router.get('/historical', async (req, res) => {
    const city = String(req.query.city || 'Greater Noida');
    const year = Number(req.query.year || 2024);
    const lat = Number(req.query.lat ?? 28.4744);
    const lon = Number(req.query.lon ?? 77.504);

    const records = db
      .prepare('SELECT * FROM historical_records WHERE LOWER(city) LIKE ? ORDER BY record_year ASC')
      .all(`%${city.toLowerCase()}%`) as Array<{
      id: string;
      city: string;
      record_year: number;
      category: string;
      title: string;
      summary: string;
      metrics_json: string;
      data_source: string;
    }>;

    // Real historical climate comparison for June (monsoon onset) or selected year
    const safeYear = Math.min(Math.max(year, 1980), new Date().getFullYear() - 1);
    const weatherArchive = await fetchHistoricalWeather(
      lat,
      lon,
      `${safeYear}-06-01`,
      `${safeYear}-06-30`
    );

    res.json({
      city,
      selectedYear: safeYear,
      milestones: records.map((r) => ({ ...r, metrics: JSON.parse(r.metrics_json || '{}') })),
      environmentalArchive: weatherArchive,
      imageryNotice:
        'Historical satellite tile time-series requires Copernicus/NASA Earthdata credentials; timeline milestones and Open-Meteo archive weather are real datasets.',
    });
  });

  // ---------------- INFRASTRUCTURE INTELLIGENCE ----------------
  router.get('/infrastructure', async (req, res) => {
    const lat = Number(req.query.lat ?? 28.4744);
    const lon = Number(req.query.lon ?? 77.504);
    const radius = Number(req.query.radius ?? 6000);

    const osmAssets = await fetchNearbyOSM(lat, lon, radius, 'infrastructure');
    const issues = db
      .prepare('SELECT * FROM infrastructure_issues ORDER BY created_at DESC LIMIT 50')
      .all();

    res.json({
      assets: osmAssets.places,
      dataSource: osmAssets.dataSource,
      dataStatus: osmAssets.dataStatus,
      statusNotice:
        'Asset locations are sourced from OpenStreetMap. Structural condition status is marked "unverified" unless an authenticated administrator logs an inspection report.',
      loggedIssues: issues,
    });
  });

  const infraIssueSchema = z.object({
    assetName: z.string().min(2).max(160),
    assetType: z.string().min(2).max(80),
    issueType: z.enum(['road_damage', 'construction', 'waterlogging', 'infrastructure_failure', 'facility_issue']),
    severity: z.enum(['low', 'medium', 'high', 'critical']),
    description: z.string().min(5).max(1000),
    lat: z.number(),
    lon: z.number(),
  });

  router.post('/infrastructure/issues', requireAuth, requireRole('admin', 'analyst'), (req: AuthenticatedRequest, res) => {
    const parsed = infraIssueSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid infrastructure issue payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO infrastructure_issues (id, created_by, asset_name, asset_type, issue_type, severity, description, lat, lon, status, is_verified, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 1, ?)`
    ).run(id, req.user?.userId || null, d.assetName, d.assetType, d.issueType, d.severity, d.description, d.lat, d.lon, now);

    const record = db.prepare('SELECT * FROM infrastructure_issues WHERE id = ?').get(id);
    io.emit('infrastructure:issue', record);
    res.status(201).json({ issue: record });
  });

  // ---------------- EMERGENCY INTELLIGENCE ----------------
  router.get('/emergency', async (req, res) => {
    const lat = Number(req.query.lat ?? 28.4744);
    const lon = Number(req.query.lon ?? 77.504);
    const radius = Number(req.query.radius ?? 8000);

    const facilities = await fetchNearbyOSM(lat, lon, radius, 'emergency');
    const hazards = db
      .prepare(
        `SELECT id, category, title, description, lat, lon, status, created_at
         FROM citizen_reports
         WHERE status IN ('verified', 'under_review', 'pending')
         AND category IN ('accident', 'road_closure', 'waterlogging')
         ORDER BY created_at DESC LIMIT 20`
      )
      .all();

    // Compute nearest facility distance
    const nearest = facilities.places[0] || null;
    res.json({
      facilities: facilities.places,
      nearestFacility: nearest,
      activeHazards: hazards,
      dataSource: facilities.dataSource,
      dataStatus: facilities.dataStatus,
      disclaimer:
        'Emergency facility directory sourced from OpenStreetMap. Direct 112/dispatch integration is a future institutional integration.',
    });
  });

  // ---------------- CITIZEN REPORTING ----------------
  router.get('/reports', (req, res) => {
    const statusFilter = req.query.status ? String(req.query.status) : null;
    const rows = statusFilter
      ? db.prepare('SELECT * FROM citizen_reports WHERE status = ? ORDER BY created_at DESC').all(statusFilter)
      : db.prepare('SELECT * FROM citizen_reports ORDER BY created_at DESC').all();
    res.json({ reports: rows });
  });

  const reportSchema = z.object({
    category: z.enum(['pothole', 'accident', 'road_closure', 'waterlogging', 'construction', 'damaged_infrastructure', 'other']),
    title: z.string().min(3).max(160),
    description: z.string().min(5).max(1200),
    lat: z.coerce.number(),
    lon: z.coerce.number(),
    address: z.string().max(300).optional(),
  });

  router.post('/reports', requireAuth, upload.single('photo'), (req: AuthenticatedRequest, res) => {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (!isValidCoordinate(d.lat, d.lon)) {
      res.status(400).json({ error: 'Invalid geographical coordinates.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const photoUrl = req.file ? `/uploads/${req.file.filename}` : null;

    db.prepare(
      `INSERT INTO citizen_reports (id, user_id, reporter_name, category, title, description, photo_url, lat, lon, address, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).run(
      id,
      req.user!.userId,
      req.user!.fullName,
      d.category,
      d.title,
      d.description,
      photoUrl,
      d.lat,
      d.lon,
      d.address || null,
      now,
      now
    );

    const created = db.prepare('SELECT * FROM citizen_reports WHERE id = ?').get(id);
    io.emit('report:created', created);
    res.status(201).json({ report: created });
  });

  const verifySchema = z.object({
    status: z.enum(['pending', 'under_review', 'verified', 'rejected', 'resolved']),
    adminNotes: z.string().max(500).optional(),
  });

  router.patch('/reports/:id/status', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status update', details: parsed.error.flatten() });
      return;
    }

    const reportId = String(req.params.id);
    const existing = db.prepare('SELECT id FROM citizen_reports WHERE id = ?').get(reportId);
    if (!existing) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    db.prepare(
      'UPDATE citizen_reports SET status = ?, admin_notes = ?, verified_by = ?, updated_at = ? WHERE id = ?'
    ).run(
      parsed.data.status,
      parsed.data.adminNotes || null,
      req.user!.userId,
      new Date().toISOString(),
      reportId
    );

    const updated = db.prepare('SELECT * FROM citizen_reports WHERE id = ?').get(reportId);
    io.emit('report:updated', updated);
    res.json({ report: updated });
  });

  // ---------------- DIGITAL TWIN SIMULATIONS ----------------
  router.get('/simulations', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM simulations ORDER BY created_at DESC LIMIT 30')
      .all() as Array<{
      id: string;
      scenario_type: string;
      name: string;
      parameters_json: string;
      baseline_metrics_json: string;
      simulated_metrics_json: string;
      affected_geojson: string;
      is_simulated: number;
      created_at: string;
    }>;

    res.json({
      simulations: rows.map((r) => ({
        id: r.id,
        scenarioType: r.scenario_type,
        name: r.name,
        parameters: JSON.parse(r.parameters_json),
        baselineMetrics: JSON.parse(r.baseline_metrics_json),
        simulatedMetrics: JSON.parse(r.simulated_metrics_json),
        affectedGeojson: JSON.parse(r.affected_geojson || '{}'),
        isSimulated: Boolean(r.is_simulated),
        createdAt: r.created_at,
      })),
    });
  });

  router.get('/simulations/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM simulations WHERE id = ?').get(String(req.params.id)) as
      | {
          id: string;
          scenario_type: string;
          name: string;
          parameters_json: string;
          baseline_metrics_json: string;
          simulated_metrics_json: string;
          affected_geojson: string;
          is_simulated: number;
          created_at: string;
        }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Simulation not found.' });
      return;
    }

    res.json({
      id: row.id,
      scenarioType: row.scenario_type,
      name: row.name,
      parameters: JSON.parse(row.parameters_json),
      baselineMetrics: JSON.parse(row.baseline_metrics_json),
      simulatedMetrics: JSON.parse(row.simulated_metrics_json),
      affectedGeojson: JSON.parse(row.affected_geojson || '{}'),
      isSimulated: Boolean(row.is_simulated),
      createdAt: row.created_at,
    });
  });

  router.post('/simulations', optionalAuth, async (req: AuthenticatedRequest, res) => {
    const type = req.body?.scenarioType;
    const userId = req.user?.userId;

    try {
      if (type === 'road_closure') {
        const schema = z.object({
          name: z.string().optional(),
          closurePoint: z.object({ lat: z.number(), lon: z.number() }),
          closureLabel: z.string().min(2),
          origin: z.object({ lat: z.number(), lon: z.number() }),
          destination: z.object({ lat: z.number(), lon: z.number() }),
        });
        const p = schema.parse(req.body);
        const result = await runRoadClosureSimulation({ userId, ...p });
        io.emit('simulation:completed', result);
        res.status(201).json(result);
        return;
      }

      if (type === 'traffic_increase') {
        const schema = z.object({
          name: z.string().optional(),
          increasePct: z.number().min(5).max(300),
          hourOfDay: z.number().min(0).max(23).optional(),
        });
        const p = schema.parse(req.body);
        const result = runTrafficIncreaseSimulation({ userId, ...p });
        io.emit('simulation:completed', result);
        res.status(201).json(result);
        return;
      }

      if (type === 'heavy_rainfall') {
        const schema = z.object({
          name: z.string().optional(),
          rainfallMmPerHour: z.number().min(10).max(250),
          centerLat: z.number().optional(),
          centerLon: z.number().optional(),
        });
        const p = schema.parse(req.body);
        const result = runHeavyRainfallSimulation({ userId, ...p });
        io.emit('simulation:completed', result);
        res.status(201).json(result);
        return;
      }

      if (type === 'infrastructure_development') {
        const schema = z.object({
          name: z.string().min(2).max(160),
          assetType: z.enum(['proposed_road', 'proposed_metro_station', 'proposed_substation', 'proposed_hospital']),
          coordinates: z.array(z.tuple([z.number(), z.number()])).min(1),
        });
        const p = schema.parse(req.body);
        const result = runInfrastructureDevelopmentSimulation({ userId, ...p });
        io.emit('simulation:completed', result);
        res.status(201).json(result);
        return;
      }

      res.status(400).json({ error: 'Unsupported scenarioType.' });
    } catch (err) {
      res.status(400).json({ error: 'Invalid simulation parameters', details: (err as Error).message });
    }
  });

  // ---------------- AI CONVERSATIONAL ASSISTANT ----------------
  const chatSchema = z.object({
    message: z.string().min(1).max(1000),
    context: z
      .object({
        lat: z.number().optional(),
        lon: z.number().optional(),
        cityName: z.string().optional(),
      })
      .optional(),
  });

  router.post('/ai/chat', async (req, res) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    const { message, context } = parsed.data;
    const focusLat = context?.lat ?? 28.4744;
    const focusLon = context?.lon ?? 77.504;

    // Prefer Python FastAPI AI Engine; fall back to local backend tool orchestrator if AI engine is offline
    try {
      const aiRes = await fetch(`${env.aiEngineUrl}/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          lat: focusLat,
          lon: focusLon,
          city_name: context?.cityName || 'Greater Noida',
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (aiRes.ok) {
        const data = await aiRes.json();
        res.json(data);
        return;
      }
    } catch {
      // Fall through to built-in tool orchestrator
    }

    const fallback = await executeBuiltInGeoAssistant(message, focusLat, focusLon);
    res.json(fallback);
  });

  return router;
}

async function executeBuiltInGeoAssistant(message: string, lat: number, lon: number) {
  const lower = message.toLowerCase();
  const toolCalls: string[] = [];
  const mapActions: Array<Record<string, unknown>> = [];

  // Route queries: "route to X" or "fastest route to X"
  const routeMatch = message.match(/(?:route|directions?|navigate|way)\s+(?:to|towards)\s+(.+)/i);
  if (routeMatch) {
    const destQuery = routeMatch[1].replace(/[?.!]+$/, '').trim();
    toolCalls.push('search_locations', 'calculate_route');
    const search = await geocodeSearch(destQuery, 1, lat, lon);
    const target = search.results[0];
    if (!target) {
      return {
        reply: `I could not locate "${destQuery}" via Nominatim geocoding.`,
        toolCalls,
        mapActions,
        dataStatus: search.dataStatus,
      };
    }
    const weather = await fetchWeatherAndAQI(lat, lon);
    const routing = await calculateSmartRoutes({
      origin: { lat, lon },
      destination: { lat: target.lat, lon: target.lon },
      profile: 'driving',
      weatherRainfallMm: weather.weather.rainfallMm,
    });
    const best = routing.routes[0];
    if (best) {
      mapActions.push({
        type: 'DISPLAY_ROUTE',
        route: best,
        destination: target,
      });
      return {
        reply: `Found route to **${target.name}** (${target.address}).\n- Distance: **${(best.distanceMeters / 1000).toFixed(2)} km**\n- Estimated duration: **${Math.round(best.durationSeconds / 60)} min** (${routing.dataSource})\n- ${best.aiExplanation}`,
        toolCalls,
        mapActions,
        data: { destination: target, routes: routing.routes },
        dataStatus: routing.dataStatus,
      };
    }
  }

  // Nearby POI queries
  const categoryMap: Array<[RegExp, string, string]> = [
    [/hospital|clinic|medical|emergency/, 'hospital', 'hospitals'],
    [/restaurant|food|eat|cafe|dining/, 'restaurant', 'restaurants'],
    [/petrol|fuel|gas station|pump/, 'fuel', 'petrol pumps'],
    [/school|college/, 'school', 'schools'],
    [/university|campus/, 'university', 'universities'],
    [/police/, 'police', 'police stations'],
    [/fire station/, 'fire_station', 'fire stations'],
    [/metro|station|bus|transit/, 'transit', 'transit stations'],
  ];

  for (const [regex, cat, label] of categoryMap) {
    if (regex.test(lower)) {
      toolCalls.push('find_nearby_places');
      let searchLat = lat;
      let searchLon = lon;
      let anchorLabel = 'current map center';
      const aroundMatch = message.match(/(?:around|near|at)\s+([A-Za-z0-9\s,]+)$/i);
      if (aroundMatch && !/current|here|me/i.test(aroundMatch[1])) {
        toolCalls.unshift('search_locations');
        const g = await geocodeSearch(aroundMatch[1].trim(), 1, lat, lon);
        if (g.results[0]) {
          searchLat = g.results[0].lat;
          searchLon = g.results[0].lon;
          anchorLabel = g.results[0].name;
        }
      }

      const radiusMatch = lower.match(/(\d+)\s*km/);
      const radiusMeters = radiusMatch ? Number(radiusMatch[1]) * 1000 : 5000;
      const nearby = await fetchNearbyOSM(searchLat, searchLon, radiusMeters, cat);
      const top = nearby.places.slice(0, 6);
      mapActions.push({ type: 'SHOW_MARKERS', places: top, center: { lat: searchLat, lon: searchLon } });

      if (top.length === 0) {
        return {
          reply: `No ${label} were returned by OpenStreetMap within ${(radiusMeters / 1000).toFixed(1)} km of ${anchorLabel} (status: ${nearby.dataStatus}).`,
          toolCalls,
          mapActions,
          dataStatus: nearby.dataStatus,
        };
      }

      const lines = top.map(
        (p, i) => `${i + 1}. **${p.name}** — ${((p.distanceMeters || 0) / 1000).toFixed(2)} km`
      );
      return {
        reply: `Found **${nearby.places.length}** ${label} within ${(radiusMeters / 1000).toFixed(1)} km of ${anchorLabel} (${nearby.dataSource}):\n${lines.join('\n')}`,
        toolCalls,
        mapActions,
        data: { places: top },
        dataStatus: nearby.dataStatus,
      };
    }
  }

  // Traffic / construction queries
  if (/traffic|congestion|jam|construction|closure/.test(lower)) {
    toolCalls.push('get_traffic_information', 'activate_map_layer');
    const traffic = getSimulatedTrafficState();
    const heavy = [...traffic.corridors].sort((a, b) => b.congestionIndex - a.congestionIndex).slice(0, 3);
    mapActions.push({ type: 'ACTIVATE_LAYER', layer: 'traffic' });
    return {
      reply: `Traffic Intelligence (**Simulated BPR Model**, average speed **${traffic.summary.avgSpeedKmh} km/h**):\n${heavy
        .map(
          (c) =>
            `- **${c.name}**: ${Math.round(c.congestionIndex * 100)}% load (~${c.estimatedSpeedKmh} km/h)`
        )
        .join('\n')}\n_${traffic.disclaimer}_`,
      toolCalls,
      mapActions,
      dataStatus: 'simulated',
    };
  }

  // Weather / AQI queries
  if (/weather|temperature|rain|aqi|air quality|pollution|wind/.test(lower)) {
    toolCalls.push('get_weather', 'activate_map_layer');
    const w = await fetchWeatherAndAQI(lat, lon);
    mapActions.push({ type: 'ACTIVATE_LAYER', layer: 'environment' });
    return {
      reply: `Environmental Telemetry (**${w.dataSource}**, status: \`${w.dataStatus}\`):\n- Temperature: **${w.weather.temperatureC ?? 'N/A'}°C** (${w.weather.weatherDescription})\n- Wind: **${w.weather.windSpeedKmh ?? 'N/A'} km/h** | Rainfall: **${w.weather.rainfallMm ?? 'N/A'} mm**\n- US AQI: **${w.airQuality.usAqi ?? 'N/A'}** (${w.airQuality.category}) | PM2.5: **${w.airQuality.pm25 ?? 'N/A'} µg/m³**`,
      toolCalls,
      mapActions,
      data: w,
      dataStatus: w.dataStatus,
    };
  }

  // Default: geocode search
  toolCalls.push('search_locations');
  const search = await geocodeSearch(message, 5, lat, lon);
  if (search.results.length > 0) {
    const first = search.results[0];
    mapActions.push({ type: 'FLY_TO', lat: first.lat, lon: first.lon, place: first });
    return {
      reply: `Located **${first.name}** (${first.address}) at \`${first.lat.toFixed(4)}, ${first.lon.toFixed(4)}\` (${Math.round(
        haversineDistanceMeters({ lat, lon }, { lat: first.lat, lon: first.lon }) / 1000
      )} km from current view).`,
      toolCalls,
      mapActions,
      data: { results: search.results },
      dataStatus: search.dataStatus,
    };
  }

  return {
    reply:
      'I can search locations, find nearby hospitals/restaurants/petrol pumps/schools, calculate OSRM routes, check Open-Meteo weather & AQI, or show simulated traffic corridors. Try asking: "Find the nearest hospital" or "Fastest route to Delhi Airport".',
    toolCalls,
    mapActions,
    dataStatus: 'live',
  };
}
