---
id: 010-database-checks
status: done # draft | approved | in-progress | done | dropped
merged: 2026-11-13
---

# Database checks on real PostgreSQL and the prod-fix skill

## Why
In eaerp, Claude rebuilt a throwaway PGlite harness in at least three sessions to prove that migrations are idempotent. The user pasted 49 rounds of SQL results or errors from production, and seed/purge kept failing on FK order. The user wants real PostgreSQL, reusable and documented check scripts, and a fixed pattern for production fixes: detect → dry run → apply → verify (proposal 001, P5).

## What changes
- In:
  - **Database targets at setup** (Supabase projects): `init` asks which databases checks may run on, each with a name, a kind (`local`, `dev`, `staging`, `test`) and the env var that holds its URL. Stored in `db.targets` in `agent-kit.json`; URLs never go in the file.
  - **`db-check.mjs`** (also `agent-kit db`), Node built-ins plus the local `psql`:
    - `targets` lists them.
    - `migration <file>` applies the file twice (idempotency).
    - `run <file…>` runs files in order, e.g. seed → purge → seed.
    - `applied` prints read-only SQL for the SQL Editor: repo migrations missing from `_migrations`.
    - `prodfix new <slug>` scaffolds the four scripts.
  - **Safety:** every write check asks the target's `_env` first and refuses `production` or a mismatch with the kind. It also refuses hosts in `qa.forbiddenHosts`, and requires `--target` when more than one target is set up (the skill asks you with click options).
  - **`prod-fix` project skill**, installed by `init` for Supabase projects. Kept scripts go in `scripts/prod/<date>-<slug>/`:
    1. `1-detect.sql`, read-only.
    2. `2-simulate.sql`, which applies and then aborts with a report.
    3. `3-apply.sql`, which refuses when the data changed since detect.
    4. `4-verify.sql`, read-only.

    A `README.md` report goes in the same folder, and the cause and fix are summarised into `.knowledge/env/`. You run them in the SQL Editor; Claude reads the results you paste.
  - **Saved checks:** the stack skill gets a `db-checks.md` reference. A check script written for a database is kept in `scripts/db/` through the `scripts` skill (header, usage, which target kind), never in a temp folder. The PGlite approach is dropped.
- Out:
  - Running anything against production. The user still runs every prod script by hand.
  - Docker orchestration: `supabase start` stays the user's command, and the docs name it.

## Assumed business rules
- none (kit behaviour only)

## Capabilities
- `database` — new: targets, target choice and guard, migration and run checks, applied-migrations SQL, prod-fix scaffold, prod-fix skill, saved checks.

## Open questions
- [x] Q1 Where checks run → asked at setup: named targets (local / dev / staging / test); with several, the user picks at check time (2026-11-13).
- [x] Q2 prod-fix shipping → Supabase project skill (2026-11-13).
- [x] Q3 Migrations folder: add a `db.migrationsDir` setting (default `supabase/migrations`, so eaerp can use `migrations/`)? → yes, asked only for existing projects (2026-11-13)

## Links
- Knowledge: [[promote-reused-scripts]]
- Source: `work/proposals/001-workflow-from-history.md` P5
