# Delta — database

## MODIFIED Requirements

### database.R7 — Prod-fix scaffold
When `db-check prodfix new <slug>` runs, the CLI shall create `scripts/prod/<date>-<slug>/` with `1-detect.sql`, `2-simulate.sql`, `3-apply.sql`, `4-verify.sql` and `README.md`, each script with a header the script registry reads (`@name`, `@summary`, `@usage`) that also says what it reads and writes, and never overwrite an existing folder.

#### database.R7.S1 — Four steps and a report @simple
- Given a project
- When `db-check prodfix new pinar-vueltos` runs
- Then the folder has the five files; `2-simulate.sql` ends by raising "SIMULATION, nothing changed" inside its transaction, and `3-apply.sql` starts with a guard that compares the detect snapshot

#### database.R7.S2 — Existing folder kept @exception
- Given that folder already exists today
- When the same command runs again
- Then it exits 1 and no file changes

#### database.R7.S3 — The registry accepts it @interface
- Given a fix just created with `prodfix new`
- When `scripts check` runs
- Then none of its four scripts is reported
