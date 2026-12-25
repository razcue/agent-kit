# Plan — Corrections become checks

## Changes
| Area | File / object | Change |
|------|---------------|--------|
| Script | `plugin/scripts/corrections.mjs` | repeated corrections from local transcripts; retro reminder |
| Script | `plugin/scripts/rules.mjs`, `preflight.mjs` | `work/rules/*.json` checked on added lines |
| Skill | `retro` | uses both |

## Decisions
- Only prompts Claude Code marks as typed by a person count.
- Quoted text counts as one same word: "remove the text «…»" is one correction, whatever the text.
- Patterns run in a separate context with a time limit, so one bad rule can't hang preflight.

## Risks
- Groups are found by words: the skill reads the examples before proposing anything.
