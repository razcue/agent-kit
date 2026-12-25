# Tasks — Split a shared file and check a partial commit

- [x] T1 (files.R5) `scripts/e2e/split.mjs` passes, run by the user
- [x] T2 (files.R5) copies, line owners, patch, output of `work files`
- [x] T3 (files.R6, files.R4) `work check`
- [x] T4 (files.R7) preflight warning
- [x] T5 skills, docs EN + ES, changelog

## Verification
| Scenario | Evidence (test or check) | Result |
|---|---|---|
| files.R5.S1–S5, S7 | `test/split.test.mjs` | ✅ |
| files.R5.S6 | `scripts/e2e/split.mjs`, run by the user 2026-12-25 | ✅ |
| files.R4.S1, files.R6.S1–S4, files.R7.S1–S2 | `test/partial.test.mjs` | ✅ |
| files.R6 on a clone of the ERP | 47 s for four typecheck parts; the missing file of another change is named; nothing written to its packages | ✅ |
