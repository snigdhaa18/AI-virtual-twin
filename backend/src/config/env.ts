import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env first if present, then backend/.env
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function normalizeServiceUrl(raw: string, fallback: string): string {
  const val = (raw || fallback).trim().replace(/\/+$/, '');
  if (val.startsWith('http://') || val.startsWith('https://')) return val;
  if (val.includes('localhost') || val.includes('127.0.0.1') || val.includes(':')) {
    return `http://${val}`;
  }
  return `https://${val}`;
}

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: normalizeServiceUrl(process.env.FRONTEND_URL || '', 'http://localhost:5173'),
  aiEngineUrl: normalizeServiceUrl(process.env.AI_ENGINE_URL || '', 'http://localhost:8000'),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-change-in-production-ai-virtual-twin-secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  databaseUrl: process.env.DATABASE_URL || '',
  nominatimBaseUrl: process.env.NOMINATIM_BASE_URL || 'https://nominatim.openstreetmap.org',
  nominatimUserAgent: process.env.NOMINATIM_USER_AGENT || 'AIVirtualTwin/1.0 (geospatial-platform)',
  overpassBaseUrl: process.env.OVERPASS_BASE_URL || 'https://overpass-api.de/api/interpreter',
  osrmBaseUrl: process.env.OSRM_BASE_URL || 'https://router.project-osrm.org',
  openMeteoBaseUrl: process.env.OPEN_METEO_BASE_URL || 'https://api.open-meteo.com/v1',
  openMeteoAirQualityUrl: process.env.OPEN_METEO_AIR_QUALITY_URL || 'https://air-quality-api.open-meteo.com/v1',
  openMeteoArchiveUrl: process.env.OPEN_METEO_ARCHIVE_URL || 'https://archive-api.open-meteo.com/v1',
};
