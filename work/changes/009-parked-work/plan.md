# Plan — Parked work that survives topic and branch switches

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Scripts | `plugin/scripts/work.mjs` | `setFrontmatter`, `parkWork`, `resumeWork`; `park` / `resume` commands; `branch` and `note` on items |
| Scripts | `plugin/scripts/checkpoint.mjs` | `checkpointName`; writes `.agent-kit/checkpoints/<branch>.json` as well as `checkpoint.json` |
| Scripts | `plugin/scripts/session-start.mjs` | reads hook input (`source`); `resumeSection` uses the branch checkpoint and lists parked items (`parkedSection`); `compactNudge` |
| Skills | `feature`, `spec` | park the active item on a topic switch, with one line to the user |
| Templates | `templates/base/work/README.md`, proposal / feature status comments | `parked` status documented |
| CLI | `cli/lib/help.mjs` | `work park|resume` |
| Docs | session context, project layout (EN + ES) | parked work, per-branch checkpoints, `/clear` nudge |

## Decisions
- Topic switches are detected by the skills (judgment), not a hook (Q1). The nudge uses SessionStart's `compact` source (Claude Code hooks docs), so no new hook (Q2).

## Risks
- Older checkpoints: there is no per-branch file until the next turn ends, so resume falls back to `checkpoint.json` (resume.R4.S3).
