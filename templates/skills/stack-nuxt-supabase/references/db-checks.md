# Database checks

Two places, in this order:

1. **The lab** (`agent-kit db lab`): a disposable PGlite with every migration applied, kept as a snapshot. Needs no database and no permission, so use it first for logic, constraints, errors and idempotency.
2. **A real target** (`agent-kit db …`) for what the lab can't show: roles, `pg_cron` runs, concurrency and timing. PGlite is not Supabase; `auth`, `cron`, `net` and `storage` are simple stand-ins there.

Don't build another PGlite, scratch Postgres or in-memory database for a check: it is thrown away with the session, and its tests with it.

| Need | Command |
|---|---|
| Can a new migration run twice? | `agent-kit db lab migration <file>`; on a real target `agent-kit db migration <file> [--target <name>]` |
| Does an RPC do what the scenario says? | a test in `tests/db/`, then `agent-kit db lab test [words…]` |
| What does a migration change (functions, columns, grants)? | `agent-kit db lab diff <file>` |
| Does seed / purge work in order (FK order, `23503`)? | `agent-kit db run supabase/test-data/seed.sql supabase/test-data/purge.sql supabase/test-data/seed.sql [--target <name>]` |
| Which migrations are missing in production? | `agent-kit db applied` → read-only SQL the user runs in the SQL Editor; `agent-kit release record prod <file>` keeps the result |
| Fix data in production | the `prod-fix` skill (detect → dry run → apply → verify) |

## Lab tests — `tests/db/<capability>.lab.mjs`
Name a file after the spec capability of its scenario ids, plus a word when there are several (`stock.lab.mjs`, `stock-counts.lab.mjs`): `db lab test stock` then runs that area. Each file gets its own copy of the database and sets up its own data. Shared setup goes in a plain `.mjs` in the same folder.

Preflight runs them all when a migration or a file in `tests/db/` is uncommitted, and blocks a migration that changes a function, trigger, policy or constraint without a changed lab test. If none is needed, the user confirms why: `-- @test: none — <reason>` at the top of the migration.

 A check's name starts with the scenario id, so `specs trace` counts it. Create the rows a test needs through the app's RPCs.

```js
export default async ({ check, q, one, val, equal, fails, apply }) => {
  await check("stock.R1.S1 a sale lowers the stock", async () => {
    await q("SELECT create_sale($1, $2)", [sku, 15])
    equal(await val("SELECT units::float FROM stock WHERE sku_id = $1", [sku]), 485)
  })
  await check("stock.R1.S2 no sale below zero", () => fails("SELECT create_sale($1, $2)", [sku, 9999], "Not enough stock"))
}
```

`q` returns rows, `one` the first row, `val` its first value, `fails` expects an error containing the text, `apply` runs a SQL file. PostgreSQL `numeric` arrives as text: cast it (`::float`) before comparing.

- **PGlite missing** → the command prints the install line; ask before adding the devDependency.
- **A migration can't build in the lab** because it needs real data → add it to `db.lab.skip` in `agent-kit.json` with the reason. Never skip one to hide a real error.

## Real targets
Only the ones set at setup (`db.targets` in `agent-kit.json`): a name, a kind (`local`, `dev`, `staging`, `test`) and the env var that holds the URL; the URL itself is never written down. `agent-kit db targets` lists them.

- No target set up, or its env var unset → ask the user (e.g. `supabase start` and `DATABASE_URL`, or `agent-kit init --db-target name:kind:ENV_VAR`).
- **Several targets** → ask which one (click options), then pass `--target <name>`.
- Every check asks the database's `_env` first and refuses `production`, a missing row on a non-local target, or a kind mismatch. Hosts in `qa.forbiddenHosts` are refused before connecting.

## Kept check scripts
Other checks needed again (live function definitions against the repo, balances against movements, orphan rows…) are **kept scripts** in `scripts/db/`, made with the `scripts` skill: `scripts.mjs find <words>` first, then `scripts.mjs new db/<name>.sql --summary "…" --usage "agent-kit db run scripts/db/<name>.sql --target <name>"`. In the header:

- `@summary` what it checks and why;
- `@usage` the exact `agent-kit db run …` command, or "SQL Editor" for read-only checks on production;
- `@tags db, read-only | writes, local, dev` — the target kinds it may run on (`prod` only for read-only scripts the user runs by hand).

Read-only checks for production follow the same rule: kept in `scripts/db/`, run by the user, never connected to by the agent.
