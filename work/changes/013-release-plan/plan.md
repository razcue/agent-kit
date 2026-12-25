# Plan — Release plan: what is where

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Script | `plugin/scripts/release.mjs` | plan, record, mark, order, message; ledger `work/releases.json` |
| Script | `plugin/scripts/db-check.mjs` | `applied` returns one row and remembers the list it compared |
| CLI | `cli/index.mjs`, `cli/lib/{help,init,uninstall}.mjs` | `release` command; `release-plan` skill for Supabase projects |
| Skills | `release-plan` (new), both commit skills, `prod-fix`, `migrations.md` | who records what, header lines, message facts |

## Decisions
- `release`, not `ship`: Claude Code has its own `/ship`.
- The pasted query beats a mark made by hand; an explicit `@requires` beats the default place.
- The code step compares with `origin/<main>`: the main branch is what is deployed.

## Risks
- A stale `git fetch` or an old record gives an old plan: both dates are printed.
- Reports are prose: an unclear one stays pending with a warning.
