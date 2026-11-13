# Tasks — Parked work that survives topic and branch switches

- [x] T1 (resume.R1–R5) test: park / resume, parked list, per-branch checkpoint, compaction nudge
  - evidence: `node --test test/resume.test.mjs` → module export missing (red)
- [x] T2 (resume.R1 resume.R2) implement `setFrontmatter`, `parkWork`, `resumeWork`, CLI commands
- [x] T3 (resume.R4) implement per-branch checkpoints
- [x] T4 (resume.R3 resume.R5) implement `parkedSection`, branch-aware `resumeSection`, `compactNudge`, hook input
  - evidence: 10 passed (one test assertion corrected: it assumed a word order, the scenario only needs both facts)
- [x] T5 (resume.R6) skill text in `feature` and `spec`; skill-text test
  - evidence: `test/skill-text.test.mjs` red → green
- [x] T6 split tests by module for the TDD check (`work.test`, `checkpoint.test`, `session-start.test`, fixture in `test/helpers/`, exempted via `testIgnore`)
  - evidence: preflight PASS
- [x] T7 docs EN + ES, `docs.mjs sync` + `stamp`
  - evidence: `docs.mjs check` ✓
- [x] T8 verify
  - evidence: `npm test` → 261 passed; `live.mjs` PASS; triggers `spec` ✓ (`feature` haiku miss pre-existing, ✓ on sonnet earlier)

## Verification
| Scenario | Evidence (test or check) | Result |
|----------|--------------------------|--------|
| resume.R1.S1–S3 | `test/work.test.mjs` | ✅ |
| resume.R2.S1–S3 | `test/work.test.mjs` | ✅ |
| resume.R3.S1–S3 | `test/session-start.test.mjs` | ✅ |
| resume.R4.S1 resume.R4.S3 | `test/session-start.test.mjs` | ✅ |
| resume.R4.S2 | `test/checkpoint.test.mjs` | ✅ |
| resume.R5.S1–S3 | `test/session-start.test.mjs` | ✅ |
| resume.R6.S1–S2 | `test/skill-text.test.mjs` | ✅ |
