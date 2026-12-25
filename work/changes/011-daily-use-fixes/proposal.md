---
id: 011-daily-use-fixes
status: done # draft | approved | in-progress | done | dropped
merged: 2026-12-25
---

# Fixes from five weeks of daily use (0.16.2)

## Why
Five weeks in a production ERP showed checks that report the wrong thing or stay silent (`work/proposals/002-evolve-from-daily-use.md`, section A). A check that is wrong every time gets ignored.

## What changes
- In: F1–F11 of proposal 002, plus one found on the way: `prodfix new` wrote headers without the colon (`@summary …`), so its own scripts counted as undocumented.
- Out: the new features (N1–N8), and the PGlite harness.

## Assumed business rules
- none (kit behaviour only)

## Capabilities
- `preflight` (new), `guardrails` (new), `scripts` (new), `session` (new), `knowledge` (new)
- `qa`: R6 modified · `database`: R7 modified

## Open questions
- [x] Q1 Scope → "go with 0.16.2 first" (user, 2026-12-25)

## Links
- Source: `work/proposals/002-evolve-from-daily-use.md` A
