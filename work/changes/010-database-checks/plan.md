# Plan — Database checks on real PostgreSQL and the prod-fix skill

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Scripts | `plugin/scripts/db-check.mjs` | targets, guard (hosts, `_env`), `migration`, `run`, `applied`, `prodfix new`; psql gets the URL through `PG*` env vars, never argv |
| CLI | `cli/lib/init.mjs`, `cli/index.mjs`, `help.mjs`, `uninstall.mjs` | `--db-target`, `--migrations-dir`, questions for Supabase projects; `db` settings; `agent-kit db`; `prod-fix` installed or removed |
| Templates | `templates/skills/prod-fix/SKILL.md` | the four-step skill |
| Templates | `templates/skills/stack-nuxt-supabase/references/db-checks.md` (+ table link) | checks go to `agent-kit db` or kept `scripts/db/`, never a temporary harness |
| E2E | `scripts/e2e/triggers.mjs` | `prod-fix` case |
| Docs | installation, project layout, QA and test data, new guide `12.production-fix` (EN + ES); generator labels `prod-fix` origin | |

## Decisions
- Targets asked at setup, URL in an env var only, production never a kind (Q1). `prod-fix` is a Supabase project skill (Q2). `db.migrationsDir` setting (Q3).
- `--db-target` takes a comma-separated list (the CLI's flag parser keeps one value per flag).

## Risks
- The real `psql` path (`runPsql`) is unverified on a live database: the user chose to skip the Docker run (2026-11-13). Unit tests cover the logic through a fake psql.
