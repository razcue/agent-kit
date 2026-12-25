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
