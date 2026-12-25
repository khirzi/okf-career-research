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
- **Subdirectory `index.md` files** (`roles/index.md`, `evidence/index.md`, `insights/index.md`, and any future subfolder):
  - MUST NOT contain YAML frontmatter.
  - List each entry as `* [Title](filename.md) - description`, copying the description from the concept's frontmatter.
- **`log.md` files** (at root or any subdirectory):
  - MUST NOT contain YAML frontmatter.
  - Use ISO 8601 date headings in the exact format `## YYYY-MM-DD`, ordered **newest first**.

## 4. Concept Files & Folder Structure

A **concept** is any non-reserved `.md` file under `okf/` whose YAML frontmatter contains a non-empty `type` string.

Organize concepts into these subfolders (each with its own `index.md` without frontmatter):

- `okf/roles/` — role and career profiles (`type: Role Profile`)
- `okf/evidence/` — summaries of reports, papers, and external references (`type: Research Note`)
- `okf/insights/` — hypotheses and synthesis derived from AI discussions (`type: Career Insight`)
- `okf/references/` — optional future folder for supporting assets or copies of external material

## 5. YAML Frontmatter Syntax (SPEC §4)

- Encode all files as UTF-8.
- Frontmatter MUST begin on the first line with an exact `---` delimiter line and end at the next exact `---` delimiter line.
- Must be a valid **YAML 1.2 core-schema mapping**.
- **No duplicate keys** anywhere in the mapping.
- **Quote** number-like or boolean-like string values (for example, `okf_version: "0.3"`), actors, and all timestamp/date values (for example, `"2026-12-24T00:00:00Z"` or `"2026-12-24"`).
- Do NOT use custom YAML tags (e.g., `!tag`).
- When editing an existing file, avoid re-serializing unchanged values or stripping unrecognized extension keys.

## 6. Required & Standard Fields (SPEC §4.1, §5, §7)

- `type` *(required for concepts)*: short human-readable concept category (e.g., `Role Profile`, `Research Note`, `Career Insight`). Unknown values are tolerated by consumers.
- `title` *(optional)*: human display title for the concept.
- `description` *(optional)*: concise one-sentence summary.
- `resource` *(optional)*: canonical URI or `/...` bundle path if the concept is bound to a specific asset.
- `tags` *(optional)*: YAML list of short strings (e.g., `[example, starter]`). Never use comma-separated strings (consumers read a scalar `tags` value as a single tag).
- `status` *(optional)*: one of `draft`, `stable`, or `deprecated`.
  - For normal `stable` concepts, **omit `status`** (absent defaults to `stable`).
  - Use `status: draft` for incomplete concepts or those needing owner review.
  - When retiring or moving a concept, keep the original file and its `verified` history, set `status: deprecated`, and set `superseded_by` to the replacement concept path (leading `/` from bundle root).
- `stale_after` *(optional)*: RFC 3339 date-time with timezone offset OR `YYYY-MM-DD`. **Never invent a date when unknown.** Leave omitted when no review/refresh cycle is known.
- `sources` *(optional)*: list of source entries supporting the concept. Each entry MUST include `resource` (an absolute URL, a `/...` bundle path, or a scope descriptor with spaces such as `"AI discussion - career exploration"`).
  - Give each entry a stable `id` (required whenever the body cites the source via `[^id]`) and a `title`.
  - Optional keys per entry: `author` (actor form), `usage_count`, `last_modified`. Add them only when you have real values.
  - Every `usage_count` requires a `usage_window: { from, to }` sibling of `sources` (or per-entry override).
- **Per-claim attribution (SPEC §4.2, §5.1)**:
  - Use Markdown footnotes `[^id]` matching a unique `sources[].id`, with corresponding `[^id]: ...` definitions.
  - Do **NOT** use numbered footnote labels like `[^1]`.
  - Do **NOT** add a separate manual "Citations" or "References" list section duplicating `sources` in the body.
- `generated` *(optional)*: record of generation/last material edit:
  ```yaml
  generated:
    by: "google-ai-studio-build/gemini"
    at: "YYYY-MM-DDTHH:MM:SSZ"
  ```
  - Always write `generated.at` as a full RFC 3339 date-time with offset (not date-only).
  - Update `generated.at` **only on meaningful changes in content** — keep it unchanged for formatting, whitespace, typo, link fixes, or moves/renames.
- `verified` *(optional)*:
  - **NEVER populate `verified` automatically** when creating or editing notes from AI discussions.
  - **ALWAYS ask the user for their explicit `human:<id>`** every time they confirm content against the primary source and ask to record a verification. Never assume a default ID (such as `human:owner`) and never infer an ID from machine settings, login names, emails, or git config. Without an explicit ID, record no verification and explain why.
  - Write `verified[].at` as a full RFC 3339 date-time with offset.
  - Always preserve existing `verified` entries as history; a verification event older than `generated.at` stays visible as "verified before the last change" and no longer contributes to the current trust tier.
  - Trust tier rule: only a current `human:<id>` event yields `human-reviewed`. Current `team:<id>`, `process:<id>`, or `<producer>/<version>` actors yield `machine-confirmed`. No current event yields `unverified`.
