import { parseOkfDocument } from './parser';
import type { BacklinkEntry, BundleSummary, OkfBundle, OkfDocument, ValidationIssue } from './types';
import { extractMarkdownLinks, resolveBundlePath } from './utils';

// Statically load all Markdown files under /okf/ as raw strings.
// Updates automatically whenever files under okf/ are added or edited.
const rawModules = import.meta.glob('/okf/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function normalizeModulePath(moduleKey: string): string | null {
  const cleaned = moduleKey.replace(/\\/g, '/');
  const match = /^\/?okf\/(.+)$/.exec(cleaned);
  if (!match) return null;
  const relPath = match[1];
  const segments = relPath.split('/');
  // Skip dot-files and dot-directories inside okf/
  if (segments.some((seg) => seg.startsWith('.'))) {
    return null;
  }
  return relPath;
}

function addBacklink(
  map: Map<string, BacklinkEntry[]>,
  targetPath: string,
  entry: BacklinkEntry,
): void {
  if (targetPath === entry.fromPath) return;
  const existing = map.get(targetPath) ?? [];
  const dup = existing.some(
    (b) => b.fromPath === entry.fromPath && b.relation === entry.relation,
  );
  if (!dup) {
    existing.push(entry);
    map.set(targetPath, existing);
  }
}

