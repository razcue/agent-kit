---
capability: files
---

# Files

## Purpose
Which uncommitted files and lines belong to which change, so several changes can share one working tree. It never changes the tree, the index or a ref.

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
The `work files` and `work check` commands and the hook shall not change any project file, the git index or a ref.

#### files.R4.S1 — Only its own record @exception
- Given uncommitted and staged files
- When every `work files` command, `work check` and the hook run
- Then the files, the index and the refs are the same, and only `.agent-kit/` changed

### files.R5 — A shared file is split by lines
When `work files <id>` finds a shared file whose changed blocks each belong to one change, the CLI shall write a patch with only that change's blocks and print the command that stages it.

#### files.R5.S1 — Two changes, two places @simple
- Given a file where 067 changed the top and 073 the bottom
- When the patch of 073 is staged and committed
- Then the commit holds only the bottom change, the working file is unchanged, and what is left to commit is only 067's

#### files.R5.S2 — One block, two owners @exception
- Given a block of touching lines changed by 067 and 073
- When `work files 073` runs
- Then the file isn't in the patch, and the block is named by its line numbers and both changes

#### files.R5.S3 — Lines nobody recorded @exception
- Given a shared file that also holds a user's own edit, or edits from before the record
- When `work files 073` runs
- Then a block with those lines is never in the patch, and the output says so

#### files.R5.S4 — Difficult files @interface
- Given a path with spaces and brackets, a file without a final line break, and Windows line ends
- When their patch is staged
- Then the staged content is exactly the last commit plus the change's own blocks

#### files.R5.S5 — Something is already staged @boundary
- Given a shared file that already has staged edits
- When `work files 073` runs
- Then that file isn't in the patch, and the output says it is already staged

#### files.R5.S6 — An outdated patch @exception
- Given a patch written before a commit that changed the same lines
- When its command runs
- Then git refuses it and stages nothing

#### files.R5.S7 — A new file of two changes @boundary
- Given a new file that two changes wrote
- When `work files 073` runs
- Then it isn't in the patch, and the output says that a new file can't be split

### files.R6 — A partial commit is checked apart
When `work check <id>` runs, the CLI shall build the last commit plus the files and patch of that change in a temporary folder, run the project's checks there, report the result and remove the folder.

#### files.R6.S1 — It compiles alone @simple
- Given a change whose files need nothing else
- When `work check 073` runs
- Then it exits 0 and names the files it included

#### files.R6.S2 — It needs another change @exception
- Given a file of 073 that imports a new file of 074
- When `work check 073` runs
- Then it exits 1, shows the error, and names 074 as the owner of the missing file

#### files.R6.S3 — Nothing to run @zero
- Given a project without `check` and without a `typecheck` script
- When `work check 073` runs
- Then it exits 1 and says how to set it

#### files.R6.S4 — A check that can't finish @exception
- Given a check that runs out of memory or time
- When `work check 073` runs
- Then the result is "not checked" with exit code 3, never "passed"

### files.R7 — A typecheck that checks nothing is reported
If a `typecheck` script runs `tsc` or `vue-tsc` without `-b` or `-p` on a `tsconfig.json` with an empty `files` list and only references, then `work check` and preflight shall warn that it looks at no files.

#### files.R7.S1 — Empty typecheck @exception
- Given `"typecheck": "vue-tsc --noEmit"` and a `tsconfig.json` with `"files": []` and references
- When preflight runs
- Then it warns and names `-b`

#### files.R7.S2 — Real typecheck @simple
- Given the same `tsconfig.json` with `vue-tsc -b --noEmit` or `nuxt typecheck`
- When preflight runs
- Then there is no warning
