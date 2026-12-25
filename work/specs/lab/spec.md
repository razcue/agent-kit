---
capability: lab
---

# Lab

## Purpose
A disposable PostgreSQL (PGlite) with the project's migrations, for checks an agent can run without any real database.

## Requirements

### lab.R1 — Build once
When `db lab build` runs, the CLI shall apply the Supabase stand-ins and every migration in order, and save a snapshot keyed by the content of what was applied.

#### lab.R1.S1 — Nothing changed @zero
- Given a snapshot of the current migrations
- When `db lab build` runs again
- Then no migration is applied

#### lab.R1.S2 — One new migration @one
- Given a snapshot of the first 485 migrations
- When a 486th is added and the lab builds
- Then only the new one is applied, on top of that snapshot

#### lab.R1.S3 — A migration fails @exception
- Given a migration that fails and isn't in `db.lab.skip`
- When the lab builds
- Then it exits 1 with the file, the PostgreSQL error and the line, and saves no snapshot for it

#### lab.R1.S4 — Skipped with a reason @boundary
- Given a migration listed in `db.lab.skip` with a reason
- When the lab builds
- Then it is left out and named in the output with its reason

### lab.R2 — Tests on a fresh copy
When `db lab test [file…]` runs, the CLI shall give each test file its own restored copy, run its checks, and exit 1 when one fails.

#### lab.R2.S1 — Two files don't affect each other @many
- Given two test files that insert the same key
- When both run
- Then both pass

#### lab.R2.S2 — A failed check @exception
- Given a check that expects 485 and gets 500
- When it runs
- Then the output names the scenario id, both values and exits 1

#### lab.R2.S3 — Counted by the trace @interface
- Given `tests/db/012.lab.mjs` with a check named `stock.R1.S1 …`
- When `specs trace` runs
- Then `stock.R1.S1` is covered by that file

### lab.R3 — New migrations applied twice
When `db lab migration <file>` runs, the CLI shall apply the file twice on a copy built from the migrations before it, and report the run that failed.

#### lab.R3.S1 — Not idempotent @exception
- Given a migration with a plain `CREATE TABLE`
- When it is checked
- Then it exits 1 with "run 2 failed" and the error

### lab.R4 — What a migration changes
When `db lab diff <file>` runs, the CLI shall list the functions, tables, columns and grants that differ before and after it.

#### lab.R4.S1 — A replaced function @one
- Given a migration that replaces one function
- When `db lab diff` runs
- Then only that function is listed, with its line difference

### lab.R5 — No leftovers
The CLI shall keep at most 3 snapshots, keep test databases in memory, and end its process when the work is done.

#### lab.R5.S1 — The fourth snapshot @boundary
- Given 3 snapshots
- When a build saves another
- Then the oldest used one is deleted

### lab.R6 — PGlite missing
If the project doesn't have `@electric-sql/pglite`, then the CLI shall print the install command and exit 1 without installing anything.

#### lab.R6.S1 — Not installed @exception
- Given a project without PGlite
- When any `db lab` command runs
- Then it prints `npm i -D @electric-sql/pglite` and exits 1
