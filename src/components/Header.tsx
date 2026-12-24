import { AlertCircle, AlertTriangle, CheckCircle2, Menu, X } from 'lucide-react';
import type { BundleSummary } from '../okf/types';

interface HeaderProps {
  title: string;
  okfVersion?: string;
  summary: BundleSummary;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onInspectBundleReport: () => void;
  onGoHome: () => void;
}

export function Header({
  title,
  okfVersion,
  summary,
  mobileMenuOpen,
  onToggleMobileMenu,
  onInspectBundleReport,
  onGoHome,
}: HeaderProps) {
  const versionLabel = okfVersion ? `v${okfVersion}` : 'v0.3';

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={onGoHome}
          className="text-left text-base sm:text-lg font-bold tracking-tight text-slate-900 hover:text-blue-700 transition-colors truncate whitespace-nowrap"
        >
          {title} — OKF {versionLabel}
        </button>
      </div>

      <div className="hidden md:flex items-center gap-2 shrink-0 tabular-nums">
        <button
          type="button"
          onClick={onInspectBundleReport}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
            summary.conformant
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              : 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
          }`}
          title="Open bundle-wide OKF v0.3 validation report"
        >
          {summary.conformant ? (
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          {summary.conformant
            ? 'Conformant'
            : `Errors Found (${summary.errorCount})`}
        </button>

        <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap shrink-0">
          {summary.totalConcepts} {summary.totalConcepts === 1 ? 'concept' : 'concepts'}
        </span>

        <button
          type="button"
          onClick={onInspectBundleReport}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
            summary.warningCount > 0
              ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
          title="View warnings in validation report"
        >
          {summary.warningCount > 0 && (
            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
          )}
          {summary.warningCount} {summary.warningCount === 1 ? 'warning' : 'warnings'}
        </button>

        <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-slate-50 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
          {summary.unverifiedCount} unverified
        </span>
      </div>

      {/* Compact mobile status indicator */}
      <button
        type="button"
        onClick={onInspectBundleReport}
        className={`md:hidden inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium border whitespace-nowrap shrink-0 tabular-nums ${
          summary.conformant
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-red-50 text-red-800 border-red-200'
        }`}
      >
        {summary.conformant ? (
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        {summary.conformant ? 'Conformant' : `${summary.errorCount} Errors`}
      </button>
    </header>
  );
}
