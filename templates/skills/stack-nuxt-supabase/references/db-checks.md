# Database checks

Checks run on **real PostgreSQL**, and only on the targets set at setup (`db.targets` in `agent-kit.json`). Each target has a name, a kind (`local`, `dev`, `staging`, `test`) and the env var that holds its URL; the URL itself is never written down. `agent-kit db targets` lists them.

- **No temporary database harness.** Don't build PGlite, a scratch Postgres or an in-memory database for a check: it lacks Supabase's roles, `auth` schema and extensions, and it's thrown away at the end of the session. No target set up, or its env var unset → ask the user (e.g. start one with `supabase start` and set `DATABASE_URL`, or add a target with `agent-kit init --db-target name:kind:ENV_VAR`).
- **Several targets** → ask which one (click options), then pass `--target <name>`.
- Every check asks the database's `_env` first and refuses `production`, a missing row on a non-local target, or a kind mismatch. Hosts in `qa.forbiddenHosts` are refused before connecting.

| Need | Command |
|---|---|
| Is a migration idempotent (can it run twice)? | `agent-kit db migration supabase/migrations/<file>.sql [--target <name>]` |
| Does seed / purge work in order (FK order, `23503`)? | `agent-kit db run supabase/test-data/seed.sql supabase/test-data/purge.sql supabase/test-data/seed.sql [--target <name>]` |
| Which migrations are missing in production? | `agent-kit db applied` → read-only SQL; the user runs it in the SQL Editor and pastes the result |
| Fix data in production | the `prod-fix` skill (detect → dry run → apply → verify) |

## Kept check scripts — reuse, don't rebuild
A check that will be needed again (compare live function definitions with the repo, balances against movements, orphan rows…) is a **kept script** in `scripts/db/`, made with the `scripts` skill: `scripts.mjs find <words>` first, then `scripts.mjs new db/<name>.sql --summary "…" --usage "agent-kit db run scripts/db/<name>.sql --target <name>"`. In the header:

- `@summary` what it checks and why;
- `@usage` the exact `agent-kit db run …` command, or "SQL Editor" for read-only checks on production;
- `@tags db, read-only | writes, local, dev` — the target kinds it may run on (`prod` only for read-only scripts the user runs by hand).

Read-only checks for production follow the same rule: kept in `scripts/db/`, run by the user, never connected to by the agent.
