import { env } from '../config/env.js';
import { geoCache } from '../utils/cache.js';
import { db } from '../db/database.js';
import { haversineDistanceMeters, routePassesNearPoint, type LatLon } from '../utils/geo.js';

export type DataStatus = 'live' | 'cached' | 'historical' | 'predicted' | 'simulated' | 'unavailable';

export interface GeoPlace {
  id: string;
  name: string;
  category: string;
  lat: number;
  lon: number;
  address?: string;
  distanceMeters?: number;
  tags?: Record<string, string>;
  dataSource: string;
  dataStatus: DataStatus;
}

// Polite rate limiter for Nominatim (1 request per 1.1 seconds)
let lastNominatimCall = 0;
async function waitNominatimSlot(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastNominatimCall;
  if (elapsed < 1100) {
    await new Promise((r) => setTimeout(r, 1100 - elapsed));
  }
  lastNominatimCall = Date.now();
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 9000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function geocodeSearch(
  query: string,
  limit = 8,
  focusLat = 28.4744,
  focusLon = 77.504
): Promise<{ results: GeoPlace[]; dataStatus: DataStatus; dataSource: string; error?: string }> {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return { results: [], dataStatus: 'live', dataSource: 'Nominatim' };
  }

  const cacheKey = `nominatim:search:${cleanQuery.toLowerCase()}:${limit}`;
  const cached = geoCache.get<GeoPlace[]>(cacheKey);
  if (cached) {
    return { results: cached, dataStatus: 'cached', dataSource: 'OpenStreetMap Nominatim (Cached)' };
  }

  try {
    await waitNominatimSlot();
    const params = new URLSearchParams({
      q: cleanQuery,
      format: 'jsonv2',
      addressdetails: '1',
      limit: String(limit),
    });
    const url = `${env.nominatimBaseUrl}/search?${params.toString()}`;
    const raw = await fetchJsonWithTimeout<
      Array<{
        place_id: number;
        display_name: string;
        name?: string;
        lat: string;
        lon: string;
        category?: string;
        type?: string;
      }>
    >(url, {
      headers: {
        'User-Agent': env.nominatimUserAgent,
        Accept: 'application/json',
      },
    });

    const results: GeoPlace[] = raw.map((item) => {
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      const shortName = item.name || item.display_name.split(',')[0].trim();
      return {
        id: `osm-${item.place_id}`,
        name: shortName,
        category: item.type || item.category || 'place',
        lat,
        lon,
        address: item.display_name,
        distanceMeters: Math.round(haversineDistanceMeters({ lat: focusLat, lon: focusLon }, { lat, lon })),
        dataSource: 'OpenStreetMap Nominatim',
        dataStatus: 'live',
      };
    });

    geoCache.set(cacheKey, results, 10 * 60 * 1000);
    return { results, dataStatus: 'live', dataSource: 'OpenStreetMap Nominatim' };
  } catch (err) {
    // Graceful fallback to indexed local reference locations when offline/rate-limited
    const rows = db
      .prepare(
        `SELECT id, name, category, address, lat, lon, data_source
         FROM locations
         WHERE LOWER(name) LIKE ? OR LOWER(address) LIKE ? OR LOWER(city) LIKE ?
         LIMIT ?`
      )
      .all(`%${cleanQuery.toLowerCase()}%`, `%${cleanQuery.toLowerCase()}%`, `%${cleanQuery.toLowerCase()}%`, limit) as Array<{
      id: string;
      name: string;
      category: string;
      address: string;
      lat: number;
      lon: number;
      data_source: string;
    }>;

    const fallbackResults: GeoPlace[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      lat: r.lat,
      lon: r.lon,
      address: r.address,
      distanceMeters: Math.round(haversineDistanceMeters({ lat: focusLat, lon: focusLon }, { lat: r.lat, lon: r.lon })),
      dataSource: `${r.data_source} (Local Reference Index)`,
      dataStatus: rows.length > 0 ? 'historical' : 'unavailable',
    }));

    return {
      results: fallbackResults,
      dataStatus: fallbackResults.length > 0 ? 'historical' : 'unavailable',
      dataSource: 'Local Reference Index (Nominatim Unavailable)',
      error: (err as Error).message,
    };
  }
}

