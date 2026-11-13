# Plan — Fit the workflow to how the user works

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Templates | `templates/skills/commit-conventional/`, `templates/skills/commit-free/` | New project skills (from `plugin/skills/commit`); both learn `.knowledge/stack/commit-style.md` and cover the hand-off and WIP cases |
| Plugin | `plugin/skills/commit/` | Removed |
| CLI | `cli/lib/init.mjs` | `COMMIT_SKILLS` map; install the matching skill, remove the other one with a backup (`Writer.remove`); `commitlint` npm script; `type-enum` with `wip` in `COMMITLINT_CONFIG`; `--prod-hosts` / `--dev-url` flags and questions; `qa.forbiddenHosts`, `qa.devUrl` |
| CLI | `cli/lib/uninstall.mjs`, `cli/lib/help.mjs` | Remove commit skills; list the new flags |
| Scripts | `plugin/scripts/commit.mjs` | `wip` in `TYPES` |
| Scripts | `plugin/scripts/browser-guard.mjs` + `plugin/hooks/hooks.json` | New PreToolUse hook for `mcp__claude-in-chrome__(navigate\|browser_batch\|javascript_tool)`: pure `hostOf`, `blockedHost`, `urlsIn`; exit 2 with a reason |
| Scripts | `plugin/scripts/qa.mjs` | `DEFAULT_QA` gets `forbiddenHosts: []`, `devUrl` |
| Skills | `plugin/skills/qa/SKILL.md` | New: ask about recording first, run scenarios, record the run file |
| Skills | `plugin/skills/spec`, `feature`, `start` | "Assumed business rules" step (lanes.R1), cosmetic batch (lanes.R2), click options ≤ 4 (lanes.R3) |
| Knowledge | `plugin/knowledge/meta/interaction-defaults.md` (+ index) | lanes.R3, lanes.R4 |
| E2E | `scripts/e2e/triggers.mjs`, `live.mjs` | `qa` case; commit trigger moves to the project skill; `EXPECTED_SKILLS` |
| Docs | `site/content/en/…`, `es/…` | Commit skills, QA skill + browser guard, lanes; `docs.mjs sync` + translate + `stamp` |
| Release | `CHANGELOG.md`, bump | 0.15.0 |

## Decisions
- Commit skills ship as project skills (only one loads per project), like the stack skills. Plugin-only installs have no commit skill (Q6).
- `wip` is an extra commitlint type (Q5). New projects get it in `commitlint.config.mjs`. Existing configs are never overwritten, so the docs say how to add it.
- The browser guard reads `qa.forbiddenHosts` even when the QA checklist is off. A host also matches its subdomains. `javascript_tool` is blocked when its code names the host (best effort).

## Risks
- Hook matchers for MCP tools: check the matcher syntax against the Claude Code hooks docs before shipping.
- Removing the plugin `commit` skill changes `EXPECTED_SKILLS` and the live smoke test, so run `live.mjs` once.
