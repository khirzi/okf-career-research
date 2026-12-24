import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
} from 'lucide-react';
import type { DocHealth, FreshnessState, TrustTier } from '../okf/types';

export function HealthBadge({ health }: { health: DocHealth }) {
  if (health === 'Error') {
    return (
      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-red-50 text-red-700 border border-red-200 whitespace-nowrap shrink-0">
        <AlertCircle className="w-3 h-3" aria-hidden="true" />
        Error
      </span>
    );
  }
  if (health === 'Warn') {
    return (
      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        Warn
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
      OK
    </span>
  );
}

export function TrustTierBadge({ tier, compact = false }: { tier: TrustTier; compact?: boolean }) {
  if (tier === 'human-reviewed') {
    return (
      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap shrink-0">
        {!compact && <ShieldCheck className="w-3 h-3" aria-hidden="true" />}
        human-reviewed
      </span>
    );
  }
  if (tier === 'machine-confirmed') {
    return (
      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap shrink-0">
        {!compact && <ShieldAlert className="w-3 h-3" aria-hidden="true" />}
        machine-confirmed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
      {!compact && <ShieldQuestion className="w-3 h-3" aria-hidden="true" />}
      unverified
    </span>
  );
}

export function FreshnessLabel({ freshness, raw }: { freshness: FreshnessState; raw?: string }) {
  if (freshness === 'fresh') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-emerald-700 font-medium">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Fresh</span>
        {raw && <span className="font-mono text-xs text-slate-500 font-normal">until {raw}</span>}
      </span>
    );
  }
  if (freshness === 'stale') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-amber-800 font-medium">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Stale</span>
        {raw && <span className="font-mono text-xs text-amber-700 font-normal">since {raw}</span>}
      </span>
    );
  }
  if (freshness === 'malformed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-red-700 font-medium">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Malformed</span>
        {raw && <span className="font-mono text-xs text-red-600 font-normal">({raw})</span>}
      </span>
    );
  }
  return <span className="text-sm text-slate-500">No expiry</span>;
}
