import React from 'react';
import { Cloud, Layers, Radio } from 'lucide-react';
import type { ActiveLayers, MapViewMode, WeatherTelemetry } from '../types/geospatial';
import { StatusBadge } from './StatusBadge';

interface BottomBarProps {
  telemetry: { lat: number; lon: number; altitudeM: number };
  viewMode: MapViewMode;
  layers: ActiveLayers;
  weather: WeatherTelemetry | null;
  backendOnline: boolean;
}

export const BottomBar: React.FC<BottomBarProps> = ({
  telemetry,
  viewMode,
  layers,
  weather,
  backendOnline,
}) => {
  const activeLayerNames = Object.entries(layers)
    .filter(([, enabled]) => enabled)
    .map(([k]) => k)
    .join(', ');

  const scaleLabel =
    telemetry.altitudeM > 1500000
      ? 'Global'
      : telemetry.altitudeM > 100000
        ? 'National'
        : telemetry.altitudeM > 12000
          ? 'City'
          : telemetry.altitudeM > 2000
            ? 'District'
            : 'Street';

  return (
    <footer className="h-8 w-full border-t border-cyan-500/15 bg-[#050a16]/95 px-4 flex items-center justify-between text-[11px] font-mono text-slate-400 z-40 shrink-0">
      <div className="flex items-center gap-4 truncate">
        <span className="text-slate-200">
          {telemetry.lat.toFixed(4)}° N, {telemetry.lon.toFixed(4)}° E
        </span>
        <span className="hidden sm:inline text-slate-500">|</span>
        <span className="hidden sm:inline">
          ALT: <span className="text-cyan-300">{telemetry.altitudeM.toLocaleString()}m</span> ({scaleLabel})
        </span>
        <span className="hidden md:inline text-slate-500">|</span>
        <span className="hidden md:flex items-center gap-1.5">
          <Layers className="h-3 w-3 text-cyan-400" />
          <span className="uppercase">{viewMode}</span>
          <span className="text-slate-500">[{activeLayerNames || 'base'}]</span>
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {weather && weather.weather.temperatureC !== null && (
          <div className="hidden sm:flex items-center gap-1.5 text-slate-300">
            <Cloud className="h-3.5 w-3.5 text-cyan-400" />
            <span>
              {weather.weather.temperatureC}°C · AQI {weather.airQuality.usAqi ?? 'N/A'}
            </span>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <Radio className={`h-3 w-3 ${backendOnline ? 'text-emerald-400' : 'text-rose-400'}`} />
          <StatusBadge status={backendOnline ? 'live' : 'unavailable'} label={backendOnline ? 'API LIVE' : 'OFFLINE'} />
        </div>
      </div>
    </footer>
  );
};
