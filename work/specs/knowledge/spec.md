---
capability: knowledge
---

# Knowledge

## Purpose
Keeping knowledge entries valid.

## Requirements

### knowledge.R1 — Entries are checked when written
When Claude writes a file in `.knowledge/<scope>/`, the hook shall report a missing summary, a summary over 160 characters, an invalid `type` or `status`, or a `name` that differs from the file name.

#### knowledge.R1.S1 — Unknown type @exception
- Given an entry with `type: fact`
- When it is written
- Then the message lists the valid types and suggests `concept`

#### knowledge.R1.S2 — Valid entry, index or log @zero
- Given a valid entry, or a generated `index.md` or `log.md`
- When it is written
- Then the hook prints nothing
