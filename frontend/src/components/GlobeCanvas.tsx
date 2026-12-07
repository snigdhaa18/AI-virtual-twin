import React, { useEffect, useMemo, useRef } from 'react';
import * as Cesium from 'cesium';
import {
  Viewer as ResiumViewer,
  Entity,
  PolylineGraphics,
  PolygonGraphics,
  PointGraphics,
  EllipseGraphics,
  LabelGraphics,
  ImageryLayer,
  CameraFlyTo,
} from 'resium';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Compass,
  Globe2,
  Layers,
  Map as MapIcon,
  Mountain,
  Satellite,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ActiveLayers,
  CitizenReport,
  ExtrudedBuilding,
  GeoPlace,
  MapViewMode,
  RouteAlternative,
  SimulationResult,
  TrafficCorridor,
  WeatherTelemetry,
} from '../types/geospatial';

interface GlobeCanvasProps {
  center: { lat: number; lon: number };
  flyTo: { lat: number; lon: number; height: number; key: number } | null;
  viewMode: MapViewMode;
  onViewModeChange: (mode: MapViewMode) => void;
  layers: ActiveLayers;
  onToggleLayer: (layer: keyof ActiveLayers) => void;
  markers: GeoPlace[];
  buildings: ExtrudedBuilding[];
  routes: RouteAlternative[];
  selectedRouteId?: string | null;
  trafficCorridors: TrafficCorridor[];
  reports: CitizenReport[];
  activeSimulation: SimulationResult | null;
  weather: WeatherTelemetry | null;
  selectedCoord: { lat: number; lon: number } | null;
  onSelectCoordinate: (lat: number, lon: number) => void;
  onSelectMarker: (place: GeoPlace) => void;
  onCameraTelemetry: (telemetry: { lat: number; lon: number; altitudeM: number }) => void;
  onFlyToScale: (heightM: number) => void;
  simulationPickMode: boolean;
}

const ionToken = import.meta.env.VITE_CESIUM_ION_TOKEN;
if (ionToken) {
  Cesium.Ion.defaultAccessToken = ionToken;
}

