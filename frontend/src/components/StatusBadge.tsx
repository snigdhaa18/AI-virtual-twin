import type { DataStatus } from '../types/geospatial';

const STYLES: Record<DataStatus, string> = {
  live: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  cached: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
  historical: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
  predicted: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
  simulated: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  unavailable: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
};

const LABELS: Record<DataStatus, string> = {
  live: 'LIVE',
  cached: 'CACHED',
  historical: 'HISTORICAL',
  predicted: 'ML PREDICTED',
  simulated: 'SIMULATED',
  unavailable: 'UNAVAILABLE',
};

export function StatusBadge({ status, label }: { status: DataStatus; label?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium tracking-wider uppercase ${STYLES[status]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === 'live'
            ? 'bg-emerald-400 animate-pulse'
            : status === 'simulated'
              ? 'bg-amber-400'
              : status === 'predicted'
                ? 'bg-violet-400'
                : status === 'unavailable'
                  ? 'bg-rose-400'
                  : 'bg-cyan-400'
        }`}
      />
      {label || LABELS[status]}
    </span>
  );
}
