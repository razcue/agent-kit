# Tasks — Knowledge that arrives when it's needed

- [x] T1 (knowledge.R2, R3) `recall.mjs`
  - evidence: 745 real prompts replayed locally: pointers on 363 at first, 165 after tuning; 0.04 s per prompt
- [x] T2 (session.R2) session start with counts and pins
- [x] T3 `knowledge` skill (`pin`, `tags`); docs EN + ES

## Verification
| Scenario | Evidence (test or check) | Result |
|---|---|---|
| knowledge.R2.S1–S6, knowledge.R3.S1 | `test/recall.test.mjs` | ✅ |
| session.R2.S1–S3 | `test/session-start.test.mjs`, `test/knowledge.test.mjs` | ✅ |
