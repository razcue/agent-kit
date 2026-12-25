---
id: 016-corrections-to-checks
status: done # draft | approved | in-progress | done | dropped
merged: 2026-12-25
---

# Corrections become checks

## Why
The same corrections come back: about 10 requests to remove explanatory text from screens in five weeks. The `retro` skill should catch them, but it was never used.

## What changes
- In: `corrections.mjs` finds repeated corrections in this project's local transcripts; preflight rules in `work/rules/`, each with examples that prove it; the `retro` skill uses both; one reminder after 10 closed work items.
- Out: creating a rule without the user's approval; reading other projects' transcripts; any upload.
- Rules live in `work/rules/`, not `.agent-kit/rules/` as proposed: git ignores that folder, so they would never be shared.

## Capabilities
- `corrections` — new
- `preflight` — R4 added

## Assumed business rules
- [x] A1 A new rule warns; the user can promote it to blocking. → recommended to the user, who found N4 fine (2026-12-25)
- [x] A2 Only the current project's transcripts are read, and no quote from a prompt goes into a committed file. → same

## Links
- Source: `work/proposals/002-evolve-from-daily-use.md` N4
