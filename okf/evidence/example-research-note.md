---
type: Research Note
title: "Example Research Note"
description: "Starter draft demonstrating external source metadata and footnote-based per-claim attribution."
status: draft
tags:
  - example
  - starter
sources:
  - id: example-report
    resource: "https://example.com/career-report"
    title: "Example Career Report"
generated:
  by: "google-ai-studio-build/gemini"
  at: "2026-12-24T00:00:00Z"
---

# Example Research Note

> **Starter Example:** This note uses a placeholder URL (`example.com`) solely to demonstrate how OKF v0.3 tracks external evidence and footnotes. It contains no real labor market findings.

## Summary

Replace this note with concise, factual summaries of industry reports, labor market studies, academic papers, or practitioner essays. Keep each factual claim tied to a matching `sources[].id` entry using standard Markdown footnotes.

## Sample Claim with Attribution

In real research notes, state one verifiable finding per sentence and attach its footnote marker immediately after the claim [^example-report]. Do not add a separate manual citations list section at the end of the note — the structured `sources` frontmatter list and Markdown footnote definitions handle attribution cleanly.

[^example-report]: Placeholder reference pointing to `https://example.com/career-report` to illustrate how footnote IDs match `sources[].id`.
