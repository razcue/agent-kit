---
id: 017-split-shared-files
status: done # draft | approved | in-progress | done | dropped
merged: 2026-12-25
---

# Split a shared file and check a partial commit

## Why
`work files 073` leaves shared files out, so the user has to commit two changes together or in a fixed order. And nothing tells whether the files of 073 alone still compile without the rest of the tree. The user keeps one working tree: no worktrees, no stash, no WIP commits.

## What changes
- In: `work files <id>` also writes a patch with that change's lines of each shared file, and prints the command that stages it. The working files are never touched.
- In: `agent-kit work check <id>` builds the last commit plus that change's files in a temporary folder and runs the project's checks there.
- In: a warning when a typecheck script looks at no files.
- Out: staging or committing by the kit; guessing the owner of a line; running the unit tests or a build by default.

## Capabilities
- `files` — R5, R6, R7 added; R4 modified

## Facts checked (2026-12-25)
- Claude Code gives the changed lines for 81% of the paths that shell commands changed (4,499 of 5,555) and for 95% of the commands that changed one file. All 8,204 hunks were consistent.
- The ERP's last commit, unpacked in a temporary folder with a link to a copy of its `node_modules`: `nuxt prepare` took 3 s. With a full copy, the typecheck took 44 s in four parts, with 0 errors. All parts at once ran out of memory.
- With one needed server file left out, the server part gave 269 errors.
- The ERP's `typecheck` script (`vue-tsc --noEmit`) looks at 0 files: its `tsconfig.json` has `"files": []` and only references. It exits 0 with that file missing.
- Staging the patch in a real repository: `scripts/e2e/split.mjs` passes in 7 cases (run by the user, 2026-12-25).

## Assumed business rules
- [x] A1 If a changed block mixes lines of two changes, or has lines nobody recorded, the whole file stays out of the patch and the block is shown. No guess. → confirmed (user, 2026-12-25)
  - Follows from A1: all lines of a new file touch, so a new file of two changes is never split.
- [x] A2 `work check` runs only when asked, never from a hook: it can take about a minute and several GB of memory. → confirmed (user, 2026-12-25)
- [x] A3 The checks come from `check` in `agent-kit.json` (a list of commands, run one after another). Without it, the project's `typecheck` script. → confirmed (user, 2026-12-25)

## Limits
- Lines edited before this version have no recorded owner: files shared today can't be split.
- The user's own edits are nobody's lines: a block that holds them isn't split.

## Links
- Source: `work/proposals/002-evolve-from-daily-use.md` N5, steps 3 and 4
