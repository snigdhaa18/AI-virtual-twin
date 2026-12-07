import crypto from 'node:crypto';
import { db } from '../db/database.js';
import { calculateSmartRoutes } from './externalGeoService.js';
import { haversineDistanceMeters, type LatLon } from '../utils/geo.js';

export interface SimulatedTrafficCorridor {
  id: string;
  name: string;
  highwayClass: string;
  coordinates: [number, number][]; // [lon, lat]
  baseSpeedKmh: number;
  capacityVehiclesHr: number;
  simulatedVolumeHr: number;
  congestionIndex: number; // 0..1
  estimatedSpeedKmh: number;
  dataStatus: 'simulated';
  label: string;
}

// Reference Greater Noida arterial geometries (real corridor alignments, SIMULATED traffic flow metrics)
export const GREATER_NOIDA_CORRIDORS: Array<{
  id: string;
  name: string;
  highwayClass: string;
  coordinates: [number, number][];
  baseSpeedKmh: number;
  capacityVehiclesHr: number;
  typicalLoadFactor: number;
}> = [
  {
    id: 'corridor-noida-gn-expressway',
    name: 'Noida–Greater Noida Expressway Approach (Pari Chowk)',
    highwayClass: 'motorway',
    coordinates: [
      [77.4685, 28.4982],
      [77.4860, 28.4838],
      [77.5030, 28.4720],
      [77.5165, 28.4652],
    ],
    baseSpeedKmh: 80,
    capacityVehiclesHr: 4200,
    typicalLoadFactor: 0.68,
  },
  {
    id: 'corridor-knowledge-park-2',
    name: 'Knowledge Park II – Expo Mart Arterial',
    highwayClass: 'primary',
    coordinates: [
      [77.4925, 28.4688],
      [77.4986, 28.4631],
      [77.5015, 28.4606],
      [77.5110, 28.4622],
      [77.5165, 28.4652],
    ],
    baseSpeedKmh: 50,
    capacityVehiclesHr: 2200,
    typicalLoadFactor: 0.62,
  },
  {
    id: 'corridor-surajpur-kasna',
    name: 'Surajpur – Kasna Road (Alpha/Beta Belt)',
    highwayClass: 'primary',
    coordinates: [
      [77.4882, 28.5142],
      [77.4984, 28.4955],
      [77.5086, 28.4810],
      [77.5165, 28.4652],
      [77.5285, 28.4498],
    ],
    baseSpeedKmh: 55,
    capacityVehiclesHr: 2600,
    typicalLoadFactor: 0.74,
  },
  {
    id: 'corridor-yamuna-exp',
    name: 'Yamuna Expressway (Pari Chowk to Galgotias)',
    highwayClass: 'motorway',
    coordinates: [
      [77.5165, 28.4652],
      [77.5240, 28.4390],
      [77.5295, 28.4140],
      [77.5370, 28.3820],
      [77.5409, 28.3669],
    ],
    baseSpeedKmh: 95,
    capacityVehiclesHr: 4800,
    typicalLoadFactor: 0.44,
  },
  {
    id: 'corridor-sharda-kp3',
    name: 'Knowledge Park III – Sharda University Link',
    highwayClass: 'secondary',
    coordinates: [
      [77.4846, 28.4728],
      [77.4910, 28.4702],
      [77.4986, 28.4631],
    ],
    baseSpeedKmh: 45,
    capacityVehiclesHr: 1800,
    typicalLoadFactor: 0.58,
  },
];

// BPR (Bureau of Public Roads) macroscopic speed-density function
function computeBPRMetrics(baseSpeedKmh: number, capacity: number, volume: number): {
  congestionIndex: number;
  estimatedSpeedKmh: number;
} {
  const ratio = Math.max(0.05, volume / capacity);
  const bprFactor = 1 + 0.15 * Math.pow(ratio, 4);
  const estimatedSpeedKmh = Math.max(8, Number((baseSpeedKmh / bprFactor).toFixed(1)));
  const congestionIndex = Math.min(1, Number((ratio / 1.35).toFixed(3)));
  return { congestionIndex, estimatedSpeedKmh };
}

