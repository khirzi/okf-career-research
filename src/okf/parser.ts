import { isMap, parseDocument } from 'yaml';
import type {
  DocHealth,
  DocKind,
  FreshnessState,
  GeneratedInfo,
  OkfDocument,
  SourceEntry,
  TrustTier,
  UsageWindow,
  ValidationIssue,
  VerificationEvent,
} from './types';
import {
  asNonEmptyString,
  extractFirstHeading,
  getDisplayTitleFromPath,
  isAbsent,
  isBlankString,
  isPlainObject,
  parseOkfTimestamp,
  toList,
} from './utils';

const KNOWN_TOP_LEVEL_KEYS = new Set([
  'okf_version',
  'license',
  'type',
  'title',
  'description',
  'resource',
  'tags',
  'status',
  'superseded_by',
  'stale_after',
  'sources',
  'usage_window',
  'generated',
  'verified',
]);

const KNOWN_SOURCE_KEYS = new Set([
  'id',
  'resource',
  'title',
  'author',
  'usage_count',
  'last_modified',
  'usage_window',
]);

interface FrontmatterSplit {
  hasFrontmatter: boolean;
  yamlText: string | null;
  body: string;
  unterminated: boolean;
}

/**
 * Split OKF v0.3 YAML frontmatter (§4):
 * Must begin on line 1 with exact "---" line and end at next exact "---" line.
 */
function splitFrontmatter(raw: string): FrontmatterSplit {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  if (lines[0] !== '---') {
    return {
      hasFrontmatter: false,
      yamlText: null,
      body: normalized,
      unterminated: false,
    };
  }

  let closingIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---') {
      closingIdx = i;
      break;
    }
  }

  if (closingIdx === -1) {
    return {
      hasFrontmatter: true,
      yamlText: lines.slice(1).join('\n'),
      body: '',
      unterminated: true,
    };
  }

  return {
    hasFrontmatter: true,
    yamlText: lines.slice(1, closingIdx).join('\n'),
    body: lines.slice(closingIdx + 1).join('\n').replace(/^\n+/, ''),
    unterminated: false,
  };
}

function collectExtensions(
  obj: Record<string, unknown>,
  knownKeys: Set<string>,
): Record<string, unknown> {
  const ext: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (!knownKeys.has(key)) {
      ext[key] = val;
    }
  }
  return ext;
}

function parseUsageWindow(
  raw: unknown,
  docPath: string,
  addIssue: (severity: ValidationIssue['severity'], code: string, message: string, detail?: string) => void,
  label: string,
): UsageWindow | undefined {
  if (isAbsent(raw)) return undefined;
  if (!isPlainObject(raw)) {
    addIssue('warning', 'invalid-usage-window', `${label} should be a mapping with "from" and "to" fields.`);
    return undefined;
  }

  const fromRaw = asNonEmptyString(raw.from) ?? (raw.from instanceof Date ? raw.from.toISOString() : undefined);
  const toRaw = asNonEmptyString(raw.to) ?? (raw.to instanceof Date ? raw.to.toISOString() : undefined);

  const fromParsed = !isAbsent(raw.from) ? parseOkfTimestamp(raw.from) : null;
  const toParsed = !isAbsent(raw.to) ? parseOkfTimestamp(raw.to) : null;

  if (!isAbsent(raw.from) && !fromParsed) {
    addIssue('warning', 'malformed-timestamp', `${label}.from has a malformed timestamp.`, String(raw.from));
  }
  if (!isAbsent(raw.to) && !toParsed) {
    addIssue('warning', 'malformed-timestamp', `${label}.to has a malformed timestamp.`, String(raw.to));
  }

  if (!fromRaw && !toRaw) return undefined;
  return { from: fromRaw, to: toRaw, fromParsed, toParsed };
}