export const GlobeCanvas: React.FC<GlobeCanvasProps> = ({
  center,
  flyTo,
  viewMode,
  onViewModeChange,
  layers,
  onToggleLayer,
  markers,
  buildings,
  routes,
  selectedRouteId,
  trafficCorridors,
  reports,
  activeSimulation,
  weather,
  selectedCoord,
  onSelectCoordinate,
  onSelectMarker,
  onCameraTelemetry,
  onFlyToScale,
  simulationPickMode,
}) => {
  const viewerRef = useRef<Cesium.Viewer | null>(null);
  const mapLibreContainerRef = useRef<HTMLDivElement | null>(null);
  const mapLibreRef = useRef<maplibregl.Map | null>(null);
  const [showLayerMenu, setShowLayerMenu] = React.useState(false);

  // Imagery provider memoized per view mode (works without Ion token)
  const imageryProvider = useMemo(() => {
    if (viewMode === 'satellite') {
      return new Cesium.UrlTemplateImageryProvider({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        credit: 'ESRI World Imagery',
      });
    }
    if (viewMode === 'terrain') {
      return new Cesium.UrlTemplateImageryProvider({
        url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
        credit: 'OpenTopoMap',
      });
    }
    return new Cesium.UrlTemplateImageryProvider({
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      credit: 'ESRI Dark Gray Canvas / OSM',
    });
  }, [viewMode]);

  // Configure initial Greater Noida 3D oblique camera and telemetry listener
  const handleViewerMount = (el: { cesiumElement?: Cesium.Viewer } | null) => {
    const viewer = el?.cesiumElement;
    if (!viewer || viewerRef.current === viewer) return;
    viewerRef.current = viewer;

    viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#040914');
    viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#030712');
    viewer.scene.globe.enableLighting = false;
    viewer.scene.fog.enabled = true;

    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(center.lon, center.lat - 0.025, 4200),
      orientation: {
        heading: Cesium.Math.toRadians(0),
        pitch: Cesium.Math.toRadians(-42),
        roll: 0,
      },
    });

    viewer.camera.changed.addEventListener(() => {
      try {
        const carto = viewer.camera.positionCartographic;
        if (carto) {
          onCameraTelemetry({
            lat: Cesium.Math.toDegrees(carto.latitude),
            lon: Cesium.Math.toDegrees(carto.longitude),
            altitudeM: Math.round(carto.height),
          });
        }
      } catch {
        // Ignore transient camera read errors
      }
    });
  };

  // Handle Cesium globe click -> coordinate inspection
  const handleCesiumClick = (movement: { position?: Cesium.Cartesian2 }) => {
    const viewer = viewerRef.current;
    if (!viewer || !movement.position) return;

    const picked = viewer.scene.pick(movement.position);
    if (Cesium.defined(picked) && picked.id && typeof picked.id.id === 'string') {
      const markerMatch = markers.find((m) => `marker-${m.id}` === picked.id.id);
      if (markerMatch) {
        onSelectMarker(markerMatch);
        return;
      }
    }

    const ray = viewer.camera.getPickRay(movement.position);
    if (!ray) return;
    const cartesian = viewer.scene.globe.pick(ray, viewer.scene);
    if (!cartesian) return;
    const carto = Cesium.Cartographic.fromCartesian(cartesian);
    const lat = Cesium.Math.toDegrees(carto.latitude);
    const lon = Cesium.Math.toDegrees(carto.longitude);
    onSelectCoordinate(lat, lon);
  };

  // Synchronize 2D MapLibre GL view when viewMode === '2d'
  useEffect(() => {
    if (viewMode !== '2d' || !mapLibreContainerRef.current) return;

    const map = new maplibregl.Map({
      container: mapLibreContainerRef.current,
      style: {
        version: 8,
        sources: {
          esriDark: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            attribution: 'Esri Dark Gray Canvas',
          },
        },
        layers: [{ id: 'esri-dark-layer', type: 'raster', source: 'esriDark' }],
      },
      center: [center.lon, center.lat],
      zoom: 13.2,
    });

    map.on('click', (e) => {
      onSelectCoordinate(e.lngLat.lat, e.lngLat.lng);
    });
    map.on('moveend', () => {
      const c = map.getCenter();
      onCameraTelemetry({ lat: c.lat, lon: c.lng, altitudeM: Math.round(15000 / Math.pow(2, map.getZoom() - 10)) });
    });

    mapLibreRef.current = map;
    return () => {
      map.remove();
      mapLibreRef.current = null;
    };
  }, [viewMode]);

  // Update 2D MapLibre overlays when data changes
  useEffect(() => {
    const map = mapLibreRef.current;
    if (!map || viewMode !== '2d') return;

    const syncLayers = () => {
      // Markers
      document.querySelectorAll('.avt-ml-marker').forEach((n) => n.remove());
      markers.forEach((m) => {
        const el = document.createElement('div');
        el.className = 'avt-ml-marker w-3 h-3 rounded-full bg-cyan-400 border-2 border-slate-950 shadow-lg cursor-pointer';
        el.title = m.name;
        el.onclick = (ev) => {
          ev.stopPropagation();
          onSelectMarker(m);
        };
        new maplibregl.Marker({ element: el }).setLngLat([m.lon, m.lat]).addTo(map);
      });

      // Routes
      const routeFeatures = routes.map((r) => ({
        type: 'Feature' as const,
        properties: { recommended: r.aiRecommended || r.id === selectedRouteId },
        geometry: r.geometry,
      }));
      const src = map.getSource('avt-routes') as maplibregl.GeoJSONSource | undefined;
      const fc = { type: 'FeatureCollection' as const, features: routeFeatures };
      if (src) {
        src.setData(fc);
      } else {
        map.addSource('avt-routes', { type: 'geojson', data: fc });
        map.addLayer({
          id: 'avt-routes-line',
          type: 'line',
          source: 'avt-routes',
          paint: {
            'line-color': ['case', ['get', 'recommended'], '#22d3ee', '#64748b'],
            'line-width': ['case', ['get', 'recommended'], 5, 3],
            'line-opacity': 0.9,
          },
        });
      }

      // Traffic
      const trafficFeatures = layers.traffic
        ? trafficCorridors.map((c) => ({
            type: 'Feature' as const,
            properties: { congestion: c.congestionIndex },
            geometry: { type: 'LineString' as const, coordinates: c.coordinates },
          }))
        : [];
      const tSrc = map.getSource('avt-traffic') as maplibregl.GeoJSONSource | undefined;
      const tFc = { type: 'FeatureCollection' as const, features: trafficFeatures };
      if (tSrc) {
        tSrc.setData(tFc);
      } else {
        map.addSource('avt-traffic', { type: 'geojson', data: tFc });
        map.addLayer({
          id: 'avt-traffic-line',
          type: 'line',
          source: 'avt-traffic',
          paint: {
            'line-color': [
              'interpolate',
              ['linear'],
              ['get', 'congestion'],
              0.3, '#10b981',
              0.6, '#f59e0b',
              0.85, '#ef4444',
            ],
            'line-width': 4,
            'line-opacity': 0.85,
          },
        });
      }
    };

    if (map.isStyleLoaded()) syncLayers();
    else map.once('load', syncLayers);
  }, [viewMode, markers, routes, selectedRouteId, trafficCorridors, layers.traffic]);

  // Fly 2D map when flyTo updates
  useEffect(() => {
    if (viewMode === '2d' && mapLibreRef.current && flyTo) {
      const zoom = flyTo.height > 800000 ? 4 : flyTo.height > 120000 ? 7 : flyTo.height > 12000 ? 11.5 : flyTo.height > 2000 ? 14 : 16.5;
      mapLibreRef.current.flyTo({ center: [flyTo.lon, flyTo.lat], zoom, duration: 1100 });
    }
  }, [flyTo, viewMode]);

  const zoomStep = (factor: number) => {
    if (viewMode === '2d' && mapLibreRef.current) {
      if (factor < 1) mapLibreRef.current.zoomIn();
      else mapLibreRef.current.zoomOut();
      return;
    }
    const viewer = viewerRef.current;
    if (!viewer) return;
    const height = viewer.camera.positionCartographic.height;
    if (factor < 1) viewer.camera.zoomIn(height * 0.38);
    else viewer.camera.zoomOut(height * 0.55);
  };

  const resetTilt = () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const c = viewer.camera.positionCartographic;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromRadians(c.longitude, c.latitude, c.height),
      orientation: { heading: 0, pitch: Cesium.Math.toRadians(-45), roll: 0 },
      duration: 0.7,
    });
  };

  return (
    <div className={`relative w-full h-full overflow-hidden bg-[#030712] ${simulationPickMode ? 'cursor-crosshair' : ''}`}>
      {viewMode === '2d' ? (
        <div ref={mapLibreContainerRef} className="w-full h-full" />
      ) : (
        <ResiumViewer
          full
          ref={handleViewerMount as never}
          animation={false}
          timeline={false}
          baseLayerPicker={false}
          geocoder={false}
          homeButton={false}
          infoBox={false}
          navigationHelpButton={false}
          sceneModePicker={false}
          selectionIndicator={false}
          fullscreenButton={false}
          baseLayer={false}
          onClick={handleCesiumClick as never}
        >
          <ImageryLayer imageryProvider={imageryProvider} />

          {flyTo && (
            <CameraFlyTo
              key={flyTo.key}
              destination={Cesium.Cartesian3.fromDegrees(flyTo.lon, flyTo.lat - (flyTo.height < 15000 ? 0.008 : 0), flyTo.height)}
              orientation={{
                heading: Cesium.Math.toRadians(0),
                pitch: Cesium.Math.toRadians(flyTo.height > 200000 ? -85 : -42),
                roll: 0,
              }}
              duration={1.3}
            />
          )}

          {/* 3D Extruded OSM Building Footprints (labeled approximate where height isn't explicitly tagged) */}
          {layers.buildings &&
            buildings.slice(0, 140).map((b) => (
              <Entity key={b.id} name={b.name || `OSM Building (${b.buildingType})`}>
                <PolygonGraphics
                  hierarchy={Cesium.Cartesian3.fromDegreesArray(b.coordinates.flat())}
                  height={0}
                  extrudedHeight={b.heightMeters}
                  material={
                    b.isApproximateExtrusion
                      ? Cesium.Color.fromCssColorString('#1e3a5f').withAlpha(0.72)
                      : Cesium.Color.fromCssColorString('#0ea5e9').withAlpha(0.78)
                  }
                  outline
                  outlineColor={Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.35)}
                />
              </Entity>
            ))}

          {/* Simulated Traffic Corridors */}
          {layers.traffic &&
            trafficCorridors.map((c) => {
              const color =
                c.congestionIndex >= 0.7
                  ? Cesium.Color.fromCssColorString('#ef4444')
                  : c.congestionIndex >= 0.48
                    ? Cesium.Color.fromCssColorString('#f59e0b')
                    : Cesium.Color.fromCssColorString('#10b981');
              return (
                <Entity key={c.id} name={`${c.name} [SIMULATED]`}>
                  <PolylineGraphics
                    positions={Cesium.Cartesian3.fromDegreesArray(c.coordinates.flat())}
                    width={5}
                    material={color.withAlpha(0.88)}
                    clampToGround
                  />
                </Entity>
              );
            })}

          {/* Navigation Routes */}
          {routes.map((r) => {
            const isPrimary = selectedRouteId ? r.id === selectedRouteId : r.aiRecommended;
            return (
              <Entity key={r.id} name={r.label}>
                <PolylineGraphics
                  positions={Cesium.Cartesian3.fromDegreesArray(r.geometry.coordinates.flat())}
                  width={isPrimary ? 7 : 4}
                  material={
                    r.affectedByClosures
                      ? Cesium.Color.fromCssColorString('#f43f5e').withAlpha(0.75)
                      : isPrimary
                        ? Cesium.Color.fromCssColorString('#22d3ee').withAlpha(0.95)
                        : Cesium.Color.fromCssColorString('#64748b').withAlpha(0.65)
                  }
                  clampToGround
                />
              </Entity>
            );
          })}

          {/* Environmental Overlay Ring */}
          {layers.environment && weather && (
            <Entity
              position={Cesium.Cartesian3.fromDegrees(center.lon, center.lat, 5)}
              name="Environmental Telemetry Field"
            >
              <EllipseGraphics
                semiMajorAxis={2400}
                semiMinorAxis={2400}
                material={
                  (weather.airQuality.usAqi ?? 0) > 150
                    ? Cesium.Color.fromCssColorString('#f59e0b').withAlpha(0.14)
                    : Cesium.Color.fromCssColorString('#06b6d4').withAlpha(0.12)
                }
                outline
                outlineColor={Cesium.Color.fromCssColorString('#22d3ee').withAlpha(0.45)}
              />
            </Entity>
          )}

          {/* Location & POI Markers */}
          {markers.map((m) => {
            const isEmergency = ['hospital', 'fire_station', 'police', 'emergency'].includes(m.category);
            if (isEmergency && !layers.emergency && !layers.infrastructure) return null;
            const colorHex =
              m.category === 'hospital' || m.category === 'emergency'
                ? '#f43f5e'
                : m.category === 'fire_station'
                  ? '#fb923c'
                  : m.category === 'police'
                    ? '#60a5fa'
                    : m.category === 'university' || m.category === 'school'
                      ? '#a78bfa'
                      : '#22d3ee';

            return (
              <Entity
                key={m.id}
                id={`marker-${m.id}`}
                name={m.name}
                position={Cesium.Cartesian3.fromDegrees(m.lon, m.lat, 12)}
              >
                <PointGraphics
                  pixelSize={10}
                  color={Cesium.Color.fromCssColorString(colorHex)}
                  outlineColor={Cesium.Color.fromCssColorString('#030712')}
                  outlineWidth={2}
                />
                <LabelGraphics
                  text={m.name}
                  font="500 11px Inter, sans-serif"
                  fillColor={Cesium.Color.fromCssColorString('#f8fafc')}
                  outlineColor={Cesium.Color.fromCssColorString('#030712')}
                  outlineWidth={3}
                  style={Cesium.LabelStyle.FILL_AND_OUTLINE}
                  pixelOffset={new Cesium.Cartesian2(0, -16)}
                  distanceDisplayCondition={new Cesium.DistanceDisplayCondition(0, 18000)}
                />
              </Entity>
            );
          })}

          {/* Citizen Reports */}
          {layers.reports &&
            reports.map((r) => (
              <Entity
                key={`rep-${r.id}`}
                name={`Citizen Report: ${r.title}`}
                position={Cesium.Cartesian3.fromDegrees(r.lon, r.lat, 14)}
              >
                <PointGraphics
                  pixelSize={9}
                  color={
                    r.status === 'verified'
                      ? Cesium.Color.fromCssColorString('#f97316')
                      : Cesium.Color.fromCssColorString('#facc15')
                  }
                  outlineColor={Cesium.Color.BLACK}
                  outlineWidth={2}
                />
              </Entity>
            ))}

          {/* Active Digital Twin Simulation Overlay */}
          {layers.simulations && activeSimulation && (
            <>
              {activeSimulation.closurePoint && (
                <Entity
                  position={Cesium.Cartesian3.fromDegrees(
                    activeSimulation.closurePoint.lon,
                    activeSimulation.closurePoint.lat,
                    15
                  )}
                >
                  <EllipseGraphics
                    semiMajorAxis={250}
                    semiMinorAxis={250}
                    material={Cesium.Color.fromCssColorString('#ef4444').withAlpha(0.28)}
                    outline
                    outlineColor={Cesium.Color.fromCssColorString('#ef4444')}
                  />
                  <LabelGraphics
                    text={`SIMULATED CLOSURE: ${activeSimulation.closureLabel || 'Road Closed'}`}
                    font="600 11px JetBrains Mono, monospace"
                    fillColor={Cesium.Color.fromCssColorString('#fca5a5')}
                    pixelOffset={new Cesium.Cartesian2(0, -22)}
                  />
                </Entity>
              )}

              {activeSimulation.detourRoute && (
                <Entity name="Simulated Detour Route">
                  <PolylineGraphics
                    positions={Cesium.Cartesian3.fromDegreesArray(
                      activeSimulation.detourRoute.geometry.coordinates.flat()
                    )}
                    width={6}
                    material={Cesium.Color.fromCssColorString('#a855f7')}
                    clampToGround
                  />
                </Entity>
              )}

              {activeSimulation.floodRiskZones?.map((z, idx) => (
                <Entity
                  key={`flood-${idx}`}
                  position={Cesium.Cartesian3.fromDegrees(z.lon, z.lat, 6)}
                >
                  <EllipseGraphics
                    semiMajorAxis={z.radiusMeters}
                    semiMinorAxis={z.radiusMeters}
                    material={Cesium.Color.fromCssColorString('#3b82f6').withAlpha(0.3)}
                    outline
                    outlineColor={Cesium.Color.fromCssColorString('#60a5fa')}
                  />
                  <LabelGraphics
                    text={`${z.name} (~${z.estimatedWaterDepthCm}cm SIM)`}
                    font="600 10px JetBrains Mono, monospace"
                    fillColor={Cesium.Color.fromCssColorString('#93c5fd')}
                    pixelOffset={new Cesium.Cartesian2(0, -18)}
                  />
                </Entity>
              ))}

              {activeSimulation.scenarioType === 'infrastructure_development' &&
                activeSimulation.affectedGeojson?.features?.map((f, i) => {
                  if (f.geometry.type === 'LineString') {
                    const coords = f.geometry.coordinates as [number, number][];
                    return (
                      <Entity key={`prop-line-${i}`}>
                        <PolylineGraphics
                          positions={Cesium.Cartesian3.fromDegreesArray(coords.flat())}
                          width={7}
                          material={new Cesium.PolylineDashMaterialProperty({
                            color: Cesium.Color.fromCssColorString('#f59e0b'),
                            dashLength: 16,
                          })}
                          clampToGround
                        />
                      </Entity>
                    );
                  }
                  const pt = f.geometry.coordinates as [number, number];
                  return (
                    <Entity
                      key={`prop-pt-${i}`}
                      position={Cesium.Cartesian3.fromDegrees(pt[0], pt[1], 20)}
                    >
                      <PointGraphics
                        pixelSize={14}
                        color={Cesium.Color.fromCssColorString('#f59e0b')}
                        outlineColor={Cesium.Color.WHITE}
                        outlineWidth={2}
                      />
                      <LabelGraphics
                        text={`PROPOSED (SIMULATED): ${String(f.properties.name || '')}`}
                        font="600 11px JetBrains Mono, monospace"
                        fillColor={Cesium.Color.fromCssColorString('#fcd34d')}
                        pixelOffset={new Cesium.Cartesian2(0, -22)}
                      />
                    </Entity>
                  );
                })}
            </>
          )}

          {/* Selected Coordinate Reticle */}
          {selectedCoord && (
            <Entity
              position={Cesium.Cartesian3.fromDegrees(selectedCoord.lon, selectedCoord.lat, 8)}
              name="Selected Coordinate"
            >
              <PointGraphics
                pixelSize={11}
                color={Cesium.Color.fromCssColorString('#38bdf8')}
                outlineColor={Cesium.Color.WHITE}
                outlineWidth={2}
              />
              <EllipseGraphics
                semiMajorAxis={140}
                semiMinorAxis={140}
                material={Cesium.Color.fromCssColorString('#22d3ee').withAlpha(0.14)}
                outline
                outlineColor={Cesium.Color.fromCssColorString('#22d3ee').withAlpha(0.8)}
              />
            </Entity>
          )}
        </ResiumViewer>
      )}

      {/* Pick-mode Banner */}
      {simulationPickMode && (
        <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-20 rounded-full border border-amber-400/50 bg-amber-950/85 px-4 py-1.5 text-xs font-mono text-amber-200 shadow-lg backdrop-blur">
          CLICK ANY LOCATION ON THE GLOBE TO SET SIMULATION / REPORT COORDINATE
        </div>
      )}

      {/* Floating Map Mode & Scale Controls (Bottom-Center of Canvas) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
        <div className="hud-panel rounded-xl p-1 flex items-center gap-1">
          {[
            { id: '3d', label: '3D Globe', icon: Globe2 },
            { id: '2d', label: '2D Map', icon: MapIcon },
            { id: 'satellite', label: 'Satellite', icon: Satellite },
            { id: 'terrain', label: 'Terrain', icon: Mountain },
          ].map((item) => {
            const Icon = item.icon;
            const active = viewMode === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onViewModeChange(item.id as MapViewMode)}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                    : 'text-slate-300 hover:bg-slate-800/70'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Multi-scale zoom presets: Global -> National -> City -> District -> Street */}
        <div className="hud-panel rounded-xl px-2 py-1 flex items-center gap-1 text-[11px] font-mono">
          <span className="text-slate-400 pr-1">SCALE:</span>
          {[
            { label: 'Global', h: 9500000 },
            { label: 'National', h: 1600000 },
            { label: 'City', h: 24000 },
            { label: 'District', h: 4200 },
            { label: 'Street', h: 850 },
          ].map((s) => (
            <button
              key={s.label}
              onClick={() => onFlyToScale(s.h)}
              className="rounded px-2 py-0.5 text-slate-300 hover:bg-cyan-500/20 hover:text-cyan-200 transition"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Floating Camera & Layer Controls (Top-Right of Canvas) */}
      <div className="absolute top-4 right-4 z-20 flex flex-col items-end gap-2">
        <div className="hud-panel rounded-xl p-1 flex flex-col gap-1">
          <button
            onClick={() => zoomStep(0.6)}
            title="Zoom In"
            className="p-2 rounded-lg text-slate-300 hover:text-cyan-300 hover:bg-slate-800/70 transition"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            onClick={() => zoomStep(1.4)}
            title="Zoom Out"
            className="p-2 rounded-lg text-slate-300 hover:text-cyan-300 hover:bg-slate-800/70 transition"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            onClick={resetTilt}
            title="Reset North & Tilt"
            className="p-2 rounded-lg text-slate-300 hover:text-cyan-300 hover:bg-slate-800/70 transition"
          >
            <Compass className="h-4 w-4" />
          </button>
          <button
            onClick={() => setShowLayerMenu((v) => !v)}
            title="Toggle Map Layers"
            className={`p-2 rounded-lg transition ${
              showLayerMenu ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-300 hover:text-cyan-300 hover:bg-slate-800/70'
            }`}
          >
            <Layers className="h-4 w-4" />
          </button>
        </div>

        {showLayerMenu && (
          <div className="hud-panel rounded-xl p-3 w-60 text-xs space-y-2">
            <div className="font-mono text-[10px] tracking-widest text-cyan-400 uppercase">
              Geographical Layers
            </div>
            {(
              [
                ['buildings', '3D Buildings (OSM Approx)'],
                ['traffic', 'Traffic Flow (Simulated)'],
                ['environment', 'Weather & AQI Field'],
                ['infrastructure', 'Infrastructure POIs'],
                ['emergency', 'Emergency Facilities'],
                ['reports', 'Citizen Reports'],
                ['simulations', 'Simulation Overlays'],
              ] as Array<[keyof ActiveLayers, string]>
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between cursor-pointer py-0.5">
                <span className="text-slate-300">{label}</span>
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={() => onToggleLayer(key)}
                  className="accent-cyan-400 rounded"
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
