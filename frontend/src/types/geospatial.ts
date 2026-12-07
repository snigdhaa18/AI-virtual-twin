export type DataStatus = 'live' | 'cached' | 'historical' | 'predicted' | 'simulated' | 'unavailable';

export type NavSection =
  | 'overview'
  | 'explore'
  | 'navigation'
  | 'traffic'
  | 'digital_twin'
  | 'infrastructure'
  | 'environment'
  | 'emergency'
  | 'simulations'
  | 'historical'
  | 'reports'
  | 'settings';

export type MapViewMode = '3d' | '2d' | 'satellite' | 'terrain';

export interface ActiveLayers {
  buildings: boolean;
  traffic: boolean;
  environment: boolean;
  infrastructure: boolean;
  emergency: boolean;
  reports: boolean;
  simulations: boolean;
}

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

export interface WeatherTelemetry {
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

export interface TrafficCorridor {
  id: string;
  name: string;
  highwayClass: string;
  coordinates: [number, number][];
  baseSpeedKmh: number;
  capacityVehiclesHr: number;
  simulatedVolumeHr: number;
  congestionIndex: number;
  estimatedSpeedKmh: number;
  dataStatus: 'simulated';
  label: string;
}

export interface TrafficForecast {
  model: string;
  validationR2: number;
  dataStatus: 'predicted';
  peakExpected: { hour: string; congestionIndex: number; predictedSpeedKmh: number; level: string };
  horizon12h: Array<{ hour: string; congestionIndex: number; predictedSpeedKmh: number; level: string }>;
  note: string;
}

export interface ExtrudedBuilding {
  id: string;
  name?: string;
  buildingType: string;
  levels: number;
  heightMeters: number;
  isApproximateExtrusion: boolean;
  coordinates: [number, number][];
}

export interface CitizenReport {
  id: string;
  user_id?: string;
  reporter_name: string;
  category: 'pothole' | 'accident' | 'road_closure' | 'waterlogging' | 'construction' | 'damaged_infrastructure' | 'other';
  title: string;
  description: string;
  photo_url?: string | null;
  lat: number;
  lon: number;
  address?: string | null;
  status: 'pending' | 'under_review' | 'verified' | 'rejected' | 'resolved';
  admin_notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SimulationResult {
  id: string;
  scenarioType: 'road_closure' | 'traffic_increase' | 'heavy_rainfall' | 'infrastructure_development';
  name: string;
  isSimulated: boolean;
  baselineMetrics: Record<string, unknown>;
  simulatedMetrics: Record<string, unknown>;
  baselineRoute?: RouteAlternative | null;
  detourRoute?: RouteAlternative | null;
  closurePoint?: { lat: number; lon: number };
  closureLabel?: string;
  corridors?: TrafficCorridor[];
  floodRiskZones?: Array<{
    name: string;
    lat: number;
    lon: number;
    radiusMeters: number;
    estimatedWaterDepthCm: number;
    riskLevel: string;
  }>;
  affectedGeojson?: {
    type: string;
    features: Array<{
      type: string;
      properties: Record<string, unknown>;
      geometry: { type: string; coordinates: unknown };
    }>;
  };
  disclaimer?: string;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'citizen' | 'analyst' | 'admin';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: string[];
  dataStatus?: DataStatus;
  timestamp: string;
}
