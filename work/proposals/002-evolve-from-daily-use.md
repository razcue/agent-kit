---
status: accepted # 0.16.2 (F1–F11) done in change 011; 0.17.0 (N1, N2) in 012 and 013; 0.18.0 (N3, N4, N5 without splitting shared files) in 014–016; 0.18.1 (that split and a partial check) in 017; N6–N8 open
kind: workflow
date: 2026-12-24
from: five weeks of daily use in a production ERP (kit 0.16.1), one game project, and web research
---

# Evolve agent-kit from daily use

## Evidence (2026-11-21 → 2026-12-24, one ERP project)

| Signal | Measured |
|---|---|
| Work through the lanes | 86 changes, 25 features, 32 living specs, 1,862 scenarios, 49 production-fix folders |
| Skills called | spec 35, commit-free 32, preflight 20, qa 17, prod-fix 14, feature 13; reviewer agent 1; **retro 0, tdd 0** |
| Tool calls | Bash 8,966; Write 281; Edit 77. About 2,300 Bash commands write or edit files |
| PGlite harness | about 676 commands in 38 sessions; 57 copies of 6 helper files (17 distinct) in scratch |
| Disk | `.agent-kit/scratch` 12 GB (one database copy per test) |
| Context | 98 compactions; many sessions peak near 366k tokens; 3.06 billion cache-read tokens |
| `db-check` on the dev database | denied by auto mode as "Unauthorized Access"; the user applies every migration by hand |
| Prompts | 727 unique; about 121 mention production or deploys, 49 ask for commit files or a message |

## A. Fixes (0.16.2) — done, change 011

- **F1 Preflight compares with a stale base.** `changes.mjs` prefers the local main branch. When merges happen on
  GitHub, that ref goes stale (44 commits behind here), and preflight listed 158 migrations to apply. Use
  whichever of `<main>` and `origin/<main>` is newer, print its date, and suggest `git fetch` when it is old.
- **F2 `scripts check` rejects the kit's own prod-fix layout.** Every `1-detect.sql` is reported as a duplicate name
  (163 errors, 1 other). Use the folder in the name under `scripts/prod/`, and collapse each fix to one index row
  (`scripts/README.md` is 73 KB).
- **F3 `@test` paths** are resolved from the script's folder only; accept paths from the project root too.
- **F4 Session context counts scratch.** It says "4662 scripts". Count kept scripts only; ignore `node_modules` and database folders.
- **F5 The most useful knowledge is hidden.** Over the limit, the largest project scope collapses first, so 63 business
  entries become "use find" while small scopes stay. See N3.
- **F6 Git guard false positives:** `git cherry`, `git archive`, `git apply --check`, `git config <key>`,
  `git <cmd> --help`, and `git init` inside a scratch folder. The first four are read-only.
- **F7 The stray-script reminder misses most writes.** It matches `Write` only. Since Claude Code 2.1.269, PostToolUse
  for Bash can carry `tool_response.bashEditDiff.changedFiles` (beta, best effort). Read it when it is there.
- **F8 `qa status` reports 1,844 of 1,862 "never run"** although browser checks were done and written as ✅ rows in
  `tasks.md`. Count dated evidence from both places, and separate "browser", "database" and "unchanged" checks.
- **F9 `usage.mjs` has no data** (it only sees `scripts.mjs run`), so `retro` starts empty. See N4.
- **F10 `knowledge check`:** 9 entries with an invalid `type`, 56 summaries too long. Check on write, not on request.
- **F11 Two migrations can share a number** (2 cases). Preflight should warn.

## B. New features, by payoff

### N1 — `agent-kit db lab`: one kept PGlite harness (done, 0.17.0)
- Problem: the harness is rebuilt per change. 0.16.0 chose real PostgreSQL on the dev database, but auto mode and
  the user's own workflow keep agents off that database, so it went unused.
- Change: `db lab build` (apply all migrations once, save a snapshot keyed by their hash), `db lab test <file>`
  (restore, apply the new migration twice, run scenario checks), `db lab diff` (functions changed), `db lab gc`.
  PGlite is a devDependency of the project, never of the kit. Kept tests go in `tests/db/`, named by scenario id.
- Limits to state: PGlite is not Supabase. Roles, `pg_cron`, concurrency and timing still need the dev database.
- Gain: tests that survive the session; most of the 12 GB gone.

### N2 — `agent-kit ship`: what is where (done, 0.17.0, as `agent-kit release`)
- Problem: "which migrations do I run in prod", "is it deployed", "message for these 3 commits" are answered by hand each
  time. Two migrations were run in production too early and had to be rolled back.
