import type {
  AuthUser,
  CitizenReport,
  DataStatus,
  ExtrudedBuilding,
  GeoPlace,
  RouteAlternative,
  SimulationResult,
  TrafficCorridor,
  TrafficForecast,
  WeatherTelemetry,
} from '../types/geospatial';

function resolveBaseUrl(raw: string | undefined, fallback: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return fallback;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  return `https://${trimmed}`;
}

export const API_BASE_URL = resolveBaseUrl(
  import.meta.env.VITE_API_BASE_URL,
  import.meta.env.PROD ? '' : 'http://localhost:4000'
);
export const WS_URL = resolveBaseUrl(
  import.meta.env.VITE_WS_URL,
  import.meta.env.PROD ? '' : API_BASE_URL
);

let authToken: string | null = localStorage.getItem('avt_token');

export function setAuthToken(token: string | null) {
  authToken = token;
  if (token) localStorage.setItem('avt_token', token);
  else localStorage.removeItem('avt_token');
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () =>
    apiFetch<{ status: string; dbMode: string; aiEngineStatus: string }>('/api/health'),

  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (fullName: string, email: string, password: string) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password }),
    }),

  me: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),

  searchLocations: (q: string, lat = 28.4744, lon = 77.504, limit = 8) =>
    apiFetch<{ results: GeoPlace[]; dataStatus: DataStatus; dataSource: string; error?: string }>(
      `/api/locations/search?q=${encodeURIComponent(q)}&lat=${lat}&lon=${lon}&limit=${limit}`
    ),

  reverseGeocode: (lat: number, lon: number) =>
    apiFetch<{ name: string; address: string; city?: string; state?: string; country?: string; dataStatus: DataStatus; dataSource: string }>(
      `/api/locations/reverse?lat=${lat}&lon=${lon}`
    ),

  nearbyPlaces: (lat: number, lon: number, category = 'all', radius = 5000) =>
    apiFetch<{ places: GeoPlace[]; dataStatus: DataStatus; dataSource: string }>(
      `/api/locations/nearby?lat=${lat}&lon=${lon}&category=${encodeURIComponent(category)}&radius=${radius}`
    ),

  buildings: (lat: number, lon: number, radius = 750) =>
    apiFetch<{ buildings: ExtrudedBuilding[]; dataStatus: DataStatus; dataSource: string; note: string }>(
      `/api/locations/buildings?lat=${lat}&lon=${lon}&radius=${radius}`
    ),

  locationHistory: () =>
    apiFetch<{
      history: Array<{ id: string; query: string; selected_name: string | null; lat: number | null; lon: number | null; created_at: string }>;
      anchors: Array<{ id: string; name: string; category: string; city: string; address: string; lat: number; lon: number }>;
    }>('/api/locations/history'),

  calculateRoute: (
    origin: { lat: number; lon: number; name?: string },
    destination: { lat: number; lon: number; name?: string },
    profile: 'driving' | 'walking' | 'cycling' = 'driving',
    avoidPoints?: Array<{ lat: number; lon: number; label: string }>
  ) =>
    apiFetch<{
      routes: RouteAlternative[];
      dataSource: string;
      dataStatus: DataStatus;
      trafficNotice: string;
      weatherContext: { rainfallMm: number | null; description: string };
      activeHazardsConsidered: number;
    }>('/api/routes/calculate', {
      method: 'POST',
      body: JSON.stringify({ origin, destination, profile, avoidPoints }),
    }),

  traffic: (lat = 28.4744, lon = 77.504, hour?: number, multiplier?: number) => {
    const params = new URLSearchParams({ lat: String(lat), lon: String(lon) });
    if (hour !== undefined) params.set('hour', String(hour));
    if (multiplier !== undefined) params.set('multiplier', String(multiplier));
    return apiFetch<{
      corridors: TrafficCorridor[];
      summary: { avgCongestionIndex: number; avgSpeedKmh: number; congestedCorridors: number; hourOfDay: number; demandMultiplier: number };
      dataStatus: 'simulated';
      disclaimer: string;
      mlForecast: TrafficForecast | null;
      mlStatus: 'predicted' | 'unavailable';
      reportedIncidents: CitizenReport[];
    }>(`/api/traffic?${params.toString()}`);
  },

  weather: (lat = 28.4744, lon = 77.504) =>
    apiFetch<WeatherTelemetry>(`/api/weather?lat=${lat}&lon=${lon}`),

  historical: (city = 'Greater Noida', year = 2024, lat = 28.4744, lon = 77.504) =>
    apiFetch<{
      city: string;
      selectedYear: number;
      milestones: Array<{ id: string; record_year: number; category: string; title: string; summary: string; data_source: string; metrics: Record<string, unknown> }>;
      environmentalArchive: {
        series: Array<{ date: string; tempMeanC: number | null; tempMaxC: number | null; precipitationMm: number | null }>;
        summary: { avgTempC: number | null; totalRainfallMm: number; maxTempC: number | null };
        dataSource: string;
        dataStatus: DataStatus;
      };
      imageryNotice: string;
    }>(`/api/historical?city=${encodeURIComponent(city)}&year=${year}&lat=${lat}&lon=${lon}`),

  infrastructure: (lat = 28.4744, lon = 77.504, radius = 6000) =>
    apiFetch<{
      assets: GeoPlace[];
      dataSource: string;
      dataStatus: DataStatus;
      statusNotice: string;
      loggedIssues: Array<{
        id: string;
        asset_name: string;
        asset_type: string;
        issue_type: string;
        severity: string;
        description: string;
        lat: number;
        lon: number;
        status: string;
        created_at: string;
      }>;
    }>(`/api/infrastructure?lat=${lat}&lon=${lon}&radius=${radius}`),

  createInfrastructureIssue: (payload: {
    assetName: string;
    assetType: string;
    issueType: string;
    severity: string;
    description: string;
    lat: number;
    lon: number;
  }) =>
    apiFetch<{ issue: unknown }>('/api/infrastructure/issues', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  emergency: (lat = 28.4744, lon = 77.504, radius = 8000) =>
    apiFetch<{
      facilities: GeoPlace[];
      nearestFacility: GeoPlace | null;
      activeHazards: CitizenReport[];
      dataSource: string;
      dataStatus: DataStatus;
      disclaimer: string;
    }>(`/api/emergency?lat=${lat}&lon=${lon}&radius=${radius}`),

  getReports: (status?: string) =>
    apiFetch<{ reports: CitizenReport[] }>(`/api/reports${status ? `?status=${encodeURIComponent(status)}` : ''}`),

  submitReport: (formData: FormData) =>
    apiFetch<{ report: CitizenReport }>('/api/reports', {
      method: 'POST',
      body: formData,
    }),

  updateReportStatus: (id: string, status: string, adminNotes?: string) =>
    apiFetch<{ report: CitizenReport }>(`/api/reports/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNotes }),
    }),

  getSimulations: () => apiFetch<{ simulations: SimulationResult[] }>('/api/simulations'),

  runSimulation: (payload: Record<string, unknown>) =>
    apiFetch<SimulationResult>('/api/simulations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  aiChat: (message: string, context: { lat: number; lon: number; cityName: string }) =>
    apiFetch<{
      reply: string;
      toolCalls: string[];
      mapActions: Array<Record<string, unknown>>;
      dataStatus: DataStatus;
      data?: Record<string, unknown>;
    }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message, context }),
    }),
};
