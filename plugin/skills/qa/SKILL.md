---
name: qa
description: Run QA in the browser against the living-spec checklist — asks first whether to record the run (GIF), drives the chosen scenarios on the dev URL with claude-in-chrome, and records pass / fail / blocked / n/a in a dated QA run file. Use when the user says "QA", "test it in Chrome", "run the checklist", "check everything against the checklist", or after a change is implemented and needs a manual pass.
---

# QA run in the browser

Scripts folder: in the session context (`qa.mjs`). Questions to the user: click options (AskUserQuestion), at most 4 per round, recommended option first.

## 1. Before the browser opens
- `node <scripts>/qa.mjs sync` (checklist current), then `qa.mjs status`: what is `never run`, `re-check` or `fail`. `checked (browser)` has evidence from a merged change; `checked (database)` or `(other)` may never have been seen on screen.
- Ask in **one round** (before any browser tool call):
  1. **Record the run as a GIF?** — "Only failures (Recommended)" · "Whole run" · "No recording".
  2. **Which scenarios?** — "Changed / re-check / never run (Recommended)" · "A capability" · "Everything".
  3. Only when `qa.devUrl` in `agent-kit.json` is missing: the dev URL (default `http://localhost:3000`); store it in `qa.devUrl`.
- Test data: when the session context lists QA test data and the scenarios need fixtures, say which seed to run first (`seed.sql`, by the user in the SQL Editor). Never run seed or purge yourself without approval.
- Production hosts (`qa.forbiddenHosts`) are blocked by the browser guard. Never try another way in. QA happens on the dev URL only.

## 2. Run
- `node <scripts>/qa.mjs run` → `work/qa/runs/<date>.md` (one row per scenario).
- Load the browser tools once (Chrome skill). Open a new tab on `qa.devUrl`; if the user chose recording, start the GIF (named `qa-<date>-<capability>.gif`) with frames before and after each action.
- Per scenario: set up the **Given**, do the **When**, check the **Then** as a user would see it (page text, network or console when needed).
- Fill the row as you go: `pass` · `fail` (what was seen vs expected) · `blocked` (why: data missing, a bug elsewhere, needs the user) · `n/a`. A note on every result that isn't `pass`.
- A permission prompt, an alert or a dialog stops the run: tell the user, don't retry in a loop.

## 3. Report
- `qa.mjs status` and a short table: passed, failed (with the note), blocked.
- Failures: say in one line whether each is a bug in the change (fix it through its lane, then re-run that scenario) or in the spec (stop and ask).
- Close the tabs you opened. Name the run file and any GIF.
