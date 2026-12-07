import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bot,
  Compass,
  Loader2,
  MapPin,
  Search,
  Settings,
  UserCircle2,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type { AuthUser, GeoPlace } from '../types/geospatial';
import { StatusBadge } from './StatusBadge';

interface TopNavProps {
  currentCity: string;
  center: { lat: number; lon: number };
  onSelectSearchResult: (place: GeoPlace) => void;
  onQuickCitySelect: (city: { name: string; lat: number; lon: number }) => void;
  aiOpen: boolean;
  onToggleAi: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onOpenSettings: () => void;
  notifications: Array<{ id: string; title: string; detail: string; time: string }>;
}

const QUICK_CITIES = [
  { name: 'Greater Noida, IN', lat: 28.4744, lon: 77.504 },
  { name: 'New Delhi, IN', lat: 28.6139, lon: 77.209 },
  { name: 'Bengaluru, IN', lat: 12.9716, lon: 77.5946 },
  { name: 'Mumbai, IN', lat: 19.076, lon: 72.8777 },
  { name: 'Tokyo, JP', lat: 35.6762, lon: 139.6503 },
  { name: 'London, UK', lat: 51.5072, lon: -0.1276 },
];

export const TopNav: React.FC<TopNavProps> = ({
  currentCity,
  center,
  onSelectSearchResult,
  onQuickCitySelect,
  aiOpen,
  onToggleAi,
  user,
  onOpenAuth,
  onOpenSettings,
  notifications,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [cityMenuOpen, setCityMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [recentHistory, setRecentHistory] = useState<Array<{ query: string; selected_name: string | null; lat: number | null; lon: number | null }>>([]);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.searchLocations(trimmed, center.lat, center.lon, 6);
        setResults(res.results);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 380);

    return () => clearTimeout(timer);
  }, [query, center.lat, center.lon]);

  const handleFocus = async () => {
    setDropdownOpen(true);
    try {
      const h = await api.locationHistory();
      setRecentHistory(h.history.slice(0, 4));
    } catch {
      // Ignore history fetch errors
    }
  };

  return (
    <header className="h-14 w-full border-b border-cyan-500/15 bg-[#050a16]/95 backdrop-blur-xl px-4 flex items-center justify-between gap-3 z-40 shrink-0">
      {/* Brand Logo */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-cyan-400/25 to-blue-600/30 border border-cyan-400/40 flex items-center justify-center shadow-[0_0_16px_rgba(34,211,238,0.2)]">
          <Compass className="h-4.5 w-4.5 text-cyan-300" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-wide text-white flex items-center gap-1.5">
            AI VIRTUAL TWIN
            <span className="hidden md:inline-block rounded bg-cyan-500/15 border border-cyan-400/30 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300">
              GEO-OS
            </span>
          </div>
          <div className="hidden sm:block text-[10px] font-mono text-slate-400">
            3D DIGITAL EARTH & URBAN INTELLIGENCE
          </div>
        </div>
      </div>

      {/* Global Location Search */}
      <div ref={searchBoxRef} className="relative flex-1 max-w-xl">
        <div className="flex items-center rounded-xl border border-slate-700/70 bg-slate-900/80 px-3 py-1.5 focus-within:border-cyan-400/60 transition">
          {loading ? (
            <Loader2 className="h-4 w-4 text-cyan-400 animate-spin shrink-0" />
          ) : (
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
          )}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={handleFocus}
            placeholder="Search cities, streets, universities, hospitals, airports..."
            className="w-full bg-transparent px-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
          />
          {query && (
            <button onClick={() => setQuery('')} className="text-slate-400 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {dropdownOpen && (results.length > 0 || recentHistory.length > 0) && (
          <div className="absolute left-0 right-0 mt-1.5 hud-panel rounded-xl overflow-hidden z-50 max-h-80 overflow-y-auto">
            {results.length > 0 ? (
              <div className="divide-y divide-slate-800/80">
                {results.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => {
                      onSelectSearchResult(r);
                      setDropdownOpen(false);
                      setQuery(r.name);
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-cyan-500/10 transition flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100 truncate">{r.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">{r.address}</div>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <StatusBadge status={r.dataStatus} />
                      <span className="font-mono text-[10px] text-slate-500">{r.category}</span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-2">
                <div className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  Recent Searches
                </div>
                {recentHistory.map((h, i) => (
                  <button
                    key={i}
                    onClick={() => setQuery(h.query)}
                    className="w-full text-left px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800/70 rounded-lg"
                  >
                    {h.selected_name || h.query}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Action Cluster */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Current Location Indicator & Quick Switcher */}
        <div className="relative">
          <button
            onClick={() => setCityMenuOpen((v) => !v)}
            className="hidden lg:flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-900/75 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400/50 transition"
          >
            <MapPin className="h-3.5 w-3.5 text-cyan-400" />
            <span className="max-w-[140px] truncate">{currentCity}</span>
          </button>
          {cityMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-52 hud-panel rounded-xl p-1.5 z-50">
              <div className="px-2 py-1 font-mono text-[10px] text-slate-400 uppercase">
                Teleport Digital Twin
              </div>
              {QUICK_CITIES.map((c) => (
                <button
                  key={c.name}
                  onClick={() => {
                    onQuickCitySelect(c);
                    setCityMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-cyan-500/15 hover:text-cyan-200 transition"
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* AI Assistant Activation */}
        <button
          onClick={onToggleAi}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
            aiOpen
              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.25)]'
              : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20'
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">AI Assistant</span>
        </button>

        {/* Notifications */}
        <div className="relative">
          <button
            onClick={() => setNotifOpen((v) => !v)}
            className="relative p-2 rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 hover:text-cyan-300 transition"
            title="Alerts & Stream"
          >
            <Bell className="h-4 w-4" />
            {notifications.length > 0 && (
              <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-cyan-400" />
            )}
          </button>
          {notifOpen && (
            <div className="absolute right-0 mt-1.5 w-72 hud-panel rounded-xl p-3 z-50 space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
                Telemetry Notifications
              </div>
              {notifications.length === 0 ? (
                <div className="text-xs text-slate-400">No active system alerts.</div>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {notifications.map((n) => (
                    <div key={n.id} className="rounded-lg bg-slate-900/80 border border-slate-800 p-2 text-xs">
                      <div className="font-medium text-slate-200">{n.title}</div>
                      <div className="text-[11px] text-slate-400">{n.detail}</div>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">{n.time}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* User Profile */}
        <button
          onClick={onOpenAuth}
          className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-400/40 transition"
        >
          <UserCircle2 className="h-4 w-4 text-cyan-400" />
          <span className="hidden md:inline max-w-[110px] truncate">
            {user ? user.fullName.split(' ')[0] : 'Sign In'}
          </span>
        </button>

        {/* Settings */}
        <button
          onClick={onOpenSettings}
          title="Settings"
          className="p-2 rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 hover:text-cyan-300 transition"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