export function loadOkfBundle(nowMs: number = Date.now()): OkfBundle {
  const documents: OkfDocument[] = [];
  const byPath = new Map<string, OkfDocument>();

  const entries = Object.entries(rawModules)
    .map(([key, content]) => ({ relPath: normalizeModulePath(key), content }))
    .filter((item): item is { relPath: string; content: string } => item.relPath !== null)
    .sort((a, b) => a.relPath.localeCompare(b.relPath));

  for (const { relPath, content } of entries) {
    const doc = parseOkfDocument(relPath, content, nowMs);
    documents.push(doc);
    byPath.set(doc.path, doc);
  }

  // Second pass: resolve internal links, frontmatter path fields, and compute backlinks
  const backlinksByPath = new Map<string, BacklinkEntry[]>();

  for (const doc of documents) {
    // 1. Body Markdown links
    const links = extractMarkdownLinks(doc.body);
    const seenBroken = new Set<string>();
    for (const rawTarget of links) {
      const res = resolveBundlePath(rawTarget, doc.path);
      if (res.isExternal || res.isFragmentOnly) continue;

      if (res.escapesRoot) {
        if (!seenBroken.has(rawTarget)) {
          seenBroken.add(rawTarget);
          doc.issues.push({
            id: `${doc.path}#escape-${seenBroken.size}`,
            severity: 'info',
            code: 'link-outside-bundle',
            message: `Link "${rawTarget}" resolves outside the okf/ bundle root and was blocked.`,
            docPath: doc.path,
          });
        }
        continue;
      }

      if (res.decodeError || !res.resolvedPath) {
        if (!seenBroken.has(rawTarget)) {
          seenBroken.add(rawTarget);
          doc.issues.push({
            id: `${doc.path}#broken-${seenBroken.size}`,
            severity: 'info',
            code: 'broken-link',
            message: `Link "${rawTarget}" could not be resolved inside the bundle.`,
            docPath: doc.path,
          });
        }
        continue;
      }

      if (byPath.has(res.resolvedPath)) {
        addBacklink(backlinksByPath, res.resolvedPath, {
          fromPath: doc.path,
          fromTitle: doc.title,
          fromKind: doc.kind,
          fromType: doc.type,
          relation: 'body link',
        });
      } else if (!seenBroken.has(rawTarget)) {
        seenBroken.add(rawTarget);
        doc.issues.push({
          id: `${doc.path}#broken-${seenBroken.size}`,
          severity: 'info',
          code: 'broken-link',
          message: `Internal link target "${res.resolvedPath}" does not exist in this bundle (allowed by OKF v0.3).`,
          docPath: doc.path,
        });
      }
    }

    // 2. Concept `resource` field
    if (doc.resource) {
      const res = resolveBundlePath(doc.resource, doc.path);
      if (!res.isExternal && !res.escapesRoot && res.resolvedPath && byPath.has(res.resolvedPath)) {
        doc.resourceResolvedPath = res.resolvedPath;
        addBacklink(backlinksByPath, res.resolvedPath, {
          fromPath: doc.path,
          fromTitle: doc.title,
          fromKind: doc.kind,
          fromType: doc.type,
          relation: 'resource',
        });
      }
    }

    // 3. `sources[].resource` fields
    for (const source of doc.sources) {
      if (!source.resource) continue;
      const res = resolveBundlePath(source.resource, doc.path);
      if (!res.isExternal && !res.escapesRoot && res.resolvedPath && byPath.has(res.resolvedPath)) {
        source.resolvedPath = res.resolvedPath;
        addBacklink(backlinksByPath, res.resolvedPath, {
          fromPath: doc.path,
          fromTitle: doc.title,
          fromKind: doc.kind,
          fromType: doc.type,
          relation: 'source',
        });
      }
    }

    // 4. `superseded_by` field
    if (doc.supersededBy) {
      const res = resolveBundlePath(doc.supersededBy.raw, doc.path);
      doc.supersededBy.escapesRoot = res.escapesRoot;
      if (!res.isExternal && !res.escapesRoot && res.resolvedPath) {
        doc.supersededBy.resolvedPath = res.resolvedPath;
        doc.supersededBy.exists = byPath.has(res.resolvedPath);
        if (doc.supersededBy.exists) {
          addBacklink(backlinksByPath, res.resolvedPath, {
            fromPath: doc.path,
            fromTitle: doc.title,
            fromKind: doc.kind,
            fromType: doc.type,
            relation: 'superseded_by',
          });
        } else {
          doc.issues.push({
            id: `${doc.path}#superseded-missing`,
            severity: 'info',
            code: 'superseded-target-missing',
            message: `superseded_by target "${res.resolvedPath}" was not found in this bundle.`,
            docPath: doc.path,
          });
        }
      } else if (res.escapesRoot) {
        doc.issues.push({
          id: `${doc.path}#superseded-escape`,
          severity: 'info',
          code: 'superseded-outside-bundle',
          message: `superseded_by target "${doc.supersededBy.raw}" resolves outside the okf/ bundle root.`,
          docPath: doc.path,
        });
      }
    }

    // Recompute doc health after second-pass link issues
    if (doc.issues.some((i) => i.severity === 'error')) {
      doc.health = 'Error';
    } else if (doc.issues.some((i) => i.severity === 'warning')) {
      doc.health = 'Warn';
    } else {
      doc.health = 'OK';
    }
  }

  // Gather folders (standard order: roles, evidence, insights first, then alphabetical)
  const preferredOrder = ['roles', 'evidence', 'insights', 'references'];
  const folderSet = new Set<string>();
  for (const doc of documents) {
    if (doc.folder) folderSet.add(doc.folder);
  }
  const folders = Array.from(folderSet).sort((a, b) => {
    const aIdx = preferredOrder.indexOf(a.split('/')[0]);
    const bIdx = preferredOrder.indexOf(b.split('/')[0]);
    if (aIdx !== -1 && bIdx !== -1 && aIdx !== bIdx) return aIdx - bIdx;
    if (aIdx !== -1 && bIdx === -1) return -1;
    if (aIdx === -1 && bIdx !== -1) return 1;
    return a.localeCompare(b);
  });

  const allIssues: ValidationIssue[] = documents.flatMap((d) => d.issues);
  const concepts = documents.filter((d) => d.kind === 'concept');

  const errorCount = allIssues.filter((i) => i.severity === 'error').length;
  const warningCount = allIssues.filter((i) => i.severity === 'warning').length;
  const infoCount = allIssues.filter((i) => i.severity === 'info').length;

  const summary: BundleSummary = {
    conformant: errorCount === 0,
    totalDocuments: documents.length,
    totalConcepts: concepts.length,
    totalNonConcepts: documents.filter((d) => d.kind === 'non-concept').length,
    errorCount,
    warningCount,
    infoCount,
    unverifiedCount: concepts.filter((c) => c.trustTier === 'unverified').length,
    staleCount: concepts.filter((c) => c.freshness === 'stale').length,
    draftCount: concepts.filter((c) => c.statusCanonical === 'draft').length,
    stableCount: concepts.filter((c) => c.statusCanonical === 'stable').length,
    deprecatedCount: concepts.filter((c) => c.statusCanonical === 'deprecated').length,
  };

  const rootIndex = byPath.get('index.md');

  return {
    title: rootIndex?.title && rootIndex.title !== 'Bundle Index' ? rootIndex.title : 'Ideal Career Research',
    description:
      rootIndex?.description ??
      'Open Knowledge Format (OKF) v0.3 knowledge bundle viewer and validator.',
    okfVersion: rootIndex?.okfVersion,
    documents,
    byPath,
    folders,
    backlinksByPath,
    allIssues,
    summary,
  };
}
