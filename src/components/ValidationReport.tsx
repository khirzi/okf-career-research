import { AlertCircle, AlertTriangle, ChevronDown, ChevronRight, Info } from 'lucide-react';
import type { OkfBundle, OkfDocument, Severity, ValidationIssue } from '../okf/types';

export type ReportScope = 'document' | 'bundle';

interface ValidationReportProps {
  doc: OkfDocument;
  bundle: OkfBundle;
  open: boolean;
  scope: ReportScope;
  onToggleOpen: () => void;
  onScopeChange: (scope: ReportScope) => void;
  onNavigate: (path: string) => void;
}

function severityOrder(severity: Severity): number {
  if (severity === 'error') return 0;
  if (severity === 'warning') return 1;
  return 2;
}

function IssueRow({
  issue,
  showPath,
  onNavigate,
}: {
  issue: ValidationIssue;
  showPath: boolean;
  onNavigate: (path: string) => void;
}) {
  const Icon =
    issue.severity === 'error'
      ? AlertCircle
      : issue.severity === 'warning'
        ? AlertTriangle
        : Info;

  const toneClass =
    issue.severity === 'error'
      ? 'text-red-700'
      : issue.severity === 'warning'
        ? 'text-amber-800'
        : 'text-slate-600';

  const label =
    issue.severity === 'error'
      ? 'Error'
      : issue.severity === 'warning'
        ? 'Warning'
        : 'Info';

  return (
    <li className="py-2.5 flex items-start gap-2.5 text-sm">
      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${toneClass}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className={`text-xs font-semibold ${toneClass}`}>{label}</span>
          <span className="font-mono text-[11px] text-slate-500">{issue.code}</span>
          {showPath && (
            <>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onNavigate(issue.docPath)}
                className="font-mono text-[11px] text-blue-700 hover:text-blue-900 underline underline-offset-2"
              >
                {issue.docPath}
              </button>
            </>
          )}
        </div>
        <p className="text-slate-800 leading-snug m-0">{issue.message}</p>
        {issue.detail && (
          <p className="font-mono text-xs text-slate-500 m-0 break-all">{issue.detail}</p>
        )}
      </div>
    </li>
  );
}

export function ValidationReport({
  doc,
  bundle,
  open,
  scope,
  onToggleOpen,
  onScopeChange,
  onNavigate,
}: ValidationReportProps) {
  const rawIssues = scope === 'document' ? doc.issues : bundle.allIssues;
  const issues = [...rawIssues].sort((a, b) => {
    const sevDiff = severityOrder(a.severity) - severityOrder(b.severity);
    if (sevDiff !== 0) return sevDiff;
    return a.docPath.localeCompare(b.docPath);
  });

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;

  return (
    <section
      id="validation-report"
      className="mt-6 rounded-lg border border-slate-200 bg-white overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-slate-50/70">
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={open}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 hover:text-blue-700 transition-colors"
        >
          {open ? (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          )}
          <span>OKF v0.3 Validation Report</span>
        </button>

        <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
          <span className={errorCount > 0 ? 'font-semibold text-red-700' : 'text-slate-500'}>
            {errorCount} {errorCount === 1 ? 'error' : 'errors'}
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className={warningCount > 0 ? 'font-semibold text-amber-800' : 'text-slate-500'}>
            {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="text-slate-500">{infoCount} info</span>
        </div>
      </div>

      {open && (
        <div className="px-5 py-4 border-t border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-slate-100"
              role="group"
              aria-label="Validation report scope"
            >
              <button
                type="button"
                onClick={() => onScopeChange('document')}
                aria-pressed={scope === 'document'}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  scope === 'document'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                This Document
              </button>
              <button
                type="button"
                onClick={() => onScopeChange('bundle')}
                aria-pressed={scope === 'bundle'}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  scope === 'bundle'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Whole Bundle
              </button>
            </div>

            <div className="text-xs text-slate-500 font-mono">
              {scope === 'document'
                ? doc.path
                : `${bundle.summary.totalDocuments} files scanned`}
            </div>
          </div>

          {issues.length === 0 ? (
            <p className="text-sm text-emerald-700 font-medium m-0 py-2">
              No errors, warnings, or notices reported for this {scope === 'document' ? 'document' : 'bundle'}.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {issues.map((issue) => (
                <IssueRow
                  key={issue.id}
                  issue={issue}
                  showPath={scope === 'bundle'}
                  onNavigate={onNavigate}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
