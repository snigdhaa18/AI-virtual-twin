import React, { useState } from 'react';
import { Box, ChevronLeft, Compass, Layers, Loader2, MapPin } from 'lucide-react';
import type {
  ActiveLayers,
  AuthUser,
  CitizenReport,
  ExtrudedBuilding,
  GeoPlace,
  NavSection,
  RouteAlternative,
  SimulationResult,
  TrafficCorridor,
  TrafficForecast,
  WeatherTelemetry,
} from '../types/geospatial';
import { StatusBadge } from './StatusBadge';
import { NavigationPanel, TrafficPanel } from './panels/NavigationAndTrafficPanels';
import {
  EmergencyPanel,
  EnvironmentPanel,
  InfrastructurePanel,
} from './panels/EnvironmentAndInfraPanels';
import {
  HistoricalPanel,
  ReportsPanel,
  SimulationsPanel,
} from './panels/SimulationsAndHistoryPanels';

interface WorkspaceDrawerProps {
  section: NavSection;
  open: boolean;
  onClose: () => void;
  cityName: string;
  center: { lat: number; lon: number };
  selectedCoord: { lat: number; lon: number };
  layers: ActiveLayers;
  onToggleLayer: (k: keyof ActiveLayers) => void;
  markers: GeoPlace[];
  buildings: ExtrudedBuilding[];
  buildingsNote: string;
  onLoadBuildings: () => void;
  buildingsLoading: boolean;
  onExploreCategory: (category: string, radius: number) => void;
  onSelectPlace: (place: GeoPlace) => void;
  // Navigation
  origin: { lat: number; lon: number; name: string };
  destination: { lat: number; lon: number; name: string } | null;
  onOriginChange: (loc: { lat: number; lon: number; name: string }) => void;
  onDestinationChange: (loc: { lat: number; lon: number; name: string }) => void;
  routes: RouteAlternative[];
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  onRoutesComputed: (routes: RouteAlternative[]) => void;
  // Traffic
  trafficCorridors: TrafficCorridor[];
  trafficForecast: TrafficForecast | null;
  mlStatus: 'predicted' | 'unavailable';
  trafficDisclaimer: string;
  onRefreshTraffic: (hour?: number, multiplier?: number) => void;
  // Environment
  weather: WeatherTelemetry | null;
  onRefreshWeather: () => void;
  // Infrastructure
  infraAssets: GeoPlace[];
  infraIssues: Array<{ id: string; asset_name: string; issue_type: string; severity: string; description: string; status: string }>;
  infraNotice: string;
  onRefreshInfra: () => void;
  // Emergency
  emergencyFacilities: GeoPlace[];
  emergencyHazards: CitizenReport[];
  emergencyDisclaimer: string;
  onRouteToFacility: (p: GeoPlace) => void;
  // Simulations
  pickMode: boolean;
  onTogglePickMode: () => void;
  activeSimulation: SimulationResult | null;
  savedSimulations: SimulationResult[];
  onSimulationCompleted: (sim: SimulationResult) => void;
  // Reports
  reports: CitizenReport[];
  onRefreshReports: () => void;
  // Auth & Health
  user: AuthUser | null;
  onOpenAuth: () => void;
  health: { dbMode: string; aiEngineStatus: string } | null;
}

const TITLES: Record<NavSection, string> = {
  overview: 'Command Overview',
  explore: 'Explore Places & POIs',
  navigation: 'AI Smart Navigation',
  traffic: 'Traffic Intelligence',
  digital_twin: '3D Digital Twin',
  infrastructure: 'Infrastructure Monitor',
  environment: 'Environmental Telemetry',
  emergency: 'Emergency Intelligence',
  simulations: 'Scenario Simulations',
  historical: 'Historical Analysis',
  reports: 'Citizen Reporting',
  settings: 'System Configuration',
};