export async function reverseGeocode(
  lat: number,
  lon: number
): Promise<{
  name: string;
  address: string;
  city?: string;
  state?: string;
  country?: string;
  dataStatus: DataStatus;
  dataSource: string;
}> {
  const cacheKey = `nominatim:rev:${lat.toFixed(4)}:${lon.toFixed(4)}`;
  const cached = geoCache.get<{
    name: string;
    address: string;
    city?: string;
    state?: string;
    country?: string;
  }>(cacheKey);
  if (cached) {
    return { ...cached, dataStatus: 'cached', dataSource: 'OpenStreetMap Nominatim (Cached)' };
  }

  try {
    await waitNominatimSlot();
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      format: 'jsonv2',
      addressdetails: '1',
    });
    const raw = await fetchJsonWithTimeout<{
      display_name?: string;
      name?: string;
      address?: Record<string, string>;
    }>(`${env.nominatimBaseUrl}/reverse?${params.toString()}`, {
      headers: {
        'User-Agent': env.nominatimUserAgent,
        Accept: 'application/json',
      },
    });

    const addr = raw.address || {};
    const result = {
      name:
        raw.name ||
        addr.amenity ||
        addr.building ||
        addr.road ||
        addr.suburb ||
        addr.city ||
        `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      address: raw.display_name || `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      city: addr.city || addr.town || addr.village || addr.state_district,
      state: addr.state,
      country: addr.country,
    };
    geoCache.set(cacheKey, result, 15 * 60 * 1000);
    return { ...result, dataStatus: 'live', dataSource: 'OpenStreetMap Nominatim' };
  } catch {
    return {
      name: `Coordinate ${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      address: `Lat ${lat.toFixed(5)}, Lon ${lon.toFixed(5)} (Reverse geocoder unreachable)`,
      dataStatus: 'unavailable',
      dataSource: 'Coordinate Telemetry',
    };
  }
}

const OVERPASS_CATEGORY_FILTERS: Record<string, string[]> = {
  hospital: ['["amenity"~"hospital|clinic"]'],
  school: ['["amenity"~"school|college"]'],
  university: ['["amenity"="university"]'],
  restaurant: ['["amenity"~"restaurant|cafe|fast_food"]'],
  fuel: ['["amenity"="fuel"]'],
  emergency: ['["amenity"~"hospital|fire_station|police"]'],
  fire_station: ['["amenity"="fire_station"]'],
  police: ['["amenity"="police"]'],
  transit: ['["railway"~"station|subway_entrance"]', '["amenity"="bus_station"]', '["highway"="bus_stop"]'],
  shopping: ['["shop"~"mall|supermarket|department_store"]'],
  infrastructure: [
    '["power"~"substation|plant"]',
    '["man_made"~"water_tower|water_works|bridge"]',
    '["amenity"~"hospital|university|fire_station|police"]',
  ],
  all: [
    '["amenity"~"hospital|university|school|restaurant|fuel|fire_station|police"]',
    '["railway"="station"]',
    '["shop"="mall"]',
  ],
};

export async function fetchNearbyOSM(
  lat: number,
  lon: number,
  radiusMeters = 5000,
  category = 'all'
): Promise<{ places: GeoPlace[]; dataStatus: DataStatus; dataSource: string; error?: string }> {
  const safeRadius = Math.min(Math.max(radiusMeters, 300), 20000);
  const catKey = category.toLowerCase();
  const cacheKey = `overpass:nearby:${lat.toFixed(3)}:${lon.toFixed(3)}:${safeRadius}:${catKey}`;
  const cached = geoCache.get<GeoPlace[]>(cacheKey);
  if (cached) {
    return { places: cached, dataStatus: 'cached', dataSource: 'OpenStreetMap Overpass (Cached)' };
  }

  const filters = OVERPASS_CATEGORY_FILTERS[catKey] || OVERPASS_CATEGORY_FILTERS.all;
  const clauses = filters
    .map(
      (f) =>
        `node${f}(around:${safeRadius},${lat},${lon});way${f}(around:${safeRadius},${lat},${lon});`
    )
    .join('\n');

  const query = `[out:json][timeout:12];(\n${clauses}\n);out center 60;`;

  try {
    const raw = await fetchJsonWithTimeout<{
      elements: Array<{
        id: number;
        type: string;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: Record<string, string>;
      }>;
    }>(
      env.overpassBaseUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
      },
      12000
    );

    const seen = new Set<string>();
    const places: GeoPlace[] = [];

    for (const el of raw.elements || []) {
      const pLat = el.lat ?? el.center?.lat;
      const pLon = el.lon ?? el.center?.lon;
      if (pLat === undefined || pLon === undefined) continue;
      const tags = el.tags || {};
      const name = tags.name || tags['name:en'] || tags.operator;
      if (!name) continue;
      const dedupKey = `${name.toLowerCase()}-${pLat.toFixed(3)}-${pLon.toFixed(3)}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      const resolvedCategory =
        tags.amenity || tags.railway || tags.shop || tags.power || tags.man_made || catKey;

      places.push({
        id: `osm-${el.type}-${el.id}`,
        name,
        category: resolvedCategory,
        lat: pLat,
        lon: pLon,
        address: [tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter(Boolean).join(', ') || undefined,
        distanceMeters: Math.round(haversineDistanceMeters({ lat, lon }, { lat: pLat, lon: pLon })),
        tags,
        dataSource: 'OpenStreetMap Overpass API',
        dataStatus: 'live',
      });
    }

    places.sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));
    geoCache.set(cacheKey, places, 10 * 60 * 1000);
    return { places, dataStatus: 'live', dataSource: 'OpenStreetMap Overpass API' };
  } catch (err) {
    // Fallback to local verified reference locations within radius
    const localRows = db
      .prepare('SELECT id, name, category, address, lat, lon, data_source FROM locations')
      .all() as Array<{
      id: string;
      name: string;
      category: string;
      address: string;
      lat: number;
      lon: number;
      data_source: string;
    }>;

    const matching = localRows
      .map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        lat: r.lat,
        lon: r.lon,
        address: r.address,
        distanceMeters: Math.round(haversineDistanceMeters({ lat, lon }, { lat: r.lat, lon: r.lon })),
        dataSource: `${r.data_source} (Local Index - Overpass Unavailable)`,
        dataStatus: 'historical' as DataStatus,
      }))
      .filter((r) => {
        if ((r.distanceMeters ?? 999999) > safeRadius * 2) return false;
        if (catKey === 'all') return true;
        if (catKey === 'emergency') return r.category === 'hospital';
        return r.category.toLowerCase().includes(catKey);
      })
      .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));

    return {
      places: matching,
      dataStatus: matching.length > 0 ? 'historical' : 'unavailable',
      dataSource: 'Local Reference Index (Overpass API Unavailable)',
      error: (err as Error).message,
    };
  }
}

