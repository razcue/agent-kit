---
status: accepted # proposed | accepted | rejected | done — P2, P4, P6, P7, P8 shipped in 008 (0.15.0); P3 in 009, P5 in 010 (0.16.0); P1 (eaerp) later
kind: workflow
date: 2026-11-12
from: Claude Code history of active projects (2026-09-12 → 2026-11-12)
---

# Fit agent-kit to how Rayko actually works

## Evidence

- **Projects with Claude activity in the last 2 months:** eaerp, t3super, razcue.github.io,
  bandaban (and agent-kit itself). Every other folder in `~/WebstormProjects` has no Claude
  history and was left out.
- **Volume:** 744 prompts across 17 sessions, all on Opus. eaerp accounts for 82% of them
  (608).
- **agent-kit adoption:** **0 projects** have it. None has `agent-kit.json`, `work/` or
  `.knowledge/`. The Skill tool was called 8 times in two months, never for an agent-kit
  skill.
- **Session shape:** one eaerp session ran from 2026-10-15 to 2026-11-04. It held 335
  prompts, about 9.9M output tokens and about 20 compactions. Another ran from 11-04 to
  11-12 with 189 prompts. Topics switch inside one session (bots, then hotfixes, then
  conciliación, then the bots again).
- **Where context lives today:** eaerp's AGENTS.md is 92 KB (about 23k tokens every
  session), plus 50 auto-memory files in `~/.claude/projects/…eaerp/memory/`. Those files
  are business rules, plans and UX rules that belong in `.knowledge/`.

| Recurring pattern in prompts | Count |
|---|---|
| "give me a commit message" (the user commits by hand) | 42 |
| …of which "check previous commits on structure and language" | 17 |
| Pasted SQL results, SQL errors, or "give me a SQL to run in prod" | 49 |
| Pasted runtime/API errors | 50 |
| Seed / purge script work (often FK-order failures pasted back) | 26 |
| "explain …" (business rules, columns, flows) | 30 |
| "propose / give me ideas", then pick from options | 34 |
| Asked explicitly for click-option questions, 4–5 at a time | 13 |
| Checklist artifact + claude-in-chrome QA runs on localhost | 12 / 15 |
| Rollbacks, "sorry", "that's not how we work", "wrong business model" | 25 |
| "where did we stop?" / "what's left?" / "what next?" | 9 |
| Prompts with bullet lists of several changes | 105 |
| Spanish or mixed-language prompts | ~81 |
| Tool calls rejected / interrupted (e.g. an `rm` alert broke a Chrome run) | 49 / 20 |

The tool log has one more signal. In at least three eaerp sessions Claude **rebuilt the
same throwaway PGlite harness** (`q.mjs`: apply a migration twice to prove it is
idempotent, then dump functions), with over 300 Bash calls into it. It disappears at the
end of every session.

## Proposals (ranked by payoff)

### P1 — Put eaerp on agent-kit (prerequisite for everything else)
- `npx @razcue/agent-kit init --kind existing --stack nuxt-supabase --git read-only`, then
  the `adopt` skill, one AGENTS.md section at a time. Target: under 5k tokens per session.
- New `agent-kit knowledge import-memory`: read a project's Claude auto-memory folder, map
  each file to a `.knowledge/<scope>/` entry (`type: project` plans → `work/changes`
  proposals; `feedback` → `ux` or `meta`; facts → `business` or `env`). Show the mapping
  and get approval before writing anything. Today the knowledge sits outside the repo and
  outside agent-kit's reach.
- eaerp doesn't follow the template layout (`migrations/`, `scripts/test-data/`,
  `scripts/purge-operativo.sql`). Make sure `qa.testDataDir` plus a new `migrationsDir`
  setting let preflight and QA work without moving files.

### P2 — "Commit message" is a hand-off, not a commit
- The `commit` skill already hands over the command in read-only flow. It needs to trigger
  on "give me a commit message", "commit message as WIP" and "single commit for all".
  Add these to `triggers.mjs`.
- Learn the style once and stop asking: read `git log`, write the result to
  `.knowledge/stack/commit-style` (English, concise, Spanish domain terms verbatim). Then
  it is never re-derived and the user never has to say "check previous commits on
  structure and language" again.
- WIP variant: `wip(scope): …` for branch switches. These happened several times, e.g.
  "commit as WIP so I can move to another branch".

### P3 — Sessions that survive topic and branch switches
- **Parked work:** a `status: parked` for features and changes, with branch and next step
  stored. `session-start` lists parked items for the current branch, plus the ones on
  other branches. "Where did we stop with mensajería?" becomes a lookup, not a dig through
  a compacted transcript.
