---
name: prod-fix
description: Use BEFORE fixing data in production (or any shared environment) — wrong balances, broken links between rows, a bad migration's effects, "fix this in prod", "I have an urgent issue in production". Four kept scripts the user runs in the SQL Editor — detect → dry run → apply → verify — with a report; Claude never connects to production.
---

# Production fix — detect → dry run → apply → verify

Scripts folder: in the session context (`db-check.mjs`). Questions: click options (AskUserQuestion), at most 4 per round. The user runs every script in the SQL Editor of the affected environment and pastes the result back. Never run anything against production yourself, never ask for its URL or keys.

## 0. Open the fix
`node <scripts>/db-check.mjs prodfix new <slug>` → `scripts/prod/<date>-<slug>/` with `1-detect.sql`, `2-simulate.sql`, `3-apply.sql`, `4-verify.sql` and `README.md`. Fill each script's header (`@reads`, `@writes`). Write the problem in the README in the user's words. If the cause is in code or a migration, plan that fix as well (`feature` or `spec` lane); the data fix doesn't replace it.

## 1. Detect (read-only) → **stop**
Write `1-detect.sql`: the affected rows (with codes, dates and amounts the user recognises), then a **snapshot** (counts or sums the fix depends on). Read-only only. Hand it over and stop until the user pastes the result. Record it in the README table. If the result surprises you, explain in plain words and re-detect before going on.

## 2. Dry run → **stop**
Write the fix once, in `2-simulate.sql`: `BEGIN;` → the fix → a report of what it would leave → `RAISE EXCEPTION 'SIMULATION, nothing changed. …'` → `ROLLBACK;`. The user runs it; the error message is the report. Stop for the pasted result. Not what was expected → change the fix and simulate again. Never move on after a failed or unexpected simulation.

## 3. Apply → **stop**
`3-apply.sql` = the same statements as the simulation, inside `BEGIN; … COMMIT;`, after a guard that compares the detect snapshot (`RAISE EXCEPTION 'Data changed since detect: …'` when it differs). Paste the snapshot values from step 1 into the guard. Give it to the user only after a good simulation. If the guard fires, go back to step 1. Stop for the pasted result.

## 4. Verify (read-only) → close
`4-verify.sql`: the detect query again (expect nothing left to fix), plus what must not have changed. Record the result.

## 5. Report and knowledge
Fill `README.md`: problem, cause, the four results, the fix, follow-up. Save the cause and how it was fixed as an `env` knowledge entry (`knowledge` skill), linked to the folder. The result in the README's "Apply" row tells `release-plan` that the fix is in production. Scripts stay in `scripts/prod/` as the record: never delete or edit them after they ran, and add a new step file if a second round is needed.