export interface ExtrudedBuildingFeature {
  id: string;
  name?: string;
  buildingType: string;
  levels: number;
  heightMeters: number;
  isApproximateExtrusion: boolean;
  coordinates: [number, number][];
}

export async function fetchBuildingsOSM(
  lat: number,
  lon: number,
  radiusMeters = 900
): Promise<{
  buildings: ExtrudedBuildingFeature[];
  dataStatus: DataStatus;
  dataSource: string;
  note: string;
}> {
  const safeRadius = Math.min(Math.max(radiusMeters, 200), 1500);
  const cacheKey = `overpass:buildings:${lat.toFixed(3)}:${lon.toFixed(3)}:${safeRadius}`;
  const cached = geoCache.get<ExtrudedBuildingFeature[]>(cacheKey);
  if (cached) {
    return {
      buildings: cached,
      dataStatus: 'cached',
      dataSource: 'OpenStreetMap Overpass Buildings (Cached)',
      note: 'Heights derived from OSM height/levels tags or approximate default extrusion (3.5m/level).',
    };
  }

  const query = `[out:json][timeout:12];way["building"](around:${safeRadius},${lat},${lon});out geom 180;`;
  try {
    const raw = await fetchJsonWithTimeout<{
      elements: Array<{
        id: number;
        tags?: Record<string, string>;
        geometry?: Array<{ lat: number; lon: number }>;
      }>;
    }>(
      env.overpassBaseUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
      },
      12000
    );

    const buildings: ExtrudedBuildingFeature[] = [];
    for (const el of raw.elements || []) {
      if (!el.geometry || el.geometry.length < 3) continue;
      const tags = el.tags || {};
      const parsedHeight = tags.height ? parseFloat(tags.height) : NaN;
      const parsedLevels = tags['building:levels'] ? parseInt(tags['building:levels'], 10) : NaN;
      const levels = Number.isFinite(parsedLevels) && parsedLevels > 0 ? parsedLevels : 3;
      const hasExplicitHeight = Number.isFinite(parsedHeight) && parsedHeight > 0;
      const heightMeters = hasExplicitHeight ? parsedHeight : levels * 3.5;

      buildings.push({
        id: `bldg-${el.id}`,
        name: tags.name || undefined,
        buildingType: tags.building || 'yes',
        levels,
        heightMeters,
        isApproximateExtrusion: !hasExplicitHeight,
        coordinates: el.geometry.map((pt) => [pt.lon, pt.lat]),
      });
    }

    geoCache.set(cacheKey, buildings, 20 * 60 * 1000);
    return {
      buildings,
      dataStatus: 'live',
      dataSource: 'OpenStreetMap Overpass API',
      note: 'OSM building footprints extruded using tagged height or approximate 3.5m/level estimate.',
    };
  } catch {
    return {
      buildings: [],
      dataStatus: 'unavailable',
      dataSource: 'OpenStreetMap Overpass API',
      note: '3D building footprint query timed out or unavailable; no synthetic buildings substituted.',
    };
  }
}