export function getSimulatedTrafficState(hourOverride?: number, demandMultiplier = 1.0): {
  corridors: SimulatedTrafficCorridor[];
  summary: {
    avgCongestionIndex: number;
    avgSpeedKmh: number;
    congestedCorridors: number;
    hourOfDay: number;
    demandMultiplier: number;
  };
  dataStatus: 'simulated';
  disclaimer: string;
} {
  const now = new Date();
  const hour = hourOverride !== undefined ? hourOverride : now.getHours();
  // Peak factor for morning (9-11) & evening (17-20) rush
  const isMorningPeak = hour >= 8 && hour <= 11;
  const isEveningPeak = hour >= 17 && hour <= 21;
  const isNight = hour >= 23 || hour <= 5;
  const timeFactor = isMorningPeak || isEveningPeak ? 1.25 : isNight ? 0.35 : 0.9;

  const corridors: SimulatedTrafficCorridor[] = GREATER_NOIDA_CORRIDORS.map((c) => {
    const volume = Math.round(c.capacityVehiclesHr * c.typicalLoadFactor * timeFactor * demandMultiplier);
    const { congestionIndex, estimatedSpeedKmh } = computeBPRMetrics(c.baseSpeedKmh, c.capacityVehiclesHr, volume);
    return {
      id: c.id,
      name: c.name,
      highwayClass: c.highwayClass,
      coordinates: c.coordinates,
      baseSpeedKmh: c.baseSpeedKmh,
      capacityVehiclesHr: c.capacityVehiclesHr,
      simulatedVolumeHr: volume,
      congestionIndex,
      estimatedSpeedKmh,
      dataStatus: 'simulated',
      label: 'Simulated Baseline (BPR Traffic Model)',
    };
  });

  const avgCongestionIndex = Number(
    (corridors.reduce((s, c) => s + c.congestionIndex, 0) / corridors.length).toFixed(3)
  );
  const avgSpeedKmh = Number(
    (corridors.reduce((s, c) => s + c.estimatedSpeedKmh, 0) / corridors.length).toFixed(1)
  );
  const congestedCorridors = corridors.filter((c) => c.congestionIndex >= 0.65).length;

  return {
    corridors,
    summary: {
      avgCongestionIndex,
      avgSpeedKmh,
      congestedCorridors,
      hourOfDay: hour,
      demandMultiplier,
    },
    dataStatus: 'simulated',
    disclaimer:
      'Simulated traffic flow computed via Bureau of Public Roads (BPR) capacity curves over real road geometries. Not live loop-detector telemetry.',
  };
}

export async function runRoadClosureSimulation(params: {
  userId?: string;
  name?: string;
  closurePoint: LatLon;
  closureLabel: string;
  origin: LatLon;
  destination: LatLon;
}) {
  const baselineRes = await calculateSmartRoutes({
    origin: params.origin,
    destination: params.destination,
    profile: 'driving',
  });
  const simulatedRes = await calculateSmartRoutes({
    origin: params.origin,
    destination: params.destination,
    profile: 'driving',
    avoidPoints: [{ ...params.closurePoint, label: params.closureLabel }],
  });

  const baseRoute = baselineRes.routes[0] || null;
  const rerouted = simulatedRes.routes.find((r) => !r.affectedByClosures) || simulatedRes.routes[0] || null;

  const baselineMetrics = {
    distanceKm: baseRoute ? Number((baseRoute.distanceMeters / 1000).toFixed(2)) : null,
    durationMin: baseRoute ? Number((baseRoute.durationSeconds / 60).toFixed(1)) : null,
  };
  const simulatedMetrics = {
    distanceKm: rerouted ? Number((rerouted.distanceMeters / 1000).toFixed(2)) : null,
    durationMin: rerouted ? Number((rerouted.durationSeconds / 60).toFixed(1)) : null,
    detourDeltaMin:
      baseRoute && rerouted
        ? Number(((rerouted.durationSeconds - baseRoute.durationSeconds) / 60).toFixed(1))
        : null,
    detourDeltaKm:
      baseRoute && rerouted
        ? Number(((rerouted.distanceMeters - baseRoute.distanceMeters) / 1000).toFixed(2))
        : null,
    closureActive: true,
    impactRadiusMeters: 250,
  };

  const id = crypto.randomUUID();
  const simName = params.name || `Road Closure: ${params.closureLabel}`;
  const affectedGeojson = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { kind: 'closure_point', label: params.closureLabel, isSimulated: true },
        geometry: { type: 'Point', coordinates: [params.closurePoint.lon, params.closurePoint.lat] },
      },
      ...(baseRoute
        ? [{ type: 'Feature', properties: { kind: 'baseline_route' }, geometry: baseRoute.geometry }]
        : []),
      ...(rerouted
        ? [{ type: 'Feature', properties: { kind: 'detour_route', isSimulated: true }, geometry: rerouted.geometry }]
        : []),
    ],
  };

  saveSimulationRecord(
    id,
    params.userId || null,
    'road_closure',
    simName,
    params,
    baselineMetrics,
    simulatedMetrics,
    affectedGeojson
  );

  return {
    id,
    scenarioType: 'road_closure',
    name: simName,
    isSimulated: true,
    baselineMetrics,
    simulatedMetrics,
    baselineRoute: baseRoute,
    detourRoute: rerouted,
    closurePoint: params.closurePoint,
    closureLabel: params.closureLabel,
    affectedGeojson,
    createdAt: new Date().toISOString(),
  };
}