- **Extension keys (SPEC §4.1)**:
  - Preserve any unknown keys at all nesting levels.
  - Prefer the `x-<producer>-<name>` naming convention for custom keys.

## 7. Links & Paths (SPEC §6)

- Use standard Markdown links `[label](target)`. Do **NOT** use `[[wikilinks]]`.
- Treat targets as URI references: percent-encode spaces (e.g., `%20`), ignore `#fragment` when resolving files, and preserve case sensitivity.
- **Body links**: write **relative** to the containing file (e.g., `../evidence/example-research-note.md`), so links render cleanly on GitHub and inside the viewer.
- **Frontmatter path fields** (`resource`, `sources[].resource`, `superseded_by`): write with a **leading `/`** from the `okf/` bundle root (e.g., `/roles/example-role-profile.md`), except absolute URLs and space-containing scope descriptors.
- Link only to concepts that exist or are created in the same run. Never link to paths that traverse outside the `okf/` bundle root.

## 8. Maintenance Workflow (`okf-generate`)

Whenever creating, materially updating, moving, or retiring a concept:

1. Read `okf/index.md` and `okf/log.md` first (and note `okf_version`).
2. Create or edit the concept file in `roles/`, `evidence/`, or `insights/`, keeping unknown extension keys, `verified` history, and human-written prose intact.
3. Do NOT add `verified` entries unless the user explicitly confirmed verification against the primary source **and** stated their `human:<id>`.
4. Update the affected subdirectory `index.md` (no frontmatter) and keep `okf/index.md` updated while preserving its existing frontmatter (`okf_version`, `title`, `description`, `license`).
5. Add a concise dated bullet in `okf/log.md` under today's `## YYYY-MM-DD` heading (newest date first), describing what changed.
6. Run/review the built-in OKF v0.3 validator in the app preview and report back:
   - files created or changed,
   - concepts marked `draft` or `deprecated`,
   - concepts that now need a new verification,
   - facts that could not be sourced,
   - the validation result (errors, warnings, and info findings).

## 9. Answering Questions from the Bundle (`okf-consume`)

When answering questions about the user's career research from `okf/`:

1. **Progressive disclosure**: read `okf/index.md` first, then only the relevant subdirectory `index.md` files and concept documents. Do not load the entire bundle when unnecessary.
2. **Do not modify the bundle** while answering questions. Label any statement from general knowledge clearly as general knowledge.
3. **Evaluate trust, status, and freshness** for every concept used (derived from current `verified` events, `status`, and `stale_after` — treating malformed `stale_after` as stale).
4. **Source credibility**: weigh `author` (authority), `usage_count` over `usage_window` (order-of-magnitude liveness), and `last_modified` (recency) as facts, not scores.
5. **Conflict resolution order** (first difference decides):
   1. Current status (`stable` or `draft`) over `deprecated` or unknown status.
   2. Higher trust tier (`human-reviewed` > `machine-confirmed` > `unverified`).
   3. Fresh (not stale) over stale.
   4. Later `generated.at`.
   Report any conflict and explain the choice made.
6. **Answer format**: give the direct answer first, then include:
   - **Concepts used:** each concept ID with its exact trust tier (`unverified`, `machine-confirmed`, or `human-reviewed`), status, and freshness.
   - **Citations:** for each supporting footnote `[^id]`, the `title` and `resource` from `sources`.
   - **Gaps:** parts of the question not covered by the bundle.

## 10. Official OKF Skills & References

Local verbatim excerpts from the canonical OKF v0.3 repository (`open-knowledge-format/open-knowledge-format`, commit `dfef2d1572aba0f9a1b7d305f6cf02836b62cce1`, retrieved `2026-12-24`) are stored outside `okf/` for reference:

- [`skills/okf-generate/SKILL.md`](skills/okf-generate/SKILL.md) — consult when creating, updating, migrating, retiring (`status: deprecated` + `superseded_by`), or auditing files in `okf/`.
  - [`skills/okf-generate/references/frontmatter.md`](skills/okf-generate/references/frontmatter.md)
  - [`skills/okf-generate/references/templates.md`](skills/okf-generate/references/templates.md)
- [`skills/okf-consume/SKILL.md`](skills/okf-consume/SKILL.md) — consult when answering questions about career research from `okf/`.
  - [`skills/okf-consume/references/trust.md`](skills/okf-consume/references/trust.md)

> **Browser environment note:** Local Python helper scripts referenced upstream (`scripts/validate.py` and `scripts/scan.py`) are not bundled in Tab Build's browser environment. Use this app's built-in OKF v0.3 validator during browser preview (which mirrors `validate.py`'s non-database `E00x`, `W1xx`, and `I2xx` codes). `validate.py` may be run later via GitHub Actions.
