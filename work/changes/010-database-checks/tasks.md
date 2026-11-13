# Tasks — Database checks on real PostgreSQL and the prod-fix skill

- [x] T1 (database.R1–R8) test: `test/db-check.test.mjs` (fake psql)
  - evidence: module not found (red)
- [x] T2 (database.R2–R7) implement `db-check.mjs`
  - evidence: 9 of 14 passed before the setup work; the guard was then split into host and `_env` checks
- [x] T3 (database.R1 database.R8) setup: flags, questions, `db` settings, `prod-fix` install / removal, `agent-kit db`
  - evidence: 14 passed (the R8.S3 test also removes `supabase/`, as the scenario states)
- [x] T4 (database.R8.S2 database.R9) `prod-fix` skill, `db-checks.md` reference; skill-text tests
  - evidence: R9 red → green after aligning the command name (`agent-kit db …`)
- [x] T5 docs EN + ES (new production-fix guide), `docs.mjs sync` + `stamp`
  - evidence: `docs.mjs check` ✓
- [x] T6 verify
  - evidence: `npm test` → 261 passed; preflight PASS; `live.mjs` PASS; triggers `prod-fix` ✓
  - not done: a run against a live PostgreSQL (skipped by the user; Docker not running)

## Verification
| Scenario | Evidence (test or check) | Result |
|----------|--------------------------|--------|
| database.R1.S1–S4 | `test/db-check.test.mjs` | ✅ |
| database.R2.S1–S3 | `test/db-check.test.mjs` | ✅ |
| database.R3.S1–S3 | `test/db-check.test.mjs` (fake psql) | ✅ |
| database.R4.S1–S2 | `test/db-check.test.mjs` (fake psql) | ✅ |
| database.R5.S1–S2 | `test/db-check.test.mjs` (fake psql) | ✅ |
| database.R6.S1–S2 | `test/db-check.test.mjs` | ✅ |
| database.R7.S1–S2 | `test/db-check.test.mjs` | ✅ |
| database.R8.S1 database.R8.S3 | `test/db-check.test.mjs` | ✅ |
| database.R8.S2 | `test/skill-text.test.mjs` | ✅ |
| database.R9.S1–S2 | `test/skill-text.test.mjs` | ✅ |
