import React, { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api, API_BASE_URL, getAuthToken } from './services/api';
import type {
  ActiveLayers,
  AuthUser,
  CitizenReport,
  DataStatus,
  ExtrudedBuilding,
  GeoPlace,
  MapViewMode,
  NavSection,
  RouteAlternative,
  SimulationResult,
  TrafficCorridor,
  TrafficForecast,
  WeatherTelemetry,
} from './types/geospatial';
import { TopNav } from './components/TopNav';
import { LeftSidebar } from './components/LeftSidebar';
import { GlobeCanvas } from './components/GlobeCanvas';
import { RightIntelPanel } from './components/RightIntelPanel';
import { BottomBar } from './components/BottomBar';
import { AIAssistantDrawer } from './components/AIAssistantDrawer';
import { WorkspaceDrawer } from './components/WorkspaceDrawer';
import { AuthModal } from './components/AuthModal';

const GREATER_NOIDA_CENTER = { lat: 28.4744, lon: 77.504 };

export function App() {
  const [section, setSection] = useState<NavSection>('overview');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [health, setHealth] = useState<{ dbMode: string; aiEngineStatus: string } | null>(null);
  const [backendOnline, setBackendOnline] = useState(false);

  const [currentCity, setCurrentCity] = useState('Greater Noida, IN');
  const [center, setCenter] = useState(GREATER_NOIDA_CENTER);
  const [selectedCoord, setSelectedCoord] = useState(GREATER_NOIDA_CENTER);
  const [flyTo, setFlyTo] = useState<{ lat: number; lon: number; height: number; key: number } | null>(null);
  const [telemetry, setTelemetry] = useState({
    lat: GREATER_NOIDA_CENTER.lat,
    lon: GREATER_NOIDA_CENTER.lon,
    altitudeM: 4200,
  });

  const [viewMode, setViewMode] = useState<MapViewMode>('3d');
  const [layers, setLayers] = useState<ActiveLayers>({
    buildings: true,
    traffic: true,
    environment: false,
    infrastructure: true,
    emergency: true,
    reports: true,
    simulations: true,
  });

  // Geospatial Datasets
  const [markers, setMarkers] = useState<GeoPlace[]>([]);
  const [buildings, setBuildings] = useState<ExtrudedBuilding[]>([]);
  const [buildingsNote, setBuildingsNote] = useState('');
  const [buildingsLoading, setBuildingsLoading] = useState(false);
  const [weather, setWeather] = useState<WeatherTelemetry | null>(null);

  // Selected Right Panel Intel
  const [selectedLocation, setSelectedLocation] = useState<{
    name: string;
    address: string;
    lat: number;
    lon: number;
    category?: string;
    dataStatus: DataStatus;
    dataSource: string;
  } | null>(null);
  const [selectedLoading, setSelectedLoading] = useState(false);
  const [selectedNearby, setSelectedNearby] = useState<GeoPlace[]>([]);

  // Navigation
  const [origin, setOrigin] = useState({ lat: 28.4652, lon: 77.5165, name: 'Pari Chowk, Greater Noida' });
  const [destination, setDestination] = useState<{ lat: number; lon: number; name: string } | null>(null);
  const [routes, setRoutes] = useState<RouteAlternative[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);

  // Traffic
  const [trafficCorridors, setTrafficCorridors] = useState<TrafficCorridor[]>([]);
  const [trafficForecast, setTrafficForecast] = useState<TrafficForecast | null>(null);
  const [mlStatus, setMlStatus] = useState<'predicted' | 'unavailable'>('unavailable');
  const [trafficDisclaimer, setTrafficDisclaimer] = useState('');

  // Infrastructure & Emergency
  const [infraAssets, setInfraAssets] = useState<GeoPlace[]>([]);
  const [infraIssues, setInfraIssues] = useState<
    Array<{ id: string; asset_name: string; issue_type: string; severity: string; description: string; status: string }>
  >([]);
  const [infraNotice, setInfraNotice] = useState('');
  const [emergencyFacilities, setEmergencyFacilities] = useState<GeoPlace[]>([]);
  const [emergencyHazards, setEmergencyHazards] = useState<CitizenReport[]>([]);
  const [emergencyDisclaimer, setEmergencyDisclaimer] = useState('');

  // Simulations & Reports
  const [pickMode, setPickMode] = useState(false);
  const [activeSimulation, setActiveSimulation] = useState<SimulationResult | null>(null);
  const [savedSimulations, setSavedSimulations] = useState<SimulationResult[]>([]);
  const [reports, setReports] = useState<CitizenReport[]>([]);
  const [notifications, setNotifications] = useState<
    Array<{ id: string; title: string; detail: string; time: string }>
  >([]);

  const pushNotification = useCallback((title: string, detail: string) => {
    setNotifications((prev) => [
      { id: `${Date.now()}-${Math.random()}`, title, detail, time: new Date().toLocaleTimeString() },
      ...prev.slice(0, 12),
    ]);
  }, []);

  const loadCityBaseline = useCallback(async (lat: number, lon: number) => {
    const [wRes, nearbyRes, trafficRes, bldgRes] = await Promise.allSettled([
      api.weather(lat, lon),
      api.nearbyPlaces(lat, lon, 'all', 5000),
      api.traffic(lat, lon),
      api.buildings(lat, lon, 650),
    ]);

    if (wRes.status === 'fulfilled') setWeather(wRes.value);
    if (nearbyRes.status === 'fulfilled') setMarkers(nearbyRes.value.places);
    if (trafficRes.status === 'fulfilled') {
      setTrafficCorridors(trafficRes.value.corridors);
      setTrafficForecast(trafficRes.value.mlForecast);
      setMlStatus(trafficRes.value.mlStatus);
      setTrafficDisclaimer(trafficRes.value.disclaimer);
    }
    if (bldgRes.status === 'fulfilled') {
      setBuildings(bldgRes.value.buildings);
      setBuildingsNote(bldgRes.value.note);
    }
  }, []);

  const refreshReports = useCallback(async () => {
    try {
      const r = await api.getReports();
      setReports(r.reports);
    } catch {
      // Ignore
    }
  }, []);

  const refreshInfra = useCallback(async () => {
    try {
      const res = await api.infrastructure(center.lat, center.lon, 6000);
      setInfraAssets(res.assets);
      setInfraIssues(res.loggedIssues);
      setInfraNotice(res.statusNotice);
    } catch {
      // Ignore
    }
  }, [center.lat, center.lon]);

  const refreshEmergency = useCallback(async () => {
    try {
      const res = await api.emergency(center.lat, center.lon, 8000);
      setEmergencyFacilities(res.facilities);
      setEmergencyHazards(res.activeHazards);
      setEmergencyDisclaimer(res.disclaimer);
    } catch {
      // Ignore
    }
  }, [center.lat, center.lon]);

  // Initial bootstrap & Socket.IO real-time stream
  useEffect(() => {
    if (getAuthToken()) {
      api.me().then((r) => setUser(r.user)).catch(() => setUser(null));
    }

    api
      .health()
      .then((h) => {
        setBackendOnline(true);
        setHealth({ dbMode: h.dbMode, aiEngineStatus: h.aiEngineStatus });
      })
      .catch(() => setBackendOnline(false));

    loadCityBaseline(GREATER_NOIDA_CENTER.lat, GREATER_NOIDA_CENTER.lon);
    refreshReports();
    api.getSimulations().then((s) => setSavedSimulations(s.simulations)).catch(() => {});

    const socket = io(import.meta.env.VITE_WS_URL || API_BASE_URL, {
      transports: ['websocket', 'polling'],
    });
    socket.on('report:created', (rep: CitizenReport) => {
      pushNotification('New Citizen Report', `${rep.title} (${rep.category})`);
      refreshReports();
    });
    socket.on('report:updated', (rep: CitizenReport) => {
      pushNotification('Report Status Updated', `${rep.title} → ${rep.status}`);
      refreshReports();
    });
    socket.on('simulation:completed', (sim: SimulationResult) => {
      pushNotification('Simulation Completed', sim.name);
    });
    socket.on('infrastructure:issue', () => {
      pushNotification('Infrastructure Inspection Logged', 'New official inspection added.');
    });

    return () => {
      socket.disconnect();
    };
  }, [loadCityBaseline, pushNotification, refreshReports]);

  // Lazy load section-specific datasets when switching tabs
  useEffect(() => {
    if (section === 'infrastructure') refreshInfra();
    if (section === 'emergency') refreshEmergency();
  }, [section, refreshInfra, refreshEmergency]);

  const inspectLocation = async (lat: number, lon: number, presetPlace?: GeoPlace) => {
    setSelectedCoord({ lat, lon });
    if (pickMode) {
      setPickMode(false);
      return;
    }

    setRightPanelOpen(true);
    setSelectedLoading(true);
    try {
      const [rev, wRes, nearRes] = await Promise.all([
        presetPlace
          ? Promise.resolve({
              name: presetPlace.name,
              address: presetPlace.address || `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
              dataStatus: presetPlace.dataStatus,
              dataSource: presetPlace.dataSource,
            })
          : api.reverseGeocode(lat, lon),
        api.weather(lat, lon),
        api.nearbyPlaces(lat, lon, 'all', 3000),
      ]);

      setSelectedLocation({
        name: rev.name,
        address: rev.address,
        lat,
        lon,
        category: presetPlace?.category,
        dataStatus: rev.dataStatus,
        dataSource: rev.dataSource,
      });
      setWeather(wRes);
      setSelectedNearby(nearRes.places);
    } catch {
      setSelectedLocation({
        name: presetPlace?.name || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        address: 'Telemetry lookup failed',
        lat,
        lon,
        dataStatus: 'unavailable',
        dataSource: 'Local Fallback',
      });
    } finally {
      setSelectedLoading(false);
    }
  };

  const handleSearchResult = (place: GeoPlace) => {
    setCenter({ lat: place.lat, lon: place.lon });
    setCurrentCity(place.name);
    setFlyTo({ lat: place.lat, lon: place.lon, height: 3200, key: Date.now() });
    setMarkers((prev) => [place, ...prev.filter((m) => m.id !== place.id)]);
    inspectLocation(place.lat, place.lon, place);
    loadCityBaseline(place.lat, place.lon);
  };

  const handleQuickCity = (c: { name: string; lat: number; lon: number }) => {
    setCurrentCity(c.name);
    setCenter({ lat: c.lat, lon: c.lon });
    setSelectedCoord({ lat: c.lat, lon: c.lon });
    setFlyTo({ lat: c.lat, lon: c.lon, height: 6500, key: Date.now() });
    loadCityBaseline(c.lat, c.lon);
  };

  const handleToggleLayer = (k: keyof ActiveLayers) => {
    setLayers((prev) => ({ ...prev, [k]: !prev[k] }));
  };

  const handleSidebarSelect = (s: NavSection) => {
    if (s === section && drawerOpen) {
      setDrawerOpen(false);
    } else {
      setSection(s);
      setDrawerOpen(true);
    }
  };

  const handleAiMapActions = (actions: Array<Record<string, unknown>>) => {
    for (const action of actions) {
      if (action.type === 'FLY_TO') {
        const lat = Number(action.lat);
        const lon = Number(action.lon);
        const place = action.place as GeoPlace | undefined;
        setCenter({ lat, lon });
        setFlyTo({ lat, lon, height: 3200, key: Date.now() });
        if (place) inspectLocation(lat, lon, place);
      } else if (action.type === 'SHOW_MARKERS') {
        const places = (action.places as GeoPlace[]) || [];
        setMarkers(places);
        const c = action.center as { lat: number; lon: number } | undefined;
        if (c) {
          setFlyTo({ lat: c.lat, lon: c.lon, height: 5500, key: Date.now() });
        }
      } else if (action.type === 'DISPLAY_ROUTE') {
        const route = action.route as RouteAlternative | undefined;
        const dest = action.destination as GeoPlace | undefined;
        if (route) {
          setRoutes([route]);
          setSelectedRouteId(route.id);
          setSection('navigation');
          setDrawerOpen(true);
        }
        if (dest) {
          setDestination({ lat: dest.lat, lon: dest.lon, name: dest.name });
          setMarkers((prev) => [dest, ...prev]);
        }
      } else if (action.type === 'ACTIVATE_LAYER') {
        const layer = String(action.layer) as keyof ActiveLayers;
        if (layer in layers) {
          setLayers((prev) => ({ ...prev, [layer]: true }));
        }
      }
    }
  };

  const handleRouteToFacility = async (facility: GeoPlace) => {
    try {
      const res = await api.calculateRoute(
        { lat: selectedCoord.lat, lon: selectedCoord.lon, name: 'Current Reference' },
        { lat: facility.lat, lon: facility.lon, name: facility.name },
        'driving'
      );
      setRoutes(res.routes);
      if (res.routes[0]) setSelectedRouteId(res.routes[0].id);
      setDestination({ lat: facility.lat, lon: facility.lon, name: facility.name });
      setFlyTo({ lat: facility.lat, lon: facility.lon, height: 4200, key: Date.now() });
    } catch {
      // Ignore
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#030712] text-slate-100">
      <TopNav
        currentCity={currentCity}
        center={center}
        onSelectSearchResult={handleSearchResult}
        onQuickCitySelect={handleQuickCity}
        aiOpen={aiOpen}
        onToggleAi={() => setAiOpen((v) => !v)}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenSettings={() => {
          setSection('settings');
          setDrawerOpen(true);
        }}
        notifications={notifications}
      />

      <div className="flex-1 flex min-h-0 relative">
        <LeftSidebar
          active={section}
          onSelect={handleSidebarSelect}
          expanded={sidebarExpanded}
          onToggleExpand={() => setSidebarExpanded((v) => !v)}
          drawerOpen={drawerOpen}
          onToggleDrawer={() => setDrawerOpen((v) => !v)}
        />

        {/* Main 3D/2D Map Canvas (Occupies remaining 80-95% of workspace) */}
        <main className="flex-1 relative min-w-0 h-full">
          <GlobeCanvas
            center={center}
            flyTo={flyTo}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            layers={layers}
            onToggleLayer={handleToggleLayer}
            markers={markers}
            buildings={buildings}
            routes={routes}
            selectedRouteId={selectedRouteId}
            trafficCorridors={trafficCorridors}
            reports={reports}
            activeSimulation={activeSimulation}
            weather={weather}
            selectedCoord={selectedCoord}
            onSelectCoordinate={(lat, lon) => inspectLocation(lat, lon)}
            onSelectMarker={(place) => inspectLocation(place.lat, place.lon, place)}
            onCameraTelemetry={setTelemetry}
            onFlyToScale={(height) =>
              setFlyTo({ lat: center.lat, lon: center.lon, height, key: Date.now() })
            }
            simulationPickMode={pickMode}
          />

          <WorkspaceDrawer
            section={section}
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            cityName={currentCity}
            center={center}
            selectedCoord={selectedCoord}
            layers={layers}
            onToggleLayer={handleToggleLayer}
            markers={markers}
            buildings={buildings}
            buildingsNote={buildingsNote}
            buildingsLoading={buildingsLoading}
            onLoadBuildings={async () => {
              setBuildingsLoading(true);
              try {
                const b = await api.buildings(telemetry.lat, telemetry.lon, 750);
                setBuildings(b.buildings);
                setBuildingsNote(b.note);
              } finally {
                setBuildingsLoading(false);
              }
            }}
            onExploreCategory={async (cat, rad) => {
              const res = await api.nearbyPlaces(center.lat, center.lon, cat, rad);
              setMarkers(res.places);
            }}
            onSelectPlace={(p) => {
              setFlyTo({ lat: p.lat, lon: p.lon, height: 2200, key: Date.now() });
              inspectLocation(p.lat, p.lon, p);
            }}
            origin={origin}
            destination={destination}
            onOriginChange={setOrigin}
            onDestinationChange={setDestination}
            routes={routes}
            selectedRouteId={selectedRouteId}
            onSelectRoute={setSelectedRouteId}
            onRoutesComputed={setRoutes}
            trafficCorridors={trafficCorridors}
            trafficForecast={trafficForecast}
            mlStatus={mlStatus}
            trafficDisclaimer={trafficDisclaimer}
            onRefreshTraffic={async (hour, mult) => {
              const t = await api.traffic(center.lat, center.lon, hour, mult);
              setTrafficCorridors(t.corridors);
              setTrafficForecast(t.mlForecast);
              setMlStatus(t.mlStatus);
            }}
            weather={weather}
            onRefreshWeather={async () => {
              const w = await api.weather(center.lat, center.lon);
              setWeather(w);
            }}
            infraAssets={infraAssets}
            infraIssues={infraIssues}
            infraNotice={infraNotice}
            onRefreshInfra={refreshInfra}
            emergencyFacilities={emergencyFacilities}
            emergencyHazards={emergencyHazards}
            emergencyDisclaimer={emergencyDisclaimer}
            onRouteToFacility={handleRouteToFacility}
            pickMode={pickMode}
            onTogglePickMode={() => setPickMode((v) => !v)}
            activeSimulation={activeSimulation}
            savedSimulations={savedSimulations}
            onSimulationCompleted={(sim) => {
              setActiveSimulation(sim);
              setLayers((prev) => ({ ...prev, simulations: true }));
              if (sim.corridors) setTrafficCorridors(sim.corridors);
              setSavedSimulations((prev) => [sim, ...prev.filter((s) => s.id !== sim.id)]);
            }}
            reports={reports}
            onRefreshReports={refreshReports}
            user={user}
            onOpenAuth={() => setAuthModalOpen(true)}
            health={health}
          />

          <RightIntelPanel
            open={rightPanelOpen}
            onClose={() => setRightPanelOpen(false)}
            selectedLocation={selectedLocation}
            loading={selectedLoading}
            weather={weather}
            nearby={selectedNearby}
            onSetOrigin={(loc) => {
              setOrigin(loc);
              setSection('navigation');
              setDrawerOpen(true);
            }}
            onSetDestination={(loc) => {
              setDestination(loc);
              setSection('navigation');
              setDrawerOpen(true);
            }}
            onSelectNearby={(p) => {
              setFlyTo({ lat: p.lat, lon: p.lon, height: 1800, key: Date.now() });
              inspectLocation(p.lat, p.lon, p);
            }}
          />
        </main>
      </div>

      <BottomBar
        telemetry={telemetry}
        viewMode={viewMode}
        layers={layers}
        weather={weather}
        backendOnline={backendOnline}
      />

      <AIAssistantDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        center={center}
        cityName={currentCity}
        onMapActions={handleAiMapActions}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        user={user}
        onAuthChange={setUser}
      />
    </div>
  );
}

export default App;
