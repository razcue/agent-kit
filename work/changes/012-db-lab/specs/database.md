# Delta — database

## MODIFIED Requirements

### database.R9 — Checks kept, not rebuilt
The stack skill shall direct every database check to the lab (`agent-kit db lab`), then to a real target for what the lab can't show, and never to a harness built for one session.

#### database.R9.S1 — Reference in the stack skill @interface
- Given `stack-nuxt-supabase`
- When its references are read
- Then `db-checks.md` exists, lists `agent-kit db lab` and `db migration|run|applied`, says kept lab tests go in `tests/db/` and other kept checks in `scripts/db/`, and the skill's table links it

#### database.R9.S2 — No harness for one session @exception
- Given `db-checks.md`
- When its text is read
- Then it says not to build another temporary database, and names what the lab can't show: roles, `pg_cron` runs, concurrency and timing
