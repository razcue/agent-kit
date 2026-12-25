---
name: release-plan
description: What production has and what is still missing — "which migrations do I run in prod", "give me the deploy order", "is it deployed?", "mark it as deployed", "I ran the migrations in prod". Prints the ordered steps (migrations, code, after-code migrations, production fixes) and what must not run yet. The user runs every step. Not for writing a data fix (`prod-fix`) or checking a diff before a merge (`preflight`).
---

# Release plan

Scripts folder: in the session context (`release.mjs`, `db-check.mjs`). Never deploy, never connect to production, never run a git write: hand over the steps.

## Answer
1. `node <scripts>/release.mjs plan` (another environment: `plan dev`).
2. Give the user its steps in that order, and **Do not run yet** as it is, with the reason. Never move a step up because it looks harmless: running one too early is what this prevents.
3. Nothing recorded, or the last record is older than the last deploy → ask for a fresh one (below) before giving steps.
4. A ⚠ about old production fixes → ask whether each is still wanted before listing it as a step.
5. A ⚠ about an old `git fetch` → ask the user to run it; the code step depends on it.

## Record what an environment has
- `node <scripts>/db-check.mjs applied` prints a read-only query. The user runs it in the SQL Editor and pastes the result. Save it in `.agent-kit/scratch/` and run `release.mjs record prod <file>`.
- "I ran 0300 and 0400 in prod" → `release.mjs mark prod 202612240300 202612240400` (`mark prod code` for a deploy git can't show). Mark only what the user says ran without errors. Prefer the query: it also finds what was missed.
- A production fix counts once its README has a result in the "Apply" row.

## Order of a migration
- Dropping or renaming something the deployed code still uses → `-- @deploy: after-code` in its first lines. Something else must run first → `-- @requires: <migration, or scripts/prod/<fix>>`. Write both when you write the migration.
- Already committed → don't edit it: `release.mjs order <file> after-code`.

## Message for a PR or a deploy
`release.mjs message [range | N]` lists the commits, migrations, new variables and fixes. The commit skill writes the message from that.
