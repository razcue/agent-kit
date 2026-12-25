# Plan — Fixes from five weeks of daily use (0.16.2)

| Fix | File | Change |
|---|---|---|
| F1 | `changes.mjs`, `preflight.mjs` | the merge base nearest to HEAD among `<main>` and `origin/<main>`; label with date; warning when the last fetch is over 7 days old |
| F2, F3 | `scripts.mjs`, `db-check.mjs` | `<fix>/<step>` names and one index row per fix under `scripts/prod/`; `@test` from the project root; scaffold headers with a colon |
| F4 | `scripts.mjs`, `session-start.mjs` | session context doesn't read scratch; PostgreSQL data folders are skipped everywhere |
| F5 | `session-start.mjs` | over the limit, project scopes fall back to names only before a count; `business` last |
| F6 | `git-rules.mjs`, `git-guard.mjs` | read-only forms: `cherry`, `archive`, `apply --check`, `config <key>`, `<cmd> --help`; `init` in scratch |
| F7, F9, F10 | `script-nudge.mjs`, `hooks.json`, `usage.mjs` | PostToolUse on Write, Edit and Bash: stray scripts, direct script runs, invalid knowledge entries |
| F8 | `qa.mjs` | ✅ rows of merged changes count as checks, by kind |
| F11 | `preflight.mjs` | warning when a new migration shares its number |

## Risks
- `tool_response.bashEditDiff` is beta and best effort (code.claude.com/docs/en/hooks.md): only files in the repository that git doesn't ignore, and only when Claude Code records it. It drives reminders, never a block.
- One more Node process per Bash call. Measured in tasks.md.
- `git <cmd> --help` is allowed only as the first argument, so `git commit -m "--help"` stays blocked.