- **Topic-switch nudge (Stop hook):** if a prompt opens new work while another item is
  active, or the session has gone past N compactions, add one line: "Parked X. Start a
  fresh session (`/clear`): the work is saved in `work/`." Silent otherwise.
- The checkpoint already saves branch, files and active work. Key it per branch, so a
  hotfix on `fixes_asap` doesn't overwrite the resume point on `dev`.

### P4 — QA lane: checklist → Chrome run → recorded result
The user asks for this all the time: "create a checklist artifact and use claude-in-chrome
at localhost to check all these items".
- A `qa` skill, or an extension of `preflight`. It starts `qa.mjs run` for the changed
  scenarios, drives them in Chrome on the dev URL from `agent-kit.json`
  (`qa.devUrl`), and ticks pass / fail / blocked in `work/qa/runs/<date>.md`. It records a
  GIF only on failures.
- Publish or refresh `checklist.html` as a claude.ai Artifact. The user already works from
  artifact links, and the run would write results back to that artifact.
- **Production guard hook** on `mcp__claude-in-chrome__navigate`: block hosts listed in
  `qa.forbiddenHosts` (the Netlify ERP, the `eaerp-rho.vercel.app` prod URL). This turns
  the memory rule `no-browser-on-production-erp` into enforcement.
- Ship a project allowlist for the read-only and scratch commands a QA run needs, so a
  permission prompt doesn't break a Chrome run. A rejected `rm` alert broke one on 11-12.

### P5 — Database safety kit for a Supabase app with hand-run prod SQL
- **Promote the PGlite harness** into the `stack-nuxt-supabase` skill as a kept project
  script (`scripts/db/check-migration.mjs`, PGlite as a project devDependency, not a kit
  dependency). It applies the migration twice (idempotency), runs smoke queries and dumps
  changed functions. The `spec` skill's plan adds a task "migration checked" for schema and
  RPC work.
- **Purge-order check:** `qa.mjs purge-check` derives the FK graph from the migrations and
  fails when `purge.sql` deletes a parent before its children. That is the cause behind
  most of the pasted `23503` errors.
- **Prod SQL playbook** (stack-skill reference): every prod fix comes as four kept
  scripts: detect → simulate (a `SIMULACIÓN, nada cambió` dry run, which the user already
  likes) → apply → verify. They live in `scripts/prod/<date>-<slug>/`, each opens with a
  comment saying what it reads and what it writes, and the incident report goes in
  `.knowledge/env/incidents/`. Include the kept "which migrations are applied in prod" query
  (it was asked for on 11-12).
- Optional for dev only: the read-only Supabase MCP, so dev queries stop being copy-paste
  rounds. Prod stays manual.

### P6 — Confirm business rules before code (fewer rollbacks)
- `spec` proposals and `feature` files get an **"Assumed business rules"** block, listing
  each assumption as a yes/no or option question (AskUserQuestion, 4 at a time). The user
  approves that block before any code is written. The rollbacks traced back to wrong
  assumptions about the business model (promociones, route planning without stock,
  contra-entrega cobro).
- Every correction like "that's not how we work" becomes a `business` knowledge entry
  straight away, via the `knowledge` skill. Today these land in auto-memory or nowhere.

### P7 — Batch tweaks in the fast-track lane
About 105 prompts are bullet lists of small UI changes. Let one `feature` file hold a
**checklist of tweaks** (one task per bullet, each with evidence) and let it go past the
3-file limit when every item is cosmetic (no schema, permission or money change). The
first item that touches money or permissions still goes to `spec`.

### P8 — Interaction defaults (global meta knowledge)
- Choices go through click options, at most 4 questions per round. Ideas come as a short
  option list, and anything not chosen is saved to an `ideas.md` (bandaban did this).
- Language: replies in English, Spanish domain terms kept verbatim. Explain business or
  production problems in Spanish when asked ("Cambia a español así puedo entender mejor").
  Make this a profile option, `explainLanguage`.
- Errors the user pastes: reproduce them first (dev server log, failing request), then fix
  and say which check proves the fix.

## Not proposed
- Non-code chats inside project sessions (phones, hotels, visas, weather): a habit, not a kit
  change. Better in a separate chat so they don't fill the project's context.
- Folders with no Claude history in the last 2 months (aqua_restaurant, havanaexpress, …): out of scope by request.

## Suggested order
P1 → P2 → P3 → P5 → P4 → P6 → P7 → P8. P1 unlocks the rest. P2 and P3 cost little and pay
off every day. P5 and P4 cover the eaerp risk area: money, prod data and QA.
