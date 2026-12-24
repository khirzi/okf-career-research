import { useMemo, useState } from 'react';
import { BacklinksPanel } from './components/BacklinksPanel';
import { Header } from './components/Header';
import { MarkdownViewer } from './components/MarkdownViewer';
import { MetadataCard } from './components/MetadataCard';
import { Sidebar, type StatusFilter } from './components/Sidebar';
import { ValidationReport, type ReportScope } from './components/ValidationReport';
import { loadOkfBundle } from './okf/bundle';

export default function App() {
  const bundle = useMemo(() => loadOkfBundle(), []);

  const defaultPath = useMemo(() => {
    if (bundle.byPath.has('index.md')) return 'index.md';
    return bundle.documents[0]?.path ?? '';
  }, [bundle]);

  const [selectedPath, setSelectedPath] = useState<string>(defaultPath);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [reportOpen, setReportOpen] = useState<boolean>(false);
  const [reportScope, setReportScope] = useState<ReportScope>('document');

  const activeDoc = bundle.byPath.get(selectedPath) ?? bundle.byPath.get(defaultPath);
  const backlinks = activeDoc ? bundle.backlinksByPath.get(activeDoc.path) ?? [] : [];

  const handleNavigate = (path: string) => {
    if (!bundle.byPath.has(path)) return;
    setSelectedPath(path);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInspectBundleReport = () => {
    setReportScope('bundle');
    setReportOpen(true);
    setMobileMenuOpen(false);
    window.requestAnimationFrame(() => {
      document.getElementById('validation-report')?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        title={bundle.title}
        okfVersion={bundle.okfVersion}
        summary={bundle.summary}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
        onInspectBundleReport={handleInspectBundleReport}
        onGoHome={() => handleNavigate(defaultPath)}
      />

      <div className="flex-1 flex relative min-h-0">
        {/* Desktop Sidebar */}
        <div className="hidden lg:block w-72 shrink-0 sticky top-14 h-[calc(100vh-3.5rem)]">
          <Sidebar
            bundle={bundle}
            selectedPath={activeDoc?.path ?? ''}
            searchQuery={searchQuery}
            statusFilter={statusFilter}
            onSelectDoc={handleNavigate}
            onSearchChange={setSearchQuery}
            onStatusFilterChange={setStatusFilter}
          />
        </div>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 top-14 z-20 flex">
            <div className="w-80 max-w-[85vw] h-full shadow-lg bg-white">
              <Sidebar
                bundle={bundle}
                selectedPath={activeDoc?.path ?? ''}
                searchQuery={searchQuery}
                statusFilter={statusFilter}
                onSelectDoc={handleNavigate}
                onSearchChange={setSearchQuery}
                onStatusFilterChange={setStatusFilter}
              />
            </div>
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="flex-1 bg-slate-900/25"
            />
          </div>
        )}

        {/* Main Reading Pane */}
        <main className="flex-1 min-w-0 px-4 py-6 sm:px-8 sm:py-8 lg:px-10">
          {!activeDoc ? (
            <div className="max-w-3xl mx-auto rounded-lg border border-slate-200 bg-white p-8 text-center space-y-2">
              <h1 className="text-lg font-semibold text-slate-900">No Markdown files found</h1>
              <p className="text-sm text-slate-600 m-0">
                Add OKF v0.3 Markdown files under the <code className="font-mono text-xs">okf/</code> folder to view and validate them here.
              </p>
            </div>
          ) : (
            <div className="max-w-4xl mx-auto">
              {/* Quiet Path Breadcrumb */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-mono">okf/{activeDoc.path}</span>
                {activeDoc.kind === 'concept' && activeDoc.type && (
                  <span>{activeDoc.type}</span>
                )}
                {activeDoc.kind === 'root-index' && <span>Bundle root index</span>}
                {activeDoc.kind === 'sub-index' && <span>Subdirectory index</span>}
                {activeDoc.kind === 'log' && <span>Update log</span>}
                {activeDoc.kind === 'non-concept' && <span>Non-concept file</span>}
              </div>

              <MetadataCard doc={activeDoc} onNavigate={handleNavigate} />

              <MarkdownViewer
                doc={activeDoc}
                bundle={bundle}
                onNavigate={handleNavigate}
              />

              <BacklinksPanel backlinks={backlinks} onNavigate={handleNavigate} />

              <ValidationReport
                doc={activeDoc}
                bundle={bundle}
                open={reportOpen}
                scope={reportScope}
                onToggleOpen={() => setReportOpen((prev) => !prev)}
                onScopeChange={setReportScope}
                onNavigate={handleNavigate}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
