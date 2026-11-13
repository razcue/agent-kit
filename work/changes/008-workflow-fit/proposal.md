---
id: 008-workflow-fit
status: done # draft | approved | in-progress | done | dropped
merged: 2026-11-13
---

# Fit the workflow to how the user works

## Why
Two months of Claude history (`work/proposals/001-workflow-from-history.md`) show that
the user:
- asks for a commit message and commits by hand (42 times), re-asking each time for the
  log's style to be followed;
- runs QA as "checklist artifact + claude-in-chrome on localhost", with one rule held only
  in memory: never open the production ERP;
- loses work to wrong business assumptions (25 rollbacks or corrections);
- sends bullet lists of small UI tweaks (105 prompts);
- wants decisions offered as click options.

The user confirmed P2, P4, P6, P7 and P8 of that proposal on 2026-11-12.

## What changes
- In:
  - **P2 commits.** Two project skills replace the plugin `commit` skill:
    `commit-conventional` (commitlint) and `commit-free`. `init`/`upgrade` install the one
    that matches `commitConvention`. Both learn the project's commit style once
    (`.knowledge/stack/commit-style.md`), answer "give me a commit message" and WIP
    requests, and hand over the command in read-only flow. Conventional projects get a
    `commitlint` npm script for checking a message by hand and a `wip` type. The git guard's
    existing message check is written into the spec.
  - **P4 QA.** A new `qa` plugin skill: ask whether to record the run (GIF) before the
    browser opens, run the chosen scenarios on `qa.devUrl`, record results with
    `qa.mjs run`. `init` asks for production URLs (`qa.forbiddenHosts`) and the dev URL. A
    new PreToolUse hook `browser-guard.mjs` blocks Chrome navigation to those hosts.
  - **P6.** The spec and feature skills list the business rules they assume as click-option
    questions and write no code until each is answered. Confirmed or corrected rules go to
    `business` knowledge.
  - **P7.** One feature file may hold a list of cosmetic tweaks, one task each, past the
    3-file limit.
  - **P8.** Global meta knowledge `interaction-defaults`: click-option questions, at most 4
    per round; explanations and docs in the profile language, another language only when
    asked.
- Out:
  - P1 (adopting eaerp, importing auto-memory): later.
  - P3 (parked work) and P5 (DB check scripts, `prod-fix` skill): to discuss after this
    change.

## Capabilities
- `commits` — new: commit skill per convention, learned style, commit-message hand-off, the
  guard's message check, manual check script.
- `qa` — modified (added R12–R14): QA skill run, production and dev URLs at setup, browser
  guard.
- `lanes` — new: assumed business rules first, batched cosmetic tweaks, click-option
  questions, reply language.

## Open questions
- [x] Q1 How the two commit skills ship → project skills, only the matching one installed
  (answered 2026-11-13).
- [x] Q2 Commitlint enforcement → git-guard check + husky + a manual `commitlint` script.
- [x] Q3 Where QA lives → a new `qa` plugin skill (trigger case + `EXPECTED_SKILLS`).
- [x] Q4 Hosts the browser guard blocks → only those asked at setup (`qa.forbiddenHosts`),
  plus their subdomains.
- [x] Q5 WIP commits: allow a `wip` type in commitlint (needs a custom `type-enum`), or
  write them as `chore(scope): wip …` with the stock rules? → `wip` type (2026-11-13)
- [x] Q6 Plugin-only installs (no `init`) lose the commit skill. Acceptable, since the
  hooks are already silent outside agent-kit projects? → yes (2026-11-13)

## Links
- Knowledge: [[work-lanes]], [[confirm-every-action]]
- Source: `work/proposals/001-workflow-from-history.md`
