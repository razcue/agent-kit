---
capability: files
---

# Files

## Purpose
Which uncommitted files belong to which change, so several changes can share one working tree. Reads and records only.

## Requirements

### files.R1 — Each edit has an owner
When Claude edits a file through Write, Edit or Bash, the hook shall record the file under the session's current change in `.agent-kit/`.

#### files.R1.S1 — Two sessions, two changes @many
- Given session A on 073 and session B on 074
- When each edits its own file
- Then each file is recorded under its own change

#### files.R1.S2 — Edits before the change is known @boundary
- Given a session that edited two files and then writes its first work file, in 073
- When `work files 073` runs
- Then the two files are listed under 073

#### files.R1.S3 — No change at all @zero
- Given a session that never named a change
- When it edits a file
- Then the file is unassigned, with the session's date

#### files.R1.S4 — The session moves on @many
- Given a session that worked on 073 and then edits the work files of 074
- When it edits another file
- Then that file is recorded under 074, and the earlier ones stay under 073

#### files.R1.S5 — Unsure owner @exception
- Given a shell command whose file list Claude Code marks as `shared` with another command
- When it is recorded
- Then those files are marked unsure and listed as unassigned, with the possible change

#### files.R1.S6 — Another session's edit seen by a command @exception
- Given session B on 074 that edits a file while a long command of session A on 073 runs
- When Claude Code lists that file for A's command too
- Then the file belongs to 074 only

### files.R2 — Files of one change
When `work files <id>` runs, the CLI shall list the uncommitted files that belong only to that change, those shared with others, and the unassigned ones, and print the `git add` command for the first list only.

#### files.R2.S1 — The three lists @simple
- Given one file of 073, one of 073 and 067, and one without a record
- When `work files 073` runs
- Then the command contains only the first, the second names 067, and the third is unassigned

#### files.R2.S2 — Committed work doesn't count @boundary
- Given a file edited for 067, committed, and then edited for 073
- When `work files 073` runs
- Then the file belongs only to 073

#### files.R2.S3 — New, deleted and oddly named files @interface
- Given a new file, a deleted file and a path with spaces and brackets
- When the command is printed
- Then it is quoted so that a shell stages exactly those three paths

#### files.R2.S4 — Nothing to commit @zero
- Given no uncommitted file of 073
- When `work files 073` runs
- Then it says so and prints no command

#### files.R2.S5 — Unknown change @exception
- Given no change 999
- When `work files 999` runs
- Then it exits 1 and names it

#### files.R2.S6 — Uncommitted before the upgrade @boundary
- Given a file with uncommitted edits made before the kit recorded owners
- When `work files 073` runs
- Then the file is unassigned; if 073 edits it later, it is listed as 073's with a warning that it also holds older edits

### files.R3 — Shared work is announced
When a session edits a file that holds another change's uncommitted edits, the hook shall say so in one line, once per file and session, without blocking.

#### files.R3.S1 — First edit of a shared file @one
- Given a file with uncommitted edits of 067
- When a session on 073 edits it twice
- Then only the first edit prints a line, naming 067

#### files.R3.S2 — Generated files @exception
- Given an index or board that agent-kit generates
- When two changes touch it
- Then no line is printed

### files.R4 — The tree stays as it is
The `work files` commands and the hook shall not change any project file, the git index or a ref.

#### files.R4.S1 — Only its own record @exception
- Given uncommitted and staged files
- When every `work files` command and the hook run
- Then the files, the index and the refs are the same, and only `.agent-kit/` changed
