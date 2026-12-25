import { BookOpen, FileText, Folder, History, Search, X } from 'lucide-react';
import { HealthBadge, TrustTierBadge } from './Badges';
import type { OkfBundle, OkfDocument } from '../okf/types';

export type StatusFilter = 'all' | 'stable' | 'draft' | 'deprecated';

interface SidebarProps {
  bundle: OkfBundle;
  selectedPath: string;
  searchQuery: string;
  statusFilter: StatusFilter;
  onSelectDoc: (path: string) => void;
  onSearchChange: (q: string) => void;
  onStatusFilterChange: (filter: StatusFilter) => void;
}

const FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'stable', label: 'Stable' },
  { value: 'draft', label: 'Draft' },
  { value: 'deprecated', label: 'Deprecated' },
];

function formatFolderLabel(folder: string): string {
  return folder
    .split('/')
    .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
    .join(' / ');
}

function matchesSearch(doc: OkfDocument, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  return doc.searchText.includes(normalizedQuery);
}

function matchesStatusFilter(doc: OkfDocument, filter: StatusFilter): boolean {
  if (filter === 'all') return true;
  if (doc.kind !== 'concept') return false;
  // Unknown status values are excluded from "Stable" (per OKF v0.3 §5.4)
  return doc.statusCanonical === filter;
}

