---
id: 015-knowledge-recall
status: done # draft | approved | in-progress | done | dropped
merged: 2026-12-25
---

# Knowledge that arrives when it's needed

## Why
A project with about 160 entries can't show them all at session start, and the agent has to remember to search for the rest.

## What changes
- In: a `UserPromptSubmit` hook that adds up to 3 one-line pointers to matching entries; `pin: true`; a shorter session start.
- Out: any model call, embeddings, or adding an entry's full text.

## Capabilities
- `knowledge` — R2, R3 added
- `session` — R2 modified (counts and pinned entries instead of names)

## Assumed business rules
- none

## Before release
Replay the daily project's real prompts and read the results: no pointer is better than a wrong one. The replay stays local.

## Links
- Source: `work/proposals/002-evolve-from-daily-use.md` N3
