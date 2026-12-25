---
capability: database
---

# Database

## Purpose
Checks that run SQL on real PostgreSQL databases the user chose at setup, the read-only SQL generated for production, and the four-step production fix.

## Requirements

### database.R1 — Targets at setup
Where the project uses Supabase, when `init` runs, the CLI shall ask which databases checks may run on and store each as `{ name, kind, urlEnv }` in `db.targets` (kinds `local`, `dev`, `staging`, `test`), plus `db.migrationsDir`, and never store a URL.

#### database.R1.S1 — Two targets from flags @many
- Given a new Supabase project
- When `init --yes --db-target local:local:LOCAL_DB_URL,dev:dev:DEV_DB_URL` runs
- Then `db.targets` has both, in that order, and `agent-kit.json` contains no `postgres://`

#### database.R1.S2 — Defaults @zero
- Given a new Supabase project
- When `init --yes` runs without `--db-target`
- Then `db.targets` is `[{ name: "local", kind: "local", urlEnv: "DATABASE_URL" }]` and `db.migrationsDir` is `supabase/migrations`

#### database.R1.S3 — Production refused @exception
- Given a new Supabase project
- When `init --db-target prod:production:PROD_URL` runs
- Then it exits 1 with "kind must be local, dev, staging or test" and writes nothing

#### database.R1.S4 — Upgrade keeps them @boundary
- Given `db.targets` with a `dev` target and `db.migrationsDir` `migrations`
- When `upgrade --yes` runs
- Then both are unchanged

### database.R2 — Choosing the target
When a check runs, `db-check` shall use the only target, or the one named by `--target`, and refuse with the list of names when several exist and none is named.

#### database.R2.S1 — One target @one
- Given one target `local`
- When `db-check migration x.sql` runs
- Then it uses `local`

#### database.R2.S2 — Several, none named @many
- Given targets `local` and `dev`
- When `db-check migration x.sql` runs without `--target`
- Then it exits 1 with "several targets: local, dev; pass --target", and runs no SQL

#### database.R2.S3 — Unknown name or missing env @exception
- Given targets `local` (`LOCAL_DB_URL` unset)
- When `db-check migration x.sql --target staging`, or `--target local`, runs
- Then it exits 1 naming the unknown target, or the unset variable

### database.R3 — Target guard
If the target is unsafe (its URL host is in `qa.forbiddenHosts` or its `_env` is `production` or missing on a non-local target or not its kind), then the `db-check` CLI shall refuse before running any check SQL.

#### database.R3.S1 — Production `_env` refused @exception
- Given a `dev` target whose database has `_env` = `production`
- When any write check runs
- Then it exits 1 with "refused: _env is production" and only the `_env` query ran

#### database.R3.S2 — Forbidden host @exception
- Given a target URL on `erp.example.com`, listed in `qa.forbiddenHosts`
- When a check runs
- Then it exits 1 before connecting

#### database.R3.S3 — Local without `_env` @boundary
- Given a `local` target on `127.0.0.1` whose database has no `_env`
- When a check runs
- Then it runs; the same database as a `dev` target is refused

### database.R4 — Migration idempotency check
When `db-check migration <file>` runs, the CLI shall apply the file to the target twice with `ON_ERROR_STOP` and report pass when both runs succeed, or the run number and the PostgreSQL error.

#### database.R4.S1 — Idempotent migration @simple
- Given a migration with `CREATE TABLE IF NOT EXISTS`
- When it is checked on a local database
- Then the output is "✓ applied twice" and the exit code 0

#### database.R4.S2 — Second run fails @exception
- Given a migration with a plain `CREATE TABLE`
- When it is checked
- Then it exits 1 with "run 2 failed" and the `already exists` error

### database.R5 — Run a sequence
When `db-check run <file…>` runs, the CLI shall run the files in order on the target with `ON_ERROR_STOP`, stop at the first failure, and print each file's result.