function validateLogHeadings(
  body: string,
  docPath: string,
  addIssue: (severity: ValidationIssue['severity'], code: string, message: string, detail?: string) => void,
): void {
  const withoutFenced = body.replace(/^(```|~~~)[\s\S]*?^\1[ \t]*$/gm, '');
  const lines = withoutFenced.split('\n');
  const isoDateHeadingRe = /^\d{4}-\d{2}-\d{2}$/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('## ')) {
      const heading = line.slice(3).trim();
      if (!isoDateHeadingRe.test(heading) || !parseOkfTimestamp(heading)) {
        addIssue(
          'error',
          'invalid-log-date-heading',
          `Invalid date heading in ${docPath}: "## ${heading}". Expected ISO 8601 format "## YYYY-MM-DD".`,
        );
      }
    }
  }
}

function classifyActor(by: string): VerificationEvent['actorKind'] {
  if (by.startsWith('human:') && by.length > 'human:'.length) return 'human';
  if (by.startsWith('team:') && by.length > 'team:'.length) return 'team';
  return 'tool';
}

function computeHealth(issues: ValidationIssue[]): DocHealth {
  if (issues.some((i) => i.severity === 'error')) return 'Error';
  if (issues.some((i) => i.severity === 'warning')) return 'Warn';
  return 'OK';
}

export function parseOkfDocument(
  bundlePath: string,
  rawContent: string,
  nowMs: number,
): OkfDocument {
  const issues: ValidationIssue[] = [];
  let issueSeq = 0;

  const addIssue = (
    severity: ValidationIssue['severity'],
    code: string,
    message: string,
    detail?: string,
  ) => {
    issueSeq += 1;
    issues.push({
      id: `${bundlePath}#${issueSeq}`,
      severity,
      code,
      message,
      docPath: bundlePath,
      detail,
    });
  };

  const parts = bundlePath.split('/');
  const filename = parts[parts.length - 1];
  const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
  const isRoot = folder === '';
  const isIndexFile = filename === 'index.md';
  const isLogFile = filename === 'log.md';
  const isReserved = isIndexFile || isLogFile;

  const split = splitFrontmatter(rawContent);
  let frontmatter: Record<string, unknown> | null = null;
  let frontmatterFatalError = false;

  if (split.hasFrontmatter) {
    if (isLogFile) {
      addIssue(
        'error',
        'log-frontmatter-forbidden',
        `Reserved file "${bundlePath}" must not contain YAML frontmatter.`,
      );
    } else if (isIndexFile && !isRoot) {
      addIssue(
        'error',
        'sub-index-frontmatter-forbidden',
        `Subdirectory index file "${bundlePath}" must not contain YAML frontmatter.`,
      );
    }

    if (split.unterminated) {
      frontmatterFatalError = true;
      addIssue(
        'error',
        'unterminated-frontmatter',
        'Frontmatter starts with "---" but has no closing "---" delimiter line.',
      );
    } else if (split.yamlText !== null) {
      try {
        const doc = parseDocument(split.yamlText, {
          schema: 'core',
          uniqueKeys: true,
          strict: true,
        });

        if (doc.errors.length > 0) {
          frontmatterFatalError = true;
          for (const err of doc.errors) {
            const isDup =
              err.code === 'DUPLICATE_KEY' ||
              err.message.toLowerCase().includes('already set') ||
              err.message.toLowerCase().includes('duplicate');
            addIssue(
              'error',
              isDup ? 'duplicate-yaml-key' : 'yaml-parse-error',
              isDup
                ? `Duplicate YAML key in frontmatter: ${err.message}`
                : `Malformed YAML frontmatter: ${err.message}`,
            );
          }
        }

        if (doc.warnings.length > 0) {
          for (const warn of doc.warnings) {
            const isTagWarning =
              warn.code === 'TAG_RESOLVE_FAILED' ||
              warn.message.toLowerCase().includes('tag');
            if (isTagWarning) {
              frontmatterFatalError = true;
              addIssue(
                'error',
                'custom-yaml-tag',
                `Custom or unsupported YAML tag in frontmatter: ${warn.message}`,
              );
            }
          }
        }

        if (!frontmatterFatalError) {
          if (!doc.contents || !isMap(doc.contents)) {
            frontmatterFatalError = true;
            addIssue(
              'error',
              'non-mapping-frontmatter',
              'YAML frontmatter must be a key-value mapping.',
            );
          } else {
            const jsValue = doc.toJS();
            if (isPlainObject(jsValue)) {
              frontmatter = jsValue;
            } else {
              frontmatterFatalError = true;
              addIssue(
                'error',
                'non-mapping-frontmatter',
                'YAML frontmatter must be a key-value mapping.',
              );
            }
          }
        }
      } catch (err) {
        frontmatterFatalError = true;
        addIssue(
          'error',
          'yaml-parse-error',
          `Failed to parse YAML frontmatter: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  // Validate log.md date headings
  if (isLogFile) {
    validateLogHeadings(split.body, bundlePath, addIssue);
  }

  // Determine document kind
  let kind: DocKind;
  if (isIndexFile && isRoot) {
    kind = 'root-index';
  } else if (isIndexFile) {
    kind = 'sub-index';
  } else if (isLogFile) {
    kind = 'log';
  } else {
    const rawType = frontmatter ? asNonEmptyString(frontmatter.type) : undefined;
    if (frontmatter && !frontmatterFatalError && rawType) {
      kind = 'concept';
    } else {
      kind = 'non-concept';
      if (!frontmatterFatalError) {
        if (!split.hasFrontmatter) {
          addIssue(
            'warning',
            'missing-frontmatter',
            'Non-reserved Markdown file has no YAML frontmatter and was skipped as a concept.',
          );
        } else {
          addIssue(
            'warning',
            'missing-concept-type',
            'Non-reserved Markdown file is missing a non-empty "type" field and was skipped as a concept.',
          );
        }
      }
    }
  }

  // Extract root index metadata
  let okfVersion: string | undefined;
  let license: string | undefined;
  if (kind === 'root-index') {
    const rawVer = frontmatter?.okf_version;
    if (isAbsent(rawVer) || isBlankString(rawVer)) {
      addIssue('warning', 'missing-okf-version', 'Bundle-root index.md is missing "okf_version".');
    } else {
      okfVersion = String(rawVer).trim();
      if (okfVersion !== '0.3') {
        addIssue(
          'warning',
          'unexpected-okf-version',
          `Bundle declares okf_version "${okfVersion}". This validator targets OKF v0.3.`,
        );
      }
    }
    license = frontmatter ? asNonEmptyString(frontmatter.license) : undefined;
  }

  // Common display metadata
  const headingTitle = extractFirstHeading(split.body);
  const fmTitle = frontmatter ? asNonEmptyString(frontmatter.title) : undefined;
  const fallbackTitle =
    kind === 'root-index'
      ? 'Bundle Index'
      : kind === 'log'
        ? 'Update Log'
        : getDisplayTitleFromPath(bundlePath);
  const title = fmTitle ?? headingTitle ?? fallbackTitle;
  const description = frontmatter ? asNonEmptyString(frontmatter.description) : undefined;
  const resource = frontmatter ? asNonEmptyString(frontmatter.resource) : undefined;
  const type = kind === 'concept' && frontmatter ? asNonEmptyString(frontmatter.type) : undefined;

  // Tags (§4.1): bare single string is ONE tag, never split by commas
  const tags: string[] = [];
  if (frontmatter && !isAbsent(frontmatter.tags)) {
    for (const item of toList(frontmatter.tags)) {
      const s = asNonEmptyString(typeof item === 'string' ? item : String(item));
      if (s !== undefined) tags.push(s);
    }
  }

  // Status (§5.4): absent defaults to stable
  let status = 'stable';
  let statusCanonical: OkfDocument['statusCanonical'] = 'stable';
  let statusIsDefault = true;
  if (kind === 'concept' && frontmatter && !isAbsent(frontmatter.status) && !isBlankString(frontmatter.status)) {
    const rawStatus = String(frontmatter.status).trim();
    status = rawStatus;
    statusIsDefault = false;
    if (rawStatus === 'draft' || rawStatus === 'stable' || rawStatus === 'deprecated') {
      statusCanonical = rawStatus;
    } else {
      statusCanonical = 'unknown';
      addIssue(
        'warning',
        'unknown-status',
        `Unknown status value "${rawStatus}". Allowed values are draft, stable, or deprecated.`,
      );
    }
  }

  // superseded_by
  const supersededByRaw =
    frontmatter && !isAbsent(frontmatter.superseded_by)
      ? asNonEmptyString(frontmatter.superseded_by)
      : undefined;

  // Freshness (§5.5)
  let staleAfterRaw: string | undefined;
  let staleAfterParsed = null as OkfDocument['staleAfterParsed'];
  let freshness: FreshnessState = 'no_expiry';

  if (kind === 'concept' && frontmatter && !isAbsent(frontmatter.stale_after) && !isBlankString(frontmatter.stale_after)) {
    const rawVal = frontmatter.stale_after;
    staleAfterRaw = rawVal instanceof Date ? rawVal.toISOString() : String(rawVal).trim();
    const parsed = parseOkfTimestamp(rawVal);
    if (!parsed) {
      freshness = 'malformed';
      staleAfterParsed = null;
      addIssue(
        'warning',
        'malformed-stale-after',
        `stale_after value "${staleAfterRaw}" is malformed. Use RFC 3339 date-time with timezone offset or YYYY-MM-DD.`,
      );
    } else {
      staleAfterParsed = parsed;
      freshness = nowMs >= parsed.ms ? 'stale' : 'fresh';
      if (freshness === 'stale') {
        addIssue(
          'info',
          'stale-concept',
          `Concept is stale (stale_after: ${parsed.raw}). Consider reviewing and updating.`,
        );
      }
    }
  }

  // generated (§5.2)
  let generated: GeneratedInfo | undefined;
  if (frontmatter && !isAbsent(frontmatter.generated)) {
    if (!isPlainObject(frontmatter.generated)) {
      addIssue(
        'warning',
        'invalid-generated',
        '"generated" should be a mapping with "by" and "at" fields.',
      );
    } else {
      const genBy = asNonEmptyString(frontmatter.generated.by);
      const genAtRaw = frontmatter.generated.at;
      let genAtStr: string | undefined;
      let genAtParsed = null;
      if (!isAbsent(genAtRaw) && !isBlankString(genAtRaw)) {
        genAtStr = genAtRaw instanceof Date ? genAtRaw.toISOString() : String(genAtRaw).trim();
        genAtParsed = parseOkfTimestamp(genAtRaw);
        if (!genAtParsed) {
          addIssue(
            'warning',
            'malformed-generated-at',
            `generated.at value "${genAtStr}" is malformed. Use RFC 3339 date-time with timezone offset or YYYY-MM-DD.`,
          );
        }
      }
      generated = {
        by: genBy,
        at: genAtStr,
        atParsed: genAtParsed,
        extensions: collectExtensions(frontmatter.generated, new Set(['by', 'at'])),
      };
    }
  }

  // verified & Trust Tier (§5.3, §7)
  const verifiedEvents: VerificationEvent[] = [];
  if (frontmatter && !isAbsent(frontmatter.verified)) {
    const rawList = toList(frontmatter.verified);
    rawList.forEach((entry, idx) => {
      if (!isPlainObject(entry)) {
        addIssue(
          'warning',
          'invalid-verified-entry',
          `verified[${idx}] must be a mapping containing "by" and "at".`,
        );
        return;
      }
      const by = asNonEmptyString(entry.by);
      const atRaw = entry.at;
      const hasAt = !isAbsent(atRaw) && !isBlankString(atRaw);

      if (!by || !hasAt) {
        addIssue(
          'warning',
          'incomplete-verified-entry',
          `verified[${idx}] is missing required "${!by && !hasAt ? 'by" and "at' : !by ? 'by' : 'at'}" field and was ignored.`,
        );
        return;
      }

      const atParsed = parseOkfTimestamp(atRaw);
      if (!atParsed) {
        addIssue(
          'warning',
          'malformed-verified-at',
          `verified[${idx}].at value "${String(atRaw)}" is malformed and was ignored. Use RFC 3339 date-time with timezone offset or YYYY-MM-DD.`,
        );
        return;
      }

      const isCurrent =
        !generated?.atParsed || atParsed.ms >= generated.atParsed.ms;

      verifiedEvents.push({
        by,
        at: atParsed.raw,
        atParsed,
        isCurrent,
        actorKind: classifyActor(by),
        extensions: collectExtensions(entry, new Set(['by', 'at'])),
      });
    });
  }

  let trustTier: TrustTier = 'unverified';
  const currentEvents = verifiedEvents.filter((ev) => ev.isCurrent);
  if (currentEvents.length > 0) {
    trustTier = currentEvents.some((ev) => ev.actorKind === 'human')
      ? 'human-reviewed'
      : 'machine-confirmed';
  }

  if (kind === 'concept' && trustTier === 'unverified') {
    addIssue(
      'info',
      'unverified-concept',
      'Concept has no current verification event (trust tier: unverified).',
    );
  }

  // usage_window (sibling of sources)
  const usageWindow = frontmatter
    ? parseUsageWindow(frontmatter.usage_window, bundlePath, addIssue, 'usage_window')
    : undefined;

  // sources (§5.1)
  const sources: SourceEntry[] = [];
  if (frontmatter && !isAbsent(frontmatter.sources)) {
    const rawSources = toList(frontmatter.sources);
    rawSources.forEach((entry, idx) => {
      if (!isPlainObject(entry)) {
        addIssue(
          'warning',
          'invalid-source-entry',
          `sources[${idx}] must be a mapping containing a "resource" field.`,
        );
        return;
      }
      const sResource = asNonEmptyString(entry.resource);
      if (!sResource) {
        addIssue(
          'warning',
          'source-missing-resource',
          `sources[${idx}] is missing required "resource" field.`,
        );
      }
      const sLastModRaw = entry.last_modified;
      let sLastModStr: string | undefined;
      let sLastModParsed = null;
      if (!isAbsent(sLastModRaw) && !isBlankString(sLastModRaw)) {
        sLastModStr = sLastModRaw instanceof Date ? sLastModRaw.toISOString() : String(sLastModRaw).trim();
        sLastModParsed = parseOkfTimestamp(sLastModRaw);
        if (!sLastModParsed) {
          addIssue(
            'warning',
            'malformed-source-last-modified',
            `sources[${idx}].last_modified value "${sLastModStr}" is malformed.`,
          );
        }
      }

      const entryUsageWindow = parseUsageWindow(
        entry.usage_window,
        bundlePath,
        addIssue,
        `sources[${idx}].usage_window`,
      );

      let usageCount: number | string | undefined;
      if (typeof entry.usage_count === 'number' || typeof entry.usage_count === 'string') {
        usageCount = entry.usage_count;
      }

      sources.push({
        id: asNonEmptyString(entry.id),
        resource: sResource,
        title: asNonEmptyString(entry.title),
        author: asNonEmptyString(entry.author),
        usageCount,
        lastModified: sLastModStr,
        lastModifiedParsed: sLastModParsed,
        usageWindow: entryUsageWindow,
        extensions: collectExtensions(entry, KNOWN_SOURCE_KEYS),
      });
    });
  }

  // Optional fields Info notices for concepts
  if (kind === 'concept') {
    const missingOptional: string[] = [];
    if (!description) missingOptional.push('description');
    if (tags.length === 0) missingOptional.push('tags');
    if (sources.length === 0) missingOptional.push('sources');
    if (freshness === 'no_expiry') missingOptional.push('stale_after');
    if (missingOptional.length > 0) {
      addIssue(
        'info',
        'optional-fields-absent',
        `Optional fields not set: ${missingOptional.join(', ')}.`,
      );
    }
  }

  // Preserve unknown extension keys
  const extensionKeys = frontmatter
    ? collectExtensions(frontmatter, KNOWN_TOP_LEVEL_KEYS)
    : {};

  // Build search corpus (title, concept path/id, description, tags, and body)
  const searchText = [
    title,
    bundlePath,
    type ?? '',
    description ?? '',
    tags.join(' '),
    split.body,
  ]
    .join('\n')
    .toLowerCase();

  const health = computeHealth(issues);

  return {
    path: bundlePath,
    folder,
    filename,
    kind,
    rawContent,
    body: split.body,
    rawFrontmatterText: split.yamlText,
    hasFrontmatter: split.hasFrontmatter,
    frontmatter,
    okfVersion,
    license,
    type,
    title,
    description,
    resource,
    tags,
    status,
    statusCanonical,
    statusIsDefault,
    supersededBy: supersededByRaw
      ? {
          raw: supersededByRaw,
          resolvedPath: null,
          exists: false,
          escapesRoot: false,
        }
      : undefined,
    staleAfterRaw,
    staleAfterParsed,
    freshness,
    generated,
    verifiedEvents,
    trustTier,
    usageWindow,
    sources,
    extensionKeys,
    issues,
    health,
    searchText,
  };
}
