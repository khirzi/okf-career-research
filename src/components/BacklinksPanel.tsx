import { ArrowLeft } from 'lucide-react';
import type { BacklinkEntry } from '../okf/types';

interface BacklinksPanelProps {
  backlinks: BacklinkEntry[];
  onNavigate: (path: string) => void;
}

export function BacklinksPanel({ backlinks, onNavigate }: BacklinksPanelProps) {
  return (
    <section className="mt-6 rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-semibold text-slate-900 mb-3">
        Referenced by ({backlinks.length})
      </h2>

      {backlinks.length === 0 ? (
        <p className="text-sm text-slate-500 m-0">
          No other documents in this bundle currently link to or cite this file.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {backlinks.map((entry) => (
            <li
              key={`${entry.fromPath}-${entry.relation}`}
              className="py-2 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2"
            >
              <button
                type="button"
                onClick={() => onNavigate(entry.fromPath)}
                className="inline-flex items-center gap-2 text-sm font-medium text-blue-700 hover:text-blue-900 text-left"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
                <span>{entry.fromTitle}</span>
              </button>

              <div className="flex items-center gap-2 text-xs text-slate-500">
                {entry.fromType && <span>{entry.fromType}</span>}
                {entry.fromType && <span aria-hidden="true">·</span>}
                <span>via {entry.relation}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{entry.fromPath}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
