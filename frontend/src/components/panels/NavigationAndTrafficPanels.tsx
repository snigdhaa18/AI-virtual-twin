import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bike,
  Car,
  CheckCircle2,
  Footprints,
  Loader2,
  Navigation,
  Sparkles,
} from 'lucide-react';
import { api } from '../../services/api';
import type {
  GeoPlace,
  RouteAlternative,
  TrafficCorridor,
  TrafficForecast,
} from '../../types/geospatial';
import { StatusBadge } from '../StatusBadge';

interface NavigationPanelProps {
  origin: { lat: number; lon: number; name: string };
  destination: { lat: number; lon: number; name: string } | null;
  onOriginChange: (loc: { lat: number; lon: number; name: string }) => void;
  onDestinationChange: (loc: { lat: number; lon: number; name: string }) => void;
  routes: RouteAlternative[];
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  onRoutesComputed: (routes: RouteAlternative[]) => void;
  center: { lat: number; lon: number };
}

export const NavigationPanel: React.FC<NavigationPanelProps> = ({
  origin,
  destination,
  onOriginChange,
  onDestinationChange,
  routes,
  selectedRouteId,
  onSelectRoute,
  onRoutesComputed,
  center,
}) => {
  const [originQuery, setOriginQuery] = useState(origin.name);
  const [destQuery, setDestQuery] = useState(destination?.name || 'Indira Gandhi International Airport, Delhi');
  const [profile, setProfile] = useState<'driving' | 'walking' | 'cycling'>('driving');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<{ target: 'origin' | 'dest'; items: GeoPlace[] } | null>(null);

  const searchPlace = async (target: 'origin' | 'dest', q: string) => {
    if (!q.trim()) return;
    try {
      const res = await api.searchLocations(q, center.lat, center.lon, 4);
      setSuggestions({ target, items: res.results });
    } catch {
      setSuggestions(null);
    }
  };

  const calculate = async () => {
    setError(null);
    setLoading(true);
    try {
      let dest = destination;
      if (!dest || dest.name !== destQuery) {
        const res = await api.searchLocations(destQuery, center.lat, center.lon, 1);
        if (!res.results[0]) throw new Error(`Destination "${destQuery}" not found.`);
        dest = { lat: res.results[0].lat, lon: res.results[0].lon, name: res.results[0].name };
        onDestinationChange(dest);
      }

      let orig = origin;
      if (originQuery !== origin.name) {
        const res = await api.searchLocations(originQuery, center.lat, center.lon, 1);
        if (res.results[0]) {
          orig = { lat: res.results[0].lat, lon: res.results[0].lon, name: res.results[0].name };
          onOriginChange(orig);
        }
      }

      const routeRes = await api.calculateRoute(orig, dest, profile);
      onRoutesComputed(routeRes.routes);
      setNotice(routeRes.trafficNotice);
      if (routeRes.routes[0]) onSelectRoute(routeRes.routes[0].id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="space-y-2">
        <label className="block font-mono text-[10px] text-slate-400 uppercase">Origin</label>
        <div className="flex gap-1.5">
          <input
            value={originQuery}
            onChange={(e) => setOriginQuery(e.target.value)}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
          />
          <button
            onClick={() => searchPlace('origin', originQuery)}
            className="rounded-lg border border-slate-700 px-2.5 text-[11px] text-slate-300 hover:border-cyan-400"
          >
            Find
          </button>
        </div>

        <label className="block font-mono text-[10px] text-slate-400 uppercase">Destination</label>
        <div className="flex gap-1.5">
          <input
            value={destQuery}
            onChange={(e) => setDestQuery(e.target.value)}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
          />
          <button
            onClick={() => searchPlace('dest', destQuery)}
            className="rounded-lg border border-slate-700 px-2.5 text-[11px] text-slate-300 hover:border-cyan-400"
          >
            Find
          </button>
        </div>

        {suggestions && suggestions.items.length > 0 && (
          <div className="rounded-xl border border-cyan-500/25 bg-slate-950/90 p-1.5 space-y-1">
            {suggestions.items.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  const loc = { lat: p.lat, lon: p.lon, name: p.name };
                  if (suggestions.target === 'origin') {
                    onOriginChange(loc);
                    setOriginQuery(p.name);
                  } else {
                    onDestinationChange(loc);
                    setDestQuery(p.name);
                  }
                  setSuggestions(null);
                }}
                className="w-full text-left px-2 py-1 rounded hover:bg-cyan-500/15 text-slate-200 truncate"
              >
                {p.name} <span className="text-slate-500">— {p.address}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-3 gap-1.5">
        {[
          { id: 'driving', label: 'Driving', icon: Car },
          { id: 'cycling', label: 'Cycling', icon: Bike },
          { id: 'walking', label: 'Walking', icon: Footprints },
        ].map((m) => {
          const Icon = m.icon;
          const active = profile === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setProfile(m.id as typeof profile)}
              className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 transition ${
                active
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {m.label}
            </button>
          );
        })}
      </div>

      <button
        onClick={calculate}
        disabled={loading}
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-500/25 border border-cyan-400/50 py-2 font-semibold text-cyan-100 hover:bg-cyan-500/35 transition disabled:opacity-50"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Navigation className="h-4 w-4" />}
        Calculate Smart Routes (OSRM)
      </button>

      {error && <div className="rounded-lg bg-rose-500/15 border border-rose-500/35 p-2.5 text-rose-300">{error}</div>}
      {notice && <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2 text-[11px] text-slate-400">{notice}</div>}

      {/* Route Alternatives */}
      <div className="space-y-2">
        {routes.map((r) => {
          const active = selectedRouteId === r.id || (!selectedRouteId && r.aiRecommended);
          return (
            <div
              key={r.id}
              onClick={() => onSelectRoute(r.id)}
              className={`cursor-pointer rounded-xl border p-3 space-y-1.5 transition ${
                active
                  ? 'border-cyan-400/60 bg-cyan-500/10'
                  : 'border-slate-800 bg-slate-900/65 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  {r.aiRecommended && <Sparkles className="h-3.5 w-3.5 text-cyan-400" />}
                  {r.label}
                </span>
                <span className="font-mono text-cyan-300">
                  {(r.distanceMeters / 1000).toFixed(2)} km · {Math.round(r.durationSeconds / 60)} min
                </span>
              </div>
              <p className="text-[11px] text-slate-300">{r.aiExplanation}</p>
              {r.affectedByClosures && (
                <div className="flex items-center gap-1 text-[11px] text-rose-300">
                  <AlertTriangle className="h-3 w-3" /> Hazard overlap: {r.nearbyHazards.join(', ')}
                </div>
              )}
              {active && r.steps.length > 0 && (
                <div className="pt-2 mt-2 border-t border-slate-800 max-h-36 overflow-y-auto space-y-1">
                  {r.steps.slice(0, 8).map((s, idx) => (
                    <div key={idx} className="text-[11px] text-slate-400 flex justify-between gap-2">
                      <span className="truncate">{idx + 1}. {s.instruction}</span>
                      <span className="font-mono shrink-0">{s.distanceMeters}m</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface TrafficPanelProps {
  corridors: TrafficCorridor[];
  forecast: TrafficForecast | null;
  mlStatus: 'predicted' | 'unavailable';
  disclaimer: string;
  onRefresh: (hour?: number, multiplier?: number) => void;
}

export const TrafficPanel: React.FC<TrafficPanelProps> = ({
  corridors,
  forecast,
  mlStatus,
  disclaimer,
  onRefresh,
}) => {
  const [hour, setHour] = useState<number>(new Date().getHours());
  const [multiplier, setMultiplier] = useState<number>(1.0);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <StatusBadge status="simulated" label="SIMULATED TRAFFIC" />
        <StatusBadge status={mlStatus === 'predicted' ? 'predicted' : 'unavailable'} label={`ML ${mlStatus.toUpperCase()}`} />
      </div>

      <p className="text-[11px] text-slate-400 leading-relaxed rounded-xl bg-slate-900/70 border border-slate-800 p-2.5">
        {disclaimer || 'Simulated BPR traffic model over real Greater Noida road corridors.'}
      </p>

      {/* Interactive Time & Demand Controls */}
      <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 space-y-3">
        <div>
          <div className="flex justify-between mb-1">
            <span className="text-slate-300">Time of Day</span>
            <span className="font-mono text-cyan-300">{String(hour).padStart(2, '0')}:00</span>
          </div>
          <input
            type="range"
            min={0}
            max={23}
            value={hour}
            onChange={(e) => {
              const h = Number(e.target.value);
              setHour(h);
              onRefresh(h, multiplier);
            }}
            className="w-full accent-cyan-400"
          />
        </div>
        <div>
          <div className="flex justify-between mb-1">
            <span className="text-slate-300">Demand Multiplier</span>
            <span className="font-mono text-amber-300">{multiplier.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.2}
            step={0.1}
            value={multiplier}
            onChange={(e) => {
              const m = Number(e.target.value);
              setMultiplier(m);
              onRefresh(hour, m);
            }}
            className="w-full accent-amber-400"
          />
        </div>
      </div>

      {/* Corridor Breakdown */}
      <div className="space-y-2">
        <div className="font-mono text-[10px] uppercase text-slate-400">Monitored Arterial Corridors</div>
        {corridors.map((c) => {
          const pct = Math.round(c.congestionIndex * 100);
          return (
            <div key={c.id} className="rounded-xl bg-slate-900/70 border border-slate-800 p-2.5 space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="font-medium text-slate-200 truncate">{c.name}</span>
                <span className="font-mono text-cyan-300 shrink-0">{c.estimatedSpeedKmh} km/h</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full ${
                    pct >= 70 ? 'bg-rose-500' : pct >= 48 ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>Load: {pct}% ({c.simulatedVolumeHr} veh/hr)</span>
                <span>{c.highwayClass}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Scikit-learn ML Forecast */}
      {forecast && (
        <div className="rounded-xl bg-violet-950/25 border border-violet-500/30 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-medium text-violet-200">
              <Activity className="h-3.5 w-3.5 text-violet-400" />
              ML 12h Congestion Forecast
            </span>
            <span className="font-mono text-[10px] text-violet-300">R² {forecast.validationR2}</span>
          </div>
          <div className="grid grid-cols-6 gap-1 pt-1">
            {forecast.horizon12h.slice(0, 12).map((h) => (
              <div key={h.hour} className="flex flex-col items-center gap-1">
                <div className="h-14 w-full bg-slate-900 rounded flex items-end overflow-hidden">
                  <div
                    className={`w-full ${
                      h.level === 'heavy' ? 'bg-rose-500' : h.level === 'moderate' ? 'bg-amber-400' : 'bg-cyan-400'
                    }`}
                    style={{ height: `${Math.round(h.congestionIndex * 100)}%` }}
                  />
                </div>
                <span className="font-mono text-[9px] text-slate-400">{h.hour.slice(0, 2)}</span>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-300 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-violet-400 shrink-0" />
            Peak predicted at <span className="font-mono text-white">{forecast.peakExpected.hour}</span> (
            {Math.round(forecast.peakExpected.congestionIndex * 100)}% load)
          </div>
        </div>
      )}
    </div>
  );
};
