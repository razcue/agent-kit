---
capability: session
---

# Session

## Purpose
What the session context lists, and what gives way when it doesn't fit.

## Requirements

### session.R1 — Kept scripts only
The session context shall list and count kept scripts, without reading `.agent-kit/scratch/`.

#### session.R1.S1 — Thousands of scratch files @many
- Given 1 kept script and 50 scratch scripts
- When a session starts
- Then the context lists the kept one and no scratch script

### session.R2 — Project knowledge keeps its names
When the context is over its limit, the hook shall reduce global knowledge and the scripts list first, then show project scopes by entry name only, and only then as a count, with `business` last.

#### session.R2.S1 — A large business scope @boundary
- Given 60 business entries whose summaries don't fit
- When the context is rendered
- Then every business entry name is present and the text is within the limit

#### session.R2.S2 — Too many names @exception
- Given names that don't fit either
- When the context is rendered
- Then the other scopes become counts before `business`, and the text is within the limit