#### database.R5.S1 — Seed, purge, seed @many
- Given the test-data `seed.sql` and `purge.sql`
- When `db-check run seed.sql purge.sql seed.sql` runs on a local database
- Then it prints three ✓ lines

#### database.R5.S2 — FK order error @exception
- Given a `purge.sql` that deletes a parent before its children
- When the sequence runs
- Then it stops at `purge.sql` and prints the `23503` error with the table names

### database.R6 — Applied migrations, read-only SQL
When `db-check applied` runs, the CLI shall print one read-only query that lists each migration file in `db.migrationsDir` as `ok` or `missing` against `_migrations`, to run in the SQL Editor, without connecting anywhere.

#### database.R6.S1 — Query from the files @simple
- Given migrations `0001_a.sql` and `0002_b.sql`
- When `db-check applied` runs
- Then the query names both files in a `VALUES` list, has no `INSERT`, `UPDATE`, `DELETE` or DDL, and the CLI connected to nothing

#### database.R6.S2 — Quotes escaped @boundary
- Given a migration file named `0003_o'brien.sql`
- When the query is printed
- Then the name appears as `'0003_o''brien.sql'`

### database.R7 — Prod-fix scaffold
When `db-check prodfix new <slug>` runs, the CLI shall create `scripts/prod/<date>-<slug>/` with `1-detect.sql`, `2-simulate.sql`, `3-apply.sql`, `4-verify.sql` and `README.md`, each script with a header the script registry reads (`@name`, `@summary`, `@usage`) that also says what it reads and writes, and never overwrite an existing folder.

#### database.R7.S1 — Four steps and a report @simple
- Given a project
- When `db-check prodfix new pinar-vueltos` runs
- Then the folder has the five files; `2-simulate.sql` ends by raising "SIMULATION, nothing changed" inside its transaction, and `3-apply.sql` starts with a guard that compares the detect snapshot

#### database.R7.S2 — Existing folder kept @exception
- Given that folder already exists today
- When the same command runs again
- Then it exits 1 and no file changes

#### database.R7.S3 — The registry accepts it @interface
- Given a fix just created with `prodfix new`
- When `scripts check` runs
- Then none of its four scripts is reported

### database.R8 — Prod-fix skill for Supabase projects
Where the project uses Supabase, `init` shall install the `prod-fix` project skill, which runs the four steps in order with the user (they run each script and paste the result), and never connects to production.

#### database.R8.S1 — Installed only with Supabase @zero
- Given a blank project without Supabase, and a monorepo with the app
- When each runs `init --yes`
- Then only the monorepo has `.claude/skills/prod-fix/SKILL.md`

#### database.R8.S2 — Steps and stop points written in the skill @interface
- Given the `prod-fix` skill
- When its text is read
- Then it orders detect → simulate → apply → verify, stops for the user's pasted result after each, refuses to apply when the simulation or the snapshot guard failed, and writes the report and a `.knowledge/env/` summary

#### database.R8.S3 — Changed answer removes it @boundary
- Given a project with `prod-fix` installed that stops using Supabase (no `@supabase/supabase-js`, no `supabase/` folder)
- When `upgrade --yes` runs
- Then `prod-fix` is removed with a backup, like the commit skills

### database.R9 — Checks kept, not rebuilt
The stack skill shall direct every database check to `db-check` or to a kept script in `scripts/db/` documented by the `scripts` skill with the target kinds it may run on, and never to a temporary database harness.

#### database.R9.S1 — Reference in the stack skill @interface
- Given `stack-nuxt-supabase`
- When its references are read
- Then `db-checks.md` exists, lists `agent-kit db migration|run|applied`, says kept checks go in `scripts/db/` with `@tags` naming target kinds, and the skill's table links it

#### database.R9.S2 — No temporary harness @exception
- Given `db-checks.md`
- When its text is read
- Then it says not to build a temporary database (PGlite, a scratch Postgres) for a check, and to ask the user for a target when none is set up
