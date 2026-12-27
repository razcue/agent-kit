# Tasks — Preflight enforces tests

- [x] T1 (preflight.R6, preflight.R8) changed scenarios against the last commit
- [x] T2 (preflight.R7) migrations that change a rule, `@test: none`
- [x] T3 (preflight.R5) lab run, last pass, `--no-lab`
- [x] T4 skills, docs EN + ES, changelog
- [x] T5 replay past commits of the ERP on a copy and count false alarms
  - evidence: 92 commits of 6 weeks. A changed scenario that has a test today: 12 commits, 70 scenarios; of 14 sampled, most change behaviour or a message. A migration that changes a rule: 60 of the 61 commits with migrations
  - evidence: on its uncommitted work, 426 checks in 46 s, then 1.6 s; its git status unchanged. In a copy, a migration that moves a tolerance: blocked, two tests named

## Verification
| Scenario | Evidence (test or check) | Result |
|---|---|---|
| preflight.R5.S1 | `test/test-gate.test.mjs` | ✅ |
| preflight.R5.S2 | `test/test-gate.test.mjs` | ✅ |
| preflight.R5.S3 | `test/test-gate.test.mjs` | ✅ |
| preflight.R5.S4 | `test/test-gate.test.mjs` | ✅ |
| preflight.R5.S5 | `test/test-gate.test.mjs` | ✅ |
| preflight.R6.S1 | `test/test-gate.test.mjs` | ✅ |
| preflight.R6.S2 | `test/test-gate.test.mjs` | ✅ |
| preflight.R6.S3 | `test/test-gate.test.mjs` | ✅ |
| preflight.R6.S4 | `test/test-gate.test.mjs` | ✅ |
| preflight.R6.S5 | `test/test-gate.test.mjs` | ✅ |
| preflight.R6.S6 | `test/test-gate.test.mjs` | ✅ |
| preflight.R7.S1 | `test/test-gate.test.mjs` | ✅ |
| preflight.R7.S2 | `test/test-gate.test.mjs` | ✅ |
| preflight.R7.S3 | `test/test-gate.test.mjs` | ✅ |
| preflight.R7.S4 | `test/test-gate.test.mjs` | ✅ |
| preflight.R7.S5 | `test/test-gate.test.mjs` | ✅ |
| preflight.R8.S1 | `test/test-gate.test.mjs` | ✅ |
| preflight.R8.S2 | `test/test-gate.test.mjs` | ✅ |
