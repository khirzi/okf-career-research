# AGENTS.md — Ideal Career Research (OKF v0.3)

This repository hosts a personal **Open Knowledge Format (OKF) v0.3** knowledge bundle for Ideal Career Research. This file holds **local project rules and skill routing only**; full OKF v0.3 procedures and field rules live in the verbatim upstream skill files under `skills/` (pinned to `open-knowledge-format/open-knowledge-format`, commit `dfef2d1572aba0f9a1b7d305f6cf02836b62cce1`).

## 1. Language Policy

- The user may interact or paste raw notes in **Indonesian** or **English**.
- Reply to the user in the **same language** the user used.
- Always write and update all `okf/` files, `AGENTS.md`, and application UI/code in **clear English** (preserving proper nouns and verbatim quotes where needed).

## 2. Bundle Root & Local Structure

- The portable OKF v0.3 bundle root is `okf/`. Never place app code, scripts, or config inside `okf/`. Dot-files and dot-directories inside `okf/` are ignored.
- Organize concepts in these subfolders (each with its own frontmatter-free `index.md`):
  - `okf/roles/` — role and career profiles (`type: Role Profile`)
  - `okf/evidence/` — summaries of reports, papers, and external references (`type: Research Note`)
  - `okf/insights/` — hypotheses and synthesis derived from AI discussions (`type: Career Insight`)
  - `okf/references/` — optional future folder for supporting assets or copies of external material
- Record chronological bundle changes in `okf/log.md` (no frontmatter, `## YYYY-MM-DD`, newest date first).

## 3. Mandatory Skill Routing

Before acting on `okf/`, **read the matching local skill file first** and follow it as the single source of truth:

- **Creating, updating, moving, retiring, migrating, recording a verification, or auditing `okf/`**:
  - Read [`skills/okf-generate/SKILL.md`](skills/okf-generate/SKILL.md)
  - Field details: [`skills/okf-generate/references/frontmatter.md`](skills/okf-generate/references/frontmatter.md)
  - Concept templates: [`skills/okf-generate/references/templates.md`](skills/okf-generate/references/templates.md)
  - Legacy v0.1/v0.2 migration: [`skills/okf-generate/references/migration.md`](skills/okf-generate/references/migration.md)
- **Answering questions from `okf/`** (read-only):
  - Read [`skills/okf-consume/SKILL.md`](skills/okf-consume/SKILL.md)
  - Trust, freshness, conflict, path, and value rules: [`skills/okf-consume/references/trust.md`](skills/okf-consume/references/trust.md)

## 4. Local Environment Overrides

- **Authorship actor**: use `generated.by: "google-ai-studio-build/gemini"`.
- **Verification guardrail**: never populate `verified` automatically and never assume a default ID (such as `human:owner`). Always ask the user for their explicit `human:<id>` per `okf-generate` Rule 4.
- **No Python CLI in browser preview**: `scripts/validate.py` and `scripts/scan.py` are not bundled in this browser environment.
  - Instead of `validate.py`, use the app's built-in OKF v0.3 validator during preview (mirrors non-database `E00x`, `W1xx`, and `I2xx` codes). `validate.py` may be run later via GitHub Actions.
  - Instead of `scan.py`, use progressive disclosure: read `okf/index.md` first, then only the relevant subdirectory `index.md` files and concepts.
- **Non-database scope**: BigQuery, SQL, *Attested Computation*, and cloud catalog connector rules are intentionally omitted from local skill excerpts.
