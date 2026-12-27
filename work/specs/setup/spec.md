---
capability: setup
---

# Setup

## Purpose
How `agent-kit init` and `agent-kit upgrade` set a project up: questions, detected facts, the files they write.

## Requirements

### setup.R1 — Main branch detection
When `init` runs without `--main` in a git repository, the CLI shall set `mainBranch` to origin's HEAD branch or to the only branch named main, master, trunk, production or prod, and ask for it when neither identifies one branch.

#### setup.R1.S1 — Only master exists @simple
- Given a repository whose only branch is `master`
- When `agent-kit init --yes` runs
- Then `agent-kit.json` has `"mainBranch": "master"`

#### setup.R1.S2 — Origin HEAD decides @one
- Given origin's HEAD points to `production` and both `main` and `production` exist
- When the main branch is detected
- Then it is `production`, without a question

#### setup.R1.S3 — Two candidates, not sure @many
- Given branches `main` and `master`, no origin HEAD, the current branch `master`
- When the main branch is detected
- Then the result is `master` marked not sure, so an interactive `init` asks "Main (production) branch" with `master` as the default

#### setup.R1.S4 — Not a git repository @zero
- Given a folder that is not a git repository
- When `agent-kit init --yes` runs
- Then `mainBranch` is `main`

#### setup.R1.S5 — The flag wins @interface
- Given a repository whose only branch is `master`
- When `agent-kit init --yes --main develop` runs
- Then `mainBranch` is `develop`

#### setup.R1.S6 — No usual name @boundary
- Given a repository whose only branch is `develop`
- When the main branch is detected
- Then the result is `develop` marked not sure

### setup.R2 — Configured branch re-checked on upgrade
If the configured `mainBranch` exists neither as a local nor as a remote branch, then `upgrade` shall replace it with the detected branch when detection is sure, ask for it in an interactive run, and keep it with a warning in a `--yes` run.

#### setup.R2.S1 — Wrong branch corrected @exception
- Given `"mainBranch": "main"` in a repository whose only branch is `master`
- When `agent-kit upgrade --yes` runs
- Then `mainBranch` becomes `master` and the output says so

#### setup.R2.S2 — Existing branch kept @boundary
- Given `"mainBranch": "master"` and the branch `master` exists
- When `agent-kit upgrade --yes` runs
- Then `mainBranch` stays `master` and nothing about it is printed

### setup.R3 — Unasked fields survive a re-run
When `init` or `upgrade` rewrites `agent-kit.json`, the CLI shall keep every field it doesn't ask about, such as `testCommand` and `contextBudget`.

#### setup.R3.S1 — Hand-set fields kept @boundary
- Given `agent-kit.json` with `"testCommand": "node --test"` and `"contextBudget": 6000`
- When `agent-kit upgrade --yes` runs
- Then both fields are still there with the same values

### setup.R4 — CLAUDE.md and AGENTS.md are two files
When `init` or `upgrade` finds that one of `CLAUDE.md` and `AGENTS.md` is a link to the other, the CLI shall replace the link so that `AGENTS.md` holds the rules and `CLAUDE.md` is a real file with `@AGENTS.md`, and `AGENTS.md` never imports itself.

#### setup.R4.S1 — CLAUDE.md links to AGENTS.md @simple
- Given `AGENTS.md` with the project's rules and `CLAUDE.md` as a symlink to it
- When `agent-kit init` runs, twice
- Then `CLAUDE.md` is a real file with `@AGENTS.md`, `AGENTS.md` keeps its rules plus the kit's block, and the second run changes nothing

#### setup.R4.S2 — AGENTS.md links to CLAUDE.md @boundary
- Given `CLAUDE.md` with the project's rules and `AGENTS.md` as a symlink to it
- When `agent-kit init` runs
- Then the rules are in a real `AGENTS.md`, `CLAUDE.md` only imports it, and the old `CLAUDE.md` is in the backup

#### setup.R4.S3 — Import left by 0.18.1 @exception
- Given `CLAUDE.md` as a symlink to an `AGENTS.md` that ends with `@AGENTS.md`
- When `doctor` and then `init` run
- Then `doctor` reports `CLAUDE.md`, and `init` removes that line from `AGENTS.md`

#### setup.R4.S4 — The linked file doesn't exist yet @zero
- Given `CLAUDE.md` as a symlink to an `AGENTS.md` that doesn't exist
- When `agent-kit init` runs
- Then both are created as real files
