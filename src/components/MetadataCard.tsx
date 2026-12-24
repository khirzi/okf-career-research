import { AlertTriangle, ArrowRight, ExternalLink, Link2 } from 'lucide-react';
import { FreshnessLabel, TrustTierBadge } from './Badges';
import type { OkfDocument, UsageWindow } from '../okf/types';
import { formatUtcDate } from '../okf/utils';

interface MetadataCardProps {
  doc: OkfDocument;
  onNavigate: (path: string) => void;
}

function formatUsageWindow(uw: UsageWindow): string {
  const fromStr = uw.fromParsed ? formatUtcDate(uw.fromParsed) : uw.from ?? 'unspecified';
  const toStr = uw.toParsed ? formatUtcDate(uw.toParsed) : uw.to ?? 'present';
  return `${fromStr} to ${toStr}`;
}

function StatusDisplay({ doc }: { doc: OkfDocument }) {
  if (doc.statusCanonical === 'stable') {
    return (
      <span className="text-sm text-slate-900 font-medium">
        stable
        {doc.statusIsDefault && (
          <span className="ml-1.5 text-xs text-slate-500 font-normal">(default)</span>
        )}
      </span>
    );
  }
  if (doc.statusCanonical === 'draft') {
    return <span className="text-sm text-amber-800 font-medium">draft</span>;
  }
  if (doc.statusCanonical === 'deprecated') {
    return <span className="text-sm text-red-700 font-medium">deprecated</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-amber-800 font-medium">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{doc.status}</span>
      <span className="text-xs font-normal text-amber-700">(non-standard)</span>
    </span>
  );
}

