# Plan — Database lab: one kept PGlite

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Script | `plugin/scripts/db-lab.mjs` | build, test, migration, diff, gc |
| CLI | `db-check.mjs`, `cli/lib/{help,init}.mjs` | `db lab` route; `db` settings nobody asks about survive `upgrade` |
| Trace | `specs.mjs`, `tdd.mjs`, `qa.mjs` | `tests/db/*.lab.mjs` counts as evidence, not as logic nor as a unit test |
| Skills | `stack-nuxt-supabase` (`db-checks.md`, `migrations.md`), `spec` | the lab first, then a real target |
| Checks | `test/db-lab.test.mjs`, `scripts/e2e/lab.mjs` | fake PGlite in unit tests, the real one at release time |

## Decisions
- A snapshot is named by a hash of the migrations in order, so a changed or added file reuses the longest unchanged prefix.
- PGlite is loaded from the project; the kit keeps zero dependencies.

## Risks
- PGlite is not Supabase: the reference and the docs name what still needs a real target.
