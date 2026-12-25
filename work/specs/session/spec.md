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

### session.R2 — Pinned knowledge, then counts
When a session starts, the hook shall show the summaries of project scopes with up to 10 entries and, for larger scopes, a count plus the entries marked `pin: true`. Over the limit it shall reduce global knowledge and the scripts list first, and pinned entries last.

#### session.R2.S1 — A large business scope @boundary
- Given 60 business entries, 2 of them pinned
- When the context is rendered
- Then it shows the count and the 2 pinned summaries, within the limit

#### session.R2.S2 — Too many pinned entries @exception
- Given pinned entries that don't fit
- When the context is rendered
- Then they are shown by name, the text is within the limit, and `knowledge check` warns

#### session.R2.S3 — A small scope @one
- Given a scope with 10 entries and none pinned
- When the context is rendered
- Then all 10 summaries are shown
