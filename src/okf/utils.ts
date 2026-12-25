import type { ParsedTimestamp } from './types';

export function isAbsent(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string' && value === '') return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
}

export function isBlankString(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

export function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

/**
 * Accept bare single-item values for list fields (tags, sources, verified)
 * as 1-element lists. Never splits strings by commas.
 */
export function toList(value: unknown): unknown[] {
  if (isAbsent(value)) return [];
  if (Array.isArray(value)) return value;
  return [value];
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

const FULL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const RFC3339_DT_RE =
  /^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?([Zz]|[+-]\d{2}:\d{2})$/;

/**
 * Strict OKF v0.3 timestamp parser (§5):
 * Accepts quoted strings or YAML-native Date instances matching:
 * - RFC 3339 full-date (YYYY-MM-DD), interpreted as 00:00:00Z
 * - RFC 3339 date-time WITH timezone offset (Z or ±HH:MM)
 * Rejects date-times without timezone offset as malformed.
 */
export function parseOkfTimestamp(value: unknown): ParsedTimestamp | null {
  if (value instanceof Date) {
    const ms = value.getTime();
    if (Number.isNaN(ms)) return null;
    const iso = value.toISOString();
    return { raw: iso, ms, isoUtc: iso, kind: 'date-time' };
  }

  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;

  const dateMatch = FULL_DATE_RE.exec(raw);
  if (dateMatch) {
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    const ms = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
    return {
      raw,
      ms,
      isoUtc: new Date(ms).toISOString().replace('.000Z', 'Z'),
      kind: 'date',
    };
  }

  const dtMatch = RFC3339_DT_RE.exec(raw);
  if (dtMatch) {
    const year = Number(dtMatch[1]);
    const month = Number(dtMatch[2]);
    const day = Number(dtMatch[3]);
    const hour = Number(dtMatch[4]);
    const minute = Number(dtMatch[5]);
    const second = Number(dtMatch[6]);
    const fracStr = dtMatch[7] ?? '';
    const offsetStr = dtMatch[8];

    if (!isValidCalendarDate(year, month, day)) return null;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 60) {
      return null;
    }

    let offsetMs = 0;
    if (offsetStr !== 'Z' && offsetStr !== 'z') {
      const sign = offsetStr[0] === '+' ? 1 : -1;
      const offH = Number(offsetStr.slice(1, 3));
      const offM = Number(offsetStr.slice(4, 6));
      if (offH > 23 || offM > 59) return null;
      offsetMs = sign * (offH * 60 + offM) * 60 * 1000;
    }

    const millis = fracStr ? Math.round(Number(`0.${fracStr}`) * 1000) : 0;
    const clampedSec = Math.min(second, 59);
    const utcMs = Date.UTC(year, month - 1, day, hour, minute, clampedSec, millis) - offsetMs;
    if (Number.isNaN(utcMs)) return null;

    return {
      raw,
      ms: utcMs,
      isoUtc: new Date(utcMs).toISOString().replace('.000Z', 'Z'),
      kind: 'date-time',
    };
  }

  return null;
}

export interface PathResolution {
  isExternal: boolean;
  isFragmentOnly: boolean;
  escapesRoot: boolean;
  resolvedPath: string | null;
  fragment: string | null;
  decodeError: boolean;
}

const URI_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

export function isExternalUri(target: string): boolean {
  return URI_SCHEME_RE.test(target.trim());
}

/**
 * Resolve a Markdown or frontmatter URI reference against the OKF bundle root.
 * - Leading "/" resolves from okf/ bundle root.
 * - Otherwise resolves from the directory of `fromDocPath`.
 * - Ignores #fragment and ?query when locating files.
 * - Percent-decodes URI references.
 * - Case-sensitive.
 * - Never permits traversal outside okf/ root.
 */
export function resolveBundlePath(rawTarget: string, fromDocPath: string): PathResolution {
  const trimmed = rawTarget.trim();
  if (!trimmed) {
    return {
      isExternal: false,
      isFragmentOnly: true,
      escapesRoot: false,
      resolvedPath: null,
      fragment: null,
      decodeError: false,
    };
  }

  if (trimmed.startsWith('#')) {
    return {
      isExternal: false,
      isFragmentOnly: true,
      escapesRoot: false,
      resolvedPath: fromDocPath,
      fragment: trimmed.slice(1),
      decodeError: false,
    };
  }

  if (isExternalUri(trimmed) || trimmed.startsWith('//')) {
    return {
      isExternal: true,
      isFragmentOnly: false,
      escapesRoot: false,
      resolvedPath: null,
      fragment: null,
      decodeError: false,
    };
  }

  const hashIdx = trimmed.indexOf('#');
  const fragment = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : null;
  const withoutFragment = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;

  const queryIdx = withoutFragment.indexOf('?');
  const pathPart = queryIdx >= 0 ? withoutFragment.slice(0, queryIdx) : withoutFragment;

  if (!pathPart) {
    return {
      isExternal: false,
      isFragmentOnly: true,
      escapesRoot: false,
      resolvedPath: fromDocPath,
      fragment,
      decodeError: false,
    };
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    return {
      isExternal: false,
      isFragmentOnly: false,
      escapesRoot: false,
      resolvedPath: null,
      fragment,
      decodeError: true,
    };
  }

  const isRooted = decoded.startsWith('/');
  const baseSegments = isRooted
    ? []
    : fromDocPath
        .split('/')
        .slice(0, -1)
        .filter(Boolean);

  const incomingSegments = decoded.split('/').filter(Boolean);
  const resolved: string[] = [...baseSegments];

  for (const seg of incomingSegments) {
    if (seg === '.') continue;
    if (seg === '..') {
      if (resolved.length === 0) {
        return {
          isExternal: false,
          isFragmentOnly: false,
          escapesRoot: true,
          resolvedPath: null,
          fragment,
          decodeError: false,
        };
      }
      resolved.pop();
    } else {
      resolved.push(seg);
    }
  }

  const finalPath = resolved.join('/');
  return {
    isExternal: false,
    isFragmentOnly: false,
    escapesRoot: false,
    resolvedPath: finalPath || null,
    fragment,
    decodeError: false,
  };
}

/**
 * Extract standard Markdown link targets from body text while ignoring
 * fenced code blocks, inline code spans, and [[wikilinks]].
 */
export function extractMarkdownLinks(markdown: string): string[] {
  const targets: string[] = [];
  // Remove fenced code blocks (``` or ~~~)
  const withoutFenced = markdown.replace(/^(```|~~~)[\s\S]*?^\1[ \t]*$/gm, '');
  // Remove inline code spans
  const cleaned = withoutFenced.replace(/`[^`\n]+`/g, '');

  // Inline links: [label](target) or [label](<target> "title") — ignore image links ![...]
  const inlineLinkRe = /(?<!!)\[[^\]]*\]\(\s*(?:<([^>]+)>|([^)\s]+))(?:\s+["'][^"']*["'])?\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = inlineLinkRe.exec(cleaned)) !== null) {
    const target = (match[1] ?? match[2] ?? '').trim();
    if (target) targets.push(target);
  }

  // Reference-style link definitions: [label]: target "title"
  const refDefRe = /^\[[^\]^][^\]]*\]:\s*(?:<([^>]+)>|(\S+))/gm;
  while ((match = refDefRe.exec(cleaned)) !== null) {
    const target = (match[1] ?? match[2] ?? '').trim();
    if (target) targets.push(target);
  }

  return targets;
}

