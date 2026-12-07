import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  CloudRain,
  Navigation,
  ShieldAlert,
  Siren,
  Thermometer,
  Wind,
} from 'lucide-react';
import { api } from '../../services/api';
import type { AuthUser, CitizenReport, GeoPlace, WeatherTelemetry } from '../../types/geospatial';
import { StatusBadge } from '../StatusBadge';

export const EnvironmentPanel: React.FC<{
  weather: WeatherTelemetry | null;
  onRefresh: () => void;
  envLayerActive: boolean;
  onToggleEnvLayer: () => void;
}> = ({ weather, onRefresh, envLayerActive, onToggleEnvLayer }) => {
  if (!weather) {
    return <div className="text-xs text-slate-400">Loading Open-Meteo environmental telemetry...</div>;
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <StatusBadge status={weather.dataStatus} />
        <button onClick={onRefresh} className="text-[11px] font-mono text-cyan-400 hover:underline">
          Refresh Feed
        </button>
      </div>

      <div className="flex items-center justify-between rounded-xl bg-slate-900/70 border border-slate-800 p-2.5">
        <span className="text-slate-300">Map Environmental Field Overlay</span>
        <input
          type="checkbox"
          checked={envLayerActive}
          onChange={onToggleEnvLayer}
          className="accent-cyan-400"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3">
          <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
            <Thermometer className="h-3.5 w-3.5 text-cyan-400" /> Temperature
          </div>
          <div className="font-mono text-lg font-semibold text-white mt-1">
            {weather.weather.temperatureC ?? '--'}°C
          </div>
          <div className="text-[10px] text-slate-400">
            Feels like {weather.weather.apparentTemperatureC ?? '--'}°C
          </div>
        </div>

        <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3">
          <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
            <CloudRain className="h-3.5 w-3.5 text-blue-400" /> Rainfall
          </div>
          <div className="font-mono text-lg font-semibold text-white mt-1">
            {weather.weather.rainfallMm ?? '--'} mm
          </div>
          <div className="text-[10px] text-slate-400">{weather.weather.weatherDescription}</div>
        </div>

        <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3">
          <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
            <Wind className="h-3.5 w-3.5 text-emerald-400" /> Wind Speed
          </div>
          <div className="font-mono text-lg font-semibold text-white mt-1">
            {weather.weather.windSpeedKmh ?? '--'} km/h
          </div>
          <div className="text-[10px] text-slate-400">
            Humidity {weather.weather.humidityPct ?? '--'}%
          </div>
        </div>

        <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3">
          <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
            <AlertCircle className="h-3.5 w-3.5 text-amber-400" /> US AQI
          </div>
          <div className="font-mono text-lg font-semibold text-amber-300 mt-1">
            {weather.airQuality.usAqi ?? '--'}
          </div>
          <div className="text-[10px] text-slate-400">{weather.airQuality.category}</div>
        </div>
      </div>

      {/* Pollutants */}
      <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 space-y-1.5">
        <div className="font-mono text-[10px] uppercase text-slate-400">Particulate & Gas Telemetry</div>
        <div className="flex justify-between">
          <span className="text-slate-300">PM2.5</span>
          <span className="font-mono text-white">{weather.airQuality.pm25 ?? '--'} µg/m³</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-300">PM10</span>
          <span className="font-mono text-white">{weather.airQuality.pm10 ?? '--'} µg/m³</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-300">NO₂</span>
          <span className="font-mono text-white">{weather.airQuality.no2 ?? '--'} µg/m³</span>
        </div>
      </div>

      {weather.alerts.length > 0 && (
        <div className="space-y-1.5">
          {weather.alerts.map((a, idx) => (
            <div key={idx} className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5">
              <div className="font-semibold text-amber-200">{a.title}</div>
              <div className="text-[11px] text-amber-100/80">{a.detail}</div>
            </div>
          ))}
        </div>
      )}

      <div className="text-[10px] font-mono text-slate-500">
        Source: {weather.dataSource} · Timestamp: {weather.timestamp}
      </div>
    </div>
  );
};