export function Sidebar({
  bundle,
  selectedPath,
  searchQuery,
  statusFilter,
  onSelectDoc,
  onSearchChange,
  onStatusFilterChange,
}: SidebarProps) {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const rootIndex = bundle.byPath.get('index.md');
  const rootLog = bundle.byPath.get('log.md');

  const rootNonConcepts = bundle.documents.filter(
    (d) => d.folder === '' && d.path !== 'index.md' && d.path !== 'log.md',
  );

  const groupedFolders = bundle.folders
    .map((folder) => {
      const folderDocs = bundle.documents.filter((d) => d.folder === folder);
      const subIndex = folderDocs.find((d) => d.kind === 'sub-index');
      const docs = folderDocs.filter(
        (d) =>
          d.kind !== 'sub-index' &&
          matchesSearch(d, normalizedQuery) &&
          matchesStatusFilter(d, statusFilter),
      );
      const showSubIndex =
        subIndex &&
        statusFilter === 'all' &&
        matchesSearch(subIndex, normalizedQuery);
      return {
        folder,
        subIndex: showSubIndex ? subIndex : undefined,
        docs,
        conceptCount: docs.filter((d) => d.kind === 'concept').length,
      };
    })
    .filter((group) => group.docs.length > 0 || group.subIndex !== undefined);

  const visibleRootNonConcepts = rootNonConcepts.filter(
    (d) => matchesSearch(d, normalizedQuery) && matchesStatusFilter(d, statusFilter),
  );

  const totalMatches =
    groupedFolders.reduce((sum, g) => sum + g.docs.length + (g.subIndex ? 1 : 0), 0) +
    visibleRootNonConcepts.length;

  return (
    <aside className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Search & Filter Controls */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search titles, tags, body..."
            aria-label="Search bundle documents"
            className="w-full h-9 pl-8 pr-8 rounded-md bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div
          className="grid grid-cols-4 gap-0.5 p-0.5 bg-slate-100 rounded-md"
          role="group"
          aria-label="Filter concepts by status"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onStatusFilterChange(opt.value)}
                aria-pressed={active}
                className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Bundle navigation">
        {/* Reserved Bundle Files */}
        <div>
          <div className="px-2 mb-1.5 text-[11px] font-semibold text-slate-500">
            Bundle Files
          </div>
          <ul className="space-y-0.5">
            {rootIndex && (
              <li>
                <button
                  type="button"
                  onClick={() => onSelectDoc(rootIndex.path)}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-2 rounded-md text-left text-sm transition-colors ${
                    selectedPath === rootIndex.path
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <BookOpen className="w-4 h-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="truncate font-mono text-xs">index.md</span>
                  </span>
                  {rootIndex.health !== 'OK' && <HealthBadge health={rootIndex.health} />}
                </button>
              </li>
            )}
            {rootLog && (
              <li>
                <button
                  type="button"
                  onClick={() => onSelectDoc(rootLog.path)}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-2 rounded-md text-left text-sm transition-colors ${
                    selectedPath === rootLog.path
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <History className="w-4 h-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="truncate font-mono text-xs">log.md</span>
                  </span>
                  {rootLog.health !== 'OK' && <HealthBadge health={rootLog.health} />}
                </button>
              </li>
            )}
          </ul>
        </div>

        {/* Folder Groups */}
        {groupedFolders.map(({ folder, subIndex, docs, conceptCount }) => (
          <div key={folder}>
            <div className="px-2 mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Folder className="w-3.5 h-3.5" aria-hidden="true" />
                {formatFolderLabel(folder)}
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {conceptCount}
              </span>
            </div>
            <ul className="space-y-1">
              {subIndex && (
                <li>
                  <button
                    type="button"
                    onClick={() => onSelectDoc(subIndex.path)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors border ${
                      selectedPath === subIndex.path
                        ? 'bg-blue-50/90 border-blue-200 text-blue-900 font-semibold'
                        : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-50 hover:border-slate-200'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <BookOpen className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
                      <span className="truncate font-mono text-xs">index.md</span>
                    </span>
                    {subIndex.health !== 'OK' && <HealthBadge health={subIndex.health} />}
                  </button>
                </li>
              )}
              {docs.map((doc) => {
                const active = selectedPath === doc.path;
                const isConcept = doc.kind === 'concept';
                return (
                  <li key={doc.path}>
                    <button
                      type="button"
                      onClick={() => onSelectDoc(doc.path)}
                      className={`w-full px-2.5 py-2 rounded-md text-left transition-colors border ${
                        active
                          ? 'bg-blue-50/90 border-blue-200 text-slate-900'
                          : 'bg-transparent border-transparent text-slate-700 hover:bg-slate-50 hover:border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-sm leading-snug line-clamp-2 ${
                            active ? 'font-semibold text-blue-900' : 'font-medium text-slate-900'
                          }`}
                        >
                          {doc.title}
                        </span>
                      </div>

                      {isConcept ? (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <HealthBadge health={doc.health} />
                          <TrustTierBadge tier={doc.trustTier} compact />
                          {doc.statusCanonical === 'deprecated' && (
                            <span className="text-[11px] font-medium text-red-700">
                              deprecated
                            </span>
                          )}
                          {doc.statusCanonical === 'draft' && (
                            <span className="text-[11px] text-slate-500">
                              draft
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                          <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span className="truncate font-mono">{doc.filename}</span>
                          <HealthBadge health={doc.health} />
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {/* Root-level non-reserved files (if ever added) */}
        {visibleRootNonConcepts.length > 0 && (
          <div>
            <div className="px-2 mb-1.5 text-[11px] font-semibold text-slate-500">
              Root Files
            </div>
            <ul className="space-y-1">
              {visibleRootNonConcepts.map((doc) => {
                const active = selectedPath === doc.path;
                return (
                  <li key={doc.path}>
                    <button
                      type="button"
                      onClick={() => onSelectDoc(doc.path)}
                      className={`w-full px-2.5 py-2 rounded-md text-left transition-colors border ${
                        active
                          ? 'bg-blue-50/90 border-blue-200 text-slate-900'
                          : 'border-transparent text-slate-700 hover:bg-slate-50 hover:border-slate-200'
                      }`}
                    >
                      <div className="text-sm font-medium truncate">{doc.title}</div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <HealthBadge health={doc.health} />
                        <span className="font-mono text-[11px] text-slate-500 truncate">
                          {doc.filename}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {totalMatches === 0 && (
          <div className="px-2 py-6 text-center space-y-2">
            <p className="text-sm text-slate-500">No documents match your filter.</p>
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onStatusFilterChange('all');
              }}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-2"
            >
              Reset filters
            </button>
          </div>
        )}
      </nav>
    </aside>
  );
}
