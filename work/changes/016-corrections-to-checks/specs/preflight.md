# Delta — preflight

## ADDED Requirements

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
