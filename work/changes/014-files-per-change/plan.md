# Plan — Files per change, one working tree

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Script | `plugin/scripts/files.mjs` | record, owners, report; append-only `.agent-kit/files.jsonl` |
| Hook | `script-nudge.mjs` | records each Write / Edit / Bash edit, announces shared files |
| Hook | `session-start.mjs` | starts the record with what is already uncommitted |
| CLI | `work.mjs` | `files <id>`, `use <id>` |

## Decisions
- Owners are computed when read, not when written: an edit made before the session names its change gets it later.
- A command's file list may name another session's edit. A certain edit (Write, Edit) in that window wins; two commands at once leave the file unassigned.

## Risks
- Claude Code's list for shell commands is best effort: what it misses is unassigned.
- A user's own edit to a recorded file isn't seen: the guide says to look at the diff.