export async function fetchWeatherAndAQI(lat: number, lon: number): Promise<{
  weather: {
    temperatureC: number | null;
    apparentTemperatureC: number | null;
    humidityPct: number | null;
    rainfallMm: number | null;
    windSpeedKmh: number | null;
    windDirectionDeg: number | null;
    weatherCode: number | null;
    weatherDescription: string;
    hourlyTemperature: Array<{ time: string; tempC: number; rainMm: number }>;
  };
  airQuality: {
    usAqi: number | null;
    europeanAqi: number | null;
    pm25: number | null;
    pm10: number | null;
    no2: number | null;
    category: string;
  };
  alerts: Array<{ level: 'info' | 'warning' | 'alert'; title: string; detail: string }>;
  timestamp: string;
  dataSource: string;
  dataStatus: DataStatus;
}> {
  const cacheKey = `openmeteo:${lat.toFixed(2)}:${lon.toFixed(2)}`;
  const cached = geoCache.get<ReturnType<typeof fetchWeatherAndAQI> extends Promise<infer R> ? R : never>(cacheKey);
  if (cached) {
    return { ...cached, dataStatus: 'cached' };
  }

  const weatherUrl = `${env.openMeteoBaseUrl}/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,rain,precipitation,weather_code,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,precipitation&forecast_days=1&timezone=auto`;
  const aqiUrl = `${env.openMeteoAirQualityUrl}/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,european_aqi,pm10,pm2_5,nitrogen_dioxide&timezone=auto`;

  try {
    const [wRes, aRes] = await Promise.allSettled([
      fetchJsonWithTimeout<{
        current?: {
          time?: string;
          temperature_2m?: number;
          relative_humidity_2m?: number;
          apparent_temperature?: number;
          rain?: number;
          precipitation?: number;
          weather_code?: number;
          wind_speed_10m?: number;
          wind_direction_10m?: number;
        };
        hourly?: {
          time?: string[];
          temperature_2m?: number[];
          precipitation?: number[];
        };
      }>(weatherUrl),
      fetchJsonWithTimeout<{
        current?: {
          us_aqi?: number;
          european_aqi?: number;
          pm10?: number;
          pm2_5?: number;
          nitrogen_dioxide?: number;
        };
      }>(aqiUrl),
    ]);

    const w = wRes.status === 'fulfilled' ? wRes.value : null;
    const aq = aRes.status === 'fulfilled' ? aRes.value : null;

    if (!w && !aq) {
      throw new Error('Both Open-Meteo endpoints unreachable');
    }

    const curW = w?.current || {};
    const curA = aq?.current || {};
    const usAqi = curA.us_aqi ?? null;
    const rainfallMm = curW.precipitation ?? curW.rain ?? null;
    const tempC = curW.temperature_2m ?? null;

    const aqiCategory =
      usAqi === null
        ? 'Unavailable'
        : usAqi <= 50
          ? 'Good'
          : usAqi <= 100
            ? 'Moderate'
            : usAqi <= 150
              ? 'Unhealthy for Sensitive Groups'
              : usAqi <= 200
                ? 'Unhealthy'
                : usAqi <= 300
                  ? 'Very Unhealthy'
                  : 'Hazardous';

    const alerts: Array<{ level: 'info' | 'warning' | 'alert'; title: string; detail: string }> = [];
    if (usAqi !== null && usAqi > 150) {
      alerts.push({
        level: usAqi > 250 ? 'alert' : 'warning',
        title: `Elevated Air Quality Index (US AQI ${usAqi})`,
        detail: `PM2.5 is ${curA.pm2_5 ?? 'N/A'} µg/m³. Limit prolonged outdoor exertion.`,
      });
    }
    if (rainfallMm !== null && rainfallMm >= 5) {
      alerts.push({
        level: rainfallMm >= 20 ? 'alert' : 'warning',
        title: 'Active Rainfall Advisory',
        detail: `Current precipitation ${rainfallMm} mm/hr; monitor low-lying road underpasses.`,
      });
    }
    if (tempC !== null && tempC >= 40) {
      alerts.push({
        level: 'warning',
        title: 'High Heat Advisory',
        detail: `Ambient temperature ${tempC}°C.`,
      });
    }

    const hourlyTimes = w?.hourly?.time || [];
    const hourlyTemps = w?.hourly?.temperature_2m || [];
    const hourlyRain = w?.hourly?.precipitation || [];
    const hourlyTemperature = hourlyTimes.slice(0, 12).map((t, i) => ({
      time: t,
      tempC: hourlyTemps[i] ?? 0,
      rainMm: hourlyRain[i] ?? 0,
    }));

    const payload = {
      weather: {
        temperatureC: tempC,
        apparentTemperatureC: curW.apparent_temperature ?? null,
        humidityPct: curW.relative_humidity_2m ?? null,
        rainfallMm,
        windSpeedKmh: curW.wind_speed_10m ?? null,
        windDirectionDeg: curW.wind_direction_10m ?? null,
        weatherCode: curW.weather_code ?? null,
        weatherDescription: decodeWeatherCode(curW.weather_code),
        hourlyTemperature,
      },
      airQuality: {
        usAqi,
        europeanAqi: curA.european_aqi ?? null,
        pm25: curA.pm2_5 ?? null,
        pm10: curA.pm10 ?? null,
        no2: curA.nitrogen_dioxide ?? null,
        category: aqiCategory,
      },
      alerts,
      timestamp: curW.time || new Date().toISOString(),
      dataSource: 'Open-Meteo Weather & Air Quality API',
      dataStatus: 'live' as DataStatus,
    };

    geoCache.set(cacheKey, payload, 5 * 60 * 1000);
    return payload;
  } catch {
    return {
      weather: {
        temperatureC: null,
        apparentTemperatureC: null,
        humidityPct: null,
        rainfallMm: null,
        windSpeedKmh: null,
        windDirectionDeg: null,
        weatherCode: null,
        weatherDescription: 'Weather telemetry unavailable',
        hourlyTemperature: [],
      },
      airQuality: {
        usAqi: null,
        europeanAqi: null,
        pm25: null,
        pm10: null,
        no2: null,
        category: 'Unavailable',
      },
      alerts: [],
      timestamp: new Date().toISOString(),
      dataSource: 'Open-Meteo (Unavailable)',
      dataStatus: 'unavailable',
    };
  }
}

