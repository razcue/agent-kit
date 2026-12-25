# Delta — qa

## MODIFIED Requirements

### qa.R6 — Latest result per scenario
When `qa.mjs status` runs, the CLI shall show each scenario's latest result from the QA runs and from the ✅ rows of merged changes, `re-check` when its text changed since that result, and `never run` when it has none.

#### qa.R6.S1 — Re-check after a change @boundary
- Given a scenario that passed and whose text then changed
- When `qa.mjs status` runs
- Then it shows `re-check`, an empty later row doesn't erase a result, and an untested scenario shows `never run`

#### qa.R6.S2 — Evidence from a merged change @one
- Given a scenario without a run and a merged change with the row `| auth.R1.S1 | browser on dev | ✅ |`
- When `qa.mjs status` runs
- Then the scenario counts as checked in the browser, apart from passes in a QA run

#### qa.R6.S3 — The later one counts @many
- Given a scenario that failed in a run and has a ✅ row in a change merged later, and another with the dates the other way round
- When `qa.mjs status` runs
- Then the first counts as checked and the second as failed

#### qa.R6.S4 — "Unchanged" is not a check @exception
- Given a ✅ row whose evidence is "unchanged"
- When `qa.mjs status` runs
- Then the scenario counts as `unchanged`, and an older real check of it is kept