export function formatUtcDate(ts: ParsedTimestamp): string {
  if (ts.kind === 'date') {
    return ts.raw;
  }
  return ts.isoUtc.replace('T', ' ').replace('Z', ' UTC');
}

export function getDisplayTitleFromPath(filePath: string): string {
  const base = filePath.split('/').pop() ?? filePath;
  const stem = base.replace(/\.md$/i, '');
  return stem
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function extractFirstHeading(markdown: string): string | undefined {
  const withoutFenced = markdown.replace(/^(```|~~~)[\s\S]*?^\1[ \t]*$/gm, '');
  const match = /^#\s+(.+)$/m.exec(withoutFenced);
  return match ? match[1].trim() : undefined;
}

const ACTOR_RE = /^([^\s/:]+\/\S+|[A-Za-z][A-Za-z0-9+.-]*:\S+)$/;
const SPDX_RE = /^[A-Za-z0-9.+-]+( (AND|OR|WITH) [A-Za-z0-9.+-]+)*$/;
const FOOTNOTE_REF_RE = /\[\^([^\]\s]+)\]/g;
const FOOTNOTE_DEF_LINE_RE = /^\s*\[\^[^\]\s]+\]:/;

export function isValidActor(value: unknown): boolean {
  return typeof value === 'string' && ACTOR_RE.test(value);
}

export function isValidSpdx(value: string): boolean {
  return SPDX_RE.test(value.trim());
}

/**
 * Per OKF v0.3 trust.md §Paths #6:
 * A sources[].resource containing whitespace (and no URI scheme) is a scope
 * descriptor (e.g. "AI discussion - starter example"), not a bundle path.
 */
export function isScopeDescriptor(resource: string): boolean {
  const trimmed = resource.trim();
  if (isExternalUri(trimmed) || trimmed.startsWith('//')) return false;
  return /\s/.test(trimmed);
}

/**
 * Extract unique footnote reference labels ([^label]) from prose lines,
 * ignoring fenced code blocks, inline code spans, and footnote definition lines.
 */
export function extractFootnoteReferences(markdown: string): string[] {
  const withoutFenced = markdown.replace(/^(```|~~~)[\s\S]*?^\1[ \t]*$/gm, '');
  const labels: string[] = [];
  const seen = new Set<string>();

  for (const line of withoutFenced.split('\n')) {
    if (FOOTNOTE_DEF_LINE_RE.test(line)) continue;
    const cleaned = line.replace(/`[^`\n]*`/g, '');
    FOOTNOTE_REF_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = FOOTNOTE_REF_RE.exec(cleaned)) !== null) {
      const label = match[1];
      if (!seen.has(label)) {
        seen.add(label);
        labels.push(label);
      }
    }
  }

  return labels;
}

