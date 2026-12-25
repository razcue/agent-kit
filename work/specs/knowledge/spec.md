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

### knowledge.R2 — Pointers for the prompt
When the user sends a prompt, the hook shall add at most 3 one-line pointers to active entries whose name, tags or summary clearly match its words, using no model call.

#### knowledge.R2.S1 — A clear match @one
- Given an entry `op-cierre-diario` about the daily closing
- When the prompt mentions "cierre diario"
- Then its name and summary are added, not its text

#### knowledge.R2.S2 — No clear match @zero
- Given a prompt such as "yes, go on", or one that shares a single common word with an entry
- When it is sent
- Then the hook prints nothing

#### knowledge.R2.S3 — Many matches @many
- Given 8 matching entries
- When the prompt is sent
- Then the best 3 are added

#### knowledge.R2.S4 — Once per session @boundary
- Given an entry already pointed to in this session
- When a later prompt matches it again
- Then it isn't repeated; after a compaction it may be

#### knowledge.R2.S5 — Not the user's words @exception
- Given a prompt that is a task notification or another session's message
- When the hook runs
- Then it prints nothing

#### knowledge.R2.S6 — Accents and case @interface
- Given an entry tagged `facturación`
- When the prompt says "FACTURACION"
- Then it matches

### knowledge.R3 — The hook never gets in the way
If the hook fails or the project has no knowledge, then the hook shall print nothing and let the prompt through.

#### knowledge.R3.S1 — A broken entry @exception
- Given an entry that can't be read
- When a prompt is sent
- Then the other entries are still matched and the exit code is 0