export async function fetchHistoricalWeather(
  lat: number,
  lon: number,
  startDate: string,
  endDate: string
): Promise<{
  series: Array<{ date: string; tempMeanC: number | null; tempMaxC: number | null; precipitationMm: number | null }>;
  summary: { avgTempC: number | null; totalRainfallMm: number; maxTempC: number | null };
  dataSource: string;
  dataStatus: DataStatus;
}> {
  const cacheKey = `openmeteo:hist:${lat.toFixed(2)}:${lon.toFixed(2)}:${startDate}:${endDate}`;
  const cached = geoCache.get<ReturnType<typeof fetchHistoricalWeather> extends Promise<infer R> ? R : never>(cacheKey);
  if (cached) return cached;

  try {
    const url = `${env.openMeteoArchiveUrl}/archive?latitude=${lat}&longitude=${lon}&start_date=${startDate}&end_date=${endDate}&daily=temperature_2m_max,temperature_2m_mean,precipitation_sum&timezone=auto`;
    const raw = await fetchJsonWithTimeout<{
      daily?: {
        time?: string[];
        temperature_2m_max?: Array<number | null>;
        temperature_2m_mean?: Array<number | null>;
        precipitation_sum?: Array<number | null>;
      };
    }>(url, undefined, 10000);

    const times = raw.daily?.time || [];
    const means = raw.daily?.temperature_2m_mean || [];
    const maxs = raw.daily?.temperature_2m_max || [];
    const rains = raw.daily?.precipitation_sum || [];

    const series = times.map((date, idx) => ({
      date,
      tempMeanC: means[idx] ?? null,
      tempMaxC: maxs[idx] ?? null,
      precipitationMm: rains[idx] ?? null,
    }));

    const validMeans = means.filter((v): v is number => v !== null);
    const validMaxs = maxs.filter((v): v is number => v !== null);
    const totalRainfallMm = Number(
      rains.reduce<number>((acc, v) => acc + (v ?? 0), 0).toFixed(1)
    );
    const avgTempC =
      validMeans.length > 0
        ? Number((validMeans.reduce((a, b) => a + b, 0) / validMeans.length).toFixed(1))
        : null;
    const maxTempC = validMaxs.length > 0 ? Math.max(...validMaxs) : null;

    const result = {
      series,
      summary: { avgTempC, totalRainfallMm, maxTempC },
      dataSource: 'Open-Meteo Historical Archive API',
      dataStatus: 'historical' as DataStatus,
    };
    geoCache.set(cacheKey, result, 30 * 60 * 1000);
    return result;
  } catch {
    return {
      series: [],
      summary: { avgTempC: null, totalRainfallMm: 0, maxTempC: null },
      dataSource: 'Open-Meteo Historical Archive (Unavailable)',
      dataStatus: 'unavailable',
    };
  }
}

