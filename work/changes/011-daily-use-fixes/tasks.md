# Tasks — Fixes from five weeks of daily use (0.16.2)

- [x] T1 failing tests for every scenario
  - evidence: 15 failures before the implementation
- [x] T2 F1, F11 (preflight.R1–R3) `changes.mjs`, `preflight.mjs`
  - evidence: on the ERP, `origin/prod @ 4de482e3 (2026-11-15)` instead of the stale local branch; 158 → 121 migrations; "last fetch 39 days ago"
- [x] T3 F2, F3 (scripts.R1 scripts.R2 database.R7) registry and scaffold
  - evidence: on the ERP, `scripts check` 163 → 0 errors; generated index 73 KB → 20 KB
- [x] T4 F4, F5 (session.R1 session.R2) session context
  - evidence: on the ERP, 250 scripts instead of 4,662; all 63 business names present; 7,659 characters
- [x] T5 F6 (guardrails.R1 guardrails.R2) git guard
- [x] T6 F7, F9, F10 (scripts.R3 scripts.R4 knowledge.R1) PostToolUse hook
  - evidence: real session on Claude Code 2.1.358 with recording on: both reminders shown, the run recorded; about 34 ms per call
- [x] T7 F8 (qa.R6) `qa status`
  - evidence: on the ERP, never run 1,844 → 10; the 104 `re-check` all have a changed sentence or steps
- [x] T8 docs EN + ES, changelog, version 0.16.2

## Verification
| Scenario | Evidence (test or check) | Result |
|---|---|---|
| all | test names start with the scenario id: `changes`, `preflight`, `git-guard`, `scripts`, `script-nudge`, `usage`, `session-start`, `knowledge`, `qa`, `db-check` tests | ✅ |
