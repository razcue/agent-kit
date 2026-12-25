# Plan — Knowledge that arrives when it's needed

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Hook | `plugin/scripts/recall.mjs`, `hooks.json` | `UserPromptSubmit`: at most 3 pointers |
| Hook | `session-start.mjs` | counts and pinned entries for scopes over 10 |
| Script | `knowledge.mjs` | `pin`, a warning when pins take too much |

## Decisions
- A match needs two words, or enough weight in the name and tags; one word in common is noise.

## Risks
- A wrong pointer costs attention: thresholds were set by replaying real prompts.
