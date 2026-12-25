import { parseOkfDocument } from './parser';
import type { BacklinkEntry, BundleSummary, OkfBundle, OkfDocument, ValidationIssue } from './types';
import {
  extractMarkdownLinks,
  isScopeDescriptor,
  isValidSpdx,
  resolveBundlePath,
} from './utils';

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

interface FieldResolution {
  status: 'external' | 'scope' | 'found' | 'fallback' | 'missing' | 'escape';
  resolvedPath: string | null;
}

/**
 * Resolve a frontmatter path field (resource, sources[].resource, superseded_by)
 * with v0.3 leading-"/" semantics and v0.2 root-fallback detection (W119).
 */
function resolvePathField(
  rawTarget: string,
  fromDocPath: string,
  byPath: Map<string, OkfDocument>,
  allowScopeDescriptor: boolean,
): FieldResolution {
  if (allowScopeDescriptor && isScopeDescriptor(rawTarget)) {
    return { status: 'scope', resolvedPath: null };
  }

  const res = resolveBundlePath(rawTarget, fromDocPath);
  if (res.isExternal) return { status: 'external', resolvedPath: null };
  if (res.escapesRoot) return { status: 'escape', resolvedPath: null };
  if (res.decodeError || !res.resolvedPath) return { status: 'missing', resolvedPath: null };

  if (byPath.has(res.resolvedPath)) {
    return { status: 'found', resolvedPath: res.resolvedPath };
  }

  // Detect v0.2 bare bundle-root path written without leading "/" (W119)
  if (!rawTarget.trim().startsWith('/') && !rawTarget.trim().startsWith('.')) {
    const rootRes = resolveBundlePath(`/${rawTarget.trim()}`, fromDocPath);
    if (
      !rootRes.isExternal &&
      !rootRes.escapesRoot &&
      rootRes.resolvedPath &&
      byPath.has(rootRes.resolvedPath)
    ) {
      return { status: 'fallback', resolvedPath: rootRes.resolvedPath };
    }
  }

  return { status: 'missing', resolvedPath: null };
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

  // Second pass: resolve internal links (W115), path fields (W116/W119), license (W116), and backlinks
  const backlinksByPath = new Map<string, BacklinkEntry[]>();
  const bundleLevelIssues: ValidationIssue[] = [];

  if (!byPath.has('index.md')) {
    bundleLevelIssues.push({
      id: 'bundle#missing-root-index',
      severity: 'warning',
      code: 'W125',
      message: 'Add a bundle-root index.md with okf_version: "0.3" (section 8.1).',
      docPath: 'index.md',
    });
  }

  for (const doc of documents) {
    // 0. Root index license check (SPDX expression or existing bundle file -> W116)
    if (doc.kind === 'root-index' && doc.license && !isValidSpdx(doc.license)) {
      const licRes = resolvePathField(doc.license, doc.path, byPath, false);
      if (licRes.status !== 'found') {
        doc.issues.push({
          id: `${doc.path}#license-w116`,
          severity: 'warning',
          code: 'W116',
          message: `license "${doc.license}" is not an SPDX expression or a file in the bundle (section 8.1).`,
          docPath: doc.path,
        });
      }
    }

    // 1. Body Markdown links (W115)
    const links = extractMarkdownLinks(doc.body);
    const seenMissing = new Set<string>();
    for (const rawTarget of links) {
      const res = resolveBundlePath(rawTarget, doc.path);
      if (res.isExternal || res.isFragmentOnly) continue;

      if (res.escapesRoot) {
        if (!seenMissing.has(rawTarget)) {
          seenMissing.add(rawTarget);
          doc.issues.push({
            id: `${doc.path}#w115-escape-${seenMissing.size}`,
            severity: 'warning',
            code: 'W115',
            message: `Link target "${rawTarget}" resolves outside the okf/ bundle root and was blocked (section 6.1).`,
            docPath: doc.path,
          });
        }
        continue;
      }

      if (res.decodeError || !res.resolvedPath) {
        if (!seenMissing.has(rawTarget)) {
          seenMissing.add(rawTarget);
          doc.issues.push({
            id: `${doc.path}#w115-decode-${seenMissing.size}`,
            severity: 'warning',
            code: 'W115',
            message: `Link target "${rawTarget}" could not be resolved inside the bundle (section 6.1).`,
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
      } else if (!seenMissing.has(rawTarget)) {
        seenMissing.add(rawTarget);
        doc.issues.push({
          id: `${doc.path}#w115-${seenMissing.size}`,
          severity: 'warning',
          code: 'W115',
          message: `Link target "${rawTarget}" is not in the bundle (section 6.1).`,
          docPath: doc.path,
        });
      }
    }

    // 2. Concept `resource` field (W116 / W119)
    if (doc.resource) {
      const res = resolvePathField(doc.resource, doc.path, byPath, false);
      if (res.status === 'found' && res.resolvedPath) {
        doc.resourceResolvedPath = res.resolvedPath;
        addBacklink(backlinksByPath, res.resolvedPath, {
          fromPath: doc.path,
          fromTitle: doc.title,
          fromKind: doc.kind,
          fromType: doc.type,
          relation: 'resource',
        });
      } else if (res.status === 'fallback' && res.resolvedPath) {
        doc.resourceResolvedPath = res.resolvedPath;
        doc.issues.push({
          id: `${doc.path}#resource-w119`,
          severity: 'warning',
          code: 'W119',
          message: `resource "${doc.resource}" resolves only from the bundle root (v0.2 fallback); write it as /${doc.resource} (section 6.2).`,
          docPath: doc.path,
        });
        addBacklink(backlinksByPath, res.resolvedPath, {
          fromPath: doc.path,
          fromTitle: doc.title,
          fromKind: doc.kind,
          fromType: doc.type,
          relation: 'resource',
        });
      } else if (res.status === 'missing' || res.status === 'escape') {
        doc.issues.push({
          id: `${doc.path}#resource-w116`,
          severity: 'warning',
          code: 'W116',
          message: `resource "${doc.resource}" does not resolve to a file in the bundle (section 6.2).`,
          docPath: doc.path,
        });
      }
    }

    // 3. `sources[].resource` fields (W116 / W119; space-containing values are scope descriptors)
    doc.sources.forEach((source, idx) => {
      if (!source.resource) return;
      const res = resolvePathField(source.resource, doc.path, byPath, true);
      if (res.status === 'found' && res.resolvedPath) {
        source.resolvedPath = res.resolvedPath;
        addBacklink(backlinksByPath, res.resolvedPath, {
          fromPath: doc.path,
          fromTitle: doc.title,
          fromKind: doc.kind,
          fromType: doc.type,
          relation: 'source',
        });
      } else if (res.status === 'fallback' && res.resolvedPath) {
        source.resolvedPath = res.resolvedPath;
        doc.issues.push({
          id: `${doc.path}#source-${idx}-w119`,
          severity: 'warning',
          code: 'W119',
          message: `sources[${idx}].resource "${source.resource}" resolves only from the bundle root (v0.2 fallback); write it as /${source.resource} (section 6.2).`,
          docPath: doc.path,
        });
        addBacklink(backlinksByPath, res.resolvedPath, {
          fromPath: doc.path,
          fromTitle: doc.title,
          fromKind: doc.kind,
          fromType: doc.type,
          relation: 'source',
        });
      } else if (res.status === 'missing' || res.status === 'escape') {
        doc.issues.push({
          id: `${doc.path}#source-${idx}-w116`,
          severity: 'warning',
          code: 'W116',
          message: `sources[${idx}].resource "${source.resource}" does not resolve to a file in the bundle (section 6.2).`,
          docPath: doc.path,
        });
      }
    });

    // 4. `superseded_by` field (W116 / W119)
    if (doc.supersededBy) {
      const res = resolvePathField(doc.supersededBy.raw, doc.path, byPath, false);
      doc.supersededBy.escapesRoot = res.status === 'escape';
      if (res.status === 'found' && res.resolvedPath) {
        doc.supersededBy.resolvedPath = res.resolvedPath;
        doc.supersededBy.exists = true;
        addBacklink(backlinksByPath, res.resolvedPath, {
          fromPath: doc.path,
          fromTitle: doc.title,
          fromKind: doc.kind,
          fromType: doc.type,
          relation: 'superseded_by',
        });
      } else if (res.status === 'fallback' && res.resolvedPath) {
        doc.supersededBy.resolvedPath = res.resolvedPath;
        doc.supersededBy.exists = true;
        doc.issues.push({
          id: `${doc.path}#superseded-w119`,
          severity: 'warning',
          code: 'W119',
          message: `superseded_by "${doc.supersededBy.raw}" resolves only from the bundle root (v0.2 fallback); write it as /${doc.supersededBy.raw} (section 6.2).`,
          docPath: doc.path,
        });
        addBacklink(backlinksByPath, res.resolvedPath, {
          fromPath: doc.path,
          fromTitle: doc.title,
          fromKind: doc.kind,
          fromType: doc.type,
          relation: 'superseded_by',
        });
      } else if (res.status === 'missing' || res.status === 'escape') {
        doc.issues.push({
          id: `${doc.path}#superseded-w116`,
          severity: 'warning',
          code: 'W116',
          message: `superseded_by "${doc.supersededBy.raw}" does not resolve to a file in the bundle (section 6.2).`,
          docPath: doc.path,
        });
      }
    }

    // Recompute doc health after second-pass link & path issues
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

  const allIssues: ValidationIssue[] = [
    ...bundleLevelIssues,
    ...documents.flatMap((d) => d.issues),
  ];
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
    title:
      rootIndex?.title && rootIndex.title !== 'Bundle Index'
        ? rootIndex.title
        : 'Ideal Career Research',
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