export function MetadataCard({ doc, onNavigate }: MetadataCardProps) {
  // Root index displays bundle metadata card
  if (doc.kind === 'root-index') {
    return (
      <section className="rounded-lg border border-slate-200 bg-white p-5 mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
          <div>
            <div className="text-xs font-medium text-slate-500 mb-1">Bundle Format</div>
            <div className="text-sm font-mono text-slate-900">
              {doc.okfVersion ? `OKF v${doc.okfVersion}` : 'Unspecified'}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 mb-1">Bundle Title</div>
            <div className="text-sm font-medium text-slate-900">{doc.title}</div>
          </div>
          {doc.license && (
            <div>
              <div className="text-xs font-medium text-slate-500 mb-1">License</div>
              <div className="text-sm text-slate-900">{doc.license}</div>
            </div>
          )}
          {doc.description && (
            <div className="sm:col-span-2 lg:col-span-3">
              <div className="text-xs font-medium text-slate-500 mb-1">Description</div>
              <div className="text-sm text-slate-700 leading-relaxed">{doc.description}</div>
            </div>
          )}
        </div>
      </section>
    );
  }

  // Log & subdirectory index have no concept frontmatter card unless there are unexpected keys
  if (doc.kind !== 'concept') {
    if (!doc.frontmatter) return null;
    return (
      <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 mb-6 text-sm text-amber-900">
        <div className="font-semibold mb-1">Frontmatter detected on non-concept file</div>
        <p className="text-xs text-amber-800">
          This document is not classified as a concept. Check the Validation Report below for details.
        </p>
      </section>
    );
  }

  const extEntries = Object.entries(doc.extensionKeys);

  return (
    <div className="space-y-4 mb-6">
      {/* Deprecation / superseded_by banner */}
      {doc.statusCanonical === 'deprecated' && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-semibold">Deprecated concept.</span>{' '}
              {doc.supersededBy
                ? doc.supersededBy.exists && doc.supersededBy.resolvedPath
                  ? 'This record has been superseded by another concept.'
                  : `Superseded by "${doc.supersededBy.raw}" (target not found in this bundle).`
                : 'This record is retained for history and no replacement path is specified.'}
            </div>
          </div>
          {doc.supersededBy?.exists && doc.supersededBy.resolvedPath && (
            <button
              type="button"
              onClick={() => onNavigate(doc.supersededBy!.resolvedPath!)}
              className="inline-flex items-center gap-1.5 rounded-md bg-white border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open replacement</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Concept Metadata Card */}
      <section className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200">
        {/* Core Fields */}
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
          <div>
            <div className="text-xs font-medium text-slate-500 mb-1">Type</div>
            <div className="text-sm font-semibold text-slate-900">{doc.type}</div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500 mb-1">Status</div>
            <StatusDisplay doc={doc} />
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500 mb-1">Trust Tier</div>
            <TrustTierBadge tier={doc.trustTier} />
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500 mb-1">Freshness</div>
            <FreshnessLabel freshness={doc.freshness} raw={doc.staleAfterRaw} />
          </div>

          {doc.description && (
            <div className="sm:col-span-2 lg:col-span-4">
              <div className="text-xs font-medium text-slate-500 mb-1">Description</div>
              <p className="text-sm text-slate-700 leading-relaxed m-0">{doc.description}</p>
            </div>
          )}

          {doc.resource && (
            <div className="sm:col-span-2 lg:col-span-4">
              <div className="text-xs font-medium text-slate-500 mb-1">Resource</div>
              {doc.resourceResolvedPath ? (
                <button
                  type="button"
                  onClick={() => onNavigate(doc.resourceResolvedPath!)}
                  className="inline-flex items-center gap-1.5 text-sm font-mono text-blue-700 hover:text-blue-900 underline underline-offset-2"
                >
                  <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{doc.resource}</span>
                </button>
              ) : /^https?:\/\//i.test(doc.resource) ? (
                <a
                  href={doc.resource}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-mono text-blue-700 hover:text-blue-900 underline underline-offset-2 break-all"
                >
                  <span>{doc.resource}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <span className="text-sm font-mono text-slate-800 break-all">{doc.resource}</span>
              )}
            </div>
          )}

          {doc.tags.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-4">
              <div className="text-xs font-medium text-slate-500 mb-1">Tags</div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-700">
                {doc.tags.map((tag, idx) => (
                  <span key={`${tag}-${idx}`} className="inline-flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-700">{tag}</span>
                    {idx < doc.tags.length - 1 && (
                      <span className="text-slate-300" aria-hidden="true">·</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Provenance: generated & verified */}
        {(doc.generated || doc.verifiedEvents.length > 0) && (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
            <div>
              <div className="text-xs font-medium text-slate-500 mb-1.5">Generated</div>
              {doc.generated ? (
                <div className="text-sm text-slate-800 space-y-0.5">
                  <div className="font-mono text-xs text-slate-900">
                    {doc.generated.by ?? 'Unknown actor'}
                  </div>
                  <div className="font-mono text-xs text-slate-500 tabular-nums">
                    {doc.generated.atParsed
                      ? formatUtcDate(doc.generated.atParsed)
                      : doc.generated.at ?? 'No timestamp'}
                  </div>
                </div>
              ) : (
                <div className="text-sm text-slate-500">Not recorded</div>
              )}
            </div>

            <div>
              <div className="text-xs font-medium text-slate-500 mb-1.5">Verified</div>
              {doc.verifiedEvents.length === 0 ? (
                <div className="text-sm text-slate-500">No verification events recorded</div>
              ) : (
                <ul className="space-y-2">
                  {doc.verifiedEvents.map((ev, idx) => (
                    <li key={`${ev.by}-${ev.at}-${idx}`} className="text-sm">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono text-xs font-medium text-slate-900">
                          {ev.by}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span
                          className={`text-xs font-medium ${
                            ev.isCurrent ? 'text-emerald-700' : 'text-amber-800'
                          }`}
                        >
                          {ev.isCurrent ? 'Current' : 'Verified before last change'}
                        </span>
                      </div>
                      <div className="font-mono text-xs text-slate-500 tabular-nums">
                        {formatUtcDate(ev.atParsed)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Sources & usage_window */}
        {(doc.sources.length > 0 || doc.usageWindow) && (
          <div className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-500">
                Sources ({doc.sources.length})
              </div>
              {doc.usageWindow && (
                <div className="text-xs text-slate-600 font-mono tabular-nums">
                  Usage window: {formatUsageWindow(doc.usageWindow)}
                </div>
              )}
            </div>

            {doc.sources.length > 0 && (
              <ul className="divide-y divide-slate-100">
                {doc.sources.map((src, idx) => {
                  const isHttp = src.resource ? /^https?:\/\//i.test(src.resource) : false;
                  return (
                    <li key={`${src.id ?? 'src'}-${idx}`} className="py-2.5 first:pt-0 last:pb-0 text-sm">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        {src.id && (
                          <span className="font-mono text-xs text-blue-700 font-medium">
                            [^{src.id}]
                          </span>
                        )}
                        <span className="font-medium text-slate-900">
                          {src.title ?? src.resource ?? 'Untitled source'}
                        </span>
                        {src.author && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-xs text-slate-600 font-mono">{src.author}</span>
                          </>
                        )}
                      </div>

                      {src.resource && (
                        <div className="mt-0.5 text-xs">
                          {src.resolvedPath ? (
                            <button
                              type="button"
                              onClick={() => onNavigate(src.resolvedPath!)}
                              className="inline-flex items-center gap-1 font-mono text-blue-700 hover:text-blue-900 underline underline-offset-2"
                            >
                              <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{src.resource}</span>
                            </button>
                          ) : isHttp ? (
                            <a
                              href={src.resource}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-blue-700 hover:text-blue-900 underline underline-offset-2 break-all"
                            >
                              <span>{src.resource}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="text-slate-600">{src.resource}</span>
                          )}
                        </div>
                      )}

                      {(src.usageCount !== undefined || src.lastModified || src.usageWindow) && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 font-mono tabular-nums">
                          {src.usageCount !== undefined && (
                            <span>usage_count: {String(src.usageCount)}</span>
                          )}
                          {src.lastModified && (
                            <span>
                              last_modified:{' '}
                              {src.lastModifiedParsed
                                ? formatUtcDate(src.lastModifiedParsed)
                                : src.lastModified}
                            </span>
                          )}
                          {src.usageWindow && (
                            <span>usage_window: {formatUsageWindow(src.usageWindow)}</span>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Preserved Unknown Extension Keys */}
        {extEntries.length > 0 && (
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500 mb-2">Extension Fields</div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
              {extEntries.map(([key, value]) => (
                <div key={key} className="min-w-0">
                  <dt className="font-mono font-medium text-slate-600">{key}</dt>
                  <dd className="font-mono text-slate-800 break-all mt-0.5">
                    {typeof value === 'string' ? value : JSON.stringify(value)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </section>
    </div>
  );
}
