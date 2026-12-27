---
capability: preflight
---

# Preflight

## Purpose
What `agent-kit preflight` compares and reports before a merge.

## Requirements

### preflight.R1 — Base nearest to the work
When preflight or `tdd status` compares with the main branch, the script shall use the merge base nearest to HEAD among `<main>` and `origin/<main>`, and show that ref, commit and date.

#### preflight.R1.S1 — Local main is behind @boundary
- Given a local `prod` that is behind `origin/prod`, and a branch built on `origin/prod`
- When the changes are collected
- Then only the branch's own changes are listed, and the label names `origin/prod` with its date

#### preflight.R1.S2 — Unpushed commits on local main @one
- Given a local `prod` ahead of `origin/prod`, and a branch built on it
- When the changes are collected
- Then the base is the local `prod`

#### preflight.R1.S3 — No remote @zero
- Given a repository without `origin`
- When the changes are collected
- Then the base is the local main branch, without a fetch warning

### preflight.R2 — Old fetch
If the last `git fetch` is more than 7 days old, then preflight shall warn with its age and suggest `git fetch`.

#### preflight.R2.S1 — Forty days @boundary
- Given an `origin` last fetched 40 days ago
- When preflight runs
- Then a warning says the last fetch was 40 days ago

### preflight.R3 — Migration numbers are unique
When a new migration has the same leading number as another one in its folder, preflight shall warn and name both files.

#### preflight.R3.S1 — Two migrations, one number @many
- Given `202611020000_a.sql` in the base and a new `202611020000_b.sql`
- When preflight runs
- Then a warning names both files

#### preflight.R3.S2 — Old duplicates stay quiet @boundary
- Given two migrations with the same number, both already in the base
- When preflight runs
- Then there is no warning about them

### preflight.R4 — Project rules
When preflight runs, it shall check the added lines against each rule in `work/rules/*.json` (files, pattern, message, level, examples) and report matches as warnings, or as violations when the rule's level is `block`.

#### preflight.R4.S1 — A match @one
- Given a rule for `app/**/*.vue`
- When an added line matches its pattern
- Then a warning shows the file, line and message; lines that were already there don't

#### preflight.R4.S2 — Examples prove the rule @exception
- Given a rule whose `bad` example doesn't match, whose `good` example does, or that lacks either
- When preflight runs
- Then the rule is off and preflight says why

#### preflight.R4.S3 — Promoted to blocking @interface
- Given a rule with `level: block`
- When an added line matches
- Then preflight exits 1

#### preflight.R4.S4 — An invalid or very slow pattern @boundary
- Given a rule with an invalid pattern, or one that doesn't finish in time
- When preflight runs
- Then that rule is reported and the other checks still run

#### preflight.R4.S5 — No rules @zero
- Given no `work/rules/`
- When preflight runs
- Then its output is the same as before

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
