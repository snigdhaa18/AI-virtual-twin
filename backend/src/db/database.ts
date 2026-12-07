import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isReadOnlyRuntime = Boolean(process.env.VERCEL);
const dataDir = isReadOnlyRuntime
  ? path.join(os.tmpdir(), 'avt-data')
  : path.resolve(__dirname, '../../data');
export const uploadsDir = isReadOnlyRuntime
  ? path.join(os.tmpdir(), 'avt-uploads')
  : path.resolve(__dirname, '../../uploads');

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

export const sqlitePath = path.join(dataDir, 'virtual_twin.sqlite');
export const db = new DatabaseSync(sqlitePath);
export let pgPool: Pool | null = null;
export let activeDbMode: 'sqlite' | 'postgis' = 'sqlite';

export async function initializeDatabase(): Promise<void> {
  if (env.databaseUrl) {
    try {
      pgPool = new Pool({ connectionString: env.databaseUrl });
      await pgPool.query('SELECT 1');
      activeDbMode = 'postgis';
      console.log('[DB] Connected to PostgreSQL/PostGIS');
    } catch (err) {
      console.warn('[DB] PostgreSQL connection failed, falling back to local SQLite:', (err as Error).message);
      pgPool = null;
      activeDbMode = 'sqlite';
    }
  }

  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'citizen',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      osm_id TEXT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT,
      country TEXT NOT NULL,
      address TEXT,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      metadata_json TEXT DEFAULT '{}',
      data_source TEXT NOT NULL DEFAULT 'OpenStreetMap',
      provenance_status TEXT NOT NULL DEFAULT 'verified',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS citizen_reports (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      reporter_name TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      photo_url TEXT,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      address TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      admin_notes TEXT,
      verified_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS infrastructure_issues (
      id TEXT PRIMARY KEY,
      created_by TEXT,
      asset_name TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      issue_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      description TEXT NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      is_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS simulations (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      scenario_type TEXT NOT NULL,
      name TEXT NOT NULL,
      parameters_json TEXT NOT NULL,
      baseline_metrics_json TEXT NOT NULL,
      simulated_metrics_json TEXT NOT NULL,
      affected_geojson TEXT,
      is_simulated INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS historical_records (
      id TEXT PRIMARY KEY,
      city TEXT NOT NULL,
      record_year INTEGER NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      metrics_json TEXT DEFAULT '{}',
      data_source TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS search_history (
      id TEXT PRIMARY KEY,
      query TEXT NOT NULL,
      selected_name TEXT,
      lat REAL,
      lon REAL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS route_history (
      id TEXT PRIMARY KEY,
      origin_name TEXT NOT NULL,
      destination_name TEXT NOT NULL,
      origin_lat REAL NOT NULL,
      origin_lon REAL NOT NULL,
      dest_lat REAL NOT NULL,
      dest_lon REAL NOT NULL,
      profile TEXT NOT NULL,
      distance_m REAL NOT NULL,
      duration_s REAL NOT NULL,
      ai_reason TEXT,
      created_at TEXT NOT NULL
    );
  `);

  seedInitialData();
}

function seedInitialData(): void {
  const now = new Date().toISOString();

  // Seed default demo users (credentials documented in README for local testing)
  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (userCount.cnt === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (id, email, password_hash, full_name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertUser.run(
      crypto.randomUUID(),
      'citizen@aivirtualtwin.local',
      bcrypt.hashSync('Citizen@123', 10),
      'Aarav Sharma (Citizen)',
      'citizen',
      now
    );
    insertUser.run(
      crypto.randomUUID(),
      'admin@aivirtualtwin.local',
      bcrypt.hashSync('Admin@123', 10),
      'Dr. Meera Verma (City Operations)',
      'admin',
      now
    );
  }

  // Seed verified Greater Noida reference landmarks
  const locCount = db.prepare('SELECT COUNT(*) as cnt FROM locations').get() as { cnt: number };
  if (locCount.cnt === 0) {
    const insertLoc = db.prepare(
      `INSERT INTO locations (id, osm_id, name, category, city, state, country, address, lat, lon, metadata_json, data_source, provenance_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const anchors = [
      ['Pari Chowk', 'landmark', 'Greater Noida', 'Uttar Pradesh', 'India', 'Pari Chowk, Greater Noida, UP 201310', 28.4652, 77.5165, '{"hub":"Primary Arterial Junction"}'],
      ['Knowledge Park II Metro Station', 'transit', 'Greater Noida', 'Uttar Pradesh', 'India', 'Knowledge Park II, Greater Noida, UP 201310', 28.4631, 77.4986, '{"line":"NMRC Aqua Line"}'],
      ['Galgotias University', 'university', 'Greater Noida', 'Uttar Pradesh', 'India', 'Plot No. 2, Sector 17-A, Yamuna Expressway, Greater Noida, UP 203201', 28.3669, 77.5409, '{"sector":"Sector 17-A"}'],
      ['Sharda University', 'university', 'Greater Noida', 'Uttar Pradesh', 'India', 'Plot No. 32-34, Knowledge Park III, Greater Noida, UP 201310', 28.4728, 77.4846, '{"sector":"Knowledge Park III"}'],
      ['Gautam Buddha University', 'university', 'Greater Noida', 'Uttar Pradesh', 'India', 'Yamuna Expressway, Greater Noida, UP 201312', 28.4203, 77.5269, '{"campus":"511 acres"}'],
      ['India Expo Centre & Mart', 'commercial', 'Greater Noida', 'Uttar Pradesh', 'India', 'Plot No. 25-29, Knowledge Park II, Greater Noida, UP 201306', 28.4606, 77.5015, '{"type":"Exhibition Complex"}'],
      ['Yatharth Super Speciality Hospital', 'hospital', 'Greater Noida', 'Uttar Pradesh', 'India', 'Omega I, Greater Noida, UP 201308', 28.4628, 77.5256, '{"emergency":"24x7"}'],
      ['Sharda Hospital', 'hospital', 'Greater Noida', 'Uttar Pradesh', 'India', 'Plot No. 32-34, Knowledge Park III, Greater Noida, UP 201310', 28.4735, 77.4829, '{"emergency":"24x7"}'],
      ['Surajpur Wetland & Bird Sanctuary', 'environment', 'Greater Noida', 'Uttar Pradesh', 'India', 'Surajpur, Greater Noida, UP 201306', 28.5150, 77.4938, '{"ecosystem":"Urban Wetland"}'],
      ['Alpha 1 Metro Station', 'transit', 'Greater Noida', 'Uttar Pradesh', 'India', 'Alpha I Commercial Belt, Greater Noida, UP 201310', 28.4785, 77.5130, '{"line":"NMRC Aqua Line"}'],
    ] as const;

    for (const a of anchors) {
      insertLoc.run(
        crypto.randomUUID(),
        null,
        a[0],
        a[1],
        a[2],
        a[3],
        a[4],
        a[5],
        a[6],
        a[7],
        a[8],
        'OpenStreetMap / Public Reference',
        'verified',
        now
      );
    }
  }

  // Seed historical milestone records (publicly documented events)
  const histCount = db.prepare('SELECT COUNT(*) as cnt FROM historical_records').get() as { cnt: number };
  if (histCount.cnt === 0) {
    const insertHist = db.prepare(
      'INSERT INTO historical_records (id, city, record_year, category, title, summary, metrics_json, data_source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const milestones = [
      [
        'Greater Noida',
        2012,
        'infrastructure',
        'Yamuna Expressway Commissioning',
        '165 km 6-lane access-controlled expressway connecting Greater Noida (Pari Chowk) to Agra opened in August 2012.',
        '{"length_km":165,"lanes":6}',
        'Public Infrastructure Archive',
      ],
      [
        'Greater Noida',
        2019,
        'transit',
        'NMRC Aqua Line Metro Launch',
        '29.7 km Noida-Greater Noida Metro corridor with 21 stations began passenger service in January 2019.',
        '{"length_km":29.7,"stations":21}',
        'NMRC Public Records',
      ],
      [
        'Greater Noida',
        2021,
        'urban_growth',
        'Knowledge Park & Institutional Corridor Expansion',
        'Continued expansion of universities, data centres, and logistics parks across Knowledge Park I-V and Techzone.',
        '{"focus":"Education & Techzone"}',
        'GNIDA Master Plan Reference',
      ],
      [
        'Greater Noida',
        2024,
        'infrastructure',
        'Noida International Airport Regional Connectivity',
        'Multimodal highway interchanges and regional transit planning connecting Greater Noida South to Jewar.',
        '{"corridor":"Yamuna Expressway"}',
        'Public GIS & Regional Planning',
      ],
    ] as const;

    for (const m of milestones) {
      insertHist.run(crypto.randomUUID(), m[0], m[1], m[2], m[3], m[4], m[5], m[6], now);
    }
  }
}
