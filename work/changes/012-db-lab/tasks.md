# Tasks — Database lab: one kept PGlite

- [x] T1 (lab.R1–R6) `db-lab.mjs`
  - evidence: on a copy of the ERP's 487 migrations, first build 5.8 s, unchanged 1.1 s, 1 skipped with its reason
- [x] T2 (lab.R2.S3) trace, logic and QA evidence
- [x] T3 (database.R9) `db-checks.md`, `migrations.md`, `spec` lane
- [x] T4 unit tests with a fake PGlite; real run in `scripts/e2e/lab.mjs`
  - evidence: `node scripts/e2e/lab.mjs` → 6 steps, PASS on PGlite 0.6.4
- [x] T5 docs EN + ES, changelog

## Verification
| Scenario | Evidence (test or check) | Result |
|---|---|---|
| lab.R1.S1–S4 | `test/db-lab.test.mjs`; `scripts/e2e/lab.mjs` | ✅ |
| lab.R2.S1–S3 | `test/db-lab.test.mjs`; `scripts/e2e/lab.mjs` | ✅ |
| lab.R3.S1, lab.R4.S1 | `test/db-lab.test.mjs`; `scripts/e2e/lab.mjs` | ✅ |
| lab.R5.S1, lab.R6.S1 | `test/db-lab.test.mjs` | ✅ |
| database.R9.S1–S2 | `test/skill-text.test.mjs` | ✅ |
