---
capability: release
---

# Release

## Purpose
What each environment has, and the ordered steps to bring production up to date. Every step is run by the user.

## Requirements

### release.R1 — Ordered plan
When `release plan` runs, the CLI shall list the steps still missing in production in order: migrations, code, `after-code` migrations, production fixes.

#### release.R1.S1 — Before and after the code @many
- Given two pending migrations, one with `-- @deploy: after-code`, and commits not yet in `origin/<main>`
- When `release plan` runs
- Then the steps are: first migration, code, second migration

#### release.R1.S2 — Not yet @exception
- Given an `after-code` migration and code that isn't in `origin/<main>`
- When `release plan` runs
- Then that migration is under "Do not run yet", with the reason

#### release.R1.S3 — Explicit dependency @interface
- Given a migration with `-- @requires: scripts/prod/2026-12-04-split`
- When that fix isn't recorded as applied
- Then the migration comes after it and is under "Do not run yet"

#### release.R1.S4 — Nothing pending @zero
- Given everything recorded in production
- When `release plan` runs
- Then it says production is up to date, with the date of the last record

#### release.R1.S5 — A cycle @boundary
- Given two items that require each other
- When `release plan` runs
- Then it exits 1 and names both

### release.R2 — Record what an environment has
When `release record <env> <file>` runs with a pasted `db applied` result, the CLI shall store which migrations that environment has, with the date; a production fix counts as applied when its report says so.

#### release.R2.S1 — Pasted result @simple
- Given the JSON result of the query from production
- When it is recorded
- Then the plan lists only the ones reported `missing`

#### release.R2.S2 — Not that result @exception
- Given a file that isn't a `db applied` result
- When it is recorded
- Then it exits 1 and the ledger doesn't change

#### release.R2.S3 — Migrations added meanwhile @boundary
- Given a result for a list of 486 migrations, and a 487th added since
- When it is recorded
- Then the 487th stays pending

#### release.R2.S4 — A production fix's own report @interface
- Given a fix whose `README.md` has a result in its "Apply" row, one with an empty row, and one with no `3-apply.sql`
- When `release plan` runs
- Then only the second is pending

#### release.R2.S5 — An old fix never applied @exception
- Given a fix written over 14 days ago with an empty "Apply" row
- When `release plan` runs
- Then the plan warns to confirm that it's still wanted before running it

### release.R3 — Mark by hand
When `release mark <env> <item…>` runs, the CLI shall record those items as "by hand", and refuse an item that doesn't exist.

#### release.R3.S1 — Unknown item @exception
- Given no migration or fix named `x.sql`
- When `release mark prod x.sql` runs
- Then it exits 1 and the ledger doesn't change

### release.R4 — No record yet
If production has no record, then `release plan` shall say so first and print how to get one, instead of listing every migration as pending.

#### release.R4.S1 — First use @zero
- Given no `work/releases.json`
- When `release plan` runs
- Then it asks for the `db applied` result and lists no steps

### release.R5 — Order for committed files
Where a committed migration can't be edited, `release order <file> after-code` shall store its place in the ledger, which wins over the header.

#### release.R5.S1 — Override @boundary
- Given a committed migration without a header
- When its order is set to `after-code`
- Then the plan places it after the code

### release.R6 — Facts for the message
When `release message [range]` runs, the CLI shall list the range's commits, migrations, new environment variables and production fixes, for the commit skill to write the message from.

#### release.R6.S1 — Four commits @many
- Given a range of 4 commits that add 2 migrations and 1 variable
- When `release message` runs
- Then all 7 are listed, and nothing else

### release.R7 — Never runs anything
The release commands shall not connect to a database or run a git command that writes.

#### release.R7.S1 — Read-only git @exception
- Given a read-only project
- When every release command runs
- Then the repository's refs and index are unchanged
