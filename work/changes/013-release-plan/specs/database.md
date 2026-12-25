# Delta — database

## MODIFIED Requirements

### database.R6 — Applied migrations, read-only SQL
When `db-check applied` runs, the CLI shall print one read-only query that compares the migration files in `db.migrationsDir` with `_migrations` and returns the missing ones in a single row, to run in the SQL Editor, without connecting anywhere.

#### database.R6.S1 — Query from the files @simple
- Given migrations `0001_a.sql` and `0002_b.sql`
- When `db-check applied` runs
- Then the query names both files in a `VALUES` list, has no `INSERT`, `UPDATE`, `DELETE` or DDL, and the CLI connected to nothing

#### database.R6.S2 — Quotes escaped @boundary
- Given a migration file named `0003_o'brien.sql`
- When the query is printed
- Then the name appears as `'0003_o''brien.sql'`

#### database.R6.S3 — One row, whatever the size @many
- Given 158 missing migrations and an SQL editor that shows at most 100 rows
- When the query runs
- Then all 158 names are in one row, with the total and an id of the list compared
