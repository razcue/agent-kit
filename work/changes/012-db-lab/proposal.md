---
id: 012-db-lab
status: done # draft | approved | in-progress | done | dropped
merged: 2026-12-25
---

# Database lab: one kept PGlite

## Why
0.16.0 sent every database check to a real dev database. In daily use agents can't reach it: auto mode denies it and the user applies migrations by hand. So agents rebuilt a PGlite harness in 38 sessions (57 copies of 6 helper files, 12 GB of scratch), and the tests were lost with it.

Measured on that project (PGlite 0.6.4): 485 of 486 migrations build in 9.6 s, the snapshot is 18.6 MB, a restore takes 0.75 s. The one failure needs a real user's row.

## What changes
- In: `agent-kit db lab build | test | diff | gc`; snapshots in `.agent-kit/lab/`; kept tests in `tests/db/`; `db-checks.md` and the `spec` lane point to it.
- Out: replacing `db migration` / `db run` on real targets. PGlite is not Supabase: roles, `pg_cron` runs, concurrency and timing still need the dev database, and the output says so.
- PGlite is a devDependency of the project, never of the kit. Without it the command prints the install line and stops.

## Capabilities
- `lab` — new
- `database` — R9 modified (checks go to the lab first)

## Assumed business rules
- [x] A1 Kept tests are small JavaScript files (`tests/db/<change>.lab.mjs`), not SQL. → confirmed (user, 2026-12-25)
- [x] A2 A migration that needs real data goes in a skip list with its reason; any other failure stops the build. → confirmed (user, 2026-12-25)

## Links
- Source: `work/proposals/002-evolve-from-daily-use.md` N1
