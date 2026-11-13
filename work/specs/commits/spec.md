---
capability: commits
---

# Commits

## Purpose
How commit messages are written, checked and handed over: one commit skill per convention, the project's learned style, and the checks that enforce Conventional Commits.

## Requirements

### commits.R1 — Commit skill per convention
When `init` or `upgrade` runs, the CLI shall install into `.claude/skills/` the `commit-conventional` skill when `commitConvention` is `conventional` and the `commit-free` skill when it is `none`, and remove the other one.

#### commits.R1.S1 — Conventional project @simple
- Given a new project answered with Conventional Commits
- When `agent-kit init --yes --commits conventional` runs
- Then `.claude/skills/commit-conventional/SKILL.md` exists and `.claude/skills/commit-free/` does not

#### commits.R1.S2 — Free-form project @one
- Given a new project
- When `agent-kit init --yes --commits none` runs
- Then `.claude/skills/commit-free/SKILL.md` exists and `.claude/skills/commit-conventional/` does not

#### commits.R1.S3 — Changed answer swaps the skill @boundary
- Given a project with `commit-conventional` installed and edited by hand
- When `agent-kit init --commits none` runs
- Then `commit-free` is installed, `commit-conventional` is removed, and the edited copy is kept as a backup under `.agent-kit/`

#### commits.R1.S4 — No commit skill in the plugin @interface
- Given the plugin folder
- When its skills are listed
- Then there is no `commit` skill, and `uninstall` removes whichever project commit skill is installed

### commits.R2 — Learned commit style
When a commit skill writes a message and `.knowledge/stack/commit-style.md` is missing, the skill shall derive the style (language, scope names, body length) from the last 20 commits, save it to that entry, and from then on follow the entry without re-reading the log.

#### commits.R2.S1 — Style saved once @simple
- Given a project without `.knowledge/stack/commit-style.md` and 20 English commits with short bodies
- When the user asks for a commit message
- Then the entry is written, and the message follows it

#### commits.R2.S2 — Entry beats the log @boundary
- Given a `commit-style` entry saying "English, concise", and a log with long Spanish bodies
- When a message is written
- Then it is English and concise

#### commits.R2.S3 — No history yet @zero
- Given a repository without commits
- When a message is written
- Then no entry is saved and the skill's default rules apply

### commits.R3 — Message hand-off
When the user asks for a commit message (including "as WIP" or "one commit for all"), the commit skill shall run preflight, write and check the message, and in a read-only git flow return the message with the exact command for the user instead of running git.

#### commits.R3.S1 — Commit-message request triggers the skill @simple
- Given an agent-kit project with uncommitted changes
- When the user says "give me a commit message for the unstaged changes"
- Then the project's commit skill is used

#### commits.R3.S2 — Read-only flow hands over the command @interface
- Given git flow `read-only`
- When the message is ready
- Then the reply has the message and a `! git add … && git commit …` command, and no git command that changes the repository was run

#### commits.R3.S3 — WIP request @one
- Given Conventional Commits
- When the user asks for a WIP commit before switching branches
- Then the header is `wip(<scope>): <subject>` and it passes the project's check

#### commits.R3.S4 — Preflight violation @exception
- Given staged changes that include a `.env` file
- When the user asks for a commit message
- Then the skill reports the violation and gives no commit command until it is resolved

### commits.R4 — Message check before git runs
Where commits are conventional, if a `git commit` run by the agent carries a `-m` message that breaks the rules, then the git guard shall block the command and list the problems.

#### commits.R4.S1 — Bad message blocked @exception
- Given a conventional project with git flow `pr`, on a feature branch
- When the agent runs `git commit -m "Added stuff."`
- Then the guard blocks it and names the header problems

#### commits.R4.S2 — Message not knowable @boundary
- Given a conventional project
- When the agent runs `git commit -F msg.txt` or a heredoc message
- Then the guard lets it through, and husky's commit-msg hook checks it

#### commits.R4.S3 — Free-form not checked @zero
- Given commits `none`
- When the agent runs `git commit -m "anything"` on a feature branch
- Then the guard does not check the message

### commits.R5 — Manual message check
Where commits are conventional, `init` shall add a `commitlint` npm script, and the commitlint config shall accept the types of `@commitlint/config-conventional` plus `wip`.

#### commits.R5.S1 — Script added, existing one kept @boundary
- Given a `package.json` without a `commitlint` script, and another with its own `commitlint` script
- When the commit tooling is added
- Then the first gets `"commitlint": "commitlint"`, and the second keeps its own

#### commits.R5.S2 — wip accepted, unknown type refused @exception
- Given the built-in check
- When `wip(app): half of the import` and `foo(app): x` are checked
- Then the first passes and the second fails on its type
