---
capability: corrections
---

# Corrections

## Purpose
Turning corrections the user repeats into checks, with the user's approval.

## Requirements

### corrections.R1 — Repeated corrections
When `corrections.mjs` runs, it shall list the groups of similar user corrections found in this project's local transcripts, most repeated first, with count and dates.

#### corrections.R1.S1 — The same correction in several sessions @many
- Given 3 sessions where the user asks to remove explanatory text
- When it runs
- Then they form one group with count 3

#### corrections.R1.S2 — Said once @one
- Given a correction made in a single session
- When it runs
- Then it isn't listed as repeated

#### corrections.R1.S3 — Not the user's words @exception
- Given command output, pasted text and task notifications with the word "don't"
- When it runs
- Then none is counted

#### corrections.R1.S4 — Nothing found @zero
- Given no transcripts, or no corrections
- When it runs
- Then it says so and exits 0

### corrections.R2 — Private by default
The script shall read only the current project's transcripts and write nothing outside `.agent-kit/`.

#### corrections.R2.S1 — Two projects @exception
- Given transcripts of two projects
- When it runs in one
- Then nothing from the other is read, and no tracked file changes

### corrections.R3 — One reminder
When 10 work items have been closed since the last retro, the session context shall suggest one, once.

#### corrections.R3.S1 — The tenth item @boundary
- Given 9 items closed since the last retro
- When one more closes and two sessions start
- Then only the first of them suggests a retro
