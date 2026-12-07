import React from 'react';
import {
  Building2,
  CloudSun,
  Loader2,
  MapPin,
  Navigation,
  Sparkles,
  X,
} from 'lucide-react';
import type { GeoPlace, WeatherTelemetry } from '../types/geospatial';
import { StatusBadge } from './StatusBadge';

interface RightIntelPanelProps {
  open: boolean;
  onClose: () => void;
  selectedLocation: {
    name: string;
    address: string;
    lat: number;
    lon: number;
    category?: string;
    dataStatus: 'live' | 'cached' | 'historical' | 'predicted' | 'simulated' | 'unavailable';
    dataSource: string;
  } | null;
  loading: boolean;
  weather: WeatherTelemetry | null;
  nearby: GeoPlace[];
  onSetOrigin: (loc: { lat: number; lon: number; name: string }) => void;
  onSetDestination: (loc: { lat: number; lon: number; name: string }) => void;
  onSelectNearby: (place: GeoPlace) => void;
}

export const RightIntelPanel: React.FC<RightIntelPanelProps> = ({
  open,
  onClose,
  selectedLocation,
  loading,
  weather,
  nearby,
  onSetOrigin,
  onSetDestination,
  onSelectNearby,
}) => {
  if (!open || !selectedLocation) return null;

  const hospitalsCount = nearby.filter((p) => p.category === 'hospital').length;
  const transitCount = nearby.filter((p) => ['station', 'bus_station', 'bus_stop', 'transit'].includes(p.category)).length;
  const eduCount = nearby.filter((p) => ['university', 'school', 'college'].includes(p.category)).length;

  return (
    <aside className="absolute top-4 right-16 bottom-4 w-80 max-w-[90vw] hud-panel rounded-2xl z-20 flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 mb-1">
            <StatusBadge status={selectedLocation.dataStatus} />
            <span className="font-mono text-[10px] text-slate-400 uppercase truncate">
              {selectedLocation.category || 'Location'}
            </span>
          </div>
          <h2 className="text-sm font-semibold text-white truncate">{selectedLocation.name}</h2>
          <p className="font-mono text-[11px] text-cyan-300 mt-0.5">
            {selectedLocation.lat.toFixed(5)}°, {selectedLocation.lon.toFixed(5)}°
          </p>
        </div>
        <button onClick={onClose} className="p-1 text-slate-400 hover:text-white rounded-lg">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {loading && (
          <div className="flex items-center gap-2 text-cyan-300 font-mono text-[11px]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Syncing geospatial intelligence...
          </div>
        )}

        {/* Address & Provenance */}
        <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 uppercase">
            <MapPin className="h-3 w-3 text-cyan-400" /> Address & Provenance
          </div>
          <p className="text-slate-200 leading-relaxed">{selectedLocation.address}</p>
          <p className="text-[10px] font-mono text-slate-500">Source: {selectedLocation.dataSource}</p>
        </div>

        {/* Navigation Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() =>
              onSetOrigin({
                lat: selectedLocation.lat,
                lon: selectedLocation.lon,
                name: selectedLocation.name,
              })
            }
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 py-2 text-xs text-slate-200 hover:border-cyan-400/50 transition"
          >
            <Navigation className="h-3.5 w-3.5 text-emerald-400" /> Set Origin
          </button>
          <button
            onClick={() =>
              onSetDestination({
                lat: selectedLocation.lat,
                lon: selectedLocation.lon,
                name: selectedLocation.name,
              })
            }
            className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 transition"
          >
            <Navigation className="h-3.5 w-3.5 text-cyan-300" /> Navigate Here
          </button>
        </div>

        {/* Weather & Environment */}
        {weather && (
          <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 uppercase">
                <CloudSun className="h-3.5 w-3.5 text-cyan-400" /> Local Environment
              </div>
              <StatusBadge status={weather.dataStatus} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">Temp</div>
                <div className="font-mono text-sm font-semibold text-white">
                  {weather.weather.temperatureC ?? '--'}°C
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">US AQI</div>
                <div className="font-mono text-sm font-semibold text-amber-300">
                  {weather.airQuality.usAqi ?? '--'}
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">Wind</div>
                <div className="font-mono text-sm font-semibold text-cyan-300">
                  {weather.weather.windSpeedKmh ?? '--'} km/h
                </div>
              </div>
            </div>
            <div className="text-[11px] text-slate-400">
              {weather.weather.weatherDescription} · PM2.5: {weather.airQuality.pm25 ?? '--'} µg/m³
            </div>
          </div>
        )}

        {/* Infrastructure & AI Insights */}
        <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-cyan-400 uppercase">
            <Sparkles className="h-3.5 w-3.5" /> Geographical Insights (3 km OSM)
          </div>
          <p className="text-slate-300 leading-relaxed">
            Within 3 km: <span className="text-white font-medium">{nearby.length}</span> mapped OSM facilities including{' '}
            <span className="text-rose-300">{hospitalsCount}</span> medical,{' '}
            <span className="text-violet-300">{eduCount}</span> education, and{' '}
            <span className="text-cyan-300">{transitCount}</span> transit nodes.
          </p>
        </div>

        {/* Nearby Landmarks & Facilities */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 uppercase">
            <Building2 className="h-3.5 w-3.5 text-cyan-400" /> Nearby Facilities
          </div>
          {nearby.length === 0 ? (
            <div className="text-slate-500 text-xs">No OSM facilities returned in immediate radius.</div>
          ) : (
            <div className="space-y-1.5">
              {nearby.slice(0, 8).map((p) => (
                <button
                  key={p.id}
                  onClick={() => onSelectNearby(p)}
                  className="w-full text-left rounded-lg bg-slate-900/60 border border-slate-800/70 px-2.5 py-2 hover:border-cyan-500/40 transition flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-slate-200 font-medium truncate">{p.name}</div>
                    <div className="text-[10px] font-mono text-slate-400 uppercase">{p.category}</div>
                  </div>
                  <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                    {((p.distanceMeters || 0) / 1000).toFixed(2)} km
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
