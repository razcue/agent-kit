---
capability: files
---

## MODIFIED Requirements

### files.R4 — The tree stays as it is
The `work files` and `work check` commands and the hook shall not change any project file, the git index or a ref.

#### files.R4.S1 — Only its own record @exception
- Given uncommitted and staged files
- When every `work files` command, `work check` and the hook run
- Then the files, the index and the refs are the same, and only `.agent-kit/` changed

## ADDED Requirements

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