export function runTrafficIncreaseSimulation(params: {
  userId?: string;
  name?: string;
  increasePct: number;
  hourOfDay?: number;
}) {
  const multiplier = 1 + Math.max(0, params.increasePct) / 100;
  const baseline = getSimulatedTrafficState(params.hourOfDay, 1.0);
  const simulated = getSimulatedTrafficState(params.hourOfDay, multiplier);

  const id = crypto.randomUUID();
  const simName = params.name || `Traffic Surge +${params.increasePct}%`;
  const affectedGeojson = {
    type: 'FeatureCollection',
    features: simulated.corridors.map((c) => ({
      type: 'Feature',
      properties: {
        id: c.id,
        name: c.name,
        congestionIndex: c.congestionIndex,
        estimatedSpeedKmh: c.estimatedSpeedKmh,
        isSimulated: true,
      },
      geometry: { type: 'LineString', coordinates: c.coordinates },
    })),
  };

  saveSimulationRecord(
    id,
    params.userId || null,
    'traffic_increase',
    simName,
    params,
    baseline.summary,
    simulated.summary,
    affectedGeojson
  );

  return {
    id,
    scenarioType: 'traffic_increase',
    name: simName,
    isSimulated: true,
    baselineMetrics: baseline.summary,
    simulatedMetrics: simulated.summary,
    corridors: simulated.corridors,
    affectedGeojson,
    createdAt: new Date().toISOString(),
  };
}

export function runHeavyRainfallSimulation(params: {
  userId?: string;
  name?: string;
  rainfallMmPerHour: number;
  centerLat?: number;
  centerLon?: number;
}) {
  const lat = params.centerLat ?? 28.4744;
  const lon = params.centerLon ?? 77.504;
  const intensity = Math.max(10, Math.min(250, params.rainfallMmPerHour));
  const riskLevel = intensity >= 100 ? 'critical' : intensity >= 50 ? 'high' : 'moderate';
  const speedReductionPct = Math.min(60, Math.round(intensity * 0.42));

  // Greater Noida low-lying drainage & underpass focus zones (labeled as simulated estimates)
  const floodRiskZones = [
    {
      name: 'Pari Chowk Underpass Drainage Basin',
      lat: 28.4652,
      lon: 77.5165,
      radiusMeters: 350 + intensity * 2,
      estimatedWaterDepthCm: Math.round(intensity * 0.45),
      riskLevel,
    },
    {
      name: 'Surajpur Wetland Periphery',
      lat: 28.5150,
      lon: 77.4938,
      radiusMeters: 500 + intensity * 3,
      estimatedWaterDepthCm: Math.round(intensity * 0.55),
      riskLevel,
    },
    {
      name: 'Knowledge Park II Arterial Low-Point',
      lat: 28.4615,
      lon: 77.4995,
      radiusMeters: 280 + intensity * 1.5,
      estimatedWaterDepthCm: Math.round(intensity * 0.35),
      riskLevel: intensity >= 80 ? 'high' : 'moderate',
    },
  ];

  // If center is far from Greater Noida, generate relative flood focus around chosen center
  const distFromGN = haversineDistanceMeters({ lat, lon }, { lat: 28.4744, lon: 77.504 });
  const zones =
    distFromGN > 50000
      ? [
          {
            name: 'Simulated Urban Runoff Basin',
            lat,
            lon,
            radiusMeters: 400 + intensity * 2.5,
            estimatedWaterDepthCm: Math.round(intensity * 0.42),
            riskLevel,
          },
        ]
      : floodRiskZones;

  const baselineMetrics = {
    rainfallMmPerHour: 0,
    estimatedRoadSpeedPenaltyPct: 0,
    activeFloodZones: 0,
  };
  const simulatedMetrics = {
    rainfallMmPerHour: intensity,
    estimatedRoadSpeedPenaltyPct: speedReductionPct,
    activeFloodZones: zones.length,
    riskLevel,
  };

  const affectedGeojson = {
    type: 'FeatureCollection',
    features: zones.map((z) => ({
      type: 'Feature',
      properties: { ...z, isSimulated: true },
      geometry: { type: 'Point', coordinates: [z.lon, z.lat] },
    })),
  };

  const id = crypto.randomUUID();
  const simName = params.name || `Heavy Rainfall (${intensity} mm/hr)`;
  saveSimulationRecord(
    id,
    params.userId || null,
    'heavy_rainfall',
    simName,
    params,
    baselineMetrics,
    simulatedMetrics,
    affectedGeojson
  );

  return {
    id,
    scenarioType: 'heavy_rainfall',
    name: simName,
    isSimulated: true,
    baselineMetrics,
    simulatedMetrics,
    floodRiskZones: zones,
    affectedGeojson,
    disclaimer:
      'Simulated runoff and speed degradation estimate; does not replace official IMD/municipal flood warnings.',
    createdAt: new Date().toISOString(),
  };
}

