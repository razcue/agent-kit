# Plan — Split a shared file and check a partial commit

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Hook | `script-nudge.mjs`, `files.mjs` | keep a compressed copy of a file after each recorded edit, and the lines that edit changed |
| Script | `plugin/scripts/split.mjs` (new) | owner of each changed line; the patch |
| CLI | `work.mjs` | patch and its command in `files <id>`; `check <id>` |
| Script | `preflight.mjs` | warning for a typecheck without files |
| Skills, docs | commit skills, guide, reference (EN + ES) | shared files can be split |

## Decisions
- Owners come from replaying the recorded edits, not from guessing with `git blame` or text search. A gap between two copies is nobody's.
- A patch, not `git update-index`: the user can read it, and git refuses it when it no longer fits.
- Copies live in `.agent-kit/` (ignored by git) and are deleted once the file is committed. Files such as `.env*` are never copied.
- The temporary folder uses `git archive` and a link to `node_modules`; the project's `postinstall` step is needed for Nuxt (`nuxt prepare`). `nuxt prepare` writes a small cache into the linked `node_modules/.cache`, as it does in normal use.
- Checks run one after another: in parallel they ran out of memory on the ERP.

## Risks
- An extra write on every edit: measure on the ERP clone, target under 0.15 s in total.
- Disk use by the copies: measure, and cap it.

## Order
1. `scripts/e2e/split.mjs` passes (run by the user). If it fails, R5 is dropped or redesigned; R6 and R7 don't depend on it.
2. R5, then R6, then R7, tests first.
