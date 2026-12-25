---
id: 013-release-plan
status: done # draft | approved | in-progress | done | dropped
merged: 2026-12-25
---

# Release plan: what is where

## Why
"Which migrations do I run in prod", "give me the deploy order", "is it deployed", "message for these 4 commits" were answered by hand each time. Two migrations ran in production too early and had to be rolled back. `done` in a work file means built and verified; nothing records what is deployed.

## What changes
- In: `agent-kit release plan | record | mark | message`, a ledger `work/releases.json`, and a `release-plan` skill that answers those questions with it.
- Out: deploying, connecting to production, or running git writes. The user does all three.
- Named `release`, not `ship` as in the proposal: Claude Code already has a `/ship` command.

## Capabilities
- `release` — new
- `database` — R6 modified: `db applied` returns one row, so a row limit in the SQL Editor can't cut the list (found while building, 2026-12-25)

## Assumed business rules
- [x] A3 What production has comes from the read-only `db applied` query you paste back. A manual `mark` also works, and is shown as "by hand". → confirmed (user, 2026-12-25)
- [x] A4 Order: migrations, then code, then migrations marked `after-code`, then production fixes. A file can say otherwise. → confirmed (user, 2026-12-25)

## Links
- Source: `work/proposals/002-evolve-from-daily-use.md` N2