export const WorkspaceDrawer: React.FC<WorkspaceDrawerProps> = (props) => {
  const [exploreCat, setExploreCat] = useState('all');
  const [exploreRadius, setExploreRadius] = useState(5000);

  if (!props.open) return null;

  return (
    <div className="absolute top-4 left-4 bottom-4 w-80 max-w-[88vw] hud-panel rounded-2xl z-20 flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-cyan-500/15 flex items-center justify-between bg-slate-950/55">
        <div>
          <div className="font-mono text-[10px] text-cyan-400 uppercase tracking-widest">
            {props.cityName}
          </div>
          <h2 className="text-sm font-semibold text-white">{TITLES[props.section]}</h2>
        </div>
        <button
          onClick={props.onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70"
          title="Minimize Panel (Expand Map View)"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {props.section === 'overview' && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3">
                <div className="text-slate-400 text-[10px] font-mono uppercase">3D Buildings</div>
                <div className="font-mono text-lg font-semibold text-white mt-0.5">
                  {props.buildings.length}
                </div>
                <div className="text-[10px] text-cyan-300">OSM Extruded</div>
              </div>
              <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3">
                <div className="text-slate-400 text-[10px] font-mono uppercase">Temperature</div>
                <div className="font-mono text-lg font-semibold text-white mt-0.5">
                  {props.weather?.weather.temperatureC ?? '--'}°C
                </div>
                <div className="text-[10px] text-emerald-300">
                  AQI {props.weather?.airQuality.usAqi ?? '--'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3">
                <div className="text-slate-400 text-[10px] font-mono uppercase">Mapped POIs</div>
                <div className="font-mono text-lg font-semibold text-white mt-0.5">
                  {props.markers.length}
                </div>
                <div className="text-[10px] text-slate-400">OpenStreetMap</div>
              </div>
              <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3">
                <div className="text-slate-400 text-[10px] font-mono uppercase">Citizen Reports</div>
                <div className="font-mono text-lg font-semibold text-white mt-0.5">
                  {props.reports.length}
                </div>
                <div className="text-[10px] text-amber-300">Civic Feed</div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
              <div className="font-mono text-[10px] uppercase text-cyan-400">Data Provenance Legend</div>
              <div className="flex flex-wrap gap-1.5">
                <StatusBadge status="live" />
                <StatusBadge status="historical" />
                <StatusBadge status="predicted" />
                <StatusBadge status="simulated" />
                <StatusBadge status="unavailable" />
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Real geospatial telemetry (Nominatim, Overpass, OSRM, Open-Meteo) is strictly separated from simulated models and ML forecasts.
              </p>
            </div>
          </div>
        )}

        {props.section === 'explore' && (
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <label className="font-mono text-[10px] uppercase text-slate-400">Category</label>
              <select
                value={exploreCat}
                onChange={(e) => setExploreCat(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              >
                <option value="all">All Key Places</option>
                <option value="hospital">Hospitals & Clinics</option>
                <option value="university">Universities</option>
                <option value="school">Schools & Colleges</option>
                <option value="restaurant">Restaurants & Cafes</option>
                <option value="fuel">Petrol Pumps / Fuel</option>
                <option value="shopping">Shopping Centres</option>
                <option value="transit">Metro & Bus Transit</option>
              </select>

              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Search Radius</span>
                <span className="font-mono text-cyan-300">{(exploreRadius / 1000).toFixed(1)} km</span>
              </div>
              <input
                type="range"
                min={1000}
                max={12000}
                step={500}
                value={exploreRadius}
                onChange={(e) => setExploreRadius(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />

              <button
                onClick={() => props.onExploreCategory(exploreCat, exploreRadius)}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-cyan-500/25 border border-cyan-400/50 py-2 font-semibold text-cyan-100"
              >
                <Compass className="h-3.5 w-3.5" /> Query OpenStreetMap POIs
              </button>
            </div>

            <div className="space-y-1.5">
              {props.markers.map((m) => (
                <button
                  key={m.id}
                  onClick={() => props.onSelectPlace(m)}
                  className="w-full text-left rounded-lg bg-slate-900/70 border border-slate-800 px-2.5 py-2 hover:border-cyan-400/40 flex justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200 truncate">{m.name}</div>
                    <div className="text-[10px] font-mono text-slate-400 uppercase">{m.category}</div>
                  </div>
                  <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                    {((m.distanceMeters || 0) / 1000).toFixed(2)} km
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {props.section === 'navigation' && (
          <NavigationPanel
            origin={props.origin}
            destination={props.destination}
            onOriginChange={props.onOriginChange}
            onDestinationChange={props.onDestinationChange}
            routes={props.routes}
            selectedRouteId={props.selectedRouteId}
            onSelectRoute={props.onSelectRoute}
            onRoutesComputed={props.onRoutesComputed}
            center={props.center}
          />
        )}

        {props.section === 'traffic' && (
          <TrafficPanel
            corridors={props.trafficCorridors}
            forecast={props.trafficForecast}
            mlStatus={props.mlStatus}
            disclaimer={props.trafficDisclaimer}
            onRefresh={props.onRefreshTraffic}
          />
        )}

        {props.section === 'digital_twin' && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Box className="h-4 w-4 text-cyan-400" /> 3D Building Extrusion Engine
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {props.buildingsNote ||
                  'Extrudes real OpenStreetMap building footprints around the current viewport. Where exact height tags are missing, footprints are clearly rendered as approximate extrusions.'}
              </p>
              <button
                onClick={props.onLoadBuildings}
                disabled={props.buildingsLoading}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-500/20 border border-cyan-400/45 py-2 text-cyan-100 font-medium"
              >
                {props.buildingsLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
                Sync Viewport 3D Buildings ({props.buildings.length})
              </button>
            </div>

            <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-cyan-400">
                <Layers className="h-3.5 w-3.5" /> Active Twin Layers
              </div>
              {(
                [
                  ['buildings', '3D Building Footprints'],
                  ['traffic', 'Traffic Flow Corridors'],
                  ['environment', 'Environmental Field'],
                  ['infrastructure', 'Infrastructure Nodes'],
                  ['emergency', 'Emergency Services'],
                  ['reports', 'Citizen Reports'],
                  ['simulations', 'Simulation Overlays'],
                ] as Array<[keyof ActiveLayers, string]>
              ).map(([k, label]) => (
                <label key={k} className="flex items-center justify-between py-1 cursor-pointer">
                  <span className="text-slate-300">{label}</span>
                  <input
                    type="checkbox"
                    checked={props.layers[k]}
                    onChange={() => props.onToggleLayer(k)}
                    className="accent-cyan-400"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {props.section === 'infrastructure' && (
          <InfrastructurePanel
            assets={props.infraAssets}
            loggedIssues={props.infraIssues}
            statusNotice={props.infraNotice}
            user={props.user}
            selectedCoord={props.selectedCoord}
            onSelectAsset={props.onSelectPlace}
            onIssueCreated={props.onRefreshInfra}
            onOpenAuth={props.onOpenAuth}
          />
        )}

        {props.section === 'environment' && (
          <EnvironmentPanel
            weather={props.weather}
            onRefresh={props.onRefreshWeather}
            envLayerActive={props.layers.environment}
            onToggleEnvLayer={() => props.onToggleLayer('environment')}
          />
        )}

        {props.section === 'emergency' && (
          <EmergencyPanel
            facilities={props.emergencyFacilities}
            hazards={props.emergencyHazards}
            disclaimer={props.emergencyDisclaimer}
            onSelectFacility={props.onSelectPlace}
            onRouteToFacility={props.onRouteToFacility}
          />
        )}

        {props.section === 'simulations' && (
          <SimulationsPanel
            center={props.center}
            selectedCoord={props.selectedCoord}
            pickMode={props.pickMode}
            onTogglePickMode={props.onTogglePickMode}
            activeSimulation={props.activeSimulation}
            savedSimulations={props.savedSimulations}
            onSimulationCompleted={props.onSimulationCompleted}
          />
        )}

        {props.section === 'historical' && (
          <HistoricalPanel city={props.cityName} center={props.center} />
        )}

        {props.section === 'reports' && (
          <ReportsPanel
            reports={props.reports}
            user={props.user}
            selectedCoord={props.selectedCoord}
            pickMode={props.pickMode}
            onTogglePickMode={props.onTogglePickMode}
            onRefreshReports={props.onRefreshReports}
            onOpenAuth={props.onOpenAuth}
          />
        )}

        {props.section === 'settings' && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
              <div className="font-mono text-[10px] uppercase text-cyan-400">System Diagnostics</div>
              <div className="flex justify-between">
                <span className="text-slate-400">Database Adapter</span>
                <span className="font-mono text-white uppercase">{props.health?.dbMode || 'checking'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Python AI/ML Engine</span>
                <span className="font-mono text-cyan-300 uppercase">
                  {props.health?.aiEngineStatus || 'checking'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Cesium Ion Terrain</span>
                <span className="font-mono text-slate-300">
                  {import.meta.env.VITE_CESIUM_ION_TOKEN ? 'Configured' : 'OSM/ESRI Mode'}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-1.5 text-[11px] text-slate-400">
              <div className="font-mono text-[10px] uppercase text-slate-300">Integrated Data Providers</div>
              <div>• OpenStreetMap Nominatim (Geocoding)</div>
              <div>• OpenStreetMap Overpass (POIs & Buildings)</div>
              <div>• OSRM Routing Engine (Road Graph)</div>
              <div>• Open-Meteo (Weather, Air Quality, Archive)</div>
              <div>• Copernicus / NASA Earthdata (Extensible via .env)</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
