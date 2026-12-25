---
capability: scripts
---

# Scripts

## Purpose
The registry of kept scripts, and the reminders that keep scripts findable.

## Requirements

### scripts.R1 — Production fixes in the registry
The script registry shall name a script under `scripts/prod/<fix>/` as `<fix>/<name>` and list each fix as one row of `scripts/README.md`.

#### scripts.R1.S1 — Two fixes with the same steps @many
- Given two fixes, each with `1-detect.sql` and `4-verify.sql`
- When `scripts check` runs and the index is written
- Then there is no duplicate-name error, and the index has one row per fix

#### scripts.R1.S2 — A real duplicate @exception
- Given `scripts/a/x.mjs` and `scripts/b/x.mjs`
- When `scripts check` runs
- Then it reports that `x` is used twice

### scripts.R2 — Test path
When a script declares `@test`, the registry shall look for the file from the script's folder and then from the project root.

#### scripts.R2.S1 — From the project root @interface
- Given `scripts/maps/m.mjs` with `@test: scripts/maps/m.test.mjs`
- When `scripts check` runs
- Then the test is found

#### scripts.R2.S2 — Missing test @exception
- Given a `@test` file that exists in neither place
- When `scripts check` runs
- Then it reports the file as not found

### scripts.R3 — Stray scripts written through Bash
When Claude Code reports the files a Bash command created, the hook shall give the stray-script reminder for them as it does for Write.

#### scripts.R3.S1 — Heredoc at the project root @simple
- Given a Bash call whose `bashEditDiff` lists a new `check.py` at the project root
- When the hook runs
- Then the reminder names `check.py`

#### scripts.R3.S2 — No list, or a tracked file @zero
- Given a Bash call without `bashEditDiff`, or one that changed a script git already tracks
- When the hook runs
- Then it prints nothing

### scripts.R4 — Direct runs are counted
When a Bash command runs a script of `scripts/` or `.agent-kit/scratch/` directly, the hook shall record the run, and `usage` shall count it.

#### scripts.R4.S1 — node scripts/x.mjs @one
- Given `node scripts/db/seed.mjs --dry` run through Bash
- When `agent-kit usage` runs
- Then `seed` has 1 run and isn't listed as unused

#### scripts.R4.S2 — Only mentioned @boundary
- Given `cat scripts/db/seed.mjs` run through Bash
- When the hook runs
- Then no run is recorded
