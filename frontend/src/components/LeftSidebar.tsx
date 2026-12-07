import React from 'react';
import {
  Activity,
  Box,
  Building2,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  Compass,
  Cpu,
  FileWarning,
  History,
  LayoutDashboard,
  Navigation,
  Settings,
  Siren,
} from 'lucide-react';
import type { NavSection } from '../types/geospatial';

interface LeftSidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  expanded: boolean;
  onToggleExpand: () => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
}

const ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'navigation', label: 'Navigation', icon: Navigation },
  { id: 'traffic', label: 'Live Traffic', icon: Activity },
  { id: 'digital_twin', label: 'Digital Twin', icon: Box },
  { id: 'infrastructure', label: 'Infrastructure', icon: Building2 },
  { id: 'environment', label: 'Environment', icon: CloudSun },
  { id: 'emergency', label: 'Emergency Intelligence', icon: Siren },
  { id: 'simulations', label: 'Simulations', icon: Cpu },
  { id: 'historical', label: 'Historical Analysis', icon: History },
  { id: 'reports', label: 'Reports', icon: FileWarning },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  active,
  onSelect,
  expanded,
  onToggleExpand,
}) => {
  return (
    <aside
      className={`h-full border-r border-cyan-500/15 bg-[#050a16]/95 backdrop-blur-xl flex flex-col justify-between transition-all duration-200 z-30 shrink-0 ${
        expanded ? 'w-56' : 'w-14'
      }`}
    >
      <div className="py-2 px-1.5 space-y-0.5 overflow-y-auto">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              title={item.label}
              className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                isActive
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/35 shadow-[0_0_12px_rgba(34,211,238,0.12)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/55 border border-transparent'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
              {expanded && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </div>

      <div className="p-2 border-t border-slate-800/80">
        <button
          onClick={onToggleExpand}
          className="w-full flex items-center justify-center gap-2 rounded-lg py-1.5 text-xs text-slate-400 hover:text-cyan-300 hover:bg-slate-800/60 transition"
          title={expanded ? 'Collapse Sidebar' : 'Expand Sidebar'}
        >
          {expanded ? (
            <>
              <ChevronLeft className="h-4 w-4" />
              <span>Collapse</span>
            </>
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
        </button>
      </div>
    </aside>
  );
};