export function runInfrastructureDevelopmentSimulation(params: {
  userId?: string;
  name: string;
  assetType: 'proposed_road' | 'proposed_metro_station' | 'proposed_substation' | 'proposed_hospital';
  coordinates: [number, number][]; // [lon, lat]
}) {
  let totalLengthMeters = 0;
  for (let i = 0; i < params.coordinates.length - 1; i++) {
    totalLengthMeters += haversineDistanceMeters(
      { lat: params.coordinates[i][1], lon: params.coordinates[i][0] },
      { lat: params.coordinates[i + 1][1], lon: params.coordinates[i + 1][0] }
    );
  }

  const isLine = params.coordinates.length >= 2;
  const baselineMetrics = { existingProposedAssets: 0, estimatedCapacityGainPct: 0 };
  const simulatedMetrics = {
    assetType: params.assetType,
    corridorLengthKm: Number((totalLengthMeters / 1000).toFixed(2)),
    estimatedServiceRadiusKm: params.assetType === 'proposed_hospital' ? 5 : params.assetType === 'proposed_metro_station' ? 3 : 2,
    estimatedCapacityGainPct: params.assetType === 'proposed_road' ? 18 : 22,
    clearlyMarkedAsProposed: true,
  };

  const affectedGeojson = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          name: params.name,
          assetType: params.assetType,
          isSimulated: true,
          isProposedInfrastructure: true,
        },
        geometry: isLine
          ? { type: 'LineString', coordinates: params.coordinates }
          : { type: 'Point', coordinates: params.coordinates[0] || [77.504, 28.4744] },
      },
    ],
  };

  const id = crypto.randomUUID();
  saveSimulationRecord(
    id,
    params.userId || null,
    'infrastructure_development',
    `Proposed: ${params.name}`,
    params,
    baselineMetrics,
    simulatedMetrics,
    affectedGeojson
  );

  return {
    id,
    scenarioType: 'infrastructure_development',
    name: `Proposed: ${params.name}`,
    isSimulated: true,
    baselineMetrics,
    simulatedMetrics,
    affectedGeojson,
    createdAt: new Date().toISOString(),
  };
}

function saveSimulationRecord(
  id: string,
  userId: string | null,
  scenarioType: string,
  name: string,
  parameters: unknown,
  baselineMetrics: unknown,
  simulatedMetrics: unknown,
  affectedGeojson: unknown
) {
  db.prepare(
    `INSERT INTO simulations (id, user_id, scenario_type, name, parameters_json, baseline_metrics_json, simulated_metrics_json, affected_geojson, is_simulated, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(
    id,
    userId,
    scenarioType,
    name,
    JSON.stringify(parameters),
    JSON.stringify(baselineMetrics),
    JSON.stringify(simulatedMetrics),
    JSON.stringify(affectedGeojson),
    new Date().toISOString()
  );
}
