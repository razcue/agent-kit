---
name: retro
description: Retrospective that turns experience into durable setup — repeated corrections become knowledge or hook rules, reused scratch scripts get promoted, unused things get pruned. Use when the user says "retro", "what did we learn", "improve the setup", after finishing a spec, or about once a month.
---

# Retro

Goal: fewer repeated corrections and less context next time. Propose, don't apply, until the user agrees.

## 1. Gather evidence (cheap first)
- `node <scripts>/usage.mjs --days 30` — runs and failures, scripts never used, scratch scripts to promote or delete, orphan knowledge, work status.
- `node <scripts>/corrections.mjs [--days 60]` — corrections the user repeated in other sessions of this project. Groups are found by words: read the examples and drop the ones that aren't the same correction.
- `node <scripts>/context.mjs` — tokens loaded every session and skills Claude Code can't see.
- `git log --oneline --since="30 days ago"` and the `work/` files finished in that window.
- This conversation: every time the user corrected you ("no", "don't", "always", "from now on", "again…"), and every check that failed more than once.

## 2. Classify each finding
| Finding | Becomes |
|---|---|
| A fact or convention the agent kept missing | knowledge entry (`knowledge` skill), right scope |
| A choice with lasting impact | decision (`decide` skill) |
| A rule a text pattern can check | a preflight rule (below) — prefer this to prose |
| A rule the linter, a hook or a permission can check | that lint rule, hook or permission |
| A scratch script used ≥ 2 times | promoted script (`scripts` skill, with test) |
| A skill or knowledge entry nobody uses / context over budget | prune, shorten the summary, or move details out of AGENTS.md |
| An improvement to agent-kit itself (any project would benefit) | `agent-kit propose "<title>" --kind <skill\|hook\|script\|knowledge\|template\|cli\|bug> --body "<problem, proposal, evidence>"` — lands in the kit clone's inbox, or prepares a GitHub issue the user can send |

### Preflight rules — `work/rules/<name>.json`
```json
{
  "files": "app/**/*.vue",
  "pattern": "<Badge\\b",
  "message": "plain text for status and type in tables, no chips",
  "level": "warn",
  "bad": "<Badge>{{ row.status }}</Badge>",
  "good": "<span class=\"font-medium\">{{ row.status }}</span>"
}
```
- Checked on added lines only. `bad` must match and `good` must not, or the rule stays off: take both from the project's real code.
- Start with `warn`. `block` only when the user asks for it, after the rule has been right for a while.
- `node <scripts>/rules.mjs` proves the examples. Also try the pattern on the existing code (`grep -rnE`): many hits that are fine → the pattern is wrong, or it is a knowledge entry instead.
- Never copy the user's words from a transcript into a file: write the message in your own.

## 3. Propose
A short numbered list: finding → proposed change → where it lands → why (one line each). Biggest saving first.

## 4. Apply what the user accepts
Use the matching skill for each item; finish with `knowledge.mjs index`, `scripts.mjs index` and `check`. Report what changed in one line per item.