export const InfrastructurePanel: React.FC<{
  assets: GeoPlace[];
  loggedIssues: Array<{ id: string; asset_name: string; issue_type: string; severity: string; description: string; status: string }>;
  statusNotice: string;
  user: AuthUser | null;
  selectedCoord: { lat: number; lon: number };
  onSelectAsset: (p: GeoPlace) => void;
  onIssueCreated: () => void;
  onOpenAuth: () => void;
}> = ({ assets, loggedIssues, statusNotice, user, selectedCoord, onSelectAsset, onIssueCreated, onOpenAuth }) => {
  const [assetName, setAssetName] = useState('');
  const [issueType, setIssueType] = useState('road_damage');
  const [severity, setSeverity] = useState('medium');
  const [description, setDescription] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const submitIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api.createInfrastructureIssue({
        assetName,
        assetType: 'municipal_asset',
        issueType,
        severity,
        description,
        lat: selectedCoord.lat,
        lon: selectedCoord.lon,
      });
      setAssetName('');
      setDescription('');
      setMsg('Infrastructure inspection logged.');
      onIssueCreated();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-2.5 text-[11px] text-slate-400">
        {statusNotice || 'OSM infrastructure directory. Live SCADA/sensor health is not connected.'}
      </div>

      <div className="space-y-1.5">
        <div className="font-mono text-[10px] uppercase text-slate-400">
          Mapped Infrastructure Assets ({assets.length})
        </div>
        <div className="max-h-52 overflow-y-auto space-y-1.5">
          {assets.map((a) => (
            <button
              key={a.id}
              onClick={() => onSelectAsset(a)}
              className="w-full text-left rounded-lg bg-slate-900/60 border border-slate-800 px-2.5 py-2 hover:border-cyan-400/40 transition flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-slate-200 font-medium truncate flex items-center gap-1.5">
                  <Building2 className="h-3 w-3 text-cyan-400 shrink-0" />
                  {a.name}
                </div>
                <div className="text-[10px] font-mono text-slate-500 uppercase">
                  {a.category} · Condition: unverified
                </div>
              </div>
              <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                {((a.distanceMeters || 0) / 1000).toFixed(1)} km
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Admin Inspection Logger */}
      <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
        <div className="font-mono text-[10px] uppercase text-cyan-400">
          Log Official Infrastructure Inspection
        </div>
        {!user || (user.role !== 'admin' && user.role !== 'analyst') ? (
          <div className="text-[11px] text-slate-400 space-y-2">
            <p>Requires Admin / Analyst clearance (use Demo City Admin in Sign In).</p>
            <button
              onClick={onOpenAuth}
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-cyan-200"
            >
              Sign In as Admin
            </button>
          </div>
        ) : (
          <form onSubmit={submitIssue} className="space-y-2">
            <input
              required
              placeholder="Asset / Road Name"
              value={assetName}
              onChange={(e) => setAssetName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={issueType}
                onChange={(e) => setIssueType(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-white"
              >
                <option value="road_damage">Road Damage</option>
                <option value="construction">Construction</option>
                <option value="waterlogging">Waterlogging</option>
                <option value="infrastructure_failure">Failure</option>
                <option value="facility_issue">Facility Issue</option>
              </select>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-white"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <textarea
              required
              rows={2}
              placeholder="Inspection findings..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            />
            <button className="w-full rounded-lg bg-cyan-500/25 border border-cyan-400/50 py-1.5 font-medium text-cyan-100">
              Submit Inspection
            </button>
            {msg && <div className="text-[11px] text-cyan-300">{msg}</div>}
          </form>
        )}
      </div>

      {loggedIssues.length > 0 && (
        <div className="space-y-1.5">
          <div className="font-mono text-[10px] uppercase text-slate-400">Logged Inspections</div>
          {loggedIssues.map((i) => (
            <div key={i.id} className="rounded-lg bg-slate-900/70 border border-slate-800 p-2">
              <div className="font-medium text-white">{i.asset_name}</div>
              <div className="text-[10px] font-mono text-amber-300 uppercase">
                {i.issue_type} · {i.severity}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">{i.description}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const EmergencyPanel: React.FC<{
  facilities: GeoPlace[];
  hazards: CitizenReport[];
  disclaimer: string;
  onSelectFacility: (p: GeoPlace) => void;
  onRouteToFacility: (p: GeoPlace) => void;
}> = ({ facilities, hazards, disclaimer, onSelectFacility, onRouteToFacility }) => {
  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-2.5 text-[11px] text-rose-200/90 flex items-start gap-2">
        <Siren className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
        <span>{disclaimer || 'Emergency facilities sourced from OpenStreetMap.'}</span>
      </div>

      {facilities[0] && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-3 space-y-2">
          <div className="font-mono text-[10px] uppercase text-cyan-300">Nearest Emergency Facility</div>
          <div className="font-semibold text-white text-sm">{facilities[0].name}</div>
          <div className="text-[11px] text-slate-300">
            {facilities[0].category.toUpperCase()} · {((facilities[0].distanceMeters || 0) / 1000).toFixed(2)} km away
          </div>
          <button
            onClick={() => onRouteToFacility(facilities[0])}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-rose-500/25 border border-rose-400/50 py-1.5 text-rose-100 font-medium hover:bg-rose-500/35 transition"
          >
            <Navigation className="h-3.5 w-3.5" /> Plan Accessible Emergency Route
          </button>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="font-mono text-[10px] uppercase text-slate-400">
          Hospitals, Fire & Police ({facilities.length})
        </div>
        <div className="max-h-56 overflow-y-auto space-y-1.5">
          {facilities.map((f) => (
            <div
              key={f.id}
              className="rounded-lg bg-slate-900/70 border border-slate-800 p-2.5 flex items-center justify-between gap-2"
            >
              <button onClick={() => onSelectFacility(f)} className="text-left min-w-0 flex-1">
                <div className="font-medium text-slate-200 truncate">{f.name}</div>
                <div className="text-[10px] font-mono text-slate-400 uppercase">
                  {f.category} · {((f.distanceMeters || 0) / 1000).toFixed(2)} km
                </div>
              </button>
              <button
                onClick={() => onRouteToFacility(f)}
                className="shrink-0 rounded border border-cyan-500/30 px-2 py-1 text-[10px] text-cyan-300 hover:bg-cyan-500/20"
              >
                Route
              </button>
            </div>
          ))}
        </div>
      </div>

      {hazards.length > 0 && (
        <div className="space-y-1.5">
          <div className="font-mono text-[10px] uppercase text-amber-400 flex items-center gap-1">
            <ShieldAlert className="h-3.5 w-3.5" /> Active Reported Blockages
          </div>
          {hazards.map((h) => (
            <div key={h.id} className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2">
              <div className="font-medium text-amber-200">{h.title}</div>
              <div className="text-[10px] text-slate-400">{h.category} · {h.status}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
