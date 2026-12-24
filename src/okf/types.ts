export type Severity = 'error' | 'warning' | 'info';

export type DocKind = 'root-index' | 'sub-index' | 'log' | 'concept' | 'non-concept';

export type TrustTier = 'unverified' | 'machine-confirmed' | 'human-reviewed';

export type FreshnessState = 'fresh' | 'stale' | 'malformed' | 'no_expiry';

export type DocHealth = 'OK' | 'Warn' | 'Error';

export interface ValidationIssue {
  id: string;
  severity: Severity;
  code: string;
  message: string;
  docPath: string;
  detail?: string;
}

export interface ParsedTimestamp {
  raw: string;
  ms: number;
  isoUtc: string;
  kind: 'date' | 'date-time';
}

export interface UsageWindow {
  from?: string;
  to?: string;
  fromParsed?: ParsedTimestamp | null;
  toParsed?: ParsedTimestamp | null;
}

export interface SourceEntry {
  id?: string;
  resource?: string;
  title?: string;
  author?: string;
  usageCount?: number | string;
  lastModified?: string;
  lastModifiedParsed?: ParsedTimestamp | null;
  usageWindow?: UsageWindow;
  resolvedPath?: string | null;
  extensions: Record<string, unknown>;
}

export interface VerificationEvent {
  by: string;
  at: string;
  atParsed: ParsedTimestamp;
  isCurrent: boolean;
  actorKind: 'human' | 'team' | 'tool';
  extensions: Record<string, unknown>;
}

export interface GeneratedInfo {
  by?: string;
  at?: string;
  atParsed?: ParsedTimestamp | null;
  extensions: Record<string, unknown>;
}

export interface SupersededByInfo {
  raw: string;
  resolvedPath: string | null;
  exists: boolean;
  escapesRoot: boolean;
}

export interface BacklinkEntry {
  fromPath: string;
  fromTitle: string;
  fromKind: DocKind;
  fromType?: string;
  relation: 'body link' | 'resource' | 'source' | 'superseded_by';
}

export interface OkfDocument {
  /** Bundle-relative POSIX path, e.g. "roles/example-role-profile.md" */
  path: string;
  /** Folder path relative to okf/ root ("" for root, "roles", "evidence", etc.) */
  folder: string;
  /** File basename, e.g. "example-role-profile.md" */
  filename: string;
  kind: DocKind;
  /** Raw file text */
  rawContent: string;
  /** Markdown body after frontmatter (or full content if no frontmatter) */
  body: string;
  /** Raw frontmatter YAML string if present */
  rawFrontmatterText: string | null;
  /** Whether frontmatter delimiters were present */
  hasFrontmatter: boolean;
  /** Parsed YAML mapping (preserved as-is, including unknown keys) */
  frontmatter: Record<string, unknown> | null;
  /** Root index metadata */
  okfVersion?: string;
  license?: string;
  /** Concept & display fields */
  type?: string;
  title: string;
  description?: string;
  resource?: string;
  resourceResolvedPath?: string | null;
  tags: string[];
  /** Status handling (§5.4) */
  status: string;
  statusCanonical: 'draft' | 'stable' | 'deprecated' | 'unknown';
  statusIsDefault: boolean;
  supersededBy?: SupersededByInfo;
  /** Freshness (§5.5) */
  staleAfterRaw?: string;
  staleAfterParsed?: ParsedTimestamp | null;
  freshness: FreshnessState;
  /** Attribution & provenance (§5.1–§5.3) */
  generated?: GeneratedInfo;
  verifiedEvents: VerificationEvent[];
  trustTier: TrustTier;
  usageWindow?: UsageWindow;
  sources: SourceEntry[];
  /** Unknown top-level keys preserved for transparency */
  extensionKeys: Record<string, unknown>;
  /** Health derived from validation issues */
  issues: ValidationIssue[];
  health: DocHealth;
  /** Searchable plain text */
  searchText: string;
}

export interface BundleSummary {
  conformant: boolean;
  totalDocuments: number;
  totalConcepts: number;
  totalNonConcepts: number;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  unverifiedCount: number;
  staleCount: number;
  draftCount: number;
  stableCount: number;
  deprecatedCount: number;
}

export interface OkfBundle {
  title: string;
  description: string;
  okfVersion?: string;
  documents: OkfDocument[];
  byPath: Map<string, OkfDocument>;
  folders: string[];
  backlinksByPath: Map<string, BacklinkEntry[]>;
  allIssues: ValidationIssue[];
  summary: BundleSummary;
}
