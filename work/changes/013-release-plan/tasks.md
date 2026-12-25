# Tasks — Release plan: what is where

- [x] T1 (release.R1–R7) `release.mjs`
  - evidence: on a clone of the ERP, 487 migrations and its fixes planned in 1.0 s
- [x] T2 (database.R6) `db applied` in one row
  - evidence: the real query ran on PGlite and `release record` read its result (`scripts/e2e/lab.mjs`)
- [x] T3 `release-plan` skill, installed and removed like `prod-fix`; commit skills use `release message`
- [x] T4 (release.R2.S5) warning for old fixes without a result
  - evidence: the trial listed fixes from a month ago as steps
- [x] T5 docs EN + ES, changelog, version 0.17.0

## Verification
| Scenario | Evidence (test or check) | Result |
|---|---|---|
| release.R1.S1–S5 | `test/release.test.mjs` | ✅ |
| release.R2.S1–S5 | `test/release.test.mjs` | ✅ |
| release.R3.S1, release.R4.S1, release.R5.S1 | `test/release.test.mjs` | ✅ |
| release.R6.S1, release.R7.S1 | `test/release.test.mjs` | ✅ |
| database.R6.S1–S3 | `test/db-check.test.mjs`; `scripts/e2e/lab.mjs` | ✅ |
