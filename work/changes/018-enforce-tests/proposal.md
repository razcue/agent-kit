---
id: 018-enforce-tests
status: done # draft | approved | in-progress | done | dropped
merged: 2026-12-27
---

# Preflight enforces tests

## Why
A project can have database tests and still change a rule without touching them: only a sentence in `AGENTS.md` asks for it. Preflight doesn't run the lab, and doesn't say when a scenario changed and its test didn't.

## What changes
- In: a check of the **uncommitted** work, run by `agent-kit preflight`, that blocks when:
  1. a database test fails (preflight runs the lab when a migration or a lab test changed);
  2. the Given/When/Then of a scenario changed and the test that names it didn't;
  3. a new migration changes a function, trigger or constraint and no lab test changed.
- In: a list, as a warning, of new or changed scenarios without a test.
- In: two ways to say "not needed" with a reason: `-- @test: none — <reason>` in the migration, a ✅ row for the scenario.
- Out: running unit or browser tests; a git hook; checking work that is already committed; writing the tests.

## Capabilities
- `preflight` — R5, R6, R7, R8 added

## Facts checked (2026-12-27, a real ERP that uses the kit)
- Its working branch is 125 commits ahead of its main branch. Against the main branch, old work would be reported on every run, and any old test would hide a missing one: hence only the uncommitted work.
- In 6 weeks: 92 commits, 60 with a migration that changes rules, 10 of those without a spec change.
- Commits that touch scenarios change 21 of them (median), 58 at the 90th percentile. Many are about pages. Blocking on each new one without a test would stop almost every commit: hence a warning.
- The whole lab suite, 426 checks in 25 files, takes about 40 s.

## Assumed business rules
- [x] A1 Only uncommitted work is checked. Work already committed is never blocked. → confirmed (user, 2026-12-27)
- [x] A2 The three cases above block; a new scenario without a test only warns. → confirmed (user, 2026-12-27)
- [x] A3 Preflight runs the whole lab suite when a migration or a lab test changed, and skips it when nothing changed since the last pass. → confirmed (user, 2026-12-27)
- [x] A4 Cases 2 and 3 only apply in projects that have lab tests (`tests/db/*.lab.mjs`) or, for case 2, any test naming the scenario. → confirmed (user, 2026-12-27)

## Limits
- "The test changed" is not "the test is right": the agent or the reviewer still has to read it.
- A migration that changes a rule and an unrelated lab test in the same work passes case 3.
