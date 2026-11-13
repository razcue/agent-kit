---
id: 009-parked-work
status: done # draft | approved | in-progress | done | dropped
merged: 2026-11-13
---

# Parked work that survives topic and branch switches

## Why
In eaerp one session ran for 3 weeks (335 prompts, about 20 compactions), switching between bots, hotfixes and conciliación. "Where did we stop?" was asked 9 times, and a hotfix branch overwrote the resume point of the feature branch. The work state belongs in `work/`, not in a compressed transcript (proposal 001, P3).

## What changes
- In:
  - A `parked` status for features and changes. Frontmatter `branch`, `parked` (date), `note` (where it stopped) and `parkedFrom` (the status to return to).
  - `work.mjs park <id> [--note]` and `work.mjs resume <id | words>`, also available as `agent-kit work park|resume`.
  - The `feature` and `spec` skills park the active item automatically when a request opens other work, and say so in one line.
  - Session context: a **Parked** list, current branch first.
  - Checkpoints per branch (`.agent-kit/checkpoints/<branch>.json`). Resume uses the current branch's checkpoint.
  - After a compaction (SessionStart `source: "compact"`), one line suggesting `/clear`, naming the active item.
- Out:
  - Detecting topic switches in a hook. That's judgment, so it stays with the skills.
  - Auto-resuming.

## Assumed business rules
- none (kit behaviour only)

## Capabilities
- `resume` — new: park, resume, parked list, per-branch checkpoints, compaction nudge, automatic parking by the skills.

## Open questions
- [x] Q1 Parking → automatic, with a one-line notice (2026-11-13).
- [x] Q2 Nudge → only after a compaction (2026-11-13).

## Links
- Knowledge: [[work-lanes]]
- Source: `work/proposals/001-workflow-from-history.md` P3
