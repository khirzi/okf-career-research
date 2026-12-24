# AGENTS.md — Ideal Career Research (OKF v0.3 Bundle)

This document defines the rules and maintenance workflow for this repository's Open Knowledge Format (OKF) v0.3 knowledge bundle, following the official OKF v0.3 specification (`github.com/open-knowledge-format/open-knowledge-format`, `SPEC.md`).

## 1. Language Policy

- The user may interact or paste raw notes in **Indonesian** or **English**.
- Always reply to the user in the **same language** the user used.
- Always write and update all `okf/` files, `AGENTS.md`, and application UI/code in **clear English** (preserving proper nouns and verbatim quotes where needed).

## 2. Bundle Root & Repository Boundary

- The portable OKF v0.3 bundle root is `okf/`.
- Never place application code, scripts, configuration files, or build artifacts inside `okf/`.
- Dot-files and dot-directories (names starting with `.`) inside `okf/` are ignored by OKF consumers and should not contain knowledge records.

## 3. Reserved Filenames (`index.md` and `log.md`)

- `index.md` and `log.md` are **reserved filenames at all directory levels** under `okf/`. Never use them as concept files.
- **Bundle-root `okf/index.md`**:
  - Is the only reserved file that MAY contain YAML frontmatter.
  - Standard bundle metadata keys: `okf_version: "0.3"`, `title`, `description`, and optional `license`.
  - Do NOT add a `type` field to `okf/index.md`.
  - Always preserve existing bundle metadata when updating `okf/index.md`.
- **Subdirectory `index.md` files** (if added):
  - MUST NOT contain YAML frontmatter.
- **`log.md` files** (at root or any subdirectory):
  - MUST NOT contain YAML frontmatter.
  - Use ISO 8601 date headings in the exact format `## YYYY-MM-DD`, ordered newest first.

## 4. Concept Files & Folder Structure

A **concept** is any non-reserved `.md` file under `okf/` whose YAML frontmatter contains a non-empty `type` string.

Organize concepts into these subfolders:

- `okf/roles/` — role and career profiles (`type: Role Profile`)
- `okf/evidence/` — summaries of reports, papers, and external references (`type: Research Note`)
- `okf/insights/` — hypotheses and synthesis derived from AI discussions (`type: Career Insight`)
- `okf/references/` — optional future folder for supporting assets or copies of external material

## 5. YAML Frontmatter Syntax (SPEC §4)

- Encode all files as UTF-8.
- Frontmatter MUST begin on the first line with an exact `---` delimiter line and end at the next exact `---` delimiter line.
- Must be a valid **YAML 1.2 core-schema mapping**.
- **No duplicate keys** anywhere in the mapping.
- **Quote** number-like or boolean-like string values (for example, `okf_version: "0.3"`) and all timestamp/date values (for example, `"2026-12-24T00:00:00Z"` or `"2026-12-24"`).
- Do NOT use custom YAML tags (e.g., `!tag`).
- When editing an existing file, avoid re-serializing unchanged values or stripping unrecognized extension keys.

## 6. Required & Standard Fields (SPEC §4.1, §5, §7)

- `type` *(required for concepts)*: short human-readable concept category (e.g., `Role Profile`, `Research Note`, `Career Insight`). Unknown values are tolerated by consumers.
- `title` *(optional)*: human display title for the concept.
- `description` *(optional)*: concise one-sentence summary.
- `resource` *(optional)*: canonical URI or bundle path if the concept is bound to a specific asset.
- `tags` *(optional)*: YAML list of short strings (e.g., `[example, starter]`). Never use comma-separated strings.
- `status` *(optional)*: one of `draft`, `stable`, or `deprecated`. When absent, consumers treat the concept as `stable`.
  - When retiring or moving a concept, keep the original file, set `status: deprecated`, and optionally set `superseded_by` to the replacement concept path (prefer `/...` from bundle root or a valid relative path).
- `stale_after` *(optional)*: RFC 3339 date-time with timezone offset OR `YYYY-MM-DD`. **Never invent a date when unknown.** Leave omitted when no expiry date is known.
- `sources` *(optional)*: list of source entries supporting the concept. Each entry MUST include `resource` (an absolute URL, a bundle path, or a scope descriptor such as `"AI discussion session - career exploration"`).
  - Optional keys per entry: `id`, `title`, `author` (actor form), `usage_count`, `last_modified`.
  - `usage_window: { from, to }` sits as a sibling key of `sources` (or as a per-entry override inside a source item).
- **Per-claim attribution (SPEC §4.2, §5.1)**:
  - Use Markdown footnotes `[^id]` matching `sources[].id`, with corresponding `[^id]: ...` definitions.
  - Do NOT add a separate manual "Citations" or "References" list section duplicating `sources` in the body.
- `generated` *(optional)*: record of generation/last material edit:
  ```yaml
  generated:
    by: "google-ai-studio-build/gemini"
    at: "YYYY-MM-DDTHH:MM:SSZ"
  ```
  Update `generated.at` only on meaningful content changes — not on trivial formatting, typo, or link fixes.
- `verified` *(optional)*:
  - **NEVER populate `verified` automatically** when creating or editing notes from AI discussions.
  - Only append `{ by: "human:owner", at: "YYYY-MM-DDTHH:MM:SSZ" }` when the user explicitly confirms they verified the content against the primary source.
  - Trust tier rule: only `human:<id>` actors yield the `human-reviewed` trust tier. `team:<id>`, tool, or process actors yield `machine-confirmed`. No current verification event yields `unverified`.
- **Extension keys (SPEC §4.1)**:
  - Preserve any unknown keys at all nesting levels.
  - When introducing custom keys, prefer the `x-<producer>-<name>` naming convention.

## 7. Links & Paths (SPEC §6)

- Use standard Markdown links `[label](target)`. Do **NOT** use `[[wikilinks]]`.
- Treat targets as URI references: percent-encode spaces (e.g., `%20`), ignore `#fragment` when resolving files, and preserve case sensitivity.
- A leading `/` resolves from the `okf/` bundle root (e.g., `/roles/example-role-profile.md`).
- Relative paths resolve from the directory containing the linking file (e.g., `../evidence/example-research-note.md`).
- Never link to paths that traverse outside the `okf/` bundle root.

## 8. Maintenance Workflow

Whenever creating or materially updating a concept:

1. Create or edit the concept file in the appropriate subfolder (`roles/`, `evidence/`, or `insights/`), maintaining valid OKF v0.3 frontmatter and preserving unknown extension keys.
2. Do NOT add `verified` entries unless the user explicitly confirms verification against the primary source.
3. Update the link and one-sentence description in `okf/index.md` while preserving its existing frontmatter (`okf_version`, `title`, `description`, `license`).
4. Add a concise dated bullet in `okf/log.md` under today's `## YYYY-MM-DD` heading (newest date first), describing what changed.
