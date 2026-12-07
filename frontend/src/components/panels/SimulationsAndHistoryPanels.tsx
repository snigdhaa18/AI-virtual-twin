import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  CloudRain,
  Construction,
  Cpu,
  History,
  Loader2,
  MapPin,
  RouteOff,
  TrendingUp,
} from 'lucide-react';
import { api, API_BASE_URL } from '../../services/api';
import type { AuthUser, CitizenReport, SimulationResult } from '../../types/geospatial';
import { StatusBadge } from '../StatusBadge';

interface SimulationsPanelProps {
  center: { lat: number; lon: number };
  selectedCoord: { lat: number; lon: number };
  pickMode: boolean;
  onTogglePickMode: () => void;
  activeSimulation: SimulationResult | null;
  savedSimulations: SimulationResult[];
  onSimulationCompleted: (sim: SimulationResult) => void;
}

export const SimulationsPanel: React.FC<SimulationsPanelProps> = ({
  center,
  selectedCoord,
  pickMode,
  onTogglePickMode,
  activeSimulation,
  savedSimulations,
  onSimulationCompleted,
}) => {
  const [scenario, setScenario] = useState<
    'road_closure' | 'traffic_increase' | 'heavy_rainfall' | 'infrastructure_development'
  >('road_closure');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Scenario 1: Road Closure
  const [closureLabel, setClosureLabel] = useState('Pari Chowk Arterial Segment');
  const [destLat, setDestLat] = useState(28.3669); // Galgotias University default corridor
  const [destLon, setDestLon] = useState(77.5409);

  // Scenario 2: Traffic Increase
  const [increasePct, setIncreasePct] = useState(60);

  // Scenario 3: Heavy Rainfall
  const [rainfallMm, setRainfallMm] = useState(95);

  // Scenario 4: Proposed Infrastructure
  const [propName, setPropName] = useState('Proposed Knowledge Park Flyover');
  const [propType, setPropType] = useState<
    'proposed_road' | 'proposed_metro_station' | 'proposed_substation' | 'proposed_hospital'
  >('proposed_road');

  const run = async () => {
    setError(null);
    setLoading(true);
    try {
      let payload: Record<string, unknown>;
      if (scenario === 'road_closure') {
        payload = {
          scenarioType: 'road_closure',
          closureLabel,
          closurePoint: selectedCoord,
          origin: { lat: 28.4785, lon: 77.513 },
          destination: { lat: destLat, lon: destLon },
        };
      } else if (scenario === 'traffic_increase') {
        payload = {
          scenarioType: 'traffic_increase',
          increasePct,
          hourOfDay: new Date().getHours(),
        };
      } else if (scenario === 'heavy_rainfall') {
        payload = {
          scenarioType: 'heavy_rainfall',
          rainfallMmPerHour: rainfallMm,
          centerLat: center.lat,
          centerLon: center.lon,
        };
      } else {
        const coords: [number, number][] =
          propType === 'proposed_road'
            ? [
                [selectedCoord.lon - 0.008, selectedCoord.lat - 0.004],
                [selectedCoord.lon, selectedCoord.lat],
                [selectedCoord.lon + 0.009, selectedCoord.lat + 0.005],
              ]
            : [[selectedCoord.lon, selectedCoord.lat]];
        payload = {
          scenarioType: 'infrastructure_development',
          name: propName,
          assetType: propType,
          coordinates: coords,
        };
      }

      const res = await api.runSimulation(payload);
      onSimulationCompleted(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <StatusBadge status="simulated" label="SIMULATION ENGINE" />
        <button
          onClick={onTogglePickMode}
          className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono transition ${
            pickMode
              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
              : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400'
          }`}
        >
          {pickMode ? 'Picking on Globe...' : 'Pick Coord on Map'}
        </button>
      </div>

      {/* Scenario Selector */}
      <div className="grid grid-cols-2 gap-1.5">
        {[
          { id: 'road_closure', label: 'Road Closure', icon: RouteOff },
          { id: 'traffic_increase', label: 'Traffic Surge', icon: TrendingUp },
          { id: 'heavy_rainfall', label: 'Heavy Rainfall', icon: CloudRain },
          { id: 'infrastructure_development', label: 'Proposed Infra', icon: Construction },
        ].map((s) => {
          const Icon = s.icon;
          const active = scenario === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setScenario(s.id as typeof scenario)}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left transition ${
                active
                  ? 'border-cyan-400/55 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* Parameter Form */}
      <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2.5">
        <div className="font-mono text-[10px] text-slate-400">
          TARGET COORD: <span className="text-cyan-300">{selectedCoord.lat.toFixed(4)}, {selectedCoord.lon.toFixed(4)}</span>
        </div>

        {scenario === 'road_closure' && (
          <>
            <input
              value={closureLabel}
              onChange={(e) => setClosureLabel(e.target.value)}
              placeholder="Closure Label"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                step="0.0001"
                value={destLat}
                onChange={(e) => setDestLat(Number(e.target.value))}
                placeholder="Corridor End Lat"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-white font-mono"
              />
              <input
                type="number"
                step="0.0001"
                value={destLon}
                onChange={(e) => setDestLon(Number(e.target.value))}
                placeholder="Corridor End Lon"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-white font-mono"
              />
            </div>
            <p className="text-[11px] text-slate-400">
              Computes baseline OSRM route vs detour bypassing the simulated closure.
            </p>
          </>
        )}

        {scenario === 'traffic_increase' && (
          <div>
            <div className="flex justify-between mb-1">
              <span>Simulated Volume Increase</span>
              <span className="font-mono text-amber-300">+{increasePct}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={200}
              step={10}
              value={increasePct}
              onChange={(e) => setIncreasePct(Number(e.target.value))}
              className="w-full accent-amber-400"
            />
          </div>
        )}

        {scenario === 'heavy_rainfall' && (
          <div>
            <div className="flex justify-between mb-1">
              <span>Simulated Rainfall Intensity</span>
              <span className="font-mono text-blue-300">{rainfallMm} mm/hr</span>
            </div>
            <input
              type="range"
              min={20}
              max={200}
              step={5}
              value={rainfallMm}
              onChange={(e) => setRainfallMm(Number(e.target.value))}
              className="w-full accent-blue-400"
            />
          </div>
        )}

        {scenario === 'infrastructure_development' && (
          <>
            <input
              value={propName}
              onChange={(e) => setPropName(e.target.value)}
              placeholder="Proposed Project Name"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            />
            <select
              value={propType}
              onChange={(e) => setPropType(e.target.value as typeof propType)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            >
              <option value="proposed_road">Proposed Road / Flyover</option>
              <option value="proposed_metro_station">Proposed Metro Station</option>
              <option value="proposed_substation">Proposed Power Substation</option>
              <option value="proposed_hospital">Proposed Hospital</option>
            </select>
          </>
        )}

        <button
          onClick={run}
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-500/20 border border-amber-400/50 py-2 font-semibold text-amber-100 hover:bg-amber-500/30 transition disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cpu className="h-4 w-4" />}
          Run Simulation Scenario
        </button>
      </div>

      {error && <div className="text-rose-400">{error}</div>}

      {/* Comparison Output */}
      {activeSimulation && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-950/15 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-amber-200">{activeSimulation.name}</span>
            <StatusBadge status="simulated" label="ESTIMATE" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-slate-950/80 p-2">
              <div className="font-mono text-[10px] text-slate-400 uppercase mb-1">Existing Baseline</div>
              {Object.entries(activeSimulation.baselineMetrics).map(([k, v]) => (
                <div key={k} className="flex justify-between text-[11px]">
                  <span className="text-slate-400 truncate">{k}</span>
                  <span className="font-mono text-slate-200">{String(v ?? '--')}</span>
                </div>
              ))}
            </div>
            <div className="rounded-lg bg-slate-950/80 p-2 border border-amber-500/25">
              <div className="font-mono text-[10px] text-amber-300 uppercase mb-1">Simulated Impact</div>
              {Object.entries(activeSimulation.simulatedMetrics).map(([k, v]) => (
                <div key={k} className="flex justify-between text-[11px]">
                  <span className="text-slate-400 truncate">{k}</span>
                  <span className="font-mono text-amber-200">{String(v ?? '--')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {savedSimulations.length > 0 && (
        <div className="space-y-1">
          <div className="font-mono text-[10px] uppercase text-slate-400">Saved Simulation Runs</div>
          {savedSimulations.slice(0, 4).map((s) => (
            <button
              key={s.id}
              onClick={() => onSimulationCompleted(s)}
              className="w-full text-left rounded-lg bg-slate-900/60 border border-slate-800 px-2.5 py-1.5 hover:border-amber-400/40 flex justify-between"
            >
              <span className="text-slate-200 truncate">{s.name}</span>
              <span className="font-mono text-[10px] text-amber-300">{s.scenarioType}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const HistoricalPanel: React.FC<{
  city: string;
  center: { lat: number; lon: number };
}> = ({ city, center }) => {
  const [year, setYear] = useState(2024);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.historical>> | null>(null);

  const loadYear = async (y: number) => {
    setYear(y);
    setLoading(true);
    try {
      const res = await api.historical(city.split(',')[0], y, center.lat, center.lon);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    loadYear(year);
  }, [center.lat, center.lon]);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <StatusBadge status="historical" />
        <span className="font-mono text-cyan-300">June {year} Climate & Growth</span>
      </div>

      <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
        <div className="flex justify-between">
          <span className="text-slate-300 flex items-center gap-1.5">
            <History className="h-3.5 w-3.5 text-indigo-400" /> Reference Year
          </span>
          <span className="font-mono text-white font-semibold">{year}</span>
        </div>
        <input
          type="range"
          min={2012}
          max={2025}
          value={year}
          onChange={(e) => loadYear(Number(e.target.value))}
          className="w-full accent-indigo-400"
        />
        <div className="flex justify-between font-mono text-[10px] text-slate-500">
          <span>2012</span>
          <span>2019</span>
          <span>2025</span>
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-indigo-300 font-mono text-[11px]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading Open-Meteo archive...
        </div>
      )}

      {data && (
        <>
          <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
            <div className="font-mono text-[10px] uppercase text-slate-400">
              Historical Weather Archive (June {data.selectedYear})
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-950 p-2">
                <div className="text-[10px] text-slate-400">Avg Temp</div>
                <div className="font-mono text-white font-semibold">
                  {data.environmentalArchive.summary.avgTempC ?? '--'}°C
                </div>
              </div>
              <div className="rounded-lg bg-slate-950 p-2">
                <div className="text-[10px] text-slate-400">Max Temp</div>
                <div className="font-mono text-amber-300 font-semibold">
                  {data.environmentalArchive.summary.maxTempC ?? '--'}°C
                </div>
              </div>
              <div className="rounded-lg bg-slate-950 p-2">
                <div className="text-[10px] text-slate-400">Rainfall</div>
                <div className="font-mono text-blue-300 font-semibold">
                  {data.environmentalArchive.summary.totalRainfallMm} mm
                </div>
              </div>
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              Source: {data.environmentalArchive.dataSource}
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-mono text-[10px] uppercase text-slate-400">
              Documented Urban & Infrastructure Milestones
            </div>
            {data.milestones.map((m) => (
              <div key={m.id} className="rounded-xl bg-slate-900/70 border border-slate-800 p-2.5 space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-white">{m.title}</span>
                  <span className="font-mono text-indigo-300">{m.record_year}</span>
                </div>
                <p className="text-[11px] text-slate-300">{m.summary}</p>
                <div className="text-[10px] font-mono text-slate-500">{m.data_source}</div>
              </div>
            ))}
          </div>

          <div className="text-[11px] text-slate-400 rounded-lg bg-slate-900/60 border border-slate-800 p-2">
            {data.imageryNotice}
          </div>
        </>
      )}
    </div>
  );
};

export const ReportsPanel: React.FC<{
  reports: CitizenReport[];
  user: AuthUser | null;
  selectedCoord: { lat: number; lon: number };
  pickMode: boolean;
  onTogglePickMode: () => void;
  onRefreshReports: () => void;
  onOpenAuth: () => void;
}> = ({ reports, user, selectedCoord, pickMode, onTogglePickMode, onRefreshReports, onOpenAuth }) => {
  const [category, setCategory] = useState('pothole');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('category', category);
      fd.append('title', title);
      fd.append('description', description);
      fd.append('lat', String(selectedCoord.lat));
      fd.append('lon', String(selectedCoord.lon));
      if (photo) fd.append('photo', photo);
      await api.submitReport(fd);
      setTitle('');
      setDescription('');
      setPhoto(null);
      setFeedback('Report submitted for verification.');
      onRefreshReports();
    } catch (err) {
      setFeedback((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const verify = async (id: string, status: string) => {
    try {
      await api.updateReportStatus(id, status);
      onRefreshReports();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase text-cyan-400">Citizen Civic Reporting</span>
        <button
          onClick={onTogglePickMode}
          className={`rounded-lg border px-2 py-1 text-[10px] font-mono ${
            pickMode ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-700 text-slate-300'
          }`}
        >
          {pickMode ? 'Click Globe...' : 'Pick Location'}
        </button>
      </div>

      {!user ? (
        <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
          <p className="text-slate-300">Sign in as Citizen or Admin to submit geo-tagged civic reports.</p>
          <button
            onClick={onOpenAuth}
            className="w-full rounded-lg bg-cyan-500/20 border border-cyan-400/50 py-1.5 text-cyan-200 font-medium"
          >
            Sign In / Demo Citizen
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
          <div className="font-mono text-[10px] text-slate-400 flex items-center gap-1">
            <MapPin className="h-3 w-3 text-cyan-400" />
            {selectedCoord.lat.toFixed(4)}, {selectedCoord.lon.toFixed(4)}
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
          >
            <option value="pothole">Pothole</option>
            <option value="accident">Accident</option>
            <option value="road_closure">Road Closure</option>
            <option value="waterlogging">Waterlogging</option>
            <option value="construction">Construction</option>
            <option value="damaged_infrastructure">Damaged Infrastructure</option>
            <option value="other">Other</option>
          </select>
          <input
            required
            placeholder="Issue Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
          />
          <textarea
            required
            rows={2}
            placeholder="Describe the geographical issue..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
          />
          <label className="flex items-center gap-2 rounded-lg border border-dashed border-slate-700 px-2.5 py-1.5 cursor-pointer text-slate-400 hover:border-cyan-400/50">
            <Camera className="h-3.5 w-3.5 text-cyan-400" />
            <span className="truncate">{photo ? photo.name : 'Attach photo (optional)'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setPhoto(e.target.files?.[0] || null)}
            />
          </label>
          <button
            disabled={submitting}
            className="w-full rounded-lg bg-cyan-500/25 border border-cyan-400/50 py-1.5 font-semibold text-cyan-100"
          >
            {submitting ? 'Submitting...' : 'Submit Report'}
          </button>
          {feedback && <div className="text-cyan-300 text-[11px]">{feedback}</div>}
        </form>
      )}

      {/* Report List & Admin Verification */}
      <div className="space-y-2">
        <div className="font-mono text-[10px] uppercase text-slate-400">
          Submitted Reports ({reports.length})
        </div>
        {reports.length === 0 ? (
          <div className="text-slate-500">No citizen reports filed yet.</div>
        ) : (
          reports.map((r) => (
            <div key={r.id} className="rounded-xl bg-slate-900/75 border border-slate-800 p-2.5 space-y-1.5">
              <div className="flex justify-between items-start gap-2">
                <span className="font-medium text-white">{r.title}</span>
                <span
                  className={`font-mono text-[9px] uppercase px-1.5 py-0.5 rounded border ${
                    r.status === 'verified'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : r.status === 'rejected'
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                        : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {r.status}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{r.description}</p>
              {r.photo_url && (
                <img
                  src={`${API_BASE_URL}${r.photo_url}`}
                  alt={r.title}
                  className="w-full h-24 object-cover rounded-lg border border-slate-800"
                />
              )}
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>{r.category}</span>
                <span>{r.lat.toFixed(4)}, {r.lon.toFixed(4)}</span>
              </div>
              {user?.role === 'admin' && (
                <div className="flex gap-1.5 pt-1">
                  <button
                    onClick={() => verify(r.id, 'verified')}
                    className="flex-1 flex items-center justify-center gap-1 rounded bg-emerald-500/20 border border-emerald-500/35 py-1 text-[10px] text-emerald-200"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Verify
                  </button>
                  <button
                    onClick={() => verify(r.id, 'resolved')}
                    className="flex-1 rounded bg-cyan-500/20 border border-cyan-500/35 py-1 text-[10px] text-cyan-200"
                  >
                    Resolve
                  </button>
                  <button
                    onClick={() => verify(r.id, 'rejected')}
                    className="flex-1 rounded bg-rose-500/20 border border-rose-500/35 py-1 text-[10px] text-rose-200"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
