---
capability: preflight
---

## ADDED Requirements

### preflight.R5 — Database tests run
When preflight runs with an uncommitted migration, lab test or shared lab file, and the project has lab tests, preflight shall run the whole lab suite and report each failed check as a violation.

#### preflight.R5.S1 — A failing check blocks @exception
- Given an uncommitted migration that breaks a rule a lab test checks
- When preflight runs
- Then it exits 1 and names the file and the check

#### preflight.R5.S2 — Nothing about the database changed @zero
- Given uncommitted changes in pages only
- When preflight runs
- Then the lab doesn't run

#### preflight.R5.S3 — Already passed @boundary
- Given a suite that passed, and the same migrations and lab tests since
- When preflight runs again
- Then the lab doesn't run and preflight says it passed before

#### preflight.R5.S4 — Left out by hand @interface
- Given `preflight --no-lab`
- When there is an uncommitted migration
- Then the lab doesn't run and a warning says the database tests were not run

#### preflight.R5.S5 — The lab can't start @exception
- Given a project with lab tests and without PGlite installed
- When preflight runs with an uncommitted migration
- Then a violation says the database tests could not run, and why

### preflight.R6 — A changed scenario changes its test
If the steps of a living-spec scenario changed since the last commit and the test that names it didn't, then preflight shall report a violation with the scenario and its test file.

#### preflight.R6.S1 — The test stayed the same @exception
- Given a scenario whose Then changed from 5 to 10, and an unchanged test that names it
- When preflight runs
- Then it exits 1 and names the scenario and the file

#### preflight.R6.S2 — The test changed too @one
- Given that same scenario and a change inside the test that names it
- When preflight runs
- Then there is no violation

#### preflight.R6.S3 — Another test of the same file changed @boundary
- Given a changed scenario, its test unchanged, and another test of that file changed
- When preflight runs
- Then the violation is still reported

#### preflight.R6.S4 — Only the title or the spacing @boundary
- Given a scenario whose title, tag or line breaks changed, with the same steps
- When preflight runs
- Then there is no violation

#### preflight.R6.S5 — Reviewed and still right @interface
- Given a changed scenario with a ✅ row added in the work files that names it and says why
- When preflight runs
- Then there is no violation

#### preflight.R6.S6 — Already committed @boundary
- Given a scenario changed in an earlier commit of the branch, with its test unchanged
- When preflight runs
- Then there is no violation

### preflight.R7 — A migration that changes a rule changes a test
Where a project has lab tests, if a new uncommitted migration changes a function or trigger or policy or constraint and no lab test changed, then preflight shall report a violation.

#### preflight.R7.S1 — No test changed @exception
- Given an uncommitted migration that replaces a function, and no change in `tests/db/`
- When preflight runs
- Then it exits 1 and names the migration

#### preflight.R7.S2 — Not needed, with a reason @interface
- Given that migration with `-- @test: none — only a comment changed`
- When preflight runs
- Then there is no violation, and the reason is shown

#### preflight.R7.S3 — Without a reason @boundary
- Given that migration with `-- @test: none`
- When preflight runs
- Then the violation stays and asks for the reason

#### preflight.R7.S4 — Only data or a column @zero
- Given an uncommitted migration that only adds a nullable column
- When preflight runs
- Then there is no violation

#### preflight.R7.S5 — No lab tests in the project @zero
- Given a project without `tests/db/*.lab.mjs`
- When preflight runs with that migration
- Then there is no violation

### preflight.R8 — Scenarios without a test are listed
When an uncommitted change adds a living-spec scenario or changes its steps, and no test or ✅ row names it, preflight shall list it in one warning grouped by capability.

#### preflight.R8.S1 — Twenty new ones @many
- Given 20 new scenarios in two capabilities, 5 of them with a test
- When preflight runs
- Then one warning names the other 15 by capability, and preflight doesn't exit 1 for them

#### preflight.R8.S2 — A row that isn't verified @exception
- Given a new scenario whose only row in the work files is empty or without ✅
- When preflight runs
- Then it is still listed
