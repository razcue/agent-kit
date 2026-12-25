---
id: 014-files-per-change
status: done # draft | approved | in-progress | done | dropped
merged: 2026-12-25
---

# Files per change, one working tree

## Why
Several sessions work in one tree on different changes, and the user asks for "files for 073 only". The agent rebuilds that list by hand. The user wants one tree: no worktrees, no stash, no WIP commits.

Measured on the daily project (approximate, from transcripts): 495 uncommitted files. 335 belong to exactly one change, about 127 to several or partly to none, 33 have no recorded edit. 16 modified source files are really shared.

## What changes
- In: a record of which change each edited file belongs to; `agent-kit work files <id>` with three lists and the `git add` command; one line when a session edits a file that holds another change's uncommitted work.
- Out, for 0.18.1: patches that split a shared file, and checking a partial commit in a temporary folder. Both need a passing test first.
- Out, for good: worktrees, stash, WIP commits, any git write by the kit.

## Capabilities
- `files` — new

## Assumed business rules
- [x] A1 A session belongs to the change whose work files it last edited. Edits made before the first one are assigned to it. `work use <id>` sets it by hand. → confirmed (user, 2026-12-25)
- [x] A2 Files left uncommitted before the upgrade stay unassigned; no import from transcripts. → decided (user, 2026-12-25)

## Limits
- Claude Code's list of files changed by a shell command is best effort. It is recorded in auto mode; in other modes only when the `bashEditDiffEnabled` setting is on. Anything it misses shows up as unassigned, never as a guess.

## Links
- Source: `work/proposals/002-evolve-from-daily-use.md` N5