- Change: a ledger `work/releases.json` (per item: migrations, prod fixes, env vars, code; state per environment).
  `ship plan` prints the ordered steps and what must **not** run yet; `ship mark <id> prod`; `ship message <range>`.
  Migration files get an optional `-- @requires` and `-- @deploy before-code|after-code`.
- `done` then means built and verified; `deployed` is separate.

### N3 — Knowledge that arrives when it's needed
- A `UserPromptSubmit` hook scores the prompt against entry names, tags and summaries, and adds at most 3 one-line
  pointers. Silent without a good match, once per entry per session. Deterministic, no model call.
- Session start then lists scopes with counts plus entries marked `pin: true`.

### N4 — Corrections become checks
- Problem: `retro` was never used, and the same corrections come back (about 10 requests to remove explanatory text from screens).
- Change: `corrections.mjs` reads the local transcripts on request and groups repeated corrections. Each accepted one
  becomes, in order of preference: a preflight pattern (`.agent-kit/rules/*.json`: glob, regex, message, plus passing and failing
  examples), a lint rule, or a knowledge entry. The kit suggests a retro after N closed changes, once.
- Evidence: TellOnce (arXiv 2606.13174) compiles corrections into runtime checks and activates one only after test cases
  pass. Violations fell from 99.8% to 34.7% and from 56.5% to 13.6% with one model on two benchmarks. Users were simulated.

### N5 — Files per change, for parallel sessions
- Problem: several sessions share one working tree; the user asks for "files for 073 only", and Claude builds partial patches by hand.
- Change: record files touched per work item (`bashEditDiff` + Write/Edit). `work files <id>` prints the exact
  `git add` list and flags files shared with another item. Offer a worktree when a second session starts on another item.

### N6 — Risk-based verification
- The `reviewer` agent ran once in 35 spec calls. Make it a required step only when a change touches money, permissions, or
  production data; leave it out elsewhere. Anthropic's harness work finds that agents grade their own work too kindly, and
  that a separate evaluator is worth its cost only beyond what the model does reliably alone.
- Evidence such as "unchanged" or "same as" must name the scenario or run it relies on.

### N7 — Smaller sessions
- One line when an item closes: "NNN is closed and saved; `/clear` before the next topic". Today the hint comes only after a compaction.
- Paged output: `specs trace`, `qa status` and preflight print a summary plus failures; `--all` for the rest (`trace` prints 190 KB).

### N8 — Private data guard
- Preflight warns about database URLs with a password, and about QA runs or fixtures containing real phones, ids or emails.
  Both came up in this window.

## C. Global knowledge to add

- ux: no standing explanatory text on screens (help popover, or explain once); filters stay locked while loading and old answers
  are discarded; default columns fit without sideways scrolling; plain text over chips for type and status.
- stack: SQL-language RPCs with `($n IS NULL OR …)` filters can get a poor generic plan; REVOKE EXECUTE from `anon` and `authenticated`
  on server-only functions; a named `@page` on a child can print a blank last sheet.
- meta: "let's discuss" means propose and wait; Supabase changes go through the dashboard, by the user.
- template: the "module page" standard (header, KPIs, filters, active filters, totals, table, export), generalised.

## D. Keep up with Claude Code and research

- **E1** Move trigger and skill checks to `claude plugin eval`: cases run with and without the plugin, so each skill has to
  show a gain. Has `--max-cost-usd` and `--threshold` for CI.
- **E2** Verify on Claude Code 2.1.358 (last verified: 2.1.293). Review `Interrupt`, `PreSkillShellCommand`, and the `model` and `context_window` hook fields.
- **E3** Pull instructions, don't add them. arXiv 2602.11988 found context files generally don't improve success and cost over 20% more.
  Python repositories only. Use E1 to delete whatever shows no gain.
- **E4** Templates: Pinia 4, VueUse 15, TypeScript 7, better-sqlite3 13 are a major ahead.

## Not proposed
- A planner / generator / evaluator pipeline by default: 20x the cost in Anthropic's own example.
- Vector memory: search over plain files is enough at 162 entries.
- Automatic production access of any kind.

## Suggested order
0.16.2: F1–F11 → 0.17: N1, N2 → 0.18: N3, N4, N5 → 0.19: E1, N6, N7, N8. Section C can go with any release.

## Sources
- https://arxiv.org/abs/2606.13174 · https://arxiv.org/abs/2602.11988
- https://www.anthropic.com/engineering/harness-design-long-running-apps
- https://code.claude.com/docs/en/hooks · https://code.claude.com/docs/en/plugin-evals · https://code.claude.com/docs/en/worktrees
