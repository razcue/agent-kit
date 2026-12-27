# Plan — Preflight enforces tests

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Script | `plugin/scripts/test-gate.mjs` (new) | changed scenarios, tests that name them, rule changes in a migration, the waivers |
| Script | `preflight.mjs` | calls it, runs the lab, `--no-lab` |
| Script | `db-lab.mjs` | failed checks as data; remembers the last pass in `.agent-kit/lab/` |
| Skills | `preflight`, `feature`, `spec`, both commit skills, `stack-nuxt-supabase` | update the test with the scenario; how to waive |
| Docs | guardrails, CLI, database lab (EN + ES), changelog | what blocks and how to answer |

## Decisions
- Compared with `HEAD`, not with the main branch.
- A test is the text from the line naming the id to the next test. Comparing the whole file would accept any edit in it.
- The waiver of a scenario reuses the ✅ rows the kit already reads, and counts only if it was added in the uncommitted work.
- The whole suite, not the files that look related: one function serves several areas.

## Risks
- About 40 s more on a preflight with a migration, once per change.
- PGlite and a type check together need memory: they never run at the same time.

## Order
1. Changed scenarios and tests (R6, R8). 2. Migrations (R7). 3. The lab run (R5). 4. Skills and docs. 5. Try it on a copy of the ERP: replay past commits and count false alarms before releasing.
