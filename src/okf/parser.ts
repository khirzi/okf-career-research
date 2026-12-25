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
  extractFootnoteReferences,
  getDisplayTitleFromPath,
  isAbsent,
  isBlankString,
  isPlainObject,
  isValidActor,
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

const STRING_KEYS = [
  'okf_version',
  'license',
  'type',
  'title',
  'description',
  'resource',
  'status',
  'superseded_by',
];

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
  addIssue: (severity: ValidationIssue['severity'], code: string, message: string, detail?: string) => void,
  label: string,
): UsageWindow | undefined {
  if (isAbsent(raw)) return undefined;
  if (!isPlainObject(raw)) {
    addIssue('warning', 'W101', `${label} is a { from, to } mapping of timestamps (section 5.1).`);
    return undefined;
  }

  const fromRaw =
    asNonEmptyString(raw.from) ??
    (raw.from instanceof Date ? raw.from.toISOString() : undefined);
  const toRaw =
    asNonEmptyString(raw.to) ??
    (raw.to instanceof Date ? raw.to.toISOString() : undefined);

  const fromParsed = !isAbsent(raw.from) ? parseOkfTimestamp(raw.from) : null;
  const toParsed = !isAbsent(raw.to) ? parseOkfTimestamp(raw.to) : null;

  if (!isAbsent(raw.from) && !fromParsed) {
    addIssue(
      'warning',
      'W101',
      `${label}.from is an RFC 3339 date-time with an offset or a date YYYY-MM-DD (section 5).`,
      String(raw.from),
    );
  }
  if (!isAbsent(raw.to) && !toParsed) {
    addIssue(
      'warning',
      'W101',
      `${label}.to is an RFC 3339 date-time with an offset or a date YYYY-MM-DD (section 5).`,
      String(raw.to),
    );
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
  let previousDate: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('## ')) {
      const heading = line.slice(3).trim();
      if (!isoDateHeadingRe.test(heading) || !parseOkfTimestamp(heading)) {
        addIssue(
          'error',
          'E005',
          `A log.md date heading must be YYYY-MM-DD (section 9); found "${heading}" in ${docPath}.`,
        );
      } else {
        if (previousDate !== null && heading > previousDate) {
          addIssue(
            'warning',
            'W118',
            `log.md puts the newest date first (section 9); ${heading} follows ${previousDate}.`,
          );
        }
        previousDate = heading;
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

  const split = splitFrontmatter(rawContent);
  let frontmatter: Record<string, unknown> | null = null;
  let frontmatterFatalError = false;

  if (split.hasFrontmatter) {
    if (isLogFile) {
      addIssue('error', 'E006', `log.md must have no frontmatter (section 9).`);
    } else if (isIndexFile && !isRoot) {
      addIssue('error', 'E004', `An index.md below the bundle root must have no frontmatter (section 8).`);
    }

    if (split.unterminated) {
      frontmatterFatalError = true;
      addIssue(
        'error',
        'E002',
        'Frontmatter starts with "---" but has no closing "---" delimiter line (section 4).',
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
              isDup ? 'E007' : 'E002',
              isDup
                ? `Frontmatter repeats a key; keys must be unique (section 4): ${err.message}`
                : `Frontmatter does not parse as a valid YAML mapping (section 4): ${err.message}`,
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
                'E002',
                `Custom or unsupported YAML tag in frontmatter (section 4): ${warn.message}`,
              );
            }
          }
        }

        if (!frontmatterFatalError) {
          if (!doc.contents || !isMap(doc.contents)) {
            frontmatterFatalError = true;
            addIssue('error', 'E002', 'Frontmatter must parse as a YAML mapping (section 4).');
          } else {
            const jsValue = doc.toJS();
            if (isPlainObject(jsValue)) {
              frontmatter = jsValue;
            } else {
              frontmatterFatalError = true;
              addIssue('error', 'E002', 'Frontmatter must parse as a YAML mapping (section 4).');
            }
          }
        }
      } catch (err) {
        frontmatterFatalError = true;
        addIssue(
          'error',
          'E002',
          `Failed to parse YAML frontmatter (section 4): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  // Validate log.md date headings (E005) and newest-first order (W118)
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
          addIssue('warning', 'W120', 'Not a concept: the file has no frontmatter (section 3.2).');
        } else {
          addIssue(
            'warning',
            'W120',
            'Not a concept: the frontmatter has no non-empty type (section 3.2).',
          );
        }
      }
    }
  }

  // Check W117: string fields that parsed as non-string (e.g., unquoted okf_version: 0.3 or boolean)
  if (frontmatter && !frontmatterFatalError) {
    for (const key of STRING_KEYS) {
      const value = frontmatter[key];
      if (isAbsent(value)) continue;
      if (typeof value !== 'string') {
        addIssue(
          'warning',
          'W117',
          `Quote ${key}: it parses as ${typeof value}, not a string (section 4).`,
          String(value),
        );
      }
    }
  }

  // Extract root index metadata (W125)
  let okfVersion: string | undefined;
  let license: string | undefined;
  if (kind === 'root-index') {
    if (!split.hasFrontmatter) {
      addIssue(
        'warning',
        'W125',
        'Give the root index.md frontmatter with okf_version: "0.3" (section 8.1).',
      );
    } else {
      const rawVer = frontmatter?.okf_version;
      if (isAbsent(rawVer) || isBlankString(rawVer)) {
        addIssue('warning', 'W125', 'Add okf_version: "0.3" to the root index.md (section 8.1).');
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
    }
    if (frontmatter && !isAbsent(frontmatter.license) && !isBlankString(frontmatter.license)) {
      license = String(frontmatter.license).trim();
    }
  }

  // Common display metadata
  const headingTitle = extractFirstHeading(split.body);
  const fmTitle = frontmatter ? asNonEmptyString(frontmatter.title) : undefined;
  const fallbackTitle =
    kind === 'root-index'
      ? 'Bundle Index'
      : kind === 'sub-index'
        ? `${folder.split('/').pop() ?? 'Folder'} Index`
        : kind === 'log'
          ? 'Update Log'
          : getDisplayTitleFromPath(bundlePath);
  const title = fmTitle ?? headingTitle ?? fallbackTitle;
  const description = frontmatter ? asNonEmptyString(frontmatter.description) : undefined;
  const resource = frontmatter ? asNonEmptyString(frontmatter.resource) : undefined;
  const type = kind === 'concept' && frontmatter ? asNonEmptyString(frontmatter.type) : undefined;

  // Tags (§4.1, §11.2): bare single string is ONE tag (never split by commas), warn W110
  const tags: string[] = [];
  if (frontmatter && !isAbsent(frontmatter.tags)) {
    if (!Array.isArray(frontmatter.tags)) {
      const hint =
        typeof frontmatter.tags === 'string' && frontmatter.tags.includes(',')
          ? ' Consumers read a scalar string as one tag and do not split on commas.'
          : '';
      addIssue(
        'warning',
        'W110',
        `Write tags as a YAML list (sections 4.1 and 11.2).${hint}`,
        String(frontmatter.tags),
      );
    } else if (frontmatter.tags.some((item) => typeof item !== 'string')) {
      addIssue('warning', 'W110', 'Write tags as a YAML list of strings (section 4.1).');
    }

    for (const item of toList(frontmatter.tags)) {
      const s = asNonEmptyString(typeof item === 'string' ? item : String(item));
      if (s !== undefined) tags.push(s);
    }
  }

  // Status (§5.4): absent defaults to stable; unknown value warns W105
  let status = 'stable';
  let statusCanonical: OkfDocument['statusCanonical'] = 'stable';
  let statusIsDefault = true;
  if (
    kind === 'concept' &&
    frontmatter &&
    !isAbsent(frontmatter.status) &&
    !isBlankString(frontmatter.status)
  ) {
    const rawStatus = String(frontmatter.status).trim();
    status = rawStatus;
    statusIsDefault = false;
    if (rawStatus === 'draft' || rawStatus === 'stable' || rawStatus === 'deprecated') {
      statusCanonical = rawStatus;
    } else {
      statusCanonical = 'unknown';
      addIssue(
        'warning',
        'W105',
        `status must be draft, stable, or deprecated; consumers treat "${rawStatus}" as not current (section 5.4).`,
      );
    }
  }

  // superseded_by (W123 if present without status: deprecated)
  const supersededByRaw =
    frontmatter && !isAbsent(frontmatter.superseded_by)
      ? asNonEmptyString(frontmatter.superseded_by)
      : undefined;
  if (kind === 'concept' && supersededByRaw && statusCanonical !== 'deprecated') {
    addIssue(
      'warning',
      'W123',
      'superseded_by has a meaning only with status: deprecated (section 5.4).',
    );
  }

  // Freshness (§5.5, W101 / I201)
  let staleAfterRaw: string | undefined;
  let staleAfterParsed = null as OkfDocument['staleAfterParsed'];
  let freshness: FreshnessState = 'no_expiry';

  if (
    kind === 'concept' &&
    frontmatter &&
    !isAbsent(frontmatter.stale_after) &&
    !isBlankString(frontmatter.stale_after)
  ) {
    const rawVal = frontmatter.stale_after;
    staleAfterRaw = rawVal instanceof Date ? rawVal.toISOString() : String(rawVal).trim();
    const parsed = parseOkfTimestamp(rawVal);
    if (!parsed) {
      freshness = 'malformed';
      staleAfterParsed = null;
      addIssue(
        'warning',
        'W101',
        `stale_after does not parse, so consumers never treat the concept as fresh (section 5.5); found "${staleAfterRaw}".`,
      );
    } else {
      staleAfterParsed = parsed;
      freshness = nowMs >= parsed.ms ? 'stale' : 'fresh';
      if (freshness === 'stale') {
        addIssue(
          'info',
          'I201',
          `The concept is stale: stale_after ${parsed.raw} has passed (section 5.5).`,
        );
      }
    }
  }

  // generated (§5.2, W102 / W103 / W101 / W122)
  let generated: GeneratedInfo | undefined;
  if (frontmatter && !isAbsent(frontmatter.generated)) {
    if (!isPlainObject(frontmatter.generated)) {
      addIssue('warning', 'W102', 'generated must be a mapping with a by field (section 5.2).');
    } else {
      const genBy = asNonEmptyString(frontmatter.generated.by);
      if (!genBy) {
        addIssue('warning', 'W102', 'generated must be a mapping with a by field (section 5.2).');
      } else if (!isValidActor(genBy)) {
        addIssue(
          'warning',
          'W103',
          `generated.by must be an actor (<producer>/<version> or <scheme>:<id>, section 7); found "${genBy}".`,
        );
      }

      const genAtRaw = frontmatter.generated.at;
      let genAtStr: string | undefined;
      let genAtParsed = null;
      if (!isAbsent(genAtRaw) && !isBlankString(genAtRaw)) {
        genAtStr = genAtRaw instanceof Date ? genAtRaw.toISOString() : String(genAtRaw).trim();
        genAtParsed = parseOkfTimestamp(genAtRaw);
        if (!genAtParsed) {
          addIssue(
            'warning',
            'W101',
            `generated.at is an RFC 3339 date-time with an offset or a date YYYY-MM-DD (section 5); found "${genAtStr}".`,
          );
        } else if (genAtParsed.kind === 'date') {
          addIssue(
            'warning',
            'W122',
            'Write generated.at as a date-time with offset, because consumers compare it with verified[].at (section 5).',
            genAtStr,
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

  // verified & Trust Tier (§5.3, §7, W104 / W103 / W101 / W122 / I204)
  const verifiedEvents: VerificationEvent[] = [];
  if (frontmatter && !isAbsent(frontmatter.verified)) {
    const rawList = toList(frontmatter.verified);
    rawList.forEach((entry, idx) => {
      if (!isPlainObject(entry)) {
        addIssue(
          'warning',
          'W104',
          `verified[${idx}] needs by and at; consumers ignore it (section 5.2).`,
        );
        return;
      }
      const by = asNonEmptyString(entry.by);
      const atRaw = entry.at;
      const hasAt = !isAbsent(atRaw) && !isBlankString(atRaw);

      if (!by || !hasAt) {
        addIssue(
          'warning',
          'W104',
          `verified[${idx}] needs by and at; consumers ignore it (section 5.2).`,
        );
        return;
      }

      if (!isValidActor(by)) {
        addIssue(
          'warning',
          'W103',
          `verified[${idx}].by must be an actor (<producer>/<version> or <scheme>:<id>, such as human:<id>, section 7); found "${by}".`,
        );
      }

      const atParsed = parseOkfTimestamp(atRaw);
      if (!atParsed) {
        addIssue(
          'warning',
          'W101',
          `verified[${idx}].at is an RFC 3339 date-time with an offset or a date YYYY-MM-DD (section 5); found "${String(atRaw)}".`,
        );
        return;
      }

      if (atParsed.kind === 'date') {
        addIssue(
          'warning',
          'W122',
          `Write verified[${idx}].at as a date-time with offset, because consumers compare it with generated.at (section 5).`,
          atParsed.raw,
        );
      }

      const isCurrent = !generated?.atParsed || atParsed.ms >= generated.atParsed.ms;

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
  } else if (verifiedEvents.length > 0) {
    addIssue(
      'info',
      'I204',
      'No verification is current: each verified event is older than generated.at, so consumers read the concept as unverified (section 5.3).',
    );
  }

  if (kind === 'concept' && trustTier === 'unverified' && verifiedEvents.length === 0) {
    addIssue(
      'info',
      'unverified-concept',
      'Concept has no verification event (trust tier: unverified).',
    );
  }

  // usage_window (sibling of sources)
  const usageWindow = frontmatter
    ? parseUsageWindow(frontmatter.usage_window, addIssue, 'usage_window')
    : undefined;

  // sources (§5.1, W106 / W107 / W109 / W103 / W101)
  const sources: SourceEntry[] = [];
  const sourceIds = new Set<string>();
  if (frontmatter && !isAbsent(frontmatter.sources)) {
    const rawSources = toList(frontmatter.sources);
    rawSources.forEach((entry, idx) => {
      if (!isPlainObject(entry)) {
        addIssue(
          'warning',
          'W106',
          `sources[${idx}] needs a resource; consumers ignore it (section 5.1).`,
        );
        return;
      }

      const sResource = asNonEmptyString(entry.resource);
      if (!sResource) {
        addIssue(
          'warning',
          'W106',
          `sources[${idx}] needs a resource; consumers ignore it (section 5.1).`,
        );
      }

      const sId = asNonEmptyString(entry.id);
      if (sId) {
        if (sourceIds.has(sId)) {
          addIssue(
            'warning',
            'W107',
            `sources[${idx}].id "${sId}" is not unique (section 5.1).`,
          );
        }
        sourceIds.add(sId);
      }

      const sAuthor = asNonEmptyString(entry.author);
      if (sAuthor && !isValidActor(sAuthor)) {
        addIssue(
          'warning',
          'W103',
          `sources[${idx}].author must be an actor (<producer>/<version> or <scheme>:<id>, section 7); found "${sAuthor}".`,
        );
      }

      const sLastModRaw = entry.last_modified;
      let sLastModStr: string | undefined;
      let sLastModParsed = null;
      if (!isAbsent(sLastModRaw) && !isBlankString(sLastModRaw)) {
        sLastModStr =
          sLastModRaw instanceof Date ? sLastModRaw.toISOString() : String(sLastModRaw).trim();
        sLastModParsed = parseOkfTimestamp(sLastModRaw);
        if (!sLastModParsed) {
          addIssue(
            'warning',
            'W101',
            `sources[${idx}].last_modified is an RFC 3339 date-time with an offset or a date YYYY-MM-DD (section 5); found "${sLastModStr}".`,
          );
        }
      }

      const entryUsageWindow = parseUsageWindow(
        entry.usage_window,
        addIssue,
        `sources[${idx}].usage_window`,
      );

      let usageCount: number | string | undefined;
      if (typeof entry.usage_count === 'number' || typeof entry.usage_count === 'string') {
        usageCount = entry.usage_count;
        if (!entryUsageWindow && !usageWindow) {
          addIssue(
            'warning',
            'W109',
            `sources[${idx}].usage_count needs a usage_window that gives its period (section 5.1).`,
          );
        }
      }

      sources.push({
        id: sId,
        resource: sResource,
        title: asNonEmptyString(entry.title),
        author: sAuthor,
        usageCount,
        lastModified: sLastModStr,
        lastModifiedParsed: sLastModParsed,
        usageWindow: entryUsageWindow,
        extensions: collectExtensions(entry, KNOWN_SOURCE_KEYS),
      });
    });
  }

  // Body footnotes check (W108) on concepts
  if (kind === 'concept') {
    const footnoteRefs = extractFootnoteReferences(split.body);
    for (const label of footnoteRefs) {
      if (!sourceIds.has(label)) {
        addIssue(
          'warning',
          'W108',
          `Footnote [^${label}] has no sources entry with that id (section 5.1).`,
        );
      }
    }
  }

  // Unknown extension keys (I203 if missing x- prefix)
  const extensionKeys = frontmatter
    ? collectExtensions(frontmatter, KNOWN_TOP_LEVEL_KEYS)
    : {};
  const nonXExtensions = Object.keys(extensionKeys).filter((k) => !k.startsWith('x-'));
  if (kind === 'concept' && nonXExtensions.length > 0) {
    addIssue(
      'info',
      'I203',
      `Extension keys without the x- prefix: ${nonXExtensions.join(', ')} (section 4.1).`,
    );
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