export interface RouteAlternative {
  id: string;
  label: string;
  profile: 'driving' | 'walking' | 'cycling';
  distanceMeters: number;
  durationSeconds: number;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  steps: Array<{ instruction: string; distanceMeters: number; durationSeconds: number; name: string }>;
  affectedByClosures: boolean;
  nearbyHazards: string[];
  aiScore: number;
  aiRecommended: boolean;
  aiExplanation: string;
}

export async function calculateSmartRoutes(params: {
  origin: LatLon;
  destination: LatLon;
  profile: 'driving' | 'walking' | 'cycling';
  avoidPoints?: Array<{ lat: number; lon: number; label: string }>;
  weatherRainfallMm?: number | null;
}): Promise<{
  routes: RouteAlternative[];
  dataSource: string;
  dataStatus: DataStatus;
  trafficNotice: string;
}> {
  const osrmProfile =
    params.profile === 'walking' ? 'foot' : params.profile === 'cycling' ? 'bicycle' : 'driving';
  const coords = `${params.origin.lon},${params.origin.lat};${params.destination.lon},${params.destination.lat}`;
  const url = `${env.osrmBaseUrl}/route/v1/${osrmProfile}/${coords}?alternatives=true&steps=true&geometries=geojson&overview=full`;

  try {
    const raw = await fetchJsonWithTimeout<{
      code: string;
      routes: Array<{
        distance: number;
        duration: number;
        geometry: { type: 'LineString'; coordinates: [number, number][] };
        legs: Array<{
          steps: Array<{
            name: string;
            distance: number;
            duration: number;
            maneuver?: { type?: string; modifier?: string };
          }>;
        }>;
      }>;
    }>(url, undefined, 10000);

    if (raw.code !== 'Ok' || !raw.routes?.length) {
      throw new Error(`OSRM returned code ${raw.code}`);
    }

    const avoidPoints = params.avoidPoints || [];
    const weatherPenalty =
      params.weatherRainfallMm && params.weatherRainfallMm >= 5 ? 1.15 : 1.0;

    let routes: RouteAlternative[] = raw.routes.map((r, idx) => {
      const hazards = avoidPoints
        .filter((pt) => routePassesNearPoint(r.geometry.coordinates, pt, 150))
        .map((pt) => pt.label);
      const affectedByClosures = hazards.length > 0;

      const steps = (r.legs?.[0]?.steps || []).slice(0, 25).map((s) => ({
        instruction: [s.maneuver?.type, s.maneuver?.modifier, s.name ? `onto ${s.name}` : '']
          .filter(Boolean)
          .join(' '),
        distanceMeters: Math.round(s.distance),
        durationSeconds: Math.round(s.duration),
        name: s.name || 'Unnamed road',
      }));

      const adjustedDuration = Math.round(r.duration * weatherPenalty);
      const closurePenalty = affectedByClosures ? 100000 : 0;
      const aiScore = Math.max(0, Math.round(100 - adjustedDuration / 120 - r.distance / 2500 - (affectedByClosures ? 60 : 0)));

      return {
        id: `route-${idx + 1}`,
        label: idx === 0 ? 'Fastest Corridor' : `Alternative ${idx}`,
        profile: params.profile,
        distanceMeters: Math.round(r.distance),
        durationSeconds: adjustedDuration,
        geometry: r.geometry,
        steps,
        affectedByClosures,
        nearbyHazards: hazards,
        aiScore: aiScore - (closurePenalty > 0 ? 50 : 0),
        aiRecommended: false,
        aiExplanation: '',
      };
    });

    // If all routes pass through a simulated road closure, compute an explicit OSRM detour via perpendicular offset waypoint
    if (avoidPoints.length > 0 && routes.every((r) => r.affectedByClosures)) {
      const target = avoidPoints[0];
      const offsetCandidates: LatLon[] = [
        { lat: target.lat + 0.012, lon: target.lon + 0.012 },
        { lat: target.lat - 0.012, lon: target.lon - 0.012 },
      ];
      for (const wp of offsetCandidates) {
        try {
          const detourUrl = `${env.osrmBaseUrl}/route/v1/${osrmProfile}/${params.origin.lon},${params.origin.lat};${wp.lon},${wp.lat};${params.destination.lon},${params.destination.lat}?steps=true&geometries=geojson&overview=full`;
          const detourRaw = await fetchJsonWithTimeout<typeof raw>(detourUrl, undefined, 8000);
          if (detourRaw.code === 'Ok' && detourRaw.routes?.[0]) {
            const dr = detourRaw.routes[0];
            const detourHazards = avoidPoints
              .filter((pt) => routePassesNearPoint(dr.geometry.coordinates, pt, 140))
              .map((pt) => pt.label);
            if (detourHazards.length === 0) {
              routes.push({
                id: 'route-detour',
                label: 'Simulated Closure Detour',
                profile: params.profile,
                distanceMeters: Math.round(dr.distance),
                durationSeconds: Math.round(dr.duration * weatherPenalty),
                geometry: dr.geometry,
                steps: (dr.legs?.flatMap((l) => l.steps) || []).slice(0, 25).map((s) => ({
                  instruction: [s.maneuver?.type, s.maneuver?.modifier, s.name ? `onto ${s.name}` : '']
                    .filter(Boolean)
                    .join(' '),
                  distanceMeters: Math.round(s.distance),
                  durationSeconds: Math.round(s.duration),
                  name: s.name || 'Unnamed road',
                })),
                affectedByClosures: false,
                nearbyHazards: [],
                aiScore: 92,
                aiRecommended: false,
                aiExplanation: `Bypasses closed/hazardous zone (${avoidPoints.map((a) => a.label).join(', ')}).`,
              });
              break;
            }
          }
        } catch {
          // Continue trying next candidate
        }
      }
    }

    // Rank routes and attach AI reasoning grounded in observed OSRM + weather + hazard factors
    const fastest = routes.reduce((a, b) => (a.durationSeconds < b.durationSeconds ? a : b));
    const shortest = routes.reduce((a, b) => (a.distanceMeters < b.distanceMeters ? a : b));
    routes = routes.sort((a, b) => {
      if (a.affectedByClosures !== b.affectedByClosures) return a.affectedByClosures ? 1 : -1;
      return a.durationSeconds - b.durationSeconds;
    });

    routes.forEach((r, idx) => {
      const reasons: string[] = [];
      if (idx === 0) {
        r.aiRecommended = true;
        if (!r.affectedByClosures && avoidPoints.length > 0) {
          reasons.push('avoids active road closure / reported hazard');
        }
        if (r.id === fastest.id) {
          reasons.push(`fastest free-flow OSRM estimate (${Math.round(r.durationSeconds / 60)} min)`);
        }
        if (r.id === shortest.id) {
          reasons.push(`shortest path (${(r.distanceMeters / 1000).toFixed(2)} km)`);
        }
        if (params.weatherRainfallMm && params.weatherRainfallMm >= 5) {
          reasons.push(`adjusted for ${params.weatherRainfallMm} mm/hr rainfall`);
        }
        r.aiExplanation =
          reasons.length > 0
            ? `Recommended: ${reasons.join('; ')}.`
            : 'Recommended based on optimal OSRM travel time and distance.';
      } else {
        if (r.affectedByClosures) {
          r.aiExplanation = `Impacted by active closure/hazard (${r.nearbyHazards.join(', ')}).`;
        } else {
          const deltaMin = Math.round((r.durationSeconds - routes[0].durationSeconds) / 60);
          r.aiExplanation = `Alternative corridor (+${Math.max(0, deltaMin)} min vs recommended).`;
        }
      }
    });

    return {
      routes,
      dataSource: 'OSRM Routing Engine (OpenStreetMap Road Graph)',
      dataStatus: 'live',
      trafficNotice:
        'Travel times reflect OSRM road-graph free-flow speed adjusted for Open-Meteo weather and reported/simulated closures; live commercial vehicle probe traffic is not connected.',
    };
  } catch {
    return {
      routes: [],
      dataSource: 'OSRM Routing Engine (Unavailable)',
      dataStatus: 'unavailable',
      trafficNotice: 'Routing engine unreachable; unable to compute road geometry.',
    };
  }
}

function decodeWeatherCode(code?: number): string {
  if (code === undefined || code === null) return 'Unknown';
  const map: Record<number, string> = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    71: 'Slight snow',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    95: 'Thunderstorm',
  };
  return map[code] || `WMO Code ${code}`;
}
