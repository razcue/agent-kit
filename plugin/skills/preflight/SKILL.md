---
name: preflight
description: Pre-merge check of the current branch — migrations to apply or wrongly edited, new env vars, new dependencies, possible secrets, debug leftovers, grants to anon/authenticated, undocumented scripts, failing database tests, and changes without their test. Use before a PR or merge, when a spec/feature is closing, or when the user asks "what do I need to do to ship this?".
---

# Preflight

1. Run `node <scripts>/preflight.mjs [base-branch]` (scripts path: next to `knowledge.mjs` in the session context). Default base: `mainBranch` from `agent-kit.json`, else `main`.
2. Report its output grouped as it prints. For each **violation**, say why it matters in one line.
3. Do not fix anything unless the user asks; then fix violations first.
4. **Tests owed by the uncommitted work** (database tests run here, about a minute; `--no-lab` only if the user asks):
   - a scenario changed and its test didn't → update the test to the new steps and see it pass;
   - a migration changes a rule and no lab test did → add or update a check in `tests/db/`;
   - no test can or needs to prove it → propose the reason and let the user confirm it before writing it: `-- @test: none — <reason>` in the migration, or a ✅ row `| <scenario id> | <reason> | ✅ |` in the work file. Never write one just to pass.
5. End with the user's to-do list for shipping: migrations to apply (in order), env vars to set per environment, and the git steps allowed by the project's git flow.

Exit code 1 means BLOCK.
